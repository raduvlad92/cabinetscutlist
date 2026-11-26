import { supplies } from './catalogue'
import { fmt, round, type Design, type Hardware, type Intent, type Part, type Purchase, type Sheet, type Step } from './model'

export function groupParts(parts: Part[]) {
  const groups = new Map<string, { part: Part; ids: string[]; bays: number[] }>()
  for (const part of parts) {
    const key = JSON.stringify([part.role, part.material, part.a, part.b, part.t, part.blankA, part.blankB, part.grain, part.edges, part.drilling, !!part.existing])
    const group = groups.get(key) ?? { part, ids: [], bays: [] }
    group.ids.push(part.id)
    if (part.bay !== null && !group.bays.includes(part.bay)) group.bays.push(part.bay)
    groups.set(key, group)
  }
  return [...groups.values()]
}

export function layout(parts: Part[], material: Intent['material']): Sheet[] {
  type Row = { y: number; height: number; next: number }
  const boards: { sheet: Sheet; rows: Row[] }[] = []
  const { stockLength: length, stockWidth: width, kerf, trim } = material
  for (const p of parts.filter(p => !p.existing).sort((a,b) => b.blankB - a.blankB || b.blankA - a.blankA || a.id.localeCompare(b.id))) {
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
  const stock = new Map<string, Purchase>()
  for (const sheet of sheets) {
    const sku = 'STOCK-' + sheet.material + '-' + sheet.t
    const item = stock.get(sku) ?? { sku, name: sheet.material + ' · ' + sheet.t + ' mm · ' + sheet.length + ' × ' + sheet.width, pack: 1, unit: 'sheet', required: 0, supplied: 0, packs: 0 }
    item.required++
    stock.set(sku, item)
  }
  return [...stock.values(), ...rows.values()].map(item => ({ ...item, packs: item.sku === 'WALL-UNKNOWN' ? 0 : Math.ceil((item.required - item.supplied) / item.pack) }))
}

export function assembly(d: Design): Step[] {
  const steps: Step[] = []
  const add = (title: string, text: string, newParts: string[], hw: Hardware[] = []) => {
    steps.push({ title, text, newParts, hardware: hw.map(h => h.id), visible: [...new Set([...(steps.at(-1)?.visible ?? []), ...newParts])] })
  }
  if (d.intent.form === 'wall') {
    add('Mark the fixing positions', d.parts.map(p => p.id + ' underside at ' + fmt(p.box.y) + ' mm from the floor. Bracket centres from its left end: ' +
      d.hardware.filter(h => h.box && h.partIds.includes(p.id)).map(h => fmt(h.box!.x + h.box!.w / 2 - p.box.x)).join(', ') + ' mm.').join(' '), [], d.hardware.filter(h => h.box))
    add('Fit the brackets', 'Level each bracket and transfer its fixing holes. Fix into a suitable substrate with the selected anchors.', [], d.hardware.filter(h => h.box || h.sku.startsWith('WALL-')))
    add('Fit and secure the boards', 'Check the overhangs and secure each shelf from underneath with short wood screws.', d.parts.map(p => p.id), d.hardware.filter(h => h.sku === 'BOARD-SCREW'))
    return steps
  }
  const ids = (...roles: Part['role'][]) => d.parts.filter(p => roles.includes(p.role)).map(p => p.id)
  add('Cut and mark the parts', 'Cut blanks, apply specified edging, and mark reference faces. Drill the listed pilots, hinge cups, pin holes and any through-holes while panels are flat.', [])
  add('Assemble the case', 'Screw the top and base between the full-height sides. Fit dividers through the top and base. Check square before tightening.', ids('Side','Top','Base','Divider'), d.hardware.filter(h => h.sku === 'CASE-SCREW' && !h.partIds.some(id => id.startsWith('R') || id.startsWith('S'))))
  if (d.intent.back) add('Square and attach the back', 'Compare the diagonals, then screw the applied back around the perimeter into the sides, top and base.', ids('Back'), d.hardware.filter(h => h.sku === 'BACK-SCREW'))
  else if (ids('Brace rail').length) add('Fit the rear brace rails', 'Keep the rails flush to the rear at the top. Fasten each rail through the adjacent members before installing shelves.', ids('Brace rail'), d.hardware.filter(h => h.partIds.some(id => id.startsWith('R'))))
  add('Secure the case to the wall', 'Use restraints at the upper corners and fix into a suitable substrate.', [], d.hardware.filter(h => h.sku === 'ANTI-TIP' || h.sku.startsWith('WALL-')))
  if (ids('Shelf').length) add('Install the shelves', 'Fit adjustable pins at equal elevations on each face. Fasten fixed shelves to their underside corner angles. Transfer fixing points using the angle template.', ids('Shelf'), d.hardware.filter(h => h.sku === 'PIN-5' || h.sku === 'SHELF-ANGLE' || h.sku === 'BOARD-SCREW' && h.partIds.some(id => d.parts.some(p=>p.id===id&&p.role==='Shelf'))))
  if (d.runs.length) {
    add('Cut and fit the sliding tracks', d.runs.map(r => 'Run ' + r.id + ': four profiles at ' + fmt(r.length) + ' mm.').join(' ') + ' Fit stops and captive fittings before closing the track ends. Align top and bottom profiles.', [], d.hardware.filter(h => h.sku.startsWith('SL-')))
    add('Hang and adjust the sliding leaves', 'Insert the back lane first, then the front. Adjust height, fit recessed pulls and check travel and coverage.', ids('Door'), d.hardware.filter(h => h.suppliedBy || h.sku === 'RECESSED-PULL'))
  } else if (d.doors.length) {
    add('Mount the cabinet hinges', 'Fix the cups and 0 mm plates to their referenced faces. Clip on the leaves, fit pulls and adjust the reveals. Check the full swing.', ids('Door'), d.hardware.filter(h => ['71B3750','173H7100','HINGE-SCREW','PULL'].includes(h.sku)))
  }
  return steps
}
