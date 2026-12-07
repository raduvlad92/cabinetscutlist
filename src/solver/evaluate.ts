import type { Profiles } from '../catalogue'
import type { Design, Intent, Lock } from '../model'
import { assembly, layout, purchases } from '../workshop'
import { carcass, fitDividers } from './carcass'
import { createBuild, type Repair } from './context'
import { hingedFronts, meetingLeaves } from './hinged'
import { bayShelves } from './shelves'
import { slidingFronts } from './sliding'
import { sheetFit } from './stock'
import { validSettings } from './validate'
import { wallShelves } from './wall'

/** One design in the repair search: its intent, the repairs still open and the locks released to reach it. */
export type Candidate = { intent: Intent; design: Design; repairs: Repair[]; released: Lock[]; touched?: Lock[] }

/**
 * Build one design from an intent and list what is wrong with it and how each fault could be repaired.
 * `complete` adds the sheet layout, purchases and build steps; `clashes` works out where paired leaves
 * meet when open (needed for display, not for searching repairs).
 */
export function evaluate(input: Intent, p: Profiles, complete = false, clashes = complete): Candidate {
  const build = createBuild(input, p, { complete, clashes })
  const { i, d, m, repairs } = build
  if (!validSettings(build)) return { intent: i, design: d, repairs, released: [] }

  if (i.form === 'wall') wallShelves(build)
  else {
    const frame = carcass(build)
    if (frame) {
      hingedFronts(build, frame)
      meetingLeaves(build, frame)
      slidingFronts(build, frame)
      fitDividers(build, frame)
      bayShelves(build, frame)
    }
  }
  if (d.hardware.some(h => h.sku === 'WALL-UNKNOWN')) d.provisional.push('Wall fixing points located • select anchors to suit the wall.')
  sheetFit(build)
  d.label = d.parts.length
    ? !d.parts.some(p => p.role === 'Side')
      ? 'Wall shelves'
      : d.parts.some(p => p.role === 'Door')
        ? 'Cabinet'
        : 'Open bookcase'
    : d.label
  if (complete && !d.issues.length) {
    d.sheets = layout(d.parts, m)
    d.purchases = purchases(d.hardware, d.sheets)
    d.steps = assembly(d)
  }
  return { intent: i, design: d, repairs, released: [] }
}
