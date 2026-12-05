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
 */
export function solidGeometry(faces: P3[][], thickness: number, seed = 0): THREE.BufferGeometry {
  const all = faces.flat().map(toScene)
  const centre = all.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(Math.max(1, all.length))
  const groups: { positions: number[]; normals: number[]; uvs: number[] }[] = [
    { positions: [], normals: [], uvs: [] },
    { positions: [], normals: [], uvs: [] }
  ]
  const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)]
  for (const face of faces) {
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
    if (normal.dot(middle.clone().sub(centre)) < 0) {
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
    const edge = Math.min(uSize, vSize) <= thickness * 1.6 + 0.5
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
