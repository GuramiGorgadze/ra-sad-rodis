import { ArrowUp, CloudCheck, CloudOff, Download, LoaderCircle, LogOut, Plus, RotateCcw, Trash2, TriangleAlert, Upload, Volume2 } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { AppHeader, Button, Card, Field, Input, SectionTitle, Textarea } from '../components/ui'
import { dbProblem, dropStash, logout, restoreStash, useCloud, type ServerInfo, type StashEntry } from '../lib/cloud'
import { EXPERTS_LABEL, KIND_DEFAULTS, KIND_LABEL, makeQuestion, VIEWERS_LABEL } from '../lib/defaults'
import { BLITZ_SIZE, finalStage } from '../lib/final'
import { exportBackup, importBackup } from '../lib/io'
import { isPlayed, questionNumber, wheelItems, wheelPlayed, wheelSectorCount } from '../lib/sequence'
import { gong } from '../lib/sound'
import { resetFinal, updateGame, useStore } from '../lib/store'
import type { Block, Game, Question, Stage } from '../lib/types'
import { ImageDrop } from './ImageDrop'
import { SoundsCard, VideoField } from './MediaFields'
// FINAL-ONLY: used only by the full editor of the first and second days (commented out at the end of this file).
// import { ArrowDown, Check, FlaskConical, Layers, Settings2, Sparkles, Users } from 'lucide-react'
// import { Segmented } from '../components/ui'
// import { makeBlock, uid } from '../lib/defaults'
// import { cleanupImages, loadDemo, resetEverything } from '../lib/io'
// import { resetWheel } from '../lib/store'
// import type { AnswerMode, BlockKind, StageFormat } from '../lib/types'

/*
 * FINAL-ONLY: the editor is one page with everything the final needs — the team, the questions
 * of the wheel, the blitz and the superblitz, music and sounds, saving and backups.
 * The full editor of the first and second days (every stage and team, stage formats, the demo
 * game, «delete everything»…) is kept at the end of this file, commented out.
 */

const isReady = (q: Question) => !!(q.answerText.trim() || q.answerImage || q.answerVideo)

function blockName(stage: Stage, b: Block) {
  const twins = stage.blocks.filter((x) => x.kind === b.kind).length > 1
  if (twins) return b.title || KIND_LABEL[b.kind]
  return b.kind === 'regular' ? 'კითხვები' : KIND_LABEL[b.kind]
}

export default function EditorPage() {
  const stage = useStore((s) => finalStage(s.game))
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const links: [string, string][] = [
    ['ed-final', 'ფინალი'],
    ...(stage?.blocks.filter(isPlayed).map((b): [string, string] => [`ed-${b.id}`, blockName(stage, b)]) ?? []),
    ['ed-sounds', 'მუსიკა'],
    ['ed-files', 'სარეზერვო ასლი'],
  ]
  return (
    <div className="flex h-full flex-col bg-ink-900">
      <AppHeader route="/editor" />
      {/* relative: the hidden file inputs inside are placed against this scroll area. Without it they stretch the browser page, which then scrolls on into a blank area. */}
      <main className="scroll-thin relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-5 p-4 lg:p-8">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <PageTitle sub="ყველაფერი, რაც ფინალს სჭირდება. ცვლილებები ავტომატურად ინახება.">ფინალის რედაქტორი</PageTitle>
            <nav className="mb-6 flex flex-wrap gap-1" aria-label="რედაქტორის ნაწილები">
              {links.map(([id, label]) => (
                <Button key={id} size="sm" variant="ghost" onClick={() => jump(id)}>
                  {label}
                </Button>
              ))}
            </nav>
          </div>
          <SaveCard />
          {stage ? (
            <>
              <FinalCard stage={stage} />
              {/* FINAL-ONLY: a saved blitz is hidden — it is no longer played */}
              {stage.blocks.filter(isPlayed).map((b) => (
                <BlockCard key={b.id} stage={stage} block={b} />
              ))}
            </>
          ) : (
            <Card className="p-5">
              <p className="text-[14px] text-stone-300">ფინალი ვერ მოიძებნა — გადატვირთეთ გვერდი.</p>
            </Card>
          )}
          <div id="ed-sounds">
            <SoundsCard />
          </div>
          <TimerSoundCard />
          <FilesCard />
        </div>
      </main>
    </div>
  )
}

/* ───────────────────────── saving ───────────────────────── */

/** Ends a sentence with a full stop, unless it already ends with one. */
const sentence = (s: string) => (/[.…!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`)

const clock = (t: number) => new Date(t).toLocaleTimeString('ka-GE', { hour: '2-digit', minute: '2-digit', hour12: false })
const dateTime = (t: number) =>
  new Date(t).toLocaleString('ka-GE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })

/** Why the server keeps the data on its own disk, from what it can see of its settings (names only). */
function noMongoText(s: ServerInfo) {
  const st = s.setup
  const parts = [`სერვერი MongoDB-ის მისამართს ვერ ხედავს${s.render ? ' — Render-ზე ასე შენახული ყოველი გადატვირთვისას იშლება' : ''}.`]
  if (st?.emptyUri) parts.push('ცვლადი MONGODB_URI არსებობს, მაგრამ ცარიელია: ჩასვით მასში მთლიანი მისამართი, რომელიც იწყება mongodb+srv://.')
  else if (st?.related.length)
    parts.push(`სერვერი ხედავს ამ ცვლადებს: ${st.related.join(', ')}, მაგრამ არცერთში არ არის მისამართი, რომელიც იწყება mongodb+srv:// ან mongodb://.`)
  else if (s.render)
    parts.push(
      `ამ სერვისს ასეთი ცვლადი საერთოდ არ აქვს. Render-ში გახსენით სწორედ ეს სერვისი${st?.service ? ` («${st.service}»)` : ''} → Environment → MONGODB_URI. თუ ცვლადი Environment Group-შია, ჯგუფი ამ სერვისზე უნდა იყოს მიბმული.`,
    )
  else parts.push('დააყენეთ MONGODB_URI (ან ჩაწერეთ ის .env ფაილში პროექტის საქაღალდეში) და სერვერი თავიდან ჩართეთ.')
  if (s.render) {
    const since = st?.startedAt
      ? `სერვერი ჩაირთო ${dateTime(Date.parse(st.startedAt))}-ზე${st.commit ? ` (კომიტი ${st.commit}${st.branch ? `, ბრანჩი ${st.branch}` : ''})` : ''}. `
      : ''
    parts.push(`${since}ცვლადის დამატების ან შეცვლის შემდეგ სერვისი თავიდან უნდა გაეშვას: Render → Manual Deploy → «Deploy latest commit».`)
  }
  return parts.join(' ')
}

/** Where the data is saved, and in words what is wrong when it isn't. */
function SaveCard() {
  const c = useCloud()
  if (c.mode === 'checking') return null
  const db = dbProblem(c.server)
  let tone: 'ok' | 'busy' | 'warn' | 'bad' = 'ok'
  let title: string
  let text: string | null = null
  if (c.mode === 'local') {
    tone = 'warn'
    title = 'ინახება მხოლოდ ამ ბრაუზერში'
    text =
      'გვერდი სერვერის გარეშეა გახსნილი (ფაილიდან ან სტატიკური საიტიდან), ამიტომ MongoDB-ში არაფერი იგზავნება. ონლაინ შესანახად გახსენით საიტის მისამართი (Render). აქ უკვე მომზადებულის გადასატანად: ჩამოტვირთეთ სარეზერვო ასლი (ქვემოთ) და ატვირთეთ საიტზე.'
  } else if (c.mode === 'offline') {
    tone = 'bad'
    title = 'სერვერი მიუწვდომელია — ვცდით თავიდან…'
    text = 'ცვლილებები ამ ბრაუზერში ინახება და აიტვირთება, როგორც კი კავშირი აღდგება. უფასო Render სერვერს გაღვიძებას ერთ წუთამდე სჭირდება.'
  } else if (db) {
    tone = 'bad'
    title = 'MongoDB არ არის დაკავშირებული'
    text = `${sentence(db)} ცვლილებები ამ ბრაუზერში ინახება და აიტვირთება, როგორც კი ბაზა დაუკავშირდება.`
  } else if (c.status === 'error') {
    tone = 'bad'
    title = 'ვერ შეინახა — ვცდით თავიდან'
    text = `${c.error ? `${sentence(c.error)} ` : ''}ცვლილებები ამ ბრაუზერში ინახება და აიტვირთება, როგორც კი შეძლებს.`
  } else if (c.server?.storage === 'file') {
    tone = 'warn'
    title = 'ინახება სერვერზე, მაგრამ არა MongoDB-ში'
    text = noMongoText(c.server)
  } else if (!c.synced || c.status === 'saving') {
    tone = 'busy'
    title = c.synced ? 'ინახება…' : 'იტვირთება სერვერიდან…'
  } else {
    title = `ყველაფერი შენახულია MongoDB-ში${c.savedAt ? ` · ${clock(c.savedAt)}` : ''}`
    text =
      'ნებისმიერ კომპიუტერზე გახსენით ეს მისამართი და შეიყვანეთ პაროლი — ყველაფერი ჩაიტვირთება. ფაილები ამ კომპიუტერშიც ინახება, ასე რომ თამაშის დროს ინტერნეტის გაწყვეტა არ შეგიშლით.'
  }
  const Icon = tone === 'ok' ? CloudCheck : tone === 'busy' ? LoaderCircle : tone === 'warn' ? TriangleAlert : CloudOff
  const box =
    tone === 'bad'
      ? 'bg-ember-400/[0.08] ring-ember-400/30'
      : tone === 'warn'
        ? 'bg-brass-400/[0.07] ring-brass-400/30'
        : 'bg-sage-400/[0.06] ring-sage-400/25'
  const iconColor = tone === 'bad' ? 'text-ember-400' : tone === 'warn' ? 'text-brass-400' : 'text-sage-400'
  return (
    <Card className="p-5">
      <SectionTitle
        aside={
          c.mode === 'cloud' ? (
            <Button size="sm" variant="ghost" onClick={logout}>
              <LogOut className="size-4" aria-hidden /> გასვლა
            </Button>
          ) : undefined
        }
      >
        შენახვა
      </SectionTitle>
      <div className={`flex items-start gap-3 rounded-xl p-3.5 ring-1 ${box}`}>
        <Icon className={`mt-0.5 size-5 shrink-0 ${iconColor} ${tone === 'busy' ? 'animate-spin' : ''}`} aria-hidden />
        <div className="min-w-0">
          <p role="status" className="font-semibold text-parchment-100">
            {title}
          </p>
          {text && <p className="mt-1 max-w-4xl text-[13.5px] leading-relaxed text-stone-300">{text}</p>}
        </div>
      </div>
      {c.mode === 'cloud' && c.mediaPending > 0 && (
        <p className="mt-3 text-[13px] text-brass-300">
          {c.mediaPending} ფაილი (სურათი, ხმა ან ვიდეო) ჯერ არ აიტვირთა სერვერზე — ვცდით თავიდან. არ დახუროთ ეს ფანჯარა, სანამ არ აიტვირთება.
        </p>
      )}
      {c.mode === 'cloud' && c.mediaTooBig > 0 && (
        <p className="mt-3 text-[13px] text-ember-300">
          {c.mediaTooBig} ფაილი სერვერისთვის ძალიან დიდია (მაქს. {c.server?.mediaLimitMB ?? 15} მბ) და მხოლოდ ამ კომპიუტერშია. გამოიყენეთ YouTube
          ბმული ან შეკუმშეთ ფაილი.
        </p>
      )}
      {c.stash.length > 0 && <StashList stash={c.stash} />}
    </Card>
  )
}

const answeredCount = (g: Game) =>
  (g.stages ?? [])
    .flatMap((s) => s.blocks ?? [])
    .flatMap((b) => b.questions ?? [])
    .filter((q) => q.answerText?.trim() || q.answerImage || q.answerVideo).length

const stashInfo = (e: StashEntry) => [e.game && `კითხვები (${answeredCount(e.game)} პასუხით)`, e.scores && 'ქულები'].filter(Boolean).join(' · ')

/** Copies that were in this browser and got replaced by the server's version. */
function StashList({ stash }: { stash: StashEntry[] }) {
  return (
    <div className="mt-4 rounded-xl border border-brass-400/30 bg-brass-400/[0.05] p-4">
      <p className="font-semibold text-parchment-100">ამ ბრაუზერის წინა ვერსია</p>
      <p className="mt-1 max-w-4xl text-[13px] leading-relaxed text-stone-400">
        სერვერიდან სხვა ვერსია ჩაიტვირთა. რაც ამ ბრაუზერში იყო და სერვერზე არ აიტვირთა, აქ შეინახა. თუ სწორი ეს ვერსიაა — აღადგინეთ და ის
        სერვერზეც აიტვირთება.
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {[...stash].reverse().map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-2 text-[13.5px] text-stone-300">
            <span className="mr-auto">
              {dateTime(e.at)} · {stashInfo(e)}
            </span>
            <Button size="sm" onClick={() => void exportBackup(e)}>
              <Download className="size-4" aria-hidden /> ჩამოტვირთვა
            </Button>
            <Button
              size="sm"
              onClick={() =>
                confirm('აღდგეს ეს ვერსია? ახლანდელიც აქ შეინახება, ასე რომ ამის გაუქმებაც შეიძლება.') && restoreStash(e.id)
              }
            >
              <RotateCcw className="size-4" aria-hidden /> აღდგენა
            </Button>
            <Button size="sm" variant="ghost" aria-label="ამ ვერსიის წაშლა" onClick={() => confirm('წაიშალოს ეს ვერსია?') && dropStash(e.id)}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ───────────────────────── the final ───────────────────────── */

function FinalCard({ stage }: { stage: Stage }) {
  const game = useStore((s) => s.game)
  const scores = useStore((s) => s.scores)
  const settings = game.settings
  const team = game.teams.find((t) => t.id === stage.teamIds[0])
  const set = <K extends keyof Game['settings']>(k: K, v: Game['settings'][K]) => updateGame((g) => (g.settings[k] = v))
  const items = wheelItems(stage)
  const sectors = wheelSectorCount(stage)
  const played = wheelPlayed(scores, stage.id)
  const started =
    played.length > 0 || Object.keys(scores.marks[stage.id] ?? {}).length > 0 || Object.keys(scores.adjust[stage.id] ?? {}).length > 0
  return (
    <Card className="p-5">
      <div id="ed-final" />
      <SectionTitle>ფინალი</SectionTitle>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="თამაშის სახელი" hint="სათაურის ეკრანზე.">
          <Input value={settings.eventTitle} onChange={(e) => set('eventTitle', e.target.value)} />
        </Field>
        <Field label="ქვესათაური" hint="მაგ. სკოლის სახელი ან თარიღი.">
          <Input value={settings.eventSubtitle} onChange={(e) => set('eventSubtitle', e.target.value)} />
        </Field>
        <Field label="ეტაპის სახელი" hint="ეკრანის ზედა კუთხეში და სათაურის ქვეშ.">
          <Input value={stage.title} onChange={(e) => patchStage(stage.id, (s) => (s.title = e.target.value))} />
        </Field>
        <Field label="გუნდის სახელი" hint="ფინალს ერთი გუნდი თამაშობს — ტელემაყურებლების წინააღმდეგ.">
          <Input
            value={team?.name ?? ''}
            onChange={(e) =>
              updateGame((g) => {
                const t = g.teams.find((x) => x.id === stage.teamIds[0])
                if (t) t.name = e.target.value
              })
            }
          />
        </Field>
        <Field label="ანგარიში — მარცხენა მხარე">
          <Input value={stage.expertsLabel ?? ''} placeholder={EXPERTS_LABEL} onChange={(e) => patchStage(stage.id, (s) => (s.expertsLabel = e.target.value))} />
        </Field>
        <Field label="ანგარიში — მარჯვენა მხარე">
          <Input value={stage.viewersLabel ?? ''} placeholder={VIEWERS_LABEL} onChange={(e) => patchStage(stage.id, (s) => (s.viewersLabel = e.target.value))} />
        </Field>
      </div>
      <p className="mt-5 max-w-4xl text-[13px] leading-relaxed text-stone-400">
        ბზრიალაზე {sectors} სექტორია: ყოველი კითხვა — ერთი სექტორი, სუპერბლიცი — ერთი სექტორი {BLITZ_SIZE} კითხვით.
        თუ ისარი უკვე ნათამაშევ სექტორზე გაჩერდება, მიდის შემდეგი თავისუფალი (საათის ისრის მიმართულებით). ქულა: კითხვაზე — 1;
        სუპერბლიცზე — 1, თუ სამივე პასუხი სწორია (ერთი შეცდომაც და ქულა ტელემაყურებლებს ერიცხებათ).
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-ink-700 bg-ink-900/70 p-3.5">
        <p className="text-[13.5px] text-stone-300">
          {started ? (
            <>
              ნათამაშევია <span className="num text-parchment-50">{played.length}</span> / {items.length} სექტორი
              {!played.length && ' · ანგარიშში არის ხელით შესწორება'}
            </>
          ) : (
            `ფინალი ჯერ არ დაწყებულა · ${items.length} სექტორი`
          )}
        </p>
        <Button
          variant="danger"
          size="sm"
          className="ml-auto"
          disabled={!started}
          onClick={() =>
            confirm('ფინალი თავიდან დაიწყოს?\n\nყველა სექტორი ისევ თავისუფალი გახდება და ანგარიში 0 : 0.\nკითხვები, პასუხები და სურათები არ წაიშლება.') &&
            resetFinal()
          }
        >
          <RotateCcw className="size-4" aria-hidden /> ფინალის თავიდან დაწყება
        </Button>
        <p className="w-full text-[12.5px] text-stone-400">ცდის შემდეგ აუცილებლად დააჭირეთ, რომ ფინალი ნულიდან დაიწყოს.</p>
      </div>
    </Card>
  )
}

/* ───────────────────────── questions ───────────────────────── */

function BlockCard({ stage, block }: { stage: Stage; block: Block }) {
  const started = useStore((s) => wheelPlayed(s.scores, stage.id).length > 0)
  const [allTimer, setAllTimer] = useState(block.questions[0]?.timer ?? KIND_DEFAULTS[block.kind].timer)
  const regular = block.kind === 'regular'
  const ready = block.questions.filter(isReady).length
  return (
    <Card className="p-4 lg:p-5">
      <div id={`ed-${block.id}`} />
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h2 className="font-display text-xl font-semibold text-parchment-50">{blockName(stage, block)}</h2>
        <span className="text-[13px] text-stone-400">
          {regular ? `${block.questions.length} სექტორი` : `ერთი სექტორი · ${block.questions.length} კითხვა`} ·{' '}
          <span className={ready === block.questions.length ? 'text-sage-400' : ''}>
            მზადაა {ready}/{block.questions.length}
          </span>
        </span>
        <label className="flex items-center gap-2 text-[13px] text-stone-300">
          <span className="whitespace-nowrap">სახელი ეკრანზე</span>
          <Input
            value={block.title}
            placeholder={KIND_LABEL[block.kind]}
            onChange={(e) => patchBlock(stage.id, block.id, (b) => (b.title = e.target.value))}
            className="h-8 w-44 text-[13.5px]"
          />
        </label>
        <div className="ml-auto flex items-center gap-2 text-[13px] text-stone-300">
          <span>ყველას დრო:</span>
          <input
            type="number"
            min={5}
            value={allTimer}
            onChange={(e) => setAllTimer(Number(e.target.value))}
            className="h-8 w-16 rounded-md border border-ink-700 bg-ink-900 px-2 text-center text-parchment-100 focus:border-brass-400/70 focus:outline-none"
            aria-label="ყველა კითხვის დრო წამებში"
          />
          <Button size="sm" onClick={() => patchBlock(stage.id, block.id, (b) => b.questions.forEach((q) => (q.timer = Math.max(1, allTimer))))}>
            მინიჭება
          </Button>
        </div>
      </div>
      {started && (
        <p className="mb-4 max-w-4xl text-[12.5px] leading-relaxed text-brass-300">
          ფინალი უკვე დაწყებულია: კითხვის დამატება, წაშლა ან გადაადგილება ბზრიალას სექტორებს აურევდა. ჯერ «ფინალის თავიდან დაწყება» (ზემოთ). ტექსტის,
          პასუხისა და სურათის შეცვლა ახლაც შეიძლება.
        </p>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        {block.questions.map((q, i) => (
          <QuestionEditor
            key={q.id}
            stage={stage}
            block={block}
            q={q}
            index={i}
            locked={started}
            canDelete={regular || block.questions.length > BLITZ_SIZE}
          />
        ))}
      </div>
      {regular && (
        <Button
          className="mt-4"
          disabled={started}
          onClick={() => patchBlock(stage.id, block.id, (b) => b.questions.push(makeQuestion(b.questions.at(-1)?.timer ?? KIND_DEFAULTS[b.kind].timer)))}
        >
          <Plus className="size-4" aria-hidden /> კითხვის დამატება
        </Button>
      )}
    </Card>
  )
}

/* ───────────────────────── sounds & files ───────────────────────── */

function TimerSoundCard() {
  const settings = useStore((s) => s.game.settings)
  const set = <K extends keyof Game['settings']>(k: K, v: Game['settings'][K]) => updateGame((g) => (g.settings[k] = v))
  return (
    <Card className="p-5">
      <SectionTitle>ტაიმერის ხმა</SectionTitle>
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
        <label className="flex cursor-pointer items-center gap-3 text-[14px] text-parchment-100">
          <input type="checkbox" checked={settings.soundOn} onChange={(e) => set('soundOn', e.target.checked)} className="size-4 accent-[#e3b65c]" />
          ტაიმერის სიგნალები (დაწყება, 10 წამი, დრო!)
        </label>
        <div className="flex items-center gap-3">
          <Volume2 className="size-4 text-stone-400" aria-hidden />
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.volume}
            onChange={(e) => set('volume', Number(e.target.value))}
            className="w-56 accent-[#e3b65c]"
            aria-label="ხმის სიძლიერე"
          />
          <Button size="sm" onClick={() => gong(settings.volume)}>
            მოსმენა
          </Button>
        </div>
      </div>
    </Card>
  )
}

function FilesCard() {
  const file = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string | null>(null)
  return (
    <Card className="p-5">
      <div id="ed-files" />
      <SectionTitle>სარეზერვო ასლი</SectionTitle>
      <p className="mb-4 max-w-3xl text-[13.5px] leading-relaxed text-stone-400">
        ერთი .json ფაილი — კითხვები, ქულები, სურათები და ატვირთული ხმები და ვიდეოები. ჩამოტვირთეთ ფინალის წინ, ყოველი შემთხვევისთვის. ატვირთვა
        ჩაანაცვლებს მიმდინარე თამაშს (ონლაინ რეჟიმში — სერვერზეც).
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => void exportBackup()}>
          <Download className="size-4" aria-hidden /> სარეზერვო ასლის ჩამოტვირთვა
        </Button>
        <Button onClick={() => file.current?.click()}>
          <Upload className="size-4" aria-hidden /> ასლის ატვირთვა
        </Button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f || !confirm('ატვირთვა ჩაანაცვლებს მიმდინარე თამაშს. გავაგრძელოთ?')) return
            try {
              await importBackup(f)
              setMsg('ასლი წარმატებით აიტვირთა.')
            } catch (err) {
              setMsg(String((err as Error).message ?? err))
            }
          }}
        />
        {/* FINAL-ONLY: «დემო თამაში», «სურათების გასუფთავება» and «ყველაფრის წაშლა» are in GeneralSection, commented out below. */}
      </div>
      {msg && (
        <p role="status" className="mt-4 text-[13.5px] text-sage-400">
          {msg}
        </p>
      )}
    </Card>
  )
}

function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="font-display text-2xl font-semibold text-parchment-50">{children}</h1>
      {sub && <p className="mt-1.5 text-[14px] text-stone-400">{sub}</p>}
    </div>
  )
}

/* ───────────────────────── editing helpers ───────────────────────── */

function patchStage(id: string, fn: (s: Stage) => void) {
  updateGame((g) => {
    const s = g.stages.find((x) => x.id === id)
    if (s) fn(s)
  })
}
function patchBlock(stageId: string, blockId: string, fn: (b: Block) => void) {
  patchStage(stageId, (s) => {
    const b = s.blocks.find((x) => x.id === blockId)
    if (b) fn(b)
  })
}
function patchQuestion(stageId: string, blockId: string, qid: string, patch: Partial<Question>) {
  patchBlock(stageId, blockId, (b) => {
    const q = b.questions.find((x) => x.id === qid)
    if (q) Object.assign(q, patch)
  })
}

/**
 * One question. `locked` — the final has started, so questions can't be moved or removed
 * (the wheel numbers its sectors by their order).
 */
function QuestionEditor({
  stage,
  block,
  q,
  index,
  locked = false,
  canDelete = true,
}: {
  stage: Stage
  block: Block
  q: Question
  index: number
  locked?: boolean
  canDelete?: boolean
}) {
  const set = (patch: Partial<Question>) => patchQuestion(stage.id, block.id, q.id, patch)
  const num = questionNumber(stage, block.id, index)
  const ready = isReady(q)
  return (
    <div className="rounded-xl border border-ink-700 bg-ink-900/70 p-4">
      <div className="mb-3 flex items-center gap-3">
        <span className="num w-10 text-3xl leading-none text-brass">{num}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${ready ? 'bg-sage-400/12 text-sage-400' : 'bg-ink-800 text-stone-400'}`}>
          {ready ? 'მზადაა' : 'პასუხი აკლია'}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <label className="flex items-center gap-1.5 text-[12.5px] text-stone-400">
            დრო
            <input
              type="number"
              min={5}
              value={q.timer}
              onChange={(e) => set({ timer: Math.max(1, Number(e.target.value)) })}
              className="h-8 w-14 rounded-md border border-ink-700 bg-ink-900 px-1.5 text-center text-parchment-100 focus:border-brass-400/70 focus:outline-none"
            />
            წმ
          </label>
          {/* FINAL-ONLY: points per question — in the final every sector is worth one point.
          <label className="ml-2 flex items-center gap-1.5 text-[12.5px] text-stone-400">
            ქულა
            <input
              type="number"
              min={0}
              step={0.5}
              value={q.points}
              onChange={(e) => set({ points: Math.max(0, Number(e.target.value)) })}
              className="h-8 w-12 rounded-md border border-ink-700 bg-ink-900 px-1.5 text-center text-parchment-100 focus:border-brass-400/70 focus:outline-none"
            />
          </label> */}
          <Button
            size="sm"
            variant="ghost"
            className="ml-1"
            disabled={locked || index === 0}
            aria-label="ზემოთ"
            onClick={() => patchBlock(stage.id, block.id, (b) => ([b.questions[index - 1], b.questions[index]] = [b.questions[index], b.questions[index - 1]]))}
          >
            <ArrowUp className="size-4" aria-hidden />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={locked || !canDelete}
            aria-label={`კითხვა ${num} — წაშლა`}
            onClick={() => {
              const hasContent = q.hostText || q.answerText || q.image || q.answerImage || q.comment || q.answerVideo
              if (hasContent && !confirm(`წაიშალოს კითხვა ${num}?`)) return
              patchBlock(stage.id, block.id, (b) => (b.questions = b.questions.filter((x) => x.id !== q.id)))
            }}
          >
            <Trash2 className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <p className="font-display text-[11px] font-semibold tracking-[0.18em] text-stone-400">ᲙᲘᲗᲮᲕᲐ</p>
          <ImageDrop value={q.image} onChange={(id) => set({ image: id })} label="სურათი ეკრანზე" className="aspect-[16/10]" />
          <Textarea
            value={q.hostText}
            onChange={(e) => set({ hostText: e.target.value })}
            placeholder="კითხვის ტექსტი — მხოლოდ წამყვანისთვის, ეკრანზე არ ჩანს"
            aria-label="კითხვის ტექსტი"
            rows={3}
          />
        </div>
        <div className="flex flex-col gap-3">
          <p className="font-display text-[11px] font-semibold tracking-[0.18em] text-sage-400">ᲞᲐᲡᲣᲮᲘ</p>
          <Input value={q.answerText} onChange={(e) => set({ answerText: e.target.value })} placeholder="სწორი პასუხი" aria-label="პასუხი" className="font-display text-[15.5px] font-semibold" />
          <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-3">
            <ImageDrop value={q.answerImage} onChange={(id) => set({ answerImage: id })} label="სურათი" compact className="aspect-square" />
            <Textarea
              value={q.comment}
              onChange={(e) => set({ comment: e.target.value })}
              placeholder="კომენტარი (არასავალდებულო) — გამოჩნდება პასუხის ქვეშ"
              aria-label="კომენტარი"
              className="h-full"
            />
          </div>
          <VideoField value={q.answerVideo} onChange={(v) => set({ answerVideo: v })} />
        </div>
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
 * FINAL-ONLY: the full editor of the first and second days, kept as it was.
 * To bring it back: uncomment it together with the imports marked FINAL-ONLY at the top, and
 * rename (or remove) the final-only EditorPage above. QuestionEditor is shared and still works with it.
 * ───────────────────────────────────────────────────────────────────────────── */

// type Section = { kind: 'general' } | { kind: 'teams' } | { kind: 'stage'; id: string }
//
// export default function EditorPage() {
//   const game = useStore((s) => s.game)
//   const [sec, setSec] = useState<Section>({ kind: 'stage', id: game.stages[0]?.id ?? '' })
//   const stage = sec.kind === 'stage' ? game.stages.find((s) => s.id === sec.id) : undefined
//
//   const navItem = (active: boolean) =>
//     `flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[14px] font-semibold transition-colors ${active ? 'bg-ink-800 text-parchment-50 ring-1 ring-ink-700' : 'text-stone-300 hover:bg-ink-850 hover:text-parchment-100'}`
//
//   return (
//     <div className="flex h-full flex-col bg-ink-900">
//       <AppHeader route="/editor" />
//       <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[250px_minmax(0,1fr)]">
//         <aside className="scroll-thin flex min-h-0 flex-col gap-1 overflow-y-auto border-r border-ink-700/70 p-3" aria-label="რედაქტორის განყოფილებები">
//           <button className={navItem(sec.kind === 'general')} onClick={() => setSec({ kind: 'general' })}>
//             <Settings2 className="size-4 text-brass-400" aria-hidden /> ზოგადი და ფაილები
//           </button>
//           <button className={navItem(sec.kind === 'teams')} onClick={() => setSec({ kind: 'teams' })}>
//             <Users className="size-4 text-brass-400" aria-hidden /> გუნდები
//             <span className="ml-auto text-[12px] text-stone-400">{game.teams.length}</span>
//           </button>
//           <p className="mt-4 mb-1 px-3 font-display text-[11px] font-semibold tracking-[0.18em] text-stone-400">ᲔᲢᲐᲞᲔᲑᲘ</p>
//           {game.stages.map((s) => {
//             const total = s.blocks.reduce((n, b) => n + b.questions.length, 0)
//             const filled = s.blocks.reduce((n, b) => n + b.questions.filter((q) => q.answerText.trim() || q.answerImage || q.answerVideo).length, 0)
//             return (
//               <button key={s.id} className={navItem(sec.kind === 'stage' && sec.id === s.id)} onClick={() => setSec({ kind: 'stage', id: s.id })}>
//                 <Layers className="size-4 text-brass-400" aria-hidden />
//                 <span className="truncate">{s.title || 'უსათაურო'}</span>
//                 <span className={`ml-auto text-[12px] ${filled === total ? 'text-sage-400' : 'text-stone-400'}`}>
//                   {filled}/{total}
//                 </span>
//               </button>
//             )
//           })}
//           <Button
//             variant="ghost"
//             size="sm"
//             className="mt-1 justify-start"
//             onClick={() => {
//               const id = uid('s')
//               updateGame((g) => {
//                 g.stages.push({ id, title: 'ახალი ეტაპი', teamIds: g.teams.map((t) => t.id), answerMode: 'each', blocks: [makeBlock('regular', 'ტური 1')] })
//               })
//               setSec({ kind: 'stage', id })
//             }}
//           >
//             <Plus className="size-4" aria-hidden /> ეტაპის დამატება
//           </Button>
//         </aside>
//         <main className="scroll-thin relative min-h-0 overflow-y-auto">
//           <div className="mx-auto max-w-[1400px] p-4 lg:p-8">
//             {sec.kind === 'general' && <GeneralSection />}
//             {sec.kind === 'teams' && <TeamsSection />}
//             {sec.kind === 'stage' && stage && <StageSection stage={stage} onDeleted={() => setSec({ kind: 'general' })} />}
//           </div>
//         </main>
//       </div>
//     </div>
//   )
// }
//
// /* ───────────────────────── general ───────────────────────── */
//
// function GeneralSection() {
//   const settings = useStore((s) => s.game.settings)
//   const file = useRef<HTMLInputElement>(null)
//   const [msg, setMsg] = useState<string | null>(null)
//   const set = <K extends keyof Game['settings']>(k: K, v: Game['settings'][K]) => updateGame((g) => (g.settings[k] = v))
//   return (
//     <>
//       <PageTitle sub="სათაური, ხმა და მონაცემების სარეზერვო ასლი.">ზოგადი</PageTitle>
//       <div className="grid gap-5 xl:grid-cols-2">
//         <Card className="p-5">
//           <SectionTitle>სათაურის ეკრანი</SectionTitle>
//           <div className="grid gap-4">
//             <Field label="თამაშის სახელი">
//               <Input value={settings.eventTitle} onChange={(e) => set('eventTitle', e.target.value)} />
//             </Field>
//             <Field label="ქვესათაური" hint="მაგ. სკოლის სახელი ან თარიღი.">
//               <Input value={settings.eventSubtitle} onChange={(e) => set('eventSubtitle', e.target.value)} />
//             </Field>
//             <Field label="შესვენების ხანგრძლივობა (წუთი)">
//               <Input type="number" min={0} value={settings.breakMinutes} onChange={(e) => set('breakMinutes', Math.max(0, Number(e.target.value)))} className="max-w-32" />
//             </Field>
//           </div>
//         </Card>
//         <Card className="p-5">
//           <SectionTitle>ხმა</SectionTitle>
//           <label className="flex cursor-pointer items-center gap-3 text-[14px] text-parchment-100">
//             <input type="checkbox" checked={settings.soundOn} onChange={(e) => set('soundOn', e.target.checked)} className="size-4 accent-[#e3b65c]" />
//             ტაიმერის სიგნალები (დაწყება, 10 წამი, დრო!)
//           </label>
//           <div className="mt-4 flex items-center gap-3">
//             <Volume2 className="size-4 text-stone-400" aria-hidden />
//             <input
//               type="range"
//               min={0}
//               max={1}
//               step={0.05}
//               value={settings.volume}
//               onChange={(e) => set('volume', Number(e.target.value))}
//               className="w-56 accent-[#e3b65c]"
//               aria-label="ხმის სიძლიერე"
//             />
//             <Button size="sm" onClick={() => gong(settings.volume)}>მოსმენა</Button>
//           </div>
//           <label className="mt-5 flex cursor-pointer items-center gap-3 text-[14px] text-parchment-100">
//             <input type="checkbox" checked={settings.stepwiseResults} onChange={(e) => set('stepwiseResults', e.target.checked)} className="size-4 accent-[#e3b65c]" />
//             შედეგები სათითაოდ — ბოლო ადგილიდან პირველისკენ
//           </label>
//         </Card>
//         <SoundsCard />
//         <OnlineCard />
//         <Card className="p-5 xl:col-span-2">
//           <SectionTitle>ფაილები</SectionTitle>
//           <p className="mb-4 max-w-3xl text-[13.5px] leading-relaxed text-stone-400">
//             სარეზერვო ასლი — ერთი .json ფაილი სურათებიანად. ჩამოტვირთეთ თამაშის წინ, ყოველი შემთხვევისთვის; ატვირთვა ჩაანაცვლებს
//             მიმდინარე თამაშს (ონლაინ რეჟიმში — სერვერზეც).
//           </p>
//           <div className="flex flex-wrap gap-2">
//             <Button variant="primary" onClick={() => void exportBackup()}>
//               <Download className="size-4" aria-hidden /> სარეზერვო ასლის ჩამოტვირთვა
//             </Button>
//             <Button onClick={() => file.current?.click()}>
//               <Upload className="size-4" aria-hidden /> ასლის ატვირთვა
//             </Button>
//             <input
//               ref={file}
//               type="file"
//               accept="application/json,.json"
//               className="sr-only"
//               onChange={async (e) => {
//                 const f = e.target.files?.[0]
//                 e.target.value = ''
//                 if (!f || !confirm('ატვირთვა ჩაანაცვლებს მიმდინარე თამაშს. გავაგრძელოთ?')) return
//                 try {
//                   await importBackup(f)
//                   setMsg('ასლი წარმატებით აიტვირთა.')
//                 } catch (err) {
//                   setMsg(String((err as Error).message ?? err))
//                 }
//               }}
//             />
//             <Button
//               onClick={async () => {
//                 if (!confirm('ჩაიტვირთოს სადემონსტრაციო თამაში? მიმდინარე მონაცემები წაიშლება.')) return
//                 await loadDemo()
//                 setMsg('დემო ჩაიტვირთა — გახსენით პულტი და სცადეთ.')
//               }}
//             >
//               <FlaskConical className="size-4" aria-hidden /> დემო თამაში
//             </Button>
//             <Button
//               variant="ghost"
//               onClick={async () => {
//                 await cleanupImages()
//                 setMsg('გამოუყენებელი სურათები წაიშალა.')
//               }}
//             >
//               <Sparkles className="size-4" aria-hidden /> სურათების გასუფთავება
//             </Button>
//             <Button
//               variant="danger"
//               className="ml-auto"
//               onClick={async () => {
//                 if (!confirm('წაიშალოს ყველაფერი (გუნდები, კითხვები, სურათები, ქულები)?')) return
//                 await resetEverything()
//                 setMsg('ყველაფერი თავიდან დაიწყო.')
//               }}
//             >
//               <RotateCcw className="size-4" aria-hidden /> ყველაფრის წაშლა
//             </Button>
//           </div>
//           {msg && (
//             <p role="status" className="mt-4 text-[13.5px] text-sage-400">
//               {msg}
//             </p>
//           )}
//         </Card>
//       </div>
//     </>
//   )
// }
//
// function OnlineCard() {
//   const { mode } = useCloud()
//   return (
//     <Card className="p-5 xl:col-span-2">
//       <SectionTitle>ონლაინ შენახვა</SectionTitle>
//       {mode === 'cloud' ? (
//         <div className="flex flex-wrap items-center gap-4">
//           <p className="flex-1 text-[13.5px] leading-relaxed text-stone-300">
//             გუნდები, კითხვები, სურათები და ქულები ავტომატურად ინახება სერვერზე. ნებისმიერ კომპიუტერზე გახსენით ეს მისამართი, შეიყვანეთ პაროლი —
//             და ყველაფერი ჩაიტვირთება. სურათები ამ კომპიუტერშიც ინახება, ასე რომ თამაშის დროს ინტერნეტის გაწყვეტა არ შეგიშლით.
//           </p>
//           <SaveStatusInline />
//           <Button variant="ghost" onClick={logout}>
//             <LogOut className="size-4" aria-hidden /> გასვლა
//           </Button>
//         </div>
//       ) : (
//         <p className="text-[13.5px] leading-relaxed text-stone-400">
//           ახლა ყველაფერი ინახება მხოლოდ ამ ბრაუზერში. ონლაინ შესანახად ჩართეთ სერვერი (Render + MongoDB — იხილეთ README).
//         </p>
//       )}
//     </Card>
//   )
// }
//
// function SaveStatusInline() {
//   const status = useCloud((c) => c.status)
//   return (
//     <span className={`text-[13px] font-semibold ${status === 'error' ? 'text-ember-300' : status === 'saving' ? 'text-brass-300' : 'text-sage-400'}`}>
//       {status === 'error' ? 'ვერ შეინახა' : status === 'saving' ? 'ინახება…' : 'შენახულია'}
//     </span>
//   )
// }
//
// /* ───────────────────────── teams ───────────────────────── */
//
// function TeamsSection() {
//   const teams = useStore((s) => s.game.teams)
//   return (
//     <>
//       <PageTitle sub="სახელები შეგიძლიათ ნებისმიერ დროს შეცვალოთ — ეკრანი მაშინვე განახლდება.">გუნდები</PageTitle>
//       <Card className="max-w-2xl p-5">
//         <ol className="flex flex-col gap-2">
//           {teams.map((t, i) => (
//             <li key={t.id} className="flex items-center gap-3">
//               <span className="num w-7 text-right text-xl text-brass-400">{i + 1}</span>
//               <Input
//                 value={t.name}
//                 aria-label={`გუნდი ${i + 1}`}
//                 onChange={(e) => updateGame((g) => (g.teams[i].name = e.target.value))}
//               />
//               <Button
//                 variant="ghost"
//                 aria-label="ზემოთ"
//                 disabled={i === 0}
//                 onClick={() => updateGame((g) => ([g.teams[i - 1], g.teams[i]] = [g.teams[i], g.teams[i - 1]]))}
//               >
//                 <ArrowUp className="size-4" aria-hidden />
//               </Button>
//               <Button
//                 variant="ghost"
//                 aria-label={`${t.name} — წაშლა`}
//                 onClick={() => {
//                   if (!confirm(`წაიშალოს «${t.name}»?`)) return
//                   updateGame((g) => {
//                     g.teams = g.teams.filter((x) => x.id !== t.id)
//                     g.stages.forEach((s) => (s.teamIds = s.teamIds.filter((id) => id !== t.id)))
//                   })
//                 }}
//               >
//                 <Trash2 className="size-4" aria-hidden />
//               </Button>
//             </li>
//           ))}
//         </ol>
//         <Button
//           className="mt-4"
//           onClick={() =>
//             updateGame((g) => {
//               const t = { id: uid('t'), name: `გუნდი ${g.teams.length + 1}` }
//               g.teams.push(t)
//             })
//           }
//         >
//           <Plus className="size-4" aria-hidden /> გუნდის დამატება
//         </Button>
//         <p className="mt-4 text-[13px] text-stone-400">ახალი გუნდი ეტაპს ავტომატურად არ ემატება — მონიშნეთ ეტაპის გვერდზე.</p>
//       </Card>
//     </>
//   )
// }
//
// function StageSection({ stage, onDeleted }: { stage: Stage; onDeleted: () => void }) {
//   const teams = useStore((s) => s.game.teams)
//   const total = stage.blocks.reduce((n, b) => n + b.questions.length, 0)
//   return (
//     <>
//       <div className="mb-6 flex flex-wrap items-end gap-4">
//         <Field label="ეტაპის სახელი" className="min-w-64 flex-1">
//           <Input value={stage.title} onChange={(e) => patchStage(stage.id, (s) => (s.title = e.target.value))} className="h-12 font-display text-xl font-semibold" />
//         </Field>
//         <span className="pb-3 text-[13.5px] text-stone-400">{total} კითხვა · {stage.blocks.length} ტური</span>
//         <Button
//           variant="danger"
//           className="mb-1"
//           onClick={() => {
//             if (!confirm(`წაიშალოს ეტაპი «${stage.title}» ყველა კითხვით?`)) return
//             updateGame((g) => (g.stages = g.stages.filter((s) => s.id !== stage.id)))
//             onDeleted()
//           }}
//         >
//           <Trash2 className="size-4" aria-hidden /> ეტაპის წაშლა
//         </Button>
//       </div>
//
//       <div className="mb-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
//         <Card className="p-5">
//           <SectionTitle
//             aside={
//               <div className="flex gap-1">
//                 <Button size="sm" variant="ghost" onClick={() => patchStage(stage.id, (s) => (s.teamIds = teams.map((t) => t.id)))}>
//                   ყველა
//                 </Button>
//                 <Button size="sm" variant="ghost" onClick={() => patchStage(stage.id, (s) => (s.teamIds = []))}>
//                   არცერთი
//                 </Button>
//               </div>
//             }
//           >
//             მონაწილე გუნდები · {stage.teamIds.length}
//           </SectionTitle>
//           <div className="flex flex-wrap gap-2">
//             {teams.map((t) => {
//               const on = stage.teamIds.includes(t.id)
//               return (
//                 <button
//                   key={t.id}
//                   aria-pressed={on}
//                   onClick={() =>
//                     patchStage(stage.id, (s) => {
//                       // keep the global team order
//                       const set = new Set(s.teamIds)
//                       if (on) set.delete(t.id)
//                       else set.add(t.id)
//                       s.teamIds = teams.map((x) => x.id).filter((id) => set.has(id))
//                     })
//                   }
//                   className={`flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors ${on ? 'border-brass-400/60 bg-brass-400/12 text-parchment-50' : 'border-ink-700 text-stone-400 hover:border-ink-600 hover:text-parchment-100'}`}
//                 >
//                   {on && <Check className="size-3.5 text-brass-400" strokeWidth={3} aria-hidden />}
//                   {t.name}
//                 </button>
//               )
//             })}
//           </div>
//         </Card>
//         <Card className="p-5">
//           <SectionTitle>პასუხების ჩვენება</SectionTitle>
//           <Segmented<AnswerMode>
//             value={stage.answerMode}
//             onChange={(v) => patchStage(stage.id, (s) => (s.answerMode = v))}
//             options={[
//               { value: 'each', label: 'ყოველი კითხვის შემდეგ' },
//               { value: 'end', label: 'ტურის ბოლოს' },
//             ]}
//           />
//           <p className="mt-3 text-[13px] leading-relaxed text-stone-400">
//             ტურის ბოლოს ყოველთვის ჩანს ყველა პასუხის სია და შედეგები. ორ ტურს შორის — შესვენება.
//           </p>
//         </Card>
//       </div>
//
//       <Card className="mb-6 p-5">
//         <SectionTitle
//           aside={
//             stage.format === 'final' ? (
//               <Button size="sm" variant="ghost" onClick={() => confirm('ბზრიალა თავიდან დაიწყოს? ყველა სექტორი ისევ თავისუფალი გახდება.') && resetWheel(stage.id)}>
//                 ბზრიალას განულება
//               </Button>
//             ) : undefined
//           }
//         >
//           ეტაპის ფორმატი
//         </SectionTitle>
//         <Segmented<StageFormat>
//           value={stage.format ?? 'standard'}
//           onChange={(v) => patchStage(stage.id, (s) => (s.format = v))}
//           options={[
//             { value: 'standard', label: 'ჩვეულებრივი' },
//             { value: 'final', label: 'ფინალი · ბზრიალა + ანგარიში' },
//           ]}
//         />
//         {stage.format === 'final' && (
//           <>
//             <p className="mt-3 max-w-4xl text-[13px] leading-relaxed text-stone-400">
//               ბზრიალაზე 12 სექტორია: თითო ჩვეულებრივი კითხვა და მთლიანი ბლიცი / სუპერბლიცი თითო სექტორია. კითხვას ბზრიალა ირჩევს;
//               თუ ისარი უკვე ნათამაშევ სექტორზე გაჩერდება, მიდის შემდეგი თავისუფალი (საათის ისრის მიმართულებით). ანგარიში ჩანს ფორმატით
//               «მოაზროვნეები : ტელემაყურებლები» — ქულა ავტომატურად ითვლება მონიშნული სწორი პასუხებით.
//             </p>
//             <div className="mt-4 grid max-w-2xl gap-4 sm:grid-cols-2">
//               <Field label="მარცხენა მხარე">
//                 <Input value={stage.expertsLabel ?? ''} placeholder={EXPERTS_LABEL} onChange={(e) => patchStage(stage.id, (s) => (s.expertsLabel = e.target.value))} />
//               </Field>
//               <Field label="მარჯვენა მხარე">
//                 <Input value={stage.viewersLabel ?? ''} placeholder={VIEWERS_LABEL} onChange={(e) => patchStage(stage.id, (s) => (s.viewersLabel = e.target.value))} />
//               </Field>
//             </div>
//           </>
//         )}
//       </Card>
//
//       <div className="flex flex-col gap-6">
//         {stage.blocks.map((b, bi) => (
//           <BlockEditor key={b.id} stage={stage} block={b} index={bi} />
//         ))}
//       </div>
//
//       <div className="mt-6 flex flex-wrap gap-2 rounded-2xl border border-dashed border-ink-600 p-4">
//         <span className="mr-2 self-center text-[13.5px] text-stone-400">დაამატეთ:</span>
//         {(['regular', 'blitz', 'superblitz'] as BlockKind[]).map((k) => (
//           <Button
//             key={k}
//             onClick={() =>
//               patchStage(stage.id, (s) => {
//                 const n = s.blocks.filter((x) => x.kind === 'regular').length + 1
//                 s.blocks.push(makeBlock(k, k === 'regular' ? `ტური ${n}` : undefined))
//               })
//             }
//           >
//             <Plus className="size-4" aria-hidden /> {k === 'regular' ? 'ტური' : KIND_LABEL[k]} · {KIND_DEFAULTS[k].count} კითხვა
//           </Button>
//         ))}
//       </div>
//     </>
//   )
// }
//
// function BlockEditor({ stage, block, index }: { stage: Stage; block: Block; index: number }) {
//   const [allTimer, setAllTimer] = useState(block.questions[0]?.timer ?? 60)
//   return (
//     <Card className="p-4 lg:p-5">
//       <div className="mb-4 flex flex-wrap items-center gap-3">
//         <span className="num text-3xl leading-none text-brass">{index + 1}</span>
//         <Input
//           value={block.title}
//           onChange={(e) => patchBlock(stage.id, block.id, (b) => (b.title = e.target.value))}
//           aria-label="ტურის სახელი"
//           className="max-w-64 font-display font-semibold"
//         />
//         <Segmented<BlockKind>
//           value={block.kind}
//           onChange={(v) => patchBlock(stage.id, block.id, (b) => (b.kind = v))}
//           options={[
//             { value: 'regular', label: 'ჩვეულებრივი' },
//             { value: 'blitz', label: 'ბლიცი' },
//             { value: 'superblitz', label: 'სუპერბლიცი' },
//           ]}
//         />
//         <div className="flex items-center gap-2 text-[13px] text-stone-300">
//           <span>ყველას დრო:</span>
//           <input
//             type="number"
//             min={5}
//             value={allTimer}
//             onChange={(e) => setAllTimer(Number(e.target.value))}
//             className="h-8 w-16 rounded-md border border-ink-700 bg-ink-900 px-2 text-center text-parchment-100 focus:border-brass-400/70 focus:outline-none"
//             aria-label="ყველა კითხვის დრო წამებში"
//           />
//           <Button size="sm" onClick={() => patchBlock(stage.id, block.id, (b) => b.questions.forEach((q) => (q.timer = allTimer)))}>
//             მინიჭება
//           </Button>
//         </div>
//         <div className="ml-auto flex gap-1">
//           <Button
//             size="sm"
//             variant="ghost"
//             disabled={index === 0}
//             aria-label="ტური ზემოთ"
//             onClick={() => patchStage(stage.id, (s) => ([s.blocks[index - 1], s.blocks[index]] = [s.blocks[index], s.blocks[index - 1]]))}
//           >
//             <ArrowUp className="size-4" aria-hidden />
//           </Button>
//           <Button
//             size="sm"
//             variant="ghost"
//             disabled={index === stage.blocks.length - 1}
//             aria-label="ტური ქვემოთ"
//             onClick={() => patchStage(stage.id, (s) => ([s.blocks[index + 1], s.blocks[index]] = [s.blocks[index], s.blocks[index + 1]]))}
//           >
//             <ArrowDown className="size-4" aria-hidden />
//           </Button>
//           <Button
//             size="sm"
//             variant="danger"
//             onClick={() => {
//               if (!confirm(`წაიშალოს «${block.title}» და მისი ${block.questions.length} კითხვა?`)) return
//               patchStage(stage.id, (s) => (s.blocks = s.blocks.filter((x) => x.id !== block.id)))
//             }}
//           >
//             <Trash2 className="size-4" aria-hidden /> წაშლა
//           </Button>
//         </div>
//       </div>
//       <div className="grid gap-4 2xl:grid-cols-2">
//         {block.questions.map((q, i) => (
//           <QuestionEditor key={q.id} stage={stage} block={block} q={q} index={i} />
//         ))}
//       </div>
//       <Button
//         className="mt-4"
//         onClick={() => patchBlock(stage.id, block.id, (b) => b.questions.push(makeQuestion(b.questions.at(-1)?.timer ?? KIND_DEFAULTS[b.kind].timer)))}
//       >
//         <Plus className="size-4" aria-hidden /> კითხვის დამატება
//       </Button>
//     </Card>
//   )
// }
