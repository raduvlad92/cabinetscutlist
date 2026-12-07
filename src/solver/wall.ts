import { ceilingAt } from '../ceiling'
import { fmt, round, type Lock } from '../model'
import type { Build } from './context'
import { box, EPS, intersects, MAX_LEVELS } from './shared'

/** Wall shelves: each board with its brackets and fixings, then the boards checked against each other. */
export function wallShelves(build: Build): void {
  mountBoards(build)
  separateBoards(build)
}

/** Each board with its brackets, and a repair for every board outside its limits. */
function mountBoards(build: Build) {
  const { i, p, d, m, r, t, space, repairs, wallSku, issue, suggest, add, hw, many, up, down } = build
  d.width = Math.max(0, ...i.shelves.map(s => s.width))
  d.height = Math.max(0, ...i.shelves.map(s => s.y))
  d.depth = Math.max(0, ...i.shelves.map(s => s.depth))
  d.levels = i.shelves.length
  if (!i.shelves.length) issue('Wall', 0, 1, 'Add a shelf to make a cut list.', undefined, '')
  if (i.shelves.length > MAX_LEVELS) issue('Wall shelves', i.shelves.length, MAX_LEVELS, 'Shelf editing limit', 'levels', '')
  // Each board's own fix, kept so several boards can be put right in one repair.
  const fixes: { id: string; key: 'width' | 'depth' | 'y'; value: number; lock: Lock }[] = []
  for (const s of i.shelves.slice(0, MAX_LEVELS)) {
    const patchShelf = (key: 'width' | 'depth' | 'y', value: number, lock: Lock) => {
      fixes.push({ id: s.id, key, value, lock })
      suggest({ shelves: i.shelves.map(item => (item.id === s.id ? { ...item, [key]: value } : item)) }, lock)
    }
    const bracket = [...p.brackets].reverse().find(b => b.depth <= s.depth)
    const deepest = p.brackets.at(-1)?.depth ?? 0
    const shallowest = p.brackets[0]?.depth ?? 0
    const minY = (bracket?.height ?? 0) + t
    const maxDepth = Math.min(space.depth || Infinity, deepest + 50)
    const minWidth = Math.max(80, t + 40)
    const maxWidth = space.width || Infinity
    // Under a ceiling that comes down to the wall, the board's rear edge is the highest point to clear.
    const maxY = Math.min(space.height || Infinity, i.ceiling.slope === 'back' ? round(ceilingAt(i.ceiling, 0) - i.ceiling.gap) : Infinity)
    for (const [key, value, min, max, field] of [
      ['width', s.width, minWidth, maxWidth, 'width'],
      ['depth', s.depth, shallowest, maxDepth, 'depth'],
      ['y', s.y, minY, maxY, 'height']
    ] as const) {
      if (value >= min && value <= max) continue
      issue(
        s.id,
        value,
        value < min ? min : max,
        key === 'y' && value > max && i.ceiling.slope === 'back' && max < (space.height || Infinity)
          ? 'The sloped ceiling meets the wall at ' + fmt(round(ceilingAt(i.ceiling, 0))) + ' mm; the board must sit ' + fmt(i.ceiling.gap) + ' mm below it'
          : 'Available ' + (key === 'y' ? 'mounting height' : key) + ' for the board and bracket',
        field
      )
      patchShelf(key, value < min ? up(min) : down(max), field)
    }
    if (!bracket || s.width < minWidth || s.depth <= 0 || s.y < t) continue
    const load = (s.width * s.depth * t * m.density) / 1e9 + r.load
    // A bracket is 20 mm wide in the model: its centre stays at least half that in from the board end.
    const end = Math.max(10, Math.min(r.overhang, s.width / 4))
    const count = Math.max(2, 1 + Math.ceil((s.width - 2 * end - EPS) / r.wallSpan), Math.ceil(load / bracket.kg))
    if (count > 80 || (s.width - 2 * end) / (count - 1) < 30) {
      issue(s.id, count, '30 mm minimum centre spacing', 'Required brackets cannot be fitted side by side.', 'width', '')
      continue
    }
    const x = round((d.width - s.width) / 2)
    const offsets = Array.from({ length: count }, (_, n) => round(end + (n * (s.width - 2 * end)) / (count - 1)))
    // Every board's rear edge sits on the wall plane (z = overall depth), so shallower boards stand off less.
    const back = d.depth
    add(s.id, 'Shelf', 'Wall shelf', box(x, s.y - t, back - s.depth, s.width, t, s.depth), s.width, s.depth, {
      shelfId: s.id,
      drilling: 'Underside: transfer bracket holes at centres ' + offsets.map(fmt).join(', ') + ' mm from left; bracket heels at rear.'
    })
    offsets.forEach((offset, n) => {
      const id = s.id + '-K' + (n + 1)
      const b = box(x + offset - 10, s.y - t - bracket.height, back - bracket.depth, 20, bracket.height, bracket.depth)
      hw(id, bracket.sku, [s.id], { box: b })
      many(id + '-W', wallSku, [s.id], bracket.wallHoles, { note: 'Transfer fixing holes from bracket against wall.' })
      many(id + '-B', 'BOARD-SCREW', [s.id], bracket.boardHoles)
    })
    if (count > 2) {
      const bySpan = 1 + Math.ceil((s.width - 2 * end - EPS) / r.wallSpan)
      const reason =
        bySpan >= count
          ? 'supports may be at most ' + fmt(r.wallSpan) + ' mm apart with ' + fmt(end) + ' mm end overhang'
          : fmt(round(load)) + ' kg board and load exceeds ' + 2 * bracket.kg + ' kg on two ' + bracket.sku + ' brackets'
      d.notes.push(
        s.id +
          ' at ' +
          fmt(s.width) +
          ' mm needs ' +
          count +
          ' brackets because ' +
          reason +
          '. Extra bracket' +
          (count > 3 ? 's' : '') +
          ' at ' +
          offsets.slice(1, -1).map(fmt).join(', ') +
          ' mm from the left end (all centres ' +
          offsets.map(fmt).join(', ') +
          ' mm).'
      )
    }
  }
  if (fixes.length > 1)
    repairs.unshift({
      patch: { shelves: i.shelves.map(s => fixes.filter(f => f.id === s.id).reduce((board, f) => ({ ...board, [f.key]: f.value }), s)) },
      locks: [...new Set(fixes.map(f => f.lock))]
    })
}

/** Boards and brackets in each other's way, with repairs that move one board or restack them all. */
function separateBoards({ i, p, d, t, repairs, issue, suggest, up }: Build) {
  let collisions = 0
  for (const shelf of d.parts) {
    for (const other of d.parts.filter(other => other.id !== shelf.id)) {
      if (intersects(shelf.box, other.box) && shelf.id < other.id) {
        collisions++
        issue(shelf.id, other.id, 'Separate elevations', 'The wall boards overlap.', 'height', '')
      }
      const hits = d.hardware.some(h => h.box && h.partIds.includes(other.id) && intersects(shelf.box, h.box))
      if (hits) {
        collisions++
        issue(other.id, shelf.id, 'Clear bracket zone', 'Upper bracket crosses the lower board. Move one shelf.', 'height', '')
        const support = d.hardware.find(h => h.box && h.partIds.includes(other.id))!.box!
        const delta = up(shelf.box.y + shelf.t - support.y)
        const shifted = (id: string, by: number) => i.shelves.map(s => (s.id === id ? { ...s, y: round(s.y + by) } : s))
        if (delta > 0) {
          suggest({ shelves: shifted(other.id, delta) }, 'height')
          suggest({ shelves: shifted(shelf.id, -delta) }, 'height')
        }
      }
    }
  }
  // Several pairs in each other's way: one repair restacks every board from the lowest up, each
  // just clear of the board below with its bracket.
  if (collisions > 1) {
    const drop = (depth: number) => ([...p.brackets].reverse().find(b => b.depth <= depth)?.height ?? 0) + t
    let below: number | null = null
    const stacked = new Map<string, number>()
    for (const s of [...i.shelves].sort((a, b) => a.y - b.y || a.id.localeCompare(b.id))) {
      const y: number = below === null ? s.y : Math.max(s.y, up(below + drop(s.depth)))
      stacked.set(s.id, y)
      below = y
    }
    repairs.unshift({ patch: { shelves: i.shelves.map(s => ({ ...s, y: stacked.get(s.id) ?? s.y })) }, locks: ['height'] })
  }
}
