import { ArrowRight, Boxes, Check, CircleAlert, DoorClosed, DoorOpen, Eye, EyeOff, Home, Palette, Ruler, Scaling, Weight } from 'lucide-react'
import { type ReactNode, useMemo, useRef, useState } from 'react'
import { contents } from '../../contents'
import { Drawing, type Fronts } from '../../Drawing'
import type { Reporter, Unit } from '../../fields'
import { lookOf } from '../../look'
import { fmt, type Issue, type Look, type Option, type Project, type Result, type Style } from '../../model'
import type { Need } from '../../needs'
import { balance, bends, type Fill, verdicts } from '../../physics'
import { isSolid, KINDS, type Site, siteOf } from '../../room'
import { solve } from '../../solver'
import { FURNITURE } from '../../view3d/names'
import type { DragPhase, RoomView } from '../../view3d/Viewport3D'
import { plural } from '../panels'
import { dragged, placed } from '../roomEdit'
import { ErrorBoundary } from '../ErrorBoundary'
import { InsideTab } from './InsideTab'
import { LookTab } from './LookTab'
import { RoomTab } from './RoomTab'
import { type Change, SizeTab } from './SizeTab'
import { StrengthTab, type Tugged } from './StrengthTab'

const TABS = [
  { id: 'size', label: 'Size', icon: Scaling },
  { id: 'room', label: 'Room', icon: Home },
  { id: 'inside', label: 'Inside', icon: Boxes },
  { id: 'look', label: 'Look', icon: Palette },
  { id: 'strength', label: 'Strength', icon: Weight }
] as const
type Tab = (typeof TABS)[number]['id']

type Props = {
  project: Project
  result: Result
  change: Change
  setLook: (look: Look) => void
  need: Need | undefined
  /** What the finished piece has room for, in words. */
  holds: string
  unit: Unit
  missing: Reporter
  fronts: Fronts
  setFronts: (fronts: Fronts) => void
  showItems: boolean
  setShowItems: (show: boolean) => void
  itemWord: string
  bay: number
  setBay: (bay: number) => void
  convert: (doors: Style) => void
  next: () => void
  /** A preview that has to be answered first, shown over the options. */
  ask?: ReactNode
}

/** Why it cannot be built, without the workshop's words: those wait for step 2. */
function plainly({ reason, limit, field }: Issue, unit: Unit): string {
  const size = typeof limit === 'number' ? fmt(unit === 'cm' ? limit / 10 : limit) + ' ' + unit : ''
  if (/^Available .* in the measured space$/.test(reason))
    return field === 'height' ? 'It is taller than the room allows. Up to ' + size + ' fits.' : 'There is less room than that: ' + size + '.'
  if (/^Minimum .* for this construction$/.test(reason))
    return 'It is too small to build: at least ' + size + ' ' + (field === 'height' ? 'tall' : field === 'depth' ? 'deep' : 'wide') + '.'
  if (reason.startsWith('Saw blank')) return 'One of its boards is longer than a sheet of wood you can buy.'
  return reason.replace(/\bbay\b/g, 'column').replace(/^Bay\b/, 'Column')
}
const listed = (words: string[]) => (words.length > 1 ? words.slice(0, -1).join(', ') + ' and ' + words.at(-1) : words[0])

/** What an option would change, the way a person would say it. */
function optionText(option: Option, unit: Unit): string {
  const size = (v: string | number) => fmt(unit === 'cm' ? Number(v) / 10 : Number(v)) + ' ' + unit
  // Several things covered, or kept clear, at once are said together.
  const kinds = (words: 'over' | 'keep') => option.changes.flatMap(c => KINDS.filter(k => k.name === c.key && k[words] === c.to && !isSolid(k)).map(k => k.the))
  const [covered, kept] = [kinds('over'), kinds('keep')]
  const text = option.changes
    .filter(c => !KINDS.some(k => k.name === c.key && !isSolid(k)))
    .map(c => {
      const solid = KINDS.find(k => k.name === c.key)
      if (solid) return (c.to === solid.over ? 'build around ' : 'stop at ') + solid.the
      if (c.key === 'width' || c.key === 'height' || c.key === 'depth') return size(c.to) + ' ' + { width: 'wide', height: 'tall', depth: 'deep' }[c.key]
      if (c.key === 'Distance from the left') return 'move it: ' + size(c.to) + ' from the left end of the wall'
      if (c.key === 'doors') return c.to === 'none' ? 'no doors' : c.to + ' doors'
      if (c.key === 'bays') return plural(Number(c.to), 'column')
      if (c.key === 'levels') return plural(Number(c.to), 'level')
      if (c.key === 'Track mounting') return 'one pair of sliding doors per column'
      if (/position|mounting height/.test(c.key))
        return 'move ' + c.key.replace(/^Bay \d+ /, '').replace(/ shelf position| mounting height/, '') + ' to ' + size(c.to)
      if (/levels$/.test(c.key)) return c.key.replace('Bay', 'column').replace('levels', '') + 'with ' + plural(Number(c.to), 'level')
      if (c.unit === 'mm') return c.key + ' ' + size(c.to)
      return String(c.to).toLowerCase()
    })
  if (covered.length) text.push('cover ' + listed(covered) + ', with a way to reach ' + (covered.length > 1 ? 'them' : 'it'))
  if (kept.length) text.push('keep ' + listed(kept) + ' clear')
  const all = [...new Set(text)].slice(0, 3).join(', ')
  return all.charAt(0).toUpperCase() + all.slice(1)
}

/**
 * Step 1: the finished piece in its room. Only what can be seen is asked here; everything about boards,
 * joints and stock waits for step 2.
 */
export function DesignPhase(props: Props) {
  const {
    project,
    result,
    change,
    setLook,
    need,
    holds,
    unit,
    missing,
    fronts,
    setFronts,
    showItems,
    setShowItems,
    itemWord,
    bay,
    setBay,
    convert,
    next,
    ask
  } = props
  const intent = project.intent
  const wall = intent.form === 'wall'
  // The picture follows what was asked for, even while it cannot be built, so nothing jumps while it is dragged.
  const broken = result.requested.issues.length > 0
  const design = useMemo(() => {
    const asked = result.requested
    if (asked.parts.length || !asked.intent.site) return asked.parts.length || !result.options[0] ? asked : result.options[0].design
    // With no room left for a case the furniture is still shown where it was put, through whatever is in its way.
    const free = solve({ ...asked.intent, site: { ...asked.intent.site, things: [] } }).requested
    return free.parts.length ? { ...free, intent: asked.intent, setting: asked.setting } : asked
  }, [result])
  const [tab, setTab] = useState<Tab>('size')
  const [thing, setThing] = useState('')
  const [sizes, setSizes] = useState(true)
  const [fill, setFill] = useState<Fill>('normal')
  const [bending, setBending] = useState(false)
  const [fixed, setFixed] = useState(false)
  const [tugged, setTugged] = useState<Tugged>('')
  const [pulls, setPulls] = useState(0)
  /** Said until the picture is first touched. */
  const [hint, setHint] = useState(true)
  const panel = useRef<HTMLDivElement>(null)

  const look = useMemo(() => lookOf(project), [project])
  const load = useMemo(() => (need && need.id !== 'custom' ? { many: need.stuff, kg: need.load } : undefined), [need])
  const strength = tab === 'strength'
  const bent = useMemo(() => (strength && bending ? bends(design, fill, load) : undefined), [strength, bending, design, fill, load])
  const said = useMemo(() => (strength ? verdicts(design, fill, load) : []), [strength, design, fill, load])
  const weight = useMemo(() => (strength ? balance(design, fill, load) : null), [strength, design, fill, load])
  const filled = showItems && !(strength && fill === 'empty')
  const items = useMemo(() => (need && filled && design.intent.form === 'case' ? contents(design, need.id) : undefined), [need, filled, design])

  const open = (id: Tab) => {
    setTab(id)
    if (id !== 'room') setThing('')
    panel.current?.scrollTo({ top: 0 })
  }
  const pick = (id: string) => {
    setThing(id)
    if (id) {
      setTab('room')
      panel.current?.scrollTo({ top: 0 })
    }
  }
  /** One drag is one undo step: the first move starts it and the rest join it. */
  const drag = useRef<{ from: Site; moved: boolean } | null>(null)
  const onMove = (id: string, by: { along: number; up: number }, phase: DragPhase) => {
    const site = siteOf(intent)
    if (phase === 'step') change(id === FURNITURE ? placed(intent, site.x + by.along) : dragged(intent, site, id, by, true), 'new')
    else if (phase === 'start') drag.current = { from: site, moved: false }
    else if (phase === 'end') drag.current = null
    else if (drag.current) {
      const { from, moved } = drag.current
      drag.current.moved = true
      change(id === FURNITURE ? placed({ ...intent, site: from }, from.x + by.along, true) : dragged(intent, from, id, by), moved ? 'join' : 'new')
    }
  }
  const latest = useRef({ onMove, pick, setBay, setTab, tab })
  latest.current = { onMove, pick, setBay, setTab, tab }
  const handlers = useMemo(
    () => ({
      onThing: (id: string) => latest.current.pick(id),
      onBay: (n: number, door: boolean) => {
        latest.current.setBay(n)
        // A click on a door opens it; a click on the inside asks to change it.
        if (!door && latest.current.tab !== 'strength' && latest.current.tab !== 'look') {
          latest.current.setTab('inside')
          latest.current.pick('')
        }
      },
      onNothing: () => latest.current.pick(''),
      onMove: (id: string, by: { along: number; up: number }, phase: DragPhase) => latest.current.onMove(id, by, phase),
      onTugged: (how: Tugged) => setTugged(how)
    }),
    []
  )
  const room: RoomView = { ...handlers, look, thing, sizes, cm: unit === 'cm', bends: bent, tug: { count: pulls, balance: weight, fixed } }
  const doors = design.doors.length > 0
  const reasons = [...new Set(result.requested.issues.map(x => plainly(x, unit)))]
  const shared = { intent, design, change, unit, missing }
  const boards = plural(design.parts.length, 'board')
  return (
    <main className="design">
      <div className="design-main">
        <section className="panel room-stage" aria-label="Your room in 3D">
          <div className="room-toolbar">
            {doors && (
              <button type="button" className="tool" onClick={() => setFronts(fronts === 'open' ? 'closed' : 'open')}>
                {fronts === 'open' ? <DoorClosed size={16} /> : <DoorOpen size={16} />}
                <span>{fronts === 'open' ? 'Close doors' : 'Open doors'}</span>
              </button>
            )}
            {need && !wall && (
              <button
                type="button"
                className="tool"
                onClick={() => {
                  setShowItems(!showItems)
                  // Behind closed doors the things would not show: the doors open to show them.
                  if (!showItems && fronts === 'closed' && doors) setFronts('open')
                }}
              >
                {showItems ? <EyeOff size={16} /> : <Eye size={16} />}
                <span>{(showItems ? 'Hide ' : 'Show ') + itemWord}</span>
              </button>
            )}
            <button type="button" className="tool" aria-pressed={sizes} onClick={() => setSizes(!sizes)}>
              <Ruler size={16} />
              <span>Sizes</span>
            </button>
          </div>
          <div className="room-view" data-view="room" onPointerDown={() => setHint(false)}>
            <ErrorBoundary label="The picture" resetKey={design}>
              <Drawing interactive design={design} view="assembly" fronts={fronts === 'hidden' ? 'closed' : fronts} bay={bay} items={items} room={room} />
            </ErrorBoundary>
          </div>
          {hint && <p className="room-hint">Drag to look around. Drag or tap what is on the wall.</p>}
        </section>
      </div>
      <aside className="panel design-panel" aria-label="Design options">
        <div className="design-tabs" role="group" aria-label="What to change">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button type="button" key={id} aria-pressed={tab === id} onClick={() => open(id)}>
              <Icon size={18} />
              {id === 'inside' && wall ? 'Shelves' : label}
            </button>
          ))}
        </div>
        <div className="design-options" ref={panel}>
          {ask}
          {broken && !ask && (
            <section className="fix-card" role="status" aria-label="What is in the way">
              <h3>
                <CircleAlert size={17} /> This cannot be built yet
              </h3>
              {reasons.slice(0, 2).map(reason => (
                <p key={reason}>{reason}</p>
              ))}
              {result.options.length > 0 && (
                <>
                  <h4>{result.options.length > 1 ? 'Pick a way to solve it' : 'This solves it'}</h4>
                  {result.options.map(option => (
                    <button type="button" className="button" key={JSON.stringify(option.changes)} onClick={() => change(option.design.intent)}>
                      <Check size={15} /> {optionText(option, unit)}
                    </button>
                  ))}
                </>
              )}
            </section>
          )}
          {tab === 'size' && <SizeTab {...shared} convert={convert} />}
          {tab === 'room' && <RoomTab {...shared} thing={thing} pick={pick} />}
          {tab === 'inside' && (wall ? <SizeTab {...shared} convert={convert} /> : <InsideTab {...shared} bay={bay} setBay={setBay} />)}
          {tab === 'look' && <LookTab look={look} setLook={setLook} doors={doors} />}
          {tab === 'strength' && (
            <StrengthTab
              design={design}
              fill={fill}
              setFill={to => {
                setFill(to)
                setTugged('')
              }}
              bending={bending}
              setBending={on => {
                setBending(on)
                // Behind closed doors nothing would be seen of it.
                if (on && fronts === 'closed' && doors) setFronts('open')
              }}
              verdicts={said}
              balance={weight}
              fixed={fixed}
              setFixed={on => {
                setFixed(on)
                setTugged('')
              }}
              pull={() => {
                setTugged('')
                setPulls(n => n + 1)
              }}
              tugged={tugged}
            />
          )}
        </div>
        <div className="design-next">
          <p>
            {broken ? (
              'Solve what is in the way first.'
            ) : (
              <>
                <strong>{holds ? 'Room for ' + holds : boards}</strong>
                <small>
                  {holds ? boards : ''}
                  {design.cases ? (holds ? ' in ' : ' In ') + plural(design.cases.length, 'case') + ' you can carry' : ''}
                </small>
              </>
            )}
          </p>
          <button type="button" className="button primary" onClick={next}>
            Next: cut list <ArrowRight size={16} />
          </button>
        </div>
      </aside>
    </main>
  )
}
