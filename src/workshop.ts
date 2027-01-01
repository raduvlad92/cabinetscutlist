import { supplies } from './catalogue'
import { fmt, round, type Design, type Hardware, type Intent, type Part, type Purchase, type Sheet, type Step } from './model'

export function groupParts(parts: Part[]) {
  const groups = new Map<string, { part: Part; ids: string[]; bays: number[] }>()
  for (const part of parts) {
    const key = JSON.stringify([
      part.role,
      part.material,
      part.a,
      part.b,
      part.t,
      part.blankA,
      part.blankB,
      part.grain,
      part.edges,
      part.drilling,
      !!part.existing,
      part.cut ?? ''
    ])
    const group = groups.get(key) ?? { part, ids: [], bays: [] }
    group.ids.push(part.id)
    if (part.bay !== null && !group.bays.includes(part.bay)) group.bays.push(part.bay)
    groups.set(key, group)
  }
  return [...groups.values()].map(g => {
    const labels = [...new Set(g.ids.map(id => parts.find(p => p.id === id)!.label))]
    return {
      ...g,
      label: labels.length > 1 ? g.part.role + 's · ' + labels.map(l => l.replace(/ ?(side|leaf|shelf)$/i, '').toLowerCase()).join(' & ') : labels[0]
    }
  })
}

export function layout(parts: Part[], material: Intent['material']): Sheet[] {
  type Row = { y: number; height: number; next: number }
  const boards: { sheet: Sheet; rows: Row[] }[] = []
  const { stockLength: length, stockWidth: width, kerf, trim } = material
  for (const p of parts.filter(p => !p.existing).sort((a, b) => b.blankB - a.blankB || b.blankA - a.blankA || a.id.localeCompare(b.id))) {
    const orientations = [{ a: p.blankA, b: p.blankB, rotated: false }]
    if (p.grain === 'Either' && p.blankA !== p.blankB) orientations.push({ a: p.blankB, b: p.blankA, rotated: true })
    const fits = orientations.filter(o => o.a <= length - 2 * trim && o.b <= width - 2 * trim && o.a > 0 && o.b > 0)
    if (!fits.length) continue
    let placed = false
    for (const board of boards.filter(b => b.sheet.t === p.t && b.sheet.material === p.material)) {
      for (const row of board.rows) {
        const o = fits.find(o => o.b <= row.height && row.next + o.a <= length - trim)
        if (!o) continue
        board.sheet.placements.push({ id: p.id, x: row.next, y: row.y, ...o })
        row.next = round(row.next + o.a + kerf)
        placed = true
        break
      }
      if (placed) break
      const last = board.rows.at(-1)!
      const y = round(last.y + last.height + kerf)
      const o = fits.find(o => y + o.b <= width - trim)
      if (!o) continue
      board.rows.push({ y, height: o.b, next: round(trim + o.a + kerf) })
      board.sheet.placements.push({ id: p.id, x: trim, y, ...o })
      placed = true
      break
    }
    if (placed) continue
    const o = fits[0]
    const sheet = { material: p.material, length, width, t: p.t, placements: [{ id: p.id, x: trim, y: trim, ...o }] }
    boards.push({ sheet, rows: [{ y: trim, height: o.b, next: round(trim + o.a + kerf) }] })
  }
  return boards.map(b => b.sheet)
}

export function purchases(hardware: Hardware[], sheets: Sheet[]): Purchase[] {
  const rows = new Map<string, Purchase>()
  for (const item of hardware) {
    const supply = supplies[item.sku] ?? { sku: item.sku, name: item.sku, pack: 1, unit: 'pc' }
    const row = rows.get(item.sku) ?? { ...supply, required: 0, supplied: 0, packs: 0 }
    row.required++
    if (item.suppliedBy) row.supplied++
    rows.set(item.sku, row)
  }
  const ends = rows.get('RAIL-END')
  const screws = rows.get('BOARD-SCREW')
  if (ends && screws) screws.rule = (screws.rule ?? '') + ' 3 per rail support.'
  const stock = new Map<string, Purchase>()
  for (const sheet of sheets) {
    const sku = 'STOCK-' + sheet.material + '-' + sheet.t
    const item = stock.get(sku) ?? {
      sku,
      name: sheet.material + ' · ' + sheet.t + ' mm · ' + sheet.length + ' × ' + sheet.width,
      pack: 1,
      unit: 'sheet',
      required: 0,
      supplied: 0,
      packs: 0
    }
    item.required++
    stock.set(sku, item)
  }
  return [...stock.values(), ...rows.values()].map(item => ({
    ...item,
    packs: item.sku === 'WALL-UNKNOWN' ? 0 : Math.ceil((item.required - item.supplied) / item.pack)
  }))
}

export function assembly(d: Design): Step[] {
  const steps: Step[] = []
  const used = new Set<string>()
  const add = (title: string, text: string, newParts: string[], hw: Hardware[] = []) => {
    const fresh = hw.filter(h => !used.has(h.id))
    fresh.forEach(h => used.add(h.id))
    steps.push({ title, text, newParts, hardware: fresh.map(h => h.id), visible: [...new Set([...(steps.at(-1)?.visible ?? []), ...newParts])] })
  }
  const role = (id: string) => d.parts.find(p => p.id === id)?.role
  if (d.intent.form === 'wall') {
    const brackets = d.hardware.filter(h => h.box && /^10928-/.test(h.sku))
    add(
      'Locate the supports',
      d.parts
        .map(
          p =>
            p.id +
            ': underside at ' +
            fmt(p.box.y) +
            ' mm from the floor; bracket centres ' +
            brackets
              .filter(h => h.partIds.includes(p.id))
              .map(h => fmt(round(h.box!.x + h.box!.w / 2 - p.box.x)))
              .join(', ') +
            ' mm from its left end.'
        )
        .join(' ') + ' Level a line at each height and hold each bracket to it to mark its fixing holes.',
      [],
      brackets
    )
    add(
      'Fix the brackets to the wall',
      'Drill the marked points and fix each bracket with anchors selected for the wall. Check level across every pair before fully tightening.',
      [],
      d.hardware.filter(h => h.sku.startsWith('WALL-'))
    )
    add(
      'Fit and secure the boards',
      'Set each board on its brackets with the rear edge to the wall, check the end overhangs, then screw up through the bracket holes.',
      d.parts.map(p => p.id),
      d.hardware.filter(h => h.sku === 'BOARD-SCREW')
    )
    return steps
  }
  const ids = (...roles: Part['role'][]) => d.parts.filter(p => roles.includes(p.role)).map(p => p.id)
  const frame = ids('Side', 'Top', 'Base', 'Divider')
  const plates = d.hardware.filter(h => h.sku === '173H7100' || (h.sku === 'HINGE-SCREW' && h.id.includes('-PS-')))
  const profiles = d.hardware.filter(h => h.sku === 'SL-PROFILE' || h.sku === 'SL-PROFILE-SCREW')
  const machining = d.parts.filter(p => p.drilling !== 'None' && !p.existing).length
  add(
    'Cut and machine the parts',
    'Cut the blanks from the sheet layout, apply the specified edging and mark each reference face and front edge. While the panels are flat, drill the ' +
      machining +
      ' machined parts: joint pilots, shelf-pin or angle positions, hinge cups and plate holes as listed against each part ID. Sand the faces, and finish them if you will, while the boards still lie flat.',
    []
  )
  if (plates.length) {
    const mounts = frame.filter(id => plates.some(h => h.partIds.includes(id)))
    add(
      'Pre-fit hinge plates and cups',
      'Screw the mounting plates to ' +
        mounts.join(', ') +
        ' at the listed heights while each panel lies flat; the plates become hard to reach once the top, base and back are fitted.',
      mounts,
      plates
    )
  }
  // The tops and bases the tracks are screwed to, one pair to a case.
  const tracked = d.parts.filter(p => (p.role === 'Top' || p.role === 'Base') && /\bTrack \d/.test(p.drilling)).map(p => p.id)
  const sawn = d.parts.filter(p => p.cutouts?.length || p.role === 'Access panel')
  if (sawn.length)
    add(
      'Cut the openings',
      'Measure each thing on the wall again and mark it on the board: the figures here come from the room you drew. ' +
        sawn.map(p => p.id + ': ' + (p.cut ?? '').replace(/\.$/, '').replace(/\. /g, '; ')).join('. ') +
        '. Drill a 10 mm hole in each corner and saw from hole to hole. Sand the edges.',
      []
    )
  if (profiles.length) {
    add(
      'Fit the track profiles',
      d.runs.map(r => 'Run ' + r.id + ': cut two lower and two upper profiles to ' + fmt(r.length) + ' mm.').join(' ') +
        ' Screw the lower profiles to F-B and the upper profiles under F-T on the marked axes before the case is closed.',
      tracked,
      profiles
    )
  }
  const many = d.cases ? d.cases.map(c => c.id) : []
  // With more than one case every step below is done for each of them.
  const each = many.length ? 'Do this for each case: ' + many.slice(0, -1).join(', ') + ' and ' + many.at(-1) + '. ' : ''
  add(
    'Assemble the case' + (many.length ? 's' : ''),
    each +
      // Only a case with dividers is told to fix them.
      'Screw the top and base between the full-height sides' +
      (ids('Divider').length ? ', then fix the dividers through the top and base' : '') +
      '. Check the diagonals for square before tightening.',
    frame.filter(id => !steps.at(-1)?.visible.includes(id)),
    d.hardware.filter(h => h.sku === 'CASE-SCREW' && h.partIds.every(id => ['Side', 'Top', 'Base', 'Divider'].includes(role(id) ?? '')))
  )
  if (d.intent.back)
    add(
      'Square and attach the back',
      'Compare the diagonals, then screw the applied back around the perimeter into the sides, top, base and dividers.',
      ids('Back'),
      d.hardware.filter(h => h.sku === 'BACK-SCREW')
    )
  else if (ids('Brace rail').length)
    add(
      'Fit the rear brace rails',
      'Fit a rail flush with the rear edge under the top of every bay and screw it through the adjacent members. The rails replace the back as racking bracing.',
      ids('Brace rail'),
      d.hardware.filter(h => h.partIds.some(id => role(id) === 'Brace rail'))
    )
  const base = d.intent.base.kind
  const plinth = ids('Plinth')
  // Stood up from its back, the case sweeps its diagonal: tall ones need the ceiling checked first.
  const sides = d.parts.filter(p => p.role === 'Side').map(p => p.a)
  const sweep = sides.length ? Math.ceil(Math.hypot(Math.max(...sides), d.depth)) : 0
  const tall = sweep > 2250 ? 'Corner to corner the case measures ' + fmt(sweep) + ' mm: that is the ceiling height it needs to stand up from its back. ' : ''
  const legs = d.hardware.filter(h => h.sku === 'LEG' || (h.sku === 'BOARD-SCREW' && /^(.\.)?LEG-/.test(h.id)))
  if (base === 'plinth' && plinth.length)
    add(
      many.length ? 'Build and level the plinths' : 'Build and level the plinth',
      (many.length ? 'Every case has a plinth of its own; they stand in one line, all level with one another. ' : '') +
        'Screw the cross rails between the front and back rails, two confirmats at each end, and check that the diagonals match. Set the plinth where the case will stand, back rail to the wall. Slide shims under the cross rails wherever the floor dips until the level reads true along both long rails, across every cross rail and corner to corner, then snap off the shim ends. Time spent here pays off: the case takes its shape from what it stands on, so a level, flat plinth stands it plumb and square and its doors hang true.',
      plinth,
      d.hardware.filter(h => h.sku !== 'BASE-SCREW' && h.partIds.some(id => role(id) === 'Plinth'))
    )
  if (base === 'feet' && legs.length)
    add(
      'Fit the legs',
      'With the case on its back, screw a leg plate under the base panel at each marked position: under each side and divider, front and back. Clip the legs in and wind them all to the same height.',
      [],
      legs
    )
  const onPlinth = base === 'plinth' && plinth.length > 0
  const screwed = d.hardware.filter(h => h.sku === 'BASE-SCREW')
  const joins = d.hardware.filter(h => h.sku === 'JOIN-SCREW' && h.partIds.every(id => role(id) === 'Side'))
  if (joins.length)
    add(
      'Stand the cases side by side and join them',
      'Start in the middle or at the straightest wall. ' +
        tall +
        (onPlinth
          ? 'Lift the first case onto its plinth, flush with it at the back and sides, and screw down through the base panel into the front and back rails. Do the same with the next one beside it, and clamp the two together with their front edges flush. '
          : 'Level the first case, stand the next one against it and clamp the two together with their front edges flush. ') +
        'Drill through one side, just short of the face of the other, and screw them together near the top, the bottom and the middle, where a shelf or a hinge will hide the screws. Work along until all ' +
        many.length +
        ' stand in one line.',
      [],
      [...joins, ...(onPlinth ? screwed : [])]
    )
  add(
    many.length ? 'Secure the cases to the wall' : 'Secure the case to the wall',
    (joins.length ? '' : tall) +
      (joins.length && base !== 'feet'
        ? 'Check once more that the row stands level and plumb. Then fit'
        : onPlinth
          ? 'Lift the case onto the plinth, flush with it at the back and sides, and screw down through the base panel into the front and back rails. Then fit'
          : base === 'feet' && legs.length
            ? 'Stand the case in place and turn the legs until it is level side to side and front to back, with the level on the base and on a side. Then fit'
            : 'Stand the case in place. Where the floor is uneven, slide shims under the sides until it stands level and plumb; a case standing on a hump twists and its doors will not line up. Then fit') +
      ' the restraint angles under the top at both sides and fix them into the wall with anchors that suit it.' +
      (!d.intent.back && d.intent.rules.brace === 'wall' ? ' Without a back or rails, these wall fixings brace the case: do not use it free-standing.' : ''),
    [],
    d.hardware.filter(h => h.id.includes('-TIP') || (h.sku === 'BASE-SCREW' && !(joins.length && onPlinth)))
  )
  const strips = d.parts.filter(p => p.role === 'Filler')
  if (strips.length)
    add(
      'Fit the strips and cover boards',
      strips
        .map(p =>
          p.label === 'Cover board'
            ? p.id + ': screw it to the corner angles between the cases, its face flush with the case fronts. It comes off again the same way.'
            : p.id + ': hold it against the wall, run a pencil along the wall to copy its shape, and plane to the line. Screw it on from inside the case.'
        )
        .join(' '),
      strips.map(p => p.id),
      d.hardware.filter(h => h.partIds.some(id => role(id) === 'Filler'))
    )
  if (ids('Shelf').length)
    add(
      'Install the shelves',
      'Insert the pins at matching heights on both faces of each bay, or screw the corner angles for fixed shelves, then fit the boards and fasten fixed shelves through the angles.',
      ids('Shelf'),
      d.hardware.filter(h => h.partIds.some(id => role(id) === 'Shelf'))
    )
  const rails = d.hardware.filter(h => h.sku === 'RAIL')
  if (rails.length)
    add(
      'Hang the clothes rails',
      rails.map(h => h.id + ': ' + (h.note ?? '').toLowerCase().replace(/\.$/, '')).join('. ') +
        '. Screw a holder to each side of the space at the marked height, three screws each, and check the pair with a level. Drop the rail in.',
      [],
      d.hardware.filter(h => /^(.\.)?RAIL/.test(h.id))
    )
  const panels = ids('Access panel')
  if (panels.length)
    add(
      'Fit the lift-out panels',
      'Screw the grilles over their openings. Fix the magnets to small blocks on the sides of the bay and their plates to the panel, so it clicks in and pulls out by hand. Take it out once to check you can reach everything behind it.',
      panels,
      d.hardware.filter(h => h.partIds.some(id => role(id) === 'Access panel'))
    )
  const doors = ids('Door')
  if (d.runs.length)
    add(
      'Hang and adjust the sliding leaves',
      'Screw the runner and guide fittings to each leaf, lift in the rear lane first, then the front lane. Fit the flush pulls, adjust the height and check travel and closed coverage.',
      doors,
      d.hardware.filter(h => h.partIds.some(id => role(id) === 'Door') || h.sku === '9111010')
    )
  else if (doors.length)
    add(
      'Hang and adjust the hinged leaves',
      'Press the hinges into the cups and screw them, clip each leaf onto its plates, fit the pulls and adjust the reveals to an even gap. Open each leaf fully to check its swing.',
      doors,
      d.hardware.filter(h => h.partIds.some(id => role(id) === 'Door'))
    )
  if (base === 'feet' && plinth.length)
    add(
      'Fit the kick board',
      'Hold the kick board against the front legs. Where the floor is uneven, scribe its lower edge to the floor and plane or sand to the line, so it meets the floor all along. Screw the clip plates to its back and clip it onto the legs; it pulls off again to reach the legs.',
      plinth,
      d.hardware.filter(h => h.sku === 'PLINTH-CLIP')
    )
  const rest = d.hardware.filter(h => !used.has(h.id))
  if (rest.length) steps.at(-1)!.hardware.push(...rest.map(h => h.id))
  return steps
}
