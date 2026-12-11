import { addShelf, caseFloor, lift, round, type Base, type Design, type Intent, type Shelf } from '../model'
import { solve } from '../solver'

/** Where a new case shelf goes: the middle of the tallest opening of the case as built. */
export function insertShelf(intent: Intent, built: Design, source?: Shelf): Intent {
  const next = addShelf(intent, source)
  if (intent.form !== 'case') return next
  const t = intent.material.thickness
  const floor = caseFloor(intent)
  // The built height: under a ceiling the case may be lower than the height asked for.
  const top = Math.min(intent.height, built.height || intent.height) - t
  const levels = [
    floor,
    ...intent.shelves
      .map(s => s.y)
      .filter(y => y > floor && y < top)
      .sort((a, b) => a - b),
    top
  ]
  let best = 0
  for (let n = 1; n < levels.length - 1; n++) if (levels[n + 1] - levels[n] > levels[best + 1] - levels[best]) best = n
  const added = { ...next.shelves.at(-1)!, y: Math.round((levels[best] + levels[best + 1] + t) / 2) }
  return { ...next, shelves: [...next.shelves.slice(0, -1), added] }
}

/** Every shelf at an equal pitch between the base and the top of the case as built. */
export function spaceEvenly(intent: Intent, built: Design): Partial<Intent> {
  const floor = caseFloor(intent)
  const height = Math.min(intent.height, built.height || intent.height)
  const order = [...intent.shelves].sort((a, b) => a.y - b.y)
  const pitch = (height - floor) / (order.length + 1)
  const ys = new Map(order.map((s, n) => [s.id, Math.round(floor + pitch * (n + 1))]))
  return {
    mode: 'manual',
    shelves: intent.shelves.map(s => ({ ...s, y: ys.get(s.id)! })),
    bayRules: Object.fromEntries(Object.entries(intent.bayRules).map(([n, rule]) => [n, { ...rule, positions: undefined }]))
  }
}

/**
 * A case set on a new base. Shelves placed by hand go up or down with the case, so every level keeps its
 * height and only the top one gives up what the base takes; the overall height stays as measured.
 */
export function standOn(intent: Intent, base: Base): Partial<Intent> {
  const shift = lift({ ...intent, base }) - lift(intent)
  if (!shift) return { base }
  const move = (y: number) => round(y + shift)
  return {
    base,
    shelves: intent.shelves.map(s => ({ ...s, y: move(s.y) })),
    bayRules: Object.fromEntries(
      Object.entries(intent.bayRules).map(([n, rule]) => [
        n,
        rule.positions ? { ...rule, positions: Object.fromEntries(Object.entries(rule.positions).map(([id, y]) => [id, move(y)])) } : rule
      ])
    )
  }
}

/** A shelf elevation snapped to the pin grid, where the shelf sits on pins. */
export function snapShelf(intent: Intent, shelf: Shelf, y: number): number {
  const floor = caseFloor(intent)
  const grid = intent.rules.grid
  return intent.form === 'case' && grid > 0 && !shelf.fixed ? Math.round(floor + grid * Math.round((y - floor) / grid)) : Math.round(y)
}

/** One arrow-key step for a shelf: a millimetre (ten with Shift), or one pitch where a pin grid applies. */
export function shelfStep(intent: Intent, shelf: Shelf, direction: number, large: boolean): number {
  const grid = intent.rules.grid
  if (intent.form === 'case' && grid > 0 && !shelf.fixed) return direction * grid * (large ? 3 : 1)
  return direction * (large ? 10 : 1)
}

/**
 * A width a few millimetres narrower at which every board measures a whole millimetre, when this
 * design's boards do not. Null when the boards are whole already, the width is locked, or no nearby
 * width helps (a sloped top cuts at fractions whatever the width).
 */
export function wholeWidth(d: Design): { width: number; odd: number } | null {
  const i = d.intent
  if (i.form !== 'case' || d.issues.length || i.locks.includes('width')) return null
  const fraction = (design: Design) => design.parts.flatMap(p => [p.a, p.b]).find(n => n % 1 !== 0)
  const odd = fraction(d)
  if (odd === undefined) return null
  for (let less = 1; less <= 12; less++) {
    const next = solve({ ...i, width: Math.ceil(i.width) - less }).requested
    if (next.issues.length || next.bays.length !== d.bays.length) return null
    if (fraction(next) === undefined) return { width: next.intent.width, odd }
  }
  return null
}
