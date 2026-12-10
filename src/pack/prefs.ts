import { useCallback, useState } from 'react'
import { z } from 'zod'
import type { Cutting } from '../buildpack'

/**
 * What the builder told the build pack about themselves: who cuts the boards, the tools they own and
 * what their store charges. It belongs to the person, not the project, so it is kept apart from the
 * project file and carries over to the next design.
 */
export type PackPrefs = { cutting: Cutting; owned: string[]; prices: Record<string, number>; currency: string }

const key = 'boardform-pack-v1'
const schema = z.object({
  cutting: z.enum(['self', 'store']).default('self'),
  owned: z.array(z.string().max(40)).max(60).default([]),
  prices: z.record(z.string().max(120), z.number().min(0).max(1e7)).default({}),
  currency: z.string().max(4).default('€')
})
export const defaultPrefs: PackPrefs = schema.parse({})

export function loadPrefs(): PackPrefs {
  try {
    return schema.parse(JSON.parse(localStorage.getItem(key) ?? '{}'))
  } catch {
    return defaultPrefs
  }
}

export function usePackPrefs(): [PackPrefs, (patch: Partial<PackPrefs>) => void] {
  const [prefs, setPrefs] = useState(loadPrefs)
  const update = useCallback((patch: Partial<PackPrefs>) => {
    setPrefs(previous => {
      const next = { ...previous, ...patch }
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        /* private mode: the choices last for this visit */
      }
      return next
    })
  }, [])
  return [prefs, update]
}

/** An amount with its currency: a single symbol leads (€12.50), a code or word follows (12.50 lei). */
export function money(amount: number, currency: string) {
  const figure = new Intl.NumberFormat('en-GB', { minimumFractionDigits: amount % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(amount)
  const unit = currency.trim()
  return unit.length === 1 ? unit + figure : figure + (unit ? ' ' + unit : '')
}
