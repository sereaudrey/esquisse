import rough from 'roughjs'
import { memo } from 'react'
import type { DrawEl, Pt } from '../types'
import { FONT, ink, textLayout, timelineLayout } from './geometry'
import { ICONS } from './icons'

const gen = rough.generator()

function seedOf(id: string) {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return (Math.abs(h) % 100000) + 1
}

type RP = { d: string }
const cache = new WeakMap<object, RP[]>()

function toPaths(drawable: ReturnType<typeof gen.line>): RP[] {
  return gen.toPaths(drawable).map((p) => ({ d: p.d }))
}

function arrowGeometry(from: Pt, to: Pt, curve = 0) {
  const [x1, y1] = from
  const [x2, y2] = to
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy) || 1
  const cx = (x1 + x2) / 2 - (dy / len) * curve * len * 0.5
  const cy = (y1 + y2) / 2 + (dx / len) * curve * len * 0.5
  // direction at the end of the curve
  const ex = curve ? x2 - cx : dx
  const ey = curve ? y2 - cy : dy
  const el = Math.hypot(ex, ey) || 1
  const ux = ex / el
  const uy = ey / el
  const head = Math.min(26, len * 0.35)
  const a = Math.PI / 7
  const rot = (ang: number): Pt => [
    x2 - head * (ux * Math.cos(ang) - uy * Math.sin(ang)),
    y2 - head * (uy * Math.cos(ang) + ux * Math.sin(ang)),
  ]
  return { cx, cy, h1: rot(a), h2: rot(-a) }
}

/** Sketchy paths for an element (cached per element object). */
function roughPaths(el: DrawEl): RP[] {
  const hit = cache.get(el)
  if (hit) return hit
  const base = { seed: seedOf(el.id), stroke: '#000', strokeWidth: 4, roughness: 1.1, bowing: 1.2 }
  let out: RP[] = []
  switch (el.type) {
    case 'rect':
      out = toPaths(gen.rectangle(el.x, el.y, el.w, el.h, base))
      break
    case 'ellipse':
      out = toPaths(gen.ellipse(el.x + el.w / 2, el.y + el.h / 2, el.w, el.h, { ...base, curveStepCount: 14 }))
      break
    case 'line':
      out = toPaths(gen.line(el.from[0], el.from[1], el.to[0], el.to[1], { ...base, strokeLineDash: el.dashed ? [14, 12] : undefined }))
      break
    case 'arrow': {
      const g = arrowGeometry(el.from, el.to, el.curve)
      const shaft = el.curve
        ? gen.path(`M${el.from[0]} ${el.from[1]} Q${g.cx} ${g.cy} ${el.to[0]} ${el.to[1]}`, { ...base, disableMultiStroke: true })
        : gen.line(el.from[0], el.from[1], el.to[0], el.to[1], { ...base, disableMultiStroke: true })
      out = [
        ...toPaths(shaft),
        ...toPaths(gen.linearPath([g.h1, el.to, g.h2], { ...base, roughness: 0.6, disableMultiStroke: true })),
      ]
      break
    }
    case 'path': {
      const pts = el.closed ? [...el.points, el.points[0]] : el.points
      out = el.smooth
        ? toPaths(gen.curve(pts, { ...base, roughness: 0.6, disableMultiStroke: true }))
        : toPaths(gen.linearPath(pts, { ...base, roughness: 0.8 }))
      break
    }
    case 'icon':
      out = ICONS[el.name].flatMap((d) =>
        toPaths(gen.path(d, { ...base, strokeWidth: 3.5, roughness: 0.55, bowing: 0.6, disableMultiStroke: true })),
      )
      break
    default:
      out = []
  }
  cache.set(el, out)
  return out
}

/** Draws `paths` sequentially; p in [0, 1]. */
function StrokeSeq({ paths, p, color, width, transform }: { paths: RP[]; p: number; color: string; width: number; transform?: string }) {
  const n = paths.length
  return (
    <g transform={transform} stroke={color} strokeWidth={width} fill="none" strokeLinecap="round" strokeLinejoin="round">
      {paths.map((path, i) => {
        const local = Math.min(1, Math.max(0, p * n - i))
        if (local <= 0) return null
        return local >= 1 ? (
          <path key={i} d={path.d} />
        ) : (
          <path key={i} d={path.d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - local} />
        )
      })}
    </g>
  )
}

function Fill({ el, p, dark }: { el: DrawEl; p: number; dark?: boolean }) {
  if (!('fill' in el) || !el.fill || p <= 0) return null
  const o = (dark ? 0.13 : 0.22) * Math.min(1, p * 1.4)
  if (el.type === 'rect') return <rect x={el.x} y={el.y} width={el.w} height={el.h} rx={8} fill={el.fill} opacity={o} />
  if (el.type === 'ellipse') return <ellipse cx={el.x + el.w / 2} cy={el.y + el.h / 2} rx={el.w / 2} ry={el.h / 2} fill={el.fill} opacity={o} />
  if (el.type === 'path') return <polygon points={el.points.map((q) => q.join(',')).join(' ')} fill={el.fill} opacity={o} />
  return null
}

function TextLines({
  id, lines, size, color, bold, p,
}: {
  id: string
  lines: { text: string; width: number; x: number; baseline: number }[]
  size: number
  color: string
  bold?: boolean
  p: number
}) {
  const total = lines.reduce((s, l) => s + l.width, 0) || 1
  let acc = 0
  return (
    <g fill={color} fontFamily={`${FONT}, cursive`} fontSize={size} fontWeight={bold ? 700 : 500}>
      {lines.map((l, i) => {
        const start = acc / total
        acc += l.width
        const end = acc / total
        const local = Math.min(1, Math.max(0, (p - start) / Math.max(1e-6, end - start)))
        if (local <= 0) return null
        if (local >= 1)
          return (
            <text key={i} x={l.x} y={l.baseline}>
              {l.text}
            </text>
          )
        const cid = `c-${id}-${i}`
        return (
          <g key={i}>
            <clipPath id={cid}>
              <rect x={l.x - 6} y={l.baseline - size * 1.1} width={(l.width + 12) * local} height={size * 1.5} />
            </clipPath>
            <text x={l.x} y={l.baseline} clipPath={`url(#${cid})`}>
              {l.text}
            </text>
          </g>
        )
      })}
    </g>
  )
}

const darkCache = new WeakMap<DrawEl, DrawEl>()
/** Same element with chalk colours (cached so rough paths stay cached too). */
function darkVersion(el: DrawEl): DrawEl {
  let d = darkCache.get(el)
  if (!d) {
    d = { ...el, color: ink(el.color, true), ...('fill' in el && el.fill ? { fill: ink(el.fill, true) } : {}) } as DrawEl
    darkCache.set(el, d)
  }
  return d
}

function ElementView({ el: src, p, dark }: { el: DrawEl; p: number; dark?: boolean }) {
  if (p <= 0) return null
  const el = dark ? darkVersion(src) : src
  switch (el.type) {
    case 'text':
      return <TextLines id={el.id} lines={textLayout(el)} size={el.size} color={el.color} bold={el.bold} p={p} />
    case 'icon':
      return (
        <StrokeSeq
          paths={roughPaths(el)}
          p={p}
          color={el.color}
          width={3.5 * (100 / el.size) * Math.max(1, el.size / 110)}
          transform={`translate(${el.x - el.size / 2} ${el.y - el.size / 2}) scale(${el.size / 100})`}
        />
      )
    case 'timeline': {
      const lay = timelineLayout(el)
      const lineP = Math.min(1, p / 0.25)
      const evP = (i: number) => Math.min(1, Math.max(0, ((p - 0.25) / 0.75) * lay.length - i))
      const axis = cache.get(el) ?? toPaths(gen.line(el.x, el.y, el.x + el.w, el.y, { seed: seedOf(el.id), strokeWidth: 4, roughness: 0.9 }))
      cache.set(el, axis)
      return (
        <g>
          <StrokeSeq paths={axis} p={lineP} color={el.color} width={4} />
          {lay.map((ev, i) => {
            const q = evP(i)
            if (q <= 0) return null
            const lh = ev.labelSize * 1.12
            return (
              <g key={i}>
                <circle cx={ev.cx} cy={el.y} r={8 * ev.k} fill={el.color} opacity={Math.min(1, q * 4)} />
                <TextLines
                  id={`${el.id}d${i}`}
                  lines={[{ text: ev.date, width: ev.dateWidth, x: ev.cx - ev.dateWidth / 2, baseline: el.y - 24 * ev.k }]}
                  size={ev.dateSize}
                  color={el.color}
                  bold
                  p={Math.min(1, q * 2.5)}
                />
                <TextLines
                  id={`${el.id}l${i}`}
                  lines={ev.lines.map((l, k) => ({ ...l, x: ev.cx - l.width / 2, baseline: el.y + 52 * ev.k + k * lh }))}
                  size={ev.labelSize}
                  color={ink('#1f2328', !!dark)}
                  p={Math.max(0, q * 1.6 - 0.6)}
                />
              </g>
            )
          })}
        </g>
      )
    }
    default:
      return (
        <g>
          <Fill el={el} p={p} dark={dark} />
          <StrokeSeq paths={roughPaths(el)} p={p} color={el.color} width={el.type === 'arrow' ? 3.6 : 4} />
        </g>
      )
  }
}

export const Element = memo(ElementView, (a, b) => a.el === b.el && a.dark === b.dark && (a.p === b.p || (a.p >= 1 && b.p >= 1)))
