import { KIND_DEFAULTS, KIND_LABEL, makeDefaultShow, makeQuestion } from './defaults'
import { isFinalStage } from './sequence'
import type { Block, BlockKind, Game, ID, Question, Scene, Scores, Show, Stage } from './types'

/*
 * FINAL-ONLY: the first and second days are over, only the final is played now.
 * The other stages stay in the saved data (nothing is deleted), but the app only shows
 * and plays the final: the wheel («ბზრიალა») and the experts : viewers score («ანგარიში»).
 */

/** The stage that is played: the first stage in the «final» format. */
export const finalStage = (game: Game): Stage | null => game.stages.find(isFinalStage) ?? null

/** The superblitz: one sector of the wheel, with this many questions. */
export const BLITZ_SIZE = 3
// FINAL-ONLY: the blitz was dropped from the final — before: ['blitz', 'superblitz']
const BLITZ_KINDS: BlockKind[] = ['superblitz']

const BLOCK_TITLE: Record<BlockKind, string> = { regular: 'კითხვები', blitz: KIND_LABEL.blitz, superblitz: KIND_LABEL.superblitz }

// Everything added here gets an id made from the stage id, so every window and every computer
// that fixes up the same data ends up with exactly the same result (no conflicting saves).
const fixedQuestion = (id: string, timer: number): Question => ({ ...makeQuestion(timer), id })

function freeId(base: string, taken: Set<string>) {
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
  taken.add(id)
  return id
}

function allIds(game: Game) {
  const ids = new Set<string>()
  for (const s of game.stages)
    for (const b of s.blocks) {
      ids.add(b.id)
      for (const q of b.questions) ids.add(q.id)
    }
  return ids
}

function fixedBlock(stageId: ID, kind: BlockKind, taken: Set<string>): Block {
  const id = freeId(`${stageId}-${kind}`, taken)
  const d = KIND_DEFAULTS[kind]
  return {
    id,
    title: BLOCK_TITLE[kind],
    kind,
    questions: Array.from({ length: d.count }, (_, i) => fixedQuestion(freeId(`${id}-q${i + 1}`, taken), d.timer)),
  }
}

/**
 * Makes sure the game has a final that can be played:
 *  • a stage in the «final» format (a stage called «ფინალი…» is switched to it, or one is added),
 *  • exactly one team in it (it plays against the viewers),
 *  • questions for the wheel, plus a superblitz with 3 questions (the blitz is no longer played).
 * Returns the very same object when nothing had to change.
 */
export function ensureFinal(game: Game): Game {
  if (!game || !Array.isArray(game.stages)) return game
  const g: Game = structuredClone(game)
  g.teams ??= []
  const taken = allIds(g)

  let stage = g.stages.find(isFinalStage)
  if (!stage) {
    stage = g.stages.find((s) => /ფინალ/i.test(s.title ?? ''))
    if (stage) stage.format = 'final'
    else {
      stage = { id: freeId('s-final', taken), title: 'ფინალი', teamIds: [], answerMode: 'each', blocks: [], format: 'final' }
      g.stages.push(stage)
    }
  }

  const known = new Set(g.teams.map((t) => t.id))
  stage.teamIds = (stage.teamIds ?? []).filter((id) => known.has(id)).slice(0, 1)
  if (!stage.teamIds.length) {
    let team = g.teams[0]
    if (!team) {
      team = { id: 't-final', name: 'გუნდი' }
      g.teams.push(team)
    }
    stage.teamIds = [team.id]
  }

  stage.blocks ??= []
  if (!stage.blocks.some((b) => b.kind === 'regular')) stage.blocks.unshift(fixedBlock(stage.id, 'regular', taken))
  for (const kind of BLITZ_KINDS) {
    let block = stage.blocks.find((b) => b.kind === kind)
    if (!block) {
      block = fixedBlock(stage.id, kind, taken)
      stage.blocks.push(block)
    }
    for (let i = block.questions.length; i < BLITZ_SIZE; i++)
      block.questions.push(fixedQuestion(freeId(`${block.id}-q${i + 1}`, taken), KIND_DEFAULTS[kind].timer))
  }

  return JSON.stringify(g) === JSON.stringify(game) ? game : g
}

/** Screens of the first and second days that the final doesn't have. */
const NOT_IN_FINAL: Scene[] = ['recap', 'break']

/** The projector always stays on the final: anything else goes back to the final's title. */
export function showOnFinal<T extends Show>(show: T, game: Game): T {
  const f = finalStage(game)
  if (!f || (show.stageId === f.id && !NOT_IN_FINAL.includes(show.scene))) return show
  return { ...show, ...makeDefaultShow(game), stageId: f.id, quick: false, wheel: null, verdict: null, anchor: null }
}

/** Start the final again: no sector played, 0 : 0. Questions and answers stay. */
export function clearFinalProgress(scores: Scores, stageId: ID) {
  delete scores.marks[stageId]
  delete scores.adjust[stageId]
  if (scores.wheel) delete scores.wheel[stageId]
}

/** Uploaded files the final needs: pictures, answer videos, and the music / sound files. */
export function finalMediaIds(game: Game): string[] {
  const ids = new Set<string>()
  const isFile = (v: string | null | undefined): v is string => !!v && !/^https?:\/\//i.test(v.trim())
  for (const st of game.stages.filter(isFinalStage))
    for (const b of st.blocks)
      for (const q of b.questions) {
        if (q.image) ids.add(q.image)
        if (q.answerImage) ids.add(q.answerImage)
        if (isFile(q.answerVideo)) ids.add(q.answerVideo)
      }
  const s = game.settings.sounds
  if (s)
    for (const v of [...(s.intro ?? []), ...(s.answer ?? []), ...(s.wheel ?? []), ...(s.correct ?? []), ...(s.wrong ?? [])])
      if (isFile(v)) ids.add(v.trim())
  return [...ids]
}

/** Something worth keeping (a question with any text, picture or video). */
export function gameHasContent(game: Game | null | undefined) {
  return !!game?.stages?.some((s) =>
    s.blocks?.some((b) => b.questions?.some((q) => q.hostText?.trim() || q.answerText?.trim() || q.comment?.trim() || q.image || q.answerImage || q.answerVideo)),
  )
}

export function scoresHaveContent(scores: Scores | null | undefined) {
  const any = (o: object | undefined) => !!o && Object.values(o).some((v) => v && (Array.isArray(v) ? v.length : Object.keys(v).length))
  return !!scores && (any(scores.marks) || any(scores.adjust) || any(scores.wheel))
}
