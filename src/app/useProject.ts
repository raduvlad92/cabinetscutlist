import { useCallback, useEffect, useRef, useState } from 'react'
import type { Intent, Project } from '../model'
import { finite, loadProject, storageKey } from '../project'
import { follow, settled, type Placed } from './follow'

export type History = { before: Project[]; current: Project; after: Project[] }
/** How a change joins the undo history: on its own, or merged into the step before it. */
export type Merge = 'auto' | 'new' | 'join'

/**
 * Set by text and number fields just before they report a keystroke. Changes made while typing in one
 * field collapse into a single undo step; button presses never do.
 */
export const typing = { at: 0 }
export const markTyping = () => {
  typing.at = performance.now()
}

const STEPS = 80
const TYPING_WINDOW = 1500

/** The parts of a project a change touched, as a stable key: `width`, `material.thickness`, `shelves.S02.y` … */
function touched(a: Project, b: Project): string {
  const keys: string[] = []
  const walk = (x: unknown, y: unknown, path: string, depth: number) => {
    if (x === y) return
    if (depth < 3 && x && y && typeof x === 'object' && typeof y === 'object') {
      const named = (list: unknown) => Array.isArray(list) && list.every(item => item && typeof item === 'object' && 'id' in item)
      if (named(x) && named(y)) {
        const [xs, ys] = [x as { id: string }[], y as { id: string }[]]
        if (xs.length !== ys.length) return void keys.push(path + '.length')
        return void xs.forEach((item, n) => walk(item, ys[n], path + '.' + item.id, depth + 1))
      }
      const all = new Set([...Object.keys(x), ...Object.keys(y)])
      return void all.forEach(key => walk((x as Record<string, unknown>)[key], (y as Record<string, unknown>)[key], path ? path + '.' + key : key, depth + 1))
    }
    keys.push(path)
  }
  walk(a, b, '', 0)
  return keys.sort().join(',')
}

/**
 * The project with undo and redo, saved in the browser after every change. Typing in one field is one
 * undo step. A change that would put a non-finite number into the project is dropped.
 */
export function useProject() {
  const [loaded] = useState(() => {
    const { project, problem } = loadProject()
    return { project: { ...project, intent: settled(project.intent) }, problem }
  })
  const [history, setHistory] = useState<History>(() => ({ before: [], current: loaded.project, after: [] }))
  const [saved, setSaved] = useState(!loaded.problem)
  const [problem, setProblem] = useState(loaded.problem ?? '')
  const latest = useRef(history)
  const last = useRef({ keys: '', at: 0 })
  // After an unreadable save, the stored data is left alone until the first edit.
  const mayWrite = useRef(!loaded.problem)

  const write = useCallback((next: History) => {
    latest.current = next
    setHistory(next)
  }, [])

  const commit = useCallback(
    (change: (project: Project) => Project, merge: Merge = 'auto', along?: (before: Project, next: Project) => Project) => {
      const h = latest.current
      const asked = change(h.current)
      if (asked === h.current || JSON.stringify(asked) === JSON.stringify(h.current) || !finite(asked)) return
      const now = performance.now()
      // What goes along with a change is part of its undo step, but does not tell one field from another.
      const keys = touched(h.current, asked)
      const next = along ? along(h.current, asked) : asked
      const typed = now - typing.at < 40
      const join = merge === 'join' || (merge === 'auto' && typed && h.before.length > 0 && keys === last.current.keys && now - last.current.at < TYPING_WINDOW)
      last.current = { keys: typed || merge === 'join' ? keys : '', at: now }
      mayWrite.current = true
      write(join ? { ...h, current: next, after: [] } : { before: [...h.before.slice(-(STEPS - 1)), h.current], current: next, after: [] })
    },
    [write]
  )
  const placed = useRef<Placed>(undefined)
  const update = useCallback(
    (patch: Partial<Intent>, merge?: Merge) =>
      commit(
        p => ({ ...p, intent: { ...p.intent, ...patch } }),
        merge,
        (before, next) => {
          const followed = follow(before.intent, next.intent, placed.current)
          placed.current = followed.placed
          return { ...next, intent: followed.intent }
        }
      ),
    [commit]
  )
  const undo = useCallback(() => {
    const h = latest.current
    last.current = { keys: '', at: 0 }
    if (h.before.length) write({ before: h.before.slice(0, -1), current: h.before.at(-1)!, after: [h.current, ...h.after] })
  }, [write])
  const redo = useCallback(() => {
    const h = latest.current
    last.current = { keys: '', at: 0 }
    if (h.after.length) write({ before: [...h.before, h.current], current: h.after[0], after: h.after.slice(1) })
  }, [write])
  const replace = useCallback((project: Project) => commit(() => project, 'new'), [commit])

  useEffect(() => {
    if (!mayWrite.current) return
    try {
      localStorage.setItem(storageKey, JSON.stringify(history.current))
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }, [history.current])

  return {
    project: history.current,
    canUndo: history.before.length > 0,
    canRedo: history.after.length > 0,
    saved,
    problem,
    dismissProblem: () => setProblem(''),
    commit,
    update,
    undo,
    redo,
    replace
  }
}
