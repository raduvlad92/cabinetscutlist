import assert from 'node:assert/strict'
import test from 'node:test'
import { standOn } from '../src/app/edit'
import { buildPack } from '../src/buildpack'
import { defaultIntent, defaultProject, type Base, type Intent } from '../src/model'
import { compactHash, readProject, readShare } from '../src/project'
import { solve } from '../src/solver'

const cabinet: Intent = {
  ...defaultIntent,
  form: 'case',
  width: 1200,
  height: 1800,
  depth: 320,
  back: true,
  doors: 'hinged',
  mode: 'target',
  levels: 5,
  shelves: [],
  bayMode: 'auto'
}
const on = (base: Partial<Base>, i: Intent = cabinet): Intent => ({ ...i, base: { ...i.base, ...base } })

test('a plinth lifts the whole case and keeps the overall height', () => {
  const d = solve(on({ kind: 'plinth', height: 100, setback: 50 })).requested
  assert.deepEqual(d.issues, [])
  assert.equal(d.height, 1800)
  const part = (id: string) => d.parts.find(p => p.id === id)!
  assert.equal(part('F-L').box.y, 100)
  assert.equal(part('F-L').a, 1700)
  assert.equal(part('F-B').box.y, 100)
  assert.equal(part('F-T').box.y + part('F-T').box.h, 1800)
  // Nothing of the case reaches below the plinth top, and nothing of the plinth above it.
  for (const p of d.parts) {
    if (p.role === 'Plinth') assert.ok(p.box.y === 0 && p.box.h === 100, p.id)
    else assert.ok(p.box.y >= 100 - 1e-6, p.id + ' at ' + p.box.y)
  }
  // A cross rail under each side and the divider, so every upright bears straight down.
  const uprights = d.parts.filter(p => p.role === 'Side' || p.role === 'Divider')
  const rails = d.parts.filter(p => p.role === 'Plinth' && p.label === 'Plinth cross rail')
  assert.equal(rails.length, uprights.length)
  for (const u of uprights)
    assert.ok(
      rails.some(r => r.box.x === u.box.x),
      u.id + ' has a rail under it'
    )
  assert.equal(part('P-F').box.z, 50)
  // The lowest level starts on top of the case base, not on the floor.
  assert.equal(d.bays[0].openings[0].y, 118)
})

test('legs stand under every side and divider, front and back, behind a kick board', () => {
  const d = solve(on({ kind: 'feet', height: 120, setback: 60 }, { ...cabinet, doors: 'sliding' })).requested
  assert.deepEqual(d.issues, [])
  const legs = d.hardware.filter(h => h.sku === 'LEG')
  assert.equal(legs.length, 2 * (d.bays.length + 1))
  for (const leg of legs) assert.equal(leg.box!.h, 120)
  const kick = d.parts.find(p => p.id === 'P-F')!
  assert.equal(kick.label, 'Kick board')
  for (const leg of legs) assert.ok(leg.box!.z >= kick.box.z + kick.box.d, leg.id + ' behind the kick board')
  assert.equal(d.hardware.filter(h => h.sku === 'PLINTH-CLIP').length, d.bays.length + 1)
  // Sliding tracks and leaves move up with the case base.
  for (const leaf of d.parts.filter(p => p.role === 'Door')) assert.ok(leaf.box.y > 138, leaf.id)
})

test('the plinth is built and levelled before the case goes on it, and every fitting is used once', () => {
  for (const kind of ['plinth', 'feet'] as const) {
    const d = solve(on({ kind })).requested
    const titles = d.steps.map(s => s.title)
    const used = d.steps.flatMap(s => s.hardware)
    assert.equal(used.length, new Set(used).size, kind)
    assert.equal(used.length, d.hardware.length, kind)
    if (kind === 'plinth') assert.ok(titles.indexOf('Build and level the plinth') < titles.indexOf('Secure the case to the wall'))
    else assert.ok(titles.includes('Fit the legs') && titles.at(-1) === 'Fit the kick board')
    const pack = buildPack(d, 'self')
    assert.ok(
      pack.effort.phases.some(p => p.id === 'level'),
      kind
    )
  }
})

test('a plinth too tall or set back too far is reported, not drawn', () => {
  assert.match(solve(on({ kind: 'plinth', height: 400 })).requested.issues[0].reason, /between 50 and 250/)
  const deep = solve(on({ kind: 'plinth', setback: 300 })).requested
  assert.match(deep.issues[0].reason, /back less/)
  assert.equal(deep.parts.filter(p => p.role === 'Plinth').length, 0, 'no plinth boards when they cannot be built')
})

test('changing the base moves hand-placed shelves with the case', () => {
  const manual: Intent = {
    ...cabinet,
    mode: 'manual',
    shelves: [
      { id: 'S01', width: 0, depth: 0, y: 400 },
      { id: 'S02', width: 0, depth: 0, y: 800 }
    ],
    nextId: 3,
    bayRules: { 1: { positions: { S01: 450 } } }
  }
  const raised = { ...manual, ...standOn(manual, { kind: 'plinth', height: 100, setback: 50 }) }
  assert.deepEqual(
    raised.shelves.map(s => s.y),
    [500, 900]
  )
  assert.equal(raised.bayRules[1].positions!.S01, 550)
  // Legs of the same height leave the shelves where they are; back on the floor they come down again.
  assert.deepEqual(standOn(raised, { ...raised.base, kind: 'feet' }), { base: { ...raised.base, kind: 'feet' } })
  const lowered = { ...raised, ...standOn(raised, { ...raised.base, kind: 'floor' }) }
  assert.deepEqual(
    lowered.shelves.map(s => s.y),
    [400, 800]
  )
  // Every level keeps its clear height on the plinth.
  const before = solve(manual).requested.bays[0].openings.map(o => o.height)
  const after = solve(raised).requested.bays[0].openings.map(o => o.height)
  assert.deepEqual(after.slice(0, -1), before.slice(0, -1))
  assert.equal(after.at(-1), (before.at(-1) ?? 0) - 100)
})

test('files and links from before the base stand on the floor, and a floor case keeps its short phone link', async () => {
  const old = JSON.parse(JSON.stringify({ ...defaultProject, intent: cabinet }))
  delete old.intent.base
  assert.deepEqual(readProject(JSON.stringify(old)).intent.base, { kind: 'floor', height: 100, setback: 25 })
  const floor = { ...defaultProject, intent: cabinet }
  const raised = { ...defaultProject, intent: on({ kind: 'plinth', height: 90, setback: 40 }) }
  const [short, long] = [await compactHash(floor), await compactHash(raised)]
  assert.deepEqual(await readShare(short), floor)
  assert.deepEqual(await readShare(long), raised)
  assert.ok(short.length < long.length)
})

test('a case too tall to stand up from its back says so, and how tall a plinth would let it', () => {
  const tall: Intent = { ...cabinet, height: 2380, depth: 400, space: { ...cabinet.space, height: 2400 } }
  const note = (i: Intent) => solve(i).requested.notes.find(n => n.startsWith('Too tall to stand up'))
  assert.match(note(tall) ?? '', /2414 mm corner to corner and the room 2400 mm high.*plinth at least 50 mm/)
  // On a 100 mm plinth the case itself is 2280 mm tall and clears the ceiling as it comes up.
  assert.equal(note({ ...tall, base: { kind: 'plinth', height: 100, setback: 25 } }), undefined)
  assert.equal(note({ ...tall, space: { ...tall.space, height: 0 } }), undefined)
  // Without the room height, the step says what headroom it needs.
  const step = solve({ ...tall, space: { ...tall.space, height: 0 } }).requested.steps.find(s => s.title === 'Secure the case to the wall')!
  assert.match(step.text, /^Corner to corner the case measures 2414 mm/)
})
