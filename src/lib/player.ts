import { useSyncExternalStore } from 'react'
import { elementWeight, speechEstimate } from '../drawing/geometry'
import type { Segment } from '../types'
import { cancelSpeech, speak, splitSentences } from './speech'

export type PlayMode = 'draw' | 'audio'
export type PlayerState = {
  status: 'idle' | 'playing' | 'paused'
  mode: PlayMode
  segIndex: number
  drawT: number // ms of drawing elapsed in current segment
  rate: number
  speechDone: boolean
}

/** Start/end of each element within its segment, as fractions of the segment's drawing time. */
export function elementWindows(seg: Segment): [number, number][] {
  const w = seg.elements.map(elementWeight)
  const total = w.reduce((a, b) => a + b, 0) || 1
  let acc = 0
  return w.map((x) => {
    const s = acc / total
    acc += x
    return [s, acc / total]
  })
}

export function drawDuration(seg: Segment, rate: number) {
  const est = speechEstimate(seg.narration) / rate
  const min = seg.elements.length * 350 / rate
  return Math.max(min, est * 0.88)
}

class Player {
  segments: Segment[] = []
  voiceURI?: string
  state: PlayerState = { status: 'idle', mode: 'draw', segIndex: 0, drawT: 0, rate: 1, speechDone: false }
  private listeners = new Set<() => void>()
  private token = 0
  private raf = 0
  private last = 0
  private sentenceIdx = 0
  private sentences: string[] = []
  private current?: { cancel: () => void }
  onEnded?: () => void

  subscribe = (l: () => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getState = () => this.state
  private set(patch: Partial<PlayerState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((l) => l())
  }

  load(segments: Segment[]) {
    this.stop()
    this.segments = segments
  }

  /** Updates segments without interrupting (e.g. when a follow-up is appended). */
  setSegments(segments: Segment[]) {
    this.segments = segments
  }

  play(mode: PlayMode, fromSeg = 0) {
    this.halt()
    if (!this.segments.length) return
    this.set({ status: 'playing', mode, segIndex: Math.min(fromSeg, this.segments.length - 1), drawT: 0, speechDone: false })
    this.startSegment()
  }

  private startSegment() {
    const seg = this.segments[this.state.segIndex]
    this.sentences = splitSentences(seg.narration)
    this.sentenceIdx = 0
    this.set({ drawT: 0, speechDone: false })
    this.speakNext()
    this.loop()
  }

  private speakNext() {
    const tok = this.token
    if (this.sentenceIdx >= this.sentences.length) {
      this.set({ speechDone: true })
      this.checkAdvance()
      return
    }
    const s = speak(this.sentences[this.sentenceIdx], { voiceURI: this.voiceURI, rate: this.state.rate })
    this.current = s
    s.done.then(() => {
      if (tok !== this.token || this.state.status !== 'playing') return
      this.sentenceIdx++
      this.speakNext()
    })
  }

  private loop() {
    cancelAnimationFrame(this.raf)
    this.last = performance.now()
    const tick = (now: number) => {
      if (this.state.status !== 'playing') return
      const dt = Math.min(100, now - this.last)
      this.last = now
      const seg = this.segments[this.state.segIndex]
      const dur = drawDuration(seg, this.state.rate)
      if (this.state.drawT < dur) this.set({ drawT: Math.min(dur, this.state.drawT + dt) })
      this.checkAdvance()
      if (this.state.status === 'playing') this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  private checkAdvance() {
    if (this.state.status !== 'playing') return
    const seg = this.segments[this.state.segIndex]
    const drawn = this.state.mode === 'audio' || this.state.drawT >= drawDuration(seg, this.state.rate)
    if (!drawn || !this.state.speechDone) return
    if (this.state.segIndex + 1 < this.segments.length) {
      this.set({ segIndex: this.state.segIndex + 1 })
      this.startSegment()
    } else {
      this.halt()
      this.set({ status: 'idle', segIndex: 0, drawT: 0 })
      this.onEnded?.()
    }
  }

  private halt() {
    this.token++
    cancelAnimationFrame(this.raf)
    this.current?.cancel()
    cancelSpeech()
  }

  pause() {
    if (this.state.status !== 'playing') return
    this.halt()
    this.set({ status: 'paused' })
  }

  resume() {
    if (this.state.status !== 'paused') return
    this.set({ status: 'playing' })
    if (!this.state.speechDone) this.speakNext()
    this.loop()
  }

  toggle() {
    if (this.state.status === 'playing') this.pause()
    else if (this.state.status === 'paused') this.resume()
  }

  seek(segIndex: number) {
    const i = Math.max(0, Math.min(this.segments.length - 1, segIndex))
    const wasPaused = this.state.status === 'paused'
    this.play(this.state.mode, i)
    if (wasPaused) this.pause()
  }

  /** Back to the start of the current segment, or the previous one if we're at its very beginning. */
  back() {
    const st = this.state
    const elapsed = st.mode === 'draw' ? st.drawT : this.sentenceIdx * 1000
    this.seek(elapsed < 1500 ? st.segIndex - 1 : st.segIndex)
  }

  forward() {
    if (this.state.segIndex + 1 < this.segments.length) this.seek(this.state.segIndex + 1)
  }

  setRate(rate: number) {
    const seg = this.segments[this.state.segIndex]
    const frac = seg ? this.state.drawT / drawDuration(seg, this.state.rate) : 0
    this.set({ rate, drawT: seg ? frac * drawDuration(seg, rate) : 0 })
  }

  stop() {
    this.halt()
    this.set({ status: 'idle', segIndex: 0, drawT: 0, speechDone: false })
  }

  /** Overall progress 0..1 */
  progress() {
    const st = this.state
    const n = this.segments.length
    if (!n || st.status === 'idle') return 0
    const seg = this.segments[st.segIndex]
    let f = 0
    if (st.mode === 'draw') f = st.drawT / drawDuration(seg, st.rate)
    else f = this.sentences.length ? this.sentenceIdx / this.sentences.length : 0
    if (st.speechDone) f = 1
    return (st.segIndex + Math.min(1, f) * 0.999) / n
  }
}

export const player = new Player()

export function usePlayer() {
  return useSyncExternalStore(player.subscribe, player.getState)
}
