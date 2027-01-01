import type { ThingKind } from '../room'

/** A small line drawing of each thing a room can have, for the palette, its card and its handle in the picture. */
const PATHS: Record<ThingKind, string> = {
  column: 'M8 3h8v18H8zM5 3h14M5 21h14',
  wall: 'M4 3h6v18H4zM10 8h10M10 13h10M10 18h10M15 8v5M13 13v5',
  beam: 'M3 5h18v5H3zM6 10v11M18 10v11',
  radiator: 'M4 6h16v11H4zM8 6v11M12 6v11M16 6v11M6 17v3M18 17v3',
  socket: 'M5 5h14v14H5zM12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M10.4 12h.01M13.6 12h.01',
  switch: 'M6 4h12v16H6zM9 7h6v10H9zM9 12h6',
  water: 'M4 9h8a4 4 0 0 1 4 4v2M9 9V5M6 5h6M4 6v6M13.5 15h5M16 18.5v.01M16 21.5v.01',
  pipe: 'M9 3v18M15 3v18M7 7h10M7 17h10',
  vent: 'M4 5h16v14H4zM7 9h10M7 12h10M7 15h10',
  meter: 'M5 3h14v18H5zM8 7h8v4H8zM10 7v4M12 7v4M14 7v4M15 15v2',
  window: 'M4 4h16v14H4zM12 4v14M4 11h16M2 21h20M4 18v3M20 18v3',
  door: 'M6 3h12v18H6zM3 21h18M15 12v1.5'
}
export function KindIcon({ kind, size = 20 }: { kind: ThingKind; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[kind]} />
    </svg>
  )
}
