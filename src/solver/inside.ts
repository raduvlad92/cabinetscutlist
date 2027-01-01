import type { BayRule, Inside, Intent } from '../model'

/** Depth a coat hanger needs across the rail, and the least a rail is fitted in, mm. */
export const HANGER = { good: 520, least: 470 }
/** Room over the top shelf, for bags and bedding. */
const HAT = { good: 300, least: 180 }
/** From the underside of a shelf to the middle of the rail below it. */
const UNDER = 45
/** The highest rail most people reach without a step. */
const REACH = 2050
/** How long clothes hang: coats and dresses, shirts and jackets, and the least worth a rail. */
export const HANG = { long: 1450, short: 950, least: 850 }

/** The narrowest bay worth a rail when there are others to hang clothes in, mm. */
const RAIL_WIDTH = 500

/**
 * A sensible mix for the bays of a wardrobe: something long, something short and somewhere for what is folded.
 * Bays too narrow or too shallow for hangers take the shelves, so the others can all hang clothes.
 */
export function usualMix(bays: { width: number; depth: number }[]): Inside[] {
  const roomy = bays.map(b => b.width >= RAIL_WIDTH && b.depth >= HANGER.least)
  const hanging = bays.length === 1 ? 1 : roomy.filter(Boolean).length
  const folded = hanging < bays.length
  const cycle: Inside[] = folded
    ? hanging === 1
      ? ['long']
      : ['double', 'long']
    : bays.length === 1
      ? ['long']
      : bays.length === 2
        ? ['long', 'mixed']
        : ['double', 'long', 'shelves']
  let n = 0
  return bays.map((_, k) => (bays.length > 1 && !roomy[k] ? 'shelves' : cycle[n++ % cycle.length]))
}
/** What a bay is for: its own rule, else the wardrobe's usual mix. Undefined in furniture that is not a wardrobe. */
export const insideFor = (i: Intent, rule: BayRule | undefined, usual: Inside | undefined): Inside | undefined =>
  rule?.inside ?? (i.inside === 'wardrobe' && !rule?.mode ? usual : undefined)

export type Fitting = {
  kind: Inside
  /** Shelf tops, lowest first. The ones a rail hangs under do not move. */
  shelves: { y: number; fixed: boolean }[]
  /** Rail centres with the clear drop below each. */
  rails: { y: number; drop: number }[]
}

/**
 * Rails and shelves for one bay between `floor` (top of the base) and `top` (underside of the top), with
 * boards `t` thick and `depth` clear behind the fronts. Falls back to what does fit: one rail instead of two in
 * a low case, shelves where a hanger would not fit front to back.
 */
export function fitInside(kind: Inside, floor: number, top: number, t: number, depth: number, levels?: number): Fitting {
  const H = top - floor
  if (kind !== 'shelves' && (depth < HANGER.least || H < 700)) return fitInside('shelves', floor, top, t, depth, levels)
  const shelves: Fitting['shelves'] = []
  const rails: Fitting['rails'] = []
  /** Hang a rail at `want` or as high as it goes, under a top shelf when enough is left above for one. Returns the rail's height. */
  const hang = (want: number) => {
    const rail = Math.round(Math.min(want, top - UNDER))
    const shelf = rail + UNDER + t
    if (top - shelf >= HAT.least) {
      shelves.push({ y: shelf, fixed: true })
      return rail
    }
    return Math.round(top - UNDER)
  }
  /** Shelves in equal steps of about `step` from the floor up to the underside at `to`. */
  const stack = (to: number, step: number, count = Math.max(0, Math.round((to - floor + t) / (step + t)) - 1)) => {
    const pitch = (to - floor + t) / (count + 1)
    for (let n = 1; n <= count; n++) shelves.push({ y: Math.round(floor + n * pitch), fixed: false })
  }
  if (kind === 'double') {
    if ((H - t) / 2 - UNDER < HANG.least) return fitInside('mixed', floor, top, t, depth, levels)
    // Both spaces the same, and the upper rail no higher than an arm reaches.
    const each = Math.min(HANG.short, Math.floor((H - t - 2 * UNDER) / 2))
    const middle = floor + each + UNDER + t
    shelves.push({ y: middle, fixed: true })
    const upper = hang(middle + each)
    rails.push({ y: middle - t - UNDER, drop: middle - t - UNDER - floor }, { y: upper, drop: upper - middle })
  } else if (kind === 'long') {
    const rail = hang(Math.min(REACH, Math.max(floor + HANG.long, top - HAT.good - t - UNDER)))
    // What is left under coats makes a shelf for shoes.
    const spare = rail - floor - HANG.long
    const shoes = spare >= 190 ? Math.round(floor + Math.min(250, spare)) : floor
    if (shoes > floor) shelves.push({ y: shoes, fixed: false })
    rails.push({ y: rail, drop: rail - shoes })
  } else if (kind === 'mixed') {
    const rail = hang(Math.min(REACH, top - HAT.good - t - UNDER))
    const shelf = Math.round(rail - HANG.short)
    if (shelf - t - floor < 180) rails.push({ y: rail, drop: rail - floor })
    else {
      shelves.push({ y: shelf, fixed: true })
      rails.push({ y: rail, drop: rail - shelf })
      stack(shelf - t, 300)
    }
  } else stack(top, 330, levels === undefined ? undefined : Math.max(0, Math.round(levels) - 1))
  return { kind, shelves: shelves.sort((a, b) => a.y - b.y), rails: rails.sort((a, b) => a.y - b.y) }
}
