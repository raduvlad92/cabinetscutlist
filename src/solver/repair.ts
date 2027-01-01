import { profiles, type Profiles } from '../catalogue'
import type { Intent, Lock, Option, Result } from '../model'
import { kindInfo } from '../room'
import { evaluate, type Candidate } from './evaluate'

/** Bounds on the repair search: nodes expanded, designs built, and wall-clock time. */
const MAX_NODES = 140
const MAX_BUILDS = 260
const MAX_SEARCH_MS = 1500
const fields: Lock[] = ['width', 'height', 'depth', 'bays', 'levels', 'doors']

/** What an option changes in the request, one entry per field, board or bay rule that differs. */
function changes(a: Intent, b: Intent): Option['changes'] {
  const result: Option['changes'] = []
  const add = (key: string, from: string | number, to: string | number, unit = '') => {
    if (from !== to) result.push({ key, from, to, unit })
  }
  if (a.form === 'wall') {
    for (const shelf of a.shelves) {
      const other = b.shelves.find(s => s.id === shelf.id)
      if (other) {
        add(shelf.id + ' width', shelf.width, other.width, 'mm')
        add(shelf.id + ' depth', shelf.depth, other.depth, 'mm')
        add(shelf.id + ' mounting height', shelf.y, other.y, 'mm')
      }
    }
  } else {
    for (const key of fields) {
      if (key === 'bays' && a.bayMode === 'auto') {
        if (b.bayMode === 'set') add('bays', 'Auto', b.bays)
        continue
      }
      add(key, a[key], b[key], ['width', 'height', 'depth'].includes(key) ? 'mm' : '')
    }
    for (const key of new Set([...Object.keys(a.bayRules), ...Object.keys(b.bayRules)].map(Number))) {
      const old = a.bayRules[key]
      const next = b.bayRules[key]
      add('Bay ' + (key + 1) + ' levels', old?.levels ?? a.levels, next?.levels ?? b.levels)
      add('Bay ' + (key + 1) + ' shelves left out', (old?.omit ?? []).join(', ') || 'none', (next?.omit ?? []).join(', ') || 'none')
      for (const shelf of a.shelves)
        add('Bay ' + (key + 1) + ' ' + shelf.id + ' shelf position', old?.positions?.[shelf.id] ?? shelf.y, next?.positions?.[shelf.id] ?? shelf.y, 'mm')
    }
    add('Track mounting', a.slidingMount, b.slidingMount)
    if (a.site && b.site) {
      add('Distance from the left', a.site.x, b.site.x, 'mm')
      for (const thing of a.site.things) {
        const other = b.site.things.find(t => t.id === thing.id)
        const k = kindInfo(thing.kind)
        if (other) add(k.name, thing.cover ? k.over : k.keep, other.cover ? k.over : k.keep)
      }
    }
  }
  return result
}

/** The fields a repair may change, as a key: two intents with the same key build the same design. */
function signature(i: Intent) {
  return JSON.stringify([i.width, i.height, i.depth, i.bays, i.bayMode, i.levels, i.doors, i.slidingMount, i.shelves, i.bayRules, i.site?.x, i.site?.things])
}

/** Order two scores by their first figure that differs. */
function compare(a: number[], b: number[]) {
  return a.findIndex((v, n) => Math.abs(v - b[n]) > 1e-10) < 0 ? 0 : a.reduce((order, v, n) => order || (Math.abs(v - b[n]) > 1e-10 ? v - b[n] : 0), 0)
}

/** Build the requested design and, if it has issues, search its repairs for the closest buildable options. */
export function solve(intent: Intent, customProfiles: Profiles = profiles): Result {
  const first = evaluate(intent, customProfiles, true)
  if (!first.design.issues.length) return { requested: first.design, options: [], conditional: [] }
  const found: Candidate[] = []
  const conditional: Candidate[] = []
  const queue = [first]
  const seen = new Set([signature(intent)])
  const ratio = (a: number, b: number) => Math.abs(b - a) / Math.max(Math.abs(a), 1)
  // Moving along the wall is counted against the width, and building over something the user kept clear as a real change.
  const cost = (e: Option['changes'][number]) =>
    e.key === 'Distance from the left'
      ? Math.abs(Number(e.to) - Number(e.from)) / Math.max(1, intent.width) / 4
      : typeof e.from === 'number' && typeof e.to === 'number'
        ? ratio(e.from, e.to)
        : intent.site?.things.some(t => kindInfo(t.kind).name === e.key)
          ? 0.2
          : 0
  const score = (c: Candidate) => {
    const i = c.intent
    const edits = changes(intent, i)
    const weights = edits.map(e => ({ key: e.key, cost: cost(e) }))
    const priority = weights.filter(e => (intent.priority === 'dimensions' ? /width|height|depth/.test(e.key) : e.key.includes(intent.priority)))
    const roles = i.doors === intent.doors ? 0 : 1
    const extras = Math.max(0, c.design.parts.length - first.design.parts.length) + Math.max(0, c.design.hardware.length - first.design.hardware.length)
    return [c.released.length, priority.reduce((n, e) => n + e.cost, 0), roles, weights.reduce((n, e) => n + e.cost, 0), extras]
  }
  // The search is bounded by the designs it may build, so a hard request answers in a fraction of a
  // second; the clock is a last resort for slow devices.
  const started = Date.now()
  let built = 0
  search: for (let index = 0; index < queue.length && index < MAX_NODES; index++) {
    const c = queue[index]
    for (const repair of c.repairs) {
      if (built >= MAX_BUILDS || Date.now() - started > MAX_SEARCH_MS) break search
      const i = { ...c.intent, ...repair.patch }
      const identity = signature(i)
      if (seen.has(identity) || !Object.values(repair.patch).every(v => typeof v !== 'number' || (Number.isFinite(v) && Math.abs(v) <= 100000))) continue
      seen.add(identity)
      const next = evaluate(i, customProfiles)
      built++
      const edits = changes(intent, i)
      // A lock is released by any repair along the way that was tagged with it, or that shows as a change to it.
      next.touched = [...new Set([...(c.touched ?? []), ...repair.locks])]
      next.released = intent.locks.filter(
        l => next.touched!.includes(l) || edits.some(e => e.key.toLowerCase().includes(l) || (l === 'doors' && e.key === 'Track mounting'))
      )
      if (next.design.issues.length) queue.push(next)
      else (next.released.length ? conditional : found).push(next)
    }
  }
  const order = (a: Candidate, b: Candidate) => compare(score(a), score(b)) || signature(a.intent).localeCompare(signature(b.intent))
  const make = (c: Candidate): Option => ({ design: evaluate(c.intent, customProfiles, true).design, changes: changes(intent, c.intent), released: c.released })
  const ranked = found.sort(order)
  const options: Candidate[] = []
  const keys = new Set<string>()
  for (const candidate of ranked) {
    const key = changes(intent, candidate.intent)
      .map(e => e.key)
      .join('/')
    if (keys.has(key)) continue
    keys.add(key)
    options.push(candidate)
    if (options.length === 3) break
  }
  const releaseGroups = new Map<string, Candidate>()
  for (const c of conditional.sort(order)) if (!releaseGroups.has(c.released.join('/'))) releaseGroups.set(c.released.join('/'), c)
  return { requested: first.design, options: options.map(make), conditional: options.length ? [] : [...releaseGroups.values()].slice(0, 4).map(make) }
}
