import { profiles } from './catalogue'
import { fmt, type Purchase } from './model'

/** Which picture shows a thing to buy. Every key has a drawing in `src/art/supplies.tsx`. */
export type ArtKey =
  | 'sheet'
  | 'back-sheet'
  | 'confirmat'
  | 'screw-long'
  | 'screw-short'
  | 'screw-small'
  | 'screw-tiny'
  | 'pin'
  | 'angle'
  | 'restraint'
  | 'wall-plug'
  | 'timber-screw'
  | 'hinge'
  | 'plate'
  | 'pull'
  | 'flush-pull'
  | 'slide-kit'
  | 'track'
  | 'runner'
  | 'guide'
  | 'leg'
  | 'clip'
  | 'shims'
  | 'bracket'
  | 'rail'
  | 'rail-end'
  | 'magnet'
  | 'grille'

/**
 * A thing on the shopping list in plain words, for someone who has never been to the fittings aisle:
 * what to call it, what it does, and what to say at the counter. The exact catalogue name stays on the
 * list too, small, for the shop.
 */
export type SupplyInfo = { art: ArtKey; name: string; what: string; ask: string }

const info = (art: ArtKey, name: string, what: string, ask: string): SupplyInfo => ({ art, name, what, ask })
const kit = 'Comes in the sliding door kit.'

const WORDS: Record<string, SupplyInfo> = {
  'WALL-UNKNOWN': info(
    'wall-plug',
    'Wall plugs and screws',
    'They hold the furniture to the wall. Brick, concrete, plasterboard and wood each need a different kind.',
    'Tell the shop what your wall is made of and ask for plugs and screws to suit it.'
  ),
  'WALL-TIMBER': info('timber-screw', 'Long screws for a wooden wall', 'They go through into the wooden posts behind the wall.', 'Structural timber screws.'),
  'BOARD-SCREW': info(
    'screw-short',
    'Short wood screws, 4 × 16 mm',
    'Short enough not to come out the other side of a board. They fix brackets, corner pieces and leg plates.',
    'Wood screws 4 × 16 mm, countersunk.'
  ),
  'CASE-SCREW': info(
    'confirmat',
    'Cabinet screws, 5 × 40 mm',
    'Thick screws that pull two boards together at a right angle. They hold the whole case together.',
    'Confirmat screws 5 × 40 mm.'
  ),
  'BASE-SCREW': info('screw-long', 'Wood screws, 4 × 40 mm', 'They fix the case down onto the base frame it stands on.', 'Wood screws 4 × 40 mm, countersunk.'),
  SHIM: info(
    'shims',
    'Plastic wedges (shims)',
    'Slid under the base frame wherever the floor dips, until it sits level.',
    'Plastic levelling shims, a mixed pack of 1 to 5 mm.'
  ),
  LEG: info(
    'leg',
    'Adjustable furniture legs',
    'They screw under the case. Turn each one until the case stands level.',
    'Adjustable kitchen cabinet legs, with their plates.'
  ),
  'PLINTH-CLIP': info(
    'clip',
    'Kick board clips',
    'They clip the board across the front of the legs, so it pulls off again when you need to reach a leg.',
    'Plinth clips for cabinet legs.'
  ),
  'BACK-SCREW': info(
    'screw-small',
    'Small screws for the back, 3 × 20 mm',
    'They hold the thin back panel on, all the way round its edge.',
    'Wood screws 3 × 20 mm.'
  ),
  'SHELF-ANGLE': info(
    'angle',
    'Small corner brackets',
    'Little metal L-shapes under a shelf that does not move, two at each end.',
    'Corner angle brackets, 20 × 20 mm.'
  ),
  'PIN-5': info(
    'pin',
    'Shelf pins, 5 mm',
    'Little pegs that push into holes in the sides. A shelf rests on four of them and can be moved up or down later.',
    '5 mm shelf support pins.'
  ),
  RAIL: info(
    'rail',
    'Clothes rails',
    'The bars the hangers go on. Each is cut to the width of its space.',
    'Oval wardrobe rail, 30 × 15 mm. Take the lengths: many shops cut it for you.'
  ),
  'RAIL-END': info(
    'rail-end',
    'Rail holders',
    'A small cup on each side of the space. The rail drops into the pair.',
    'End supports for a 30 × 15 mm oval rail.'
  ),
  'JOIN-SCREW': info(
    'screw-small',
    'Wood screws, 4 × 30 mm',
    'They screw two cases side by side, and hold the wall strips. Just short enough not to come out the other side.',
    'Wood screws 4 × 30 mm, countersunk.'
  ),
  MAGNET: info(
    'magnet',
    'Magnetic catches',
    'They hold a panel in place that you can still pull off by hand.',
    'Magnetic door catches with their metal plates.'
  ),
  'VENT-GRILLE': info(
    'grille',
    'Air grilles',
    'Slotted covers that let air and warmth through.',
    'Ventilation grilles, about 400 × 60 mm, aluminium or plastic.'
  ),
  'ANTI-TIP': info(
    'restraint',
    'Wall safety brackets',
    'They tie the top of the case to the wall, so it can never tip forward onto anyone.',
    'Furniture anti-tip brackets (restraint angles).'
  ),
  [profiles.hinge.sku]: info(
    'hinge',
    'Hidden door hinges',
    'Each hinge sits in a round hole on the inside of the door and closes it softly.',
    'Blum inset hinge 71B3750, soft-close, 110°.'
  ),
  [profiles.hinge.plate]: info('plate', 'Hinge plates', 'Small plates screwed inside the case. The hinges clip onto them.', 'Blum mounting plate 173H7100.'),
  'HINGE-SCREW': info(
    'screw-tiny',
    'Tiny screws for the hinges, 3.5 × 15 mm',
    'They fix the hinges into the doors and the plates into the case.',
    'Chipboard screws 3.5 × 15 mm.'
  ),
  PULL: info('pull', 'Door handles', 'One handle for each door, with its screws.', 'Cabinet handle, 96 mm between the screw holes.'),
  'RECESSED-PULL': info(
    'flush-pull',
    'Flat finger pulls',
    'They sit flat in a sliding door, so the two doors can slide past each other.',
    'Flush pulls for sliding doors.'
  ),
  [profiles.slide.sku]: info(
    'slide-kit',
    'Sliding door kit',
    'Tracks, wheels, guides and screws for one pair of sliding doors.',
    'Hettich SlideLine 12 kit, item 9111010.'
  ),
  'SL-PROFILE': info('track', 'Sliding door tracks', 'Aluminium rails top and bottom that the doors run in. You cut them to length.', kit),
  'SL-ROLLER': info('runner', 'Sliding door wheels', 'Two under each door. They roll along the bottom track.', kit),
  'SL-GUIDE': info('guide', 'Sliding door top guides', 'Two on top of each door. They keep it in its top track.', kit),
  'SL-GUIDE-SCREW': info('screw-tiny', 'Screws for the top guides', 'They fix the guides to the top of each door.', kit),
  'SL-RUNNER-SCREW': info('screw-tiny', 'Screws for the wheels', 'They fix the wheels under each door.', kit),
  'SL-PROFILE-SCREW': info('screw-small', 'Screws for the tracks', 'They fix the tracks to the top and bottom of the case.', kit)
}

/** The plain words for one line of the shopping list. Boards and Ina brackets are worked out from their names. */
export function supplyInfo(sku: string, purchase?: Pick<Purchase, 'name'>): SupplyInfo {
  if (sku.startsWith('STOCK-')) {
    const t = Number(sku.split('-').at(-1))
    const material = purchase?.name.split(' · ')[0] ?? 'Plywood'
    const size = purchase?.name.split(' · ')[2]
    if (t <= 9)
      return info(
        'back-sheet',
        'Thin sheet for the back, ' + fmt(t) + ' mm',
        'Screwed onto the back of the case. It is what keeps the case square.',
        material + ', ' + fmt(t) + ' mm thick' + (size ? ', a full sheet of ' + size + ' mm' : '') + '.'
      )
    return info(
      'sheet',
      material + ' sheet, ' + fmt(t) + ' mm',
      'The big board every part is cut from.',
      material + ', ' + fmt(t) + ' mm thick' + (size ? ', a full sheet of ' + size + ' mm' : '') + '. Ask if they will cut it for you.'
    )
  }
  const bracket = profiles.brackets.find(b => b.sku === sku)
  if (bracket)
    return info(
      'bracket',
      'Wall brackets, ' + bracket.depth + ' mm deep',
      'Steel L-shapes screwed to the wall. The shelf rests on them, holding up to ' + bracket.kg + ' kg each.',
      'Element System Ina shelf bracket ' + bracket.height + ' × ' + bracket.depth + ', white (' + sku + ').'
    )
  return WORDS[sku] ?? info('screw-short', purchase?.name ?? sku, '', purchase?.name ?? sku)
}

/** Every SKU the plain words cover by name, for the tests. */
export const namedSkus = Object.keys(WORDS)

/** How a line of the shopping list is bought, in a sentence: "Buy 2 packs of 25", "In the kit", "Choose at the shop". */
export function buyText(p: Purchase): { buy: string; use: string } {
  if (p.sku === 'WALL-UNKNOWN') return { buy: 'Choose at the shop', use: 'for ' + p.required + ' ' + (p.required === 1 ? 'hole' : 'holes') }
  if (p.packs === 0 && p.supplied > 0) return { buy: 'In the kit', use: 'you use ' + p.required }
  if (p.unit === 'sheet') return { buy: 'Buy ' + p.packs + ' ' + (p.packs === 1 ? 'sheet' : 'sheets'), use: '' }
  if (p.unit === 'kit') return { buy: 'Buy ' + p.packs + ' ' + (p.packs === 1 ? 'kit' : 'kits'), use: '' }
  if (p.pack === 1) return { buy: 'Buy ' + p.packs, use: p.supplied ? p.supplied + ' more come in the kit' : '' }
  return {
    buy: 'Buy ' + p.packs + ' ' + (p.packs === 1 ? 'pack' : 'packs') + ' of ' + p.pack,
    use: 'you use ' + (p.required - p.supplied) + (p.supplied ? ', ' + p.supplied + ' more come in the kit' : '')
  }
}
