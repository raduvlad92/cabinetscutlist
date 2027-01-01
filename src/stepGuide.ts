import { weigh, type Tool, type Word } from './buildpack'
import { fmt, type Design, type Part } from './model'

/*
 * What turns a build step into a picture a first-timer can follow without reading a paragraph: the boards
 * flying into place, what to have to hand, the tools for this step only, the checks to make, when to fetch
 * a helper, and the text cut into short actions with the trade words explained. All read from the design.
 */

export type V = [number, number, number]
/** How far each new board (and the fittings that travel with it) is pulled out of place, and whether the case is seen from behind. */
export type Explode = { offsets: Record<string, V>; behind: boolean }

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
/** Fittings that are fixed to a board before it goes in, so they arrive with it. Pins, plates and angles are in the case already. */
const TRAVELS = new Set(['71B3750', 'PULL', 'RECESSED-PULL', 'SL-ROLLER', 'SL-GUIDE', 'SL-GUIDE-SCREW', 'SL-RUNNER-SCREW', 'PLINTH-CLIP'])

/**
 * The exploded view of a step, as IKEA draws it: each new board pulled out along the way it goes in.
 * Sides part sideways, the top lifts, dividers, shelves and doors come from the front, and a back or rear
 * rails come from behind (the case is then drawn from behind). Steps that only prepare loose panels, or
 * that build the base frame on its own, are not exploded.
 */
export function explodeFor(d: Design, index: number): Explode | undefined {
  const step = d.steps[index]
  if (!step?.newParts.length) return undefined
  const part = (id: string) => d.parts.find(p => p.id === id)
  const before = new Set(index ? d.steps[index - 1].visible : [])
  const offsets: Record<string, V> = {}
  let behind = false
  if (d.intent.form === 'wall') {
    // Boards are lowered onto their brackets.
    for (const id of step.newParts) if (part(id)?.role === 'Shelf') offsets[id] = [0, 120, 0]
  } else {
    const W = d.width
    // Panels prepared flat (hinge plates on the sides, tracks on the top and base) have nothing to go into
    // yet: the frame is exploded only once sides meet a top or base.
    const has = (...wanted: string[]) => [...step.newParts, ...before].some(id => wanted.includes(part(id)?.role ?? ''))
    const frame = has('Side') && has('Top', 'Base')
    for (const id of step.newParts) {
      const p = part(id)
      if (!p) continue
      // Parts sit just apart, as in a flat-pack leaflet: a fifth of the board's own size, at most 200 mm,
      // so the case still reads as one piece.
      const gap = clamp(0.2 * Math.max(p.box.w, p.box.h, p.box.d), 90, 200)
      // In a run of cases each case comes apart about its own middle.
      const home = d.cases?.find(c => p.box.x >= c.x - 1 && p.box.x + p.box.w <= c.x + c.width + 1)
      const middle = home ? home.x + home.width / 2 : W / 2
      if (p.role === 'Side' && frame) offsets[id] = [(p.box.x + p.box.w / 2 < middle ? -1 : 1) * (home && d.cases!.length > 1 ? Math.min(gap, 60) : gap), 0, 0]
      else if (p.role === 'Top' && frame) offsets[id] = [0, gap, 0]
      else if (p.role === 'Divider' && frame) offsets[id] = [0, 0, -gap]
      else if (p.role === 'Shelf') offsets[id] = [0, 0, -gap]
      else if (p.role === 'Door' || p.role === 'Filler' || p.role === 'Access panel') offsets[id] = [0, 0, -gap]
      else if (p.role === 'Back' || p.role === 'Brace rail') {
        // Seen from behind, a little off the case so it visibly lands on the back edges.
        offsets[id] = [0, 0, clamp(0.08 * Math.max(p.box.w, p.box.h), 120, 160)]
        behind = true
      } else if (p.role === 'Plinth' && d.intent.base.kind === 'feet' && before.size) offsets[id] = [0, 0, -Math.min(gap, 160)]
    }
  }
  if (!Object.keys(offsets).length) return undefined
  for (const h of d.hardware) {
    if (!TRAVELS.has(h.sku)) continue
    const carrier = h.partIds.find(id => offsets[id])
    if (carrier) offsets[h.id] = offsets[carrier]
  }
  return { offsets, behind }
}

/** Steps that fix the case or its brackets to the wall draw the wall behind it. */
export const fixesToWall = (d: Design, index: number) =>
  d.hardware.some(h => d.steps[index]?.hardware.includes(h.id) && (h.sku === 'ANTI-TIP' || h.sku.startsWith('WALL-')))

/** A step's text as short actions, one sentence each. A "…, then …" stays whole: its second half often has no verb of its own. */
export function stepActions(text: string): string[] {
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
  return text
    .split(/(?<=[.!?])\s+(?=[A-ZØ0-9])/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => cap(/[.!?:]$/.test(s) ? s : s + '.'))
}

/** The tools a step uses, picked from the build's tool list so the names match the list in the build pack. */
export function stepTools(d: Design, index: number, tools: Tool[]): Tool[] {
  const step = d.steps[index]
  if (!step) return []
  const skus = new Set(d.hardware.filter(h => step.hardware.includes(h.id)).map(h => h.sku))
  const has = (...list: string[]) => list.some(sku => skus.has(sku))
  const want = new Set<string>()
  const add = (...ids: string[]) => ids.forEach(id => want.add(id))
  if (index === 0 && d.intent.form === 'case') add('measure', 'saw', 'bevel', 'confirmat', 'pin-bit', 'forstner', 'edging', 'sanding')
  if (d.intent.form === 'wall') {
    if (index === 0) add('measure', 'level', 'detector')
    if (has('WALL-UNKNOWN', 'WALL-TIMBER')) add('driver', 'wall-bit', 'level', 'detector')
    if (has('BOARD-SCREW')) add('driver')
  }
  if (has('173H7100', 'HINGE-SCREW', '71B3750', 'PULL', 'BACK-SCREW', 'SHELF-ANGLE', 'BOARD-SCREW', 'PLINTH-CLIP', 'RECESSED-PULL', '9111010', 'SL-ROLLER'))
    add('driver')
  if (has('SL-PROFILE')) add('measure', 'hacksaw', 'driver')
  if (has('CASE-SCREW')) add('confirmat', 'driver', 'clamps')
  if (has('BACK-SCREW')) add('measure')
  if (step.title === 'Cut the openings') add('measure', 'jigsaw', 'sanding')
  if (has('JOIN-SCREW')) add('driver', 'clamps', 'level')
  if (has('RAIL')) add('driver', 'level', 'measure')
  if (has('MAGNET', 'VENT-GRILLE')) add('driver')
  if (has('SHIM', 'LEG')) add('level', 'driver')
  if (has('ANTI-TIP', 'WALL-UNKNOWN', 'WALL-TIMBER')) add('level', 'detector', 'wall-bit', 'driver')
  if (has('PLINTH-CLIP')) add('measure', 'sanding')
  return tools.filter(t => want.has(t.id))
}

export type Check = 'square' | 'level' | 'pilot'
/** The checks a step asks for, each drawn as a small picture of how it is done. */
export function stepChecks(d: Design, index: number): Check[] {
  const step = d.steps[index]
  if (!step) return []
  const checks: Check[] = []
  const screws = d.hardware.filter(h => step.hardware.includes(h.id)).map(h => h.sku)
  if (screws.includes('CASE-SCREW') && step.newParts.length) checks.push('pilot')
  if (/diagonal|\bsquare\b/i.test(step.text) && index > 0) checks.push('square')
  if (/\blevel\b|plumb/i.test(step.text)) checks.push('level')
  return checks
}

/** Why a step wants a second pair of hands, or null: standing a tall or heavy case up, long sides, tall doors, long boards. */
export function helperFor(d: Design, index: number): string | null {
  const step = d.steps[index]
  if (!step) return null
  const kg = weigh(d).total
  const parts = (ids: string[]) => ids.map(id => d.parts.find(p => p.id === id)).filter((p): p is Part => !!p)
  const big = d.height >= 1200 || kg >= 18
  const about = 'The case is ' + fmt(d.height) + ' mm tall and weighs about ' + fmt(Math.round(kg)) + ' kg.'
  if (d.intent.form === 'wall') {
    const long = parts(step.newParts).find(p => p.role === 'Shelf' && p.a >= 1200)
    return long ? 'The ' + fmt(long.a) + ' mm board is easier to set level with someone holding the other end.' : null
  }
  if (/^Secure the case|^Fit the legs|^Stand the cases/.test(step.title) && big) return about + ' One person lifts, one guides it into place.'
  const sides = parts(step.newParts).filter(p => p.role === 'Side')
  if (sides.some(p => p.a >= 1500)) return 'The sides are ' + fmt(Math.max(...sides.map(p => p.a))) + ' mm long: someone holds them square while you screw.'
  const doors = parts(step.newParts).filter(p => p.role === 'Door')
  if (doors.some(p => p.a >= 1100)) return 'Tall doors: one person holds the door, the other clips the hinges on.'
  return null
}

// ───────────────────────────── Trade words in a step ─────────────────────────────

/** Words a step uses that the build pack's glossary does not cover, in the same plain style. */
export const STEP_WORDS: Word[] = [
  { term: 'plumb', meaning: 'Exactly upright. Hold a level against the side: the bubble sits between the lines.' },
  { term: 'diagonals', meaning: 'The two measurements from one corner to the opposite corner. When both are the same, the case is square.' },
  { term: 'square', meaning: 'Every corner at a right angle, like the corner of a sheet of paper.' },
  { term: 'pilot', meaning: 'A small hole drilled first, so the screw goes in straight and the board does not split.' },
  { term: 'flush', meaning: 'Exactly even with the surface next to it, with no step between them.' },
  { term: 'reveals', meaning: 'The thin, even gaps around a closed door.' },
  { term: 'perimeter', meaning: 'All the way round the edge.' },
  { term: 'anchors', meaning: 'Wall plugs. They grip inside the drilled hole so a screw holds in brick or plasterboard.' },
  { term: 'blanks', meaning: 'The boards as they come off the saw, before any holes are drilled.' },
  { term: 'edging', meaning: 'A thin strip ironed onto a raw board edge to hide the layers.' },
  { term: 'machine', meaning: 'Drill everything a board needs: the holes for screws, pins and hinges.' },
  { term: 'cups', meaning: 'The round holes drilled in the back of each door that the hinges sit in.' },
  { term: 'plates', meaning: 'Small metal plates inside the case. The hinges clip onto them.' },
  { term: 'track profiles', meaning: 'The aluminium tracks the sliding doors run in.' },
  { term: 'profiles', meaning: 'The aluminium tracks the sliding doors run in.' },
  { term: 'lane', meaning: 'One of the two tracks side by side. Each sliding door runs in its own.' },
  { term: 'runner', meaning: 'The wheel fitting screwed under a sliding door.' },
  { term: 'cross rails', meaning: 'The short strips that join the front and back rails of the base frame.' },
  { term: 'scribe', meaning: 'Copying the shape of an uneven wall or floor onto a board with a pencil, then cutting to the line so it fits tight.' },
  { term: 'leaves', meaning: 'The doors. A pair of doors is two leaves.' },
  { term: 'leaf', meaning: 'One door.' }
]
/** Glossary entries that mean something else in a step ("level" there is the tool and the check, not a storage level). */
const SKIP = new Set(['Board names', 'Level', 'Bay', 'Ø', 'Sag', 'Rip', 'Crosscut', 'Kerf', 'Offcut', 'Run'])

export type Segment = { text: string; word?: Word }

/**
 * The actions of a step cut into plain text and trade words. Each word is explained once, where it
 * first appears; plurals and the glossary's own names ("Restraint angle", "Shim") are matched too.
 */
export function explainWords(actions: string[], glossary: Word[]): Segment[][] {
  const words = [...glossary.filter(w => !SKIP.has(w.term)), ...STEP_WORDS]
  const seen = new Set<string>()
  const pattern = (term: string) => new RegExp('\\b' + term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(s|es)?\\b', 'i')
  const list = words
    .map(w => ({ w, re: pattern(w.term.replace(/^Hinge cup$/, 'cup').replace(/^Applied back$/, 'applied back')) }))
    .sort((a, b) => b.w.term.length - a.w.term.length)
  return actions.map(action => {
    let rest: Segment[] = [{ text: action }]
    for (const { w, re } of list) {
      if (seen.has(w.meaning)) continue
      const next: Segment[] = []
      for (const seg of rest) {
        const hit = !seg.word && !seen.has(w.meaning) ? re.exec(seg.text) : null
        if (!hit) {
          next.push(seg)
          continue
        }
        seen.add(w.meaning)
        if (hit.index) next.push({ text: seg.text.slice(0, hit.index) })
        next.push({ text: hit[0], word: w })
        if (hit.index + hit[0].length < seg.text.length) next.push({ text: seg.text.slice(hit.index + hit[0].length) })
      }
      rest = next
    }
    return rest
  })
}
