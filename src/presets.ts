import type { Purpose, Style } from './model'
import type { RoomAsk } from './needs'

/**
 * Ready-made designs for each thing to store: the sizes people already know from shops and offices, so a
 * first-time visitor can point at one and say "that one, but for my wall". The first of each is the need's
 * own starting size (the one its plan page shows); the others are sized from common furniture:
 *
 * - Books. Flat-pack bookcases come 80 cm and 40 cm wide and 202 cm tall (IKEA Billy, 80 × 28 × 202 and
 *   40 × 28 × 202 cm). A window sill is usually 85 to 90 cm from the floor, so a low bookcase under it
 *   is 85 cm tall. Two tall bookcases side by side make a 160 cm library wall.
 * - Records. The cube shelves record collectors use have 33 cm cubes in a 77 × 77, 147 × 77 or
 *   147 × 147 cm frame (IKEA Kallax); an LP sleeve is 31.5 cm square. A record sideboard with sliding
 *   doors at 147 × 77 cm keeps the dust off. The case is split by the weight of the records, not into
 *   Kallax cubes, so the 147 cm wide designs have three columns: the cards say so.
 * - Shoes. A hall bench is 45 to 50 cm high, the height of a chair seat, so you can sit to put shoes on.
 *   A shoe cabinet with doors and a tall, narrow tower for a small hall are the other usual shapes.
 * - Files. Office furniture is measured in file heights (in German "Ordnerhöhen"): about 37.5 cm each, so
 *   2 file heights is desk height (75 cm) and 5 is a tall office shelf (about 190 cm).
 * - Jars. A tall kitchen larder unit is 60 cm wide and about 180 to 200 cm tall; cellar racks are about
 *   1 m wide and 180 cm tall; a wall cupboard above a worktop is about 70 cm tall.
 *
 * - Clothes. Wardrobes are 60 cm deep because a coat on a hanger is about 52 cm across; a door of 50 cm
 *   makes the usual 1 m wide two-door case (IKEA Pax frames are 50, 75 and 100 cm wide, 58 cm deep and 201
 *   or 236 cm tall). Between two walls the cases stop 20 mm short of each, and strips cut to the wall close the gap.
 *
 * Every size stays inside the start screen's limits and divides into whole-millimetre boards (tested).
 */
export type Preset = { id: string; name: string; detail: string; width: number; height: number; doors: Style; room?: RoomAsk }

const walls = { left: true, right: true }
export const presets: Partial<Record<Purpose, Preset[]>> = {
  clothes: [
    { id: 'fitted', name: 'Wall to wall', detail: 'Fills the space between two walls', width: 2400, height: 2400, doors: 'hinged', room: walls },
    {
      id: 'column',
      name: 'Around a column',
      detail: 'Goes round it, and an outlet stays usable inside',
      width: 3000,
      height: 2400,
      doors: 'hinged',
      room: {
        ...walls,
        things: [
          { kind: 'column', on: 'back', at: 1000, y: 0, width: 350, height: 0, depth: 220, cover: true },
          { kind: 'socket', on: 'back', at: 2400, y: 300, width: 80, height: 80, depth: 12, cover: true }
        ]
      }
    },
    { id: 'double', name: 'Two-door wardrobe', detail: 'One case that stands anywhere', width: 1000, height: 2000, doors: 'hinged' },
    { id: 'sliding', name: 'Sliding doors', detail: 'For a narrow room: no door swings out', width: 2000, height: 2200, doors: 'sliding' }
  ],
  books: [
    { id: 'bookcase', name: 'Bookcase', detail: 'A good first build', width: 800, height: 1800, doors: 'none' },
    { id: 'narrow', name: 'Narrow bookcase', detail: 'Beside a door or in an alcove', width: 400, height: 2020, doors: 'none' },
    { id: 'low', name: 'Under a window', detail: 'Low, below the window sill', width: 1200, height: 850, doors: 'none' },
    { id: 'library', name: 'Library wall', detail: 'Two tall bookcases in one', width: 1600, height: 2020, doors: 'none' }
  ],
  records: [
    { id: 'shelf', name: 'Record shelf', detail: 'Two columns, three high', width: 1000, height: 1100, doors: 'none' },
    { id: 'cube', name: 'Record cube', detail: 'Four square cubes, the classic', width: 770, height: 770, doors: 'none' },
    { id: 'wall', name: 'Record wall', detail: 'Three columns, four high', width: 1470, height: 1470, doors: 'none' },
    { id: 'sideboard', name: 'Record sideboard', detail: 'Sliding doors keep the dust off', width: 1470, height: 770, doors: 'sliding' }
  ],
  shoes: [
    { id: 'rack', name: 'Shoe rack', detail: 'Five open levels', width: 800, height: 1000, doors: 'none' },
    { id: 'bench', name: 'Hall bench', detail: 'Low enough to sit on', width: 800, height: 500, doors: 'none' },
    { id: 'cabinet', name: 'Shoe cupboard', detail: 'Doors hide the jumble', width: 800, height: 1000, doors: 'hinged' },
    { id: 'tower', name: 'Shoe tower', detail: 'Tall and narrow, for a small hall', width: 600, height: 1800, doors: 'none' }
  ],
  files: [
    { id: 'office', name: 'Office shelf', detail: 'Three rows of files', width: 800, height: 1200, doors: 'none' },
    { id: 'desk', name: 'Beside the desk', detail: 'Desk height, two rows', width: 800, height: 750, doors: 'none' },
    { id: 'cupboard', name: 'Office cupboard', detail: 'Doors close on the paperwork', width: 800, height: 1200, doors: 'hinged' },
    { id: 'archive', name: 'Archive wall', detail: 'Five rows, floor to head height', width: 1600, height: 1900, doors: 'none' }
  ],
  pantry: [
    { id: 'tower', name: 'Pantry tower', detail: 'Tall and slim', width: 600, height: 1800, doors: 'none' },
    { id: 'cellar', name: 'Cellar shelf', detail: 'Wide, for the big stock-up', width: 1000, height: 1800, doors: 'none' },
    { id: 'larder', name: 'Larder cupboard', detail: 'A kitchen tall unit with doors', width: 600, height: 1800, doors: 'hinged' },
    { id: 'worktop', name: 'Jar shelf', detail: 'Over a worktop', width: 600, height: 700, doors: 'none' }
  ]
}

export const presetsFor = (purpose: Purpose | undefined): Preset[] => (purpose && presets[purpose]) || []
