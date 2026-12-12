import { ArrowLeft, ArrowRight, Check, ClipboardCheck, Lightbulb, Link2, PartyPopper, Sun, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Brand } from '../app/Brand'
import { SupplyPicture, ToolPicture } from '../art/supplies'
import { cutOrder, hours, type Pack, type SheetPlan } from '../buildpack'
import { fmt, type Design } from '../model'
import { buyText, supplyInfo } from '../supplyInfo'
import { PhoneLink } from './PhoneLink'
import type { PackPrefs } from './prefs'
import { CutDiagram, CutSteps } from './sheets'
import { HelperNote, StepActions, StepChecks, StepDrawing, StepNeeds } from './StepGuide'

const plural = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many)

/** One screen of the build: getting ready, a sheet to cut, a job from the build steps, or the end. */
type Card =
  | { id: string; phase: 'Get ready'; kind: 'ready'; title: string }
  | { id: string; phase: 'Cut'; kind: 'sheet'; title: string; sheet: SheetPlan }
  | { id: string; phase: 'Cut'; kind: 'store' | 'angled'; title: string }
  | { id: string; phase: 'Build'; kind: 'step'; title: string; index: number }
  | { id: string; phase: 'Done'; kind: 'finish'; title: string }

/** The build as a list of screens, in the order the work is done. */
export function buildCards(d: Design, pack: Pack): Card[] {
  const cards: Card[] = [{ id: 'ready', phase: 'Get ready', kind: 'ready', title: 'Before you start' }]
  const fresh = d.parts.some(p => !p.existing)
  if (fresh && pack.cutting === 'store') cards.push({ id: 'store', phase: 'Cut', kind: 'store', title: 'Collect and check the boards' })
  if (fresh && pack.cutting === 'self')
    for (const sheet of pack.plan.sheets)
      cards.push({
        id: 'sheet-' + sheet.index,
        phase: 'Cut',
        kind: 'sheet',
        sheet,
        title: 'Cut sheet ' + (sheet.index + 1) + (pack.plan.sheets.length > 1 ? ' of ' + pack.plan.sheets.length : '') + ': ' + sheet.sheet.material
      })
  if (pack.plan.angled.length) cards.push({ id: 'angled', phase: 'Cut', kind: 'angled', title: 'Cut the angled edges' })
  d.steps.forEach((step, index) => {
    // With the sheets already cut on their own screens, the first step is the marking and drilling that follows.
    const title = index === 0 && fresh && step.title === 'Cut and machine the parts' ? 'Mark and drill the boards' : step.title
    cards.push({ id: 'step-' + index, phase: 'Build', kind: 'step', title, index })
  })
  cards.push({ id: 'finish', phase: 'Done', kind: 'finish', title: 'It is built' })
  return cards
}

const progressKey = 'boardform-build-v1'
/**
 * A short fingerprint of what is being built, so ticks made for one design are not shown on another.
 * It is taken from the boards and steps, not from the project file, whose spelling changes when it is
 * saved and opened again.
 */
export function fingerprint(d: Design, cutting: string) {
  const boards = d.parts.map(p => [p.id, p.a, p.b, p.t, p.material, p.existing ? 1 : 0, p.cut ?? ''].join(','))
  const text = [cutting, d.intent.form, d.intent.doors, d.sheets.length, d.hardware.length, d.steps.map(s => s.title).join('>'), ...boards].join('|')
  let hash = 2166136261
  for (let n = 0; n < text.length; n++) hash = Math.imul(hash ^ text.charCodeAt(n), 16777619)
  return (hash >>> 0).toString(36)
}
function loadProgress(print: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(progressKey) ?? 'null')
    return saved && saved.design === print && Array.isArray(saved.done) ? saved.done.filter((id: unknown) => typeof id === 'string') : []
  } catch {
    return []
  }
}
function saveProgress(print: string, done: string[]) {
  try {
    localStorage.setItem(progressKey, JSON.stringify({ design: print, done }))
  } catch {
    /* private mode: the ticks last until the page is closed */
  }
}

/** Keeps the screen awake while it is on: gloves and glue make a locked phone a nuisance. */
function useWakeLock() {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!on || !supported) return
    let lock: WakeLockSentinel | null = null
    let ended = false
    const request = () =>
      navigator.wakeLock
        .request('screen')
        .then(sentinel => {
          if (ended) void sentinel.release()
          else lock = sentinel
        })
        .catch(() => setOn(false))
    // The browser drops the lock when the page is hidden: take it again on return.
    const visible = () => {
      if (document.visibilityState === 'visible') void request()
    }
    void request()
    document.addEventListener('visibilitychange', visible)
    return () => {
      ended = true
      document.removeEventListener('visibilitychange', visible)
      void lock?.release()
    }
  }, [on, supported])
  return { supported, on, toggle: () => setOn(value => !value) }
}

const Tip = ({ children }: { children: ReactNode }) => (
  <p className="build-tip">
    <Lightbulb size={16} />
    <span>{children}</span>
  </p>
)

type Props = {
  design: Design
  name: string
  pack: Pack
  prefs: PackPrefs
  close: () => void
  home: () => void
  openPack: () => void
  share: () => Promise<'copied' | 'address'>
  /** A link that opens this plan in build mode on another device. */
  phoneLink: () => Promise<string>
}

/** The build, one job per screen, for a phone propped up on the bench. Ticks are kept in this browser. */
export function BuildMode({ design: d, name, pack, prefs, close, home, openPack, share, phoneLink }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const card = useRef<HTMLElement>(null)
  const cards = useMemo(() => buildCards(d, pack), [d, pack])
  const print = useMemo(() => fingerprint(d, pack.cutting), [d, pack.cutting])
  const [done, setDone] = useState(() => loadProgress(print))
  const jobs = cards.filter(c => c.kind !== 'finish')
  const finished = jobs.filter(c => done.includes(c.id)).length
  const [at, setAt] = useState(() =>
    Math.max(
      0,
      cards.findIndex(c => !loadProgress(print).includes(c.id))
    )
  )
  const [linked, setLinked] = useState('')
  const wake = useWakeLock()
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
    return () => element?.close()
  }, [])
  // A changed design is a different build: its ticks start again.
  useEffect(() => {
    setDone(loadProgress(print))
  }, [print])
  const index = Math.min(at, cards.length - 1)
  const current = cards[index]
  const go = (next: number) => {
    setAt(Math.max(0, Math.min(cards.length - 1, next)))
    card.current?.scrollIntoView({ block: 'start' })
    dialog.current?.scrollTo({ top: 0 })
  }
  const tick = (id: string, value: boolean) => {
    const next = value ? [...done.filter(x => x !== id), id] : done.filter(x => x !== id)
    setDone(next)
    saveProgress(print, next)
  }
  const title = name || 'Untitled project'
  const fresh = d.parts.filter(p => !p.existing)
  const missing = pack.tools.filter(t => !prefs.owned.includes(t.id))
  const buys = d.purchases.filter(p => p.packs > 0)
  const step = current.kind === 'step' ? d.steps[current.index] : undefined
  const drawn = !!step && (step.visible.length > 0 || step.hardware.length > 0)
  const drilled = fresh.filter(p => p.drilling !== 'None' && !p.drilling.startsWith('No board drilling'))
  const isDone = done.includes(current.id)

  return (
    <dialog ref={dialog} className="pack build" aria-labelledby="build-title" onClose={close}>
      <div className="pack-bar">
        <Brand home={home} />
        <span className="pack-bar-title">Build mode</span>
        <span className="build-count" aria-live="polite">
          {finished} of {jobs.length} done
        </span>
        {wake.supported && (
          <button type="button" className="button" aria-pressed={wake.on} onClick={wake.toggle} title="Stops the screen from locking while you work">
            <Sun size={15} /> {wake.on ? 'Screen stays on' : 'Keep screen on'}
          </button>
        )}
        <button type="button" className="button primary" onClick={close}>
          <X size={15} /> Back to the design
        </button>
      </div>
      <div
        className="build-progress"
        role="progressbar"
        aria-label="Build progress"
        aria-valuemin={0}
        aria-valuemax={jobs.length}
        aria-valuenow={finished}
        aria-valuetext={finished + ' of ' + jobs.length + ' steps done'}
      >
        <i style={{ width: (finished / Math.max(1, jobs.length)) * 100 + '%' }} />
      </div>
      <div className="build-page">
        <article className="build-card" ref={card} aria-labelledby="build-title">
          <p className="build-eyebrow">
            {title} · {current.kind === 'finish' ? 'finished' : 'step ' + (index + 1) + ' of ' + jobs.length + ' · ' + current.phase.toLowerCase()}
          </p>
          <h2 id="build-title">{current.title}</h2>

          {current.kind === 'ready' && (
            <>
              <p className="build-text">
                {pack.effort.span} for a first-timer: about {hours(pack.effort.minutes)} of work, {plural(d.parts.length, 'board')} and{' '}
                {plural(d.hardware.filter(h => h.sku.includes('SCREW')).length, 'screw')}. Do one screen at a time and tick it off; your place is kept if you
                close the page.
              </p>
              <h3>Tools on the bench</h3>
              <ul className="build-list pictured">
                {pack.tools.map(tool => (
                  <li key={tool.id} className={prefs.owned.includes(tool.id) ? 'have' : ''}>
                    <ToolPicture id={tool.id} size={44} />
                    <span>
                      <strong>{tool.name}</strong>
                      <small>{tool.why}</small>
                    </span>
                    {prefs.owned.includes(tool.id) && <Check size={15} aria-label="You have it" />}
                  </li>
                ))}
              </ul>
              <h3>Bought and ready</h3>
              <ul className="build-list pictured">
                {buys.map(p => {
                  const info = supplyInfo(p.sku, p)
                  return (
                    <li key={p.sku}>
                      <SupplyPicture sku={p.sku} name={p.name} size={44} />
                      <span>
                        <strong>{info.name}</strong>
                        <small>
                          {buyText(p).buy} · {p.name}
                        </small>
                      </span>
                    </li>
                  )
                })}
              </ul>
              <Tip>
                {missing.length ? plural(missing.length, 'tool') + ' not ticked as owned yet. ' : ''}
                Print the labels before you cut, so every board gets its name as it comes off the saw.{' '}
                <button type="button" className="text-button" onClick={openPack}>
                  Open the build pack
                </button>
              </Tip>
              <PhoneLink link={phoneLink} />
            </>
          )}

          {current.kind === 'sheet' && (
            <>
              <p className="build-text">
                {fmt(current.sheet.sheet.t)} mm thick. Follow the numbers: square the sheet, rip the strips (cuts along the sheet), then crosscut each strip
                into boards (cuts across it). Support both sides of every cut so the board does not pinch the blade or drop.
              </p>
              <figure className="build-figure">
                <CutDiagram plan={current.sheet} />
              </figure>
              <CutSteps plan={current.sheet} />
              <Tip>
                The layout allows {fmt(d.intent.material.kerf)} mm for the blade: cut on the waste side of each line, and write the board's name on it as it
                comes free. A circular saw splinters the face on top, so lay the sheet good face down.
              </Tip>
            </>
          )}

          {current.kind === 'store' && (
            <>
              <p className="build-text">
                The store cuts {plural(fresh.length, 'board')}. Before you leave, measure each one against this list and write its name on it: a board that is 2
                mm out is far easier to have recut at the counter than to fix at home.
              </p>
              <ul className="build-list">
                {cutOrder(d).flatMap(group =>
                  group.lines.map(line => (
                    <li key={group.material + group.t + line.ids.join()}>
                      <Check size={15} />
                      <span>
                        <strong>
                          {line.qty} × {fmt(line.a)} × {fmt(line.b)} mm
                        </strong>
                        <small>
                          {line.ids.join(', ')} · {group.material}, {fmt(group.t)} mm
                        </small>
                      </span>
                    </li>
                  ))
                )}
              </ul>
            </>
          )}

          {current.kind === 'angled' && (
            <>
              <p className="build-text">These boards follow the ceiling. Cut them square first, then mark the angle from the plan and cut it last.</p>
              <ul className="build-list">
                {d.parts
                  .filter(p => pack.plan.angled.includes(p.id))
                  .map(p => (
                    <li key={p.id}>
                      <Check size={15} />
                      <span>
                        <strong>
                          {p.id} · {p.label}
                        </strong>
                        <small>{p.cut || 'Cut to the outline in the cut list.'}</small>
                      </span>
                    </li>
                  ))}
              </ul>
              <Tip>Try the angle on an offcut first, and hold it against the ceiling before you cut a real board.</Tip>
            </>
          )}

          {step && current.kind === 'step' && (
            // The drawing comes first and large: beside the rest on a wide screen, above it on a phone.
            <div className={'build-step' + (drawn ? ' has-drawing' : '')}>
              <HelperNote design={d} index={current.index} />
              {drawn && (
                <figure className="build-figure drawn">
                  <StepDrawing design={d} index={current.index} />
                </figure>
              )}
              <div className="build-step-side">
                <StepNeeds design={d} index={current.index} tools={pack.tools} />
                <StepActions
                  key={current.id}
                  words={pack.words}
                  text={
                    current.title === 'Mark and drill the boards'
                      ? 'With every board cut and named, sand the edges that will show. Mark the front edge of each board. Then drill while the boards lie flat: every hole below is measured from that front edge and from the bottom of the board.'
                      : step.text
                  }
                />
                <StepChecks design={d} index={current.index} />
                {current.index === 0 && drilled.length > 0 && step.visible.length === 0 && (
                  <>
                    <h3>Holes to mark, board by board</h3>
                    <ul className="build-list">
                      {drilled.map(p => (
                        <li key={p.id}>
                          <Check size={15} />
                          <span>
                            <strong>
                              {p.id} · {p.label}
                            </strong>
                            <small>{p.drilling}</small>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <Tip>Mark from the same edge every time, and put a strip of tape on the drill bit as a depth stop.</Tip>
                  </>
                )}
              </div>
            </div>
          )}

          {current.kind === 'finish' && (
            <>
              <p className="build-finish">
                <PartyPopper size={34} />
              </p>
              <p className="build-text">
                {finished === jobs.length
                  ? 'Every step is ticked. ' + title + ' weighs about ' + fmt(pack.load.total) + ' kg empty: check it is fixed to the wall before you load it.'
                  : plural(jobs.length - finished, 'step') + ' still to tick off. Go back through the list to see which.'}
              </p>
              {pack.spare && (
                <Tip>
                  The offcuts are enough for {plural(pack.spare.count, 'more shelf', 'more shelves')} like {pack.spare.id}. Keep them flat and dry.
                </Tip>
              )}
              <div className="build-end">
                <button
                  type="button"
                  className="button"
                  onClick={async () => {
                    setLinked((await share()) === 'copied' ? 'Link copied' : 'Link is in the address bar')
                    setTimeout(() => setLinked(''), 3000)
                  }}
                >
                  {linked ? <Check size={15} /> : <Link2 size={15} />} <span aria-live="polite">{linked || 'Copy a link to this plan'}</span>
                </button>
                <button type="button" className="button" onClick={openPack}>
                  <ClipboardCheck size={15} /> Open the build pack
                </button>
              </div>
            </>
          )}

          <div className="build-actions">
            <button type="button" className="button" onClick={() => go(index - 1)} disabled={index === 0}>
              <ArrowLeft size={16} /> Back
            </button>
            {current.kind === 'finish' ? (
              <button type="button" className="button primary" onClick={close}>
                Back to the design
              </button>
            ) : (
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  tick(current.id, true)
                  go(index + 1)
                }}
              >
                <Check size={16} /> {isDone ? 'Next' : 'Done, next'} <ArrowRight size={16} />
              </button>
            )}
          </div>
          {isDone && current.kind !== 'finish' && (
            <button type="button" className="text-button build-undo" onClick={() => tick(current.id, false)}>
              Mark this step as not done
            </button>
          )}
        </article>
        <nav className="build-rail" aria-label="All steps">
          <ol>
            {cards.map((c, n) => (
              <li key={c.id}>
                <button
                  type="button"
                  aria-current={n === index ? 'step' : undefined}
                  className={done.includes(c.id) || (c.kind === 'finish' && finished === jobs.length) ? 'done' : ''}
                  onClick={() => go(n)}
                >
                  <i>{done.includes(c.id) ? <Check size={13} /> : c.kind === 'finish' ? <PartyPopper size={13} /> : n + 1}</i>
                  <span>
                    <small>{c.phase}</small>
                    {c.title}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </div>
    </dialog>
  )
}
