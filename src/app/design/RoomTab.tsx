import { ArrowLeft, Check, ChevronDown, Copy, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { KindIcon } from '../../art/kinds'
import { withCeilingHeight } from '../../ceiling'
import { CeilingControls } from '../../Controls'
import { FieldGrid, NumberField, Toggle } from '../../fields'
import { fmt, type Met } from '../../model'
import { inWall, isSolid, kindInfo, KINDS, reveal, siteOf, type Thing, type ThingKind, type WallSide } from '../../room'
import { added, chosen, copied, edited, endWalls, placed, removed, roomWith, sloped, spanOf, wallLength } from '../roomEdit'
import { FillChips, Pick, type TabProps } from './SizeTab'

type Ends = 'free' | 'left' | 'right' | 'both'
const ENDS: { id: Ends; label: string; path: string }[] = [
  { id: 'free', label: 'Open wall', path: 'M12 8h16v18H12zM3 26h34' },
  { id: 'left', label: 'Wall on left', path: 'M6 4v22M3 4v22M6 8h16v18H6zM3 26h34' },
  { id: 'right', label: 'Wall on right', path: 'M34 4v22M37 4v22M18 8h16v18H18zM3 26h34' },
  { id: 'both', label: 'Both sides', path: 'M6 4v22M3 4v22M34 4v22M37 4v22M6 8h28v18H6zM3 26h34' }
]
const WHAT: Record<Met['state'], string> = { away: 'Not in the way', clear: 'Left clear', reach: 'Covered, in reach', around: 'Built around' }
/** The order people look for things in: what nearly every wall has comes first. */
const ORDER: ThingKind[] = ['socket', 'radiator', 'water', 'switch', 'column', 'wall', 'window', 'door', 'pipe', 'beam', 'vent', 'meter']
const palette = ORDER.map(kind => KINDS.find(k => k.kind === kind)!)

/** The room: how long the wall is, what closes it and everything on it that the furniture has to respect. */
export function RoomTab({ intent: i, design, change, unit, missing, thing, pick }: TabProps & { thing: string; pick: (id: string) => void }) {
  const s = siteOf(i)
  const chosen = s.things.find(t => t.id === thing)
  const ends: Ends = s.left ? (s.right ? 'both' : 'left') : s.right ? 'right' : 'free'
  const met = (id: string) => design.setting?.met.find(m => m.thing.id === id)
  const name = (t: Thing) => {
    const same = s.things.filter(x => x.kind === t.kind)
    return kindInfo(t.kind).name + (same.length > 1 ? ' ' + (same.indexOf(t) + 1) : '')
  }
  if (chosen)
    return (
      <ThingCard
        {...{ intent: i, design, change, unit, missing }}
        key={chosen.id}
        thing={chosen}
        name={name(chosen)}
        met={met(chosen.id)}
        back={() => pick('')}
        pick={pick}
      />
    )
  return (
    <>
      <section className="design-group">
        <h3>Where does it go?</h3>
        <Pick
          label="Walls beside the furniture"
          options={ENDS}
          value={ends}
          onPick={id => change(endWalls(i, id === 'left' || id === 'both', id === 'right' || id === 'both'))}
        />
        <FieldGrid>
          <NumberField label="Length of the wall" value={s.width} onChange={width => change(wallLength(i, width))} unit={unit} missing={missing} />
          <NumberField
            label="Ceiling height"
            value={s.height}
            onChange={height =>
              change(
                i.ceiling.slope === 'back' && i.ceiling.beyond === 'level'
                  ? { ...roomWith(i, { height }), ceiling: withCeilingHeight(i.ceiling, height) }
                  : roomWith(i, { height })
              )
            }
            unit={unit}
            missing={missing}
          />
        </FieldGrid>
        <FillChips intent={i} change={change} unit={unit} />
        {s.width - spanOf(i) > 1 && (
          <NumberField label="Furniture starts, from the left end" value={s.x} onChange={x => change(placed(i, x))} unit={unit} missing={missing} />
        )}
      </section>
      <section className="design-group">
        <h3>What is on the wall?</h3>
        <p className="hint">Tap to add it, then drag it into place in the picture.</p>
        <div className="palette" role="group" aria-label="Add to the room">
          {palette.map(k => (
            <button
              type="button"
              key={k.kind}
              title={k.hint}
              aria-label={'Add ' + k.a}
              disabled={s.things.length >= 40}
              onClick={() => {
                const { patch, id } = added(i, k.kind)
                change(patch)
                pick(id)
              }}
            >
              <KindIcon kind={k.kind} size={24} />
              {k.name}
            </button>
          ))}
        </div>
        {s.things.length > 0 && (
          <ul className="thing-list" aria-label="In the room">
            {s.things.map(t => {
              const m = met(t.id)
              return (
                <li key={t.id}>
                  <button type="button" onClick={() => pick(t.id)}>
                    <KindIcon kind={t.kind} size={20} />
                    <span>
                      <strong>{name(t)}</strong>
                      <small>{m ? WHAT[m.state] : 'In the room'}</small>
                    </span>
                    {m?.warn && <TriangleAlert size={16} className="warn" />}
                    <ChevronDown size={16} className="go" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      <section className="design-group">
        <Toggle
          label="Skirting board"
          checked={s.skirting.height > 0}
          onChange={() => change(roomWith(i, { skirting: { ...s.skirting, height: s.skirting.height > 0 ? 0 : 70 } }))}
          detail="The board along the foot of the wall. It keeps furniture off the wall."
        />
        {s.skirting.height > 0 && (
          <>
            <FieldGrid>
              <NumberField
                label="Its height"
                value={s.skirting.height}
                onChange={height => change(roomWith(i, { skirting: { ...s.skirting, height } }))}
                unit={unit}
                missing={missing}
              />
              <NumberField
                label="Its thickness"
                value={s.skirting.depth}
                onChange={depth => change(roomWith(i, { skirting: { ...s.skirting, depth } }))}
                unit={unit}
                missing={missing}
              />
            </FieldGrid>
            <Toggle
              label="Cut it away behind the furniture"
              checked={s.skirting.cut}
              onChange={() => change(roomWith(i, { skirting: { ...s.skirting, cut: !s.skirting.cut } }))}
              detail={s.skirting.cut ? 'The furniture stands flat against the wall' : 'The furniture stands in front of it or over it'}
            />
          </>
        )}
      </section>
      <details className="disclosure design-group more-room" open={i.ceiling.slope === 'back' || undefined}>
        <summary>
          Sloped ceiling, narrow room <ChevronDown size={15} />
        </summary>
        <NumberField label="Free floor out from the wall" value={s.depth} onChange={depth => change(roomWith(i, { depth }))} unit={unit} missing={missing} />
        <p className="hint">To the wall or bed opposite. It shows whether doors can open and you can still walk past.</p>
        <CeilingControls i={i} update={change} unit={unit} missing={missing} design={design} />
      </details>
    </>
  )
}

const SIDES: { id: WallSide; label: string }[] = [
  { id: 'left', label: 'Left wall' },
  { id: 'back', label: 'Back wall' },
  { id: 'right', label: 'Right wall' },
  { id: 'slope', label: 'Slope' }
]

/**
 * A window or door seen from above, cut through its wall: how thick the wall is, and how far in from the room
 * side the frame (or the door leaf) stands.
 */
function RevealDiagram({ thing: t }: { thing: Thing }) {
  const { wall, set } = reveal(t)
  const [top, band] = [22, 50]
  const k = band / wall
  const room = top + band
  const frame = Math.max(3, t.depth * k)
  const y = room - set * k - frame
  const door = t.kind === 'door'
  const roof = t.on === 'slope'
  return (
    <svg
      className="ceiling-diagram reveal-diagram"
      viewBox="0 0 300 98"
      role="img"
      aria-label={(roof ? 'Roof' : 'Wall') + ' ' + fmt(wall) + ' mm thick, frame ' + fmt(set) + ' mm in from the room side'}
    >
      <rect className="room" x="0" y={room} width="300" height={98 - room} />
      <path className="wall" d={`M14 ${top}H104V${room}H14ZM196 ${top}H286V${room}H196Z`} />
      <path className="shell" d={`M14 ${top}H104V${room}H14M286 ${top}H196V${room}H286`} />
      <rect className="piece" x="104" y={y} width="92" height={frame} />
      {door ? (
        <path className="shell" d={`M104 ${y + frame}A58 58 0 0 0 162 ${y + frame + 58}`} />
      ) : (
        <line className="glass" x1="108" x2="192" y1={y + frame / 2} y2={y + frame / 2} />
      )}
      <path className="measure" d={`M292 ${top}V${room}M288 ${top}H296M288 ${room}H296`} />
      <text x="290" y={top - 6} textAnchor="end">
        {fmt(wall)}
      </text>
      {set > 0 ? (
        <>
          <path className="measure" d={`M86 ${y + frame}V${room}`} />
          <text x="82" y={(y + frame + room) / 2 + 4} textAnchor="end">
            {fmt(set)}
          </text>
        </>
      ) : null}
      <text className="caption" x="8" y={top - 7} textAnchor="start">
        outside
      </text>
      <text className="caption" x="8" y="92" textAnchor="start">
        room
      </text>
    </svg>
  )
}
/** One thing in the room: what the furniture does about it, where it is and how big. */
function ThingCard({
  intent: i,
  change,
  unit,
  missing,
  thing: t,
  name,
  met,
  back,
  pick
}: TabProps & { thing: Thing; name: string; met: Met | undefined; back: () => void; pick: (id: string) => void }) {
  const k = kindInfo(t.kind)
  const s = siteOf(i)
  const set = (patch: Partial<Thing>) => change(edited(i, t.id, patch))
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])
  const field = (label: string, key: 'at' | 'y' | 'width' | 'height' | 'depth') => (
    <NumberField label={label} value={t[key]} onChange={v => set({ [key]: v })} unit={unit} missing={missing} />
  )
  const full = t.height === 0
  const right = Math.round(s.width - t.at - t.width)
  const along = t.on === 'back' || t.on === 'slope'
  const roof = t.on === 'slope'
  const walled = inWall(t)
  const sides = SIDES.filter(side => side.id !== 'slope' || (t.kind === 'window' && (roof || sloped(i))))
  const { wall, set: setIn } = reveal(t)
  return (
    <section className="design-group thing-card" aria-label={name}>
      <button type="button" className="text-button" onClick={back}>
        <ArrowLeft size={15} /> Back to the room
      </button>
      <div className="thing-heading">
        <span className="thing-icon">
          <KindIcon kind={t.kind} size={24} />
        </span>
        <div>
          <h3 ref={heading} tabIndex={-1}>
            {name}
          </h3>
          <small>{k.hint}</small>
        </div>
      </div>
      {k.mayCover && (
        <>
          <h4>What should the furniture do?</h4>
          <div className="keep-cover" role="group" aria-label="What the furniture does about it">
            <button type="button" aria-pressed={!t.cover} onClick={() => change(chosen(i, t.id, false))}>
              <svg viewBox="0 0 48 30" aria-hidden="true">
                <path d="M2 28h44M3 4h14v24H3zM31 4h14v24H31z" />
                <path className="it" d={isSolid(t) ? 'M19 2h10v26H19z' : 'M20 13h8v8h-8z'} />
              </svg>
              {k.keep}
            </button>
            <button type="button" aria-pressed={t.cover} onClick={() => change(chosen(i, t.id, true))}>
              <svg viewBox="0 0 48 30" aria-hidden="true">
                <path d={isSolid(t) ? 'M2 28h44M3 4h42v24H3zM19 4v24M29 4v24' : 'M2 28h44M3 4h42v24H3z'} />
                <path className="it" d={isSolid(t) ? 'M21 2h6v26h-6z' : 'M20 13h8v8h-8z'} />
              </svg>
              {k.over}
            </button>
          </div>
        </>
      )}
      {met?.note && (
        <p className={'met-note' + (met.warn ? ' warn' : '')} aria-live="polite">
          {met.warn && <TriangleAlert size={15} />}
          <span>{met.note.replace(/\bbay (\d+)/g, 'column $1 from the left')}</span>
        </p>
      )}
      <h4>Where is it?</h4>
      {t.kind !== 'beam' && t.kind !== 'wall' && t.kind !== 'column' && (
        <div className="segmented wall-side" role="group" aria-label="Which wall it is on">
          {sides.map(side => (
            <button type="button" key={side.id} aria-pressed={t.on === side.id} onClick={() => set({ on: side.id })}>
              {side.label}
            </button>
          ))}
        </div>
      )}
      <FieldGrid>
        {field(along ? 'From the left end' : 'Out from the corner', 'at')}
        {along ? (
          <NumberField label="From the right end" value={right} onChange={v => set({ at: s.width - t.width - v })} unit={unit} missing={missing} />
        ) : (
          field('Up from the floor', 'y')
        )}
      </FieldGrid>
      {along && !full && t.kind !== 'door' && field(roof ? 'Bottom edge, up from the floor' : 'Up from the floor', 'y')}
      <h4>How big is it?</h4>
      <FieldGrid>
        {field('Width', 'width')}
        {walled ? field(roof ? 'Length up the slope' : 'Height', 'height') : field('Sticks out', 'depth')}
      </FieldGrid>
      {!full && !walled && field('Height', 'height')}
      {walled && (
        <>
          <h4>{roof ? 'In the roof' : 'In the wall'}</h4>
          <FieldGrid>
            <NumberField label={roof ? 'Roof thickness' : 'Wall thickness'} value={wall} onChange={v => set({ wall: v })} unit={unit} missing={missing} />
            <NumberField
              label={t.kind === 'door' ? 'Door set in from the room' : 'Frame set in from the room'}
              value={setIn}
              onChange={v => set({ set: v })}
              unit={unit}
              missing={missing}
            />
          </FieldGrid>
          <RevealDiagram thing={t} />
          <p className="hint">
            {t.kind === 'door'
              ? 'How far in from the room side of the wall the door sits: 0 when it is flush with the room side.'
              : 'How far in from the room side the window frame sits: 0 when it is flush with the room side, the wall thickness less the frame when it is flush outside.'}
          </p>
        </>
      )}
      {(t.kind === 'column' || t.kind === 'pipe') && (
        <Toggle
          label="Reaches the ceiling"
          checked={full}
          onChange={() => set({ height: full ? Math.min(1000, s.height) : 0, y: full ? t.y : 0 })}
          detail={full ? fmt(s.height) + ' mm, floor to ceiling' : undefined}
        />
      )}
      <div className="design-actions">
        <button type="button" className="button primary" onClick={back}>
          <Check size={15} /> Done
        </button>
        <button
          type="button"
          className="button"
          onClick={() => {
            const { patch, id } = copied(i, t.id)
            change(patch)
            pick(id)
          }}
        >
          <Copy size={15} /> Add another
        </button>
        <button
          type="button"
          className="button danger"
          onClick={() => {
            change(removed(i, t.id))
            back()
          }}
        >
          <Trash2 size={15} /> Remove
        </button>
      </div>
    </section>
  )
}
