import type { ReactNode } from 'react'
import { supplyInfo, type ArtKey } from '../supplyInfo'

/*
 * Small line drawings of what to buy and the tools to use, so someone who does not know the trade words
 * can point at the right thing in a shop. All are drawn in a 48 × 48 box with one stroke weight: metal in
 * steel grey, wood in the plywood colours, power tools in tape yellow with dark grips. Colours come from
 * the `.art` classes in styles.css.
 */

type ScrewSpec = { length: number; thick: number; head: 'csk' | 'pan'; pitch: number; tip: number; plain?: number; blunt?: boolean }

/** A screw seen from the side, head at the left, drawn along the x axis from 0 and centred on y = 0. */
function screw({ length, thick, head, pitch, tip, plain = 0, blunt = false }: ScrewSpec): ReactNode {
  const r = thick / 2
  const H = thick * 1.95
  const hl = head === 'csk' ? thick * 0.85 : thick * 0.75
  const start = hl + 1 + plain
  const end = length - tip
  const outline =
    head === 'csk'
      ? `M0 ${-H / 2} H1 L${hl + 1} ${-r} V${r} L1 ${H / 2} H0 Z`
      : `M${hl + 1} ${-H / 2} V${H / 2} H2 Q-1 ${H / 2} -1 0 Q-1 ${-H / 2} 2 ${-H / 2} Z`
  // Thread crests stand a little proud of the core, so the silhouette reads as a screw at a glance.
  const crest = r + Math.max(0.8, thick * 0.16)
  let teeth = ''
  for (let x = start; x < end - pitch / 2; x += pitch)
    teeth += `M${x} ${-r} L${x + pitch / 2} ${-crest} L${x + pitch} ${-r} M${x + pitch * 0.3} ${r} L${x + pitch * 0.8} ${crest} L${x + pitch * 1.3} ${r} `
  const threads: ReactNode[] = []
  for (let x = start + pitch / 2; x < end - pitch / 3; x += pitch) threads.push(<path key={x} className="thread" d={`M${x} ${-r} L${x + pitch * 0.8} ${r}`} />)
  const point = blunt ? `M${end} ${-r} L${length - 0.6} ${-r * 0.45} V${r * 0.45} L${end} ${r} Z` : `M${end} ${-r} L${length} 0 L${end} ${r} Z`
  return (
    <>
      <path className="m" d={`M${hl + 0.5} ${-r} H${end} V${r} H${hl + 0.5} Z`} />
      <path className="m" d={point} />
      <path className="m crest" d={teeth} />
      {threads}
      <path className="m" d={outline} />
      {head === 'csk' && <path className="slot" d={`M0.6 ${-H * 0.28} V${H * 0.28}`} />}
    </>
  )
}
const angled = (length: number, body: ReactNode, cx = 24, cy = 24) => (
  <g transform={`translate(${cx - (length / 2) * Math.cos(Math.PI / 6)} ${cy + (length / 2) * Math.sin(Math.PI / 6)}) rotate(-30)`}>{body}</g>
)
const holeAt = (x: number, y: number, rx = 1.6, ry = 1.6) => <ellipse className="hole" cx={x} cy={y} rx={rx} ry={ry} />

const SUPPLY: Record<ArtKey, () => ReactNode> = {
  sheet: () => (
    <>
      <path className="wd" d="M4 22 L22 30 V36 L4 28 Z" />
      <path className="wd" d="M22 30 L44 20 V26 L22 36 Z" />
      <path className="ply" d="M4 24 L22 32 M4 26 L22 34 M22 32 L44 22 M22 34 L44 24" />
      <path className="w" d="M4 22 L26 12 L44 20 L22 30 Z" />
      <path className="grain" d="M12 21 C18 18 22 21 28 18 M17 24 C23 21 27 24 34 20" />
    </>
  ),
  'back-sheet': () => (
    <>
      <path className="wd" d="M4 24 L22 32 V34.5 L4 26.5 Z" />
      <path className="wd" d="M22 32 L44 22 V24.5 L22 34.5 Z" />
      <path className="w back" d="M4 24 L26 14 L44 22 L22 32 Z" />
      <path className="grain" d="M12 23 C18 20 22 23 28 20 M17 26 C23 23 27 26 34 22" />
      <text className="art-label" x="24" y="44" textAnchor="middle">
        thin
      </text>
    </>
  ),
  confirmat: () => angled(40, screw({ length: 40, thick: 7, head: 'csk', pitch: 3.4, tip: 3, plain: 7, blunt: true })),
  'screw-long': () => angled(40, screw({ length: 40, thick: 4.2, head: 'csk', pitch: 2.4, tip: 5.5 })),
  'screw-short': () => angled(22, screw({ length: 22, thick: 4.2, head: 'csk', pitch: 2.4, tip: 4.5 })),
  'screw-small': () => angled(27, screw({ length: 27, thick: 3.2, head: 'csk', pitch: 2, tip: 4.5 })),
  'screw-tiny': () => angled(20, screw({ length: 20, thick: 3.6, head: 'pan', pitch: 2, tip: 3.5 })),
  'timber-screw': () => (
    <>
      <path className="wd" d="M26 30 L44 22 V44 L26 46 Z" />
      <path className="w" d="M26 30 L30 28 L44 22 L44 22 L40 20 Z" />
      {angled(40, screw({ length: 40, thick: 5, head: 'pan', pitch: 2.8, tip: 5.5 }), 22, 22)}
    </>
  ),
  pin: () => (
    <>
      <path className="w" d="M6 6 H14 V42 H6 Z" />
      <path className="grain" d="M8 9 V39 M11.5 12 V36" />
      <path className="m" d="M14 21 H34 Q37 21 37 24 Q37 27 34 27 H14 Z" />
      <path className="m" d="M16 16.5 H35 Q37 16.5 37 18.5 V21 H16 Z" />
      <path className="shelf" d="M18 11 H44 V16 H18 Z" />
    </>
  ),
  angle: () => (
    <>
      <path className="md" d="M10 30 L22 36 L34 30 L22 24 Z" />
      <path className="m" d="M10 14 L22 20 V36 L10 30 Z" />
      <path className="m" d="M22 36 L34 30 L34 32 L22 38 Z" />
      <path className="m" d="M22 20 L23.5 19.3 V35.3 L22 36 Z" />
      {holeAt(16, 23.5, 1.9, 2.4)}
      {holeAt(23.5, 30.2, 2.6, 1.4)}
    </>
  ),
  restraint: () => (
    <>
      <path className="hatch" d="M40 6 V42 M40 10 l4 -4 M40 18 l4 -4 M40 26 l4 -4 M40 34 l4 -4 M40 42 l4 -4" />
      <path className="md" d="M6 30 L20 37 L38 28 L24 21 Z" />
      <path className="m" d="M24 6 L38 13 V28 L24 21 Z" />
      <path className="m" d="M6 30 L20 37 V39.5 L6 32.5 Z" />
      <path className="m" d="M20 37 L38 28 V30.5 L20 39.5 Z" />
      <path className="hole" d="M29.5 11.5 L32.5 13 Q33.6 13.6 33.6 14.8 V18 Q33.6 19.2 32.5 18.7 L29.5 17.2 Q28.4 16.6 28.4 15.4 V12.2 Q28.4 11 29.5 11.5 Z" />
      {holeAt(17, 30, 2.8, 1.5)}
    </>
  ),
  'wall-plug': () => (
    <>
      <path className="pl" d="M8 31 H34 L38 33.5 L34 36 H8 Q6 36 6 33.5 Q6 31 8 31 Z" />
      <path className="rib" d="M13 31 V36 M18 31 V36 M23 31 V36 M28 31 V36" />
      <path className="pl" d="M8 29 V38 H10 V29 Z" />
      {angled(30, screw({ length: 30, thick: 4.2, head: 'csk', pitch: 2.4, tip: 5 }), 26, 16)}
    </>
  ),
  hinge: () => (
    <>
      <path className="m" d="M20 19 H42 Q45 19 45 22 V28 Q45 31 42 31 H20 Z" />
      <circle className="md" cx="32" cy="25" r="2" />
      <circle className="md" cx="39.5" cy="25" r="2" />
      <path className="m" d="M8 8 H20 Q22 8 22 10 V40 Q22 42 20 42 H8 Q6 42 6 40 V10 Q6 8 8 8 Z" />
      {holeAt(14, 12)}
      {holeAt(14, 38)}
      <circle className="m" cx="14" cy="25" r="9.5" />
      <circle className="md" cx="14" cy="25" r="6.5" />
      <path className="ln" d="M10 25 H18" />
    </>
  ),
  plate: () => (
    <>
      <path className="m" d="M10 20 H38 Q42 20 42 24 Q42 28 38 28 H10 Q6 28 6 24 Q6 20 10 20 Z" />
      <path className="m" d="M19 9 H29 Q31 9 31 11 V37 Q31 39 29 39 H19 Q17 39 17 37 V11 Q17 9 19 9 Z" />
      {holeAt(10.5, 24)}
      {holeAt(37.5, 24)}
      <path className="hole" d="M22.5 16 H25.5 V32 H22.5 Z" />
    </>
  ),
  pull: () => (
    <>
      <path className="w" d="M4 33 H44 V42 H4 Z" />
      <path className="grain" d="M8 37 C16 35 22 39 30 37 S40 36 42 38" />
      <path className="md" d="M11 33 Q11 31 13 31 H17 Q19 31 19 33 Z M29 33 Q29 31 31 31 H35 Q37 31 37 33 Z" />
      <path className="m" d="M13 31 V22 H17 V31 Z M31 31 V22 H35 V31 Z" />
      <path className="m" d="M8 17 H40 Q43 17 43 20 Q43 23 40 23 H8 Q5 23 5 20 Q5 17 8 17 Z" />
    </>
  ),
  'flush-pull': () => (
    <>
      <path className="w" d="M6 6 H42 V42 H6 Z" />
      <path className="grain" d="M10 10 V38 M18 8 C17 20 19 30 18 40 M34 8 C35 20 33 30 34 40" />
      <ellipse className="m" cx="24" cy="24" rx="9" ry="14" />
      <ellipse className="hole" cx="24" cy="24" rx="5.5" ry="10" />
    </>
  ),
  'slide-kit': () => (
    <>
      <path className="box" d="M5 18 L24 27 V42 L5 33 Z" />
      <path className="box side" d="M24 27 L43 18 V33 L24 42 Z" />
      <path className="box top" d="M5 18 L24 9 L43 18 L24 27 Z" />
      <path className="tape-strip" d="M14 13.5 L33 22.5 V25 L14 16 Z" />
      <circle className="dk" cx="31" cy="31" r="3" />
      <path className="ln" d="M27 37 L39 31" />
    </>
  ),
  track: () => (
    <>
      <path className="m" d="M20 27 L46 14 V24 L20 37 Z" />
      <path className="md" d="M11 34 L37 21 H43 L17 34 Z" />
      <path className="m" d="M17 27 L43 14 H46 L20 27 Z" />
      <path className="m" d="M8 27 L34 14 H37 L11 27 Z" />
      <path className="m" d="M8 27 V37 H20 V27 H17 V34 H11 V27 Z" />
    </>
  ),
  runner: () => (
    <>
      <path className="pl" d="M8 12 H40 Q42 12 42 14 V27 Q42 29 40 29 H8 Q6 29 6 27 V14 Q6 12 8 12 Z" />
      {holeAt(12, 18)}
      {holeAt(36, 18)}
      <circle className="dk" cx="24" cy="31" r="9" />
      <circle className="m" cx="24" cy="31" r="3" />
    </>
  ),
  guide: () => (
    <>
      <path className="m" d="M20 8 H28 V24 H20 Z" />
      <path className="m" d="M19 8 H29 Q30 8 30 9.5 Q30 11 29 11 H19 Q18 11 18 9.5 Q18 8 19 8 Z" />
      <path className="pl" d="M8 24 H40 Q42 24 42 26 V36 Q42 38 40 38 H8 Q6 38 6 36 V26 Q6 24 8 24 Z" />
      {holeAt(12, 31)}
      {holeAt(36, 31)}
    </>
  ),
  leg: () => (
    <>
      <ellipse className="pl" cx="24" cy="10" rx="17" ry="5" />
      {holeAt(12, 10, 1.6, 1)}
      {holeAt(36, 10, 1.6, 1)}
      <path className="dk" d="M17 11 V28 Q17 31 24 31 Q31 31 31 28 V11 Q31 14 24 14 Q17 14 17 11 Z" />
      <path className="m" d="M21 31 V38 H27 V31 Z" />
      <path className="thread-dark" d="M21 33 H27 M21 35.5 H27" />
      <ellipse className="dk" cx="24" cy="40" rx="9" ry="3" />
      <path className="hi" d="M20 16 V27" />
    </>
  ),
  clip: () => (
    <>
      <path className="pl" d="M8 10 H24 Q26 10 26 12 V36 Q26 38 24 38 H8 Q6 38 6 36 V12 Q6 10 8 10 Z" />
      {holeAt(12, 16)}
      {holeAt(12, 32)}
      <path className="spring" d="M26 15 H32 Q40 15 40 24 Q40 33 32 33 H28" />
      <path className="spring thin" d="M26 19 H31 Q36 19 36 24 Q36 29 31 29 H28" />
    </>
  ),
  shims: () => (
    <>
      <path className="shim c" d="M6 40 L42 40 L42 34 Z" />
      <path className="shim b" d="M6 33 L41 26 L40 20 Z" transform="rotate(-6 24 28)" />
      <path className="shim a" d="M7 24 L40 12 L38 6 Z" transform="rotate(-4 24 16)" />
    </>
  ),
  rail: () => (
    <>
      <path className="md" d="M4 31 L38 14 V20 L4 37 Z" />
      <path className="m" d="M4 27 L38 10 L42 12 L8 29 Z" />
      <path className="m" d="M8 29 L42 12 V18 L8 35 Z" />
      <path className="m" d="M4 27 L8 29 V37 L4 35 Z" />
      <path className="hi" d="M12 29.5 L38 16.5" />
    </>
  ),
  'rail-end': () => (
    <>
      <path className="w" d="M6 4 H16 V44 H6 Z" />
      <path className="grain" d="M9 7 V41 M13 9 V38" />
      <path className="m" d="M16 10 H21 V38 H16 Z" />
      <path className="m" d="M21 17 H34 Q36 17 36 19 V31 Q36 33 34 33 H21 V29 H31 V21 H21 Z" />
      {holeAt(18.5, 13.5, 1.4, 1.6)}
      {holeAt(18.5, 34.5, 1.4, 1.6)}
    </>
  ),
  magnet: () => (
    <>
      <path className="pl" d="M6 20 H34 Q36 20 36 22 V34 Q36 36 34 36 H6 Q4 36 4 34 V22 Q4 20 6 20 Z" />
      {holeAt(9, 28)}
      {holeAt(31, 28)}
      <path className="dk" d="M14 15 H26 V33 H14 Z" />
      <path className="m" d="M14 12 H18 V15 H14 Z M22 12 H26 V15 H22 Z" />
      <path className="md" d="M12 6 H44 V9 H12 Z" />
    </>
  ),
  grille: () => (
    <>
      <path className="m" d="M4 15 H44 Q46 15 46 17 V31 Q46 33 44 33 H4 Q2 33 2 31 V17 Q2 15 4 15 Z" />
      <path className="hole" d="M8 19 H11 V29 H8 Z M14 19 H17 V29 H14 Z M20 19 H23 V29 H20 Z M26 19 H29 V29 H26 Z M32 19 H35 V29 H32 Z M38 19 H41 V29 H38 Z" />
      <path className="wave" d="M10 11 Q13 7 16 11 M22 11 Q25 7 28 11 M34 11 Q37 7 40 11" />
    </>
  ),
  bracket: () => (
    <>
      <path className="hatch" d="M8 4 V44 M8 8 l-4 4 M8 16 l-4 4 M8 24 l-4 4 M8 32 l-4 4 M8 40 l-4 4" />
      <path className="shelf" d="M10 9 H46 V14 H10 Z" />
      <path className="wh" d="M10 14 H42 Q45 14 45 16.5 Q45 19 42 19 H19 L14 26 V42 Q14 44 12 44 H10 Z" />
      <path className="ln" d="M14 19 L19 19" />
      {holeAt(11.8, 32, 1, 1.8)}
      {holeAt(11.8, 39, 1, 1.8)}
      {holeAt(30, 16.5, 1.8, 1)}
    </>
  )
}

/** The picture of one line of the shopping list. */
export function SupplyPicture({ sku, name, size = 48 }: { sku: string; name?: string; size?: number }) {
  const art = supplyInfo(sku, name ? { name } : undefined).art
  return (
    <svg className={'art art-' + art} viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      {SUPPLY[art]()}
    </svg>
  )
}

/** Every drawn supply picture, for the tests. */
export const supplyArt = Object.keys(SUPPLY) as ArtKey[]

// ───────────────────────────── Tools ─────────────────────────────

export type ToolArt =
  | 'measure'
  | 'driver'
  | 'saw'
  | 'bevel'
  | 'confirmat'
  | 'clamps'
  | 'pin-bit'
  | 'forstner'
  | 'hacksaw'
  | 'level'
  | 'wall-bit'
  | 'detector'
  | 'edging'
  | 'sanding'
  | 'jigsaw'

const bit = (body: ReactNode) => <g transform="translate(6 36) rotate(-30)">{body}</g>
const TOOLS: Record<ToolArt, () => ReactNode> = {
  measure: () => (
    <>
      <path className="tape" d="M26 29 H45 V34 H26 Z" />
      <path className="ticks" d="M30 29 V31.5 M34 29 V32.5 M38 29 V31.5 M42 29 V32.5" />
      <path className="m" d="M45 27 V36 H47 V27 Z" />
      <path className="ac" d="M10 12 H24 Q30 12 30 18 V32 Q30 38 24 38 H10 Q4 38 4 32 V18 Q4 12 10 12 Z" />
      <circle className="dk" cx="17" cy="25" r="6.5" />
      <circle className="m" cx="17" cy="25" r="2.2" />
    </>
  ),
  driver: () => (
    <>
      <path className="m" d="M2 17.5 H9 V20.5 H2 Z" />
      <path className="dk" d="M8 14 H14 V24 H8 Z" />
      <path className="ac" d="M14 11 H38 Q43 11 43 16 V19 Q43 24 38 24 H32 L30 34 H20 L22 24 H14 Z" />
      <path className="dk" d="M18 34 H34 Q36 34 36 36 V41 Q36 43 34 43 H18 Q16 43 16 41 V36 Q16 34 18 34 Z" />
      <path className="dk" d="M23.5 25 H27 L26 29 H22.8 Z" />
      <path className="vent" d="M34 14.5 V20.5 M37 14.5 V20.5" />
    </>
  ),
  saw: () => (
    <>
      <path className="rail" d="M2 36 H46 V41 H2 Z" />
      <path className="ticks" d="M6 36 V38 M12 36 V38 M18 36 V38 M24 36 V38 M30 36 V38 M36 36 V38 M42 36 V38" />
      <path className="m" d="M8 31 H40 V36 H8 Z" />
      <circle className="blade" cx="20" cy="22" r="11" />
      <circle className="m" cx="20" cy="22" r="2.5" />
      <path className="ac" d="M20 11 Q34 9 40 20 V31 H24 Q31 25 26 15 Z" />
      <path className="dk" d="M30 7 H38 Q42 7 42 11 V14 H36 V11 H30 Z" />
    </>
  ),
  bevel: () => (
    <>
      <path className="w" d="M6 30 H34 V38 H6 Z" />
      <path className="grain" d="M9 33 C16 32 22 35 31 33" />
      <path className="m" d="M30 33 L44 8 L47 10 L33.5 34 Z" />
      <circle className="m" cx="31.5" cy="34" r="2.6" />
      <path className="ln" d="M36 20 A16 16 0 0 1 40 30" />
    </>
  ),
  confirmat: () =>
    bit(
      <>
        <path className="m" d="M0 -2.5 H14 V2.5 H0 Z" />
        <path className="m" d="M14 -5 H26 L28 -3 V3 L26 5 H14 Z" />
        <path className="flute" d="M16 -5 L20 5 M20 -5 L24 5 M24 -5 L27 3" />
        <path className="m" d="M28 -1.8 H40 L44 0 L40 1.8 H28 Z" />
        <path className="flute" d="M31 -1.8 L33 1.8 M35 -1.8 L37 1.8" />
      </>
    ),
  clamps: () => (
    <>
      <path className="m" d="M10 4 H14 V44 H10 Z" />
      <path className="m" d="M14 6 H34 V12 H14 Z" />
      <path className="m" d="M14 30 H34 V36 H14 Z" />
      <path className="m" d="M28.5 12 H31.5 V30 H28.5 Z" />
      <path className="dk" d="M27 16 H33 V20 H27 Z" />
      <path className="ac" d="M26 36 H34 V46 H26 Z" />
      <path className="w" d="M20 18 H40 V26 H20 Z" opacity=".9" />
    </>
  ),
  'pin-bit': () =>
    bit(
      <>
        <path className="m" d="M0 -2.5 H16 V2.5 H0 Z" />
        <path className="m" d="M16 -2.5 H40 L44 0 L40 2.5 H16 Z" />
        <path className="flute" d="M20 -2.5 L23 2.5 M25 -2.5 L28 2.5 M30 -2.5 L33 2.5 M35 -2.5 L38 2.5" />
        <path className="ac" d="M24 -5 H29 V5 H24 Z" />
      </>
    ),
  forstner: () =>
    bit(
      <>
        <path className="m" d="M0 -2.5 H22 V2.5 H0 Z" />
        <path className="m" d="M22 -4 H28 V4 H22 Z" />
        <path className="m" d="M28 -11 H34 V11 H28 Z" />
        <path className="flute" d="M30 -11 V11" />
        <path className="m" d="M34 -1.2 H37 L38 0 L37 1.2 H34 Z" />
      </>
    ),
  hacksaw: () => (
    <>
      <path className="frame" d="M8 30 V12 H42 V30" />
      <path className="m" d="M6 29 H44 V33 H6 Z" />
      <path
        className="teeth"
        d="M8 33 l1.5 2 l1.5 -2 l1.5 2 l1.5 -2 l1.5 2 l1.5 -2 l1.5 2 l1.5 -2 l1.5 2 l1.5 -2 l1.5 2 l1.5 -2 l1.5 2 l1.5 -2 l1.5 2 l1.5 -2 l1.5 2 l1.5 -2 l1.5 2 l1.5 -2 l1.5 2 l1.5 -2 l1.5 2 l1.5 -2 l1.5 2 l1.5 -2"
      />
      <path className="ac" d="M36 12 H44 Q46 12 46 14 V26 Q46 30 42 30 H38 Q36 30 36 28 Z" />
    </>
  ),
  level: () => (
    <>
      <path className="ac" d="M2 18 H46 V30 H2 Z" />
      <path className="window" d="M17 20.5 H31 V27.5 H17 Z" />
      <path className="ln" d="M21.5 20.5 V27.5 M26.5 20.5 V27.5" />
      <ellipse className="bubble" cx="24" cy="24" rx="2.3" ry="1.8" />
      <circle className="window" cx="7" cy="24" r="2.5" />
      <circle className="window" cx="41" cy="24" r="2.5" />
    </>
  ),
  'wall-bit': () => (
    <>
      <path className="brick" d="M30 26 H46 V44 H30 Z" />
      <path className="mortar" d="M30 32 H46 M30 38 H46 M38 26 V32 M34 32 V38 M42 32 V38 M38 38 V44" />
      {bit(
        <>
          <path className="m" d="M0 -2.5 H14 V2.5 H0 Z" />
          <path className="m" d="M14 -2.5 H34 V2.5 H14 Z" />
          <path className="flute" d="M17 -2.5 L20 2.5 M22 -2.5 L25 2.5 M27 -2.5 L30 2.5" />
          <path className="dk" d="M34 -3.4 H37 L39 0 L37 3.4 H34 Z" />
        </>
      )}
    </>
  ),
  detector: () => (
    <>
      <path className="ac" d="M12 8 H30 Q34 8 34 12 V40 Q34 44 30 44 H12 Q8 44 8 40 V12 Q8 8 12 8 Z" />
      <path className="window" d="M12 12 H30 V22 H12 Z" />
      <path className="dk" d="M15 15 H27 M15 18.5 H23" />
      <circle className="dk" cx="21" cy="32" r="4" />
      <path className="wave" d="M38 18 Q42 26 38 34 M42 14 Q48 26 42 38" />
    </>
  ),
  edging: () => (
    <>
      <path className="tape" d="M4 40 H44 V44 H4 Z" />
      <path className="ac" d="M10 34 H40 Q44 34 44 30 L38 20 Q36 17 32 17 H18 Q10 17 8 26 Z" />
      <path className="m" d="M8 34 H42 V37 H8 Z" />
      <path className="dk" d="M20 17 Q20 8 27 8 H33 Q36 8 36 11 V17 H31 V12 H27 Q25 12 25 17 Z" />
    </>
  ),
  jigsaw: () => (
    <>
      <path className="w" d="M2 34 H46 V39 H2 Z" />
      <path className="m" d="M8 30 H40 V34 H8 Z" />
      <path className="m" d="M15 30 H18 V45 L16.5 47 L15 45 Z" />
      <path className="ac" d="M10 22 H34 Q40 22 40 27 V30 H10 Z" />
      <path className="ac" d="M10 22 Q10 12 18 11 H36 Q43 11 43 17 V24 H37 V18 H20 Q16 18 16 22 Z" />
      <path className="dk" d="M22 9 H36 Q40 9 42 12 H20 Z" />
    </>
  ),
  sanding: () => (
    <>
      <path className="sand" d="M6 30 H42 V36 H6 Z" />
      <path className="grit" d="M9 33 h.1 M13 32 h.1 M17 34 h.1 M21 32.5 h.1 M25 33.5 h.1 M29 32 h.1 M33 34 h.1 M37 32.5 h.1" />
      <path className="dk" d="M8 30 Q8 18 24 18 Q40 18 40 30 Z" />
      <path className="hi" d="M14 25 Q18 21 26 21" />
    </>
  )
}

/** Picture for a tool from the build pack's list. A tool not drawn falls back to the tape measure. */
export function ToolPicture({ id, size = 40 }: { id: string; size?: number }) {
  const art = (id in TOOLS ? id : 'measure') as ToolArt
  return (
    <svg className={'art art-tool art-' + art} viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      {TOOLS[art]()}
    </svg>
  )
}
export const toolArt = Object.keys(TOOLS) as ToolArt[]

// ───────────────────────────── Checks ─────────────────────────────

export type CheckArt = 'square' | 'level' | 'pilot' | 'helper'
const CHECKS: Record<CheckArt, () => ReactNode> = {
  square: () => (
    <>
      <path className="w" d="M8 8 H56 V40 H8 Z" />
      <path className="diag a" d="M10 10 L54 38" />
      <path className="diag b" d="M54 10 L10 38" />
      <circle className="corner" cx="8" cy="8" r="2.4" />
      <circle className="corner" cx="56" cy="40" r="2.4" />
      <circle className="corner b" cx="56" cy="8" r="2.4" />
      <circle className="corner b" cx="8" cy="40" r="2.4" />
      <text className="art-label" x="32" y="47.5" textAnchor="middle">
        A = B
      </text>
      <text className="art-tag a" x="20" y="21">
        A
      </text>
      <text className="art-tag b" x="42" y="21">
        B
      </text>
    </>
  ),
  level: () => (
    <>
      <path className="ac" d="M4 18 H60 V32 H4 Z" />
      <path className="window" d="M22 21 H42 V29 H22 Z" />
      <path className="ln" d="M28 21 V29 M36 21 V29" />
      <ellipse className="bubble" cx="32" cy="25" rx="3" ry="2.3" />
      <path className="ok" d="M24 40 l5 5 l11 -11" />
    </>
  ),
  pilot: () => (
    <>
      <path className="wd" d="M4 30 H60 V44 H4 Z" />
      <path className="w" d="M4 30 L10 26 H60 L60 30 Z" />
      <path className="hole" d="M16 30 H20 V42 H16 Z" />
      <g transform="translate(18 25) rotate(-90)">
        <path className="m" d="M0 -1.8 H18 V1.8 H0 Z" />
        <path className="flute" d="M3 -1.8 L5 1.8 M7 -1.8 L9 1.8 M11 -1.8 L13 1.8" />
        <path className="ac" d="M18 -4 H24 V4 H18 Z" />
      </g>
      <path className="arrow-line" d="M28 16 H36" />
      <path className="arrow-head" d="M35 12.5 L39 16 L35 19.5" />
      <g transform="translate(48 4) rotate(90)">{screw({ length: 24, thick: 4, head: 'csk', pitch: 2.2, tip: 4 })}</g>
    </>
  ),
  helper: () => (
    <>
      <circle className="person" cx="20" cy="12" r="6" />
      <path className="person" d="M10 42 V28 Q10 20 20 20 Q30 20 30 28 V42 Z" />
      <circle className="person b" cx="42" cy="14" r="6" />
      <path className="person b" d="M32 42 V30 Q32 22 42 22 Q52 22 52 30 V42 Z" />
    </>
  )
}
/** A check drawn the way it is done: diagonals the same, the bubble in the middle, a hole before the screw, two people. */
export function CheckPicture({ kind, size = 64 }: { kind: CheckArt; size?: number }) {
  return (
    <svg className={'art art-check art-' + kind} viewBox="0 0 64 48" width={size} height={(size * 48) / 64} aria-hidden="true">
      {CHECKS[kind]()}
    </svg>
  )
}
