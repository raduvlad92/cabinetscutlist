import { MoveHorizontal, RotateCcw } from 'lucide-react'
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react'
import type { Item } from '../contents'
import { stretches, fmt, type Design, type Look } from '../model'
import type { Balance, Bend } from '../physics'
import { kindInfo } from '../room'
import { KindIcon } from '../art/kinds'
import { createEngine, type Engine, type Moved } from './engine'
import { FURNITURE } from './names'
import { type P3, toScene } from './geometry'
import type { Fronts } from './scene'

export type DragPhase = 'start' | 'move' | 'end' | 'step'
/** What the picture of the room can do: pick and move things, and pull the furniture to see if it stands. */
export type RoomView = {
  look: Look
  /** The thing that is picked. */
  thing?: string
  onThing: (id: string) => void
  /** A bay was clicked, by its number: on its door, or inside it. */
  onBay: (bay: number, door: boolean) => void
  onNothing: () => void
  /** A thing, or the furniture itself, moved along its wall and up by this much since the drag began. */
  onMove: (id: string, by: Moved, phase: DragPhase) => void
  /** Show the sizes over the picture. */
  sizes: boolean
  /** Sizes are written in centimetres instead of millimetres. */
  cm?: boolean
  /** How everything bends, when that is shown. */
  bends?: Bend[]
  /** Counts up each time the furniture is to be pulled. */
  tug: { count: number; balance: Balance | null; fixed: boolean }
  onTugged: (how: 'held' | 'rocked' | 'fell') => void
}
type Props = {
  design: Design
  fronts: Fronts
  bay?: number
  selected?: string
  onSelect?: (id: string) => void
  outline?: Design
  fresh?: string[]
  /** The things the case holds, drawn on its shelves. */
  items?: Item[]
  room?: RoomView
  /** Called once if WebGL cannot start, so the caller can show the drawn view instead. */
  onUnavailable: () => void
}

/**
 * The live 3D view. On the drawing board it shows the boards on a grid and selects a part by clicking it; in
 * its room it shows the finished piece, and the things on the walls can be dragged where they belong.
 * Dimensions, part buttons and the handles of things are drawn over the canvas in the DOM, so they stay
 * sharp, work from the keyboard and can be read by tests.
 */
export default function Viewport3D({ design, fronts, bay = 0, selected, onSelect, outline, fresh = [], items, room, onUnavailable }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const engine = useRef<Engine | null>(null)
  const [, redraw] = useState(0)
  const now = useRef({ design, onSelect, room })
  now.current = { design, onSelect, room }
  const held = useRef(0)
  const freshKey = fresh.join(',')

  // The engine lives as long as the component; `onUnavailable` is only called while it is created.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the engine is created once
  useEffect(() => {
    if (!host.current) return
    try {
      engine.current = createEngine(host.current, {
        frame: () => redraw(n => n + 1),
        part: id => {
          const { design: d, onSelect: select, room: r } = now.current
          if (!r) select?.(id)
          else {
            const part = d.parts.find(p => p.id === id)
            const at = part?.bay ?? d.bays.find(b => part && part.box.x + part.box.w / 2 > b.x - 20 && part.box.x + part.box.w / 2 < b.x + b.width + 20)?.id
            if (at !== undefined) r.onBay(at, part?.role === 'Door')
          }
        },
        thing: id => now.current.room?.onThing(id),
        nothing: () => now.current.room?.onNothing(),
        drag: (id, by, phase) => now.current.room?.onMove(id, by, phase),
        tugged: how => now.current.room?.onTugged(how)
      })
    } catch {
      onUnavailable()
      return
    }
    return () => {
      engine.current?.dispose()
      engine.current = null
    }
  }, [])

  const inRoom = !!room
  const bends = room?.bends
  const look = room?.look
  const thing = room?.thing
  // The model follows the design.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `fresh` is tracked by its joined ids, the look by its parts
  useEffect(() => {
    const count = items?.length ?? 0
    engine.current?.show(design, {
      fronts,
      bay,
      selected,
      fresh,
      outline,
      items,
      inRoom,
      thing,
      bends,
      look: look ?? { body: 'birch', front: 'birch', wall: 'chalk', floor: 'oak' },
      // What is put on empty shelves falls into place; a change of size leaves it where it is.
      settle: count > 0 && held.current === 0
    })
    held.current = count
  }, [design, fronts === 'hidden', bay, selected, freshKey, outline, items, inRoom, thing, bends, look?.body, look?.front, look?.wall, look?.floor])
  useEffect(() => engine.current?.fronts(fronts === 'open' ? 1 : 0), [fronts])
  useEffect(() => engine.current?.strain(!!bends), [bends])
  const tug = room?.tug
  // biome-ignore lint/correctness/useExhaustiveDependencies: each count is one pull
  useEffect(() => {
    if (tug?.count && tug.balance) engine.current?.tug(tug.balance, tug.fixed)
  }, [tug?.count])

  const model = engine.current?.model
  const width = host.current?.clientWidth ?? 0
  const height = host.current?.clientHeight ?? 0
  const project = (p: P3) => {
    const v = toScene(p).project(engine.current!.camera)
    return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height, seen: v.z < 1 }
  }
  const order = model?.hotspots ?? []
  const current = order.some(spot => spot.id === selected) ? selected : order[0]?.id
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = event.currentTarget.parentElement?.children[(index + step + order.length) % order.length]
    if (next instanceof HTMLElement) next.focus()
  }
  /** Arrow keys move a thing 10 mm at a time, or 100 with Shift. */
  const nudge = (event: KeyboardEvent<HTMLButtonElement>, id: string) => {
    const by = event.shiftKey ? 100 : 10
    const along = event.key === 'ArrowRight' ? by : event.key === 'ArrowLeft' ? -by : 0
    const up = id === FURNITURE ? 0 : event.key === 'ArrowUp' ? by : event.key === 'ArrowDown' ? -by : 0
    if (!along && !up) return
    event.preventDefault()
    room?.onMove(id, { along, up }, 'step')
  }
  const grab = (event: PointerEvent<HTMLButtonElement>, id: string) => {
    if (event.button) return
    engine.current?.startDrag(id, event.nativeEvent)
  }
  const dims = !model ? [] : room && !room.sizes ? [] : model.dimensions

  return (
    <div className={'viewport3d' + (room ? ' in-room' : '')} ref={host}>
      {model && width > 0 && (
        <svg className="viewport-overlay" width={width} height={height} aria-hidden="true">
          {dims.map(d => {
            const plus = (p: P3, k: number): P3 => [p[0] + d.offset[0] * k, p[1] + d.offset[1] * k, p[2] + d.offset[2] * k]
            const [a, b, a1, b1, a2, b2] = [
              project(d.a),
              project(d.b),
              project(plus(d.a, 1)),
              project(plus(d.b, 1)),
              project(plus(d.a, 1.18)),
              project(plus(d.b, 1.18))
            ]
            if (![a, b, a1, b1].every(p => p.seen)) return null
            const half = d.label.length * 3.6 + 9
            // In the room the label stays in the picture, even when its line runs out of it.
            const mid = (a1.x + b1.x) / 2
            const mx = room ? Math.min(width - half - 6, Math.max(half + 6, mid)) : mid
            const my = room ? Math.min(height - 17, Math.max(17, (a1.y + b1.y) / 2)) : (a1.y + b1.y) / 2
            return (
              <g className="dim3d" key={d.label + d.a.join() + d.b.join()}>
                <path d={`M${a.x},${a.y} L${a2.x},${a2.y} M${b.x},${b.y} L${b2.x},${b2.y} M${a1.x},${a1.y} L${b1.x},${b1.y}`} />
                <circle cx={a1.x} cy={a1.y} r="2.4" />
                <circle cx={b1.x} cy={b1.y} r="2.4" />
                <rect x={mx - half} y={my - 10.5} width={half * 2} height="21" rx="4" />
                <text x={mx} y={my + 4.5} textAnchor="middle">
                  {room?.cm ? d.label.replace(/^([\d.]+) mm$/, (_, mm) => fmt(Number(mm) / 10) + ' cm') : d.label}
                </text>
              </g>
            )
          })}
          {model.labels.map(label => {
            const p = project(label.at)
            return p.seen ? (
              <text className="label3d" key={label.text} x={p.x + 10} y={p.y + 4}>
                {label.text}
              </text>
            ) : null
          })}
        </svg>
      )}
      {model && onSelect && !room && (
        <div className="viewport-parts" role="group" aria-label="Parts">
          {order.map((spot, index) => {
            const p = width > 0 ? project(spot.at) : { x: 0, y: 0 }
            return (
              <button
                key={spot.id}
                type="button"
                aria-label={spot.label}
                aria-pressed={spot.id === selected}
                tabIndex={spot.id === current ? 0 : -1}
                style={{ left: p.x, top: p.y }}
                onClick={() => onSelect(spot.id)}
                onKeyDown={event => move(event, index)}
              />
            )
          })}
        </div>
      )}
      {model?.room && room && width > 0 && (
        <div className="viewport-things" role="group" aria-label="In the room">
          {model.room.things.map(t => {
            const met = design.setting?.met.find(m => m.thing.id === t.id)
            if (!met) return null
            const b = t.box
            const on = met.thing.on
            const p = project([b.x + b.w / 2, on === 'slope' ? b.y + b.h / 2 : Math.min(b.y + b.h / 2, 1500), on === 'back' ? b.z : b.z + b.d / 2])
            const info = kindInfo(met.thing.kind)
            return (
              <button
                key={t.id}
                type="button"
                className={'thing-pin ' + met.state}
                aria-label={'Move ' + info.name.toLowerCase() + ', ' + Math.round(met.thing.at) + ' mm along the wall'}
                aria-pressed={t.id === thing}
                title={info.name + ': drag to move, click to change'}
                style={{ left: p.x, top: p.y }}
                onPointerDown={event => grab(event, t.id)}
                onClick={event => event.detail === 0 && room.onThing(t.id)}
                onKeyDown={event => nudge(event, t.id)}
              >
                <KindIcon kind={met.thing.kind} size={17} />
              </button>
            )
          })}
          {design.intent.form === 'case' &&
            (() => {
              const p = project([design.width * 0.24, 0, -200])
              // It moves over where it would cover a width that is written there.
              const widths = room.sizes ? stretches(design).map(s => project([s.x + s.width / 2, 0, -200]).x) : []
              const under = widths.find(at => Math.abs(at - p.x) < 78)
              const x = under === undefined ? p.x : under > 108 ? under - 78 : under + 78
              return (
                <button
                  type="button"
                  className="furniture-grip"
                  aria-label="Move the furniture along the wall"
                  title="Drag to move the furniture along the wall"
                  style={{ left: x, top: Math.min(p.y, height - 22) }}
                  onPointerDown={event => grab(event, FURNITURE)}
                  onKeyDown={event => nudge(event, FURNITURE)}
                >
                  <MoveHorizontal size={17} />
                </button>
              )
            })()}
        </div>
      )}
      <button type="button" className="viewport-home" aria-label="Reset view" title="Reset view" onClick={() => engine.current?.resetView()}>
        <RotateCcw size={15} />
      </button>
    </div>
  )
}
