import { type Intent, lift, type Shelf } from '../model'
import { slopeSin, slopeSpan } from '../ceiling'
import type { Ceiling } from '../model'
import { addThing, defaultSite, isSolid, kindInfo, MIN_CASE, settle, type Site, siteOf, type Space, spaces, type Thing, type ThingKind } from '../room'

/**
 * Every change a person makes to the room, as a change to the project. The room only becomes part of the
 * project with the first of these: until then the picture shows an ordinary stretch of wall that limits nothing.
 */
const STEP = 10
/** How near an edge a dragged thing or the furniture has to come to jump to it, mm. */
const MAGNET = 45

const clampX = (s: Site, width: number, x: number) => Math.round(Math.max(0, Math.min(x, s.width - width)))
const alongBack = (t: Thing) => t.on === 'back' || t.on === 'slope'
const shift = (things: Thing[], by: number) => things.map(t => (alongBack(t) ? { ...t, at: t.at + by } : t))
/** What the furniture takes up of the wall: its width, or the longest wall shelf. */
export const spanOf = (i: Pick<Intent, 'form' | 'width' | 'shelves'>) => (i.form === 'wall' ? Math.max(0, ...i.shelves.map(s => s.width)) : i.width)
/** Whether the furniture fills its wall from end to end. */
export const fillsWall = (i: Intent) => !!i.site && i.site.x === 0 && Math.abs(i.site.width - spanOf(i)) < 1
const widen = (i: Intent, width: number): Partial<Intent> =>
  i.form === 'wall' ? { shelves: i.shelves.map((s): Shelf => (s.reuse ? s : { ...s, width })) } : { width }

/** A new outside size. The furniture stays on its wall: it moves over, or an open wall turns out longer, before it runs into anything. */
export function resized(i: Intent, patch: Partial<Pick<Intent, 'width' | 'height' | 'depth'>>): Partial<Intent> {
  const s = i.site
  if (!s || patch.width === undefined || !Number.isFinite(patch.width)) return patch
  // Between two walls nobody has measured, the walls are wherever the furniture ends.
  if (!s.measured && s.left && s.right && fillsWall(i)) return { ...patch, site: withThings({ ...s, width: patch.width }, i.ceiling) }
  if (s.x + patch.width <= s.width) return patch
  if (!s.right && !(s.measured && patch.width <= s.width)) return { ...patch, site: { ...s, width: Math.ceil(s.x + patch.width) } }
  return { ...patch, site: { ...s, x: clampX(s, patch.width, s.x) } }
}
const withThings = (s: Site, c?: Ceiling): Site => ({ ...s, things: s.things.map(t => settle(t, s, c)) })

/** The wall's own length as measured. Furniture that filled it from end to end goes on filling it. */
export function wallLength(i: Intent, width: number): Partial<Intent> {
  const s = siteOf(i)
  const site = withThings({ ...s, width, measured: true }, i.ceiling)
  if ((s.left || s.right) && fillsWall({ ...i, site: s })) return { ...widen(i, width), site }
  return { site: { ...site, x: clampX(site, spanOf(i), s.x) } }
}

/** Put a wall at either end, or take it away. Whatever hung on a wall goes with it. */
export function endWalls(i: Intent, left: boolean, right: boolean): Partial<Intent> {
  const s = siteOf(i)
  const span = spanOf(i)
  const things = s.things.filter(t => (t.on === 'left' ? left : t.on === 'right' ? right : true))
  const next: Site = { ...s, left, right, things }
  if (s.measured) {
    if (left && right) {
      const open = spaces(next, i.height)
      if (open.length === 1) return filled({ ...i, site: next }, open[0])
    }
    const x = left && !right ? 0 : right && !left ? s.width - span : s.x
    return { site: { ...next, x: clampX(next, span, x) } }
  }
  // Nobody has measured the wall, so the walls come to the furniture.
  const usual = defaultSite(i).x
  const before = left ? 0 : Math.max(s.x, s.left ? usual : 0)
  const after = right ? 0 : Math.max(s.width - s.x - span, s.right ? usual : 0)
  const site: Site = { ...next, x: before, width: Math.round(before + span + after), things: shift(things, before - s.x) }
  return { site: withThings(site, i.ceiling) }
}

/** Fill a clear stretch of wall from end to end. */
export const filled = (i: Intent, space: Space): Partial<Intent> => ({ ...widen(i, space.width), site: { ...siteOf(i), x: space.x } })
/** Whether the furniture fills this stretch already. */
export const fills = (i: Intent, space: Space) => Math.abs(siteOf(i).x - space.x) < 1 && Math.abs(spanOf(i) - space.width) < 1

/** The furniture moved along the wall. It jumps to walls, columns and the edge of what is kept clear when it comes near. */
export function placed(i: Intent, x: number, snap = false): Partial<Intent> {
  const s = siteOf(i)
  const span = spanOf(i)
  let to = snap ? Math.round(x / STEP) * STEP : x
  if (snap) {
    const edges = [
      0,
      s.width,
      ...s.things
        .filter(t => t.on === 'back' && t.kind !== 'beam' && !(t.cover && !isSolid(t)))
        .flatMap(t => {
          const clear = isSolid(t) ? 0 : kindInfo(t.kind).clear
          return [t.at - clear, t.at + t.width + clear]
        })
    ]
    const near = edges.flatMap(e => [e, e - span]).sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0]
    if (Math.abs(near - x) <= MAGNET) to = near
  }
  return { site: { ...s, x: clampX(s, span, to) } }
}

export const roomWith = (i: Intent, patch: Partial<Site>): Partial<Intent> => ({ site: withThings({ ...siteOf(i), ...patch }, i.ceiling) })
/** Roof windows kept inside the slope after the ceiling changed. */
export const slopeKept = (i: Intent, ceiling: Ceiling): Partial<Intent> =>
  i.site?.things.some(t => t.on === 'slope') ? { ceiling, site: withThings(i.site, ceiling) } : { ceiling }
/** Whether a roof window can go in the ceiling. */
export const sloped = (i: Intent) => !!slopeSpan(i.ceiling, siteOf(i).height)
export function added(i: Intent, kind: ThingKind): { patch: Partial<Intent>; id: string } {
  let s = siteOf(i)
  const k = kindInfo(kind)
  const end = s.x + spanOf(i) + 2 * k.clear + k.size.width + 40
  // An open wall nobody has measured is as long as it needs to be.
  if (!s.measured && !s.right && kind !== 'beam' && !(k.cover && kind !== 'wall')) s = { ...s, width: Math.max(s.width, end) }
  const site = addThing(s, kind, { x: s.x, width: spanOf(i) })
  return { patch: { site }, id: site.things.at(-1)!.id }
}
export function edited(i: Intent, id: string, patch: Partial<Thing>): Partial<Intent> {
  const s = siteOf(i)
  // A thing can only hang on a wall that is there.
  const site: Site = { ...s, left: s.left || patch.on === 'left', right: s.right || patch.on === 'right' }
  const before = s.things.find(t => t.id === id)
  if (patch.on && patch.on !== before?.on) {
    const walled = { ...i, site: s }
    const ready = site.left === s.left && site.right === s.right ? site : (endWalls(walled, site.left, site.right).site ?? site)
    // On a side wall it starts beside the furniture, where it matters; in the slope, beside any roof window there.
    const roofs = ready.things.filter(t => t.on === 'slope' && t.id !== id)
    const at =
      patch.on === 'slope' && roofs.length
        ? Math.max(...roofs.map(t => t.at + t.width)) + 200
        : patch.on === 'back' || patch.on === 'slope'
          ? ready.x + 100
          : 100
    const moved = { ...patch, at, ...(patch.on === 'slope' ? roofWindow(i, ready) : before?.on === 'slope' ? wallWindow(before) : {}) }
    return { ...(ready === site ? {} : endWalls(walled, site.left, site.right)), site: change(ready, id, moved, i.ceiling) }
  }
  return { site: change(site, id, patch, i.ceiling) }
}
/** A window put in the slope becomes a roof window of the usual size, halfway up the slope. */
function roofWindow(i: Intent, s: Site): Partial<Thing> {
  const span = slopeSpan(i.ceiling, s.height)
  if (!span) return {}
  const height = Math.min(1180, Math.round(((span.high - span.low) * 0.8) / slopeSin(i.ceiling)))
  return { width: 780, height, y: Math.round(span.low + (span.high - span.low - height * slopeSin(i.ceiling)) / 2), wall: undefined, set: undefined }
}
/** A roof window taken off the slope becomes a window in the wall again, at the usual sill height. */
const wallWindow = (t: Thing): Partial<Thing> => ({ y: kindInfo(t.kind).size.y, wall: undefined, set: undefined })
/**
 * What the furniture does about a thing. Told to stop at a column it runs across, it gives up the shorter
 * side and ends at the column on the other.
 */
export function chosen(i: Intent, id: string, cover: boolean): Partial<Intent> {
  const site = change(siteOf(i), id, { cover }, i.ceiling)
  const t = site.things.find(x => x.id === id)!
  const [from, to] = [site.x, site.x + spanOf(i)]
  if (cover || i.form === 'wall' || !isSolid(t) || t.on !== 'back' || t.kind === 'beam' || t.at >= to || t.at + t.width <= from) return { site }
  const left = { x: from, width: Math.round(t.at - from) }
  const right = { x: Math.round(t.at + t.width), width: Math.round(to - t.at - t.width) }
  const side = left.width >= right.width ? left : right
  return side.width < MIN_CASE ? { site } : { width: side.width, site: { ...site, x: side.x } }
}
const change = (s: Site, id: string, patch: Partial<Thing>, c?: Ceiling): Site => ({
  ...s,
  things: s.things.map(t => (t.id === id ? settle({ ...t, ...patch }, s, c) : t))
})
export const removed = (i: Intent, id: string): Partial<Intent> => ({ site: { ...siteOf(i), things: siteOf(i).things.filter(t => t.id !== id) } })
export function copied(i: Intent, id: string): { patch: Partial<Intent>; id: string } {
  const s = siteOf(i)
  const from = s.things.find(t => t.id === id)!
  const next = settle({ ...from, id: 'T' + s.nextId, at: from.at + from.width + Math.max(20, kindInfo(from.kind).clear) }, s, i.ceiling)
  return { patch: { site: { ...s, things: [...s.things, next], nextId: s.nextId + 1 } }, id: next.id }
}

/** A thing dragged so far from where it was. Things that stand on the floor or hang from the ceiling only move along. */
export function dragged(i: Intent, from: Site, id: string, by: { along: number; up: number }, exact = false): Partial<Intent> {
  const t = from.things.find(x => x.id === id)
  if (!t) return {}
  const grid = (n: number) => (exact ? Math.round(n) : Math.round(n / STEP) * STEP)
  const stands = t.kind === 'column' || t.kind === 'wall' || t.kind === 'door' || t.kind === 'beam' || t.height === 0
  const s = siteOf(i)
  return { site: change(s, id, { at: grid(t.at + by.along), y: stands ? t.y : grid(t.y + by.up) }, i.ceiling) }
}

/** The stretches of wall worth offering to fill, without the one that is filled already. */
export function roomToFill(i: Intent): Space[] {
  const s = siteOf(i)
  if (!s.left && !s.right && !s.measured && !s.things.length) return []
  const top = i.form === 'wall' ? Math.max(0, ...i.shelves.map(b => b.y)) : i.height
  return spaces(s, top).filter(space => space.width >= MIN_CASE && space.width <= 6000)
}
/** As tall as boards reach: a side is one length of a trimmed sheet, on top of what the case stands on. */
export const reach = (i: Intent) => Math.floor(i.material.stockLength - 2 * i.material.trim + lift(i))
/** As tall as the room allows: just under the ceiling, or under a beam the furniture passes below. */
export function tallest(i: Intent): number {
  const s = siteOf(i)
  const beams = s.things.filter(t => t.kind === 'beam' && t.at < s.x + i.width && t.at + t.width > s.x).map(t => t.y)
  return Math.floor(Math.min(s.height, ...beams) - 10)
}
