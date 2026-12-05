import type { KeyboardEvent } from 'react'

/**
 * Arrow-key travel between the part buttons of a drawing. Only one part is a tab stop (see `tabStop`),
 * so Tab passes a drawing in one step and Left/Right walk its parts.
 */
export function rove(event: KeyboardEvent<SVGSVGElement>) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  const items = [...event.currentTarget.querySelectorAll<SVGElement>('[role=button]')]
  const at = items.indexOf(document.activeElement as SVGElement)
  if (at < 0) return
  event.preventDefault()
  items[(at + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length].focus()
}

/** The part that takes Tab focus: the selected one if it is drawn, otherwise the first. */
export const tabStop = (ids: string[], selected?: string) => (selected && ids.includes(selected) ? selected : ids[0])
