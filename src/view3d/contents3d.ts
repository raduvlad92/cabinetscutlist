import * as THREE from 'three'
import type { Item } from '../contents'
import type { Box } from '../model'
import type { Materials } from './materials'

/** One piece of an item as a box or a cylinder (axis up, or toward the viewer), with its colour and any lean. */
type Piece = { box: Box; colour: string; lean?: number; pivot?: [number, number] }

/**
 * The things the case holds, as a few instanced meshes: hundreds of records or books cost a handful of
 * draw calls. Each item is broken into simple pieces (a book and its spine band, a jar, its label and lid,
 * a shoe's sole, heel and toe) in design coordinates, then placed in the scene, where z runs toward the viewer.
 */
export function buildContents(items: Item[], materials: Materials): THREE.Group {
  const group = new THREE.Group()
  const blocks: Piece[] = []
  const shiny: Piece[] = []
  const glass: Piece[] = []
  const metal: Piece[] = []
  const discs: Piece[] = []
  const add = (list: Piece[], box: Box, colour: string, item?: Item) =>
    list.push({ box, colour, lean: item?.lean, pivot: item?.lean ? [item.box.x, item.box.y] : undefined })
  for (const item of items) {
    const { x, y, z, w, h, d } = item.box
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
        discs.push({ box: { x: x + w * 0.24, y: y + h * 0.29, z: z - 0.6, w: w * 0.52, h: w * 0.52, d: 0.6 }, colour: item.accent })
        break
      case 'disc':
        discs.push({ box: item.box, colour: item.colour })
        discs.push({ box: { x: x + w * 0.34, y: y + h * 0.34, z: z - 0.4, w: w * 0.32, h: h * 0.32, d: 0.4 }, colour: item.accent })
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
        glass.push({ box: { x, y, z, w, h: h * (0.92 - lid), d }, colour: item.colour })
        glass.push({ box: { x: x + w * 0.1, y: y + h * (0.86 - lid), z: z + d * 0.1, w: w * 0.8, h: h * 0.08, d: d * 0.8 }, colour: item.colour })
        metal.push({ box: { x: x + w * 0.06, y: y + h * (1 - lid), z: z + d * 0.06, w: w * 0.88, h: h * lid, d: d * 0.88 }, colour: item.accent })
        // The label, a band a little proud of the glass.
        glass.push({ box: { x: x - 0.6, y: y + h * 0.26, z: z - 0.6, w: w + 1.2, h: h * 0.26, d: d + 1.2 }, colour: '#f3ecd9' })
        break
      }
      case 'tin':
        metal.push({ box: item.box, colour: item.colour })
        glass.push({ box: { x: x - 0.6, y: y + h * 0.2, z: z - 0.6, w: w + 1.2, h: h * 0.6, d: d + 1.2 }, colour: item.accent })
        break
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
  group.add(
    instanced(cube, materials.item, blocks),
    instanced(cube, materials.itemShiny, shiny),
    instanced(round, materials.glass, glass),
    instanced(round, materials.lid, metal),
    instanced(face, materials.itemShiny, discs)
  )
  group.traverse(child => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true
      child.receiveShadow = true
    }
  })
  return group
}

/** All pieces of one material as one instanced mesh, each scaled from a unit shape and coloured on its own. */
function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, pieces: Piece[]) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, pieces.length))
  mesh.count = pieces.length
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Matrix4()
  const colour = new THREE.Color()
  pieces.forEach((piece, n) => {
    const b = piece.box
    // Scene z runs toward the viewer: the design's front face at z is the scene's -z.
    matrix.makeScale(Math.max(0.1, b.w), Math.max(0.1, b.h), Math.max(0.1, b.d))
    matrix.setPosition(b.x + b.w / 2, b.y + b.h / 2, -(b.z + b.d / 2))
    if (piece.lean && piece.pivot) {
      // Tipped to the left about its lower left corner, which turns it anticlockwise as the viewer sees it.
      const [px, py] = piece.pivot
      turn
        .makeTranslation(px, py, 0)
        .multiply(new THREE.Matrix4().makeRotationZ(piece.lean))
        .multiply(new THREE.Matrix4().makeTranslation(-px, -py, 0))
      matrix.premultiply(turn)
    }
    mesh.setMatrixAt(n, matrix)
    mesh.setColorAt(n, colour.set(piece.colour))
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
  return mesh
}
