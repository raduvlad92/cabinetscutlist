import type { Site, Thing } from './room'

export type Style = 'none' | 'hinged' | 'sliding'
export type Lock = 'width' | 'height' | 'depth' | 'bays' | 'levels' | 'doors'
export type Priority = 'dimensions' | Lock
export type Mode = 'manual' | 'target' | 'auto'
/**
 * A sloped ceiling measured in the room. The slope passes through the point `height` above the floor and
 * `from` mm out from the wall behind the furniture, and comes down toward that wall at `angle` degrees.
 * With `beyond` 'level' that point is where the slope starts and the ceiling is level from there into the
 * room; with 'rising' the slope carries on upward. Furniture stays `gap` mm below the ceiling.
 * People usually measure it from the floor up: the straight wall behind, then the angle (see `kneeOf`).
 * `top` is what a case does under it: 'slope' (the default) cuts its sides and top to follow the slope;
 * 'flat' cuts the front part of the top level, `shelf` mm deep, as an open shelf under the slope. Behind it
 * the case still follows the slope, so the space is used (see `topShelf`).
 */
export type Ceiling = {
  slope: 'none' | 'back'
  height: number
  from: number
  angle: number
  gap: number
  beyond: 'level' | 'rising'
  top?: 'slope' | 'flat'
  shelf?: number
}
/**
 * What a case stands on. 'floor': its base panel on the floor. 'plinth': a separate frame of board strips,
 * levelled on the floor with shims before the case goes on, so the case stands level and square whatever the
 * floor does. 'feet': adjustable legs under the base panel, turned to level the case, behind a kick board.
 * `height` is from the floor to the underside of the case; the plinth front rail or the kick board stands
 * `setback` mm behind the case front, which leaves room for toes.
 */
export type Base = { kind: 'floor' | 'plinth' | 'feet'; height: number; setback: number }
export type Shelf = {
  id: string
  width: number
  depth: number
  y: number
  fixed?: boolean
  reuse?: boolean
  reuseThickness?: number
  cutDepth?: number
}
/**
 * What a bay of a wardrobe is for. 'long': one rail for coats and dresses. 'double': two rails, one above
 * the other, for shirts, jackets and folded trousers. 'mixed': a rail over shelves. 'shelves': folded clothes.
 */
export type Inside = 'long' | 'double' | 'mixed' | 'shelves'
export type BayRule = { mode?: Mode; levels?: number; omit?: string[]; positions?: Record<string, number>; itemHeight?: number; inside?: Inside }
export type Intent = {
  form: 'wall' | 'case'
  width: number
  height: number
  depth: number
  shelves: Shelf[]
  spacing: number
  nextId: number
  bays: number
  /** 'auto' lets the solver choose the fewest bays that satisfy shelf span and front hardware limits. */
  bayMode: 'auto' | 'set'
  bayRules: Record<number, BayRule>
  mode: Mode
  levels: number
  back: boolean
  doors: Style
  scope: 'all' | number
  /** 'auto' mirrors single leaves about the middle of the case so neighbouring doors open apart. */
  handing: 'auto' | 'left' | 'right'
  leaves: 'auto' | 1 | 2
  slidingMount: 'auto' | 'continuous' | 'partitioned'
  locks: Lock[]
  priority: Priority
  space: { width: number; height: number; depth: number; swing: number }
  ceiling: Ceiling
  base: Base
  /** The measured room, when there is one: the walls that limit the furniture and the things it must leave clear or reach. */
  site?: Site
  /** Set for a wardrobe: bays get rails and shelves for clothes, each by its rule or, without one, a sensible mix. */
  inside?: 'wardrobe'
  material: {
    name: string
    thickness: number
    back: number
    density: number
    stockLength: number
    stockWidth: number
    grain: boolean
    edge: number
    kerf: number
    trim: number
  }
  rules: {
    span: number
    wallSpan: number
    overhang: number
    load: number
    fit: number
    itemHeight: number
    hand: number
    itemDepth: number
    access: number
    grid: number
    brace: 'rail' | 'wall'
    substrate: 'unknown' | 'timber'
    doorWidth: number
    increment: number
  }
}
/** What the furniture was sized to hold, when it was started from a need rather than from dimensions. */
export type Purpose = 'clothes' | 'books' | 'records' | 'shoes' | 'files' | 'pantry' | 'custom'
/** How it looks in the room. Colour only: nothing here changes a board. */
export type Look = { body: string; front: string; wall: string; floor: string }
export type Project = { version: 2; name: string; room: string; purpose?: Purpose; look?: Look; intent: Intent }
export type Role = 'Shelf' | 'Side' | 'Top' | 'Base' | 'Back' | 'Divider' | 'Brace rail' | 'Door' | 'Plinth' | 'Filler' | 'Access panel'
export type Box = { x: number; y: number; z: number; w: number; h: number; d: number }
/**
 * A panel that is not a plain rectangle, as a convex outline extruded through its thickness. With
 * axis 'x' the outline is in (z, y) and runs across the box width; with axis 'z' it is in (x, y).
 */
export type Shape = { axis: 'x' | 'z'; profile: [number, number][] }
export type Part = {
  id: string
  label: string
  role: Role
  bay: number | null
  shelfId?: string
  box: Box
  a: number
  b: number
  blankA: number
  blankB: number
  t: number
  material: string
  grain: string
  edges: string
  drilling: string
  existing?: boolean
  shape?: Shape
  cut?: string
  /** Rectangles sawn out of it for something on the wall, as the volume removed. */
  cutouts?: Box[]
}
export type Supply = { sku: string; name: string; pack: number; unit: string; note?: string; rule?: string }
export type Hardware = { id: string; sku: string; partIds: string[]; suppliedBy?: string; box?: Box; note?: string; assemblyOnly?: boolean }
export type Purchase = Supply & { required: number; supplied: number; packs: number }
export type Issue = { field?: Lock; part: string; actual: number | string; limit: number | string; reason: string; unit?: string }
export type Bay = {
  id: number
  x: number
  width: number
  shelfDepth: number
  openings: { y: number; height: number; depth: number }[]
  access?: number
  opening?: number
  /** What it is for, in a wardrobe: as chosen, or by the wardrobe's own mix. */
  inside?: Inside
  /** Hanging rails: the height of the rail, how far it is from the front, and the clear drop below it. */
  rails?: { y: number; z: number; drop: number }[]
}
/** `limit` is the angle at which this leaf meets a leaf hinged on the other face of the same divider. */
export type Door = {
  id: string
  run: number
  lane: number
  hand?: 'left' | 'right'
  mass: number
  openX: number
  travel: number
  angle: number
  pivot: number
  limit?: { angle: number; with: string }
}
export type Run = { id: number; x: number; width: number; access: number; length: number; openLeft: number; openRight: number; ids: string[] }
export type Step = { title: string; text: string; newParts: string[]; hardware: string[]; visible: string[] }
export type Sheet = {
  material: string
  length: number
  width: number
  t: number
  placements: { id: string; x: number; y: number; a: number; b: number; rotated: boolean }[]
}
/** One case of a run of cases that stand side by side. */
export type CaseBox = { id: string; x: number; width: number; depth: number; bays: number[] }
/** Something on the wall as the design meets it: where it is from the furniture's own corner, and what was done about it. */
export type Met = {
  thing: Thing
  box: Box
  /** 'away': not behind the furniture. 'clear': the furniture leaves it free. 'reach': covered, and reached from inside. 'around': built around. */
  state: 'away' | 'clear' | 'reach' | 'around'
  /** What to do to reach it, or why it is fine, in a sentence. */
  note: string
  warn?: boolean
}
/** The measured room in the design's own coordinates (see `Site` for the room's). */
export type Setting = {
  /** The side walls: where they stand from the furniture's left edge, and whether they are there. */
  left: number
  right: number
  walls: { left: boolean; right: boolean }
  /** The wall behind the furniture, from its front face. */
  back: number
  height: number
  depth: number
  met: Met[]
}
export type Design = {
  intent: Intent
  label: string
  parts: Part[]
  hardware: Hardware[]
  purchases: Purchase[]
  bays: Bay[]
  doors: Door[]
  runs: Run[]
  steps: Step[]
  sheets: Sheet[]
  issues: Issue[]
  provisional: string[]
  notes: string[]
  bayCount: number
  width: number
  height: number
  depth: number
  clearWidth: number
  clearHeight: number
  caseDepth: number
  levels: number
  /** The cases side by side, when the furniture is more than one. */
  cases?: CaseBox[]
  setting?: Setting
}
export type Option = { design: Design; changes: { key: string; from: string | number; to: string | number; unit: string }[]; released: Lock[] }
export type Result = { requested: Design; options: Option[]; conditional: Option[] }
export const defaultIntent: Intent = {
  form: 'wall',
  width: 800,
  height: 1000,
  depth: 250,
  shelves: [{ id: 'S01', width: 800, depth: 250, y: 1200 }],
  spacing: 320,
  nextId: 2,
  bays: 1,
  bayMode: 'auto',
  bayRules: {},
  mode: 'manual',
  levels: 3,
  back: false,
  doors: 'none',
  scope: 'all',
  handing: 'auto',
  leaves: 'auto',
  slidingMount: 'auto',
  locks: [],
  priority: 'dimensions',
  space: { width: 0, height: 0, depth: 0, swing: 0 },
  ceiling: { slope: 'none', height: 2400, from: 600, angle: 45, gap: 10, beyond: 'level' },
  base: { kind: 'floor', height: 100, setback: 25 },
  material: { name: 'Birch plywood', thickness: 18, back: 6, density: 680, stockLength: 2440, stockWidth: 1220, grain: true, edge: 0, kerf: 3, trim: 5 },
  rules: {
    span: 850,
    wallSpan: 650,
    overhang: 100,
    load: 16,
    fit: 1,
    itemHeight: 0,
    hand: 0,
    itemDepth: 0,
    access: 0,
    grid: 0,
    brace: 'rail',
    substrate: 'unknown',
    doorWidth: 500,
    increment: 1
  }
}
export const defaultProject: Project = { version: 2, name: 'Untitled project', room: '', intent: defaultIntent }
export const round = (n: number) => Math.round(n * 1000) / 1000
// One formatter for the whole app: building an Intl.NumberFormat per call dominated solver time.
const numberFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 3, useGrouping: false })
export const fmt = (n: number) => numberFormat.format(n)
/**
 * How far the plinth front rail or kick board stands back from the case front, by kind: a furniture plinth is
 * recessed about an inch, a kick board on kitchen-style legs about 45 mm. Planning values, editable.
 */
export const SETBACK: Record<Base['kind'], number> = { floor: 25, plinth: 25, feet: 45 }
/** How far a case stands off the floor: the height of its plinth or legs, 0 on the floor and for wall shelves. */
export const lift = (i: Intent) => (i.form === 'case' && i.base.kind !== 'floor' ? i.base.height : 0)
/** Top face of the case's base panel, above the floor: where the lowest storage level starts. */
export const caseFloor = (i: Intent) => lift(i) + i.material.thickness
export const nextShelfId = (n: number) => 'S' + String(n).padStart(2, '0')
export const parseLength = (value: string, unit: 'mm' | 'cm' = 'mm') => {
  const match = value.trim().match(/^([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+))\s*(mm|cm)?$/i)
  if (!match) return null
  const number = round(Number(match[1].replace(',', '.')) * ((match[2]?.toLowerCase() ?? unit) === 'cm' ? 10 : 1))
  return Number.isFinite(number) && Math.abs(number) <= 100000 ? number : null
}
export function addShelf(i: Intent, source?: Shelf): Intent {
  const top = [...i.shelves].sort((a, b) => b.y - a.y)[0]
  const reference = source ?? top
  let y = (reference?.y ?? (i.form === 'wall' ? 1200 - i.spacing : i.material.thickness)) + i.spacing
  // A copy of a lower board goes to the next free elevation instead of onto the board above it.
  for (let n = 0; n < i.shelves.length && i.spacing > 0 && i.shelves.some(s => Math.abs(s.y - y) < Math.min(60, i.spacing)); n++) y += i.spacing
  return {
    ...i,
    mode: i.form === 'case' ? 'manual' : i.mode,
    shelves: [
      ...i.shelves,
      {
        id: nextShelfId(i.nextId),
        width: reference?.width ?? i.width,
        depth: reference?.depth ?? i.depth,
        y,
        fixed: reference?.fixed
      }
    ],
    nextId: i.nextId + 1
  }
}
export function frameProject(i: Intent, doors: Style, reuse: boolean): Intent {
  if (i.form === 'case') return { ...i, doors }
  const shelves = [...i.shelves].sort((a, b) => a.y - b.y)
  const t = i.material.thickness
  const bottom = shelves[0]?.y ?? 0
  const width = Math.max(...shelves.map(s => s.width), i.width)
  const depth = Math.max(...shelves.map(s => s.depth), i.depth)
  return {
    ...i,
    form: 'case',
    doors,
    bayMode: 'auto',
    bays: 1,
    width: width + (reuse ? 2 * t : 0),
    depth: depth + (reuse && doors !== 'none' ? 71 + Math.max(0, 2 * (t - 18)) : 0),
    height: Math.max(1000, (shelves.at(-1)?.y ?? bottom) - bottom + 320 + 220 + t * 2),
    mode: 'manual',
    shelves: shelves.map(s => ({ ...s, y: round(320 + s.y - bottom), fixed: true, reuse, reuseThickness: reuse ? t : undefined }))
  }
}

/**
 * The stretches of the width that are built on, from left to right. Furniture that leaves a window or a radiator
 * clear is in two pieces with bare wall between them, and each is as wide as it is, not as wide as the whole.
 */
export function stretches(d: Pick<Design, 'parts' | 'width'>): { x: number; width: number }[] {
  const out: { x: number; end: number }[] = []
  for (const { box: b } of [...d.parts].sort((p, q) => p.box.x - q.box.x)) {
    const last = out.at(-1)
    if (last && b.x <= last.end + 30) last.end = Math.max(last.end, b.x + b.w)
    else out.push({ x: b.x, end: b.x + b.w })
  }
  const whole = out.length < 2 && (!out[0] || (out[0].x < 30 && out[0].end > d.width - 30))
  return whole ? [{ x: 0, width: d.width }] : out.map(s => ({ x: round(s.x), width: round(s.end - s.x) }))
}
