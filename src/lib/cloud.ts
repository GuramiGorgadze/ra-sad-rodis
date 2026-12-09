import { create } from 'zustand'
import { finalMediaIds, gameHasContent, scoresHaveContent } from './final'
import { afterRemoteData, applyRemote, isRemoteUpdate, useStore } from './store'
import type { Game, Scores } from './types'

/*
 * Online saving (MERN mode).
 * When the page is served by our Express server, teams, questions, answers, scores and
 * pictures / sounds / videos are saved to MongoDB automatically. Opened as a plain file
 * (ra-sad-rodis.html) or from a static host, the app stays in "local" mode and keeps
 * everything in the browser. The live screen state (current slide, timer) is never sent.
 *
 * Rules that keep data safe:
 *  • Nothing is uploaded before this window has loaded the server's copy once.
 *  • A change not yet on the server is remembered in localStorage (`rsr:dirty`), so a
 *    reload, another window or a lost connection doesn't lose it.
 *  • When the server's copy replaces a different copy in this browser that was never
 *    uploaded, the browser's copy is kept as a backup («stash») that can be restored.
 *
 * Why saving used to fail: the password went into an HTTP header as is, and a header can't
 * carry Georgian letters — with a Georgian password the browser refused every request.
 * It is now sent URI-encoded.
 */

type Mode = 'checking' | 'local' | 'offline' | 'cloud'
type Status = 'idle' | 'saving' | 'saved' | 'error'
type Role = 'app' | 'screen' | 'preview'
type Slice = 'game' | 'scores'
const SLICES: Slice[] = ['game', 'scores']

export interface ServerInfo {
  storage: 'mongo' | 'file'
  db: 'ok' | 'connecting' | 'error'
  dbError: { kind: string; message: string } | null
  render: boolean
  mediaLimitMB: number
  /** only without MongoDB: what the server can see of its setting (variable names, never values) */
  setup?: ServerSetup
}

export interface ServerSetup {
  related: string[]
  emptyUri: boolean
  service: string | null
  branch: string | null
  commit: string | null
  startedAt: string
}

export interface StashEntry {
  id: string
  at: number
  game?: Game
  scores?: Scores
}

interface CloudState {
  /** local: no server (file / static host) · offline: our server can't be reached now · cloud: connected */
  mode: Mode
  needLogin: boolean
  /** This window has loaded the server's copy: from now on changes are uploaded. */
  synced: boolean
  status: Status
  /** Why the last attempt failed, in words for the UI. */
  error: string | null
  savedAt: number | null
  server: ServerInfo | null
  /** Files of the final that are on this computer but not on the server yet. */
  mediaPending: number
  /** Files too big for the server. */
  mediaTooBig: number
  stash: StashEntry[]
}

const KEY = 'rsr:key'
const REVS = 'rsr:revs'
const DIRTY = 'rsr:dirty'
const STASH = 'rsr:stash'

function readList<T>(key: string): T[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

export const useCloud = create<CloudState>(() => ({
  mode: 'checking',
  needLogin: false,
  synced: false,
  status: 'idle',
  error: null,
  savedAt: null,
  server: null,
  mediaPending: 0,
  mediaTooBig: 0,
  stash: readList<StashEntry>(STASH),
}))

localStorage.removeItem('rsr:pending-images') // replaced by the media check below

const getKey = () => localStorage.getItem(KEY) ?? ''
export const isCloud = () => useCloud.getState().mode === 'cloud'
/** Connected, logged in and loaded once — uploads are allowed. */
const canUpload = () => {
  const c = useCloud.getState()
  return c.mode === 'cloud' && c.synced && !c.needLogin
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/* ───────────── HTTP ───────────── */

export class AuthError extends Error {}
export class HttpError extends Error {
  status: number
  body: Record<string, unknown> | null
  constructor(status: number, body: Record<string, unknown> | null) {
    super(String(status))
    this.status = status
    this.body = body
  }
}

export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`api${path}`, {
    cache: 'no-store',
    ...init,
    // URI-encoded: a header can only carry Latin-1, and the password may be Georgian
    headers: { ...(init.headers ?? {}), 'x-admin-key': encodeURIComponent(getKey()) },
  })
  if (res.status === 401) {
    useCloud.setState({ needLogin: true, synced: false })
    throw new AuthError('wrong-password')
  }
  if (!res.ok) {
    let body: Record<string, unknown> | null = null
    try {
      body = await res.json()
    } catch {
      /* not JSON */
    }
    if (res.status === 503 && body?.storage) setServer(body as unknown as ServerInfo)
    throw new HttpError(res.status, body)
  }
  return res
}

const json = (body: unknown, method = 'PUT'): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

function setServer(info: Partial<ServerInfo>) {
  const prev = useCloud.getState().server
  useCloud.setState({
    server: {
      storage: info.storage ?? prev?.storage ?? 'mongo',
      db: info.db ?? prev?.db ?? 'ok',
      dbError: info.dbError !== undefined ? info.dbError : (prev?.dbError ?? null),
      render: info.render ?? prev?.render ?? false,
      mediaLimitMB: info.mediaLimitMB ?? prev?.mediaLimitMB ?? 15,
      setup: info.storage === 'mongo' ? undefined : (info.setup ?? prev?.setup),
    },
  })
}

/** A database problem reported by the server, in words. */
function dbErrorText(err: { kind?: string; message?: string } | null | undefined): string {
  switch (err?.kind) {
    case 'network':
      return 'სერვერი MongoDB-ს ვერ უკავშირდება. MongoDB Atlas → Network Access → «Add IP Address» → «Allow access from anywhere» (0.0.0.0/0).'
    case 'auth':
      return 'MONGODB_URI-ში მომხმარებლის სახელი ან პაროლი არასწორია (MongoDB Atlas → Database Access).'
    case 'role':
      return 'ბაზის მომხმარებელს ჩაწერის უფლება არ აქვს: MongoDB Atlas → Database Access → Edit → «Read and write to any database».'
    case 'quota':
      return 'MongoDB-ში ადგილი შეივსო (უფასო Atlas — 512 მბ). წაშალეთ დიდი ვიდეოები ან გამოიყენეთ YouTube ბმულები.'
    case 'dns':
      return 'MONGODB_URI-ში კლასტერის მისამართი არასწორია — დააკოპირეთ თავიდან Atlas-ის «Connect» ღილაკიდან.'
    case 'uri':
      return 'MONGODB_URI არასწორადაა ჩაწერილი. თუ ბაზის პაროლში არის @ : / ? # სიმბოლოები, შეცვალეთ პაროლი მხოლოდ ასოებითა და ციფრებით.'
    default:
      return `MongoDB-ს შეცდომა${err?.message ? `: ${err.message}` : ''}`
  }
}

/** What is wrong with the database connection, in words (null when it's fine). */
export function dbProblem(s: ServerInfo | null): string | null {
  if (!s || s.storage !== 'mongo' || s.db === 'ok') return null
  if (s.db === 'connecting') return 'სერვერი MongoDB-ს უკავშირდება…'
  return dbErrorText(s.dbError)
}

function describe(e: unknown): string {
  if (e instanceof HttpError) {
    if (e.status === 503) return dbProblem(useCloud.getState().server) ?? 'მონაცემთა ბაზა მიუწვდომელია'
    if (e.status === 413) return 'ფაილი ძალიან დიდია სერვერისთვის'
    if (e.body?.error === 'db-error') return dbErrorText(e.body.dbError as { kind?: string; message?: string })
    return `სერვერის შეცდომა (${e.status})`
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'ინტერნეტი არ არის'
  return 'სერვერთან კავშირი ვერ დამყარდა'
}

function fail(e: unknown) {
  useCloud.setState({ status: 'error', error: describe(e) })
}

/* ───────────── what this browser knows (shared by all its windows) ───────────── */

type Revs = Record<Slice, number>
const readRevs = (): Revs => {
  try {
    return { game: 0, scores: 0, ...JSON.parse(localStorage.getItem(REVS) ?? '{}') }
  } catch {
    return { game: 0, scores: 0 }
  }
}
const writeRevs = (patch: Partial<Revs>) => localStorage.setItem(REVS, JSON.stringify({ ...readRevs(), ...patch }))

/** A mark per part: '' when the server has everything, otherwise the id of the latest change. */
type Dirty = Record<Slice, string>
const readDirty = (): Dirty => {
  try {
    const d = JSON.parse(localStorage.getItem(DIRTY) ?? '{}')
    return { game: typeof d.game === 'string' ? d.game : '', scores: typeof d.scores === 'string' ? d.scores : '' }
  } catch {
    return { game: '', scores: '' }
  }
}
const dirtyMark = (s: Slice) => readDirty()[s]
const markDirty = (s: Slice) => localStorage.setItem(DIRTY, JSON.stringify({ ...readDirty(), [s]: `${Date.now()}.${Math.random().toString(36).slice(2, 8)}` }))
/** Clears the mark only if no newer change came in meanwhile (in this or another window). */
const clearDirty = (s: Slice, mark?: string) => {
  const d = readDirty()
  if (mark === undefined || d[s] === mark) localStorage.setItem(DIRTY, JSON.stringify({ ...d, [s]: '' }))
}
export const hasUnsaved = () => SLICES.some((s) => !!dirtyMark(s))

/* ───────────── backups of replaced local data ───────────── */

function writeStash(list: StashEntry[]) {
  let l = list.slice(-3)
  for (;;) {
    try {
      localStorage.setItem(STASH, JSON.stringify(l))
      break
    } catch {
      if (!l.length) break
      l = l.slice(1) // storage full: drop the oldest
    }
  }
  useCloud.setState({ stash: readList<StashEntry>(STASH) })
}

function addStash(parts: { game?: Game; scores?: Scores }) {
  const sig = JSON.stringify(parts)
  const list = readList<StashEntry>(STASH)
  if (list.some((e) => JSON.stringify({ ...(e.game ? { game: e.game } : {}), ...(e.scores ? { scores: e.scores } : {}) }) === sig)) return
  writeStash([...list, { id: `st${Date.now().toString(36)}`, at: Date.now(), ...parts }])
}

export function dropStash(id: string) {
  writeStash(readList<StashEntry>(STASH).filter((e) => e.id !== id))
}

/** Bring back a replaced copy: it becomes the current data and is uploaded like any change. */
export function restoreStash(id: string) {
  const entry = readList<StashEntry>(STASH).find((e) => e.id === id)
  if (!entry) return
  const st = useStore.getState()
  // what is replaced now is kept too, so this can be undone the same way
  addStash({ ...(entry.game ? { game: st.game } : {}), ...(entry.scores ? { scores: st.scores } : {}) })
  dropStash(id)
  useStore.setState({ ...(entry.game ? { game: entry.game } : {}), ...(entry.scores ? { scores: entry.scores } : {}) })
  afterRemoteData()
}

/* ───────────── pictures, sounds, videos ───────────── */

export class TooBigError extends Error {
  constructor(limitMB: number) {
    super(`ფაილი ძალიან დიდია ონლაინ შესანახად (მაქს. ${limitMB} მბ) — გამოიყენეთ YouTube ბმული ან შეკუმშეთ ვიდეო`)
  }
}

const mediaLimit = () => (useCloud.getState().server?.mediaLimitMB ?? 15) * 1024 * 1024

async function putRemote(id: string, blob: Blob) {
  await api(`/images/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': blob.type || 'application/octet-stream' },
    body: blob,
  })
}

/** Called when a file is added in the editor. Offline, the media check uploads it later. */
export async function uploadImage(id: string, blob: Blob) {
  if (!canUpload()) return
  if (blob.size > mediaLimit()) throw new TooBigError(useCloud.getState().server?.mediaLimitMB ?? 15)
  try {
    await putRemote(id, blob)
  } catch (e) {
    if (e instanceof HttpError && e.status === 413) throw new TooBigError(useCloud.getState().server?.mediaLimitMB ?? 15)
    if (!(e instanceof AuthError)) {
      fail(e)
      scheduleMediaSync(8000)
    }
  }
}

export async function downloadImage(id: string): Promise<Blob | null> {
  const c = useCloud.getState()
  if (c.mode !== 'cloud' || c.needLogin) return null
  try {
    return await (await api(`/images/${encodeURIComponent(id)}`)).blob()
  } catch {
    return null
  }
}

export function removeImageOnline(id: string) {
  if (canUpload()) api(`/images/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {})
}

export async function removeAllImagesOnline() {
  if (canUpload()) await api('/images', { method: 'DELETE' }).catch(() => {})
}

let mediaTimer = 0
let mediaRunning = false
function scheduleMediaSync(ms = 3000) {
  clearTimeout(mediaTimer)
  mediaTimer = window.setTimeout(() => void syncMedia(), ms)
}

/**
 * Every file the final uses must be on the server: ask which ones it lacks and upload
 * them from this computer; then download what this computer lacks, so the show never
 * waits for the internet.
 */
async function syncMedia() {
  if (!canUpload() || mediaRunning) return
  mediaRunning = true
  try {
    const { getImage } = await import('./media')
    const ids = finalMediaIds(useStore.getState().game)
    const { missing } = (await (await api('/media/missing', json({ ids }, 'POST'))).json()) as { missing: string[] }
    let pending = 0
    let tooBig = 0
    for (const id of missing) {
      const blob = await getImage(id, { localOnly: true }).catch(() => undefined)
      if (!blob) continue // not on this computer either — another computer may have it
      if (blob.size > mediaLimit()) {
        tooBig++
        continue
      }
      try {
        await putRemote(id, blob)
      } catch (e) {
        pending++
        if (e instanceof AuthError) break
      }
    }
    useCloud.setState({ mediaPending: pending, mediaTooBig: tooBig })
    if (pending) scheduleMediaSync(15_000)
    for (const id of ids) await getImage(id).catch(() => null)
  } catch (e) {
    if (!(e instanceof AuthError)) scheduleMediaSync(15_000)
  } finally {
    mediaRunning = false
  }
}

/* ───────────── saving ───────────── */

const timers: Partial<Record<Slice, number>> = {}
const pushing: Record<Slice, boolean> = { game: false, scores: false }
let retryDelay = 0

function schedule(slice: Slice, ms = 700) {
  if (!canUpload()) return
  useCloud.setState({ status: 'saving' })
  clearTimeout(timers[slice])
  timers[slice] = window.setTimeout(() => void push(slice), ms)
}

function settled() {
  if (!hasUnsaved()) useCloud.setState({ status: 'saved', savedAt: Date.now(), error: null })
}

async function push(slice: Slice) {
  if (!canUpload()) return
  const mark = dirtyMark(slice)
  if (!mark) return settled()
  if (pushing[slice]) return schedule(slice, 400) // one request per part at a time
  pushing[slice] = true
  try {
    const value = useStore.getState()[slice]
    const res = await api(`/${slice}`, json({ [slice]: value }))
    const { rev } = (await res.json()) as { rev: number }
    writeRevs({ [slice]: rev })
    clearDirty(slice, mark)
    retryDelay = 0
    if (dirtyMark(slice)) schedule(slice, 300) // changed while uploading
    else settled()
    if (slice === 'game') scheduleMediaSync()
  } catch (e) {
    if (e instanceof AuthError) return
    fail(e)
    retryDelay = Math.min(30_000, Math.max(2500, retryDelay * 2))
    clearTimeout(timers[slice])
    timers[slice] = window.setTimeout(() => void push(slice), retryDelay)
  } finally {
    pushing[slice] = false
  }
}

// Every change made here (not one that came from the server or another window) is remembered
// until the server has it.
useStore.subscribe((s, p) => {
  if (currentRole === 'preview' || isRemoteUpdate()) return
  for (const slice of SLICES)
    if (s[slice] !== p[slice]) {
      markDirty(slice)
      schedule(slice)
    }
})

/* ───────────── loading ───────────── */

interface ServerState {
  game: Game | null
  gameRev: number
  scores: Scores | null
  scoresRev: number
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const worthKeeping = (slice: Slice, v: unknown) => (slice === 'game' ? gameHasContent(v as Game) : scoresHaveContent(v as Scores))

/**
 * Bring in what changed on the server. On the first load of a window (`initial`) the server
 * wins, but a different local copy that the server never had is kept as a backup first.
 */
async function pull(initial: boolean) {
  const s = (await (await api('/state')).json()) as ServerState
  const known = readRevs()
  const st = useStore.getState()
  const patch: { game?: Game; scores?: Scores } = {}
  const revs: Partial<Revs> = {}
  const stash: { game?: Game; scores?: Scores } = {}
  for (const slice of SLICES) {
    const remote = s[slice]
    const rev = s[`${slice}Rev`]
    if (remote == null) {
      // nothing on the server yet: upload what this browser has, if it is worth keeping
      if (initial && !dirtyMark(slice) && worthKeeping(slice, st[slice])) markDirty(slice)
      continue
    }
    if (rev === known[slice]) continue // the server has not changed since we last synced
    const dirty = !!dirtyMark(slice)
    if (!initial && dirty) continue // our newer change is on its way up
    const local = st[slice]
    if ((dirty || !known[slice]) && !same(local, remote) && worthKeeping(slice, local)) Object.assign(stash, { [slice]: local })
    Object.assign(patch, { [slice]: remote })
    revs[slice] = rev
  }
  if (stash.game || stash.scores) addStash(stash)
  if (patch.game || patch.scores) {
    applyRemote(patch)
    for (const slice of SLICES) if (patch[slice]) clearDirty(slice)
  }
  writeRevs(revs)
  // FINAL-ONLY: make sure the final is playable and the projector is on it
  if (patch.game || initial) afterRemoteData()
}

async function poll() {
  if (!canUpload()) return
  try {
    const revs = (await (await api('/revs')).json()) as { gameRev: number; scoresRev: number }
    const srv = useCloud.getState().server
    if (srv && srv.db !== 'ok') setServer({ db: 'ok', dbError: null })
    const known = readRevs()
    if (SLICES.some((s) => revs[`${s}Rev`] !== known[s] && !dirtyMark(s))) await pull(false)
    for (const s of SLICES) if (dirtyMark(s) && !pushing[s]) schedule(s, 0)
    if (!hasUnsaved() && useCloud.getState().status === 'error') settled()
  } catch (e) {
    if (!(e instanceof AuthError)) fail(e)
  }
}

/* ───────────── start ───────────── */

let currentRole: Role = 'app'
let connecting: Promise<void> | null = null
let polling = false

/** 'api' — our server answers · 'none' — no server here (static host) · 'down' — try again */
async function health(): Promise<'api' | 'none' | 'down'> {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 10_000)
    const r = await fetch('api/health', { signal: ctrl.signal, cache: 'no-store' })
    clearTimeout(t)
    if (r.headers.get('content-type')?.includes('json')) {
      const h = await r.json()
      if (h?.ok) {
        setServer({ storage: h.storage, db: h.db })
        return 'api'
      }
    }
    return r.status >= 500 ? 'down' : 'none'
  } catch {
    return 'down'
  }
}

async function connect() {
  // 1. is our server there? (a sleeping free Render server takes up to a minute to wake up)
  let delay = 3000
  for (;;) {
    const h = await health()
    if (h === 'none') return void useCloud.setState({ mode: 'local' })
    if (h === 'api') break
    useCloud.setState({ mode: 'offline', status: 'error', error: describe(null) })
    await sleep(delay)
    delay = Math.min(20_000, delay * 1.5)
  }
  useCloud.setState({ mode: 'cloud' })
  // 2. load the server's copy (retried until it works; a wrong password shows the login screen)
  delay = 2000
  for (;;) {
    try {
      setServer((await (await api('/status')).json()) as ServerInfo)
      await pull(true)
      useCloud.setState({ needLogin: false, synced: true, error: null })
      break
    } catch (e) {
      if (e instanceof AuthError) return
      fail(e)
      await sleep(delay)
      delay = Math.min(20_000, delay * 1.5)
    }
  }
  // 3. upload what is waiting, then keep in step with other computers
  if (hasUnsaved()) for (const s of SLICES) schedule(s, 0)
  else settled()
  scheduleMediaSync(1500)
  if (!polling && currentRole === 'app') {
    polling = true
    window.setInterval(poll, 15_000)
    window.addEventListener('focus', () => void poll())
  }
}

export function initCloud(role: Role): Promise<void> {
  currentRole = role
  if (role === 'preview' || !location.protocol.startsWith('http')) {
    useCloud.setState({ mode: 'local' })
    return Promise.resolve()
  }
  connecting ??= connect().finally(() => (connecting = null))
  return connecting
}

window.addEventListener('online', () => {
  if (useCloud.getState().mode === 'cloud') void poll()
  else if (useCloud.getState().mode === 'offline') void initCloud(currentRole)
})
window.addEventListener('beforeunload', (e) => {
  if (canUpload() && hasUnsaved()) e.preventDefault()
})

export async function login(password: string, role: Role): Promise<'ok' | 'wrong' | 'wait' | 'offline'> {
  try {
    const r = await fetch('api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })
    if (r.status === 429) return 'wait'
    if (!r.ok) return 'wrong'
  } catch {
    return 'offline'
  }
  localStorage.setItem(KEY, password)
  useCloud.setState({ needLogin: false })
  void initCloud(role)
  return 'ok'
}

export function logout() {
  localStorage.removeItem(KEY)
  useCloud.setState({ needLogin: true, synced: false })
}

// another window logged in → this one follows
window.addEventListener('storage', (e) => {
  if (e.key === KEY && e.newValue && useCloud.getState().needLogin) {
    useCloud.setState({ needLogin: false })
    void initCloud(currentRole)
  }
  if (e.key === STASH) useCloud.setState({ stash: readList<StashEntry>(STASH) })
})
