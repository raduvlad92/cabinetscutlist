import * as THREE from 'three'

/** Colours of the stage the model stands on. The page background behind the canvas uses the same mat colour. */
export const STAGE = { mat: '#1d4a3e', line: '#ffffff', accent: '#8fd3ff', fresh: '#8fd3ff', outline: '#ff8a70' }

/** A small deterministic random source, so the grain is the same on every load. */
function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function canvas(width: number, height: number) {
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  return { element, context: element.getContext('2d')! }
}

/** Birch plywood face: a pale ground with long, slightly wavy streaks along U. */
function grainTexture() {
  const size = 1024
  const { element, context: c } = canvas(size, size)
  const next = random(7)
  c.fillStyle = '#e6c998'
  c.fillRect(0, 0, size, size)
  // Broad bands of slightly different tone, like rotary-cut veneer.
  for (let n = 0; n < 26; n++) {
    const y = next() * size
    const h = 30 + next() * 120
    c.fillStyle = next() > 0.5 ? 'rgba(255,240,205,' + (0.05 + next() * 0.09) + ')' : 'rgba(150,104,58,' + (0.03 + next() * 0.06) + ')'
    for (const offset of [-size, 0, size]) c.fillRect(0, y + offset, size, h)
  }
  // Fine streaks. Each starts and ends at the same height so the texture tiles along U.
  for (let n = 0; n < 520; n++) {
    const y = next() * size
    const wave = (next() - 0.5) * 16
    const dark = next() > 0.35
    c.strokeStyle = dark ? 'rgba(132,88,46,' + (0.04 + next() * 0.11) + ')' : 'rgba(255,246,222,' + (0.05 + next() * 0.1) + ')'
    c.lineWidth = 0.6 + next() * 1.8
    for (const offset of [-size, 0, size]) {
      c.beginPath()
      c.moveTo(0, y + offset)
      c.bezierCurveTo(size * 0.3, y + offset + wave, size * 0.7, y + offset - wave, size, y + offset)
      c.stroke()
    }
  }
  const texture = new THREE.CanvasTexture(element)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Plywood edge: the plies as alternating bands across V, with a little variation along U. */
function pliesTexture(plies: number) {
  const { element, context: c } = canvas(256, 128)
  const next = random(23)
  const band = 128 / plies
  for (let n = 0; n < plies; n++) {
    c.fillStyle = n % 2 ? '#b98a57' : '#e3c491'
    c.fillRect(0, n * band, 256, band + 1)
  }
  for (let n = 0; n < 900; n++) {
    c.fillStyle = next() > 0.5 ? 'rgba(90,58,28,' + next() * 0.1 + ')' : 'rgba(255,238,205,' + next() * 0.1 + ')'
    c.fillRect(next() * 256, next() * 128, 1 + next() * 5, 1)
  }
  const texture = new THREE.CanvasTexture(element)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export type Materials = ReturnType<typeof createMaterials>

/** Every material the model uses. Created once per viewport and disposed with it. */
export function createMaterials() {
  const grain = grainTexture()
  const plies = pliesTexture(11)
  const thinPlies = pliesTexture(3)
  const face = new THREE.MeshStandardMaterial({ map: grain, roughness: 0.74, metalness: 0 })
  const edge = new THREE.MeshStandardMaterial({ map: plies, roughness: 0.82, metalness: 0 })
  const backFace = new THREE.MeshStandardMaterial({ map: grain, color: '#f1e3cb', roughness: 0.8, metalness: 0 })
  const backEdge = new THREE.MeshStandardMaterial({ map: thinPlies, roughness: 0.85, metalness: 0 })
  const glow = (base: THREE.MeshStandardMaterial, colour: string, strength: number) => {
    const material = base.clone()
    material.emissive = new THREE.Color(colour)
    material.emissiveIntensity = strength
    return material
  }
  const sheet = (opacity: number) => new THREE.MeshBasicMaterial({ color: STAGE.line, transparent: true, opacity, depthWrite: false, side: THREE.FrontSide })
  const line = (colour: string, opacity: number, through = false) =>
    new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity, depthTest: !through, depthWrite: false })
  return {
    wood: [face, edge],
    woodSelected: [glow(face, '#2f7fd6', 0.1), glow(edge, '#2f7fd6', 0.1)],
    woodFresh: [glow(face, '#2f7fd6', 0.08), glow(edge, '#2f7fd6', 0.08)],
    back: [backFace, backEdge],
    white: new THREE.MeshStandardMaterial({ color: '#f3f4f6', roughness: 0.5, metalness: 0.15 }),
    steel: new THREE.MeshStandardMaterial({ color: '#b9c0c8', roughness: 0.35, metalness: 0.85 }),
    alu: new THREE.MeshStandardMaterial({ color: '#d3d8de', roughness: 0.4, metalness: 0.8 }),
    pull: new THREE.MeshStandardMaterial({ color: '#2c2f33', roughness: 0.45, metalness: 0.6 }),
    // What the case holds: cloth and card, a glossier finish for soles and records, glass and lids.
    item: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, metalness: 0 }),
    itemShiny: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45, metalness: 0 }),
    glass: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.22, metalness: 0.05 }),
    lid: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.38, metalness: 0.55 }),
    hole: new THREE.MeshBasicMaterial({ color: '#30363d' }),
    panelEdge: line('#6b4524', 0.42),
    metalEdge: line('#5d6670', 0.5),
    selected: line(STAGE.accent, 0.95, true),
    fresh: line(STAGE.fresh, 0.9),
    requested: new THREE.LineDashedMaterial({ color: STAGE.outline, dashSize: 28, gapSize: 18, transparent: true, opacity: 0.95, depthTest: false }),
    gridFine: line(STAGE.line, 0.09),
    gridBold: line(STAGE.line, 0.2),
    roomLine: line(STAGE.line, 0.55),
    ceiling: sheet(0.1),
    wall: sheet(0.045),
    shadow: new THREE.ShadowMaterial({ color: '#04130f', opacity: 0.34, depthWrite: false }),
    dispose() {
      for (const texture of [grain, plies, thinPlies]) texture.dispose()
      for (const value of Object.values(this)) {
        for (const item of Array.isArray(value) ? value : [value]) if (item instanceof THREE.Material) item.dispose()
      }
    }
  }
}
