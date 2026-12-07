import assert from 'node:assert/strict'
import test from 'node:test'
import { insertShelf, shelfStep, snapShelf, spaceEvenly } from '../src/app/edit'
import { addShelf, defaultIntent, defaultProject, frameProject, type Intent } from '../src/model'
import { cutCSV, finite, loadProject, storageKey, backupKey } from '../src/project'
import { solve } from '../src/solver'

const wall3 = addShelf(addShelf(defaultIntent))
const bookcase = frameProject(wall3, 'none', false)
const boards = (n: number, gap: number): Intent => {
  let i = defaultIntent
  for (let k = 1; k < n; k++) i = addShelf(i)
  return { ...i, shelves: i.shelves.map((s, k) => ({ ...s, y: 600 + k * gap })) }
}

test('a hard request answers quickly', () => {
  const slow: [string, Intent][] = [
    ['hinged, width 1', { ...bookcase, doors: 'hinged', width: 1 }],
    ['hinged 1200 × 2500', { ...bookcase, doors: 'hinged', width: 1200, height: 2500 }],
    ['sheet 122 wide', { ...bookcase, doors: 'hinged', material: { ...bookcase.material, stockWidth: 122 } }],
    ['20 wall boards too wide', { ...boards(20, 320), space: { ...defaultIntent.space, width: 700 } }]
  ]
  for (const [name, intent] of slow) {
    const started = performance.now()
    solve(intent)
    // These took 1.2–5.2 s before the formatter was hoisted and the leaf-clash search was bisected.
    assert.ok(performance.now() - started < 1000, name + ' took ' + Math.round(performance.now() - started) + ' ms')
  }
})

test('several wall boards at fault are put right by one repair', () => {
  const wide = solve({ ...boards(8, 320), space: { ...defaultIntent.space, width: 700 } })
  assert.equal(wide.requested.issues.length, 8)
  assert.equal(wide.options[0].changes.length, 8)
  assert.ok(wide.options[0].changes.every(c => c.to === 700))
  // Ten boards 200 mm apart: each bracket crosses the board below. One repair restacks them all.
  const tight = solve(boards(10, 200))
  assert.ok(tight.requested.issues.length > 1)
  assert.deepEqual(tight.options[0].design.issues, [])
})

test('a back larger than a sheet is turned or made in panels on a divider', () => {
  const low = solve({ ...bookcase, back: true, width: 1300, height: 1000 }).requested
  assert.deepEqual(low.issues, [])
  assert.deepEqual(
    low.parts.filter(p => p.role === 'Back').map(p => [p.id, p.grain]),
    [['F-K', 'Either']]
  )
  const tall = solve({ ...bookcase, back: true, width: 1300, height: 2000 }).requested
  assert.deepEqual(tall.issues, [])
  assert.deepEqual(
    tall.parts.filter(p => p.role === 'Back').map(p => [p.id, p.a, p.b]),
    [
      ['F-K1', 2000, 650],
      ['F-K2', 2000, 650]
    ]
  )
  assert.ok(tall.notes.some(n => n.startsWith('The back is larger than one sheet')))
})

test('the applied back never stands above the ceiling at the wall', () => {
  const ceiling: Intent['ceiling'] = { slope: 'back', height: 2000, from: 6, angle: 75, gap: 0, beyond: 'level' }
  const d = solve({ ...bookcase, back: true, depth: 400, height: 2000, ceiling }).requested
  const back = d.parts.find(p => p.role === 'Back')!
  assert.ok(back.box.h <= 2000 - 6 * Math.tan((75 * Math.PI) / 180) + 1e-6)
})

test('fronts set to a bay that is gone cover the whole case', () => {
  const d = solve({ ...bookcase, doors: 'hinged', width: 1200, scope: 2 }).requested
  assert.deepEqual(d.issues, [])
  assert.equal(d.intent.scope, 'all')
  assert.ok(d.notes.includes('Fronts cover the whole case: bay 3 is no longer there.'))
})

test('a lock is released by any repair tagged with it', () => {
  const low: Intent['ceiling'] = { slope: 'back', height: 700, from: 0, angle: 40, gap: 10, beyond: 'rising' }
  const locked = solve({ ...bookcase, depth: 400, height: 2000, ceiling: low, locks: ['levels'] })
  // Leaving a shelf out changes the shelf count: with that locked it is only a conditional option.
  assert.deepEqual(
    locked.options.map(o => o.changes.map(c => c.key)),
    [['depth']]
  )
  // With the depth locked as well nothing is left, and each way out names the lock it needs released.
  const both = solve({ ...bookcase, depth: 400, height: 2000, ceiling: low, locks: ['levels', 'depth'] })
  assert.deepEqual(both.options, [])
  assert.deepEqual(both.conditional.map(o => o.released).sort(), [['depth'], ['levels']])
})

test('a hinged leaf too short for its hinges is reported with a taller case', () => {
  const short = solve({ ...bookcase, doors: 'hinged', height: 240, shelves: [] })
  assert.match(short.requested.issues[0].reason, /too short for 2 hinges/)
  assert.deepEqual(short.options[0].changes, [{ key: 'height', from: 240, to: 270, unit: 'mm' }])
})

test('brackets stay on the board with no end overhang, and a negative per-bay item height is refused', () => {
  const flush = solve({ ...defaultIntent, rules: { ...defaultIntent.rules, overhang: 0 } }).requested
  const board = flush.parts[0].box
  for (const h of flush.hardware.filter(h => h.box)) assert.ok(h.box!.x >= board.x - 1e-6 && h.box!.x + h.box!.w <= board.x + board.w + 1e-6)
  const bad = solve({ ...bookcase, mode: 'auto', bayRules: { 0: { mode: 'auto', itemHeight: -18 } } }).requested
  assert.equal(bad.issues[0].part, 'Build settings')
})

test('new and evenly spaced shelves follow the case as built under a ceiling', () => {
  const ceiling: Intent['ceiling'] = { slope: 'back', height: 1000, from: 0, angle: 40, gap: 10, beyond: 'rising' }
  const intent = { ...bookcase, depth: 400, height: 2000, ceiling }
  const built = solve(intent).requested
  assert.equal(built.height, 1325)
  const added = insertShelf(intent, built).shelves.at(-1)!
  assert.ok(added.y < built.height - 18, 'the new shelf is inside the built case')
  const even = spaceEvenly(intent, built).shelves!
  assert.ok(Math.max(...even.map(s => s.y)) < built.height - 18)
  assert.deepEqual(solve({ ...intent, ...spaceEvenly(intent, built) }).requested.issues, [])
})

test('arrow keys step a pinned shelf by one grid pitch and a fixed one by a millimetre', () => {
  const grid = { ...bookcase, rules: { ...bookcase.rules, grid: 32 } }
  const pinned = { ...grid.shelves[0], fixed: false }
  assert.equal(shelfStep(grid, pinned, 1, false), 32)
  assert.equal(shelfStep(grid, pinned, -1, true), -96)
  assert.equal(shelfStep(grid, { ...pinned, fixed: true }, 1, true), 10)
  assert.equal(snapShelf(grid, pinned, 345), 18 + 32 * 10)
  assert.equal(snapShelf(defaultIntent, defaultIntent.shelves[0], 1200.4), 1200)
})

test('a copy of a lower wall board goes to a free elevation', () => {
  const two = addShelf(defaultIntent)
  const copy = addShelf(two, two.shelves[0])
  assert.deepEqual(
    copy.shelves.map(s => s.y),
    [1200, 1520, 1840]
  )
  assert.deepEqual(solve(copy).requested.issues, [])
})

test('a saved project that cannot be read is kept, and numbers must be finite', () => {
  const store = new Map<string, string>()
  globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as Storage
  assert.deepEqual(loadProject(), { project: defaultProject })
  const future = JSON.stringify({ ...defaultProject, version: 3 })
  store.set(storageKey, future)
  const loaded = loadProject()
  assert.equal(loaded.project, defaultProject)
  assert.match(loaded.problem!, /could not be read/)
  assert.equal(store.get(backupKey), future)
  assert.equal(store.get(storageKey), future, 'nothing overwrites the unreadable project on load')
  assert.equal(finite(defaultProject), true)
  assert.equal(finite({ ...defaultProject, intent: { ...defaultIntent, ceiling: { ...defaultIntent.ceiling, from: Infinity } } }), false)
  assert.equal(finite({ a: [1, Number.NaN] }), false)
})

test('CSV cells that a spreadsheet would run as formulas are neutralised', () => {
  const d = solve({ ...bookcase, material: { ...bookcase.material, name: '\t=cmd' } }).requested
  assert.ok(cutCSV(d, 'Current design').includes('"\'\t=cmd"'))
})
