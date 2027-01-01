import { memo } from 'react'
import { contents, type Item } from '../contents'
import type { Design, Part, Purpose } from '../model'
import { openBox, pull } from '../shapes'

const r1 = (n: number) => Math.round(n * 10) / 10

/** Side views of the four kinds of shoe, in a unit square: heel at x 0, toe at x 1, y up. */
const SHOE: { upper: string; sole: string; detail: string }[] = [
  // A trainer: a thick sole, a padded collar and laces.
  {
    upper: 'M.05 .2 L.05 .74 Q.06 .84 .17 .83 L.33 .8 Q.42 .63 .56 .56 L.8 .44 Q.97 .38 .98 .2 Z',
    sole: 'M0 .06 Q0 0 .07 0 L.92 0 Q1 0 1 .1 L1 .22 L0 .22 Z',
    detail: 'M.38 .7 L.44 .62 M.45 .66 L.51 .58 M.52 .62 L.58 .54 M.2 .42 Q.45 .34 .7 .36'
  },
  // A shoe with laces: a thin sole and a low heel.
  {
    upper: 'M.04 .15 L.05 .66 Q.13 .74 .23 .7 L.37 .66 Q.5 .53 .66 .47 Q.93 .4 .98 .25 L.98 .15 Z',
    sole: 'M.02 0 L.2 0 L.2 .08 L.98 .08 Q1 .08 1 .14 L1 .17 L.02 .17 Z',
    detail: 'M.4 .62 L.46 .55 M.47 .58 L.53 .51 M.3 .66 Q.32 .4 .3 .2'
  },
  // A court shoe on a heel.
  {
    upper: 'M.03 .42 L.03 .72 Q.12 .78 .22 .66 Q.46 .5 .7 .36 Q.98 .25 1 .1 Q.98 .03 .86 .03 L.6 .03 Q.34 .1 .14 .42 Z',
    sole: 'M.05 .42 L.13 .42 L.11 0 L.07 0 Z',
    detail: ''
  },
  // An ankle boot with a pull tab.
  {
    upper: 'M.05 .12 L.05 .97 Q.05 1 .1 1 L.4 1 Q.44 1 .44 .96 L.45 .52 Q.62 .43 .8 .37 Q.99 .31 .99 .12 Z',
    sole: 'M.03 0 L.24 0 L.24 .05 L.97 .05 Q1 .05 1 .1 L1 .14 L.03 .14 Z',
    detail: 'M.05 .9 L.01 .9 L.01 1.04 L.08 1.04 M.42 .96 Q.4 .7 .45 .52'
  }
]

/** One stored thing, drawn front on, in design coordinates with y up. */
function ItemShape({ item }: { item: Item }) {
  const { x, y, w, h } = item.box
  const at = (u: number, v: number) => r1(x + u * w) + ' ' + r1(y + v * h)
  switch (item.kind) {
    case 'book': {
      const rotate = item.lean ? 'rotate(' + r1((item.lean * 180) / Math.PI) + ' ' + x + ' ' + y + ')' : undefined
      return (
        <g transform={rotate}>
          <rect className="item" x={x} y={y} width={w} height={h} fill={item.colour} />
          {item.flat ? (
            <rect x={x + w * 0.08} y={y + h * 0.42} width={w * 0.84} height={h * 0.16} fill={item.accent} opacity=".7" />
          ) : item.variant === 0 ? (
            <>
              <rect x={x} y={y + h * 0.84} width={w} height={h * 0.035} fill={item.accent} opacity=".8" />
              <rect x={x} y={y + h * 0.1} width={w} height={h * 0.035} fill={item.accent} opacity=".8" />
            </>
          ) : item.variant === 1 ? (
            <rect x={x} y={y + h * 0.7} width={w} height={h * 0.12} fill={item.accent} opacity=".75" />
          ) : (
            <rect x={x + w * 0.22} y={y + h * 0.5} width={w * 0.56} height={h * 0.22} fill={item.accent} opacity=".8" />
          )}
        </g>
      )
    }
    case 'sleeve':
      return <rect x={x} y={y} width={w} height={h} fill={item.colour} />
    case 'cover':
      return (
        <g>
          <rect className="item" x={x} y={y} width={w} height={h} fill={item.colour} />
          {item.variant === 0 && <circle cx={x + w * 0.5} cy={y + h * 0.55} r={w * 0.26} fill={item.accent} />}
          {item.variant === 1 && [0.2, 0.42, 0.64].map(v => <rect key={v} x={x} y={y + h * v} width={w} height={h * 0.1} fill={item.accent} />)}
          {item.variant === 2 && <path d={'M' + at(0, 0) + ' L' + at(1, 0) + ' L' + at(0, 1) + ' Z'} fill={item.accent} />}
          <rect x={x + w * 0.08} y={y + h * 0.08} width={w * 0.38} height={h * 0.07} fill="#ffffff" opacity=".85" />
        </g>
      )
    case 'disc':
      return (
        <g>
          <circle cx={x + w / 2} cy={y + h / 2} r={w / 2} fill={item.colour} />
          <circle className="groove" cx={x + w / 2} cy={y + h / 2} r={w * 0.4} />
          <circle className="groove" cx={x + w / 2} cy={y + h / 2} r={w * 0.3} />
          <circle cx={x + w / 2} cy={y + h / 2} r={w * 0.16} fill={item.accent} />
          <circle cx={x + w / 2} cy={y + h / 2} r={w * 0.018} fill="#f2f3ee" />
        </g>
      )
    case 'shoe': {
      const shape = SHOE[item.variant] ?? SHOE[0]
      // A pair seen from the side: the far shoe peeks out behind the near one.
      const shoe = (dx: number, far: boolean) => (
        <g transform={'translate(' + r1(x + dx) + ' ' + y + ') scale(' + r1(w * 0.86) + ' ' + h + ')'} opacity={far ? 0.78 : 1}>
          <path className="item" d={shape.upper} fill={item.colour} />
          <path d={shape.sole} fill={item.accent} />
          {!far && shape.detail && <path className="writing" d={shape.detail} />}
        </g>
      )
      return (
        <g>
          {shoe(w * 0.1, true)}
          {shoe(0, false)}
        </g>
      )
    }
    case 'file':
      return (
        <g transform={item.lean ? 'rotate(' + r1((item.lean * 180) / Math.PI) + ' ' + x + ' ' + y + ')' : undefined}>
          <rect className="item" x={x} y={y} width={w} height={h} fill={item.colour} />
          <rect x={x + w * 0.16} y={y + h * 0.5} width={w * 0.68} height={h * 0.34} fill={item.accent} />
          <path className="writing" d={'M' + at(0.26, 0.74) + ' L' + at(0.74, 0.74) + ' M' + at(0.26, 0.64) + ' L' + at(0.62, 0.64)} />
          <circle cx={x + w / 2} cy={y + h * 0.2} r={w * 0.16} fill="#000000" opacity=".42" />
        </g>
      )
    case 'jar': {
      const lid = item.variant === 1 ? 0.16 : 0.1
      return (
        <g>
          <rect className="item" x={x} y={y} width={w} height={h * (0.92 - lid)} rx={w * 0.16} fill={item.colour} />
          <rect x={x + w * 0.1} y={y + h * (0.86 - lid)} width={w * 0.8} height={h * 0.08} fill={item.colour} />
          <rect className="item" x={x + w * 0.06} y={y + h * (1 - lid)} width={w * 0.88} height={h * lid} rx={w * 0.04} fill={item.accent} />
          <rect x={x + w * 0.18} y={y + h * 0.26} width={w * 0.64} height={h * 0.26} fill="#f3ecd9" />
          <rect x={x + w * 0.12} y={y + h * 0.1} width={w * 0.08} height={h * 0.66} fill="#ffffff" opacity=".32" />
        </g>
      )
    }
    case 'tin':
      return (
        <g>
          <rect className="item" x={x} y={y} width={w} height={h} fill={item.colour} />
          <rect x={x} y={y + h * 0.2} width={w} height={h * 0.6} fill={item.accent} />
          <path className="writing" d={'M' + at(0, 0.94) + ' L' + at(1, 0.94) + ' M' + at(0, 0.06) + ' L' + at(1, 0.06)} />
        </g>
      )
    case 'garment': {
      // Seen along the rail a garment shows its shoulder and sleeve, narrow at the hook.
      const neck = y + h - 58
      return (
        <g>
          <path className="hook" d={'M' + r1(x + w / 2) + ' ' + neck + ' L' + r1(x + w / 2) + ' ' + r1(y + h)} />
          <path
            className="item"
            d={
              'M' +
              r1(x + w * 0.5) +
              ' ' +
              neck +
              ' Q' +
              r1(x + w) +
              ' ' +
              r1(neck - 20) +
              ' ' +
              r1(x + w) +
              ' ' +
              r1(neck - 90) +
              ' L' +
              r1(x + w * 0.94) +
              ' ' +
              y +
              ' L' +
              r1(x + w * 0.06) +
              ' ' +
              y +
              ' L' +
              x +
              ' ' +
              r1(neck - 90) +
              ' Q' +
              x +
              ' ' +
              r1(neck - 20) +
              ' ' +
              r1(x + w * 0.5) +
              ' ' +
              neck +
              ' Z'
            }
            fill={item.colour}
          />
          {item.variant !== 4 && <path className="writing" d={'M' + r1(x + w * 0.5) + ' ' + r1(neck - 30) + ' L' + r1(x + w * 0.5) + ' ' + r1(y + 12)} />}
        </g>
      )
    }
    case 'fold':
      return <rect className="item" x={x} y={y} width={w} height={h} rx={Math.min(h / 2, 14)} fill={item.colour} />
    case 'bag':
      return (
        <g>
          <path
            className="strap"
            d={'M' + at(0.28, 0.72) + ' Q' + at(0.3, 1) + ' ' + at(0.5, 1) + ' Q' + at(0.7, 1) + ' ' + at(0.72, 0.72)}
            stroke={item.colour}
          />
          <rect className="item" x={x} y={y} width={w} height={h * 0.74} rx="18" fill={item.colour} />
          <rect x={x + w * 0.44} y={y + h * 0.5} width={w * 0.12} height={h * 0.1} fill={item.accent} />
        </g>
      )
    case 'box':
      return (
        <g>
          <rect className="item" x={x} y={y} width={w} height={h} fill={item.colour} />
          <rect x={x} y={y + h * 0.84} width={w} height={h * 0.03} fill={item.accent} opacity=".6" />
          <rect x={x + w * 0.36} y={y + h * 0.6} width={w * 0.28} height={Math.min(h * 0.1, 30)} rx="10" fill={item.accent} />
          <rect x={x + w * 0.08} y={y + h * 0.32} width={w * 0.22} height={h * 0.14} fill="#f6f3ea" />
        </g>
      )
  }
}

/** A door leaf open: hinged leaves are seen swung out past their hinge, sliding leaves slid aside. */
function Leaf({ d, part }: { d: Design; part: Part }) {
  const door = d.doors.find(item => item.id === part.id)
  if (!door) return null
  const b = part.box
  if (door.hand) {
    // Seen from the front a leaf open past 90° shows its inside face, beyond the hinge line. The free edge
    // is nearer, so it is drawn a little taller, which is what makes it read as open.
    const angle = ((door.limit?.angle ?? door.angle) * Math.PI) / 180
    const out = b.w * Math.max(0.2, -Math.cos(angle))
    const edge = door.hand === 'left' ? door.pivot - out : door.pivot + out
    const grow = b.h * 0.035
    const points = [
      [door.pivot, b.y],
      [edge, b.y - grow],
      [edge, b.y + b.h + grow],
      [door.pivot, b.y + b.h]
    ]
    return (
      <g>
        <polygon className="leaf-open" points={points.map(p => p.map(r1).join(',')).join(' ')} />
        {[0.12, 0.84].map(v => (
          <rect key={v} className="hinge" x={door.pivot - 3} y={b.y + b.h * v} width="6" height={Math.min(60, b.h * 0.05)} />
        ))}
      </g>
    )
  }
  const at = openBox(d, part, 0)
  const handle = pull(d, part, at)
  return (
    <g>
      <rect className="leaf" x={at.x} y={at.y} width={at.w} height={at.h} />
      {handle && (
        <rect
          className="pull"
          x={handle.x - handle.width / 2}
          y={handle.y - handle.length / 2}
          width={handle.width}
          height={handle.length}
          rx={handle.width / 2}
        />
      )}
    </g>
  )
}

/** A standing person 1.70 m tall, for scale: heel at 0, centred on x 0, in a frame 100 high (y up). */
const PERSON =
  'M-4.2 81 Q-11 80.6 -12.8 78.4 Q-14 76.8 -14.2 73 L-15.4 49.2 Q-15.4 47.2 -13.4 47.2 Q-11.9 47.2 -11.8 48.8 L-11 68 L-10.4 47 L-9.4 2.6 Q-9.3 0 -6.8 0 L-3.4 0 Q-1.5 0 -1.4 2.4 L-0.7 44 L0.7 44 L1.4 2.4 Q1.5 0 3.4 0 L6.8 0 Q9.3 0 9.4 2.6 L10.4 47 L11 68 L11.8 48.8 Q11.9 47.2 13.4 47.2 Q15.4 47.2 15.4 49.2 L14.2 73 Q14 76.8 12.8 78.4 Q11 80.6 4.2 81 Q2.6 82.6 0 82.6 Q-2.6 82.6 -4.2 81 Z'

type Props = {
  design: Design
  purpose: Purpose | undefined
  className?: string
  /** A 1.70 m person beside the case, so its size is clear at a glance. */
  person?: boolean
  /** Leaves drawn open so the things inside show; a small thumbnail leaves them off. */
  doors?: boolean
  label?: string
}

/**
 * The finished case seen from the front, full of what it was made for: the back, the things on every
 * level, the boards in front of them, and the doors standing open.
 */
export const FilledFront = memo(function FilledFront({ design: d, purpose, className, person = false, doors = true, label }: Props) {
  const items = contents(d, purpose)
  const leaves = doors ? d.parts.filter(p => p.role === 'Door') : []
  const boards = d.parts.filter(p => p.role !== 'Door' && p.role !== 'Back')
  // Open hinged leaves reach past the sides; the person stands a step to the right.
  const reach = leaves.reduce(
    (span, part) => {
      const door = d.doors.find(item => item.id === part.id)
      if (!door?.hand) return span
      const out = part.box.w * 0.4
      return [Math.min(span[0], door.pivot - out), Math.max(span[1], door.pivot + out)]
    },
    [0, d.width]
  )
  const gap = Math.max(160, d.width * 0.12)
  const personAt = reach[1] + gap + 260
  const top = Math.max(d.height, person ? 1700 : 0)
  const pad = Math.max(d.width, top) * 0.035
  const left = reach[0] - pad
  const right = (person ? personAt + 260 : reach[1]) + pad
  const height = top * 1.04 + pad * 2
  const viewBox = [r1(left), r1(-pad), r1(right - left), r1(height)].join(' ')
  // Everything below is drawn in design coordinates, y up from the floor.
  const flip = 'matrix(1 0 0 -1 0 ' + r1(height - pad * 2) + ')'
  return (
    <svg
      className={'filled-front ' + (className ?? '')}
      viewBox={viewBox}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <g transform={flip}>
        <line className="floor" x1={left} x2={right} y1="0" y2="0" />
        {person && (
          <g className="person" transform={'translate(' + r1(personAt) + ' 0) scale(17)'}>
            <path d={PERSON} />
            <circle cx="0" cy="91.4" r="7.4" />
          </g>
        )}
        <rect className="inside" x={0} y={0} width={d.width} height={d.height} />
        {items.map((item, n) => (
          <ItemShape key={n} item={item} />
        ))}
        {d.bays.flatMap(bay =>
          (bay.rails ?? []).map(rail => <rect key={bay.id + '/' + rail.y} className="rail" x={bay.x} y={rail.y - 15} width={bay.width} height="30" />)
        )}
        {boards.map(p => (
          <rect key={p.id} className="board" x={p.box.x} y={p.box.y} width={p.box.w} height={p.box.h} />
        ))}
        {[...leaves]
          .sort((a, b) => b.box.z - a.box.z)
          .map(p => (
            <Leaf key={p.id} d={d} part={p} />
          ))}
      </g>
    </svg>
  )
})
