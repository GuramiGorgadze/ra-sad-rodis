export type ID = string

export interface Team {
  id: ID
  name: string
}

export interface Question {
  id: ID
  /** Text only the host sees (to read aloud). Never projected. */
  hostText: string
  /** Picture shown on the projector together with the question number. */
  image: ID | null
  answerText: string
  answerImage: ID | null
  /** Optional explanation shown under the answer. */
  comment: string
  /** Video for the answer: an uploaded file (media id) or a link (YouTube or direct .mp4). */
  answerVideo?: string | null
  points: number
  /** Seconds for the discussion timer. */
  timer: number
}

export type BlockKind = 'regular' | 'blitz' | 'superblitz'

export interface Block {
  id: ID
  title: string
  kind: BlockKind
  questions: Question[]
}

export type AnswerMode = 'each' | 'end'

/** 'final' — one team against the viewers (scoreboard like on TV) with the spinning wheel. */
export type StageFormat = 'standard' | 'final'

export interface Stage {
  id: ID
  title: string
  teamIds: ID[]
  /** 'each' — answer right after every question; 'end' — all answers after the block. */
  answerMode: AnswerMode
  blocks: Block[]
  format?: StageFormat
  /** Labels on the final scoreboard. */
  expertsLabel?: string
  viewersLabel?: string
}

/** A sound source: a link (YouTube or a direct audio file) or an uploaded file (media id). */
export interface SoundSettings {
  /** Plays until the first question of a stage is asked. */
  intro: string[]
  /** Played in turn from an answer until the next question. */
  answer: string[]
  /** Plays while the wheel spins. */
  wheel: string[]
  /** Short sting when the point goes to the experts (final stage). */
  correct: string[]
  /** Short sting when the point goes to the viewers (final stage). */
  wrong: string[]
}

export interface Settings {
  eventTitle: string
  eventSubtitle: string
  soundOn: boolean
  volume: number
  /** Results reveal row by row (last place first) with the Next button. */
  stepwiseResults: boolean
  breakMinutes: number
  /** Background music (intro / after answers / wheel). */
  musicOn?: boolean
  musicVolume?: number
  sounds?: SoundSettings
  /** Wheel spin length range in seconds. */
  wheelMin?: number
  wheelMax?: number
}

export interface Game {
  version: 1
  settings: Settings
  teams: Team[]
  stages: Stage[]
}

/** scores[stageId][questionId][teamId] = true when the team answered correctly. */
export interface Scores {
  marks: Record<ID, Record<ID, Record<ID, boolean>>>
  /** Manual +/- adjustments per stage per team. */
  adjust: Record<ID, Record<ID, number>>
  /** wheel[stageId] = wheel items (sector numbers − 1) in the order they were played. */
  wheel?: Record<ID, number[]>
}

export type Scene =
  | 'title'
  | 'teams'
  | 'block'
  | 'question'
  | 'answer'
  | 'recap'
  | 'results'
  | 'break'
  | 'blank'
  | 'wheel'

export interface TimerState {
  /** Increments every time a timer is (re)started — used to trigger sounds once. */
  id: number
  duration: number
  /** Epoch ms when it will hit zero, or null when paused / idle. */
  endsAt: number | null
  /** Remaining ms while paused. null when idle or running. */
  pausedLeft: number | null
}

export interface Show {
  scene: Scene
  stageId: ID | null
  blockId: ID | null
  qIndex: number
  /** Number of result rows revealed (counted from the bottom). -1 = all. */
  reveal: number
  timer: TimerState
  breakEndsAt: number | null
  /** true while a quick screen (results, blank…) is shown outside the run of show */
  quick?: boolean
  /** Last spin of the wheel (the arrow rests at `to` afterwards). */
  wheel?: WheelSpin | null
  /** Commands for the answer video, sent from the control panel. */
  video?: { rev: number; action: 'play' | 'pause' | 'restart' } | null
  /** Last verdict sent from the control panel: plays a sting and stamps the screen. */
  verdict?: Verdict | null
  /**
   * Next was pressed on a question whose timer had not run out: the step stays put and the
   * operator is warned. A second press on the same step within a few seconds moves on.
   */
  guard?: { key: string; at: number } | null
}

/** Who won the point of the current question in the final. */
export interface Verdict {
  /** Increments with every press, so the same verdict can be sent twice. */
  rev: number
  side: 'experts' | 'viewers'
  /** Epoch ms — the stamp fades by itself a few seconds later. */
  at: number
}

export interface WheelSpin {
  id: number
  stageId: ID
  /** Wheel step (round) this spin belongs to. */
  round: number
  startAt: number
  /** ms */
  duration: number
  /** Arrow angle in degrees, 0 = top, clockwise. */
  from: number
  to: number
  /** Sector the arrow stopped on. */
  land: number
  /** Sector that is played (the next free one clockwise when `land` was already played). */
  target: number
}
