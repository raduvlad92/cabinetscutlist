import { profiles } from './catalogue'
import { fmt, round, type Design, type Part, type Sheet } from './model'

/**
 * The build pack: what a first-time builder needs around the cut list. Everything here is read from a
 * solved design, so it follows the drawing: who cuts the boards and in what order, what the store needs
 * to know, the tools the joints call for, how long it takes, how heavy it is and what each shelf holds.
 */

/** Who cuts the boards: the builder at home, or the store's panel saw. */
export type Cutting = 'self' | 'store'

const EPS = 0.001
const count = (d: Design, test: (sku: string) => boolean) => d.hardware.filter(h => test(h.sku)).length
const plural = (n: number, one: string, many = one + 's') => fmt(n) + ' ' + (n === 1 ? one : many)

// ───────────────────────────── Weight ─────────────────────────────

const outline = (profile: [number, number][]) =>
  Math.abs(profile.reduce((sum, [x, y], n) => sum + x * profile[(n + 1) % profile.length][1] - profile[(n + 1) % profile.length][0] * y, 0)) / 2
/** Mass of a board in kg. A panel cut to a slope weighs what its outline covers. */
export const partMass = (p: Part, density: number) =>
  ((p.shape ? outline(p.shape.profile) * (p.shape.axis === 'x' ? p.box.w : p.box.d) : p.a * p.b * p.t) * density) / 1e9 -
  (p.cutouts ?? []).reduce((sum, c) => sum + (c.w * c.h * c.d * density) / 1e9, 0)

export type Load = {
  /** Every board together, kg. Fittings are not counted. */
  total: number
  heaviest?: { id: string; label: string; kg: number }
  /** The longest board to carry home and through the door. */
  longest?: { id: string; label: string; mm: number }
  /** One uncut sheet of the main stock, kg. */
  sheet: number
}
export function weigh(d: Design): Load {
  const m = d.intent.material
  const kg = (n: number) => Math.round(n * 10) / 10
  const parts = d.parts.map(p => ({ p, kg: partMass(p, m.density) }))
  const heaviest = [...parts].sort((a, b) => b.kg - a.kg)[0]
  const longest = [...d.parts].sort((a, b) => Math.max(b.a, b.b) - Math.max(a.a, a.b))[0]
  return {
    total: kg(parts.reduce((sum, x) => sum + x.kg, 0)),
    heaviest: heaviest && { id: heaviest.p.id, label: heaviest.p.label, kg: kg(heaviest.kg) },
    longest: longest && { id: longest.id, label: longest.label, mm: Math.max(longest.a, longest.b) },
    sheet: kg((m.stockLength * m.stockWidth * m.thickness * m.density) / 1e9)
  }
}

// ───────────────────────────── Cutting ─────────────────────────────

export type Cut = {
  /** Order on its sheet, from 1. */
  n: number
  /** A trim squares the sheet, a rip takes a strip off its length, a crosscut frees a board, a width cut narrows one. */
  kind: 'trim' | 'rip' | 'cross' | 'width'
  /** The measurement to set for this cut, mm. */
  set: number
  /** Where the cut runs on the sheet: x1, y1, x2, y2 in mm from the reference corner. */
  line: [number, number, number, number]
  /** The strip the cut belongs to (A, B, …); empty for the trims. */
  strip: string
  /** The boards this cut frees. */
  makes: string[]
}
/** A leftover piece worth keeping, with where it lies on its sheet. */
export type Offcut = { sheet: number; material: string; t: number; x: number; y: number; length: number; width: number }
export type Strip = { name: string; width: number; ids: string[] }
export type SheetPlan = { index: number; sheet: Sheet; strips: Strip[]; cuts: Cut[]; offcuts: Offcut[]; used: number }
export type CutPlan = {
  sheets: SheetPlan[]
  /** Straight cuts in all. */
  cuts: number
  /** Share of the bought sheets that ends up in the furniture, 0–1. */
  yield: number
  /** Boards with an angled edge: a store's panel saw cuts their square blank only. */
  angled: string[]
  offcuts: Offcut[]
}

const stripName = (n: number) => String.fromCharCode(65 + (n % 26)) + (n >= 26 ? Math.floor(n / 26) + 1 : '')
/** A leftover worth keeping: wide enough to rip again and long enough for a small part. */
const usable = (length: number, width: number) => Math.min(length, width) >= 100 && Math.max(length, width) >= 300

/**
 * The sheet layouts as a sequence of straight, edge-to-edge cuts. The layout packs boards in rows, so
 * every sheet comes apart the way a panel saw or a circular saw on a guide works: square two edges,
 * rip the rows into strips, crosscut each strip into boards, then narrow any board that shares a wider strip.
 */
export function cutPlan(d: Design): CutPlan {
  const { kerf, trim } = d.intent.material
  const sheets = d.sheets.map((sheet, index): SheetPlan => {
    const levels = [...new Set(sheet.placements.map(p => p.y))].sort((a, b) => a - b)
    const rows = levels.map((y, n) => {
      const items = sheet.placements.filter(p => p.y === y).sort((a, b) => a.x - b.x)
      return { name: stripName(n), y, height: Math.max(...items.map(p => p.b)), items }
    })
    const cuts: Cut[] = []
    const cut = (kind: Cut['kind'], set: number, line: Cut['line'], strip = '', makes: string[] = []) =>
      cuts.push({ n: cuts.length + 1, kind, set: round(set), line: line.map(round) as Cut['line'], strip, makes })
    if (trim > 0) {
      cut('trim', trim, [0, trim, sheet.length, trim])
      cut('trim', trim, [trim, 0, trim, sheet.width])
    }
    for (const row of rows) {
      const far = row.y + row.height
      if (far < sheet.width - EPS) cut('rip', row.height, [0, far + kerf / 2, sheet.length, far + kerf / 2], row.name)
    }
    for (const row of rows) {
      for (const p of row.items) {
        const end = p.x + p.a
        if (end < sheet.length - EPS) cut('cross', p.a, [end + kerf / 2, row.y, end + kerf / 2, row.y + row.height], row.name, [p.id])
      }
      for (const p of row.items.filter(p => p.b < row.height - EPS))
        cut('width', p.b, [p.x, p.y + p.b + kerf / 2, p.x + p.a, p.y + p.b + kerf / 2], row.name, [p.id])
    }
    const offcuts: Offcut[] = []
    const keep = (x: number, y: number, length: number, width: number) => {
      const [l, w] = [Math.floor(length + EPS), Math.floor(width + EPS)]
      if (usable(l, w)) offcuts.push({ sheet: index, material: sheet.material, t: sheet.t, x: round(x), y: round(y), length: l, width: w })
    }
    for (const row of rows) {
      const last = row.items.at(-1)!
      keep(last.x + last.a + kerf, row.y, sheet.length - (last.x + last.a + kerf), row.height)
    }
    const last = rows.at(-1)
    if (last) keep(0, last.y + last.height + kerf, sheet.length, sheet.width - (last.y + last.height + kerf))
    return {
      index,
      sheet,
      strips: rows.map(row => ({ name: row.name, width: round(row.height), ids: row.items.map(p => p.id) })),
      cuts,
      offcuts,
      used: sheet.placements.reduce((sum, p) => sum + p.a * p.b, 0) / (sheet.length * sheet.width)
    }
  })
  const bought = sheets.reduce((sum, s) => sum + s.sheet.length * s.sheet.width, 0)
  return {
    sheets,
    cuts: sheets.reduce((sum, s) => sum + s.cuts.length, 0),
    yield: bought ? sheets.reduce((sum, s) => sum + s.used * s.sheet.length * s.sheet.width, 0) / bought : 0,
    angled: d.parts.filter(p => p.cut && !p.existing && (p.shape || p.role === 'Top')).map(p => p.id),
    offcuts: sheets.flatMap(s => s.offcuts)
  }
}

/** How many more boards like the project's first new shelf the offcuts would give. */
export function spare(d: Design, plan: CutPlan): { id: string; a: number; b: number; count: number } | null {
  const shelf = d.parts.find(p => p.role === 'Shelf' && !p.existing)
  if (!shelf) return null
  const { kerf } = d.intent.material
  const fit = (length: number, width: number, a: number, b: number) => Math.floor((length + kerf) / (a + kerf)) * Math.floor((width + kerf) / (b + kerf))
  const n = plan.offcuts
    .filter(o => o.t === shelf.t && o.material === shelf.material)
    .reduce(
      (sum, o) =>
        sum + Math.max(fit(o.length, o.width, shelf.blankA, shelf.blankB), shelf.grain === 'Either' ? fit(o.length, o.width, shelf.blankB, shelf.blankA) : 0),
      0
    )
  return n > 0 ? { id: shelf.id, a: shelf.a, b: shelf.b, count: n } : null
}

export type OrderLine = { qty: number; a: number; b: number; ids: string[]; roles: string }
export type OrderGroup = { material: string; t: number; sheets: number; length: number; width: number; lines: OrderLine[] }

/** The boards as a store's cutting counter wants them: saw sizes grouped by sheet stock, largest first. */
export function cutOrder(d: Design): OrderGroup[] {
  const groups: OrderGroup[] = []
  for (const p of d.parts.filter(p => !p.existing)) {
    let group = groups.find(g => g.material === p.material && g.t === p.t)
    if (!group) {
      const stock = d.sheets.filter(s => s.material === p.material && s.t === p.t)
      group = {
        material: p.material,
        t: p.t,
        sheets: stock.length,
        length: stock[0]?.length ?? d.intent.material.stockLength,
        width: stock[0]?.width ?? d.intent.material.stockWidth,
        lines: []
      }
      groups.push(group)
    }
    const line = group.lines.find(l => l.a === p.blankA && l.b === p.blankB)
    if (line) {
      line.qty++
      line.ids.push(p.id)
      if (!line.roles.split(', ').includes(p.role)) line.roles += ', ' + p.role
    } else group.lines.push({ qty: 1, a: p.blankA, b: p.blankB, ids: [p.id], roles: p.role })
  }
  for (const group of groups) group.lines.sort((x, y) => y.a - x.a || y.b - x.b)
  return groups.sort((x, y) => y.t - x.t)
}

/** The cutting order as plain text, to paste into a message or read out at the counter. */
export function orderText(d: Design, name: string, plan: CutPlan): string {
  const m = d.intent.material
  const groups = cutOrder(d)
  const sizes = groups.flatMap(g => g.lines.map(l => fmt(l.a) + ' × ' + fmt(l.b)))
  const wide = Math.max(0, ...sizes.map(s => s.length))
  const lines = ['Cutting order: ' + (name || 'Untitled project'), '']
  for (const g of groups) {
    lines.push(g.material + ', ' + fmt(g.t) + ' mm · ' + plural(g.sheets, 'sheet') + ' of ' + fmt(g.length) + ' × ' + fmt(g.width) + ' mm')
    for (const l of g.lines) lines.push('  ' + String(l.qty).padStart(2) + ' × ' + (fmt(l.a) + ' × ' + fmt(l.b)).padStart(wide) + ' mm   ' + l.ids.join(', '))
    lines.push('')
  }
  lines.push(plural(plan.cuts, 'straight cut') + ' in all. Sizes are saw sizes in mm, length × width.')
  if (m.grain) lines.push('Grain runs along the first figure of every board.')
  if (plan.angled.length) lines.push('Cut square only: the angled edges on ' + plan.angled.join(', ') + ' are cut at home.')
  return lines.join('\n') + '\n'
}

// ───────────────────────────── Tools ─────────────────────────────

export type Tool = { id: string; name: string; why: string }

/** Edge that is seen and needs sanding or banding, in metres: front edges, and all four edges of a door. */
export const exposedEdge = (d: Design) =>
  Math.round(d.parts.filter(p => p.edges !== 'None' && !p.existing).reduce((sum, p) => sum + (p.role === 'Door' ? 2 * (p.a + p.b) : p.a), 0) / 100) / 10

/** The tools this design calls for, each with the job that needs it. */
export function toolList(d: Design, cutting: Cutting, plan: CutPlan): Tool[] {
  const tools: Tool[] = []
  const need = (id: string, name: string, why: string) => tools.push({ id, name, why })
  const m = d.intent.material
  const wall = d.intent.form === 'wall'
  const fresh = d.parts.filter(p => !p.existing).length
  const screws = count(d, sku => sku.includes('SCREW'))
  const joints = count(d, sku => sku === 'CASE-SCREW')
  const pins = count(d, sku => sku === 'PIN-5')
  const cups = count(d, sku => sku === profiles.hinge.sku)
  const points = count(d, sku => sku.startsWith('WALL-'))
  const edge = exposedEdge(d)
  need('measure', 'Tape measure, pencil and a square', 'Every position in the build steps is measured from an edge.')
  need('driver', 'Cordless drill-driver with bits', plural(screws, 'screw') + ' to drive' + (joints ? ', and their pilot holes' : '') + '.')
  if (fresh && cutting === 'self')
    need(
      'saw',
      'Circular saw with a guide rail',
      plural(plan.cuts, 'straight cut') + ' on ' + plural(plan.sheets.length, 'sheet') + '. Two clamps hold the guide.'
    )
  if (plan.angled.length)
    need(
      'bevel',
      'Sliding bevel, and a saw that tilts',
      'The ' + fmt(d.intent.ceiling.angle) + '° edges on ' + plan.angled.join(', ') + (cutting === 'store' ? ': a store cuts square only.' : '.')
    )
  const sawn = d.parts.filter(p => p.cutouts?.length || p.role === 'Access panel')
  if (sawn.length)
    need(
      'jigsaw',
      'Jigsaw and a Ø10 mm wood bit',
      'Openings and notches for what is on the wall, in ' + plural(sawn.length, 'board') + ': drill the corners, then saw from hole to hole.'
    )
  if (joints) {
    need('confirmat', 'Confirmat step drill bit, Ø5/7 mm', plural(joints, 'confirmat joint') + ': the bit drills pilot, shank and countersink in one pass.')
    need('clamps', 'Two corner or bar clamps', 'Hold each panel square while you drill and screw the case.')
  }
  if (pins) need('pin-bit', 'Ø5 mm wood bit with a depth stop', plural(pins, 'shelf-pin hole') + ', 8 mm deep.')
  if (cups)
    need(
      'forstner',
      'Ø' + profiles.hinge.cup + ' mm Forstner bit',
      plural(cups, 'hinge cup') + ', ' + fmt(profiles.hinge.boreDepth) + ' mm deep in the door leaves.'
    )
  if (d.runs.length)
    need('hacksaw', 'Hacksaw and a fine file', 'The aluminium track profiles are cut to ' + d.runs.map(r => fmt(r.length)).join(' and ') + ' mm.')
  if (points) {
    need(
      'level',
      'Spirit level, 600 mm or longer',
      wall
        ? 'One level line carries every bracket.'
        : d.intent.base.kind === 'plinth'
          ? 'The plinth is levelled both ways before the case goes on it, so the case stands plumb.'
          : d.intent.base.kind === 'feet'
            ? 'The legs are turned until the case is level both ways and plumb.'
            : 'The case must stand plumb before it is fixed to the wall.'
    )
    need('wall-bit', 'Drill bit and anchors to suit your wall', plural(points, 'wall fixing') + '. Masonry, plasterboard and timber each need their own.')
    need('detector', 'Pipe and cable detector', 'Check the wall before drilling ' + plural(points, 'hole') + ' into it.')
  }
  if (edge > 0 && m.edge > 0) need('edging', 'Iron and an edge trimmer', fmt(edge) + ' m of edge banding to apply and trim flush.')
  else if (edge > 0) need('sanding', 'Sanding block, 120 and 180 grit', fmt(edge) + ' m of exposed edge to ease and smooth.')
  return tools
}

// ───────────────────────────── Time and difficulty ─────────────────────────────

/** Minutes a careful first-timer takes for each kind of job. Planning values, not measurements. */
export const pace = {
  setup: 20,
  sheet: 10,
  cut: 5,
  angled: 15,
  /** An opening or a notch: marked out, corners drilled, sawn and tried against the wall. */
  opening: 20,
  sand: 4,
  band: 7,
  joint: 3,
  cup: 6,
  pin: 1.5,
  screw: 0.75,
  board: 4,
  wallPoint: 8,
  leaf: 15,
  run: 30,
  /** Levelling a plinth with shims, or a case on its legs. */
  level: 25
}

export type Phase = { id: string; name: string; minutes: number; basis: string }
export type Effort = { phases: Phase[]; minutes: number; span: string }

/** "45 min", "1½ h", "6 h": minutes to the nearest quarter under an hour, the nearest half above. */
export function hours(minutes: number): string {
  if (minutes < 53) return Math.max(15, Math.round(minutes / 15) * 15) + ' min'
  const halves = Math.round(minutes / 30)
  return (halves >> 1 ? halves >> 1 : '') + (halves % 2 ? '½' : '') + ' h'
}

export function effort(d: Design, cutting: Cutting, plan: CutPlan): Effort {
  const m = d.intent.material
  const phases: Phase[] = []
  const phase = (id: string, name: string, minutes: number, basis: string) => minutes > 0 && phases.push({ id, name, minutes: Math.round(minutes), basis })
  const fresh = d.parts.filter(p => !p.existing).length
  const joints = count(d, sku => sku === 'CASE-SCREW')
  const cups = count(d, sku => sku === profiles.hinge.sku)
  const pins = count(d, sku => sku === 'PIN-5')
  const screws = count(d, sku => sku.includes('SCREW') && sku !== 'CASE-SCREW')
  const points = count(d, sku => sku.startsWith('WALL-'))
  const hinged = d.doors.length - d.runs.reduce((sum, r) => sum + r.ids.length, 0)
  const edge = exposedEdge(d)
  const angled = plan.angled.length
  const sawn = d.parts.reduce((sum, p) => sum + (p.cutouts?.length ?? 0) + (p.role === 'Access panel' ? 2 : 0), 0)
  if (fresh)
    phase(
      'cut',
      'Cutting',
      (cutting === 'self' ? plan.sheets.length * pace.sheet + plan.cuts * pace.cut : 0) + angled * pace.angled,
      cutting === 'self'
        ? plural(plan.cuts, 'cut') + ' on ' + plural(plan.sheets.length, 'sheet') + (angled ? ', ' + plural(angled, 'angled board') : '')
        : plural(angled, 'angled board') + ' at home; the store cuts the rest'
    )
  phase('edges', m.edge > 0 ? 'Edge banding' : 'Sanding edges', edge * (m.edge > 0 ? pace.band : pace.sand), fmt(edge) + ' m of exposed edge')
  phase('openings', 'Openings and notches', sawn * pace.opening, plural(sawn, 'cut-out') + ' round what is on the wall')
  phase(
    'drill',
    'Marking and drilling',
    joints * pace.joint + cups * pace.cup + pins * pace.pin + screws * pace.screw,
    [joints && plural(joints, 'confirmat joint'), cups && plural(cups, 'hinge cup'), pins && plural(pins, 'pin hole'), screws && plural(screws, 'small screw')]
      .filter(Boolean)
      .join(', ')
  )
  phase('assemble', d.intent.form === 'wall' ? 'Fitting the boards' : 'Assembling the case', d.parts.length * pace.board, plural(d.parts.length, 'board'))
  const stand = d.intent.form === 'case' ? d.intent.base.kind : 'floor'
  phase(
    'level',
    'Levelling the base',
    stand === 'floor' ? 0 : pace.level,
    stand === 'plinth' ? 'Shimming the plinth level both ways before the case goes on' : 'Turning the legs until the case stands level'
  )
  phase('wall', 'Fixing to the wall', points * pace.wallPoint, plural(points, 'wall fixing') + ': mark, drill, plug and screw')
  phase(
    'fronts',
    'Hanging the doors',
    hinged * pace.leaf + d.runs.length * pace.run + (d.doors.length - hinged) * (pace.leaf - 5),
    [hinged > 0 && plural(hinged, 'hinged leaf', 'hinged leaves'), d.runs.length > 0 && plural(d.runs.length, 'sliding run')].filter(Boolean).join(', ')
  )
  phase('setup', 'Setting out and tidying up', pace.setup, 'Laying out the parts, checking square, clearing away')
  const minutes = phases.reduce((sum, p) => sum + p.minutes, 0)
  const span =
    minutes <= 105 ? 'An evening' : minutes <= 270 ? 'An afternoon' : minutes <= 540 ? 'A full day' : minutes <= 960 ? 'A weekend' : 'A couple of weekends'
  return { phases, minutes, span }
}

export type Skill = { level: 1 | 2 | 3 | 4; label: string; reasons: string[] }
const SKILL = ['First project', 'Beginner', 'Intermediate', 'Advanced'] as const

/** How demanding the build is, from the hardest job in it, with what makes it so. */
export function skill(d: Design, cutting: Cutting, plan: CutPlan): Skill {
  let level = 1
  const reasons: string[] = []
  const rate = (n: number, reason: string) => {
    level = Math.max(level, n)
    reasons.push(reason)
  }
  if (d.intent.form === 'wall') rate(1, 'Straight boards on brackets: the one precise job is a level line on the wall.')
  else rate(2, 'A screwed case forgives little: it goes together square only if the cuts are square.')
  if (d.doors.length && !d.runs.length) rate(3, 'Hinge cups are drilled to an exact depth and edge distance. Try one on an offcut first.')
  if (d.runs.length) rate(3, 'Sliding tracks must be parallel, top and bottom, for the leaves to run freely.')
  if (plan.angled.length) rate(4, 'Angled cuts on ' + plan.angled.join(', ') + ' follow the ceiling: measure the slope twice.')
  const sawn = d.parts.filter(p => p.cutouts?.length)
  if (sawn.length)
    rate(4, 'Openings for what is on the wall: measure each one on the wall itself, twice, before you saw ' + sawn.map(p => p.id).join(', ') + '.')
  if (d.cases) reasons.push(d.cases.length + ' cases in a row: each is simple, and they are levelled and screwed together in place.')
  if (d.parts.length > 16) reasons.push(d.parts.length + ' boards: label each one as it comes off the saw.')
  if (cutting === 'store' && d.parts.some(p => !p.existing))
    reasons.push('Store-cut boards take out the hardest part for a beginner: long, straight, square cuts.')
  return { level: level as Skill['level'], label: SKILL[level - 1], reasons }
}

// ───────────────────────────── Shelf strength ─────────────────────────────

/** Typical bending stiffness (N/mm²) and long-term creep factor (EN 1995-1-1 k_def, dry indoor use) of a board material. */
export type Stock = { family: string; E: number; creep: number; known: boolean }
const STOCKS: [RegExp, string, number, number][] = [
  [/birch.*ply|ply.*birch|baltic/, 'birch plywood', 9000, 0.8],
  [/ply|multiplex|placaj/, 'plywood', 7000, 0.8],
  [/mdf|hdf/, 'MDF', 3000, 2.25],
  [/osb/, 'OSB', 3500, 1.5],
  [/chip|particle|melamin|mfc|laminat|spanplat|\bpal\b/, 'chipboard', 2300, 2.25],
  [/oak|beech|ash|maple|walnut|hardwood/, 'hardwood', 11000, 0.6],
  [/pine|spruce|fir|larch|softwood|solid|timber|glued|leimholz/, 'softwood board', 9000, 0.6]
]
/** The stiffness to assume for a material name. An unrecognised name is treated as chipboard, the weakest. */
export function stockFor(name: string): Stock {
  const hit = STOCKS.find(([test]) => test.test(name.toLowerCase()))
  return hit ? { family: hit[1], E: hit[2], creep: hit[3], known: true } : { family: 'chipboard', E: 2300, creep: 2.25, known: false }
}

const G = 9.81
/** A full row of books, kg per metre of shelf. */
export const BOOKS = 30
/** What stands on the shelves: its name in a sentence and what a metre of it weighs, kg. */
export type ShelfLoad = { many: string; kg: number }
const books: ShelfLoad = { many: 'books', kg: BOOKS }
/** Sag that starts to show: 1 mm in every 300 mm of span, after years under load. */
export const SAG = 300

/** The evenly spread load, kg, at which a board resting on both ends of `span` reaches the sag limit. */
export const sagLoad = (span: number, depth: number, t: number, s: Stock) => (384 * s.E * ((depth * t ** 3) / 12)) / (5 * G * SAG * span ** 2 * (1 + s.creep))

export type ShelfCheck = {
  ids: string[]
  /** The longest unsupported length, mm. */
  span: number
  depth: number
  t: number
  /** What the shelf carries, evenly spread, on top of its own weight, kg. */
  capacity: number
  /** A full row of the load on this shelf, kg. */
  full: number
  ok: boolean
  /** What sets the capacity: the board sagging, or the rated load of its brackets. */
  limit: 'sag' | 'brackets'
  /** For a shelf that would sag under a full row: the longest span that would not, mm. */
  maxSpan?: number
}

/** What every shelf carries before it visibly sags, against a full row of what it is for (books unless told). */
export function shelfChecks(d: Design, load: ShelfLoad = books): { stock: Stock; load: ShelfLoad; checks: ShelfCheck[] } {
  const m = d.intent.material
  const stock = stockFor(m.name)
  const checks: ShelfCheck[] = []
  for (const p of d.parts.filter(p => p.role === 'Shelf')) {
    const perMm = (p.b * p.t * m.density) / 1e9
    const self = perMm * p.a
    const brackets = d.hardware.filter(h => h.box && h.partIds.includes(p.id) && profiles.brackets.some(b => b.sku === h.sku))
    let span = p.a
    let carried = sagLoad(span, p.b, p.t, stock)
    let limit: ShelfCheck['limit'] = 'sag'
    if (brackets.length > 1) {
      // On brackets the board spans from one to the next and overhangs the outer two.
      const centres = brackets.map(h => h.box!.x + h.box!.w / 2 - p.box.x).sort((a, b) => a - b)
      span = Math.max(...centres.slice(1).map((x, n) => x - centres[n]))
      const overhang = Math.max(centres[0], p.a - centres.at(-1)!)
      const between = sagLoad(span, p.b, p.t, stock) / span
      const beyond = overhang > 0 ? (8 * stock.E * ((p.b * p.t ** 3) / 12)) / (G * (SAG / 2) * overhang ** 3 * (1 + stock.creep)) : Infinity
      carried = Math.min(between, beyond) * p.a
      const rated = brackets.reduce((sum, h) => sum + profiles.brackets.find(b => b.sku === h.sku)!.kg, 0)
      if (rated < carried) {
        carried = rated
        limit = 'brackets'
      }
    }
    const capacity = Math.max(0, Math.floor(carried - self))
    const full = Math.round((load.kg * p.a) / 1000)
    const ok = capacity >= full
    // Capacity falls with the square of the span while a full row grows with it.
    const maxSpan =
      ok || limit !== 'sag' || brackets.length > 1 ? undefined : Math.floor(Math.cbrt(sagLoad(1, p.b, p.t, stock) / (load.kg / 1000 + perMm)) / 10) * 10
    const twin = checks.find(c => c.span === round(span) && c.depth === p.b && c.t === p.t && c.capacity === capacity && c.limit === limit)
    if (twin) twin.ids.push(p.id)
    else checks.push({ ids: [p.id], span: round(span), depth: p.b, t: p.t, capacity, full, ok, limit, maxSpan })
  }
  return { stock, load, checks }
}

// ───────────────────────────── Workshop words ─────────────────────────────

export type Word = { term: string; meaning: string }

/** The workshop words this design uses, in plain English, for someone who has never built furniture. */
export function glossary(d: Design, cutting: Cutting, plan: CutPlan): Word[] {
  const has = (test: (sku: string) => boolean) => d.hardware.some(h => test(h.sku))
  const role = (name: Part['role']) => d.parts.some(p => p.role === name)
  const sawing = cutting === 'self' && d.parts.some(p => !p.existing)
  const framed = d.intent.form !== 'wall'
  const words: (Word | false)[] = [
    { term: 'Board names', meaning: 'F-L, S01 and the like name each board. The same name is on the drawings, the cut list and the labels.' },
    framed && { term: 'Bay', meaning: 'One column of the case, between two upright boards.' },
    framed && { term: 'Level', meaning: 'One storage space in a bay: the floor of the case or a shelf, with the room above it.' },
    role('Divider') && { term: 'Divider', meaning: 'An upright board inside the case. It splits the case into bays and holds the shelves up.' },
    role('Back') && { term: 'Applied back', meaning: 'A thin sheet screwed onto the back of the case. It is what keeps the case square.' },
    !!d.cases && {
      term: 'Case',
      meaning:
        'One closed box of boards. This furniture is ' + (d.cases?.length ?? 0) + ' of them side by side: ' + (d.cases ?? []).map(c => c.id).join(', ') + '.'
    },
    role('Filler') && {
      term: 'Strip',
      meaning: 'A narrow board between the case and the wall. It hides the gap that lets the case slide in, and is planed to follow the wall.'
    },
    d.parts.some(p => p.cutouts?.length) && { term: 'Notch', meaning: 'A corner or a piece sawn out of the edge of a board, so it fits round something.' },
    role('Brace rail') && { term: 'Rear rail', meaning: 'A strip across the back of an open case. It stiffens the case in place of a full back.' },
    has(sku => sku === 'SHIM') && {
      term: 'Plinth',
      meaning: 'A low frame the case stands on. It is levelled on the floor first, so the case on top stands level and square however the floor runs.'
    },
    has(sku => sku === 'SHIM') && { term: 'Shim', meaning: 'A thin plastic packer slid under the plinth where the floor dips, to bring it level.' },
    has(sku => sku === 'LEG') && { term: 'Adjustable leg', meaning: 'A leg under the case that winds up or down, so each corner can be set level.' },
    has(sku => sku === 'PLINTH-CLIP') && {
      term: 'Kick board',
      meaning: 'The board across the front of the legs. It hides them, keeps dust out and stands back from the front so your toes do not hit the case.'
    },
    has(sku => sku === 'PLINTH-CLIP') && {
      term: 'Scribe',
      meaning: 'Marking the shape of an uneven floor or wall onto a board, then cutting to the line so it fits tight.'
    },
    d.doors.length > 0 && { term: 'Leaf', meaning: 'One door panel. A pair of doors is two leaves.' },
    sawing && { term: 'Rip', meaning: 'A cut along the length of the sheet. It makes a long strip.' },
    sawing && { term: 'Crosscut', meaning: 'A cut across a strip. It makes a board of the right length.' },
    sawing && {
      term: 'Kerf',
      meaning: 'The wood the saw blade turns to dust, ' + fmt(d.intent.material.kerf) + ' mm wide here. The sizes in the cutting steps already allow for it.'
    },
    plan.offcuts.length > 0 && { term: 'Offcut', meaning: 'A leftover piece of sheet big enough to keep for another job.' },
    { term: 'Ø', meaning: 'Diameter. A Ø5 × 40 screw is 5 mm thick and 40 mm long.' },
    has(sku => sku === 'CASE-SCREW') && {
      term: 'Confirmat',
      meaning: 'A thick furniture screw that joins two boards at a right angle. It needs its own stepped drill bit, listed under Tools.'
    },
    has(sku => sku === 'PIN-5') && {
      term: 'Shelf pin',
      meaning: 'A small metal peg pushed into a 5 mm hole in the side of the case. Four of them carry one shelf.'
    },
    has(sku => sku === 'ANTI-TIP') && {
      term: 'Restraint angle',
      meaning: 'A small metal bracket that ties the top of the case to the wall, so it cannot tip over.'
    },
    has(sku => sku === profiles.hinge.sku) && {
      term: 'Hinge cup',
      meaning: 'The round part of a hidden hinge. It sits in a 35 mm hole drilled part-way into the back of the door.'
    },
    d.runs.length > 0 && { term: 'Run', meaning: 'One pair of sliding doors with its top and bottom tracks.' },
    { term: 'Sag', meaning: 'The dip a loaded shelf takes in the middle over the years. The strength check keeps it too small to notice.' }
  ]
  return words.filter((word): word is Word => !!word)
}

// ───────────────────────────── The pack ─────────────────────────────

export type Pack = ReturnType<typeof buildPack>
/** Everything around the cut list for one solved design. `load` is what the shelves are for, when the project says. */
export function buildPack(d: Design, cutting: Cutting, load?: ShelfLoad) {
  const plan = cutPlan(d)
  return {
    cutting,
    plan,
    spare: spare(d, plan),
    load: weigh(d),
    tools: toolList(d, cutting, plan),
    effort: effort(d, cutting, plan),
    skill: skill(d, cutting, plan),
    strength: shelfChecks(d, load),
    words: glossary(d, cutting, plan)
  }
}
