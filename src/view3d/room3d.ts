import * as THREE from 'three'
import { ceilingProfile, ceilingValid } from '../ceiling'
import { type Design, round, type Setting } from '../model'
import { isSolid, siteOf, thingBox } from '../room'
import { type P3, sheetGeometry, toScene } from './geometry'
import type { Materials } from './materials'
import { type ThingModel, thingModel } from './things3d'

/** The room in the design's own coordinates: as measured, or the plain stretch of wall a project starts with. */
export function settingOf(d: Design): Setting {
  if (d.setting) return d.setting
  const s = siteOf(d.intent)
  const dx = d.intent.form === 'wall' ? Math.min(0, ...d.parts.map(p => p.box.x)) : 0
  return {
    left: round(dx - s.x),
    right: round(dx - s.x + s.width),
    walls: { left: s.left, right: s.right },
    back: d.depth,
    height: s.height,
    depth: s.depth,
    met: s.things.map(thing => {
      const b = thingBox(thing, s)
      return { thing, box: { ...b, x: round(b.x - s.x), z: round(d.depth - b.z - b.d) }, state: 'away', note: '' }
    })
  }
}

export type RoomModel = {
  root: THREE.Group
  things: ThingModel[]
  /** What the camera may not look through: each hides once the camera is behind it. */
  hides: { object: THREE.Object3D; behind: (eye: THREE.Vector3) => boolean }[]
  /** The stretch of room worth showing, in scene coordinates. */
  bounds: THREE.Box3
}

const WALL = 110

/** A painted surface with its texture in real size, facing `toward`. */
function plane(ring: P3[], toward: THREE.Vector3, material: THREE.Material, u: 'x' | 'z', v: 'y' | 'z') {
  const geometry = sheetGeometry(ring, toward)
  const at = geometry.getAttribute('position')
  const uv = new Float32Array(at.count * 2)
  for (let n = 0; n < at.count; n++) {
    uv[n * 2] = u === 'x' ? at.getX(n) : at.getZ(n)
    uv[n * 2 + 1] = v === 'y' ? at.getY(n) : at.getZ(n)
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  return mesh
}

/**
 * The room as a set open toward the viewer: a floor, the wall behind, the side walls there are, skirting,
 * a slope where there is one, and everything on the walls. Seen from outside, a wall makes way for the view.
 */
export function buildRoom(d: Design, materials: Materials, selected?: string): RoomModel {
  const s = settingOf(d)
  const root = new THREE.Group()
  const hides: RoomModel['hides'] = []
  const open = 700
  const x0 = s.walls.left ? s.left : Math.min(s.left, -open)
  const x1 = s.walls.right ? s.right : Math.max(s.right, d.width + open)
  const back = s.back
  // The floor runs out far enough to stand on, but not so far that the furniture is lost in it.
  const front = back - Math.max(1900, Math.min(s.depth, Math.max(2400, d.depth + 1900)))
  const c = d.intent.ceiling
  const sloped = c.slope === 'back' && ceilingValid(c)
  const H = s.height
  const profile = sloped ? ceilingProfile(c, back - front, Math.max(H, 400)) : []
  const knee = sloped ? Math.max(0, Math.min(H, profile[0][1])) : H
  const up = new THREE.Vector3(0, 1, 0)
  const out = new THREE.Vector3(0, 0, 1)

  root.add(
    plane(
      [
        [x0, 0, front],
        [x1, 0, front],
        [x1, 0, back],
        [x0, 0, back]
      ],
      up,
      materials.floor,
      'x',
      'z'
    )
  )
  // The floor's own thickness, seen along its front edge.
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(x1 - x0 + (s.walls.left ? WALL : 0) + (s.walls.right ? WALL : 0), 60, back - front + WALL),
    materials.section
  )
  slab.position.set((x0 - (s.walls.left ? WALL : 0) + x1 + (s.walls.right ? WALL : 0)) / 2, -31, -(front + back + WALL) / 2)
  root.add(slab)

  const wall = new THREE.Group()
  wall.add(
    plane(
      [
        [x0, 0, back],
        [x1, 0, back],
        [x1, knee, back],
        [x0, knee, back]
      ],
      out,
      materials.wallPaint,
      'x',
      'y'
    )
  )
  root.add(wall)
  hides.push({ object: wall, behind: eye => eye.z < -back })
  /** The cut top of a wall, so the room reads as a model with its lid off. */
  const cap = (group: THREE.Group, x: number, z: number, w: number, depth: number, y: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 6, depth), materials.section)
    mesh.position.set(x + w / 2, y - 2.5, -(z + depth / 2))
    group.add(mesh)
  }
  cap(wall, x0, back, x1 - x0, WALL, knee)
  for (const side of ['left', 'right'] as const) {
    if (!s.walls[side]) continue
    const x = side === 'left' ? x0 : x1
    const group = new THREE.Group()
    const ring: P3[] = sloped
      ? [[x, 0, front], [x, 0, back], ...profile.map(([at, y]): P3 => [x, Math.min(H, y), back - at])]
      : [
          [x, 0, front],
          [x, 0, back],
          [x, H, back],
          [x, H, front]
        ]
    group.add(plane(ring, new THREE.Vector3(side === 'left' ? 1 : -1, 0, 0), materials.wallPaint, 'z', 'y'))
    if (!sloped) cap(group, side === 'left' ? x - WALL : x, front, WALL, back - front + WALL, H)
    // The end of the wall, cut where the picture ends.
    const end = new THREE.Mesh(new THREE.PlaneGeometry(WALL, H), materials.section)
    end.position.set(side === 'left' ? x - WALL / 2 : x + WALL / 2, H / 2, -front)
    if (!sloped) group.add(end)
    root.add(group)
    hides.push({ object: group, behind: eye => (side === 'left' ? eye.x < x : eye.x > x) })
  }
  if (!sloped) {
    // The ceiling lets the light through: it is there to be seen, and the day comes in from the open side.
    const ceiling = plane(
      [
        [x0, H, front],
        [x1, H, front],
        [x1, H, back],
        [x0, H, back]
      ],
      new THREE.Vector3(0, -1, 0),
      materials.ceilingPaint,
      'x',
      'z'
    )
    root.add(ceiling)
    hides.push({ object: ceiling, behind: eye => eye.y > H })
  }
  if (sloped) {
    const slope = new THREE.Group()
    const inside = new THREE.Vector3(0, -1, 0.4)
    profile.slice(1).forEach((p, n) => {
      const at = ([q, y]: [number, number], x: number): P3 => [x, y, back - q]
      slope.add(plane([at(profile[n], x0), at(profile[n], x1), at(p, x1), at(p, x0)], inside, materials.wallPaint, 'x', 'z'))
    })
    root.add(slope)
  }

  // Skirting runs along every wall, round the columns, and stops at doors and wherever the furniture needs it gone.
  const skirt = d.intent.site?.skirting
  if (skirt && skirt.height > 0) {
    const run = (group: THREE.Object3D, x: number, z: number, w: number, depth: number) => {
      if (w < 1 || depth < 1) return
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, skirt.height, depth), materials.trim)
      mesh.position.set(x + w / 2, skirt.height / 2, -(z + depth / 2))
      mesh.castShadow = mesh.receiveShadow = true
      group.add(mesh)
    }
    const t = skirt.depth
    const stops = s.met
      .filter(
        m =>
          m.thing.on === 'back' && m.box.y < skirt.height && (isSolid(m.thing) || m.thing.kind === 'door' || m.thing.kind === 'pipe') && m.thing.kind !== 'beam'
      )
      .map(m => [m.box.x - (m.thing.kind === 'door' ? 62 : 0), m.box.x + m.box.w + (m.thing.kind === 'door' ? 62 : 0)] as [number, number])
    if (skirt.cut) for (const part of d.cases ?? [{ x: 0, width: d.width }]) stops.push([part.x, part.x + part.width])
    stops.sort((a, b) => a[0] - b[0])
    let x = x0
    for (const [a, b] of stops) {
      if (a > x) run(wall, x, back - t, Math.min(a, x1) - x, t)
      x = Math.max(x, b)
    }
    if (x < x1) run(wall, x, back - t, x1 - x, t)
    for (const m of s.met) {
      if (m.thing.on !== 'back' || !isSolid(m.thing) || m.thing.kind === 'beam' || m.box.y > 1) continue
      const b = m.box
      run(wall, b.x - t, b.z - t, b.w + 2 * t, t)
      run(wall, b.x - t, b.z, t, b.d)
      run(wall, b.x + b.w, b.z, t, b.d)
    }
    for (const side of ['left', 'right'] as const) {
      if (!s.walls[side]) continue
      const doors = s.met.filter(m => m.thing.on === side && m.thing.kind === 'door').map(m => [m.box.z - 62, m.box.z + m.box.d + 62])
      let z = front
      const sideRun = (to: number) => run(wall, side === 'left' ? x0 : x1 - t, z, t, to - z)
      for (const [a, b] of doors.sort((p, q) => p[0] - q[0])) {
        if (a > z) sideRun(a)
        z = Math.max(z, b)
      }
      sideRun(back)
    }
  }

  const things = s.met.map(met => thingModel(met, materials, met.thing.id === selected))
  for (const t of things) {
    root.add(t.group)
    const on = s.met.find(m => m.thing.id === t.id)!.thing.on
    if (on !== 'back') hides.push({ object: t.group, behind: eye => (on === 'left' ? eye.x < x0 : eye.x > x1) })
  }
  const bounds = new THREE.Box3(toScene([x0, 0, back]), toScene([x1, Math.max(d.height, Math.min(H, d.height + 400)), Math.max(front, back - d.depth - 900)]))
  return { root, things, hides, bounds }
}
