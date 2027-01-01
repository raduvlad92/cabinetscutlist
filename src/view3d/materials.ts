import * as THREE from 'three'
import { finishOf, floorOf, wallOf } from '../look'
import type { Look } from '../model'
import { backdropTexture, clothTexture, FLOOR_TILE, faceTexture, floorTexture, plasterTexture, pliesTexture, skyTexture } from './textures'

/** Colours of the stage a working drawing stands on. The page background behind the canvas uses the same mat colour. */
export const STAGE = { mat: '#1d4a3e', line: '#ffffff', accent: '#8fd3ff', fresh: '#8fd3ff', outline: '#ff8a70' }

export type Materials = ReturnType<typeof createMaterials>

/** Every material the model uses. Created once per viewport, dressed in the project's colours, and disposed with it. */
export function createMaterials() {
  const birch = faceTexture(finishOf('birch'))
  const plies = pliesTexture(11)
  const thinPlies = pliesTexture(3)
  const plaster = plasterTexture()
  plaster.repeat.set(1 / 420, 1 / 420)
  const cloth = clothTexture()
  cloth.repeat.set(7, 7)
  const sky = skyTexture()
  const backdrop = backdropTexture()
  const face = new THREE.MeshStandardMaterial({ map: birch, roughness: 0.74, metalness: 0 })
  const edge = new THREE.MeshStandardMaterial({ map: plies, roughness: 0.82, metalness: 0 })
  const frontFace = new THREE.MeshStandardMaterial({ map: birch, roughness: 0.6, metalness: 0 })
  const frontEdge = new THREE.MeshStandardMaterial({ map: plies, roughness: 0.7, metalness: 0 })
  const backFace = new THREE.MeshStandardMaterial({ map: birch, color: '#f1e3cb', roughness: 0.8, metalness: 0 })
  const backEdge = new THREE.MeshStandardMaterial({ map: thinPlies, roughness: 0.85, metalness: 0 })
  const selectedFace = new THREE.MeshStandardMaterial({ map: birch, roughness: 0.74, emissive: '#2f7fd6', emissiveIntensity: 0.1 })
  const selectedEdge = new THREE.MeshStandardMaterial({ map: plies, roughness: 0.82, emissive: '#2f7fd6', emissiveIntensity: 0.1 })
  const freshFace = new THREE.MeshStandardMaterial({ map: birch, roughness: 0.74, emissive: '#2f7fd6', emissiveIntensity: 0.08 })
  const freshEdge = new THREE.MeshStandardMaterial({ map: plies, roughness: 0.82, emissive: '#2f7fd6', emissiveIntensity: 0.08 })
  const sheet = (opacity: number) => new THREE.MeshBasicMaterial({ color: STAGE.line, transparent: true, opacity, depthWrite: false, side: THREE.FrontSide })
  const line = (colour: string, opacity: number, through = false) =>
    new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity, depthTest: !through, depthWrite: false })
  const paint = (colour: string, roughness = 0.5) => new THREE.MeshStandardMaterial({ color: colour, roughness, metalness: 0 })
  const wallPaint = new THREE.MeshStandardMaterial({ color: '#f1eee6', roughness: 0.94, metalness: 0, bumpMap: plaster, bumpScale: 1.2 })
  const floor = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62, metalness: 0 })
  const all = {
    wood: [face, edge],
    woodSelected: [selectedFace, selectedEdge],
    woodFresh: [freshFace, freshEdge],
    front: [frontFace, frontEdge],
    back: [backFace, backEdge],
    // How hard a shelf works, over its own grain: easy, near its limit, and past it.
    strain: ['#3f9d5f', '#e0a020', '#d6402f'].map(colour => [
      new THREE.MeshStandardMaterial({ map: birch, color: colour, roughness: 0.7, emissive: colour, emissiveIntensity: 0.18 }),
      new THREE.MeshStandardMaterial({ color: colour, roughness: 0.7, emissive: colour, emissiveIntensity: 0.18 })
    ]),
    white: new THREE.MeshStandardMaterial({ color: '#f3f4f6', roughness: 0.5, metalness: 0.15 }),
    steel: new THREE.MeshStandardMaterial({ color: '#b9c0c8', roughness: 0.32, metalness: 0.9 }),
    alu: new THREE.MeshStandardMaterial({ color: '#d3d8de', roughness: 0.4, metalness: 0.8 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#dfe4e8', roughness: 0.16, metalness: 1 }),
    brass: new THREE.MeshStandardMaterial({ color: '#c79a4b', roughness: 0.3, metalness: 0.95 }),
    copper: new THREE.MeshStandardMaterial({ color: '#b87450', roughness: 0.35, metalness: 0.9 }),
    pull: new THREE.MeshStandardMaterial({ color: '#2c2f33', roughness: 0.4, metalness: 0.7 }),
    // What the case holds: cloth and card, a glossier finish for soles and records, glass and lids.
    item: paint('#ffffff', 0.86),
    itemShiny: paint('#ffffff', 0.45),
    cloth: new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.96,
      metalness: 0,
      sheen: 0.5,
      sheenRoughness: 0.7,
      sheenColor: new THREE.Color('#ffffff'),
      bumpMap: cloth,
      bumpScale: 0.6,
      side: THREE.DoubleSide
    }),
    hanger: paint('#a9774a', 0.55),
    leather: paint('#ffffff', 0.5),
    glass: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.22, metalness: 0.05 }),
    lid: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.38, metalness: 0.55 }),
    hole: new THREE.MeshBasicMaterial({ color: '#30363d' }),
    // The room: paint on plaster, the floor, and the plastic, enamel and glass of the things on the walls.
    wallPaint,
    // Hardly any light reaches a ceiling straight on: what a real one gets off the floor and walls is given here.
    ceilingPaint: new THREE.MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.96, metalness: 0, emissive: '#fff8ea', emissiveIntensity: 0.34 }),
    floor,
    trim: paint('#f7f6f2', 0.42),
    plastic: paint('#f8f8f5', 0.34),
    plasticDark: paint('#3a3d40', 0.5),
    enamel: new THREE.MeshStandardMaterial({ color: '#fbfbf9', roughness: 0.28, metalness: 0.05 }),
    metalBox: paint('#e9eae7', 0.45),
    red: paint('#c8402f', 0.4),
    blue: paint('#2f66b0', 0.4),
    pane: new THREE.MeshStandardMaterial({ map: sky, roughness: 0.08, metalness: 0, emissive: '#ffffff', emissiveMap: sky, emissiveIntensity: 0.55 }),
    section: new THREE.MeshStandardMaterial({ color: '#b9bdb8', roughness: 1 }),
    swingArc: new THREE.MeshBasicMaterial({ color: '#2f7fd6', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    touch: new THREE.MeshBasicMaterial({ visible: false }),
    thingSelected: line('#1c6fd1', 1, true),
    keepOut: new THREE.MeshBasicMaterial({ color: '#e0792b', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    panelEdge: line('#6b4524', 0.42),
    softEdge: line('#2b1d10', 0.16),
    metalEdge: line('#5d6670', 0.5),
    selected: line(STAGE.accent, 0.95, true),
    fresh: line(STAGE.fresh, 0.9),
    requested: new THREE.LineDashedMaterial({ color: STAGE.outline, dashSize: 28, gapSize: 18, transparent: true, opacity: 0.95, depthTest: false }),
    gridFine: line(STAGE.line, 0.09),
    gridBold: line(STAGE.line, 0.2),
    roomLine: line(STAGE.line, 0.55),
    ceiling: sheet(0.1),
    wall: sheet(0.045),
    shadow: new THREE.ShadowMaterial({ color: '#04130f', opacity: 0.34, depthWrite: false })
  }
  const textures = new Map<string, THREE.Texture>([['birch', birch]])
  const floors = new Map<string, ReturnType<typeof floorTexture>>()
  const own = [plies, thinPlies, plaster, cloth, sky, backdrop]
  const surface = (id: string) => {
    let t = textures.get(id)
    if (!t) {
      t = faceTexture(finishOf(id))
      textures.set(id, t)
    }
    return t
  }
  let worn = ''
  return {
    ...all,
    backdrop,
    /** Put the project's colours on: nothing is rebuilt, the same materials change their look. Returns whether anything changed. */
    dress(look: Look): boolean {
      const key = [look.body, look.front, look.wall, look.floor].join('/')
      if (key === worn) return false
      worn = key
      const body = finishOf(look.body)
      const front = finishOf(look.front)
      for (const m of [face, selectedFace, freshFace, backFace, ...all.strain.map(pair => pair[0])]) m.map = surface(look.body)
      // A painted board is painted on its edges too; a wooden one shows its plies.
      for (const [m, finish] of [
        [edge, body],
        [selectedEdge, body],
        [freshEdge, body],
        [backEdge, body],
        [frontEdge, front]
      ] as const) {
        m.map = finish.wood ? (m === backEdge ? thinPlies : plies) : null
        m.color.set(finish.wood ? (finish.id === 'birch' ? '#ffffff' : finish.id === 'walnut' ? '#9c7a62' : '#ecd2ac') : finish.colour)
        m.needsUpdate = true
      }
      backFace.color.set(body.id === 'birch' ? '#f1e3cb' : '#f2f0ec')
      frontFace.map = surface(look.front)
      face.roughness = body.wood ? 0.72 : 0.55
      frontFace.roughness = front.wood ? 0.62 : 0.46
      wallPaint.color.set(wallOf(look.wall).colour)
      const kind = floorOf(look.floor)
      let map = floors.get(kind.id)
      if (!map) {
        map = floorTexture(kind)
        for (const t of [map.map, map.rough]) t.repeat.set(1 / FLOOR_TILE, 1 / FLOOR_TILE)
        floors.set(kind.id, map)
      }
      floor.map = map.map
      floor.roughnessMap = map.rough
      floor.bumpMap = map.rough
      floor.bumpScale = kind.pattern === 'carpet' ? 3 : -1.2
      floor.roughness = kind.pattern === 'carpet' ? 1 : kind.pattern === 'concrete' ? 0.8 : 0.72
      floor.needsUpdate = true
      return true
    },
    dispose() {
      for (const t of [...own, ...textures.values(), ...[...floors.values()].flatMap(f => [f.map, f.rough])]) t.dispose()
      for (const value of Object.values(all)) for (const item of [value].flat(2)) if (item instanceof THREE.Material) item.dispose()
    }
  }
}
