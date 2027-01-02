import { ceilingAt } from '../ceiling'
import { profiles, type Profiles } from '../catalogue'
import { lift as liftOf, round, type Box, type Ceiling, type Intent, type Setting } from '../model'
import { isSolid, kindInfo, MIN_CASE, STRIP, STRIP_MAX, thingBox, type Site, type Thing } from '../room'
import { autoBays } from './bays'
import { EPS } from './shared'

/** A plinth stops at least this far short of the case back, so a wall that is not flat at the floor does not push the case out. */
export const BACK_CLEAR = 13
/** Widest single case: what one sheet gives, and for a tall case what two people can still lift and stand up. */
const WIDEST = { low: 2400, tall: 1250, from: 1800 }
/** A case in front of a column is worth making from this depth. */
const SHALLOWEST = 220

/** Something on a wall that one case covers, in that case's own coordinates. */
export type Behind = {
  thing: Thing
  /** The thing itself. */
  body: Box
  /** The thing with the room round it and in front of it that nothing may take up. */
  keep: Box
  side: 'back' | 'left' | 'right'
}
/** What one case needs to know about the room it stands in. */
export type Place = { behind: Behind[]; backClear: number }
export type Piece =
  | { kind: 'case'; x: number; width: number; depth: number; off: number }
  /** A board between two cases, or a case and a wall, hiding what is behind it. */
  | { kind: 'cover'; x: number; width: number; thing: Thing }
  | { kind: 'strip'; x: number; width: number; to: string; side: 'left' | 'right' }
  | { kind: 'gap'; x: number; width: number; thing?: Thing }
export type RunPlan = { pieces: Piece[]; setting: Setting; standoff: number; backClear: number; lost: { width: number; thing?: Thing }[] }

/** How far the furniture stands off the wall for the skirting board: nothing when it is sawn away or the case stands above it. */
export function standoff(i: Intent, s: Site): { off: number; backClear: number } {
  const { height, depth, cut } = s.skirting
  if (height <= 0 || depth <= 0 || cut) return { off: 0, backClear: BACK_CLEAR }
  // A case on a plinth or legs taller than the skirting passes over it; only the plinth's back rail has to stand clear.
  if (i.base.kind !== 'floor' && liftOf(i) >= height) return { off: 0, backClear: Math.max(BACK_CLEAR, depth + 3) }
  return { off: depth, backClear: BACK_CLEAR }
}

/** Whether a full-height thing has to be dealt with by the run of cases rather than by a cut-out in one of them. */
const tallThing = (t: Thing, b: Box, H: number) => isSolid(t) || (b.y <= 60 && b.y + b.h >= H - 60)

/**
 * The run of cases that fills the width asked for, from left to right. Cases stop at walls and at whatever is
 * kept clear, pass in front of a column with a shallower case when there is depth for one, and otherwise stand
 * on both sides of it with a board across. A stretch too wide for one case is made as several side by side.
 */
export function planRun(i: Intent, H: number): RunPlan {
  const s = i.site!
  const W = i.width
  const { off, backClear } = standoff(i, s)
  const back = round(i.depth + off)
  // Room to design coordinates: x from the furniture's left edge, z from its front toward the wall.
  const local = (b: Box): Box => ({ x: round(b.x - s.x), y: b.y, z: round(back - b.z - b.d), w: b.w, h: b.h, d: b.d })
  const setting: Setting = {
    left: round(-s.x),
    right: round(s.width - s.x),
    walls: { left: s.left, right: s.right },
    back,
    height: s.height,
    depth: s.depth,
    met: s.things.map(thing => ({ thing, box: local(thingBox(thing, s, i.ceiling)), state: 'away' as const, note: '' }))
  }
  type Block = { a: number; b: number; piece: 'gap' | 'cover' | 'shallow'; thing: Thing; depth: number }
  const blocks: Block[] = []
  for (const { thing, box } of setting.met) {
    const k = kindInfo(thing.kind)
    const low = box.y - k.clear
    if (thing.kind === 'beam' || thing.on !== 'back' || low >= H - EPS || box.y + box.h <= liftOf(i) - EPS) continue
    if (isSolid(thing)) {
      // Kept clear, a column is a limit: the run is checked against it, not split around it.
      if (!thing.cover) continue
      const a = box.x - k.margin
      const b = box.x + box.w + k.margin
      const depth = Math.floor(box.z - k.margin)
      blocks.push({ a, b, piece: depth >= SHALLOWEST ? 'shallow' : 'cover', thing, depth })
    } else if (!thing.cover || !k.mayCover) blocks.push({ a: box.x - k.clear, b: box.x + box.w + k.clear, piece: 'gap', thing, depth: 0 })
    else if (tallThing(thing, box, H)) blocks.push({ a: box.x - k.margin, b: box.x + box.w + k.margin, piece: 'cover', thing, depth: 0 })
  }
  // The ends: a strip against a wall the furniture stands at, and room for what a side wall has to keep clear.
  let from = 0
  let to = W
  const pieces: Piece[] = []
  const lost: RunPlan['lost'] = []
  const ends: Piece[] = []
  for (const side of ['left', 'right'] as const) {
    const wall = side === 'left' ? (s.left ? setting.left : -Infinity) : s.right ? setting.right : Infinity
    const gap = side === 'left' ? -wall : wall - W
    const stop = setting.met
      .filter(m => isSolid(m.thing) && !m.thing.cover && m.thing.kind !== 'beam' && m.thing.on === 'back')
      .map(m => (side === 'left' ? -(m.box.x + m.box.w) : m.box.x - W))
      .filter(g => g >= -EPS && g <= STRIP_MAX)
    const nearest = Math.min(gap >= -EPS ? gap : Infinity, ...stop)
    // Whatever sticks out of the side wall beside the case and is kept clear needs the case to stand away from it.
    const keep = Math.max(
      0,
      ...setting.met
        .filter(m => m.thing.on === side && (!m.thing.cover || !kindInfo(m.thing.kind).mayCover) && m.box.z + m.box.d > 0 && m.box.y < H)
        .map(m => m.box.w + kindInfo(m.thing.kind).clear - Math.max(0, gap))
    )
    const need = keep > 0 && gap < STRIP_MAX + 400 ? Math.max(keep, 0) : nearest <= STRIP_MAX ? Math.max(0, STRIP - nearest) : 0
    const thing = keep > 0 ? setting.met.find(m => m.thing.on === side && !m.thing.cover)?.thing : undefined
    if (side === 'left') from = round(need)
    else to = round(W - need)
    if (keep > 0 && need > 0) ends.push({ kind: 'gap', x: side === 'left' ? 0 : to, width: round(need), thing })
    else if (nearest <= STRIP_MAX) {
      const width = round(Math.max(nearest, 0) + need)
      if (width > 0)
        ends.push({
          kind: 'strip',
          side,
          x: side === 'left' ? round(from - width) : to,
          width,
          to: stop.length && Math.min(...stop) < gap ? 'the column' : 'the ' + side + ' wall'
        })
    }
  }
  // What a case covers and cuts round: a joint between two cases is moved off it, so one case takes it whole.
  const avoid = setting.met
    .filter(m => m.thing.on === 'back' && m.thing.cover && !isSolid(m.thing) && kindInfo(m.thing.kind).mayCover && !tallThing(m.thing, m.box, H) && m.box.y < H)
    .map(m => {
      const side = kindInfo(m.thing.kind).margin + i.material.thickness + 12
      return [m.box.x - side, m.box.x + m.box.w + side] as const
    })
  const strip = (side: 'left' | 'right') => ends.find((e): e is Extract<Piece, { kind: 'strip' }> => e.kind === 'strip' && e.side === side)
  const fill = (x0: number, x1: number, depth: number, offset: number) => {
    const width = x1 - x0
    if (width < MIN_CASE - EPS) {
      if (width > EPS) {
        lost.push({ width: round(width) })
        pieces.push({ kind: 'gap', x: round(x0), width: round(width) })
      }
      return
    }
    const widest = H > WIDEST.from ? WIDEST.tall : WIDEST.low
    const count = Math.max(1, Math.ceil((width - EPS) / widest))
    // An even number of millimetres gives a pair of doors that measures whole ones; an odd one goes to a wall strip.
    let [a, b] = [x0, x1]
    const odd = round(width % 2)
    if (odd > EPS) {
      const left = x0 === from ? strip('left') : undefined
      const right = x1 === to ? strip('right') : undefined
      if (left) {
        left.width = round(left.width + odd)
        a = round(a + odd)
      } else if (right) {
        right.width = round(right.width + odd)
        b = round(b - odd)
        right.x = b
      }
    }
    const joints: number[] = []
    for (let n = 0; n < count - 1; n++) joints.push(joint(joints.at(-1) ?? a, count - n))
    /** The next joint: an even share of what is left, moved off anything it would land on. */
    function joint(start: number, left: number) {
      const even = start + 2 * Math.round((b - start) / left / 2)
      const hit = avoid.find(([lo, hi]) => even > lo && even < hi)
      if (!hit) return even
      const moves = [a + 2 * Math.floor((hit[0] - a) / 2), a + 2 * Math.ceil((hit[1] - a) / 2)].sort((p, q) => Math.abs(p - even) - Math.abs(q - even))
      return moves.find(m => m - start >= MIN_CASE && b - m >= MIN_CASE) ?? even
    }
    const edges = [a, ...joints, b]
    // A joint pushed so far that a case gets too big to lift is put back where it was.
    const fair = edges.slice(1).every((e, n) => e - edges[n] >= MIN_CASE - EPS && e - edges[n] <= widest * 1.15)
    const widths = Array.from({ length: count }, (_, n) => {
      const x = fair ? edges[n] : a + 2 * Math.round(((b - a) * n) / count / 2)
      const end = fair ? edges[n + 1] : n === count - 1 ? b : a + 2 * Math.round(((b - a) * (n + 1)) / count / 2)
      return round(end - x)
    })
    // A few millimetres more on a wall strip give every bay, shelf and door of a case a whole number too.
    const wide = x1 === to ? strip('right') : x0 === from ? strip('left') : undefined
    if (wide) {
      const counts = shareBays(i, widths)
      const t = i.material.thickness
      let spare = 0
      widths.forEach((w, n) => {
        const bays = counts[n]
        const less = bays > 1 ? round((w - (bays + 1) * t) % (2 * bays)) : 0
        if (less % 1 > EPS || spare + less > 14 || w - less < MIN_CASE) return
        widths[n] = round(w - less)
        spare += less
      })
      if (spare > 0) {
        wide.width = round(wide.width + spare)
        if (wide.side === 'left') a = round(a + spare)
        else {
          b = round(b - spare)
          wide.x = b
        }
      }
    }
    let at = a
    for (const w of widths) {
      pieces.push({ kind: 'case', x: round(at), width: w, depth: round(depth), off: round(offset) })
      at += w
    }
  }
  let x = from
  const order = blocks.filter(b => b.b > from + EPS && b.a < to - EPS).sort((p, q) => p.a - q.a)
  // Blocks that run into each other are dealt with as one, by the one that asks for the most.
  const merged: Block[] = []
  for (const b of order) {
    const last = merged.at(-1)
    const weight = { shallow: 0, cover: 1, gap: 2 }
    if (last && b.a < last.b + EPS) {
      const lead = weight[b.piece] > weight[last.piece] ? b : last
      merged[merged.length - 1] = { ...lead, a: Math.min(last.a, b.a), b: Math.max(last.b, b.b), depth: Math.min(last.depth, b.depth) }
    } else merged.push({ ...b })
  }
  merged.forEach((b, n) => {
    let a = Math.max(from, b.a)
    let z = Math.min(to, b.b)
    if (b.piece === 'shallow') {
      // A narrow column still gets a case wide enough to use, taken from both sides where there is room.
      const limit = Math.min(to, merged[n + 1]?.a ?? Infinity)
      const grow = (MIN_CASE - (z - a)) / 2
      if (grow > 0) {
        a = Math.max(x, a - grow)
        z = Math.min(limit, a + MIN_CASE)
        a = Math.max(x, Math.min(a, z - MIN_CASE))
      }
      // A sliver left beside it is not worth a case of its own: the shallow case takes it too.
      if (a - x < MIN_CASE && a - x > EPS) a = x
      if (limit - z < MIN_CASE && limit - z > EPS) z = limit
    }
    if (a > x + EPS) fill(x, a, i.depth, off)
    if (b.piece === 'shallow' && z - a >= MIN_CASE - EPS) fill(a, z, b.depth, back - b.depth)
    else if (b.piece === 'gap') pieces.push({ kind: 'gap', x: round(a), width: round(z - a), thing: b.thing })
    else pieces.push({ kind: 'cover', x: round(a), width: round(z - a), thing: b.thing })
    x = Math.max(x, z)
  })
  if (to > x + EPS) fill(x, to, i.depth, off)
  pieces.push(...ends)
  pieces.sort((p, q) => p.x - q.x)
  return { pieces, setting, standoff: off, backClear, lost }
}

/** The ceiling as a case standing `off` mm further from the wall sees it. */
export function shiftCeiling(c: Ceiling, off: number): Ceiling {
  if (c.slope === 'none' || off <= 0) return c
  if (c.from >= off) return { ...c, from: round(c.from - off) }
  return c.beyond === 'level' ? { ...c, slope: 'none' } : { ...c, from: 0, height: round(ceilingAt(c, off)) }
}

/** How many bays each case gets: worked out by the solver, or the number asked for shared out by width. */
export function shareBays(i: Intent, widths: number[], p: Profiles = profiles): number[] {
  if (i.bayMode === 'auto') return widths.map(width => autoBays({ ...i, width }, p).count)
  if (widths.length === 1) return [i.bays]
  const counts = widths.map(() => 1)
  for (let n = widths.length; n < i.bays; n++) {
    let widest = 0
    for (let k = 1; k < widths.length; k++) if (widths[k] / counts[k] > widths[widest] / counts[widest] + EPS) widest = k
    counts[widest]++
  }
  return counts
}
