import type { CSSProperties } from 'react'
import { FINISHES, FLOORS, WALLS } from '../../look'
import type { Look } from '../../model'

const ROWS = [
  { key: 'body', label: 'The case', list: FINISHES },
  { key: 'front', label: 'The doors', list: FINISHES },
  { key: 'wall', label: 'Your walls', list: WALLS },
  { key: 'floor', label: 'Your floor', list: FLOORS }
] as const

/** Colours for the furniture and the room it stands in. Nothing here changes a board. */
export function LookTab({ look, setLook, doors }: { look: Look; setLook: (look: Look) => void; doors: boolean }) {
  return (
    <>
      {ROWS.filter(r => doors || r.key !== 'front').map(row => {
        const chosen = row.list.find(x => x.id === look[row.key])
        return (
          <section className="design-group" key={row.key}>
            <h3>
              {row.key === 'body' && !doors ? 'The furniture' : row.label} <small>{chosen?.name}</small>
            </h3>
            <div className="swatches" role="group" aria-label={row.label}>
              {row.list.map(x => (
                <button
                  type="button"
                  key={x.id}
                  aria-label={x.name}
                  title={x.name}
                  aria-pressed={look[row.key] === x.id}
                  className={'wood' in x && x.wood ? 'wood' : 'pattern' in x ? x.pattern : ''}
                  style={{ '--c': x.colour } as CSSProperties}
                  onClick={() => setLook({ ...look, [row.key]: x.id })}
                />
              ))}
            </div>
          </section>
        )
      })}
      <p className="hint design-foot">Colours are for the picture only. The cut list stays the same: pick the real board in step 2.</p>
    </>
  )
}
