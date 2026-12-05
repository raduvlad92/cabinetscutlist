import test from 'node:test'
import assert from 'node:assert/strict'
import { addShelf, defaultIntent, frameProject } from '../src/model'
import { solve } from '../src/solver'
import { CAMERA, dot, isoScene } from '../src/iso'
import { ina } from '../src/shapes'

const wall3 = addShelf(addShelf(defaultIntent))
const order = (keys: string[]) => (id: string) => keys.indexOf(id)

test('wall boards of different depths all have their back edge on the wall', () => {
  const d = solve({
    ...defaultIntent,
    shelves: [
      { id: 'S01', width: 800, depth: 250, y: 1500 },
      { id: 'S02', width: 800, depth: 200, y: 1100 }
    ],
    nextId: 3
  }).requested
  for (const p of d.parts) assert.equal(p.box.z + p.box.d, 250)
  for (const h of d.hardware.filter(h => h.box)) assert.equal(h.box!.z + h.box!.d, 250)
  assert.equal(d.parts.find(p => p.id === 'S02')!.box.z, 50)
})

test('3D view draws brackets under their board and against the wall', () => {
  const d = solve(wall3).requested
  const keys = isoScene(d, { fronts: 'closed' }).solids.map(s => s.key)
  const at = order(keys)
  for (const h of d.hardware.filter(h => h.sku.startsWith('10928-'))) assert.ok(at(h.id) < at(h.partIds[0]), h.id + ' before ' + h.partIds[0])
  // The bracket is a tapered steel strip: wider at the bend than at the tip, with three wall holes.
  const g = ina(d.hardware.find(h => h.sku === '10928-00012')!.box!)
  assert.ok(g.root > g.tip && g.holes.length === 3)
  assert.equal(Math.max(...g.leg.map(p => p[1])) - Math.min(...g.leg.map(p => p[1])), 200)
})

test('3D view hides shelf ends behind the near side and puts closed doors in front', () => {
  const bookcase = solve(frameProject(wall3, 'none', false)).requested
  const at = order(isoScene(bookcase, { fronts: 'closed' }).solids.map(s => s.key))
  for (const shelf of bookcase.parts.filter(p => p.role === 'Shelf')) {
    assert.ok(at('F-L') < at(shelf.id), 'far side before ' + shelf.id)
    assert.ok(at(shelf.id) < at('F-R'), shelf.id + ' before near side')
  }
  const cabinet = solve(frameProject(wall3, 'hinged', false)).requested
  const keys = isoScene(cabinet, { fronts: 'closed' }).solids.map(s => s.key)
  for (const door of cabinet.doors)
    for (const p of cabinet.parts.filter(p => p.role === 'Shelf' || p.role === 'Base' || p.role === 'Brace rail'))
      assert.ok(keys.indexOf(p.id) < keys.indexOf(door.id), p.id + ' before ' + door.id)
})

test('3D open leaves show the face the camera really sees', () => {
  const cabinet = solve(frameProject(wall3, 'hinged', false)).requested
  const closed = isoScene(cabinet, { fronts: 'closed' }).solids
  const open = isoScene(cabinet, { fronts: 'open' }).solids
  const leaf = (solids: typeof open, id: string) => solids.find(s => s.key === id)!
  // Closed, both outer faces face the camera and carry their bar pulls.
  assert.ok(leaf(closed, 'H1-1').decals.length > 0 && leaf(closed, 'H1-2').decals.length > 0)
  // Opened 110°, the left leaf turns its inside toward a camera on the right, so its pull is hidden.
  assert.equal(leaf(open, 'H1-1').decals.length, 0)
  for (const s of open) for (const f of s.faces) if (f.n) assert.ok(dot(f.n, CAMERA) > 0, s.key + ' draws a back face')
  // Every open leaf swings in front of the carcass.
  for (const door of cabinet.doors) assert.ok(leaf(open, door.id).hi[2] <= 0.01)
})
