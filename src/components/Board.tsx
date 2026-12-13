import { getStroke } from 'perfect-freehand'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Element } from '../drawing/Elements'
import { bbox, ink, uid, unionBox } from '../drawing/geometry'
import { drawDuration, elementWindows, type PlayerState } from '../lib/player'
import { PAGE_H, PAGE_W, type Segment, type Stroke } from '../types'

export type Tool = 'none' | 'pen' | 'highlighter' | 'eraser'

function strokePath(s: Stroke) {
  const pts = getStroke(s.points, {
    size: s.size,
    thinning: s.tool === 'pen' ? 0.55 : 0,
    smoothing: 0.6,
    streamline: 0.45,
    simulatePressure: s.points.every((p) => p[2] === 0.5),
    last: true,
  })
  if (!pts.length) return ''
  const d = pts.reduce(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length]
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2)
      return acc
    },
    ['M', ...pts[0], 'Q'] as (string | number)[],
  )
  d.push('Z')
  return d.join(' ')
}

const StrokeView = ({ s, dark }: { s: Stroke; dark: boolean }) => (
  <path d={strokePath(s)} fill={ink(s.color, dark)} opacity={s.tool === 'highlighter' ? 0.32 : 1} />
)

type Props = {
  segments: Segment[]
  playhead: PlayerState
  annotations: Stroke[]
  onAnnotations: (s: Stroke[]) => void
  tool: Tool
  penColor: string
  dark: boolean
  onPenDetected: () => void
  children?: React.ReactNode
  viewKey?: string
  pageHeight?: number
}

type View = { s: number; x: number; y: number }
const MAX_ZOOM = 4

/** Smallest zoom: the whole (possibly tall) page fits in the frame. */
const minZoom = (H: number) => Math.min(1, PAGE_H / H)

function clampView(v: View, H: number): View {
  const s = Math.min(MAX_ZOOM, Math.max(minZoom(H), v.s))
  const w = PAGE_W / s
  const h = PAGE_H / s
  return {
    s,
    x: w >= PAGE_W ? (PAGE_W - w) / 2 : Math.min(PAGE_W - w, Math.max(0, v.x)),
    y: h >= H ? Math.min(0, (H - h) / 2) : Math.min(H - h, Math.max(0, v.y)),
  }
}

export function Board({ segments, playhead, annotations, onAnnotations, tool, penColor, onPenDetected, children, dark, viewKey, pageHeight = PAGE_H }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [live, setLive] = useState<Stroke | null>(null)
  const liveRef = useRef<Stroke | null>(null)
  const penActive = useRef(false)
  const erasing = useRef(false)
  const annRef = useRef(annotations)
  annRef.current = annotations

  // ----- zoom & pan -----
  const [view, setViewRaw] = useState<View>({ s: 1, x: 0, y: 0 })
  const viewRef = useRef(view)
  viewRef.current = view
  const H = Math.max(PAGE_H, pageHeight)
  const hRef = useRef(H)
  hRef.current = H
  const anim = useRef(0)
  const setView = (v: View) => {
    cancelAnimationFrame(anim.current)
    setViewRaw(clampView(v, hRef.current))
  }
  /** Smoothly scrolls to a view (used to follow the drawing during playback). */
  const animateTo = (target: View) => {
    cancelAnimationFrame(anim.current)
    const from = viewRef.current
    const to = clampView(target, hRef.current)
    const t0 = performance.now()
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 450)
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
      setViewRaw({ s: from.s + (to.s - from.s) * e, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e })
      if (k < 1) anim.current = requestAnimationFrame(step)
    }
    anim.current = requestAnimationFrame(step)
  }
  useEffect(() => setView({ s: 1, x: 0, y: 0 }), [viewKey])
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<null | { kind: 'pinch'; d0: number; s0: number; px: number; py: number } | { kind: 'pan'; cx: number; cy: number; v0: View }>(null)
  const locked = useRef(false) // after a pinch, ignore fingers until all are lifted
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null)
  const downAt = useRef<{ t: number; x: number; y: number } | null>(null)

  /** Page units per screen pixel at the current zoom. */
  const unitsPerPx = () => {
    const r = svgRef.current!.getBoundingClientRect()
    return { r, k: PAGE_W / viewRef.current.s / r.width }
  }
  /** Zoom to `s`, keeping the page point under screen point (cx, cy) in place. */
  const zoomAt = (s: number, cx: number, cy: number, base = viewRef.current) => {
    const r = svgRef.current!.getBoundingClientRect()
    const fx = (cx - r.left) / r.width
    const fy = (cy - r.top) / r.height
    const px = base.x + fx * (PAGE_W / base.s)
    const py = base.y + fy * (PAGE_H / base.s)
    const ns = Math.min(MAX_ZOOM, Math.max(minZoom(hRef.current), s))
    setView(({ s: ns, x: px - fx * (PAGE_W / ns), y: py - fy * (PAGE_H / ns) }))
  }
  const canPan = () => {
    const v = viewRef.current
    return PAGE_W / v.s < PAGE_W - 1 || PAGE_H / v.s < hRef.current - 1
  }
  const zoomCenter = (factor: number) => {
    const r = svgRef.current!.getBoundingClientRect()
    zoomAt(viewRef.current.s * factor, r.left + r.width / 2, r.top + r.height / 2)
  }

  const onWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey) zoomAt(viewRef.current.s * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY)
    else if (canPan()) {
      const { k } = unitsPerPx()
      setView({ ...viewRef.current, x: viewRef.current.x + e.deltaX * k, y: viewRef.current.y + e.deltaY * k })
    }
  }
  useEffect(() => {
    // stop the browser's own page zoom on trackpads
    const el = svgRef.current
    const stop = (e: WheelEvent) => e.ctrlKey && e.preventDefault()
    el?.addEventListener('wheel', stop, { passive: false })
    return () => el?.removeEventListener('wheel', stop)
  }, [])

  const windows = useMemo(() => segments.map(elementWindows), [segments])

  // Follow the drawing: keep the segment being explained in view.
  useEffect(() => {
    if (playhead.status === 'idle' || !svgRef.current) return
    const seg = segments[playhead.segIndex]
    const box = seg && unionBox(seg.elements.map(bbox))
    if (!box) return
    const v = viewRef.current
    if (v.s < 0.98) return // overview: everything is visible already
    const vh = PAGE_H / v.s
    const visible = box.y >= v.y - 5 && Math.min(box.y + box.h, box.y + vh * 0.8) <= v.y + vh + 5
    if (!visible) animateTo({ ...v, y: box.y - 50 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playhead.segIndex, playhead.status, segments])

  const progressOf = (si: number, ei: number) => {
    if (playhead.status === 'idle' || playhead.mode === 'audio') return 1
    if (si < playhead.segIndex) return 1
    if (si > playhead.segIndex) return 0
    const seg = segments[si]
    const frac = playhead.drawT / drawDuration(seg, playhead.rate)
    const [a, b] = windows[si][ei]
    return Math.min(1, Math.max(0, (frac - a) / Math.max(1e-6, b - a)))
  }

  const toPage = (e: { clientX: number; clientY: number; pointerType: string; pressure: number }): [number, number, number] => {
    const svg = svgRef.current!
    const m = svg.getScreenCTM()!.inverse()
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m)
    const pressure = e.pointerType === 'pen' ? Math.max(0.05, e.pressure || 0.5) : 0.5
    return [p.x, p.y, pressure]
  }

  const effectiveTool = (e: React.PointerEvent): Tool => {
    if (e.pointerType === 'pen' && tool === 'none') return 'pen' // the Pencil always draws
    return tool
  }

  const eraseAt = (x: number, y: number) => {
    const r = 22 / viewRef.current.s
    const keep = annRef.current.filter((s) => !s.points.some((p) => Math.hypot(p[0] - x, p[1] - y) < r + s.size / 2))
    if (keep.length !== annRef.current.length) onAnnotations(keep)
  }

  const startPinch = () => {
    const [a, b] = [...touches.current.values()]
    const r = svgRef.current!.getBoundingClientRect()
    const v = viewRef.current
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    gesture.current = {
      kind: 'pinch',
      d0: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      s0: v.s,
      px: v.x + ((mx - r.left) / r.width) * (PAGE_W / v.s),
      py: v.y + ((my - r.top) / r.height) * (PAGE_H / v.s),
    }
  }

  const onDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    if (e.pointerType === 'pen') {
      penActive.current = true
      onPenDetected()
    } else {
      if (penActive.current) return // palm rejection while the Pencil is down
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touches.current.size >= 2) {
        // second finger: abandon any stroke and zoom instead
        liveRef.current = null
        setLive(null)
        erasing.current = false
        locked.current = true
        startPinch()
        return
      }
      if (locked.current) return
      downAt.current = { t: Date.now(), x: e.clientX, y: e.clientY }
    }
    const t = effectiveTool(e)
    if (t === 'none') {
      if (canPan()) gesture.current = { kind: 'pan', cx: e.clientX, cy: e.clientY, v0: viewRef.current }
      return
    }
    const [x, y, pr] = toPage(e)
    if (t === 'eraser') {
      erasing.current = true
      eraseAt(x, y)
      return
    }
    const s: Stroke = {
      id: uid('a'),
      tool: t,
      color: penColor,
      size: (t === 'highlighter' ? 28 : 7) / Math.sqrt(viewRef.current.s),
      points: [[x, y, pr]],
    }
    liveRef.current = s
    setLive(s)
  }

  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'pen' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const g = gesture.current
      if (g?.kind === 'pinch' && touches.current.size >= 2) {
        const [a, b] = [...touches.current.values()]
        const r = svgRef.current!.getBoundingClientRect()
        const ns = Math.min(MAX_ZOOM, Math.max(minZoom(hRef.current), (g.s0 * Math.hypot(a.x - b.x, a.y - b.y)) / g.d0))
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2
        setView({ s: ns, x: g.px - ((mx - r.left) / r.width) * (PAGE_W / ns), y: g.py - ((my - r.top) / r.height) * (PAGE_H / ns) })
        return
      }
    }
    const g = gesture.current
    if (g?.kind === 'pan') {
      const { k } = unitsPerPx()
      setView({ ...g.v0, x: g.v0.x - (e.clientX - g.cx) * k, y: g.v0.y - (e.clientY - g.cy) * k })
      return
    }
    if (erasing.current) {
      const [x, y] = toPage(e)
      eraseAt(x, y)
      return
    }
    const s = liveRef.current
    if (!s) return
    const events = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? []
    const pts = events.length ? events.map((ce) => toPage(ce)) : [toPage(e)]
    const next = { ...s, points: [...s.points, ...pts] }
    liveRef.current = next
    setLive(next)
  }

  const onUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'pen') penActive.current = false
    else {
      touches.current.delete(e.pointerId)
      if (touches.current.size < 2 && gesture.current?.kind === 'pinch') gesture.current = null
      if (touches.current.size === 0) {
        locked.current = false
        // double-tap (hand tool): zoom in ×2 there, or back to 100 %
        const d = downAt.current
        if (tool === 'none' && d && e.type === 'pointerup' && Date.now() - d.t < 250 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12) {
          const lt = lastTap.current
          if (lt && Date.now() - lt.t < 320 && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 40) {
            if (Math.abs(viewRef.current.s - 1) > 0.05) zoomAt(1, e.clientX, e.clientY)
            else zoomAt(2, e.clientX, e.clientY)
            lastTap.current = null
          } else lastTap.current = { t: Date.now(), x: e.clientX, y: e.clientY }
        }
        downAt.current = null
      }
    }
    if (gesture.current?.kind === 'pan') gesture.current = null
    erasing.current = false
    const s = liveRef.current
    if (s) {
      liveRef.current = null
      setLive(null)
      onAnnotations([...annRef.current, s])
    }
  }

  const drawingMode = tool !== 'none'
  const zoomed = Math.abs(view.s - 1) > 0.01
  const tall = H > PAGE_H + 5
  const overview = view.s <= minZoom(H) + 0.01 && tall
  const vh = PAGE_H / view.s

  return (
    <>
      <svg
        ref={svgRef}
        className={'board' + (drawingMode ? ' drawing' : '') + (zoomed ? ' zoomed' : '')}
        viewBox={`${view.x} ${view.y} ${PAGE_W / view.s} ${PAGE_H / view.s}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onWheel={onWheel}
      >
        {view.s < 0.999 && <rect x={-1e4} y={-1e4} width={3e4} height={3e4} fill={dark ? '#16181b' : '#ebe8e2'} />}
        <rect x={0} y={0} width={PAGE_W} height={H} fill={dark ? '#22262b' : '#fff'} />
        <g>
          {segments.map((seg, si) =>
            seg.elements.map((el, ei) => <Element key={el.id} el={el} p={progressOf(si, ei)} dark={dark} />),
          )}
        </g>
        {children}
        <g className="annotations">
          {annotations.map((s) => (
            <StrokeView key={s.id} s={s} dark={dark} />
          ))}
          {live && <StrokeView s={live} dark={dark} />}
        </g>
      </svg>
      {tall && vh < H - 1 && (
        <div className="scroll-track">
          <div className="scroll-thumb" style={{ top: `${(Math.max(0, view.y) / H) * 100}%`, height: `${(Math.min(vh, H) / H) * 100}%` }} />
        </div>
      )}
      {segments.length > 0 && (
        <div className={'zoom-ctrl' + (zoomed || tall ? ' active' : '')}>
          {tall && (
            <button
              className="overview-btn"
              onClick={() => (overview ? setView({ s: 1, x: 0, y: 0 }) : setView({ s: minZoom(H), x: 0, y: 0 }))}
              aria-label="Vue d'ensemble"
            >
              {overview ? 'Retour' : 'Vue d’ensemble'}
            </button>
          )}
          <button onClick={() => zoomCenter(1 / 1.5)} disabled={view.s <= minZoom(H) + 0.001} aria-label="Dézoomer">
            −
          </button>
          <button className="zoom-level" onClick={() => setView({ s: 1, x: 0, y: view.y })} aria-label="Taille normale">
            {Math.round(view.s * 100)} %
          </button>
          <button onClick={() => zoomCenter(1.5)} disabled={view.s >= MAX_ZOOM} aria-label="Zoomer">
            +
          </button>
        </div>
      )}
    </>
  )
}
