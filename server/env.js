// Where the server finds its settings, so that a small slip in Render's settings doesn't quietly
// turn MongoDB off (the data then lands on Render's temporary disk and is lost on a restart):
//   • environment variables (Render → the service → Environment), and
//   • Render «Secret Files» (/etc/secrets/…) and a .env file next to package.json.
// Real environment variables always win. Values are never logged or sent to the browser:
// the editor only gets variable names, to say what the server can and can't see.
//
// Import this first: it fills process.env before the other modules read it.
import fs from 'node:fs'
import path from 'node:path'

const STARTED_AT = new Date().toISOString()
const SECRETS = '/etc/secrets'

/** KEY=value lines (optional `export`, quotes and # comments), as in a .env file. */
function parseDotenv(text) {
  const out = {}
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (!m) continue
    let v = m[2]
    if (/^(['"]).*\1$/s.test(v)) v = v.slice(1, -1)
    else v = v.replace(/\s+#.*$/, '')
    out[m[1]] = v
  }
  return out
}

const read = (file) => {
  try {
    const st = fs.statSync(file)
    return st.isFile() && st.size < 64 * 1024 ? fs.readFileSync(file, 'utf8') : null
  } catch {
    return null
  }
}

/** Files that settings were taken from (for the log). */
export const settingsFiles = []

function useSetting(name, value, file) {
  if (process.env[name] !== undefined && process.env[name] !== '') return
  process.env[name] = value
  if (!settingsFiles.includes(file)) settingsFiles.push(file)
}

// a .env file: Render Secret File «.env» (in /etc/secrets and next to the app) or a local one
for (const file of [path.join(SECRETS, '.env'), path.resolve('.env')]) {
  const text = read(file)
  if (text != null) for (const [k, v] of Object.entries(parseDotenv(text))) useSetting(k, v, file)
}

// a Secret File per variable, e.g. /etc/secrets/MONGODB_URI that holds just the address
let secretNames = []
try {
  secretNames = fs.readdirSync(SECRETS)
} catch {
  // not on Render, or no secret files
}
for (const name of secretNames) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) continue
  const value = read(path.join(SECRETS, name))?.trim()
  if (value && !value.includes('\n')) useSetting(name, value, path.join(SECRETS, name))
}

/* ───────────── the MongoDB address ───────────── */

// The documented name first, then names often used instead (in any letter case).
const MONGO_NAMES = ['MONGODB_URI', 'MONGODB_URL', 'MONGO_URI', 'MONGO_URL', 'MONGODB_CONNECTION_STRING', 'MONGO_CONNECTION_STRING', 'DATABASE_URL', 'DB_URI', 'DB_URL', 'MONGODB', 'MONGO']

/** Without spaces around it and without quotes (copied from a .env file). */
const clean = (v) =>
  String(v ?? '')
    .trim()
    .replace(/^(['"])(.*)\1$/s, '$2')
    .trim()
const isMongo = (v) => /^mongodb(\+srv)?:\/\//i.test(v)

/**
 * The MongoDB address and the variable it came from: a mongodb:// address under the usual names
 * first, then under any name. If none, MONGODB_URI as it is: the connection then says what is
 * wrong with it.
 */
export function findMongoUri(env = process.env) {
  const vars = Object.entries(env).map(([key, v]) => ({ key, name: key.trim().toUpperCase(), value: clean(v) }))
  for (const name of MONGO_NAMES) {
    const hit = vars.find((x) => x.name === name && isMongo(x.value))
    if (hit) return { uri: hit.value, from: hit.key }
  }
  const any = vars.find((x) => isMongo(x.value))
  if (any) return { uri: any.value, from: any.key }
  const exact = vars.find((x) => x.key === 'MONGODB_URI' && x.value)
  return exact ? { uri: exact.value, from: exact.key } : { uri: null, from: null }
}

/**
 * For the editor when no MongoDB address was found: names of variables that look related
 * (never their values) and which Render service answered and since when. That tells apart a
 * misnamed variable, one on another service or in an unlinked Environment Group, and one saved
 * without a redeploy.
 */
export function setupInfo(env = process.env) {
  const related = Object.keys(env)
    .filter((k) => !/^(RENDER|npm_)/i.test(k) && /mongo|atlas|database|connection|(^|_)db(_|$)|^\s*ur[il]\s*$/i.test(k))
    .map((k) => k.trim())
    .slice(0, 12)
  return {
    related,
    emptyUri: 'MONGODB_URI' in env && !clean(env.MONGODB_URI),
    service: env.RENDER_SERVICE_NAME || null,
    branch: env.RENDER_GIT_BRANCH || null,
    commit: env.RENDER_GIT_COMMIT ? env.RENDER_GIT_COMMIT.slice(0, 7) : null,
    startedAt: STARTED_AT,
  }
}
