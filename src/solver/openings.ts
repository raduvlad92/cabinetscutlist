import { fmt, round, type Box, type Part } from '../model'
import { kindInfo } from '../room'
import type { Build } from './context'
import type { Behind } from './plan'
import { box, EPS, overlap } from './shared'

/** What two boxes share, or null when they are apart. */
const shared = (a: Box, b: Box): Box | null => {
  const w = overlap(a.x, a.x + a.w, b.x, b.x + b.w)
  const h = overlap(a.y, a.y + a.h, b.y, b.y + b.h)
  const d = overlap(a.z, a.z + a.d, b.z, b.z + b.d)
  return w > EPS && h > EPS && d > EPS ? box(Math.max(a.x, b.x), Math.max(a.y, b.y), Math.max(a.z, b.z), w, h, d) : null
}
/** A cut that leaves a strip this narrow beside it is taken to the edge: the strip would break off. */
const SLIVER = 30
/** Thickness, air gap and height margin of the panel that lifts out in front of a radiator. */
export const SCREEN = { air: 50, over: 150 }

/** The volume a radiator takes up behind its lift-out panel, from the case floor to a hand over its top. */
export const screened = (b: Behind, floor: number, t: number): Box => {
  const z = round(b.body.z - SCREEN.air - t)
  return { x: b.body.x - 50, y: floor, z, w: b.body.w + 100, h: round(b.body.y + b.body.h + SCREEN.over - floor), d: round(b.body.z + b.body.d - z) }
}
const isScreened = (b: Behind) => b.thing.kind === 'radiator' && b.side === 'back'

/**
 * How deep a bay is from `y0` to `y1`, measured from the case front, with what is on the wall behind it. A
 * radiator, or anything that fills most of the bay, makes the whole shelf shallower; smaller things are cut round.
 */
export function clearDepth(build: Build, bay: { x: number; width: number }, y0: number, y1: number): number {
  let z = Infinity
  for (const b of build.place.behind) {
    if (b.side !== 'back') continue
    const zone = isScreened(b) ? screened(b, build.floor, build.t) : b.keep
    if (overlap(zone.y, zone.y + zone.h, y0, y1) <= EPS) continue
    const wide = overlap(zone.x, zone.x + zone.w, bay.x, bay.x + bay.width)
    if (isScreened(b) ? wide > EPS : wide >= bay.width * 0.6) z = Math.min(z, zone.z)
  }
  return z
}
/** The top of whatever makes the lower part of a bay shallow, such as a radiator behind its panel; the floor of the case when nothing does. */
export function ledge(build: Build, bay: { x: number; width: number }): number {
  let top = build.floor
  for (const b of build.place.behind) {
    if (b.side !== 'back') continue
    const zone = isScreened(b) ? screened(b, build.floor, build.t) : b.keep
    const wide = overlap(zone.x, zone.x + zone.w, bay.x, bay.x + bay.width)
    if (zone.y < build.floor + 500 && (isScreened(b) ? wide > EPS : wide >= bay.width * 0.6)) top = Math.max(top, round(zone.y + zone.h))
  }
  return top
}
/** The rear edge left to rest a shelf on at one end of it, where something on the wall takes the corner. */
export function clearCorner(build: Build, x0: number, x1: number, y0: number, y1: number, rear: number): number {
  let z = rear
  for (const b of build.place.behind) {
    if (isScreened(b) || overlap(b.keep.y, b.keep.y + b.keep.h, y0 - 25, y1) <= EPS || overlap(b.keep.x, b.keep.x + b.keep.w, x0, x1) <= EPS) continue
    if (b.keep.z < z && b.keep.z + b.keep.d > z - EPS) z = b.keep.z
  }
  return z
}

/**
 * Saw the boards round everything the case covers: a hole in the back where a hand or a plug has to reach the
 * wall, a notch in the back edge of any shelf, side or divider in the way, and a panel that lifts out in front of a
 * radiator. Each cut is written on its board with where to start measuring.
 */
export function openings(build: Build): void {
  const { i, d, t, m, floor, cover, bodyD, place, add, hw, many, issue, suggest, up, D } = build
  const radiators: string[] = []
  for (const b of place.behind) {
    const k = kindInfo(b.thing.kind)
    const screen = isScreened(b)
    const hole: Box = {
      x: b.body.x - k.margin,
      y: b.body.y - k.margin,
      z: b.side === 'back' ? bodyD - 1 : b.body.z - k.margin,
      w: b.body.w + 2 * k.margin,
      h: b.body.h + 2 * k.margin,
      d: b.side === 'back' ? m.back + 2 : b.body.d + 2 * k.margin
    }
    let deepest = 0
    for (const part of [...d.parts]) {
      if (part.existing || part.role === 'Door' || part.role === 'Access panel') continue
      const back = part.role === 'Back'
      const plate = b.side !== 'back' && part.role === 'Side'
      // Behind a radiator panel only the uprights and rails meet the radiator; the shelves already stop in front of it.
      const low = part.role === 'Base' || part.role === 'Plinth'
      const zone = back || plate ? hole : low ? b.body : screen ? { ...b.keep, z: b.body.z - SCREEN.air, d: b.body.d + SCREEN.air } : b.keep
      const cut = shared(part.box, zone)
      if (!cut || (!back && !plate && b.side !== 'back' && part.role !== 'Shelf')) continue
      const snapped = snap(part, cut, back || plate)
      ;(part.cutouts ??= []).push(snapped)
      part.cut = [part.cut, describe(part, snapped, k.the, back || plate)].filter(Boolean).join(' ')
      if (!back && !plate) deepest = Math.max(deepest, snapped.d / part.box.d)
      if (!back && !plate && snapped.d > part.box.d * 0.55) {
        issue(part.id, round(snapped.d), round(part.box.d * 0.55), 'Cutting round ' + k.the + ' would take too much of this board.', 'depth')
        suggest({ depth: up(D + (snapped.d - part.box.d * 0.55) / 0.55 + 1) }, 'depth')
        if (i.site) suggest({ site: { ...i.site, things: i.site.things.map(x => (x.id === b.thing.id ? { ...x, cover: false } : x)) } })
      }
    }
    if (b.thing.kind === 'vent')
      hw(
        b.thing.id + '-GRILLE',
        'VENT-GRILLE',
        d.parts
          .filter(p => p.role === 'Back' && p.cutouts)
          .map(p => p.id)
          .slice(0, 1)
      )
    if (screen) radiators.push(b.thing.id)
  }
  // One lift-out panel in every bay a radiator reaches into, held by magnets, with a grille low and high for the air.
  let n = 0
  for (const bay of d.bays) {
    const zones = place.behind
      .filter(isScreened)
      .map(b => screened(b, floor, t))
      .filter(z => overlap(z.x, z.x + z.w, bay.x, bay.x + bay.width) > EPS)
    if (!zones.length) continue
    const z = Math.min(...zones.map(q => q.z))
    const top = Math.max(...zones.map(q => q.y + q.h))
    const height = round(Math.min(top, cover.under(Math.min(bodyD, z + t))) - floor - 2)
    const width = round(bay.width - 4)
    const front = bay.shelfDepth ? bodyD - bay.shelfDepth : 0
    if (z - front < 60) {
      issue(
        'Radiator panel',
        round(z - front),
        60,
        'The radiator leaves no room in front of it inside the case. Keep it clear or make the case deeper.',
        'depth'
      )
      suggest({ depth: up(D + 60 - (z - front)) }, 'depth')
      if (i.site) suggest({ site: { ...i.site, things: i.site.things.map(x => (radiators.includes(x.id) ? { ...x, cover: false } : x)) } })
      continue
    }
    if (height <= 50 || width <= 50) continue
    const id = 'AP' + ++n
    add(id, 'Access panel', 'Lift-out panel', box(bay.x + 2, floor, z, width, height, t), height, width, {
      bay: bay.id,
      grain: m.grain ? 'Along height' : 'Either',
      edges: 'Sand exposed edges',
      cut: 'Two openings for the grilles, 400 × 60 mm: centred 60 mm up from the bottom and 60 mm down from the top.',
      drilling: 'Inside face: a magnet plate 40 mm from each corner.'
    })
    many(id + '-MAG', 'MAGNET', [id], 4)
    many(id + '-GRILLE', 'VENT-GRILLE', [id], 2)
  }
}

/** A cut widened to the panel's edge where only a sliver would be left. */
function snap(part: Part, cut: Box, hole: boolean): Box {
  const b = part.box
  const out = { ...cut }
  const axis = (at: 'x' | 'y' | 'z', size: 'w' | 'h' | 'd') => {
    if (out[at] - b[at] < SLIVER) {
      out[size] += out[at] - b[at]
      out[at] = b[at]
    }
    const rest = b[at] + b[size] - (out[at] + out[size])
    if (rest < SLIVER) out[size] += rest
  }
  const thin = b.w <= b.h && b.w <= b.d ? 'x' : b.h <= b.w && b.h <= b.d ? 'y' : 'z'
  if (thin !== 'x') axis('x', 'w')
  if (thin !== 'y') axis('y', 'h')
  // A notch always runs out through the back edge; only a hole in a side may sit in from it.
  if (thin !== 'z' && hole) axis('z', 'd')
  return box(out.x, out.y, out.z, out.w, out.h, out.d)
}

/** The cut in words, measured the way it is marked out on the board. */
function describe(part: Part, c: Box, what: string, hole: boolean): string {
  const b = part.box
  const mm = (v: number) => fmt(Math.round(v))
  const left = mm(c.x - b.x)
  const up = mm(c.y - b.y)
  if (part.role === 'Back')
    return (
      'Opening for ' +
      what +
      ': ' +
      mm(c.w) +
      ' × ' +
      mm(c.h) +
      ' mm, ' +
      left +
      ' mm from the left edge and ' +
      up +
      ' mm up from the bottom, seen from the front.'
    )
  if (part.role === 'Side' && hole)
    return (
      'Opening for ' +
      what +
      ': ' +
      mm(c.d) +
      ' wide × ' +
      mm(c.h) +
      ' mm tall, ' +
      mm(c.z - b.z) +
      ' mm from the front edge and ' +
      up +
      ' mm up from the bottom.'
    )
  if (part.role === 'Side' || part.role === 'Divider')
    return 'Notch in the back edge for ' + what + ': ' + mm(c.d) + ' deep × ' + mm(c.h) + ' mm tall, from ' + up + ' mm up.'
  if (part.role === 'Brace rail' || part.role === 'Plinth')
    return 'Cut away for ' + what + ': ' + mm(c.w) + ' × ' + mm(c.h) + ' mm, from ' + left + ' mm from the left end and ' + up + ' mm up.'
  return 'Notch in the back edge for ' + what + ': ' + mm(c.w) + ' wide × ' + mm(c.d) + ' mm deep, from ' + left + ' mm from the left end.'
}
