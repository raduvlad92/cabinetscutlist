import { useEffect, useRef, useState } from 'react'
import { cutOrder, type Cut, type CutPlan, type SheetPlan } from '../buildpack'
import { fmt, type Design } from '../model'

const sheetTitle = (plan: SheetPlan) => 'Sheet ' + (plan.index + 1) + ' · ' + plan.sheet.material + ', ' + fmt(plan.sheet.t) + ' mm'

/** The drawn width of an element in CSS pixels, 0 until it has been laid out. */
function useWidth<T extends Element>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(entries => setWidth(entries[0].contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

/** One sheet with its boards, the offcuts worth keeping and every cut numbered in the order it is made. */
export function CutDiagram({ plan }: { plan: SheetPlan }) {
  const { sheet, cuts, offcuts } = plan
  const [ref, width] = useWidth<SVGSVGElement>()
  // On a narrow screen the numbers and names are drawn larger, so they stay readable at phone width.
  const k = width ? Math.min(1.6, Math.max(1, 640 / width)) : 1
  const r = (sheet.length / 44) * k
  // Trims and rips are numbered in the margin, where they start; the other cuts on their own line.
  const badge = (c: Cut): [number, number] =>
    c.kind === 'trim'
      ? c.line[1] === c.line[3]
        ? [-r * 1.4, c.line[1] - r * 0.9]
        : [c.line[0] + r * 0.9, -r * 1.4]
      : c.kind === 'rip'
        ? [-r * 1.4, c.line[1]]
        : c.kind === 'cross'
          ? // Low on the line, clear of the next board's name and size.
            [c.line[0], Math.max((c.line[1] + c.line[3]) / 2, Math.max(c.line[1], c.line[3]) - r * 1.25)]
          : [(c.line[0] + c.line[2]) / 2, c.line[1]]
  return (
    <svg
      ref={ref}
      className="cut-diagram"
      viewBox={[-r * 2.8, -r * 2.8, sheet.length + r * 4, sheet.width + r * 4].join(' ')}
      role="img"
      aria-label={sheetTitle(plan) + ': ' + cuts.length + ' numbered cuts'}
    >
      <rect className="stock" width={sheet.length} height={sheet.width} />
      {offcuts.map((o, n) => {
        const text = 'offcut ' + o.length + ' × ' + o.width
        const size = Math.min(60 * k, o.width * 0.3)
        return (
          <g className="offcut" key={n}>
            <rect x={o.x} y={o.y} width={o.length} height={o.width} />
            {o.width > 90 && o.length > text.length * size * 0.5 + 40 && (
              <text x={o.x + o.length / 2} y={o.y + o.width / 2} textAnchor="middle" dominantBaseline="central" fontSize={size}>
                {text}
              </text>
            )}
          </g>
        )
      })}
      {sheet.placements.map(p => {
        const size = Math.min(84 * k, p.b * 0.42, (p.a / (p.id.length + 1)) * 1.5)
        const dims = fmt(p.a) + ' × ' + fmt(p.b)
        const small = Math.min(52 * k, size * 0.66)
        const base = p.y + 12 + size * 0.8
        // The size sits beside the name where the board is long enough, else under it, else it is left to the steps.
        const beside = p.x + 14 + p.id.length * size * 0.56 + size * 0.35
        const fitsBeside = beside + dims.length * small * 0.5 + 10 <= p.x + p.a
        // A crosscut number sits low on this board's left edge: text under the name must end above it.
        const left = cuts.find(
          c =>
            c.kind === 'cross' && Math.abs(c.line[0] - p.x) < 12 && Math.min(c.line[1], c.line[3]) <= p.y + 1 && Math.max(c.line[1], c.line[3]) >= p.y + p.b - 1
        )
        const floor = left ? badge(left)[1] - r : p.y + p.b
        const under = base + small * 1.3
        const fitsUnder = under + small * 0.3 <= floor && dims.length * small * 0.5 + 28 <= p.a
        return (
          <g className="piece" key={p.id}>
            <rect x={p.x} y={p.y} width={p.a} height={p.b} />
            <text x={p.x + 14} y={base} fontSize={size}>
              {p.id}
            </text>
            {(fitsBeside || fitsUnder) && (
              <text className="size" x={fitsBeside ? beside : p.x + 14} y={fitsBeside ? base : under} fontSize={small}>
                {dims}
              </text>
            )}
          </g>
        )
      })}
      {cuts.map(c => (
        <line key={c.n} className={'cut ' + c.kind} x1={c.line[0]} y1={c.line[1]} x2={c.line[2]} y2={c.line[3]} />
      ))}
      {cuts.map(c => {
        const [x, y] = badge(c)
        return (
          <g className={'cut-number ' + c.kind} key={c.n}>
            <circle cx={x} cy={y} r={r} />
            <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={r * 1.2}>
              {c.n}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

const list = (items: string[]) => (items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1])
const times = (n: number) => (n < 2 ? '' : n === 2 ? ' twice,' : ' ' + n + ' times,')

/** Strips that share a width are named together: "A and B at 394 mm each, C at 379 mm". */
const ripText = (rips: Cut[]) => {
  const groups: { set: number; strips: string[] }[] = []
  for (const c of rips) {
    const group = groups.find(g => g.set === c.set)
    if (group) group.strips.push(c.strip)
    else groups.push({ set: c.set, strips: [c.strip] })
  }
  return groups.map(g => list(g.strips) + ' at ' + fmt(g.set) + ' mm' + (g.strips.length > 1 ? ' each' : '')).join(', ')
}

/** The cuts along one strip, with a run of equal crosscuts said once: "crosscut at 764 mm three times, for …". */
const stripText = (cuts: Cut[]) => {
  const runs: { kind: Cut['kind']; set: number; makes: string[]; count: number }[] = []
  for (const c of cuts) {
    const last = runs[runs.length - 1]
    if (last && last.kind === c.kind && last.set === c.set) {
      last.makes.push(...c.makes)
      last.count++
    } else runs.push({ kind: c.kind, set: c.set, makes: [...c.makes], count: 1 })
  }
  return runs
    .map(
      run =>
        (run.kind === 'cross' ? 'crosscut at ' + fmt(run.set) + ' mm' + times(run.count) : 'rip to ' + fmt(run.set) + ' mm wide') + ' for ' + list(run.makes)
    )
    .join('; ')
}

const Numbers = ({ cuts }: { cuts: Cut[] }) => (
  <span className="cut-numbers">
    {cuts.map(c => (
      <b key={c.n}>{c.n}</b>
    ))}
  </span>
)

/** The cuts of one sheet in words, in the order of the numbers on its diagram. */
export function CutSteps({ plan }: { plan: SheetPlan }) {
  const trims = plan.cuts.filter(c => c.kind === 'trim')
  const rips = plan.cuts.filter(c => c.kind === 'rip')
  return (
    <ol className="cut-steps">
      {trims.length > 0 && (
        <li>
          <Numbers cuts={trims} />
          <span>
            Square the sheet: trim {fmt(trims[0].set)} mm off one long edge, then off one end at a right angle to it. Measure every cut from these two edges.
          </span>
        </li>
      )}
      {rips.length > 0 && (
        <li>
          <Numbers cuts={rips} />
          <span>Rip the strips along the length: {ripText(rips)}.</span>
        </li>
      )}
      {plan.strips.map(strip => {
        const cuts = plan.cuts.filter(c => c.strip === strip.name && (c.kind === 'cross' || c.kind === 'width'))
        return (
          cuts.length > 0 && (
            <li key={strip.name}>
              <Numbers cuts={cuts} />
              <span>
                Strip {strip.name}: {stripText(cuts)}.
              </span>
            </li>
          )
        )
      })}
    </ol>
  )
}

/** Every sheet's diagram, with the cuts in words for whoever holds the saw. */
export function CutSheets({ plan, steps }: { plan: CutPlan; steps: boolean }) {
  return (
    <div className="cut-sheets">
      {plan.sheets.map(sheet => (
        <figure key={sheet.index}>
          <figcaption>
            <strong>{sheetTitle(sheet)}</strong>
            <span>
              {sheet.cuts.length} cuts · {Math.round(sheet.used * 100)}% used
            </span>
          </figcaption>
          <CutDiagram plan={sheet} />
          {steps && <CutSteps plan={sheet} />}
        </figure>
      ))}
    </div>
  )
}

/** A small front view of the furniture with one board picked out, so a label says where its board goes. */
export function PartThumb({ design: d, id }: { design: Design; id: string }) {
  const target = d.parts.find(p => p.id === id)
  if (!target) return null
  const shown = d.parts.filter(p => p.id !== id && p.role !== 'Back' && (p.role !== 'Door' || target.role === 'Door'))
  const x0 = Math.min(...d.parts.map(p => p.box.x))
  const x1 = Math.max(...d.parts.map(p => p.box.x + p.box.w))
  const y0 = Math.min(...d.parts.map(p => p.box.y))
  const y1 = Math.max(...d.parts.map(p => p.box.y + p.box.h))
  const [w, h] = [x1 - x0, y1 - y0]
  // A single wall board is a sliver: give it room so it reads as a board.
  const tall = Math.max(h, w * 0.3)
  const line = Math.max(w, tall) / 90
  const rect = (p: (typeof d.parts)[number], className: string) => (
    <rect
      key={p.id}
      className={className}
      x={p.box.x - x0}
      y={y1 - p.box.y - p.box.h + (tall - h) / 2}
      width={p.box.w}
      height={Math.max(p.box.h, line * 2)}
      strokeWidth={line}
    />
  )
  return (
    <svg className="part-thumb" viewBox={[-line * 2, -line * 2, w + line * 4, tall + line * 4].join(' ')} aria-hidden="true">
      {target.role === 'Back' && rect(target, 'on')}
      {shown.map(p => rect(p, ''))}
      {target.role !== 'Back' && rect(target, 'on')}
    </svg>
  )
}

/** One label per board: its ID, name and finished size, where it sits and where it comes from. */
export function Labels({ design: d, plan, name }: { design: Design; plan: CutPlan; name: string }) {
  const from = new Map<string, string>()
  for (const sheet of plan.sheets)
    for (const strip of sheet.strips) for (const id of strip.ids) from.set(id, 'Sheet ' + (sheet.index + 1) + ', strip ' + strip.name)
  return (
    <div className="labels">
      {d.parts.map(p => (
        <div className="label" key={p.id}>
          <PartThumb design={d} id={p.id} />
          <div>
            <strong>{p.id}</strong>
            <span>{p.label}</span>
            <b>
              {fmt(p.a)} × {fmt(p.b)} × {fmt(p.t)} mm
            </b>
            <small>
              {p.existing ? 'Reused board' : from.get(p.id)}
              {p.bay !== null && d.bays.length > 1 ? ' · bay ' + (p.bay + 1) : ''}
            </small>
            <small>{name}</small>
          </div>
        </div>
      ))}
    </div>
  )
}

/** The labels on A4, to cut apart and tape to each board as it comes off the saw. */
export function PrintLabels({ design, plan, name }: { design: Design; plan: CutPlan; name: string }) {
  return (
    <article className="print-plan print-labels" aria-label="Part labels printout">
      <header>
        <p>Boardform part labels</p>
        <h1>{name}</h1>
        <p>Cut the labels apart and tape one to each board as it comes off the saw. The dark board in each drawing is the one the label belongs to.</p>
      </header>
      <Labels design={design} plan={plan} name={name} />
    </article>
  )
}

/** The cutting order and numbered sheets on A4, for the store's counter or the bench. */
export function PrintCutting({ design, plan, name }: { design: Design; plan: CutPlan; name: string }) {
  const m = design.intent.material
  return (
    <article className="print-plan print-cutting" aria-label="Cutting sheet printout">
      <header>
        <p>Boardform cutting sheet</p>
        <h1>{name}</h1>
        <p>
          {plan.cuts} straight cuts on {plan.sheets.length} {plan.sheets.length === 1 ? 'sheet' : 'sheets'}. Sizes are saw sizes in mm, length × width
          {m.grain ? ', with the grain along the first figure' : ''}. The layout allows {fmt(m.kerf)} mm for each saw cut.
        </p>
        {plan.angled.length > 0 && <p>Cut square only: the angled edges on {plan.angled.join(', ')} are cut at home.</p>}
      </header>
      <section>
        <h2>Boards to cut</h2>
        <table>
          <thead>
            <tr>
              <th>Stock</th>
              <th>Qty</th>
              <th>Length × width (mm)</th>
              <th>Boards</th>
              <th>Done</th>
            </tr>
          </thead>
          <tbody>
            {cutOrder(design).flatMap(group =>
              group.lines.map((line, n) => (
                <tr key={group.material + group.t + n}>
                  <td>
                    {group.material}, {fmt(group.t)} mm
                  </td>
                  <td>{line.qty}</td>
                  <td>
                    {fmt(line.a)} × {fmt(line.b)}
                  </td>
                  <td>{line.ids.join(', ')}</td>
                  <td />
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
      <section>
        <h2>Cuts in order</h2>
        <CutSheets plan={plan} steps />
      </section>
    </article>
  )
}
