// Thin wrapper around the browser's built-in speech synthesis (free, offline on iPad).

const synth: SpeechSynthesis | undefined = typeof window !== 'undefined' ? window.speechSynthesis : undefined

export const speechSupported = () => !!synth

let voicesPromise: Promise<SpeechSynthesisVoice[]> | null = null
export function getVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!synth) return Promise.resolve([])
  if (voicesPromise) return voicesPromise
  voicesPromise = new Promise((resolve) => {
    const done = () => {
      const v = synth.getVoices()
      if (v.length) resolve(v)
      return v.length > 0
    }
    if (done()) return
    synth.addEventListener('voiceschanged', () => done())
    setTimeout(() => resolve(synth.getVoices()), 2500)
  })
  voicesPromise.then((v) => {
    if (!v.length) voicesPromise = null
  })
  return voicesPromise
}

export async function frenchVoices() {
  const all = await getVoices()
  const fr = all.filter((v) => v.lang.toLowerCase().startsWith('fr'))
  const score = (v: SpeechSynthesisVoice) =>
    (/premium|enhanced|améliorée|naturel|natural|neural/i.test(v.name) ? 10 : 0) +
    (v.lang === 'fr-FR' ? 3 : 0) +
    (/amélie|thomas|audrey|marie|aurélie|daniel|google/i.test(v.name) ? 2 : 0) +
    (v.localService ? 1 : 0)
  return fr.sort((a, b) => score(b) - score(a))
}

async function resolveVoice(uri?: string) {
  const voices = await frenchVoices()
  return voices.find((v) => v.voiceURI === uri) ?? voices[0]
}

/** Must be called synchronously inside a user gesture (tap) so iOS allows later speech. */
export function unlockSpeech() {
  if (!synth) return
  try {
    const u = new SpeechSynthesisUtterance(' ')
    u.volume = 0
    synth.speak(u)
  } catch {
    /* ignore */
  }
}

export function cancelSpeech() {
  synth?.cancel()
}

export function splitSentences(text: string): string[] {
  const parts = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?…;:])\s+/)
  const out: string[] = []
  for (const p of parts) {
    if (out.length && (out[out.length - 1].length < 25 || p.length < 12)) out[out.length - 1] += ' ' + p
    else out.push(p)
  }
  return out.filter(Boolean)
}

/**
 * Speaks one chunk. Resolves when finished (or after a safety timeout, since iOS
 * occasionally never fires `end`). Never rejects.
 */
export function speak(text: string, opts: { voiceURI?: string; rate: number }): { done: Promise<void>; cancel: () => void } {
  let cancelled = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const est = ((text.length / 14.5) * 1000) / opts.rate
  const done = new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      resolve()
    }
    if (!synth) {
      timer = setTimeout(finish, est + 300)
      return
    }
    resolveVoice(opts.voiceURI).then((voice) => {
      if (cancelled) return finish()
      const u = new SpeechSynthesisUtterance(text)
      u.lang = voice?.lang ?? 'fr-FR'
      if (voice) u.voice = voice
      u.rate = opts.rate
      u.onend = finish
      u.onerror = () => {
        // "interrupted"/"canceled" come from our own cancel; otherwise fall back to the estimate
        if (cancelled) finish()
        else timer = setTimeout(finish, Math.max(0, est))
      }
      timer = setTimeout(finish, est * 2.5 + 4000)
      synth.speak(u)
    })
  })
  return {
    done,
    cancel: () => {
      cancelled = true
    },
  }
}
