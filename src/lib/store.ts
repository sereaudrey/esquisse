import { get as idbGet, set as idbSet } from 'idb-keyval'
import { create } from 'zustand'
import type { Page, Segment, Stroke, Subject } from '../types'

export type Settings = {
  apiKey: string
  baseUrl: string
  model: string
  voiceURI?: string
  rate: number
  theme: 'auto' | 'light' | 'dark'
}

const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  baseUrl: 'https://api.mammouth.ai/v1',
  model: 'gpt-4.1',
  rate: 1,
  theme: 'auto',
}

const SETTINGS_KEY = 'esquisse-settings'
const DATA_KEY = 'esquisse-subjects'

function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }
  } catch {
    return DEFAULT_SETTINGS
  }
}

type State = {
  loaded: boolean
  subjects: Subject[]
  currentSubjectId: string | null
  currentPageId: string | null
  settings: Settings
  load: () => Promise<void>
  newBoard: () => void
  open: (subjectId: string, pageId?: string) => void
  addSubject: (s: Subject) => void
  addPage: (subjectId: string, page: Page) => void
  appendSegments: (pageId: string, segs: Segment[], height?: number) => void
  setAnnotations: (pageId: string, strokes: Stroke[]) => void
  renameSubject: (id: string, title: string) => void
  deleteSubject: (id: string) => void
  deletePage: (pageId: string) => void
  updateSettings: (patch: Partial<Settings>) => void
  importData: (subjects: Subject[]) => void
}

const mapPage = (subjects: Subject[], pageId: string, fn: (p: Page) => Page) =>
  subjects.map((s) =>
    s.pages.some((p) => p.id === pageId) ? { ...s, updatedAt: Date.now(), pages: s.pages.map((p) => (p.id === pageId ? fn(p) : p)) } : s,
  )

export const useStore = create<State>((set, get) => ({
  loaded: false,
  subjects: [],
  currentSubjectId: null,
  currentPageId: null,
  settings: loadSettings(),
  load: async () => {
    let subjects: Subject[] = []
    try {
      subjects = (await idbGet(DATA_KEY)) ?? []
    } catch {
      /* private mode etc. */
    }
    set({ subjects, loaded: true })
    navigator.storage?.persist?.().catch(() => {})
  },
  newBoard: () => set({ currentSubjectId: null, currentPageId: null }),
  open: (subjectId, pageId) => {
    const s = get().subjects.find((x) => x.id === subjectId)
    if (!s) return
    set({ currentSubjectId: subjectId, currentPageId: pageId ?? s.pages[s.pages.length - 1]?.id ?? null })
  },
  addSubject: (s) => set({ subjects: [s, ...get().subjects], currentSubjectId: s.id, currentPageId: s.pages[0]?.id ?? null }),
  addPage: (subjectId, page) =>
    set({
      subjects: get().subjects.map((s) => (s.id === subjectId ? { ...s, updatedAt: Date.now(), pages: [...s.pages, page] } : s)),
      currentSubjectId: subjectId,
      currentPageId: page.id,
    }),
  appendSegments: (pageId, segs, height) =>
    set({ subjects: mapPage(get().subjects, pageId, (p) => ({ ...p, segments: [...p.segments, ...segs], height: height ?? p.height })) }),
  setAnnotations: (pageId, strokes) => set({ subjects: mapPage(get().subjects, pageId, (p) => ({ ...p, annotations: strokes })) }),
  renameSubject: (id, title) => set({ subjects: get().subjects.map((s) => (s.id === id ? { ...s, title } : s)) }),
  deleteSubject: (id) => {
    const st = get()
    set({
      subjects: st.subjects.filter((s) => s.id !== id),
      ...(st.currentSubjectId === id ? { currentSubjectId: null, currentPageId: null } : {}),
    })
  },
  deletePage: (pageId) => {
    const st = get()
    let subjects = st.subjects.map((s) => ({ ...s, pages: s.pages.filter((p) => p.id !== pageId) }))
    subjects = subjects.filter((s) => s.pages.length > 0)
    const cur = subjects.find((s) => s.id === st.currentSubjectId)
    set({
      subjects,
      currentSubjectId: cur ? cur.id : null,
      currentPageId: cur ? (st.currentPageId === pageId ? cur.pages[cur.pages.length - 1].id : st.currentPageId) : null,
    })
  },
  updateSettings: (patch) => {
    const settings = { ...get().settings, ...patch }
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
    set({ settings })
  },
  importData: (incoming) => {
    const existing = new Set(get().subjects.map((s) => s.id))
    set({ subjects: [...incoming.filter((s) => !existing.has(s.id)), ...get().subjects] })
  },
}))

// Persist subjects to IndexedDB (debounced).
let timer: ReturnType<typeof setTimeout> | undefined
useStore.subscribe((st, prev) => {
  if (!st.loaded || st.subjects === prev.subjects) return
  clearTimeout(timer)
  timer = setTimeout(() => idbSet(DATA_KEY, st.subjects).catch((e) => console.error('save failed', e)), 300)
})

export function useCurrent() {
  const subjects = useStore((s) => s.subjects)
  const sid = useStore((s) => s.currentSubjectId)
  const pid = useStore((s) => s.currentPageId)
  const subject = subjects.find((s) => s.id === sid) ?? null
  const page = subject?.pages.find((p) => p.id === pid) ?? null
  return { subject, page }
}
