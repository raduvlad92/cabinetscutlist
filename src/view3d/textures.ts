import * as THREE from 'three'
import type { Finish, Floor } from '../look'

/** A small deterministic random source, so every surface is the same on every load. */
export function random(seed: number) {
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
function texture(element: HTMLCanvasElement, colour = true) {
  const t = new THREE.CanvasTexture(element)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  if (colour) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Long, slightly wavy streaks across a strip of wood, in the strip's own frame. */
function streaks(
  c: CanvasRenderingContext2D,
  next: () => number,
  x: number,
  y: number,
  w: number,
  h: number,
  count: number,
  wood: NonNullable<Finish['wood']>
) {
  for (let n = 0; n < count; n++) {
    const at = y + next() * h
    const wave = (next() - 0.5) * Math.min(18, h * 0.3)
    const dark = next() > 0.35
    c.strokeStyle = 'rgba(' + (dark ? wood.dark : wood.light) + ',' + (0.03 + next() * 0.1) * wood.strength + ')'
    c.lineWidth = 0.6 + next() * 1.9
    c.beginPath()
    c.moveTo(x, at)
    c.bezierCurveTo(x + w * 0.3, at + wave, x + w * 0.7, at - wave, x + w, at)
    c.stroke()
  }
}

/** A board's face: grain along U for wood, a faint roller texture for paint. */
export function faceTexture(finish: Finish) {
  const size = finish.wood ? 1024 : 256
  const { element, context: c } = canvas(size, size)
  const next = random(7)
  c.fillStyle = finish.colour
  c.fillRect(0, 0, size, size)
  const wood = finish.wood
  if (!wood) {
    for (let n = 0; n < 2600; n++) {
      c.fillStyle = next() > 0.5 ? 'rgba(255,255,255,' + next() * 0.022 + ')' : 'rgba(0,0,0,' + next() * 0.014 + ')'
      c.fillRect(next() * size, next() * size, 1 + next() * 2, 1 + next() * 2)
    }
    return texture(element)
  }
  // Broad bands of slightly different tone, like rotary-cut veneer.
  for (let n = 0; n < 26; n++) {
    const y = next() * size
    const h = 30 + next() * 120
    c.fillStyle = 'rgba(' + (next() > 0.5 ? wood.light : wood.dark) + ',' + (0.02 + next() * 0.06) * wood.strength + ')'
    for (const offset of [-size, 0, size]) c.fillRect(0, y + offset, size, h)
  }
  // Each streak starts and ends at the same height, so the texture tiles along U.
  for (const offset of [-size, 0, size]) streaks(c, random(11), 0, offset, size, size, 560, wood)
  // A few cathedral arches, as a slab cut through the heart of the tree shows.
  if (wood.strength > 1.2) {
    const arches = random(31)
    for (let n = 0; n < 5; n++) {
      const cy = arches() * size
      const cx = arches() * size
      for (let k = 1; k < 8; k++) {
        c.strokeStyle = 'rgba(' + wood.dark + ',' + 0.07 * wood.strength + ')'
        c.lineWidth = 1 + arches() * 1.5
        c.beginPath()
        c.ellipse(cx, cy, 60 + k * 46, 4 + k * 5.5, 0, -Math.PI * 0.5, Math.PI * 0.5)
        c.stroke()
      }
    }
  }
  return texture(element)
}

/** Plywood edge: the plies as alternating bands across V, with a little variation along U. */
export function pliesTexture(plies: number) {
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
  const t = texture(element)
  t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

const shade = (colour: string, by: number) => {
  const c = new THREE.Color(colour)
  const hsl = { h: 0, s: 0, l: 0 }
  c.getHSL(hsl)
  return '#' + c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + by))).getHexString()
}

/** How many millimetres of floor one repeat of the floor texture covers. */
export const FLOOR_TILE = 2400
/** A floor in real size: boards, a herringbone, tiles, concrete or carpet, with a map of where it is rough. */
export function floorTexture(floor: Floor): { map: THREE.Texture; rough: THREE.Texture } {
  const size = 2048
  const { element, context: c } = canvas(size, size)
  const { element: dull, context: r } = canvas(size / 2, size / 2)
  let next = random(floor.id.length * 41 + 5)
  c.fillStyle = floor.colour
  c.fillRect(0, 0, size, size)
  r.fillStyle = floor.pattern === 'carpet' ? '#ffffff' : floor.pattern === 'concrete' ? '#b4b4b4' : '#8f8f8f'
  r.fillRect(0, 0, size / 2, size / 2)
  const wood = { dark: '58,34,16', light: '246,218,172', strength: 1.3 }
  const board = (x: number, y: number, w: number, h: number) => {
    c.save()
    c.beginPath()
    c.rect(x, y, w, h)
    c.clip()
    c.fillStyle = shade(floor.colour, (next() - 0.5) * 0.085)
    c.fillRect(x, y, w, h)
    streaks(c, next, x - 10, y, w + 20, h, Math.round(h / 2.6), wood)
    c.restore()
    // The joint: a dark line with light caught on its edge.
    c.strokeStyle = 'rgba(30,16,8,.55)'
    c.lineWidth = 1.6
    c.strokeRect(x, y, w, h)
    if (floor.pattern !== 'boards') return
    r.strokeStyle = '#e8e8e8'
    r.lineWidth = 1.2
    r.strokeRect(x / 2, y / 2, w / 2, h / 2)
  }
  const block = (x: number, y: number, turn: number) => {
    const unit = (size * Math.SQRT1_2) / 16
    c.save()
    c.translate(x, y)
    c.rotate(turn)
    board(0, 0, 4 * unit, unit)
    c.restore()
  }
  if (floor.pattern === 'boards') {
    const rows = 14
    const h = size / rows
    for (let n = 0; n < rows; n++) {
      // Ends are staggered, and a board that runs off one side comes back on the other.
      const start = -next() * size * 0.5
      const cuts = [0, 0.42 + next() * 0.16, 1]
      for (const wrap of [0, size]) for (let k = 0; k < 2; k++) board(start + wrap + cuts[k] * size, n * h, (cuts[k + 1] - cuts[k]) * size, h)
    }
  } else if (floor.pattern === 'herringbone') {
    // Blocks four times as long as they are wide, laid at 45°: that repeats exactly across one tile.
    const unit = (size * Math.SQRT1_2) / 16
    const l = 4 * unit
    /** The same block on both sides of the tile's edge gets the same tone and grain. */
    const inside = (x: number, y: number) => {
      const [cx, cy] = [(x - y) * Math.SQRT1_2, (x + y) * Math.SQRT1_2]
      if (cx < -l || cy < -l || cx > size + l || cy > size + l) return false
      const at = (v: number) => Math.round((((v % size) + size) % size) / 4) % (size / 4)
      next = random(at(cx) * 7919 + at(cy) * 104729 + 3)
      for (let k = 0; k < 3; k++) next()
      return true
    }
    c.save()
    c.rotate(Math.PI / 4)
    for (let row = -40; row < 60; row++)
      for (let col = -8; col < 8; col++) {
        const ox = row * unit + col * 2 * l
        const oy = row * unit
        if (inside(ox + l / 2, oy + unit / 2)) block(ox, oy, 0)
        if (inside(ox + l + unit / 2, oy + unit - l / 2)) block(ox + l + unit, oy + unit - l, Math.PI / 2)
      }
    c.restore()
  } else if (floor.pattern === 'tiles') {
    const n = 4
    const s = size / n
    for (let x = 0; x < n; x++)
      for (let y = 0; y < n; y++) {
        c.fillStyle = shade(floor.colour, (next() - 0.5) * 0.035)
        c.fillRect(x * s, y * s, s, s)
        for (let k = 0; k < 160; k++) {
          c.fillStyle = next() > 0.5 ? 'rgba(255,255,255,' + next() * 0.07 + ')' : 'rgba(90,80,66,' + next() * 0.06 + ')'
          const d = 4 + next() * 40
          c.beginPath()
          c.ellipse(x * s + next() * s, y * s + next() * s, d, d * (0.2 + next() * 0.5), next() * 3, 0, Math.PI * 2)
          c.fill()
        }
        c.strokeStyle = '#a49d90'
        c.lineWidth = 3.4
        c.strokeRect(x * s, y * s, s, s)
        r.strokeStyle = '#ffffff'
        r.lineWidth = 2
        r.strokeRect((x * s) / 2, (y * s) / 2, s / 2, s / 2)
      }
  } else {
    const count = floor.pattern === 'carpet' ? 90000 : 9000
    for (let n = 0; n < count; n++) {
      const d = floor.pattern === 'carpet' ? 1.5 + next() * 2.5 : 2 + next() * 60
      const a = floor.pattern === 'carpet' ? 0.16 : 0.022
      c.fillStyle = next() > 0.5 ? 'rgba(255,255,255,' + next() * a + ')' : 'rgba(40,36,30,' + next() * a + ')'
      const [x, y] = [next() * size, next() * size]
      if (floor.pattern === 'carpet') c.fillRect(x, y, d, d)
      else
        for (const [dx, dy] of [
          [0, 0],
          [size, 0],
          [-size, 0],
          [0, size],
          [0, -size]
        ]) {
          c.beginPath()
          c.ellipse(x + dx, y + dy, d, d * 0.7, 0, 0, Math.PI * 2)
          c.fill()
        }
    }
  }
  return { map: texture(element), rough: texture(dull, false) }
}

/** Roller-painted plaster as a height map: barely there, enough to catch raking light. */
export function plasterTexture() {
  const size = 512
  const { element, context: c } = canvas(size, size)
  const next = random(91)
  c.fillStyle = '#808080'
  c.fillRect(0, 0, size, size)
  for (let n = 0; n < 16000; n++) {
    const d = 1 + next() * 3
    c.fillStyle = next() > 0.5 ? 'rgba(255,255,255,' + next() * 0.16 + ')' : 'rgba(0,0,0,' + next() * 0.16 + ')'
    c.fillRect(next() * size, next() * size, d, d)
  }
  return texture(element, false)
}

/** Woven cloth as a height map for garments and folded piles. */
export function clothTexture() {
  const size = 128
  const { element, context: c } = canvas(size, size)
  const next = random(57)
  for (let x = 0; x < size; x += 2)
    for (let y = 0; y < size; y += 2) {
      const v = Math.round(110 + ((x / 2 + y / 2) % 2 ? 34 : -20) + next() * 40)
      c.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'
      c.fillRect(x, y, 2, 2)
    }
  return texture(element, false)
}

/** The sky outside a window: bright at the top, hazy toward the ground. */
export function skyTexture() {
  const { element, context: c } = canvas(4, 128)
  const g = c.createLinearGradient(0, 0, 0, 128)
  g.addColorStop(0, '#9cc4e6')
  g.addColorStop(0.55, '#dcebf3')
  g.addColorStop(0.7, '#eef3ee')
  g.addColorStop(0.74, '#a9bd9a')
  g.addColorStop(1, '#8aa57c')
  c.fillStyle = g
  c.fillRect(0, 0, 4, 128)
  return texture(element)
}
/** What is seen past the edge of the room: a plain studio wall, lighter above. */
export function backdropTexture() {
  const { element, context: c } = canvas(4, 128)
  const g = c.createLinearGradient(0, 0, 0, 128)
  g.addColorStop(0, '#eef0ec')
  g.addColorStop(0.6, '#dfe3de')
  g.addColorStop(1, '#c9cfc9')
  c.fillStyle = g
  c.fillRect(0, 0, 4, 128)
  return texture(element)
}
