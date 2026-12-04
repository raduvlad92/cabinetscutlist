import type { Box, Design, Hardware, Part } from './model'
import { ina, openBox, pull } from './shapes'

export type V = [number, number, number]
export type Material = { light: [number, number, number]; shadow: [number, number, number]; stroke: string; width: number }
/** `flat` marks detail drawn on a face (holes, pulls) that takes no selection outline. */
export type Face = { pts: V[]; m: Material; grain?: boolean; n?: V; flat?: boolean }
export type Solid = { key: string; faces: Face[]; decals: Face[]; lo: V; hi: V; depth: number; part?: Part; hardware?: Hardware }

// A true orthographic camera: 30° to the right of square-on and 18° above. x runs to the right,
// y up and z from the front face toward the wall, so the camera sees front, top and right-hand faces.
const YAW = 30 * Math.PI / 180, PITCH = 18 * Math.PI / 180
export const CAMERA: V = [Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), -Math.cos(YAW) * Math.cos(PITCH)]
const LIGHT: V = (() => { const l: V = [0.25, 0.85, -0.55], n = Math.hypot(...l); return [l[0] / n, l[1] / n, l[2] / n] })()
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
    n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1])
  })
  const l = Math.hypot(...n) || 1
  return [n[0] / l, n[1] / l, n[2] / l]
}

/** Lambert shade of a face seen by the camera, mixed between the material's shadow and light colours. */
export function shade(face: Face) {
  let n = face.n ?? normal(face.pts)
  if (dot(n, CAMERA) < 0) n = [-n[0], -n[1], -n[2]]
  const f = Math.min(1, Math.max(0.06, -0.13 + 1.39 * dot(n, LIGHT)))
  const c = face.m.light.map((l, i) => Math.round(face.m.shadow[i] + (l - face.m.shadow[i]) * f))
  return 'rgb(' + c.join(',') + ')'
}

/** The six faces of a box with outward normals. */
export function boxFaces(b: Box, m: Material, grain = false): Face[] {
  const { x, y, z } = b, X = x + b.w, Y = y + b.h, Z = z + b.d
  return [
    { n: [0, 0, -1], pts: [[x, y, z], [X, y, z], [X, Y, z], [x, Y, z]], m },
    { n: [0, 0, 1], pts: [[x, y, Z], [x, Y, Z], [X, Y, Z], [X, y, Z]], m },
    { n: [0, 1, 0], pts: [[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]], m, grain },
    { n: [0, -1, 0], pts: [[x, y, z], [x, y, Z], [X, y, Z], [X, y, z]], m },
    { n: [1, 0, 0], pts: [[X, y, z], [X, y, Z], [X, Y, Z], [X, Y, z]], m },
    { n: [-1, 0, 0], pts: [[x, y, z], [x, Y, z], [x, Y, Z], [x, y, Z]], m }
  ]
}
export const facing = (faces: Face[]) => faces.filter(f => dot(f.n!, CAMERA) > 1e-6)

/** The Ina bracket as the faces the camera can see, in back-to-front order. */
function bracketFaces(b: Box): { faces: Face[]; decals: Face[] } {
  const g = ina(b), m = MATERIALS.white
  const plate = g.wall - g.steel, rib = plate - g.rib, under = g.top - g.steel, ribX = g.cx + g.ribWidth / 2
  const leg: V[] = g.leg.map(([x, y]) => [x, y, plate])
  const legEdge: V[] = [[g.cx + g.root / 2, g.top, plate], [g.cx + g.tip / 2, g.bottom + g.tip / 2, plate], [g.cx + g.tip / 2, g.bottom + g.tip / 2, g.wall], [g.cx + g.root / 2, g.top, g.wall]]
  const ribSide: V[] = ([
    [plate, under], [g.front + g.tip / 2, under], [g.front + g.tip, under - g.rib], [rib - g.fillet, under - g.rib],
    [rib, under - g.rib - g.fillet], [rib, g.bottom + g.tip], [plate, g.bottom + g.tip / 2]
  ] as [number, number][]).map(([z, y]) => [ribX, y, z])
  const across = (y1: number, z1: number, y2: number, z2: number): V[] =>
    [[g.cx - g.ribWidth / 2, y1, z1], [ribX, y1, z1], [ribX, y2, z2], [g.cx - g.ribWidth / 2, y2, z2]]
  const armEdge: V[] = [[g.cx + g.tip / 2, under, g.front + g.tip / 2], [g.cx + g.root / 2, under, g.wall], [g.cx + g.root / 2, g.top, g.wall], [g.cx + g.tip / 2, g.top, g.front + g.tip / 2]]
  const armTop: V[] = g.arm.map(([x, z]) => [x, g.top, z])
  const hole = (x: number, y: number, z: number, r: number, axis: 'y' | 'z'): Face => ({
    pts: Array.from({ length: 10 }, (_, n) => {
      const a = Math.cos(n * Math.PI / 5) * r, c = Math.sin(n * Math.PI / 5) * r
      return (axis === 'z' ? [x + a, y + c, z] : [x + a, y, z + c]) as V
    }),
    m: MATERIALS.hole, n: axis === 'z' ? [0, 0, -1] : [0, 1, 0], flat: true
  })
  // Listed back to front: the arm sits above and in front of the wall leg, so it is drawn last. Its top
  // face only shows when no board covers it, as in the step that locates the brackets.
  const faces: Face[] = [
    { pts: leg, m }, ...g.holes.map(h => hole(h.x, h.y, plate - 0.1, h.r, 'z')), { pts: legEdge, m },
    { pts: ribSide, m },
    { pts: across(g.bottom + g.tip, rib, under - g.rib - g.fillet, rib), m },
    { pts: across(under - g.rib - g.fillet, rib, under - g.rib, rib - g.fillet), m },
    { pts: across(g.bottom + g.tip / 2, plate, g.bottom + g.tip, rib), m },
    { pts: armEdge, m }, { pts: armTop, m }, ...g.armHoles.map(h => hole(h.x, g.top, h.z, h.r, 'y'))
  ]
  return { faces, decals: [] as Face[] }
}

export type SceneOptions = {
  fronts: 'closed' | 'open' | 'hidden'; bay?: number; visible?: string[]; fittings?: string[]; hardwareVisible?: string[]; outline?: Design
}

/**
 * Everything the 3D view draws, in painter's order: solids for the visible parts and fittings, the wall
 * or floor they sit against, and the requested outline when an option is shown.
 */
export function isoScene(d: Design, { fronts, bay = 0, visible, fittings = [], hardwareVisible, outline }: SceneOptions) {
  const wall = d.intent.form === 'wall'
  const parts = d.parts.filter(p => (p.role !== 'Door' || fronts !== 'hidden') && (!visible || visible.includes(p.id)))
  const hw = d.hardware.filter(h => h.box && (hardwareVisible ? hardwareVisible.includes(h.id) || fittings.includes(h.id) : !h.assemblyOnly))
  const solids: Solid[] = []
  const add = (key: string, faces: Face[], decals: Face[], part?: Part, hardware?: Hardware) => {
    const pts = [...faces, ...decals].flatMap(f => f.pts)
    if (!pts.length) return
    const lo: V = [0, 1, 2].map(i => Math.min(...pts.map(p => p[i]))) as V
    const hi: V = [0, 1, 2].map(i => Math.max(...pts.map(p => p[i]))) as V
    solids.push({ key, faces, decals, lo, hi, depth: far([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]), part, hardware })
  }

  for (const part of parts) {
    const b = part.box
    if (b.w <= 0 || b.h <= 0 || b.d <= 0) continue
    const door = d.doors.find(item => item.id === part.id)
    if (!door) {
      const m = part.role === 'Back' ? MATERIALS.back : MATERIALS.wood
      add(part.id, facing(boxFaces(b, m, part.role === 'Shelf' || part.role === 'Top' || part.role === 'Base')), [], part)
      continue
    }
    // Leaves: the open state swings hinged leaves about their hinge line and slides sliding leaves aside.
    const at = fronts === 'open' && !door.hand ? openBox(d, part, bay) : b
    const swing = fronts === 'open' && door.hand ? (door.hand === 'left' ? -1 : 1) * door.angle * Math.PI / 180 : 0
    const turn = (p: V): V => {
      if (!swing) return p
      const dx = p[0] - door.pivot
      return [door.pivot + dx * Math.cos(swing) - p[2] * Math.sin(swing), p[1], dx * Math.sin(swing) + p[2] * Math.cos(swing)]
    }
    const turnN = (n: V): V => [n[0] * Math.cos(swing) - n[2] * Math.sin(swing), n[1], n[0] * Math.sin(swing) + n[2] * Math.cos(swing)]
    const moved = (faces: Face[]) => faces.map(f => ({ ...f, pts: f.pts.map(turn), n: turnN(f.n!) }))
    const leaf = facing(moved(boxFaces(at, MATERIALS.leaf)))
    const outer = dot(turnN([0, 0, -1]), CAMERA) > 0.02
    const handle = pull(d, part, at)
    let decals: Face[] = []
    if (handle && outer) {
      if (handle.kind === 'bar') {
        const half = handle.length / 2, legAt = 48, r = handle.width / 2
        const legs = [-legAt, legAt].flatMap(o => boxFaces({ x: handle.x - 4, y: handle.y + o - 4, z: at.z - 24, w: 8, h: 8, d: 24 }, MATERIALS.pull))
        const bar = boxFaces({ x: handle.x - r, y: handle.y - half, z: at.z - 24 - handle.width, w: handle.width, h: handle.length, d: handle.width }, MATERIALS.pull)
        decals = [...facing(moved(legs)), ...facing(moved(bar))]
      } else {
        const rx = handle.width / 2, ry = handle.length / 2
        const ring = (sx: number, sy: number, z: number): V[] => Array.from({ length: 16 }, (_, n) => {
          const a = n * Math.PI / 8, e = Math.abs(Math.sin(a)) > 0.7 ? 1 : 0.92
          return [handle.x + Math.cos(a) * rx * sx * e, handle.y + Math.sin(a) * ry * sy, z] as V
        })
        decals = [
          { pts: ring(1, 1, at.z - 0.2).map(turn), m: MATERIALS.pull, n: turnN([0, 0, -1]) },
          { pts: ring(0.7, 0.86, at.z - 0.3).map(turn), m: MATERIALS.hole, n: turnN([0, 0, -1]) }
        ]
      }
    }
    add(part.id, leaf, decals, part)
  }
  for (const item of hw) {
    const b = item.box!
    if (b.w <= 0 || b.h <= 0 || b.d <= 0) continue
    if (item.sku.startsWith('10928-')) {
      const { faces, decals } = bracketFaces(b)
      add(item.id, faces, decals, undefined, item)
    } else add(item.id, facing(boxFaces(b, item.sku === 'SL-PROFILE' ? MATERIALS.alu : MATERIALS.steel)), [], undefined, item)
  }

  // Painter's order. Two solids that overlap on screen are ordered by a plane that separates them:
  // the one on the camera's side of that plane is drawn later. Pairs with no separating axis plane
  // fall back to their centres, and any cycle is broken at the farthest remaining solid.
  const bounds = solids.map(s => {
    const xs: number[] = [], ys: number[] = []
    for (const f of [...s.faces, ...s.decals]) for (const p of f.pts) { xs.push(screenX(p)); ys.push(screenY(p)) }
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  })
  const eps = 0.01
  const after: number[][] = solids.map(() => [])
  const incoming = solids.map(() => 0)
  for (let a = 0; a < solids.length; a++) for (let b = a + 1; b < solids.length; b++) {
    const [p, q] = [bounds[a], bounds[b]]
    if (p[2] <= q[0] || q[2] <= p[0] || p[3] <= q[1] || q[3] <= p[1]) continue
    const A = solids[a], B = solids[b]
    let order = 0
    if (A.hi[0] <= B.lo[0] + eps) order = CAMERA[0] > 0 ? -1 : 1
    else if (B.hi[0] <= A.lo[0] + eps) order = CAMERA[0] > 0 ? 1 : -1
    else if (A.hi[1] <= B.lo[1] + eps) order = -1
    else if (B.hi[1] <= A.lo[1] + eps) order = 1
    else if (A.lo[2] >= B.hi[2] - eps) order = -1
    else if (B.lo[2] >= A.hi[2] - eps) order = 1
    else order = A.depth >= B.depth ? -1 : 1
    const [first, second] = order < 0 ? [a, b] : [b, a]
    after[first].push(second)
    incoming[second]++
  }
  const ordered: Solid[] = []
  const done = solids.map(() => false)
  while (ordered.length < solids.length) {
    let pick = -1
    for (let i = 0; i < solids.length; i++) if (!done[i] && incoming[i] === 0 && (pick < 0 || solids[i].depth > solids[pick].depth)) pick = i
    if (pick < 0) for (let i = 0; i < solids.length; i++) if (!done[i] && (pick < 0 || solids[i].depth > solids[pick].depth)) pick = i
    done[pick] = true
    ordered.push(solids[pick])
    for (const next of after[pick]) incoming[next]--
  }

  // Context drawn behind the furniture: the wall with each board's shadow, or the case's floor shadow.
  const wallZ = d.depth
  const wallShelves = wall ? d.parts.filter(p => p.role === 'Shelf') : []
  const lowest = Math.min(...wallShelves.map(p => p.box.y), ...d.hardware.filter(h => h.box).map(h => h.box!.y))
  const highest = Math.max(...wallShelves.map(p => p.box.y + p.box.h))
  const wallPatch: V[] = wallShelves.length ? [[-110, lowest - 90, wallZ], [d.width + 110, lowest - 90, wallZ], [d.width + 110, highest + 110, wallZ], [-110, highest + 110, wallZ]] : []
  const footprint: V[] = !wall ? [[-24, 0, -12], [d.width + 24, 0, -12], [d.width + 24, 0, d.depth + 40], [-24, 0, d.depth + 40]] : []
  const requested = outline && (outline.intent.form === 'case'
    ? [boxFaces({ x: 0, y: 0, z: 0, w: outline.width, h: outline.height, d: outline.depth }, MATERIALS.wood)]
    : outline.parts.filter(p => p.role === 'Shelf' && !d.parts.some(q => q.id === p.id && q.box.x === p.box.x && q.box.y === p.box.y && q.box.w === p.box.w && q.box.d === p.box.d)).map(p => boxFaces(p.box, MATERIALS.wood))
  ).flatMap(facing) || []

  return { parts, solids: ordered, wallZ, wallShelves, wallPatch, footprint, requested }
}
