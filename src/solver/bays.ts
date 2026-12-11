import { profiles, type Profiles } from '../catalogue'
import { ceilingValid, roof, type Roof } from '../ceiling'
import { caseFloor, fmt, round, type Intent } from '../model'
import { EPS, MAX_BAYS } from './shared'

/** Depth of level top a front needs: sliding tracks mount to a flat underside. */
export const levelFront = (i: Intent, p: Profiles) =>
  i.doors === 'sliding' ? p.slide.setback + (p.slide.axesFollowThickness ? Math.max(0, 2 * (i.material.thickness - 18)) : 0) : 0
/** The case under the measured ceiling: front height and the clear height inside at the front. */
export function caseCover(i: Intent, p: Profiles): { cover: Roof; H: number; clearTop: number } {
  const t = i.material.thickness
  const cover = roof(i.ceiling, round(i.depth - (i.back ? i.material.back : 0)), i.height, t, levelFront(i, p), i.depth)
  const H = cover.front
  return { cover, H, clearTop: cover.sloped ? Math.floor(cover.under(0) * 10) / 10 : H - t }
}

/** The tallest case front the measured ceiling allows, or null when the ceiling is flat. */
export function ceilingFill(i: Intent, p: Profiles = profiles): number | null {
  if (i.ceiling.slope !== 'back' || !ceilingValid(i.ceiling)) return null
  const cover = roof(i.ceiling, round(i.depth - (i.back ? i.material.back : 0)), 100000, i.material.thickness, levelFront(i, p), i.depth)
  return cover.front < 100000 ? cover.front : null
}

/** Fewest bays that keep each clear shelf span, sliding run and hinged opening inside its limits. */
export function autoBays(i: Intent, p: Profiles = profiles): { count: number; reasons: string[] } {
  const { material: m, rules: r, space } = i
  const t = m.thickness
  const clearW = i.width - 2 * t
  const clearH = caseCover(i, p).clearTop - caseFloor(i)
  const front = i.doors !== 'none' && i.scope === 'all'
  const mass = (w: number, h: number, fittings: number) => (w * h * t * m.density) / 1e9 + fittings
  const checks: { reason: (n: number) => string; ok: (bay: number, n: number) => boolean }[] = [
    {
      reason: () => 'the ' + fmt(round(clearW)) + ' mm clear width exceeds the ' + fmt(r.span) + ' mm shelf span between supports',
      ok: bay => bay <= r.span + EPS
    }
  ]
  if (front && i.doors === 'sliding' && i.slidingMount !== 'continuous') {
    const s = p.slide
    checks.push({
      reason: () =>
        'one ' + fmt(round(clearW)) + ' mm run exceeds the ' + fmt(s.maxTrack) + ' mm maximum ' + s.sku + ' track, so the run becomes adjacent pairs',
      ok: (bay, n) => n > 1 || bay <= s.maxTrack + EPS
    })
    checks.push({
      reason: () => 'a pair across one run would exceed the ' + s.maxMass + ' kg leaf limit',
      ok: (bay, n) => {
        const run = n > 1 ? bay : clearW
        return mass((run - 2 * s.end + s.overlap) / 2, clearH - s.drop, s.fittingMass) <= s.maxMass + EPS
      }
    })
  }
  if (front && i.doors === 'hinged') {
    const h = p.hinge
    const leaf = Math.min(h.maxWidth, r.doorWidth, (space.swing || Infinity) - t)
    const leaves = i.leaves === 'auto' ? 2 : i.leaves
    if (leaf > 100)
      checks.push({
        reason: () => 'hinged leaves are limited to ' + fmt(round(leaf)) + ' mm, so ' + (leaves === 2 ? 'a pair' : 'one leaf') + ' cannot cover the opening',
        ok: bay => (bay - 2 * h.side - (leaves - 1) * h.meeting) / leaves <= leaf + EPS
      })
  }
  const failed = checks.filter(c => !c.ok(clearW, 1))
  for (let n = 1; n <= MAX_BAYS; n++) {
    const bay = (clearW - (n - 1) * t) / n
    if (checks.every(c => c.ok(bay, n))) return { count: n, reasons: failed.map(c => c.reason(n)) }
  }
  return { count: 1, reasons: [] }
}
