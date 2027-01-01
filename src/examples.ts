import { needFor, wardrobe } from './needs'
import { defaultIntent, defaultProject, round, type Ceiling, type Intent, type Project, type Shelf, type Style } from './model'

/** A starting point offered on first open: a realistic project a home woodworker could build as it stands. */
export type Example = { id: 'wall' | 'bookcase' | 'cabinet' | 'sliding' | 'loft' | 'fitted'; title: string; detail: string; project: Project }

const t = defaultIntent.material.thickness
/** Shelves that leave equal openings between the base and the top. A case shelf's elevation is its top face. */
const evenShelves = (height: number, count: number, fixed: (n: number) => boolean): Shelf[] => {
  const opening = (height - 2 * t - count * t) / (count + 1)
  return Array.from({ length: count }, (_, n) => ({
    id: 'S' + String(n + 1).padStart(2, '0'),
    width: 0,
    depth: 0,
    y: Math.round(t + (n + 1) * (opening + t)),
    fixed: fixed(n)
  }))
}
const box = (name: string, size: { width: number; height: number; depth: number }, doors: Style, shelves: Shelf[], ceiling?: Ceiling): Project => {
  const intent: Intent = {
    ...defaultIntent,
    form: 'case',
    ...size,
    doors,
    back: true,
    bayMode: 'auto',
    bays: 1,
    mode: 'manual',
    shelves: shelves.map(s => ({ ...s, width: size.width, depth: size.depth })),
    nextId: shelves.length + 1,
    ceiling: ceiling ?? defaultIntent.ceiling
  }
  return { ...defaultProject, name, intent }
}
const loftCeiling: Ceiling = { slope: 'back', beyond: 'rising', height: 1000, from: 0, angle: 45, gap: 10 }

export const examples: Example[] = [
  {
    id: 'wall',
    title: 'Wall shelf',
    detail: 'One board on two brackets',
    project: { ...defaultProject, name: 'Wall shelf' }
  },
  {
    id: 'bookcase',
    title: 'Bookcase',
    detail: 'Open shelves with a back',
    // A fixed middle shelf stiffens the case; the others sit on pins and can move.
    project: box(
      'Bookcase',
      { width: 800, height: 1800, depth: 300 },
      'none',
      evenShelves(1800, 4, n => n === 1)
    )
  },
  {
    id: 'cabinet',
    title: 'Cabinet',
    detail: 'Two hinged doors',
    project: box(
      'Cabinet',
      { width: 800, height: 900, depth: 400 },
      'hinged',
      evenShelves(900, 1, () => false)
    )
  },
  {
    id: 'sliding',
    title: 'Sliding doors',
    detail: 'Low sideboard, two bays',
    project: box(
      'Sliding-door sideboard',
      { width: 1200, height: 800, depth: 450 },
      'sliding',
      evenShelves(800, 1, () => false)
    )
  },
  {
    id: 'loft',
    title: 'Under a slope',
    detail: 'Bookcase cut to an attic ceiling',
    // A 1 m knee wall with the roof rising at 45°: 400 mm out, the ceiling is 1400 mm high.
    project: box(
      'Attic bookcase',
      { width: 1000, height: round(1000 + 400 - loftCeiling.gap), depth: 400 },
      'none',
      evenShelves(1390, 2, () => false),
      loftCeiling
    )
  },
  {
    id: 'fitted',
    title: 'Fitted wardrobe',
    detail: 'Around a column, over an outlet',
    project: {
      ...defaultProject,
      name: 'Fitted wardrobe',
      purpose: 'clothes',
      intent: wardrobe(needFor('clothes')!, {
        width: 3000,
        height: 2400,
        doors: 'hinged',
        room: {
          left: true,
          right: true,
          things: [
            { kind: 'column', on: 'back', at: 1000, y: 0, width: 350, height: 0, depth: 220, cover: true },
            { kind: 'socket', on: 'back', at: 2400, y: 300, width: 80, height: 80, depth: 12, cover: true }
          ]
        }
      })
    }
  }
]
