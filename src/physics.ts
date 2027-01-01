import { partMass, SAG, type ShelfLoad, stockFor } from './buildpack'
import { profiles } from './catalogue'
import { fmt, lift, round, type Design } from './model'

/**
 * How the furniture behaves once it stands there and is in use: what it weighs, how far each shelf and rail
 * bends under what lies on it, what it takes to pull it over, and the motion of the parts that move. The
 * sizes are the design's own; the numbers for stock and steel are ordinary book values. All of it is a check
 * for planning, not a structural proof.
 */
const G = 9.81

/** How full it is: nothing in it, everyday use, or every shelf and rail packed from end to end. */
export type Fill = 'empty' | 'normal' | 'packed'
export const FILLS: { id: Fill; label: string; share: number }[] = [
  { id: 'empty', label: 'Empty', share: 0 },
  { id: 'normal', label: 'Everyday', share: 0.6 },
  { id: 'packed', label: 'Packed full', share: 1 }
]
const shareOf = (fill: Fill) => FILLS.find(f => f.id === fill)!.share
/** Clothes packed shoulder to shoulder on a rail, kg per metre. */
export const HANGING = 20
/** What a row weighs when nobody has said what the shelves are for, kg per metre: the same row of books the build pack checks. */
const ROW: ShelfLoad = { many: 'books', kg: 30 }

// ───────────────────────────── Bending ─────────────────────────────

/** An oval steel rail 30 × 15 mm with a 1.2 mm wall: stiffness (MPa) and second moment of area about its flat axis (mm⁴). */
const RAIL = { E: 210000, I: (Math.PI / 4) * (15 ** 3 * 7.5 - 13.8 ** 3 * 6.3), limit: 300 }
/** Mid-span sag of a beam resting on both ends with an even load, mm: `kg` in all over a span of `mm`. */
export const sagOf = (kg: number, span: number, E: number, I: number) => (5 * kg * G * span ** 3) / (384 * E * I)
/** The sag curve along a span, 0 at both supports and 1 in the middle, for `u` from 0 to 1. */
export const curve = (u: number) => (u <= 0 || u >= 1 ? 0 : (16 / 5) * (u - 2 * u ** 3 + u ** 4))

export type Bend = {
  id: string
  kind: 'shelf' | 'rail'
  /** Where it rests: the spans between supports, from the left end, mm. */
  spans: [number, number][]
  x: number
  y: number
  /** Load on it and its greatest sag under that load after years of use. */
  kg: number
  sag: number
  /** The sag that starts to show, and how much of it is used: over 1 it bends too far. */
  limit: number
  share: number
}

/** How far every shelf and rail bends at this fill. */
export function bends(d: Design, fill: Fill, load: ShelfLoad = ROW): Bend[] {
  const m = d.intent.material
  const stock = stockFor(m.name)
  const full = shareOf(fill)
  const out: Bend[] = []
  for (const p of d.parts) {
    if (p.role !== 'Shelf') continue
    const own = partMass(p, m.density)
    const kg = round((load.kg * p.a * full) / 1000)
    const brackets = d.hardware.filter(h => h.box && h.partIds.includes(p.id) && profiles.brackets.some(b => b.sku === h.sku))
    const posts = brackets.map(h => h.box!.x + h.box!.w / 2 - p.box.x).sort((a, b) => a - b)
    const spans: [number, number][] = posts.length > 1 ? posts.slice(1).map((x, n) => [posts[n], x]) : [[0, p.box.w]]
    const longest = Math.max(...spans.map(([a, b]) => b - a))
    const I = (p.b * p.t ** 3) / 12
    const sag = sagOf(((kg + own) * longest) / Math.max(1, p.a), longest, stock.E, I) * (1 + stock.creep)
    const limit = longest / SAG
    out.push({ id: p.id, kind: 'shelf', spans, x: p.box.x, y: p.box.y + p.t, kg, sag: round(sag), limit: round(limit), share: round(sag / limit) })
  }
  for (const bay of d.bays)
    (bay.rails ?? []).forEach((rail, n) => {
      const kg = round((HANGING * bay.width * full) / 1000)
      const sag = sagOf(kg, bay.width, RAIL.E, RAIL.I)
      const limit = bay.width / RAIL.limit
      out.push({
        id: 'rail-' + bay.id + '-' + n,
        kind: 'rail',
        spans: [[0, bay.width]],
        x: bay.x,
        y: rail.y,
        kg,
        sag: round(sag),
        limit: round(limit),
        share: round(sag / limit)
      })
    })
  return out
}

// ───────────────────────────── Weight and tipping ─────────────────────────────

/** A child hanging on an open door or climbing the shelves: the 60 lb test weight of the US dresser standard. */
export const CHILD = 27
export type Balance = {
  /** Boards, and boards with what is in it, kg. */
  own: number
  total: number
  /** Middle of the weight: up from the floor and back from the front edge it would tip over. */
  height: number
  back: number
  /** That front edge, from the front of the furniture. */
  foot: number
  /** The pull at `at` mm up that starts to tip it with every door open and no fixing, kg. */
  pull: number
  at: number
  /** Whether a child's weight on an open door or the front of a shelf tips it over when it is not fixed. */
  child: boolean
  /** How far it leans before it falls by itself, in degrees. */
  edge: number
  /** Resistance to being swung about that front edge, kg·m². */
  inertia: number
}

/** Where the weight sits and what it takes to pull the whole thing over its front edge, standing free on the floor. */
export function balance(d: Design, fill: Fill, load: ShelfLoad = ROW): Balance | null {
  if (d.intent.form !== 'case' || !d.parts.length) return null
  const density = d.intent.material.density
  const full = shareOf(fill)
  type Mass = { kg: number; y: number; z: number; h: number; d: number }
  const masses: Mass[] = []
  let own = 0
  for (const p of d.parts) {
    const kg = partMass(p, density)
    own += kg
    const door = d.doors.find(x => x.id === p.id)
    const b = p.box
    // An open door carries its weight out in front of the case.
    const z = door?.hand ? b.z - b.w / 2 : b.z + b.d / 2
    masses.push({ kg, y: b.y + b.h / 2, z, h: b.h, d: door?.hand ? b.w : b.d })
  }
  for (const b of bends(d, fill, load)) {
    if (!b.kg) continue
    const depth = d.parts.find(p => p.id === b.id)?.box
    masses.push({ kg: b.kg, y: b.y + (b.kind === 'rail' ? -400 : 120), z: depth ? depth.z + depth.d / 2 : d.depth / 2, h: 200, d: 200 })
  }
  // The floor of each bay is a level too.
  for (const bay of d.bays) {
    const kg = bay.rails?.length ? 4 * full : (load.kg * bay.width * full) / 1000
    masses.push({ kg, y: lift(d.intent) + 120, z: d.depth / 2, h: 200, d: 200 })
  }
  const total = masses.reduce((sum, m) => sum + m.kg, 0)
  // It tips over the front of what stands on the floor: the plinth, the legs or the sides.
  const plinth = d.parts.filter(p => p.role === 'Plinth').map(p => p.box.z)
  const sides = d.parts.filter(p => p.role === 'Side').map(p => p.box.z)
  const foot = plinth.length ? Math.min(...plinth) : sides.length ? Math.min(...sides) : 0
  const height = masses.reduce((sum, m) => sum + m.kg * m.y, 0) / total
  const back = masses.reduce((sum, m) => sum + m.kg * (m.z - foot), 0) / total
  const at = Math.min(d.height, 1500)
  const reach = Math.max(300, ...d.doors.filter(x => x.hand).map(x => (d.parts.find(p => p.id === x.id)?.box.w ?? 0) * 0.9 + foot))
  const inertia = masses.reduce((sum, m) => sum + m.kg * ((m.y ** 2 + (m.z - foot) ** 2 + (m.h ** 2 + m.d ** 2) / 12) / 1e6), 0)
  return {
    own: Math.round(own),
    total: Math.round(total),
    height: Math.round(height),
    back: Math.round(back),
    foot: round(foot),
    pull: Math.max(0, Math.round((total * back) / at)),
    at: Math.round(at),
    child: CHILD * reach > total * back,
    edge: Math.max(0, Math.round((Math.atan2(back, height) * 1800) / Math.PI) / 10),
    inertia: round(inertia)
  }
}

export type Verdict = { ok: boolean; title: string; text: string }
/** The physics in sentences, worst first: what bends too far, and whether it stands. */
export function verdicts(d: Design, fill: Fill, load: ShelfLoad = ROW): Verdict[] {
  const all = bends(d, fill, load)
  const out: Verdict[] = []
  const shelves = all.filter(b => b.kind === 'shelf')
  const rails = all.filter(b => b.kind === 'rail')
  const worst = [...shelves].sort((a, b) => b.share - a.share)[0]
  const one = (n: number) => fmt(Math.round(n * 10) / 10)
  if (worst) {
    const weak = shelves.filter(b => b.share > 1).length
    out.push({
      ok: !weak,
      title: weak ? weak + (weak === 1 ? ' shelf bends' : ' shelves bend') + ' too far' : 'The shelves hold',
      text:
        (worst.kg ? 'The hardest-working one carries ' + one(worst.kg) + ' kg and bends ' : 'With nothing on it, the longest one bends ') +
        one(worst.sag) +
        ' mm over the years. It starts to show at ' +
        one(worst.limit) +
        ' mm.' +
        (weak ? ' Add a bay or use thicker boards.' : '')
    })
  }
  const rail = [...rails].sort((a, b) => b.share - a.share)[0]
  if (rail?.kg)
    out.push({
      ok: rail.share <= 1,
      title: rail.share <= 1 ? 'The rails hold' : 'A rail bends too far',
      text:
        'A rail with ' +
        one(rail.kg) +
        ' kg of clothes on it bends ' +
        one(rail.sag) +
        ' mm.' +
        (rail.share <= 1 ? '' : ' Make the bay narrower, or hold the rail up in the middle.')
    })
  const b = balance(d, fill, load)
  if (b)
    out.push({
      ok: b.pull >= 40 && !b.child,
      title: b.pull >= 40 && !b.child ? 'It stands firmly' : 'Fix it to the wall',
      text:
        'It weighs ' +
        b.total +
        ' kg with everything in it. Standing loose' +
        (d.doors.some(x => x.hand) ? ' with its doors open' : '') +
        ', a pull of ' +
        b.pull +
        ' kg at ' +
        fmt(b.at) +
        ' mm up tips it over' +
        (b.child ? ', and so does a child ' + (d.doors.some(x => x.hand) ? 'hanging on a door' : 'climbing the shelves') : '') +
        '. The plan fixes it to the wall with steel angles, which stops that.'
    })
  return out
}

// ───────────────────────────── Motion ─────────────────────────────

/** A door leaf on its hinges: an angle, a speed, how far it can go and where it is being sent. */
export type Swing = { angle: number; speed: number; limit: number; target: number | null }
/**
 * One step of a leaf that has weight: a hand pushes it toward its target, hinges rub, it stops dead against
 * whatever limits it with a small bounce, and a soft closer catches it for the last few degrees.
 */
export function swingStep(s: Swing, dt: number): Swing {
  let { angle, speed } = s
  const soft = s.target === 0 && angle < 0.3 ? 6 : 0
  const push = s.target === null ? 0 : (s.target - angle) * 26
  speed += (push - speed * (s.target === null ? 1.6 : 6.4 + soft)) * dt
  angle += speed * dt
  if (angle > s.limit) {
    angle = s.limit
    speed = Math.abs(speed) < 0.15 ? 0 : -speed * 0.28
  } else if (angle < 0) {
    angle = 0
    speed = Math.abs(speed) < 0.15 ? 0 : -speed * 0.12
  }
  return { ...s, angle, speed }
}
export const swingRests = (s: Swing) => Math.abs(s.speed) < 0.004 && (s.target === null || Math.abs(Math.min(s.target, s.limit) - s.angle) < 0.002)

/** Something hanging from a rail: how far it has swung out of plumb and how fast, radians. */
export type Pendulum = { angle: number; speed: number; length: number }
/** One step of a pendulum `length` mm long, pushed sideways by `air` (radians per second squared), losing a little of its swing to the cloth. */
export function pendulumStep(p: Pendulum, air: number, dt: number): Pendulum {
  const speed = (p.speed + (-(G * 1000) / Math.max(100, p.length)) * Math.sin(p.angle) * dt + air * dt) * Math.exp(-2.3 * dt)
  const angle = Math.max(-0.5, Math.min(0.5, p.angle + speed * dt))
  return { ...p, angle, speed }
}
/** The same pendulum with something `front` mm before it and `back` mm behind it: it bumps into them and loses most of its swing. */
export function penned(p: Pendulum, front: number, back: number): Pendulum {
  const [least, most] = [-front / Math.max(100, p.length), back / Math.max(100, p.length)]
  if (p.angle >= least && p.angle <= most) return p
  return { ...p, angle: Math.min(most, Math.max(least, p.angle)), speed: -p.speed * 0.25 }
}
export const pendulumRests = (p: Pendulum) => Math.abs(p.angle) < 0.004 && Math.abs(p.speed) < 0.02

/** Something dropped onto a shelf: how high it is above its place and how fast it falls, mm. */
export type Drop = { above: number; speed: number; wait: number }
export function dropStep(d: Drop, dt: number): Drop {
  if (d.wait > 0) return { ...d, wait: d.wait - dt }
  let speed = d.speed - G * 1000 * dt
  let above = d.above + speed * dt
  if (above <= 0) {
    above = 0
    speed = speed < -260 ? -speed * 0.18 : 0
  }
  return { above, speed, wait: 0 }
}
export const dropRests = (d: Drop) => d.wait <= 0 && d.above === 0 && d.speed === 0

/** The whole piece leaning over its front edge: 0 stands, a right angle is on its face. */
export type Lean = { angle: number; speed: number }
/** One step of the furniture as a heavy body on its front edge, pulled forward with `pull` kg at the height it was worked out for. */
export function leanStep(l: Lean, b: Balance, pull: number, dt: number): Lean {
  const arm = Math.hypot(b.back, b.height) / 1000
  const edge = Math.atan2(b.back, b.height)
  const torque = pull * G * (b.at / 1000) * Math.cos(l.angle) - b.total * G * arm * Math.sin(edge - l.angle)
  let speed = l.speed + (torque / Math.max(0.1, b.inertia)) * dt
  let angle = l.angle + speed * dt
  if (angle <= 0) {
    angle = 0
    speed = speed < -0.12 ? -speed * 0.2 : 0
  }
  return { angle: Math.min(Math.PI / 2, angle), speed: angle >= Math.PI / 2 ? 0 : speed }
}
