import { ArrowDownToLine, Box, ClipboardCheck, ClipboardList, Hammer, Layers, Package, Printer, Ruler, Wrench } from 'lucide-react'
import { useMemo, useState } from 'react'
import { SupplyPicture } from './art/supplies'
import { cutPlan, glossary, toolList, type Pack, type Tool, type Word } from './buildpack'
import { Drawing } from './Drawing'
import { fmt, type Design } from './model'
import { ShoppingList } from './pack/Shopping'
import { HelperNote, StepActions, StepChecks, StepDrawing, StepNeeds } from './pack/StepGuide'
import { cutCSV, fileSlug, saveDownload, shopCSV } from './project'
import { stepActions } from './stepGuide'
import { buyText, supplyInfo } from './supplyInfo'
import { groupParts } from './workshop'

export type OutputTab = 'cuts' | 'shopping' | 'steps'
type Props = {
  design: Design
  status: string
  current: boolean
  enabled: boolean
  selected: string
  select: (id: string) => void
  name: string
  tab: OutputTab
  setTab: (tab: OutputTab) => void
  unit: 'mm' | 'cm'
  print: () => void
  /** Opens the build pack; absent while the design cannot be built. */
  openPack?: () => void
  /** Opens the step-by-step build mode; absent while the design cannot be built. */
  openBuild?: () => void
  /** The build pack, for the tools and words the build steps show; worked out here when absent. */
  pack?: Pack | null
}
/** The tools and trade words of a design, from its build pack or, without one, as if the boards are cut at home. */
export function useStepHelp(d: Design, pack?: Pack | null): { tools: Tool[]; words: Word[] } {
  return useMemo(() => {
    if (pack) return { tools: pack.tools, words: pack.words }
    if (d.issues.length) return { tools: [], words: [] }
    const plan = cutPlan(d)
    return { tools: toolList(d, 'self', plan), words: glossary(d, 'self', plan) }
  }, [d, pack])
}
export function Outputs({ design: d, status, current, enabled, selected, select, name, tab, setTab, unit, print, openPack, openBuild, pack }: Props) {
  const cutGroups = groupParts(d.parts)
  const newCuts = d.parts.filter(p => !p.existing).length
  const fittings = d.purchases.filter(p => !p.sku.startsWith('STOCK-') && p.sku !== 'WALL-UNKNOWN' && (p.packs > 0 || p.supplied > 0)).length
  const wall = d.intent.form === 'wall'
  const brackets = d.hardware.filter(h => h.sku.startsWith('10928-')).length
  const show = (n: number) => fmt(unit === 'cm' ? n / 10 : n)
  const [expanded, setExpanded] = useState<string | null>(null)
  const hasLists = d.issues.length === 0
  const help = useStepHelp(d, pack)
  const csv = () =>
    saveDownload(
      fileSlug(name) + (tab === 'cuts' ? '-cuts.csv' : '-shopping.csv'),
      tab === 'cuts' ? cutCSV(d, status) : shopCSV(d, status),
      'text/csv;charset=utf-8'
    )
  return (
    <aside className="outputs" aria-label="Workshop lists" id="workshop">
      <section className="panel output-panel">
        <div className="pane-heading">
          <span className="pane-icon">
            <ClipboardList size={18} />
          </span>
          <div>
            <h2>Workshop</h2>
            <p>Parts, purchases and assembly</p>
          </div>
        </div>
        <div className="output-tabs" role="group" aria-label="Lists">
          <button aria-pressed={tab === 'cuts'} onClick={() => setTab('cuts')}>
            Cut list
          </button>
          <button aria-pressed={tab === 'shopping'} onClick={() => setTab('shopping')}>
            Shopping
          </button>
          <button aria-pressed={tab === 'steps'} onClick={() => setTab('steps')}>
            Build steps
          </button>
        </div>
        <div className="output-content">
          {!current && <span className="output-status">{status}</span>}
          {!hasLists && <p className="empty-copy">Resolve the highlighted constraints to create workshop lists.</p>}
          {hasLists && tab === 'cuts' && (
            <>
              <div className="table-heading">
                <span>
                  Part <b>({d.parts.length})</b>
                </span>
                <span>Qty</span>
                <span>Finished ({unit})</span>
              </div>
              {cutGroups.map(({ part: p, ids, bays, label }) => {
                const active = ids.includes(selected)
                const open = expanded === p.id
                return (
                  <div className={'cut-item' + (active ? ' active' : '')} key={p.id}>
                    <button
                      className="cut-row"
                      aria-pressed={active}
                      aria-expanded={open}
                      onClick={() => {
                        select(active ? selected : p.id)
                        setExpanded(open ? null : p.id)
                      }}
                    >
                      <span>
                        <strong>{label}</strong>
                        <small>{ids.join(', ')}</small>
                        {!!p.cutouts?.length && (
                          <small className="cut-openings">
                            {p.cutouts.length} {p.cutouts.length === 1 ? 'cut-out' : 'cut-outs'} to saw
                          </small>
                        )}
                      </span>
                      <span className="qty">{ids.length}</span>
                      <span className="cut-dims">
                        {show(p.a)} × {show(p.b)}
                        <small>{p.existing ? 'Reuse' : show(p.t) + ' ' + unit + ' thick'}</small>
                      </span>
                    </button>
                    {open && (
                      <div className="row-detail">
                        <p>
                          {p.material}
                          {bays.length ? ' · Bay ' + bays.map(n => n + 1).join(', ') : ''}
                        </p>
                        {ids.length > 1 && (
                          <div className="instance-buttons">
                            {ids.map(id => (
                              <button key={id} aria-pressed={id === selected} onClick={() => select(id)}>
                                {id}
                              </button>
                            ))}
                          </div>
                        )}
                        <p>
                          {p.grain === 'Either' ? 'Rotation allowed' : 'Grain ' + p.grain.toLowerCase()} · {p.edges}
                        </p>
                        {(p.blankA !== p.a || p.blankB !== p.b) && (
                          <p>
                            Saw blank {show(p.blankA)} × {show(p.blankB)} {unit}
                          </p>
                        )}
                        {p.cut && <p className="cut-shape">{p.cut}</p>}
                        <p>{p.drilling}</p>
                      </div>
                    )}
                  </div>
                )
              })}
              <div className="table-total">
                <span>Boards to cut</span>
                <strong>{newCuts}</strong>
              </div>
              <p className="hint codes">Codes like F-L and S01 name each board. The drawings, the cutting order and the labels use the same ones.</p>
            </>
          )}
          {hasLists && tab === 'shopping' && (
            <>
              <ShoppingList design={d} />
              {d.runs.map(run => (
                <p className="hint track-cut" key={run.id}>
                  Run {run.id} · cut four profiles to {fmt(run.length)} mm.
                </p>
              ))}
              <details className="disclosure sheet-disclosure">
                <summary>
                  Check sheet layout <Layers size={15} />
                </summary>
                <SheetLayouts design={d} />
              </details>
            </>
          )}
          {hasLists && tab === 'steps' && (
            <div className="steps-list">
              {openBuild && (
                <button type="button" className="button steps-build" onClick={openBuild}>
                  <Hammer size={15} /> Build it step by step
                </button>
              )}
              {d.steps.map((step, n) => (
                <BuildStep key={step.title} design={d} index={n} select={select} help={help} />
              ))}
            </div>
          )}
        </div>
        <div className="output-footer">
          {tab === 'steps' ? (
            <button className="button" disabled={!enabled} onClick={print}>
              <Printer size={15} /> Print workshop plan
            </button>
          ) : (
            <button className="button" disabled={!enabled} onClick={csv}>
              <ArrowDownToLine size={15} /> Download {tab === 'cuts' ? 'cut' : 'shopping'} CSV
            </button>
          )}
        </div>
      </section>
      <section className="panel bill-panel">
        <h3>Materials at a glance</h3>
        {hasLists && (
          <>
            <div>
              <span className="summary-icon wood-icon">
                <Layers size={16} />
              </span>
              <span>
                <strong>Sheets to buy</strong>
                <small>{sheetSummary(d)}</small>
              </span>
              <b>{d.sheets.length}</b>
            </div>
            <div>
              <span className="summary-icon wood-icon">
                <Ruler size={16} />
              </span>
              <span>
                <strong>Boards to cut</strong>
                <small>{d.parts.length > newCuts ? d.parts.length - newCuts + ' reused as they are' : 'Finished sizes in the cut list'}</small>
              </span>
              <b>{newCuts}</b>
            </div>
            <div>
              <span className="summary-icon">
                <Wrench size={16} />
              </span>
              <span>
                <strong>{wall ? 'Wall brackets' : 'Fittings'}</strong>
                <small>{wall ? 'Element System Ina, with screws' : fittings + ' items: hinges, screws, pins and more'}</small>
              </span>
              <b>{wall ? brackets : fittings}</b>
            </div>
          </>
        )}
        {!hasLists && <p className="empty-copy">Materials appear for a feasible design.</p>}
        <button className="text-button" onClick={() => setTab(tab === 'shopping' ? 'cuts' : 'shopping')}>
          <Package size={15} />
          {tab === 'shopping' ? 'View cut list' : 'View shopping list'} <span aria-hidden>→</span>
        </button>
        {openPack && (
          <button className="text-button" onClick={openPack}>
            <ClipboardCheck size={15} />
            Build pack: time, tools, cutting order <span aria-hidden>→</span>
          </button>
        )}
      </section>
    </aside>
  )
}

/** The sheets to buy by material, and how little of a single sheet a small project uses. */
function sheetSummary(d: Design) {
  const groups = new Map<string, number>()
  // Carcass stock first, then thinner backs.
  for (const s of [...d.sheets].sort((a, b) => b.t - a.t)) groups.set(s.material + ' ' + s.t + ' mm', (groups.get(s.material + ' ' + s.t + ' mm') ?? 0) + 1)
  const sheet = d.sheets[0]
  if (d.sheets.length === 1 && sheet) {
    const used = sheet.placements.reduce((sum, p) => sum + p.a * p.b, 0) / (sheet.length * sheet.width)
    if (used < 0.5) return [...groups.keys()][0] + ' · uses ' + Math.max(1, Math.round(used * 100)) + '%, an offcut will do'
  }
  return [...groups].map(([name, n]) => n + ' × ' + name).join(', ') + ' · ' + (sheet ? sheet.length + ' × ' + sheet.width : '')
}

/** One build step: who to fetch, what to have to hand, the exploded drawing, short actions and the checks. Drawn only while open. */
function BuildStep({
  design: d,
  index: n,
  select,
  help
}: {
  design: Design
  index: number
  select: (id: string) => void
  help: { tools: Tool[]; words: Word[] }
}) {
  const step = d.steps[n]
  const [open, setOpen] = useState(n === 0)
  return (
    <details className="step" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>
        <span>{n + 1}</span>
        {step.title}
      </summary>
      {open && (
        <div className="step-body">
          <HelperNote design={d} index={n} />
          {step.visible.length || step.hardware.length ? (
            <figure className="step-figure">
              <StepDrawing design={d} index={n} />
            </figure>
          ) : (
            <SheetLayouts design={d} />
          )}
          <StepNeeds design={d} index={n} tools={help.tools} select={select} />
          <StepActions text={step.text} words={help.words} />
          <StepChecks design={d} index={n} />
        </div>
      )}
    </details>
  )
}

function SheetLayouts({ design: d }: { design: Design }) {
  return (
    <div className="layouts">
      {d.sheets.map((s, n) => (
        <figure key={n}>
          <svg viewBox={'0 0 ' + s.length + ' ' + s.width} role="img" aria-label={'Sheet ' + (n + 1) + ' feasible cut layout'}>
            <rect width={s.length} height={s.width} fill="#eef0ea" stroke="#b9c1b8" strokeWidth="8" />
            {s.placements.map(p => (
              <g key={p.id}>
                <rect x={p.x} y={p.y} width={p.a} height={p.b} fill="#d6b48b" stroke="#946b47" strokeWidth="3" />
                <text x={p.x + 12} y={p.y + Math.min(55, p.b * 0.77)} fontSize={Math.min(45, p.b * 0.5, p.a / (p.id.length + 1))}>
                  {p.id}
                  {p.rotated ? ' ↻' : ''}
                </text>
              </g>
            ))}
          </svg>
          <figcaption>
            Sheet {n + 1} · {s.material} · {s.t} mm · {s.length} × {s.width} mm
          </figcaption>
        </figure>
      ))}
    </div>
  )
}
export function PrintPlan({ design: d, name, room, status }: { design: Design; name: string; room: string; status: string }) {
  const help = useStepHelp(d)
  return (
    <article className="print-plan" aria-label="Workshop printout">
      <header>
        <p>Boardform workshop plan</p>
        <h1>{name}</h1>
        <p>
          {d.label} · {status}
          {room ? ' · ' + room : ''}
        </p>
        {d.provisional.map(p => (
          <p key={p}>{p}</p>
        ))}
      </header>
      <section>
        <h2>
          <Ruler size={16} /> Dimensioned views
        </h2>
        <div className="print-views">
          <Drawing design={d} view="front" fronts={d.doors.length ? 'hidden' : 'closed'} />
          <Drawing design={d} view="side" />
          <Drawing design={d} view="plan" fronts="open" />
          <Drawing design={d} view="assembly" fronts={d.doors.length ? 'open' : 'closed'} />
        </div>
        {d.notes.length > 0 && (
          <ul className="print-notes">
            {d.notes.map(n => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2>
          <Layers size={16} /> Cut list
        </h2>
        <table>
          <thead>
            <tr>
              <th>IDs / Bay</th>
              <th>Part / Stock</th>
              <th>Qty</th>
              <th>Finished / Blank (mm)</th>
              <th>Finish and machining</th>
            </tr>
          </thead>
          <tbody>
            {groupParts(d.parts).map(({ part: p, ids, bays, label }) => (
              <tr key={p.id}>
                <td>
                  {ids.join(', ')}
                  <br />
                  {bays.map(b => 'Bay ' + (b + 1)).join(', ')}
                </td>
                <td>
                  {label}
                  <br />
                  {p.material}
                </td>
                <td>{ids.length}</td>
                <td>
                  {p.a} × {p.b} × {p.t}
                  <br />
                  {p.existing ? 'Reuse' : p.blankA + ' × ' + p.blankB}
                </td>
                <td>
                  {p.grain}; {p.edges}. {p.drilling}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h2>
          <Box size={16} /> Shopping list
        </h2>
        <table className="print-shopping">
          <thead>
            <tr>
              <th />
              <th>What to buy</th>
              <th>Buy</th>
              <th>Shop name</th>
            </tr>
          </thead>
          <tbody>
            {d.purchases.map(p => {
              const info = supplyInfo(p.sku, p)
              const { buy, use } = buyText(p)
              return (
                <tr key={p.sku}>
                  <td className="print-pic">
                    <SupplyPicture sku={p.sku} name={p.name} size={30} />
                  </td>
                  <td>
                    <b>{info.name}</b>
                    <br />
                    {info.what}
                  </td>
                  <td>
                    {buy}
                    {use ? ' · ' + use : ''}
                  </td>
                  <td>
                    {p.name}
                    <br />
                    {p.sku}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {d.runs.map(run => (
          <p key={run.id}>
            Run {run.id} · cut four profiles to {fmt(run.length)} mm.
          </p>
        ))}
        <SheetLayouts design={d} />
      </section>
      <section>
        <h2>
          <Wrench size={16} /> Assembly
        </h2>
        {d.steps.map((step, n) => (
          <div className="print-step" key={step.title}>
            <h3>
              {n + 1}. {step.title}
            </h3>
            <div className="print-step-body">
              {(step.visible.length > 0 || step.hardware.length > 0) && <StepDrawing design={d} index={n} />}
              <div>
                <HelperNote design={d} index={n} />
                <StepNeeds design={d} index={n} tools={help.tools} />
                <ol className="print-actions">
                  {stepActions(step.text).map(a => (
                    <li key={a}>{a}</li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        ))}
      </section>
    </article>
  )
}
