import { lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { Item } from './contents'
import { fmt, round, stretches, type Box, type Design, type Part } from './model'
import { IsoView } from './IsoView'
import { PlanView } from './PlanView'
import { ina, openBox, pull } from './shapes'
import { ceilingAt, ceilingProfile } from './ceiling'
import { rove, tabStop } from './roving'
import { RoomLines } from './roomLines'
import type { RoomView } from './view3d/Viewport3D'

export type View = 'assembly' | 'front' | 'side' | 'plan'
export type Fronts = 'closed' | 'open' | 'hidden'
type Props = {
  design: Design
  view: View
  fronts?: Fronts
  selected?: string
  onSelect?: (id: string) => void
  outline?: Design
  bay?: number
  visible?: string[]
  fresh?: string[]
  fittings?: string[]
  hardwareVisible?: string[]
  /** A build step's exploded view (see `explodeFor`). */
  explode?: Record<string, [number, number, number]>
  behind?: boolean
  /** Draws the wall behind a case, for the steps that fix it there. */
  wallBehind?: boolean
  /** A build step's drawing: shaped to what it shows. */
  tight?: boolean
  onMove?: (id: string, deltaMm: number, phase: 'start' | 'move' | 'end' | 'step' | 'cancel', large?: boolean) => void
  /** The main stage: the 3D view is the interactive WebGL one. Print and build steps use the drawn view. */
  interactive?: boolean
  /** What the case holds, shown in the interactive 3D view only. */
  items?: Item[]
  /** Shows the finished piece standing in its room, in the interactive 3D view only. */
  room?: RoomView
}

// three.js is loaded only when the interactive view is first shown.
const Viewport3D = lazy(() => import('./view3d/Viewport3D'))

/** The interactive 3D view, with the drawn isometric while it loads or where WebGL is unavailable. */
function Live3D(props: Props) {
  const [unavailable, setUnavailable] = useState(false)
  const drawn = <IsoView {...props} fronts={props.fronts ?? 'closed'} />
  if (unavailable) return drawn
  return (
    <Suspense fallback={drawn}>
      <Viewport3D
        design={props.design}
        fronts={props.fronts ?? 'closed'}
        bay={props.bay}
        selected={props.selected}
        onSelect={props.onSelect}
        outline={props.outline}
        fresh={props.fresh}
        items={props.items}
        room={props.room}
        onUnavailable={() => setUnavailable(true)}
      />
    </Suspense>
  )
}

export function Drawing(props: Props) {
  if (props.view === 'assembly') return props.interactive ? <Live3D {...props} /> : <IsoView {...props} fronts={props.fronts ?? 'closed'} />
  const drawn =
    props.view === 'plan' ? (
      <PlanView design={props.design} fronts={props.fronts ?? 'closed'} selected={props.selected} onSelect={props.onSelect} bay={props.bay} />
    ) : (
      <Elevation {...props} />
    )
  return props.interactive ? <FitFrame>{drawn}</FitFrame> : drawn
}

function fitFrame(box: HTMLElement | null) {
  const svg = box?.querySelector<SVGSVGElement>('svg.drawing')
  if (!svg) return
  const [cw, ch] = [svg.clientWidth, svg.clientHeight]
  const k = Math.min(cw / 660, ch / 390)
  let frame = '0 0 660 390'
  if (k > 0 && k < 0.98) {
    const b = svg.getBBox()
    const [w, h] = [b.width + 20, b.height + 20]
    const fitted = Math.min(cw / w, ch / h)
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2]
    if (b.width > 0 && b.height > 0 && fitted > k) frame = fitted > 1 ? [x - cw / 2, y - ch / 2, cw, ch].join(' ') : [x - w / 2, y - h / 2, w, h].join(' ')
  }
  if (svg.getAttribute('viewBox') !== frame) svg.setAttribute('viewBox', frame)
}

/**
 * The drawn views share a 660 × 390 frame with room for every dimension. On a narrow stage (a phone)
 * that frame is cropped to what is drawn, so the measurements stay legible; it is never enlarged past
 * one screen pixel per frame unit, the size the desktop shows.
 */
function FitFrame({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  // After every render (the drawing may have changed) and whenever the stage changes size.
  useLayoutEffect(() => fitFrame(box.current))
  useEffect(() => {
    const element = box.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => fitFrame(element))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return (
    <div className="fit-frame" ref={box}>
      {children}
    </div>
  )
}

function Elevation({
  design: d,
  view,
  fronts = 'closed',
  selected,
  onSelect,
  outline,
  bay = 0,
  visible,
  fresh = [],
  fittings = [],
  hardwareVisible,
  onMove
}: Props) {
  const uid = useId().replace(/:/g, '')
  const dragging = useRef<{ id: string; start: number; k: number; pointer: number } | null>(null)
  const wall = d.intent.form === 'wall'
  const parts = d.parts.filter(
    p =>
      (p.role !== 'Door' || fronts !== 'hidden') &&
      (!visible || visible.includes(p.id)) &&
      (view !== 'side' || wall || p.bay === null || p.bay === bay || (p.role === 'Door' && fronts === 'open'))
  )
  const ghostSection = view === 'side' && !wall
  // The side at the left of the case the section goes through: a run of cases has one for each.
  const cutAt = d.bays[bay]?.x ?? 0
  const leftSide = d.parts.filter(p => p.role === 'Side' && p.id.endsWith('F-L') && p.box.x <= cutAt).sort((a, b) => b.box.x - a.box.x)[0]
  const hw = d.hardware.filter(h => h.box && (hardwareVisible ? hardwareVisible.includes(h.id) || fittings.includes(h.id) : !h.assemblyOnly))
  const selectedPart = parts.find(p => p.id === selected)
  const stop = tabStop(
    parts.map(p => p.id),
    selected
  )
  const nominalWidth = Math.max(1, d.width, outline?.width ?? 0)
  const nominalDepth = Math.max(1, d.depth, outline?.depth ?? 0)
  // A sloped ceiling is drawn too: as its line in section, as its height at the front in elevation.
  const roof = d.intent.ceiling.slope === 'back' ? d.intent.ceiling : null
  const roofAt = (z: number) => (roof ? ceilingAt(roof, nominalDepth - z) : 0)
  const roofReach = -Math.max(120, nominalDepth * 0.35)
  const maxY = Math.max(1, d.height, outline?.height ?? 0, roof ? Math.min(roofAt(view === 'side' ? roofReach : 0), d.height + 420) : 0)
  const lowerEdge = wall ? Math.min(...d.parts.map(p => p.box.y), ...d.hardware.filter(h => h.box).map(h => h.box!.y), maxY) : 0
  const bottom = wall ? Math.max(0, Math.min(maxY - 240, lowerEdge - 120)) : 0
  const h = Math.max(120, maxY - bottom)
  const side = view === 'side'
  const depthSwing = fronts === 'open' && d.intent.doors === 'hinged' ? Math.max(0, ...d.doors.map(door => parts.find(p => p.id === door.id)?.box.w ?? 0)) : 0
  const groundZ = wall ? nominalDepth : nominalDepth + depthSwing
  const horizontal = side ? groundZ : nominalWidth
  // In section under a slope the wall side carries the room's dimensions, so the case sits a little left.
  const sideRoom = side && !!roof
  const scale = Math.max(0.005, Math.min((sideRoom ? 300 : 410) / horizontal, (wall ? 244 : 270) / h, wall ? 0.47 : 0.63))
  const ox = (sideRoom ? 300 : 330) - (horizontal * scale) / 2 + (side ? depthSwing * scale : 0)
  const oy = (wall ? 188 : 200) + (h * scale) / 2
  const project = (x: number, y: number, z: number): [number, number] =>
    side ? [ox + z * scale, oy - (y - bottom) * scale] : [ox + x * scale, oy - (y - bottom) * scale]
  const pt = (x: number, y: number, z: number) => project(x, y, z).join(',')
  const move = (part: Part) => (fronts === 'open' ? openBox(d, part, bay) : part.box)
  const classes = (part: Part) => (selected === part.id ? ' draw-selected' : '') + (fresh.includes(part.id) ? ' draw-fresh' : '')
  const movable = (part?: Part) => !!(onMove && part?.role === 'Shelf' && (view === 'front' || view === 'side'))
  const key = (e: KeyboardEvent<SVGGElement>, id: string, part?: Part) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect?.(id)
    }
    if (movable(part) && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      onMove!(id, e.key === 'ArrowUp' ? 1 : -1, 'step', e.shiftKey)
    }
  }
  const dragAttr = (part?: Part) =>
    !part || !movable(part)
      ? {}
      : {
          style: { cursor: 'ns-resize', touchAction: 'none' },
          onPointerDown: (e: PointerEvent<SVGGElement>) => {
            const k = e.currentTarget.ownerSVGElement?.getScreenCTM()?.d || 1
            dragging.current = { id: part.id, start: e.clientY, k: k * scale, pointer: e.pointerId }
            e.currentTarget.setPointerCapture?.(e.pointerId)
            onMove!(part.id, 0, 'start')
          },
          onPointerMove: (e: PointerEvent<SVGGElement>) => {
            const g = dragging.current
            if (g?.id === part.id && g.pointer === e.pointerId) onMove!(part.id, -(e.clientY - g.start) / g.k, 'move')
          },
          onPointerUp: (e: PointerEvent<SVGGElement>) => {
            const g = dragging.current
            if (g?.id !== part.id || g.pointer !== e.pointerId) return
            dragging.current = null
            onMove!(part.id, -(e.clientY - g.start) / g.k, 'end')
          },
          // A drag the browser takes away (a scroll, a second finger) ends without moving anything further.
          onPointerCancel: () => {
            if (dragging.current?.id === part.id) {
              dragging.current = null
              onMove!(part.id, 0, 'cancel')
            }
          },
          onLostPointerCapture: () => {
            if (dragging.current?.id === part.id) {
              dragging.current = null
              onMove!(part.id, 0, 'cancel')
            }
          }
        }
  const drawBox = (b: Box, id: string, kind: 'wood' | 'hardware' | 'front', cl = '', part?: Part) => {
    if (b.w <= 0 || b.h <= 0 || b.d <= 0) return null
    const { x, y, z, w, h: bh, d: bd } = b
    const attr =
      part && onSelect
        ? {
            role: 'button',
            tabIndex: id === stop ? 0 : -1,
            'aria-label': part.id + ' ' + part.label + (movable(part) ? ' (drag or use arrow keys to move)' : ''),
            'aria-pressed': selected === id,
            onClick: () => onSelect(id),
            onKeyDown: (e: KeyboardEvent<SVGGElement>) => key(e, id, part),
            ...dragAttr(part)
          }
        : {}
    const face = kind === 'hardware' ? '#8693a7' : kind === 'front' ? '#ddb684' : '#d0a06b'
    const stroke = kind === 'hardware' ? '#536178' : '#986b3d'
    const faceClass = 'surface'
    if (kind === 'hardware' && d.hardware.find(item => item.id === id)?.sku.startsWith('10928-')) {
      // Ina bracket: the tapered wall leg with its rib and screw holes from the front, the bent L in section.
      const g = ina(b)
      if (side)
        return (
          <g key={id} className={'drawing-part' + cl}>
            <polygon
              className={faceClass}
              points={g.profile.map(([pz, py]) => pt(0, py, pz)).join(' ')}
              fill="#f4f5f8"
              stroke="#8a94a6"
              strokeLinejoin="round"
            />
          </g>
        )
      const [rx, ry] = project(g.cx - g.ribWidth / 2, g.top, 0)
      return (
        <g key={id} className={'drawing-part' + cl}>
          <polygon className={faceClass} points={g.leg.map(([px, py]) => pt(px, py, 0)).join(' ')} fill="#f4f5f8" stroke="#8a94a6" strokeLinejoin="round" />
          <rect x={rx} y={ry} width={g.ribWidth * scale} height={(g.top - g.bottom - g.tip) * scale} fill="#e2e6ee" stroke="#a7b0c0" strokeWidth=".6" />
          {g.holes.map((hole, n) => {
            const [cx, cy] = project(hole.x, hole.y, 0)
            return <circle key={n} cx={cx} cy={cy} r={Math.max(1.1, hole.r * scale)} fill="#5b6576" />
          })}
        </g>
      )
    }
    const hinge = fronts === 'open' && d.doors.find(door => door.id === id && door.hand)
    const swing = hinge ? ((hinge.limit?.angle ?? hinge.angle) * Math.PI) / 180 : 0
    const cosine = hinge ? Math.cos(swing) : 1
    const sweep = hinge ? w * Math.sin(swing) : 0
    const doorX = hinge ? (hinge.hand === 'left' ? hinge.pivot + w * cosine : hinge.pivot) : x
    const [px, py] = project(hinge ? doorX : x, y + bh, hinge ? -sweep : z)
    const rw = side ? bd + (hinge ? sweep : 0) : hinge ? Math.abs(w * cosine) : w
    // Shaped panels (under a sloped ceiling) show their true outline in section.
    const outlinePts = side && part?.shape?.axis === 'x' ? part.shape.profile.map(([u, v]) => pt(0, v, u)).join(' ') : null
    if (ghostSection && (part?.role === 'Divider' || part?.role === 'Side')) {
      if (part.id !== selected && part.id !== leftSide?.id) return null
      return (
        <g key={id} className={'drawing-part section-guide' + cl} {...attr}>
          {outlinePts ? (
            <polygon className={faceClass} points={outlinePts} fill="none" stroke="#8599b7" strokeDasharray="4 4" />
          ) : (
            <rect className={faceClass} x={px} y={py} width={rw * scale} height={bh * scale} fill="none" stroke="#8599b7" strokeDasharray="4 4" />
          )}
        </g>
      )
    }
    const handle = kind === 'front' && !side && !hinge && part ? pull(d, part, b) : undefined
    const [hx, hy] = handle ? project(handle.x - handle.width / 2, handle.y + handle.length / 2, 0) : [0, 0]
    if (!side && part?.role === 'Top' && part.shape) {
      // Seen from the front a sloped top shows its underside falling away to the back, under the
      // bevelled front edge when the slope starts at the case front.
      const profile = part.shape.profile,
        rise = profile[0][1] - profile[3][1],
        atFront = profile[0][0] <= 0.001
      const [ex, ey] = project(x, profile[0][1], 0)
      return (
        <g key={id} className={'drawing-part' + cl} {...attr}>
          <rect
            className={faceClass}
            x={px}
            y={py}
            width={Math.max(1, w * scale)}
            height={Math.max(1, bh * scale)}
            fill={'url(#' + uid + 'under)'}
            stroke="#b89468"
            strokeWidth=".6"
          />
          {atFront && <rect x={ex} y={ey} width={Math.max(1, w * scale)} height={Math.max(1, rise * scale)} fill={face} stroke={stroke} strokeWidth="1" />}
        </g>
      )
    }
    return (
      <g key={id} className={'drawing-part' + cl} {...attr}>
        {outlinePts ? (
          <polygon className={faceClass} points={outlinePts} fill={face} stroke={stroke} strokeWidth="1" strokeLinejoin="round" />
        ) : (
          <rect
            className={faceClass}
            x={px}
            y={py}
            width={Math.max(1, rw * scale)}
            height={Math.max(1, bh * scale)}
            fill={!side && part?.role === 'Back' ? '#ecd9b8' : face}
            stroke={!side && part?.role === 'Back' ? '#c3a276' : stroke}
            strokeWidth="1"
          />
        )}
        {handle && (
          <rect
            x={hx}
            y={hy}
            width={Math.max(2.5, handle.width * scale)}
            height={Math.max(6, handle.length * scale)}
            rx={Math.max(1.2, (handle.width * scale) / 2)}
            fill={handle.kind === 'bar' ? '#4a505c' : '#6b7180'}
            stroke="#3c424d"
            strokeWidth=".6"
          />
        )}
      </g>
    )
  }
  const dimension = (p1: [number, number], p2: [number, number], label: string, offset: number, tone = '') => {
    const a = Math.atan2(p2[1] - p1[1], p2[0] - p1[0])
    const nx = Math.sin(a) * offset
    const ny = -Math.cos(a) * offset
    const [x1, y1] = [p1[0] + nx, p1[1] + ny]
    const [x2, y2] = [p2[0] + nx, p2[1] + ny]
    const mx = (x1 + x2) / 2
    const my = (y1 + y2) / 2
    return (
      <g className={'dimension ' + tone}>
        <path d={'M' + p1.join(',') + ' L' + x1 + ',' + y1 + ' M' + p2.join(',') + ' L' + x2 + ',' + y2} />
        <line x1={x1} y1={y1} x2={x2} y2={y2} markerStart={'url(#' + uid + 'arrow)'} markerEnd={'url(#' + uid + 'arrow)'} />
        <rect x={mx - (label.length * 3.8 + 8)} y={my - 10} width={label.length * 7.6 + 16} height="20" rx="4" />
        <text x={mx} y={my + 4} textAnchor="middle">
          {label}
        </text>
      </g>
    )
  }
  const dim: ReactNode[] = []
  const topBoard = selectedPart?.role === 'Shelf' ? selectedPart : parts.filter(p => p.role === 'Shelf').sort((a, b) => b.box.y - a.box.y)[0]
  if (visible && !parts.length) {
    // An assembly step without parts yet shows only its fittings.
  } else if (wall && topBoard) {
    const b = topBoard.box
    if (!side) dim.push(<g key="w">{dimension(project(b.x, b.y + b.h, b.z), project(b.x + b.w, b.y + b.h, b.z), fmt(b.w) + ' mm', 29)}</g>)
    if (side) dim.push(<g key="d">{dimension(project(b.x + b.w, b.y + b.h, b.z), project(b.x + b.w, b.y + b.h, b.z + b.d), fmt(b.d) + ' mm', 29)}</g>)
    const centres = d.hardware.filter(h => h.box && h.partIds.includes(topBoard.id) && h.sku.startsWith('10928-')).map(h => round(h.box!.x + h.box!.w / 2))
    const drop = Math.max(0, ...d.hardware.filter(h => h.box && h.partIds.includes(topBoard.id)).map(h => h.box!.h))
    if (!side && centres.length) {
      const stops = [b.x, ...centres, b.x + b.w]
      stops
        .slice(1)
        .forEach((x, n) =>
          dim.push(<g key={'k' + n}>{dimension(project(stops[n], b.y, 0), project(x, b.y, 0), fmt(round(x - stops[n])), -(drop * scale + 16), 'chain')}</g>)
        )
    }
    const a = project(side ? d.width : -35, b.y + b.h, 0)
    dim.push(
      <g key="y" className="dimension">
        <path d={'M' + a.join(',') + ' v ' + (oy + 37 - a[1])} strokeDasharray="4 4" />
        <text className="floor-note" x={a[0] + (side ? 0 : -12)} y={oy + 53} textAnchor={side ? 'start' : 'middle'}>
          {fmt(b.y + b.h)} mm to floor
        </text>
      </g>
    )
  } else if (!wall) {
    if (!side)
      for (const s of stretches(d))
        dim.push(<g key={'w' + s.x}>{dimension(project(s.x, d.height, 0), project(s.x + s.width, d.height, 0), fmt(s.width) + ' mm', 29)}</g>)
    // In section the front is on the left. Open leaves swing out there, so the heights stand clear of them;
    // under a slope the depth goes below the floor and the openings to the front, leaving the wall side to the room.
    const lead = side ? -depthSwing : 0
    const active = d.bays[bay]
    const sectionShelf =
      side && active
        ? ((selectedPart?.role === 'Shelf' && selectedPart.bay === active.id ? selectedPart : undefined) ??
          d.parts.filter(p => p.role === 'Shelf' && p.bay === active.id).sort((a, b) => b.box.y - a.box.y)[0])
        : undefined
    // A shelf set back behind the fronts labels its setback at the case front: the heights step out past it.
    const past = sideRoom && sectionShelf && sectionShelf.box.z > 0 ? 44 : 0
    if (side)
      dim.push(
        <g key="d">
          {sideRoom
            ? dimension(project(0, 0, 0), project(0, 0, d.depth), fmt(d.depth) + ' mm', -26)
            : dimension(project(d.width, d.height, 0), project(d.width, d.height, d.depth), fmt(d.depth) + ' mm', 29)}
        </g>
      )
    dim.push(<g key="h">{dimension(project(0, 0, lead), project(0, d.height, lead), fmt(d.height) + ' mm', sideRoom ? 72 + past : 37)}</g>)
    if (!side && fronts !== 'closed')
      for (const b of d.bays) {
        if (d.bays.length > 4 && b.id !== bay) continue
        dim.push(<g key={'bay' + b.id}>{dimension(project(b.x, 0, 0), project(b.x + b.width, 0, 0), fmt(b.width), -22)}</g>)
      }
    if (active && (side || fronts !== 'closed' || d.intent.doors === 'none'))
      active.openings.forEach((o, n) => {
        if (o.height * scale < 18) return
        const at = side ? d.depth : d.width
        dim.push(
          <g key={'open' + n}>
            {sideRoom
              ? dimension(project(0, o.y, lead), project(0, o.y + o.height, lead), fmt(o.height), 26 + past, 'chain')
              : dimension(project(side ? 0 : at, o.y, side ? at : 0), project(side ? 0 : at, o.y + o.height, side ? at : 0), fmt(o.height), -24, 'chain')}
          </g>
        )
      })
    // A plinth or legs: their height starts the chain of heights, under the lowest opening.
    const stand = d.parts.find(p => p.role === 'Plinth')?.box.h ?? 0
    if (stand * scale >= 12) {
      const at = side ? d.depth : d.width
      dim.push(
        <g key="stand">
          {sideRoom
            ? dimension(project(0, 0, lead), project(0, stand, lead), fmt(stand), 26 + past, 'chain')
            : dimension(project(side ? 0 : at, 0, side ? at : 0), project(side ? 0 : at, stand, side ? at : 0), fmt(stand), -24, 'chain')}
        </g>
      )
    }
    // The case stops a gap short of the slope: its height at the back is the one the sides are cut to.
    const slopedSide = sideRoom && leftSide?.shape ? leftSide : undefined
    if (slopedSide && parts.includes(slopedSide)) {
      const back = Math.max(...slopedSide.shape!.profile.map(([z]) => z))
      const backTop = Math.max(...slopedSide.shape!.profile.filter(([z]) => z > back - 1e-6).map(([, y]) => y))
      dim.push(
        <g key="back">
          {dimension(project(0, 0, back), project(0, backTop, back), fmt(Math.round(backTop * 10) / 10) + ' mm', -(54 + (nominalDepth - back) * scale))}
        </g>
      )
    }
    if (side && active) {
      const shelf = sectionShelf
      if (shelf) {
        const sb = shelf.box
        dim.push(
          <g key="shelf-depth">{dimension(project(0, sb.y + sb.h, sb.z), project(0, sb.y + sb.h, sb.z + sb.d), shelf.id + ' ' + fmt(sb.d), 14, 'chain')}</g>
        )
        if (sb.z > 0) dim.push(<g key="setback">{dimension(project(0, sb.y, 0), project(0, sb.y, sb.z), fmt(sb.z) + ' setback', -14, 'chain')}</g>)
      }
    }
  }
  const originX = project(0, 0, 0)[0]
  const frameOutline =
    outline && outline.intent.form === 'case'
      ? side
        ? [pt(0, 0, 0), pt(0, 0, outline.depth), pt(0, outline.height, outline.depth), pt(0, outline.height, 0)]
        : [pt(0, 0, 0), pt(outline.width, 0, 0), pt(outline.width, outline.height, 0), pt(0, outline.height, 0)]
      : null
  const wallOutline =
    outline && wall
      ? outline.parts
          .filter(p => p.role === 'Shelf')
          .filter(p => {
            const other = d.parts.find(q => q.id === p.id)
            return !other || p.a !== other.a || p.b !== other.b || p.box.y !== other.box.y
          })
      : []
  const allItems = [
    ...parts.filter(p => p.role !== 'Door').map(part => ({ id: part.id, b: part.box, kind: 'wood' as const, cl: classes(part), part })),
    ...hw.map(item => ({ id: item.id, b: item.box!, kind: 'hardware' as const, cl: fittings.includes(item.id) ? ' draw-fresh' : '', part: undefined }))
  ]
  // In elevation a sloped top is seen from below through the open front, so it goes behind everything else.
  const behind = (item: (typeof allItems)[number]) => (!side && item.part?.role === 'Top' && item.part.shape ? 1 : 0)
  allItems.sort((a, b) => behind(b) - behind(a) || (b.b.z + b.b.d / 2 - (a.b.z + a.b.d / 2)) * 0.55 + (a.b.y - b.b.y) * 0.95 || b.b.x - a.b.x)
  const doors = parts.filter(p => p.role === 'Door').sort((a, b) => b.box.z - a.box.z)
  return (
    <svg
      className={'drawing drawing-' + view}
      viewBox="0 0 660 390"
      role="group"
      aria-label={(side ? 'Side section' : 'Front elevation') + ' drawing'}
      onKeyDown={rove}
    >
      <defs>
        <marker id={uid + 'arrow'} viewBox="0 0 8 8" markerWidth="6" markerHeight="6" refX="4" refY="4" orient="auto-start-reverse">
          <path d="M 7 1 L 1 4 L 7 7" fill="none" stroke="#536b95" strokeWidth="1.2" />
        </marker>
        <linearGradient id={uid + 'under'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ead3ad" />
          <stop offset="1" stopColor="#c9a877" />
        </linearGradient>
      </defs>
      {!wall && <line x1={originX - 16} x2={originX + (side ? d.depth : d.width) * scale + 16} y1={oy} y2={oy} stroke="#b2c1db" strokeDasharray="5 4" />}
      <RoomLines design={d} side={side} over={false} bay={bay} at={project} top={maxY} />
      {allItems.map(item => drawBox(item.b, item.id, item.kind, item.cl, item.part))}
      {doors.map(part => drawBox(move(part), part.id, 'front', classes(part), part))}
      {!side && <RoomLines design={d} side={side} over bay={bay} at={project} top={maxY} />}
      {frameOutline && <polygon className="requested-outline" points={frameOutline.join(' ')} />}
      {wallOutline.map(p => (
        <polygon
          key={p.id}
          className="requested-outline"
          points={[
            pt(p.box.x, p.box.y, p.box.z),
            pt(p.box.x + p.a, p.box.y, p.box.z),
            pt(p.box.x + p.a, p.box.y + p.t, p.box.z + (side ? p.b : 0)),
            pt(p.box.x, p.box.y + p.t, p.box.z + (side ? p.b : 0))
          ].join(' ')}
        />
      ))}
      {fronts === 'open' &&
        !wall &&
        d.intent.doors === 'sliding' &&
        d.runs.map(run => {
          const part = d.parts.find(p => p.id === run.ids[1])
          if (!part || side) return null
          const moved = run.ids.map(id => d.parts.find(p => p.id === id)!).find(p => move(p).x !== p.box.x)!
          if (!moved) return null
          const b = move(moved)
          return (
            <g key={run.id}>
              {dimension(project(moved.box.x + moved.box.w / 2, moved.box.y, 0), project(b.x + b.w / 2, b.y, 0), fmt(run.access) + ' mm travel', -20, 'travel')}
            </g>
          )
        })}
      {fronts === 'open' && !wall && d.intent.doors === 'hinged' && side && depthSwing > 0 && (
        <g className="dimension">
          <path d={'M' + pt(0, d.height * 0.25, 0) + ' q -32 20 ' + -depthSwing * scale + ',18'} strokeDasharray="4 3" markerEnd={'url(#' + uid + 'arrow)'} />
          <text x={project(0, d.height * 0.25, -depthSwing)[0] + 5} y={project(0, d.height * 0.25, 0)[1] + 34} textAnchor="start">
            {d.doors[0]?.angle}° swing
          </text>
        </g>
      )}
      {dim}
      {side && wall && (
        <line
          x1={project(0, bottom, nominalDepth)[0]}
          x2={project(0, bottom, nominalDepth)[0]}
          y1={roof ? project(0, roofAt(nominalDepth), 0)[1] : 60}
          y2="330"
          stroke="#8092b1"
          strokeDasharray="5 4"
        />
      )}
      {roof &&
        side &&
        (() => {
          // The room in section: the wall behind up to where the slope meets it, the slope, and any level
          // ceiling it starts from, hatched on the outside.
          const out = nominalDepth - roofReach
          const reach = roof.beyond === 'level' && roof.from < out + 400 ? Math.max(out, roof.from + 120) : out
          const profile = ceilingProfile(roof, reach, maxY)
          const onWall = profile[0][1] > 0
          const line: [number, number][] = [
            ...(wall || !onWall ? [] : [project(0, 0, nominalDepth)]),
            ...profile.map(([s, y]) => project(0, y, nominalDepth - s))
          ]
          const ticks = line.slice(1).flatMap((b, n) => {
            const a = line[n],
              count = Math.max(1, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 13))
            return Array.from({ length: count }, (_, k) => {
              const f = (k + 0.5) / count,
                x = a[0] + (b[0] - a[0]) * f,
                y = a[1] + (b[1] - a[1]) * f
              return <line key={n + '-' + k} className="hatch" x1={x} y1={y} x2={x + 7} y2={y - 7} />
            })
          })
          const [kx, ky] = project(0, profile[0][1], nominalDepth - profile[0][0]),
            [ex, ey] = line.at(-1)!
          const level = profile.length > 2 || profile[1][1] - profile[0][1] < 0.5
          return (
            <g className="ceiling-line">
              {ticks}
              <path d={'M' + line.map(p => p.join(',')).join(' L')} />
              {level ? (
                <text x={ex} y={ey - 13} textAnchor="start">
                  ceiling {fmt(roof.height)} mm
                </text>
              ) : (
                <text x={ex - 7} y={ey + 4} textAnchor="end">
                  ceiling {fmt(roof.angle)}°
                </text>
              )}
              {onWall && (
                <text x={kx + 12} y={ky - 9} textAnchor="start">
                  {level && profile.length > 2 ? fmt(roof.angle) + '° slope, ' : ''}meets the wall at {fmt(Math.round(profile[0][1]))} mm
                </text>
              )}
            </g>
          )
        })()}
      {roof &&
        !side &&
        !wall &&
        (() => {
          const y = roofAt(0),
            [x1, yy] = project(-60, y, 0),
            [x2] = project(d.width + 60, y, 0)
          return (
            <g className="ceiling-line">
              <path d={'M' + x1 + ',' + yy + ' L' + x2 + ',' + yy} strokeDasharray="6 4" />
              <text x={x2 + 6} y={yy - 5} textAnchor="start">
                ceiling {fmt(Math.round(y))} at the front
              </text>
            </g>
          )
        })()}
    </svg>
  )
}
