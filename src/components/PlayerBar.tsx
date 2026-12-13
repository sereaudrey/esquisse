import { player, usePlayer } from '../lib/player'
import { unlockSpeech } from '../lib/speech'
import { useStore } from '../lib/store'
import { Icon } from './Icon'

const RATES = [0.75, 1, 1.25, 1.5, 2]

export function PlayerBar({ segCount, captions, onToggleCaptions }: { segCount: number; captions: boolean; onToggleCaptions: () => void }) {
  const st = usePlayer()
  const updateSettings = useStore((s) => s.updateSettings)

  const cycleRate = () => {
    const next = RATES[(RATES.indexOf(st.rate) + 1) % RATES.length] ?? 1
    player.setRate(next)
    updateSettings({ rate: next })
  }

  if (st.status === 'idle') {
    return (
      <div className="player-bar idle">
        <button
          className="pill"
          onClick={() => {
            unlockSpeech()
            player.play('audio')
          }}
        >
          <Icon name="speaker" size={20} /> Lancer l'audio
        </button>
        <button
          className="pill primary"
          onClick={() => {
            unlockSpeech()
            player.play('draw')
          }}
        >
          <Icon name="replay" size={20} /> Relancer de 0
        </button>
      </div>
    )
  }

  const prog = player.progress()
  return (
    <div className="player-bar">
      <button className="icon-btn" onClick={() => player.back()} aria-label="Reculer">
        <Icon name="back" />
      </button>
      <button
        className="icon-btn big"
        onClick={() => {
          unlockSpeech()
          player.toggle()
        }}
        aria-label={st.status === 'playing' ? 'Pause' : 'Lecture'}
      >
        <Icon name={st.status === 'playing' ? 'pause' : 'play'} size={24} />
      </button>
      <button className="icon-btn" onClick={() => player.forward()} aria-label="Avancer">
        <Icon name="forward" />
      </button>
      <div
        className="progress"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          unlockSpeech()
          player.seek(Math.floor(((e.clientX - r.left) / r.width) * segCount))
        }}
      >
        <div className="progress-fill" style={{ width: `${prog * 100}%` }} />
        {Array.from({ length: segCount - 1 }, (_, i) => (
          <div key={i} className="progress-tick" style={{ left: `${((i + 1) / segCount) * 100}%` }} />
        ))}
      </div>
      <span className="muted small nowrap">
        {st.segIndex + 1}/{segCount}
      </span>
      <button className="rate-btn" onClick={cycleRate} aria-label="Vitesse">
        ×{st.rate}
      </button>
      <button className={'icon-btn' + (captions ? ' on' : '')} onClick={onToggleCaptions} aria-label="Sous-titres">
        <Icon name="captions" />
      </button>
      <button className="icon-btn" onClick={() => player.stop()} aria-label="Arrêter">
        <Icon name="stop" size={18} />
      </button>
    </div>
  )
}
