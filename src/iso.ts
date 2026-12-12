import { fmt, type Box, type Design, type Hardware, type Part, type Shape } from './model'
import { ceilingProfile, ceilingValid } from './ceiling'
import { ina, openBox, pull } from './shapes'

export type V = [number, number, number]
export type Material = { light: [number, number, number]; shadow: [number, number, number]; stroke: string; width: number }
/** `flat` marks detail drawn on a face (holes, pulls) that takes no selection outline. */
export type Face = { pts: V[]; m: Material; grain?: boolean; n?: V; flat?: boolean }
/** `axes` are the solid's face directions, used to find a plane that separates two solids. */
export type Solid = { key: string; faces: Face[]; decals: Face[]; lo: V; hi: V; depth: number; axes: V[]; pts: V[]; part?: Part; hardware?: Hardware }

// A true orthographic camera: 30° to the right of square-on and 18° above. x runs to the right,
// y up and z from the front face toward the wall, so the camera sees front, top and right-hand faces.
const YAW = (30 * Math.PI) / 180,
  PITCH = (18 * Math.PI) / 180
export const CAMERA: V = [Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), -Math.cos(YAW) * Math.cos(PITCH)]
const LIGHT: V = (() => {
  const l: V = [0.25, 0.85, -0.55],
    n = Math.hypot(...l)
  return [l[0] / n, l[1] / n, l[2] / n]
})()
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const screenX = (p: V) => p[0] * Math.cos(YAW) + p[2] * Math.sin(YAW)
export const screenY = (p: V) => p[0] * Math.sin(YAW) * Math.sin(PITCH) - p[1] * Math.cos(PITCH) - p[2] * Math.cos(YAW) * Math.sin(PITCH)
const far = (p: V) => -dot(p, CAMERA)

export const MATERIALS = {
  wood: { light: [238, 207, 156], shadow: [146, 102, 58], stroke: '#8f6438', width: 0.9 },
  back: { light: [226, 191, 140], shadow: [140, 98, 56], stroke: '#8f6438', width: 0.8 },
  leaf: { light: [246, 216, 172], shadow: [158, 116, 70], stroke: '#8f6438', width: 0.9 },
  steel: { light: [212, 218, 228], shadow: [96, 108, 128], stroke: '#56637a', width: 0.7 },
  white: { light: [250, 251, 252], shadow: [150, 158, 174], stroke: '#5f6a7e', width: 0.8 },
  alu: { light: [226, 231, 238], shadow: [118, 128, 144], stroke: '#6b778c', width: 0.6 },
  pull: { light: [150, 156, 168], shadow: [52, 57, 66], stroke: '#3c424d', width: 0.6 },
  hole: { light: [86, 94, 108], shadow: [60, 66, 78], stroke: 'none', width: 0 }
} satisfies Record<string, Material>

/** Newell normal of a planar polygon, oriented by its winding. */
function normal(pts: V[]): V {
  const n: V = [0, 0, 0]
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]
    n[0] += (p[1] - q[1]) * (p[2] + q[2])
    n[1] += (p[2] - q[2]) * (p[0] + q[0])
    n[2] += (p[0] - q[0]) * (p[1] + q[1])
  })
  const l = Math.hypot(...n) || 1
  return [n[0] / l, n[1] / l, n[2] / l]
}

/** Lambert shade of a face seen by the camera, mixed between the material's shadow and light colours. */
export function shade(face: Face, floor = 0.06) {
  let n = face.n ?? normal(face.pts)
  if (dot(n, CAMERA) < 0) n = [-n[0], -n[1], -n[2]]
  const f = Math.min(1, Math.max(floor, -0.13 + 1.39 * dot(n, LIGHT)))
  const c = face.m.light.map((l, i) => Math.round(face.m.shadow[i] + (l - face.m.shadow[i]) * f))
  return 'rgb(' + c.join(',') + ')'
}

/** The six faces of a box with outward normals. */
export function boxFaces(b: Box, m: Material, grain = false): Face[] {
  const { x, y, z } = b,
    X = x + b.w,
    Y = y + b.h,
    Z = z + b.d
  return [
    {
      n: [0, 0, -1],
      pts: [
        [x, y, z],
        [X, y, z],
        [X, Y, z],
        [x, Y, z]
      ],
      m
    },
    {
      n: [0, 0, 1],
      pts: [
        [x, y, Z],
        [x, Y, Z],
        [X, Y, Z],
        [X, y, Z]
      ],
      m
    },
    {
      n: [0, 1, 0],
      pts: [
        [x, Y, z],
        [X, Y, z],
        [X, Y, Z],
        [x, Y, Z]
      ],
      m,
      grain
    },
    {
      n: [0, -1, 0],
      pts: [
        [x, y, z],
        [x, y, Z],
        [X, y, Z],
        [X, y, z]
      ],
      m
    },
    {
      n: [1, 0, 0],
      pts: [
        [X, y, z],
        [X, y, Z],
        [X, Y, Z],
        [X, Y, z]
      ],
      m
    },
    {
      n: [-1, 0, 0],
      pts: [
        [x, y, z],
        [x, Y, z],
        [x, Y, Z],
        [x, y, Z]
      ],
      m
    }
  ]
}
export const facing = (faces: Face[]) => faces.filter(f => dot(f.n!, CAMERA) > 1e-6)

/** Faces of a convex outline extruded through a panel (see `Shape`), with outward normals. */
export function prismFaces(shape: Shape, b: Box, m: Material, grain = false): Face[] {
  const [lo, hi] = shape.axis === 'x' ? [b.x, b.x + b.w] : [b.z, b.z + b.d]
  const at = (u: number, v: number, w: number): V => (shape.axis === 'x' ? [w, v, u] : [u, v, w])
  const dir = (u: number, v: number): V => (shape.axis === 'x' ? [0, v, u] : [u, v, 0])
  const area = shape.profile.reduce((sum, [u, v], n) => {
    const [u2, v2] = shape.profile[(n + 1) % shape.profile.length]
    return sum + u * v2 - u2 * v
  }, 0)
  // Walk the outline anticlockwise so each edge's outward normal is (dv, -du).
  const ring = area < 0 ? [...shape.profile].reverse() : shape.profile
  const axis: V = shape.axis === 'x' ? [1, 0, 0] : [0, 0, 1]
  const faces: Face[] = [
    { n: axis.map(c => -c) as V, pts: ring.map(([u, v]) => at(u, v, lo)), m },
    { n: axis, pts: ring.map(([u, v]) => at(u, v, hi)), m }
  ]
  ring.forEach(([u, v], n) => {
    const [u2, v2] = ring[(n + 1) % ring.length]
    const l = Math.hypot(u2 - u, v2 - v)
    if (l < 1e-9) return
    const normal = dir((v2 - v) / l, -(u2 - u) / l)
    faces.push({ n: normal, pts: [at(u, v, lo), at(u2, v2, lo), at(u2, v2, hi), at(u, v, hi)], m, grain: grain && normal[1] > 0.5 })
  })
  return faces
}
type P2 = [number, number]
/** Convex hull of screen points, anticlockwise (monotone chain). */
function hull(points: P2[]): P2[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (pts.length < 3) return pts
  const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: P2[] = [],
    upper: P2[] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower.at(-2)!, lower.at(-1)!, p) <= 0) lower.pop()
    lower.push(p)
  }
  for (const p of [...pts].reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2)!, upper.at(-1)!, p) <= 0) upper.pop()
    upper.push(p)
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}
/** Area shared by two convex outlines (Sutherland–Hodgman clipping). */
function overlapArea(a: P2[], b: P2[]): number {
  if (a.length < 3 || b.length < 3) return 0
  let out = a
  for (let i = 0; i < b.length && out.length; i++) {
    const [p, q] = [b[i], b[(i + 1) % b.length]]
    const inside = (v: P2) => (q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0]) >= 0
    const cut = (u: P2, v: P2): P2 => {
      const d1 = (q[0] - p[0]) * (u[1] - p[1]) - (q[1] - p[1]) * (u[0] - p[0]),
        d2 = (q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0])
      const t = d1 / (d1 - d2)
      return [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]
    }
    const next: P2[] = []
    out.forEach((v, n) => {
      const u = out[(n + out.length - 1) % out.length]
      if (inside(v)) {
        if (!inside(u)) next.push(cut(u, v))
        next.push(v)
      } else if (inside(u)) next.push(cut(u, v))
    })
    out = next
  }
  return (
    Math.abs(
      out.reduce((sum, v, n) => {
        const w = out[(n + 1) % out.length]
        return sum + v[0] * w[1] - w[0] * v[1]
      }, 0)
    ) / 2
  )
}
/** Distinct face directions of a solid, for the separating-plane test. */
const axesOf = (faces: Face[]): V[] =>
  faces.reduce<V[]>(
    (list, f) => {
      const n = f.n ?? normal(f.pts)
      return list.some(a => Math.abs(dot(a, n)) > 0.999) ? list : [...list, n]
    },
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1]
    ]
  )

/** The Ina bracket as the faces the camera can see, in back-to-front order. */
function bracketFaces(b: Box): { faces: Face[]; decals: Face[] } {
  const g = ina(b),
    m = MATERIALS.white
  const plate = g.wall - g.steel,
    rib = plate - g.rib,
    under = g.top - g.steel,
    ribX = g.cx + g.ribWidth / 2
  const leg: V[] = g.leg.map(([x, y]) => [x, y, plate])
  const legEdge: V[] = [
    [g.cx + g.root / 2, g.top, plate],
    [g.cx + g.tip / 2, g.bottom + g.tip / 2, plate],
    [g.cx + g.tip / 2, g.bottom + g.tip / 2, g.wall],
    [g.cx + g.root / 2, g.top, g.wall]
  ]
  const ribSide: V[] = (
    [
      [plate, under],
      [g.front + g.tip / 2, under],
      [g.front + g.tip, under - g.rib],
      [rib - g.fillet, under - g.rib],
      [rib, under - g.rib - g.fillet],
      [rib, g.bottom + g.tip],
      [plate, g.bottom + g.tip / 2]
    ] as [number, number][]
  ).map(([z, y]) => [ribX, y, z])
  const across = (y1: number, z1: number, y2: number, z2: number): V[] => [
    [g.cx - g.ribWidth / 2, y1, z1],
    [ribX, y1, z1],
    [ribX, y2, z2],
    [g.cx - g.ribWidth / 2, y2, z2]
  ]
  const armEdge: V[] = [
    [g.cx + g.tip / 2, under, g.front + g.tip / 2],
    [g.cx + g.root / 2, under, g.wall],
    [g.cx + g.root / 2, g.top, g.wall],
    [g.cx + g.tip / 2, g.top, g.front + g.tip / 2]
  ]
  const armTop: V[] = g.arm.map(([x, z]) => [x, g.top, z])
  const hole = (x: number, y: number, z: number, r: number, axis: 'y' | 'z'): Face => ({
    pts: Array.from({ length: 10 }, (_, n) => {
      const a = Math.cos((n * Math.PI) / 5) * r,
        c = Math.sin((n * Math.PI) / 5) * r
      return (axis === 'z' ? [x + a, y + c, z] : [x + a, y, z + c]) as V
    }),
    m: MATERIALS.hole,
    n: axis === 'z' ? [0, 0, -1] : [0, 1, 0],
    flat: true
  })
  // Listed back to front: the arm sits above and in front of the wall leg, so it is drawn last. Its top
  // face only shows when no board covers it, as in the step that locates the brackets.
  const faces: Face[] = [
    { pts: leg, m },
    ...g.holes.map(h => hole(h.x, h.y, plate - 0.1, h.r, 'z')),
    { pts: legEdge, m },
    { pts: ribSide, m },
    { pts: across(g.bottom + g.tip, rib, under - g.rib - g.fillet, rib), m },
    { pts: across(under - g.rib - g.fillet, rib, under - g.rib, rib - g.fillet), m },
    { pts: across(g.bottom + g.tip / 2, plate, g.bottom + g.tip, rib), m },
    { pts: armEdge, m },
    { pts: armTop, m },
    ...g.armHoles.map(h => hole(h.x, g.top, h.z, h.r, 'y'))
  ]
  return { faces, decals: [] as Face[] }
}

/** The room around furniture under a sloped ceiling, as surfaces to draw behind it. */
export type Room = { floor: V[]; wall: V[]; ceilings: { pts: V[]; above: boolean; sloped: boolean }[]; cut: V[]; label: V; text: string }

export type SceneOptions = {
  fronts: 'closed' | 'open' | 'hidden'
  bay?: number
  visible?: string[]
  fittings?: string[]
  hardwareVisible?: string[]
  outline?: Design
  /** Pulls boards (and fittings), by ID, this far out of place: the exploded view of a build step. */
  explode?: Record<string, V>
  /** Draws the scene turned half round, seen from behind: for the steps that fit a back. */
  behind?: boolean
  /** Draws the wall behind a case: for the steps that fix it there. */
  wallBehind?: boolean
}

/**
 * Everything the 3D view draws, in painter's order: solids for the visible parts and fittings, the wall
 * or floor they sit against, and the requested outline when an option is shown.
 */
export function isoScene(
  d: Design,
  { fronts, bay = 0, visible, fittings = [], hardwareVisible, outline, explode, behind = false, wallBehind = false }: SceneOptions
) {
  const wall = d.intent.form === 'wall'
  // Seen from behind, the scene turns half round about the middle of the case.
  const turnRound = (p: V): V => (behind ? [d.width - p[0], p[1], d.depth - p[2]] : p)
  /** Moves a solid's faces to where the step draws it: pulled out of place, and turned round. */
  const place = (faces: Face[], key: string): Face[] => {
    const o = explode?.[key]
    if (!o && !behind) return faces
    return faces.map(f => ({
      ...f,
      pts: f.pts.map(p => turnRound(o ? [p[0] + o[0], p[1] + o[1], p[2] + o[2]] : p)),
      n: f.n && (behind ? [-f.n[0], f.n[1], -f.n[2]] : f.n)
    }))
  }
  const parts = d.parts.filter(p => (p.role !== 'Door' || fronts !== 'hidden') && (!visible || visible.includes(p.id)))
  // In an exploded step a screw that joins a board being moved would float in the air, and so would a fitting whose
  // boards all move: the step's list shows them instead. Pins and angles stay on the still board they sit on.
  const floats = (h: Design['hardware'][number]) =>
    !!explode &&
    fittings.includes(h.id) &&
    !explode[h.id] &&
    (h.partIds.every(id => explode[id]) || (h.sku.includes('SCREW') && h.partIds.some(id => explode[id])))
  const hw = d.hardware.filter(h => h.box && (hardwareVisible ? hardwareVisible.includes(h.id) || fittings.includes(h.id) : !h.assemblyOnly) && !floats(h))
  const solids: Solid[] = []
  /** `all` lists every face of the solid (hidden ones too): their directions are the candidate separating axes. */
  const add = (key: string, faces: Face[], decals: Face[], part?: Part, hardware?: Hardware, all: Face[] = faces) => {
    const pts = [...all, ...faces, ...decals].flatMap(f => f.pts)
    if (!pts.length) return
    const lo: V = [0, 1, 2].map(i => Math.min(...pts.map(p => p[i]))) as V
    const hi: V = [0, 1, 2].map(i => Math.max(...pts.map(p => p[i]))) as V
    solids.push({
      key,
      faces,
      decals,
      lo,
      hi,
      depth: far([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]),
      axes: axesOf(all.filter(f => !f.flat)),
      pts,
      part,
      hardware
    })
  }

  for (const part of parts) {
    const b = part.box
    if (b.w <= 0 || b.h <= 0 || b.d <= 0) continue
    const door = d.doors.find(item => item.id === part.id)
    if (!door) {
      const m = part.role === 'Back' ? MATERIALS.back : MATERIALS.wood
      const grain = part.role === 'Shelf' || part.role === 'Top' || part.role === 'Base'
      const all = place(part.shape ? prismFaces(part.shape, b, m, grain) : boxFaces(b, m, grain), part.id)
      add(part.id, facing(all), [], part, undefined, all)
      continue
    }
    // Leaves: the open state swings hinged leaves about their hinge line and slides sliding leaves aside.
    const at = fronts === 'open' && !door.hand ? openBox(d, part, bay) : b
    // A leaf that would meet its neighbour on a shared divider is shown open as far as they allow.
    const swing = fronts === 'open' && door.hand ? ((door.hand === 'left' ? -1 : 1) * (door.limit?.angle ?? door.angle) * Math.PI) / 180 : 0
    const turn = (p: V): V => {
      if (!swing) return p
      const dx = p[0] - door.pivot
      return [door.pivot + dx * Math.cos(swing) - p[2] * Math.sin(swing), p[1], dx * Math.sin(swing) + p[2] * Math.cos(swing)]
    }
    const turnN = (n: V): V => [n[0] * Math.cos(swing) - n[2] * Math.sin(swing), n[1], n[0] * Math.sin(swing) + n[2] * Math.cos(swing)]
    const moved = (faces: Face[]) => faces.map(f => ({ ...f, pts: f.pts.map(turn), n: turnN(f.n!) }))
    const panel = place(moved(boxFaces(at, MATERIALS.leaf)), part.id)
    const leaf = facing(panel)
    const front = turnN([0, 0, -1])
    const outer = dot(behind ? [-front[0], front[1], -front[2]] : front, CAMERA) > 0.02
    const handle = pull(d, part, at)
    let decals: Face[] = []
    if (handle && outer) {
      if (handle.kind === 'bar') {
        const half = handle.length / 2,
          legAt = 48,
          r = handle.width / 2
        const legs = [-legAt, legAt].flatMap(o => boxFaces({ x: handle.x - 4, y: handle.y + o - 4, z: at.z - 24, w: 8, h: 8, d: 24 }, MATERIALS.pull))
        const bar = boxFaces(
          { x: handle.x - r, y: handle.y - half, z: at.z - 24 - handle.width, w: handle.width, h: handle.length, d: handle.width },
          MATERIALS.pull
        )
        decals = [...facing(moved(legs)), ...facing(moved(bar))]
      } else {
        const rx = handle.width / 2,
          ry = handle.length / 2
        const ring = (sx: number, sy: number, z: number): V[] =>
          Array.from({ length: 16 }, (_, n) => {
            const a = (n * Math.PI) / 8,
              e = Math.abs(Math.sin(a)) > 0.7 ? 1 : 0.92
            return [handle.x + Math.cos(a) * rx * sx * e, handle.y + Math.sin(a) * ry * sy, z] as V
          })
        decals = [
          { pts: ring(1, 1, at.z - 0.2).map(turn), m: MATERIALS.pull, n: turnN([0, 0, -1]) },
          { pts: ring(0.7, 0.86, at.z - 0.3).map(turn), m: MATERIALS.hole, n: turnN([0, 0, -1]) }
        ]
      }
    }
    add(part.id, leaf, place(decals, part.id), part, undefined, panel)
  }
  for (const item of hw) {
    const b = item.box!
    if (b.w <= 0 || b.h <= 0 || b.d <= 0) continue
    if (item.sku.startsWith('10928-')) {
      // The bracket is not convex, so its box stands in for it when ordering.
      const { faces, decals } = bracketFaces(b)
      add(
        item.id,
        place(faces, item.id),
        place(decals, item.id),
        undefined,
        item,
        place([...faces, ...boxFaces(b, MATERIALS.white)], item.id).map(f => ({ ...f, n: undefined, flat: true }))
      )
      const bracket = solids.at(-1)
      if (bracket)
        bracket.axes = [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1]
        ]
    } else {
      const all = place(boxFaces(b, item.sku === 'SL-PROFILE' ? MATERIALS.alu : MATERIALS.steel), item.id)
      add(item.id, facing(all), [], undefined, item, all)
    }
  }

  // Painter's order. Two solids that overlap on screen are ordered by a plane that separates them:
  // the one on the camera's side of that plane is drawn later. Candidate planes are the faces of
  // either solid; pairs with none fall back to their centres, and any cycle is broken at the
  // farthest remaining solid.
  const hulls = solids.map(s => hull(s.pts.map(p => [screenX(p), screenY(p)] as [number, number])))
  const bounds = hulls.map(h => [Math.min(...h.map(p => p[0])), Math.min(...h.map(p => p[1])), Math.max(...h.map(p => p[0])), Math.max(...h.map(p => p[1]))])
  const eps = 0.01
  const after: number[][] = solids.map(() => [])
  const before: { from: number; weight: number }[][] = solids.map(() => [])
  for (let a = 0; a < solids.length; a++)
    for (let b = a + 1; b < solids.length; b++) {
      const [p, q] = [bounds[a], bounds[b]]
      if (p[2] <= q[0] || q[2] <= p[0] || p[3] <= q[1] || q[3] <= p[1]) continue
      // Only solids whose outlines really overlap on screen need an order; touching ones do not.
      const weight = overlapArea(hulls[a], hulls[b])
      if (weight < 1) continue
      const A = solids[a],
        B = solids[b]
      let order = 0
      for (const axis of [...A.axes, ...B.axes]) {
        const toward = dot(axis, CAMERA)
        if (Math.abs(toward) < 1e-6) continue
        const span = (pts: V[]) => {
          let lo = Infinity,
            hi = -Infinity
          for (const p of pts) {
            const v = dot(p, axis)
            if (v < lo) lo = v
            if (v > hi) hi = v
          }
          return [lo, hi]
        }
        const [aLo, aHi] = span(A.pts),
          [bLo, bHi] = span(B.pts)
        // B lies on the +axis side of A: it is nearer when the camera looks from that side.
        if (aHi <= bLo + eps) {
          order = toward > 0 ? -1 : 1
          break
        }
        if (bHi <= aLo + eps) {
          order = toward > 0 ? 1 : -1
          break
        }
      }
      if (!order) order = A.depth >= B.depth ? -1 : 1
      const [first, second] = order < 0 ? [a, b] : [b, a]
      after[first].push(second)
      before[second].push({ from: first, weight })
    }
  // Interlocking parts can overlap in a cycle (a leaf in front of the sloped top, in front of a rail,
  // in front of a divider, in front of the leaf). The cycle is broken where the overlap is smallest.
  const ordered: Solid[] = []
  const done = solids.map(() => false)
  const waiting = (i: number) => before[i].filter(e => !done[e.from])
  while (ordered.length < solids.length) {
    let pick = -1,
      cost = Infinity
    for (let i = 0; i < solids.length; i++) {
      if (done[i]) continue
      const c = waiting(i).reduce((sum, e) => sum + e.weight, 0)
      if (c < cost - 1e-9 || (Math.abs(c - cost) <= 1e-9 && solids[i].depth > solids[pick].depth)) {
        pick = i
        cost = c
      }
    }
    done[pick] = true
    ordered.push(solids[pick])
  }

  // Context drawn behind the furniture: the wall with each board's shadow, or the case's floor shadow.
  const wallZ = d.depth
  const wallShelves = wall ? d.parts.filter(p => p.role === 'Shelf') : []
  const lowest = Math.min(...wallShelves.map(p => p.box.y), ...d.hardware.filter(h => h.box).map(h => h.box!.y))
  const highest = Math.max(...wallShelves.map(p => p.box.y + p.box.h))
  const wallPatch: V[] = wallShelves.length
    ? [
        [-110, lowest - 90, wallZ],
        [d.width + 110, lowest - 90, wallZ],
        [d.width + 110, highest + 110, wallZ],
        [-110, highest + 110, wallZ]
      ]
    : wallBehind && !wall && !behind
      ? [
          [-160, 0, wallZ],
          [d.width + 160, 0, wallZ],
          [d.width + 160, d.height + 160, wallZ],
          [-160, d.height + 160, wallZ]
        ]
      : []
  const footprint: V[] = !wall
    ? (
        [
          [-24, 0, -12],
          [d.width + 24, 0, -12],
          [d.width + 24, 0, d.depth + 40],
          [-24, 0, d.depth + 40]
        ] as V[]
      ).map(turnRound)
    : []
  const requested =
    (outline &&
      (outline.intent.form === 'case'
        ? [boxFaces({ x: 0, y: 0, z: 0, w: outline.width, h: outline.height, d: outline.depth }, MATERIALS.wood)]
        : outline.parts
            .filter(
              p =>
                p.role === 'Shelf' &&
                !d.parts.some(q => q.id === p.id && q.box.x === p.box.x && q.box.y === p.box.y && q.box.w === p.box.w && q.box.d === p.box.d)
            )
            .map(p => boxFaces(p.box, MATERIALS.wood))
      ).flatMap(facing)) ||
    []

  // A sloped ceiling: the room is drawn as a cutaway behind the furniture — the floor, the wall up to
  // where the slope meets it, the slope, and any level ceiling it starts from.
  const c = d.intent.ceiling
  let room: Room | undefined
  if (c.slope === 'back' && ceilingValid(c) && d.parts.length && !behind) {
    const margin = Math.min(260, Math.max(140, d.width * 0.16))
    const x0 = -margin,
      x1 = d.width + margin
    const top = wall ? highest : d.height
    const front = wallZ + Math.max(180, d.depth * 0.5)
    // A level ceiling is shown from its bend when that is near enough to keep the furniture large.
    const reach = c.beyond === 'level' && c.from < front + 400 ? Math.max(front, c.from + 160) : front
    const profile = ceilingProfile(c, reach, Math.max(top, 0) + 320)
    const [low, knee] = profile[0][1] > 0 ? [0, profile[0][1]] : [profile[0][0], 0]
    const base = wall ? Math.min(knee, lowest - 90) : 0
    const at = (x: number, [s, y]: [number, number]): V => [x, y, wallZ - s]
    const strips = profile.slice(1).map((p, n) => {
      const q = profile[n],
        l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1
      // Seen from above, a level ceiling or a shallow slope would hide what stands under it: those are drawn see-through.
      return { pts: [at(x0, q), at(x1, q), at(x1, p), at(x0, p)], above: dot([0, (p[0] - q[0]) / l, (p[1] - q[1]) / l], CAMERA) > 0, sloped: p[1] - q[1] > 0.5 }
    })
    const slope = profile.findIndex((p, n) => n > 0 && p[1] - profile[n - 1][1] > 0.5)
    const [a, b] = slope > 0 ? [profile[slope - 1], profile[slope]] : [profile[0], profile[1]]
    room = {
      floor: wall
        ? []
        : [
            [x0, 0, wallZ - reach],
            [x1, 0, wallZ - reach],
            [x1, 0, wallZ - low],
            [x0, 0, wallZ - low]
          ],
      wall:
        knee > base
          ? [
              [x0, base, wallZ],
              [x1, base, wallZ],
              [x1, knee, wallZ],
              [x0, knee, wallZ]
            ]
          : [],
      ceilings: strips,
      // The cut end nearest the camera: floor, wall and ceiling in section.
      cut: [
        ...(wall ? [] : [[x1, 0, wallZ - reach] as V, [x1, 0, wallZ - low] as V]),
        ...(knee > base ? [[x1, base, wallZ] as V] : []),
        ...profile.map(p => at(x1, p))
      ],
      label: at(x1, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]),
      text: slope > 0 ? 'ceiling ' + fmt(c.angle) + '°' : 'level ceiling'
    }
    wallPatch.length = 0
  }
  return { parts, solids: ordered, wallZ, wallShelves, wallPatch, footprint, requested, room }
}
