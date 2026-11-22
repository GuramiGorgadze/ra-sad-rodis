import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { soundsOf } from './defaults'
import { loadImageUrl } from './media'
import { buildSequence, getBlock, getStage, positionIn } from './sequence'
import { useStore, type State } from './store'
import { correct as correctChime, wrong as wrongBuzz } from './sound'
import { isSoundLeader, type SoundRole } from './timer'

/*
 * Background music: intro before the first question, a track after every answer
 * (the answer tracks take turns, so the same one never plays twice in a row) and
 * the wheel sound while the wheel spins.
 *
 * A source is either a link — YouTube (played in a hidden YouTube player, needs internet)
 * or a direct audio file — or a file uploaded in the editor (kept with the pictures).
 * Only one window plays: the control panel when it's open, otherwise the projector.
 *
 * The final's verdict stings (correct / wrong) go through a second, independent player,
 * so they never stop the music — the music only steps back while a sting sounds.
 */

interface MusicStatus {
  key: string | null
  label: string | null
  error: string | null
  paused: boolean
}
export const useMusic = create<MusicStatus>(() => ({ key: null, label: null, error: null, paused: false }))

/** Pause / resume the background music by hand (from the control panel). */
const PAUSE_KEY = 'rsr:music-paused'
export const musicPaused = () => localStorage.getItem(PAUSE_KEY) === '1'
export function setMusicPaused(v: boolean) {
  localStorage.setItem(PAUSE_KEY, v ? '1' : '0')
  useMusic.setState({ paused: v })
}
useMusic.setState({ paused: musicPaused() })
window.addEventListener('storage', (e) => {
  if (e.key === PAUSE_KEY) useMusic.setState({ paused: e.newValue === '1' })
})

/* ───────────── what should play now ───────────── */

export interface Wanted {
  key: string
  src: string
  label: string
}

const pick = (list: string[], i: number) => {
  const l = list.filter((x) => x && x.trim())
  return l.length ? l[((i % l.length) + l.length) % l.length] : ''
}

export function wantedMusic(st: Pick<State, 'game' | 'scores' | 'show'>, now = Date.now()): Wanted | null {
  const { game, scores, show } = st
  if (game.settings.musicOn === false) return null
  const sounds = soundsOf(game)
  const scene = show.scene
  if (scene === 'blank' || scene === 'break' || scene === 'question') return null

  // the wheel is spinning
  const w = show.wheel
  if (scene === 'wheel' && w && w.stageId === show.stageId && w.round === show.qIndex && now >= w.startAt - 400 && now < w.startAt + w.duration) {
    const src = pick(sounds.wheel, w.id)
    return src ? { key: `wheel|${w.id}`, src, label: 'ბზრიალა' } : null
  }

  const seq = buildSequence(game, scores)
  const idx = positionIn(seq, show)
  if (idx < 0) return null

  // answer with a video: the video has its own sound
  if (scene === 'answer') {
    const q = getBlock(game, show.stageId, show.blockId)?.questions[show.qIndex]
    if (q?.answerVideo) return null
  }
  // the wheel has stopped: silence until the question
  if (scene === 'wheel') {
    const played = scores.wheel?.[show.stageId ?? ''] ?? []
    if (show.qIndex < played.length) return null
  }

  // look back: what was the last question / answer of this stage?
  for (let i = idx; i >= 0; i--) {
    const s = seq[i]
    if (s.stageId !== show.stageId) break
    if (s.scene === 'question') return null
    if (s.scene === 'answer') {
      // number of answers before this one in the whole game → the tracks take turns
      let ord = 0
      for (let j = 0; j < i; j++) if (seq[j].scene === 'answer') ord++
      const src = pick(sounds.answer, ord)
      return src ? { key: `answer|${s.key}`, src, label: `პასუხის მუსიკა ${(ord % Math.max(1, sounds.answer.filter(Boolean).length)) + 1}` } : null
    }
  }
  const src = pick(sounds.intro, 0)
  const stage = getStage(game, show.stageId)
  return src ? { key: `intro|${stage?.id ?? ''}`, src, label: 'შესავალი მუსიკა' } : null
}

/* ───────────── players ───────────── */

export function youtubeId(url: string): string | null {
  const m = url.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/)
  return m ? m[1] : null
}
export function youtubeStart(url: string): number {
  const m = url.match(/[?&#](?:t|start)=(\d+)(?:s)?/)
  return m ? Number(m[1]) : 0
}
export const isLink = (src: string) => /^https?:\/\//i.test(src.trim())

/* eslint-disable @typescript-eslint/no-explicit-any */
type YTPlayer = any
declare global {
  interface Window {
    YT?: any
    onYouTubeIframeAPIReady?: () => void
  }
}

let ytApi: Promise<any> | null = null
function loadYouTubeApi(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  ytApi ??= new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prev?.()
      resolve(window.YT)
    }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.onerror = () => {
      ytApi = null
      reject(new Error('YouTube ვერ ჩაიტვირთა — შეამოწმეთ ინტერნეტი'))
    }
    document.head.appendChild(s)
  })
  return ytApi
}

type Report = (patch: Partial<MusicStatus>) => void

/**
 * One independent player: a hidden YouTube player plus an <audio> element.
 * Two of them exist — `music` for the looping background tracks and `sfx` for the short
 * verdict stings — so that a sting never interrupts the music that is already playing.
 */
function makeChannel(report: Report) {
  let yt: YTPlayer | null = null
  let ytLoading: Promise<YTPlayer> | null = null
  let ytWanted: { id: string; start: number } | null = null
  let audio: HTMLAudioElement | null = null
  let current: string | null = null
  let looping = true
  let onEnd: (() => void) | null = null
  let fadeTimer = 0

  function ended() {
    const f = onEnd
    onEnd = null
    f?.()
  }

  function ytPlayer(): Promise<YTPlayer> {
    if (yt) return Promise.resolve(yt)
    ytLoading ??= loadYouTubeApi().then(
      (YT) =>
        new Promise<YTPlayer>((resolve) => {
          const holder = document.createElement('div')
          holder.setAttribute('aria-hidden', 'true')
          holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:200px;height:120px;opacity:0;pointer-events:none'
          const el = document.createElement('div')
          holder.appendChild(el)
          document.body.appendChild(holder)
          const p = new YT.Player(el, {
            width: 200,
            height: 120,
            playerVars: { autoplay: 1, controls: 0, disablekb: 1, playsinline: 1, rel: 0 },
            events: {
              onReady: () => {
                yt = p
                resolve(p)
              },
              onStateChange: (e: { data: number }) => {
                if (e.data !== 0 || !ytWanted) return
                // ended → loop the background music, but let a sting finish
                if (looping) {
                  p.seekTo(ytWanted.start, true)
                  p.playVideo()
                } else ended()
              },
              onError: (e: { data: number }) => {
                report({
                  error:
                    e.data === 101 || e.data === 150
                      ? 'ამ ვიდეოს ავტორმა სხვა საიტზე დაკვრა აკრძალა — ატვირთეთ აუდიო ფაილი'
                      : 'YouTube-ის ვიდეო ვერ ჩაირთო',
                })
                ended()
              },
            },
          })
        }),
    )
    return ytLoading
  }

  function stopAudio() {
    clearInterval(fadeTimer)
    const a = audio
    if (!a) return
    audio = null
    a.onended = null
    // short fade-out
    const start = a.volume
    let k = 0
    fadeTimer = window.setInterval(() => {
      k++
      a.volume = Math.max(0, start * (1 - k / 8))
      if (k >= 8) {
        clearInterval(fadeTimer)
        a.pause()
        a.removeAttribute('src')
        a.load()
      }
    }, 40)
  }

  function stop() {
    stopAudio()
    ytWanted = null
    if (yt) {
      try {
        yt.stopVideo()
      } catch {
        /* ignore */
      }
    }
    current = null
    onEnd = null
    report({ key: null, label: null })
  }

  async function play(w: Wanted, volume: number, opts: { loop?: boolean; onEnd?: () => void } = {}) {
    stop()
    looping = opts.loop !== false
    onEnd = opts.onEnd ?? null
    current = w.key
    report({ key: w.key, label: w.label, error: null })
    const src = w.src.trim()
    const id = isLink(src) ? youtubeId(src) : null
    try {
      if (id) {
        ytWanted = { id, start: youtubeStart(src) }
        const p = await ytPlayer()
        if (current !== w.key) return
        p.setVolume(Math.round(volume * 100))
        p.loadVideoById({ videoId: id, startSeconds: ytWanted.start })
        p.playVideo()
        return
      }
      const url = isLink(src) ? src : await loadImageUrl(src)
      if (current !== w.key) return
      if (!url) throw new Error('ფაილი ვერ მოიძებნა')
      const a = new Audio(url)
      a.loop = looping
      a.volume = volume
      a.onended = () => current === w.key && ended()
      audio = a
      await a.play()
    } catch (e) {
      if (current === w.key) report({ error: (e as Error)?.message || 'ვერ ჩაირთო' })
      ended()
    }
  }

  function setVolume(v: number) {
    if (audio) audio.volume = v
    if (yt && ytWanted) {
      try {
        yt.setVolume(Math.round(v * 100))
      } catch {
        /* ignore */
      }
    }
  }

  return { play, stop, setVolume, key: () => current }
}

const music = makeChannel((p) => useMusic.setState(p))
const sfx = makeChannel((p) => {
  if (p.error) useMusic.setState({ error: p.error })
})

/* ───────────── verdict stings ───────────── */

/** While a sting sounds the background music steps back instead of fighting it. */
let duckUntil = 0
const DUCK_RELEASE = 900
function duckFactor(now = Date.now()) {
  const left = duckUntil - now
  if (left <= 0) return 1
  if (left < DUCK_RELEASE) return 0.25 + 0.75 * (1 - left / DUCK_RELEASE)
  return 0.25
}

/** Play a short one-shot sound (a link or an uploaded file) over the music. */
export function playSting(src: string, volume: number, maxSeconds = 8) {
  const key = `sting|${Date.now()}`
  duckUntil = Date.now() + maxSeconds * 1000
  void sfx.play({ key, src, label: 'სიგნალი' }, volume, {
    loop: false,
    onEnd: () => (duckUntil = Math.min(duckUntil, Date.now() + DUCK_RELEASE)),
  })
  // a long track in a verdict slot must not play over the next question
  window.setTimeout(() => sfx.key() === key && sfx.stop(), maxSeconds * 1000)
}

/** Play a source once for testing in the editor (stops after `seconds`). */
export function previewSound(src: string, seconds = 12) {
  const w = { key: `preview|${Date.now()}`, src, label: 'მოსმენა' }
  void music.play(w, useStore.getState().game.settings.musicVolume ?? 0.6)
  window.setTimeout(() => music.key() === w.key && music.stop(), seconds * 1000)
}
export const stopPreview = () => music.stop()

/* ───────────── hook: keeps the right music playing ───────────── */

export function useBackgroundMusic(role: SoundRole) {
  useEffect(() => {
    if (role === 'preview') return
    const tick = () => {
      if (music.key()?.startsWith('preview|')) return
      const st = useStore.getState()
      const leader = isSoundLeader(role)
      const w = leader && !useMusic.getState().paused ? wantedMusic(st) : null
      if (!w) {
        if (music.key()) music.stop()
        return
      }
      const vol = Math.max(0, Math.min(1, st.game.settings.musicVolume ?? 0.6)) * duckFactor()
      if (w.key !== music.key()) void music.play(w, vol)
      else music.setVolume(vol)
    }
    tick()
    const iv = window.setInterval(tick, 250)
    return () => {
      clearInterval(iv)
      music.stop()
    }
  }, [role])
}

/* ───────────── hook: the final's correct / wrong sting ───────────── */

/**
 * Plays the verdict sound once per press, in the same window that plays the music.
 * With no sound set up in the editor a short synthesised chime / buzz is used instead,
 * so the button always does something audible.
 */
export function useVerdictSound(role: SoundRole) {
  const rev = useStore((s) => s.show.verdict?.rev ?? 0)
  const side = useStore((s) => s.show.verdict?.side)
  // a window opened mid-game must not replay the last verdict
  const seen = useRef(rev)
  useEffect(() => {
    if (role === 'preview' || rev === seen.current) return
    seen.current = rev
    if (!side || !isSoundLeader(role)) return
    const game = useStore.getState().game
    const sounds = soundsOf(game)
    const settings = game.settings
    const src = pick(side === 'experts' ? sounds.correct : sounds.wrong, 0)
    if (src) playSting(src, Math.min(1, (settings.musicVolume ?? 0.6) + 0.25))
    else if (settings.soundOn) (side === 'experts' ? correctChime : wrongBuzz)(settings.volume)
  }, [rev, side, role])
}
