import { PAGE_H, PAGE_W, type DrawEl, type Pt, type Segment } from '../types'
import { ICONS } from './icons'

export const FONT = 'Caveat'

export const COLORS: Record<string, string> = {
  black: '#1f2328',
  blue: '#1f5fd6',
  red: '#d4342c',
  green: '#1d8a45',
  orange: '#e46a12',
  purple: '#7a3fd1',
  brown: '#8a5a2b',
  gray: '#6b7280',
  pink: '#d63384',
  yellow: '#d9a400',
}

// Brighter "chalk" versions of the inks, for the dark board.
const DARK_INK: Record<string, string> = {
  [COLORS.black]: '#ecebe8',
  [COLORS.blue]: '#7cb0ff',
  [COLORS.red]: '#ff7a70',
  [COLORS.green]: '#5fd68a',
  [COLORS.orange]: '#ffa65c',
  [COLORS.purple]: '#bb98ff',
  [COLORS.brown]: '#d9a46e',
  [COLORS.gray]: '#a9adb4',
  [COLORS.pink]: '#ff86bd',
  [COLORS.yellow]: '#ffd54a',
}
export function ink(c: string, dark: boolean) {
  if (!dark) return c
  return DARK_INK[c.toLowerCase()] ?? c
}

const COLOR_ALIASES: Record<string, string> = {
  noir: 'black', bleu: 'blue', rouge: 'red', vert: 'green', violet: 'purple',
  marron: 'brown', gris: 'gray', grey: 'gray', rose: 'pink', jaune: 'yellow',
}

export function color(name: unknown, fallback = 'black'): string {
  if (typeof name !== 'string') return COLORS[fallback]
  const n = name.trim().toLowerCase()
  if (/^#[0-9a-f]{3,8}$/.test(n)) return n
  return COLORS[COLOR_ALIASES[n] ?? n] ?? COLORS[fallback]
}

export const TEXT_SIZES: Record<string, number> = { title: 76, large: 58, medium: 46, small: 38 }

// ---------- text measurement ----------
let ctx: CanvasRenderingContext2D | null = null
function measure(text: string, size: number, bold?: boolean): number {
  if (!ctx && typeof document !== 'undefined') ctx = document.createElement('canvas').getContext('2d')
  if (ctx) {
    ctx.font = `${bold ? 700 : 500} ${size}px ${FONT}, cursive`
    const w = ctx.measureText(text).width
    if (w > 0) return w
  }
  return text.length * size * 0.42
}

export function lineHeight(size: number) {
  return size * 1.12
}

/** Wraps text into lines that fit maxWidth. */
export function wrapText(text: string, size: number, maxWidth: number, bold?: boolean) {
  const out: { text: string; width: number }[] = []
  for (const para of text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean)
    let line = ''
    for (const w of words) {
      const cand = line ? line + ' ' + w : w
      if (line && measure(cand, size, bold) > maxWidth) {
        out.push({ text: line, width: measure(line, size, bold) })
        line = w
      } else line = cand
    }
    out.push({ text: line, width: measure(line, size, bold) })
  }
  return out
}

export type Box = { x: number; y: number; w: number; h: number }

function textMaxWidth(el: Extract<DrawEl, { type: 'text' }>) {
  if (el.maxWidth) return el.maxWidth
  return el.align === 'center' ? PAGE_W - 80 : Math.max(200, PAGE_W - 40 - el.x)
}

export function textLayout(el: Extract<DrawEl, { type: 'text' }>) {
  const lines = wrapText(el.text, el.size, textMaxWidth(el), el.bold)
  const lh = lineHeight(el.size)
  return lines.map((l, i) => ({
    ...l,
    x: el.align === 'center' ? el.x - l.width / 2 : el.x,
    baseline: el.y + el.size * 0.82 + i * lh,
    top: el.y + i * lh,
  }))
}

export function timelineLayout(el: Extract<DrawEl, { type: 'timeline' }>) {
  const n = Math.max(1, el.events.length)
  const step = el.w / n
  const k = el.scale ?? 1
  const labelSize = 34 * k
  return el.events.map((ev, i) => {
    const cx = el.x + step * (i + 0.5)
    const lines = wrapText(ev.label, labelSize, step - 12)
    const dateSize = 40 * k
    const dateWidth = wrapText(ev.date, dateSize, 99999, true)[0].width
    return { cx, date: ev.date, dateWidth, dateSize, lines, labelSize, k }
  })
}

const bboxOfPts = (pts: Pt[]): Box => {
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

export function bbox(el: DrawEl): Box {
  switch (el.type) {
    case 'text': {
      const lines = textLayout(el)
      const w = Math.max(...lines.map((l) => l.width))
      return { x: el.align === 'center' ? el.x - w / 2 : el.x, y: el.y, w, h: lines.length * lineHeight(el.size) }
    }
    case 'rect':
    case 'ellipse':
      return { x: el.x, y: el.y, w: el.w, h: el.h }
    case 'line':
    case 'arrow':
      return bboxOfPts([el.from, el.to])
    case 'path':
      return bboxOfPts(el.points)
    case 'icon':
      return { x: el.x - el.size / 2, y: el.y - el.size / 2, w: el.size, h: el.size }
    case 'timeline': {
      const lay = timelineLayout(el)
      const maxLines = Math.max(1, ...lay.map((l) => l.lines.length))
      const k = el.scale ?? 1
      return { x: el.x, y: el.y - 64 * k, w: el.w, h: (64 + 28) * k + maxLines * lineHeight(34 * k) }
    }
  }
}

export function unionBox(boxes: Box[]): Box | null {
  if (!boxes.length) return null
  const x = Math.min(...boxes.map((b) => b.x))
  const y = Math.min(...boxes.map((b) => b.y))
  const r = Math.max(...boxes.map((b) => b.x + b.w))
  const b = Math.max(...boxes.map((b) => b.y + b.h))
  return { x, y, w: r - x, h: b - y }
}

// ---------- sanitising AI output ----------
let idCounter = 0
export const uid = (p = 'e') => `${p}${Date.now().toString(36)}${(idCounter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

const num = (v: unknown, d = 0) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && isFinite(+v) ? +v : d)
const pt = (v: unknown): Pt | null => {
  if (Array.isArray(v) && v.length >= 2) return [num(v[0]), num(v[1])]
  if (v && typeof v === 'object' && 'x' in v && 'y' in v) return [num((v as any).x), num((v as any).y)]
  return null
}

/** Turns a loosely-typed element from the AI into a clean DrawEl (or null if unusable). */
export function normalizeElement(raw: any): DrawEl | null {
  if (!raw || typeof raw !== 'object') return null
  const id = uid()
  const col = color(raw.color)
  switch (raw.type) {
    case 'text': {
      const text = String(raw.text ?? '').trim()
      if (!text) return null
      const size = typeof raw.size === 'number' ? raw.size : TEXT_SIZES[raw.size] ?? TEXT_SIZES.medium
      return {
        id, type: 'text', text, size: Math.min(110, Math.max(18, size)), color: col,
        x: num(raw.x), y: num(raw.y), align: raw.align === 'center' ? 'center' : 'left',
        maxWidth: raw.maxWidth ? num(raw.maxWidth) : undefined, bold: !!raw.bold || raw.size === 'title',
      }
    }
    case 'rect':
    case 'box':
    case 'ellipse':
    case 'circle': {
      let { x, y, w, h } = { x: num(raw.x), y: num(raw.y), w: num(raw.w ?? raw.width, 100), h: num(raw.h ?? raw.height, 100) }
      if (raw.type === 'circle' && raw.r) {
        const r = num(raw.r)
        x = num(raw.cx ?? raw.x) - r
        y = num(raw.cy ?? raw.y) - r
        w = h = 2 * r
      }
      if (w < 4 || h < 4) return null
      return {
        id, type: raw.type === 'ellipse' || raw.type === 'circle' ? 'ellipse' : 'rect',
        x, y, w, h, color: col, fill: raw.fill ? color(raw.fill, 'yellow') : undefined,
      }
    }
    case 'line':
    case 'arrow': {
      const from = pt(raw.from) ?? (raw.x1 != null ? [num(raw.x1), num(raw.y1)] as Pt : null)
      const to = pt(raw.to) ?? (raw.x2 != null ? [num(raw.x2), num(raw.y2)] as Pt : null)
      if (!from || !to) return null
      return raw.type === 'arrow'
        ? { id, type: 'arrow', from, to, color: col, curve: raw.curve ? num(raw.curve) : 0 }
        : { id, type: 'line', from, to, color: col, dashed: !!raw.dashed }
    }
    case 'path':
    case 'polyline':
    case 'polygon': {
      const points = (Array.isArray(raw.points) ? raw.points : []).map(pt).filter(Boolean) as Pt[]
      if (points.length < 2) return null
      return { id, type: 'path', points, color: col, closed: !!raw.closed || raw.type === 'polygon', smooth: !!raw.smooth, fill: raw.fill ? color(raw.fill, 'yellow') : undefined }
    }
    case 'icon': {
      const name = String(raw.name ?? '').toLowerCase()
      if (!ICONS[name]) return null
      return { id, type: 'icon', name, x: num(raw.x), y: num(raw.y), size: Math.max(30, num(raw.size, 110)), color: col }
    }
    case 'timeline': {
      const events = (Array.isArray(raw.events) ? raw.events : [])
        .map((e: any) => ({ label: String(e?.label ?? ''), date: String(e?.date ?? '') }))
        .filter((e: any) => e.label || e.date)
      if (!events.length) return null
      return { id, type: 'timeline', x: num(raw.x), y: num(raw.y), w: Math.max(200, num(raw.w ?? raw.width, 1200)), color: col, events }
    }
  }
  return null
}

// ---------- fitting a set of elements into a region ----------
function transformEl(el: DrawEl, s: number, tx: number, ty: number): DrawEl {
  const P = (p: Pt): Pt => [tx + p[0] * s, ty + p[1] * s]
  switch (el.type) {
    case 'text':
      return { ...el, x: tx + el.x * s, y: ty + el.y * s, size: el.size * s, maxWidth: el.maxWidth ? el.maxWidth * s : textMaxWidth(el) * s }
    case 'rect':
    case 'ellipse':
      return { ...el, x: tx + el.x * s, y: ty + el.y * s, w: el.w * s, h: el.h * s }
    case 'line':
    case 'arrow':
      return { ...el, from: P(el.from), to: P(el.to) }
    case 'path':
      return { ...el, points: el.points.map(P) }
    case 'icon':
      return { ...el, x: tx + el.x * s, y: ty + el.y * s, size: el.size * s }
    case 'timeline':
      return { ...el, x: tx + el.x * s, y: ty + el.y * s, w: el.w * s, scale: (el.scale ?? 1) * s }
  }
}

/** Scales (down only) and moves the segments' elements so they all sit inside `region`. */
export function fitSegments(segments: Segment[], region: Box): Segment[] {
  const all = segments.flatMap((s) => s.elements)
  const box = unionBox(all.map(bbox))
  if (!box) return segments
  const s = Math.min(1, region.w / Math.max(1, box.w), region.h / Math.max(1, box.h))
  let tx = 0
  let ty = 0
  // after scaling, push the content inside the region
  const nx = box.x * s
  const ny = box.y * s
  const nw = box.w * s
  const nh = box.h * s
  if (s < 0.97) tx = region.x + (region.w - nw) / 2 - nx // shrunk: centre horizontally
  else if (nx < region.x) tx = region.x - nx
  else if (nx + nw > region.x + region.w) tx = region.x + region.w - (nx + nw)
  if (ny < region.y) ty = region.y - ny
  else if (ny + nh > region.y + region.h) ty = region.y + region.h - (ny + nh)
  if (s === 1 && tx === 0 && ty === 0) return segments
  return segments.map((seg) => ({ ...seg, elements: seg.elements.map((e) => transformEl(e, s, tx, ty)) }))
}

// ---------- free space finder (for follow-ups on the same page) ----------
const CELL = 50
export function largestFreeRect(elements: DrawEl[], margin = 30): Box {
  const cols = PAGE_W / CELL
  const rows = PAGE_H / CELL
  const grid: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false))
  for (const el of elements) {
    const b = bbox(el)
    const x0 = Math.max(0, Math.floor((b.x - margin) / CELL))
    const x1 = Math.min(cols - 1, Math.floor((b.x + b.w + margin) / CELL))
    const y0 = Math.max(0, Math.floor((b.y - margin) / CELL))
    const y1 = Math.min(rows - 1, Math.floor((b.y + b.h + margin) / CELL))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[y][x] = true
  }
  // maximal rectangle in a binary matrix (histogram method), weighted to prefer wide areas
  const heights = Array(cols).fill(0)
  let best = { x: 0, y: 0, w: 0, h: 0, score: 0 }
  for (let r = 0; r < rows; r++) {
    for (let cIdx = 0; cIdx < cols; cIdx++) heights[cIdx] = grid[r][cIdx] ? 0 : heights[cIdx] + 1
    for (let cIdx = 0; cIdx < cols; cIdx++) {
      let minH = Infinity
      for (let k = cIdx; k < cols && heights[k] > 0; k++) {
        minH = Math.min(minH, heights[k])
        const w = k - cIdx + 1
        // area, with a bonus for not-too-thin shapes
        const area = w * minH * Math.min(1, (Math.min(w, minH * 1.6) / Math.max(w, minH * 1.6)) * 2.2)
        if (area > best.score) best = { x: cIdx, y: r - minH + 1, w, h: minH, score: area }
      }
    }
  }
  const pad = 10
  return {
    x: best.x * CELL + pad,
    y: best.y * CELL + pad,
    w: Math.max(0, best.w * CELL - 2 * pad),
    h: Math.max(0, best.h * CELL - 2 * pad),
  }
}

// ---------- timing ----------
export function elementWeight(el: DrawEl): number {
  switch (el.type) {
    case 'text':
      return 0.35 + el.text.length * 0.045
    case 'icon':
      return 1.6
    case 'timeline':
      return 1 + el.events.length * 0.9
    case 'path':
      return 0.6 + el.points.length * 0.08
    case 'rect':
    case 'ellipse':
      return 0.9
    default:
      return 0.6
  }
}

/** Estimated speaking time of a narration at rate 1, in ms. */
export function speechEstimate(text: string) {
  return Math.max(1500, (text.length / 14.5) * 1000 + 300)
}
