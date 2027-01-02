import type * as THREE from 'three'

/**
 * Who sees what. The camera sees the furniture, the things in the room and the room's shell (floor, walls,
 * ceiling). The sun comes in over the open side of the room, so only the furniture and the things cast its
 * shadow, never the shell. A window's light is shaped by everything, the wall it is in above all.
 *
 * A wall the camera has gone behind is hidden from the camera only: it keeps every shadow it casts, so the
 * light in the room never changes while the view turns.
 */
export const LAYER = {
  solid: 0,
  solidHidden: 1,
  shell: 2,
  shellHidden: 3,
  /** What only shapes the sun: the window frame it shines through. */
  sun: 4
} as const

const all = (object: THREE.Object3D, use: (child: THREE.Object3D) => void) => object.traverse(use)

/** Put everything under `object` on one layer, and remember it as where it belongs. */
export function layer(object: THREE.Object3D, to: number) {
  all(object, child => {
    child.userData.layer = to
    child.layers.set(to)
  })
  return object
}

/** Hide `object` from the camera, or show it again, without touching the shadows it casts. */
export function hide(object: THREE.Object3D, hidden: boolean) {
  if (!!object.userData.hidden === hidden) return
  object.userData.hidden = hidden
  all(object, child => {
    const home = (child.userData.layer as number | undefined) ?? LAYER.solid
    child.layers.set(home === LAYER.shell || home === LAYER.solid ? home + (hidden ? 1 : 0) : home)
  })
}

export const cameraLayers = (layers: THREE.Layers) => {
  layers.set(LAYER.solid)
  layers.enable(LAYER.shell)
}
export const sunLayers = (layers: THREE.Layers) => {
  layers.set(LAYER.solid)
  layers.enable(LAYER.solidHidden)
  layers.enable(LAYER.sun)
}
export const windowLayers = (layers: THREE.Layers) => {
  layers.set(LAYER.solid)
  for (const n of [LAYER.solidHidden, LAYER.shell, LAYER.shellHidden]) layers.enable(n)
}
