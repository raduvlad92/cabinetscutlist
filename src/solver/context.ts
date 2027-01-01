import type { Profiles } from '../catalogue'
import { fmt, lift as liftOf, round, type Box, type Design, type Hardware, type Intent, type Issue, type Lock, type Part, type Role } from '../model'
import { autoBays, caseCover } from './bays'
import { BACK_CLEAR, type Place } from './plan'
import { EPS } from './shared'

/** The fields of an intent a repair may change. */
export type Patch = Partial<
  Pick<Intent, 'width' | 'height' | 'depth' | 'bays' | 'bayMode' | 'levels' | 'doors' | 'shelves' | 'bayRules' | 'slidingMount' | 'site'>
>
/** One way to put a fault right: the change to the intent and the locks it would release. */
export type Repair = { patch: Patch; locks: Lock[] }
/** What to work out beyond the parts: see `evaluate`. */
export type Flags = { complete: boolean; clashes: boolean }

/**
 * What every phase of one build shares.
 * - `input` is the intent as requested, `i` the intent as built (fronts on a lost bay cover the whole case).
 * - `p` holds the hardware profiles; `m`, `r` and `space` the material, rules and measured space.
 * - `t` is the board thickness. `W`, `H`, `D` are the outside of the case; `clearW`, `clearH` and
 *   `clearTop` the inside; `bodyD` the depth without the back; `cover` the outline under the ceiling.
 * - `lift` is the height of the plinth or legs: the case's base panel sits on it and `floor` (its top face)
 *   is where the lowest level starts. Heights are measured from the room floor throughout.
 * - `slideSetback` is the depth sliding lanes take at the front; `panelMass` the mass of a board panel.
 * - `d` is the design being filled in and `repairs` the fixes suggested so far.
 * - `issue` records a fault and `suggest` a repair; `bound` does both for a dimension outside its limits.
 * - `add` adds a part, `hw` one piece of hardware and `many` several alike.
 * - `up` and `down` round to the shop increment.
 * - `place` says what is on the wall behind this case, when the room has been measured.
 */
export type Build = ReturnType<typeof createBuild>

/** Start an empty design for an intent, with its derived dimensions and the helpers every phase uses. */
export function createBuild(input: Intent, p: Profiles, flags: Flags, place: Place = { behind: [], backClear: BACK_CLEAR }) {
  // Fronts set to cover a bay that no longer exists cover the whole case instead.
  const lostScope =
    input.form === 'case' &&
    input.scope !== 'all' &&
    input.doors !== 'none' &&
    input.scope >= (input.bayMode === 'auto' ? autoBays(input, p).count : input.bays)
  const i: Intent = lostScope ? { ...input, scope: 'all' } : input
  const { material: m, rules: r, space } = i
  const t = m.thickness
  const W = i.width
  const { cover, H, clearTop } = caseCover(i, p)
  const D = i.depth
  const lift = liftOf(i)
  const floor = round(lift + t)
  const clearW = round(W - 2 * t)
  const clearH = round(clearTop - floor)
  const bodyD = round(D - (i.back ? m.back : 0))
  const d: Design = {
    intent: i,
    label: i.form === 'wall' ? 'Wall shelves' : i.doors === 'none' ? 'Open bookcase' : 'Cabinet',
    parts: [],
    hardware: [],
    purchases: [],
    bays: [],
    doors: [],
    runs: [],
    steps: [],
    sheets: [],
    issues: [],
    provisional: [],
    notes: [],
    width: W,
    height: H,
    depth: D,
    clearWidth: clearW,
    clearHeight: clearH,
    caseDepth: bodyD,
    levels: 0,
    bayCount: 0
  }
  const repairs: Repair[] = []
  const issue = (part: string, actual: Issue['actual'], limit: Issue['limit'], reason: string, field?: Lock, unit = 'mm') =>
    d.issues.push({ part, actual, limit, reason, field, unit })
  const suggest = (patch: Patch, ...locks: Lock[]) => repairs.push({ patch: patch.bays === undefined ? patch : { ...patch, bayMode: 'set' }, locks })
  const down = (n: number) => round(Math.floor((n + EPS) / r.increment) * r.increment)
  const up = (n: number) => round(Math.ceil((n - EPS) / r.increment) * r.increment)
  const bound = (key: 'width' | 'height' | 'depth', value: number, min: number, max: number, part: string) => {
    if (value < min) {
      issue(part, value, min, 'Minimum ' + key + ' for this construction', key)
      suggest({ [key]: up(min) }, key)
    } else if (value > max) {
      issue(part, value, max, 'Available ' + key + ' in the measured space', key)
      suggest({ [key]: down(max) }, key)
    }
  }
  const add = (id: string, role: Role, label: string, b: Box, a: number, cutB: number, options: Partial<Part> = {}) => {
    const edged = ['Shelf', 'Top', 'Base', 'Side', 'Divider', 'Door'].includes(role)
    const edgeCountA = role === 'Door' ? 2 : 0
    const edgeCountB = edged ? (role === 'Door' ? 2 : 1) : 0
    const thickness = options.t ?? t
    const part: Part = {
      id,
      role,
      label,
      box: b,
      a: round(a),
      b: round(cutB),
      t: thickness,
      blankA: round(a - m.edge * edgeCountA),
      blankB: round(cutB - m.edge * edgeCountB),
      bay: null,
      material: role === 'Back' ? 'Plywood back' : m.name,
      grain: m.grain ? 'Along ' + (['Side', 'Divider', 'Door', 'Back'].includes(role) ? 'height' : 'width') : 'Either',
      edges: edged ? (m.edge ? fmt(m.edge) + ' mm ' + (role === 'Door' ? 'all edges' : 'front edge') : 'Sand exposed edges') : 'None',
      drilling: 'None',
      ...options
    }
    d.parts.push(part)
    return part
  }
  const hw = (id: string, sku: string, partIds: string[], extra: Partial<Hardware> = {}) => d.hardware.push({ id, sku, partIds, ...extra })
  const many = (prefix: string, sku: string, ids: string[], n: number, extra?: Partial<Hardware>) => {
    for (let j = 1; j <= n; j++) hw(prefix + '-' + j, sku, ids, extra)
  }
  const wallSku = r.substrate === 'unknown' ? 'WALL-UNKNOWN' : 'WALL-TIMBER'
  // For the fronts: the depth sliding lanes take, and the mass of a panel of this board.
  const slide = p.slide
  const slideSetback = slide.setback + (slide.axesFollowThickness ? Math.max(0, 2 * (t - 18)) : 0)
  const panelMass = (w: number, h: number) => (w * h * t * m.density) / 1e9
  return {
    ...flags,
    place,
    input,
    i,
    p,
    lostScope,
    m,
    r,
    space,
    t,
    W,
    H,
    D,
    lift,
    floor,
    cover,
    clearTop,
    clearW,
    clearH,
    bodyD,
    slideSetback,
    panelMass,
    wallSku,
    d,
    repairs,
    issue,
    suggest,
    down,
    up,
    bound,
    add,
    hw,
    many
  }
}
