import { useEffect, useRef, useState } from 'react'
import { AskBar } from './components/AskBar'
import { Board, type Tool } from './components/Board'
import { PlacementDialog, SettingsDialog } from './components/Dialogs'
import { Icon } from './components/Icon'
import { PlayerBar } from './components/PlayerBar'
import { Sidebar } from './components/Sidebar'
import { ink, uid } from './drawing/geometry'
import { AIError, CancelledError, generateLesson, hasRoom, NoRoomError, suggestPlacement, type FollowUpChoice, type LessonContext } from './lib/ai'
import { makeDemoSubject } from './lib/demo'
import { player, usePlayer } from './lib/player'
import { unlockSpeech } from './lib/speech'
import { useCurrent, useStore } from './lib/store'
import type { Page, Segment } from './types'

const PEN_COLORS = ['#1f2328', '#1f5fd6', '#d4342c', '#1d8a45', '#e46a12']
const EXAMPLES = [
  'Explique-moi la Révolution française',
  'Le présent simple en anglais',
  'Comment fonctionne la photosynthèse ?',
  'Le théorème de Pythagore',
]
const EMPTY: Segment[] = []

type Placement = { question: string; suggestion: { choice: FollowUpChoice; reason: string } | null; thinking: boolean }

export default function App() {
  const loaded = useStore((s) => s.loaded)
  const settings = useStore((s) => s.settings)
  const { subject, page } = useCurrent()
  const st = usePlayer()

  const [fontsReady, setFontsReady] = useState(false)
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const dark = settings.theme === 'dark' || (settings.theme !== 'light' && systemDark)
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => setSystemDark(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#16181b' : '#f4f2ee')
  }, [dark])
  const [sidebar, setSidebar] = useState(() => window.innerWidth >= 900)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [tool, setTool] = useState<Tool>('none')
  const [penColor, setPenColor] = useState(PEN_COLORS[2])
  const [loading, setLoading] = useState<string | null>(null)
  const [loadingQuestion, setLoadingQuestion] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [placement, setPlacement] = useState<Placement | null>(null)
  const [captions, setCaptions] = useState(false)
  const startedPageRef = useRef<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [restore, setRestore] = useState<{ text: string; n: number } | null>(null)

  /** Cancels whatever request is running and gives the question back to the input. */
  const cancelRequest = (question?: string) => {
    abortRef.current?.abort()
    abortRef.current = null
    setLoading(null)
    setPlacement(null)
    if (question) setRestore({ text: question, n: Date.now() })
  }

  useEffect(() => {
    useStore.getState().load()
    Promise.race([
      Promise.all([document.fonts.load('500 40px Caveat'), document.fonts.load('700 40px Caveat')]),
      new Promise((r) => setTimeout(r, 2500)),
    ]).finally(() => setFontsReady(true))
  }, [])

  useEffect(() => {
    player.voiceURI = settings.voiceURI
  }, [settings.voiceURI])
  useEffect(() => {
    player.setRate(settings.rate)
  }, [settings.rate])

  // Switching page: stop playback and show the finished drawing.
  useEffect(() => {
    if (page && startedPageRef.current === page.id) {
      startedPageRef.current = null
      return
    }
    player.load(page?.segments ?? [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.id])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(t)
  }, [notice])

  const startPlaying = (p: Page, from = 0, segments = p.segments) => {
    startedPageRef.current = p.id
    player.load(segments)
    player.play('draw', from)
  }

  const generate = async (question: string, choice: FollowUpChoice | 'first') => {
    const store = useStore.getState()
    player.stop()
    setTool('none')
    setLoading(choice === 'same_page' ? 'Je complète ton dessin…' : 'Je prépare ton explication…')
    setLoadingQuestion(question)
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      let ctx: LessonContext
      if (choice === 'same_page' && subject && page) ctx = { kind: 'same_page', subjectTitle: subject.title, page }
      else if (choice === 'new_page' && subject) ctx = { kind: 'new_page', subjectTitle: subject.title, previousPages: subject.pages }
      else ctx = { kind: 'new_subject' }

      const lesson = await generateLesson(settings, question, ctx, ctrl.signal)
      if (ctrl.signal.aborted) return

      if (ctx.kind === 'same_page') {
        const all = [...ctx.page.segments, ...lesson.segments]
        store.appendSegments(ctx.page.id, lesson.segments)
        startPlaying(ctx.page, ctx.page.segments.length, all)
      } else {
        const newPage: Page = { id: uid('p'), title: lesson.title, segments: lesson.segments, annotations: [], createdAt: Date.now() }
        startedPageRef.current = newPage.id
        if (ctx.kind === 'new_page' && subject) store.addPage(subject.id, newPage)
        else
          store.addSubject({
            id: uid('sub'),
            title: lesson.subject || lesson.title,
            pages: [newPage],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          })
        startPlaying(newPage)
      }
    } catch (e) {
      if (e instanceof CancelledError || ctrl.signal.aborted) return
      if (e instanceof NoRoomError) {
        setNotice('Plus assez de place sur ce dessin : je continue sur une nouvelle page.')
        abortRef.current = null
        generate(question, 'new_page')
        return
      }
      console.error(e)
      setNotice(e instanceof AIError ? e.message : 'Oups, quelque chose s’est mal passé. Réessaie.')
      if (e instanceof AIError && /clé/i.test(e.message)) setSettingsOpen(true)
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null
        setLoading(null)
      }
    }
  }

  const ask = async (question: string) => {
    unlockSpeech()
    if (!settings.apiKey) {
      setNotice('Ajoute d’abord ta clé API dans les réglages.')
      setSettingsOpen(true)
      return
    }
    if (!page || !subject) return generate(question, 'first')
    player.pause()
    setPlacement({ question, suggestion: null, thinking: true })
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      const suggestion = await suggestPlacement(
        settings,
        question,
        subject.title,
        page,
        subject.pages.filter((p) => p.id !== page.id).map((p) => p.title),
        ctrl.signal,
      )
      setPlacement((cur) => (cur && cur.question === question ? { ...cur, suggestion, thinking: false } : cur))
    } catch {
      if (ctrl.signal.aborted) return
      setPlacement((cur) => (cur && cur.question === question ? { ...cur, thinking: false } : cur))
    }
  }

  const showDemo = () => {
    unlockSpeech()
    const s = makeDemoSubject()
    startedPageRef.current = s.pages[0].id
    useStore.getState().addSubject(s)
    startPlaying(s.pages[0])
  }

  const segments = page?.segments ?? EMPTY
  const annotations = page?.annotations ?? []
  const setAnn = (a: typeof annotations) => page && useStore.getState().setAnnotations(page.id, a)
  const caption = st.status !== 'idle' && captions ? segments[st.segIndex]?.narration : null

  if (!loaded || !fontsReady) return <div className="splash">✎ Esquisse</div>

  return (
    <div className={'app' + (sidebar ? ' with-sidebar' : '')}>
      {sidebar && (
        <>
          <div className="sidebar-scrim" onClick={() => setSidebar(false)} />
          <Sidebar onClose={() => setSidebar(false)} onSettings={() => setSettingsOpen(true)} />
        </>
      )}
      <main className="main">
        <header className="topbar">
          {!sidebar && (
            <button className="icon-btn" onClick={() => setSidebar(true)} aria-label="Ouvrir l'historique">
              <Icon name="sidebar" />
            </button>
          )}
          <div className="titles">
            {subject ? (
              <>
                <span className="subject-name">{subject.title}</span>
                <div className="tabs">
                  {subject.pages.map((p) => (
                    <button
                      key={p.id}
                      className={'tab' + (p.id === page?.id ? ' active' : '')}
                      onClick={() => useStore.getState().open(subject.id, p.id)}
                    >
                      {p.title}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <span className="subject-name">Nouveau tableau</span>
            )}
          </div>
          {page && (
            <div className="tools">
              <button className={'icon-btn' + (tool === 'none' ? ' on' : '')} onClick={() => setTool('none')} aria-label="Main">
                <Icon name="hand" />
              </button>
              <button className={'icon-btn' + (tool === 'pen' ? ' on' : '')} onClick={() => setTool('pen')} aria-label="Stylo">
                <Icon name="pen" />
              </button>
              <button className={'icon-btn' + (tool === 'highlighter' ? ' on' : '')} onClick={() => setTool('highlighter')} aria-label="Surligneur">
                <Icon name="marker" />
              </button>
              <button className={'icon-btn' + (tool === 'eraser' ? ' on' : '')} onClick={() => setTool('eraser')} aria-label="Gomme">
                <Icon name="eraser" />
              </button>
              <div className="colors">
                {PEN_COLORS.map((c) => (
                  <button
                    key={c}
                    className={'color-dot' + (c === penColor ? ' on' : '')}
                    style={{ background: ink(c, dark) }}
                    onClick={() => {
                      setPenColor(c)
                      if (tool === 'none' || tool === 'eraser') setTool('pen')
                    }}
                    aria-label="Couleur"
                  />
                ))}
              </div>
              <button className="icon-btn" disabled={!annotations.length} onClick={() => setAnn(annotations.slice(0, -1))} aria-label="Annuler">
                <Icon name="undo" />
              </button>
              <button
                className="icon-btn"
                disabled={!annotations.length}
                onClick={() => confirm('Effacer toutes tes annotations sur cette page ?') && setAnn([])}
                aria-label="Tout effacer"
              >
                <Icon name="trash" />
              </button>
            </div>
          )}
        </header>

        <div className="board-wrap">
          <div className="board-frame">
            <Board
              segments={segments}
              playhead={st}
              annotations={annotations}
              onAnnotations={setAnn}
              tool={page ? tool : 'none'}
              penColor={penColor}
              dark={dark}
              viewKey={page?.id}
              onPenDetected={() => {}}
            />
            {!page && !loading && (
              <div className="welcome">
                <div className="welcome-logo">✎</div>
                <h1>Que veux-tu comprendre aujourd’hui ?</h1>
                <p className="muted">Pose ta question : je t’explique en dessinant, avec ma voix.</p>
                <div className="chips">
                  {EXAMPLES.map((q) => (
                    <button key={q} className="chip" onClick={() => ask(q)}>
                      {q}
                    </button>
                  ))}
                  <button className="chip demo" onClick={showDemo}>
                    ▶ Voir un exemple (sans clé)
                  </button>
                </div>
              </div>
            )}
            {caption && <div className="caption">{caption}</div>}
            {loading && (
              <div className="loading">
                <div className="scribble">
                  <svg viewBox="0 0 120 60" width="160">
                    <path d="M8 40 C20 10 34 10 40 34 S62 54 70 24 S96 6 112 32" />
                  </svg>
                </div>
                <p>{loading}</p>
                <button className="pill cancel-btn" onClick={() => cancelRequest(loadingQuestion)}>
                  <Icon name="close" size={18} /> Annuler
                </button>
              </div>
            )}
          </div>
        </div>

        <footer className="bottom">
          {page && !loading && <PlayerBar segCount={segments.length} captions={captions} onToggleCaptions={() => setCaptions(!captions)} />}
          <AskBar
            onAsk={ask}
            disabled={!!loading}
            placeholder={page ? 'Une question de suivi ?' : 'Pose ta question… ex : explique-moi la photosynthèse'}
            onNotice={setNotice}
            restore={restore}
          />
        </footer>
      </main>

      {notice && (
        <div className="toast" onClick={() => setNotice(null)}>
          {notice}
        </div>
      )}
      {placement && subject && page && (
        <PlacementDialog
          question={placement.question}
          roomLeft={hasRoom(page)}
          pageTitle={page.title}
          subjectTitle={subject.title}
          suggestion={placement.thinking ? null : placement.suggestion}
          onCancel={() => cancelRequest(placement.question)}
          onChoose={(c) => {
            const q = placement.question
            abortRef.current?.abort()
            setPlacement(null)
            generate(q, c)
          }}
        />
      )}
      {placement?.thinking && <div className="thinking-pill">Esquisse réfléchit à la meilleure place…</div>}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}
