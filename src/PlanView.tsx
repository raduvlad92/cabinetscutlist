import { useId, type KeyboardEvent, type ReactNode } from 'react'
import { fmt, round, stretches, type Box, type Design, type Part } from './model'
import { ina, openBox } from './shapes'
import { rove, tabStop } from './roving'
import { Cut, Outline, roomRound } from './roomLines'

type Props = {
  design: Design
  fronts: 'closed' | 'open' | 'hidden'
  selected?: string
  onSelect?: (id: string) => void
  bay?: number
}

/**
 * Plan (top) view. The case is cut at mid-height and seen from above: cut members are solid, what
 * lies below is drawn light and what lies above is dashed. Fronts show their real swing or travel.
 */
export function PlanView({ design: d, fronts, selected, onSelect, bay = 0 }: Props) {
  const uid = useId().replace(/:/g, '')
  const wall = d.intent.form === 'wall'
  const room = d.intent.space.swing
  const around = roomRound(d)
  const hinged = d.doors.filter(door => door.hand)
  const leaf = (id: string) => d.parts.find(p => p.id === id)
  const reach = fronts === 'open' ? Math.max(0, ...hinged.map(door => leaf(door.id)?.box.w ?? 0)) : 0
  const board = wall ? (d.parts.find(p => p.id === selected && p.role === 'Shelf') ?? [...d.parts].sort((a, b) => b.box.y - a.box.y)[0]) : undefined
  const W = Math.max(1, wall ? (board?.box.w ?? 1) : d.width)
  const D = Math.max(1, wall ? (board?.box.d ?? 1) : d.depth)
  const front = Math.max(reach, room > 0 && !wall ? room : 0)
  const scale = Math.max(0.01, Math.min(500 / W, 270 / (D + front + (wall ? 60 : 30))))
  const ox = 330 - (W * scale) / 2 - (wall ? (board?.box.x ?? 0) : 0) * scale
  const top = Math.max(46 + (around && !wall ? Math.max(0, around.back - D) * scale : 0), 200 - ((D + front) * scale) / 2 - 10)
  // Wall boards are drawn from their own front edge; their back edge is the wall plane.
  const z0 = wall ? (board?.box.z ?? 0) : 0
  const sx = (x: number) => ox + x * scale
  const sy = (z: number) => top + (z0 + D - z) * scale
  const P = (x: number, z: number): [number, number] => [sx(x), sy(z)]
  const stop = tabStop(
    d.parts.map(p => p.id),
    selected
  )
  const key = (e: KeyboardEvent<SVGGElement>, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect?.(id)
    }
  }
  const attr = (part: Part) =>
    onSelect
      ? {
          role: 'button',
          tabIndex: part.id === stop ? 0 : -1,
          'aria-label': part.id + ' ' + part.label,
          'aria-pressed': selected === part.id,
          onClick: () => onSelect(part.id),
          onKeyDown: (e: KeyboardEvent<SVGGElement>) => key(e, part.id)
        }
      : {}
  const dimension = (p1: [number, number], p2: [number, number], label: string, offset: number, tone = ''): ReactNode => {
    const a = Math.atan2(p2[1] - p1[1], p2[0] - p1[0])
    const nx = Math.sin(a) * offset,
      ny = -Math.cos(a) * offset
    const [x1, y1, x2, y2] = [p1[0] + nx, p1[1] + ny, p2[0] + nx, p2[1] + ny]
    const mx = (x1 + x2) / 2,
      my = (y1 + y2) / 2
    return (
      <g className={'dimension ' + tone} key={label + p1.join() + offset}>
        <path d={'M' + p1.join(',') + ' L' + x1 + ',' + y1 + ' M' + p2.join(',') + ' L' + x2 + ',' + y2} />
        <line x1={x1} y1={y1} x2={x2} y2={y2} markerStart={'url(#' + uid + 'a)'} markerEnd={'url(#' + uid + 'a)'} />
        <rect x={mx - (label.length * 3.8 + 8)} y={my - 10} width={label.length * 7.6 + 16} height="20" rx="4" />
        <text x={mx} y={my + 4} textAnchor="middle">
          {label}
        </text>
      </g>
    )
  }
  const rect = (b: Box, cls: string, part?: Part, extra = '') => {
    const [x1, y1] = P(b.x, b.z + b.d)
    return (
      <g
        key={(part?.id ?? cls) + b.x + ',' + b.z}
        className={'drawing-part plan-' + cls + (part && selected === part.id ? ' draw-selected' : '') + extra}
        {...(part ? attr(part) : {})}
      >
        <rect className="surface" x={x1} y={y1} width={Math.max(1, b.w * scale)} height={Math.max(1, b.d * scale)} />
      </g>
    )
  }
  const defs = (
    <defs>
      <marker id={uid + 'a'} viewBox="0 0 8 8" markerWidth="6" markerHeight="6" refX="4" refY="4" orient="auto-start-reverse">
        <path d="M 7 1 L 1 4 L 7 7" fill="none" stroke="#536b95" strokeWidth="1.2" />
      </marker>
      <pattern id={uid + 'h'} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="6" stroke="#7b5634" strokeWidth="1.4" />
      </pattern>
      <pattern id={uid + 'w'} patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="8" stroke="#8092b1" strokeWidth="1" />
      </pattern>
    </defs>
  )
  // The wall behind, where it really is: a case held off it by a skirting board or a column shows the gap.
  const back = Math.max(z0 + D, around && !wall ? around.back : 0)
  const wallBand = (x0: number, x1: number) => (
    <g className="plan-wall">
      <rect x={sx(x0)} y={sy(back) - 14} width={(x1 - x0) * scale} height="14" fill={'url(#' + uid + 'w)'} />
      <line x1={sx(x0)} x2={sx(x1)} y1={sy(back)} y2={sy(back)} stroke="#8092b1" strokeWidth="1.5" />
    </g>
  )
  /** The side walls and what is on the walls, seen from above; what the cut goes over is dashed. */
  const roomPlan = around && !wall && (
    <g className="room-lines">
      {around.things.map(({ thing, box: b, name, solid }) => {
        const [x1, y1] = P(b.x, b.z + b.d)
        const cut = b.y < d.height / 2 && b.y + b.h > d.height / 2
        return (
          <Outline key={thing.id} x={x1} y={y1} w={b.w * scale} h={b.d * scale} name={name} solid={solid && cut} hidden={!cut} label={solid ? 'in' : null} />
        )
      })}
      <g className="ceiling-line">
        {around.left !== undefined && <Cut from={P(around.left, -front)} to={P(around.left, back)} out={[-7, 7]} />}
        {around.right !== undefined && <Cut from={P(around.right, -front)} to={P(around.right, back)} out={[7, -7]} />}
      </g>
    </g>
  )

  if (wall) {
    if (!board)
      return (
        <svg className="drawing drawing-plan" viewBox="0 0 660 390" role="group" aria-label="Plan drawing">
          {defs}
        </svg>
      )
    const b = board.box
    const brackets = d.hardware.filter(h => h.box && h.partIds.includes(board.id) && h.sku.startsWith('10928-'))
    const centres = brackets.map(h => round(h.box!.x + h.box!.w / 2))
    const stops = [b.x, ...centres, b.x + b.w]
    return (
      <svg className="drawing drawing-plan" viewBox="0 0 660 390" role="group" aria-label="Plan drawing" onKeyDown={rove}>
        {defs}
        {wallBand(b.x - 40, b.x + b.w + 40)}
        {rect(b, 'cut', board)}
        {brackets.map(h => (
          <g key={h.id} className="plan-hidden">
            <polygon
              points={ina(h.box!)
                .arm.map(([x, z]) => P(x, z).join(','))
                .join(' ')}
            />
            <line x1={sx(h.box!.x + h.box!.w / 2)} x2={sx(h.box!.x + h.box!.w / 2)} y1={sy(b.z + b.d) - 6} y2={sy(b.z) + 6} />
          </g>
        ))}
        {dimension(P(b.x + b.w, b.z), P(b.x + b.w, b.z + b.d), fmt(b.d) + ' mm', -28)}
        {dimension(P(b.x, b.z), P(b.x + b.w, b.z), fmt(b.w) + ' mm', -54)}
        {stops.slice(1).map((s, n) => dimension(P(stops[n], b.z), P(s, b.z), fmt(round(s - stops[n])), -22, 'chain'))}
        <text className="plan-caption" x="330" y="376" textAnchor="middle">
          {board.id} seen from above · {brackets.length} bracket centres from its left end
        </text>
      </svg>
    )
  }

  const H = d.height
  const plane = H / 2
  const cut = d.parts.filter(p => p.role !== 'Door' && p.box.y < plane && p.box.y + p.box.h > plane)
  const below = d.parts.filter(p => (p.role === 'Shelf' || p.role === 'Base') && p.box.y + p.box.h <= plane).sort((a, b) => a.box.y - b.box.y)
  const above = d.parts.filter(p => (p.role === 'Brace rail' || p.role === 'Top') && p.box.y >= plane)
  const tracks = d.hardware.filter(h => h.sku === 'SL-PROFILE' && h.box && h.box.y < plane)
  const doors = fronts === 'hidden' ? [] : d.parts.filter(p => p.role === 'Door')
  const fill: ReactNode[] = []
  const notes: ReactNode[] = []
  for (const part of doors) {
    const door = d.doors.find(door => door.id === part.id)
    if (!door) continue
    const b = part.box
    if (door.hand && fronts === 'open') {
      // The arc shows the hinge's full swing; a leaf that meets its neighbour is drawn where they touch.
      const dir = door.hand === 'left' ? 1 : -1
      const turn =
        (deg: number) =>
        (u: number, v: number): [number, number] => {
          const a = (deg * Math.PI) / 180
          return P(door.pivot + dir * (u * Math.cos(a) + v * Math.sin(a)), -u * Math.sin(a) + v * Math.cos(a))
        }
      const map = turn(door.limit?.angle ?? door.angle)
      const corners = [map(0, 0), map(b.w, 0), map(b.w, b.d), map(0, b.d)]
      const start = P(door.pivot + dir * b.w, 0)
      const end = turn(door.angle)(b.w, 0)
      fill.push(
        <g key={part.id} className={'drawing-part plan-door' + (selected === part.id ? ' draw-selected' : '')} {...attr(part)}>
          <path className="plan-swing" d={'M' + start.join(',') + ' A' + b.w * scale + ' ' + b.w * scale + ' 0 0 ' + (dir > 0 ? 1 : 0) + ' ' + end.join(',')} />
          <polygon className="surface" points={corners.map(c => c.join(',')).join(' ')} />
        </g>
      )
    } else {
      fill.push(rect(fronts === 'open' ? openBox(d, part, bay) : b, 'door', part))
    }
  }
  if (fronts === 'open' && hinged.length) {
    const first = hinged[0]
    notes.push(dimension(P(first.pivot, 0), P(first.pivot, -reach), 'swing ' + fmt(reach) + ' mm', first.hand === 'left' ? 34 : -34, 'travel'))
  }
  if (room > 0) {
    const short = hinged.length > 0 && room < reach
    notes.push(
      <g key="room" className={'plan-room' + (short ? ' short' : '')}>
        <line x1={sx(-30)} x2={sx(d.width + 30)} y1={sy(-room)} y2={sy(-room)} />
        <text x={sx(d.width + 34)} y={sy(-room) + 4}>
          {short ? 'measured room ' + fmt(room) + ' mm · too short' : 'measured room ' + fmt(room) + ' mm'}
        </text>
      </g>
    )
  }
  if (fronts === 'open')
    for (const run of d.runs) {
      const moved = run.ids.map(id => leaf(id)!).find(p => p && openBox(d, p, bay).x !== p.box.x)
      if (moved) {
        const [a, b] = [moved.box.x, openBox(d, moved, bay).x].sort((m, n) => m - n)
        notes.push(dimension(P(a + moved.box.w / 2, 0), P(b + moved.box.w / 2, 0), fmt(run.access) + ' mm travel', -22, 'travel'))
      }
    }
  for (const b of d.bays) {
    if (d.bays.length > 4 && b.id !== bay) continue
    const clear = fronts === 'open' && b.access !== undefined ? b.access : b.width
    const label = fronts === 'open' && b.access !== undefined ? fmt(clear) + ' clear' : fmt(b.width)
    const x0 = d.runs.length && fronts === 'open' && b.access !== undefined ? accessStart(d, b.id, bay) : b.x + (b.width - clear) / 2
    notes.push(dimension(P(x0, D * 0.55), P(x0 + clear, D * 0.55), label, 0, fronts === 'open' ? 'access' : ''))
  }
  return (
    <svg className="drawing drawing-plan" viewBox="0 0 660 390" role="group" aria-label="Plan drawing" onKeyDown={rove}>
      {defs}
      {wallBand(around?.left ?? -30, around?.right ?? d.width + 30)}
      {roomPlan}
      {below.map(p => rect(p.box, 'below', p))}
      {cut.map(p => rect(p.box, 'cut', p))}
      {above.map(p => rect(p.box, 'above', p))}
      {tracks.map(h => (
        <line
          key={h.id}
          className="plan-track"
          x1={sx(h.box!.x)}
          x2={sx(h.box!.x + h.box!.w)}
          y1={sy(h.box!.z + h.box!.d / 2)}
          y2={sy(h.box!.z + h.box!.d / 2)}
        />
      ))}
      {fill}
      {stretches(d).map(s => (
        <g key={'w' + s.x}>{dimension(P(s.x, D), P(s.x + s.width, D), fmt(s.width) + ' mm', 24 + (back - z0 - D) * scale)}</g>
      ))}
      {dimension(P(0, 0), P(0, D), fmt(D) + ' mm', 30)}
      {notes}
      <text className="plan-caption" x="330" y="378" textAnchor="middle">
        Cut at {fmt(round(plane))} mm, seen from above · front at the bottom
      </text>
    </svg>
  )
}

/** Left edge of the reachable gap in a sliding bay with the other leaves parked. */
function accessStart(d: Design, bayId: number, active: number) {
  const b = d.bays[bayId]
  const run = d.runs.find(r => r.x <= b.x + 0.001 && r.x + r.width >= b.x + b.width - 0.001)
  if (!run) return b.x
  const left = Math.max(0, Math.min(b.x + b.width, run.x + run.access) - Math.max(b.x, run.x))
  const right = Math.max(0, Math.min(b.x + b.width, run.x + run.width) - Math.max(b.x, run.x + run.width - run.access))
  if (bayId !== active) return b.x + (b.width - (b.access ?? b.width)) / 2
  return left > right ? Math.max(b.x, run.x) : Math.max(b.x, run.x + run.width - run.access)
}
