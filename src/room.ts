import { slopeReach, slopeSin, slopeCos, slopeSpan } from './ceiling'
import type { Box, Ceiling, Intent } from './model'

/**
 * The room the furniture stands in, measured along the wall behind it: how long and high the wall is,
 * whether a wall closes it at either end, where the furniture starts, and everything on or in front of
 * that wall. No two houses are alike, so every one of these is a thing with its own sizes.
 *
 * Room coordinates: `at` runs from the left end of the wall behind the furniture, `y` up from the floor and
 * `depth` out from the wall into the room. A thing on a side wall is measured out from the corner instead.
 * A roof window in a sloped ceiling is measured along the wall like one on the back wall, `y` is the height of
 * its bottom edge and `height` its length up the slope.
 */
export type WallSide = 'back' | 'left' | 'right' | 'slope'
export type ThingKind = 'column' | 'wall' | 'beam' | 'radiator' | 'socket' | 'switch' | 'water' | 'pipe' | 'vent' | 'meter' | 'window' | 'door'
export type Thing = {
  id: string
  kind: ThingKind
  on: WallSide
  at: number
  y: number
  width: number
  height: number
  depth: number
  /**
   * What the furniture does about it. True: it goes in front of or around it, and whatever needs reaching
   * stays reachable from inside. False: nothing is built in front of it.
   */
  cover: boolean
  /** A window or room door: how thick the wall (or roof) it is in is, and how far in from the room side its frame stands. */
  wall?: number
  set?: number
}
export type Site = {
  width: number
  /** Set once somebody has typed the length of the wall: from then on the furniture fits the wall, not the wall the furniture. */
  measured?: boolean
  height: number
  /** How far the room runs out from the wall, to check that doors can open and people can pass. */
  depth: number
  left: boolean
  right: boolean
  /** Where the furniture's left edge stands, from the left end of the wall. */
  x: number
  /** Skirting board along the foot of the walls; height 0 for none. `cut`: sawn away behind the furniture. */
  skirting: { height: number; depth: number; cut: boolean }
  things: Thing[]
  nextId: number
}

/** Things that are part of the building: the furniture stops at them or goes round them. */
export const SOLID: ThingKind[] = ['column', 'wall', 'beam']
export const isSolid = (t: Pick<Thing, 'kind'>) => SOLID.includes(t.kind)

export type KindInfo = {
  kind: ThingKind
  /** Its name in the palette and in a sentence. */
  name: string
  a: string
  the: string
  hint: string
  size: { width: number; height: number; depth: number; y: number }
  cover: boolean
  /** Whether it may be covered at all: a room door or a window may not. */
  mayCover: boolean
  /** Room to leave round it when it is kept clear, and round its opening when it is covered. */
  clear: number
  margin: number
  /** Room a hand or a plug needs in front of it. */
  use: number
  keep: string
  over: string
}

const info = (i: KindInfo) => i
export const KINDS: KindInfo[] = [
  info({
    kind: 'column',
    name: 'Column',
    a: 'a column',
    the: 'the column',
    hint: 'Pillar, chimney breast or boxed-in pipes',
    size: { width: 300, height: 0, depth: 200, y: 0 },
    cover: true,
    mayCover: true,
    clear: 0,
    margin: 10,
    use: 0,
    keep: 'Stop at it',
    over: 'Build around it'
  }),
  info({
    kind: 'wall',
    name: 'Wall',
    a: 'a wall',
    the: 'the wall end',
    hint: 'A wall that sticks out into the room',
    size: { width: 100, height: 0, depth: 900, y: 0 },
    cover: true,
    mayCover: true,
    clear: 0,
    margin: 10,
    use: 0,
    keep: 'Stop at it',
    over: 'Build on both sides'
  }),
  info({
    kind: 'radiator',
    name: 'Radiator',
    a: 'a radiator',
    the: 'the radiator',
    hint: 'Heater under a window or on a bare wall',
    size: { width: 800, height: 600, depth: 110, y: 120 },
    cover: false,
    mayCover: true,
    clear: 100,
    margin: 50,
    use: 50,
    keep: 'Leave it clear',
    over: 'Cover it, panel lifts out'
  }),
  info({
    kind: 'socket',
    name: 'Power outlet',
    a: 'a power outlet',
    the: 'the outlet',
    hint: 'Electric, aerial or network socket',
    size: { width: 80, height: 80, depth: 12, y: 300 },
    cover: true,
    mayCover: true,
    clear: 60,
    margin: 15,
    use: 60,
    keep: 'Leave it clear',
    over: 'Cover it, use it inside'
  }),
  info({
    kind: 'water',
    name: 'Water outlet',
    a: 'a water outlet',
    the: 'the water outlet',
    hint: 'Tap, shut-off valve or washer connection',
    size: { width: 120, height: 120, depth: 90, y: 500 },
    cover: true,
    mayCover: true,
    clear: 100,
    margin: 40,
    use: 130,
    keep: 'Leave it clear',
    over: 'Cover it, panel comes off'
  }),
  info({
    kind: 'switch',
    name: 'Light switch',
    a: 'a light switch',
    the: 'the switch',
    hint: 'Switch or thermostat',
    size: { width: 80, height: 80, depth: 12, y: 1060 },
    cover: false,
    mayCover: true,
    clear: 60,
    margin: 15,
    use: 40,
    keep: 'Leave it clear',
    over: 'Cover it, reach it inside'
  }),
  info({
    kind: 'pipe',
    name: 'Pipe',
    a: 'a pipe',
    the: 'the pipe',
    hint: 'Heating or waste pipe running up the wall',
    size: { width: 50, height: 0, depth: 70, y: 0 },
    cover: true,
    mayCover: true,
    clear: 30,
    margin: 15,
    use: 20,
    keep: 'Leave it clear',
    over: 'Hide it, board comes off'
  }),
  info({
    kind: 'vent',
    name: 'Air vent',
    a: 'an air vent',
    the: 'the vent',
    hint: 'Ventilation grille in the wall',
    size: { width: 200, height: 200, depth: 8, y: 2000 },
    cover: false,
    mayCover: true,
    clear: 80,
    margin: 20,
    use: 40,
    keep: 'Leave it clear',
    over: 'Cover it, let air through'
  }),
  info({
    kind: 'meter',
    name: 'Fuse box',
    a: 'a fuse box',
    the: 'the fuse box',
    hint: 'Fuse box, meter or heating manifold',
    size: { width: 350, height: 500, depth: 100, y: 1400 },
    cover: true,
    mayCover: true,
    clear: 100,
    margin: 20,
    use: 120,
    keep: 'Leave it clear',
    over: 'Cover it, panel comes off'
  }),
  info({
    kind: 'window',
    name: 'Window',
    a: 'a window',
    the: 'the window',
    hint: 'Nothing is built in front of it',
    size: { width: 1200, height: 1300, depth: 40, y: 900 },
    cover: false,
    mayCover: false,
    clear: 50,
    margin: 0,
    use: 0,
    keep: 'Leave it clear',
    over: ''
  }),
  info({
    kind: 'door',
    name: 'Room door',
    a: 'a room door',
    the: 'the room door',
    hint: 'Its swing is kept free',
    size: { width: 860, height: 2050, depth: 40, y: 0 },
    cover: false,
    mayCover: false,
    clear: 70,
    margin: 0,
    use: 0,
    keep: 'Leave it clear',
    over: ''
  }),
  info({
    kind: 'beam',
    name: 'Beam',
    a: 'a beam',
    the: 'the beam',
    hint: 'Beam or boxing under the ceiling',
    size: { width: 0, height: 250, depth: 300, y: 0 },
    cover: false,
    mayCover: false,
    clear: 10,
    margin: 10,
    use: 0,
    keep: 'Stay below it',
    over: ''
  })
]
export const kindInfo = (kind: ThingKind) => KINDS.find(k => k.kind === kind)!

/** Sizes a measured room can sensibly have, mm. */
export const SITE_LIMITS = { width: [300, 12000], height: [1200, 6000], depth: [600, 12000] } as const
/** The strip between a case and a wall: hides the gap a case needs to slide in, and is cut to the wall's line. */
export const STRIP = 20
/** A gap this narrow beside a wall gets a strip; a wider one is left open. */
export const STRIP_MAX = 60
/** Narrowest case worth making in a run. */
export const MIN_CASE = 300

/**
 * The room a project is shown in before anyone has measured it: a stretch of wall with the furniture in
 * the middle. Nothing in it limits the design. The first thing added to the room makes it the real one.
 */
export function defaultSite(i: Pick<Intent, 'form' | 'width' | 'height' | 'depth' | 'shelves' | 'space' | 'ceiling'>): Site {
  const wall = i.form === 'wall'
  const width = wall ? Math.max(i.width, ...i.shelves.map(s => s.width)) : i.width
  const height = wall ? Math.max(...i.shelves.map(s => s.y), 0) + 300 : i.height
  const side = Math.max(700, Math.round((width * 0.45) / 50) * 50)
  const ceiling = i.ceiling.slope === 'back' && i.ceiling.beyond === 'level' ? i.ceiling.height : 0
  return {
    width: Math.round(width + 2 * side),
    height: Math.max(ceiling || 2500, Math.ceil((height + 20) / 50) * 50),
    depth: Math.max(3000, Math.round(i.depth + 2000)),
    left: false,
    right: false,
    x: side,
    skirting: { height: 0, depth: 15, cut: false },
    things: [],
    nextId: 1
  }
}
export const siteOf = (i: Intent): Site => i.site ?? defaultSite(i)

/** A full-height thing reaches the ceiling whatever its height field says. */
export const thingHeight = (t: Thing, s: Site) => (t.height > 0 ? Math.min(t.height, Math.max(0, s.height - t.y)) : Math.max(0, s.height - t.y))

/** Things that sit in the thickness of their wall rather than on it. */
export const inWall = (t: Pick<Thing, 'kind'>) => t.kind === 'window' || t.kind === 'door'
/** Thickest wall or roof a window or door can be set in, mm. */
export const WALL_MAX = 1500
/**
 * How thick the wall round a window or door is, and how far in from the room side its frame (a door: its leaf)
 * stands. Until somebody types them: an outside wall with the window halfway in, an inside wall with the door
 * flush with the room, and a roof with the window near its outer face.
 */
export function reveal(t: Thing): { wall: number; set: number } {
  const frame = Math.max(1, t.depth)
  const wall = Math.max(frame, Math.min(WALL_MAX, t.wall ?? (t.kind === 'door' ? 120 : t.on === 'slope' ? 280 : 300)))
  const usual = t.kind === 'door' ? 0 : Math.round((wall - frame) * (t.on === 'slope' ? 0.7 : 0.5))
  return { wall, set: Math.max(0, Math.min(wall - frame, t.set ?? usual)) }
}

/** A roof window moved onto the sloped part of the ceiling and made to fit it; unchanged where there is no slope. */
export function onSlope(t: Thing, s: Site, c: Ceiling | undefined): Thing {
  const span = c && slopeSpan(c, s.height)
  if (!span || !c) return t
  const sin = slopeSin(c)
  const height = Math.round(Math.max(10, Math.min(t.height > 0 ? t.height : 1180, (span.high - span.low) / sin)))
  const y = Math.round(Math.max(span.low, Math.min(t.y, span.high - height * sin)))
  return { ...t, height, y }
}

/** A thing as a box in the room: x from the left end of the wall, y up, z out from the wall behind the furniture. */
export function thingBox(t: Thing, s: Site, c?: Ceiling): Box {
  if (t.on === 'slope') {
    // What a roof window takes up: its bottom edge nearer the wall, its top further out and higher.
    if (!c || !slopeSpan(c, s.height)) return { x: t.at, y: t.y, z: 0, w: t.width, h: 0, d: 0 }
    const r = onSlope(t, s, c)
    return { x: t.at, y: r.y, z: slopeReach(c, r.y), w: t.width, h: r.height * slopeSin(c), d: r.height * slopeCos(c) }
  }
  const h = thingHeight(t, s)
  if (t.on === 'back') return { x: t.at, y: t.y, z: 0, w: t.width, h, d: t.depth }
  return { x: t.on === 'left' ? 0 : s.width - t.depth, y: t.y, z: t.at, w: t.depth, h, d: t.width }
}

/** Keep a thing inside its wall, or a roof window inside the slope. */
export function settle(t: Thing, s: Site, c?: Ceiling): Thing {
  const long = t.on === 'back' || t.on === 'slope' ? s.width : s.depth
  const width = Math.max(10, Math.min(t.width, long))
  const height = t.height > 0 ? Math.min(Math.max(10, t.height), s.height) : t.height
  const depth = Math.max(1, Math.min(t.depth, s.depth))
  const wall = t.wall === undefined ? {} : { wall: Math.round(Math.max(depth, Math.min(WALL_MAX, t.wall))) }
  const set = t.set === undefined ? {} : { set: Math.round(Math.max(0, Math.min(t.set, (wall.wall ?? reveal({ ...t, depth }).wall) - depth))) }
  const out: Thing = {
    ...t,
    ...wall,
    ...set,
    width,
    height,
    depth,
    at: Math.round(Math.max(0, Math.min(t.at, long - width))),
    y: Math.round(Math.max(0, Math.min(t.y, s.height - (height > 0 ? height : 10))))
  }
  return t.on === 'slope' ? onSlope({ ...out, y: t.y, height: t.height }, s, c) : out
}

/** A new thing of a kind, placed where it does not land on another: in front of the furniture first, then along the wall. */
export function addThing(s: Site, kind: ThingKind, near: { x: number; width: number }): Site {
  const k = kindInfo(kind)
  const id = 'T' + s.nextId
  const beam = kind === 'beam'
  const width = beam ? s.width : Math.min(k.size.width, s.width)
  const y = beam ? s.height - k.size.height : Math.min(k.size.y, Math.max(0, s.height - Math.max(k.size.height, 10)))
  const taken = s.things.filter(t => t.on === 'back' && t.kind !== 'beam').map(t => [t.at, t.at + t.width, t.y, t.y + thingHeight(t, s)])
  const h = k.size.height || s.height
  const free = (at: number) =>
    at >= 0 && at + width <= s.width && taken.every(([a, b, lo, hi]) => at + width + 20 <= a || at >= b + 20 || y + h <= lo || y >= hi)
  // A wall, a door or whatever is kept clear starts beside the furniture, so adding it breaks nothing; the rest starts behind.
  const beside = kind === 'wall' || (!k.cover && !beam)
  const middle = near.x + near.width / 2 - width / 2
  const off = k.clear + 20
  const starts = beside ? [near.x + near.width + off, near.x - width - off, middle] : [near.x + near.width * 0.3 - width / 2, middle]
  const spots = [...starts, ...Array.from({ length: Math.max(0, Math.floor((s.width - width) / 50)) }, (_, n) => n * 50)].map(Math.round)
  const at = spots.find(free) ?? Math.max(0, Math.min(Math.round(middle), s.width - width))
  const thing = settle({ id, kind, on: 'back', at, y, width, height: k.size.height, depth: k.size.depth, cover: k.cover }, s)
  return { ...s, things: [...s.things, thing], nextId: s.nextId + 1 }
}

export type Space = { x: number; width: number; from: string; to: string }
/**
 * The clear stretches of wall the furniture could fill: between the side walls, the columns and walls that
 * stick out, and everything that is kept clear at a height the furniture reaches.
 */
export function spaces(s: Site, height: number): Space[] {
  const stops = s.things
    .filter(t => t.on === 'back' && t.kind !== 'beam' && t.y < height && !(t.cover && !isSolid(t)))
    .map(t => {
      const clear = isSolid(t) ? 0 : kindInfo(t.kind).clear
      return { a: Math.max(0, t.at - clear), b: Math.min(s.width, t.at + t.width + clear), name: kindInfo(t.kind).the }
    })
    .sort((p, q) => p.a - q.a)
  const out: Space[] = []
  let x = 0
  let from = s.left ? 'the left wall' : 'the left end'
  const close = (to: number, name: string) => {
    if (to - x >= MIN_CASE) out.push({ x: Math.round(x), width: Math.round(to - x), from, to: name })
  }
  for (const stop of stops) {
    close(stop.a, stop.name)
    if (stop.b > x) {
      x = stop.b
      from = stop.name
    }
  }
  close(s.width, s.right ? 'the right wall' : 'the right end')
  // The whole wall is worth offering too when everything in the way can be built around or covered.
  if (out.length > 1 && stops.every(stop => s.things.some(t => t.at <= stop.b && t.at + t.width >= stop.a && t.cover)))
    out.push({ x: 0, width: s.width, from: s.left ? 'the left wall' : 'the left end', to: s.right ? 'the right wall' : 'the right end' })
  return out
}
