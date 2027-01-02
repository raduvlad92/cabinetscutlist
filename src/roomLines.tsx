import type { ReactNode } from 'react'
import { fmt, type Box, type Design } from './model'
import { isSolid, kindInfo, thingBox, type Site, type Thing } from './room'

/** How far past the furniture the flat drawings show the room: what stands further off has no bearing on the cutting. */
const NEAR = 320

type Seen = { thing: Thing; box: Box; name: string; solid: boolean }

/** The room round a design in the design's own coordinates: across from its left, up, and back from its front. */
export function roomRound(d: Design): { site: Site; left?: number; right?: number; back: number; ceiling?: number; things: Seen[] } | null {
  const site = d.intent.site
  const set = d.setting
  if (!site || !set) return null
  const things = site.things
    .map(thing => {
      const b = thingBox(thing, site, d.intent.ceiling)
      const [from, to] = [Math.max(-NEAR, b.x - site.x), Math.min(d.width + NEAR, b.x - site.x + b.w)]
      return { thing, box: { ...b, x: from, w: to - from, z: set.back - b.z - b.d }, name: kindInfo(thing.kind).name, solid: isSolid(thing) }
    })
    .filter(({ thing, box }) => box.w > 0 && (box.h > 0 || thing.on !== 'slope'))
  return {
    site,
    back: set.back,
    things,
    ...(set.walls.left && set.left > -NEAR ? { left: set.left } : {}),
    ...(set.walls.right && set.right < d.width + NEAR ? { right: set.right } : {}),
    ...(d.intent.ceiling.slope === 'none' && set.height - d.height < NEAR ? { ceiling: set.height } : {})
  }
}

type Point = [number, number]
/** A wall, floor or ceiling cut through: a firm line, with short strokes on its solid side. */
export function Cut({ from: a, to: b, out }: { from: Point; to: Point; out: Point }) {
  const count = Math.max(1, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12))
  return (
    <>
      <path d={'M' + a.join(',') + ' L' + b.join(',')} />
      {Array.from({ length: count }, (_, n) => {
        const f = (n + 0.5) / count
        const [x, y] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
        return <line key={n} className="hatch" x1={x} y1={y} x2={x + out[0]} y2={y + out[1]} />
      })}
    </>
  )
}

/** One thing of the room as an outline: firm where it is seen, dashed where the furniture hides it, with its name where that fits. */
export function Outline({
  x,
  y,
  w,
  h,
  name,
  solid,
  hidden,
  label
}: {
  x: number
  y: number
  w: number
  h: number
  name: string
  solid: boolean
  hidden?: boolean
  label: 'in' | 'over' | null
}): ReactNode {
  const length = name.length * 6.4 + 8
  const inside = w > length && h > 18
  // A column is named along its height, where there is room for it.
  const up = !inside && w > 14 && h > length + 20
  return (
    <g className={'room-thing' + (solid ? ' solid' : '') + (hidden ? ' hidden' : '')}>
      <rect x={x} y={y} width={Math.max(2, w)} height={Math.max(2, h)} />
      {label && (inside || up || label === 'over') && (
        <text x={x + w / 2} y={inside || up ? y + h / 2 + 4 : y - 5} textAnchor="middle" transform={up ? `rotate(-90 ${x + w / 2} ${y + h / 2})` : undefined}>
          {name}
        </text>
      )}
    </g>
  )
}

/** The room in elevation (from the front) or in section (from the side, through one column of the furniture). */
export function RoomLines({
  design: d,
  side,
  over,
  bay,
  at,
  top
}: {
  design: Design
  side: boolean
  /** True for the pass drawn over the furniture: what it hides, dashed. */
  over: boolean
  bay: number
  at: (x: number, y: number, z: number) => Point
  /** How high the walls are drawn when the ceiling is out of the picture. */
  top: number
}) {
  const room = roomRound(d)
  if (!room) return null
  const high = Math.min(room.ceiling ?? top, top)
  const column = d.bays[bay]
  const seen = room.things.filter(({ thing, box }) =>
    side ? thing.on === 'back' && (!column || (box.x < column.x + column.width && box.x + box.w > column.x)) : true
  )
  const hides = ({ box }: Seen) => box.x < d.width && box.x + box.w > 0 && box.y < d.height && box.z + box.d > 0
  return (
    <g className="room-lines">
      {seen
        .filter(s => (side ? !over : hides(s) === over))
        .map(({ thing, box, name, solid }) => {
          const [x1, y1] = at(box.x, Math.min(box.y + box.h, high), box.z)
          const [x2, y2] = at(box.x + box.w, box.y, box.z + box.d)
          return <Outline key={thing.id} x={x1} y={y1} w={x2 - x1} h={y2 - y1} name={name} solid={solid} hidden={over} label={side ? null : 'over'} />
        })}
      {!over && (
        <g className="ceiling-line">
          {!side && room.left !== undefined && <Cut from={at(room.left, 0, 0)} to={at(room.left, high, 0)} out={[-7, 7]} />}
          {!side && room.right !== undefined && <Cut from={at(room.right, 0, 0)} to={at(room.right, high, 0)} out={[7, -7]} />}
          {side && <Cut from={at(0, 0, room.back)} to={at(0, high, room.back)} out={[7, -7]} />}
          {room.ceiling !== undefined &&
            (() => {
              const a = side ? at(0, room.ceiling, -60) : at(room.left ?? -60, room.ceiling, 0)
              const b = side ? at(0, room.ceiling, room.back) : at(room.right ?? d.width + 60, room.ceiling, 0)
              return (
                <>
                  <Cut from={a} to={b} out={[7, -7]} />
                  <text x={b[0] + 12} y={b[1] + 4} textAnchor="start">
                    ceiling {fmt(room.ceiling)} mm
                  </text>
                </>
              )
            })()}
        </g>
      )}
    </g>
  )
}
