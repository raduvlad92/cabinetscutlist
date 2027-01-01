import { CircleCheck, Hand, TriangleAlert } from 'lucide-react'
import { Toggle } from '../../fields'
import type { Design } from '../../model'
import { type Balance, type Fill, FILLS, type Verdict } from '../../physics'

export type Tugged = 'held' | 'rocked' | 'fell' | ''
const SAID: Record<Exclude<Tugged, ''>, string> = {
  held: 'Nothing moved: the wall takes the pull.',
  rocked: 'It rocked and came back. A harder pull, or a child on a door, can still bring it down. Fix it to the wall.',
  fell: 'It went over. Never use it loose: fix it to the wall.'
}

/** Physics in plain words: how full it is, how far the shelves bend, and what happens when somebody pulls on it. */
export function StrengthTab({
  design,
  fill,
  setFill,
  bending,
  setBending,
  verdicts,
  balance,
  fixed,
  setFixed,
  pull,
  tugged
}: {
  design: Design
  fill: Fill
  setFill: (fill: Fill) => void
  bending: boolean
  setBending: (on: boolean) => void
  verdicts: Verdict[]
  balance: Balance | null
  fixed: boolean
  setFixed: (on: boolean) => void
  pull: () => void
  tugged: Tugged
}) {
  const wall = design.intent.form === 'wall'
  return (
    <>
      <section className="design-group">
        <h3>How full is it?</h3>
        <div className="segmented fills" role="group" aria-label="How full it is">
          {FILLS.map(f => (
            <button type="button" key={f.id} aria-pressed={fill === f.id} onClick={() => setFill(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        <Toggle
          label="Show how it bends"
          checked={bending}
          onChange={() => setBending(!bending)}
          detail="Drawn ten times larger than it is. Green holds, red bends too far."
        />
        <ul className="verdicts" aria-live="polite">
          {verdicts.map(v => (
            <li key={v.title} className={v.ok ? '' : 'bad'}>
              {v.ok ? <CircleCheck size={18} /> : <TriangleAlert size={18} />}
              <div>
                <strong>{v.title}</strong>
                <p>{v.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      {!wall && balance && (
        <section className="design-group">
          <h3>Will it fall over?</h3>
          <p className="hint">Pull the top toward you with 30 kg, about what a climbing child does, and see what happens.</p>
          <Toggle
            label="Fixed to the wall"
            checked={fixed}
            onChange={() => setFixed(!fixed)}
            detail={fixed ? 'With the wall angles from the plan' : 'Standing loose on the floor'}
          />
          <button type="button" className="button pull-button" onClick={pull}>
            <Hand size={16} /> Pull it
          </button>
          {tugged && (
            <p className={'met-note' + (tugged === 'held' ? '' : ' warn')} role="status">
              {tugged === 'held' ? <CircleCheck size={15} /> : <TriangleAlert size={15} />}
              <span>{SAID[tugged]}</span>
            </p>
          )}
        </section>
      )}
      <p className="hint design-foot">A check for planning with everyday material values, not a structural proof.</p>
    </>
  )
}
