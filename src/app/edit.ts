import { addShelf, type Design, type Intent, type Shelf } from '../model'

/** Where a new case shelf goes: the middle of the tallest opening of the case as built. */
export function insertShelf(intent: Intent, built: Design, source?: Shelf): Intent {
  const next = addShelf(intent, source)
  if (intent.form !== 'case') return next
  const t = intent.material.thickness
  // The built height: under a ceiling the case may be lower than the height asked for.
  const top = Math.min(intent.height, built.height || intent.height) - t
  const levels = [
    t,
    ...intent.shelves
      .map(s => s.y)
      .filter(y => y > t && y < top)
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
  const t = intent.material.thickness
  const height = Math.min(intent.height, built.height || intent.height)
  const order = [...intent.shelves].sort((a, b) => a.y - b.y)
  const pitch = (height - t) / (order.length + 1)
  const ys = new Map(order.map((s, n) => [s.id, Math.round(t + pitch * (n + 1))]))
  return {
    mode: 'manual',
    shelves: intent.shelves.map(s => ({ ...s, y: ys.get(s.id)! })),
    bayRules: Object.fromEntries(Object.entries(intent.bayRules).map(([n, rule]) => [n, { ...rule, positions: undefined }]))
  }
}

/** A shelf elevation snapped to the pin grid, where the shelf sits on pins. */
export function snapShelf(intent: Intent, shelf: Shelf, y: number): number {
  const t = intent.material.thickness
  const grid = intent.rules.grid
  return intent.form === 'case' && grid > 0 && !shelf.fixed ? Math.round(t + grid * Math.round((y - t) / grid)) : Math.round(y)
}

/** One arrow-key step for a shelf: a millimetre (ten with Shift), or one pitch where a pin grid applies. */
export function shelfStep(intent: Intent, shelf: Shelf, direction: number, large: boolean): number {
  const grid = intent.rules.grid
  if (intent.form === 'case' && grid > 0 && !shelf.fixed) return direction * grid * (large ? 3 : 1)
  return direction * (large ? 10 : 1)
}
