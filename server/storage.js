// Two interchangeable storage back-ends with the same methods:
//   • MongoDB   — used when a MongoDB address is set: MONGODB_URI (see env.js) — Render + MongoDB Atlas
//   • JSON files — used otherwise (local computer, no database needed)
//
// Pictures, sounds and videos are streamed: in MongoDB they go to GridFS (bucket «media»),
// so a file is not limited by MongoDB's 16 MB document size. Files saved by older versions
// in the «images» collection are still read.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { GridFSBucket, MongoClient } from 'mongodb'
import { findMongoUri } from './env.js'

const EMPTY = { game: null, gameRev: 0, scores: null, scoresRev: 0 }

/** Thrown while the database can't be used; the API answers 503 with the reason. */
export class DbUnavailable extends Error {
  constructor(info) {
    super('db-unavailable')
    this.status = 503
    this.info = info
  }
}

export class TooLarge extends Error {
  constructor() {
    super('too-large')
    this.status = 413
  }
}

/** Counts bytes and stops the stream once it goes over `limit`. */
const limiter = (limit) => {
  let n = 0
  return new Transform({
    transform(chunk, _enc, cb) {
      n += chunk.length
      cb(n > limit ? new TooLarge() : null, chunk)
    },
  })
}

export function createStorage(log = console) {
  const { uri, from } = findMongoUri()
  if (uri) {
    if (from !== 'MONGODB_URI') log.log(`MongoDB: using the address from «${from}» (the usual name is MONGODB_URI)`)
    return mongoStorage(uri, log)
  }
  return fileStorage(process.env.DATA_DIR || path.resolve('data'))
}

/* ───────────── MongoDB ───────────── */

/** A short, safe description of a database problem (never contains the password). */
export function describeDbError(e) {
  const message = String(e?.message ?? e)
    .replace(/\/\/[^/@\s]*@/g, '//***@')
    .slice(0, 400)
  let kind = 'other'
  if (e?.name === 'MongoParseError' || /invalid scheme|unescaped|\bURI\b/i.test(message)) kind = 'uri'
  else if (/bad auth|authentication failed|auth failed/i.test(message)) kind = 'auth'
  // the database user may read but not write (Atlas → Database Access → role)
  else if (/not authorized|unauthorized/i.test(message)) kind = 'role'
  // the free Atlas cluster holds 512 MB
  else if (/space quota|quota exceeded|over your .*quota/i.test(message)) kind = 'quota'
  else if (/ENOTFOUND|querySrv|EAI_AGAIN|getaddrinfo/i.test(message)) kind = 'dns'
  else if (e?.name === 'MongoServerSelectionError' || /ECONNREFUSED|ETIMEDOUT|timed out|server selection|ECONNRESET|SSL|TLS/i.test(message))
    kind = 'network'
  return { kind, message }
}

function mongoStorage(uri, log) {
  const status = { db: 'connecting', error: null }
  let client = null
  let db = null
  let state = null
  let legacy = null
  let files = null
  let chunks = null
  let bucket = null
  let attempt = 0

  // Connect in the background and keep retrying: the web server starts anyway, so the
  // app opens and says what is wrong instead of the whole site being down.
  async function connect() {
    attempt++
    try {
      await client?.close().catch(() => {})
      client = new MongoClient(uri, { serverSelectionTimeoutMS: 15_000 })
      await client.connect()
      const d = client.db(process.env.MONGODB_DB || 'ra-sad-rodis')
      await d.command({ ping: 1 })
      db = d
      state = db.collection('state')
      legacy = db.collection('images')
      bucket = new GridFSBucket(db, { bucketName: 'media' })
      files = db.collection('media.files')
      chunks = db.collection('media.chunks')
      status.db = 'ok'
      status.error = null
      attempt = 0
      log.log(`MongoDB: connected (database «${db.databaseName}»)`)
    } catch (e) {
      status.db = 'error'
      status.error = describeDbError(e)
      const wait = Math.min(60_000, 5_000 * attempt)
      log.error(`MongoDB: connection failed (${status.error.kind}): ${status.error.message} — retrying in ${wait / 1000} s`)
      if (status.error.kind === 'network')
        log.error('  → MongoDB Atlas: Network Access → Add IP Address → 0.0.0.0/0 (Allow access from anywhere)')
      if (status.error.kind === 'auth') log.error('  → check the user name and password inside MONGODB_URI (Atlas → Database Access)')
      if (status.error.kind === 'uri') log.error('  → MONGODB_URI looks wrong; special characters in the password must be URL-encoded')
      setTimeout(connect, wait).unref()
    }
  }
  void connect()

  const ready = () => {
    if (!db) throw new DbUnavailable({ db: status.db, error: status.error })
  }
  /** Any database error from here on is reported as «database unavailable», with the reason. */
  const guard = async (fn) => {
    ready()
    try {
      return await fn()
    } catch (e) {
      if (e instanceof TooLarge || e?.status) throw e
      const info = describeDbError(e)
      if (info.kind === 'network' || e?.name?.startsWith('MongoServerSelection') || e?.name === 'MongoNetworkError')
        throw new DbUnavailable({ db: 'error', error: info })
      throw e
    }
  }

  const bump = (field, value) =>
    guard(async () => {
      const res = await state.findOneAndUpdate(
        { _id: 'main' },
        { $set: { [field]: value, updatedAt: new Date() }, $inc: { [`${field}Rev`]: 1 } },
        { upsert: true, returnDocument: 'after' },
      )
      return res[`${field}Rev`]
    })

  return {
    kind: 'mongo',
    status: () => ({ ...status }),
    getState: () =>
      guard(async () => {
        const doc = await state.findOne({ _id: 'main' })
        return { ...EMPTY, ...(doc ?? {}) }
      }),
    getRevs: () =>
      guard(async () => {
        const doc = await state.findOne({ _id: 'main' }, { projection: { gameRev: 1, scoresRev: 1 } })
        return { gameRev: doc?.gameRev ?? 0, scoresRev: doc?.scoresRev ?? 0 }
      }),
    saveGame: (game) => bump('game', game),
    saveScores: (scores) => bump('scores', scores),

    async putMedia(id, type, body, limit) {
      return guard(async () => {
        const up = bucket.openUploadStream(id, { metadata: { type } })
        try {
          await pipeline(body, limiter(limit), up)
        } catch (e) {
          // remove what was written of the unfinished file
          await chunks.deleteMany({ files_id: up.id }).catch(() => {})
          await files.deleteOne({ _id: up.id }).catch(() => {})
          throw e
        }
        if (!up.length) {
          await bucket.delete(up.id).catch(() => {})
          throw Object.assign(new Error('empty'), { status: 400 })
        }
        // keep only the newest copy of this id
        const older = await files.find({ filename: id, _id: { $ne: up.id } }, { projection: { _id: 1 } }).toArray()
        for (const f of older) await bucket.delete(f._id).catch(() => {})
        await legacy.deleteOne({ _id: id }).catch(() => {})
      })
    },
    getMedia: (id) =>
      guard(async () => {
        const [f] = await files.find({ filename: id }).sort({ uploadDate: -1 }).limit(1).toArray()
        if (f) return { type: f.metadata?.type || 'application/octet-stream', length: f.length, open: () => bucket.openDownloadStream(f._id) }
        const doc = await legacy.findOne({ _id: id })
        if (!doc) return null
        const data = Buffer.from(doc.data.buffer)
        return { type: doc.type, length: data.length, open: () => Readable.from([data]) }
      }),
    missingMedia: (ids) =>
      guard(async () => {
        const have = new Set()
        for (const f of await files.find({ filename: { $in: ids } }, { projection: { filename: 1 } }).toArray()) have.add(f.filename)
        for (const d of await legacy.find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray()) have.add(d._id)
        return ids.filter((id) => !have.has(id))
      }),
    deleteMedia: (id) =>
      guard(async () => {
        for (const f of await files.find({ filename: id }, { projection: { _id: 1 } }).toArray()) await bucket.delete(f._id).catch(() => {})
        await legacy.deleteOne({ _id: id })
      }),
    deleteAllMedia: () =>
      guard(async () => {
        await bucket.drop().catch(() => {})
        await legacy.deleteMany({})
      }),
  }
}

/* ───────────── JSON files ───────────── */

function fileStorage(dir) {
  const imgDir = path.join(dir, 'images')
  fs.mkdirSync(imgDir, { recursive: true })
  const statePath = path.join(dir, 'state.json')

  const read = async () => {
    try {
      return { ...EMPTY, ...JSON.parse(await fsp.readFile(statePath, 'utf8')) }
    } catch {
      return { ...EMPTY }
    }
  }
  // writes are queued so two saves never interleave
  let queue = Promise.resolve()
  const bump = (field, value) => {
    const run = queue.then(async () => {
      const s = await read()
      s[field] = value
      s[`${field}Rev`] = (s[`${field}Rev`] ?? 0) + 1
      s.updatedAt = new Date().toISOString()
      await fsp.writeFile(statePath + '.tmp', JSON.stringify(s))
      await fsp.rename(statePath + '.tmp', statePath)
      return s[`${field}Rev`]
    })
    queue = run.catch(() => {})
    return run
  }
  const file = (id) => path.join(imgDir, id)

  return {
    kind: 'file',
    status: () => ({ db: 'ok', error: null }),
    getState: read,
    async getRevs() {
      const s = await read()
      return { gameRev: s.gameRev, scoresRev: s.scoresRev }
    },
    saveGame: (game) => bump('game', game),
    saveScores: (scores) => bump('scores', scores),
    async putMedia(id, type, body, limit) {
      const tmp = `${file(id)}.${process.pid}.${Date.now()}.part`
      try {
        await pipeline(body, limiter(limit), fs.createWriteStream(tmp))
        if (!(await fsp.stat(tmp)).size) throw Object.assign(new Error('empty'), { status: 400 })
        await fsp.rename(tmp, file(id))
        await fsp.writeFile(file(id) + '.type', type)
      } finally {
        await fsp.rm(tmp, { force: true })
      }
    },
    async getMedia(id) {
      try {
        const [st, type] = await Promise.all([fsp.stat(file(id)), fsp.readFile(file(id) + '.type', 'utf8')])
        return { type, length: st.size, open: () => fs.createReadStream(file(id)) }
      } catch {
        return null
      }
    },
    async missingMedia(ids) {
      const out = []
      for (const id of ids) if (!fs.existsSync(file(id))) out.push(id)
      return out
    },
    async deleteMedia(id) {
      await fsp.rm(file(id), { force: true })
      await fsp.rm(file(id) + '.type', { force: true })
    },
    async deleteAllMedia() {
      await fsp.rm(imgDir, { recursive: true, force: true })
      await fsp.mkdir(imgDir, { recursive: true })
    },
  }
}
