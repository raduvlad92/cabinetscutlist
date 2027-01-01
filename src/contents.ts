import type { Box, Design, Purpose } from './model'
import { needFor } from './needs'

/**
 * What a finished case looks like full: the books, records, shoes, files or jars it was made for, laid
 * out level by level so a first-time visitor sees the end result, not just boards. The layout is a pure,
 * deterministic function of the design: the same case always gets the same books in the same colours.
 */
export type ItemKind = 'book' | 'sleeve' | 'cover' | 'disc' | 'shoe' | 'file' | 'jar' | 'tin' | 'box' | 'garment' | 'fold' | 'bag'
/** What hangs on a rail, by `variant`. */
export const GARMENTS = ['shirt', 'jacket', 'dress', 'coat', 'trousers'] as const
export type Item = {
  kind: ItemKind
  /** Design coordinates: x from the case's left, y up from the floor, z from the front toward the wall. */
  box: Box
  colour: string
  /** A second colour: a spine band, a sleeve's print, a sole, a lid or a label. */
  accent: string
  /** Which of a kind's shapes: a trainer or a boot, a tall jar or a squat one. */
  variant: number
  /** Tipped toward the left about its lower left corner, in radians: the last book in a row resting on its neighbour. */
  lean?: number
  /** Lying on its side, as books in a stack do. */
  flat?: boolean
}

/** A small seeded random source (mulberry32), so a design is always filled the same way. */
function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = <T>(r: () => number, list: readonly T[]) => list[Math.floor(r() * list.length) % list.length]
const r1 = (n: number) => Math.round(n * 10) / 10

// Muted cloth and paper colours, so a full case reads as books and not as a rainbow.
const BOOKS = ['#7b3f35', '#2f4b5e', '#5d6d4b', '#b58a4c', '#8a4a43', '#d9c9a7', '#3b3c44', '#6c8890', '#a8613b', '#e6dcc6', '#45604f', '#94795b']
const BANDS = ['#d9b45f', '#efe6d2', '#2b2b2e', '#c9a25a']
// Record sleeve spines are mostly white, black and card, with a few in colour.
const SLEEVES = ['#efeadf', '#1f1f23', '#cdbd9e', '#efeadf', '#26262b', '#8c3b2f', '#35526d', '#d6a23d', '#6f7f59', '#e6dfcf', '#5c4b6e', '#b9b6ae']
const SHOES = [
  { colour: '#f1efe9', accent: '#c94f3d' },
  { colour: '#2a2a2e', accent: '#d8d2c4' },
  { colour: '#9a6a43', accent: '#3a2a1f' },
  { colour: '#2f4a6b', accent: '#f1efe9' },
  { colour: '#b23a3a', accent: '#2a2a2e' },
  { colour: '#c7b79a', accent: '#6b5a44' },
  { colour: '#5f6f5a', accent: '#efe9dc' }
]
// Lever arch files in office colours.
const FILES = ['#1f3a68', '#a9322d', '#2f6b3a', '#222326', '#6b7178', '#c9a227', '#3d7fb8', '#7a4a8c']
// What is in the jars: jam, pickles, honey, apricots, beans, rice, passata, olives, lentils.
const JARS = ['#8e2236', '#6f7d2c', '#d1902a', '#e08a3a', '#a8552e', '#ece2c8', '#b3352a', '#59613a', '#b5833f']
const LIDS = ['#c9ced4', '#b3352a', '#e9e3d6', '#c9ced4', '#d1a640']
const TIN_LABELS = ['#b3352a', '#2f6b3a', '#d1902a', '#2f4b5e']
const BOXES = [
  { colour: '#c9a679', accent: '#7d6040' },
  { colour: '#e7e2d6', accent: '#9b9488' },
  { colour: '#8c9a9e', accent: '#4c5a5e' },
  { colour: '#7f9a7a', accent: '#455a42' }
]

// Wool, denim, linen and cotton: a wardrobe of mostly quiet colours with a few that are not.
const CLOTH = [
  '#2f3b4c',
  '#e9e4d8',
  '#7c8a93',
  '#3a3a3d',
  '#b9a58a',
  '#5b6b57',
  '#a5524a',
  '#d8c7ad',
  '#4b6584',
  '#8c7b6b',
  '#c98f7a',
  '#1f2a36',
  '#f2efe8',
  '#6d5a6e',
  '#c4a24c'
]

/** Where the things on one level may go: across the bay, from the floor of the level, behind any fronts. */
type Space = { x0: number; x1: number; y: number; height: number; z: number; depth: number }

/** The things a design holds, level by level. Nothing for a wall shelf, an unknown purpose, or a level too low for them. */
export function contents(d: Design, purpose: Purpose | undefined): Item[] {
  const need = needFor(purpose ?? (d.bays.some(bay => bay.rails?.length) ? 'clothes' : undefined))
  if (!need || d.intent.form !== 'case' || !d.bays.length) return []
  const tall = d.intent.rules.itemHeight || need.item.height
  const deep = d.intent.rules.itemDepth || need.item.depth
  const items: Item[] = []
  // The front of each level: behind the leaves, and no further forward than the shelves.
  const doorsBack = d.parts.filter(p => p.role === 'Door').reduce((back, p) => Math.max(back, p.box.z + p.box.d), 0)
  // The top level of the first bay that is tall enough shows a record face out: the eye goes there first.
  const clothes = need.id === 'clothes'
  const levels = d.bays.flatMap((bay, n) => bay.openings.map((o, k) => ({ bay, o, n, k })).filter(({ o }) => o.height + 0.5 >= tall && o.depth >= 40))
  const showcase = need.id === 'records' ? levels.filter(l => l.n === levels[0]?.n).at(-1) : undefined
  for (const { bay, o, n, k } of levels) {
    const shelves = d.parts.filter(p => p.role === 'Shelf' && !clothes && p.box.x < bay.x + bay.width - 1 && p.box.x + p.box.w > bay.x + 1).map(p => p.box.z)
    const front = Math.max(doorsBack, shelves.length ? Math.min(...shelves) : 0)
    const space: Space = { x0: bay.x + 3, x1: bay.x + bay.width - 3, y: o.y, height: o.height - 4, z: front + 4, depth: Math.max(20, o.depth - 8) }
    const r = random(9973 * (n + 1) + 131 * (k + 1) + need.id.length * 7)
    if (clothes)
      wear(
        items,
        space,
        r,
        bay.rails?.find(rail => rail.y > o.y && rail.y < o.y + o.height),
        k === bay.openings.length - 1
      )
    else if (need.id === 'books') books(items, space, r, Math.min(tall, space.height), Math.min(deep, space.depth))
    else if (need.id === 'records') records(items, space, r, Math.min(tall, space.height), Math.min(deep, space.depth), showcase?.o === o)
    else if (need.id === 'shoes') shoes(items, space, r, Math.min(deep, space.depth))
    else if (need.id === 'files') files(items, space, r, Math.min(tall, space.height), Math.min(deep, space.depth))
    else if (need.id === 'pantry') jars(items, space, r, Math.min(tall, space.height))
    else boxes(items, space, r, Math.min(tall, space.height), Math.min(deep, space.depth))
  }
  return items
}

/** One level of a wardrobe: clothes along its rail with shoes below them where there is room, or folded piles, or boxes and bags on top. */
function wear(items: Item[], s: Space, r: () => number, rail: { y: number; z: number; drop: number } | undefined, top: boolean) {
  const width = s.x1 - s.x0
  if (rail) {
    const long = rail.drop > 1250
    const hung: number[] = []
    // Like goes with like on a rail: a run of one kind, then the next.
    const order = long ? [3, 2, 3, 2, 4] : [0, 1, 0, 4, 0, 1]
    const wide = [34, 56, 38, 72, 40]
    const length = [760, 800, 1120, 1180, 640]
    let x = s.x0 + 10 + r() * 14
    const end = s.x1 - 14 - r() * width * 0.12
    let n = 0
    while (x < end) {
      const variant = order[Math.floor((n / 5) % order.length)]
      const w = wide[variant] * (0.85 + r() * 0.3)
      if (x + w > end) break
      const h = Math.min(rail.drop - 12, length[variant] * (0.92 + r() * 0.16))
      const d = Math.min(s.depth - 8, variant === 4 ? 340 : 430 + r() * 50)
      items.push({
        kind: 'garment',
        box: { x: r1(x), y: r1(rail.y - h), z: r1(Math.max(s.z, rail.z - d / 2)), w: r1(w), h: r1(h), d: r1(d) },
        colour: pick(r, CLOTH),
        accent: pick(r, ['#c9a46a', '#d9dce0', '#3a3a3d']),
        variant
      })
      hung.push(h)
      x += w + 6 + r() * 10
      n++
    }
    const below = rail.drop - Math.max(0, ...hung)
    if (below > 190) shoes(items, { ...s, height: below - 20 }, r, Math.min(300, s.depth))
    return
  }
  if (s.height < 90) return
  if (top && s.height < 420) {
    // Over the top shelf: what is needed twice a year, in boxes, and a bag beside them.
    const tall = Math.min(s.height - 20, 250)
    const bag = width > 620 ? 300 : 0
    boxes(items, { ...s, x1: s.x1 - bag }, r, tall, Math.min(s.depth, 420))
    if (bag)
      items.push({
        kind: 'bag',
        box: { x: r1(s.x1 - bag + 12), y: s.y, z: s.z, w: bag - 24, h: r1(Math.min(s.height - 10, 260)), d: r1(Math.min(s.depth, 240)) },
        colour: pick(r, ['#7a5236', '#2f3b4c', '#3a3a3d', '#8c6a4f']),
        accent: '#c9a46a',
        variant: 0
      })
    return
  }
  const count = Math.max(1, Math.floor(width / 290))
  const slot = width / count
  for (let n = 0; n < count; n++) {
    if (r() < 0.12) continue
    const w = Math.min(250, slot - 24) * (0.92 + r() * 0.08)
    const layers = 3 + Math.floor(r() * 4)
    let y = s.y
    const depth = Math.min(s.depth - 6, 300 + r() * 40)
    for (let k = 0; k < layers; k++) {
      const h = 26 + r() * 22
      if (y + h > s.y + s.height * 0.86) break
      const shift = (r() - 0.5) * 8
      items.push({
        kind: 'fold',
        box: { x: r1(s.x0 + n * slot + (slot - w) / 2 + shift), y: r1(y), z: r1(s.z + r() * 6), w: r1(w), h: r1(h), d: r1(depth) },
        colour: pick(r, CLOTH),
        accent: '#000000',
        variant: 0
      })
      y += h
    }
  }
}

/** A row of books standing upright, short of the end, the last one leaning on its neighbour; now and then a stack lying flat. */
function books(items: Item[], s: Space, r: () => number, tall: number, deep: number) {
  let x = s.x0 + r() * 8
  const end = s.x1 - (25 + r() * 90)
  let stacked = r() > 0.55
  while (x < end) {
    if (!stacked && r() < 0.08 && end - x > 240) {
      stacked = true
      const w = 170 + r() * 50
      let y = s.y
      const count = 3 + Math.floor(r() * 3)
      for (let n = 0; n < count && y < s.y + tall * 0.7; n++) {
        const h = 24 + r() * 18
        const width = w - r() * 30
        items.push({
          kind: 'book',
          box: { x: r1(x + 6 + r() * 8), y: r1(y), z: s.z, w: r1(width), h: r1(h), d: r1(Math.min(deep, 150 + r() * 80)) },
          colour: pick(r, BOOKS),
          accent: pick(r, BANDS),
          variant: 0,
          flat: true
        })
        y += h
      }
      x += w + 22
      continue
    }
    const w = r() < 0.12 ? 42 + r() * 14 : 16 + r() * 26
    if (x + w > end) break
    items.push({
      kind: 'book',
      box: { x: r1(x), y: s.y, z: s.z, w: r1(w), h: r1(tall * (0.68 + r() * 0.32)), d: r1(Math.min(deep, 140 + r() * 100)) },
      colour: pick(r, BOOKS),
      accent: pick(r, BANDS),
      variant: Math.floor(r() * 3)
    })
    x += w + 0.8
  }
  lastLeans(items, s, r, 0.2)
}

/** The last upright book or file in a row leans back on its neighbour when the gap after it allows. */
function lastLeans(items: Item[], s: Space, r: () => number, angle: number) {
  const last = items.at(-1)
  const before = items.at(-2)
  if (!last || !before || last.flat || before.flat || last.lean || last.box.y !== s.y) return
  const lean = angle * (0.7 + r() * 0.5)
  // Its top corner rests on the neighbour's face; its foot slides out by the height times the sine.
  const foot = before.box.x + before.box.w + last.box.h * Math.sin(lean)
  if (foot + last.box.w * Math.cos(lean) > s.x1 - 2) return
  last.box = { ...last.box, x: r1(foot) }
  last.lean = r1(lean * 1000) / 1000
}

/** Sleeves side by side, spines out, and on one level a record standing face out with the disc half out of its sleeve. */
function records(items: Item[], s: Space, r: () => number, tall: number, deep: number, face: boolean) {
  const size = Math.min(315, tall)
  let x = s.x0 + 2
  if (face && s.x1 - s.x0 >= size + 6) {
    const peek = Math.max(0, Math.min(110, s.x1 - s.x0 - size - 24))
    const disc = size * 0.95
    items.push({
      kind: 'disc',
      box: { x: r1(x + (size - disc) / 2 + peek), y: r1(s.y + (size - disc) / 2), z: s.z + 8, w: r1(disc), h: r1(disc), d: 2 },
      colour: '#151517',
      accent: pick(r, ['#d6a23d', '#c94f3d', '#efeadf', '#35526d']),
      variant: 0
    })
    items.push({
      kind: 'cover',
      box: { x: r1(x), y: s.y, z: s.z, w: size, h: size, d: 4 },
      colour: pick(r, ['#2f4b5e', '#d6a23d', '#8c3b2f', '#e6dfcf']),
      accent: pick(r, ['#efeadf', '#1f1f23', '#c94f3d']),
      variant: Math.floor(r() * 3)
    })
    x += size + peek + 14
    if (s.x1 - x < 30) return
  }
  const end = s.x1 - (10 + r() * 40)
  while (x < end) {
    // Most sleeves hold one record; a few are doubles or box sets.
    const w = r() < 0.1 ? 8 + r() * 4 : 3.6 + r() * 1.6
    if (x + w > end) break
    items.push({
      kind: 'sleeve',
      box: { x: r1(x), y: s.y, z: s.z, w: r1(w), h: r1(size - r() * 4), d: r1(Math.min(deep, 312)) },
      colour: pick(r, SLEEVES),
      accent: '#000000',
      variant: 0
    })
    x += w + 0.4
  }
}

/** One pair to each 230 mm of shelf, centred: trainers, shoes with laces, heels and, where a level is tall enough, boots. */
function shoes(items: Item[], s: Space, r: () => number, deep: number) {
  const slot = 230
  const count = Math.floor((s.x1 - s.x0) / slot)
  const start = s.x0 + (s.x1 - s.x0 - count * slot) / 2
  for (let n = 0; n < count; n++) {
    // 0 trainer, 1 lace-up, 2 heel, 3 ankle boot.
    const heights = [105, 85, 115, 150]
    let variant = Math.floor(r() * 4)
    if (heights[variant] > s.height) variant = 1
    const style = pick(r, SHOES)
    items.push({
      kind: 'shoe',
      box: { x: r1(start + n * slot + 8), y: s.y, z: s.z, w: slot - 16, h: Math.min(heights[variant], s.height), d: r1(Math.min(deep, 295)) },
      colour: style.colour,
      accent: style.accent,
      variant
    })
  }
}

/** Lever arch files, spines out with their label and finger hole, the last one leaning. */
function files(items: Item[], s: Space, r: () => number, tall: number, deep: number) {
  let x = s.x0 + 2
  const end = s.x1 - (30 + r() * 120)
  const colour = pick(r, FILES)
  while (x + 80 <= end) {
    // An office keeps a run of one colour, with the odd one out.
    items.push({
      kind: 'file',
      box: { x: r1(x), y: s.y, z: s.z, w: 78, h: r1(tall), d: r1(Math.min(deep, 285)) },
      colour: r() < 0.75 ? colour : pick(r, FILES),
      accent: '#f4f1e8',
      variant: 0
    })
    x += 80
  }
  lastLeans(items, s, r, 0.16)
}

/** Preserving jars and the odd tin, a row behind a row as deep as the shelf allows, the front row drawn last. */
function jars(items: Item[], s: Space, r: () => number, tall: number) {
  const rows = Math.max(1, Math.floor(s.depth / 95))
  for (let row = rows - 1; row >= 0; row--) {
    let x = s.x0 + 4 + r() * 10
    while (x < s.x1) {
      // 0 a litre jar, 1 a squat jar, 2 a tin.
      const variant = r() < 0.6 ? 0 : r() < 0.6 ? 1 : 2
      const w = [90, 82, 76][variant]
      const h = Math.min(tall, [tall, tall * 0.68, tall * 0.62][variant])
      if (x + w > s.x1) break
      items.push({
        kind: variant === 2 ? 'tin' : 'jar',
        box: { x: r1(x), y: s.y, z: r1(s.z + row * 95 + (95 - w) / 2), w, h: r1(h), d: w },
        colour: variant === 2 ? '#c4cad1' : pick(r, JARS),
        accent: variant === 2 ? pick(r, TIN_LABELS) : pick(r, LIDS),
        variant
      })
      x += w + 6 + r() * 6
    }
  }
}

/** Storage boxes, a few to each level, sized to the item given. */
function boxes(items: Item[], s: Space, r: () => number, tall: number, deep: number) {
  const width = s.x1 - s.x0
  const count = Math.max(1, Math.round(width / 340))
  const gap = 10
  const w = (width - gap * (count + 1)) / count
  for (let n = 0; n < count; n++) {
    const style = pick(r, BOXES)
    items.push({
      kind: 'box',
      box: { x: r1(s.x0 + gap + n * (w + gap)), y: s.y, z: s.z, w: r1(w), h: r1(Math.max(40, tall - 10)), d: r1(Math.max(40, deep - 10)) },
      colour: style.colour,
      accent: style.accent,
      variant: 0
    })
  }
}
