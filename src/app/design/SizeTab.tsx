import { useRef } from 'react'
import { Copy, Grid2X2, Plus, Trash2 } from 'lucide-react'
import { NumberField, type Reporter, type Unit } from '../../fields'
import { fmt, SETBACK, type Base, type Design, type Intent, type Shelf, type Style } from '../../model'
import { type Site, siteOf, spaces, type Space } from '../../room'
import { ceilingFill } from '../../solver'
import { insertShelf, standOn } from '../edit'
import { fills, filled, reach, resized, roomToFill, spanOf, tallest } from '../roomEdit'
import type { Merge } from '../useProject'

export type Change = (patch: Partial<Intent>, merge?: Merge) => void
export type TabProps = { intent: Intent; design: Design; change: Change; unit: Unit; missing: Reporter }

/** A size as a number to type and a slider to play with. One pull on the slider is one undo step. */
function SizeField({
  label,
  value,
  range: [low, high],
  onChange,
  unit,
  missing
}: {
  label: string
  value: number
  range: [number, number]
  onChange: (mm: number, merge?: Merge) => void
  unit: Unit
  missing: Reporter
}) {
  const top = Math.max(high, Math.ceil(value / 10) * 10)
  const pulled = useRef(false)
  return (
    <div className="size-field">
      <NumberField label={label} value={value} onChange={mm => onChange(mm)} unit={unit} missing={missing} />
      <input
        type="range"
        aria-label={label + ', slider'}
        min={low}
        max={top}
        step={10}
        value={Math.min(top, Math.max(low, value))}
        onPointerDown={() => {
          pulled.current = false
        }}
        onKeyDown={() => {
          pulled.current = false
        }}
        onChange={e => {
          onChange(Number(e.currentTarget.value), pulled.current ? 'join' : 'new')
          pulled.current = true
        }}
      />
    </div>
  )
}

/** One-tap sizes: each clear stretch of wall, by what it runs between. */
export function FillChips({ intent, change, unit }: { intent: Intent; change: Change; unit: Unit }) {
  const open = roomToFill(intent)
  const show = (mm: number) => fmt(unit === 'cm' ? mm / 10 : mm) + ' ' + unit
  if (!open.length) return null
  const s: Site = siteOf(intent)
  const whole = (space: Space) => space.x === 0 && space.width === s.width
  return (
    <div className="chips" role="group" aria-label="Fill a space on the wall">
      {open.map(space => (
        <button
          type="button"
          key={space.x + '/' + space.width}
          className="chip"
          aria-pressed={fills(intent, space)}
          onClick={() => change(filled(intent, space))}
          title={'From ' + space.from + ' to ' + space.to}
        >
          <b>{whole(space) ? (s.left && s.right ? 'Wall to wall' : 'The whole wall') : 'From ' + space.from + ' to ' + space.to}</b>
          <span>{show(space.width)}</span>
        </button>
      ))}
    </div>
  )
}

const DOORS: { id: Style; label: string; path: string }[] = [
  { id: 'none', label: 'Open', path: 'M4 4h32v24H4zM4 12h32M4 20h32M20 4v24' },
  { id: 'hinged', label: 'Hinged', path: 'M4 4h32v24H4zM20 4v24M17.5 14v5M22.5 14v5' },
  { id: 'sliding', label: 'Sliding', path: 'M4 4h32v24H4zM22 4v24M18 4v24M8 14v5M32 14v5' }
]
const STANDS: { id: Base['kind']; label: string; path: string }[] = [
  { id: 'floor', label: 'Floor', path: 'M8 4h24v22H8zM3 26h34' },
  { id: 'plinth', label: 'Plinth', path: 'M8 4h24v17H8zM11 21h18v5H11zM3 26h34' },
  { id: 'feet', label: 'Legs', path: 'M8 4h24v17H8zM11 21v5M29 21v5M9 26h4M27 26h4M3 28.5h34' }
]
export function Pick<T extends string>({
  label,
  options,
  value,
  onPick
}: {
  label: string
  options: { id: T; label: string; path: string }[]
  value: T | undefined
  onPick: (id: T) => void
}) {
  return (
    <div className="picks" role="group" aria-label={label}>
      {options.map(o => (
        <button type="button" key={o.id} className="pick" aria-pressed={value === o.id} onClick={() => onPick(o.id)}>
          <svg viewBox="0 0 40 32" aria-hidden="true">
            <path d={o.path} />
          </svg>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** How big it is, what closes it and what it stands on. */
export function SizeTab({ intent: i, design, change, unit, missing, convert }: TabProps & { convert: (doors: Style) => void }) {
  if (i.form === 'wall') return <BoardSizes {...{ intent: i, design, change, unit, missing, convert }} />
  const s = siteOf(i)
  const room = i.ceiling.slope === 'back' ? (ceilingFill(i) ?? 0) : tallest(i)
  const up = Math.min(room, reach(i))
  const under = i.ceiling.slope === 'back' && up > 0
  const closed = s.right && s.left
  const show = (mm: number) => fmt(unit === 'cm' ? mm / 10 : mm) + ' ' + unit
  const base = (kind: Base['kind']) =>
    change(standOn(i, { ...i.base, kind, setback: Object.values(SETBACK).includes(i.base.setback) ? SETBACK[kind] : i.base.setback }))
  return (
    <>
      <section className="design-group">
        <h3>How big?</h3>
        <SizeField
          label="Width"
          value={i.width}
          range={[300, closed && s.measured ? s.width : 4000]}
          onChange={(width, merge) => change(resized(i, { width }), merge)}
          unit={unit}
          missing={missing}
        />
        <FillChips intent={i} change={change} unit={unit} />
        <SizeField
          label="Height"
          value={i.height}
          range={under ? [Math.min(300, up), up] : [300, Math.max(up, 2400)]}
          onChange={(height, merge) => change(resized(i, { height }), merge)}
          unit={unit}
          missing={missing}
        />
        {under && design.height < i.height - 1 && <p className="hint">The sloped ceiling keeps it at {show(design.height)}.</p>}
        {up >= (under ? 200 : 600) && Math.abs(up - i.height) > 1 && (
          <div className="chips">
            <button type="button" className="chip" onClick={() => change({ height: up })}>
              <b>{up < room ? 'As high as boards reach' : under && i.ceiling.top === 'flat' ? 'Shelf on top, as high as fits' : 'Up to the ceiling'}</b>
              <span>{show(up)}</span>
            </button>
          </div>
        )}
        <SizeField
          label="Depth"
          value={i.depth}
          range={[150, 800]}
          onChange={(depth, merge) => change(resized(i, { depth }), merge)}
          unit={unit}
          missing={missing}
        />
      </section>
      <section className="design-group">
        <h3>Doors</h3>
        <Pick label="Doors" options={DOORS} value={i.doors} onPick={doors => change({ doors })} />
      </section>
      <section className="design-group">
        <h3>It stands on</h3>
        <Pick label="What it stands on" options={STANDS} value={i.base.kind} onPick={base} />
      </section>
    </>
  )
}

/** Boards on the wall: how wide and deep they are and how high each one hangs. */
function BoardSizes({ intent: i, design, change, unit, missing, convert }: TabProps & { convert: (doors: Style) => void }) {
  const first = i.shelves[0]
  const each = (patch: Partial<Shelf>) => change({ shelves: i.shelves.map(s => (s.reuse ? s : { ...s, ...patch })) })
  const open = spaces(siteOf(i), Math.max(0, ...i.shelves.map(s => s.y)))
  return (
    <>
      <section className="design-group">
        <h3>How big?</h3>
        {first && (
          <>
            <SizeField
              label="Width"
              value={spanOf(i)}
              range={[200, 2400]}
              onChange={(width, merge) => change({ shelves: i.shelves.map(s => (s.reuse ? s : { ...s, width })) }, merge)}
              unit={unit}
              missing={missing}
            />
            {open.length > 0 && <FillChips intent={i} change={change} unit={unit} />}
            <SizeField
              label="Depth"
              value={first.depth}
              range={[100, 500]}
              onChange={(depth, merge) => change({ shelves: i.shelves.map(s => (s.reuse ? s : { ...s, depth })) }, merge)}
              unit={unit}
              missing={missing}
            />
          </>
        )}
      </section>
      <section className="design-group">
        <h3>How high does each one hang?</h3>
        {[...i.shelves]
          .sort((a, b) => b.y - a.y)
          .map((s, n) => (
            <div className="board-row" key={s.id}>
              <NumberField
                label={'Shelf ' + (i.shelves.length - n) + ', from the floor'}
                value={s.y}
                onChange={y => change({ shelves: i.shelves.map(x => (x.id === s.id ? { ...x, y } : x)) })}
                unit={unit}
                missing={missing}
              />
              {i.shelves.length > 1 && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={'Remove shelf ' + (i.shelves.length - n)}
                  onClick={() => change({ shelves: i.shelves.filter(x => x.id !== s.id) })}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
        <div className="design-actions">
          <button type="button" className="button" disabled={i.shelves.length >= 12} onClick={() => change(insertShelf(i, design))}>
            <Plus size={16} /> Add a shelf
          </button>
          {i.shelves.length > 1 && (
            <button type="button" className="button" onClick={() => each({ width: first.width, depth: first.depth })}>
              <Copy size={15} /> Make them all alike
            </button>
          )}
        </div>
      </section>
      <section className="design-group">
        <h3>Want sides and a back?</h3>
        <p className="hint">Keep these shelves and build a case round them.</p>
        <div className="design-actions">
          <button type="button" className="button" onClick={() => convert('none')}>
            <Grid2X2 size={15} /> Make a bookcase
          </button>
          <button type="button" className="button" onClick={() => convert('hinged')}>
            Make a cabinet
          </button>
        </div>
      </section>
    </>
  )
}
