import { isPlayed } from './sequence'
import type { Game, ID, Scores, Stage } from './types'

export interface Standing {
  teamId: ID
  name: string
  score: number
  correct: number
  adjust: number
  place: number
}

export function stageMax(stage: Stage) {
  return stage.blocks.reduce((sum, b) => sum + b.questions.reduce((s, q) => s + (q.points || 0), 0), 0)
}

export function standings(game: Game, scores: Scores, stageId: ID | null): Standing[] {
  const stage = game.stages.find((s) => s.id === stageId)
  if (!stage) return []
  const marks = scores.marks[stage.id] ?? {}
  const adjust = scores.adjust[stage.id] ?? {}
  const rows = stage.teamIds
    .map((tid) => game.teams.find((t) => t.id === tid))
    .filter((t): t is NonNullable<typeof t> => !!t)
    .map((team) => {
      let score = 0
      let correct = 0
      for (const b of stage.blocks)
        for (const q of b.questions)
          if (marks[q.id]?.[team.id]) {
            score += q.points || 0
            correct++
          }
      const adj = adjust[team.id] ?? 0
      return { teamId: team.id, name: team.name, score: score + adj, correct, adjust: adj, place: 0 }
    })
  // keep the configured team order for ties, so the list doesn't jump around
  const order = new Map(stage.teamIds.map((id, i) => [id, i]))
  rows.sort((a, b) => b.score - a.score || order.get(a.teamId)! - order.get(b.teamId)!)
  rows.forEach((r, i) => {
    r.place = i > 0 && rows[i - 1].score === r.score ? rows[i - 1].place : i + 1
  })
  return rows
}

/* ───────────── final stage: experts vs viewers ───────────── */

export const VIEWERS_ID = '__viewers'

/**
 * Score of the final: one point per regular question, one per whole superblitz
 * (experts get it only when every question of the block was answered correctly).
 * Only questions whose answer has already been shown (`answered`) count.
 */
export function finalScore(stage: Stage, scores: Scores, answered: Set<ID>) {
  const teamId = stage.teamIds[0]
  const marks = scores.marks[stage.id] ?? {}
  const ok = (qid: ID) => !!(teamId && marks[qid]?.[teamId])
  let experts = 0
  let viewers = 0
  for (const b of stage.blocks) {
    if (!isPlayed(b)) continue
    if (b.kind === 'regular') {
      for (const q of b.questions) if (answered.has(q.id)) ok(q.id) ? experts++ : viewers++
    } else if (b.questions.length) {
      const shown = b.questions.filter((q) => answered.has(q.id))
      // one wrong answer loses the whole blitz — even if its other questions are skipped
      if (shown.some((q) => !ok(q.id))) viewers++
      else if (shown.length === b.questions.length) experts++
    }
  }
  const adj = scores.adjust[stage.id] ?? {}
  return { experts: experts + (teamId ? (adj[teamId] ?? 0) : 0), viewers: viewers + (adj[VIEWERS_ID] ?? 0) }
}
