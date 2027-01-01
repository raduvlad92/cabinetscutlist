import { profiles } from '../catalogue'
import { ceilingAt, ceilingValid } from '../ceiling'
import { caseFloor, type Intent, type Shelf } from '../model'
import { ceilingFill } from '../solver'
import { autoBays, caseCover } from '../solver/bays'
import { snapShelf } from './edit'
import { reach } from './roomEdit'

/**
 * What goes along with a change of size or ceiling: a case that filled the space under a slope goes on
 * filling it, and shelves that no longer fit inside are spaced anew instead of being left outside the case.
 */
type Layout = Pick<Intent, 'shelves' | 'bayRules'>
/** The shelves as a person last placed them and the layout that stands in for them while the case is too low. */
export type Placed = { from: Layout; to: Layout }

/** The least a compartment is made when shelves are spaced anew: a paperback and a hand. */
const OPENING = 220
/** A shelf less deep than this under the slope holds nothing. */
const SHELF_DEPTH = 100
/** What is left over the top shelf before it counts as being in the way. */
const ABOVE = 50

/** The tallest case where the slope itself is what stops it at the front, or null. */
function slopeFill(i: Intent): number | null {
  const c = i.ceiling
  if (i.form !== 'case' || c.slope !== 'back' || (c.beyond === 'level' && c.from < i.depth)) return null
  const fill = ceilingFill(i)
  return fill === null ? null : Math.min(fill, reach(i), i.space.height || Infinity)
}

/** The bays whose shelves stand where they were put. */
function byHand(i: Intent): number[] {
  const bays = i.bayMode === 'auto' ? autoBays(i).count : i.bays
  return Array.from({ length: Math.max(1, Math.min(100, Math.floor(bays) || 1)) }, (_, n) => n).filter(n => {
    const rule = i.bayRules[n]
    return !rule?.inside && (rule?.mode ?? i.mode) === 'manual'
  })
}

/** The inside of the case as built, and how deep a shelf can be at a height. */
function inside(i: Intent) {
  const { cover, clearTop } = caseCover(i, profiles)
  const body = i.depth - (i.back ? i.material.back : 0)
  const front = i.doors === 'sliding' ? profiles.slide.setback : i.doors === 'hinged' ? profiles.hinge.setback : 0
  return { floor: caseFloor(i), top: clearTop, full: body - front, deep: (y: number) => Math.min(cover.reach(y), body) - front }
}

function fits(i: Intent): boolean {
  const { floor, top, full, deep } = inside(i)
  return byHand(i).every(n => {
    const rule = i.bayRules[n]
    return i.shelves.every(s => {
      if (rule?.omit?.includes(s.id)) return true
      const y = rule?.positions?.[s.id] ?? s.y
      return y - i.material.thickness >= floor && y <= top - ABOVE && deep(y) >= Math.min(SHELF_DEPTH, full)
    })
  })
}

/** As many of the shelves as leave useful openings, at equal distances up the case as built. */
function spaced(i: Intent): Layout {
  const t = i.material.thickness
  const { floor, top } = inside(i)
  const order = [...i.shelves].sort((a, b) => a.y - b.y)
  // Openings closer than usual were wanted that way; what the case is made for may need more.
  const gaps = order.slice(1).map((s, n) => s.y - order[n].y - t)
  const opening = Math.max(Math.min(OPENING, ...gaps.filter(gap => gap >= ABOVE)), i.rules.itemHeight ? i.rules.itemHeight + i.rules.hand : 0)
  const room = top - floor + t
  const bayRules = Object.fromEntries(Object.entries(i.bayRules).map(([n, rule]) => [n, rule.positions ? { ...rule, positions: undefined } : rule]))
  for (let count = Math.min(order.length, Math.floor(room / (opening + t)) - 1); count > 0; count--) {
    const shelves = order.slice(0, count).map((s, n): Shelf => ({ ...s, y: snapShelf(i, s, floor + (room * (n + 1)) / (count + 1)) }))
    if (fits({ ...i, shelves, bayRules })) return { shelves, bayRules }
  }
  return { shelves: [], bayRules }
}

/** The project with shelves that fit inside its case. `from` is where a person last put them. */
function shelved(i: Intent, from: Layout): { intent: Intent; placed?: Placed } {
  const intent = { ...i, ...from }
  // A wardrobe lays itself out, boards to reuse keep their place and a locked shelf count is not ours to change.
  const fixed = i.form !== 'case' || i.inside === 'wardrobe' || i.locks.includes('levels') || from.shelves.some(s => s.reuse)
  if (fixed || !from.shelves.length || !byHand(intent).length || fits(intent)) return { intent }
  const to = spaced(intent)
  return { intent: { ...i, ...to }, placed: { from, to } }
}

/** What a change from `before` to `next` brings with it. `placed` is what the last call returned. */
export function follow(before: Intent, next: Intent, placed?: Placed): { intent: Intent; placed?: Placed } {
  // Shelves changed by hand stay where they are put, in the way or not.
  if (next.form !== 'case' || before.form !== 'case' || next.shelves !== before.shelves || next.bayRules !== before.bayRules) return { intent: next }
  const same = (['height', 'depth', 'ceiling', 'base', 'back', 'doors', 'material'] as const).every(key => next[key] === before[key])
  if (same) return { intent: next, placed }
  let i = next
  if (next.height === before.height && !next.locks.includes('height')) {
    const [was, fill] = [slopeFill(before), slopeFill(next)]
    if (was !== null && fill !== null && Math.abs(before.height - was) <= 1 && fill >= 100) i = { ...next, height: fill }
  }
  const still = placed && before.shelves === placed.to.shelves && before.bayRules === placed.to.bayRules
  return shelved(i, still ? placed.from : { shelves: before.shelves, bayRules: before.bayRules })
}

/** A project as it was saved, put right where an earlier version left shelves outside the case or a flat top at the height of the wall. */
export function settled(i: Intent): Intent {
  const c = i.ceiling
  if (i.form !== 'case' || c.slope !== 'back' || !ceilingValid(c)) return i
  const low = c.top === 'flat' && c.shelf === undefined && Math.abs(i.height - Math.floor(ceilingAt(c, 0) - c.gap + 1e-6)) < 1
  const tall = low ? { ...i, height: ceilingFill(i) ?? i.height } : i
  const { intent, placed } = shelved(tall, { shelves: i.shelves, bayRules: i.bayRules })
  return low || placed ? intent : i
}
