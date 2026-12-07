import { ceilingValid } from '../ceiling'
import type { Build } from './context'

/** Whether the construction settings and measured limits can be built from; records the issue when not. */
export function validSettings({ i, m, r, t, space, issue }: Build): boolean {
  if (
    !(
      t > 0 &&
      m.back > 0 &&
      m.stockLength > 0 &&
      m.stockWidth > 0 &&
      m.density > 0 &&
      r.increment > 0 &&
      m.edge >= 0 &&
      m.kerf >= 0 &&
      m.trim >= 0 &&
      r.span > 0 &&
      r.wallSpan > 0 &&
      r.overhang >= 0 &&
      r.load >= 0 &&
      r.fit >= 0 &&
      r.itemHeight >= 0 &&
      r.hand >= 0 &&
      r.itemDepth >= 0 &&
      r.access >= 0 &&
      r.grid >= 0 &&
      r.doorWidth > 0 &&
      Object.values(space).every(v => v >= 0) &&
      ceilingValid(i.ceiling) &&
      Object.values(i.bayRules).every(rule => (rule.itemHeight ?? 0) >= 0)
    )
  ) {
    issue(
      'Build settings',
      'Values outside range',
      'Positive stock, thickness, span, density and shop increment',
      'Check construction settings and measured limits.',
      undefined,
      ''
    )
    return false
  }
  return true
}
