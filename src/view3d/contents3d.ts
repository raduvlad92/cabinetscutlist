import * as THREE from 'three'
import type { Item } from '../contents'
import type { Box, Part } from '../model'
import { CLOTH, foldGeometry, garmentGeometry, hangerGeometry, hookGeometry } from './clothes3d'
import type { Materials } from './materials'

/** One piece of an item as a box or a cylinder (axis up, or toward the viewer), with its colour and any lean. */
type Piece = { box: Box; colour: string; lean?: number; pivot?: [number, number]; body: number; matrix?: THREE.Matrix4 }

/**
 * One thing that can move on its own: it drops onto its shelf, or swings from its rail. `rest` names the shelf
 * or rail it is on, so it goes down with that when it bends.
 */
export type Body = {
  hangs: boolean
  parts: { mesh: THREE.InstancedMesh; index: number; base: THREE.Matrix4 }[]
  /** Middle of it across the case, and the rail it hangs from in scene coordinates. */
  x: number
  pivot: [number, number]
  /** How far its weight hangs below the rail. */
  length: number
  rest?: string
}
export type Contents = { group: THREE.Group; bodies: Body[] }

const turn = new THREE.Matrix4()
const step = new THREE.Matrix4()
/** Put a body where it is now: `dy` above its place and swung `angle` out of plumb about its rail. */
export function placeBody(body: Body, dy: number, angle: number) {
  if (angle) {
    const [py, pz] = body.pivot
    turn
      .makeTranslation(0, py + dy, pz)
      .multiply(step.makeRotationX(angle))
      .multiply(step.makeTranslation(0, -py, -pz))
  } else turn.makeTranslation(0, dy, 0)
  for (const part of body.parts) {
    step.multiplyMatrices(turn, part.base)
    part.mesh.setMatrixAt(part.index, step)
    part.mesh.instanceMatrix.needsUpdate = true
  }
}

/** The shelf a thing stands on: the highest one under it. None on the floor of the case. */
const shelfUnder = (b: Box, shelves: Part[]) =>
  shelves.filter(p => p.box.x < b.x + b.w / 2 && p.box.x + p.box.w > b.x + b.w / 2 && p.box.y + p.box.h <= b.y + 1).sort((p, q) => q.box.y - p.box.y)[0]?.id

/**
 * The things the case holds, as a few instanced meshes: hundreds of records or books cost a handful of
 * draw calls. Each item is broken into simple pieces (a book and its spine band, a jar, its label and lid,
 * a shoe's sole, heel and toe) in design coordinates, then placed in the scene, where z runs toward the viewer.
 */
export function buildContents(
  items: Item[],
  materials: Materials,
  shelves: Part[] = [],
  rails: { id: string; x: number; width: number; y: number }[] = []
): Contents {
  const group = new THREE.Group()
  const blocks: Piece[] = []
  const shiny: Piece[] = []
  const glass: Piece[] = []
  const metal: Piece[] = []
  const discs: Piece[] = []
  const folds: Piece[] = []
  const bags: Piece[] = []
  const clothes: Piece[][] = [[], [], [], [], []]
  const hangers: Piece[] = []
  const hooks: Piece[] = []
  const bodies: Body[] = []
  let now = 0
  const add = (list: Piece[], box: Box, colour: string, item?: Item) =>
    list.push({ box, colour, lean: item?.lean, pivot: item?.lean ? [item.box.x, item.box.y] : undefined, body: now })
  for (const item of items) {
    const { x, y, z, w, h, d } = item.box
    now = bodies.length
    const hangs = item.kind === 'garment'
    bodies.push({
      hangs,
      parts: [],
      x: x + w / 2,
      pivot: [y + h, -(z + d / 2)],
      length: h * 0.62,
      rest: hangs ? rails.find(r => Math.abs(r.y - y - h) < 1 && x > r.x - 1 && x < r.x + r.width)?.id : shelfUnder(item.box, shelves)
    })
    switch (item.kind) {
      case 'book':
        add(blocks, item.box, item.colour, item)
        if (!item.flat && item.variant < 2)
          add(blocks, { x, y: y + h * (item.variant === 0 ? 0.84 : 0.7), z: z - 0.6, w, h: h * (item.variant === 0 ? 0.035 : 0.12), d: 0.6 }, item.accent, item)
        break
      case 'sleeve':
        add(blocks, item.box, item.colour)
        break
      case 'cover':
        add(blocks, item.box, item.colour)
        discs.push({ box: { x: x + w * 0.24, y: y + h * 0.29, z: z - 0.6, w: w * 0.52, h: w * 0.52, d: 0.6 }, colour: item.accent, body: now })
        break
      case 'disc':
        discs.push({ box: item.box, colour: item.colour, body: now })
        discs.push({ box: { x: x + w * 0.34, y: y + h * 0.34, z: z - 0.4, w: w * 0.32, h: h * 0.32, d: 0.4 }, colour: item.accent, body: now })
        break
      case 'file':
        add(blocks, item.box, item.colour, item)
        add(blocks, { x: x + w * 0.16, y: y + h * 0.5, z: z - 0.6, w: w * 0.68, h: h * 0.34, d: 0.6 }, item.accent, item)
        add(blocks, { x: x + w * 0.34, y: y + h * 0.16, z: z - 0.6, w: w * 0.32, h: w * 0.32, d: 0.6 }, '#3a3a3a', item)
        break
      case 'shoe': {
        // A pair side by side, toes to the front: a sole, the heel and ankle at the back, the toe box lower.
        const one = w * 0.4
        const heel = [0.105, 0.085, 0.115, 0.15][item.variant] ?? 0.1
        for (const left of [x + w * 0.06, x + w * 0.54]) {
          const sole = Math.min(h * 0.2, 26)
          add(shiny, { x: left, y, z, w: one, h: sole, d }, item.accent)
          add(blocks, { x: left + one * 0.04, y: y + sole, z: z + d * 0.42, w: one * 0.92, h: Math.max(10, h - sole), d: d * 0.56 }, item.colour)
          add(
            blocks,
            { x: left + one * 0.06, y: y + sole, z: z + d * 0.04, w: one * 0.88, h: Math.max(8, (h - sole) * (heel > 0.12 ? 0.32 : 0.48)), d: d * 0.4 },
            item.colour
          )
        }
        break
      }
      case 'jar': {
        const lid = item.variant === 1 ? 0.16 : 0.1
        glass.push({ box: { x, y, z, w, h: h * (0.92 - lid), d }, colour: item.colour, body: now })
        glass.push({ box: { x: x + w * 0.1, y: y + h * (0.86 - lid), z: z + d * 0.1, w: w * 0.8, h: h * 0.08, d: d * 0.8 }, colour: item.colour, body: now })
        metal.push({ box: { x: x + w * 0.06, y: y + h * (1 - lid), z: z + d * 0.06, w: w * 0.88, h: h * lid, d: d * 0.88 }, colour: item.accent, body: now })
        // The label, a band a little proud of the glass.
        glass.push({ box: { x: x - 0.6, y: y + h * 0.26, z: z - 0.6, w: w + 1.2, h: h * 0.26, d: d + 1.2 }, colour: '#f3ecd9', body: now })
        break
      }
      case 'tin':
        metal.push({ box: item.box, colour: item.colour, body: now })
        glass.push({ box: { x: x - 0.6, y: y + h * 0.2, z: z - 0.6, w: w + 1.2, h: h * 0.6, d: d + 1.2 }, colour: item.accent, body: now })
        break
      case 'garment': {
        // Hung a little askew, as hangers are.
        const askew = Math.sin(x * 12.9898) * 0.09
        const at = new THREE.Matrix4().makeTranslation(x + w / 2, y + h, -(z + d / 2)).multiply(new THREE.Matrix4().makeRotationY(askew))
        const thick = [44, 64, 46, 78, 34][item.variant] ?? 46
        const cloth = at
          .clone()
          .multiply(new THREE.Matrix4().makeTranslation(0, -CLOTH.neck, 0))
          .multiply(new THREE.Matrix4().makeScale(w / thick, (h - CLOTH.neck) / (CLOTH.length - CLOTH.neck), d / CLOTH.wide))
          .multiply(new THREE.Matrix4().makeTranslation(0, CLOTH.neck, 0))
        ;(clothes[item.variant] ?? clothes[0]).push({ box: item.box, colour: item.colour, body: now, matrix: cloth })
        hangers.push({ box: item.box, colour: '#ffffff', body: now, matrix: at })
        hooks.push({ box: item.box, colour: '#ffffff', body: now, matrix: at })
        break
      }
      case 'fold':
        add(folds, item.box, item.colour)
        break
      case 'bag': {
        // A soft body, a flap over its front, a clasp and two handles.
        add(bags, { x, y, z, w, h: h * 0.72, d }, item.colour)
        add(bags, { x: x + w * 0.02, y: y + h * 0.34, z: z - 5, w: w * 0.96, h: h * 0.4, d: d * 0.5 }, item.colour)
        add(metal, { x: x + w * 0.45, y: y + h * 0.36, z: z - 9, w: w * 0.1, h: h * 0.07, d: 8 }, item.accent)
        for (const at of [0.24, 0.72]) add(blocks, { x: x + w * at, y: y + h * 0.68, z: z + d * 0.3, w: 9, h: h * 0.28, d: 5 }, item.colour)
        add(blocks, { x: x + w * 0.24, y: y + h * 0.95, z: z + d * 0.3, w: w * 0.48 + 9, h: 8, d: 5 }, item.colour)
        break
      }
      case 'box':
        add(blocks, item.box, item.colour)
        add(blocks, { x: x + w * 0.36, y: y + h * 0.6, z: z - 0.8, w: w * 0.28, h: Math.min(h * 0.1, 30), d: 0.8 }, item.accent)
        add(blocks, { x: x + w * 0.08, y: y + h * 0.32, z: z - 0.8, w: w * 0.22, h: h * 0.14, d: 0.8 }, '#f6f3ea')
        break
    }
  }
  const cube = new THREE.BoxGeometry(1, 1, 1)
  const round = new THREE.CylinderGeometry(0.5, 0.5, 1, 24)
  const face = new THREE.CylinderGeometry(0.5, 0.5, 1, 36).rotateX(Math.PI / 2)
  const fold = folds.length || bags.length ? foldGeometry() : cube
  const put = (geometry: THREE.BufferGeometry, material: THREE.Material, pieces: Piece[]) => {
    if (pieces.length) group.add(instanced(geometry, material, pieces, bodies))
  }
  put(cube, materials.item, blocks)
  put(cube, materials.itemShiny, shiny)
  put(round, materials.glass, glass)
  put(round, materials.lid, metal)
  put(face, materials.itemShiny, discs)
  put(fold, materials.cloth, folds)
  put(fold, materials.leather, bags)
  clothes.forEach((pieces, variant) => {
    if (pieces.length) put(garmentGeometry(variant), materials.cloth, pieces)
  })
  if (hangers.length) {
    put(hangerGeometry(), materials.hanger, hangers)
    put(hookGeometry(), materials.chrome, hooks)
  }
  group.traverse(child => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true
      child.receiveShadow = true
    }
  })
  return { group, bodies }
}

/** All pieces of one material as one instanced mesh, each scaled from a unit shape and coloured on its own. */
function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, pieces: Piece[], bodies: Body[]) {
  const mesh = new THREE.InstancedMesh(geometry, material, pieces.length)
  const colour = new THREE.Color()
  pieces.forEach((piece, n) => {
    const b = piece.box
    let matrix = piece.matrix
    if (!matrix) {
      // Scene z runs toward the viewer: the design's front face at z is the scene's -z.
      matrix = new THREE.Matrix4().makeScale(Math.max(0.1, b.w), Math.max(0.1, b.h), Math.max(0.1, b.d))
      matrix.setPosition(b.x + b.w / 2, b.y + b.h / 2, -(b.z + b.d / 2))
      if (piece.lean && piece.pivot) {
        // Tipped to the left about its lower left corner, which turns it anticlockwise as the viewer sees it.
        const [px, py] = piece.pivot
        matrix.premultiply(
          new THREE.Matrix4()
            .makeTranslation(px, py, 0)
            .multiply(new THREE.Matrix4().makeRotationZ(piece.lean))
            .multiply(new THREE.Matrix4().makeTranslation(-px, -py, 0))
        )
      }
    }
    mesh.setMatrixAt(n, matrix)
    mesh.setColorAt(n, colour.set(piece.colour))
    bodies[piece.body].parts.push({ mesh, index: n, base: matrix })
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
  // Things swing and drop a little way out of where they rest.
  if (mesh.boundingSphere) mesh.boundingSphere.radius += 400
  return mesh
}
