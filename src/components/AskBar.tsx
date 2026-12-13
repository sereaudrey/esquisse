import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

const Recognition: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined

export function AskBar({
  onAsk, disabled, placeholder, onNotice, restore,
}: {
  restore?: { text: string; n: number } | null
  onAsk: (q: string) => void
  disabled: boolean
  placeholder: string
  onNotice: (msg: string) => void
}) {
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const recRef = useRef<any>(null)
  const baseRef = useRef('')
  useEffect(() => {
    if (restore) setText(restore.text)
  }, [restore])

  const submit = () => {
    const q = text.trim()
    if (!q || disabled) return
    recRef.current?.stop()
    setText('')
    onAsk(q)
  }

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop()
      return
    }
    if (!Recognition) {
      onNotice('La dictée n’est pas disponible ici : utilise le micro 🎤 du clavier de l’iPad.')
      return
    }
    const rec = new Recognition()
    rec.lang = 'fr-FR'
    rec.interimResults = true
    rec.continuous = false
    baseRef.current = text ? text.trim() + ' ' : ''
    rec.onresult = (e: any) => {
      let s = ''
      for (let i = 0; i < e.results.length; i++) s += e.results[i][0].transcript
      setText(baseRef.current + s)
    }
    rec.onerror = (e: any) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed')
        onNotice('Autorise le micro pour Esquisse, ou utilise le micro 🎤 du clavier.')
    }
    rec.onend = () => setListening(false)
    recRef.current = rec
    try {
      rec.start()
      setListening(true)
    } catch {
      setListening(false)
    }
  }

  return (
    <form
      className="ask-bar"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={listening ? 'Je t’écoute…' : placeholder}
        disabled={disabled}
        enterKeyHint="send"
      />
      <button type="button" className={'icon-btn mic' + (listening ? ' listening' : '')} onClick={toggleMic} disabled={disabled} aria-label="Dicter">
        <Icon name="mic" />
      </button>
      <button type="submit" className="send-btn" disabled={disabled || !text.trim()} aria-label="Envoyer">
        <Icon name="send" />
      </button>
    </form>
  )
}
