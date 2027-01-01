import assert from 'node:assert/strict'
import test from 'node:test'
import { added, chosen, copied, dragged, edited, endWalls, filled, placed, reach, removed, resized, roomToFill, tallest, wallLength } from '../src/app/roomEdit'
import { contents } from '../src/contents'
import { examples } from '../src/examples'
import { type Design, defaultIntent, type Intent, stretches } from '../src/model'
import { needFor, planFor, TALLEST } from '../src/needs'
import {
  balance,
  bends,
  CHILD,
  curve,
  dropStep,
  leanStep,
  pendulumRests,
  pendulumStep,
  penned,
  type Swing,
  swingRests,
  swingStep,
  verdicts
} from '../src/physics'
import { presetsFor } from '../src/presets'
import { compactHash, readShare, shareHash } from '../src/project'
import { KINDS, kindInfo, type Site, siteOf, spaces, type Thing } from '../src/room'
import { solve } from '../src/solver'
import { fitInside, usualMix } from '../src/solver/inside'

const clothes = needFor('clothes')!
const preset = (id: string) => planFor(clothes, presetsFor('clothes').find(p => p.id === id)!)
const overlap = (a: number, b: number, c: number, d: number) => Math.min(b, d) - Math.max(a, c)
/** A wardrobe wall to wall with these things on the wall behind it. */
const wardrobe = (things: Partial<Thing>[], patch: Partial<Intent> = {}): Intent => {
  const base = preset('fitted').project.intent
  const site = siteOf(base)
  return {
    ...base,
    ...patch,
    site: {
      ...site,
      ...patch.site,
      things: things.map((t, n) => {
        const k = kindInfo(t.kind!)
        return { id: 'T' + (n + 1), kind: t.kind!, on: 'back', at: 900, ...k.size, cover: k.cover, ...t }
      }),
      nextId: things.length + 1
    }
  }
}
const built = (i: Intent): Design => {
  const r = solve(i)
  assert.deepEqual(
    r.requested.issues.map(x => x.reason),
    []
  )
  return r.requested
}
/** Every board of a case as a box that nothing solid on the wall may run through. */
const clashes = (d: Design, t: { x: number; w: number; y: number; h: number; z: number; d: number }) =>
  d.parts.filter(
    p =>
      !p.cutouts?.length &&
      overlap(p.box.x, p.box.x + p.box.w, t.x, t.x + t.w) > 1 &&
      overlap(p.box.y, p.box.y + p.box.h, t.y, t.y + t.h) > 1 &&
      overlap(p.box.z, p.box.z + p.box.d, t.z, t.z + t.d) > 1
  )

test('a wardrobe wall to wall fills the space less the strips that are cut to the walls', () => {
  const d = built(wardrobe([]))
  const site = d.intent.site!
  assert.equal(d.width, site.width)
  const strips = d.parts.filter(p => p.role === 'Filler')
  assert.equal(strips.length, 2, 'one strip at each wall')
  assert.ok(d.cases && d.cases.length > 1, 'made as cases that can be carried')
  const room = strips.reduce((sum, p) => sum + Math.min(p.box.w, p.box.d === p.t ? p.box.w : p.box.w), 0) + d.cases!.reduce((sum, c) => sum + c.width, 0)
  assert.ok(Math.abs(room - site.width) < 1.5, 'cases and strips add up to the wall: ' + room)
})

test('a column is built around: nothing runs through it, and the depth in front of it is used', () => {
  const d = built(wardrobe([{ kind: 'column', at: 900, width: 350, depth: 220, height: 0, y: 0 }]))
  const met = d.setting!.met[0]
  assert.equal(met.state, 'around')
  assert.deepEqual(
    clashes(d, met.box).map(p => p.id),
    []
  )
  const before = d.cases!.find(c => overlap(c.x, c.x + c.width, met.box.x, met.box.x + met.box.w) > 1)!
  assert.ok(before.depth <= 600 - 220, 'the case before the column is shallower')
  assert.ok(before.depth >= 200)
})

test('a column nothing is built in front of stops the wardrobe at its side', () => {
  const across = wardrobe([{ kind: 'column', at: 900, width: 350, depth: 220, height: 0, y: 0 }])
  const stopped = { ...across, ...chosen(across, 'T1', false) }
  // It keeps the longer side: from the column to the right wall.
  assert.deepEqual([stopped.site!.x, stopped.width], [1250, 1150])
  built(stopped)
  // Left running across it, the plan says so and offers ways on.
  const r = solve({ ...stopped, width: 2400, site: { ...stopped.site!, x: 0 } })
  assert.match(r.requested.issues[0].reason, /runs into the column/)
  assert.ok(r.options.length > 0)
})

test('a covered outlet comes through the back where it is, and the plan says how to reach it', () => {
  const d = built(wardrobe([{ kind: 'socket', at: 700, y: 300 }]))
  const met = d.setting!.met[0]
  assert.equal(met.state, 'reach')
  const open = d.parts.filter(p => p.role === 'Back').flatMap(p => p.cutouts ?? [])
  assert.ok(open.length > 0, 'the back has an opening')
  assert.match(met.note, /outlet comes through the back/)
  assert.ok(
    d.steps.some(s => /outlet/i.test(s.title + ' ' + JSON.stringify(s))),
    'a step says to saw the opening'
  )
})

test('a radiator is left clear by default, or covered with a panel that lifts out', () => {
  const clear = built(wardrobe([{ kind: 'radiator', at: 0 }]))
  const seen = clear.setting!.met[0]
  assert.equal(seen.state, 'clear')
  for (const p of clear.parts)
    assert.ok(overlap(p.box.x, p.box.x + p.box.w, seen.box.x, seen.box.x + seen.box.w) <= 0.01, p.id + ' stands clear of the radiator')
  const over = built(wardrobe([{ kind: 'radiator', at: 200, cover: true }]))
  assert.equal(over.setting!.met[0].state, 'reach')
  assert.ok(over.setting!.met[0].warn, 'and says what a covered radiator does')
  assert.ok(
    over.parts.some(p => p.role === 'Access panel'),
    'a panel gives access'
  )
  assert.deepEqual(
    clashes(over, over.setting!.met[0].box).map(p => p.id),
    []
  )
})

test('a window left clear splits the wardrobe: each piece is measured by itself and the bare wall is named', () => {
  const whole = built(wardrobe([]))
  assert.deepEqual(stretches(whole), [{ x: 0, width: whole.width }])
  const split = built(wardrobe([{ kind: 'window', at: 1000, width: 400 }]))
  const pieces = stretches(split)
  assert.equal(pieces.length, 2)
  const bare = Math.round(pieces[1].x - pieces[0].x - pieces[0].width)
  assert.ok(bare >= 400, 'the window is between them')
  assert.match(split.setting!.met[0].note, new RegExp('The furniture fills the other ' + (pieces[0].width + pieces[1].width) + ' of 2400 mm'))
})

test('a covered radiator under a window stays free, and is not said to heat the cupboard', () => {
  const d = built(
    wardrobe([
      { kind: 'window', at: 600, width: 1200 },
      { kind: 'radiator', at: 800, width: 800, cover: true }
    ])
  )
  const radiator = d.setting!.met[1]
  assert.equal(radiator.state, 'clear')
  assert.ok(!radiator.warn)
  assert.match(radiator.note, /stays free here/)
  assert.ok(!d.parts.some(p => p.role === 'Access panel'))
})

test('a room higher than a board is long gets a wardrobe that stops short of its ceiling', () => {
  for (const height of [2550, 3000, 3500]) {
    const { design } = planFor(clothes, { width: 2400, height, doors: 'hinged', room: { left: true, right: true } })
    assert.deepEqual(design.issues, [])
    assert.ok(design.height <= TALLEST && design.height > TALLEST - 100, design.height + ' mm tall')
    assert.equal(siteOf(design.intent).height, height)
    // The height offered beside the field can be built too.
    built({ ...design.intent, height: Math.min(reach(design.intent), tallest(design.intent)) })
  }
})

test('every kind of thing can be added, covered where that is allowed, and planned without a crash', () => {
  const base = preset('fitted').project.intent
  for (const k of KINDS)
    for (const cover of k.mayCover ? [true, false] : [false]) {
      const { patch, id } = added(base, k.kind)
      const i = { ...base, ...patch }
      const r = solve({ ...i, ...edited(i, id, { cover }) })
      const d = r.requested.issues.length ? r.options[0]?.design : r.requested
      assert.ok(d, k.kind + (cover ? ' covered' : ' clear') + ' has a plan or a way out')
      assert.deepEqual(d.issues, [], k.kind)
      assert.equal(d.setting!.met.length, 1)
      assert.ok(d.setting!.met[0].note, k.kind + ' says what happens to it')
      assert.ok(
        d.parts.every(p => p.a > 0 && p.b > 0),
        k.kind
      )
    }
})

test('when everything in the way is kept clear the plan names it and offers ways on', () => {
  const r = solve(wardrobe([{ kind: 'radiator', at: 300, width: 1800 }]))
  assert.match(r.requested.issues[0].reason, /the radiator clear leaves no room/)
  assert.ok(r.options.length > 0)
  for (const option of r.options) assert.deepEqual(option.design.issues, [])
  assert.ok(
    r.options.some(o => o.design.intent.site!.things[0].cover),
    'covering it is one of them'
  )
})

test('the room is edited the way it is measured', () => {
  const open = { ...defaultIntent, form: 'case' as const, width: 1200, height: 2000, depth: 600, bays: 2 }
  // Walls come to furniture nobody has measured the wall for, and the furniture then fills them.
  const walled = { ...open, ...endWalls(open, true, true) }
  assert.deepEqual([walled.site!.x, walled.site!.width], [0, 1200])
  assert.equal({ ...walled, ...resized(walled, { width: 1500 }) }.site!.width, 1500)
  const measured = { ...walled, ...wallLength(walled, 2000) }
  assert.deepEqual([measured.width, measured.site!.width, measured.site!.measured], [2000, 2000, true])
  // From then on the wall stays as long as it was measured.
  const less = { ...measured, ...resized(measured, { width: 900 }) }
  assert.deepEqual([less.width, less.site!.width], [900, 2000])
  // A thing that is kept clear starts beside the furniture, and a dragged one goes where it is put.
  const { patch, id } = added(less, 'radiator')
  const heated = { ...less, ...patch }
  const radiator = heated.site!.things[0]
  assert.ok(radiator.at >= 900, 'beside it')
  const moved = { ...heated, ...dragged(heated, heated.site!, id, { along: -203, up: 47 }) }
  assert.deepEqual([moved.site!.things[0].at, moved.site!.things[0].y], [Math.round((radiator.at - 203) / 10) * 10, Math.round((radiator.y + 47) / 10) * 10])
  assert.equal(dragged(heated, heated.site!, id, { along: 99999, up: 0 }).site!.things[0].at, 2000 - radiator.width, 'it stays on its wall')
  // The furniture jumps to a wall when it comes near.
  assert.equal(placed(less, 30, true).site!.x, 0)
  assert.equal(placed(less, 1080, true).site!.x, 1100)
  const twice = { ...heated, ...copied(heated, id).patch }
  assert.equal(new Set(twice.site!.things.map(t => t.id)).size, 2)
  assert.equal(removed(twice, id).site!.things.length, 1)
  assert.equal(tallest(less), siteOf(less).height - 10)
})

test('clear stretches of wall are offered by what stands at their ends', () => {
  const i = wardrobe([{ kind: 'column', at: 1000, width: 300, depth: 200, height: 0, y: 0 }])
  const found = spaces(i.site!, i.height).map(s => [s.x, s.width, s.from, s.to])
  assert.deepEqual(found, [
    [0, 1000, 'the left wall', 'the column'],
    [1300, 1100, 'the column', 'the right wall'],
    [0, 2400, 'the left wall', 'the right wall']
  ])
  assert.equal(roomToFill(i).length, 3)
  const one = { ...i, ...filled(i, roomToFill(i)[1]) }
  assert.deepEqual([one.width, one.site!.x], [1100, 1300])
  built(one)
})

test('a shared link carries the whole room and the look', async () => {
  const { project } = preset('column')
  const site: Site = { ...project.intent.site!, measured: true }
  const full = { ...project, intent: { ...project.intent, site }, look: { body: 'oak', front: 'sage', wall: 'sand', floor: 'tiles' } }
  for (const hash of [await shareHash(full), await compactHash(full)]) {
    const back = await readShare(hash)
    assert.deepEqual(back?.intent.site, site)
    assert.deepEqual(back?.look, full.look)
  }
})

test('rails hang at a height people reach, with room under them for what hangs there', () => {
  for (const kind of ['long', 'double', 'mixed'] as const) {
    const { rails, shelves } = fitInside(kind, 98, 2382, 18, 540)
    assert.equal(rails.length, kind === 'double' ? 2 : 1, kind)
    for (const r of rails) {
      assert.ok(r.y <= 2100, kind + ' is in reach')
      assert.ok(r.drop >= (kind === 'long' ? 1450 : 900), kind + ' hangs free: ' + r.drop)
      assert.ok(
        shelves.every(s => s.y <= r.y - r.drop + 0.5 || s.y - 18 > r.y),
        'no shelf among the clothes'
      )
    }
  }
  assert.equal(fitInside('long', 98, 2382, 18, 300).rails.length, 0, 'too shallow for a hanger: shelves instead')
  const wide = { width: 900, depth: 570 }
  assert.deepEqual(usualMix([wide]), ['long'])
  assert.deepEqual(usualMix([wide, wide, wide]), ['double', 'long', 'shelves'])
  assert.deepEqual(usualMix([wide, { width: 330, depth: 570 }, wide]), ['double', 'shelves', 'long'])
})

test('clothes are drawn inside the wardrobe and clear of its shelves', () => {
  for (const p of presetsFor('clothes')) {
    const { design: d } = planFor(clothes, p)
    const items = contents(d, 'clothes')
    assert.ok(items.filter(x => x.kind === 'garment').length > 8, p.id)
    for (const x of items)
      assert.ok(x.box.x >= -0.5 && x.box.x + x.box.w <= d.width + 0.5 && x.box.y >= 0 && x.box.y + x.box.h <= d.height, p.id + ' ' + x.kind)
  }
})

test('shelves bend under their load, heavier loads more, and nothing bends at its supports', () => {
  assert.deepEqual([curve(0), curve(1)], [0, 0])
  assert.ok(Math.abs(curve(0.5) - 1) < 1e-9)
  const books = planFor(needFor('books')!, { width: 1000, height: 1800, doors: 'none' }).design
  const most = (fill: 'empty' | 'normal' | 'packed') => Math.max(...bends(books, fill, { many: 'books', kg: 30 }).map(b => b.sag))
  assert.ok(most('empty') < most('normal') && most('normal') < most('packed'))
  assert.ok(verdicts(books, 'normal', { many: 'books', kg: 30 }).some(v => v.ok))
})

test('a tall shallow case is pulled over sooner than a deep one, and a fixed one stays', () => {
  const tall = balance(solve(examples.find(x => x.id === 'bookcase')!.project.intent).requested, 'empty')!
  const deep = balance(preset('double').design, 'normal', { many: 'clothes', kg: 15 })!
  assert.ok(tall.pull > 0 && tall.pull < deep.pull)
  let lean = { angle: 0, speed: 0 }
  for (let n = 0; n < 240; n++) lean = leanStep(lean, tall, CHILD * 3, 1 / 60)
  assert.ok(lean.angle > 0.05, 'a hard pull tips it')
})

test('doors swing to where they stop, clothes settle and a dropped board lands', () => {
  let leaf: Swing = { angle: 0, speed: 0, limit: 1.2, target: 1.9 }
  for (let n = 0; n < 600 && !swingRests(leaf); n++) {
    leaf = swingStep(leaf, 1 / 60)
    assert.ok(leaf.angle <= 1.2 + 1e-6, 'never through what it meets')
  }
  assert.ok(swingRests(leaf) && Math.abs(leaf.angle - 1.2) < 0.01)
  let coat = { angle: 0.3, speed: 0, length: 900 }
  let frames = 0
  while (!pendulumRests(coat) && frames++ < 3000) coat = pendulumStep(coat, 0, 1 / 60)
  assert.ok(frames > 20 && frames < 1200, 'sways, then hangs still: ' + frames)
  // Behind a closed door it hangs close to the door, and never through it.
  const held = penned({ angle: -0.4, speed: -1, length: 900 }, 12, 30)
  assert.ok(held.angle * 900 >= -12.001 && held.speed > 0)
  let drop = { above: 400, speed: 0, wait: 0 }
  for (let n = 0; n < 400; n++) {
    drop = dropStep(drop, 1 / 60)
    assert.ok(drop.above >= 0, 'never through the floor')
  }
  assert.equal(drop.above, 0)
})
