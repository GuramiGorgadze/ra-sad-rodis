import type { Block, BlockKind, Game, Question, Scores, Show, SoundSettings, Stage, Team } from './types'

export function uid(prefix = ''): string {
  return prefix + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4)
}

export const KIND_LABEL: Record<BlockKind, string> = {
  regular: 'ტური',
  blitz: 'ბლიცი',
  superblitz: 'სუპერბლიცი',
}

export const KIND_DEFAULTS: Record<BlockKind, { count: number; timer: number }> = {
  regular: { count: 10, timer: 60 },
  blitz: { count: 3, timer: 20 },
  superblitz: { count: 3, timer: 20 },
}

export const DEFAULT_SOUNDS: SoundSettings = {
  intro: ['https://www.youtube.com/watch?v=MX4PNlPbKPQ'],
  answer: [
    'https://www.youtube.com/watch?v=ZXCtJ0Eqymc',
    'https://www.youtube.com/watch?v=J-6KJVCOnSE',
    'https://www.youtube.com/watch?v=JaZq-d7khgk',
    'https://www.youtube.com/watch?v=k96UFCx-pMQ',
  ],
  wheel: ['https://www.youtube.com/watch?v=h-28GKqBI8E'],
  // Left empty on purpose: paste your own link or upload an mp3 in the editor.
  // Until then a short synthesised chime / buzz is used instead.
  correct: [''],
  wrong: [''],
}

export const soundsOf = (g: Game): SoundSettings => ({ ...DEFAULT_SOUNDS, ...(g.settings.sounds ?? {}) })

export const WHEEL_DEFAULT = { min: 30, max: 45 }

export const EXPERTS_LABEL = 'მოაზროვნეები'
export const VIEWERS_LABEL = 'ტელემაყურებლები'

export function makeQuestion(timer = 60): Question {
  return {
    id: uid('q'),
    hostText: '',
    image: null,
    answerText: '',
    answerImage: null,
    answerVideo: null,
    comment: '',
    points: 1,
    timer,
  }
}

export function makeBlock(kind: BlockKind, title?: string, count?: number): Block {
  const d = KIND_DEFAULTS[kind]
  return {
    id: uid('b'),
    title: title ?? KIND_LABEL[kind],
    kind,
    questions: Array.from({ length: count ?? d.count }, () => makeQuestion(d.timer)),
  }
}

export function makeStage(title: string, teams: Team[], blocks: Block[]): Stage {
  return { id: uid('s'), title, teamIds: teams.map((t) => t.id), answerMode: 'each', blocks }
}

export function makeDefaultGame(): Game {
  // FINAL-ONLY: one team plays the final. Before: eight teams for the first and second days.
  // const teams: Team[] = Array.from({ length: 8 }, (_, i) => ({ id: uid('t'), name: `გუნდი ${i + 1}` }))
  const teams: Team[] = [{ id: uid('t'), name: 'გუნდი' }]
  return {
    version: 1,
    settings: {
      eventTitle: 'რა? სად? როდის?',
      eventSubtitle: 'სკოლის ინტელექტუალური თამაში',
      soundOn: true,
      volume: 0.8,
      stepwiseResults: false,
      breakMinutes: 10,
      musicOn: true,
      musicVolume: 0.6,
      sounds: structuredClone(DEFAULT_SOUNDS),
      wheelMin: WHEEL_DEFAULT.min,
      wheelMax: WHEEL_DEFAULT.max,
    },
    teams,
    stages: [
      // FINAL-ONLY: the first and second days are over.
      // makeStage('პირველი დღე', teams, [makeBlock('regular', 'ტური 1')]),
      // makeStage('მეორე დღე', teams.slice(0, 4), [makeBlock('regular', 'ტური 1')]),
      { ...makeStage('ფინალი', teams.slice(0, 1), [
        makeBlock('regular', 'ძირითადი ტური'),
        // FINAL-ONLY: the blitz is no longer played — makeBlock('blitz'),
        makeBlock('superblitz'),
      ]), format: 'final' },
    ],
  }
}

export const emptyScores = (): Scores => ({ marks: {}, adjust: {} })

export const idleTimer = { id: 0, duration: 60, endsAt: null, pausedLeft: null }

export function makeDefaultShow(game: Game): Show {
  return {
    scene: 'title',
    // FINAL-ONLY: start on the final (before: on the first stage)
    stageId: (game.stages.find((s) => s.format === 'final') ?? game.stages[0])?.id ?? null,
    blockId: null,
    qIndex: 0,
    reveal: -1,
    timer: { ...idleTimer },
    breakEndsAt: null,
  }
}

/** Mkhedruli → Mtavruli (Georgian capitals), done in JS so it never depends on browser casing rules. */
export function mt(s: string): string {
  let out = ''
  for (const ch of s) {
    const c = ch.codePointAt(0)!
    if (c >= 0x10d0 && c <= 0x10fa) out += String.fromCodePoint(c + 0x0bc0)
    else if (c >= 0x10fd && c <= 0x10ff) out += String.fromCodePoint(c + 0x0bc0)
    else out += ch.toUpperCase()
  }
  return out
}

/** "1 კითხვა", "10 კითხვა" — Georgian nouns stay singular after numerals. */
export const qCount = (n: number) => `${n} კითხვა`

/** Every uploaded file the game uses: pictures, answer videos and sound files. */
export function usedMediaIds(game: Game): string[] {
  const ids = new Set<string>()
  const isFile = (v: string | null | undefined): v is string => !!v && !/^https?:\/\//i.test(v.trim())
  for (const st of game.stages)
    for (const b of st.blocks)
      for (const q of b.questions) {
        if (q.image) ids.add(q.image)
        if (q.answerImage) ids.add(q.answerImage)
        if (isFile(q.answerVideo)) ids.add(q.answerVideo)
      }
  const s = game.settings.sounds
  if (s)
    for (const v of [...s.intro, ...s.answer, ...s.wheel, ...(s.correct ?? []), ...(s.wrong ?? [])])
      if (isFile(v)) ids.add(v.trim())
  return [...ids]
}
