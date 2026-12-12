import test from 'node:test'
import assert from 'node:assert/strict'
import { supplyArt, toolArt } from '../src/art/supplies'
import { buildPack, cutPlan, glossary, toolList } from '../src/buildpack'
import { supplies } from '../src/catalogue'
import { examples } from '../src/examples'
import { isoScene } from '../src/iso'
import type { Design } from '../src/model'
import { solve } from '../src/solver'
import { explainWords, explodeFor, helperFor, stepActions, stepChecks, stepTools } from '../src/stepGuide'
import { buyText, supplyInfo } from '../src/supplyInfo'

const example = (id: (typeof examples)[number]['id']): Design => solve(examples.find(e => e.id === id)!.project.intent).requested
const all = examples.map(e => ({ id: e.id, d: example(e.id) }))
const stepIndex = (d: Design, title: string) => d.steps.findIndex(s => s.title.startsWith(title))

test('every fitting in the catalogue has a picture and plain words', () => {
  for (const sku of Object.keys(supplies)) {
    const info = supplyInfo(sku, supplies[sku])
    assert.ok(supplyArt.includes(info.art), sku + ' has no picture')
    for (const key of ['name', 'what', 'ask'] as const) assert.ok(info[key].trim().length > 2, sku + ' has no ' + key)
    // The plain name is not just the shop's name again: that is shown underneath.
    assert.notEqual(info.name, supplies[sku].name, sku + ' has no plain name')
  }
})

test('every board, fitting and tool any example buys or uses has a picture and plain words', () => {
  for (const { id, d } of all) {
    for (const p of d.purchases) {
      const info = supplyInfo(p.sku, p)
      assert.ok(supplyArt.includes(info.art), id + ': ' + p.sku + ' has no picture')
      assert.ok(info.name && info.what && info.ask, id + ': ' + p.sku + ' has no plain words')
      assert.ok(buyText(p).buy.length > 0, id + ': ' + p.sku + ' says nothing to buy')
    }
    for (const cutting of ['self', 'store'] as const) {
      for (const tool of buildPack(d, cutting).tools) assert.ok(toolArt.includes(tool.id as never), id + ': the ' + tool.id + ' tool has no picture')
    }
  }
})

test('the shopping line says how many to buy in plain words', () => {
  const d = example('cabinet')
  const screws = d.purchases.find(p => p.sku === 'CASE-SCREW')!
  assert.deepEqual(buyText(screws), { buy: 'Buy ' + screws.packs + ' pack of ' + screws.pack, use: 'you use ' + screws.required })
  const sheet = d.purchases.find(p => p.sku.startsWith('STOCK-'))!
  assert.match(buyText(sheet).buy, /^Buy \d+ sheets?$/)
  assert.equal(supplyInfo('STOCK-PLY-6', { name: 'Plywood back · 6 mm · 2440 × 1220' }).art, 'back-sheet')
  const sliding = example('sliding')
  const inKit = sliding.purchases.find(p => p.packs === 0 && p.supplied > 0)!
  assert.equal(buyText(inKit).buy, 'In the kit')
})

test('an exploded step moves only the boards it adds, and the fittings that travel with them', () => {
  for (const { id, d } of all) {
    d.steps.forEach((step, index) => {
      const explode = explodeFor(d, index)
      if (!explode) return
      const before = new Set(d.steps.slice(0, index).flatMap(s => s.newParts))
      for (const moved of Object.keys(explode.offsets)) {
        const part = d.parts.find(p => p.id === moved)
        if (part) {
          assert.ok(step.newParts.includes(moved), id + ' step ' + (index + 1) + ' moves ' + moved + ', which it does not add')
          assert.ok(!before.has(moved), id + ' step ' + (index + 1) + ' moves ' + moved + ', which is already built')
        } else {
          const fitting = d.hardware.find(h => h.id === moved)
          assert.ok(fitting && step.hardware.includes(moved), id + ' step ' + (index + 1) + ' moves ' + moved)
        }
      }
    })
  }
  const bookcase = example('bookcase')
  const assemble = explodeFor(bookcase, stepIndex(bookcase, 'Assemble the case'))!
  assert.ok(assemble.offsets['F-L'][0] < 0 && assemble.offsets['F-R'][0] > 0, 'the sides come apart')
  assert.ok(assemble.offsets['F-T'][1] > 0, 'the top lifts')
  assert.equal(assemble.offsets['F-B'], undefined, 'the base stays where it is')
  assert.equal(explodeFor(bookcase, stepIndex(bookcase, 'Square and attach the back'))!.behind, true, 'the back is shown from behind')
  assert.equal(explodeFor(bookcase, stepIndex(bookcase, 'Secure the case')), undefined, 'a step with no new boards is not exploded')
})

test('the drawing without an exploded view is unchanged', () => {
  for (const { d } of all) {
    const plain = isoScene(d, { fronts: 'closed' })
    const none = isoScene(d, { fronts: 'closed', explode: {}, behind: false })
    assert.deepEqual(none.solids, plain.solids)
    assert.deepEqual(none.wallPatch, plain.wallPatch)
    assert.deepEqual(none.footprint, plain.footprint)
  }
  const d = example('bookcase')
  const index = stepIndex(d, 'Assemble the case')
  const step = d.steps[index]
  const explode = explodeFor(d, index)!
  const base = isoScene(d, { fronts: 'closed', visible: step.visible, fittings: step.hardware })
  const moved = isoScene(d, { fronts: 'closed', visible: step.visible, fittings: step.hardware, explode: explode.offsets })
  const faces = (scene: typeof base, key: string) => JSON.stringify(scene.solids.find(s => s.key === key)?.faces.map(f => f.pts))
  assert.ok(faces(base, 'F-B'), 'the base is drawn')
  assert.equal(faces(moved, 'F-B'), faces(base, 'F-B'), 'the board that stays is drawn where it was')
  assert.notEqual(faces(moved, 'F-T'), faces(base, 'F-T'), 'the board that comes in is drawn out of place')
})

test('each step lists the tools it needs', () => {
  const d = example('bookcase')
  const plan = cutPlan(d)
  const tools = toolList(d, 'self', plan)
  const ids = (title: string) => stepTools(d, stepIndex(d, title), tools).map(t => t.id)
  assert.ok(ids('Cut and machine').includes('saw'))
  assert.ok(ids('Cut and machine').includes('measure'))
  const assemble = ids('Assemble the case')
  for (const tool of ['driver', 'clamps']) assert.ok(assemble.includes(tool), 'assembling uses the ' + tool)
  assert.ok(!assemble.includes('saw'), 'nothing is sawn while assembling')
  const wall = ids('Secure the case')
  for (const tool of ['level', 'wall-bit', 'detector']) assert.ok(wall.includes(tool), 'fixing to the wall uses the ' + tool)
  const shelf = example('wall')
  const shelfTools = toolList(shelf, 'self', cutPlan(shelf))
  assert.ok(
    stepTools(shelf, 1, shelfTools).some(t => t.id === 'level'),
    'wall brackets are levelled'
  )
  const hinged = example('cabinet')
  assert.ok(stepTools(hinged, stepIndex(hinged, 'Pre-fit hinge'), toolList(hinged, 'self', cutPlan(hinged))).some(t => t.id === 'driver'))
})

test('step text becomes short actions, with checks, helpers and trade words', () => {
  assert.deepEqual(stepActions('Screw the top and base between the sides. Check the diagonals for square before tightening.'), [
    'Screw the top and base between the sides.',
    'Check the diagonals for square before tightening.'
  ])
  assert.deepEqual(stepActions('lift in the rear lane first, then the front lane'), ['Lift in the rear lane first, then the front lane.'])
  // A line of measurements stays whole.
  assert.deepEqual(stepActions('S01: underside at 1182 mm from the floor; bracket centres 100, 700 mm.'), [
    'S01: underside at 1182 mm from the floor; bracket centres 100, 700 mm.'
  ])
  const d = example('bookcase')
  const assemble = stepIndex(d, 'Assemble the case')
  assert.ok(stepChecks(d, assemble).includes('square'))
  assert.ok(stepChecks(d, assemble).includes('pilot'))
  assert.match(helperFor(d, assemble) ?? '', /1800 mm/)
  assert.match(helperFor(d, stepIndex(d, 'Secure the case')) ?? '', /kg/)
  const cupboard = example('cabinet')
  assert.equal(helperFor(cupboard, stepIndex(cupboard, 'Install the shelves')), null)
  const words = glossary(d, 'self', cutPlan(d))
  const [line] = explainWords(['Check the diagonals for square. Check the diagonals again.'], words)
  const explained = line.filter(s => s.word).map(s => s.text)
  assert.deepEqual(explained, ['diagonals', 'square'], 'each word is explained once')
})
