import { useId, type KeyboardEvent, type ReactNode } from 'react'
import { fmt, type Design } from './model'
import { dot, isoScene, screenX, screenY, shade, type Face, type V } from './iso'
import { rove, tabStop } from './roving'

type Props = {
  design: Design
  fronts: 'closed' | 'open' | 'hidden'
  selected?: string
  onSelect?: (id: string) => void
  outline?: Design
  bay?: number
  visible?: string[]
  fresh?: string[]
  fittings?: string[]
  hardwareVisible?: string[]
}
export function IsoView({ design: d, fronts, selected, onSelect, outline, bay = 0, visible, fresh = [], fittings = [], hardwareVisible }: Props) {
  const uid = useId().replace(/:/g, '')
  const wall = d.intent.form === 'wall'
  const {
    parts,
    solids: ordered,
    wallZ,
    wallShelves,
    wallPatch,
    footprint,
    requested,
    room
  } = isoScene(d, { fronts, bay, visible, fittings, hardwareVisible, outline })
  const classes = (id: string) => (selected === id ? ' draw-selected' : '') + (fresh.includes(id) || fittings.includes(id) ? ' draw-fresh' : '')
  // Fit everything, including open leaves and context, into the drawing with room for dimensions.
  const all = [
    ...ordered.flatMap(s => [...s.faces, ...s.decals].flatMap(f => f.pts)),
    ...wallPatch,
    ...footprint,
    ...requested.flatMap(f => f.pts),
    ...(room ? [...room.floor, ...room.wall, ...room.ceilings.flatMap(strip => strip.pts)] : [])
  ]
  const span = all.length
    ? [Math.min(...all.map(screenX)), Math.min(...all.map(screenY)), Math.max(...all.map(screenX)), Math.max(...all.map(screenY))]
    : [0, 0, 1, 1]
  const margin = { left: 34, right: 86, top: 52, bottom: 34 }
  const scale = Math.max(
    0.005,
    Math.min(
      (660 - margin.left - margin.right) / Math.max(1, span[2] - span[0]),
      (390 - margin.top - margin.bottom) / Math.max(1, span[3] - span[1]),
      wall ? 0.5 : 0.66
    )
  )
  const ox = margin.left + (660 - margin.left - margin.right - (span[2] - span[0]) * scale) / 2 - span[0] * scale
  const oy = margin.top + (390 - margin.top - margin.bottom - (span[3] - span[1]) * scale) / 2 - span[1] * scale
  const project = (p: V): [number, number] => [ox + screenX(p) * scale, oy + screenY(p) * scale]
  const points = (pts: V[]) =>
    pts
      .map(p =>
        project(p)
          .map(n => Math.round(n * 100) / 100)
          .join(',')
      )
      .join(' ')
  const polygon = (f: Face, key: number, surface = !f.flat) => (
    <polygon
      key={key}
      className={surface ? 'surface' : undefined}
      points={points(f.pts)}
      fill={shade(f)}
      stroke={f.m.stroke}
      strokeWidth={f.m.width}
      strokeLinejoin="round"
    />
  )

  const dimension = (p1: [number, number], p2: [number, number], label: string, offset: number) => {
    const a = Math.atan2(p2[1] - p1[1], p2[0] - p1[0])
    const nx = Math.sin(a) * offset,
      ny = -Math.cos(a) * offset
    const [x1, y1, x2, y2] = [p1[0] + nx, p1[1] + ny, p2[0] + nx, p2[1] + ny]
    const mx = (x1 + x2) / 2,
      my = (y1 + y2) / 2
    return (
      <g className="dimension" key={label + offset}>
        <path d={'M' + p1.join(',') + ' L' + x1 + ',' + y1 + ' M' + p2.join(',') + ' L' + x2 + ',' + y2} />
        <line x1={x1} y1={y1} x2={x2} y2={y2} markerStart={'url(#' + uid + 'arrow)'} markerEnd={'url(#' + uid + 'arrow)'} />
        <rect x={mx - (label.length * 3.8 + 8)} y={my - 10} width={label.length * 7.6 + 16} height="20" rx="4" />
        <text x={mx} y={my + 4} textAnchor="middle">
          {label}
        </text>
      </g>
    )
  }
  const dims: ReactNode[] = []
  const board = wall
    ? (parts.find(p => p.id === selected && p.role === 'Shelf') ?? parts.filter(p => p.role === 'Shelf').sort((a, b) => b.box.y - a.box.y)[0])
    : undefined
  if (visible && !parts.length) {
    // An assembly step without parts yet shows only its fittings.
  } else if (board) {
    const b = board.box,
      top = b.y + b.h
    dims.push(dimension(project([b.x, top, b.z + b.d]), project([b.x + b.w, top, b.z + b.d]), fmt(b.w) + ' mm', 20))
    dims.push(dimension(project([b.x, top, b.z]), project([b.x, top, b.z + b.d]), fmt(b.d) + ' mm', 36))
  } else if (!wall && parts.length) {
    // Under a slope the case is taller at the front than at the back: both heights are shown, and the
    // width moves to the front edge of the base, clear of the ceiling.
    const side = parts.find(p => p.id === 'F-R' && p.shape)
    if (side) {
      const back = Math.max(...side.shape!.profile.map(([z]) => z))
      const backTop = Math.max(...side.shape!.profile.filter(([z]) => z > back - 1e-6).map(([, y]) => y))
      dims.push(dimension(project([0, 0, 0]), project([d.width, 0, 0]), fmt(d.width) + ' mm', -24))
      dims.push(dimension(project([0, 0, 0]), project([0, d.height, 0]), fmt(d.height) + ' mm', 24))
      dims.push(dimension(project([d.width, 0, back]), project([d.width, backTop, back]), fmt(Math.round(backTop * 10) / 10) + ' mm', -26))
    } else {
      dims.push(dimension(project([0, d.height, d.depth]), project([d.width, d.height, d.depth]), fmt(d.width) + ' mm', 20))
    }
    dims.push(dimension(project([d.width, 0, 0]), project([d.width, 0, d.depth]), fmt(d.depth) + ' mm', -22))
  }
  const tag =
    board &&
    (() => {
      const [x, y] = project([board.box.x + board.box.w * 0.55, board.box.y, board.box.z])
      return (
        <g className="part-tag">
          <path d={'M' + x + ',' + (y + 1) + ' l18,26 h18'} />
          <rect x={x + 36} y={y + 17} width="49" height="20" rx="5" />
          <text x={x + 60.5} y={y + 31} textAnchor="middle">
            {board.id}
          </text>
        </g>
      )
    })()

  const key = (e: KeyboardEvent<SVGGElement>, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect?.(id)
    }
  }
  const stop = tabStop(
    parts.map(p => p.id),
    selected
  )
  return (
    <svg className="drawing drawing-assembly" viewBox="0 0 660 390" role="group" aria-label="Isometric assembly drawing" onKeyDown={rove}>
      <defs>
        <marker id={uid + 'arrow'} viewBox="0 0 8 8" markerWidth="6" markerHeight="6" refX="4" refY="4" orient="auto-start-reverse">
          <path d="M 7 1 L 1 4 L 7 7" fill="none" stroke="#536b95" strokeWidth="1.2" />
        </marker>
        <pattern id={uid + 'grain'} patternUnits="userSpaceOnUse" width="59" height="14" patternTransform="skewY(-9)">
          <path d="M-6 5 C8 -1 13 13 31 6 S49 0 66 6 M-8 13 Q15 7 32 11 T65 10" fill="none" stroke="#a06c3a" strokeOpacity=".22" strokeWidth=".6" />
        </pattern>
        <linearGradient id={uid + 'cast'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#40557a" stopOpacity=".2" />
          <stop offset="1" stopColor="#40557a" stopOpacity="0" />
        </linearGradient>
        <filter id={uid + 'blur'} x="-.2" y="-.6" width="1.4" height="2.2">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <filter id={uid + 'soft'} x="-.1" y="-.5" width="1.2" height="2">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      {room && (
        <g className="room">
          {room.floor.length > 0 && <polygon className="room-floor" points={points(room.floor)} />}
          {room.wall.length > 0 && <polygon className="room-wall" points={points(room.wall)} />}
          {room.ceilings
            .filter(strip => !strip.above)
            .map((strip, n) => (
              <polygon key={n} className="room-ceiling" points={points(strip.pts)} />
            ))}
          <polyline className="room-cut" points={points(room.cut)} />
        </g>
      )}
      {wallPatch.length > 0 && <polygon points={points(wallPatch)} fill="#e3ebf8" stroke="#c6d4ea" strokeWidth=".8" />}
      {wallShelves
        .filter(p => parts.includes(p))
        .map(p => (
          <polygon
            key={'cast' + p.id}
            points={points([
              [p.box.x, p.box.y, wallZ],
              [p.box.x + p.box.w, p.box.y, wallZ],
              [p.box.x + p.box.w, p.box.y - 80, wallZ],
              [p.box.x, p.box.y - 80, wallZ]
            ])}
            fill={'url(#' + uid + 'cast)'}
            filter={'url(#' + uid + 'soft)'}
          />
        ))}
      {footprint.length > 0 && parts.length > 0 && <polygon points={points(footprint)} fill="#6d84a6" opacity=".24" filter={'url(#' + uid + 'blur)'} />}
      {ordered.map(s => {
        const attr =
          s.part && onSelect
            ? {
                role: 'button',
                tabIndex: s.part.id === stop ? 0 : -1,
                'aria-label': s.part.id + ' ' + s.part.label,
                'aria-pressed': selected === s.part.id,
                onClick: () => onSelect(s.part!.id),
                onKeyDown: (e: KeyboardEvent<SVGGElement>) => key(e, s.part!.id)
              }
            : {}
        return (
          <g key={s.key} className={'drawing-part' + classes(s.key)} {...attr}>
            {s.faces.map((f, n) => polygon(f, n))}
            {s.faces
              .filter(f => f.grain && dot(f.n!, [0, 1, 0]) > 0.5)
              .map((f, n) => (
                <polygon key={'g' + n} points={points(f.pts)} fill={'url(#' + uid + 'grain)'} pointerEvents="none" />
              ))}
            {s.decals.map((f, n) => polygon(f, 100 + n, false))}
          </g>
        )
      })}
      {room && (
        <g className="room">
          {room.ceilings
            .filter(strip => strip.above)
            .map((strip, n) => (
              <polygon key={n} className="room-ceiling over" points={points(strip.pts)} />
            ))}
          {room.ceilings.some(strip => strip.above) && <polyline className="room-cut" points={points(room.cut)} />}
          {(() => {
            const [x, y] = project(room.label)
            return (
              <text x={x + 9} y={y + 4} textAnchor="start">
                {room.text}
              </text>
            )
          })()}
        </g>
      )}
      {requested.length > 0 && (
        <g className="requested-outline">
          {requested.map((f, n) => (
            <polygon key={n} points={points(f.pts)} />
          ))}
        </g>
      )}
      {dims}
      {tag}
    </svg>
  )
}
