import { X } from 'lucide-react'
import { examples, type Example } from '../examples'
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

/** What Boardform is for, in two lines, and the five projects to start from. */
export function Welcome({ choose, close }: { choose: (example: Example) => void; close: () => void }) {
  return (
    <section className="welcome panel" aria-labelledby="welcome-title">
      <div className="welcome-copy">
        <h2 id="welcome-title">Plan it here, build it in the workshop</h2>
        <p>
          Pick a starting point and change the sizes. Boardform works out every board to cut, the fittings to buy and the build steps, ready to print. Free, no
          sign-up, saved in this browser.
        </p>
      </div>
      <div className="example-list" role="group" aria-label="Start from an example">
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
      <button type="button" className="icon-button welcome-close" aria-label="Close the examples" title="Close" onClick={close}>
        <X size={16} />
      </button>
    </section>
  )
}
