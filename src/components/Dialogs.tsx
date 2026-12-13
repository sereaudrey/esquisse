import { useEffect, useRef, useState } from 'react'
import { listModels, type FollowUpChoice } from '../lib/ai'
import { frenchVoices, speak, unlockSpeech } from '../lib/speech'
import { useStore } from '../lib/store'
import type { Subject } from '../types'
import { Icon } from './Icon'

export function Modal({ children, onClose, title }: { children: React.ReactNode; onClose?: () => void; title: string }) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          {onClose && (
            <button className="icon-btn" onClick={onClose} aria-label="Fermer">
              <Icon name="close" />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  )
}

export function PlacementDialog({
  question, pageTitle, subjectTitle, roomLeft, suggestion, onChoose, onCancel,
}: {
  question: string
  pageTitle: string
  subjectTitle: string
  roomLeft: boolean
  suggestion: { choice: FollowUpChoice; reason: string } | null
  onChoose: (c: FollowUpChoice) => void
  onCancel: () => void
}) {
  const options: { c: FollowUpChoice; label: string; sub: string }[] = [
    { c: 'same_page', label: 'Ajouter sur ce dessin', sub: roomLeft ? `Compléter « ${pageTitle} »` : 'Plus assez de place sur ce dessin' },
    { c: 'new_page', label: 'Démarrer une nouvelle page', sub: `Dans le sujet « ${subjectTitle} »` },
  ]
  if (suggestion?.choice === 'new_subject') options.push({ c: 'new_subject', label: 'Nouveau sujet', sub: 'Ça n’a pas de rapport avec ce sujet' })
  return (
    <Modal title="Où je dessine ?" onClose={onCancel}>
      <p className="question-quote">« {question} »</p>
      {suggestion?.reason && <p className="muted">{suggestion.reason}</p>}
      <div className="choices">
        {options.map((o) => (
          <button
            key={o.c}
            className={'choice' + (suggestion?.choice === o.c ? ' recommended' : '')}
            disabled={o.c === 'same_page' && !roomLeft}
            onClick={() => {
              unlockSpeech()
              onChoose(o.c)
            }}
          >
            <span className="choice-label">
              {o.label}
              {suggestion?.choice === o.c && <span className="badge">Conseillé</span>}
            </span>
            <span className="muted small">{o.sub}</span>
          </button>
        ))}
      </div>
    </Modal>
  )
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const settings = useStore((s) => s.settings)
  const { updateSettings, importData } = useStore.getState()
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [models, setModels] = useState<string[]>([])
  const [msg, setMsg] = useState('')
  const [showKey, setShowKey] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    frenchVoices().then(setVoices)
  }, [])

  const loadModels = async () => {
    setMsg('Chargement des modèles…')
    try {
      const m = await listModels(settings)
      setModels(m)
      setMsg(`${m.length} modèles trouvés.`)
    } catch (e: any) {
      setMsg(e?.message ?? 'Erreur')
    }
  }

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ app: 'esquisse', version: 1, subjects: useStore.getState().subjects })], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `esquisse-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  const onImport = async (f: File) => {
    try {
      const data = JSON.parse(await f.text())
      const subjects: Subject[] = data?.subjects
      if (!Array.isArray(subjects)) throw new Error()
      importData(subjects)
      setMsg(`${subjects.length} sujet(s) importé(s).`)
    } catch {
      setMsg('Ce fichier n’est pas une sauvegarde Esquisse.')
    }
  }

  return (
    <Modal title="Réglages" onClose={onClose}>
      <section className="settings">
        <h3>Intelligence artificielle</h3>
        <label>
          Clé API
          <div className="row">
            <input
              type={showKey ? 'text' : 'password'}
              value={settings.apiKey}
              onChange={(e) => updateSettings({ apiKey: e.target.value.trim() })}
              placeholder="Colle ta clé Mammouth ici"
              autoComplete="off"
            />
            <button className="pill" onClick={() => setShowKey(!showKey)}>
              {showKey ? 'Masquer' : 'Voir'}
            </button>
          </div>
          <span className="muted small">Stockée uniquement sur cet appareil.</span>
        </label>
        <label>
          Modèle
          <div className="row">
            <input list="models" value={settings.model} onChange={(e) => updateSettings({ model: e.target.value.trim() })} />
            <button className="pill" onClick={loadModels} disabled={!settings.apiKey}>
              Lister
            </button>
          </div>
          <datalist id="models">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          {models.length > 0 && (
            <select value={settings.model} onChange={(e) => updateSettings({ model: e.target.value })}>
              {!models.includes(settings.model) && <option value={settings.model}>{settings.model}</option>}
              {models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          )}
        </label>
        <label>
          Adresse de l’API
          <input value={settings.baseUrl} onChange={(e) => updateSettings({ baseUrl: e.target.value.trim() })} />
          <span className="muted small">Par défaut : https://api.mammouth.ai/v1 (toute API compatible OpenAI fonctionne).</span>
        </label>

        <h3>Apparence</h3>
        <div className="segmented" role="radiogroup" aria-label="Thème">
          {(
            [
              ['auto', 'Automatique'],
              ['light', 'Clair'],
              ['dark', 'Sombre'],
            ] as const
          ).map(([v, label]) => (
            <button key={v} role="radio" aria-checked={settings.theme === v} className={settings.theme === v ? 'on' : ''} onClick={() => updateSettings({ theme: v })}>
              {label}
            </button>
          ))}
        </div>
        <span className="muted small">« Automatique » suit le réglage clair/sombre de l’iPad.</span>

        <h3>Voix</h3>
        <label>
          Voix française
          <div className="row">
            <select value={settings.voiceURI ?? ''} onChange={(e) => updateSettings({ voiceURI: e.target.value || undefined })}>
              <option value="">Automatique{voices[0] ? ` (${voices[0].name})` : ''}</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} — {v.lang}
                </option>
              ))}
            </select>
            <button
              className="pill"
              onClick={() => {
                unlockSpeech()
                speak('Bonjour ! Je suis la voix d’Esquisse.', { voiceURI: settings.voiceURI, rate: settings.rate })
              }}
            >
              Tester
            </button>
          </div>
          <span className="muted small">
            Astuce iPad : Réglages › Accessibilité › Contenu énoncé › Voix › Français, pour télécharger une voix « améliorée » plus naturelle (gratuit).
          </span>
        </label>

        <h3>Mes données</h3>
        <div className="row">
          <button className="pill" onClick={exportData}>
            Exporter une sauvegarde
          </button>
          <button className="pill" onClick={() => fileRef.current?.click()}>
            Importer
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
        </div>
        <span className="muted small">Tout est stocké sur cet iPad. Ajoute Esquisse à l’écran d’accueil pour que Safari conserve tes données.</span>
        {msg && <p className="notice">{msg}</p>}
      </section>
    </Modal>
  )
}
