import { profiles } from './catalogue'
import { defaultIntent, defaultProject, round, type Design, type Intent, type Project, type Purpose, type Shelf, type Style } from './model'
import { defaultSite, settle as settleThing, type Site, type Thing } from './room'
import { solve } from './solver'

/**
 * Something to store, as the sizes and weight that decide a case: the tallest item with room for a hand
 * above it, the depth it needs, what a metre of it weighs and how wide one of it is.
 */
export type Need = {
  id: Purpose
  title: string
  detail: string
  /** The project's name, and what the finished piece is called in a sentence. */
  name: string
  item: { height: number; depth: number; hand: number }
  /** What a full shelf is a row of, and the kg on every metre of it. */
  stuff: string
  load: number
  /** Longest clear span of an 18 mm plywood shelf that holds that load without sagging. */
  span: number
  /** One stored thing: its name, its width on the shelf and how many rows fit in a given depth. */
  unit?: { one: string; many: string; width: number; rows?: (depth: number) => number }
  size: { width: number; height: number }
  /** Why the case gets these sizes, in plain words. */
  why: string
  /** What the start screen accepts for it, where that is more than for a single case. */
  limits?: { width: readonly [number, number]; height: readonly [number, number] }
  /** Its plan page on the site: the folder it lives in and what a link to it says. */
  page?: { slug: string; label: string }
}

export const needs: Need[] = [
  {
    id: 'clothes',
    title: 'Clothes',
    detail: 'Free-standing or wall to wall',
    name: 'Wardrobe',
    item: { height: 0, depth: 540, hand: 0 },
    stuff: 'clothes',
    load: 15,
    span: 1000,
    unit: { one: 'hanger', many: 'hangers', width: 45 },
    size: { width: 2400, height: 2400 },
    // A room may be higher than a board is long: the wardrobe then stops short of its ceiling.
    limits: { width: [600, 6000], height: [1200, 3500] },
    why: 'A coat on a hanger is about 520 mm from sleeve to sleeve, so the case is 600 mm deep behind its doors. Long coats hang 1450 mm, shirts and jackets 950 mm, so one rail fits the first and two rails the second. A wide wardrobe is made as cases side by side that two people can carry.'
  },
  {
    id: 'books',
    title: 'Books',
    detail: 'Paperbacks and hardbacks',
    name: 'Bookcase',
    item: { height: 240, depth: 240, hand: 30 },
    stuff: 'books',
    load: 30,
    span: 770,
    unit: { one: 'book', many: 'books', width: 28 },
    size: { width: 800, height: 1800 },
    why: 'Most hardbacks are under 240 mm tall, so each level is 270 mm clear: room to tip a book out. A full row of books weighs about 30 kg a metre.',
    page: { slug: 'bookcase-plans', label: 'Bookcase plans' }
  },
  {
    id: 'records',
    title: 'Vinyl records',
    detail: '12-inch LPs in their sleeves',
    name: 'Record shelf',
    item: { height: 320, depth: 320, hand: 15 },
    stuff: 'records',
    load: 60,
    span: 650,
    unit: { one: 'record', many: 'records', width: 4.5 },
    size: { width: 1000, height: 1100 },
    why: 'An LP sleeve is 315 mm square, so each level is 335 mm clear and the case 330 mm deep. Records weigh about 60 kg a metre, twice as much as books, so no shelf runs more than 650 mm between supports.',
    page: { slug: 'record-shelf-plans', label: 'Record shelf plans' }
  },
  {
    id: 'shoes',
    title: 'Shoes',
    detail: 'Pairs side by side',
    name: 'Shoe rack',
    item: { height: 150, depth: 320, hand: 20 },
    stuff: 'shoes',
    load: 10,
    span: 850,
    unit: { one: 'pair', many: 'pairs', width: 230 },
    size: { width: 800, height: 1000 },
    why: 'A pair of adult shoes takes about 230 mm of shelf and up to 320 mm of depth. Levels are 170 mm clear: right for shoes and trainers, too low for boots.',
    page: { slug: 'shoe-rack-plans', label: 'Shoe rack plans' }
  },
  {
    id: 'files',
    title: 'Files and folders',
    detail: 'A4 lever arch files',
    name: 'File shelf',
    item: { height: 320, depth: 290, hand: 25 },
    stuff: 'files',
    load: 35,
    span: 770,
    unit: { one: 'file', many: 'files', width: 80 },
    size: { width: 800, height: 1200 },
    why: 'An A4 lever arch file is 320 mm tall, 285 mm deep and 80 mm wide. Each level is 345 mm clear, so a file tilts out without catching the shelf above.',
    page: { slug: 'file-shelf-plans', label: 'File shelf plans' }
  },
  {
    id: 'pantry',
    title: 'Jars and tins',
    detail: 'Pantry or cellar shelves',
    name: 'Pantry shelf',
    item: { height: 180, depth: 240, hand: 40 },
    stuff: 'jars',
    load: 40,
    span: 680,
    unit: { one: 'jar', many: 'jars', width: 95, rows: depth => Math.max(1, Math.floor(depth / 95)) },
    size: { width: 600, height: 1800 },
    why: 'A one-litre preserving jar is about 180 mm tall and 95 mm across. Levels are 220 mm clear, so a hand reaches the back row, and shelves stay under 680 mm because full jars are heavy.',
    page: { slug: 'pantry-shelf-plans', label: 'Pantry shelf plans' }
  },
  {
    id: 'custom',
    title: 'Something else',
    detail: 'Give the size of the largest item',
    name: 'Shelving',
    item: { height: 250, depth: 250, hand: 30 },
    stuff: 'books',
    load: 30,
    span: 770,
    size: { width: 800, height: 1200 },
    why: 'Each level is made 30 mm taller than your largest item, so it goes in and out easily. The case is as deep as the item plus the back.'
  }
]

export const needFor = (id: string | undefined) => needs.find(n => n.id === id)

/** The solver calls every open case a bookcase. One made for records or jars is shelving. */
export const kindFor = (label: string, need?: Need) =>
  need?.id === 'clothes' && label !== 'Wall shelves' ? 'Wardrobe' : need && need.id !== 'books' && label === 'Open bookcase' ? 'Open shelving' : label

/** Walls and things to start a wardrobe with: whether a wall closes the space at either end, and what is on the wall behind. */
export type RoomAsk = { left: boolean; right: boolean; things?: Omit<Thing, 'id'>[] }
export type NeedRequest = { width: number; height: number; doors: Style; item?: { height: number; depth: number }; room?: RoomAsk }
/** What the start screen accepts: a case a person can build and move, and an item that fits a sheet. */
export const LIMITS = { width: [300, 2400], height: [300, 2400], itemHeight: [50, 1500], itemDepth: [50, 600] } as const
export const limitsFor = (need: Need) => need.limits ?? { width: LIMITS.width, height: LIMITS.height }
const within = (n: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, Math.round(n)))

/** The case depth that leaves the item its depth behind the fronts and in front of the back. */
function caseDepth(itemDepth: number, doors: Style) {
  const t = defaultIntent.material.thickness
  const front = doors === 'hinged' ? profiles.hinge.setback : doors === 'sliding' ? profiles.slide.setback + Math.max(0, 2 * (t - 18)) : 0
  return Math.ceil((itemDepth + defaultIntent.material.back + front + 4) / 10) * 10
}

/** The room a wardrobe starts in: as wide as the space between two walls, or with clear wall beside it. */
export function roomFor(i: Intent, room: RoomAsk | undefined): Site {
  const site = defaultSite(i)
  const beside = Math.max(900, Math.round(i.width * 0.3))
  const left = room?.left ? 0 : beside
  const right = room?.right ? 0 : beside
  const base: Site = { ...site, left: !!room?.left, right: !!room?.right, x: left, width: i.width + left + right }
  const things = (room?.things ?? []).map((t, n) => settleThing({ ...t, id: 'T' + (n + 1), at: t.at + (t.on === 'back' || t.on === 'slope' ? left : 0) }, base))
  return { ...base, things, nextId: things.length + 1 }
}

/** The tallest wardrobe whose sides come out of a 2440 mm sheet and stand on an 80 mm plinth. */
export const TALLEST = 2500

/** A wardrobe of a size: cases on a plinth with rails and shelves for clothes, standing in its room. */
export function wardrobe(need: Need, request: NeedRequest): Intent {
  const limits = limitsFor(need)
  const intent: Intent = {
    ...defaultIntent,
    form: 'case',
    width: within(request.width, limits.width),
    height: Math.min(TALLEST, within(request.height, limits.height)),
    // Two sliding leaves pass one another in front of the hangers, which takes more room than hinged doors.
    depth: request.doors === 'sliding' ? 670 : 600,
    doors: request.doors,
    back: true,
    bayMode: 'auto',
    bays: 1,
    mode: 'auto',
    shelves: [],
    nextId: 1,
    inside: 'wardrobe',
    base: { kind: 'plinth', height: 80, setback: 25 },
    rules: { ...defaultIntent.rules, load: need.load, span: need.span, doorWidth: 600, grid: 1 }
  }
  const site = roomFor(intent, request.room)
  return { ...intent, site: { ...site, height: Math.max(site.height, within(request.height, limits.height)) } }
}

/**
 * A project sized for what it will hold. The solver fits the levels to the item and splits the width
 * into bays the load allows; the shelves it placed are then named, so they can be moved by hand later.
 * A request that cannot be built as asked takes the solver's closest buildable option.
 */
export function planFor(need: Need, request: NeedRequest): { project: Project; design: Design; adjusted: boolean } {
  if (need.id === 'clothes') return planWardrobe(need, request)
  const item = {
    height: within(request.item?.height ?? need.item.height, LIMITS.itemHeight),
    depth: within(request.item?.depth ?? need.item.depth, LIMITS.itemDepth),
    hand: need.item.hand
  }
  const intent: Intent = {
    ...defaultIntent,
    form: 'case',
    width: within(request.width, LIMITS.width),
    height: within(request.height, LIMITS.height),
    depth: caseDepth(item.depth, request.doors),
    doors: request.doors,
    back: true,
    bayMode: 'auto',
    bays: 1,
    mode: 'auto',
    shelves: [],
    nextId: 1,
    // A 1 mm grid puts every shelf on a whole millimetre.
    rules: { ...defaultIntent.rules, itemHeight: item.height, hand: item.hand, itemDepth: item.depth, span: need.span, grid: 1 }
  }
  const settle = (asked: Intent) => {
    const result = solve(asked)
    const repaired = result.requested.issues.length > 0 && !!result.options[0]
    return { design: repaired ? result.options[0].design : result.requested, repaired }
  }
  let { design: solved, repaired: adjusted } = settle(intent)
  // Boards to the whole millimetre: a width that does not divide into equal bays and paired leaves gives
  // sizes nobody can measure, so the case is made a few millimetres narrower than the room there is.
  for (let pass = 0; pass < 12 && awkward(solved); pass++) {
    const next = settle({ ...solved.intent, width: solved.intent.width - 1 })
    if (next.design.issues.length || next.design.intent.width >= solved.intent.width) break
    solved = next.design
    adjusted ||= next.repaired
  }
  // Every bay gets the same levels: the first bay's shelves stand for all of them.
  const tops = solved.parts
    .filter(p => p.role === 'Shelf' && (p.bay ?? 0) === 0)
    .map(p => round(p.box.y + p.t))
    .sort((a, b) => a - b)
  const shelves: Shelf[] = tops.map((y, n) => ({ id: 'S' + String(n + 1).padStart(2, '0'), width: solved.intent.width, depth: solved.intent.depth, y }))
  const named: Intent = { ...solved.intent, shelves, nextId: shelves.length + 1 }
  const project: Project = { ...defaultProject, name: need.name, purpose: need.id, intent: named }
  return { project, design: solve(named).requested, adjusted }
}

const awkward = (d: Design) => d.parts.some(p => p.a % 1 !== 0 || p.b % 1 !== 0)
/** A wardrobe keeps its rails and shelves automatic: change a size or the room and the inside is laid out again. */
function planWardrobe(need: Need, request: NeedRequest): { project: Project; design: Design; adjusted: boolean } {
  let intent = wardrobe(need, request)
  const result = solve(intent)
  const repaired = result.requested.issues.length > 0 && !!result.options[0]
  let design = repaired ? result.options[0].design : result.requested
  intent = design.intent
  for (let pass = 0; pass < 12 && awkward(design); pass++) {
    const width = intent.width - 1
    const next = solve({ ...intent, width }).requested
    if (next.issues.length) break
    design = next
    intent = next.intent
  }
  return { project: { ...defaultProject, name: need.name, purpose: need.id, intent }, design, adjusted: repaired }
}

/** How many of the need's things the design holds: each level of each bay that is tall enough, filled side by side. */
export function capacity(d: Design, need: Need): number {
  const unit = need.unit
  if (!unit) return 0
  // Clothes are counted along the rails.
  if (need.id === 'clothes') return d.bays.reduce((sum, bay) => sum + (bay.rails?.length ?? 0) * Math.floor(bay.width / unit.width), 0)
  const tall = d.intent.rules.itemHeight || need.item.height
  let count = 0
  for (const bay of d.bays)
    for (const opening of bay.openings) if (opening.height + 0.5 >= tall) count += Math.floor(bay.width / unit.width) * (unit.rows?.(opening.depth) ?? 1)
  return count
}

/** "about 320 records": a count a person would say, rounded down so the promise is kept. */
export function capacityText(d: Design, need: Need): string {
  const count = capacity(d, need)
  if (!need.unit || count < 1) return ''
  const rounded = count >= 100 ? Math.floor(count / 10) * 10 : count
  return (count >= 20 ? 'about ' : '') + rounded + ' ' + (rounded === 1 ? need.unit.one : need.unit.many)
}
