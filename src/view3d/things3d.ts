import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Met } from '../model'
import { inWall, reveal } from '../room'
import type { Materials } from './materials'

/**
 * The things on the walls of a room, modelled at their real size. Each is built flat on a wall in its own
 * frame: x along the wall from its left edge, y up from its foot, z out of the wall into the room.
 */
type Kit = {
  m: Materials
  w: number
  h: number
  d: number
  g: THREE.Group
  /** A window or door: how far in from the room side of its wall its frame stands. */
  set?: number
  /** A window in a sloped ceiling. */
  roof?: boolean
}

const box = (k: Kit, material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, radius = 0) => {
  const r = Math.min(radius, w / 2.01, h / 2.01, d / 2.01)
  const mesh = new THREE.Mesh(r > 0 ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d), material)
  mesh.position.set(x + w / 2, y + h / 2, z + d / 2)
  k.g.add(mesh)
  return mesh
}
/** A round bar between two points. */
const bar = (k: Kit, material: THREE.Material, a: [number, number, number], b: [number, number, number], r: number, sides = 20, r2 = r) => {
  const from = new THREE.Vector3(...a)
  const to = new THREE.Vector3(...b)
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, from.distanceTo(to), sides), material)
  mesh.position.copy(from).lerp(to, 0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize())
  k.g.add(mesh)
  return mesh
}
const disc = (k: Kit, material: THREE.Material, x: number, y: number, z: number, r: number, sides = 28) => {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(r, sides), material)
  mesh.position.set(x, y, z)
  k.g.add(mesh)
  return mesh
}

/** A panel radiator: fluted front, grille on top, closed sides, brackets, a thermostat valve and its two pipes. */
function radiator(k: Kit) {
  const { m, w, h, d } = k
  const gap = Math.min(30, d * 0.3)
  const body = d - gap
  const plates = body > 70 ? 2 : 1
  const thick = 12
  for (let n = 0; n < plates; n++) {
    const z = n === 0 ? d - thick : gap
    box(k, m.enamel, 0, 0, z, w, h, thick, 5)
    // Pressed water channels down the plate.
    const count = Math.max(3, Math.round((w - 40) / 46))
    const pitch = (w - 40) / count
    const flute = new THREE.CapsuleGeometry(pitch * 0.34, Math.max(10, h - 90), 4, 10)
    const row = new THREE.InstancedMesh(flute, m.enamel, count)
    const at = new THREE.Matrix4()
    for (let i = 0; i < count; i++) {
      at.makeScale(1, 1, 0.34).setPosition(20 + pitch * (i + 0.5), h / 2, z + (n === 0 ? thick : 0))
      row.setMatrixAt(i, at)
    }
    k.g.add(row)
  }
  if (plates > 1) {
    // Convector fins seen through the top grille.
    const fins = Math.max(4, Math.round(w / 26))
    const fin = new THREE.InstancedMesh(new THREE.BoxGeometry(2, h - 60, body - 28), m.enamel, fins)
    const grille = new THREE.InstancedMesh(new THREE.BoxGeometry(5, 4, body - 6), m.enamel, Math.round(w / 15))
    const at = new THREE.Matrix4()
    for (let i = 0; i < fins; i++) fin.setMatrixAt(i, at.makeTranslation(12 + ((w - 24) * (i + 0.5)) / fins, h / 2, gap + body / 2))
    for (let i = 0; i < grille.count; i++) grille.setMatrixAt(i, at.makeTranslation(8 + ((w - 16) * (i + 0.5)) / grille.count, h + 1, gap + body / 2))
    k.g.add(fin, grille)
    for (const x of [-1, w - 2]) box(k, m.enamel, x, 6, gap, 3, h - 8, body, 1)
    for (const z of [gap, d - 5]) box(k, m.enamel, 0, h - 2, z, w, 5, 5)
  }
  for (const x of [w * 0.16, w * 0.84]) box(k, m.steel, x - 14, h * 0.2, 0, 28, h * 0.6, gap)
  // Valve and thermostat on the right, lockshield on the left, pipes down to the floor or back into the wall.
  const z = gap + body / 2
  const foot = -Math.min(200, k.g.userData.foot as number)
  for (const side of [-1, 1]) {
    const x = side < 0 ? -26 : w + 26
    bar(k, m.chrome, [side < 0 ? 0 : w, 36, z], [x, 36, z], 9)
    bar(k, m.enamel, [x, 30, z], [x, foot, z], 7.5)
    if (foot < -20) bar(k, m.plastic, [x, foot + 5, z], [x, foot, z], 20)
    if (side > 0) {
      bar(k, m.chrome, [x, 24, z], [x, 62, z], 13)
      bar(k, m.plastic, [x, 62, z], [x, 138, z], 21, 28, 18)
    } else bar(k, m.chrome, [x, 24, z], [x, 56, z], 11)
  }
}

/** A round-pin outlet in its frame, one insert for every 71 mm of width. */
function socket(k: Kit) {
  const { m, w, h, d } = k
  const count = Math.max(1, Math.round(w / 75))
  box(k, m.plastic, 0, 0, 0, w, h, Math.max(6, d * 0.7), 4)
  const pitch = w / count
  for (let n = 0; n < count; n++) {
    const [cx, cy] = [pitch * (n + 0.5), h / 2]
    const side = Math.min(pitch, h) * 0.78
    box(k, m.plastic, cx - side / 2, cy - side / 2, d * 0.5, side, side, d * 0.5, 3)
    const ring = new THREE.Mesh(new THREE.RingGeometry(side * 0.33, side * 0.4, 36), m.trim)
    ring.position.set(cx, cy, d + 0.3)
    k.g.add(ring)
    // The well: a shaded cup with two pin holes and the earth clips.
    const well = disc(k, m.metalBox, cx, cy, d + 0.2, side * 0.34, 36)
    well.material = m.metalBox
    for (const dx of [-9.5, 9.5]) disc(k, m.hole, cx + dx, cy, d + 0.6, 2.8)
    for (const dy of [-1, 1]) box(k, m.chrome, cx - 3, cy + dy * side * 0.29 - 2, d * 0.8, 6, 4, d * 0.28)
  }
}

function lightSwitch(k: Kit) {
  const { m, w, h, d } = k
  box(k, m.plastic, 0, 0, 0, w, h, Math.max(5, d * 0.6), 4)
  const count = Math.max(1, Math.round(w / 90))
  const pitch = (w * 0.78) / count
  for (let n = 0; n < count; n++) {
    const rocker = box(k, m.plastic, w * 0.11 + n * pitch + 1, h * 0.11, d * 0.35, pitch - 2, h * 0.78, d * 0.55, 2)
    rocker.rotation.x = 0.07
  }
}

/** Two shut-off valves with a hose thread, on the plates that cover their holes in the wall. */
function water(k: Kit) {
  const { m, w, h, d } = k
  const taps = w >= 100 ? [0.27, 0.73] : [0.5]
  for (const [n, at] of taps.entries()) {
    const x = w * at
    const y = h * 0.62
    bar(k, m.chrome, [x, y, 0], [x, y, 5], 28, 32)
    bar(k, m.chrome, [x, y, 4], [x, y, d * 0.72], 10)
    bar(k, m.chrome, [x, y, d * 0.5], [x, y, d * 0.78], 15, 6)
    bar(k, m.chrome, [x, y, d * 0.62], [x, y - h * 0.4, d * 0.62], 9)
    bar(k, m.brass, [x, y - h * 0.4, d * 0.62], [x, y - h * 0.56, d * 0.62], 11, 6)
    // A wing handle with its coloured cap: blue for cold, red for hot.
    bar(k, m.chrome, [x - 19, y, d * 0.88], [x + 19, y, d * 0.88], 6)
    bar(k, m.chrome, [x, y, d * 0.76], [x, y, d * 0.94], 9)
    bar(k, n === 0 && taps.length > 1 ? m.red : m.blue, [x, y, d * 0.94], [x, y, d], 8)
  }
}

function pipe(k: Kit) {
  const { m, w, h, d } = k
  const count = w > 90 ? 2 : 1
  const r = Math.min(w / count, d) * 0.34
  for (let n = 0; n < count; n++) {
    const x = (w * (n + 0.5)) / count
    bar(k, m.enamel, [x, 0, d - r - 2], [x, h, d - r - 2], r, 28)
    for (let y = 300; y < h - 100; y += 900) {
      const clip = new THREE.Mesh(new THREE.TorusGeometry(r + 2, 2.4, 8, 28), m.steel)
      clip.rotation.x = Math.PI / 2
      clip.position.set(x, y, d - r - 2)
      k.g.add(clip)
      bar(k, m.steel, [x, y, 0], [x, y, d - 2 * r - 2], 4, 10)
    }
    for (const y of [0, h - 6]) bar(k, m.plastic, [x, y, d - r - 2], [x, y + 6, d - r - 2], r + 14, 28)
  }
}

function vent(k: Kit) {
  const { m, w, h, d } = k
  const rim = Math.min(18, w * 0.1)
  box(k, m.hole, rim, rim, 0.4, w - 2 * rim, h - 2 * rim, 0.6)
  box(k, m.trim, 0, 0, 0, w, rim, d, 2)
  box(k, m.trim, 0, h - rim, 0, w, rim, d, 2)
  box(k, m.trim, 0, 0, 0, rim, h, d, 2)
  box(k, m.trim, w - rim, 0, 0, rim, h, d, 2)
  const slats = Math.max(3, Math.floor((h - 2 * rim) / 20))
  for (let n = 0; n < slats; n++) {
    const slat = box(k, m.trim, rim, rim + ((h - 2 * rim) * (n + 0.5)) / slats - 7, 1, w - 2 * rim, 13, 2)
    slat.rotation.x = 0.6
  }
}

/** A fuse box: a steel cabinet let into or hung on the wall, with its door, latch and a window onto the breakers. */
function meter(k: Kit) {
  const { m, w, h, d } = k
  box(k, m.metalBox, 0, 0, 0, w, h, d * 0.9, 3)
  box(k, m.metalBox, 8, 8, d * 0.9, w - 16, h - 16, d * 0.1, 2)
  const [x, y, ww, hh] = [w * 0.16, h * 0.56, w * 0.68, h * 0.2]
  box(k, m.plasticDark, x, y, d * 0.98, ww, hh, 1.5)
  const count = Math.max(4, Math.round(ww / 20))
  for (let n = 0; n < count; n++) {
    box(k, m.plastic, x + 5 + ((ww - 10) * n) / count, y + hh * 0.2, d, (ww - 10) / count - 2, hh * 0.6, 3)
    box(k, n % 5 === 0 ? m.red : m.plasticDark, x + 7 + ((ww - 10) * n) / count, y + hh * 0.46, d + 2, (ww - 10) / count - 6, hh * 0.18, 4)
  }
  bar(k, m.chrome, [w - 30, h * 0.34, d * 0.95], [w - 30, h * 0.34, d + 5], 9)
}

function frame(k: Kit, x: number, y: number, w: number, h: number, t: number, z: number, d: number) {
  box(k, k.m.trim, x, y, z, w, t, d, 3)
  box(k, k.m.trim, x, y + h - t, z, w, t, d, 3)
  box(k, k.m.trim, x, y + t, z, t, h - 2 * t, d, 3)
  box(k, k.m.trim, x + w - t, y + t, z, t, h - 2 * t, d, 3)
}
/**
 * A window in the thickness of its wall: its frame set in from the room side, one or two opening sashes with
 * daylight behind the panes, a handle, and a window board from the frame out over the wall. A roof window has
 * one sash and its handle along the top, and no board.
 */
function window3d(k: Kit) {
  const { m, w, h, d } = k
  const set = k.set ?? 0
  const inner = new THREE.Group()
  inner.position.z = -(set + d)
  k.g.add(inner)
  const f: Kit = { ...k, g: inner }
  frame(f, 0, 0, w, h, 46, 0, d)
  const sashes = !k.roof && w > 900 ? 2 : 1
  const sw = (w - 92) / sashes
  for (let n = 0; n < sashes; n++) {
    const x = 46 + n * sw
    frame(f, x, 46, sw, h - 92, 52, d * 0.3, d * 0.85)
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(1, sw - 104), Math.max(1, h - 196)), m.pane)
    pane.position.set(x + sw / 2, h / 2, d * 0.5)
    inner.add(pane)
  }
  if (k.roof) {
    box(f, m.steel, w / 2 - 70, h - 80, d * 1.05, 140, 22, 14, 4)
    return
  }
  const hx = sashes > 1 ? 46 + sw + 26 : 46 + sw - 26
  box(f, m.steel, hx - 9, h * 0.44, d * 1.12, 18, 46, 8, 3)
  box(f, m.steel, hx - 6, h * 0.44 - 74, d * 1.3, 12, 100, 11, 5)
  // The board across the bottom of the opening, and its nose over the wall with an ear either side.
  const board = 25
  if (set > 1) box(k, m.trim, 0, -board, -set, w, board, set)
  box(k, m.trim, -40, -board, 0, w + 80, board, 30, 4)
}

/**
 * A panelled room door: its leaf set in from the room side of the wall, the architrave round the opening on
 * the room side, its handle, and the quarter circle its leaf sweeps over the floor.
 */
function door(k: Kit) {
  const { m, w, h, d } = k
  const lining = 62
  box(k, m.trim, -lining, 0, 0, lining, h + lining, 18, 3)
  box(k, m.trim, w, 0, 0, lining, h + lining, 18, 3)
  box(k, m.trim, 0, h, 0, w, lining, 18, 3)
  const thick = Math.min(14, d * 0.4)
  const leaf = new THREE.Group()
  leaf.position.z = -((k.set ?? 0) + thick)
  k.g.add(leaf)
  const l: Kit = { ...k, g: leaf }
  box(l, m.trim, 2, 6, 0, w - 4, h - 8, thick, 2)
  // Two raised panels.
  for (const [y, hh] of [
    [h * 0.09, h * 0.36],
    [h * 0.52, h * 0.4]
  ]) {
    frame(l, w * 0.15, y, w * 0.7, hh, 20, 10, 9)
    box(l, m.trim, w * 0.15 + 34, y + 34, 10, w * 0.7 - 68, hh - 68, 6, 3)
  }
  const y = 1040
  box(l, m.steel, w - 78, y - 110, 13, 38, 200, 5, 2)
  bar(l, m.steel, [w - 58, y, 16], [w - 58, y, 62], 9)
  bar(l, m.steel, [w - 62, y, 58], [w - 176, y, 58], 9.5)
  for (const at of [0.12, 0.85]) bar(l, m.steel, [4, h * at, 14], [4, h * at + 90, 14], 7)
  const sweep = new THREE.Mesh(new THREE.RingGeometry(0, w, 40, 1, 0, Math.PI / 2), m.swingArc)
  sweep.rotation.x = Math.PI / 2
  sweep.position.set(0, 2.5 - (k.g.userData.foot as number), 0)
  k.g.add(sweep)
}

/** A column, a wall end or a beam: the same plaster and paint as the walls. */
function plastered(k: Kit) {
  box(k, k.m.wallPaint, 0, 0, 0, k.w, k.h, k.d)
}

export type ThingModel = { id: string; group: THREE.Group; touch: THREE.Mesh; box: Met['box'] }

/**
 * One thing in design coordinates, turned to face out of the wall it is on. `foot` is how far its own foot is
 * above the floor, for what reaches down to it. A roof window is given its place in the slope by the room
 * (`slope`: its length up the slope), which turns it to lie in the slope.
 */
export function thingModel(met: Met, materials: Materials, selected: boolean, slope?: { length: number }): ThingModel {
  const { thing, box: b } = met
  const group = new THREE.Group()
  const side = thing.on === 'left' || thing.on === 'right'
  const along = side ? b.d : b.w
  const out = thing.on === 'back' ? b.d : side ? b.w : thing.depth
  const high = slope ? slope.length : b.h
  group.userData.foot = b.y
  const walled = inWall(thing)
  const { set } = reveal(thing)
  const k: Kit = { m: materials, w: along, h: high, d: out, g: group, set: walled ? set : undefined, roof: !!slope }
  const build = {
    column: plastered,
    wall: plastered,
    beam: plastered,
    radiator,
    socket,
    switch: lightSwitch,
    water,
    pipe,
    vent,
    meter,
    window: window3d,
    door
  }[thing.kind]
  if (along > 0 && high > 0 && out > 0) build(k)
  group.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return
    child.castShadow = child.material !== materials.swingArc && child.material !== materials.pane
    child.receiveShadow = child.material !== materials.swingArc
  })
  // A hand needs more to hold than an 80 mm outlet: the touch box is never smaller than that. A window or door
  // is held anywhere from its frame in the wall to just in front of the wall.
  const grow = (n: number) => Math.max(0, (150 - n) / 2)
  const [gx, gy] = [grow(along), grow(high)]
  const [z0, z1] = walled ? [-(set + out), 60] : [0, out + 30]
  const touch = new THREE.Mesh(new THREE.BoxGeometry(along + 2 * gx, high + 2 * gy, z1 - z0), materials.touch)
  touch.position.set(along / 2, high / 2, (z0 + z1) / 2)
  touch.userData.thingId = thing.id
  group.add(touch)
  if (selected) {
    const rim = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(along + 16, high + 16, z1 - z0 - 20)), materials.thingSelected)
    rim.position.set(along / 2, high / 2, (z0 + z1) / 2)
    rim.renderOrder = 7
    group.add(rim)
  }
  // Design z runs toward the wall: a thing on the back wall starts at its far side and comes out toward the viewer.
  if (thing.on === 'back') group.position.set(b.x, b.y, -(b.z + b.d))
  else if (thing.on === 'left') {
    // The left wall is seen from its right: along it runs from the corner toward the viewer.
    group.position.set(b.x, b.y, -b.z)
    group.rotation.y = Math.PI / 2
  } else if (thing.on === 'right') {
    group.position.set(b.x + b.w, b.y, -(b.z + b.d))
    group.rotation.y = -Math.PI / 2
  }
  return { id: thing.id, group, touch, box: b }
}
