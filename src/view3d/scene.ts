import * as THREE from 'three'
import { ceilingProfile, ceilingValid } from '../ceiling'
import type { Item } from '../contents'
import { fmt, stretches, type Box, type Design, type Hardware, type Part } from '../model'
import { type Bend, curve } from '../physics'
import { ina, openBox, pull } from '../shapes'
import { type Body, buildContents } from './contents3d'
import { beamFaces, boxFaces, cutPanel, extrudeFaces, outlineGeometry, type P3, shapeFaces, sheetGeometry, solidGeometry, toScene } from './geometry'
import type { Materials } from './materials'
import { buildRoom, type RoomModel } from './room3d'

export type Fronts = 'closed' | 'open' | 'hidden'
/** A door leaf that can move: hinged leaves turn about their hinge line, sliding leaves travel along x. */
export type Leaf = { id: string; group: THREE.Group; home: number; turn: number; travel: number; width: number }
/** A shelf or rail that can be shown bent: where its surface is when straight, and the sag curve along it. */
export type Flex = { id: string; mesh: THREE.Mesh; flat: Float32Array; drop: (x: number) => number }
/** A dimension between two points, drawn `offset` away from them. All in design coordinates. */
export type Dimension = { a: P3; b: P3; offset: P3; label: string }
export type Hotspot = { id: string; label: string; at: P3 }
export type Model = {
  root: THREE.Group
  /** The furniture with everything in it, as one body that can lean over its front edge. */
  body: THREE.Group
  /** What hides once the camera goes behind it. */
  hides: RoomModel['hides']
  room: RoomModel | null
  bodies: Body[]
  flex: Flex[]
  leaves: Leaf[]
  pickable: THREE.Mesh[]
  bounds: THREE.Box3
  dimensions: Dimension[]
  labels: { at: P3; text: string }[]
  hotspots: Hotspot[]
  wallZ: number
}
/** `items` are the things the case holds, drawn on its shelves behind the fronts. */
export type ModelOptions = {
  fronts: Fronts
  bay: number
  selected?: string
  fresh?: string[]
  outline?: Design
  items?: Item[]
  /** In its room, as it will look; otherwise on the grid of a working drawing. */
  inRoom?: boolean
  /** The thing on a wall that is picked. */
  thing?: string
  /** How far everything bends, to draw shelves that can sag and colour them by how hard they work. */
  bends?: Bend[]
}

const hash = (text: string) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 997, 7) / 997

/** Marks every mesh under `object` as casting and receiving shadows. */
function shadows(object: THREE.Object3D) {
  object.traverse(child => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true
      child.receiveShadow = true
    }
  })
  return object
}

/** A plywood panel (or any solid) with its edge lines. */
function solid(faces: P3[][], thickness: number, material: THREE.Material | THREE.Material[], lines: THREE.Material | null, seed = 0, outward?: P3[]) {
  const geometry = solidGeometry(faces, thickness, seed, outward)
  const mesh = new THREE.Mesh(geometry, material)
  if (lines) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 20), lines))
  return mesh
}
/** The faces of a part as it is cut: a plain box, a shaped panel, or a panel with openings sawn in it. */
function partFaces(part: Part): { faces: P3[][]; outward?: P3[] } {
  if (part.shape) return { faces: shapeFaces(part.shape, part.box) }
  return part.cutouts?.length ? cutPanel(part.box, part.cutouts) : { faces: boxFaces(part.box) }
}

/** The Element System Ina bracket: wall leg, arm under the board and the stiffening rib across the bend. */
function bracket(b: Box, materials: Materials) {
  const g = ina(b)
  const group = new THREE.Group()
  const plate = g.wall - g.steel
  const under = g.top - g.steel
  const rib = plate - g.rib
  const left = g.cx - g.ribWidth / 2
  const piece = (ring: P3[], offset: P3) => group.add(solid(extrudeFaces(ring, offset), 0, materials.white, materials.metalEdge))
  piece(
    g.leg.map(([x, y]): P3 => [x, y, plate]),
    [0, 0, g.steel]
  )
  piece(
    g.arm.map(([x, z]): P3 => [x, under, z]),
    [0, g.steel, 0]
  )
  // The rib in three convex pieces: under the arm, down the leg, and the gusset in the bend.
  const across: P3 = [g.ribWidth, 0, 0]
  piece(
    [
      [left, under, plate],
      [left, under, g.front + g.tip / 2],
      [left, under - g.rib, g.front + g.tip],
      [left, under - g.rib, plate]
    ],
    across
  )
  piece(
    [
      [left, under - g.rib, rib],
      [left, under - g.rib, plate],
      [left, g.bottom + g.tip / 2, plate],
      [left, g.bottom + g.tip, rib]
    ],
    across
  )
  piece(
    [
      [left, under - g.rib, rib - g.fillet],
      [left, under - g.rib, rib],
      [left, under - g.rib - g.fillet, rib]
    ],
    across
  )
  for (const hole of g.holes) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(hole.r, 16), materials.hole)
    disc.position.copy(toScene([hole.x, hole.y, plate - 0.15]))
    group.add(disc)
  }
  return group
}

/** The pull on a leaf, in the leaf's own coordinates (x measured from `originX`). */
function handle(d: Design, part: Part, originX: number, materials: Materials) {
  const spec = pull(d, part)
  const group = new THREE.Group()
  if (!spec) return group
  const front = -part.box.z
  if (spec.kind === 'bar') {
    const radius = spec.width / 2
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, spec.length, 20), materials.pull)
    bar.position.set(spec.x - originX, spec.y, front + 24 + radius)
    group.add(bar)
    for (const offset of [-48, 48]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 24 + radius, 12), materials.pull)
      leg.rotation.x = Math.PI / 2
      leg.position.set(spec.x - originX, spec.y + offset, front + (24 + radius) / 2)
      group.add(leg)
    }
  } else {
    // A flush pull let into the face: a dark oval cup with a lighter rim.
    const oval = (width: number, length: number) => {
      const r = width / 2
      const shape = new THREE.Shape()
      shape.absarc(0, length / 2 - r, r, 0, Math.PI, false)
      shape.absarc(0, -length / 2 + r, r, Math.PI, Math.PI * 2, false)
      return new THREE.ShapeGeometry(shape, 12)
    }
    const rim = new THREE.Mesh(oval(spec.width, spec.length), materials.alu)
    rim.position.set(spec.x - originX, spec.y, front + 0.4)
    const cup = new THREE.Mesh(oval(spec.width - 6, spec.length - 6), materials.pull)
    cup.position.set(spec.x - originX, spec.y, front + 0.7)
    group.add(rim, cup)
  }
  return group
}

/** Grid lines every 100 mm (bold every 500 mm) on a plane spanned by two axes. */
function grid(at: (u: number, v: number) => P3, u: [number, number], v: [number, number], materials: Materials) {
  const fine: number[] = []
  const bold: number[] = []
  const push = (list: number[], a: P3, b: P3) => {
    const p = toScene(a)
    const q = toScene(b)
    list.push(p.x, p.y, p.z, q.x, q.y, q.z)
  }
  for (let k = Math.ceil(u[0] / 100); k * 100 <= u[1]; k++) push(k % 5 ? fine : bold, at(k * 100, v[0]), at(k * 100, v[1]))
  for (let k = Math.ceil(v[0] / 100); k * 100 <= v[1]; k++) push(k % 5 ? fine : bold, at(u[0], k * 100), at(u[1], k * 100))
  const lines = (positions: number[], material: THREE.Material) => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    return new THREE.LineSegments(geometry, material)
  }
  const group = new THREE.Group()
  group.add(lines(fine, materials.gridFine), lines(bold, materials.gridBold))
  return group
}

/**
 * The design as a three.js scene graph: panels with grain and plies, fittings, moving leaves, and the
 * room it stands in (floor grid, wall, and the ceiling when it slopes). Rebuilt whenever the design changes.
 */
export function buildModel(
  d: Design,
  materials: Materials,
  { fronts, bay, selected, fresh = [], outline, items = [], inRoom = false, thing, bends = [] }: ModelOptions
): Model {
  const root = new THREE.Group()
  const body = new THREE.Group()
  const flex: Flex[] = []
  const edges = inRoom ? materials.softEdge : materials.panelEdge
  const furniture = new THREE.Group()
  const leaves: Leaf[] = []
  const pickable: THREE.Mesh[] = []
  const hotspots: Hotspot[] = []
  const wallZ = d.depth

  const dress = (mesh: THREE.Mesh, part: Part) => {
    mesh.userData.partId = part.id
    pickable.push(mesh)
    if (part.id === selected) {
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 20), materials.selected)
      lines.renderOrder = 6
      mesh.add(lines)
    } else if (fresh.includes(part.id)) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 20), materials.fresh))
    const b = part.box
    hotspots.push({ id: part.id, label: part.id + ' ' + part.label, at: [b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2] })
  }
  const woodFor = (part: Part) => {
    if (part.id === selected) return materials.woodSelected
    if (fresh.includes(part.id)) return materials.woodFresh
    if (part.role === 'Back' || part.role === 'Access panel') return materials.back
    // What is seen with the doors closed wears the colour of the fronts.
    if (inRoom && (part.role === 'Door' || part.role === 'Filler' || (part.role === 'Plinth' && part.box.z < d.depth * 0.3))) return materials.front
    return materials.wood
  }

  for (const part of d.parts) {
    const b = part.box
    if (b.w <= 0 || b.h <= 0 || b.d <= 0) continue
    const door = d.doors.find(item => item.id === part.id)
    if (!door) {
      const bend = bends.find(item => item.id === part.id)
      if (bend) {
        const { faces, outward } = beamFaces(b, 28)
        const mesh = solid(faces, part.t, materials.strain[bend.share > 1 ? 2 : bend.share > 0.7 ? 1 : 0], null, hash(part.id), outward)
        dress(mesh, part)
        furniture.add(mesh)
        flex.push(flexOf(bend, mesh))
        continue
      }
      const { faces, outward } = partFaces(part)
      const mesh = solid(faces, part.t, woodFor(part), edges, hash(part.id), outward)
      dress(mesh, part)
      furniture.add(mesh)
      continue
    }
    if (fronts === 'hidden') continue
    // A hinged leaf is built around its hinge line so it can turn; a sliding leaf travels along x.
    const origin = door.hand ? door.pivot : 0
    const group = new THREE.Group()
    group.position.x = origin
    const mesh = solid(boxFaces({ ...b, x: b.x - origin }), part.t, woodFor(part), edges, hash(part.id))
    dress(mesh, part)
    group.add(mesh, handle(d, part, origin, materials))
    furniture.add(group)
    const swing = ((door.limit?.angle ?? door.angle) * Math.PI) / 180
    leaves.push({
      id: part.id,
      group,
      home: origin,
      turn: door.hand ? (door.hand === 'left' ? -swing : swing) : 0,
      travel: door.hand ? 0 : openBox(d, part, bay).x - b.x,
      width: b.w
    })
  }

  for (const item of d.hardware) {
    const b = item.box
    if (!b || item.assemblyOnly || b.w <= 0 || b.h <= 0 || b.d <= 0) continue
    const mesh = fitting(item, b, materials)
    furniture.add(mesh)
    if (item.sku === 'RAIL') {
      const bend = bends.find(x => x.kind === 'rail' && Math.abs(x.x - b.x) < 30 && Math.abs(x.y - b.y - b.h / 2) < 30)
      if (bend && mesh instanceof THREE.Mesh) flex.push(flexOf(bend, mesh))
    }
  }
  shadows(furniture)
  body.add(furniture)
  root.add(body)

  const bounds = new THREE.Box3().setFromObject(furniture)
  // The things on the shelves stay inside the case, so they are left out of the framing.
  const rails = d.bays.flatMap(at => (at.rails ?? []).map((rail, n) => ({ id: 'rail-' + at.id + '-' + n, x: at.x, width: at.width, y: rail.y })))
  const held = items.length
    ? buildContents(
        items,
        materials,
        d.parts.filter(p => p.role === 'Shelf'),
        rails
      )
    : null
  if (held) body.add(held.group)
  if (bounds.isEmpty()) bounds.set(new THREE.Vector3(0, 0, -Math.max(1, d.depth)), new THREE.Vector3(Math.max(1, d.width), Math.max(1, d.height), 0))

  // What an option would replace: the requested outline, dashed.
  if (outline) {
    const boxes: Box[] =
      outline.intent.form === 'case'
        ? [{ x: 0, y: 0, z: 0, w: outline.width, h: outline.height, d: outline.depth }]
        : outline.parts
            .filter(
              p =>
                p.role === 'Shelf' &&
                !d.parts.some(q => q.id === p.id && q.box.x === p.box.x && q.box.y === p.box.y && q.box.w === p.box.w && q.box.d === p.box.d)
            )
            .map(p => p.box)
    for (const b of boxes) {
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(solidGeometry(boxFaces(b), 0)), materials.requested)
      lines.computeLineDistances()
      lines.renderOrder = 4
      root.add(lines)
    }
  }

  const common = { root, body, leaves, pickable, bodies: held?.bodies ?? [], flex, dimensions: dimensions(d, selected), hotspots, wallZ }
  if (inRoom) {
    const room = buildRoom(d, materials, thing)
    root.add(room.root)
    return { ...common, room, hides: room.hides, bounds, labels: [] }
  }
  const { wall, ceiling, floor, labels } = room(d, bounds, materials)
  root.add(floor, wall, ceiling)
  return { ...common, room: null, hides: [{ object: wall, behind: eye => eye.z <= 1 - wallZ }], bounds, labels }
}

/** A mesh with the curve it takes under its load. */
function flexOf(bend: Bend, mesh: THREE.Mesh): Flex {
  return {
    id: bend.id,
    mesh,
    flat: Float32Array.from(mesh.geometry.getAttribute('position').array),
    drop: x => {
      const at = x - bend.x
      const span = bend.spans.find(([a, b]) => at >= a && at <= b)
      return span ? bend.sag * curve((at - span[0]) / (span[1] - span[0])) : 0
    }
  }
}
/** Bend a shelf or rail to `by` times its sag. */
export function flexTo(f: Flex, by: number) {
  const position = f.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
  const out = position.array as Float32Array
  for (let n = 0; n < out.length; n += 3) out[n + 1] = f.flat[n + 1] - f.drop(f.flat[n] + f.mesh.position.x) * by
  position.needsUpdate = true
}

function fitting(item: Hardware, b: Box, materials: Materials): THREE.Object3D {
  if (item.sku.startsWith('10928-')) return bracket(b, materials)
  const middle = toScene([b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2])
  if (item.sku === 'RAIL') {
    // An oval tube on its edge, in short lengths so it can be drawn bent.
    const geometry = new THREE.CylinderGeometry(0.5, 0.5, b.w, 20, 24)
      .rotateZ(Math.PI / 2)
      .scale(1, b.h, b.d)
      .translate(middle.x, middle.y, middle.z)
    return new THREE.Mesh(geometry, materials.chrome)
  }
  if (item.sku === 'RAIL-END') {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, b.w, 24), materials.chrome)
    mesh.rotation.z = Math.PI / 2
    mesh.scale.set(b.h, 1, b.d)
    mesh.position.copy(middle)
    return mesh
  }
  if (item.sku === 'LEG') {
    const group = new THREE.Group()
    const r = Math.min(b.w, b.d) * 0.24
    const post = new THREE.Mesh(new THREE.CylinderGeometry(r, r, b.h, 20), materials.plasticDark)
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.5, r * 1.7, 12, 24), materials.plasticDark)
    const plate = new THREE.Mesh(new THREE.BoxGeometry(b.w, 6, b.d), materials.plasticDark)
    foot.position.y = 6 - b.h / 2
    plate.position.y = b.h / 2 - 3
    group.add(post, foot, plate)
    group.position.copy(middle)
    return group
  }
  if (item.sku === 'VENT-GRILLE') {
    const group = new THREE.Group()
    group.add(solid(boxFaces(b), 0, materials.plasticDark, null))
    const slats = Math.max(2, Math.round(b.h / 14))
    for (let n = 0; n < slats; n++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(b.w - 12, b.h / slats - 4, 3), materials.alu)
      slat.position.copy(toScene([b.x + b.w / 2, b.y + (b.h * (n + 0.5)) / slats, b.z - 1.5]))
      group.add(slat)
    }
    return group
  }
  return solid(boxFaces(b), 0, item.sku === 'SL-PROFILE' ? materials.alu : materials.steel, materials.metalEdge)
}

/** The floor grid, the wall behind and, under a slope, the ceiling in cutaway. */
function room(d: Design, bounds: THREE.Box3, materials: Materials) {
  const wallForm = d.intent.form === 'wall'
  const wallZ = d.depth
  const wall = new THREE.Group()
  const ceiling = new THREE.Group()
  const floor = new THREE.Group()
  const labels: { at: P3; text: string }[] = []
  const size = bounds.getSize(new THREE.Vector3())
  const reach = Math.ceil((Math.max(size.x, size.y, size.z, 600) * 2.2 + 800) / 500) * 500
  const middle = (bounds.min.x + bounds.max.x) / 2
  const x: [number, number] = [Math.floor((middle - reach) / 500) * 500, Math.ceil((middle + reach) / 500) * 500]
  const top = Math.max(bounds.max.y + 700, 1200)

  const c = d.intent.ceiling
  const sloped = c.slope === 'back' && ceilingValid(c) && d.parts.length > 0
  const margin = Math.min(320, Math.max(180, d.width * 0.18))
  const front = wallZ + Math.max(260, d.depth * 0.7)
  const out = sloped && c.beyond === 'level' && c.from < front + 500 ? Math.max(front, c.from + 220) : front
  const profile = sloped ? ceilingProfile(c, out, Math.max(wallForm ? bounds.max.y : d.height, 0) + 380) : []
  const knee = sloped ? Math.max(profile[0][1], 0) : top

  // Floor: grid and a shadow catcher. Wall shelves hang clear of it, so they get the wall only.
  if (!wallForm) {
    floor.add(grid((u, v) => [u, 0.6, v], x, [wallZ - reach, wallZ], materials))
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(x[1] - x[0], reach), materials.shadow)
    catcher.rotation.x = -Math.PI / 2
    catcher.position.set((x[0] + x[1]) / 2, 0, -(wallZ - reach / 2))
    catcher.receiveShadow = true
    catcher.renderOrder = -2
    floor.add(catcher)
  }
  // Wall: grid up to where the ceiling meets it, a faint tint and a shadow catcher.
  const wallTop = sloped ? knee : top
  if (wallTop > 1) {
    wall.add(grid((u, v) => [u, v, wallZ - 0.6], x, [0, wallTop], materials))
    for (const material of [materials.wall, materials.shadow]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(x[1] - x[0], wallTop), material)
      plane.position.set((x[0] + x[1]) / 2, wallTop / 2, -wallZ)
      plane.receiveShadow = material === materials.shadow
      plane.renderOrder = -2
      wall.add(plane)
    }
  }
  if (sloped) {
    const [x0, x1] = [-margin, d.width + margin]
    const at = (px: number, [s, y]: [number, number]): P3 => [px, y, wallZ - s]
    const inside = new THREE.Vector3(0, -1, 0.4)
    profile.slice(1).forEach((p, n) => {
      const ring = [at(x0, profile[n]), at(x1, profile[n]), at(x1, p), at(x0, p)]
      const sheet = new THREE.Mesh(sheetGeometry(ring, inside), materials.ceiling)
      sheet.renderOrder = -1
      ceiling.add(sheet, new THREE.LineSegments(outlineGeometry(ring), materials.roomLine))
    })
    const slope = profile.findIndex((p, n) => n > 0 && p[1] - profile[n - 1][1] > 0.5)
    const [a, b] = slope > 0 ? [profile[slope - 1], profile[slope]] : [profile[0], profile[1]]
    labels.push({ at: at(x1, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), text: slope > 0 ? 'ceiling ' + fmt(c.angle) + '°' : 'level ceiling' })
  }
  return { wall, ceiling, floor, labels }
}

/** The dimensions shown over the model: overall size, and both heights under a slope. */
function dimensions(d: Design, selected?: string): Dimension[] {
  if (!d.parts.length) return []
  const gap = Math.max(70, Math.min(150, Math.max(d.width, d.height) * 0.09))
  if (d.intent.form === 'wall') {
    const shelves = d.parts.filter(p => p.role === 'Shelf')
    const board = shelves.find(p => p.id === selected) ?? [...shelves].sort((a, b) => b.box.y - a.box.y)[0]
    if (!board) return []
    const b = board.box
    const y = b.y + b.h
    return [
      { a: [b.x, y, b.z], b: [b.x + b.w, y, b.z], offset: [0, 0, -gap * 0.7], label: fmt(b.w) + ' mm' },
      { a: [b.x, y, b.z], b: [b.x, y, b.z + b.d], offset: [-gap * 0.7, 0, 0], label: fmt(b.d) + ' mm' }
    ]
  }
  const list: Dimension[] = [
    ...stretches(d).map(s => ({ a: [s.x, 0, 0], b: [s.x + s.width, 0, 0], offset: [0, 0, -gap], label: fmt(s.width) + ' mm' }) as Dimension),
    { a: [d.width, 0, 0], b: [d.width, 0, d.depth], offset: [gap, 0, 0], label: fmt(d.depth) + ' mm' }
  ]
  const side = d.parts.filter(p => p.role === 'Side' && p.shape).at(-1)
  if (side) {
    const back = Math.max(...side.shape!.profile.map(([z]) => z))
    const backTop = Math.max(...side.shape!.profile.filter(([z]) => z > back - 1e-6).map(([, y]) => y))
    list.push(
      { a: [0, 0, 0], b: [0, d.height, 0], offset: [-gap, 0, 0], label: fmt(d.height) + ' mm' },
      { a: [d.width, 0, back], b: [d.width, backTop, back], offset: [gap, 0, 0], label: fmt(Math.round(backTop * 10) / 10) + ' mm' }
    )
  } else {
    list.push({ a: [0, 0, 0], b: [0, d.height, 0], offset: [-gap, 0, 0], label: fmt(d.height) + ' mm' })
  }
  return list
}

/** Frees the GPU buffers of a model that is being replaced. Materials are shared and outlive it. */
export function disposeModel(model: Model) {
  model.root.traverse(child => {
    if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) child.geometry.dispose()
    if (child instanceof THREE.InstancedMesh) child.dispose()
  })
}
