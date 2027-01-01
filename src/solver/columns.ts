import { profiles, type Profiles } from '../catalogue'
import { fmt, round, type Design, type Intent } from '../model'
import { evaluate } from './evaluate'
import { EPS, MAX_BAYS } from './shared'

/**
 * Column widths offered when splitting a case. Columns of 350–650 mm keep 18 mm shelves stiff under
 * books and suit one door each; narrower columns are not offered. These are planning preferences, not
 * construction limits (the shelf span cap is).
 */
export const COLUMN = { min: 350, max: 650 }
export type ColumnOption = {
  bays: number
  width: number
  leaves: number
  perColumn: number
  leafWidths: number[]
  runs: number
  shelves: number
  clash: boolean
  current: boolean
  suggested: boolean
}

/**
 * Column counts worth offering for a case, each solved in full so its fronts and shelves are real.
 * Offered when a column could split into two of at least COLUMN.min, or when paired leaves meet on a
 * shared divider. The suggestion is the fewest columns within COLUMN without meeting leaves.
 */
export function columnOptions(i: Intent, current: Design, p: Profiles = profiles): { reason: string; options: ColumnOption[] } | null {
  if (i.form !== 'case' || current.issues.length || !current.bays.length || current.cases || i.inside) return null
  const t = i.material.thickness
  const clearW = i.width - 2 * t
  const now = current.bays.length
  const widest = Math.max(...current.bays.map(b => b.width))
  const clash = current.doors.some(door => door.limit)
  if (widest < 2 * COLUMN.min + t && !clash) return null
  const describe = (d: Design, current: boolean): ColumnOption => {
    const perBay = d.bays.map(b => d.doors.filter(door => d.parts.find(part => part.id === door.id)?.bay === b.id).length)
    return {
      bays: d.bays.length,
      width: d.bays[0].width,
      leaves: d.doors.length,
      perColumn: Math.max(0, ...perBay),
      leafWidths: [...new Set(d.doors.map(door => d.parts.find(part => part.id === door.id)!.box.w))],
      runs: d.runs.length,
      shelves: d.parts.filter(part => part.role === 'Shelf').length,
      clash: d.doors.some(door => door.limit),
      current,
      suggested: false
    }
  }
  const all: ColumnOption[] = []
  for (let n = 1; n <= MAX_BAYS; n++) {
    const width = (clearW - (n - 1) * t) / n
    if (n !== now && width < COLUMN.min) break
    if (n === now) {
      all.push(describe(current, true))
      continue
    }
    const d = evaluate({ ...i, bays: n, bayMode: 'set', scope: i.scope === 'all' || i.scope < n ? i.scope : 'all' }, p, false, true).design
    if (!d.issues.length) all.push(describe(d, false))
  }
  const good = all.filter(o => o.width <= COLUMN.max + EPS && o.width >= COLUMN.min - EPS && !o.clash)
  const pick = good.sort((a, b) => a.bays - b.bays)[0]
  if (pick && !pick.current) pick.suggested = true
  if (all.length < 2) return null
  // Keep the current count, the suggestion and their nearest neighbours: four choices at most.
  const keep = all.filter(o => o.current || o.suggested || Math.abs(o.bays - now) === 1 || (pick && Math.abs(o.bays - pick.bays) === 1))
  const options = (keep.length >= 2 ? keep : all).sort((a, b) => a.bays - b.bays).slice(0, 4)
  const reason = clash
    ? 'Paired leaves meet on a shared divider when both are open. One leaf per column avoids that.'
    : 'Each column is ' +
      fmt(round(widest)) +
      ' mm wide. Columns of ' +
      COLUMN.min +
      '–' +
      COLUMN.max +
      ' mm keep shelves stiffer under load' +
      (i.doors === 'hinged' ? ' and suit one door each.' : '.')
  return { reason, options }
}
