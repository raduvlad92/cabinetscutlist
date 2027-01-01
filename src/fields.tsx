import { ChevronDown, LockKeyhole, UnlockKeyhole } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { fmt, parseLength } from './model'
import { markTyping } from './app/useProject'

export type Unit = 'mm' | 'cm'
export type Reporter = (id: string, label: string | null) => void
export type FieldProps = {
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
export function Select({ label, value, onChange, children }: { label: string; value: string | number; onChange: (s: string) => void; children: ReactNode }) {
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
export function Toggle({ label, checked, onChange, detail }: { label: string; checked: boolean; onChange: () => void; detail?: string }) {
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
export function FieldGrid({ children }: { children: ReactNode }) {
  return <div className="field-grid">{children}</div>
}
