import { ArrowDownToLine, Box, ClipboardCheck, ClipboardList, Hammer, Layers, Package, Printer, Ruler, Wrench } from 'lucide-react'
import { useState } from 'react'
import { Drawing } from './Drawing'
import { fmt, type Design } from './model'
import { cutCSV, fileSlug, saveDownload, shopCSV } from './project'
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
}
export function Outputs({ design: d, status, current, enabled, selected, select, name, tab, setTab, unit, print, openPack, openBuild }: Props) {
  const cutGroups = groupParts(d.parts)
  const newCuts = d.parts.filter(p => !p.existing).length
  const fittings = d.purchases.filter(p => !p.sku.startsWith('STOCK-') && p.sku !== 'WALL-UNKNOWN' && (p.packs > 0 || p.supplied > 0)).length
  const wall = d.intent.form === 'wall'
  const brackets = d.hardware.filter(h => h.sku.startsWith('10928-')).length
  const show = (n: number) => fmt(unit === 'cm' ? n / 10 : n)
  const [expanded, setExpanded] = useState<string | null>(null)
  const hasLists = d.issues.length === 0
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
              <div className="buy-list">
                {d.purchases.map(p => (
                  <div key={p.sku} className="buy-row">
                    <div>
                      <strong>{p.name}</strong>
                      <small>
                        {p.required} {p.unit} required{p.supplied ? ' · ' + p.supplied + ' in kit' : ''}
                        {p.note ? ' · ' + p.note : ''}
                      </small>
                      {p.rule && <small className="buy-rule">{p.rule}</small>}
                    </div>
                    <span>
                      {p.sku === 'WALL-UNKNOWN' ? 'Select' : p.packs ? p.packs + ' ' + (p.packs === 1 ? 'pack' : 'packs') : 'In kit'}
                      {p.packs > 0 && (
                        <small>
                          {p.pack} {p.unit}/pack
                        </small>
                      )}
                    </span>
                  </div>
                ))}
              </div>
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
                <BuildStep key={step.title} design={d} index={n} select={select} />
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

/** One build step. Its drawing is made only while the step is open. */
function BuildStep({ design: d, index: n, select }: { design: Design; index: number; select: (id: string) => void }) {
  const step = d.steps[n]
  const [open, setOpen] = useState(n === 0)
  return (
    <details className="step" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>
        <span>{n + 1}</span>
        {step.title}
      </summary>
      {open &&
        (step.visible.length || step.hardware.length ? (
          <Drawing
            design={d}
            view="assembly"
            visible={step.visible}
            fresh={step.newParts}
            fittings={step.hardware}
            hardwareVisible={d.steps.slice(0, n + 1).flatMap(s => s.hardware)}
          />
        ) : (
          <SheetLayouts design={d} />
        ))}
      <p>{step.text}</p>
      {step.newParts.length > 0 && (
        <p className="step-ids">
          {step.newParts.map(id => (
            <button key={id} onClick={() => select(id)}>
              {id}
            </button>
          ))}
        </p>
      )}
      <StepHardware design={d} ids={step.hardware} />
    </details>
  )
}

export function StepHardware({ design, ids }: { design: Design; ids: string[] }) {
  const grouped = new Map<string, { name: string; parts: Set<string>; qty: number }>()
  for (const unit of design.hardware.filter(h => ids.includes(h.id))) {
    const item = grouped.get(unit.sku) ?? { name: design.purchases.find(p => p.sku === unit.sku)?.name ?? unit.sku, parts: new Set<string>(), qty: 0 }
    unit.partIds.forEach(id => item.parts.add(id))
    item.qty++
    grouped.set(unit.sku, item)
  }
  return (
    grouped.size > 0 && (
      <ul className="step-fittings">
        {[...grouped.values()].map(h => (
          <li key={h.name}>
            {h.qty} × {h.name} ({[...h.parts].join(', ')})
          </li>
        ))}
      </ul>
    )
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
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>SKU</th>
              <th>Need</th>
              <th>In kit</th>
              <th>Pack size</th>
              <th>Buy</th>
            </tr>
          </thead>
          <tbody>
            {d.purchases.map(p => (
              <tr key={p.sku}>
                <td>{p.name}</td>
                <td>{p.sku}</td>
                <td>
                  {p.required} {p.unit}
                </td>
                <td>{p.supplied}</td>
                <td>{p.pack}</td>
                <td>{p.sku === 'WALL-UNKNOWN' ? 'Select to suit wall' : p.packs}</td>
              </tr>
            ))}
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
            <p>{step.text}</p>
            <p>{step.newParts.join(', ')}</p>
            <StepHardware design={d} ids={step.hardware} />
            {(step.visible.length > 0 || step.hardware.length > 0) && (
              <Drawing
                design={d}
                view="assembly"
                visible={step.visible}
                fresh={step.newParts}
                fittings={step.hardware}
                hardwareVisible={d.steps.slice(0, n + 1).flatMap(s => s.hardware)}
              />
            )}
          </div>
        ))}
      </section>
    </article>
  )
}
