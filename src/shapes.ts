import type { Box, Design, Part } from './model'

export type Pt = [number, number]

/**
 * Drawing geometry for the Element System Ina bracket (10928-000xx, white powder-coated steel).
 * One pressed steel strip is bent to an L. The wall leg runs down the wall and the arm runs under the
 * board. Both taper from the bend to a rounded tip, and a central rib stiffens the strip and bridges
 * the inside of the bend. The hardware box supplies the real drop and reach. Strip widths, rib depth and
 * hole positions are proportions read from the product photo, for drawing only.
 */
export function ina(b: Box) {
  const root = Math.min(48, Math.max(24, Math.round(b.d * 0.16)))
  const tip = Math.round(root * 0.56)
  const steel = 2
  const rib = Math.max(5, Math.round(root * 0.18))
  const ribWidth = Math.max(6, Math.round(root * 0.3))
  const top = b.y + b.h,
    bottom = b.y,
    wall = b.z + b.d,
    front = b.z
  const cx = b.x + b.w / 2
  const fillet = Math.round(root * 1.1)
  const legWidth = (y: number) => tip + ((root - tip) * (y - bottom)) / Math.max(1, top - bottom)
  const armWidth = (z: number) => tip + ((root - tip) * (z - front)) / Math.max(1, wall - front)
  /** Outline of one leg seen flat: widths taper from the bend (at `from`) to a rounded tip (at `to`). */
  const strip = (from: number, to: number): Pt[] => {
    const r = tip / 2,
      dir = Math.sign(to - from) || 1,
      centre = to - dir * r
    const arc = Array.from({ length: 9 }, (_, n) => {
      const a = (Math.PI * n) / 8
      return [cx - Math.cos(a) * r, centre + dir * Math.sin(a) * r] as Pt
    })
    return [[cx - root / 2, from], ...arc, [cx + root / 2, from]]
  }
  const holeY = top - root * 1.2,
    holeZ = wall - root * 1.2
  const holeOffset = (ribWidth / 2 + legWidth(holeY) / 2) / 2
  const armOffset = (ribWidth / 2 + armWidth(holeZ) / 2) / 2
  return {
    cx,
    root,
    tip,
    steel,
    rib,
    ribWidth,
    top,
    bottom,
    wall,
    front,
    fillet,
    legWidth,
    armWidth,
    /** Wall leg as seen from the front: x across, y up. */
    leg: strip(top, bottom),
    /** Arm as seen from above: x across, z toward the wall. */
    arm: strip(wall, front),
    /** Wall screw holes: one in the tip and two beside the rib near the bend. */
    holes: [
      { x: cx, y: bottom + tip / 2, r: 2.5 },
      { x: cx - holeOffset, y: holeY, r: 2.5 },
      { x: cx + holeOffset, y: holeY, r: 2.5 }
    ],
    /** Board screw holes in the arm, in the same pattern: x across, z toward the wall. */
    armHoles: [
      { x: cx, z: front + tip / 2, r: 2.5 },
      { x: cx - armOffset, z: holeZ, r: 2.5 },
      { x: cx + armOffset, z: holeZ, r: 2.5 }
    ],
    /** Side profile (z, y): the bent strip plus the rib and its gusset across the inside of the bend. */
    profile: [
      [wall, top],
      [front, top],
      [front, top - steel],
      [front + tip, top - steel - rib],
      [wall - steel - rib - fillet, top - steel - rib],
      [wall - steel - rib, top - steel - rib - fillet],
      [wall - steel - rib, bottom + tip],
      [wall - steel, bottom],
      [wall, bottom]
    ] as Pt[]
  }
}

export type Pull = { kind: 'bar' | 'flush'; x: number; y: number; length: number; width: number }

/**
 * Pull placement on a leaf, in the leaf's closed position. Hinged leaves get a 96 mm bar pull near the
 * edge opposite the hinges. Sliding leaves get a flush pull near their outer edge, clear of the overlap.
 * Both are centred on the leaf height.
 */
export function pull(d: Design, part: Part, b: Box = part.box): Pull | undefined {
  const door = d.doors.find(item => item.id === part.id)
  if (!door) return undefined
  const inset = Math.min(b.w / 2, door.hand ? 32 : 40)
  if (door.hand) return { kind: 'bar', x: door.hand === 'left' ? b.x + b.w - inset : b.x + inset, y: b.y + b.h / 2, length: 128, width: 12 }
  const run = d.runs.find(item => item.id === door.run)
  const left = run ? part.box.x + part.box.w / 2 < run.x + run.width / 2 : true
  return { kind: 'flush', x: left ? b.x + inset : b.x + b.w - inset, y: b.y + b.h / 2, length: Math.min(110, b.h * 0.3), width: 22 }
}

/** Leaf position for the open state: the leaf that uncovers the chosen bay slides to its far end. */
export function openBox(d: Design, part: Part, bay: number): Box {
  const door = d.doors.find(door => door.id === part.id)
  if (!door || door.hand) return part.box
  const run = d.runs.find(run => run.id === door.run)
  const wanted = d.bays[bay]
  if (!run || !wanted) return part.box
  const rightGap = Math.max(0, Math.min(wanted.x + wanted.width, run.x + run.width) - Math.max(wanted.x, run.x + run.width - run.access))
  const leftGap = Math.max(0, Math.min(wanted.x + wanted.width, run.x + run.access) - Math.max(wanted.x, run.x))
  return { ...part.box, x: door.lane === (leftGap > rightGap ? 0 : 1) ? door.openX : part.box.x }
}
