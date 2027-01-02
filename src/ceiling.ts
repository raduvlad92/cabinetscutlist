import { round, type Ceiling } from './model'

const rad = (deg: number) => (deg * Math.PI) / 180
const validAngle = (angle: number) => angle >= 1 && angle <= 75
/** An angle the geometry can still be worked out at, though the furniture is not built under it. */
const workable = (angle: number) => angle > 0 && angle < 90
/** Down to a whole millimetre for the saw, without losing one to rounding in the trigonometry. */
const whole = (n: number) => Math.floor(n + 1e-6)

export function ceilingValid(c: Ceiling) {
  // A slope may rise straight from the floor (no straight wall); a level ceiling needs a height.
  const high = c.beyond === 'rising' ? c.height >= 0 : c.height > 0
  return c.slope === 'none' || (high && c.from >= 0 && validAngle(c.angle) && c.gap >= 0)
}

/** The slope taken on its own, as if it carried on past both ends. */
const slopeAt = (c: Ceiling, s: number) => c.height + (s - c.from) * Math.tan(rad(c.angle))

/**
 * How high the wall behind the furniture stands before the slope starts: the straight part, measured from
 * the floor. Below zero the slope reaches the floor that far in front of the wall line.
 */
export const kneeOf = (c: Ceiling) => slopeAt(c, 0)

/**
 * The same ceiling with a straight wall of `knee` mm below the slope. The angle stays, and a level ceiling
 * stays at its height: the slope meets it further out or nearer the wall.
 */
export function withKnee(c: Ceiling, knee: number): Ceiling {
  if (c.beyond === 'rising') return { ...c, height: knee, from: 0 }
  if (!workable(c.angle)) return c
  // Kept unrounded, so the wall height typed is the one read back.
  return { ...c, from: Math.max(0, (c.height - knee) / Math.tan(rad(c.angle))) }
}

/** The same ceiling at another angle: the straight wall keeps its height. */
export function withAngle(c: Ceiling, angle: number): Ceiling {
  // While typing, an angle out of range still keeps the wall height; one that cannot slope at all keeps the rest.
  if (!workable(c.angle) || !workable(angle)) return { ...c, angle }
  return withKnee({ ...c, angle }, kneeOf(c))
}

/**
 * The same level ceiling with the slope meeting it `from` mm out from the wall: the straight wall keeps its
 * height, so the angle follows, to a tenth of a degree.
 */
export function withReach(c: Ceiling, from: number): Ceiling {
  const knee = kneeOf(c)
  if (c.beyond !== 'level' || from <= 0 || c.height - knee <= 0) return { ...c, from: Math.max(0, from) }
  const angle = Math.round(((Math.atan((c.height - knee) / from) * 180) / Math.PI) * 10) / 10
  return workable(angle) ? withKnee({ ...c, angle }, knee) : { ...c, angle }
}

/** The same ceiling under a level ceiling of another height: the straight wall and the angle stay. */
export const withCeilingHeight = (c: Ceiling, height: number): Ceiling =>
  c.beyond === 'level' && workable(c.angle) ? withKnee({ ...c, height }, kneeOf(c)) : { ...c, height }

/** Ceiling height `s` mm out from the wall behind the furniture. */
export function ceilingAt(c: Ceiling, s: number) {
  return c.beyond === 'level' && s >= c.from ? c.height : slopeAt(c, s)
}

/**
 * The sloped part of the ceiling, where a roof window can go: from the height where it leaves the wall (or the
 * floor) to where it meets the level ceiling, or the top of the room when it rises all the way. None when the
 * ceiling does not slope, or hardly does.
 */
export function slopeSpan(c: Ceiling, roomHeight: number): { low: number; high: number; angle: number } | null {
  if (c.slope !== 'back' || !ceilingValid(c)) return null
  const low = Math.max(0, kneeOf(c))
  const high = c.beyond === 'level' ? c.height : roomHeight
  return high - low >= 100 ? { low, high, angle: c.angle } : null
}
/** How far out from the wall the slope is `y` high. */
export const slopeReach = (c: Ceiling, y: number) => c.from + (y - c.height) / Math.tan(rad(c.angle))
export const slopeSin = (c: Ceiling) => Math.sin(rad(c.angle))
export const slopeCos = (c: Ceiling) => Math.cos(rad(c.angle))

/**
 * The room in section as points (distance from the wall, height), from where the slope meets the wall
 * (or the floor, when it comes down that far) outward to `reach`. A rising slope is cut off at `cap`.
 * A level ceiling adds the bend where the slope starts.
 */
export function ceilingProfile(c: Ceiling, reach: number, cap: number): [number, number][] {
  const tan = Math.tan(rad(c.angle))
  const atWall = ceilingAt(c, 0)
  const low: [number, number] = atWall >= 0 ? [0, atWall] : [c.from - c.height / tan, 0]
  if (c.beyond === 'level') {
    if (c.from <= low[0])
      return [
        [0, c.height],
        [Math.max(reach, 1), c.height]
      ]
    return c.from < reach ? [low, [c.from, c.height], [reach, c.height]] : [low, [reach, slopeAt(c, reach)]]
  }
  const end = Math.max(low[0] + 1, Math.min(reach, c.from + (cap - c.height) / tan))
  return [low, [end, slopeAt(c, end)]]
}
/** Room kept above a flat top that would otherwise stand right under a level ceiling, mm. */
const SHELF_ROOM = 200
/**
 * How deep the open shelf on a flat top is, in a case `depth` mm deep: as asked, or deep enough for books and
 * plants without giving up much of the case. Over nearly the whole depth it is all of it: a plain box.
 */
export function topShelf(c: Ceiling, depth: number) {
  const shelf = Math.max(100, c.shelf ?? Math.min(250, Math.round(depth / 20) * 10))
  return shelf > depth - 50 ? depth : shelf
}
export type Roof = {
  /** Height of the case at its front face. */
  front: number
  /** Depth from the front over which the top stays level before it follows the slope (0: it all slopes). */
  kink: number
  /** Outer top surface at depth z from the front. */
  top: (z: number) => number
  /** Underside of the top panels at depth z: the clear height inside the case. */
  under: (z: number) => number
  /** Deepest z at which the inside is at least `y` high (the case depth when nothing is cut). */
  reach: (y: number) => number
  angle: number
  /** Vertical thickness of the sloped top. */
  rise: number
  /** Depth at which the sloped underside drops below the level one (0 with no level strip). */
  meet: number
  sloped: boolean
}

/**
 * The case outline under a ceiling that comes down toward the wall behind it. The case keeps the
 * requested height (or the level ceiling's, if that is lower) until the slope is lower, then its top follows the slope. A
 * level strip of `level` mm stays at the front where fittings need a flat top (sliding tracks); a
 * level strip shorter than 50 mm is not worth a separate panel, so the whole top slopes instead.
 * With a flat top (`c.top` 'flat') the level strip is the open shelf on top, `topShelf` mm deep. Over the whole
 * depth it makes the case a plain box, which stops under the slope where that is lowest.
 * `depth` is the case body; `wall` is where the ceiling's distances are measured from (behind a back).
 */
export function roof(c: Ceiling, depth: number, height: number, t: number, level = 0, wall = depth): Roof {
  const tan = Math.tan(rad(c.angle))
  const line = (z: number) => ceilingAt(c, wall - z) - c.gap
  const flat: Roof = {
    front: height,
    kink: depth,
    top: () => height,
    under: () => height - t,
    reach: () => depth,
    angle: 0,
    rise: t,
    meet: depth,
    sloped: false
  }
  if (c.slope !== 'back' || !ceilingValid(c)) return flat
  if (line(depth) >= height) return flat
  const shelf = c.top === 'flat' ? topShelf(c, depth) : 0
  if (shelf >= depth) {
    // A plain box stops where the ceiling is lowest, at the wall: the whole case, back and all, fits under it.
    const front = whole(line(wall))
    return front >= height ? flat : { ...flat, front, top: () => front, under: () => front - t }
  }
  level = Math.max(level, shelf)
  // Under a level ceiling the flat top goes lower still, or nothing would stand on it.
  const most = Math.min(line(Math.min(level, depth)), shelf && c.beyond === 'level' && c.from > 0 && c.from < wall ? c.height - c.gap - SHELF_ROOM : Infinity)
  // A front cut by the ceiling is rounded down to a whole millimetre for the saw.
  const front = height <= most ? height : whole(most)
  let kink = Math.max(0, wall - (c.from + (front + c.gap - c.height) / tan))
  if (kink < 50 && level <= 0) kink = 0
  kink = round(Math.max(kink, level))
  if (kink >= depth - 1) return { ...flat, front, top: () => front, under: () => front - t }
  const rise = t / Math.cos(rad(c.angle))
  const top = (z: number) => (z <= kink ? front : front - (z - kink) * tan)
  // Under a level strip the clear height is front − t; under the slope it is the sloped underside.
  // The two meet a little in front of the kink, where the sloped underside reaches the level one.
  const meet = kink > 0 ? kink - (rise - t) / tan : 0
  const under = (z: number) => (kink > 0 ? Math.min(front - t, front - rise - (z - kink) * tan) : front - rise - z * tan)
  const reach = (y: number) => {
    if (y <= under(depth)) return depth
    if (kink > 0 && y > front - t) return 0
    const z = kink - (y - front + rise) / tan
    return round(Math.max(0, Math.min(depth, kink > 0 ? Math.max(z, meet) : z)))
  }
  return { front, kink, top, under, reach, angle: c.angle, rise, meet: round(meet), sloped: true }
}
