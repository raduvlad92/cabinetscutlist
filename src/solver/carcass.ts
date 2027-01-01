import { recipe } from '../catalogue'
import { ceilingAt, ceilingValid } from '../ceiling'
import { fmt, round, type Bay, type Part } from '../model'
import { autoBays, levelFront } from './bays'
import type { Build } from './context'
import { box, EPS, MAX_BAYS, tenth } from './shared'

/** A top panel: the depth it covers and the height of its centre line at depth z. */
type Top = { id: string; from: number; to: number; y: (z: number) => number }

/** What the carcass hands on to the fronts, dividers and shelves. */
export type Frame = {
  /** Number of bays. */
  bays: number
  /** The bays that get a front. */
  frontBays: Bay[]
  /** Underside of the top at the back, where rear rails sit. */
  railTop: number
  /** The top panel over depth z. */
  topAt: (z: number) => Top
}

/** Two joint positions on a panel from `from` to `to`: 37 mm in from each end, less on a short panel. */
export const jointZ = (from: number, to: number) => {
  const edge = Math.min(37, round((to - from) / 3))
  return [round(from + edge), round(to - edge)]
}

/** Check the case against its limits and settle the bay count, which may be chosen automatically. */
function caseLimits(build: Build): number {
  const { input, i, p, lostScope, d, m, t, space, W, H, D, lift, floor, cover, clearW, bodyD, issue, suggest, bound } = build
  bound('width', W, 2 * t + 80, space.width || Infinity, 'Case')
  const c = i.ceiling
  const underSlope = c.slope === 'back' && ceilingValid(c)
  // A plain box that stands at the ceiling's lowest point, at the wall, with the slope rising over the case.
  const flatTop = underSlope && !cover.sloped && c.top === 'flat' && H >= Math.floor(ceilingAt(c, 0) - c.gap + 1e-6) && ceilingAt(c, D) > ceilingAt(c, 0) + EPS
  if (cover.sloped && H < lift + 2 * t + 80)
    issue('Case', H, lift + 2 * t + 80, 'The sloped ceiling leaves too little height at the front of the case.', 'height')
  else if (flatTop && H < lift + 2 * t + 80)
    issue(
      'Case',
      H,
      lift + 2 * t + 80,
      'A flat top stays under the ceiling where it meets the wall, ' +
        fmt(round(ceilingAt(c, 0))) +
        ' mm up: too low for a case. Make the shelf on top less deep, or let the top follow the slope.',
      'height'
    )
  else bound('height', H, lift + 2 * t + 80, space.height || Infinity, 'Case')
  if (cover.sloped && cover.under(bodyD) < floor + 40)
    issue(
      'Case back',
      round(cover.top(bodyD)),
      round(lift + 2 * t + 40 + cover.rise - t),
      'The ceiling is too low at the wall for the base and the sloped top. Measure the ceiling again or make the case shallower.',
      'depth'
    )
  if (cover.sloped)
    d.notes.push(
      'Sloped ceiling: the case is ' +
        fmt(H) +
        ' mm tall at the front and ' +
        fmt(tenth(cover.top(bodyD))) +
        ' mm at the back. ' +
        (cover.kink > 0
          ? 'The top stays level for ' + fmt(tenth(cover.kink)) + ' mm' + (levelFront(i, p) ? ' for the track' : '') + ', then a second panel'
          : 'The top') +
        ' follows the ' +
        fmt(i.ceiling.angle) +
        '° slope ' +
        fmt(i.ceiling.gap) +
        ' mm under the ceiling.' +
        (c.top === 'flat' && cover.kink > 0
          ? ' The level part is an open shelf with ' + fmt(Math.max(0, Math.floor(ceilingAt(c, D) - H + EPS))) + ' mm up to the ceiling at the front.'
          : '')
    )
  else if (flatTop)
    d.notes.push(
      'Flat top under the sloped ceiling: the case stops at ' +
        fmt(H) +
        ' mm, ' +
        fmt(c.gap) +
        ' mm under the ceiling at the wall, so nothing is cut at an angle. Its top is an open shelf with ' +
        fmt(Math.max(0, Math.floor(ceilingAt(c, D) - H + EPS))) +
        ' mm up to the slope at the front.'
    )
  else if (underSlope)
    d.notes.push(
      H < i.height
        ? 'The level ceiling limits this case to ' + fmt(H) + ' mm: ' + fmt(i.ceiling.height) + ' mm less the ' + fmt(i.ceiling.gap) + ' mm gap.'
        : 'The ceiling clears this case: it is ' + fmt(round(ceilingAt(i.ceiling, 0))) + ' mm high at the wall.'
    )
  bound('depth', D, Math.max(90, 3 * t) + (i.back ? m.back : 0), space.depth || Infinity, 'Case')
  const auto = i.bayMode === 'auto' ? autoBays(i, p) : null
  const bays = auto ? auto.count : i.bays
  d.bayCount = bays
  if (auto && auto.count > 1)
    d.notes.push(
      'Bays (Auto): ' +
        auto.count +
        ' — ' +
        auto.reasons.join('; ') +
        '. ' +
        (auto.count - 1 === 1 ? 'A centred full-depth partition divides' : auto.count - 1 + ' equally spaced full-depth partitions divide') +
        ' the case into ' +
        auto.count +
        ' clear openings of ' +
        fmt(round((clearW - (auto.count - 1) * t) / auto.count)) +
        ' mm.'
    )
  if (!Number.isInteger(bays) || bays < 1 || bays > MAX_BAYS) {
    issue('Bays', bays, '1–' + MAX_BAYS, 'Enter a whole bay count.', 'bays', '')
    suggest({ bays: Math.max(1, Math.min(MAX_BAYS, Math.round(bays))) }, 'bays')
  }
  if (lostScope && input.scope !== 'all') d.notes.push('Fronts cover the whole case: bay ' + (input.scope + 1) + ' is no longer there.')
  if (t < 16 || t > 25) issue('Case joints', t, '16–25', 'The confirmat recipe requires these panel thicknesses.')
  return bays
}

/** Sides, top panels and base with their joints; under a slope the sides and the top follow it. */
function shell({ i, d, t, W, H, lift, cover, clearW, bodyD, add, hw }: Build) {
  const sloped = cover.sloped
  const backTop = sloped ? tenth(cover.top(bodyD)) : H
  const slopeNote = sloped
    ? 'Angled top edge: ' +
      fmt(H) +
      ' mm at the front, ' +
      fmt(backTop) +
      ' mm at the back' +
      (cover.kink > 0 ? ', level for the first ' + fmt(tenth(cover.kink)) + ' mm' : '') +
      '; ' +
      fmt(i.ceiling.angle) +
      '° slope.'
    : undefined
  const sideShape: Part['shape'] = sloped
    ? { axis: 'x', profile: [[0, lift], [bodyD, lift], [bodyD, backTop], ...(cover.kink > 0 ? [[cover.kink, H] as [number, number]] : []), [0, H]] }
    : undefined
  // Top panels with the depth they cover. Under a slope a level strip (if any) is followed by a sloped panel.
  const tops: { id: string; from: number; to: number; y: (z: number) => number }[] = []
  add('F-L', 'Side', 'Left side', box(0, lift, 0, t, H - lift, bodyD), H - lift, bodyD, {
    shape: sideShape,
    cut: slopeNote,
    drilling: 'Outside face: top and base joints, see the joint list for positions.'
  })
  add('F-R', 'Side', 'Right side', box(W - t, lift, 0, t, H - lift, bodyD), H - lift, bodyD, {
    shape: sideShape,
    cut: slopeNote,
    drilling: 'Outside face: top and base joints, see the joint list for positions.'
  })
  if (!sloped || cover.kink > 0) {
    const depth = sloped ? cover.kink : bodyD
    add('F-T', 'Top', sloped ? 'Level top' : 'Top', box(t, H - t, 0, clearW, t, depth), clearW, depth, {
      drilling: 'Centre edge pilot at both ends; transfer paired joint positions from sides.'
    })
    tops.push({ id: 'F-T', from: 0, to: depth, y: () => H - t / 2 })
  }
  if (sloped) {
    const from = cover.kink,
      high = round(cover.top(from)),
      id = cover.kink > 0 ? 'F-TS' : 'F-T'
    const length = tenth((bodyD - from) / Math.cos((cover.angle * Math.PI) / 180))
    add(id, 'Top', 'Sloped top', box(t, round(backTop - cover.rise), from, clearW, round(high - backTop + cover.rise), round(bodyD - from)), clearW, length, {
      shape: {
        axis: 'x',
        profile: [
          [from, high],
          [bodyD, backTop],
          [bodyD, round(backTop - cover.rise)],
          [from, round(high - cover.rise)]
        ]
      },
      cut: 'Bevel both ends ' + fmt(i.ceiling.angle) + '° so they stand plumb; ' + fmt(length) + ' mm measured along the slope.',
      drilling: 'Centre edge pilot at both ends; transfer paired joint positions from sides.'
    })
    tops.push({ id, from, to: bodyD, y: z => cover.top(z) - cover.rise / 2 })
  }
  add('F-B', 'Base', 'Base', box(t, lift, 0, clearW, t, bodyD), clearW, bodyD, {
    drilling: 'Centre edge pilot at both ends; transfer paired joint positions from sides.'
  })
  const topAt = (z: number) => tops.find(top => z <= top.to + EPS) ?? tops.at(-1)!
  for (const panel of [...tops, { id: 'F-B', from: 0, to: bodyD, y: () => lift + t / 2 }]) {
    const positions = jointZ(panel.from, panel.to)
    for (const side of ['F-L', 'F-R']) {
      positions.forEach((z, n) =>
        hw(side + '-' + panel.id + '-' + (n + 1), 'CASE-SCREW', [side, panel.id], {
          box: box(side === 'F-L' ? -2 : W - 3, panel.y(z) - 3, z - 3, 5, 6, 6),
          assemblyOnly: true
        })
      )
      d.parts.find(part => part.id === side)!.drilling +=
        ' ' +
        panel.id +
        ': joint centres ' +
        positions.map(z => fmt(round(z)) + ' mm from front at ' + fmt(round(panel.y(z) - lift)) + ' mm up').join(' and ') +
        '.'
    }
  }
  return { tops, topAt }
}

/** The applied back, in panels when it is larger than a sheet; without a back, a note on the rear rails. */
function appliedBack(build: Build, bays: number, bayWidth: number, tops: Top[]) {
  const { i, d, m, r, t, W, H, D, lift, cover, bodyD, add, many } = build
  const sloped = cover.sloped
  if (i.back) {
    // The back sits behind the case, where the ceiling is lowest: it never stands above the ceiling at the wall.
    const underCeiling = i.ceiling.slope === 'back' ? Math.floor(ceilingAt(i.ceiling, 0) - i.ceiling.gap) : Infinity
    const backH = round(Math.min(H, sloped ? round(cover.top(D)) : H, underCeiling) - lift)
    // Thin back stock may be turned on the sheet. A back larger than a sheet both ways is made in
    // panels that meet on the centre line of a divider.
    const sheetL = m.stockLength - 2 * m.trim,
      sheetW = m.stockWidth - 2 * m.trim
    const joints: number[] = []
    if (!((backH <= sheetL && W <= sheetW) || (backH <= sheetW && W <= sheetL))) {
      const widest = backH <= sheetW ? sheetL : sheetW
      const centres = Array.from({ length: bays - 1 }, (_, n) => round(t + (n + 1) * (bayWidth + t) - t / 2))
      let from = 0
      while (W - from > widest + EPS) {
        const next = centres.filter(c => c > from + EPS && c - from <= widest + EPS).at(-1)
        if (next === undefined) break
        joints.push(next)
        from = next
      }
    }
    const edges = [0, ...joints, W]
    const backs = edges.slice(1).map((x1, n) => {
      const id = joints.length ? 'F-K' + (n + 1) : 'F-K'
      add(
        id,
        'Back',
        joints.length ? 'Applied back, panel ' + (n + 1) : 'Applied back',
        box(edges[n], lift, bodyD, x1 - edges[n], backH, m.back),
        backH,
        round(x1 - edges[n]),
        {
          t: m.back,
          grain: 'Either',
          drilling:
            'Rear face perimeter: centre screw line on each case member; maximum 150 mm spacing.' +
            (joints.length ? ' Panels meet on the centre line of a divider.' : '')
        }
      )
      return id
    })
    if (joints.length)
      d.notes.push('The back is larger than one sheet, so it is made in ' + backs.length + ' panels that meet on the centre line of a divider.')
    many('F-K', 'BACK-SCREW', [...backs, 'F-L', 'F-R', ...tops.map(top => top.id), 'F-B'], 2 * backs.length * Math.ceil(backH / 150) + 2 * Math.ceil(W / 150))
  } else if (r.brace === 'rail') d.notes.push('Rear rails brace the open back and occupy ' + fmt(t) + ' mm of depth in the upper ' + recipe.railHeight + ' mm.')
}

/** Heights a plinth or a set of legs can sensibly have, mm. */
export const BASE_HEIGHT = { min: 50, max: 250 }
/** Leg footprint and how far a leg stands in from the board edges around it, mm. */
const LEG = { size: 40, inset: 5 }

/**
 * What the case stands on. A plinth is a ladder frame of board strips: a front rail set back for toes, a back
 * rail, and a cross rail under each side and divider, so every upright bears straight down onto it. It is
 * levelled on the floor with shims before the case goes on. Legs stand under the base panel at each side and
 * divider, front and back, and a kick board clips to the front ones.
 */
function standing(build: Build): void {
  const { i, d, t, W, D, lift, clearW, bodyD, issue, add, hw, many } = build
  const backClear = build.place.backClear
  const base = i.base
  if (base.kind === 'floor') return
  const name = base.kind === 'plinth' ? 'Plinth' : 'Legs'
  const setback = base.setback
  if (lift < BASE_HEIGHT.min || lift > BASE_HEIGHT.max)
    issue(
      name,
      lift,
      BASE_HEIGHT.min + '–' + BASE_HEIGHT.max,
      base.kind === 'plinth' ? 'Make the plinth between 50 and 250 mm tall.' : 'Cabinet legs come between 50 and 250 mm tall.'
    )
  // Room behind the front rail or kick board: cross rails need some length, legs their footprint front and back.
  const room = base.kind === 'plinth' ? D - backClear - 2 * t - 50 : bodyD - t - 2 * (LEG.size + LEG.inset) - 10
  if (setback < 0 || setback > room) {
    issue(
      name,
      setback,
      '0–' + fmt(Math.max(0, Math.floor(room))),
      'Set the ' + (base.kind === 'plinth' ? 'front rail' : 'kick board') + ' back less, or make the case deeper.'
    )
    return
  }
  if (lift <= 0) return
  // One support line under each side and divider, from left to right.
  const lines = [{ x: 0 }, ...d.parts.filter(p => p.role === 'Divider').map(p => ({ x: p.box.x })), { x: W - t }]
  const centres = lines.map(line => round(line.x + t / 2))
  const basePanel = d.parts.find(p => p.id === 'F-B')!
  if (base.kind === 'plinth') {
    const back = round(D - backClear - t)
    const length = round(back - setback - t)
    const pilots =
      'at ' + fmt(round(lift / 3)) + ' and ' + fmt(round((2 * lift) / 3)) + ' mm up, centres ' + centres.map(fmt).join(', ') + ' mm from the left end'
    add('P-F', 'Plinth', 'Plinth front rail', box(0, 0, setback, W, lift, t), W, lift, {
      grain: 'Along length',
      drilling: 'Two confirmat pilots into each cross rail ' + pilots + '. Countersink the heads: caps hide them on the front.'
    })
    add('P-K', 'Plinth', 'Plinth back rail', box(0, 0, back, W, lift, t), W, lift, {
      grain: 'Along length',
      drilling: 'Two confirmat pilots into each cross rail ' + pilots + '.'
    })
    lines.forEach((line, n) => {
      const id = 'P-' + (n + 1)
      add(id, 'Plinth', 'Plinth cross rail', box(line.x, 0, setback + t, t, lift, length), length, lift, {
        grain: 'Along length',
        drilling: 'Centre edge pilot at both ends; transfer the positions from the front and back rails.'
      })
      for (const rail of ['P-F', 'P-K']) many(id + '-' + rail, 'CASE-SCREW', [rail, id], 2, { assemblyOnly: true })
      many(id + '-SHIM', 'SHIM', [id], 2)
    })
    // The case is screwed down through its base panel into the front and back rails.
    const per = Math.max(2, Math.ceil(clearW / 300))
    const xs = Array.from({ length: per }, (_, k) => round(((k + 0.5) * clearW) / per))
    for (const rail of ['P-F', 'P-K']) many('F-B-' + rail, 'BASE-SCREW', ['F-B', rail], per)
    basePanel.drilling +=
      ' Plinth: Ø4 clearance holes, ' +
      fmt(round(setback + t / 2)) +
      ' and ' +
      fmt(round(back + t / 2)) +
      ' mm from the front, at ' +
      xs.map(fmt).join(', ') +
      ' mm from the left end, to screw down into the front and back rails.'
    return
  }
  // Legs: just behind the kick board and just in front of the back edge, under each side and divider.
  const zs = [round(setback + t + LEG.inset), round(bodyD - LEG.inset - LEG.size)]
  const legX = lines.map((line, n) => (n === 0 ? t + LEG.inset : n === lines.length - 1 ? W - t - LEG.inset - LEG.size : line.x + t / 2 - LEG.size / 2))
  add('P-F', 'Plinth', 'Kick board', box(0, 0, setback, W, lift, t), W, lift, {
    grain: 'Along length',
    drilling: 'Back face: a clip plate for each front leg, centres ' + legX.map(x => fmt(round(x + LEG.size / 2))).join(', ') + ' mm from the left end.'
  })
  legX.forEach((x, n) =>
    zs.forEach((z, k) => {
      const id = 'LEG-' + (n + 1) + (k ? 'K' : 'F')
      hw(id, 'LEG', ['F-B'], { box: box(x, 0, z, LEG.size, lift, LEG.size) })
      many(id + '-SC', 'BOARD-SCREW', ['F-B'], 4, { note: 'Leg plate screws' })
      if (!k) hw(id + '-CLIP', 'PLINTH-CLIP', ['P-F'])
    })
  )
  basePanel.drilling +=
    ' Underside: leg plates centred ' +
    legX.map(x => fmt(round(x + LEG.size / 2 - t))).join(', ') +
    ' mm from the left end, ' +
    zs.map(z => fmt(round(z + LEG.size / 2))).join(' and ') +
    ' mm from the front.'
}

/**
 * A case is put together lying on its back and then stood up, which sweeps its diagonal through the room.
 * Where the room height is known and the case would catch the ceiling, say so, and how tall a plinth would
 * let it stand up (the case is then shorter, and the plinth goes in first).
 */
function headroom({ i, d, H, D, lift, space }: Build): void {
  const c = i.ceiling
  const room = space.height > 0 ? space.height : c.slope === 'back' && c.beyond === 'level' && ceilingValid(c) ? c.height : 0
  if (!room) return
  const clear = room - 10
  const sweep = Math.hypot(H - lift, D)
  if (sweep < clear) return
  const plinth = D < clear ? Math.ceil(H - Math.sqrt(clear ** 2 - D ** 2)) : Infinity
  d.notes.push(
    'Too tall to stand up from its back: the case is ' +
      fmt(Math.ceil(sweep)) +
      ' mm corner to corner and the room ' +
      fmt(room) +
      ' mm high. Assemble it standing where it goes' +
      (plinth <= BASE_HEIGHT.max && plinth > lift
        ? ', or stand it on a plinth at least ' + fmt(Math.max(BASE_HEIGHT.min, plinth)) + ' mm tall: the case itself is then short enough to tip up.'
        : '.')
  )
}

/** Sides, tops, base, back or rear rails, dividers and bays. Null when no case can be built at all. */
export function carcass(build: Build): Frame | null {
  const { i, d, r, t, W, H, floor, cover, clearW, clearH, bodyD, wallSku } = build
  const { issue, suggest, add, hw, many, down, up } = build
  const sloped = cover.sloped
  const bays = caseLimits(build)
  const buildable = clearW > 0 && clearH > 0 && bodyD > 0 && Number.isInteger(bays) && bays >= 1 && bays <= MAX_BAYS
  if (!buildable) return null
  const bayWidth = (clearW - (bays - 1) * t) / bays
  const minBay = Math.max(80, 2 * r.fit + 40)
  const upperSpan = r.span
  if (bayWidth > upperSpan + EPS || bayWidth < minBay) {
    const tooWide = bayWidth > upperSpan
    issue(
      'Bay 1 clear span',
      round(bayWidth),
      tooWide ? upperSpan : minBay,
      tooWide ? 'Side-supported shelves need an intermediate support.' : 'Bay too narrow for this recipe.',
      tooWide ? 'width' : 'bays'
    )
    const n = tooWide ? Math.ceil((W - t) / (upperSpan + t)) : Math.floor((W - t) / (minBay + t))
    if (n >= 1 && n <= MAX_BAYS && n !== bays) suggest({ bays: n }, 'bays')
    suggest({ width: tooWide ? down(bays * (upperSpan + t) + t) : up(bays * (minBay + t) + t) }, 'width')
  }
  const { tops, topAt } = shell(build)
  appliedBack(build, bays, bayWidth, tops)
  for (const id of ['F-L', 'F-R']) {
    hw(id + '-TIP', 'ANTI-TIP', [id, topAt(bodyD).id])
    hw(id + '-TIP-W', wallSku, [id, topAt(bodyD).id])
    many(id + '-TIP-B', 'BOARD-SCREW', [id, topAt(bodyD).id], 2)
  }
  for (let n = 1; n < bays; n++) {
    const id = 'D' + n
    add(id, 'Divider', 'Divider ' + n, box(t + n * bayWidth + (n - 1) * t, floor, 0, t, clearH, bodyD), clearH, bodyD, {
      drilling: 'Centre edge pilot at top and bottom; transfer paired fixing positions from case panels.'
    })
  }
  // Rear rails sit under the top at the back, which is lower under a slope.
  const railTop = sloped ? round(cover.under(bodyD)) : H - t
  for (let n = 0; n < bays; n++) {
    const bay: Bay = { id: n, x: round(t + n * (bayWidth + t)), width: round(bayWidth), openings: [], shelfDepth: bodyD }
    d.bays.push(bay)
    if (!i.back && r.brace === 'rail' && bay.width > 0) {
      const id = 'R' + (n + 1)
      add(
        id,
        'Brace rail',
        'Rear brace rail',
        box(bay.x, railTop - recipe.railHeight, bodyD - t, bay.width, recipe.railHeight, t),
        bay.width,
        recipe.railHeight,
        {
          bay: n,
          drilling: 'Centre edge pilot, 20 mm from upper and lower ends.' + (sloped ? ' Plane the top edge to the ' + fmt(i.ceiling.angle) + '° slope.' : '')
        }
      )
      many(id + '-JOINT', 'CASE-SCREW', [id, n ? 'D' + n : 'F-L', n === bays - 1 ? 'F-R' : 'D' + (n + 1)], 4)
    }
  }
  if (!i.back && r.brace === 'rail' && railTop - recipe.railHeight < floor + 40)
    issue(
      'Rear brace rail',
      round(railTop - t),
      recipe.railHeight + 40,
      'The ceiling is too low at the back for a rear rail. Fit the applied back instead.',
      'height'
    )
  standing(build)
  headroom(build)
  const frontBays = d.bays.filter(b => i.scope === 'all' || i.scope === b.id)
  return { bays, frontBays, railTop, topAt }
}

/** Set dividers back behind a continuous sliding run, shape them to a sloped top and joint them in. */
export function fitDividers(build: Build, { topAt }: Frame): void {
  const { i, d, m, t, H, lift, floor, cover, clearTop, clearW, bodyD, slideSetback, hw } = build
  const sloped = cover.sloped
  const continuousRun = d.runs.find(run => i.scope === 'all' && d.bays.length > 1 && run.width === clearW)
  if (continuousRun)
    for (const part of d.parts.filter(part => part.role === 'Divider')) {
      part.box.z = slideSetback
      part.box.d = round(bodyD - slideSetback)
      part.b = part.box.d
      part.blankB = round(part.b - m.edge)
      part.drilling += ' Front edge set back ' + fmt(slideSetback) + ' mm behind the continuous lanes.'
    }
  for (const divider of d.parts.filter(part => part.role === 'Divider')) {
    const z0 = divider.box.z,
      z1 = round(divider.box.z + divider.box.d)
    // Under a slope the divider's top edge follows the underside of the top panels.
    if (sloped && cover.under(z1) < clearTop - EPS) {
      const u = (z: number) => tenth(cover.under(z))
      const profile: [number, number][] =
        cover.kink > 0 && cover.meet > z0
          ? [
              [z0, floor],
              [z1, floor],
              [z1, u(z1)],
              [cover.meet, round(H - t)],
              [z0, round(H - t)]
            ]
          : [
              [z0, floor],
              [z1, floor],
              [z1, u(z1)],
              [z0, u(z0)]
            ]
      const high = Math.max(...profile.map(v => v[1]))
      divider.shape = { axis: 'x', profile }
      divider.box.h = round(high - floor)
      divider.a = divider.box.h
      divider.blankA = divider.box.h
      divider.cut =
        'Angled top edge: ' +
        fmt(round(high - floor)) +
        ' mm at the front, ' +
        fmt(round(u(z1) - floor)) +
        ' mm at the back; ' +
        fmt(i.ceiling.angle) +
        '° slope.'
    }
    const positions = jointZ(z0, z1)
    divider.drilling += ' Pilot axes ' + positions.map(n => fmt(n - divider.box.z)).join(', ') + ' mm from divider front edge.'
    for (const panel of ['F-T', 'F-B']) {
      positions.forEach((z, n) => {
        const end = panel === 'F-T' ? topAt(z) : { id: 'F-B', y: () => lift - 1.5 }
        d.parts.find(part => part.id === end.id)!.drilling +=
          ' ' +
          divider.id +
          ': through the ' +
          (panel === 'F-T' ? 'top' : 'bottom') +
          ' face, ' +
          fmt(divider.box.x) +
          ' mm from left end, ' +
          fmt(z) +
          ' mm from front.'
        hw(divider.id + '-' + panel + '-' + (n + 1), 'CASE-SCREW', [divider.id, end.id], {
          box: box(divider.box.x + t / 2 - 3, panel === 'F-T' ? (sloped ? cover.top(z) : H) : lift - 3, z - 3, 6, 3, 6),
          assemblyOnly: true
        })
      })
    }
  }
}
