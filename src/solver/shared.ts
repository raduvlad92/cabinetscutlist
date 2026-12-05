import { round, type Box } from '../model'

/** Tolerance when comparing derived millimetre figures. */
export const EPS = 0.001
/** Most bays a case may have. */
export const MAX_BAYS = 12
/** Most boards on a wall, and most storage levels in a bay. */
export const MAX_LEVELS = 100

/** Length shared by the ranges a–b and c–d, or 0 when they are apart. */
export const overlap = (a: number, b: number, c: number, d: number) => Math.max(0, Math.min(b, d) - Math.max(a, c))
/** Whether two boxes share volume; boxes that only touch do not. */
export const intersects = (a: Box, b: Box) =>
  overlap(a.x, a.x + a.w, b.x, b.x + b.w) > EPS && overlap(a.y, a.y + a.h, b.y, b.y + b.h) > EPS && overlap(a.z, a.z + a.d, b.z, b.z + b.d) > EPS
/** A box with every figure rounded to a thousandth of a millimetre. */
export const box = (x: number, y: number, z: number, w: number, h: number, d: number): Box => ({
  x: round(x),
  y: round(y),
  z: round(z),
  w: round(w),
  h: round(h),
  d: round(d)
})
/** Tenths of a millimetre: enough for derived sizes under a slope. */
export const tenth = (n: number) => Math.round(n * 10) / 10
