import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildPack,
  cutOrder,
  cutPlan,
  effort,
  hours,
  orderText,
  partMass,
  sagLoad,
  shelfChecks,
  skill,
  spare,
  stockFor,
  toolList,
  weigh
} from '../src/buildpack'
import { examples } from '../src/examples'
import { addShelf, defaultIntent, frameProject, type Design, type Intent } from '../src/model'
import { readProject, readShare, shareHash } from '../src/project'
import { solve } from '../src/solver'

const built = (intent: Intent): Design => {
  const d = solve(intent).requested
  assert.deepEqual(d.issues, [])
  return d
}
const example = (id: (typeof examples)[number]['id']) => built(examples.find(e => e.id === id)!.project.intent)
const all = examples.map(e => ({ title: e.title, d: built(e.project.intent) }))
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > 0.001

test('every sheet comes apart in numbered edge-to-edge cuts that free each board once', () => {
  for (const { title, d } of all) {
    const plan = cutPlan(d)
    assert.equal(plan.sheets.length, d.sheets.length, title)
    assert.equal(
      plan.cuts,
      plan.sheets.reduce((sum, s) => sum + s.cuts.length, 0),
      title
    )
    for (const s of plan.sheets) {
      assert.deepEqual(
        s.cuts.map(c => c.n),
        s.cuts.map((_, n) => n + 1),
        title
      )
      // Two trims first, then one rip for each strip, then the boards.
      assert.deepEqual(
        s.cuts.slice(0, 2).map(c => c.kind),
        ['trim', 'trim'],
        title
      )
      assert.equal(s.cuts.filter(c => c.kind === 'rip').length, s.strips.length, title)
      const placed = s.sheet.placements.map(p => p.id).sort()
      assert.deepEqual(s.strips.flatMap(strip => strip.ids).sort(), placed, title)
      assert.deepEqual(
        s.cuts
          .filter(c => c.kind === 'cross')
          .flatMap(c => c.makes)
          .sort(),
        placed,
        title
      )
      // A board narrower than its strip gets one more cut, and no other board does.
      const narrow = s.sheet.placements.filter(p => p.b < s.strips.find(strip => strip.ids.includes(p.id))!.width - 0.001).map(p => p.id)
      assert.deepEqual(
        s.cuts
          .filter(c => c.kind === 'width')
          .flatMap(c => c.makes)
          .sort(),
        narrow.sort(),
        title
      )
      for (const c of s.cuts) assert.ok(c.line[0] === c.line[2] || c.line[1] === c.line[3], title + ': cut ' + c.n + ' is straight')
    }
    assert.ok(plan.yield > 0 && plan.yield <= 1, title)
  }
})

test('the cabinet example cuts as listed', () => {
  const plan = cutPlan(example('cabinet'))
  const carcass = plan.sheets.find(s => s.sheet.t === 18)!
  assert.deepEqual(
    carcass.strips.map(s => s.name + ' ' + s.width + ' ' + s.ids.join('+')),
    ['A 394 F-L+F-R', 'B 394 F-B+F-T+H1-1', 'C 379 H1-2+S01']
  )
  assert.equal(
    carcass.cuts.map(c => c.kind[0] + c.set + (c.makes.length ? '>' + c.makes : '')).join(' '),
    't5 t5 r394 r394 r379 c900>F-L c900>F-R c764>F-B c764>F-T c860>H1-1 w379>H1-1 c860>H1-2 c762>S01 w324>S01'
  )
  assert.equal(plan.cuts, 18)
})

test('offcuts lie on their sheet, clear of every board, and count toward spare shelves', () => {
  for (const { title, d } of all) {
    const plan = cutPlan(d)
    for (const o of plan.offcuts) {
      const { sheet } = plan.sheets[o.sheet]
      assert.ok(o.x >= 0 && o.y >= 0 && o.x + o.length <= sheet.length + 0.001 && o.y + o.width <= sheet.width + 0.001, title)
      assert.ok(Math.min(o.length, o.width) >= 100 && Math.max(o.length, o.width) >= 300, title)
      for (const p of sheet.placements)
        assert.ok(!(overlap(o.x, o.x + o.length, p.x, p.x + p.a) && overlap(o.y, o.y + o.width, p.y, p.y + p.b)), title + ': offcut over ' + p.id)
    }
  }
  // One 800 × 250 shelf leaves a 1632 × 250 strip (2 more) and a 2440 × 962 remainder (3 × 3 more).
  const wall = example('wall')
  assert.deepEqual(spare(wall, cutPlan(wall)), { id: 'S01', a: 800, b: 250, count: 11 })
})

test('the cutting order lists every new board once, by saw size, and leaves reused boards out', () => {
  for (const { title, d } of all) {
    const order = cutOrder(d)
    assert.equal(
      order.flatMap(g => g.lines).reduce((sum, l) => sum + l.qty, 0),
      d.parts.filter(p => !p.existing).length,
      title
    )
    assert.equal(
      order.reduce((sum, g) => sum + g.sheets, 0),
      d.sheets.length,
      title
    )
    for (const line of order.flatMap(g => g.lines)) assert.equal(line.qty, line.ids.length, title)
  }
  const reused = built(frameProject(addShelf(defaultIntent), 'none', true))
  const ids = cutOrder(reused).flatMap(g => g.lines.flatMap(l => l.ids))
  assert.ok(!ids.includes('S01') && !ids.includes('S02') && ids.includes('F-L'))
  const text = orderText(example('cabinet'), 'Hall cabinet', cutPlan(example('cabinet')))
  assert.match(text, /^Cutting order: Hall cabinet\n/)
  assert.match(text, /Birch plywood, 18 mm · 1 sheet of 2440 × 1220 mm\n {3}2 × 900 × 394 mm {3}F-L, F-R\n/)
  assert.match(text, /18 straight cuts in all/)
  assert.match(orderText(example('loft'), 'Attic', cutPlan(example('loft'))), /Cut square only: the angled edges on .*F-L.* are cut at home/)
})

test('tools follow the joints in the design and who cuts the boards', () => {
  const ids = (d: Design, cutting: 'self' | 'store') => toolList(d, cutting, cutPlan(d)).map(t => t.id)
  assert.deepEqual(ids(example('wall'), 'self'), ['measure', 'driver', 'saw', 'level', 'wall-bit', 'detector', 'sanding'])
  assert.deepEqual(ids(example('wall'), 'store'), ['measure', 'driver', 'level', 'wall-bit', 'detector', 'sanding'])
  const cabinet = ids(example('cabinet'), 'self')
  for (const id of ['saw', 'confirmat', 'clamps', 'pin-bit', 'forstner']) assert.ok(cabinet.includes(id), id)
  assert.ok(!cabinet.includes('hacksaw') && !cabinet.includes('bevel'))
  assert.ok(ids(example('sliding'), 'self').includes('hacksaw'))
  assert.ok(!ids(example('sliding'), 'self').includes('forstner'))
  // A store cuts square only, so the sloped boards still need a saw at home.
  assert.ok(ids(example('loft'), 'store').includes('bevel'))
  const banded = built({ ...examples[1].project.intent, material: { ...defaultIntent.material, edge: 1 } })
  assert.ok(ids(banded, 'self').includes('edging') && !ids(banded, 'self').includes('sanding'))
  assert.match(toolList(example('cabinet'), 'self', cutPlan(example('cabinet'))).find(t => t.id === 'forstner')!.why, /^4 hinge cups, 13 mm deep/)
})

test('time adds up from its phases, falls when the store cuts, and difficulty follows the hardest job', () => {
  for (const { title, d } of all) {
    const plan = cutPlan(d)
    const self = effort(d, 'self', plan)
    const store = effort(d, 'store', plan)
    assert.equal(
      self.minutes,
      self.phases.reduce((sum, p) => sum + p.minutes, 0),
      title
    )
    assert.ok(store.minutes < self.minutes, title)
    assert.ok(
      self.phases.every(p => p.minutes > 0 && p.basis),
      title
    )
  }
  assert.deepEqual(
    all.map(({ d }) => skill(d, 'self', cutPlan(d)).level),
    [1, 2, 3, 3, 4, 4]
  )
  assert.deepEqual([20, 44, 55, 60, 89, 95, 330, 600].map(hours), ['15 min', '45 min', '1 h', '1 h', '1½ h', '1½ h', '5½ h', '10 h'])
  const pack = buildPack(example('wall'), 'self')
  assert.equal(pack.effort.span, 'An evening')
  assert.equal(pack.skill.label, 'First project')
})

test('boards weigh their volume, and a board cut to a slope weighs less than its blank', () => {
  const d = example('cabinet')
  const side = d.parts.find(p => p.id === 'F-L')!
  assert.equal(partMass(side, 680), (900 * 394 * 18 * 680) / 1e9)
  const load = weigh(d)
  assert.equal(load.total, Math.round(d.parts.reduce((sum, p) => sum + partMass(p, 680), 0) * 10) / 10)
  assert.deepEqual(load.longest, { id: 'F-L', label: 'Left side', mm: 900 })
  assert.equal(load.sheet, 36.4)
  const loft = example('loft')
  const sloped = loft.parts.find(p => p.id === 'F-L')!
  assert.ok(sloped.shape)
  const mass = partMass(sloped, 680)
  assert.ok(mass > 0 && mass < (sloped.a * sloped.b * sloped.t * 680) / 1e9)
})

test('shelf capacity follows the board, its span and its supports', () => {
  const ply = stockFor('Birch plywood')
  assert.deepEqual([ply.family, ply.known], ['birch plywood', true])
  assert.deepEqual([stockFor('White melamine chipboard').family, stockFor('MDF 18').family, stockFor('Oak').family], ['chipboard', 'MDF', 'hardwood'])
  assert.deepEqual([stockFor('Mystery board').family, stockFor('Mystery board').known], ['chipboard', false])
  // Stiffness goes with the cube of thickness and against the square of span.
  assert.ok(Math.abs(sagLoad(800, 250, 36, ply) / sagLoad(800, 250, 18, ply) - 8) < 1e-9)
  assert.ok(Math.abs(sagLoad(400, 250, 18, ply) / sagLoad(800, 250, 18, ply) - 4) < 1e-9)
  // A wall shelf on two 20 kg brackets carries their rating less its own 2.4 kg.
  assert.deepEqual(shelfChecks(example('wall')).checks, [
    { ids: ['S01'], span: 600, depth: 250, t: 18, capacity: 37, full: 24, ok: true, limit: 'brackets', maxSpan: undefined }
  ])
  const bookcase = examples.find(e => e.id === 'bookcase')!.project.intent
  const strong = shelfChecks(built(bookcase))
  assert.ok(strong.checks.every(c => c.ok && c.limit === 'sag'))
  assert.deepEqual(strong.checks.flatMap(c => c.ids).sort(), ['S01', 'S02', 'S03', 'S04'])
  // The same case in chipboard sags under books, and says how short the span must be.
  const chip = (width: number) => shelfChecks(built({ ...bookcase, width, material: { ...bookcase.material, name: 'Melamine chipboard' } }))
  const weak = chip(800).checks[0]
  assert.equal(weak.ok, false)
  assert.ok(weak.maxSpan! < weak.span && weak.capacity < weak.full)
  // At that span (plus the two sides and the pin gaps) the same shelf passes.
  assert.ok(chip(weak.maxSpan! + 2 * 18).checks.every(c => c.ok))
})

test('a share link carries the whole project and nothing else opens as one', async () => {
  for (const e of examples) {
    const hash = await shareHash(e.project)
    assert.match(hash, /^p=z[A-Za-z0-9_-]+$/, e.title)
    assert.ok(hash.length < 1200, e.title)
    assert.deepEqual(await readShare('#' + hash), e.project, e.title)
    assert.deepEqual(await readShare(hash), readProject(JSON.stringify(e.project)), e.title)
  }
  // Uncompressed links, as written where the browser cannot deflate, open too.
  const plain = 'p=j' + Buffer.from(JSON.stringify(examples[2].project)).toString('base64url')
  assert.deepEqual(await readShare('#' + plain), examples[2].project)
  assert.equal(await readShare('#workshop'), null)
  assert.equal(await readShare(''), null)
  for (const bad of ['#p=zAAAA', '#p=x123', '#p=j!!', '#p=j' + Buffer.from('{"version":3}').toString('base64url')]) await assert.rejects(readShare(bad), bad)
})
