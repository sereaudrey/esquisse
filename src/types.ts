// Page coordinate system: every page is a 1600 x 1000 whiteboard.
export const PAGE_W = 1600
export const PAGE_H = 1000

export type Pt = [number, number]

export type TextEl = {
  type: 'text'
  x: number
  y: number
  text: string
  size: number // font size in page units
  color: string
  align: 'left' | 'center'
  maxWidth?: number
  bold?: boolean
}
export type RectEl = { type: 'rect'; x: number; y: number; w: number; h: number; color: string; fill?: string }
export type EllipseEl = { type: 'ellipse'; x: number; y: number; w: number; h: number; color: string; fill?: string }
export type LineEl = { type: 'line'; from: Pt; to: Pt; color: string; dashed?: boolean }
export type ArrowEl = { type: 'arrow'; from: Pt; to: Pt; color: string; curve?: number }
export type PathEl = { type: 'path'; points: Pt[]; color: string; closed?: boolean; smooth?: boolean; fill?: string }
export type IconEl = { type: 'icon'; name: string; x: number; y: number; size: number; color: string }
export type TimelineEl = {
  type: 'timeline'
  x: number
  y: number
  w: number
  color: string
  scale?: number
  events: { label: string; date: string }[]
}

export type DrawEl = (TextEl | RectEl | EllipseEl | LineEl | ArrowEl | PathEl | IconEl | TimelineEl) & {
  id: string
}

export type Segment = {
  id: string
  narration: string
  elements: DrawEl[]
  question?: string // set on the first segment of each answer
}

export type Stroke = {
  id: string
  tool: 'pen' | 'highlighter'
  color: string
  size: number
  points: [number, number, number][]
}

export type Page = {
  id: string
  title: string
  segments: Segment[]
  annotations: Stroke[]
  createdAt: number
  height?: number // grows when follow-ups are added below (default PAGE_H)
}

export type Subject = {
  id: string
  title: string
  pages: Page[]
  createdAt: number
  updatedAt: number
}
