import type { Profiles } from '../catalogue'
import type { Intent } from '../model'
import { assembly, layout, purchases } from '../workshop'
import { type Candidate, evaluateCase } from './case'
import { evaluateRun } from './run'

export type { Candidate } from './case'

/**
 * Build one design from an intent and list what is wrong with it and how each fault could be repaired.
 * In a measured room the furniture is a run of cases fitted to the walls and whatever is on them.
 * `complete` adds the sheet layout, purchases and build steps; `clashes` works out where paired leaves
 * meet when open (needed for display, not for searching repairs).
 */
export function evaluate(input: Intent, p: Profiles, complete = false, clashes = complete): Candidate {
  const flags = { complete, clashes }
  const built = input.site && input.form === 'case' ? evaluateRun(input, p, flags) : evaluateCase(input, p, flags)
  const d = built.design
  if (complete && !d.issues.length) {
    d.sheets = layout(d.parts, built.intent.material)
    d.purchases = purchases(d.hardware, d.sheets)
    d.steps = assembly(d)
  }
  return built
}
