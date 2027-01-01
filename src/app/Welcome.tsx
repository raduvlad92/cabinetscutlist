import { ArrowRight, ChevronDown, ChevronUp, Plus, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Unit } from '../Controls'
import { examples, type Example } from '../examples'
import { fmt, parseLength, type Design, type Project, type Purpose, type Style } from '../model'
import { capacityText, LIMITS, limitsFor, needFor, needs, planFor, TALLEST, type Need, type RoomAsk } from '../needs'
import { presetsFor, type Preset } from '../presets'
import { storageKey } from '../project'
import { FilledFront } from './FilledFront'

const seenKey = 'boardform-welcome-seen'

/** True on a first visit: nothing saved in this browser yet and the welcome never closed. */
export function firstVisit(): boolean {
  try {
    return !localStorage.getItem(storageKey) && !localStorage.getItem(seenKey)
  } catch {
    return true
  }
}
export function markWelcomeSeen() {
  try {
    localStorage.setItem(seenKey, '1')
  } catch {
    /* private mode: the welcome shows again next time, which is harmless */
  }
}

/** Small line drawings of each starting point, in the drawing's plywood colours. */
function Pictogram({ id }: { id: Example['id'] }) {
  const board = { className: 'ply' }
  return (
    <svg className="example-art" viewBox="0 0 64 48" aria-hidden="true">
      {id === 'wall' && (
        <>
          <path className="wall" d="M58 4v40" />
          <rect {...board} x="10" y="17" width="46" height="5" rx="1" />
          <path className="steel" d="M20 22v12h4M46 22v12h4" />
        </>
      )}
      {id === 'bookcase' && (
        <>
          <rect {...board} x="18" y="3" width="28" height="42" rx="1" />
          <rect className="inside" x="21" y="6" width="22" height="36" />
          <path className="shelf" d="M21 15h22M21 24h22M21 33h22" />
        </>
      )}
      {id === 'cabinet' && (
        <>
          <rect {...board} x="12" y="12" width="40" height="32" rx="1" />
          <path className="seam" d="M32 14v28" />
          <path className="pull" d="M29 24v6M35 24v6" />
        </>
      )}
      {id === 'sliding' && (
        <>
          <rect {...board} x="5" y="16" width="54" height="28" rx="1" />
          <rect className="leaf" x="8" y="19" width="26" height="22" />
          <rect className="leaf front" x="30" y="19" width="26" height="22" />
          <path className="pull" d="M12 27v6M52 27v6" />
        </>
      )}
      {id === 'fitted' && (
        <>
          <path className="wall" d="M4 2v43M60 2v43" />
          <rect {...board} x="7" y="5" width="50" height="39" rx="1" />
          <path className="seam" d="M19.5 7v35M32 5v39M44.5 7v35" />
          <path className="pull" d="M17 22v6M22 22v6M42 22v6M47 22v6" />
        </>
      )}
      {id === 'loft' && (
        <>
          <path className="wall" d="M60 44V24L28 2" />
          <path className="ply" d="M16 44V12h16l20 13.5V44z" />
          <path className="shelf" d="M19 25h30M19 35h30" />
        </>
      )}
    </svg>
  )
}

const FRONTS: [Style, string][] = [
  ['none', 'Open shelves'],
  ['hinged', 'Hinged doors'],
  ['sliding', 'Sliding doors']
]
/** What closes the space at either end: [which ends, label, left, right]. */
const WALLS: [string, string, boolean, boolean][] = [
  ['', 'None', false, false],
  ['left', 'Left', true, false],
  ['right', 'Right', false, true],
  ['leftright', 'Both', true, true]
]
const plural = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many)

/** Plans already worked out, so the pictures on the start screen are drawn once however often it opens. */
const plans = new Map<string, ReturnType<typeof planFor>>()
function cachedPlan(need: Need, width: number, height: number, doors: Style, room?: RoomAsk) {
  const key = [need.id, width, height, doors, room ? JSON.stringify(room) : ''].join('/')
  let plan = plans.get(key)
  if (!plan) {
    plan = planFor(need, { width, height, doors, room })
    plans.set(key, plan)
  }
  return plan
}

export type Plan = {
  project: Project
  design: Design
  need: Need
  holds: string /** Why the plan is not the size that was asked for, when it is not. */
  note: string
}

/** One ready-made design: the case full of what it holds, its name, size and how much fits. */
function PresetCard({ need, preset, unit, chosen, choose }: { need: Need; preset: Preset; unit: Unit; chosen: boolean; choose: () => void }) {
  const { design } = cachedPlan(need, preset.width, preset.height, preset.doors, preset.room)
  const show = (mm: number) => fmt(unit === 'cm' ? mm / 10 : mm)
  const holds = capacityText(design, need)
  return (
    <button type="button" className="preset" aria-pressed={chosen} onClick={choose}>
      <span className="preset-art">
        <FilledFront design={design} purpose={need.id} />
      </span>
      <span className="preset-text">
        <strong>{preset.name}</strong>
        <small>{preset.detail}</small>
        <span className="preset-size">
          {show(preset.width)} × {show(preset.height)} {unit}
          {holds && <b>{holds.replace(/^about /, '≈ ')}</b>}
        </span>
      </span>
    </button>
  )
}

/**
 * The sizes for one need: ready-made designs to start from, then the room there is and the fronts wanted,
 * with the finished case drawn full and live as the sizes are typed.
 */
function Sizer({ need, unit, create, size: asked }: { need: Need; unit: Unit; create: (plan: Plan) => void; size?: { width: number; height: number } }) {
  const show = (mm: number) => fmt(unit === 'cm' ? mm / 10 : mm)
  const ready = presetsFor(need.id)
  const clothes = need.id === 'clothes'
  // A wardrobe starts as the first ready-made one: wall to wall, with doors.
  const first = clothes ? ready[0] : undefined
  const limits = limitsFor(need)
  const [width, setWidth] = useState(show((asked ?? first ?? need.size).width))
  const [height, setHeight] = useState(show((asked ?? first ?? need.size).height))
  const [tall, setTall] = useState(show(need.item.height))
  const [deep, setDeep] = useState(show(need.item.depth))
  const [doors, setDoors] = useState<Style>(first?.doors ?? 'none')
  const [room, setRoom] = useState<RoomAsk | undefined>(first?.room)
  const read = (text: string, [low, high]: readonly [number, number]) => {
    const mm = parseLength(text, unit)
    return mm !== null && mm >= low && mm <= high ? mm : null
  }
  const size = { width: read(width, limits.width), height: read(height, limits.height) }
  const item = need.id === 'custom' ? { height: read(tall, LIMITS.itemHeight), depth: read(deep, LIMITS.itemDepth) } : null
  const complete = size.width !== null && size.height !== null && (!item || (item.height !== null && item.depth !== null))
  // While a field is being typed the last plan that could be read stays on show.
  const last = useRef<ReturnType<typeof planFor> | null>(null)
  const itemHeight = item?.height ?? null
  const itemDepth = item?.depth ?? null
  const plan = useMemo(() => {
    if (!complete) return last.current
    last.current =
      itemHeight !== null && itemDepth !== null
        ? planFor(need, { width: size.width!, height: size.height!, doors, item: { height: itemHeight, depth: itemDepth } })
        : cachedPlan(need, size.width!, size.height!, doors, room)
    return last.current
  }, [need, complete, size.width, size.height, doors, room, itemHeight, itemDepth])
  const d = plan?.design
  const i = plan?.project.intent
  const holds = d ? capacityText(d, need) : ''
  // A plan that is not the size asked for says why, and says so loudly when it will not fit.
  const fit = (() => {
    if (!i || !complete) return null
    const wider = i.width - size.width!
    const taller = i.height - size.height!
    const made = show(i.width) + ' × ' + show(i.height) + ' ' + unit
    if (clothes && taller < 0 && i.height >= TALLEST - 10)
      return {
        warn: false,
        text:
          'Boards from a standard sheet reach ' +
          show(i.height) +
          ' ' +
          unit +
          ', so it is made that tall and leaves ' +
          show(-taller) +
          ' ' +
          unit +
          ' free above it.'
      }
    if (wider > 0 || taller > 0) return { warn: true, text: 'Larger than the space you gave: ' + made + ' is the smallest case that can be built for this.' }
    if (taller === 0 && wider < 0 && wider >= -12)
      return { warn: false, text: show(-wider) + ' ' + unit + ' narrower than your space, so every board measures a whole millimetre.' }
    if (wider < 0 || taller < 0) return { warn: false, text: 'Sized to the closest case that can be built: ' + made + '.' }
    return null
  })()
  const range = ([low, high]: readonly [number, number]) => show(low) + ' to ' + show(high) + ' ' + unit
  const field = (label: string, value: string, set: (text: string) => void, ok: boolean, limits: readonly [number, number]) => (
    <label className={'sizer-field' + (ok ? '' : ' invalid')}>
      <span>{label}</span>
      <span className="sizer-input">
        <input inputMode="decimal" autoComplete="off" value={value} aria-invalid={!ok} onChange={e => set(e.target.value)} />
        <small>{unit}</small>
      </span>
      {!ok && <em>{range(limits)}</em>}
    </label>
  )
  // The ready-made design the sizes and doors match, if any: the plan is named after it.
  const picked = ready.find(p => size.width === p.width && size.height === p.height && doors === p.doors && JSON.stringify(room) === JSON.stringify(p.room))
  const choose = (preset: Preset) => {
    setWidth(show(preset.width))
    setHeight(show(preset.height))
    setDoors(preset.doors)
    setRoom(preset.room)
  }
  const ends = (room?.left ? 'left' : '') + (room?.right ? 'right' : '')
  const closed = (left: boolean, right: boolean) => setRoom(left || right || room?.things ? { ...room, left, right } : undefined)
  return (
    <div className="planner">
      {ready.length > 0 && (
        <>
          <h3 id="start-presets">
            <span className="step-number">2</span> Pick a ready-made design
          </h3>
          <div className="preset-list" role="group" aria-labelledby="start-presets">
            {ready.map(preset => (
              <PresetCard key={preset.id} need={need} preset={preset} unit={unit} chosen={preset === picked} choose={() => choose(preset)} />
            ))}
          </div>
        </>
      )}
      <h3 id="start-fit">
        <span className="step-number">{ready.length ? 3 : 2}</span> {ready.length ? 'Make it fit your space' : 'Give the sizes'}
      </h3>
      <div className="sizer" role="group" aria-labelledby="start-fit">
        <figure className={'sizer-preview' + (complete ? '' : ' stale')}>
          {d && (
            <FilledFront design={d} purpose={need.id} person label={'The finished ' + need.name.toLowerCase() + ', drawn full, beside a person 1.70 m tall'} />
          )}
          <figcaption>Beside a person 1.70 m tall</figcaption>
        </figure>
        <div className="sizer-body">
          <p className="sizer-why">{need.why}</p>
          <div className="sizer-fields">
            {item && field('Tallest item', tall, setTall, item.height !== null, LIMITS.itemHeight)}
            {item && field('Deepest item', deep, setDeep, item.depth !== null, LIMITS.itemDepth)}
            {field('Width you have', width, setWidth, size.width !== null, limits.width)}
            {field('Height you have', height, setHeight, size.height !== null, limits.height)}
            {clothes && (
              <div className="sizer-field">
                <span id="sizer-walls">Walls beside it</span>
                <div className="segmented" role="group" aria-labelledby="sizer-walls">
                  {WALLS.map(([id, label, left, right]) => (
                    <button type="button" key={id} aria-pressed={ends === id} onClick={() => closed(left, right)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="sizer-field">
              <span id="sizer-fronts">Doors</span>
              <div className="segmented" role="group" aria-labelledby="sizer-fronts">
                {(clothes ? FRONTS.map(([style, label]) => [style, style === 'none' ? 'No doors' : label] as const) : FRONTS).map(([style, label]) => (
                  <button type="button" key={style} aria-pressed={doors === style} onClick={() => setDoors(style)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {!complete && <p className="sizer-result waiting">Give sizes within the limits and the plan appears here.</p>}
          {d && i && complete && (
            <p className="sizer-result" aria-live="polite">
              <strong>
                {clothes ? plural(d.bays.length, 'column') : plural(d.levels / Math.max(1, d.bays.length), 'level')}
                {!clothes && d.bays.length > 1 ? ' in each of ' + d.bays.length + ' bays' : ''}
                {holds ? ', room for ' + holds : ''}
              </strong>
              <span>
                {show(i.width)} wide × {show(i.height)} tall × {show(i.depth)} deep {unit} · {plural(d.parts.length, 'board')} from{' '}
                {plural(d.sheets.length, 'sheet')}
              </span>
            </p>
          )}
          {fit && (
            <p className={'sizer-note' + (fit.warn ? ' warn' : '')} role={fit.warn ? 'alert' : undefined}>
              {fit.warn && <TriangleAlert size={15} />}
              {fit.text}
            </p>
          )}
          <button
            type="button"
            className="button primary sizer-create"
            disabled={!complete || !plan}
            onClick={() =>
              plan &&
              create({
                project: picked ? { ...plan.project, name: picked.name } : plan.project,
                design: plan.design,
                need,
                holds,
                note: fit?.text ?? ''
              })
            }
          >
            Create this plan <ArrowRight size={15} />
          </button>
          <p className="sizer-next">
            Next you see it in your room, where you can add columns, radiators and outlets. Then come the cut list, the shopping list and the build steps.
          </p>
        </div>
      </div>
    </div>
  )
}

/** A thing to store, with a small picture of a case full of it. */
function NeedButton({ need, picked, toggle }: { need: Need; picked: boolean; toggle: () => void }) {
  const { design } = cachedPlan(need, need.size.width, need.size.height, 'none')
  return (
    <button type="button" className="need" aria-pressed={picked} onClick={toggle}>
      <span className="need-art">
        <FilledFront design={design} purpose={need.id} doors={false} />
      </span>
      <span>
        <strong>{need.title}</strong>
        <small>{need.detail}</small>
      </span>
    </button>
  )
}

/** Where a link asked the start screen to open: a need, and maybe its size. A new object for every request. */
export type StartAsk = { need: Purpose; size?: { width: number; height: number } }

type Props = {
  open: boolean
  expand: () => void
  collapse: () => void
  choose: (example: Example) => void
  create: (plan: Plan) => void
  unit: Unit
  /** A need to open with, from a link such as `#for=records`, and the size that link asked for. */
  ask?: StartAsk
}

/**
 * The start screen: say what the furniture will hold, pick a ready-made design and fit it to the space,
 * or start from an example. Once something is chosen it folds into a slim bar over the editor, and one
 * click on the bar opens it again as it was left.
 */
export function Welcome({ open, expand, collapse, choose, create, unit, ask }: Props) {
  const [picked, setPicked] = useState<Purpose | undefined>(ask?.need)
  const heading = useRef<HTMLHeadingElement>(null)
  const bar = useRef<HTMLButtonElement>(null)
  // Focus follows the fold, so a keyboard never lands on a button that has just gone.
  const moved = useRef(false)
  useEffect(() => {
    if (ask) setPicked(ask.need)
  }, [ask])
  useEffect(() => {
    if (!moved.current) return
    moved.current = false
    if (open) heading.current?.focus({ preventScroll: true })
    else bar.current?.focus({ preventScroll: true })
  }, [open])
  const need = needFor(picked)
  const hint = needs.filter(n => n.id !== 'custom')
  return (
    <>
      {!open && (
        <button
          type="button"
          ref={bar}
          className="start-bar"
          aria-expanded="false"
          onClick={() => {
            moved.current = true
            expand()
          }}
        >
          <span className="start-bar-icon">
            <Plus size={17} />
          </span>
          <span className="start-bar-text">
            <strong>Start something new</strong>
            <small>Pick what it will hold, or start from an example</small>
          </span>
          <span className="start-bar-art" aria-hidden="true">
            {hint.map(n => (
              <span key={n.id}>
                <FilledFront design={cachedPlan(n, n.size.width, n.size.height, 'none').design} purpose={n.id} doors={false} />
              </span>
            ))}
          </span>
          <ChevronDown size={18} className="start-bar-chevron" />
        </button>
      )}
      <section className="welcome panel" id="start-panel" aria-labelledby="welcome-title" hidden={!open}>
        <div className="welcome-copy">
          <h2 id="welcome-title" ref={heading} tabIndex={-1}>
            Design it here, then build it yourself
          </h2>
          <p>
            Say what it will hold and how much space you have. See the finished piece in your own room, built around its walls, columns, radiators and outlets.
            Then get every board to cut, everything to buy, and how to build it, one step at a time.
          </p>
          <ol className="start-steps">
            <li>Choose what it will hold</li>
            <li>Pick a ready-made design</li>
            <li>Fit it to your room</li>
            <li>Get the cut list, shopping list and build steps</li>
          </ol>
          <p className="welcome-free">Free, no sign-up. Your plan is kept in this browser.</p>
        </div>
        <div className="start-body">
          <h3 id="start-needs">
            <span className="step-number">1</span> What will it hold?
          </h3>
          <div className="need-list" role="group" aria-labelledby="start-needs">
            {needs.map(n => (
              <NeedButton key={n.id} need={n} picked={picked === n.id} toggle={() => setPicked(picked === n.id ? undefined : n.id)} />
            ))}
          </div>
          {need && (
            <Sizer
              key={need.id + unit + (ask && need.id === ask.need ? '/' + askId(ask) : '')}
              need={need}
              unit={unit}
              create={create}
              size={ask && need.id === ask.need ? ask.size : undefined}
            />
          )}
          <h3 id="start-examples">Or start from an example</h3>
          <div className="example-list" role="group" aria-labelledby="start-examples">
            {examples.map(example => (
              <button type="button" className="example" key={example.id} onClick={() => choose(example)}>
                <Pictogram id={example.id} />
                <span>
                  <strong>{example.title}</strong>
                  <small>{example.detail}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="button welcome-hide"
          aria-expanded="true"
          aria-controls="start-panel"
          aria-label="Hide the start screen"
          title="Hide the start screen"
          onClick={() => {
            moved.current = true
            collapse()
          }}
        >
          <ChevronUp size={16} />
          <span>Hide</span>
        </button>
      </section>
    </>
  )
}

/** Each request from a link gets its own number, so following the same link twice starts the sizes afresh. */
const asks = new WeakMap<StartAsk, number>()
let asked = 0
function askId(ask: StartAsk) {
  if (!asks.has(ask)) asks.set(ask, ++asked)
  return asks.get(ask)!
}
