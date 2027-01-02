import * as THREE from 'three'
import { ceilingProfile, ceilingValid } from '../ceiling'
import { type Design, round, type Setting } from '../model'
import { inWall, isSolid, reveal, siteOf, thingBox } from '../room'
import { LAYER, layer } from './layers'
import { type P3, toScene } from './geometry'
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
      const b = thingBox(thing, s, d.intent.ceiling)
      return { thing, box: { ...b, x: round(b.x - s.x), z: round(d.depth - b.z - b.d) }, state: 'away', note: '' }
    })
  }
}

/** A window's daylight: where its glass is and which way it faces, in scene coordinates. */
export type WindowLight = {
  /** The middle of the glass. */
  centre: THREE.Vector3
  /** Square to the glass, into the room. */
  inward: THREE.Vector3
  /** Along its width, and up its height. */
  across: THREE.Vector3
  up: THREE.Vector3
  width: number
  height: number
  /** A roof window, lying in the slope. */
  roof: boolean
}

export type RoomModel = {
  root: THREE.Group
  things: ThingModel[]
  /** What the camera may not look through: each hides once the camera is behind it. */
  hides: { object: THREE.Object3D; behind: (eye: THREE.Vector3) => boolean }[]
  /** The stretch of room worth showing, in scene coordinates. */
  bounds: THREE.Box3
  /** Where daylight comes in through the windows. */
  windows: WindowLight[]
  /** The sloped ceiling, for dragging a roof window along it. */
  slope?: THREE.Plane
}

const WALL = 110

/** The two world axes a surface facing `toward` is textured along: in real size, whichever way it faces. */
function uvAxes(toward: THREE.Vector3): ['x' | 'y' | 'z', 'x' | 'y' | 'z'] {
  const [x, y, z] = [Math.abs(toward.x), Math.abs(toward.y), Math.abs(toward.z)]
  return y >= x && y >= z ? ['x', 'z'] : x >= z ? ['z', 'y'] : ['x', 'y']
}

/** Painted or lined surfaces, as flat convex polygons facing `toward`, with their texture in real size. */
function surface(rings: P3[][], toward: THREE.Vector3, material: THREE.Material) {
  const facing = toward.clone().normalize()
  const positions: number[] = []
  for (const ring of rings) {
    if (ring.length < 3) continue
    let pts = ring.map(toScene)
    // Wound to face the way asked, whatever order the corners came in.
    const normal = new THREE.Vector3()
    pts.forEach((p, n) => {
      const q = pts[(n + 1) % pts.length]
      normal.x += (p.y - q.y) * (p.z + q.z)
      normal.y += (p.z - q.z) * (p.x + q.x)
      normal.z += (p.x - q.x) * (p.y + q.y)
    })
    if (normal.lengthSq() < 1e-6) continue
    if (normal.dot(facing) < 0) pts = [...pts].reverse()
    for (let n = 1; n < pts.length - 1; n++) for (const p of [pts[0], pts[n], pts[n + 1]]) positions.push(p.x, p.y, p.z)
  }
  const count = positions.length / 3
  const [u, v] = uvAxes(facing)
  const axis = { x: 0, y: 1, z: 2 }
  const uv = new Float32Array(count * 2)
  const normals = new Float32Array(count * 3)
  for (let n = 0; n < count; n++) {
    uv[n * 2] = positions[n * 3 + axis[u]]
    uv[n * 2 + 1] = positions[n * 3 + axis[v]]
    normals.set([facing.x, facing.y, facing.z], n * 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.castShadow = true
  return mesh
}

/** A window or door opening in a face of the room, in the face's own coordinates, and how deep the wall round it is. */
type Opening = { u0: number; u1: number; v0: number; v1: number; depth: number; lining: THREE.Material }
/** A face of the room laid out in its own coordinates: `at` turns (along, up) into a point in the design. */
type Face = { at: (u: number, v: number) => P3; toward: THREE.Vector3 }

const lerp = (line: [number, number][], u: number) => {
  for (let n = 1; n < line.length; n++) {
    const [a, b] = [line[n - 1], line[n]]
    if (u <= b[0] || n === line.length - 1) return b[0] - a[0] < 1e-6 ? Math.max(a[1], b[1]) : a[1] + ((u - a[0]) * (b[1] - a[1])) / (b[0] - a[0])
  }
  return line[0][1]
}

/**
 * A flat face of the room from `u0` to `u1`, from the floor up to the line `top`, with its openings left out:
 * cut into cells along every edge of an opening and every bend of the top, each cell trimmed to the top.
 * Each opening is lined through the thickness of its wall, away from the room.
 */
function wallFace(face: Face, [u0, u1]: [number, number], top: [number, number][], openings: Opening[], material: THREE.Material, group: THREE.Group) {
  const high = Math.max(...top.map(p => p[1]))
  // An opening stops where its wall does: under a slope, at the lowest point of the top over its width.
  const lowest = (a: number, b: number) => Math.min(lerp(top, a), lerp(top, b), ...top.filter(p => p[0] > a && p[0] < b).map(p => p[1]))
  const inside = openings.map(o => {
    const [a, b] = [Math.max(u0, o.u0), Math.min(u1, o.u1)]
    return { ...o, u0: a, u1: b, v0: Math.max(0, o.v0), v1: Math.min(high, lowest(a, b), o.v1) }
  })
  const holes = inside.filter(o => o.u1 - o.u0 > 1 && o.v1 - o.v0 > 1)
  const marks = (values: number[], lo: number, hi: number) => [...new Set(values.map(n => Math.min(hi, Math.max(lo, n))))].sort((a, b) => a - b)
  const us = marks([u0, u1, ...top.map(p => p[0]), ...holes.flatMap(o => [o.u0, o.u1])], u0, u1)
  const vs = marks([0, high, ...holes.flatMap(o => [o.v0, o.v1])], 0, high)
  const rings: P3[][] = []
  for (let i = 0; i < us.length - 1; i++) {
    const [ua, ub] = [us[i], us[i + 1]]
    if (ub - ua < 0.01) continue
    const [ta, tb] = [lerp(top, ua), lerp(top, ub)]
    const lid = (u: number) => ta + ((u - ua) * (tb - ta)) / (ub - ua)
    for (let j = 0; j < vs.length - 1; j++) {
      const [va, vb] = [vs[j], vs[j + 1]]
      if (vb - va < 0.01 || va >= Math.max(ta, tb) - 0.01) continue
      const [cu, cv] = [(ua + ub) / 2, (va + vb) / 2]
      if (holes.some(o => cu > o.u0 && cu < o.u1 && cv > o.v0 && cv < o.v1)) continue
      // The cell, trimmed to below the top.
      const cell: [number, number][] = [
        [ua, va],
        [ub, va],
        [ub, vb],
        [ua, vb]
      ]
      const kept: [number, number][] = []
      cell.forEach((p, n) => {
        const q = cell[(n + 1) % 4]
        const [fp, fq] = [lid(p[0]) - p[1], lid(q[0]) - q[1]]
        if (fp >= 0) kept.push(p)
        if (fp >= 0 !== fq >= 0) {
          const k = fp / (fp - fq)
          kept.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k])
        }
      })
      if (kept.length > 2) rings.push(kept.map(([u, v]) => face.at(u, v)))
    }
  }
  group.add(surface(rings, face.toward, material))
  // The reveals: the sides of each opening, back through the wall.
  const o0 = face.at(0, 0)
  const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const [U, V] = [sub(face.at(1, 0), o0), sub(face.at(0, 1), o0)]
  const scene = (p: P3) => toScene(p)
  const back: P3 = [-face.toward.x, -face.toward.y, face.toward.z]
  for (const o of holes) {
    const deep = (p: P3): P3 => [p[0] + back[0] * o.depth, p[1] + back[1] * o.depth, p[2] + back[2] * o.depth]
    const side = (a: P3, b: P3, facing: P3) => group.add(surface([[a, b, deep(b), deep(a)]], scene(facing), o.lining))
    const [a, b, c, e] = [face.at(o.u0, o.v0), face.at(o.u1, o.v0), face.at(o.u1, o.v1), face.at(o.u0, o.v1)]
    if (o.v0 > 0.5) side(a, b, V)
    side(e, c, [-V[0], -V[1], -V[2]])
    side(a, e, U)
    side(b, c, [-U[0], -U[1], -U[2]])
  }
}

/**
 * The room as a set open toward the viewer: a floor, the wall behind, the side walls there are, skirting,
 * a slope where there is one, and everything on the walls. Windows and doors are openings through the wall,
 * lined to its full thickness, with the daylight of each window worked out for the light. Seen from outside,
 * a wall makes way for the view.
 */
export function buildRoom(d: Design, materials: Materials, selected?: string): RoomModel {
  const s = settingOf(d)
  const root = new THREE.Group()
  const shell = new THREE.Group()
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
  const windows: WindowLight[] = []

  shell.add(
    surface(
      [
        [
          [x0, 0, front],
          [x1, 0, front],
          [x1, 0, back],
          [x0, 0, back]
        ]
      ],
      up,
      materials.floor
    )
  )
  // The floor's own thickness, seen along its front edge.
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(x1 - x0 + (s.walls.left ? WALL : 0) + (s.walls.right ? WALL : 0), 60, back - front + WALL),
    materials.section
  )
  slab.position.set((x0 - (s.walls.left ? WALL : 0) + x1 + (s.walls.right ? WALL : 0)) / 2, -31, -(front + back + WALL) / 2)
  shell.add(slab)
  root.add(shell)

  /** The openings on one face: where each is in the face's own coordinates. */
  const openings = (on: 'back' | 'left' | 'right') =>
    s.met
      .filter(m => m.thing.on === on && inWall(m.thing) && m.box.h > 0)
      .map((m): Opening => {
        const b = m.box
        const [u0, u1] = on === 'back' ? [b.x, b.x + b.w] : [b.z, b.z + b.d]
        return { u0, u1, v0: b.y, v1: b.y + b.h, depth: reveal(m.thing).wall, lining: m.thing.kind === 'door' ? materials.trim : materials.wallPaint }
      })
  /** How thick a wall is drawn where it is cut: as thick as the deepest opening in it says. */
  const thickness = (list: Opening[]) => Math.max(WALL, ...list.map(o => o.depth))

  const wall = new THREE.Group()
  const backOpenings = openings('back')
  wallFace(
    { at: (u, v) => [u, v, back], toward: out },
    [x0, x1],
    [
      [x0, knee],
      [x1, knee]
    ],
    backOpenings,
    materials.wallPaint,
    wall
  )
  root.add(wall)
  hides.push({ object: wall, behind: eye => eye.z < -back })
  /** The cut top of a wall, so the room reads as a model with its lid off. */
  const cap = (group: THREE.Group, x: number, z: number, w: number, depth: number, y: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 6, depth), materials.section)
    mesh.position.set(x + w / 2, y - 2.5, -(z + depth / 2))
    group.add(mesh)
  }
  const backWall = thickness(backOpenings)
  cap(wall, x0, back, x1 - x0, backWall, knee)
  for (const side of ['left', 'right'] as const) {
    if (!s.walls[side]) continue
    const x = side === 'left' ? x0 : x1
    const group = new THREE.Group()
    // The top of the wall along its length, from the front to the corner.
    const top: [number, number][] = sloped
      ? [...profile.map(([at, y]): [number, number] => [back - at, Math.min(H, y)]), ...(profile[0][0] > 0 ? [[back, 0] as [number, number]] : [])].sort(
          (p, q) => p[0] - q[0]
        )
      : [
          [front, H],
          [back, H]
        ]
    if (top[0][0] > front) top.unshift([front, top[0][1]])
    const list = openings(side)
    wallFace({ at: (u, v) => [x, v, u], toward: new THREE.Vector3(side === 'left' ? 1 : -1, 0, 0) }, [front, back], top, list, materials.wallPaint, group)
    const deep = thickness(list)
    if (!sloped) cap(group, side === 'left' ? x - deep : x, front, deep, back - front + backWall, H)
    // The end of the wall, cut where the picture ends.
    const end = new THREE.Mesh(new THREE.PlaneGeometry(deep, H), materials.section)
    end.position.set(side === 'left' ? x - deep / 2 : x + deep / 2, H / 2, -front)
    if (!sloped) group.add(end)
    root.add(group)
    hides.push({ object: group, behind: eye => (side === 'left' ? eye.x < x : eye.x > x) })
  }
  if (!sloped) {
    // The ceiling lets the light through: it is there to be seen, and the day comes in from the open side.
    const ceiling = surface(
      [
        [
          [x0, H, front],
          [x1, H, front],
          [x1, H, back],
          [x0, H, back]
        ]
      ],
      new THREE.Vector3(0, -1, 0),
      materials.ceilingPaint
    )
    root.add(ceiling)
    hides.push({ object: ceiling, behind: eye => eye.y > H })
  }
  let slopePlane: THREE.Plane | undefined
  const roofs = new Map<string, { length: number; frame: THREE.Matrix4 }>()
  if (sloped) {
    const slope = new THREE.Group()
    const inside = new THREE.Vector3(0, -1, 0.4)
    profile.slice(1).forEach((p, n) => {
      const [q0, y0] = profile[n]
      const [q1, y1] = p
      const length = Math.hypot(q1 - q0, y1 - y0)
      const [sin, cos] = [(y1 - y0) / length, (q1 - q0) / length]
      const at = (u: number, v: number): P3 => [u, y0 + v * sin, back - (q0 + v * cos)]
      // Roof windows go in the part that slopes, measured up it from where it starts.
      const list: Opening[] = []
      if (sin > 0.01)
        for (const m of s.met.filter(m => m.thing.on === 'slope' && m.box.h > 0)) {
          const v0 = (m.box.y - y0) / sin
          const long = m.box.h / sin
          list.push({ u0: m.box.x, u1: m.box.x + m.box.w, v0, v1: v0 + long, depth: reveal(m.thing).wall, lining: materials.wallPaint })
          // The window's own frame: across the room, up the slope, and square to it into the room.
          const origin = toScene(at(m.box.x, v0))
          const upSlope = new THREE.Vector3(0, sin, cos)
          const inward = new THREE.Vector3(0, -cos, sin)
          roofs.set(m.thing.id, { length: long, frame: new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), upSlope, inward).setPosition(origin) })
        }
      wallFace(
        { at, toward: sin > 0.01 ? new THREE.Vector3(0, -cos, sin) : inside },
        [x0, x1],
        [
          [x0, length],
          [x1, length]
        ],
        list,
        materials.wallPaint,
        slope
      )
      if (n === 0 && sin > 0.01) slopePlane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, -cos, sin), toScene(at(0, 0)))
    })
    root.add(slope)
    const plane = slopePlane
    if (plane) hides.push({ object: slope, behind: eye => plane.distanceToPoint(eye) < 0 })
  }
  layer(root, LAYER.shell)

  // Skirting runs along every wall, round the columns, and stops at doors and wherever the furniture needs it gone.
  const skirt = d.intent.site?.skirting
  if (skirt && skirt.height > 0) {
    const run = (group: THREE.Object3D, x: number, z: number, w: number, depth: number) => {
      if (w < 1 || depth < 1) return
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, skirt.height, depth), materials.trim)
      mesh.position.set(x + w / 2, skirt.height / 2, -(z + depth / 2))
      mesh.castShadow = mesh.receiveShadow = true
      layer(mesh, LAYER.solid)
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

  const things = s.met
    .filter(met => met.thing.on !== 'slope' || roofs.has(met.thing.id))
    .map(met => {
      const roof = roofs.get(met.thing.id)
      const model = thingModel(met, materials, met.thing.id === selected, roof)
      if (roof) {
        model.group.position.set(0, 0, 0)
        model.group.rotation.set(0, 0, 0)
        model.group.applyMatrix4(roof.frame)
      }
      return model
    })
  for (const t of things) {
    root.add(t.group)
    const met = s.met.find(m => m.thing.id === t.id)!
    const on = met.thing.on
    // What is in or on a wall goes with it when the camera is behind it, and so does a window in the slope.
    if (on === 'left' || on === 'right') hides.push({ object: t.group, behind: eye => (on === 'left' ? eye.x < x0 : eye.x > x1) })
    else if (on === 'back') hides.push({ object: t.group, behind: eye => eye.z < -back })
    else if (slopePlane) {
      const plane = slopePlane
      hides.push({ object: t.group, behind: eye => plane.distanceToPoint(eye) < 0 })
    }
    if (met.thing.kind !== 'window') continue
    // The glass, in the middle of the frame, and the way the window looks into the room.
    const { set } = reveal(met.thing)
    t.group.updateMatrix()
    const frame = t.group.matrix
    const across = new THREE.Vector3(1, 0, 0).transformDirection(frame)
    const upward = new THREE.Vector3(0, 1, 0).transformDirection(frame)
    const inward = new THREE.Vector3(0, 0, 1).transformDirection(frame)
    const [w, h] = [on === 'left' || on === 'right' ? met.box.d : met.box.w, roofs.get(t.id)?.length ?? met.box.h]
    const centre = new THREE.Vector3(w / 2, h / 2, -(set + met.thing.depth / 2)).applyMatrix4(frame)
    windows.push({ centre, inward, across, up: upward, width: w, height: h, roof: on === 'slope' })
  }
  const bounds = new THREE.Box3(toScene([x0, 0, back]), toScene([x1, Math.max(d.height, Math.min(H, d.height + 400)), Math.max(front, back - d.depth - 900)]))
  return { root, things, hides, bounds, windows, slope: slopePlane }
}
