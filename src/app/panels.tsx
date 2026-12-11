import { ArrowRight, Check, ChevronDown, CircleAlert, Columns3, Grid2X2, X } from 'lucide-react'
import { fmt, type Design, type Intent, type Option, type Result, type Shelf, type Style } from '../model'
import type { ColumnOption } from '../solver'

export const plural = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many)

/** What a frame conversion adds, replaces and keeps, read from the two resolved designs. */
export function conversionDiff(before: Design, after: Design) {
  const had = new Set(before.parts.map(p => p.id))
  const added = after.parts.filter(p => !had.has(p.id) && !(p.shelfId && had.has(p.shelfId)))
  const byRole = new Map<string, string[]>()
  for (const p of added) byRole.set(p.role, [...(byRole.get(p.role) ?? []), p.id])
  const names: Record<string, [string, string]> = {
    Side: ['side', 'sides'],
    Top: ['top', 'tops'],
    Base: ['base', 'bases'],
    Divider: ['divider', 'dividers'],
    Back: ['back', 'backs'],
    'Brace rail': ['rear brace rail', 'rear brace rails'],
    Door: ['door leaf', 'door leaves'],
    Shelf: ['shelf', 'shelves'],
    Plinth: ['plinth board', 'plinth boards']
  }
  const count = (d: Design, test: (sku: string) => boolean) => d.hardware.filter(h => test(h.sku)).length
  const supports = [
    [count(after, s => s === 'SHELF-ANGLE'), 'corner angles'],
    [count(after, s => s === 'PIN-5'), 'shelf pins'],
    [count(after, s => s === '71B3750'), 'hinges'],
    [count(after, s => s === '9111010'), 'sliding kits'],
    [count(after, s => s === 'ANTI-TIP'), 'wall restraints']
  ] as const
  const brackets = before.hardware.filter(h => h.sku.startsWith('10928-'))
  return {
    added: added.map(p => p.id),
    parts: [...byRole].map(([role, ids]) => ids.join(', ') + ' ' + names[role][ids.length === 1 ? 0 : 1]),
    supports: supports.filter(([n]) => n > 0).map(([n, label]) => n + ' ' + label),
    replaced: brackets.length
      ? brackets.length +
        ' wall brackets (' +
        [...new Set(brackets.map(b => b.sku))].join(', ') +
        ') and their ' +
        count(before, s => s.startsWith('WALL-')) +
        ' wall fixings'
      : ''
  }
}
export type ConversionDiff = ReturnType<typeof conversionDiff>

type ConversionProps = {
  conversion: { doors: Style; reuse: boolean }
  setConversion: (next: { doors: Style; reuse: boolean } | null) => void
  diff: ConversionDiff | null
  intent: Intent
  design: Design
  blocked: boolean
  apply: () => void
}
/** Preview of wall shelves turned into a bookcase or cabinet, with what that adds and what happens to each board. */
export function ConversionPanel({ conversion, setConversion, diff, intent, design, blocked, apply }: ConversionProps) {
  const lowest = Math.min(...intent.shelves.map(s => s.y))
  const fate = (s: Shelf) => {
    const p = design.parts.find(part => part.id === s.id)
    if (!p) return 'Check constraints'
    return (
      fmt(p.a) +
      ' × ' +
      fmt(p.b) +
      ' mm' +
      (p.existing ? ' · reused as cut' : ' · recut') +
      ' · ' +
      (s.y === lowest ? 'lowest shelf' : fmt(s.y - lowest) + ' mm above the lowest')
    )
  }
  return (
    <section className="panel conversion">
      <div className="conversion-heading">
        <div>
          <h3>{conversion.doors === 'none' ? 'Bookcase preview' : 'Cabinet preview'}</h3>
          <p>The original wall shelves are retained until you apply the frame.</p>
        </div>
        <button type="button" className="icon-button" onClick={() => setConversion(null)} aria-label="Close conversion preview">
          <X size={17} />
        </button>
      </div>
      {conversion.doors !== 'none' && (
        <div className="segmented" role="group" aria-label="Conversion fronts">
          {(['hinged', 'sliding'] as const).map(doors => (
            <button type="button" key={doors} aria-pressed={conversion.doors === doors} onClick={() => setConversion({ ...conversion, doors })}>
              {doors} fronts
            </button>
          ))}
        </div>
      )}
      <div className="conversion-choices">
        <button type="button" className="button" aria-pressed={!conversion.reuse} onClick={() => setConversion({ ...conversion, reuse: false })}>
          Keep outside width
        </button>
        <button type="button" className="button" aria-pressed={conversion.reuse} onClick={() => setConversion({ ...conversion, reuse: true })}>
          Reuse my existing boards
        </button>
      </div>
      {diff && (
        <dl className="conversion-delta">
          <div>
            <dt>Adds</dt>
            <dd>{diff.parts.join(' · ') || 'No new panels'}</dd>
          </div>
          {diff.supports.length > 0 && (
            <div>
              <dt>Supports</dt>
              <dd>{diff.supports.join(' · ')}</dd>
            </div>
          )}
          {diff.replaced && (
            <div>
              <dt>Replaces</dt>
              <dd>{diff.replaced}</dd>
            </div>
          )}
        </dl>
      )}
      <ul className="board-deltas">
        {intent.shelves.slice(0, 12).map(s => (
          <li key={s.id}>
            <strong>{s.id}</strong> {fmt(s.width)} × {fmt(s.depth)} mm <ArrowRight size={13} /> {fate(s)}
          </li>
        ))}
      </ul>
      <div className="conversion-footer">
        <button type="button" className="button" onClick={() => setConversion(null)}>
          Keep wall shelves
        </button>
        <button type="button" className="button primary" disabled={blocked} onClick={apply}>
          Apply {conversion.doors === 'none' ? 'bookcase' : 'cabinet'}
        </button>
      </div>
    </section>
  )
}

/** How the fronts divide for a column option, in words. */
function frontsText(o: ColumnOption, doors: Intent['doors']) {
  const widths = o.leafWidths.map(w => fmt(Math.round(w * 10) / 10)).join('/')
  if (doors === 'none' || !o.leaves) return 'open shelving'
  if (doors === 'sliding') return plural(o.leaves, 'sliding leaf', 'sliding leaves') + ' of ' + widths + ' mm on ' + plural(o.runs, 'track')
  const text =
    o.perColumn === 1 ? plural(o.leaves, 'door') + ' of ' + widths + ' mm, one per column' : plural(o.leaves, 'door') + ' of ' + widths + ' mm, paired'
  return o.clash ? text + ' · pairs meet on dividers' : text
}

/** Column counts a wide case could be split into, each already solved. */
export function ColumnsCard({
  columns,
  doors,
  choose
}: {
  columns: { reason: string; options: ColumnOption[] }
  doors: Intent['doors']
  choose: (bays: number) => void
}) {
  return (
    <section className="panel columns-card" aria-label="Column options">
      <div className="columns-heading">
        <span className="suggestion-icon">
          <Columns3 size={20} />
        </span>
        <div>
          <h3>Split into columns</h3>
          <p>{columns.reason}</p>
        </div>
      </div>
      <div className="column-options">
        {columns.options.map(o => (
          <button type="button" key={o.bays} className="column-option" aria-pressed={o.current} onClick={() => choose(o.bays)}>
            <span className="column-figure" aria-hidden="true">
              {Array.from({ length: o.bays }, (_, n) => (
                <i key={n} />
              ))}
            </span>
            <span className="column-text">
              <strong>
                {plural(o.bays, 'column')} · {fmt(Math.round(o.width * 10) / 10)} mm
              </strong>
              <small>
                {frontsText(o, doors)} · {plural(o.shelves, 'shelf', 'shelves')}
              </small>
            </span>
            {o.current ? <em>Current</em> : o.suggested ? <em className="suggested">Suggested</em> : null}
          </button>
        ))}
      </div>
      <p className="hint">Each column is a bay with its own divider, shelves and fronts. Undo returns to the current layout.</p>
    </section>
  )
}

/** Offer to build a frame around two or more wall shelves. */
export function FramePrompt({ convert }: { convert: (doors: Style) => void }) {
  return (
    <section className="panel suggestion">
      <span className="suggestion-icon">
        <Grid2X2 size={20} />
      </span>
      <div>
        <h3>Build around your shelves</h3>
        <p>Preview a frame with your current boards.</p>
        <div>
          <button type="button" className="button" onClick={() => convert('none')}>
            Make a bookcase <ArrowRight size={14} />
          </button>
          <button type="button" className="button" onClick={() => convert('hinged')}>
            Make a cabinet <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </section>
  )
}

type RepairProps = {
  result: Result
  option: Option | undefined
  kind: 'alternative' | 'conditional' | 'none'
  index: number
  setIndex: (n: number) => void
  canApply: boolean
  apply: () => void
}
/** What stops the requested design, and the closest designs that can be built instead. */
export function RepairPanel({ result, option, kind, index, setIndex, canApply, apply }: RepairProps) {
  const list = kind === 'alternative' ? result.options : result.conditional
  return (
    <section className="panel repair" aria-label="Design constraints">
      <div className="repair-heading">
        <span className="pane-icon">
          <CircleAlert size={17} />
        </span>
        <div>
          <h3>{kind === 'conditional' ? 'Conditional options' : "This can't be built as entered"}</h3>
          <p>
            {kind === 'alternative'
              ? 'The drawing and lists show the closest design that can be built. Use it, or change the sizes listed below.'
              : kind === 'conditional'
                ? 'The current locks exclude a buildable option. Unlock one to use it.'
                : 'Change the numbers listed below to get a cut list.'}
          </p>
        </div>
      </div>
      <ul className="issues">
        {result.requested.issues.map((issue, n) => (
          <li key={n}>
            <strong>{issue.part}</strong> · {typeof issue.actual === 'number' ? fmt(issue.actual) : issue.actual}
            {issue.unit ? ' ' + issue.unit : ''}{' '}
            <span>
              / limit {issue.limit}
              {typeof issue.limit === 'number' && issue.unit ? ' ' + issue.unit : ''}
            </span>
            <small>{issue.reason}</small>
          </li>
        ))}
      </ul>
      {list.length > 1 && (
        <div className="repair-options">
          {list.map((o, n) => (
            <button type="button" className="button" key={n} aria-pressed={n === index} onClick={() => setIndex(n)}>
              {kind === 'alternative' ? (n === 0 ? 'Closest option' : 'Alternative ' + n) : 'Release ' + o.released.join(' + ')}
            </button>
          ))}
        </div>
      )}
      {option && (
        <>
          {kind === 'conditional' && <p className="hint">Release {option.released.join(' and ')} to make these changes available.</p>}
          <table className="changes">
            <thead>
              <tr>
                <th>Change</th>
                <th>Requested</th>
                <th>Preview</th>
              </tr>
            </thead>
            <tbody>
              {option.changes.map(c => (
                <tr key={c.key}>
                  <td>{c.key}</td>
                  <td>
                    {c.from} {c.unit}
                  </td>
                  <td>
                    {c.to} {c.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {canApply && (
            <button type="button" className="button primary" onClick={apply}>
              <Check size={15} /> Use this option
            </button>
          )}
        </>
      )}
    </section>
  )
}

/** Clear opening sizes per bay, folded away by default. */
export function Openings({ design }: { design: Design }) {
  return (
    <details className="panel bay-summary">
      <summary>
        Space inside each bay <ChevronDown size={15} />
      </summary>
      <div>
        {design.bays.map(b => (
          <p key={b.id}>
            <strong>Bay {b.id + 1}</strong> · {fmt(b.width)} mm wide · {b.openings.map(o => fmt(o.height) + ' × ' + fmt(o.depth)).join(', ')} mm (height ×
            depth)
            {b.access !== undefined ? ' · ' + fmt(b.access) + ' mm accessible' : ''}
          </p>
        ))}
      </div>
    </details>
  )
}
