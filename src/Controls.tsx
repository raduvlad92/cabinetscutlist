import { Box, ChevronDown, Copy, LayoutTemplate, LockKeyhole, Plus, Settings2, Trash2, UnlockKeyhole, X } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import {
  defaultIntent,
  fmt,
  parseLength,
  round,
  SETBACK,
  type Base,
  type BayRule,
  type Ceiling,
  type Design,
  type Intent,
  type Lock,
  type Mode,
  type Shelf,
  type Style
} from './model'
import { ceilingAt, ceilingProfile, ceilingValid } from './ceiling'
import { ceilingFill } from './solver'
import { spaceEvenly, standOn } from './app/edit'
import { markTyping } from './app/useProject'
import { references, recipe } from './catalogue'

export type Unit = 'mm' | 'cm'
type Reporter = (id: string, label: string | null) => void
type FieldProps = {
  label: string
  value: number
  onChange: (value: number) => void
  missing: Reporter
  unit?: Unit | 'kg' | 'kg/m³' | '°' | ''
  optional?: boolean
  lock?: boolean
  onLock?: () => void
  children?: ReactNode
}
export function NumberField({ label, value, onChange, missing, unit = 'mm', optional, lock, onLock, children }: FieldProps) {
  const id = useId()
  const [raw, setRaw] = useState<string | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => () => missing(id, null), [id, missing])
  const display = optional && value === 0 ? '' : fmt(unit === 'cm' ? value / 10 : value)
  const update = (text: string) => {
    const parsed =
      optional && !text.trim()
        ? 0
        : ['mm', 'cm'].includes(unit)
          ? parseLength(text, unit as Unit)
          : /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text.trim())
            ? Number(text.replace(',', '.'))
            : null
    const valid = parsed !== null && Number.isFinite(parsed) && Math.abs(parsed) <= 100000
    setRaw(text)
    setError(!valid)
    missing(id, valid ? null : label)
    if (valid && parsed !== value) {
      markTyping()
      onChange(parsed)
    }
  }
  return (
    <div className="number-field">
      <label htmlFor={id}>
        {label}
        {children}
      </label>
      <div className="field-box">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={raw ?? display}
          aria-invalid={error || undefined}
          aria-describedby={error ? id + '-error' : undefined}
          placeholder={optional ? 'No limit' : undefined}
          onChange={e => update(e.target.value)}
          onBlur={() => {
            if (!error) setRaw(null)
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              setRaw(null)
              setError(false)
              missing(id, null)
            }
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              update(String(Number(display || 0) + (e.key === 'ArrowUp' ? 1 : -1)))
            }
          }}
        />
        {unit && <span>{unit}</span>}
        {onLock && (
          <button
            type="button"
            className={'input-lock' + (lock ? ' active' : '')}
            aria-label={(lock ? 'Unlock ' : 'Lock ') + label}
            aria-pressed={lock}
            onClick={onLock}
            title={
              lock
                ? label + ' is locked: Boardform will not change it. Click to unlock.'
                : 'Lock ' + label + ': keep it as typed when Boardform adjusts the plan.'
            }
          >
            {lock ? <LockKeyhole size={13} /> : <UnlockKeyhole size={13} />}
          </button>
        )}
      </div>
      {error && (
        <small className="field-error" id={id + '-error'}>
          {raw?.trim() ? 'Enter a valid number.' : 'This value is missing.'}
        </small>
      )}
    </div>
  )
}
function Select({ label, value, onChange, children }: { label: string; value: string | number; onChange: (s: string) => void; children: ReactNode }) {
  return (
    <label className="select-field">
      <span>{label}</span>
      <span className="select-wrap">
        <select value={value} onChange={e => onChange(e.target.value)}>
          {children}
        </select>
        <ChevronDown size={14} />
      </span>
    </label>
  )
}
function Toggle({ label, checked, onChange, detail }: { label: string; checked: boolean; onChange: () => void; detail?: string }) {
  return (
    <label className="toggle-row">
      <span>
        {label}
        {detail && <small>{detail}</small>}
      </span>
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className="switch" />
    </label>
  )
}
function FieldGrid({ children }: { children: ReactNode }) {
  return <div className="field-grid">{children}</div>
}

type Props = {
  intent: Intent
  room: string
  update: (patch: Partial<Intent>) => void
  metadata: (patch: { name?: string; room?: string }) => void
  updateShelf: (id: string, patch: Partial<Shelf>) => void
  add: (id?: string) => void
  remove: (id: string) => void
  selected: Shelf | undefined
  select: (s: string) => void
  convert: (doors: Style) => void
  openExamples: () => void
  unit: Unit
  missing: Reporter
  design: Design
  bay: number
  setBay: (bay: number) => void
  resolvedBays: number
}
const count = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many)
/** Levels as the summary under the drawing counts them: per bay where every bay has the same, so "4 levels" never sits beside "12 levels". */
const levelCount = (d: Design) => {
  const bays = d.bays.length
  const even = bays > 1 && d.bays.every(bay => bay.openings.length === d.bays[0].openings.length)
  return even ? count(d.levels / bays, 'level') + ' per bay' : count(d.levels, 'level') + (bays > 1 ? ' in all' : '')
}
const modes = (
  <>
    <option value="manual">I place each shelf</option>
    <option value="target">A set number of levels</option>
    <option value="auto">Fit to what it holds</option>
  </>
)
export function Controls({
  intent,
  room,
  update,
  metadata,
  updateShelf,
  add,
  remove,
  selected,
  select,
  convert,
  openExamples,
  unit,
  missing,
  design,
  bay,
  setBay,
  resolvedBays
}: Props) {
  const i = intent
  const wall = i.form === 'wall'
  const [all, setAll] = useState(false)
  const [active, setActive] = useState<'size' | 'shelves' | 'doors'>('size')
  const toggleLock = (lock: Lock) => {
    const locks = i.locks.includes(lock) ? i.locks.filter(l => l !== lock) : [...i.locks, lock]
    // Locking an Auto bay count fixes the count currently shown.
    update(lock === 'bays' && i.bayMode === 'auto' && !i.locks.includes(lock) ? { locks, bayMode: 'set', bays: resolvedBays } : { locks })
  }
  const field = (label: string, key: 'width' | 'height' | 'depth' | 'bays' | 'levels', unitValue: Unit | '' = unit) => (
    <NumberField
      label={label}
      value={i[key]}
      onChange={v => update({ [key]: v })}
      unit={unitValue}
      missing={missing}
      lock={i.locks.includes(key)}
      onLock={() => toggleLock(key)}
    />
  )
  const config = i.bayRules[bay] ?? {}
  const bayRule = (patch: Partial<BayRule>) => update({ bayRules: { ...i.bayRules, [bay]: { ...config, ...patch } } })
  const bayCount = i.bayMode === 'auto' ? Math.max(1, resolvedBays) : Math.max(1, Math.min(12, Math.floor(i.bays)))
  const chooseStyle = (doors: Style) => (wall && doors !== 'none' ? convert(doors) : update({ doors }))
  const moveWall = (patch: Partial<Shelf>) => {
    if (!selected) return
    if (all) update({ shelves: i.shelves.map(s => ({ ...s, ...patch, y: patch.y === undefined ? s.y : s.y + patch.y - selected.y })) })
    else updateShelf(selected.id, patch)
  }
  const positions = selected ? (config.positions?.[selected.id] ?? selected.y) : 0
  const setElevation = (y: number) => {
    if (!selected) return
    if (bayCount > 1 && !all) bayRule({ positions: { ...config.positions, [selected.id]: y } })
    else if (bayCount > 1)
      update({
        shelves: i.shelves.map(s => (s.id === selected.id ? { ...s, y } : s)),
        bayRules: Object.fromEntries(
          Object.entries(i.bayRules).map(([n, b]) => [
            n,
            { ...b, positions: Object.fromEntries(Object.entries(b.positions ?? {}).filter(([id]) => id !== selected.id)) }
          ])
        )
      })
    else updateShelf(selected.id, { y })
  }
  const below = selected ? [...i.shelves].filter(s => s.y < selected.y || (s.y === selected.y && s.id < selected.id)).sort((a, b) => b.y - a.y)[0] : undefined
  const spacingField = selected && below && (
    <NumberField
      label={'Spacing above ' + below.id}
      value={(bayCount > 1 && !all ? positions : selected.y) - (bayCount > 1 && !all ? (config.positions?.[below.id] ?? below.y) : below.y)}
      onChange={v => {
        const base = bayCount > 1 && !all ? (config.positions?.[below.id] ?? below.y) : below.y
        if (wall) update({ spacing: v, shelves: i.shelves.map(s => (s.id === selected.id ? { ...s, y: base + v } : s)) })
        else setElevation(base + v)
      }}
      unit={unit}
      missing={missing}
    />
  )
  const evenly = () => update(spaceEvenly(i, design))
  return (
    <aside className="controls panel" aria-label="Project controls" data-active={active}>
      <div className="pane-heading">
        <span className="pane-icon">
          <Settings2 size={17} />
        </span>
        <div>
          <h2>Configure</h2>
          <p>{wall ? 'Shelf sizes and heights' : 'Sizes, shelves and doors'}</p>
        </div>
        <button type="button" className="text-button examples-button" onClick={openExamples}>
          <LayoutTemplate size={14} /> Examples
        </button>
      </div>
      <div className="controls-content">
        {wall && (
          <>
            {selected && (
              <section className="controls-group">
                <div className="section-title">
                  <h3>Shelf dimensions</h3>
                </div>
                <FieldGrid>
                  <NumberField label="Width" value={selected.width} onChange={width => moveWall({ width })} unit={unit} missing={missing} />
                  <NumberField label="Depth" value={selected.depth} onChange={depth => moveWall({ depth })} unit={unit} missing={missing} />
                </FieldGrid>
                <NumberField label="Mounting height" value={selected.y} onChange={y => moveWall({ y })} unit={unit} missing={missing} />
                <p className="hint">Measured from the floor to the top of the board.</p>
                {spacingField}
                {i.shelves.length > 1 && !below && (
                  <NumberField label="Spacing for the next shelf" value={i.spacing} onChange={spacing => update({ spacing })} unit={unit} missing={missing} />
                )}
                {i.shelves.length > 1 && <Toggle label="Edit all wall shelves" checked={all} onChange={() => setAll(!all)} />}
              </section>
            )}
            <section className="controls-group shelf-group">
              <div className="section-title">
                <h3>Wall shelves</h3>
                <span className="counter">{i.shelves.length}</span>
              </div>
              <div className="shelf-list">
                {i.shelves.map((s, n) => (
                  <button
                    key={s.id}
                    className={'shelf-button' + (selected?.id === s.id ? ' current' : '')}
                    onClick={() => select(s.id)}
                    aria-pressed={selected?.id === s.id}
                  >
                    <span className="shelf-figure">
                      <i />
                      <i />
                    </span>
                    <span>
                      <strong>Shelf {n + 1}</strong>
                      <small>
                        {s.id} · {fmt(s.y)} mm high
                      </small>
                    </span>
                    <span className="selection-dot" />
                  </button>
                ))}
              </div>
              <button className="button add-button" disabled={i.shelves.length >= 100} onClick={() => add()}>
                <Plus size={17} /> Add shelf
              </button>
              {i.shelves.length > 1 && selected && (
                <div className="inline-actions">
                  <button onClick={() => add(selected.id)}>
                    <Copy size={13} /> Duplicate
                  </button>
                  <button onClick={() => remove(selected.id)}>
                    <Trash2 size={13} /> Remove
                  </button>
                </div>
              )}
            </section>
            <CeilingControls i={i} update={update} unit={unit} missing={missing} design={design} />
          </>
        )}
        {!wall && (
          <>
            <div className="segmented mobile-controls" role="group" aria-label="Active controls">
              {(['size', 'shelves', 'doors'] as const).map(group => (
                <button key={group} aria-label={'Edit ' + group} aria-pressed={active === group} onClick={() => setActive(group)}>
                  {group}
                </button>
              ))}
            </div>
            <section className="controls-group case-size">
              <div className="section-title">
                <h3>Overall dimensions</h3>
              </div>
              <FieldGrid>
                {field('Overall width', 'width')}
                {field('Overall height', 'height')}
              </FieldGrid>
              {field('Overall depth', 'depth')}
              <p className="hint">
                The outside size of the finished piece, doors closed.
                {i.ceiling.slope === 'back' ? ' Under the sloped ceiling the height is the most the case may reach.' : ''}
              </p>
            </section>
            <CeilingControls i={i} update={update} unit={unit} missing={missing} design={design} />
            <section className="controls-group case-size">
              <div className="section-title">
                <h3>Structure</h3>
                <span className="counter">{count(Math.max(0, bayCount - 1), 'divider')}</span>
              </div>
              <FieldGrid>
                <NumberField
                  label="Bays"
                  value={i.bayMode === 'auto' ? bayCount : i.bays}
                  onChange={bays => update({ bays, bayMode: 'set' })}
                  unit=""
                  missing={missing}
                  lock={i.locks.includes('bays')}
                  onLock={() => toggleLock('bays')}
                />
                <div className="counter-buttons">
                  <button
                    className="button square"
                    aria-label="Remove divider"
                    disabled={bayCount <= 1}
                    onClick={() => update({ bays: bayCount - 1, bayMode: 'set', scope: i.scope !== 'all' && i.scope >= bayCount - 1 ? 'all' : i.scope })}
                  >
                    −
                  </button>
                  <button
                    className="button square"
                    aria-label="Add divider"
                    disabled={bayCount >= 12}
                    onClick={() => update({ bays: bayCount + 1, bayMode: 'set' })}
                  >
                    <Plus size={17} />
                  </button>
                </div>
              </FieldGrid>
              <Toggle
                label="Work out the bays for me"
                checked={i.bayMode === 'auto'}
                onChange={() =>
                  update(i.bayMode === 'auto' ? { bayMode: 'set', bays: bayCount } : { bayMode: 'auto', locks: i.locks.filter(l => l !== 'bays') })
                }
                detail={
                  i.bayMode === 'auto'
                    ? 'A bay is one column of the case. As few dividers as the shelves and doors allow.'
                    : 'A bay is one column of the case. You set how many.'
                }
              />
              <Toggle
                label="Back panel"
                checked={i.back}
                onChange={() => update({ back: !i.back })}
                detail={
                  i.back
                    ? i.material.back + ' mm plywood screwed on the back'
                    : i.rules.brace === 'rail'
                      ? 'No back: rails across the back keep it square'
                      : 'No back: fixing to the wall keeps it square'
                }
              />
            </section>
            <BaseControls i={i} update={update} unit={unit} missing={missing} />
            <section className="controls-group case-shelf-controls">
              <div className="section-title">
                <h3>Shelves</h3>
                <span className="counter">{levelCount(design)}</span>
              </div>
              <Select label="Shelf layout" value={i.mode} onChange={mode => update({ mode: mode as Mode })}>
                {modes}
              </Select>
              {i.mode === 'target' && field('Levels per bay', 'levels', '')}
              {i.mode === 'auto' && (
                <p className="hint">
                  Fits as many levels as hold an item {fmt(i.rules.itemHeight || 200)} mm tall
                  {i.rules.hand > 0 ? ' with ' + fmt(i.rules.hand) + ' mm above it for a hand' : ''}. Change the item height under Build settings.
                </p>
              )}
              <details className="disclosure bay-controls">
                <summary>
                  Give one bay different shelves <ChevronDown size={15} />
                </summary>
                <Select label="Bay to change" value={Math.min(bay, bayCount - 1)} onChange={v => setBay(Number(v))}>
                  {Array.from({ length: bayCount }, (_, n) => (
                    <option key={n} value={n}>
                      Bay {n + 1}
                    </option>
                  ))}
                </Select>
                <Select
                  label="Shelves in this bay"
                  value={config.mode ?? 'global'}
                  onChange={v => bayRule({ mode: v === 'global' ? undefined : (v as Mode), levels: v === 'target' ? (config.levels ?? 1) : undefined })}
                >
                  <option value="global">Same as the other bays</option>
                  {modes}
                </Select>
                {config.mode === 'target' && (
                  <NumberField
                    label="Levels in this bay"
                    value={config.levels ?? 1}
                    onChange={levels => bayRule({ levels })}
                    unit=""
                    missing={missing}
                    lock={i.locks.includes('levels')}
                    onLock={() => toggleLock('levels')}
                  />
                )}
                {config.mode === 'auto' && (
                  <NumberField
                    label="Item height in this bay"
                    value={config.itemHeight ?? i.rules.itemHeight ?? 0}
                    onChange={itemHeight => bayRule({ itemHeight })}
                    unit={unit}
                    missing={missing}
                  />
                )}
                <button className="text-button" onClick={() => bayRule({ mode: 'target', levels: 1 })}>
                  No shelves in this bay
                </button>
              </details>
              {i.mode === 'manual' && (
                <div className="case-shelves">
                  {i.shelves.length > 0 && (
                    <Select label="Shelf to change" value={selected?.id ?? i.shelves[0].id} onChange={select}>
                      {i.shelves.map(s => (
                        <option value={s.id} key={s.id}>
                          {s.id} · {fmt(s.y)} mm
                        </option>
                      ))}
                    </Select>
                  )}
                  {selected && (
                    <>
                      {bayCount > 1 && <Toggle label="Move it in every bay" checked={all} onChange={() => setAll(!all)} />}
                      <NumberField
                        label="Shelf height from the floor"
                        value={bayCount > 1 && !all ? positions : selected.y}
                        onChange={setElevation}
                        unit={unit}
                        missing={missing}
                      />
                      {spacingField}
                      {!selected.reuse && (
                        <>
                          <Toggle
                            label="Fix this shelf in place"
                            checked={!!selected.fixed}
                            onChange={() => updateShelf(selected.id, { fixed: !selected.fixed })}
                          />
                          <details className="disclosure">
                            <summary>
                              Make this shelf shallower <ChevronDown size={14} />
                            </summary>
                            <NumberField
                              label="Cut depth"
                              value={selected.cutDepth ?? 0}
                              onChange={cutDepth => updateShelf(selected.id, { cutDepth: cutDepth || undefined })}
                              unit={unit}
                              missing={missing}
                              optional
                            />
                            <p className="hint">Leave blank to use the available depth.</p>
                          </details>
                        </>
                      )}
                      {selected.reuse && (
                        <p className="hint">
                          Reusing {fmt(selected.width)} × {fmt(selected.depth)} mm board.
                        </p>
                      )}
                      {bayCount > 1 && (
                        <Toggle
                          label={'Include in bay ' + (bay + 1)}
                          checked={!config.omit?.includes(selected.id)}
                          onChange={() =>
                            bayRule({
                              omit: config.omit?.includes(selected.id) ? config.omit.filter(id => id !== selected.id) : [...(config.omit ?? []), selected.id]
                            })
                          }
                        />
                      )}
                      <div className="inline-actions">
                        <button onClick={() => add(selected.id)}>
                          <Copy size={13} /> Duplicate
                        </button>
                        <button onClick={() => remove(selected.id)}>
                          <Trash2 size={13} /> Remove
                        </button>
                      </div>
                    </>
                  )}
                  <div className="shelf-actions">
                    <button className="button add-button" disabled={i.shelves.length >= 100} onClick={() => add()}>
                      <Plus size={16} /> Add shelf
                    </button>
                    {i.shelves.length > 1 && (
                      <button className="button" onClick={evenly}>
                        Space evenly
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>
            <section className="controls-group case-doors">
              <div className="section-title">
                <h3>Doors</h3>
                <button
                  className={'icon-button mini' + (i.locks.includes('doors') ? ' active' : '')}
                  aria-label={(i.locks.includes('doors') ? 'Unlock' : 'Lock') + ' door style'}
                  aria-pressed={i.locks.includes('doors')}
                  onClick={() => toggleLock('doors')}
                >
                  {i.locks.includes('doors') ? <LockKeyhole size={15} /> : <UnlockKeyhole size={15} />}
                </button>
              </div>
              <div className="segmented doors-tabs" role="group" aria-label="Door style">
                {(['none', 'hinged', 'sliding'] as const).map(style => (
                  <button key={style} onClick={() => chooseStyle(style)} aria-pressed={i.doors === style}>
                    {style}
                  </button>
                ))}
              </div>
              {i.doors !== 'none' && (
                <Select
                  label="Doors cover"
                  value={i.scope !== 'all' && i.scope >= bayCount ? 'all' : i.scope}
                  onChange={v => update({ scope: v === 'all' ? 'all' : Number(v) })}
                >
                  <option value="all">Whole front</option>
                  {Array.from({ length: bayCount }, (_, n) => (
                    <option value={n} key={n}>
                      Bay {n + 1}
                    </option>
                  ))}
                </Select>
              )}
              {i.doors === 'hinged' && (
                <>
                  <Select label="Doors on each bay" value={i.leaves} onChange={v => update({ leaves: v === 'auto' ? 'auto' : (Number(v) as 1 | 2) })}>
                    <option value="auto">Auto</option>
                    <option value="1">One door</option>
                    <option value="2">A pair of doors</option>
                  </Select>
                  <Select label="Single doors hinge" value={i.handing} onChange={v => update({ handing: v as Intent['handing'] })}>
                    <option value="auto">On the outer side (mirrored)</option>
                    <option value="left">All on the left</option>
                    <option value="right">All on the right</option>
                  </Select>
                  {i.handing === 'auto' && (
                    <p className="hint">Single doors hinge on the outer side of their half of the case, so neighbouring doors open apart.</p>
                  )}
                </>
              )}
              {i.doors === 'sliding' && i.scope === 'all' && (
                <Select label="Track mounting" value={i.slidingMount} onChange={v => update({ slidingMount: v as Intent['slidingMount'] })}>
                  <option value="auto">Auto</option>
                  <option value="continuous">Continuous track</option>
                  <option value="partitioned">One pair per bay</option>
                </Select>
              )}
            </section>
          </>
        )}
        {wall && (
          <details className="disclosure parts-options">
            <summary>
              <Box size={16} /> Make it a bookcase or cabinet <ChevronDown size={15} />
            </summary>
            <div className="option-stack">
              <button className="button" onClick={() => convert('none')}>
                Make a bookcase
              </button>
              <button className="button" onClick={() => convert('hinged')}>
                Make a cabinet
              </button>
              <button className="button" onClick={() => convert('sliding')}>
                Add sliding fronts
              </button>
            </div>
          </details>
        )}
        <details className="disclosure settings">
          <summary>
            <Settings2 size={16} /> Build settings <ChevronDown size={15} />
          </summary>
          <BuildSettings i={i} update={update} unit={unit} missing={missing} room={room} changeRoom={room => metadata({ room })} onLock={toggleLock} />
        </details>
      </div>
    </aside>
  )
}
const BASES: { kind: Base['kind']; label: string; hint: string }[] = [
  {
    kind: 'floor',
    label: 'Floor',
    hint: 'The base panel sits straight on the floor. Floors are seldom level: a plinth or legs let you level the case before it is fixed to the wall.'
  },
  {
    kind: 'plinth',
    label: 'Plinth',
    hint: 'A low frame you level on the floor with shims first. The case set on it then stands level and square, so its doors hang true. Its front rail stands back for your toes.'
  },
  {
    kind: 'feet',
    label: 'Legs',
    hint: 'Adjustable legs under the case: wind each one until the case is level. A kick board clips to the front legs and hides them.'
  }
]
/** What a case stands on: the floor, a plinth levelled first, or adjustable legs. Part of the overall height. */
function BaseControls({ i, update, unit, missing }: { i: Intent; update: (patch: Partial<Intent>) => void; unit: Unit; missing: Reporter }) {
  const b = i.base
  const set = (patch: Partial<Base>) => update(standOn(i, { ...b, ...patch }))
  // A setback still at a kind's default follows the kind; one typed in stays.
  const choose = (kind: Base['kind']) => set({ kind, setback: Object.values(SETBACK).includes(b.setback) ? SETBACK[kind] : b.setback })
  const plinth = b.kind === 'plinth'
  return (
    <section className="controls-group case-size base-group">
      <div className="section-title">
        <h3>What it stands on</h3>
      </div>
      <div className="segmented base-kind" role="group" aria-label="What the case stands on">
        {BASES.map(option => (
          <button key={option.kind} aria-pressed={b.kind === option.kind} onClick={() => choose(option.kind)}>
            {option.label}
          </button>
        ))}
      </div>
      {b.kind !== 'floor' && (
        <FieldGrid>
          <NumberField label={plinth ? 'Plinth height' : 'Leg height'} value={b.height} onChange={height => set({ height })} unit={unit} missing={missing} />
          <NumberField
            label={plinth ? 'Front rail set back' : 'Kick board set back'}
            value={b.setback}
            onChange={setback => set({ setback })}
            unit={unit}
            missing={missing}
          />
        </FieldGrid>
      )}
      <p className="hint">
        {BASES.find(option => option.kind === b.kind)?.hint}
        {b.kind !== 'floor' && ' The overall height includes it.'}
      </p>
    </section>
  )
}
/**
 * A ceiling that slopes down to the wall behind the furniture. Two room shapes cover what is built under:
 * a level ceiling that starts to slope a set distance from the wall, or a slope rising from a low wall.
 * Cases are cut to fit under it; wall boards stay below it.
 */
function CeilingControls({
  i,
  update,
  unit,
  missing,
  design
}: {
  i: Intent
  update: (patch: Partial<Intent>) => void
  unit: Unit
  missing: Reporter
  design: Design
}) {
  const c = i.ceiling
  const set = (patch: Partial<Ceiling>) => update({ ceiling: { ...c, ...patch } })
  const on = c.slope === 'back'
  const isCase = i.form === 'case'
  const depth = isCase ? i.depth : Math.max(0, ...i.shelves.map(s => s.depth))
  const top = isCase ? i.height : Math.max(0, ...i.shelves.map(s => s.y))
  const tan = Math.tan((c.angle * Math.PI) / 180)
  const knee = c.height - c.from * tan
  const atWall = Math.round(ceilingAt(c, 0)),
    atFront = Math.round(ceilingAt(c, depth))
  const fill = Math.min(ceilingFill(i) ?? 0, i.space.height || Infinity)
  // Never set up: the stock values, or the ones a project saved before the level ceiling existed carries.
  const stock = defaultIntent.ceiling
  const untouched =
    c.gap === 10 &&
    ((c.height === stock.height && c.from === stock.from && c.angle === stock.angle && c.beyond === stock.beyond) ||
      (c.height === 1200 && c.from === 0 && c.angle === 35 && c.beyond !== 'level'))
  // The first time, start from a slope that takes the upper back corner off what is drawn.
  const toggle = () =>
    set(
      on
        ? { slope: 'none' }
        : untouched
          ? {
              slope: 'back',
              beyond: 'level',
              angle: 45,
              gap: 10,
              height: isCase ? i.height + 10 : top + 300,
              from: isCase ? Math.max(50, Math.round(i.depth / 2)) : 150
            }
          : { slope: 'back' }
    )
  // Changing the room shape keeps the same slope line where it can.
  const shape = (beyond: Ceiling['beyond']) => {
    if (beyond === c.beyond) return
    if (beyond === 'rising') set({ beyond, from: 0, height: knee > 0 ? Math.round(knee) : 1000 })
    else if (tan > 0 && Number.isFinite(tan)) {
      const height = Math.max(Math.round(knee) + 1, isCase ? i.height + c.gap : top + 300)
      set({ beyond, height, from: Math.max(0, Math.round((height - knee) / tan)) })
    }
  }
  return (
    <section className={'controls-group ceiling-group' + (isCase ? ' case-size' : '')}>
      <div className="section-title">
        <h3>Sloped ceiling</h3>
      </div>
      <Toggle label="Ceiling slopes down to the wall" checked={on} onChange={toggle} detail={on ? 'Furniture is cut to fit under it' : 'Flat ceiling'} />
      {on && (
        <>
          <div className="segmented ceiling-shape" role="group" aria-label="Ceiling shape">
            <button aria-pressed={c.beyond === 'level'} onClick={() => shape('level')}>
              Level, then slope
            </button>
            <button aria-pressed={c.beyond === 'rising'} onClick={() => shape('rising')}>
              Slope from the wall
            </button>
          </div>
          {ceilingValid(c) && <CeilingDiagram c={c} design={design} depth={depth} top={top} />}
          {c.beyond === 'level' ? (
            <>
              <FieldGrid>
                <NumberField label="Ceiling height" value={c.height} onChange={height => set({ height })} unit={unit} missing={missing} />
                <NumberField label="Slope starts" value={c.from} onChange={from => set({ from })} unit={unit} missing={missing} />
              </FieldGrid>
              <p className="hint">The ceiling is level at this height. This far out from the wall behind, it starts to slope down to that wall.</p>
              <FieldGrid>
                <NumberField label="Slope angle" value={c.angle} onChange={angle => set({ angle })} unit="°" missing={missing} />
                <NumberField label="Gap under ceiling" value={c.gap} onChange={gap => set({ gap })} unit={unit} missing={missing} />
              </FieldGrid>
            </>
          ) : (
            <>
              <FieldGrid>
                <NumberField
                  label="Wall height"
                  value={c.from ? Math.round(knee) : c.height}
                  onChange={height => set({ height, from: 0 })}
                  unit={unit}
                  missing={missing}
                />
                <NumberField label="Slope angle" value={c.angle} onChange={angle => set({ angle })} unit="°" missing={missing} />
              </FieldGrid>
              <p className="hint">The wall behind stands this high. From its top the ceiling rises into the room at this angle.</p>
              <NumberField label="Gap under ceiling" value={c.gap} onChange={gap => set({ gap })} unit={unit} missing={missing} />
            </>
          )}
          {(c.angle < 1 || c.angle > 75) && <small className="field-error">Use a slope between 1° and 75°.</small>}
          <p className="ceiling-readout">
            {c.beyond === 'level' ? (
              knee >= 0 ? (
                <span>
                  Meets the wall at <b>{fmt(atWall)} mm</b>
                </span>
              ) : (
                <span>
                  Reaches the floor <b>{fmt(Math.round(c.from - c.height / tan))} mm</b> from the wall
                </span>
              )
            ) : (
              <span>
                {fmt(depth)} mm out from the wall <b>{fmt(atFront)} mm</b>
              </span>
            )}
          </p>
          {isCase && fill > 0 && Math.abs(fill - i.height) > 0.5 && (
            <button className="button fill-ceiling" onClick={() => update({ height: fill })}>
              {fill > i.height ? 'Fill up to the ceiling' : 'Fit under the ceiling'} · {fmt(fill)} mm
            </button>
          )}
        </>
      )}
    </section>
  )
}
/** The room in section with the furniture under it, to show what each ceiling measurement means. */
function CeilingDiagram({ c, design, depth, top }: { c: Ceiling; design: Design; depth: number; top: number }) {
  const W = 244,
    H = 140,
    floorY = H - 18
  const level = c.beyond === 'level'
  const span = Math.max(200, depth * 1.45, level ? Math.min(c.from * 1.3, depth * 4) : 0)
  const profile = ceilingProfile(c, span, Math.max(top * 1.5, 300))
  const high = Math.max(top, ...profile.map(p => p[1]), 1) * 1.08
  const k = Math.min((W - 98) / span, (floorY - 24) / high)
  // Centred, with room for the height on the left and the wall's labels on the right.
  const wallX = Math.round((W + span * k) / 2 + 6)
  const sx = (s: number) => round(wallX - s * k),
    sy = (y: number) => round(floorY - y * k)
  const pts = (list: [number, number][]) => list.map(([s, y]) => sx(s) + ',' + sy(y)).join(' ')
  const onWall = profile[0][1] > 0
  const room: [number, number][] = [[span, 0], ...(onWall ? [[0, 0] as [number, number]] : []), ...profile, [span, profile.at(-1)![1]]]
  // The furniture as built: the case side as cut, or each wall board.
  const side = design.parts.find(p => p.id === 'F-L')
  const pieces: [number, number][][] =
    design.intent.form === 'case'
      ? side
        ? [
            (
              side.shape?.profile ?? [
                [0, 0],
                [side.box.d, 0],
                [side.box.d, side.box.h],
                [0, side.box.h]
              ]
            ).map(([z, y]) => [design.depth - z, y] as [number, number])
          ]
        : []
      : design.parts
          .filter(p => p.role === 'Shelf')
          .map(
            p =>
              [
                [0, p.box.y],
                [p.box.d, p.box.y],
                [p.box.d, p.box.y + p.box.h],
                [0, p.box.y + p.box.h]
              ] as [number, number][]
          )
  const bend = level && profile.length > 2
  const [px, py] = bend ? [sx(c.from), sy(c.height)] : [sx(profile[0][0]), sy(profile[0][1])]
  const mid = [(profile[0][0] + profile[1][0]) / 2, (profile[0][1] + profile[1][1]) / 2]
  return (
    <svg
      className="ceiling-diagram"
      viewBox={'0 0 ' + W + ' ' + H}
      role="img"
      aria-label={level ? 'Section: level ceiling, then a slope down to the wall' : 'Section: slope rising from the wall'}
    >
      <polygon className="room" points={pts(room)} />
      {pieces.map((piece, n) => (
        <polygon key={n} className="piece" points={pts(piece)} />
      ))}
      <polyline
        className="shell"
        points={
          pts([
            [span, 0],
            [0, 0]
          ]) +
          ' ' +
          (onWall ? '' : sx(profile[0][0]) + ',' + floorY + ' ') +
          pts(profile)
        }
      />
      {bend && (
        <>
          <path
            className="measure"
            d={
              'M' +
              (sx(span) - 7) +
              ',' +
              py +
              ' V' +
              floorY +
              ' M' +
              px +
              ',' +
              (py - 8) +
              ' H' +
              wallX +
              ' M' +
              px +
              ',' +
              (py - 12) +
              ' v8 M' +
              wallX +
              ',' +
              (py - 12) +
              ' v8'
            }
          />
          <text x={sx(span) - 11} y={(py + floorY) / 2 + 3} textAnchor="end">
            {fmt(c.height)}
          </text>
          <text x={(px + wallX) / 2} y={py - 13} textAnchor="middle">
            {fmt(c.from)}
          </text>
        </>
      )}
      {!bend && onWall && (
        <>
          <path className="measure" d={'M' + (wallX + 10) + ',' + py + ' V' + floorY} />
          <text x={wallX + 14} y={(py + floorY) / 2 + 3} textAnchor="start">
            {fmt(Math.round(profile[0][1]))}
          </text>
        </>
      )}
      <circle cx={px} cy={py} r="2.6" />
      {profile[1][1] - profile[0][1] > 0.5 && (
        <text className="angle" x={Math.max(sx(mid[0]), wallX) + 7} y={sy(mid[1]) + (bend ? 10 : -5)} textAnchor="start">
          {fmt(c.angle)}°
        </text>
      )}
      <text className="caption" x={wallX + 6} y={floorY + 12} textAnchor="start">
        wall
      </text>
      <text className="caption" x={4} y={floorY + 12} textAnchor="start">
        room
      </text>
    </svg>
  )
}
function BuildSettings({
  i,
  update,
  unit,
  missing,
  room,
  changeRoom,
  onLock
}: {
  i: Intent
  update: (patch: Partial<Intent>) => void
  unit: Unit
  missing: Reporter
  room: string
  changeRoom: (room: string) => void
  onLock: (key: Lock) => void
}) {
  type NumberKeys<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T]
  const metric = (label: string, group: 'material' | 'rules' | 'space', key: string, unitValue: FieldProps['unit'] = unit, optional = false) => {
    const values = i[group] as Record<string, number>
    return (
      <NumberField
        label={label}
        value={values[key]}
        onChange={v => update({ [group]: { ...i[group], [key]: v } })}
        unit={unitValue}
        missing={missing}
        optional={optional}
      />
    )
  }
  const m = (label: string, key: NumberKeys<Intent['material']>, type?: FieldProps['unit']) => metric(label, 'material', key, type)
  const r = (label: string, key: NumberKeys<Intent['rules']>, type?: FieldProps['unit']) => metric(label, 'rules', key, type)
  const lockNames: Record<Lock, string> = {
    width: 'Width',
    height: i.form === 'wall' ? 'Mounting height' : 'Height',
    depth: 'Depth',
    bays: 'Number of bays',
    levels: 'Number of shelves',
    doors: 'Door style'
  }
  return (
    <div className="build-settings">
      <p className="hint">The plan already works as it stands. Open a part below only to match your own board, saw, fittings or room.</p>
      <label className="text-field">
        Room{' '}
        <input
          maxLength={200}
          value={room}
          placeholder="Optional project label"
          onChange={e => {
            markTyping()
            changeRoom(e.target.value)
          }}
        />
      </label>
      <details className="disclosure">
        <summary>
          Measured space <ChevronDown size={14} />
        </summary>
        <FieldGrid>
          {metric('Available width', 'space', 'width', unit, true)}
          {metric('Available height', 'space', 'height', unit, true)}
        </FieldGrid>
        <FieldGrid>
          {metric('Available depth', 'space', 'depth', unit, true)}
          {metric('Swing room', 'space', 'swing', unit, true)}
        </FieldGrid>
      </details>
      <details className="disclosure">
        <summary>
          Board material & stock <ChevronDown size={14} />
        </summary>
        <label className="text-field">
          Material name{' '}
          <input
            value={i.material.name}
            maxLength={80}
            onChange={e => {
              markTyping()
              update({ material: { ...i.material, name: e.target.value } })
            }}
          />
        </label>
        <FieldGrid>
          {m('Panel thickness', 'thickness')}
          {m('Back thickness', 'back')}
        </FieldGrid>
        <FieldGrid>
          {m('Sheet length', 'stockLength')}
          {m('Sheet width', 'stockWidth')}
        </FieldGrid>
        <FieldGrid>
          {m('Saw blade width', 'kerf')}
          {m('Trim off sheet edges', 'trim')}
        </FieldGrid>
        <FieldGrid>
          {m('Edging thickness', 'edge')}
          {m('Density', 'density', 'kg/m³')}
        </FieldGrid>
        <Toggle label="Keep grain direction" checked={i.material.grain} onChange={() => update({ material: { ...i.material, grain: !i.material.grain } })} />
      </details>
      <details className="disclosure">
        <summary>
          Joinery & clearances <ChevronDown size={14} />
        </summary>
        <p className="hint">{recipe.description}</p>
        <FieldGrid>
          {r('Longest unsupported shelf', 'span')}
          {r('Shelf pin spacing', 'grid')}
        </FieldGrid>
        <FieldGrid>
          {r('Gap beside loose shelves', 'fit')}
          {r('Round sizes to', 'increment')}
        </FieldGrid>
        <FieldGrid>
          {r('Item height', 'itemHeight')}
          {r('Hand room above', 'hand')}
        </FieldGrid>
        <FieldGrid>
          {r('Item depth', 'itemDepth')}
          {r('Clear opening needed', 'access')}
        </FieldGrid>
        <Select
          label="With no back, brace with"
          value={i.rules.brace}
          onChange={brace => update({ rules: { ...i.rules, brace: brace as Intent['rules']['brace'] } })}
        >
          <option value="rail">Rails across the back</option>
          <option value="wall">Fixing to the wall</option>
        </Select>
      </details>
      <details className="disclosure">
        <summary>
          Fittings and loads <ChevronDown size={14} />
        </summary>
        <FieldGrid>
          {r('Most between brackets', 'wallSpan')}
          {r('Shelf past the end bracket', 'overhang')}
        </FieldGrid>
        <FieldGrid>
          {r('Load on each shelf', 'load', 'kg')}
          {r('Widest hinged door', 'doorWidth')}
        </FieldGrid>
        <Select
          label="Wall you fix to"
          value={i.rules.substrate}
          onChange={substrate => update({ rules: { ...i.rules, substrate: substrate as Intent['rules']['substrate'] } })}
        >
          <option value="unknown">Not sure yet: choose fixings to suit</option>
          <option value="timber">Solid timber or studs</option>
        </Select>
        <ul className="references">
          <li>
            <a href={references.brackets} target="_blank" rel="noreferrer">
              Element System Ina drawings
            </a>
          </li>
          <li>
            <a href={references.hinge} target="_blank" rel="noreferrer">
              Blum 71B3750 variant
            </a>{' '}
            ·{' '}
            <a href={references.inset} target="_blank" rel="noreferrer">
              Inset
            </a>{' '}
            ·{' '}
            <a href={references.plates} target="_blank" rel="noreferrer">
              Plate
            </a>{' '}
            ·{' '}
            <a href={references.hingeCount} target="_blank" rel="noreferrer">
              Counts
            </a>
          </li>
          <li>
            <a href={references.slide} target="_blank" rel="noreferrer">
              Hettich SlideLine 12 installation
            </a>{' '}
            ·{' '}
            <a href={references.kit} target="_blank" rel="noreferrer">
              9111010 contents
            </a>
          </li>
        </ul>
        <p className="hint">
          Span, shelf load, hinge setback and access allowance are planning inputs. Transfer fixing holes from the fittings or their templates.
        </p>
      </details>
      <details className="disclosure">
        <summary>
          What to keep when sizes clash <ChevronDown size={14} />
        </summary>
        <Select label="Prefer to keep" value={i.priority} onChange={v => update({ priority: v as Intent['priority'] })}>
          <option value="dimensions">Entered dimensions</option>
          {(Object.keys(lockNames) as Lock[])
            .filter(k => i.form === 'case' || ['width', 'height', 'depth'].includes(k))
            .map(key => (
              <option key={key} value={key}>
                {lockNames[key]}
              </option>
            ))}
        </Select>
        <div className="lock-list">
          {(Object.keys(lockNames) as Lock[])
            .filter(k => i.form === 'case' || ['width', 'height', 'depth'].includes(k))
            .map(key => (
              <button key={key} className="button" aria-pressed={i.locks.includes(key)} onClick={() => onLock(key)}>
                {i.locks.includes(key) ? <LockKeyhole size={13} /> : <UnlockKeyhole size={13} />} {lockNames[key]}
              </button>
            ))}
        </div>
        {i.locks.length > 0 && (
          <button className="text-button" onClick={() => update({ locks: [] })}>
            <X size={14} /> Clear locks
          </button>
        )}
      </details>
    </div>
  )
}
