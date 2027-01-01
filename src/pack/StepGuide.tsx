import { Check } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { CheckPicture, SupplyPicture, ToolPicture } from '../art/supplies'
import type { Tool, Word } from '../buildpack'
import { Drawing } from '../Drawing'
import { fmt, type Design } from '../model'
import { explainWords, explodeFor, fixesToWall, helperFor, stepActions, stepChecks, stepTools, type Check as CheckKind } from '../stepGuide'
import { supplyInfo } from '../supplyInfo'

/** Short names under the tool pictures; the full name is the tooltip and is in the build pack's list. */
const SHORT: Record<string, string> = {
  measure: 'Tape and pencil',
  driver: 'Drill-driver',
  saw: 'Circular saw',
  bevel: 'Sliding bevel',
  confirmat: 'Step drill bit',
  clamps: 'Clamps',
  'pin-bit': '5 mm drill bit',
  forstner: '35 mm drill bit',
  hacksaw: 'Hacksaw',
  level: 'Spirit level',
  'wall-bit': 'Wall drill bit',
  detector: 'Pipe detector',
  edging: 'Iron',
  sanding: 'Sanding block',
  jigsaw: 'Jigsaw'
}
const CHECK_TEXT: Record<CheckKind, string> = {
  square: 'Measure corner to corner both ways. The same number twice means it is square.',
  level: 'The bubble sits between the two lines when it is level.',
  pilot: 'Drill the hole first, then drive the screw, so the board does not split.'
}

/** What a step uses: the boards that go in, the fittings with how many, and the tools for this step only. */
export function StepNeeds({ design: d, index, tools, select }: { design: Design; index: number; tools: Tool[]; select?: (id: string) => void }) {
  const step = d.steps[index]
  const boards = step.newParts.map(id => d.parts.find(p => p.id === id)).filter(p => !!p)
  const fittings = useMemo(() => {
    const groups = new Map<string, number>()
    for (const h of d.hardware.filter(h => step.hardware.includes(h.id))) groups.set(h.sku, (groups.get(h.sku) ?? 0) + 1)
    return [...groups].map(([sku, qty]) => ({
      sku,
      qty,
      info: supplyInfo(
        sku,
        d.purchases.find(p => p.sku === sku)
      )
    }))
  }, [d, step])
  const used = stepTools(d, index, tools)
  if (!boards.length && !fittings.length && !used.length) return null
  const longest = Math.max(1, ...boards.map(p => Math.max(p.a, p.b)))
  return (
    <div className="step-needs">
      {(boards.length > 0 || fittings.length > 0) && (
        <div className="needs-group">
          <h4>You need</h4>
          <ul className="needs-list">
            {boards.map(p => {
              // Each board drawn to scale against the longest in the step, standing on its long edge.
              const tall = (Math.max(p.a, p.b) / longest) * 34
              const wide = Math.max(3, (Math.min(p.a, p.b) / longest) * 34)
              const chip = (
                <>
                  <svg className="board-chip" viewBox="0 0 40 40" aria-hidden="true">
                    <rect x={20 - wide / 2} y={37 - tall} width={wide} height={tall} rx="1" />
                  </svg>
                  <span>
                    <b>{p.id}</b>
                    <small>
                      {fmt(p.a)} × {fmt(p.b)}
                    </small>
                  </span>
                </>
              )
              return (
                <li key={p.id} className="need-board">
                  {select ? (
                    <button type="button" title={'Show ' + p.id + ' ' + p.label} onClick={() => select(p.id)}>
                      {chip}
                    </button>
                  ) : (
                    <div title={p.id + ' ' + p.label}>{chip}</div>
                  )}
                </li>
              )
            })}
            {fittings.map(f => (
              <li key={f.sku} className="need-fitting" title={f.info.what}>
                <span className="need-pic">
                  <SupplyPicture sku={f.sku} name={d.purchases.find(p => p.sku === f.sku)?.name} size={44} />
                  <b>{f.qty}×</b>
                </span>
                <small>{f.info.name}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
      {used.length > 0 && (
        <div className="needs-group">
          <h4>Tools for this step</h4>
          <ul className="tools-strip">
            {used.map(t => (
              <li key={t.id} title={t.name}>
                <ToolPicture id={t.id} size={36} />
                <small>{SHORT[t.id] ?? t.name}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** The step's text as short numbered actions, each with a tick box, and the trade words explained where they first appear. */
export function StepActions({ text, words }: { text: string; words: Word[] }) {
  const actions = useMemo(() => stepActions(text), [text])
  const segments = useMemo(() => explainWords(actions, words), [actions, words])
  const [done, setDone] = useState<number[]>([])
  const [open, setOpen] = useState<string[]>([])
  return (
    <ol className="step-actions">
      {segments.map((parts, n) => {
        const ticked = done.includes(n)
        const meanings = parts.filter(s => s.word && open.includes(s.word.term))
        return (
          <li key={n} className={ticked ? 'ticked' : ''}>
            <button
              type="button"
              className="action-tick"
              aria-pressed={ticked}
              aria-label={(ticked ? 'Done: ' : 'Mark as done: ') + actions[n]}
              onClick={() => setDone(ticked ? done.filter(x => x !== n) : [...done, n])}
            >
              {ticked ? <Check size={15} /> : n + 1}
            </button>
            <span className="action-text">
              {parts.map((s, i) =>
                s.word ? (
                  <button
                    type="button"
                    key={i}
                    className="term"
                    title={s.word.meaning}
                    aria-expanded={open.includes(s.word.term)}
                    onClick={() => {
                      const term = s.word!.term
                      setOpen(open.includes(term) ? open.filter(t => t !== term) : [...open, term])
                    }}
                  >
                    {s.text}
                  </button>
                ) : (
                  <Fragment key={i}>{s.text}</Fragment>
                )
              )}
              {meanings.map(s => (
                <span className="term-meaning" key={s.word!.term}>
                  <b>{s.text.charAt(0).toUpperCase() + s.text.slice(1)}:</b> {s.word!.meaning}
                </span>
              ))}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** The checks to make, drawn the way they are done. */
export function StepChecks({ design: d, index }: { design: Design; index: number }) {
  const checks = stepChecks(d, index)
  if (!checks.length) return null
  return (
    <ul className="step-checks" aria-label="Check as you go">
      {checks.map(kind => (
        <li key={kind}>
          <CheckPicture kind={kind} size={60} />
          <span>{CHECK_TEXT[kind]}</span>
        </li>
      ))}
    </ul>
  )
}

/** "2 people" on the steps that want a second pair of hands, with the reason. */
export function HelperNote({ design: d, index }: { design: Design; index: number }) {
  const reason = helperFor(d, index)
  if (!reason) return null
  return (
    <p className="helper-note">
      <CheckPicture kind="helper" size={42} />
      <span>
        <strong>2 people</strong>
        {reason}
      </span>
    </p>
  )
}

/** The step's drawing, exploded: new boards pulled out along the way they go in, with arrows. */
export function StepDrawing({ design: d, index }: { design: Design; index: number }) {
  const step = d.steps[index]
  const explode = useMemo(() => explodeFor(d, index), [d, index])
  return (
    <Drawing
      design={d}
      view="assembly"
      visible={step.visible}
      fresh={step.newParts}
      fittings={step.hardware}
      hardwareVisible={d.steps.slice(0, index + 1).flatMap(s => s.hardware)}
      explode={explode?.offsets}
      behind={explode?.behind}
      wallBehind={fixesToWall(d, index)}
      tight
    />
  )
}
