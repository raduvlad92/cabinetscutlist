import { fmt, round, type Design, type Door } from '../model'
import { pull } from '../shapes'
import type { Frame } from './carcass'
import type { Build } from './context'
import { box, EPS, MAX_BAYS } from './shared'

/** Hinged leaves for each bay with a front: one leaf or a pair, with hinges, plates, screws and pulls. */
export function hingedFronts(build: Build, { bays, frontBays }: Frame): void {
  const { i, p, d, m, r, t, space, W, H, lift, floor, cover, clearH, panelMass } = build
  const { issue, suggest, add, hw, many, down, up } = build
  const hinge = p.hinge
  if (i.doors === 'hinged')
    for (const bay of frontBays) {
      // Under a sloping top an inset leaf must clear the slope at its back face, one thickness in.
      const bH = round((cover.sloped ? Math.floor(cover.under(t) * 10) / 10 - floor : clearH) - hinge.top - hinge.bottom)
      const cap = Math.min(hinge.maxWidth, r.doorWidth)
      const countOptions = i.leaves === 'auto' ? [1, 2] : [i.leaves]
      const swingCap = space.swing || Infinity
      const widths = countOptions.map(count => ({ count, width: round((bay.width - 2 * hinge.side - (count - 1) * hinge.meeting) / count) }))
      const maxWidth = Math.min(cap, swingCap - t)
      const pick =
        widths.find(
          v => v.width > 100 && v.width <= maxWidth + EPS && hinge.limits.some(l => bH <= l.height && panelMass(v.width, bH) + hinge.fittingMass <= l.mass)
        ) ?? widths.at(-1)!
      if (pick.width > maxWidth || pick.width <= 100) {
        issue(
          'Bay ' + (bay.id + 1) + ' hinged front',
          pick.width,
          pick.width <= 100 ? '> 100' : round(maxWidth),
          pick.width <= 100
            ? 'Leaf cannot fit the specified cup and pull.'
            : swingCap - t < cap
              ? 'Measured room is too small for the hinge swing.'
              : 'Leaf exceeds the selected width cap.',
          'width'
        )
        const bayCap = pick.count * maxWidth + 2 * hinge.side + (pick.count - 1) * hinge.meeting
        if (maxWidth > 100) suggest({ width: down(bays * (bayCap + t) + t) }, 'width')
        if (i.scope === 'all' && bays < MAX_BAYS) suggest({ bays: bays + 1 }, 'bays')
      }
      if (t < hinge.minT || t > hinge.maxT)
        issue('Hinge front', t, hinge.minT + '–' + hinge.maxT, 'Front thickness is outside the supported inset setup.', 'doors')
      const mass = panelMass(pick.width, bH) + hinge.fittingMass
      const limit = hinge.limits.find(l => bH <= l.height && mass <= l.mass)
      if (!limit || bH < 200) {
        const end = hinge.limits.at(-1)!
        issue(
          'Bay ' + (bay.id + 1) + ' hinged front',
          fmt(bH) + ' mm / ' + fmt(mass) + ' kg',
          '200–' + end.height + ' mm / ≤ ' + end.mass + ' kg',
          'Hinge-count guidance cannot support this leaf.',
          'height',
          ''
        )
        const maxH = Math.min(end.height, ((end.mass - hinge.fittingMass) * 1e9) / (Math.max(1, pick.width) * t * m.density))
        suggest({ height: bH < 200 ? up(lift + 200 + 2 * t + hinge.top + hinge.bottom) : down(lift + maxH + 2 * t + hinge.top + hinge.bottom) }, 'height')
      }
      if (pick.count === 2 && i.leaves === 'auto')
        d.notes.push(
          'Bay ' +
            (bay.id + 1) +
            ' uses a hinged pair: one leaf would be ' +
            fmt(widths[0].width) +
            ' mm wide, over the ' +
            fmt(round(maxWidth)) +
            ' mm ' +
            (swingCap - t < cap ? 'measured swing room' : maxWidth === hinge.maxWidth ? 'hinge leaf limit' : 'leaf width preference') +
            '.'
        )
      bay.opening = bay.width
      bay.access = Math.max(0, bay.width - pick.count * 12)
      if (bay.access < r.access) {
        issue('Bay ' + (bay.id + 1) + ' access', round(bay.access), r.access, 'Hinges reduce the useful clear opening.', 'width')
        suggest({ width: up(bays * (r.access + pick.count * 12 + t) + t) }, 'width')
      }
      for (let n = 0; n < pick.count; n++) {
        if (pick.width <= 0 || bH <= 0) continue
        // Auto handing mirrors single leaves about the middle of the case, so neighbours open apart.
        const single = i.handing !== 'auto' ? i.handing : bay.x + bay.width / 2 > W / 2 + EPS ? 'right' : 'left'
        const hand = pick.count === 2 ? (n === 0 ? 'left' : 'right') : single
        const id = 'H' + (bay.id + 1) + '-' + (n + 1)
        const x = bay.x + hinge.side + n * (pick.width + hinge.meeting)
        const pivot = hand === 'left' ? x : x + pick.width
        const count = limit?.count ?? 0
        const bores = Array.from({ length: count }, (_, j) => round(90 + (j * (bH - 180)) / Math.max(1, count - 1) + (bay.id % 2 ? 9 : -9)))
        // Hinge cups sit 90 mm in from each end: a short leaf would put them on top of each other.
        const shortest = 180 + (count - 1) * (hinge.cup + 15)
        if (count > 1 && bH < shortest - EPS) {
          issue(
            'H' + (bay.id + 1) + '-' + (n + 1),
            bH,
            shortest,
            'The leaf is too short for ' + count + ' hinges. Make the case taller or leave this opening open.',
            'height'
          )
          suggest({ height: up(H + shortest - bH) }, 'height')
        }
        const mount = hand === 'left' ? (bay.id ? 'D' + bay.id : 'F-L') : bay.id === bays - 1 ? 'F-R' : 'D' + (bay.id + 1)
        const direction = hand === 'left' ? 'left' : 'right'
        add(id, 'Door', direction === 'left' ? 'Left hinged leaf' : 'Right hinged leaf', box(x, floor + hinge.bottom, 0, pick.width, bH, t), bH, pick.width, {
          bay: bay.id,
          drilling:
            'Inside face: Ø' +
            hinge.cup +
            ' × ' +
            hinge.boreDepth +
            ' cup, centre ' +
            fmt(hinge.boreEdge + hinge.cup / 2) +
            ' mm from ' +
            direction +
            ' edge, centres ' +
            bores.map(fmt).join(', ') +
            ' mm from bottom; use 45/9.5 screw template. Pull on opposite edge.'
        })
        const panel = d.parts.find(part => part.id === mount)
        if (panel)
          panel.drilling +=
            ' ' +
            id +
            ': plate on bay ' +
            (bay.id + 1) +
            ' face, ' +
            fmt(hinge.plateOffset + t) +
            ' mm from front; paired holes ±16 mm at ' +
            bores.map(v => fmt(v + t + hinge.bottom)).join(', ') +
            ' mm above base datum.'
        d.doors.push({ id, run: bay.id + 1, lane: 0, hand, mass: round(mass), openX: x, travel: 0, angle: hinge.angle, pivot })
        many(id + '-H', hinge.sku, [id, mount], count)
        bores.forEach((bore, j) =>
          hw(id + '-P-' + (j + 1), hinge.plate, [id, mount], {
            box: box(hand === 'left' ? bay.x : bay.x + bay.width - 3, bore + floor + hinge.bottom - 16, hinge.plateOffset + t - 8, 3, 32, 16),
            assemblyOnly: true
          })
        )
        many(id + '-PS', 'HINGE-SCREW', [mount], count * 2, { note: 'Mounting plate screws' })
        many(id + '-CS', 'HINGE-SCREW', [id], count * 2, { note: 'Hinge cup screws' })
        hw(id + '-PULL', 'PULL', [id])
      }
    }
}

/** Note and limit leaves hinged on the two faces of one divider, which meet when both are opened. */
export function meetingLeaves({ p, d, clashes }: Build, { bays }: Frame): void {
  const hinge = p.hinge
  // Leaves hinged on the two faces of one divider swing toward each other once past 90°.
  for (let n = 1; n < bays; n++) {
    const left = d.doors.find(door => door.hand === 'right' && d.parts.find(part => part.id === door.id)?.bay === n - 1)
    const right = d.doors.find(door => door.hand === 'left' && d.parts.find(part => part.id === door.id)?.bay === n)
    if (!left || !right) continue
    const angle = clashes ? meetAngle(d, left, right, hinge.angle) : null
    if (angle === null) continue
    left.limit = { angle, with: right.id }
    right.limit = { angle, with: left.id }
    d.notes.push(
      left.id +
        ' and ' +
        right.id +
        ' hinge on both faces of D' +
        n +
        ': opened together they meet at about ' +
        fmt(angle) +
        '°. Open one at a time, or give each column a single leaf.'
    )
  }
}

/**
 * The angle at which two leaves hinged on the faces of one divider touch when opened together, found by
 * turning their plan outlines (leaf and pull) a tenth of a degree at a time. Null if they never touch.
 */
function meetAngle(d: Design, a: Door, b: Door, max: number): number | null {
  const [first, second] = [closedLeaf(d, a), closedLeaf(d, b)]
  const touching = (deg: number) => {
    const other = openedLeaf(second, deg)
    return openedLeaf(first, deg).some(p => other.some(q => !apart(p, q)))
  }
  return firstTouch(touching, max)
}

type P = [number, number]
export const planRect = (x0: number, x1: number, z0: number, z1: number): P[] => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1]
]
/** A leaf and its pull as plan rectangles in the closed position. */
export function closedLeaf(d: Design, door: Door) {
  const part = d.parts.find(p => p.id === door.id)!,
    box = part.box,
    handle = pull(d, part)
  const rects = [planRect(box.x, box.x + box.w, 0, box.d)]
  if (handle) rects.push(planRect(handle.x - handle.width / 2, handle.x + handle.width / 2, handle.kind === 'bar' ? -24 - handle.width : -1, 0))
  return { rects, pivot: door.pivot, sign: door.hand === 'left' ? -1 : 1 }
}
/** Those rectangles with the leaf opened by `deg` degrees. */
export function openedLeaf(door: ReturnType<typeof closedLeaf>, deg: number) {
  const s = (door.sign * deg * Math.PI) / 180,
    cos = Math.cos(s),
    sin = Math.sin(s)
  return door.rects.map(r => r.map(([x, z]): P => [door.pivot + (x - door.pivot) * cos - z * sin, (x - door.pivot) * sin + z * cos]))
}
/** Whether two convex plan outlines are apart. */
export const apart = (p: P[], q: P[]) =>
  [p, q].some(poly =>
    poly.some((v, i) => {
      const w = poly[(i + 1) % poly.length],
        nx = w[1] - v[1],
        nz = v[0] - w[0]
      let pMin = Infinity,
        pMax = -Infinity,
        qMin = Infinity,
        qMax = -Infinity
      for (const u of p) {
        const k = u[0] * nx + u[1] * nz
        if (k < pMin) pMin = k
        if (k > pMax) pMax = k
      }
      for (const u of q) {
        const k = u[0] * nx + u[1] * nz
        if (k < qMin) qMin = k
        if (k > qMax) qMax = k
      }
      return pMax < qMin + 0.01 || qMax < pMin + 0.01
    })
  )
/** The largest angle up to `max` a leaf opens to before `touching` says it meets something; null when nothing is in the way. */
export function firstTouch(touching: (deg: number) => boolean, max: number): number | null {
  // Coarse steps find the first contact, bisection narrows it, and the last tenth of a degree is walked.
  if (touching(0)) return 0
  let free = 0,
    hit = -1
  for (let deg = 2; deg < max && hit < 0; deg += 2) {
    if (touching(deg)) hit = deg
    else free = deg
  }
  if (hit < 0) {
    if (!touching(max)) return null
    hit = max
  }
  while (hit - free > 0.1) {
    const mid: number = (free + hit) / 2
    if (touching(mid)) hit = mid
    else free = mid
  }
  let tenths = Math.floor(free * 10)
  while (tenths <= max * 10 && !touching(tenths / 10)) tenths++
  return Math.max(0, (tenths - 1) / 10)
}
