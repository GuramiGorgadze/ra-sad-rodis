// რა? სად? როდის? — API server (Express) + the built React app.
//
//   npm run build && npm start          → http://localhost:3001
//
// Environment variables
//   ADMIN_PASSWORD   password for the editor / control panel (required on a public server)
//   MONGODB_URI      MongoDB Atlas connection string; without it data is kept in ./data
//                    (also found as MONGODB_URL, MONGO_URI…, in a Render Secret File or in .env: env.js)
//   MONGODB_DB       database name (default: ra-sad-rodis)
//   MEDIA_LIMIT_MB   largest picture / sound / video file in MB (default: 200)
//   PORT             set automatically by Render
import { settingsFiles, setupInfo } from './env.js' // first: it may fill process.env from files
import crypto from 'node:crypto'
import path from 'node:path'
import fs from 'node:fs'
import { pipeline } from 'node:stream/promises'
import express from 'express'
import { createStorage, DbUnavailable, describeDbError } from './storage.js'

const PORT = Number(process.env.PORT) || 3001
const PASSWORD = process.env.ADMIN_PASSWORD ?? ''
const DIST = path.resolve('dist')
const ID_RE = /^[a-z0-9_-]{1,64}$/i
const MEDIA_LIMIT_MB = Number(process.env.MEDIA_LIMIT_MB) || 200
const MEDIA_LIMIT = MEDIA_LIMIT_MB * 1024 * 1024
const MEDIA_TYPE = /^(image|audio|video)\/[\w.+-]+$/i

// The web server starts even when MongoDB can't be reached yet: the app then shows why.
const storage = createStorage()
const app = express()
app.disable('x-powered-by')
// Render puts one proxy in front of the app: take the visitor's own address from it, so the login
// brake below counts wrong passwords per visitor and not for everyone at once.
if (process.env.RENDER) app.set('trust proxy', 1)

/* ───────────── auth ───────────── */

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest()
const passwordOk = (given) => !PASSWORD || crypto.timingSafeEqual(sha(given ?? ''), sha(PASSWORD))
// The browser sends the password URI-encoded, because an HTTP header can't carry Georgian
// letters. (Older versions sent it as is — which broke every save with a Georgian password.)
const decode = (s) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}
const keyOk = (h) => !PASSWORD || (h != null && (passwordOk(decode(h)) || passwordOk(h)))

// very small brute-force brake for the login endpoint
const failures = new Map()
function auth(req, res, next) {
  if (keyOk(req.get('x-admin-key'))) return next()
  res.status(401).json({ error: 'wrong-password' })
}

/** What the app shows in its «online saving» panel. */
function info() {
  const s = storage.status()
  return { storage: storage.kind, db: s.db, dbError: s.error, render: !!process.env.RENDER, mediaLimitMB: MEDIA_LIMIT_MB }
}

/* ───────────── API ───────────── */

const api = express.Router()
api.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
api.use(express.json({ limit: '16mb' }))

api.get('/health', (_req, res) => res.json({ ok: true, app: 'ra-sad-rodis', storage: storage.kind, db: storage.status().db, auth: !!PASSWORD }))

api.post('/login', (req, res) => {
  const ip = req.ip ?? '?'
  const f = failures.get(ip) ?? { n: 0, until: 0 }
  if (f.until > Date.now()) return res.status(429).json({ error: 'too-many-attempts' })
  if (passwordOk(req.body?.password)) {
    failures.delete(ip)
    return res.json({ ok: true })
  }
  f.n += 1
  if (f.n >= 5) Object.assign(f, { n: 0, until: Date.now() + 60_000 })
  failures.set(ip, f)
  res.status(401).json({ error: 'wrong-password' })
})

api.use(auth)

// without MongoDB: what the server can see, so the editor can say why (names only, never values)
api.get('/status', (_req, res) => res.json(storage.kind === 'file' ? { ...info(), setup: setupInfo() } : info()))

api.get('/state', async (_req, res) => {
  const s = await storage.getState()
  res.json({ game: s.game, gameRev: s.gameRev, scores: s.scores, scoresRev: s.scoresRev, updatedAt: s.updatedAt ?? null })
})
api.get('/revs', async (_req, res) => res.json(await storage.getRevs()))

api.put('/game', async (req, res) => {
  if (!Array.isArray(req.body?.game?.stages)) return res.status(400).json({ error: 'bad-game' })
  res.json({ rev: await storage.saveGame(req.body.game) })
})
api.put('/scores', async (req, res) => {
  if (!req.body?.scores?.marks) return res.status(400).json({ error: 'bad-scores' })
  res.json({ rev: await storage.saveScores(req.body.scores) })
})

// pictures, and audio / video files for sounds and answers — streamed, never held in memory
api.put('/images/:id', async (req, res) => {
  const { id } = req.params
  const type = (req.get('content-type') ?? '').split(';')[0].trim()
  if (!ID_RE.test(id) || !MEDIA_TYPE.test(type)) return res.status(400).json({ error: 'bad-media' })
  if (Number(req.get('content-length')) > MEDIA_LIMIT) return res.status(413).json({ error: 'too-large', mediaLimitMB: MEDIA_LIMIT_MB })
  await storage.putMedia(id, type, req, MEDIA_LIMIT)
  res.json({ ok: true })
})
api.get('/images/:id', async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.sendStatus(400)
  const m = await storage.getMedia(req.params.id)
  if (!m) return res.sendStatus(404)
  res.set('Content-Type', m.type).set('Content-Length', String(m.length)).set('Cache-Control', 'private, max-age=31536000, immutable')
  await pipeline(m.open(), res)
})
/** Which of these files the server does not have (the app then uploads them). */
api.post('/media/missing', async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x) => typeof x === 'string' && ID_RE.test(x)).slice(0, 5000) : []
  res.json({ missing: await storage.missingMedia(ids) })
})
api.delete('/images/:id', async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.sendStatus(400)
  await storage.deleteMedia(req.params.id)
  res.json({ ok: true })
})
api.delete('/images', async (_req, res) => {
  await storage.deleteAllMedia()
  res.json({ ok: true })
})

api.use((_req, res) => res.status(404).json({ error: 'not-found' }))

api.use((err, _req, res, _next) => {
  if (res.headersSent) return void res.destroy()
  // the reason found by this request (e.g. the connection dropped) wins over the last known state
  if (err instanceof DbUnavailable)
    return res.status(503).json({ error: 'db-unavailable', ...info(), db: err.info?.db ?? info().db, dbError: err.info?.error ?? info().dbError })
  if (err?.status === 413 || err?.type === 'entity.too.large') return res.status(413).json({ error: 'too-large', mediaLimitMB: MEDIA_LIMIT_MB })
  if (err?.status === 400) return res.status(400).json({ error: err.type ?? err.message ?? 'bad-request' })
  console.error(err)
  // connected, but MongoDB refused the write (e.g. a read-only user, or the free 512 MB are full)
  if (String(err?.name).startsWith('Mongo')) return res.status(500).json({ error: 'db-error', dbError: describeDbError(err) })
  res.status(err?.status ?? 500).json({ error: err?.type ?? 'server-error' })
})

app.use('/api', api)

/* ───────────── the React app ───────────── */

if (fs.existsSync(DIST)) {
  // hashed files never change; index.html is always re-checked, so a new version shows up at once
  app.use('/assets', express.static(path.join(DIST, 'assets'), { immutable: true, maxAge: '1y', index: false }), (_req, res) => res.sendStatus(404))
  app.use(express.static(DIST, { index: false, setHeaders: (res) => res.set('Cache-Control', 'no-cache') }))
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    res.set('Cache-Control', 'no-cache').sendFile(path.join(DIST, 'index.html'))
  })
} else {
  app.get('/', (_req, res) => res.send('Run "npm run build" first, or use "npm run dev" for development.'))
}

app.listen(PORT, () => {
  console.log(`რა? სად? როდის? → http://localhost:${PORT}  (storage: ${storage.kind}${PASSWORD ? ', password on' : ', NO PASSWORD'})`)
  if (settingsFiles.length) console.log(`Settings also read from: ${settingsFiles.join(', ')}`)
  if (storage.kind === 'file' && process.env.RENDER) {
    const { related } = setupInfo()
    console.warn('WARNING: no MongoDB address (MONGODB_URI) — data is kept on the temporary disk of Render and is lost on every restart.')
    console.warn(
      related.length
        ? `  Variables with similar names: ${related.join(', ')} — none of them holds a mongodb+srv:// or mongodb:// address.`
        : '  This service has no such variable: Render → this service → Environment → MONGODB_URI, then deploy again.',
    )
  }
})
