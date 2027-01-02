import type { Profiles } from '../catalogue'
import { ceilingAt } from '../ceiling'
import { fmt, lift as liftOf, round, stretches, type Box, type Design, type Intent, type Issue, type Met, type Part } from '../model'
import { isSolid, kindInfo, MIN_CASE, type Site, spaces, type Thing } from '../room'
import { caseCover } from './bays'
import { type Candidate, evaluateCase } from './case'
import { createBuild, type Flags, type Patch, type Repair } from './context'
import { apart, closedLeaf, firstTouch, openedLeaf, planRect } from './hinged'
import { insideFor, usualMix } from './inside'
import { planRun, shareBays, shiftCeiling, type Behind, type Piece } from './plan'
import { box, EPS, overlap } from './shared'

const LETTERS = 'ABCDEFGHIJKLMNOP'
const list = (items: string[]) => (items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items.at(-1))
type CasePiece = Extract<Piece, { kind: 'case' }>

/**
 * Furniture in a measured room: the width asked for becomes a run of cases that fits the walls and whatever is
 * on them. Each case is solved on its own, then they are put together as one design, with the strips, boards and
 * screws that join them, and every thing in the room gets a word on how it is left clear or reached.
 */
export function evaluateRun(input: Intent, p: Profiles, flags: Flags): Candidate {
  const site = input.site!
  const { H } = caseCover(input, p)
  const plan = planRun(input, H)
  const shell = createBuild(input, p, flags)
  const { d, repairs, t, add, many, issue, suggest } = shell
  d.setting = plan.setting
  const cases = plan.pieces.filter((piece): piece is CasePiece => piece.kind === 'case')
  roomLimits(input, H, plan.setting.met, shell)
  if (!cases.length) {
    const inWay = plan.setting.met.filter(
      m =>
        m.thing.on === 'back' &&
        !m.thing.cover &&
        m.thing.kind !== 'beam' &&
        m.box.y < H &&
        overlap(m.box.x - kindInfo(m.thing.kind).clear, m.box.x + m.box.w + kindInfo(m.thing.kind).clear, 0, input.width) > EPS
    )
    issue(
      'Furniture',
      input.width,
      MIN_CASE,
      'Keeping ' + list([...new Set(inWay.map(m => kindInfo(m.thing.kind).the))]) + ' clear leaves no room for a case here.',
      'width'
    )
    // Somewhere else along the wall, whole or as wide as that place allows; or over what is in the way, where that is allowed.
    for (const space of spaces(site, H).sort((a, b) => Math.abs(a.x - site.x) - Math.abs(b.x - site.x))) {
      const width = Math.min(input.width, space.width)
      const x = round(Math.max(space.x, Math.min(site.x, space.x + space.width - width)))
      suggest({ site: { ...site, x }, ...(width < input.width ? { width } : {}) }, ...(width < input.width ? (['width'] as const) : []))
    }
    const covered = inWay.filter(m => kindInfo(m.thing.kind).mayCover).map(m => m.thing.id)
    if (covered.length) suggest({ site: { ...site, things: site.things.map(x => (covered.includes(x.id) ? { ...x, cover: true } : x)) } })
    return { intent: input, design: d, repairs, released: [] }
  }

  // ── Each case on its own ──
  const counts = shareBays(
    input,
    cases.map(c => c.width),
    p
  )
  const total = counts.reduce((sum, n) => sum + n, 0)
  const single = cases.length === 1
  const notes: { text: string; from: string }[] = []
  const usual =
    input.inside === 'wardrobe'
      ? usualMix(cases.flatMap((c, n) => Array.from({ length: counts[n] }, () => ({ width: (c.width - t) / counts[n] - t, depth: c.depth - t }))))
      : []
  const starts = counts.map((_, n) => counts.slice(0, n).reduce((sum, k) => sum + k, 0))
  const places: { piece: CasePiece; letter: string; start: number; count: number; design: Design }[] = []
  cases.forEach((piece, n) => {
    const start = starts[n]
    const count = counts[n]
    const letter = single ? '' : LETTERS[n] + '.'
    const scope = input.scope === 'all' ? 'all' : input.scope - start
    const mine = scope === 'all' || (scope >= 0 && scope < count) || (single && input.doors !== 'none')
    const rules = Object.fromEntries(
      Array.from({ length: count }, (_, k) => {
        const rule = input.bayRules[start + k]
        const inside = insideFor(input, rule, usual[start + k])
        return [k, inside ? { ...rule, inside } : rule] as const
      }).filter(([, rule]) => rule)
    )
    const intent: Intent = {
      ...input,
      width: piece.width,
      depth: piece.depth,
      bays: count,
      bayRules: rules,
      scope,
      doors: mine ? input.doors : 'none',
      ceiling: shiftCeiling(input.ceiling, piece.off),
      space: { ...input.space, width: 0, height: Math.min(input.space.height || Infinity, site.height - 10), depth: 0 }
    }
    const built = evaluateCase(intent, p, flags, { behind: behindCase(plan.setting.met, piece, input, plan.setting), backClear: plan.backClear })
    places.push({ piece, letter, start, count, design: built.design })
    for (const r of built.repairs) repairs.push(lifted(r, input, intent, start, total))
    join(d, built.design, piece.x, letter, start, notes)
    d.cases = [
      ...(d.cases ?? []),
      { id: LETTERS[n], x: piece.x, width: piece.width, depth: piece.depth, bays: Array.from({ length: count }, (_, k) => start + k) }
    ]
  })
  const first = places[0].design
  d.label = places.some(c => c.design.label === 'Cabinet') ? 'Cabinet' : first.label
  d.clearWidth = first.clearWidth
  d.clearHeight = first.clearHeight
  d.caseDepth = Math.max(...places.map(c => c.design.caseDepth))
  d.bayCount = total
  if (single) d.cases = undefined
  else {
    d.notes.push(
      'Made as ' +
        cases.length +
        ' cases side by side, ' +
        list(cases.map((c, n) => LETTERS[n] + ' ' + fmt(c.width) + ' mm wide' + (c.depth < input.depth ? ' and ' + fmt(c.depth) + ' mm deep' : ''))) +
        '. Each is light enough to stand up and carry, and they are screwed together in place.'
    )
  }
  // A note every case shares is said once, and so is the same note about several bays.
  const about = new Map<string, { bays: number[]; rest: string }>()
  const other = notes.filter(n => {
    const [, bay, rest] = n.text.match(/^Bay (\d+) ((?:uses|fits|has|is) .*)$/) ?? []
    if (!rest) return true
    const key = rest.replace(/\d+/g, '#')
    about.set(key, { bays: [...(about.get(key)?.bays ?? []), Number(bay)], rest: about.get(key)?.rest ?? rest })
    return false
  })
  for (const { bays, rest } of about.values()) {
    const many = { uses: 'use', fits: 'fit', has: 'have', is: 'are' } as Record<string, string>
    const plural = rest.replace(/^(\w+)/, w => many[w]).replace('so it gets', 'so they get')
    d.notes.push(bays.length === 1 ? 'Bay ' + bays[0] + ' ' + rest : 'Bays ' + list(bays.map(String)) + ' ' + plural)
  }
  for (const text of new Set(other.map(n => n.text))) {
    const from = other.filter(n => n.text === text).map(n => n.from)
    d.notes.push(single || from.length === cases.length ? text : 'Case ' + from.join(', ') + ': ' + text)
  }

  // ── What joins them ──
  const lift = liftOf(input)
  const tall = round(H - lift)
  const sideOf = (x: number, side: 'left' | 'right') => {
    const c = places.find(c => Math.abs((side === 'right' ? c.piece.x + c.piece.width : c.piece.x) - x) < 0.01)
    return c && { id: c.letter + (side === 'right' ? 'F-R' : 'F-L'), c }
  }
  places.slice(1).forEach((c, n) => {
    const before = places[n]
    if (Math.abs(before.piece.x + before.piece.width - c.piece.x) > 0.01) return
    many(before.letter + 'JOIN', 'JOIN-SCREW', [before.letter + 'F-R', c.letter + 'F-L'], tall > 1500 ? 8 : 6)
  })
  let boards = 0
  for (const piece of plan.pieces) {
    if (piece.kind === 'strip') {
      const mount = sideOf(piece.side === 'left' ? piece.x + piece.width : piece.x, piece.side === 'left' ? 'left' : 'right')
      if (!mount || piece.width < 1) continue
      const id = piece.side === 'left' ? 'ST-L' : 'ST-R'
      const part = add(
        id,
        'Filler',
        (piece.side === 'left' ? 'Left' : 'Right') + ' wall strip',
        box(piece.x, lift, 0, piece.width, tall, t),
        tall,
        piece.width,
        {
          grain: 'Along length',
          edges: 'Sand exposed edges',
          drilling: 'Fixed from inside the case, through ' + mount.id + '.',
          cut: 'Cut 10 mm wider than it shows, then plane the long edge to follow ' + piece.to + '.'
        }
      )
      part.blankB = round(piece.width + 10)
      many(id + '-SC', 'JOIN-SCREW', [id, mount.id], tall > 1500 ? 6 : 4)
    } else if (piece.kind === 'cover') {
      const met = plan.setting.met.find(m => m.thing.id === piece.thing.id)
      const left = sideOf(piece.x, 'right')
      const right = sideOf(piece.x + piece.width, 'left')
      const mounts = [left, right].filter(m => !!m)
      // Where the column comes out as far as the fronts there is nothing to hide: the cases end against it.
      if (!met || met.box.z < t || !mounts.length || piece.width < 20) continue
      const id = 'CB' + ++boards
      add(id, 'Filler', 'Cover board', box(piece.x + 1, lift, 0, piece.width - 2, tall, t), tall, piece.width - 2, {
        edges: 'Sand exposed edges',
        drilling:
          'Back face: corner angles down both long edges, screwed from inside the cases at ' + list(mounts.map(m => m.id)) + '. Undo them to take it off.'
      })
      mounts.forEach((m, k) => {
        many(id + '-A' + (k + 1), 'SHELF-ANGLE', [id, m.id], 3)
        many(id + '-A' + (k + 1) + '-SC', 'BOARD-SCREW', [id, m.id], 6, { note: 'Cover board angle screws' })
      })
    }
  }
  for (const gap of plan.lost) if (gap.width > 30) d.notes.push('A gap of ' + fmt(gap.width) + ' mm is too narrow for a case and stays open.')

  meetRoom(d, plan.pieces, input, H)
  // Doors are only worth turning once the furniture stands clear of the walls.
  if (!d.issues.some(x => x.part === 'Furniture')) swings(d, flags, issue, suggest)
  const aisle = round(site.depth - input.depth - plan.standoff)
  if (aisle < 600)
    d.notes.push('Only ' + fmt(Math.max(0, aisle)) + ' mm is left in front of the furniture: 600 mm is the least to walk past or stand at an open door.')
  return { intent: d.intent, design: d, repairs, released: [] }
}

/** Walls, solid columns, beams and room doors the furniture would run into, each with the changes that would clear it. */
function roomLimits(i: Intent, H: number, met: Met[], { d, issue, suggest, up }: ReturnType<typeof createBuild>): void {
  const s = i.site!
  const W = i.width
  const site = (patch: Partial<Site>): Site => ({ ...s, ...patch })
  const swap = (id: string, patch: Partial<Thing>) => site({ things: s.things.map(x => (x.id === id ? { ...x, ...patch } : x)) })
  if (s.left && s.x < -EPS) {
    issue('Furniture', round(s.x), 0, 'The furniture goes into the left wall.', 'width')
    suggest({ site: site({ x: 0 }) })
  }
  if (s.right && s.x + W > s.width + EPS) {
    issue('Furniture', round(s.x + W), s.width, 'The furniture goes into the right wall.', 'width')
    if (W <= s.width) suggest({ site: site({ x: round(s.width - W) }) })
    if (s.width - s.x >= MIN_CASE) suggest({ width: round(s.width - s.x) }, 'width')
    if (W > s.width) suggest({ width: s.width, site: site({ x: 0 }) }, 'width')
  }
  for (const { thing, box: b } of met) {
    const the = kindInfo(thing.kind).the
    if (thing.kind === 'beam') {
      if (b.y + 1 < H && overlap(b.x, b.x + b.w, 0, W) > EPS && b.z < i.depth + 1) {
        issue('Case', H, round(b.y - 10), 'The furniture is taller than the underside of the beam.', 'height')
        suggest({ height: Math.floor(b.y - 10) }, 'height')
      }
      continue
    }
    if (thing.on === 'back' && isSolid(thing) && !thing.cover && b.y < H && overlap(b.x, b.x + b.w, 0, W) > EPS) {
      issue('Furniture', round(Math.max(0, b.x)), W, 'The furniture runs into ' + the + '.', 'width')
      const before = Math.floor(b.x)
      const after = Math.floor(W - b.x - b.w)
      if (before >= MIN_CASE) suggest({ width: before }, 'width')
      if (after >= MIN_CASE) suggest({ width: after, site: site({ x: Math.ceil(s.x + b.x + b.w) }) }, 'width')
      suggest({ site: swap(thing.id, { cover: true }) })
    }
    // A door in a side wall: its leaf, or the case beside it, would block the way in.
    if (thing.kind === 'door' && thing.on !== 'back' && b.z + b.d > -10) {
      const gap = thing.on === 'left' ? -(b.x + b.w) : b.x - W
      // Either the case stops short of the opening, or there is room to walk in beside it.
      if (i.depth > thing.at - 10 && gap < thing.width) {
        issue('Furniture', i.depth, round(Math.max(0, s.things.find(x => x.id === thing.id)!.at)), 'The furniture stands in the way of the room door.', 'depth')
        const depth = Math.floor(thing.at - 20)
        if (depth >= 250) suggest({ depth }, 'depth')
        const clear = thing.width + 20
        if (thing.on === 'left' && W - clear >= MIN_CASE) suggest({ site: site({ x: round(thing.depth + clear) }), width: up(W - clear) }, 'width')
        if (thing.on === 'right' && W - clear >= MIN_CASE) suggest({ width: up(W - clear - thing.depth) }, 'width')
      }
    }
  }
  if (H > s.height - 10 + EPS && i.ceiling.slope === 'none')
    d.notes.push('The ceiling is ' + fmt(s.height) + ' mm high; furniture needs 10 mm below it to go in.')
}

/** What is on the walls behind and beside one case, in that case's own coordinates. */
function behindCase(met: Met[], c: CasePiece, i: Intent, setting: NonNullable<Design['setting']>): Behind[] {
  const out: Behind[] = []
  for (const { thing, box: b } of met) {
    const k = kindInfo(thing.kind)
    if (!thing.cover || !k.mayCover || isSolid(thing)) continue
    if (thing.on === 'back') {
      if (overlap(b.x - k.margin, b.x + b.w + k.margin, c.x, c.x + c.width) <= EPS) continue
      const body = { ...b, x: round(b.x - c.x) }
      const reach = Math.max(k.use, 0)
      // Room for a plug or a hand is kept in front of the thing, but never more than half of a shallow case.
      const front = Math.max(body.z - reach, c.depth * 0.45)
      const z = round(Math.min(body.z, front))
      out.push({
        thing,
        side: 'back',
        body,
        keep: {
          x: round(body.x - k.margin),
          y: round(body.y - k.margin),
          z,
          w: round(body.w + 2 * k.margin),
          h: round(body.h + 2 * k.margin),
          d: round(body.z + body.d - z)
        }
      })
      continue
    }
    // On a side wall it is the end case's side panel that covers it, when that case stands at the wall.
    if (thing.on === 'slope') continue
    const atWall = thing.on === 'left' ? c.x - setting.left < 60 : setting.right - (c.x + c.width) < 60
    if (!atWall || b.z + b.d <= 0 || b.z >= c.depth) continue
    const body = { ...b, x: round(thing.on === 'left' ? setting.left - c.x : setting.right - c.x - b.w) }
    const inward = k.use + 20
    const keep =
      thing.on === 'left'
        ? {
            x: round(setting.left - c.x),
            y: round(b.y - k.margin),
            z: round(b.z - k.margin),
            w: round(b.w + inward + 40),
            h: round(b.h + 2 * k.margin),
            d: round(b.d + 2 * k.margin)
          }
        : {
            x: round(body.x - inward - 40),
            y: round(b.y - k.margin),
            z: round(b.z - k.margin),
            w: round(b.w + inward + 80),
            h: round(b.h + 2 * k.margin),
            d: round(b.d + 2 * k.margin)
          }
    const reachThrough = {
      ...body,
      x: thing.on === 'left' ? round(setting.left - c.x) : round(c.width - i.material.thickness - 1),
      w: round(Math.max(b.w, 60) + i.material.thickness + 2)
    }
    out.push({ thing, side: thing.on, body: reachThrough, keep })
  }
  return out
}

/** A repair worked out for one case as a change to the whole run. */
function lifted(r: Repair, whole: Intent, part: Intent, start: number, total: number): Repair {
  const patch: Patch = { ...r.patch }
  if (patch.width !== undefined) patch.width = round(whole.width + patch.width - part.width)
  if (patch.depth !== undefined) patch.depth = round(whole.depth + patch.depth - part.depth)
  if (patch.bays !== undefined) patch.bays = Math.max(1, total - part.bays + patch.bays)
  if (patch.bayRules) {
    const shifted = Object.fromEntries(Object.entries(patch.bayRules).map(([k, rule]) => [Number(k) + start, rule]))
    patch.bayRules = { ...whole.bayRules, ...shifted }
  }
  return { patch, locks: r.locks }
}

/** Add one case to the run: moved to its place, its boards named after it and its bays counted on from the last case. */
function join(d: Design, c: Design, dx: number, letter: string, start: number, notes: { text: string; from: string }[]): void {
  const ids = [...new Set([...c.parts.map(p => p.id), ...c.hardware.filter(h => /^(RAIL|LEG)/.test(h.id)).map(h => h.id)])].sort((a, b) => b.length - a.length)
  const pattern =
    letter && ids.length ? new RegExp('(?<![\\w.-])(' + ids.map(id => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?![\\w]|-\\d)', 'g') : null
  const runs = d.runs.length
  const text = (s: string) => {
    let out = pattern ? s.replace(pattern, letter + '$1') : s
    if (start) out = out.replace(/\b([Bb]ay) (\d+)/g, (_, word: string, n: string) => word + ' ' + (Number(n) + start))
    if (runs) out = out.replace(/\b(Track|Run) (\d+)/g, (_, word: string, n: string) => word + ' ' + (Number(n) + runs))
    return out
  }
  const move = (b: Box): Box => ({ ...b, x: round(b.x + dx) })
  const name = (id: string) => letter + id
  for (const p of c.parts) {
    const moved: Part = {
      ...p,
      id: name(p.id),
      bay: p.bay === null ? null : p.bay + start,
      box: move(p.box),
      drilling: text(p.drilling),
      cut: p.cut && text(p.cut),
      cutouts: p.cutouts?.map(move)
    }
    if (p.shape?.axis === 'z') moved.shape = { axis: 'z', profile: p.shape.profile.map(([x, y]) => [round(x + dx), y]) }
    d.parts.push(moved)
  }
  for (const h of c.hardware)
    d.hardware.push({
      ...h,
      id: name(h.id),
      partIds: h.partIds.map(name),
      box: h.box && move(h.box),
      suppliedBy: h.suppliedBy && name(h.suppliedBy),
      note: h.note && text(h.note)
    })
  for (const b of c.bays) d.bays.push({ ...b, id: b.id + start, x: round(b.x + dx) })
  for (const door of c.doors)
    d.doors.push({
      ...door,
      id: name(door.id),
      run: door.hand ? door.run + start : door.run + runs,
      openX: round(door.openX + dx),
      pivot: round(door.pivot + dx),
      limit: door.limit && { ...door.limit, with: name(door.limit.with) }
    })
  for (const run of c.runs) d.runs.push({ ...run, id: run.id + runs, x: round(run.x + dx), ids: run.ids.map(name) })
  const from = letter.replace('.', '')
  d.issues.push(...c.issues.map((x): Issue => ({ ...x, part: (letter ? 'Case ' + from + ' ' : '') + text(x.part) })))
  notes.push(...c.notes.map(n => ({ text: text(n), from })))
  for (const p of c.provisional) if (!d.provisional.includes(p)) d.provisional.push(p)
  d.levels += c.levels
}

/** Say what became of everything in the room: out of the way, left clear, built around, or covered and how to reach it. */
function meetRoom(d: Design, pieces: Piece[], i: Intent, H: number): void {
  const W = i.width
  for (const m of d.setting!.met) {
    const { thing, box: b } = m
    const k = kindInfo(thing.kind)
    if (thing.on === 'slope') {
      roofWindowMet(m, d, i)
      continue
    }
    const behind =
      thing.on === 'back'
        ? overlap(b.x, b.x + b.w, 0, W) > EPS
        : (thing.on === 'left' ? d.setting!.left > -60 : d.setting!.right < W + 60) && b.z < i.depth && b.z + b.d > 0
    if (!behind || thing.kind === 'beam') {
      m.note = thing.kind === 'beam' ? 'The furniture stays below it.' : 'Not behind the furniture.'
      continue
    }
    if (b.y >= H - EPS) {
      m.note = 'Above the furniture, so it stays in reach.'
      continue
    }
    const cover = pieces.find(p => p.kind === 'cover' && p.thing.id === thing.id)
    const shallow = d.cases?.find(c => c.depth < i.depth && overlap(c.x, c.x + c.width, b.x, b.x + b.w) > EPS)
    const board = cover && d.parts.find(p => p.role === 'Filler' && p.label === 'Cover board' && Math.abs(p.box.x - 1 - cover.x) < 0.01)
    if (isSolid(thing)) {
      if (!thing.cover) {
        m.state = 'clear'
        m.note = 'The furniture stops at it.'
      } else {
        m.state = 'around'
        m.note = shallow
          ? 'A shallower case, ' + fmt(shallow.depth) + ' mm deep, goes in front of it, so the fronts line up.'
          : board
            ? 'Cases stand on both sides and a board closes the front.'
            : 'Cases stand on both sides of it.'
      }
      continue
    }
    if (!thing.cover || !k.mayCover) {
      m.state = 'clear'
      const fills = Math.round(stretches(d).reduce((sum, s) => sum + s.width, 0))
      const shorter = thing.on === 'back' && W - fills > 30
      m.note = 'Left clear: nothing is built in front of it.' + (shorter ? ' The furniture fills the other ' + fmt(fills) + ' of ' + fmt(W) + ' mm.' : '')
      continue
    }
    // A radiator under a window: the window already keeps the furniture away from both.
    if (thing.on === 'back' && !stretches(d).some(s => overlap(s.x, s.x + s.width, b.x, b.x + b.w) > EPS)) {
      m.state = 'clear'
      m.note = 'It stays free here: nothing is built at this spot, because something else on the wall is left clear.'
      continue
    }
    m.state = 'reach'
    if (board) {
      m.note = 'Hidden behind ' + board.id + ', a board that comes off with its screws.'
      continue
    }
    const middle = b.x + b.w / 2
    const bay =
      (thing.on === 'left' ? d.bays[0] : thing.on === 'right' ? d.bays.at(-1) : undefined) ??
      d.bays.find(q => middle >= q.x - 18 && middle <= q.x + q.width + 18) ??
      d.bays.find(q => overlap(q.x, q.x + q.width, b.x, b.x + b.w) > EPS)
    const where = bay ? (d.bays.length > 1 ? 'Inside bay ' + (bay.id + 1) : 'Inside') + ', ' + fmt(Math.round(b.y)) + ' mm up: ' : ''
    const panels = d.parts.filter(p => p.role === 'Access panel' && overlap(p.box.x, p.box.x + p.box.w, b.x - 50, b.x + b.w + 50) > EPS).map(p => p.id)
    if (thing.kind === 'radiator') {
      m.warn = true
      m.note =
        (panels.length
          ? where.replace(/, \d+ mm up: $/, ': ') +
            'lift out the ' +
            (panels.length > 1 ? 'panels' : 'panel') +
            ' at the back (' +
            list(panels) +
            ' in the cut list) to reach it. '
          : '') + 'A covered radiator heats the cupboard, not the room, and can dry or warp wood: keep it turned low or off.'
    } else if (thing.kind === 'vent') {
      m.warn = true
      m.note = where + 'air passes through a grille in the back. Leave a gap under the doors or fit a second grille, or the room loses its ventilation.'
    } else if (thing.kind === 'socket')
      m.note = where + 'the outlet comes through the ' + (thing.on === 'back' ? 'back' : 'side') + ', with ' + k.use + ' mm kept free for plugs.'
    else if (thing.kind === 'water') {
      m.note =
        where + 'an opening in the ' + (thing.on === 'back' ? 'back' : 'side') + ' with room for a hand on the valve. Stand a tray under it in case it drips.'
    } else m.note = where + 'an opening in the ' + (thing.on === 'back' ? 'back' : 'side') + ' leaves it in reach.'
  }
}

/** Room a roof window needs between it and the furniture below: to open inward and let its light down. */
const ROOF_ROOM = 150
/** Say whether a roof window is over the furniture, and whether the furniture comes up so close that it blocks it. */
function roofWindowMet(m: Met, d: Design, i: Intent): void {
  const b = m.box
  if (b.h <= 0) {
    m.note = 'The ceiling does not slope, so this roof window has nowhere to go. Put it on a wall, or remove it.'
    m.warn = true
    return
  }
  const over = overlap(b.x, b.x + b.w, 0, i.width) > EPS && overlap(b.z, b.z + b.d, 0, i.depth) > EPS
  if (!over) {
    m.note = 'In the sloped ceiling, not over the furniture.'
    return
  }
  // The ceiling is lowest where the window comes nearest the wall over the furniture.
  const near = Math.min(b.z + b.d, i.depth)
  const room = Math.round(Math.max(ceilingAt(i.ceiling, d.setting!.back - near) - d.height, i.ceiling.gap))
  m.state = 'clear'
  if (room < ROOF_ROOM) {
    m.warn = true
    m.note =
      'The furniture comes within ' +
      fmt(room) +
      ' mm of this roof window, so it cannot open and loses light. Make the furniture lower or shallower here, or move the window up the slope.'
  } else m.note = 'Over the furniture, in the sloped ceiling, with ' + fmt(room) + ' mm to spare.'
}

/** Turn every hinged leaf against the walls, columns and things beside the case, and say where one cannot open fully. */
function swings(d: Design, flags: Flags, issue: ReturnType<typeof createBuild>['issue'], suggest: ReturnType<typeof createBuild>['suggest']): void {
  const s = d.setting!
  const far = 6000
  type Block = { name: string; rect: [number, number][]; lo: number; hi: number }
  const blocks: Block[] = []
  if (s.walls.left) blocks.push({ name: 'the left wall', rect: planRect(s.left - far, s.left, -far, far), lo: 0, hi: Infinity })
  if (s.walls.right) blocks.push({ name: 'the right wall', rect: planRect(s.right, s.right + far, -far, far), lo: 0, hi: Infinity })
  for (const { thing, box: b } of s.met) {
    if (thing.kind === 'window' || b.z > -1) continue
    blocks.push({ name: kindInfo(thing.kind).the, rect: planRect(b.x, b.x + b.w, b.z, b.z + b.d), lo: b.y, hi: b.y + b.h })
  }
  if (!blocks.length || !flags.clashes) return
  for (const door of d.doors.filter(x => x.hand)) {
    const part = d.parts.find(p => p.id === door.id)!
    const near = blocks.filter(b => b.lo < part.box.y + part.box.h && b.hi > part.box.y)
    if (!near.length) continue
    const leaf = closedLeaf(d, door)
    const hits = (deg: number) => {
      const rects = openedLeaf(leaf, deg)
      return near.find(b => rects.some(r => !apart(r, b.rect)))
    }
    const angle = firstTouch(deg => !!hits(deg), door.angle)
    if (angle === null || (door.limit && door.limit.angle <= angle)) continue
    const what = hits(Math.min(door.angle, angle + 0.3))?.name ?? 'the wall'
    door.limit = { angle, with: what }
    if (angle < 50) {
      issue(
        door.id,
        round(angle),
        90,
        'This door meets ' + what + ' before it is open. Leave more room beside it, hang it the other way round or use sliding doors.',
        'doors',
        '°'
      )
      suggest({ doors: 'sliding' }, 'doors')
    } else if (angle < 88) d.notes.push(door.id + ' opens to ' + fmt(Math.floor(angle)) + '° only: it then meets ' + what + '.')
  }
}
