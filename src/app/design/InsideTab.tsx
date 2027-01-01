import { Minus, Plus } from 'lucide-react'
import type { BayRule, Design, Inside, Intent } from '../../model'
import { HANGER } from '../../solver/inside'
import { plural } from '../panels'
import type { TabProps } from './SizeTab'

const INSIDES: { id: Inside; label: string; hint: string; path: string }[] = [
  { id: 'long', label: 'Long clothes', hint: 'One rail for coats and dresses', path: 'M8 3h24v34H8zM8 9h24M10 13h20M14 13v16M19 13v18M24 13v15' },
  {
    id: 'double',
    label: 'Two rails',
    hint: 'Shirts, jackets and trousers',
    path: 'M8 3h24v34H8zM8 20h24M10 7h20M14 7v9M19 7v10M24 7v9M10 24h20M14 24v9M19 24v8M24 24v9'
  },
  { id: 'mixed', label: 'Rail and shelves', hint: 'Hang above, fold below', path: 'M8 3h24v34H8zM10 7h20M14 7v9M19 7v10M24 7v9M8 20h24M8 26h24M8 32h24' },
  { id: 'shelves', label: 'Shelves', hint: 'Folded clothes, boxes, books', path: 'M8 3h24v34H8zM8 10h24M8 17h24M8 24h24M8 31h24' }
]

/** The front as plain lines: every column can be tapped, and the one being changed is marked. */
function BayMap({ design: d, bay, setBay }: { design: Design; bay: number; setBay: (bay: number) => void }) {
  const H = d.height
  const k = 150 / Math.max(H, 1)
  const shelves = (n: number) => d.parts.filter(p => p.role === 'Shelf' && p.bay === n)
  return (
    <div className="bay-map" role="group" aria-label="Columns, from the left">
      {d.bays.map(b => (
        <button
          type="button"
          key={b.id}
          aria-pressed={b.id === bay}
          aria-label={'Column ' + (b.id + 1)}
          style={{ flexGrow: b.width }}
          onClick={() => setBay(b.id)}
        >
          <svg viewBox={`0 0 ${b.width} ${H}`} preserveAspectRatio="none" style={{ height: Math.max(70, Math.min(150, H * k)) }} aria-hidden="true">
            {shelves(b.id).map(p => (
              <line key={p.id} x1="0" x2={b.width} y1={H - p.box.y - p.t / 2} y2={H - p.box.y - p.t / 2} />
            ))}
            {b.rails?.map(r => (
              <line key={r.y} className="rod" x1={b.width * 0.06} x2={b.width * 0.94} y1={H - r.y} y2={H - r.y} />
            ))}
          </svg>
          <span>{b.id + 1}</span>
        </button>
      ))}
    </div>
  )
}

export function Stepper({
  label,
  value,
  low,
  high,
  onStep,
  children
}: {
  label: string
  value: number
  low: number
  high: number
  onStep: (n: number) => void
  children?: React.ReactNode
}) {
  return (
    <div className="stepper">
      <span>
        {label}
        {children}
      </span>
      <div role="group" aria-label={label}>
        <button type="button" className="icon-button" aria-label={'Fewer: ' + label.toLowerCase()} disabled={value <= low} onClick={() => onStep(value - 1)}>
          <Minus size={16} />
        </button>
        <output>{value}</output>
        <button type="button" className="icon-button" aria-label={'More: ' + label.toLowerCase()} disabled={value >= high} onClick={() => onStep(value + 1)}>
          <Plus size={16} />
        </button>
      </div>
    </div>
  )
}

/** What the inside is divided into: columns, and for each one rails for clothes or shelves. */
export function InsideTab({
  intent: i,
  design: d,
  change,
  bay: asked,
  setBay
}: Pick<TabProps, 'intent' | 'design' | 'change'> & { bay: number; setBay: (bay: number) => void }) {
  const bays = Math.max(1, d.bays.length || d.bayCount)
  const bay = Math.min(asked, bays - 1)
  const rule = i.bayRules[bay] ?? {}
  const wardrobe = i.inside === 'wardrobe'
  const inside: Inside = rule.inside ?? d.bays[bay]?.inside ?? 'shelves'
  const set = (n: number, patch: BayRule): Intent['bayRules'] => ({ ...i.bayRules, [n]: { ...i.bayRules[n], ...patch } })
  const here = d.parts.filter(p => p.role === 'Shelf' && p.bay === bay).length
  const roomy = (d.bays[bay]?.shelfDepth ?? i.depth) >= HANGER.least
  const choose = (kind: Inside) =>
    change({
      bayRules: set(
        bay,
        wardrobe || kind !== 'shelves'
          ? { inside: kind, levels: undefined, mode: undefined, omit: undefined, positions: undefined }
          : { inside: undefined, levels: undefined, mode: undefined }
      )
    })
  const shelves = (n: number) =>
    change({
      bayRules: set(
        bay,
        wardrobe ? { inside: 'shelves', levels: n + 1 } : { inside: undefined, mode: 'target', levels: n + 1, omit: undefined, positions: undefined }
      )
    })
  const everywhere = () =>
    change({
      bayRules: Object.fromEntries(Array.from({ length: bays }, (_, n) => [n, { ...rule, ...(wardrobe ? { inside } : {}) }]))
    })
  const hint = INSIDES.find(x => x.id === inside)!.hint
  return (
    <>
      <section className="design-group">
        <h3>How many columns?</h3>
        <Stepper label="Columns" value={bays} low={1} high={12} onStep={n => change({ bays: n, bayMode: 'set', scope: 'all' })}>
          <small>{i.bayMode === 'auto' ? 'Worked out from the width' : 'You chose this many'}</small>
        </Stepper>
        {i.bayMode !== 'auto' && (
          <button type="button" className="text-button" onClick={() => change({ bayMode: 'auto', locks: i.locks.filter(l => l !== 'bays') })}>
            Work it out for me
          </button>
        )}
      </section>
      <section className="design-group">
        <h3>What goes in each?</h3>
        {bays > 1 && <p className="hint">Tap a column here or in the picture, then pick what it is for.</p>}
        <BayMap design={d} bay={bay} setBay={setBay} />
        <h4>{bays > 1 ? 'Column ' + (bay + 1) : 'Inside'}</h4>
        <div className="insides" role="group" aria-label={'What column ' + (bay + 1) + ' is for'}>
          {INSIDES.map(x => (
            <button type="button" key={x.id} aria-pressed={inside === x.id} disabled={x.id !== 'shelves' && !roomy} title={x.hint} onClick={() => choose(x.id)}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <path d={x.path} />
              </svg>
              {x.label}
            </button>
          ))}
        </div>
        <p className="hint">{roomy ? hint + '.' : 'Rails need a case at least 550 mm deep, so a hanger fits front to back.'}</p>
        {inside === 'shelves' && (
          <Stepper label="Shelves" value={here} low={0} high={20} onStep={shelves}>
            <small>{bays > 1 ? 'In column ' + (bay + 1) : 'Spaced evenly'}</small>
          </Stepper>
        )}
        {bays > 1 && (
          <button type="button" className="text-button" onClick={everywhere}>
            Make all {plural(bays, 'column')} like this one
          </button>
        )}
      </section>
    </>
  )
}
