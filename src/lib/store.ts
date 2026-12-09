import { create } from 'zustand'
import { emptyScores, idleTimer, makeDefaultGame, makeDefaultShow, WHEEL_DEFAULT } from './defaults'
import { clearFinalProgress, ensureFinal, finalStage, showOnFinal } from './final'
import { buildSequence, findStep, getBlock, getStage, isFinalStage, stepKey, wheelItems, wheelPlayed, wheelSectorCount, type Step } from './sequence'
import type { Game, ID, Scores, Show } from './types'

/*
 * All windows (projector, control panel, editor, preview) share state through localStorage.
 * A write in one window fires a `storage` event in every other window of the same browser,
 * which we apply straight into the store. Three separate keys keep editor typing and
 * live scoring from overwriting each other.
 */
const KEYS = { game: 'rsr:game:v1', scores: 'rsr:scores:v1', show: 'rsr:show:v1' } as const
type Slice = keyof typeof KEYS

export interface State {
  game: Game
  scores: Scores
  show: Show & { anchor: string | null }
  storageError: string | null
}

function load<T>(key: string, fallback: () => T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return JSON.parse(raw) as T
  } catch {
    /* ignore corrupt data */
  }
  return fallback()
}

// FINAL-ONLY: the saved game is checked for a playable final (with blitz and superblitz),
// and the projector is moved onto the final if it was left on an older stage.
const loadedGame = load<Game>(KEYS.game, makeDefaultGame)
const game0 = ensureFinal(loadedGame)
const scores0 = load<Scores>(KEYS.scores, emptyScores)
const loadedShow = load<State['show']>(KEYS.show, () => ({ ...makeDefaultShow(game0), anchor: null }))
const show0 = showOnFinal(loadedShow, game0)

export const useStore = create<State>(() => ({ game: game0, scores: scores0, show: show0, storageError: null }))

const lastWritten: Record<string, string> = {}

function persist(slice: Slice, value: unknown) {
  const key = KEYS[slice]
  const raw = JSON.stringify(value)
  if (lastWritten[key] === raw) return
  lastWritten[key] = raw
  try {
    localStorage.setItem(key, raw)
    if (useStore.getState().storageError) useStore.setState({ storageError: null })
  } catch (e) {
    useStore.setState({ storageError: String(e) })
  }
}

// Write the starting state right away, so a second window opened later gets the same
// (randomly generated) ids instead of inventing its own default game.
for (const k of Object.keys(KEYS) as Slice[]) {
  if (localStorage.getItem(KEYS[k]) == null) persist(k, useStore.getState()[k])
  else lastWritten[KEYS[k]] = localStorage.getItem(KEYS[k])!
}
if (game0 !== loadedGame) persist('game', game0)
if (show0 !== loadedShow) persist('show', show0)

useStore.subscribe((s, p) => {
  if (s.game !== p.game) persist('game', s.game)
  if (s.scores !== p.scores) persist('scores', s.scores)
  if (s.show !== p.show) persist('show', s.show)
})

/* Updates that came from another window or from the server must not be saved back again. */
let remote = false
export const isRemoteUpdate = () => remote
export function applyRemote(patch: Partial<State>) {
  remote = true
  try {
    useStore.setState(patch)
  } finally {
    remote = false
  }
}

window.addEventListener('storage', (e) => {
  if (e.key === null) {
    // localStorage.clear() in another window
    location.reload()
    return
  }
  const slice = (Object.keys(KEYS) as Slice[]).find((k) => KEYS[k] === e.key)
  if (!slice || e.newValue == null) return
  lastWritten[e.key] = e.newValue
  try {
    applyRemote({ [slice]: JSON.parse(e.newValue) } as Partial<State>)
  } catch {
    /* ignore */
  }
})

/* ───────────── helpers ───────────── */

const clone = <T,>(v: T): T => structuredClone(v)

export function updateGame(fn: (g: Game) => void) {
  const g = clone(useStore.getState().game)
  fn(g)
  useStore.setState({ game: g })
}

export function updateScores(fn: (s: Scores) => void) {
  const s = clone(useStore.getState().scores)
  fn(s)
  useStore.setState({ scores: s })
}

export function setShow(patch: Partial<State['show']>) {
  useStore.setState((st) => ({ show: { ...st.show, ...patch } }))
}

export function replaceAll(game: Game, scores: Scores) {
  const g = ensureFinal(game)
  useStore.setState({ game: g, scores, show: { ...makeDefaultShow(g), anchor: null } })
}

/**
 * After a game came from the server: the same check as on loading. A fix-up is a normal
 * change, so it is saved and uploaded like any edit.
 */
export function afterRemoteData() {
  const { game, show } = useStore.getState()
  const g = ensureFinal(game)
  if (g !== game) useStore.setState({ game: g })
  const sh = showOnFinal(show, g)
  if (sh !== show) useStore.setState({ show: sh })
}

/** Play the final from the start: every sector free again, 0 : 0, the projector on the title. */
export function resetFinal() {
  const { game, show } = useStore.getState()
  const stage = finalStage(game)
  if (!stage) return
  updateScores((s) => clearFinalProgress(s, stage.id))
  useStore.setState({
    show: { ...makeDefaultShow(game), stageId: stage.id, timer: { ...idleTimer, id: show.timer.id + 1 }, wheel: null, verdict: null, anchor: null },
  })
}

/* ───────────── navigation ───────────── */

export function sequence(): Step[] {
  const { game, scores } = useStore.getState()
  return buildSequence(game, scores)
}

function questionTimer(stageId: ID | null, blockId: ID | null, qIndex: number) {
  const b = getBlock(useStore.getState().game, stageId, blockId)
  return b?.questions[qIndex]?.timer ?? 60
}

/** Show a step on the projector. */
export function goTo(step: Pick<Step, 'scene' | 'stageId' | 'blockId' | 'qIndex'>, opts: { anchor?: boolean } = {}) {
  const { show, game } = useStore.getState()
  // coming back to the same question (e.g. from a blank screen) keeps its running timer
  const sameQuestion = step.scene === 'question' && show.blockId === step.blockId && show.qIndex === step.qIndex
  const timer = sameQuestion
    ? show.timer
    : { ...idleTimer, id: show.timer.id, duration: questionTimer(step.stageId, step.blockId, step.qIndex) }
  const stage = getStage(game, step.stageId)
  // the final's scoreboard has no rows to reveal one by one
  const reveal = step.scene === 'results' && game.settings.stepwiseResults && !isFinalStage(stage) ? 0 : -1
  setShow({
    scene: step.scene,
    stageId: step.stageId,
    blockId: step.blockId,
    qIndex: step.qIndex,
    timer,
    reveal: step.scene === 'results' && stage ? reveal : -1,
    anchor: opts.anchor === false ? show.anchor : stepKey(step),
    quick: false,
    // verdict stays: it names its question, so «არასწორია» still shows on the answer screen
    ...(step.scene === 'break' && show.scene !== 'break'
      ? { breakEndsAt: game.settings.breakMinutes > 0 ? Date.now() + game.settings.breakMinutes * 60_000 : null }
      : {}),
  })
}

/** Index of the current step, or of the step we will return to. */
export function currentIndex(seq = sequence()) {
  const { show } = useStore.getState()
  const exact = show.quick ? -1 : findStep(seq, show)
  if (exact >= 0) return { index: exact, exact: true }
  const anchor = seq.findIndex((s) => s.key === show.anchor)
  return { index: anchor, exact: false }
}

export function next() {
  const { show, game } = useStore.getState()
  // the wheel: first press spins it, the press after it has stopped moves on
  if (show.scene === 'wheel' && !show.quick) {
    const state = wheelState()
    if (state === 'ready') return spinWheel()
    if (state === 'spinning') return
  }
  const seq = sequence()
  // reveal results row by row first
  if (show.scene === 'results' && show.reveal >= 0) {
    const stage = getStage(game, show.stageId)
    if (stage && show.reveal < stage.teamIds.length) {
      setShow({ reveal: show.reveal + 1 })
      return
    }
  }
  const { index, exact } = currentIndex(seq)
  if (!exact && index >= 0) return goTo(seq[index])
  const target = seq[Math.min(seq.length - 1, index + 1)]
  if (!target) return
  // a question can't be left before its time has run out
  if (target !== seq[index] && pendingTimer()) return
  goTo(target)
}

/**
 * State of the timer of the question on screen when it has not run out yet
 * ('idle' — never started), or null when it is fine to move on.
 */
export function pendingTimer(now = Date.now()): 'idle' | 'running' | 'paused' | null {
  const { show } = useStore.getState()
  if (show.scene !== 'question' || show.quick) return null
  const t = show.timer
  if (t.endsAt != null) return t.endsAt > now ? 'running' : null
  if (t.pausedLeft != null) return t.pausedLeft > 0 ? 'paused' : null
  return 'idle'
}

/** Leave a quick screen and go back to the run-of-show position. */
export function resume() {
  const seq = sequence()
  const { index } = currentIndex(seq)
  if (index >= 0) goTo(seq[index])
}

export function prev() {
  const seq = sequence()
  const { index, exact } = currentIndex(seq)
  if (!exact && index >= 0) return goTo(seq[index])
  const target = seq[Math.max(0, index - 1)]
  if (target) goTo(target)
}

/** Quick scenes (results, break, blank...) that don't move the run-of-show position. */
export function showScene(scene: Show['scene']) {
  // «all answers» would give away the answer of the question still on screen
  if (scene === 'recap' && pendingTimer()) return
  const { show, game } = useStore.getState()
  const stageId = show.stageId ?? finalStage(game)?.id ?? game.stages[0]?.id ?? null
  const patch: Partial<State['show']> = { scene, stageId, quick: true }
  if (scene === 'results') patch.reveal = game.settings.stepwiseResults && !isFinalStage(getStage(game, stageId)) ? 0 : -1
  if (scene === 'question' || scene === 'answer') {
    patch.blockId = show.blockId ?? getStage(game, stageId)?.blocks[0]?.id ?? null
  }
  setShow(patch)
}

/* ───────────── timer ───────────── */

export function startTimer(seconds?: number) {
  const { show } = useStore.getState()
  const duration = seconds ?? show.timer.duration ?? 60
  setShow({ timer: { id: show.timer.id + 1, duration, endsAt: Date.now() + duration * 1000, pausedLeft: null } })
}

export function pauseTimer() {
  const t = useStore.getState().show.timer
  if (t.endsAt == null) return
  setShow({ timer: { ...t, endsAt: null, pausedLeft: Math.max(0, t.endsAt - Date.now()) } })
}

export function resumeTimer() {
  const t = useStore.getState().show.timer
  if (t.pausedLeft == null) return
  setShow({ timer: { ...t, endsAt: Date.now() + t.pausedLeft, pausedLeft: null } })
}

export function toggleTimer() {
  const t = useStore.getState().show.timer
  if (t.endsAt != null && t.endsAt > Date.now()) pauseTimer()
  else if (t.pausedLeft != null && t.pausedLeft > 0) resumeTimer()
  else startTimer()
}

export function addTime(seconds: number) {
  const t = useStore.getState().show.timer
  if (t.endsAt != null) {
    const base = Math.max(t.endsAt, Date.now())
    setShow({ timer: { ...t, endsAt: base + seconds * 1000, duration: t.duration + seconds } })
  } else if (t.pausedLeft != null) {
    setShow({ timer: { ...t, pausedLeft: t.pausedLeft + seconds * 1000, duration: t.duration + seconds } })
  } else {
    startTimer(seconds)
  }
}

/**
 * Skip the question's time: it counts as run out at once, so «Next» can go on to the answer.
 * A new timer id, so the "time is up" sound doesn't play.
 */
export function skipTimer() {
  const t = useStore.getState().show.timer
  setShow({ timer: { id: t.id + 1, duration: t.duration, endsAt: Date.now(), pausedLeft: null } })
}

export function resetTimer() {
  const t = useStore.getState().show.timer
  setShow({ timer: { ...t, endsAt: null, pausedLeft: null } })
}

export function startBreak(minutes: number) {
  setShow({ scene: 'break', quick: true, breakEndsAt: minutes > 0 ? Date.now() + minutes * 60_000 : null })
}

/* ───────────── scoring ───────────── */

export function setMark(stageId: ID, qid: ID, teamId: ID, value: boolean) {
  updateScores((s) => {
    s.marks[stageId] ??= {}
    s.marks[stageId][qid] ??= {}
    if (value) s.marks[stageId][qid][teamId] = true
    else delete s.marks[stageId][qid][teamId]
  })
}

export function bumpAdjust(stageId: ID, teamId: ID, delta: number) {
  updateScores((s) => {
    s.adjust[stageId] ??= {}
    s.adjust[stageId][teamId] = (s.adjust[stageId][teamId] ?? 0) + delta
    if (s.adjust[stageId][teamId] === 0) delete s.adjust[stageId][teamId]
  })
}

/* ───────────── final stage: who won the point ───────────── */

/**
 * The host's verdict for the question on screen: marks it for the experts (or leaves it
 * to the viewers) and remembers the press so the control panel can highlight the button.
 */
export function callVerdict(side: 'experts' | 'viewers') {
  const { game, show } = useStore.getState()
  const stage = getStage(game, show.stageId)
  const q = getBlock(game, show.stageId, show.blockId)?.questions[show.qIndex]
  if (!stage || !q) return
  const teamId = stage.teamIds[0]
  if (teamId) setMark(stage.id, q.id, teamId, side === 'experts')
  setShow({ verdict: { rev: (show.verdict?.rev ?? 0) + 1, side, at: Date.now(), qid: q.id } })
}

/** Forget the last verdict without changing the score. */
export function clearVerdict() {
  if (useStore.getState().show.verdict) setShow({ verdict: null })
}

/* ───────────── the wheel (final stage) ───────────── */

/** 'ready' — not spun yet for this step, 'spinning', 'done' — stopped, 'none' — not on a wheel step. */
export function wheelState(now = Date.now()): 'none' | 'ready' | 'spinning' | 'done' {
  const { show, scores } = useStore.getState()
  if (show.scene !== 'wheel' || !show.stageId) return 'none'
  const played = wheelPlayed(scores, show.stageId)
  if (show.qIndex >= played.length) return 'ready'
  const w = show.wheel
  if (w && w.stageId === show.stageId && w.round === show.qIndex && now < w.startAt + w.duration) return 'spinning'
  return 'done'
}

export function spinWheel() {
  const { game, scores, show } = useStore.getState()
  const stage = getStage(game, show.stageId)
  if (show.scene !== 'wheel' || !stage || !isFinalStage(stage)) return
  const played = wheelPlayed(scores, stage.id)
  if (show.qIndex < played.length) return
  const items = wheelItems(stage)
  const n = wheelSectorCount(stage)
  if (played.length >= items.length) return
  const min = Math.max(3, game.settings.wheelMin ?? WHEEL_DEFAULT.min)
  const max = Math.max(min, game.settings.wheelMax ?? WHEEL_DEFAULT.max)
  const duration = Math.round((min + Math.random() * (max - min)) * 1000)
  const land = Math.floor(Math.random() * n)
  let target = land
  for (let k = 0; k < n; k++) {
    const i = (land + k) % n
    if (i < items.length && !played.includes(i)) {
      target = i
      break
    }
  }
  const from = show.wheel?.to ?? 0
  const seg = 360 / n
  const want = (land + 0.18 + Math.random() * 0.64) * seg
  const base = ((from % 360) + 360) % 360
  const turns = Math.max(6, Math.round((duration / 1000) * 0.55))
  const to = from + turns * 360 + ((want - base + 360) % 360)
  updateScores((s) => {
    s.wheel ??= {}
    s.wheel[stage.id] = [...played, target]
  })
  setShow({
    wheel: { id: (show.wheel?.id ?? 0) + 1, stageId: stage.id, round: show.qIndex, startAt: Date.now() + 250, duration, from, to, land, target },
  })
}

export function finishSpin() {
  const w = useStore.getState().show.wheel
  if (!w) return
  setShow({ wheel: { ...w, startAt: Date.now() - w.duration } })
}

export function undoSpin() {
  const { show, scores } = useStore.getState()
  if (show.scene !== 'wheel' || !show.stageId) return
  const played = wheelPlayed(scores, show.stageId)
  if (played.length !== show.qIndex + 1) return
  updateScores((s) => {
    s.wheel ??= {}
    s.wheel[show.stageId!] = played.slice(0, -1)
  })
  const w = show.wheel
  if (w && w.round === show.qIndex) setShow({ wheel: { ...w, to: w.from, startAt: 0, duration: 0 } })
}

export function resetWheel(stageId: string) {
  updateScores((s) => {
    if (s.wheel) delete s.wheel[stageId]
  })
}

/* ───────────── answer video ───────────── */

export function videoCommand(action: 'play' | 'pause' | 'restart') {
  const v = useStore.getState().show.video
  setShow({ video: { rev: (v?.rev ?? 0) + 1, action } })
}
