import { fmt } from '../model'
import type { Build } from './context'
import { MAX_BAYS } from './shared'

/** Check every new part's saw blank against the trimmed sheet, with repairs that make the part fit. */
export function sheetFit({ i, d, m, W, H, D, issue, suggest, down }: Build): void {
  const stockL = m.stockLength - 2 * m.trim
  const stockW = m.stockWidth - 2 * m.trim
  for (const part of d.parts.filter(part => !part.existing)) {
    const fits =
      part.blankA > 0 &&
      part.blankB > 0 &&
      ((part.blankA <= stockL && part.blankB <= stockW) || (part.grain === 'Either' && part.blankA <= stockW && part.blankB <= stockL))
    if (fits) continue
    issue(
      part.id,
      fmt(part.blankA) + ' × ' + fmt(part.blankB),
      fmt(stockL) + ' × ' + fmt(stockW),
      'Saw blank does not fit trimmed sheet with the selected grain.',
      undefined,
      'mm'
    )
    if (i.form === 'wall' && part.shelfId) {
      const caps = { width: stockL, depth: stockW + m.edge }
      for (const key of ['width', 'depth'] as const)
        if (part.box[key === 'width' ? 'w' : 'd'] > caps[key]) {
          suggest({ shelves: i.shelves.map(s => (s.id === part.shelfId ? { ...s, [key]: down(caps[key]) } : s)) }, key)
        }
    } else if (i.form === 'case') {
      if (['Side', 'Back', 'Divider', 'Door'].includes(part.role) && part.blankA > stockL) suggest({ height: down(H - (part.blankA - stockL)) }, 'height')
      if (['Top', 'Base', 'Back'].includes(part.role) && (part.role === 'Back' ? part.blankB > stockW : part.blankA > stockL))
        suggest({ width: down(W - (part.role === 'Back' ? part.blankB - stockW : part.blankA - stockL)) }, 'width')
      if (['Shelf', 'Top', 'Base', 'Side', 'Divider'].includes(part.role) && part.blankB > stockW) suggest({ depth: down(D - (part.blankB - stockW)) }, 'depth')
      if (['Shelf', 'Door', 'Brace rail', 'Back'].includes(part.role) && d.bayCount < MAX_BAYS) suggest({ bays: d.bayCount + 1 }, 'bays')
    }
  }
}
