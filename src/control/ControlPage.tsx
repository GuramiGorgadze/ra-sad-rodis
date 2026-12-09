import { Check, ChevronLeft, ChevronRight, FastForward, Film, Flag, ImageIcon, Lock, Minus, Music, Pause, Play, Plus, RotateCcw, RotateCw, SkipForward, Square, Trophy, Type, Undo2, Users, Volume2, VolumeX, X } from 'lucide-react'
import { useEffect, useMemo } from 'react'
// FINAL-ONLY: used by the per-team scoring, «all answers» and the break (first and second days), commented out below.
// import { Coffee, ListChecks } from 'lucide-react'
// import { useState } from 'react'
import { Caps, Kbd } from '../components/bits'
import { AppHeader, Button, Card, SectionTitle } from '../components/ui'
import { StoredImage } from '../components/bits'
import { answeredUpTo, buildSequence, getBlock, getStage, isFinalStage, positionIn, questionNumber, wheelItems, wheelPlayed, wheelSectorCount } from '../lib/sequence'
import { finalScore, VIEWERS_ID } from '../lib/scoring'
import { setMusicPaused, useBackgroundMusic, useMusic } from '../lib/music'
// FINAL-ONLY: no sound on «სწორია / არასწორია» — import { useVerdictSound } from '../lib/music'
import { EXPERTS_LABEL, KIND_LABEL, VIEWERS_LABEL } from '../lib/defaults'
import {
  addTime,
  bumpAdjust,
  callVerdict,
  pendingTimer,
  finishSpin,
  spinWheel,
  undoSpin,
  videoCommand,
  wheelState,
  currentIndex,
  goTo,
  next,
  pauseTimer,
  prev,
  resetTimer,
  skipTimer,
  resume,
  resumeTimer,
  // FINAL-ONLY: setMark, setShow and startBreak were used by the per-team scoring and the break.
  // setMark,
  // setShow,
  showScene,
  // startBreak,
  startTimer,
  toggleTimer,
  updateGame,
  useStore,
} from '../lib/store'
import { formatClock, timeLeft, useNow, useTimerSounds } from '../lib/timer'
import { unlockAudio } from '../lib/sound'
import { RunOfShow, SCENE_ICON, SCENE_NAME, ScreenPreview } from './parts'

export default function ControlPage() {
  useTimerSounds('control')
  useBackgroundMusic('control')
  // FINAL-ONLY: useVerdictSound('control')
  const game = useStore((s) => s.game)
  const scores = useStore((s) => s.scores)
  const show = useStore((s) => s.show)
  const seq = useMemo(() => buildSequence(game, scores), [game, scores])
  const { index, exact } = useMemo(() => currentIndex(seq), [seq, show])
  const nextStep = exact ? seq[index + 1] : seq[index]
  const wheel = wheelState()
  useNow(wheel === 'spinning', 300)
  // re-check every second on a question, so the hint goes away when the timer runs out
  useNow(show.scene === 'question', 1000)
  const pending = pendingTimer()

  // keyboard shortcuts (ignored while typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable="true"]') || e.ctrlKey || e.metaKey || e.altKey) return
      unlockAudio()
      const k = e.key
      // a focused button would also "click" on Space/Enter — drop focus so shortcuts stay predictable
      if (t.closest('button, a') && [' ', 'ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp'].includes(k)) (t as HTMLElement).blur()
      if (k === 'ArrowRight' || k === 'PageDown') next()
      else if (k === 'ArrowLeft' || k === 'PageUp') prev()
      else if (k === ' ') toggleTimer()
      else if (k === 'b' || k === 'B') {
        if (useStore.getState().show.scene === 'blank') resume()
        else showScene('blank')
      }
      else if (k === 'r' || k === 'R') showScene('results')
      // FINAL-ONLY: keys 1–9 marked a correct answer for team 1–9 (first and second days).
      // else if (/^[1-9]$/.test(k)) {
      //   const { game, show, scores } = useStore.getState()
      //   const stage = getStage(game, show.stageId)
      //   const q = getBlock(game, show.stageId, show.blockId)?.questions[show.qIndex]
      //   const tid = stage?.teamIds[Number(k) - 1]
      //   if (!stage || !q || !tid || (show.scene !== 'question' && show.scene !== 'answer')) return
      //   setMark(stage.id, q.id, tid, !scores.marks[stage.id]?.[q.id]?.[tid])
      // }
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const soundOn = game.settings.soundOn
  return (
    <div className="flex h-full flex-col bg-ink-900">
      <AppHeader
        route="/control"
        right={
          <Button
            variant="ghost"
            onClick={() => {
              unlockAudio()
              updateGame((g) => (g.settings.soundOn = !g.settings.soundOn))
            }}
            aria-label={soundOn ? 'ხმის გამორთვა' : 'ხმის ჩართვა'}
            title={soundOn ? 'ხმა ჩართულია' : 'ხმა გამორთულია'}
          >
            {soundOn ? <Volume2 className="size-4 text-brass-400" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
          </Button>
        }
      />
      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)_340px] xl:grid-cols-[290px_minmax(0,1fr)_380px]">
        {/* run of show */}
        <aside className="hidden min-h-0 border-r border-ink-700/70 lg:block" aria-label="თამაშის მსვლელობა">
          <RunOfShow />
        </aside>

        {/* stage */}
        <section className="scroll-thin flex min-h-0 flex-col gap-4 overflow-y-auto p-4 xl:p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[13px] text-stone-400">
              <span className="relative flex size-2.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-ember-400 opacity-60" />
                <span className="relative inline-flex size-2.5 rounded-full bg-ember-400" />
              </span>
              ეკრანზე ახლა: <span className="font-semibold text-parchment-100">{SCENE_NAME[show.scene]}</span>
            </div>
            <span className="text-[12.5px] text-stone-400">
              {index >= 0 ? index + 1 : '–'} / {seq.length}
            </span>
          </div>
          <ScreenPreview />
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
            <Button size="xl" onClick={prev} aria-label="წინა" className="w-24">
              <ChevronLeft className="size-6" aria-hidden />
            </Button>
            <Button size="xl" variant={pending ? 'secondary' : 'primary'} onClick={next} className="!justify-between">
              <span className="flex min-w-0 flex-col items-start leading-tight">
                <span className={`text-[12px] font-semibold ${pending ? 'text-ember-300' : 'opacity-70'}`}>
                  {pending === 'idle'
                    ? 'ჯერ ტაიმერი (Space)'
                    : pending
                      ? 'დრო ჯერ არ ამოწურულა'
                      : wheel === 'ready'
                        ? 'ბზრიალა'
                        : !nextStep
                          ? 'ბოლო ეკრანი'
                          : exact
                            ? 'შემდეგი'
                            : 'დაბრუნება'}
                </span>
                <span className={`truncate ${pending ? 'opacity-60' : ''}`}>
                  {wheel === 'ready' ? 'დატრიალება' : wheel === 'spinning' ? 'ტრიალებს…' : nextStep ? nextStep.label : 'თამაში დასრულდა'}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <Kbd>→</Kbd>
                {pending ? <Lock className="size-5 text-ember-300" aria-label="დაბლოკილია" /> : <ChevronRight className="size-6" aria-hidden />}
              </span>
            </Button>
          </div>
          <BlitzLostCard />
          <WheelCard />
          <HostCard />
        </section>

        {/* tools */}
        <aside className="scroll-thin flex min-h-0 flex-col gap-4 overflow-y-auto border-l border-ink-700/70 p-4">
          <MusicCard />
          <VideoCard />
          <TimerCard />
          <FinalScoreCard />
          {/* FINAL-ONLY: per-team marks of the first and second days — the final is scored with «სწორია / არასწორია».
          <ScoringCard /> */}
          <ScreenCard />
        </aside>
      </main>
    </div>
  )
}

/* ───────────── host card: what the host needs to read ───────────── */

function HostCard() {
  const game = useStore((s) => s.game)
  const show = useStore((s) => s.show)
  const scores = useStore((s) => s.scores)
  const stage = getStage(game, show.stageId)
  const block = getBlock(game, show.stageId, show.blockId)
  const q = block?.questions[show.qIndex]
  const onQuestion = show.scene === 'question' || show.scene === 'answer'
  if (!stage || !block || !q || !onQuestion) {
    const Icon = SCENE_ICON[show.scene]
    // at the start of the final, sectors already played are most likely left over from a test
    const played = stage ? wheelPlayed(scores, stage.id).length : 0
    const leftover = played > 0 && (show.scene === 'title' || show.scene === 'teams')
    return (
      <Card className="p-5">
        <div className="flex items-center gap-4">
          <span className="flex size-11 items-center justify-center rounded-xl bg-ink-800 text-brass-400 ring-1 ring-ink-700">
            <Icon className="size-5" aria-hidden />
          </span>
          <div>
            <p className="font-display font-semibold text-parchment-100">{SCENE_NAME[show.scene]}</p>
            <p className="text-[13px] text-stone-400">{stage?.title}</p>
          </div>
        </div>
        {leftover && (
          <p className="mt-4 rounded-lg bg-brass-400/[0.07] px-3 py-2 text-[13px] leading-relaxed text-brass-300 ring-1 ring-brass-400/25">
            ბზრიალა უკვე დატრიალდა ({played} სექტორი ნათამაშევია). თუ ეს ცდა იყო, ფინალის წინ: რედაქტორი → «ფინალის თავიდან დაწყება».
          </p>
        )}
      </Card>
    )
  }
  const num = questionNumber(stage, block.id, show.qIndex)
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="num text-4xl leading-none text-brass">{num}</span>
        <Caps className="text-[12px] text-stone-400">{`${stage.title} · ${block.title}`}</Caps>
        <span className="ml-auto text-[12.5px] text-stone-400">
          {/* FINAL-ONLY: points don't matter in the final (before: «{q.timer} წმ · {q.points} ქულა») */}
          {q.timer} წმ
        </span>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <p className="mb-1.5 text-[12px] font-semibold tracking-wide text-stone-400">კითხვა (წამყვანისთვის)</p>
          {q.hostText.trim() ? (
            <p className="text-[15px] leading-relaxed whitespace-pre-wrap text-parchment-100">{q.hostText}</p>
          ) : (
            <p className="text-[13.5px] text-stone-400 italic">ტექსტი არ არის დამატებული.</p>
          )}
          {q.image && (
            <div className="mt-3 flex items-center gap-2 text-[12.5px] text-stone-400">
              <ImageIcon className="size-4 text-brass-400" aria-hidden /> კითხვას აქვს სურათი
              <StoredImage id={q.image} fit="cover" className="ml-1 h-10 w-16 rounded ring-1 ring-ink-700" />
            </div>
          )}
        </div>
        <div className="rounded-xl bg-ink-900 p-4 ring-1 ring-ink-700/80">
          <p className="mb-1.5 text-[12px] font-semibold tracking-wide text-sage-400">პასუხი</p>
          <p className="font-display text-lg font-semibold text-parchment-50">{q.answerText.trim() || (q.answerImage ? '(სურათი)' : '—')}</p>
          {q.comment.trim() && <p className="mt-2 text-[13.5px] leading-relaxed text-stone-300">{q.comment}</p>}
          {q.answerImage && <StoredImage id={q.answerImage} fit="cover" className="mt-3 h-20 w-32 rounded ring-1 ring-ink-700" />}
        </div>
      </div>
    </Card>
  )
}

/* ───────────── timer ───────────── */

function TimerCard() {
  const show = useStore((s) => s.show)
  const t = show.timer
  const now = useNow(t.endsAt != null)
  const left = timeLeft(t, now)
  const running = t.endsAt != null && (left ?? 0) > 0
  const paused = t.pausedLeft != null
  const block = useStore((s) => getBlock(s.game, s.show.stageId, s.show.blockId))
  const qTimer = block?.questions[show.qIndex]?.timer ?? 60
  const warn = left != null && left <= 10_000
  return (
    <Card className="p-4">
      <SectionTitle
        aside={
          // away from the big buttons on purpose, so it isn't pressed by accident
          <Button
            size="sm"
            variant="danger"
            onClick={skipTimer}
            disabled={left != null && left <= 0}
            title="დრო ამოწურულად ჩაითვლება და «შემდეგი» პასუხზე გადავა"
            className="-my-1"
          >
            <FastForward className="size-3.5" aria-hidden /> გამოტოვება
          </Button>
        }
      >
        ტაიმერი
      </SectionTitle>
      <div className="flex items-end justify-between gap-3">
        <div
          className={`num text-[64px] leading-none ${left == null ? 'text-ink-500' : left <= 0 ? 'text-ember-400' : warn ? 'text-ember' : 'text-brass'}`}
          aria-live="off"
        >
          {left == null ? formatClock(qTimer * 1000) : left <= 0 ? '0:00' : formatClock(left)}
        </div>
        <span className="pb-2 text-[12.5px] font-semibold text-stone-400">
          {left == null ? 'მზადაა' : left <= 0 ? 'დრო ამოიწურა' : paused ? 'პაუზა' : 'მიდის'}
        </span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-700">
        <div
          className={`h-full rounded-full ${warn ? 'bg-ember-400' : 'bg-brass-400'}`}
          style={{ width: `${left == null ? 100 : (left / (t.duration * 1000)) * 100}%` }}
        />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {running ? (
          <Button variant="primary" size="lg" onClick={pauseTimer} className="col-span-2">
            <Pause className="size-5" aria-hidden /> პაუზა
          </Button>
        ) : paused ? (
          <Button variant="primary" size="lg" onClick={resumeTimer} className="col-span-2">
            <Play className="size-5" aria-hidden /> გაგრძელება
          </Button>
        ) : (
          <Button variant="primary" size="lg" onClick={() => { unlockAudio(); startTimer(qTimer) }} className="col-span-2">
            <Play className="size-5" aria-hidden /> დაწყება · {qTimer} წმ
          </Button>
        )}
        <Button onClick={() => addTime(10)}>
          <Plus className="size-4" aria-hidden /> 10 წმ
        </Button>
        <Button onClick={resetTimer} disabled={left == null}>
          <RotateCcw className="size-4" aria-hidden /> განულება
        </Button>
        <Button size="sm" variant="ghost" onClick={() => startTimer(60)}>60 წმ</Button>
        <Button size="sm" variant="ghost" onClick={() => startTimer(20)}>20 წმ</Button>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-[12px] text-stone-400">
        <Kbd>Space</Kbd> დაწყება / პაუზა
      </p>
    </Card>
  )
}

/* FINAL-ONLY: quick per-team scoring of the first and second days. */
// /* ───────────── quick scoring for the current question ───────────── */
//
// function ScoringCard() {
//   const game = useStore((s) => s.game)
//   const show = useStore((s) => s.show)
//   const marks = useStore((s) => s.scores.marks)
//   const stage = getStage(game, show.stageId)
//   const block = getBlock(game, show.stageId, show.blockId)
//   const q = block?.questions[show.qIndex]
//   if (!stage || !block || !q || show.scene === 'wheel') return null
//   const num = questionNumber(stage, block.id, show.qIndex)
//   const qMarks = marks[stage.id]?.[q.id] ?? {}
//   const teams = stage.teamIds.map((id) => game.teams.find((t) => t.id === id)).filter(Boolean) as { id: string; name: string }[]
//   const count = teams.filter((t) => qMarks[t.id]).length
//   return (
//     <Card className="p-4">
//       <SectionTitle aside={<span className="text-[12.5px] text-stone-400">{count} / {teams.length}</span>}>
//         სწორი პასუხი · კითხვა {num}
//       </SectionTitle>
//       <ul className="flex flex-col gap-1.5">
//         {teams.map((t, i) => {
//           const on = !!qMarks[t.id]
//           return (
//             <li key={t.id}>
//               <button
//                 onClick={() => setMark(stage.id, q.id, t.id, !on)}
//                 aria-pressed={on}
//                 className={`flex w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-left text-[14px] transition-colors ${on ? 'border-sage-400/50 bg-sage-400/12 text-parchment-50' : 'border-ink-700 bg-ink-900 text-stone-300 hover:border-ink-600 hover:text-parchment-100'}`}
//               >
//                 <span
//                   className={`flex size-6 shrink-0 items-center justify-center rounded-md ${on ? 'bg-sage-400 text-ink-950' : 'bg-ink-800 text-transparent ring-1 ring-ink-600'}`}
//                 >
//                   <Check className="size-4" strokeWidth={3} aria-hidden />
//                 </span>
//                 <span className="truncate font-semibold">{t.name}</span>
//                 {i < 9 && <span className="ml-auto"><Kbd>{i + 1}</Kbd></span>}
//               </button>
//             </li>
//           )
//         })}
//       </ul>
//       <a href="#/scores" className="mt-3 inline-block cursor-pointer text-[12.5px] font-semibold text-brass-400 hover:text-brass-300">
//         სრული ცხრილი და კორექცია →
//       </a>
//     </Card>
//   )
// }

/* ───────────── quick screens ───────────── */

function ScreenCard() {
  const show = useStore((s) => s.show)
  // FINAL-ONLY: «all answers», the break and row-by-row results belong to the first and second days.
  // const game = useStore((s) => s.game)
  // const [mins, setMins] = useState(game.settings.breakMinutes)
  const tile = (active: boolean) =>
    `flex h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border text-[12.5px] font-semibold transition-colors ${active ? 'border-brass-400/60 bg-brass-400/12 text-parchment-50' : 'border-ink-700 bg-ink-900 text-stone-300 hover:border-ink-600 hover:text-parchment-100'}`
  const items = [
    { scene: 'title' as const, icon: Type, label: 'სათაური' },
    { scene: 'teams' as const, icon: Users, label: 'გუნდი' },
    // FINAL-ONLY: { scene: 'recap' as const, icon: ListChecks, label: 'ყველა პასუხი' },
    { scene: 'results' as const, icon: Trophy, label: 'ანგარიში' },
    // the closing screen, also to end the final early
    { scene: 'end' as const, icon: Flag, label: 'დასასრული' },
    { scene: 'blank' as const, icon: Square, label: 'შავი ეკრანი', wide: true },
  ]
  return (
    <Card className="p-4">
      <SectionTitle>ეკრანი</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        {items.map(({ scene, icon: Icon, label, wide }) => (
          <button
            key={scene}
            className={`${tile(show.scene === scene)} ${wide ? 'col-span-2' : ''}`}
            onClick={() => {
              if (show.scene === scene && show.quick) return resume()
              showScene(scene)
            }}
          >
            <Icon className="size-4.5 text-brass-400" aria-hidden />
            {label}
          </button>
        ))}
        {/* FINAL-ONLY: the break tile (first and second days), see below. */}
      </div>
      {/* FINAL-ONLY: the break with its minutes, and results row by row (first and second days):
        <button className={tile(show.scene === 'break')} onClick={() => startBreak(mins)}>
          <Coffee className="size-4.5 text-brass-400" aria-hidden />
          შესვენება
        </button>
      <div className="mt-3 flex items-center gap-2 text-[13px] text-stone-300">
        <label htmlFor="brk" className="whitespace-nowrap">შესვენება:</label>
        <input
          id="brk"
          type="number"
          min={0}
          max={120}
          value={mins}
          onChange={(e) => setMins(Math.max(0, Number(e.target.value)))}
          className="h-8 w-16 rounded-md border border-ink-700 bg-ink-900 px-2 text-center text-parchment-100 focus:border-brass-400/70 focus:outline-none"
        />
        <span>წუთი</span>
        {show.scene === 'break' && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setShow({ breakEndsAt: null })}>
            ტაიმერის მოხსნა
          </Button>
        )}
      </div>
      <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-[13px] text-stone-300">
        <input
          type="checkbox"
          checked={game.settings.stepwiseResults}
          onChange={(e) => updateGame((g) => (g.settings.stepwiseResults = e.target.checked))}
          className="size-4 accent-[#e3b65c]"
        />
        შედეგები სათითაოდ (ბოლო ადგილიდან, ღილაკით →)
      </label> */}
    </Card>
  )
}

/* ───────────── final stage: the wheel ───────────── */

function WheelCard() {
  const game = useStore((s) => s.game)
  const show = useStore((s) => s.show)
  const scores = useStore((s) => s.scores)
  const w = show.wheel
  const state = wheelState()
  const now = useNow(state === 'spinning', 250)
  const stage = getStage(game, show.stageId)
  if (show.scene !== 'wheel' || !stage) return null
  const items = wheelItems(stage)
  const played = wheelPlayed(scores, stage.id)
  const target = show.qIndex < played.length ? played[show.qIndex] : null
  const it = target != null ? items[target] : null
  const block = it ? stage.blocks.find((b) => b.id === it.blockId) : null
  const left = w && state === 'spinning' ? Math.max(0, w.startAt + w.duration - now) : 0
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-3">
        <RotateCw className={`size-6 text-brass-400 ${state === 'spinning' ? 'animate-spin' : ''}`} aria-hidden />
        <p className="font-display text-lg font-semibold text-parchment-50">ბზრიალა {show.qIndex + 1}</p>
        <span className="text-[13px] text-stone-400">
          დარჩა {items.length - played.length} / {items.length}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {state === 'ready' && (
            <Button variant="primary" size="lg" onClick={spinWheel}>
              <RotateCw className="size-5" aria-hidden /> დატრიალება
            </Button>
          )}
          {state === 'spinning' && (
            <Button onClick={finishSpin}>
              <FastForward className="size-4" aria-hidden /> გაჩერება · {Math.ceil(left / 1000)} წმ
            </Button>
          )}
          {state !== 'ready' && (
            <Button variant="ghost" onClick={() => confirm('გაუქმდეს ეს დატრიალება? სექტორი ისევ თავისუფალი გახდება.') && undoSpin()}>
              <Undo2 className="size-4" aria-hidden /> გაუქმება
            </Button>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1" aria-hidden="true">
        {Array.from({ length: wheelSectorCount(stage) }, (_, i) => {
          const free = i < items.length && !played.includes(i)
          const isTarget = target === i
          return (
            <span
              key={i}
              title={i < items.length ? `სექტორი ${i + 1}` : 'ცარიელი'}
              className={`size-3 rounded-[3px] ${
                isTarget
                  ? 'bg-brass-300'
                  : free
                    ? 'bg-brass-400/45'
                    : i < items.length
                      ? 'bg-ink-600'
                      : 'ring-1 ring-ink-700 ring-inset'
              }`}
            />
          )
        })}
      </div>
      {it && block && (
        <p className="mt-3 text-[14px] text-stone-300">
          {state === 'spinning' ? 'ისარი გაჩერდება: ' : 'ამოვიდა: '}
          <span className="font-semibold text-parchment-50">
            {it.qIndex < 0 ? block.title : `კითხვა ${target! + 1}`}
          </span>
          {it.qIndex >= 0 && block.questions[it.qIndex]?.answerText ? (
            <span className="text-stone-400"> · პასუხი: {block.questions[it.qIndex].answerText}</span>
          ) : null}
        </p>
      )}
    </Card>
  )
}

/* ───────────── final stage: a lost blitz ends early ───────────── */

/** After the first wrong answer the blitz (or superblitz) is lost: its other questions can be skipped. */
function BlitzLostCard() {
  const game = useStore((s) => s.game)
  const scores = useStore((s) => s.scores)
  const show = useStore((s) => s.show)
  const stage = getStage(game, show.stageId)
  const block = getBlock(game, show.stageId, show.blockId)
  const teamId = stage?.teamIds[0]
  if (!stage || !isFinalStage(stage) || !block || block.kind === 'regular' || !teamId) return null
  const seq = buildSequence(game, scores)
  const at = positionIn(seq, show)
  const answered = answeredUpTo(game, seq, stage.id, at < 0 ? seq.length : at)
  const lost = block.questions.some((x) => answered.has(x.id) && !scores.marks[stage.id]?.[x.id]?.[teamId])
  const scoreStep = seq.find((s) => s.scene === 'results' && s.blockId === block.id)
  if (!lost || !scoreStep || at < 0 || seq.indexOf(scoreStep) <= at + 1) return null
  const name = block.title || KIND_LABEL[block.kind]
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-ember-400/40 bg-ember-400/[0.06] p-4">
      <p className="min-w-0 flex-1 text-[14px] text-stone-300">
        <span className="font-semibold text-ember-300">{name} წაგებულია</span> — ერთი არასწორი პასუხი და ქულა ტელემაყურებლებს ერიცხებათ.
        დარჩენილი კითხვები შეგიძლიათ გამოტოვოთ.
      </p>
      <Button variant="primary" onClick={() => goTo(scoreStep)}>
        <SkipForward className="size-4" aria-hidden /> ანგარიშზე გადასვლა
      </Button>
    </section>
  )
}

/* ───────────── final stage: experts vs viewers ───────────── */

function FinalScoreCard() {
  const game = useStore((s) => s.game)
  const scores = useStore((s) => s.scores)
  const show = useStore((s) => s.show)
  const stage = getStage(game, show.stageId)
  if (!stage || !isFinalStage(stage)) return null
  const seq = buildSequence(game, scores)
  const at = positionIn(seq, show)
  const answered = answeredUpTo(game, seq, stage.id, at < 0 ? seq.length : at)
  const { experts, viewers } = finalScore(stage, scores, answered)
  const teamId = stage.teamIds[0]
  const block = getBlock(game, show.stageId, show.blockId)
  const q = block?.questions[show.qIndex]
  const onQuestion = (show.scene === 'question' || show.scene === 'answer') && !!q && !!block
  // which button was pressed for this question: the last press, or else a «correct» kept in the score
  const marked = !!(teamId && q && scores.marks[stage.id]?.[q.id]?.[teamId])
  const pressed = q && show.verdict?.qid === q.id ? show.verdict.side : marked ? 'experts' : null
  const look = (which: 'experts' | 'viewers') =>
    pressed == null
      ? ''
      : pressed !== which
        ? 'opacity-35'
        : which === 'experts'
          ? 'ring-4 ring-sage-300 ring-offset-2 ring-offset-ink-900'
          : '!bg-ember-400 !text-ink-950 !border-ember-400 ring-4 ring-ember-300 ring-offset-2 ring-offset-ink-900'

  const side = (which: 'experts' | 'viewers', label: string, value: number, id: string | undefined) => {
    const warm = which === 'experts'
    return (
      <div
        className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 ${warm ? 'border-brass-400/35 bg-brass-400/[0.06]' : 'border-azure-400/35 bg-azure-400/[0.06]'}`}
      >
        <span className="line-clamp-2 min-h-8 text-center text-[12px] leading-tight font-semibold text-stone-300">{label}</span>
        <span className={`num text-[34px] leading-none ${warm ? 'text-brass-300' : 'text-azure-300'}`}>{value}</span>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" disabled={!id} onClick={() => id && bumpAdjust(stage.id, id, -1)} aria-label={`${label}: −1`}>
            <Minus className="size-4" aria-hidden />
          </Button>
          <Button size="sm" variant="ghost" disabled={!id} onClick={() => id && bumpAdjust(stage.id, id, 1)} aria-label={`${label}: +1`}>
            <Plus className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
    )
  }

  return (
    <Card className="p-4">
      <SectionTitle aside={<Button size="sm" variant="ghost" onClick={() => showScene('results')}>ეკრანზე</Button>}>ანგარიში</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        {side('experts', stage.expertsLabel?.trim() || EXPERTS_LABEL, experts, teamId)}
        {side('viewers', stage.viewersLabel?.trim() || VIEWERS_LABEL, viewers, VIEWERS_ID)}
      </div>

      {onQuestion ? (
        <>
          <p className="mt-4 text-[12.5px] text-stone-400">
            კითხვა <span className="num text-parchment-100">{questionNumber(stage, block.id, show.qIndex)}</span>
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button
              variant="success"
              size="lg"
              aria-pressed={pressed === 'experts'}
              className={look('experts')}
              onClick={() => {
                unlockAudio()
                callVerdict('experts')
              }}
            >
              <Check className="size-5" strokeWidth={3} aria-hidden /> სწორია
            </Button>
            <Button
              variant="danger"
              size="lg"
              aria-pressed={pressed === 'viewers'}
              className={look('viewers')}
              onClick={() => {
                unlockAudio()
                callVerdict('viewers')
              }}
            >
              <X className="size-5" strokeWidth={3} aria-hidden /> არასწორია
            </Button>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-stone-400">
            ღილაკი მხოლოდ ანგარიშს ასწორებს: ხმა არ ისმის და პროექტორზე არაფერი ჩანს. დაჭერილი ღილაკი აქ გამოიკვეთება.
          </p>
        </>
      ) : (
        <p className="mt-3 text-[12.5px] leading-relaxed text-stone-400">
          კითხვის ან პასუხის ეკრანზე დააჭირეთ «სწორია» ან «არასწორია». თუ არაფერს დააჭერთ, პასუხის ჩვენების შემდეგ ქულა ტელემაყურებლებს
          ერიცხებათ. +/− — ხელით შესწორება.
        </p>
      )}
    </Card>
  )
}

/* ───────────── answer video ───────────── */

function VideoCard() {
  const game = useStore((s) => s.game)
  const show = useStore((s) => s.show)
  const q = getBlock(game, show.stageId, show.blockId)?.questions[show.qIndex]
  if (show.scene !== 'answer' || !q?.answerVideo) return null
  const yt = /youtu/i.test(q.answerVideo)
  return (
    <Card className="p-4">
      <SectionTitle>
        <span className="flex items-center gap-2">
          <Film className="size-4 text-brass-400" aria-hidden /> ვიდეო-პასუხი
        </span>
      </SectionTitle>
      {yt ? (
        <p className="text-[13px] text-stone-400">YouTube-ის ვიდეო ეკრანზე თავისით ირთვება. საჭიროების შემთხვევაში მართეთ პროექტორის ფანჯარაში.</p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <Button onClick={() => videoCommand('play')}>
            <Play className="size-4" aria-hidden /> დაკვრა
          </Button>
          <Button onClick={() => videoCommand('pause')}>
            <Pause className="size-4" aria-hidden /> პაუზა
          </Button>
          <Button onClick={() => videoCommand('restart')}>
            <RotateCcw className="size-4" aria-hidden /> თავიდან
          </Button>
        </div>
      )}
    </Card>
  )
}

/* ───────────── background music ───────────── */

function MusicCard() {
  const on = useStore((s) => s.game.settings.musicOn !== false)
  const { label, error, paused } = useMusic()
  return (
    <Card className="p-4">
      <SectionTitle
        aside={
          <Button size="sm" variant="ghost" onClick={() => updateGame((g) => (g.settings.musicOn = !on))}>
            {on ? 'გამორთვა' : 'ჩართვა'}
          </Button>
        }
      >
        <span className="flex items-center gap-2">
          <Music className="size-4 text-brass-400" aria-hidden /> მუსიკა
        </span>
      </SectionTitle>
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 truncate text-[13.5px] text-stone-300">
          {!on ? 'გამორთულია' : paused ? 'შეჩერებულია' : label ? `▶ ${label}` : 'ახლა არაფერი უკრავს'}
        </p>
        {on && (
          <Button size="sm" onClick={() => setMusicPaused(!paused)}>
            {paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
            {paused ? 'გაგრძელება' : 'შეჩერება'}
          </Button>
        )}
      </div>
      {error && on && <p className="mt-2 text-[12.5px] text-ember-300">{error}</p>}
    </Card>
  )
}
