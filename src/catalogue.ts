import type { Supply } from './model'

export const references = {
  brackets: 'https://www.element-system.com/fileadmin/media/kataloge_flyer/31500-1246_Konsolen_EN.pdf',
  bracketVariants: 'https://element-system.com/en/product-overview/shelf-cantilever-brackets/wall-fasteners/cantilever-brackets/cantilever-bracket-ina.html',
  hinge: 'https://publications.blum.com/2022/catalogue/en/74/',
  inset: 'https://publications.blum.com/2026/catalogue/en/71/',
  plates: 'https://publications.blum.com/2026/catalogue/en/146/',
  hingeCount: 'https://publications.blum.com/2022/catalogue/en/706/',
  slide: 'https://hta-diy.hettich.com/en-de/sliding-folding/slideline-bottom-running/slideline-12',
  kit: 'https://web.hettich.com/fileadmin/media/DIY/FL_916122300_Tipp_STB_SlideLine12_Web_it.pdf'
}
export type Profiles = {
  brackets: { sku: string; depth: number; height: number; kg: number; wallHoles: number; boardHoles: number }[]
  hinge: {
    sku: string
    plate: string
    maxWidth: number
    minT: number
    maxT: number
    side: number
    top: number
    bottom: number
    meeting: number
    setback: number
    angle: number
    cup: number
    boreDepth: number
    boreEdge: number
    plateOffset: number
    limits: { height: number; mass: number; count: number }[]
    fittingMass: number
  }
  slide: {
    sku: string
    maxTrack: number
    maxMass: number
    minT: number
    maxT: number
    end: number
    overlap: number
    drop: number
    setback: number
    lanePitch: number
    axisOffset: number
    axesFollowThickness: boolean
    fittingInset: number
    minLeafWidth: number
    stop: number
    fittingMass: number
    supplied: { sku: string; count: number }[]
  }
}
export const profiles: Profiles = {
  brackets: [
    { sku: '10928-00000', depth: 100, height: 75, kg: 20, wallHoles: 2, boardHoles: 2 },
    { sku: '10928-00004', depth: 150, height: 125, kg: 20, wallHoles: 2, boardHoles: 2 },
    { sku: '10928-00008', depth: 200, height: 150, kg: 20, wallHoles: 2, boardHoles: 2 },
    { sku: '10928-00012', depth: 250, height: 200, kg: 20, wallHoles: 2, boardHoles: 2 },
    { sku: '10928-00016', depth: 300, height: 250, kg: 30, wallHoles: 2, boardHoles: 2 },
    { sku: '10928-00019', depth: 350, height: 300, kg: 30, wallHoles: 2, boardHoles: 2 }
  ],
  hinge: {
    sku: '71B3750',
    plate: '173H7100',
    maxWidth: 600,
    minT: 16,
    maxT: 24,
    side: 2,
    top: 2,
    bottom: 2,
    meeting: 2,
    setback: 70,
    angle: 110,
    cup: 35,
    boreDepth: 13,
    boreEdge: 5,
    plateOffset: 38.5,
    limits: [
      { height: 1000, mass: 7, count: 2 },
      { height: 1500, mass: 12, count: 3 },
      { height: 2000, mass: 17, count: 4 },
      { height: 2500, mass: 22, count: 5 }
    ],
    fittingMass: 0.24
  },
  slide: {
    sku: '9111010',
    maxTrack: 2000,
    maxMass: 25,
    minT: 13,
    maxT: 24,
    end: 0,
    overlap: 20,
    drop: 10,
    setback: 71,
    lanePitch: 19,
    axisOffset: 6.5,
    axesFollowThickness: true,
    fittingInset: 100,
    minLeafWidth: 240,
    stop: 0,
    fittingMass: 0.35,
    supplied: [
      { sku: 'SL-PROFILE', count: 4 },
      { sku: 'SL-ROLLER', count: 4 },
      { sku: 'SL-GUIDE', count: 4 },
      { sku: 'SL-GUIDE-SCREW', count: 8 },
      { sku: 'SL-RUNNER-SCREW', count: 12 },
      { sku: 'SL-PROFILE-SCREW', count: 36 }
    ]
  }
}
const supply = (sku: string, name: string, pack = 1, unit = 'pc', note?: string, rule?: string): Supply => ({ sku, name, pack, unit, note, rule })
const kit = (sku: string) => 'Supplied with 9111010: ' + (profiles.slide.supplied.find(s => s.sku === sku)?.count ?? 0) + ' per kit'
export const supplies = Object.fromEntries(
  [
    ...profiles.brackets.map(b =>
      supply(
        b.sku,
        'Element System Ina ' + b.height + ' × ' + b.depth,
        1,
        'pc',
        undefined,
        'Deepest variant not deeper than the board. Per board: the most of 2, 1 + ⌈(width − 2 × end overhang) ÷ planning span⌉ and ⌈(board + design load) ÷ ' +
          b.kg +
          ' kg⌉.'
      )
    ),
    supply(
      'WALL-UNKNOWN',
      'Wall fixing • select to suit wall',
      1,
      'point',
      'Bracket or restraint template locates each fixing. Confirm substrate and fastener capacity.',
      '2 per bracket (its wall holes) and 1 per case restraint.'
    ),
    supply('WALL-TIMBER', 'Structural timber fixing (verify embedment)', 10, 'pc', undefined, '2 per bracket (its wall holes) and 1 per case restraint.'),
    supply(
      'BOARD-SCREW',
      'Short board screw Ø4 × 16',
      20,
      'pc',
      undefined,
      '2 per bracket, 2 per fixed-shelf angle, 2 per restraint angle and 4 per leg plate.'
    ),
    supply(
      'CASE-SCREW',
      'Confirmat Ø5 × 40',
      20,
      'pc',
      undefined,
      '2 per side-to-top/base joint, 2 per divider end, 4 per rear rail and 4 per plinth cross rail.'
    ),
    supply(
      'BASE-SCREW',
      'Wood screw Ø4 × 40',
      20,
      'pc',
      undefined,
      'Down through the case base into the plinth front and back rails: about every 300 mm, at least 2 a rail.'
    ),
    supply(
      'SHIM',
      'Plastic levelling shims, assorted 1–5 mm',
      20,
      'pc',
      'Slide them under the plinth where the floor dips.',
      '2 under each plinth cross rail, front and back.'
    ),
    supply('LEG', 'Adjustable cabinet leg, set to the base height', 4, 'pc', undefined, '2 under each side and divider, front and back.'),
    supply('PLINTH-CLIP', 'Kick board clip', 4, 'pc', undefined, '1 per front leg.'),
    supply('BACK-SCREW', 'Back screw Ø3 × 20', 25, 'pc', undefined, '2 × ⌈height ÷ 150⌉ + 2 × ⌈width ÷ 150⌉ around the back perimeter.'),
    supply('SHELF-ANGLE', 'Fixed shelf corner angle, 20 × 20 mm', 4, 'pc', undefined, '4 per fixed shelf, 2 on each supporting face.'),
    supply('PIN-5', 'Shelf support pin Ø5', 12, 'pc', undefined, '4 per adjustable shelf, 2 on each supporting face.'),
    supply('RAIL', 'Oval wardrobe rail 30 × 15 mm, cut to length', 1, 'pc', undefined, '1 per hanging space, as long as the bay is wide less 4 mm.'),
    supply('RAIL-END', 'Oval rail end support 30 × 15 mm', 2, 'pc', undefined, '2 per rail, one on each side of the bay.'),
    supply('JOIN-SCREW', 'Wood screw Ø4 × 30', 20, 'pc', undefined, 'Side to side between two cases: 8 on a tall case, 6 on a low one. 4 to 6 per wall strip.'),
    supply('MAGNET', 'Magnetic catch with plate', 4, 'pc', undefined, '4 per lift-out panel, one near each corner.'),
    supply('VENT-GRILLE', 'Ventilation grille 400 × 60 mm', 2, 'pc', undefined, '2 per radiator panel, low and high, and 1 over a covered air vent.'),
    supply('ANTI-TIP', 'Furniture restraint angle', 2, 'pc', undefined, '1 per side panel under the top.'),
    supply(
      '71B3750',
      'Blum inset BLUMOTION 110° • 71B3750',
      1,
      'pc',
      undefined,
      'Per leaf from the hinge-count guidance: 2 up to 1000 mm / 7 kg, 3 to 1500 mm / 12 kg, 4 to 2000 mm / 17 kg, 5 to 2500 mm / 22 kg.'
    ),
    supply('173H7100', 'Blum 0 mm cruciform plate • 173H7100', 1, 'pc', undefined, '1 per hinge.'),
    supply('HINGE-SCREW', 'Hinge and plate screw Ø3.5 × 15', 20, 'pc', undefined, '2 per mounting plate and 2 per hinge cup.'),
    supply('PULL', '96 mm pull with fixings', 1, 'pc', undefined, '1 per hinged leaf, on the edge opposite the hinges.'),
    supply('RECESSED-PULL', 'Flush pull with fixings', 1, 'pc', undefined, '1 per sliding leaf, clear of the overlap.'),
    supply('9111010', 'Hettich SlideLine 12 • 9111010', 1, 'kit', undefined, '1 per two-leaf run. Kit contents are deducted before buying extras.'),
    supply('SL-PROFILE', '2 m aluminium profile • cut to run', 1, 'pc', undefined, kit('SL-PROFILE') + '; 2 lower and 2 upper per run.'),
    supply('SL-ROLLER', 'SlideLine runner fitting', 1, 'pc', undefined, kit('SL-ROLLER') + '; 2 per leaf.'),
    supply('SL-GUIDE', 'SlideLine guide fitting', 1, 'pc', undefined, kit('SL-GUIDE') + '; 2 per leaf.'),
    supply('SL-GUIDE-SCREW', 'SlideLine guide fixing screw', 1, 'pc', undefined, kit('SL-GUIDE-SCREW') + '.'),
    supply('SL-RUNNER-SCREW', 'SlideLine runner fixing screw', 1, 'pc', undefined, kit('SL-RUNNER-SCREW') + '.'),
    supply('SL-PROFILE-SCREW', 'SlideLine countersunk profile screw', 1, 'pc', undefined, kit('SL-PROFILE-SCREW') + '; 4 × (1 + ⌈(run − 40) ÷ 250⌉) per run.')
  ].map(s => [s.sku, s])
)
export const recipe = {
  name: 'Screw-joined inset case',
  railHeight: 80,
  description:
    'Full-height sides, top and base between them. Confirmat joints in the side panels and through top/base into dividers. Fixed shelves screw to four underside corner angles. Removable shelves use four 5 mm pins. A perimeter-screwed applied back braces the case. Without it, fit an 80 mm rear rail in every bay or restrain both upper corners to a suitable wall. Restrain tall furniture to a suitable wall.'
}
