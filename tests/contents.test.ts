import assert from 'node:assert/strict'
import test from 'node:test'
import { contents } from '../src/contents'
import { examples } from '../src/examples'
import { limitsFor, needFor, needs, planFor } from '../src/needs'
import { presets, presetsFor } from '../src/presets'

const need = (id: string) => needFor(id)!
const EPS = 0.5
const COUNTS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']

test('every ready-made design builds as it stands, inside the start screen limits', () => {
  for (const n of needs) {
    const list = presetsFor(n.id)
    if (n.id === 'custom') {
      assert.equal(list.length, 0, 'something else has no ready-made sizes')
      continue
    }
    assert.ok(list.length >= 3 && list.length <= 4, n.id + ' offers 3 or 4 designs')
    // The first is the need's own starting size, so the start screen opens on a design that is listed.
    assert.deepEqual([list[0].width, list[0].height, list[0].doors], [n.size.width, n.size.height, n.id === 'clothes' ? 'hinged' : 'none'], n.id)
    const limits = limitsFor(n)
    assert.equal(new Set(list.map(p => p.id)).size, list.length, n.id + ' ids are unique')
    for (const p of list) {
      const where: string = n.id + ' ' + p.id
      assert.ok(p.width >= limits.width[0] && p.width <= limits.width[1], where + ' width')
      assert.ok(p.height >= limits.height[0] && p.height <= limits.height[1], where + ' height')
      const { design: d, adjusted } = planFor(n, p)
      assert.deepEqual(d.issues, [], where)
      assert.equal(adjusted, false, where + ' needs no repair')
      // At most a millimetre or two narrower, so every board measures a whole millimetre.
      assert.ok(p.width - d.intent.width >= 0 && p.width - d.intent.width <= 2, where + ' width kept')
      assert.equal(d.intent.height, p.height, where + ' height kept')
      assert.ok(contents(d, n.id).length > 0, where + ' is drawn full')
      // A card that counts columns, rows or levels counts what is drawn.
      const said = (pattern: RegExp) => {
        const word = p.detail.match(pattern)?.[1]?.toLowerCase()
        return word ? COUNTS.indexOf(word) : null
      }
      const columns = said(/(\w+) columns/)
      const levels = said(/(\w+) (?:high|rows|open levels)/)
      if (columns !== null) assert.equal(d.bays.length, columns, where + ': "' + p.detail + '"')
      if (levels !== null) assert.equal(d.levels / d.bays.length, levels, where + ': "' + p.detail + '"')
    }
  }
  assert.deepEqual(Object.keys(presets).sort(), ['books', 'clothes', 'files', 'pantry', 'records', 'shoes'])
})

test('the things a case holds are the same every time, and stay inside their level', () => {
  for (const n of needs)
    for (const doors of ['none', 'hinged', 'sliding'] as const) {
      const { design: d } = planFor(n, { width: 1400, height: 1500, doors })
      const items = contents(d, n.id)
      const where = n.id + ' ' + doors
      assert.ok(items.length > 0, where)
      assert.deepEqual(contents(d, n.id), items, where + ' is deterministic')
      const doorsBack = Math.max(0, ...d.parts.filter(p => p.role === 'Door').map(p => p.box.z + p.box.d))
      for (const item of items) {
        const b = item.box
        const bay = d.bays.find(bay => b.x >= bay.x - EPS && b.x < bay.x + bay.width)
        assert.ok(bay, where + ' ' + item.kind + ' sits in a bay')
        const level = bay.openings.find(o => Math.abs(o.y - b.y) < EPS || (b.y > o.y && b.y < o.y + o.height))
        assert.ok(level, where + ' ' + item.kind + ' sits on a level')
        // Upright, it fits under the shelf above and between the sides; leaning, its foot is still inside.
        assert.ok(b.y + b.h <= level.y + level.height + EPS, where + ' ' + item.kind + ' fits under the shelf above')
        if (!item.lean) assert.ok(b.x + b.w <= bay.x + bay.width + EPS, where + ' ' + item.kind + ' fits across the bay')
        else assert.ok(b.x + b.w * Math.cos(item.lean) <= bay.x + bay.width + EPS, where + ' a leaning ' + item.kind + ' stays in the bay')
        // Behind any doors, and within the case.
        assert.ok(b.z >= doorsBack - EPS && b.z + b.d <= d.depth + EPS, where + ' ' + item.kind + ' is inside, behind the fronts')
      }
    }
})

test('a level too low for the thing gets none, and only a case made for something gets anything', () => {
  const books = need('books')
  const { design: d } = planFor(books, { width: 800, height: 1800, doors: 'none' })
  // The lowest level made shorter than a book.
  const low = { ...d, bays: d.bays.map(bay => ({ ...bay, openings: bay.openings.map((o, n) => (n === 0 ? { ...o, height: 150 } : o)) })) }
  const first = low.bays[0].openings[0]
  const items = contents(low, 'books')
  assert.equal(items.filter(item => item.box.y >= first.y - EPS && item.box.y < first.y + first.height).length, 0, 'nothing on a level lower than a book')
  assert.ok(items.length > 0, 'the other levels are full')
  // No purpose, or a wall shelf: nothing drawn.
  assert.deepEqual(contents(d, undefined), [])
  const wall = examples.find(e => e.id === 'wall')!
  assert.deepEqual(contents({ ...d, intent: wall.project.intent }, 'books'), [])
})

test('a record shelf shows one record face out, with its disc out of the sleeve', () => {
  const { design: d } = planFor(need('records'), { width: 1470, height: 1470, doors: 'none' })
  const items = contents(d, 'records')
  assert.equal(items.filter(i => i.kind === 'cover').length, 1)
  assert.equal(items.filter(i => i.kind === 'disc').length, 1)
  const cover = items.find(i => i.kind === 'cover')!
  const disc = items.find(i => i.kind === 'disc')!
  assert.ok(disc.box.x + disc.box.w > cover.box.x + cover.box.w, 'the disc peeks out past the sleeve')
  // It sits on the top level of the first bay, where the eye goes first.
  const top = d.bays[0].openings.at(-1)!
  assert.equal(cover.box.y, top.y)
  // The sleeves on a level add up to about what the count promises, never more than fits.
  const sleeves = items.filter(i => i.kind === 'sleeve').reduce((sum, i) => sum + i.box.w, 0)
  const room = d.bays.reduce((sum, bay) => sum + bay.width * bay.openings.length, 0)
  assert.ok(sleeves < room, 'no more sleeves than fit')
  assert.ok(sleeves > room * 0.6, 'a full shelf looks full')
})
