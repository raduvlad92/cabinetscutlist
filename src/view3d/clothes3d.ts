import * as THREE from 'three'

/**
 * Clothes as they look on a rail, each a closed cushion of cloth lofted from its outline: narrow across the
 * rail, wide from sleeve to sleeve, with folds that deepen toward the hem. In the garment's own frame the rail
 * is the origin, y hangs down, z runs from sleeve to sleeve and x is its thickness. Real sizes, before scaling.
 */
export const CLOTH = { length: 800, wide: 440, thick: 46, neck: 62 }

type Row = { y: number; half: number; thick: number }
/** Outlines from the collar down: how far each row reaches to either side and how thick it is there. */
const SHAPES: Record<number, { rows: Row[]; folds: number; sleeve: { to: number; wide: number } | null }> = {
  // Shirt: soft shoulders, a straight body, long sleeves.
  0: {
    rows: [
      { y: 0, half: 48, thick: 30 },
      { y: 16, half: 120, thick: 34 },
      { y: 44, half: 205, thick: 36 },
      { y: 110, half: 212, thick: 42 },
      { y: 420, half: 190, thick: 40 },
      { y: 738, half: 196, thick: 44 }
    ],
    folds: 7,
    sleeve: { to: 590, wide: 52 }
  },
  // Jacket: built-up shoulders and a fuller chest.
  1: {
    rows: [
      { y: 0, half: 60, thick: 44 },
      { y: 10, half: 150, thick: 52 },
      { y: 30, half: 222, thick: 58 },
      { y: 120, half: 222, thick: 64 },
      { y: 420, half: 198, thick: 58 },
      { y: 738, half: 214, thick: 60 }
    ],
    folds: 3,
    sleeve: { to: 620, wide: 66 }
  },
  // Dress: narrow straps, a waist, and a skirt that flares.
  2: {
    rows: [
      { y: 0, half: 70, thick: 22 },
      { y: 40, half: 110, thick: 26 },
      { y: 130, half: 165, thick: 32 },
      { y: 300, half: 140, thick: 30 },
      { y: 520, half: 190, thick: 44 },
      { y: 738, half: 218, thick: 58 }
    ],
    folds: 11,
    sleeve: null
  },
  // Coat: heavy, wide and long.
  3: {
    rows: [
      { y: 0, half: 66, thick: 54 },
      { y: 10, half: 150, thick: 62 },
      { y: 28, half: 224, thick: 72 },
      { y: 120, half: 226, thick: 78 },
      { y: 420, half: 214, thick: 72 },
      { y: 738, half: 224, thick: 74 }
    ],
    folds: 4,
    sleeve: { to: 480, wide: 76 }
  },
  // Trousers folded over the bar of the hanger.
  4: {
    rows: [
      { y: 52, half: 150, thick: 24 },
      { y: 62, half: 168, thick: 32 },
      { y: 200, half: 164, thick: 34 },
      { y: 738, half: 150, thick: 36 }
    ],
    folds: 2,
    sleeve: null
  }
}

/** One loft: rows of an oval cross-section, wavy toward the bottom, closed at both ends. */
function loft(rows: Row[], folds: number, zAt: (y: number) => number, steps: number, seed: number, positions: number[], index: number[]) {
  const around = 30
  const first = rows[0].y
  const last = rows[rows.length - 1].y
  const start = positions.length / 3
  for (let k = 0; k <= steps; k++) {
    const y = first + ((last - first) * k) / steps
    let n = 0
    while (n < rows.length - 2 && rows[n + 1].y < y) n++
    const t = Math.min(1, Math.max(0, (y - rows[n].y) / Math.max(1e-6, rows[n + 1].y - rows[n].y)))
    const s = t * t * (3 - 2 * t)
    const half = rows[n].half + (rows[n + 1].half - rows[n].half) * s
    const thick = (rows[n].thick + (rows[n + 1].thick - rows[n].thick) * s) / 2
    const deep = Math.min(1, Math.max(0, (y - first - 60) / 480))
    for (let a = 0; a < around; a++) {
      const angle = (a / around) * Math.PI * 2
      // A flattened oval: full in the middle, thin at the sleeves.
      const z = Math.cos(angle) * half
      const fold = Math.sin((z / half) * Math.PI * folds + seed + y * 0.004) * 8 * deep
      const x = Math.sign(Math.sin(angle)) * Math.abs(Math.sin(angle)) ** 0.75 * thick + fold
      positions.push(x, -y - Math.sin(angle * 2 + seed) * 3 * deep, z + zAt(y))
    }
  }
  for (let k = 0; k < steps; k++)
    for (let a = 0; a < around; a++) {
      const b = (a + 1) % around
      const p = start + k * around
      index.push(p + a, p + around + a, p + b, p + b, p + around + a, p + around + b)
    }
  for (const [ring, flip] of [
    [0, false],
    [steps, true]
  ] as const) {
    const p = start + ring * around
    for (let a = 1; a < around - 1; a++) index.push(...(flip ? [p, p + a + 1, p + a] : [p, p + a, p + a + 1]))
  }
}

/** A garment of a kind, hung from the origin with its hook's height left free above it. */
export function garmentGeometry(variant: number): THREE.BufferGeometry {
  const shape = SHAPES[variant] ?? SHAPES[0]
  const positions: number[] = []
  const index: number[] = []
  loft(
    shape.rows.map(r => ({ ...r, y: r.y + CLOTH.neck })),
    shape.folds,
    () => 0,
    22,
    variant * 1.7,
    positions,
    index
  )
  if (shape.sleeve) {
    const { to, wide } = shape.sleeve
    for (const side of [-1, 1]) {
      const top = CLOTH.neck + 46
      loft(
        [
          { y: top, half: wide * 0.5, thick: shape.rows[2].thick * 0.9 },
          { y: top + 60, half: wide * 0.62, thick: shape.rows[2].thick * 1.1 },
          { y: top + to - 30, half: wide * 0.42, thick: shape.rows[2].thick * 0.82 },
          { y: top + to, half: wide * 0.38, thick: shape.rows[2].thick * 0.7 }
        ],
        1.5,
        y => side * (shape.rows[2].half - wide * 0.34 + Math.min(1, (y - top) / 260) * 15),
        14,
        side * 2 + variant,
        positions,
        index
      )
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const uv: number[] = []
  for (let n = 0; n < positions.length; n += 3) uv.push(positions[n + 2] / 440, positions[n + 1] / 440)
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** A wooden hanger with a round bar, in the same frame as the clothes. */
export function hangerGeometry(): THREE.BufferGeometry {
  const points = [
    [-205, 92],
    [-120, 72],
    [-40, 62],
    [0, 60],
    [40, 62],
    [120, 72],
    [205, 92]
  ].map(([z, y]) => new THREE.Vector3(0, -y, z))
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 26, 7, 8)
}
/** The steel hook that goes over the rail. */
export function hookGeometry(): THREE.BufferGeometry {
  const points: THREE.Vector3[] = []
  for (let n = 0; n <= 12; n++) {
    const a = Math.PI * (1.1 - (n / 12) * 1.25)
    points.push(new THREE.Vector3(0, Math.sin(a) * 19 + 1, Math.cos(a) * 19))
  }
  points.push(new THREE.Vector3(0, -22, 12), new THREE.Vector3(0, -38, 0), new THREE.Vector3(0, -62, 0))
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 30, 2, 6)
}

/** A folded jumper or sheet as a unit block: a round fold at the front, soft edges elsewhere. */
export function foldGeometry(): THREE.BufferGeometry {
  const positions: number[] = []
  const index: number[] = []
  const [rows, around] = [10, 24]
  for (let k = 0; k <= rows; k++) {
    const u = k / rows
    // Pulled in a little at both ends, so a pile reads as separate pieces of cloth.
    const pull = 1 - 0.05 * Math.abs(2 * u - 1) ** 6
    for (let a = 0; a < around; a++) {
      const angle = (a / around) * Math.PI * 2
      const p = (v: number, n: number) => Math.sign(v) * Math.abs(v) ** n
      positions.push((u - 0.5) * pull, p(Math.sin(angle), 0.62) * 0.5 * pull, p(Math.cos(angle), 0.24) * 0.5 * pull)
    }
  }
  for (let k = 0; k < rows; k++)
    for (let a = 0; a < around; a++) {
      const b = (a + 1) % around
      const p = k * around
      index.push(p + a, p + b, p + around + a, p + b, p + around + b, p + around + a)
    }
  for (const [ring, flip] of [
    [0, true],
    [rows, false]
  ] as const) {
    const p = ring * around
    for (let a = 1; a < around - 1; a++) index.push(...(flip ? [p, p + a + 1, p + a] : [p, p + a, p + a + 1]))
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(
      positions.flatMap((_, n) => (n % 3 === 0 ? [positions[n], positions[n + 2]] : [])),
      2
    )
  )
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}
