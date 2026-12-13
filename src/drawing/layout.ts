// Automatic clean-up of the AI's layout: grows boxes around their text,
// and pushes overlapping blocks apart so nothing is drawn on top of something else.
import { PAGE_H, type DrawEl, type Pt, type Segment } from '../types'
import { bbox, color, lineHeight, normalizeElement, TEXT_SIZES, textLayout, uid, unionBox, type Box } from './geometry'

const PAD = 22
const GAP = 18

/** Like normalizeElement, but also expands composite types ("note") into several elements. */
export function normalizeElements(raw: any): DrawEl[] {
  if (raw?.type === 'note' || raw?.type === 'card') {
    const x = Number(raw.x) || 0
    const y = Number(raw.y) || 0
    const w = Math.max(160, Number(raw.w ?? raw.width) || 480)
    const col = color(raw.color)
    const out: DrawEl[] = []
    let cy = y + PAD - 4
    const center = raw.align === 'center'
    const tx = center ? x + w / 2 : x + PAD
    if (raw.title) {
      const size = TEXT_SIZES.medium
      const t: DrawEl = { id: uid(), type: 'text', x: tx, y: cy, text: String(raw.title), size, color: col, align: center ? 'center' : 'left', maxWidth: w - 2 * PAD, bold: true }
      out.push(t)
      cy += textLayout(t as any).length * lineHeight(size) + 4
    }
    if (raw.text) {
      const size = typeof raw.size === 'number' ? raw.size : TEXT_SIZES[raw.size] ?? TEXT_SIZES.small
      const t: DrawEl = { id: uid(), type: 'text', x: tx, y: cy, text: String(raw.text), size, color: raw.textColor ? color(raw.textColor) : color('black'), align: center ? 'center' : 'left', maxWidth: w - 2 * PAD }
      out.push(t)
      cy += textLayout(t as any).length * lineHeight(size)
    }
    const rect: DrawEl = { id: uid(), type: 'rect', x, y, w, h: cy - y + PAD - 6, color: col, fill: raw.fill ? color(raw.fill, 'yellow') : undefined }
    return [rect, ...out]
  }
  const el = normalizeElement(raw)
  return el ? [el] : []
}

const center = (b: Box): Pt => [b.x + b.w / 2, b.y + b.h / 2]
const inside = (p: Pt, b: Box, m = 0) => p[0] >= b.x - m && p[0] <= b.x + b.w + m && p[1] >= b.y - m && p[1] <= b.y + b.h + m
const expand = (b: Box, m: number): Box => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m })

function overlapRatio(a: Box, b: Box) {
  const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  if (ix <= 0 || iy <= 0) return 0
  return (ix * iy) / Math.max(1, Math.min(a.w * a.h, b.w * b.h))
}

export function translate(el: DrawEl, dx: number, dy: number): DrawEl {
  const P = (p: Pt): Pt => [p[0] + dx, p[1] + dy]
  switch (el.type) {
    case 'line':
    case 'arrow':
      return { ...el, from: P(el.from), to: P(el.to) }
    case 'path':
      return { ...el, points: el.points.map(P) }
    default:
      return { ...el, x: el.x + dx, y: el.y + dy } as DrawEl
  }
}

const isConnector = (e: DrawEl) => e.type === 'line' || e.type === 'arrow'

/**
 * @param fixed elements already on the page (for follow-ups) that new content must avoid.
 */
export function tidyLayout(segments: Segment[], fixed: DrawEl[] = []): Segment[] {
  // Work on a flat, mutable copy
  const els: DrawEl[] = segments.flatMap((s) => s.elements.map((e) => ({ ...e })))
  const n = els.length
  const owner = new Array<number>(n).fill(-1) // index of the group leader each element belongs to

  // 1) Boxes (rect/ellipse) own the texts/icons whose centre lies inside them.
  for (let i = 0; i < n; i++) {
    const c = els[i]
    if (c.type !== 'rect' && c.type !== 'ellipse') continue
    const cb = bbox(c)
    const kids: number[] = []
    for (let j = 0; j < n; j++) {
      if (j === i || owner[j] !== -1) continue
      const e = els[j]
      if (e.type !== 'text' && e.type !== 'icon') continue
      // anchor = where the text starts (first line), or the icon's centre
      const anchor: Pt = e.type === 'text' ? [e.align === 'center' ? e.x : e.x + 10, e.y + e.size * 0.5] : [e.x, e.y]
      if (!inside(anchor, cb)) continue
      // constrain text to the box width
      if (e.type === 'text') {
        if (e.align === 'center') {
          const half = Math.min(e.x - c.x, c.x + c.w - e.x) - PAD
          e.maxWidth = Math.max(120, Math.min(e.maxWidth ?? Infinity, 2 * half))
          if (half < 60) e.x = c.x + c.w / 2
        } else {
          if (e.x < c.x + PAD / 2) e.x = c.x + PAD
          e.maxWidth = Math.max(120, Math.min(e.maxWidth ?? Infinity, c.x + c.w - PAD - e.x))
        }
      }
      kids.push(j)
    }
    if (!kids.length) continue
    // stack the texts inside the box so they don't overlap each other
    const texts = kids.filter((k) => els[k].type === 'text').sort((a, b) => (els[a] as any).y - (els[b] as any).y)
    let bottom = -Infinity
    for (const k of texts) {
      const t = els[k] as Extract<DrawEl, { type: 'text' }>
      if (t.y < bottom + 4) t.y = bottom + 4
      const b = bbox(t)
      bottom = b.y + b.h
    }
    // grow the box to contain its children
    const u = unionBox(kids.map((k) => bbox(els[k])))!
    const x0 = Math.min(c.x, u.x - PAD)
    const y0 = Math.min(c.y, u.y - PAD + 4)
    const x1 = Math.max(c.x + c.w, u.x + u.w + PAD)
    const y1 = Math.max(c.y + c.h, u.y + u.h + PAD - 4)
    Object.assign(c, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 })
    for (const k of kids) owner[k] = i
  }

  // 2) Diagrams (free paths) own the lines and labels sitting on top of them.
  for (let i = 0; i < n; i++) {
    if (els[i].type !== 'path' || owner[i] !== -1) continue
    const pb = expand(bbox(els[i]), 6)
    for (let j = 0; j < n; j++) {
      if (j === i || owner[j] !== -1 || els[j].type === 'path' || els[j].type === 'timeline') continue
      const e = els[j]
      const ok = isConnector(e)
        ? inside((e as any).from, pb) && inside((e as any).to, pb)
        : (e.type === 'text' || e.type === 'icon') && inside(center(bbox(e)), pb)
      if (ok) owner[j] = i
    }
  }

  // Lines/arrows fully inside a box belong to it too.
  for (let j = 0; j < n; j++) {
    const e = els[j]
    if (!isConnector(e) || owner[j] !== -1) continue
    for (let i = 0; i < n; i++) {
      const c = els[i]
      if ((c.type === 'rect' || c.type === 'ellipse') && owner[i] === -1) {
        const b = bbox(c)
        if (inside((e as any).from, b) && inside((e as any).to, b)) owner[j] = i
      }
    }
  }

  // 3) Units = leaders + members. Connectors that join two units stay free and follow them.
  const units: { members: number[]; box: Box }[] = []
  const unitOf = new Array<number>(n).fill(-1)
  for (let i = 0; i < n; i++) {
    if (owner[i] !== -1 || isConnector(els[i])) continue
    const members = [i, ...els.map((_, j) => j).filter((j) => owner[j] === i)]
    members.forEach((m) => (unitOf[m] = units.length))
    units.push({ members, box: unionBox(members.map((m) => bbox(els[m])))! })
  }
  const original = units.map((u) => ({ ...u.box }))

  // 4) Push units down (in drawing order) until they no longer overlap what's placed.
  const placed: Box[] = fixed.filter((e) => !isConnector(e)).map(bbox)
  const shift = new Array<number>(units.length).fill(0)
  units.forEach((u, ui) => {
    let dy = 0
    for (let guard = 0; guard < 60; guard++) {
      const b = { ...u.box, y: u.box.y + dy }
      const hit = placed.find((p) => overlapRatio(expand(b, 6), p) > 0.015)
      if (!hit) break
      dy = hit.y + hit.h + GAP - u.box.y
    }
    shift[ui] = dy
    placed.push({ ...u.box, y: u.box.y + dy })
  })

  const moved = els.map((e, i) => (unitOf[i] >= 0 && shift[unitOf[i]] ? translate(e, 0, shift[unitOf[i]]) : e))

  // 5) Free connectors: each end follows the unit it was touching.
  for (let i = 0; i < n; i++) {
    const e = moved[i]
    if (!isConnector(e) || unitOf[i] !== -1) continue
    const follow = (p: Pt): Pt => {
      let best = -1
      let bestD = Infinity
      original.forEach((b, ui) => {
        if (!inside(p, b, 45)) return
        const c = center(b)
        const d = Math.hypot(c[0] - p[0], c[1] - p[1])
        if (d < bestD) {
          bestD = d
          best = ui
        }
      })
      return best >= 0 ? [p[0], p[1] + shift[best]] : p
    }
    moved[i] = { ...(e as any), from: follow((e as any).from), to: follow((e as any).to) }
  }

  // Rebuild segments
  let k = 0
  return segments.map((s) => ({ ...s, elements: s.elements.map(() => moved[k++]) }))
}

/** Lowest y used by a set of elements. */
export function contentBottom(els: DrawEl[]) {
  const u = unionBox(els.map(bbox))
  return u ? u.y + u.h : 0
}

export const PAGE_BOTTOM = PAGE_H - 30
