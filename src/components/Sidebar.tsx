import { useState } from 'react'
import { useStore } from '../lib/store'
import { Icon } from './Icon'

function fmtDate(t: number) {
  const d = new Date(t)
  const today = new Date()
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

export function Sidebar({ onClose, onSettings }: { onClose: () => void; onSettings: () => void }) {
  const subjects = useStore((s) => s.subjects)
  const currentSubjectId = useStore((s) => s.currentSubjectId)
  const currentPageId = useStore((s) => s.currentPageId)
  const { open, newBoard, renameSubject, deleteSubject, deletePage } = useStore.getState()
  const [menu, setMenu] = useState<string | null>(null)

  const sorted = [...subjects].sort((a, b) => b.updatedAt - a.updatedAt)

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <div className="logo">
          <span className="logo-mark">✎</span> Esquisse
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Replier le volet">
          <Icon name="sidebar" />
        </button>
      </div>
      <button className="new-btn" onClick={newBoard}>
        <Icon name="plus" size={20} /> Nouvelle question
      </button>
      <div className="history">
        {sorted.length === 0 && <p className="muted small pad">Tes sujets apparaîtront ici.</p>}
        {sorted.map((s) => {
          const active = s.id === currentSubjectId
          return (
            <div key={s.id} className={'subject' + (active ? ' active' : '')}>
              <div className="subject-row" onClick={() => open(s.id)}>
                <div className="subject-text">
                  <div className="subject-title">{s.title}</div>
                  <div className="muted small">
                    {fmtDate(s.updatedAt)} · {s.pages.length} page{s.pages.length > 1 ? 's' : ''}
                  </div>
                </div>
                <button
                  className="icon-btn small"
                  aria-label="Options"
                  onClick={(e) => {
                    e.stopPropagation()
                    setMenu(menu === s.id ? null : s.id)
                  }}
                >
                  <Icon name="more" size={18} />
                </button>
              </div>
              {menu === s.id && (
                <div className="subject-menu">
                  <button
                    onClick={() => {
                      const t = prompt('Nouveau nom du sujet', s.title)
                      if (t?.trim()) renameSubject(s.id, t.trim())
                      setMenu(null)
                    }}
                  >
                    <Icon name="edit" size={16} /> Renommer
                  </button>
                  <button
                    className="danger"
                    onClick={() => {
                      if (confirm(`Supprimer « ${s.title} » et ses ${s.pages.length} page(s) ?`)) deleteSubject(s.id)
                      setMenu(null)
                    }}
                  >
                    <Icon name="trash" size={16} /> Supprimer
                  </button>
                </div>
              )}
              {active && (
                <div className="pages">
                  {s.pages.map((p) => (
                    <div key={p.id} className={'page-link' + (p.id === currentPageId ? ' active' : '')} onClick={() => open(s.id, p.id)}>
                      <Icon name="page" size={15} />
                      <span className="page-title">{p.title}</span>
                      <button
                        className="page-del"
                        aria-label={`Supprimer la page ${p.title}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          const last = s.pages.length === 1
                          if (confirm(last ? `Supprimer « ${p.title} » ? C'est la seule page : le sujet « ${s.title} » sera supprimé aussi.` : `Supprimer la page « ${p.title} » ?`))
                            deletePage(p.id)
                        }}
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <button className="settings-btn" onClick={onSettings}>
        <Icon name="settings" size={20} /> Réglages
      </button>
    </aside>
  )
}
