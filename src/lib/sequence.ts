import { KIND_LABEL, mt } from './defaults'
import type { Block, Game, ID, Scene, Scores, Show, Stage } from './types'

/** One "slide" in the run of show. Next / Previous walk through these in order. */
export interface Step {
  key: string
  scene: Scene
  stageId: ID
  blockId: ID | null
  qIndex: number
  label: string
}

export const stepKey = (s: { scene: Scene; stageId: ID | null; blockId: ID | null; qIndex: number }) => {
  const noBlock = s.scene === 'title' || s.scene === 'teams' || s.scene === 'end'
  const noQ = noBlock || s.scene === 'block' || s.scene === 'recap' || s.scene === 'break'
  return `${s.scene}|${s.stageId ?? ''}|${noBlock ? '' : (s.blockId ?? '')}|${noQ ? 0 : s.qIndex}`
}

export function needsBlockIntro(stage: Stage, block: Block) {
  return stage.blocks.length > 1 || block.kind !== 'regular'
}

/* ───────────── final stage: the wheel ───────────── */

export const WHEEL_SECTORS = 12

/** One sector of the wheel: a regular question, or a whole blitz / superblitz block (qIndex = -1). */
export interface WheelItem {
  blockId: ID
  qIndex: number
}

export const isFinalStage = (stage: Stage | null | undefined) => stage?.format === 'final'

/**
 * FINAL-ONLY: the blitz is no longer played. A blitz block already in the saved data is kept
 * (nothing is deleted), but it isn't on the wheel, in the score or in the editor.
 */
export const isPlayed = (b: Block) => b.kind !== 'blitz'

export function wheelItems(stage: Stage): WheelItem[] {
  const out: WheelItem[] = []
  for (const b of stage.blocks) {
    if (!isPlayed(b)) continue
    if (b.kind === 'regular') b.questions.forEach((_, i) => out.push({ blockId: b.id, qIndex: i }))
    else if (b.questions.length) out.push({ blockId: b.id, qIndex: -1 })
  }
  return out
}

// FINAL-ONLY: one sector per item, so the wheel has no empty sector without the blitz
// (10 questions + superblitz = 11). Before: Math.max(WHEEL_SECTORS, wheelItems(stage).length)
export const wheelSectorCount = (stage: Stage) => Math.max(2, wheelItems(stage).length)

export const wheelPlayed = (scores: Scores | undefined, stageId: ID) => scores?.wheel?.[stageId] ?? []

export function buildSequence(game: Game, scores?: Scores): Step[] {
  const out: Step[] = []
  const push = (scene: Scene, stageId: ID, blockId: ID | null, qIndex: number, label: string) =>
    out.push({ key: stepKey({ scene, stageId, blockId, qIndex }), scene, stageId, blockId, qIndex, label })

  // FINAL-ONLY: only the final is played now (the first stage in the «final» format).
  // The other stages stay in the saved data but are skipped.
  const theFinal = game.stages.find(isFinalStage)
  for (const stage of game.stages) {
    if (stage !== theFinal) continue
    push('title', stage.id, null, 0, 'სათაური')
    push('teams', stage.id, null, 0, stage.teamIds.length === 1 ? 'გუნდი' : 'გუნდები')
    if (isFinalStage(stage)) {
      // order of questions is decided by the wheel, one spin at a time
      const items = wheelItems(stage)
      const played = wheelPlayed(scores, stage.id)
      played.forEach((itemIdx, round) => {
        push('wheel', stage.id, null, round, `ბზრიალა ${round + 1}`)
        const it = items[itemIdx]
        const block = it && stage.blocks.find((b) => b.id === it.blockId)
        if (!it || !block) return
        if (it.qIndex >= 0) {
          const num = questionNumber(stage, block.id, it.qIndex)
          push('question', stage.id, block.id, it.qIndex, `კითხვა ${num}`)
          push('answer', stage.id, block.id, it.qIndex, `პასუხი ${num}`)
          push('results', stage.id, block.id, it.qIndex, 'ანგარიში')
        } else {
          const n = block.questions.length
          push('block', stage.id, block.id, 0, block.title || KIND_LABEL[block.kind])
          for (let i = 0; i < n; i++) {
            push('question', stage.id, block.id, i, `${block.title || KIND_LABEL[block.kind]} · ${i + 1}`)
            push('answer', stage.id, block.id, i, `პასუხი ${i + 1}`)
          }
          push('results', stage.id, block.id, Math.max(0, n - 1), 'ანგარიში')
        }
      })
      if (played.length < items.length) push('wheel', stage.id, null, played.length, `ბზრიალა ${played.length + 1}`)
      // every sector played: the closing screen comes last
      else if (items.length) push('end', stage.id, null, 0, 'დასასრული')
      continue
    }
    // FINAL-ONLY: the regular format of the first and second days (questions → answers → results → break).
    // stage.blocks.forEach((block, bi) => {
    //   const n = block.questions.length
    //   if (needsBlockIntro(stage, block)) push('block', stage.id, block.id, 0, block.title || KIND_LABEL[block.kind])
    //   if (stage.answerMode === 'each') {
    //     for (let i = 0; i < n; i++) {
    //       push('question', stage.id, block.id, i, `კითხვა ${i + 1}`)
    //       push('answer', stage.id, block.id, i, `პასუხი ${i + 1}`)
    //     }
    //   } else {
    //     for (let i = 0; i < n; i++) push('question', stage.id, block.id, i, `კითხვა ${i + 1}`)
    //     for (let i = 0; i < n; i++) push('answer', stage.id, block.id, i, `პასუხი ${i + 1}`)
    //   }
    //   if (n > 1) push('recap', stage.id, block.id, 0, 'ყველა პასუხი')
    //   push('results', stage.id, block.id, Math.max(0, n - 1), 'შედეგები')
    //   if (bi < stage.blocks.length - 1) push('break', stage.id, block.id, 0, 'შესვენება')
    // })
  }
  return out
}

export function findStep(seq: Step[], show: Pick<Show, 'scene' | 'stageId' | 'blockId' | 'qIndex'>) {
  const k = stepKey(show)
  return seq.findIndex((s) => s.key === k)
}

export function getStage(game: Game, id: ID | null) {
  return game.stages.find((s) => s.id === id) ?? null
}

export function getBlock(game: Game, stageId: ID | null, blockId: ID | null) {
  const st = getStage(game, stageId)
  return st?.blocks.find((b) => b.id === blockId) ?? null
}

/** How many questions of this stage have been played up to (block, qIndex) inclusive. */
export function questionsPlayed(stage: Stage, blockId: ID | null, qIndex: number) {
  let n = 0
  for (const b of stage.blocks) {
    if (b.id === blockId) return n + Math.min(qIndex + 1, b.questions.length)
    n += b.questions.length
  }
  return n
}

/** Global number of a question inside its stage (1-based, continues across blocks of the same kind). */
export function questionNumber(stage: Stage, blockId: ID | null, qIndex: number) {
  let n = 0
  for (const b of stage.blocks) {
    if (b.id === blockId) return b.kind === 'regular' ? n + qIndex + 1 : qIndex + 1
    if (b.kind === 'regular') n += b.questions.length
  }
  return qIndex + 1
}

export function stageLabel(game: Game, stageId: ID | null, blockId?: ID | null) {
  const stage = getStage(game, stageId)
  if (!stage) return ''
  const block = blockId ? stage.blocks.find((b) => b.id === blockId) : null
  const parts = [stage.title]
  if (block && stage.blocks.length > 1) parts.push(block.title || KIND_LABEL[block.kind])
  return mt(parts.join(' · '))
}

/** Position in the run of show: the current step, or the one we will return to. */
export function positionIn(seq: Step[], show: Pick<Show, 'scene' | 'stageId' | 'blockId' | 'qIndex' | 'quick'> & { anchor?: string | null }) {
  const exact = show.quick ? -1 : findStep(seq, show)
  if (exact >= 0) return exact
  return seq.findIndex((s) => s.key === show.anchor)
}

/** Ids of the questions of a stage whose answer has been shown up to step `upto`. */
export function answeredUpTo(game: Game, seq: Step[], stageId: ID, upto: number) {
  const ids = new Set<ID>()
  seq.forEach((s, i) => {
    if (i > upto || s.stageId !== stageId || s.scene !== 'answer') return
    const q = getBlock(game, s.stageId, s.blockId)?.questions[s.qIndex]
    if (q) ids.add(q.id)
  })
  return ids
}
