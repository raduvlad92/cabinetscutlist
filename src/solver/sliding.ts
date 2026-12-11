import { fmt, round } from '../model'
import type { Frame } from './carcass'
import type { Build } from './context'
import { box, EPS, overlap } from './shared'

/** Sliding leaves in pairs, on one track run across the case or one run per bay, with their kits. */
export function slidingFronts(build: Build, { bays, frontBays }: Frame): void {
  const { i, p, d, m, r, t, W, H, lift, floor, clearW, clearH, panelMass, issue, suggest, add, hw, down, up } = build
  const slide = p.slide
  const trackAxis = slide.axisOffset + (slide.axesFollowThickness ? t : 0)
  const lanePitch = slide.lanePitch + (slide.axesFollowThickness ? t : 0)
  if (i.doors === 'sliding' && frontBays.length) {
    const continuous = i.scope === 'all' && i.slidingMount !== 'partitioned' && (clearW <= slide.maxTrack || i.slidingMount === 'continuous')
    const runs = continuous ? [{ x: t, width: clearW, bays: frontBays }] : frontBays.map(b => ({ x: b.x, width: b.width, bays: [b] }))
    if (runs.length > 1)
      d.notes.push(
        runs.length + ' separate track runs use ' + runs.length * 2 + ' leaves and ' + runs.length + ' SlideLine kits, with the partitions as mounting faces.'
      )
    else if (frontBays.length > 1)
      d.notes.push(
        'One continuous track runs across ' +
          frontBays.length +
          ' bays; the divider' +
          (frontBays.length > 2 ? 's are' : ' is') +
          ' set back behind both lanes and does not split the doors.'
      )
    if (t < slide.minT || t > slide.maxT)
      issue('Sliding front', t, slide.minT + '–' + slide.maxT, 'Front thickness does not fit the supported lane layout.', 'doors')
    for (const [j, run] of runs.entries()) {
      const number = j + 1
      const id = 'SL' + number
      const leafW = round((run.width - 2 * slide.end + slide.overlap) / 2)
      const leafH = round(clearH - slide.drop)
      const length = round(run.width)
      const travel = round(Math.max(0, run.width - 2 * slide.end - leafW - slide.stop))
      const leftGap = [run.x + slide.end, run.x + slide.end + travel]
      const rightGap = [run.x + run.width - slide.end - travel, run.x + run.width - slide.end]
      const mass = panelMass(leafW, leafH) + slide.fittingMass
      if (length > slide.maxTrack) {
        issue('Track ' + number, length, slide.maxTrack, 'A profile cannot span this opening. Use pairs separated by a mounting partition.', 'width')
        if (i.slidingMount !== 'continuous') suggest({ bays: Math.max(bays + 1, Math.ceil((W - t) / (slide.maxTrack + t))) }, 'bays')
        else suggest({ slidingMount: 'partitioned', bays: Math.max(bays, Math.ceil((W - t) / (slide.maxTrack + t))) }, 'bays')
        suggest({ width: down(continuous ? slide.maxTrack + 2 * t : bays * (slide.maxTrack + t) + t) }, 'width')
      }
      if (leafH < 160 || leafW < slide.minLeafWidth || mass > slide.maxMass || travel < 60) {
        issue(
          'Track ' + number + ' leaves',
          fmt(leafW) + ' × ' + fmt(leafH) + ' / ' + fmt(mass) + ' kg',
          '≥ ' + slide.minLeafWidth + ' × 160 / ≤ ' + slide.maxMass + ' kg',
          'Leaf fittings, travel or mass exceed the supported layout.',
          'doors',
          ''
        )
        if (mass > slide.maxMass) {
          const maxH = ((slide.maxMass - slide.fittingMass) * 1e9) / (Math.max(1, leafW) * t * m.density)
          suggest({ height: down(lift + maxH + 2 * t + slide.drop) }, 'height')
          if (i.scope === 'all') suggest({ bays: Math.max(2, bays + 1), slidingMount: 'partitioned' }, 'bays')
        }
        if (leafH < 160) suggest({ height: up(lift + 160 + slide.drop + 2 * t) }, 'height')
        if (leafW < slide.minLeafWidth || travel < 60) {
          const required = Math.max(2 * slide.minLeafWidth + 2 * slide.end - slide.overlap, 120 + 2 * slide.end + slide.overlap + 2 * slide.stop)
          suggest({ width: up(continuous ? required + 2 * t : bays * (required + t) + t) }, 'width')
        }
      }
      for (const bay of run.bays) {
        const left = overlap(bay.x, bay.x + bay.width, leftGap[0], leftGap[1])
        const right = overlap(bay.x, bay.x + bay.width, rightGap[0], rightGap[1])
        bay.access = round(Math.max(left, right))
        bay.opening = run.width
        if (bay.access + EPS >= Math.max(60, r.access)) continue
        issue(
          'Bay ' + (bay.id + 1) + ' sliding access',
          bay.access,
          Math.max(60, r.access),
          'Parked leaves obstruct the bay. Separate tracks can expose the opening.',
          'doors'
        )
        if (continuous && bays > 1) suggest({ slidingMount: 'partitioned' }, 'doors')
        const target = 2 * Math.max(60, r.access) + 2 * slide.end + slide.overlap + 2 * slide.stop
        suggest({ width: up(continuous ? target + 2 * t : bays * (target + t) + t) }, 'width')
      }
      if (leafW <= 0 || leafH <= 0) continue
      const ids = [id + '-1', id + '-2']
      d.runs.push({ id: number, x: run.x, width: run.width, length, access: travel, openLeft: round(travel), openRight: round(-travel), ids })
      ids.forEach((leaf, n) => {
        const x = round(run.x + (n ? run.width - slide.end - leafW : slide.end))
        const y = floor + slide.drop / 2
        add(leaf, 'Door', 'Sliding leaf ' + (n + 1), box(x, y, n * lanePitch, leafW, leafH, t), leafH, leafW, {
          bay: run.bays.length === 1 ? run.bays[0].id : null,
          drilling:
            'Inside face: screw runner and guide fittings using Hettich SlideLine 12 template, fitting axes ' +
            fmt(slide.fittingInset) +
            ' mm from both ends. Recess pull flush, clear of the overlap.'
        })
        d.doors.push({ id: leaf, run: number, lane: n, mass: round(mass), openX: round(x + (n ? -travel : travel)), travel, angle: 0, pivot: x })
        hw(leaf + '-PULL', 'RECESSED-PULL', [leaf])
      })
      hw(id + '-KIT', slide.sku, ids)
      const profileScrews = 4 * (1 + Math.ceil(Math.max(1, length - 40) / 250))
      for (const item of slide.supplied) {
        const required = item.sku === 'SL-PROFILE-SCREW' ? profileScrews : item.count
        for (let n = 1; n <= required; n++) {
          const axis = trackAxis + ((n - 1) % 2) * lanePitch
          const note =
            item.sku === 'SL-PROFILE'
              ? 'Cut to ' + fmt(length) + ' mm. ' + (n < 3 ? 'Lower' : 'Upper') + ' profile, axis ' + fmt(axis) + ' mm from front.'
              : undefined
          const geometry = item.sku === 'SL-PROFILE' ? box(run.x, n < 3 ? floor : H - t - 6, axis - 8, length, 6, 16) : undefined
          hw(id + '-' + item.sku + '-' + n, item.sku, ids, { suppliedBy: n <= item.count ? id + '-KIT' : undefined, note, box: geometry })
        }
      }
      for (const part of d.parts.filter(part => part.id === 'F-B' || part.id === 'F-T')) {
        part.drilling +=
          ' Track ' +
          number +
          ': ' +
          (part.id === 'F-B' ? 'upper base' : 'underside of top') +
          ' face. Axes ' +
          fmt(trackAxis) +
          ' and ' +
          fmt(trackAxis + lanePitch) +
          ' mm from front, transfer fixing holes from the profiles.'
      }
    }
    if (i.slidingMount === 'auto' && !continuous && bays === 1 && i.scope === 'all' && clearW > slide.maxTrack) {
      suggest({ bays: Math.ceil((W - t) / (slide.maxTrack + t)) }, 'bays')
    }
  }
}
