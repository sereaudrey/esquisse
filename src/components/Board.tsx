import { getStroke } from 'perfect-freehand'
import { useMemo, useRef, useState } from 'react'
import { Element } from '../drawing/Elements'
import { ink, uid } from '../drawing/geometry'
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
}

export function Board({ segments, playhead, annotations, onAnnotations, tool, penColor, onPenDetected, children, dark }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [live, setLive] = useState<Stroke | null>(null)
  const liveRef = useRef<Stroke | null>(null)
  const penActive = useRef(false)
  const erasing = useRef(false)
  const annRef = useRef(annotations)
  annRef.current = annotations

  const windows = useMemo(() => segments.map(elementWindows), [segments])

  const progressOf = (si: number, ei: number) => {
    if (playhead.status === 'idle' || playhead.mode === 'audio') return 1
    if (si < playhead.segIndex) return 1
    if (si > playhead.segIndex) return 0
    const seg = segments[si]
    const frac = playhead.drawT / drawDuration(seg, playhead.rate)
    const [a, b] = windows[si][ei]
    return Math.min(1, Math.max(0, (frac - a) / Math.max(1e-6, b - a)))
  }

  const toPage = (e: React.PointerEvent): [number, number, number] => {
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
    const r = 22
    const keep = annRef.current.filter((s) => !s.points.some((p) => Math.hypot(p[0] - x, p[1] - y) < r + s.size / 2))
    if (keep.length !== annRef.current.length) onAnnotations(keep)
  }

  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'pen') {
      penActive.current = true
      onPenDetected()
    } else if (penActive.current) return // palm rejection while the Pencil is down
    const t = effectiveTool(e)
    if (t === 'none') return
    e.currentTarget.setPointerCapture?.(e.pointerId)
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
      size: t === 'highlighter' ? 28 : 7,
      points: [[x, y, pr]],
    }
    liveRef.current = s
    setLive(s)
  }

  const onMove = (e: React.PointerEvent) => {
    if (erasing.current) {
      const [x, y] = toPage(e)
      eraseAt(x, y)
      return
    }
    const s = liveRef.current
    if (!s) return
    const events = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? []
    const pts = events.length
      ? events.map((ce) => toPage({ clientX: ce.clientX, clientY: ce.clientY, pointerType: ce.pointerType, pressure: ce.pressure } as any))
      : [toPage(e)]
    const next = { ...s, points: [...s.points, ...pts] }
    liveRef.current = next
    setLive(next)
  }

  const onUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'pen') penActive.current = false
    erasing.current = false
    const s = liveRef.current
    if (s) {
      liveRef.current = null
      setLive(null)
      onAnnotations([...annRef.current, s])
    }
  }

  const drawingMode = tool !== 'none'

  return (
    <svg
      ref={svgRef}
      className={'board' + (drawingMode ? ' drawing' : '')}
      viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
      preserveAspectRatio="xMidYMid meet"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <rect x={0} y={0} width={PAGE_W} height={PAGE_H} fill={dark ? '#22262b' : '#fff'} />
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
  )
}
