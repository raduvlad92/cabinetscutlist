import type { Profiles } from '../catalogue'
import type { Design, Intent, Lock } from '../model'
import { carcass, fitDividers } from './carcass'
import { createBuild, type Flags, type Repair } from './context'
import { hingedFronts, meetingLeaves } from './hinged'
import { openings } from './openings'
import type { Place } from './plan'
import { bayShelves } from './shelves'
import { slidingFronts } from './sliding'
import { sheetFit } from './stock'
import { validSettings } from './validate'
import { wallShelves } from './wall'

/** One design in the repair search: its intent, the repairs still open and the locks released to reach it. */
export type Candidate = { intent: Intent; design: Design; repairs: Repair[]; released: Lock[]; touched?: Lock[] }

/** Build wall shelves or one case from an intent, up to its boards and fittings; `place` is what is on the wall behind it. */
export function evaluateCase(input: Intent, p: Profiles, flags: Flags, place?: Place): Candidate {
  const build = createBuild(input, p, flags, place)
  const { i, d, repairs } = build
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
      if (build.place.behind.length) openings(build)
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
  return { intent: i, design: d, repairs, released: [] }
}
