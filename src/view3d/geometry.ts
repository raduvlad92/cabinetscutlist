import * as THREE from 'three'
import type { Box, Shape } from '../model'

/** A point in design coordinates: x across, y up, z from the front face toward the wall. */
export type P3 = [number, number, number]

/** Design coordinates to the scene's: the scene is right-handed with +z toward the viewer. */
export const toScene = ([x, y, z]: P3) => new THREE.Vector3(x, y, -z)

/** Side length of one repeat of the wood grain texture, in millimetres. */
const GRAIN_TILE = 900

/** The six faces of a box as planar polygons. */
export function boxFaces(b: Box): P3[][] {
  const { x, y, z } = b
  const X = x + b.w
  const Y = y + b.h
  const Z = z + b.d
  return [
    [
      [x, y, z],
      [X, y, z],
      [X, Y, z],
      [x, Y, z]
    ],
    [
      [x, y, Z],
      [X, y, Z],
      [X, Y, Z],
      [x, Y, Z]
    ],
    [
      [x, Y, z],
      [X, Y, z],
      [X, Y, Z],
      [x, Y, Z]
    ],
    [
      [x, y, z],
      [X, y, z],
      [X, y, Z],
      [x, y, Z]
    ],
    [
      [X, y, z],
      [X, y, Z],
      [X, Y, Z],
      [X, Y, z]
    ],
    [
      [x, y, z],
      [x, y, Z],
      [x, Y, Z],
      [x, Y, z]
    ]
  ]
}

/** The faces of a convex outline extruded through a panel (see `Shape` in the model). */
export function shapeFaces(shape: Shape, b: Box): P3[][] {
  const [lo, hi] = shape.axis === 'x' ? [b.x, b.x + b.w] : [b.z, b.z + b.d]
  const at = (u: number, v: number, w: number): P3 => (shape.axis === 'x' ? [w, v, u] : [u, v, w])
  const ring = shape.profile
  return [
    ring.map(([u, v]) => at(u, v, lo)),
    ring.map(([u, v]) => at(u, v, hi)),
    ...ring.map(([u, v], n): P3[] => {
      const [u2, v2] = ring[(n + 1) % ring.length]
      return [at(u, v, lo), at(u2, v2, lo), at(u2, v2, hi), at(u, v, hi)]
    })
  ]
}

/** The faces of a convex polygon pushed along `offset` into a solid. */
export function extrudeFaces(ring: P3[], offset: P3): P3[][] {
  const moved = ring.map(([x, y, z]): P3 => [x + offset[0], y + offset[1], z + offset[2]])
  return [ring, moved, ...ring.map((p, n): P3[] => [p, ring[(n + 1) % ring.length], moved[(n + 1) % ring.length], moved[n]])]
}

/**
 * A solid from its planar convex faces. Faces are wound outward from the solid's centre and split into
 * two draw groups: 0 for the broad faces and 1 for the narrow edges (no wider than `thickness`), so a
 * plywood panel can show grain on its faces and plies on its edges. Texture coordinates are in real
 * size: grain runs along the longer side of a face, and an edge maps its thickness to one tile.
 * A solid with openings is not convex, so its faces come with the way each one looks (`outward`, in design coordinates).
 */
export function solidGeometry(faces: P3[][], thickness: number, seed = 0, outward?: P3[]): THREE.BufferGeometry {
  const all = faces.flat().map(toScene)
  const centre = all.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(Math.max(1, all.length))
  const groups: { positions: number[]; normals: number[]; uvs: number[] }[] = [
    { positions: [], normals: [], uvs: [] },
    { positions: [], normals: [], uvs: [] }
  ]
  const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)]
  for (const [n, face] of faces.entries()) {
    let pts = face.map(toScene)
    if (pts.length < 3) continue
    const normal = new THREE.Vector3()
    pts.forEach((p, n) => {
      const q = pts[(n + 1) % pts.length]
      normal.x += (p.y - q.y) * (p.z + q.z)
      normal.y += (p.z - q.z) * (p.x + q.x)
      normal.z += (p.x - q.x) * (p.y + q.y)
    })
    if (normal.lengthSq() < 1e-9) continue
    normal.normalize()
    const middle = pts.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(pts.length)
    if (normal.dot(outward ? toScene(outward[n]) : middle.clone().sub(centre)) < 0) {
      pts = [...pts].reverse()
      normal.negate()
    }
    // In-plane axes: U follows the scene axis along which the face is longest.
    const extent = (axis: THREE.Vector3) => {
      const values = pts.map(p => p.dot(axis))
      return Math.max(...values) - Math.min(...values)
    }
    const main = axes.filter(axis => Math.abs(axis.dot(normal)) < 0.95).sort((a, b) => extent(b) - extent(a))[0]
    const u = main.clone().addScaledVector(normal, -main.dot(normal)).normalize()
    const v = new THREE.Vector3().crossVectors(normal, u)
    const us = pts.map(p => p.dot(u))
    const vs = pts.map(p => p.dot(v))
    const [uMin, vMin] = [Math.min(...us), Math.min(...vs)]
    const [uSize, vSize] = [Math.max(...us) - uMin, Math.max(...vs) - vMin]
    const broad = outward && thickness > 0 && isBroad(face, outward[n], thickness, faces)
    const edge = outward ? !broad : Math.min(uSize, vSize) <= thickness * 1.6 + 0.5
    // An edge runs its length along U and its thickness across one tile of V.
    const along = uSize >= vSize
    const uv = (n: number): [number, number] =>
      edge
        ? along
          ? [us[n] / 240, (vs[n] - vMin) / Math.max(1e-6, vSize)]
          : [vs[n] / 240, (us[n] - uMin) / Math.max(1e-6, uSize)]
        : [us[n] / GRAIN_TILE + seed * 0.37, vs[n] / GRAIN_TILE + seed * 0.61]
    const out = groups[edge ? 1 : 0]
    for (let n = 1; n < pts.length - 1; n++) {
      for (const index of [0, n, n + 1]) {
        out.positions.push(pts[index].x, pts[index].y, pts[index].z)
        out.normals.push(normal.x, normal.y, normal.z)
        out.uvs.push(...uv(index))
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([...groups[0].positions, ...groups[1].positions], 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([...groups[0].normals, ...groups[1].normals], 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([...groups[0].uvs, ...groups[1].uvs], 2))
  const faceCount = groups[0].positions.length / 3
  geometry.addGroup(0, faceCount, 0)
  geometry.addGroup(faceCount, groups[1].positions.length / 3, 1)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

/** With openings in it a narrow cell of a broad face is still a broad face: it looks along the thin axis of the panel. */
function isBroad(face: P3[], way: P3, thickness: number, faces: P3[][]) {
  const axis = way.findIndex(n => n !== 0)
  const at = face[0][axis]
  return faces.some(other => other !== face && Math.abs(Math.abs(other[0][axis] - at) - thickness) < 0.01 && other.every(p => p[axis] === other[0][axis]))
}

/**
 * A flat panel with rectangles sawn out of it: its broad faces as a grid of cells with the openings left out,
 * and an edge wherever a cell meets an opening or the outside.
 */
export function cutPanel(b: Box, cutouts: Box[]): { faces: P3[][]; outward: P3[] } {
  const lo: P3 = [b.x, b.y, b.z]
  const size: P3 = [b.w, b.h, b.d]
  const thin = size.indexOf(Math.min(...size))
  const [u, v] = [0, 1, 2].filter(n => n !== thin)
  const marks = (axis: number, at: (c: Box) => [number, number]) =>
    [...new Set([lo[axis], lo[axis] + size[axis], ...cutouts.flatMap(at)].map(n => Math.min(lo[axis] + size[axis], Math.max(lo[axis], n))))].sort(
      (p, q) => p - q
    )
  const span = (c: Box, axis: number): [number, number] => (axis === 0 ? [c.x, c.x + c.w] : axis === 1 ? [c.y, c.y + c.h] : [c.z, c.z + c.d])
  const us = marks(u, c => span(c, u))
  const vs = marks(v, c => span(c, v))
  const solid = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= us.length - 1 || j >= vs.length - 1) return false
    const [cu, cv] = [(us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2]
    return !cutouts.some(c => cu > span(c, u)[0] && cu < span(c, u)[1] && cv > span(c, v)[0] && cv < span(c, v)[1])
  }
  const at = (p: number, q: number, w: number): P3 => {
    const out: P3 = [0, 0, 0]
    out[u] = p
    out[v] = q
    out[thin] = w
    return out
  }
  const way = (axis: number, sign: number): P3 => {
    const out: P3 = [0, 0, 0]
    out[axis] = sign
    return out
  }
  const faces: P3[][] = []
  const outward: P3[] = []
  const [near, far] = [lo[thin], lo[thin] + size[thin]]
  for (let i = 0; i < us.length - 1; i++)
    for (let j = 0; j < vs.length - 1; j++) {
      if (!solid(i, j)) continue
      const [u0, u1, v0, v1] = [us[i], us[i + 1], vs[j], vs[j + 1]]
      for (const [w, sign] of [
        [near, -1],
        [far, 1]
      ]) {
        faces.push([at(u0, v0, w), at(u1, v0, w), at(u1, v1, w), at(u0, v1, w)])
        outward.push(way(thin, sign))
      }
      const side = (open: boolean, axis: number, sign: number, a: [number, number], c: [number, number]) => {
        if (open) return
        faces.push([at(a[0], a[1], near), at(c[0], c[1], near), at(c[0], c[1], far), at(a[0], a[1], far)])
        outward.push(way(axis, sign))
      }
      side(solid(i - 1, j), u, -1, [u0, v0], [u0, v1])
      side(solid(i + 1, j), u, 1, [u1, v0], [u1, v1])
      side(solid(i, j - 1), v, -1, [u0, v0], [u1, v0])
      side(solid(i, j + 1), v, 1, [u0, v1], [u1, v1])
    }
  return { faces, outward }
}

/** A shelf as a row of short pieces along its length, so it can be drawn bent. */
export function beamFaces(b: Box, pieces: number): { faces: P3[][]; outward: P3[] } {
  const faces: P3[][] = []
  const outward: P3[] = []
  const all = boxFaces(b)
  const ways: P3[] = [
    [0, 0, -1],
    [0, 0, 1],
    [0, 1, 0],
    [0, -1, 0],
    [1, 0, 0],
    [-1, 0, 0]
  ]
  all.forEach((face, n) => {
    if (n > 3) {
      faces.push(face)
      outward.push(ways[n])
      return
    }
    for (let k = 0; k < pieces; k++) {
      const [x0, x1] = [b.x + (b.w * k) / pieces, b.x + (b.w * (k + 1)) / pieces]
      faces.push(face.map(([x, y, z]): P3 => [x === b.x ? x0 : x1, y, z]))
      outward.push(ways[n])
    }
  })
  return { faces, outward }
}

/** A flat polygon facing `toward`, for walls, ceilings and decals. */
export function sheetGeometry(ring: P3[], toward: THREE.Vector3): THREE.BufferGeometry {
  let pts = ring.map(toScene)
  const normal = new THREE.Vector3().crossVectors(pts[1].clone().sub(pts[0]), pts[2].clone().sub(pts[0])).normalize()
  if (normal.dot(toward) < 0) {
    pts = [...pts].reverse()
    normal.negate()
  }
  const positions: number[] = []
  const normals: number[] = []
  for (let n = 1; n < pts.length - 1; n++) {
    for (const p of [pts[0], pts[n], pts[n + 1]]) {
      positions.push(p.x, p.y, p.z)
      normals.push(normal.x, normal.y, normal.z)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  return geometry
}

/** A closed outline as line segments. */
export function outlineGeometry(ring: P3[], closed = true): THREE.BufferGeometry {
  const pts = ring.map(toScene)
  const positions: number[] = []
  const last = closed ? pts.length : pts.length - 1
  for (let n = 0; n < last; n++) {
    const a = pts[n]
    const b = pts[(n + 1) % pts.length]
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  return geometry
}
