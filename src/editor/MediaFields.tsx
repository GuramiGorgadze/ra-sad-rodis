import { Film, LoaderCircle, Music, Play, Plus, Square, Trash2, Upload, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button, Card, Field, Input, SectionTitle } from '../components/ui'
import { DEFAULT_SOUNDS, soundsOf, WHEEL_DEFAULT } from '../lib/defaults'
import { addMediaFile, deleteImage } from '../lib/media'
import { isLink, previewSound, stopPreview } from '../lib/music'
import { updateGame, useStore } from '../lib/store'
import type { SoundSettings } from '../lib/types'

/** Upload an audio / video file; returns its media id. */
function useUpload(accept: 'audio' | 'video') {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (file: File | undefined, onDone: (id: string) => void) => {
    if (!file) return
    if (!file.type.startsWith(accept + '/') && !(accept === 'audio' && file.type.startsWith('video/'))) {
      setError(accept === 'audio' ? 'ეს აუდიო ფაილი არ არის' : 'ეს ვიდეო ფაილი არ არის')
      return
    }
    setError(null)
    setBusy(true)
    try {
      onDone(await addMediaFile(file))
    } catch (e) {
      setError((e as Error)?.message || 'ვერ აიტვირთა')
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

const shortName = (src: string) => (isLink(src) ? src : 'ატვირთული ფაილი')

/* ───────────── one sound slot ───────────── */

function SoundRow({ value, onChange, onRemove }: { value: string; onChange: (v: string) => void; onRemove?: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const up = useUpload('audio')
  const uploaded = !!value && !isLink(value)
  return (
    <div>
      <div className="flex items-center gap-2">
        {uploaded ? (
          <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-ink-700 bg-ink-900 px-3 text-[13.5px] text-parchment-100">
            <Music className="size-4 shrink-0 text-brass-400" aria-hidden /> {shortName(value)}
          </div>
        ) : (
          <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="YouTube ბმული ან აუდიო ფაილის ბმული" className="min-w-0 flex-1" />
        )}
        <Button size="sm" onClick={() => file.current?.click()} title="აუდიო ფაილის ატვირთვა (mp3)">
          {up.busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
        </Button>
        <Button size="sm" disabled={!value.trim()} onClick={() => previewSound(value)} title="მოსმენა (12 წამი)">
          <Play className="size-4" aria-hidden />
        </Button>
        <Button size="sm" variant="ghost" onClick={stopPreview} title="გაჩერება">
          <Square className="size-4" aria-hidden />
        </Button>
        {uploaded && (
          <Button
            size="sm"
            variant="ghost"
            title="ფაილის მოხსნა"
            onClick={() => {
              void deleteImage(value)
              onChange('')
            }}
          >
            <X className="size-4" aria-hidden />
          </Button>
        )}
        {onRemove && (
          <Button size="sm" variant="ghost" onClick={onRemove} aria-label="წაშლა">
            <Trash2 className="size-4" aria-hidden />
          </Button>
        )}
      </div>
      <input
        ref={file}
        type="file"
        accept="audio/*"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          void up.run(f, (id) => {
            if (uploaded) void deleteImage(value)
            onChange(id)
          })
        }}
      />
      {up.error && <p className="mt-1 text-[12px] text-ember-300">{up.error}</p>}
    </div>
  )
}

/* ───────────── settings card: all sounds ───────────── */

export function SoundsCard() {
  const game = useStore((s) => s.game)
  const st = game.settings
  const sounds = soundsOf(game)
  const setList = (k: keyof SoundSettings, list: string[]) =>
    updateGame((g) => {
      g.settings.sounds = { ...soundsOf(g), [k]: list }
    })
  const section = (k: keyof SoundSettings, title: string, hint: string, many: boolean) => (
    <div className="flex flex-col gap-2">
      <p className="text-[13.5px] font-semibold text-parchment-100">{title}</p>
      <p className="-mt-1 text-[12.5px] text-stone-400">{hint}</p>
      {sounds[k].map((v, i) => (
        <SoundRow
          key={i}
          value={v}
          onChange={(nv) => setList(k, sounds[k].map((x, j) => (j === i ? nv : x)))}
          onRemove={many && sounds[k].length > 1 ? () => setList(k, sounds[k].filter((_, j) => j !== i)) : undefined}
        />
      ))}
      {many && (
        <Button size="sm" variant="ghost" className="self-start" onClick={() => setList(k, [...sounds[k], ''])}>
          <Plus className="size-4" aria-hidden /> კიდევ ერთი
        </Button>
      )}
    </div>
  )
  return (
    <Card className="p-5 xl:col-span-2">
      <SectionTitle
        aside={
          <Button
            size="sm"
            variant="ghost"
            onClick={() => confirm('დაბრუნდეს თავდაპირველი ბმულები?') && updateGame((g) => (g.settings.sounds = structuredClone(DEFAULT_SOUNDS)))}
          >
            თავდაპირველი
          </Button>
        }
      >
        მუსიკა და საუნდები
      </SectionTitle>
      <div className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        <label className="flex cursor-pointer items-center gap-3 text-[14px] text-parchment-100">
          <input
            type="checkbox"
            checked={st.musicOn !== false}
            onChange={(e) => updateGame((g) => (g.settings.musicOn = e.target.checked))}
            className="size-4 accent-[#e3b65c]"
          />
          მუსიკა ჩართულია
        </label>
        <label className="flex items-center gap-3 text-[13.5px] text-stone-300">
          ხმა
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={st.musicVolume ?? 0.6}
            onChange={(e) => updateGame((g) => (g.settings.musicVolume = Number(e.target.value)))}
            className="w-44 accent-[#e3b65c]"
            aria-label="მუსიკის ხმის სიძლიერე"
          />
        </label>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        {section('intro', 'შესავალი', 'უკრავს, სანამ პირველი კითხვა დაისმება.', false)}
        {section('answer', 'პასუხის შემდეგ', 'პასუხიდან შემდეგ კითხვამდე. რიგრიგობით — ერთი და იგივე ზედიზედ არ მეორდება. გადასვლისას ითიშება, მოკლე ჩანაწერი მეორდება.', true)}
        {section('wheel', 'ბზრიალა', 'უკრავს, სანამ ბზრიალა ტრიალებს (ფინალის ეტაპი).', false)}
      </div>

      {/* FINAL-ONLY: «სწორია / არასწორია» play no sound any more, so their sound slots are hidden.
      <div className="mt-6 border-t border-ink-700/70 pt-5">
        <p className="font-display text-[12px] font-semibold tracking-[0.16em] text-brass-400">ფინალი · პასუხის შეფასება</p>
        <p className="mt-2 mb-4 max-w-4xl text-[12.5px] leading-relaxed text-stone-400">
          მოკლე სიგნალი, რომელიც ერთხელ ისმის, როცა პულტზე «სწორია» ან «არასწორია» დააჭერთ. ფონის მუსიკა არ ითიშება — სიგნალის დროს
          მხოლოდ ჩაიწევს და მერე ისევ აიწევს. თუ ბმულს არ ჩასვამთ, ისმის მოკლე სინთეზირებული სიგნალი (ტრიალა ან ზუზუნი).
          საუკეთესო შედეგისთვის აიტვირთეთ 2–5 წამიანი mp3.
        </p>
        <div className="grid gap-6 lg:grid-cols-2">
          {section('correct', 'სწორი პასუხი', 'ქულა მოაზროვნეებს.', false)}
          {section('wrong', 'არასწორი პასუხი', 'ქულა ტელემაყურებლებს.', false)}
        </div>
      </div>
      */}
      <div className="mt-5 flex flex-wrap items-end gap-4 border-t border-ink-700/70 pt-4">
        <Field label="ბზრიალას ტრიალი — მინ. (წამი)">
          <Input
            type="number"
            min={3}
            value={st.wheelMin ?? WHEEL_DEFAULT.min}
            onChange={(e) => updateGame((g) => (g.settings.wheelMin = Math.max(3, Number(e.target.value))))}
            className="max-w-28"
          />
        </Field>
        <Field label="მაქს. (წამი)">
          <Input
            type="number"
            min={3}
            value={st.wheelMax ?? WHEEL_DEFAULT.max}
            onChange={(e) => updateGame((g) => (g.settings.wheelMax = Math.max(3, Number(e.target.value))))}
            className="max-w-28"
          />
        </Field>
      </div>
      <p className="mt-4 max-w-4xl text-[12.5px] leading-relaxed text-stone-400">
        YouTube-ის ბმულს ინტერნეტი სჭირდება და ზოგიერთი ვიდეოს ავტორი სხვა საიტზე დაკვრას კრძალავს. ყველაზე საიმედოა mp3 ფაილის ატვირთვა
        (ღილაკი ↑) — ის ამ კომპიუტერში ინახება და ინტერნეტის გარეშეც იმუშავებს. მუსიკა უკრავს პულტის ფანჯარაში (თუ პულტი ღიაა), სხვა შემთხვევაში —
        პროექტორის ფანჯარაში. ბრაუზერი ხმას მხოლოდ მას შემდეგ რთავს, რაც ამ ფანჯარაში ერთხელ დააწკაპუნებთ.
      </p>
    </Card>
  )
}

/* ───────────── answer video for a question ───────────── */

export function VideoField({ value, onChange }: { value: string | null | undefined; onChange: (v: string | null) => void }) {
  const file = useRef<HTMLInputElement>(null)
  const up = useUpload('video')
  const v = value ?? ''
  const uploaded = !!v && !isLink(v)
  return (
    <div>
      <div className="flex items-center gap-2">
        <Film className="size-4 shrink-0 text-brass-400" aria-hidden />
        {uploaded ? (
          <div className="flex h-9 min-w-0 flex-1 items-center rounded-lg border border-ink-700 bg-ink-900 px-3 text-[13px] text-parchment-100">
            ატვირთული ვიდეო
          </div>
        ) : (
          <Input
            value={v}
            onChange={(e) => onChange(e.target.value.trim() ? e.target.value : null)}
            placeholder="ვიდეო-პასუხი: YouTube ბმული (არასავალდებულო)"
            aria-label="ვიდეო-პასუხი"
            className="h-9 min-w-0 flex-1 text-[13px]"
          />
        )}
        <Button size="sm" onClick={() => file.current?.click()} title="ვიდეო ფაილის ატვირთვა (mp4)">
          {up.busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
        </Button>
        {v && (
          <Button
            size="sm"
            variant="ghost"
            aria-label="ვიდეოს მოხსნა"
            onClick={() => {
              if (uploaded) void deleteImage(v)
              onChange(null)
            }}
          >
            <X className="size-4" aria-hidden />
          </Button>
        )}
      </div>
      <input
        ref={file}
        type="file"
        accept="video/*"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          void up.run(f, (id) => {
            if (uploaded) void deleteImage(v)
            onChange(id)
          })
        }}
      />
      {up.error && <p className="mt-1 text-[12px] text-ember-300">{up.error}</p>}
    </div>
  )
}
