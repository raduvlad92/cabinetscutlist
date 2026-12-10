import { ArrowRight, BookOpen, Disc3, Footprints, FolderOpen, Milk, Shapes, X, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import type { Unit } from '../Controls'
import { examples, type Example } from '../examples'
import { fmt, parseLength, type Design, type Project, type Purpose, type Style } from '../model'
import { capacityText, LIMITS, needFor, needs, planFor, type Need } from '../needs'
import { storageKey } from '../project'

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

const ICONS: Record<Purpose, ComponentType<{ size?: number }>> = {
  books: BookOpen,
  records: Disc3,
  shoes: Footprints,
  files: FolderOpen,
  pantry: Milk,
  custom: Shapes
}
const FRONTS: [Style, string][] = [
  ['none', 'Open shelves'],
  ['hinged', 'Hinged doors'],
  ['sliding', 'Sliding doors']
]
const plural = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many)

/** The case seen from the front, drawn from its solved boards: it changes as the sizes are typed. */
function FrontThumb({ design: d, stale }: { design: Design; stale: boolean }) {
  const line = Math.max(d.width, d.height) / 110
  return (
    <svg className={'front-thumb' + (stale ? ' stale' : '')} viewBox={[-line, -line, d.width + line * 2, d.height + line * 2].join(' ')} aria-hidden="true">
      {d.parts
        .filter(p => p.role !== 'Back' && p.role !== 'Door')
        .map(p => (
          <rect key={p.id} x={p.box.x} y={d.height - p.box.y - p.box.h} width={p.box.w} height={p.box.h} strokeWidth={line} />
        ))}
      {d.parts
        .filter(p => p.role === 'Door')
        .map(p => (
          <rect key={p.id} className="leaf" x={p.box.x} y={d.height - p.box.y - p.box.h} width={p.box.w} height={p.box.h} strokeWidth={line} />
        ))}
    </svg>
  )
}

export type Plan = {
  project: Project
  design: Design
  need: Need
  holds: string /** Why the plan is not the size that was asked for, when it is not. */
  note: string
}

/** Sizes for one need: the room there is and the fronts wanted, with the plan that follows shown live. */
function Sizer({ need, unit, create, size: asked }: { need: Need; unit: Unit; create: (plan: Plan) => void; size?: { width: number; height: number } }) {
  const show = (mm: number) => fmt(unit === 'cm' ? mm / 10 : mm)
  const [width, setWidth] = useState(show((asked ?? need.size).width))
  const [height, setHeight] = useState(show((asked ?? need.size).height))
  const [tall, setTall] = useState(show(need.item.height))
  const [deep, setDeep] = useState(show(need.item.depth))
  const [doors, setDoors] = useState<Style>('none')
  const read = (text: string, [low, high]: readonly [number, number]) => {
    const mm = parseLength(text, unit)
    return mm !== null && mm >= low && mm <= high ? mm : null
  }
  const size = { width: read(width, LIMITS.width), height: read(height, LIMITS.height) }
  const item = need.id === 'custom' ? { height: read(tall, LIMITS.itemHeight), depth: read(deep, LIMITS.itemDepth) } : null
  const complete = size.width !== null && size.height !== null && (!item || (item.height !== null && item.depth !== null))
  // While a field is being typed the last plan that could be read stays on show.
  const last = useRef<ReturnType<typeof planFor> | null>(null)
  const itemHeight = item?.height ?? null
  const itemDepth = item?.depth ?? null
  const plan = useMemo(() => {
    if (!complete) return last.current
    last.current = planFor(need, {
      width: size.width!,
      height: size.height!,
      doors,
      item: itemHeight !== null && itemDepth !== null ? { height: itemHeight, depth: itemDepth } : undefined
    })
    return last.current
  }, [need, complete, size.width, size.height, doors, itemHeight, itemDepth])
  const d = plan?.design
  const i = plan?.project.intent
  const holds = d ? capacityText(d, need) : ''
  // A plan that is not the size asked for says why, and says so loudly when it will not fit.
  const fit = (() => {
    if (!i || !complete) return null
    const wider = i.width - size.width!
    const taller = i.height - size.height!
    const made = show(i.width) + ' × ' + show(i.height) + ' ' + unit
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
  return (
    <div className="sizer" role="group" aria-label={need.title + ': sizes'}>
      {d && <FrontThumb design={d} stale={!complete} />}
      <div className="sizer-body">
        <p className="sizer-why">{need.why}</p>
        <div className="sizer-fields">
          {item && field('Tallest item', tall, setTall, item.height !== null, LIMITS.itemHeight)}
          {item && field('Deepest item', deep, setDeep, item.depth !== null, LIMITS.itemDepth)}
          {field('Width you have', width, setWidth, size.width !== null, LIMITS.width)}
          {field('Height you have', height, setHeight, size.height !== null, LIMITS.height)}
          <div className="sizer-field">
            <span id="sizer-fronts">Fronts</span>
            <div className="segmented" role="group" aria-labelledby="sizer-fronts">
              {FRONTS.map(([style, label]) => (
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
              {plural(d.levels / Math.max(1, d.bays.length), 'level')}
              {d.bays.length > 1 ? ' in each of ' + d.bays.length + ' bays' : ''}
              {holds ? ', room for ' + holds : ''}
            </strong>
            <span>
              {show(i.width)} × {show(i.height)} × {show(i.depth)} {unit} · {plural(d.parts.length, 'board')} from {plural(d.sheets.length, 'sheet')}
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
          onClick={() => plan && create({ project: plan.project, design: plan.design, need, holds, note: fit?.text ?? '' })}
        >
          Create this plan <ArrowRight size={15} />
        </button>
      </div>
    </div>
  )
}

type Props = {
  choose: (example: Example) => void
  create: (plan: Plan) => void
  close: () => void
  unit: Unit
  /** A need to open with, from a link such as `#for=records`, and the size that link asked for. */
  need?: Purpose
  size?: { width: number; height: number }
}

/** The start screen: say what the furniture will hold, or pick one of five examples. */
export function Welcome({ choose, create, close, unit, need: asked, size }: Props) {
  const [picked, setPicked] = useState<Purpose | undefined>(asked)
  useEffect(() => {
    if (asked) setPicked(asked)
  }, [asked])
  const need = needFor(picked)
  return (
    <section className="welcome panel" aria-labelledby="welcome-title">
      <div className="welcome-copy">
        <h2 id="welcome-title">Plan it here, build it in the workshop</h2>
        <p>
          Say what it will hold and how much room you have. Boardform sizes the shelves, then works out every board to cut, the fittings to buy and the build
          steps. Free, no sign-up, saved in this browser.
        </p>
      </div>
      <div className="start-body">
        <h3 id="start-needs">What will it hold?</h3>
        <div className="need-list" role="group" aria-labelledby="start-needs">
          {needs.map(n => {
            const Icon = ICONS[n.id]
            return (
              <button type="button" className="need" key={n.id} aria-pressed={picked === n.id} onClick={() => setPicked(picked === n.id ? undefined : n.id)}>
                <span className="need-icon">
                  <Icon size={19} />
                </span>
                <span>
                  <strong>{n.title}</strong>
                  <small>{n.detail}</small>
                </span>
              </button>
            )
          })}
        </div>
        {need && (
          <Sizer
            key={need.id + unit + (need.id === asked && size ? size.width + 'x' + size.height : '')}
            need={need}
            unit={unit}
            create={create}
            size={need.id === asked ? size : undefined}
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
      <button type="button" className="icon-button welcome-close" aria-label="Close the start screen" title="Close" onClick={close}>
        <X size={16} />
      </button>
    </section>
  )
}
