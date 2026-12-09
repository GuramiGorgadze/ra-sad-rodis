import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Caps, CountUp, StoredImage } from '../components/bits'
import { Mark, SectorRing, TimerArc } from '../components/Ring'
import { EXPERTS_LABEL, KIND_LABEL, mt, qCount, VIEWERS_LABEL } from '../lib/defaults'
import { useImageUrl } from '../lib/media'
import { isLink, youtubeId, youtubeStart } from '../lib/music'
import { finalScore, standings } from '../lib/scoring'
import {
  answeredUpTo,
  buildSequence,
  getBlock,
  getStage,
  isFinalStage,
  positionIn,
  questionNumber,
  questionsPlayed,
  wheelItems,
  wheelPlayed,
  wheelSectorCount,
} from '../lib/sequence'
import { useStore, type State } from '../lib/store'
import { formatClock, timeLeft, useNow } from '../lib/timer'
import type { Block, Question, Stage } from '../lib/types'

/** The small live copy of the screen inside the control panel: no video sound there. */
const IS_PREVIEW = typeof location !== 'undefined' && /[?&]preview=1/.test(location.hash)

const EASE = [0.16, 1, 0.3, 1] as const

export interface SceneProps {
  state: Pick<State, 'game' | 'scores' | 'show'>
}

const rise = (delay = 0) => ({
  initial: { opacity: 0, y: '2.4vh' },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.8, delay, ease: EASE },
})

/* ───────────────────────── Title ───────────────────────── */

function Wordmark({ text }: { text: string }) {
  const words = mt(text).split(/\s+/)
  return (
    <h1 className="flex flex-wrap items-baseline justify-center gap-x-[0.38em] font-display text-[min(10.5vh,8.4vw)] font-semibold leading-[1.05] tracking-[0.04em] text-parchment-100">
      {words.map((w, i) => (
        <motion.span key={i} {...rise(0.25 + i * 0.18)} className="whitespace-nowrap">
          {[...w].map((ch, j) =>
            ch === '?' || ch === '!' ? (
              <span key={j} className="text-brass">
                {ch}
              </span>
            ) : (
              ch
            ),
          )}
        </motion.span>
      ))}
    </h1>
  )
}

export function TitleScene({ state }: SceneProps) {
  const { game, show } = state
  const stage = getStage(game, show.stageId)
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-[6vw] text-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.7, rotate: -40 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ duration: 1.4, ease: EASE }}
      >
        <Mark className="mb-[4vh] size-[11vh] drop-shadow-[0_0_3vh_rgba(227,182,92,0.35)]" />
      </motion.div>
      <Wordmark text={game.settings.eventTitle || 'რა? სად? როდის?'} />
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 1.1, delay: 0.8, ease: EASE }}
        className="my-[4vh] h-px w-[30vw] bg-gradient-to-r from-transparent via-brass-400/70 to-transparent"
      />
      {game.settings.eventSubtitle && (
        <motion.p {...rise(0.95)} className="balance max-w-[70vw] font-sans text-[2.8vh] text-stone-300">
          {game.settings.eventSubtitle}
        </motion.p>
      )}
      {stage && (
        <motion.div {...rise(1.15)} className="mt-[3vh]">
          <Caps className="text-[3.4vh] text-brass-300">{stage.title}</Caps>
        </motion.div>
      )}
    </div>
  )
}

/* ───────────────────────── Teams ───────────────────────── */

export function TeamsScene({ state }: SceneProps) {
  const { game, show } = state
  const stage = getStage(game, show.stageId)
  const teams = (stage?.teamIds ?? []).map((id) => game.teams.find((t) => t.id === id)).filter(Boolean) as {
    id: string
    name: string
  }[]
  const n = teams.length
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 6 ? 3 : 4
  const big = n <= 4
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-[6vw] pt-[8vh] pb-[6vh]">
      <motion.div {...rise(0.1)} className="mb-[1.4vh]">
        <Caps className="text-[2.2vh] text-stone-400">{stage?.title ?? ''}</Caps>
      </motion.div>
      <motion.h2 {...rise(0.2)} className="mb-[6vh] font-display text-[8vh] font-semibold tracking-[0.12em] text-brass">
        {mt(n === 1 ? 'გუნდი' : 'გუნდები')}
      </motion.h2>
      <div className="grid w-full max-w-[88vw] gap-[2.2vh]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {teams.map((t, i) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: '3vh', scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.4 + i * 0.09, ease: EASE }}
            className={`relative flex flex-col justify-between overflow-hidden rounded-[1.2vh] border border-brass-400/15 bg-gradient-to-b from-ink-800/90 to-ink-900/80 px-[2.4vh] py-[2.2vh] ${big ? 'min-h-[20vh]' : 'min-h-[17vh]'}`}
          >
            <span className="num text-[4vh] leading-none text-brass-400/80">{String(i + 1).padStart(2, '0')}</span>
            <span
              className={`balance mt-[2vh] font-display font-semibold leading-[1.15] text-parchment-100 ${big ? 'text-[5vh]' : 'text-[3.4vh]'}`}
            >
              {t.name}
            </span>
            <span className="pointer-events-none absolute -right-[3vh] -top-[3vh] size-[12vh] rounded-full bg-brass-400/[0.06] blur-[2vh]" />
          </motion.div>
        ))}
      </div>
    </div>
  )
}

/* ───────────────────────── Block intro ───────────────────────── */

export function BlockScene({ state }: SceneProps) {
  const { game, show } = state
  const stage = getStage(game, show.stageId)
  const block = getBlock(game, show.stageId, show.blockId)
  if (!stage || !block) return null
  const timer = block.questions[0]?.timer ?? 60
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-[6vw] text-center">
      <motion.div {...rise(0.1)}>
        <Caps className="text-[2.4vh] text-stone-400">{stage.title}</Caps>
      </motion.div>
      <motion.h2
        initial={{ opacity: 0, letterSpacing: '0.4em' }}
        animate={{ opacity: 1, letterSpacing: '0.14em' }}
        transition={{ duration: 1.2, delay: 0.2, ease: EASE }}
        className="mt-[3vh] font-display text-[min(13vh,10vw)] font-bold leading-none text-brass"
      >
        {mt(block.title || KIND_LABEL[block.kind])}
      </motion.h2>
      <motion.p {...rise(0.7)} className="mt-[5vh] font-sans text-[3.2vh] text-stone-300">
        {qCount(block.questions.length)} · {timer} წამი {block.kind === 'regular' ? 'თითო კითხვაზე' : 'თითოეულზე'}
      </motion.p>
      {block.kind === 'superblitz' && (
        <motion.p {...rise(0.9)} className="mt-[1.6vh] font-sans text-[2.4vh] text-stone-400">
          პასუხობს ერთი მოთამაშე
        </motion.p>
      )}
    </div>
  )
}

/* ───────────────────────── Question ───────────────────────── */

function TimerReadout({ state, size }: SceneProps & { size: 'lg' | 'md' }) {
  const t = state.show.timer
  const now = useNow(t.endsAt != null)
  const left = timeLeft(t, now)
  const box = size === 'lg' ? 'h-[13vh]' : 'h-[11vh]'
  if (left == null)
    return (
      <div className={`${box} flex items-center justify-center`}>
        <motion.p {...rise(0.9)} className="font-display text-[3.4vh] font-medium text-parchment-100/80">
          ყურადღება, კითხვა!
        </motion.p>
      </div>
    )
  if (left <= 0)
    return (
      <div className={`${box} flex items-center justify-center`}>
        <motion.p
          initial={{ scale: 1.3, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 14 }}
          className="font-display text-[7.5vh] font-bold tracking-[0.18em] text-ember"
        >
          {mt('დრო!')}
        </motion.p>
      </div>
    )
  const secs = Math.ceil(left / 1000)
  const warn = secs <= 10
  const paused = t.endsAt == null
  return (
    <div className={`${box} flex items-center justify-center gap-[2vh]`}>
      <span
        className={`num leading-none ${size === 'lg' ? 'text-[11vh]' : 'text-[9vh]'} ${warn ? 'text-ember' : 'text-brass'} ${warn && !paused ? 'animate-pulse-ember' : ''} ${paused ? 'opacity-50' : ''}`}
      >
        {secs > 60 ? formatClock(left) : secs}
      </span>
      {paused && <Caps className="text-[2.2vh] text-stone-400">პაუზა</Caps>}
    </div>
  )
}

function NumberRing({ state, stage, block, className }: SceneProps & { stage: Stage; block: Block; className: string }) {
  const { show } = state
  const t = show.timer
  const now = useNow(t.endsAt != null)
  const left = timeLeft(t, now)
  const num = questionNumber(stage, block.id, show.qIndex)
  const kindLabel = block.kind === 'regular' ? 'კითხვა' : block.title || KIND_LABEL[block.kind]
  return (
    <div className={`relative aspect-square ${className}`}>
      <SectorRing count={block.questions.length} current={show.qIndex} className="absolute inset-0 size-full" />
      {left != null && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0">
          <TimerArc fraction={left / (t.duration * 1000)} warn={left <= 10_000} className="size-full" />
        </motion.div>
      )}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <motion.span {...rise(0.15)} className="mb-[3%] text-[0.042em] leading-none">
          <Caps className="text-brass-400">{kindLabel}</Caps>
        </motion.span>
        <motion.span
          initial={{ opacity: 0, scale: 0.82 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.9, delay: 0.1, ease: EASE }}
          className="num num-display text-brass leading-[0.86]"
          style={{ fontSize: num >= 10 ? '0.44em' : '0.5em' }}
        >
          {num}
        </motion.span>
        <motion.span {...rise(0.3)} className="num mt-[4%] text-[0.035em] leading-none tracking-[0.2em] text-stone-400">
          {show.qIndex + 1} / {block.questions.length}
        </motion.span>
      </div>
    </div>
  )
}

export function QuestionScene({ state }: SceneProps) {
  const { game, show } = state
  const stage = getStage(game, show.stageId)
  const block = getBlock(game, show.stageId, show.blockId)
  const q: Question | undefined = block?.questions[show.qIndex]
  if (!stage || !block || !q) return <Missing />
  if (!q.image)
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-[6vh]">
        {/* font-size on the wrapper drives everything inside the ring */}
        <div style={{ fontSize: 'min(64vh, 70vw)' }}>
          <NumberRing state={state} stage={stage} block={block} className="h-[min(64vh,70vw)]" />
        </div>
        <TimerReadout state={state} size="lg" />
      </div>
    )
  return (
    <div className="absolute inset-0 grid grid-cols-[minmax(0,32fr)_minmax(0,68fr)] items-center gap-[3vw] px-[4.5vw] pt-[9vh] pb-[5vh]">
      <div className="flex flex-col items-center">
        <div style={{ fontSize: 'min(27vw, 52vh)' }}>
          <NumberRing state={state} stage={stage} block={block} className="h-[min(27vw,52vh)]" />
        </div>
        <TimerReadout state={state} size="md" />
      </div>
      <div className="flex h-[82vh] min-h-0 items-center justify-center">
        <StoredImage
          id={q.image}
          className="max-h-full max-w-full rounded-[1vh] shadow-[0_3vh_9vh_rgba(0,0,0,0.65)] ring-1 ring-brass-400/25"
        />
      </div>
    </div>
  )
}

/* ───────────────────────── Answer ───────────────────────── */

function answerSize(text: string, withImage: boolean) {
  const n = text.length
  const s = n <= 14 ? 12 : n <= 28 ? 9 : n <= 60 ? 6.6 : n <= 120 ? 5 : 3.9
  return `${withImage ? s * 0.72 : s}vh`
}

export function AnswerScene({ state }: SceneProps) {
  const { game, show } = state
  const stage = getStage(game, show.stageId)
  const block = getBlock(game, show.stageId, show.blockId)
  const q = block?.questions[show.qIndex]
  if (!stage || !block || !q) return <Missing />
  const num = questionNumber(stage, block.id, show.qIndex)
  const text = q.answerText.trim()
  const hasImg = !!q.answerImage

  const header = (
    <motion.div {...rise(0.05)} className="flex items-center justify-center gap-[2vw]">
      <span className="h-px w-[8vw] bg-gradient-to-r from-transparent to-brass-400/60" />
      <span className="flex items-baseline gap-[1.2vw]">
        <Caps className="text-[2.4vh] text-stone-400">{block.kind === 'regular' ? 'კითხვა' : block.title}</Caps>
        <span className="num text-[3.6vh] leading-none text-brass">{num}</span>
        <span className="text-[2.4vh] text-ink-500">·</span>
        <Caps className="text-[2.4vh] text-brass-300">პასუხი</Caps>
      </span>
      <span className="h-px w-[8vw] bg-gradient-to-l from-transparent to-brass-400/60" />
    </motion.div>
  )

  const answerText = text ? (
    <motion.h2
      initial={{ opacity: 0, y: '2vh', letterSpacing: '0.06em' }}
      animate={{ opacity: 1, y: 0, letterSpacing: '0em' }}
      transition={{ duration: 1, delay: 0.25, ease: EASE }}
      className={`balance font-display font-semibold leading-[1.12] text-parchment-50 ${hasImg ? 'text-left' : 'text-center'}`}
      style={{ fontSize: answerSize(text, hasImg) }}
    >
      {text}
    </motion.h2>
  ) : !hasImg ? (
    <p className="font-display text-[6vh] text-stone-400">—</p>
  ) : null

  const comment = q.comment.trim() ? (
    <motion.p
      {...rise(0.7)}
      className={`balance max-w-[62ch] font-sans text-[2.7vh] leading-[1.5] text-stone-300 ${hasImg ? 'text-left' : 'text-center'}`}
    >
      {q.comment}
    </motion.p>
  ) : null

  if (q.answerVideo)
    return (
      <div className="absolute inset-0 flex flex-col px-[5vw] pt-[10vh] pb-[4vh]">
        {header}
        <div className="mt-[3vh] flex min-h-0 flex-1 items-center justify-center">
          <AnswerVideo src={q.answerVideo} />
        </div>
        {text && (
          <motion.p {...rise(0.4)} className="balance mt-[2.4vh] text-center font-display text-[4.6vh] font-semibold leading-tight text-parchment-50">
            {text}
          </motion.p>
        )}
      </div>
    )

  return (
    <div className="absolute inset-0 flex flex-col px-[6vw] pt-[11vh] pb-[6vh]">
      {header}
      {hasImg ? (
        <div
          className={`mt-[4vh] grid min-h-0 flex-1 items-center gap-[4vw] ${text || comment ? 'grid-cols-[minmax(0,55fr)_minmax(0,45fr)]' : 'grid-cols-1'}`}
        >
          <div className="flex h-full min-h-0 items-center justify-center">
            <StoredImage
              id={q.answerImage}
              className="max-h-[70vh] max-w-full rounded-[1vh] shadow-[0_3vh_9vh_rgba(0,0,0,0.65)] ring-1 ring-brass-400/25"
            />
          </div>
          {(text || comment) && (
            <div className="flex flex-col gap-[3vh]">
              {answerText}
              {text && <Underline align="left" />}
              {comment}
            </div>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[3.5vh] pb-[4vh]">
          {answerText}
          <Underline align="center" />
          {comment}
        </div>
      )}
    </div>
  )
}

function AnswerVideo({ src }: { src: string }) {
  const link = isLink(src)
  const yt = link ? youtubeId(src) : null
  const fileUrl = useImageUrl(link ? null : src)
  const url = link ? src : fileUrl
  const ref = useRef<HTMLVideoElement>(null)
  const [blocked, setBlocked] = useState(false)
  const cmd = useStore((s) => s.show.video)
  const firstCmd = useRef(cmd?.rev ?? 0)
  const volume = useStore((s) => s.game.settings.volume)

  useEffect(() => {
    const v = ref.current
    if (!v || IS_PREVIEW || !url) return
    v.volume = Math.max(0, Math.min(1, volume))
    v.play().then(() => setBlocked(false)).catch(() => setBlocked(true))
  }, [url]) // eslint-disable-line react-hooks/exhaustive-deps

  // play / pause / restart from the control panel
  useEffect(() => {
    const v = ref.current
    if (!v || !cmd || IS_PREVIEW || cmd.rev === firstCmd.current) return
    if (cmd.action === 'pause') v.pause()
    else {
      if (cmd.action === 'restart') v.currentTime = 0
      v.play().then(() => setBlocked(false)).catch(() => setBlocked(true))
    }
  }, [cmd?.rev]) // eslint-disable-line react-hooks/exhaustive-deps

  const box = 'max-h-full max-w-full rounded-[1vh] shadow-[0_3vh_9vh_rgba(0,0,0,0.65)] ring-1 ring-brass-400/25'
  if (IS_PREVIEW)
    return (
      <div className="flex aspect-video h-full max-h-full items-center justify-center rounded-[1vh] bg-ink-900 ring-1 ring-brass-400/25">
        <span className="font-display text-[6vh] text-brass">▶ ვიდეო</span>
      </div>
    )
  if (yt)
    return (
      <iframe
        title="ვიდეო-პასუხი"
        src={`https://www.youtube.com/embed/${yt}?autoplay=1&rel=0&playsinline=1&modestbranding=1${youtubeStart(src) ? `&start=${youtubeStart(src)}` : ''}`}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        className={`aspect-video h-full border-0 ${box}`}
      />
    )
  if (!url) return null
  return (
    <div className="relative flex h-full max-h-full items-center justify-center">
      <video ref={ref} src={url} controls playsInline className={`h-full ${box}`} />
      {blocked && (
        <button
          type="button"
          onClick={() => ref.current?.play().then(() => setBlocked(false)).catch(() => {})}
          className="absolute inset-0 m-auto flex size-[18vh] cursor-pointer items-center justify-center rounded-full bg-black/60 font-display text-[8vh] text-brass ring-2 ring-brass-400/60"
          aria-label="ვიდეოს ჩართვა"
        >
          ▶
        </button>
      )}
    </div>
  )
}

function Underline({ align }: { align: 'left' | 'center' }) {
  return (
    <motion.span
      initial={{ scaleX: 0 }}
      animate={{ scaleX: 1 }}
      transition={{ duration: 1, delay: 0.55, ease: EASE }}
      style={{ originX: align === 'left' ? 0 : 0.5 }}
      className={`block h-[0.35vh] w-[12vh] rounded-full bg-gradient-to-r from-brass-500 via-brass-300 to-brass-500 ${align === 'center' ? 'mx-auto' : ''}`}
    />
  )
}

/* ───────────────────────── Recap (all answers of a round) ───────────────────────── */

export function RecapScene({ state }: SceneProps) {
  const { game, show } = state
  const stage = getStage(game, show.stageId)
  const block = getBlock(game, show.stageId, show.blockId)
  if (!stage || !block) return <Missing />
  const qs = block.questions
  const n = qs.length
  const cols = n <= 4 ? 1 : 2
  const rows = Math.ceil(n / cols)
  const fs = Math.min(4.6, 58 / rows / 2.1)
  return (
    <div className="absolute inset-0 flex flex-col px-[6vw] pt-[10vh] pb-[5vh]">
      <motion.div {...rise(0.05)} className="mb-[4vh] flex items-end justify-between gap-[4vw] border-b border-brass-400/20 pb-[2vh]">
        <h2 className="font-display text-[6vh] font-semibold leading-none tracking-[0.12em] text-brass">{mt('პასუხები')}</h2>
        <Caps className="pb-[0.6vh] text-[2.2vh] text-stone-400">{`${stage.title} · ${block.title || KIND_LABEL[block.kind]}`}</Caps>
      </motion.div>
      <div
        className="grid min-h-0 flex-1 grid-flow-col gap-x-[5vw]"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0,1fr))` }}
      >
        {qs.map((q, i) => (
          <motion.div
            key={q.id}
            initial={{ opacity: 0, x: '-2vw' }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, delay: 0.25 + i * 0.07, ease: EASE }}
            className="flex min-h-0 items-center gap-[2vw] border-b border-ink-700/70"
          >
            <span className="num w-[1.6em] shrink-0 text-right leading-none text-brass-400" style={{ fontSize: `${fs * 1.15}vh` }}>
              {questionNumber(stage, block.id, i)}
            </span>
            {q.answerImage && (
              <span className="relative shrink-0 overflow-hidden rounded-[0.6vh] ring-1 ring-brass-400/25" style={{ height: `${fs * 1.6}vh`, width: `${fs * 1.6}vh` }}>
                <StoredImage id={q.answerImage} fit="cover" className="size-full" />
              </span>
            )}
            <span className="line-clamp-2 font-display font-medium leading-[1.2] text-parchment-100" style={{ fontSize: `${fs}vh` }}>
              {q.answerText.trim() || (q.answerImage ? '' : '—')}
            </span>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

/* ───────────────────────── Results ───────────────────────── */

function pointsPlayed(stage: Stage, blockId: string | null, qIndex: number) {
  let sum = 0
  for (const b of stage.blocks) {
    const upto = b.id === blockId ? qIndex + 1 : b.questions.length
    for (const q of b.questions.slice(0, upto)) sum += q.points || 0
    if (b.id === blockId) break
  }
  return sum
}

const placeColor = (p: number) =>
  p === 1 ? 'text-brass' : p === 2 ? 'text-silver-300' : p === 3 ? 'text-bronze-400' : 'text-stone-400'

export function ResultsScene({ state }: SceneProps) {
  const { game, scores, show } = state
  const stage = getStage(game, show.stageId)
  if (!stage) return <Missing />
  if (isFinalStage(stage)) return <ScoreBoard state={state} stage={stage} />
  const rows = standings(game, scores, stage.id)
  const played = questionsPlayed(stage, show.blockId, show.qIndex)
  const max = Math.max(1, pointsPlayed(stage, show.blockId, show.qIndex), ...rows.map((r) => r.score))
  const n = rows.length
  const revealed = show.reveal < 0 ? n : show.reveal
  const rowH = Math.min(12, 70 / Math.max(n, 1))
  const allAtOnce = show.reveal < 0

  if (n === 1) {
    const r = rows[0]
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center px-[6vw] text-center">
        <motion.div {...rise(0.05)}>
          <Caps className="text-[2.4vh] text-stone-400">{`${stage.title} · ${played} კითხვის შემდეგ`}</Caps>
        </motion.div>
        <motion.h2 {...rise(0.2)} className="mt-[3vh] font-display text-[7vh] font-semibold text-parchment-100">
          {r.name}
        </motion.h2>
        {revealed > 0 && (
          <motion.div
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1, delay: 0.4, ease: EASE }}
            className="mt-[2vh] flex items-baseline gap-[2vw]"
          >
            <span className="num text-[34vh] leading-[0.9] text-brass">
              <CountUp value={r.score} delay={0.5} duration={1400} />
            </span>
            <span className="num text-[8vh] text-stone-400">/ {pointsPlayed(stage, show.blockId, show.qIndex)}</span>
          </motion.div>
        )}
        <Caps className="mt-[2vh] text-[2.4vh] text-brass-400/80">ქულა</Caps>
      </div>
    )
  }

  return (
    <div className="absolute inset-0 flex flex-col px-[6vw] pt-[10vh] pb-[5vh]">
      <motion.div {...rise(0.05)} className="mb-[3vh] flex items-end justify-between gap-[4vw] border-b border-brass-400/20 pb-[2vh]">
        <h2 className="font-display text-[6vh] font-semibold leading-none tracking-[0.12em] text-brass">{mt('შედეგები')}</h2>
        <Caps className="pb-[0.6vh] text-[2.2vh] text-stone-400">{`${stage.title} · ${played} კითხვის შემდეგ`}</Caps>
      </motion.div>
      <div className="flex min-h-0 flex-1 flex-col justify-center">
        {rows.map((r, i) => {
          const visible = i >= n - revealed
          const order = n - 1 - i
          const delay = allAtOnce ? 0.3 + order * 0.13 : 0.05
          const leader = r.place === 1
          return (
            <div key={r.teamId} style={{ height: `${rowH}vh` }} className="relative">
              {visible && (
                <motion.div
                  initial={{ opacity: 0, x: '-3vw' }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.7, delay, ease: EASE }}
                  className={`absolute inset-x-0 inset-y-[8%] grid grid-cols-[minmax(0,7fr)_minmax(0,40fr)_minmax(0,40fr)_minmax(0,11fr)] items-center gap-[2vw] rounded-[1vh] px-[1.6vw] ${leader ? 'bg-gradient-to-r from-brass-400/[0.14] via-brass-400/[0.04] to-transparent ring-1 ring-brass-400/25' : ''}`}
                >
                  <span className={`num text-right leading-none ${placeColor(r.place)}`} style={{ fontSize: `${rowH * 0.6}vh` }}>
                    {r.place}
                  </span>
                  <span
                    className={`truncate font-display font-semibold ${leader ? 'text-parchment-50' : 'text-parchment-100/90'}`}
                    style={{ fontSize: `${Math.min(5, rowH * 0.42)}vh` }}
                  >
                    {r.name}
                  </span>
                  <span className="relative h-[28%] max-h-[1.6vh] overflow-hidden rounded-full bg-ink-700/70">
                    <motion.span
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: r.score / max }}
                      transition={{ duration: 1.1, delay: delay + 0.2, ease: EASE }}
                      style={{ originX: 0 }}
                      className={`absolute inset-0 rounded-full ${leader ? 'bg-gradient-to-r from-brass-600 via-brass-400 to-brass-200' : 'bg-gradient-to-r from-brass-800 to-brass-500'}`}
                    />
                  </span>
                  <span className={`num text-right leading-none ${leader ? 'text-brass' : 'text-parchment-100'}`} style={{ fontSize: `${rowH * 0.62}vh` }}>
                    <CountUp value={r.score} delay={delay + 0.2} />
                  </span>
                </motion.div>
              )}
              {!visible && <div className="absolute inset-x-0 inset-y-[8%] rounded-[1vh] border border-dashed border-ink-700/60" />}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ───────────────────────── Final: experts vs viewers ───────────────────────── */

/** Font size for the big score, so two and three digits still fit the half. */
const scoreSize = (n: number) => {
  const d = Math.abs(n).toString().length
  return d >= 3 ? 'min(20vh,13vw)' : d === 2 ? 'min(27vh,17vw)' : 'min(34vh,21vw)'
}

function BoardSide({
  label,
  value,
  side,
  leading,
  tie,
  delay,
}: {
  label: string
  value: number
  side: 'experts' | 'viewers'
  leading: boolean
  tie: boolean
  delay: number
}) {
  const experts = side === 'experts'
  const color = experts ? 'var(--side-experts)' : 'var(--side-viewers)'
  return (
    <section className="relative flex min-w-0 flex-1 flex-col">
      {/* a warm (or cool) wash from below: the side that is ahead is lit more brightly */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-700"
        style={{
          background: experts ? 'var(--board-experts-wash)' : 'var(--board-viewers-wash)',
          opacity: leading ? 1 : tie ? 0.55 : 0.2,
        }}
      />
      <h3
        className="caps relative flex h-[10vh] items-center justify-center border-b-[0.25vh] px-[2.5vh] text-center text-[min(3.1vh,2vw)] leading-tight"
        style={{ color, borderColor: 'var(--board-rule)' }}
      >
        {mt(label)}
      </h3>
      <div className="relative flex h-[min(40vh,27vw)] flex-col items-center justify-center">
        <span className={`num leading-[0.82] ${experts ? 'text-brass' : 'text-azure'}`} style={{ fontSize: scoreSize(value) }}>
          <CountUp value={value} delay={delay} duration={1100} />
        </span>
        {/* who is ahead is said in words as well, never by colour alone */}
        {leading && (
          <motion.span
            initial={{ opacity: 0, y: '1.2vh' }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: delay + 0.7, ease: EASE }}
            className="caps absolute bottom-[1.5vh] rounded-full px-[1.8vh] py-[0.6vh] text-[1.7vh]"
            style={{ color, background: 'rgb(255 255 255 / 0.05)', boxShadow: `inset 0 0 0 0.15vh ${color}` }}
          >
            {mt('ლიდერობს')}
          </motion.span>
        )}
      </div>
    </section>
  )
}

function ScoreBoard({ state, stage }: SceneProps & { stage: Stage }) {
  const { game, scores, show } = state
  const seq = buildSequence(game, scores)
  const at = positionIn(seq, show)
  const { experts, viewers } = finalScore(stage, scores, answeredUpTo(game, seq, stage.id, at < 0 ? seq.length : at))
  const team = game.teams.find((t) => t.id === stage.teamIds[0])
  const leftLabel = stage.expertsLabel?.trim() || EXPERTS_LABEL
  const rightLabel = stage.viewersLabel?.trim() || VIEWERS_LABEL
  const tie = experts === viewers
  // the tug-of-war rail: one segment per sector of the final
  const total = Math.min(24, Math.max(wheelItems(stage).length, experts + viewers, 1))
  const won = Math.max(0, Math.min(total, experts))
  const lost = Math.max(0, Math.min(total - won, viewers))

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-[5vw] pt-[6vh]">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: '2.5vh' }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.9, ease: EASE }}
        className="relative w-[min(88vw,156vh)] overflow-hidden rounded-[2vh]"
        style={{
          background: 'var(--board-face)',
          boxShadow:
            '0 0 0 0.45vh var(--board-frame), 0 0 0 0.95vh rgb(7 6 5 / 0.95), 0 0 0 1.1vh rgb(227 182 92 / 0.22), 0 4vh 13vh rgb(0 0 0 / 0.7)',
        }}
      >
        {/* light falling on the plaque from above */}
        <div className="pointer-events-none absolute inset-0" style={{ background: 'var(--board-glow)' }} />
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-px"
          style={{ background: 'linear-gradient(90deg, transparent, rgb(240 212 143 / 0.5), transparent)' }}
        />

        <div className="relative flex items-stretch">
          <BoardSide label={leftLabel} value={experts} side="experts" leading={!tie && experts > viewers} tie={tie} delay={0.35} />
          {/* the divider, with the colon of the score */}
          <div className="relative flex w-0 flex-col items-center">
            <span className="absolute inset-y-[1.5vh] w-[0.2vh] -translate-x-1/2" style={{ background: 'var(--board-rule)' }} />
            <span
              className="absolute top-[calc(10vh+min(40vh,27vw)/2)] size-[1.4vh] -translate-x-1/2 -translate-y-1/2 rotate-45"
              style={{ background: 'var(--color-brass-400)', boxShadow: '0 0 1.5vh rgb(227 182 92 / 0.6)' }}
            />
            {tie && (
              <Caps
                className="absolute top-[calc(10vh+min(40vh,27vw)-1.5vh)] -translate-x-1/2 whitespace-nowrap text-[1.7vh] text-stone-400"
              >
                თანაბარია
              </Caps>
            )}
          </div>
          <BoardSide label={rightLabel} value={viewers} side="viewers" leading={!tie && viewers > experts} tie={tie} delay={0.5} />
        </div>

        {/* footer: the team, the rail, and how far the final has got */}
        <div className="relative border-t-[0.25vh] px-[3.5vh] pt-[2vh] pb-[2.2vh]" style={{ borderColor: 'var(--board-rule)' }}>
          <div className="flex items-center gap-[0.45vh]" aria-hidden="true">
            {Array.from({ length: total }, (_, i) => {
              const toExperts = i < won
              const toViewers = i >= total - lost
              return (
                <motion.span
                  key={i}
                  initial={{ opacity: 0, scaleY: 0.25 }}
                  animate={{ opacity: 1, scaleY: 1 }}
                  transition={{ duration: 0.5, delay: 0.75 + i * 0.03, ease: EASE }}
                  className="h-[1vh] flex-1 rounded-full"
                  style={{
                    background: toExperts
                      ? 'var(--side-experts)'
                      : toViewers
                        ? 'var(--side-viewers)'
                        : 'rgb(227 182 92 / 0.13)',
                  }}
                />
              )
            })}
          </div>
          <div className="mt-[1.5vh] flex items-baseline justify-between gap-[2vh]">
            <span className="truncate font-display text-[2.3vh] font-semibold text-parchment-100/90">
              {team ? team.name : mt(game.settings.eventTitle || 'რა? სად? როდის?')}
            </span>
            <Caps className="shrink-0 text-[1.8vh] text-stone-400">{`სექტორი ${Math.min(total, experts + viewers)} / ${total}`}</Caps>
          </div>
        </div>
      </motion.div>
    </div>
  )
}

/* ───────────────────────── Final: the closing screen ───────────────────────── */

function EndSide({ label, value, side, delay }: { label: string; value: number; side: 'experts' | 'viewers'; delay: number }) {
  const experts = side === 'experts'
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center">
      <span className={`num leading-[0.85] ${experts ? 'text-brass' : 'text-azure'}`} style={{ fontSize: 'min(22vh,15vw)' }}>
        <CountUp value={value} delay={delay} duration={1200} />
      </span>
      <span className="caps mt-[1.5vh] max-w-full truncate text-[min(2.6vh,1.8vw)]" style={{ color: experts ? 'var(--side-experts)' : 'var(--side-viewers)' }}>
        {mt(label)}
      </span>
    </div>
  )
}

/** After the last sector (or when the host ends the final early): the final score, who won, and thanks. */
export function EndScene({ state }: SceneProps) {
  const { game, scores, show } = state
  const stage = getStage(game, show.stageId)
  if (!stage || !isFinalStage(stage)) return <Missing />
  const seq = buildSequence(game, scores)
  const at = positionIn(seq, show)
  const { experts, viewers } = finalScore(stage, scores, answeredUpTo(game, seq, stage.id, at < 0 ? seq.length : at))
  const team = game.teams.find((t) => t.id === stage.teamIds[0])
  const expertsLabel = stage.expertsLabel?.trim() || EXPERTS_LABEL
  const viewersLabel = stage.viewersLabel?.trim() || VIEWERS_LABEL
  const tie = experts === viewers
  const expertsWon = experts > viewers
  // who won is said in words, never by colour alone
  const winner = tie ? 'ფრე' : expertsWon ? team?.name?.trim() || expertsLabel : viewersLabel
  const color = tie ? 'var(--color-parchment-100)' : expertsWon ? 'var(--side-experts)' : 'var(--side-viewers)'
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-[6vw] text-center">
      <motion.div initial={{ opacity: 0, scale: 0.7, rotate: -40 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 1.2, ease: EASE }}>
        <Mark className="mb-[2.5vh] size-[7vh] drop-shadow-[0_0_3vh_rgba(227,182,92,0.35)]" />
      </motion.div>
      <motion.div {...rise(0.15)}>
        <Caps className="text-[2.4vh] text-stone-400">ფინალი დასრულდა</Caps>
      </motion.div>
      <motion.div {...rise(0.45)} className="mt-[3.5vh]">
        <Caps className="text-[2.2vh] text-brass-400/85">{tie ? 'შედეგი' : 'გამარჯვებული'}</Caps>
      </motion.div>
      <motion.h1
        initial={{ opacity: 0, scale: 0.88 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 1.1, delay: 0.6, ease: EASE }}
        className="balance mt-[1vh] max-w-[84vw] font-display text-[min(11vh,8vw)] leading-[1.05] font-semibold"
        style={{ color, textShadow: '0 0 6vh rgb(0 0 0 / 0.6)' }}
      >
        {winner}
      </motion.h1>
      <motion.div {...rise(0.95)} className="mt-[4.5vh] flex w-[min(70vw,110vh)] items-center gap-[3vw]">
        <EndSide label={expertsLabel} value={experts} side="experts" delay={1.1} />
        <span className="num text-[min(12vh,8vw)] leading-none text-brass-400/60">:</span>
        <EndSide label={viewersLabel} value={viewers} side="viewers" delay={1.25} />
      </motion.div>
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 1.1, delay: 1.6, ease: EASE }}
        className="my-[4vh] h-px w-[30vw] bg-gradient-to-r from-transparent via-brass-400/70 to-transparent"
      />
      <motion.p {...rise(1.9)} className="font-display text-[4.2vh] font-semibold text-parchment-100">
        მადლობა ყურადღებისთვის!
      </motion.p>
      <motion.div {...rise(2.1)} className="mt-[1.5vh]">
        <Caps className="text-[2vh] text-stone-400">{game.settings.eventTitle || 'რა? სად? როდის?'}</Caps>
      </motion.div>
    </div>
  )
}

/* ───────────────────────── Final: the wheel ───────────────────────── */

const TAU = Math.PI * 2
/** Fast start, long slow stop (like the real arrow). */
const spinEase = (p: number) => 1 - Math.pow(1 - p, 3.4)

/** Wheel geometry, in the 0–100 user space of the SVG. */
const W = { cx: 50, cy: 50, rim: 49.4, face: 46.6, out: 45.8, in: 15.5, coin: 36.2, mark: 25.2 }
const ARROW = 'M50 8.4 L53 43.5 L50 47.8 L47 43.5 Z'
const pt = (r: number, a: number) => `${W.cx + r * Math.sin(a)} ${W.cy - r * Math.cos(a)}`
const wedge = (a0: number, a1: number) =>
  `M ${pt(W.in, a0)} L ${pt(W.out, a0)} A ${W.out} ${W.out} 0 0 1 ${pt(W.out, a1)} L ${pt(W.in, a1)} A ${W.in} ${W.in} 0 0 0 ${pt(W.in, a0)} Z`

export function WheelScene({ state }: SceneProps) {
  const { game, scores, show } = state
  const stage = getStage(game, show.stageId)
  const w = show.wheel && show.wheel.stageId === show.stageId ? show.wheel : null
  const spinning = !!w && w.round === show.qIndex && Date.now() < w.startAt + w.duration
  const now = useNow(spinning)
  if (!stage) return <Missing />
  const items = wheelItems(stage)
  const n = wheelSectorCount(stage)
  const played = wheelPlayed(scores, stage.id)
  const thisSpin = w && w.round === show.qIndex ? w : null
  // sectors played before this spin keep their mark; the current target lights up when the arrow stops
  const before = new Set(thisSpin ? played.slice(0, show.qIndex) : played)
  let angle = w?.to ?? 0
  let stopped = true
  if (thisSpin) {
    const p = thisSpin.duration > 0 ? Math.max(0, Math.min(1, (now - thisSpin.startAt) / thisSpin.duration)) : 1
    angle = thisSpin.from + (thisSpin.to - thisSpin.from) * spinEase(p)
    stopped = p >= 1
  }
  const target = thisSpin && stopped ? thisSpin.target : null
  const jumped = thisSpin && stopped && thisSpin.land !== thisSpin.target
  // the sector the arrow is passing over right now — live feedback while it turns
  const under = spinning ? Math.floor((((angle % 360) + 360) % 360) / (360 / n)) % n : -1
  const freeLeft = items.length - played.length + (thisSpin ? 1 : 0) - (target != null ? 1 : 0)

  const blockOf = (i: number) => {
    const it = items[i]
    return it ? (stage.blocks.find((b) => b.id === it.blockId) ?? null) : null
  }
  const label = (i: number) => {
    const it = items[i]
    if (!it) return ''
    if (it.qIndex >= 0) return String(i + 1)
    return blockOf(i)?.kind === 'superblitz' ? 'სბ' : 'ბ'
  }
  const seg = TAU / n

  return (
    <div className="absolute inset-0 flex items-center justify-center gap-[4vw] px-[4vw] pt-[8vh] pb-[4vh]">
      <div className="relative aspect-square h-[min(78vh,52vw)] shrink-0">
        <svg viewBox="0 0 100 100" className="size-full" aria-hidden="true">
          <defs>
            <radialGradient id="wtable" cx="50%" cy="38%" r="62%">
              <stop offset="0" stopColor="#2b2318" />
              <stop offset=".65" stopColor="#15110c" />
              <stop offset="1" stopColor="#0a0806" />
            </radialGradient>
            <linearGradient id="wrim" x1="0" y1="0" x2="0.3" y2="1">
              <stop offset="0" stopColor="#fbe7b4" />
              <stop offset=".35" stopColor="#c9963a" />
              <stop offset=".6" stopColor="#7a5414" />
              <stop offset="1" stopColor="#f0d48f" />
            </linearGradient>
            <linearGradient id="warrow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff8e4" />
              <stop offset=".45" stopColor="#f0d48f" />
              <stop offset=".75" stopColor="#c9963a" />
              <stop offset="1" stopColor="#6d4a12" />
            </linearGradient>
            <radialGradient id="whub" cx="40%" cy="32%" r="80%">
              <stop offset="0" stopColor="#3a3024" />
              <stop offset="1" stopColor="#0b0907" />
            </radialGradient>
            <filter id="wglow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="1.15" />
            </filter>
            <filter id="wsoft" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="0.16" />
            </filter>
          </defs>

          {/* the table: brass rim, dark groove, felt face */}
          <circle cx={W.cx} cy={W.cy} r={W.rim} fill="none" stroke="url(#wrim)" strokeWidth="1.15" />
          <circle cx={W.cx} cy={W.cy} r={W.rim - 1.5} fill="none" stroke="#070605" strokeWidth="1.1" />
          <circle cx={W.cx} cy={W.cy} r={W.face} fill="url(#wtable)" stroke="#e3b65c" strokeOpacity=".35" strokeWidth=".3" />
          {Array.from({ length: n }, (_, i) => {
            const a = i * seg
            return (
              <line
                key={`t${i}`}
                x1={W.cx + (W.face + 0.3) * Math.sin(a)}
                y1={W.cy - (W.face + 0.3) * Math.cos(a)}
                x2={W.cx + (W.rim - 1.9) * Math.sin(a)}
                y2={W.cy - (W.rim - 1.9) * Math.cos(a)}
                stroke="#e3b65c"
                strokeOpacity=".5"
                strokeWidth=".3"
              />
            )
          })}

          {/* glow behind the chosen sector */}
          {target != null && (
            <path
              d={wedge(target * seg, (target + 1) * seg)}
              fill="#e3b65c"
              opacity=".42"
              filter="url(#wglow)"
              className="animate-glow-pulse"
            />
          )}

          {/* the sectors */}
          {Array.from({ length: n }, (_, i) => {
            const a0 = i * seg
            const a1 = (i + 1) * seg
            const am = (a0 + a1) / 2
            const empty = i >= items.length
            const done = before.has(i)
            const isTarget = target === i
            const isUnder = under === i && !done
            const isBlock = !empty && items[i].qIndex < 0
            const fill = isTarget
              ? 'rgb(227 182 92 / .42)'
              : isUnder
                ? 'rgb(227 182 92 / .28)'
                : done
                  ? 'rgb(255 255 255 / .022)'
                  : empty
                    ? 'transparent'
                    : isBlock
                      ? 'rgb(227 182 92 / .13)'
                      : i % 2
                        ? 'rgb(227 182 92 / .085)'
                        : 'rgb(227 182 92 / .045)'
            const dim = done ? '.3' : '1'
            return (
              <g key={i} style={{ transition: 'opacity .3s' }}>
                <path d={wedge(a0, a1)} fill={fill} stroke="#e3b65c" strokeOpacity={done ? '.2' : '.42'} strokeWidth=".3" />
                {!empty && (
                  <>
                    {/* the number sits in a coin, so it stays readable from the back row */}
                    <circle
                      cx={W.cx + W.coin * Math.sin(am)}
                      cy={W.cy - W.coin * Math.cos(am)}
                      r={isBlock ? 5 : 4.5}
                      fill={isTarget ? '#f0d48f' : '#0b0907'}
                      stroke={isTarget ? '#fff8e4' : '#e3b65c'}
                      strokeOpacity={isTarget ? 1 : done ? '.25' : '.6'}
                      strokeWidth=".35"
                    />
                    <text
                      x={W.cx + W.coin * Math.sin(am)}
                      y={W.cy - W.coin * Math.cos(am)}
                      textAnchor="middle"
                      dominantBaseline="central"
                      className={isBlock ? 'caps' : 'num'}
                      style={isBlock ? { letterSpacing: 0 } : undefined}
                      fontSize={isBlock ? (label(i).length > 1 ? 3.1 : 4.4) : 4.8}
                      fill={isTarget ? '#1a1309' : '#e3b65c'}
                      fillOpacity={isTarget ? 1 : dim}
                    >
                      {label(i)}
                    </text>
                    {/* a played sector keeps its place and only gets a tick */}
                    {done && (
                      // upright, never rotated with the sector — a tilted tick stops reading as a tick
                      <path
                        d="M-2.1 0.1 L-0.7 1.7 L2.2 -1.9"
                        transform={`translate(${W.cx + W.mark * Math.sin(am)} ${W.cy - W.mark * Math.cos(am)})`}
                        fill="none"
                        stroke="#8f8576"
                        strokeWidth=".8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                  </>
                )}
              </g>
            )
          })}

          {/* the hub: thirteen faint spokes, like the mark */}
          <circle cx={W.cx} cy={W.cy} r={W.in} fill="#0b0907" stroke="#e3b65c" strokeOpacity=".55" strokeWidth=".4" />
          {Array.from({ length: 13 }, (_, i) => {
            const a = (i / 13) * TAU
            return (
              <line
                key={`s${i}`}
                x1={W.cx + 7 * Math.sin(a)}
                y1={W.cy - 7 * Math.cos(a)}
                x2={W.cx + (W.in - 1.2) * Math.sin(a)}
                y2={W.cy - (W.in - 1.2) * Math.cos(a)}
                stroke="#e3b65c"
                strokeOpacity=".11"
                strokeWidth=".3"
              />
            )
          })}

          {/* trailing ghosts while it turns */}
          {spinning &&
            [8, 17].map((d, k) => (
              <g key={d} transform={`rotate(${angle - d} ${W.cx} ${W.cy})`} opacity={0.3 - k * 0.15}>
                <path d={ARROW} fill="#f0d48f" />
              </g>
            ))}

          {/* the arrow */}
          <g transform={`rotate(${angle} ${W.cx} ${W.cy})`} filter={spinning ? 'url(#wsoft)' : undefined}>
            <path d={ARROW} fill="url(#warrow)" stroke="#2a1e0b" strokeWidth=".2" />
            <path d="M50 52.6 L51.9 61 L50 64 L48.1 61 Z" fill="url(#warrow)" opacity=".85" stroke="#2a1e0b" strokeWidth=".18" />
            <circle cx={W.cx} cy={W.cy} r="3.6" fill="url(#whub)" stroke="#e3b65c" strokeOpacity=".9" strokeWidth=".65" />
            <circle cx={W.cx} cy={W.cy} r="1.15" fill="#f0d48f" />
          </g>
        </svg>
      </div>

      {/* the read-out beside the wheel */}
      <div className="flex w-[min(34vw,58vh)] min-w-0 flex-col gap-[2.6vh]">
        <Caps className="text-[2.4vh] text-stone-400">{`${stage.title} · ბზრიალა ${show.qIndex + 1}`}</Caps>
        {target != null ? (
          <motion.div initial={{ opacity: 0, y: '2vh' }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE }}>
            {jumped && (
              <p className="mb-[1.8vh] font-sans text-[2.5vh] leading-snug text-stone-300">
                {thisSpin!.land < items.length ? `სექტორი ${label(thisSpin!.land)} უკვე ითამაშა` : 'ისარი ცარიელ სექტორზე გაჩერდა'} — მიდის
                შემდეგი
              </p>
            )}
            <Caps className="text-[2.3vh] text-brass-400/80">{items[target]?.qIndex === -1 ? 'სექტორი' : 'კითხვა'}</Caps>
            {items[target]?.qIndex === -1 ? (
              <p className="mt-[1vh] font-display text-[min(11vh,7vw)] leading-[0.95] font-bold text-brass">
                {mt(blockOf(target)?.title || KIND_LABEL[blockOf(target)?.kind ?? 'blitz'])}
              </p>
            ) : (
              <p className="num mt-[0.5vh] text-[min(21vh,14vw)] leading-[0.85] text-brass">{target + 1}</p>
            )}
          </motion.div>
        ) : (
          <p className="font-display text-[min(6vh,4vw)] leading-tight font-semibold text-parchment-100">
            {spinning ? 'ბზრიალა ტრიალებს…' : 'ბზრიალა'}
          </p>
        )}

        {/* every sector at a glance: played, chosen, still free */}
        <div className="mt-auto flex flex-col gap-[1.6vh]">
          <div className="flex flex-wrap gap-[0.7vh]">
            {Array.from({ length: n }, (_, i) => {
              const empty = i >= items.length
              const done = before.has(i)
              const isTarget = target === i
              return (
                <span
                  key={i}
                  className={`h-[1.5vh] w-[1.5vh] rounded-[0.3vh] ${isTarget ? 'animate-glow-pulse' : ''}`}
                  style={{
                    background: isTarget ? 'var(--color-brass-300)' : done ? 'rgb(143 133 118 / .35)' : empty ? 'transparent' : 'rgb(227 182 92 / .4)',
                    boxShadow: empty ? 'inset 0 0 0 0.15vh rgb(227 182 92 / .14)' : undefined,
                  }}
                />
              )
            })}
          </div>
          <p className="font-sans text-[2.2vh] text-stone-400">
            დარჩა <span className="num text-brass-300">{Math.max(0, freeLeft)}</span> სექტორი
          </p>
        </div>
      </div>
    </div>
  )
}

/* ───────────────────────── Break ───────────────────────── */

export function BreakScene({ state }: SceneProps) {
  const ends = state.show.breakEndsAt
  const now = useNow(ends != null && ends > Date.now(), 250)
  const left = ends != null ? Math.max(0, ends - now) : null
  const at = ends != null ? new Date(ends) : null
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-[6vw] text-center">
      <motion.h2
        initial={{ opacity: 0, letterSpacing: '0.45em' }}
        animate={{ opacity: 1, letterSpacing: '0.16em' }}
        transition={{ duration: 1.2, ease: EASE }}
        className="font-display text-[min(10vh,9vw)] font-bold leading-none text-brass"
      >
        {mt('შესვენება')}
      </motion.h2>
      {left != null && left > 0 ? (
        <>
          <motion.div {...rise(0.4)} className="num mt-[5vh] text-[24vh] leading-none text-parchment-100">
            {formatClock(left)}
          </motion.div>
          {at && (
            <motion.p {...rise(0.6)} className="mt-[4vh] font-sans text-[3vh] text-stone-300">
              გავაგრძელებთ <span className="num text-brass-300">{`${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`}</span>-ზე
            </motion.p>
          )}
        </>
      ) : (
        <motion.p {...rise(0.4)} className="mt-[5vh] font-display text-[4.4vh] text-parchment-100/85">
          მალე გავაგრძელებთ
        </motion.p>
      )}
    </div>
  )
}

/* ───────────────────────── misc ───────────────────────── */

function Missing() {
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <p className="font-sans text-[3vh] text-stone-400">კითხვა ვერ მოიძებნა</p>
    </div>
  )
}
