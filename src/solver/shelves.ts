import { recipe } from '../catalogue'
import { fmt, nextShelfId, round, type Shelf } from '../model'
import { jointZ, type Frame } from './carcass'
import type { Build } from './context'
import { fitInside, HANGER, insideFor, usualMix } from './inside'
import { clearCorner, clearDepth, ledge } from './openings'
import { box, EPS, MAX_LEVELS, tenth } from './shared'

/** Shelves and clear openings in each bay, from manual positions, a target count or the levels that fit. */
export function bayShelves(build: Build, { bays, frontBays, railTop }: Frame): void {
  const { i, p, d, r, t, H, D, lift, floor: base, cover, clearTop, clearH, bodyD, slideSetback } = build
  const { issue, suggest, add, hw, many, up } = build
  const sloped = cover.sloped
  // A level or flat-topped case the ceiling keeps lower than asked: making it taller cannot make room.
  const capped = !sloped && H < i.height - EPS
  const hinge = p.hinge
  const usual = i.inside === 'wardrobe' ? usualMix(d.bays.map(b => ({ width: b.width, depth: bodyD }))) : []
  for (const bay of d.bays) {
    const n = bay.id
    const config = i.bayRules[n] ?? {}
    const inside = insideFor(i, config, usual[n])
    if (inside) bay.inside = inside
    const mode = inside ? 'manual' : (config.mode ?? i.mode)
    const levels = config.levels ?? i.levels
    const hasDoor = frontBays.includes(bay)
    const front = hasDoor && i.doors === 'sliding' ? slideSetback : hasDoor && i.doors === 'hinged' ? hinge.setback : 0
    const railY = !i.back && r.brace === 'rail' ? railTop - recipe.railHeight : Infinity
    const minOpening = inside ? 0 : (config.itemHeight ?? (r.itemHeight || (mode === 'auto' ? 200 : 0))) + r.hand
    const pitch = r.grid > 0 && mode !== 'manual' ? Math.ceil((minOpening + t - EPS) / r.grid) * r.grid : minOpening + t
    const max = Math.max(0, Math.min(MAX_LEVELS, 1 + Math.floor((clearH - minOpening + EPS) / pitch)))
    if (mode === 'target' && (!Number.isInteger(levels) || levels < 1 || levels > MAX_LEVELS)) {
      issue('Bay ' + (n + 1) + ' storage levels', levels, '1–' + MAX_LEVELS, 'Enter a whole storage level count.', 'levels', '')
      const corrected = Math.max(1, Math.min(MAX_LEVELS, Math.round(levels)))
      if (config.levels === undefined) suggest({ levels: corrected }, 'levels')
      else suggest({ bayRules: { ...i.bayRules, [n]: { ...config, levels: corrected } } }, 'levels')
    }
    if (max === 0 || (mode === 'target' && levels > max)) {
      issue(
        'Bay ' + (n + 1) + ' storage levels',
        mode === 'auto' ? minOpening : levels,
        mode === 'auto' ? clearH : max,
        mode === 'auto' ? 'No compartment can fit the requested item with hand clearance.' : 'Shelf thickness and useful opening height exceed the case.',
        mode === 'auto' ? 'height' : 'levels',
        mode === 'auto' ? 'mm' : ''
      )
      if (max && mode !== 'auto') {
        if (config.levels === undefined) suggest({ levels: max }, 'levels')
        else suggest({ bayRules: { ...i.bayRules, [n]: { ...config, levels: max } } }, 'levels')
      }
      const want = mode === 'auto' ? 1 : Math.max(1, Math.ceil(levels))
      const required = lift + (want - 1) * pitch + minOpening + 2 * t
      suggest({ height: up(Math.max(H, required)) }, 'height')
    }
    const count = Math.min(MAX_LEVELS, Math.max(0, Math.floor(mode === 'auto' ? max - 1 : levels - 1)))
    const originals = [...i.shelves].sort((a, b) => a.y - b.y)
    let previousY = 0
    // A wardrobe bay is laid out around its rails. Over a radiator it starts on a shelf on top of the radiator's panel.
    const ground = ledge(build, bay)
    const raised = ground > base && clearTop - ground >= 700
    const from = raised ? round(ground + t) : base
    const usable = Math.min(bodyD, clearDepth(build, bay, from, clearTop)) - front
    const fitted = inside ? fitInside(inside, from, clearTop, t, usable, config.levels) : null
    if (fitted && raised) fitted.shelves.unshift({ y: from, fixed: true })
    const requested = fitted
      ? fitted.shelves.map((s, index) => ({ id: nextShelfId(index + 1), width: 0, depth: 0, y: s.y, fixed: s.fixed, reuse: false }) as Shelf)
      : mode === 'manual'
        ? i.shelves.filter(s => !config.omit?.includes(s.id)).map(s => ({ ...s, y: config.positions?.[s.id] ?? s.y }))
        : Array.from({ length: count }, (_, index) => {
            const s = originals[index]
            const delta = ((clearH + t) * (index + 1)) / (count + 1)
            const latest = clearH - minOpening - (count - index - 1) * pitch
            const offset = r.grid ? Math.max(previousY + pitch, Math.floor((Math.min(delta, latest) + EPS) / r.grid) * r.grid) : delta
            previousY = offset
            const y = base + offset
            return s ? { ...s, y: round(y) } : { id: 'AUTO' + (index + 1), width: 0, depth: 0, y: round(y), fixed: false, reuse: false }
          })
    if (mode !== 'manual' && i.shelves.some(s => s.reuse))
      issue('Reused boards', 'Automatic positions', 'Manual layout', 'Keep reused boards in manual layout.', 'levels', '')
    if (mode === 'auto' && max > 0)
      d.notes.push('Bay ' + (n + 1) + ' fits ' + max + ' storage ' + (max === 1 ? 'level' : 'levels') + ' at ' + fmt(minOpening) + ' mm minimum clear height.')
    const sorted = requested.sort((a, b) => a.y - b.y || a.id.localeCompare(b.id))
    // Rear rails take a board thickness off anything level with them; a slope limits what fits at height `reach`.
    // A shelf cut back to clear the slope is taken down to a whole millimetre.
    const clippedDepth = (from: number, to: number, reach = to) => {
      const full = bodyD - front - (to > railY + EPS && from < railTop - EPS ? t : 0),
        under = Math.min(cover.reach(reach), clearDepth(build, bay, from, to)) - front
      return round(under < full - EPS ? Math.floor(under + EPS) : full)
    }
    bay.shelfDepth = round(bodyD - front)
    let floor = base
    const appendOpening = (ceiling: number, id: string) => {
      const height = round(ceiling - floor)
      const depth = clippedDepth(floor, ceiling, floor + minOpening)
      bay.openings.push({ y: floor, height, depth })
      if (height + EPS < minOpening && (mode === 'manual' || (max > 0 && (mode === 'auto' || levels <= max)))) {
        issue(id, height, minOpening, 'This compartment is below the requested clear height.', 'height')
        if (id === 'Bay ' + (n + 1)) suggest({ height: up(H + minOpening - height) }, 'height')
      }
      if (depth + EPS < r.itemDepth) {
        const behind = clearDepth(build, bay, floor, ceiling) < bodyD - EPS
        issue(
          id,
          depth,
          r.itemDepth,
          behind ? 'What is on the wall behind leaves too little depth for what it holds.' : 'Front fittings or rear bracing reduce usable depth.',
          'depth'
        )
        suggest({ depth: up(D + r.itemDepth - depth) }, 'depth')
      }
    }
    for (const s of sorted) {
      const id = n ? s.id + '-B' + (n + 1) : s.id
      const fit = s.fixed || s.reuse ? 0 : r.fit
      const a = round(bay.width - 2 * fit)
      const shelfT = s.reuse ? (s.reuseThickness ?? t) : t
      const maxDepth = clippedDepth(s.y - shelfT, s.y)
      const depth = s.reuse ? s.depth : (s.cutDepth ?? maxDepth)
      if (!s.reuse && s.cutDepth !== undefined && s.cutDepth > maxDepth + EPS) {
        issue(id, s.cutDepth, round(maxDepth), 'This shelf depth exceeds the available opening.', 'depth')
        suggest({ depth: up(D + s.cutDepth - maxDepth) }, 'depth')
      }
      if (mode === 'manual' && !inside && r.grid && !s.fixed && !s.reuse) {
        const gridY = round(base + r.grid * Math.round((s.y - base) / r.grid))
        if (Math.abs(gridY - s.y) > EPS) {
          issue(id, s.y, gridY, 'Adjustable shelf elevation does not match the pin grid.', 'levels')
          if (gridY - shelfT >= floor && gridY <= clearTop)
            suggest({ bayRules: { ...i.bayRules, [n]: { ...config, positions: { ...config.positions, [s.id]: gridY } } } }, 'levels')
        }
      }
      if (s.y - shelfT < floor - EPS || s.y > clearTop + EPS) {
        issue(
          id,
          s.y,
          fmt(floor + shelfT) + '–' + fmt(clearTop),
          sloped && s.y > clearTop
            ? 'The sloped top leaves no room for this shelf.'
            : capped && s.y > clearTop
              ? 'The ceiling keeps the case at ' + fmt(H) + ' mm, which leaves no room for this shelf.'
              : 'Shelf elevation intersects an adjacent part.',
          'height'
        )
        if (s.y > clearTop && !sloped && !capped) suggest({ height: up(s.y + t) }, 'height')
        if (s.y > clearTop && (sloped || capped) && mode === 'manual' && !inside)
          suggest({ bayRules: { ...i.bayRules, [n]: { ...config, omit: [...(config.omit ?? []), s.id] } } }, 'levels')
      }
      if (a <= 0 || depth < 55) {
        issue(
          id,
          Math.min(a, depth),
          '55 mm support depth',
          sloped && depth < clippedDepth(s.y - shelfT, s.y, 0)
            ? 'The sloped top leaves only ' + fmt(Math.max(0, tenth(depth))) + ' mm of depth at this height. Lower or leave out this shelf.'
            : 'No board fits the shelf supports after fittings and clearances.',
          'depth'
        )
        if (!s.reuse && s.cutDepth === undefined && depth < 55) suggest({ depth: up(D + 55 - depth) }, 'depth')
        if (sloped && mode === 'manual' && !inside) suggest({ bayRules: { ...i.bayRules, [n]: { ...config, omit: [...(config.omit ?? []), s.id] } } }, 'levels')
        continue
      }
      if (s.reuse && (Math.abs(s.width - a) > EPS || depth > maxDepth + EPS || n > 0)) {
        issue(
          id,
          fmt(s.width) + ' × ' + fmt(depth),
          fmt(a) + ' × ≤ ' + fmt(maxDepth),
          'Locked existing board requires a matching bay and enough depth.',
          'width',
          ''
        )
        if (n === 0 && Math.abs(s.width - a) > EPS) suggest({ width: round((s.width + 2 * fit + t) * bays + t) }, 'width')
        if (depth > maxDepth + EPS) suggest({ depth: up(D + depth - maxDepth) }, 'depth')
        if (bays > 1) suggest({ bays: 1 }, 'bays')
      }
      appendOpening(s.y - shelfT, id)
      floor = s.y
      const x = round(bay.x + fit)
      const sides = [n ? 'D' + n : 'F-L', n === bays - 1 ? 'F-R' : 'D' + (n + 1)]
      const rear = round(front + depth)
      // The rear support moves forward at an end whose back corner is cut away for something on the wall.
      const holes = [bay.x, bay.x + bay.width - 60].map(at => jointZ(front, round(clearCorner(build, at, at + 60, s.y - shelfT, s.y, rear))))
      const fixed = !!(s.fixed || s.reuse)
      const underside = s.y - shelfT
      add(
        id,
        'Shelf',
        s.fixed || s.reuse ? 'Fixed shelf' : 'Adjustable shelf',
        box(x, s.y - shelfT, front, s.reuse ? s.width : a, shelfT, depth),
        s.reuse ? s.width : a,
        depth,
        {
          bay: n,
          shelfId: fitted ? undefined : s.id,
          existing: s.reuse,
          t: shelfT,
          drilling: fixed
            ? 'Underside: transfer holes from angles at both ends, ' +
              [...new Set(holes.map(zs => zs.map(z => fmt(z - front)).join(', ')))].join(' (left) and ') +
              (holes[0][1] === holes[1][1] ? '' : ' (right)') +
              ' mm from front.'
            : 'No board drilling. Four pins support the underside.'
        }
      )
      sides.forEach((side, j) => {
        const joining = d.parts.find(part => part.id === side)
        if (joining)
          joining.drilling +=
            ' ' +
            id +
            ': ' +
            (fixed
              ? 'set angle top flush with underside ' + fmt(underside - lift) + ' mm up'
              : 'Ø5 × 8 pin centres ' + fmt(underside - lift - 2.5) + ' mm up') +
            ', ' +
            holes[j].map(fmt).join(', ') +
            ' mm from case front on bay ' +
            (n + 1) +
            ' face.'
        holes[j].forEach((z, k) => {
          const fastener = id + '-S' + j + k
          if (fixed) {
            hw(fastener, 'SHELF-ANGLE', [id, side], { box: box(j ? bay.x + bay.width - 20 : bay.x, underside - 20, z - 5, 20, 20, 10), assemblyOnly: true })
            many(fastener + '-SC', 'BOARD-SCREW', [id, side], 2)
          } else hw(fastener, 'PIN-5', [id, side], { box: box(j ? bay.x + bay.width - 9 : bay.x, underside - 5, z - 2.5, 9, 5, 5) })
        })
      })
    }
    appendOpening(clearTop, 'Bay ' + (n + 1))
    d.levels += bay.openings.length
    if (!fitted) continue
    // Rails run across the bay, in the middle of the depth a hanger has.
    if (fitted.rails.length) {
      const z = round(front + usable / 2)
      bay.rails = fitted.rails.map(rail => ({ y: round(rail.y), z, drop: round(rail.drop) }))
      fitted.rails.forEach((rail, k) => {
        const id = 'RAIL' + (n + 1) + (k ? '-' + (k + 1) : '')
        const sides = [n ? 'D' + n : 'F-L', n === bays - 1 ? 'F-R' : 'D' + (n + 1)]
        const length = round(bay.width - 4)
        hw(id, 'RAIL', sides, { box: box(bay.x + 2, rail.y - 15, z - 7.5, length, 30, 15), note: 'Cut to ' + fmt(length) + ' mm.' })
        sides.forEach((side, j) => {
          hw(id + '-E' + (j + 1), 'RAIL-END', [side], { box: box(j ? bay.x + bay.width - 12 : bay.x, rail.y - 22, z - 12, 12, 44, 24) })
          many(id + '-E' + (j + 1) + '-SC', 'BOARD-SCREW', [side], 3, { note: 'Rail support screws' })
          const panel = d.parts.find(part => part.id === side)
          if (panel)
            panel.drilling +=
              ' ' + id + ': rail support centred ' + fmt(round(rail.y - lift)) + ' mm up, ' + fmt(z) + ' mm from front on bay ' + (n + 1) + ' face.'
        })
      })
      if (usable < HANGER.good)
        d.notes.push(
          'Bay ' +
            (n + 1) +
            ' has ' +
            fmt(Math.floor(usable)) +
            ' mm for hangers; a wide coat needs ' +
            HANGER.good +
            ' mm, so broad shoulders will brush the doors.'
        )
    } else if (inside !== 'shelves')
      d.notes.push('Bay ' + (n + 1) + ' is too ' + (usable < HANGER.least ? 'shallow' : 'low') + ' for a hanging rail, so it gets shelves for folded clothes.')
  }
}
