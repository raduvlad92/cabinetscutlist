import test from 'node:test'
import assert from 'node:assert/strict'
import { addShelf, defaultIntent, defaultProject, frameProject, type Intent } from '../src/model'
import { ceilingFill, columnOptions, solve } from '../src/solver'
import { ceilingAt, ceilingProfile, kneeOf, withAngle, withCeilingHeight, withKnee, withReach } from '../src/ceiling'
import { readProject } from '../src/project'
import { CAMERA, dot, isoScene } from '../src/iso'
import { examples } from '../src/examples'
import { follow, settled, type Placed } from '../src/app/follow'

const bookcase = frameProject(addShelf(addShelf(defaultIntent)), 'none', false)
const roof: Intent['ceiling'] = { slope: 'back', height: 1000, from: 0, angle: 40, gap: 10, beyond: 'rising' }
const part = (d: ReturnType<typeof solve>['requested'], id: string) => d.parts.find(p => p.id === id)!
const tan40 = Math.tan((40 * Math.PI) / 180)

test('a case under a ceiling sloping to the wall follows the slope from the front', () => {
  const d = solve({ ...bookcase, depth: 400, height: 2000, ceiling: roof }).requested
  assert.deepEqual(d.issues, [])
  // 1000 mm at the wall + 400 mm × tan 40° − 10 mm gap = 1325.6, cut down to a whole millimetre.
  assert.equal(d.height, Math.floor(1000 + 400 * tan40 - 10))
  assert.deepEqual(part(d, 'F-L').shape!.profile, [
    [0, 0],
    [400, 0],
    [400, 989.4],
    [0, 1325]
  ])
  const top = part(d, 'F-T')
  assert.equal(top.label, 'Sloped top')
  assert.equal(top.b, 522.2)
  assert.ok(top.cut!.includes('Bevel both ends 40°'))
  // The top shelf at 960 mm stops in front of the rear rail under the slope; the lower two keep the full depth.
  assert.deepEqual(
    d.parts.filter(p => p.role === 'Shelf').map(p => p.b),
    [400, 400, 382]
  )
  assert.ok(d.notes.some(n => n.startsWith('Sloped ceiling: the case is 1325 mm tall at the front and 989.4 mm at the back.')))
  assert.equal(ceilingFill({ ...bookcase, depth: 400, ceiling: roof }), 1325)
})

test('a lower case keeps a level top until the slope reaches it, and the back fits under the wall end', () => {
  const d = solve({ ...bookcase, depth: 400, height: 1200, back: true, ceiling: roof }).requested
  assert.deepEqual(d.issues, [])
  assert.equal(d.height, 1200)
  const level = part(d, 'F-T'),
    sloped = part(d, 'F-TS')
  assert.equal(level.label, 'Level top')
  assert.ok(Math.abs(level.box.d - (394 - (1200 + 10 - 1000) / tan40 + 6)) < 0.01)
  assert.equal(sloped.label, 'Sloped top')
  assert.equal(part(d, 'F-K').box.h, 990)
  assert.equal(part(d, 'F-L').shape!.profile.length, 5)
})

test('sliding fronts keep a level strip for the track; hinged leaves clear the slope at their back face', () => {
  const slide = solve({ ...bookcase, depth: 450, height: 2000, doors: 'sliding', ceiling: roof }).requested
  assert.deepEqual(slide.issues, [])
  assert.equal(part(slide, 'F-T').box.h, 18)
  assert.ok(part(slide, 'F-T').box.d >= 71)
  assert.ok(slide.notes.some(n => n.includes('level for 71 mm for the track')))
  const hinged = solve({ ...bookcase, depth: 450, height: 2000, doors: 'hinged', ceiling: roof }).requested
  const leaf = part(hinged, 'H1-1').box,
    top = part(hinged, 'F-T')
  const underside = (z: number) => top.shape!.profile[3][1] - z * tan40
  assert.ok(leaf.y + leaf.h <= underside(leaf.d) - 2 + 1e-9)
  // Drawn in 3D, the leaves stand in front of the sloped top.
  const order = isoScene(hinged, { fronts: 'closed' }).solids.map(s => s.key)
  assert.ok(order.indexOf('F-T') < order.indexOf('H1-1') && order.indexOf('F-T') < order.indexOf('H1-2'))
})

test('shelves and wall boards that the slope cannot take come with repairs', () => {
  const low = solve({ ...bookcase, depth: 400, height: 2000, ceiling: { ...roof, height: 700 } })
  // What the slope leaves for a shelf is taken down to a whole millimetre.
  assert.match(low.requested.issues[0].reason, /The sloped top leaves only 49 mm of depth/)
  assert.deepEqual(low.options[0].changes, [{ key: 'Bay 1 shelves left out', from: 'none', to: 'S03', unit: '' }])
  const shelves = solve({ ...addShelf(addShelf(defaultIntent)), ceiling: { ...roof, height: 1700 } })
  assert.match(shelves.requested.issues[0].reason, /meets the wall at 1700 mm/)
  assert.ok(shelves.options[0].changes.some(c => c.key === 'S03 mounting height' && c.to === 1690))
  // A ceiling that clears the furniture changes nothing but adds a note.
  const clear = solve({ ...bookcase, ceiling: { ...roof, height: 2400 } }).requested
  assert.equal(clear.height, bookcase.height)
  assert.ok(clear.notes.some(n => n.startsWith('The ceiling clears this case')))
})

test('single leaves mirror about the middle and paired leaves on one divider stop where they meet', () => {
  const two = solve({ ...bookcase, doors: 'hinged', width: 1000 }).requested
  assert.deepEqual(
    two.doors.map(d => [d.id, d.hand]),
    [
      ['H1-1', 'left'],
      ['H2-1', 'right']
    ]
  )
  const fixed = solve({ ...bookcase, doors: 'hinged', width: 1000, handing: 'left' }).requested
  assert.deepEqual(
    fixed.doors.map(d => d.hand),
    ['left', 'left']
  )
  const pairs = solve({ ...bookcase, doors: 'hinged', width: 1200 }).requested
  const inner = pairs.doors.filter(d => d.limit)
  assert.deepEqual(
    inner.map(d => [d.id, d.limit!.with]),
    [
      ['H1-2', 'H2-1'],
      ['H2-1', 'H1-2']
    ]
  )
  // Pivots 22 mm apart: at 90° the leaves face each other and their 36 mm pulls touch first.
  assert.ok(inner[0].limit!.angle > 80 && inner[0].limit!.angle < 90)
  assert.ok(pairs.notes.some(n => n.startsWith('H1-2 and H2-1 hinge on both faces of D1')))
  const open = isoScene(pairs, { fronts: 'open' }).solids
  const span = (id: string) => open.find(s => s.key === id)!
  assert.ok(span('H1-2').hi[0] <= span('H2-1').lo[0] + 1, 'open inner leaves do not overlap')
  for (const s of open) for (const f of s.faces) if (f.n) assert.ok(dot(f.n, CAMERA) > 0)
})

test('wide cases offer columns, solved in full, with a suggestion', () => {
  const pairs = { ...bookcase, doors: 'hinged' as const, width: 1200 }
  const offer = columnOptions(pairs, solve(pairs).requested)!
  assert.match(offer.reason, /Paired leaves meet on a shared divider/)
  assert.deepEqual(
    offer.options.map(o => [o.bays, o.width, o.leaves, o.perColumn, o.current, o.suggested]),
    [
      [2, 573, 4, 2, true, false],
      [3, 376, 3, 1, false, true]
    ]
  )
  const open = { ...bookcase, width: 800 }
  const split = columnOptions(open, solve(open).requested)!
  assert.deepEqual(
    split.options.map(o => [o.bays, o.width, o.suggested]),
    [
      [1, 764, false],
      [2, 373, true]
    ]
  )
  // Too narrow to split into two columns of at least 350 mm: nothing to offer.
  assert.equal(columnOptions({ ...bookcase, width: 700 }, solve({ ...bookcase, width: 700 }).requested), null)
  // Every offered option solves without issues.
  for (const o of offer.options) assert.deepEqual(solve({ ...pairs, bays: o.bays, bayMode: 'set' }).requested.issues, [])
})

test('saved files from before the ceiling read as a flat ceiling and keep their handing', () => {
  const { ceiling, ...older } = defaultProject.intent
  const project = readProject(JSON.stringify({ ...defaultProject, intent: { ...older, handing: 'left' } }))
  assert.deepEqual(project.intent.ceiling, defaultIntent.ceiling)
  assert.equal(project.intent.handing, 'left')
  assert.equal(ceiling.slope, 'none')
  const round = readProject(JSON.stringify({ ...defaultProject, intent: { ...defaultProject.intent, ceiling: roof } }))
  assert.deepEqual(round.intent.ceiling, roof)
  // A slope saved before it could end in a level ceiling keeps rising, as it was drawn then.
  const { beyond, ...early } = roof
  assert.equal(beyond, 'rising')
  assert.equal(readProject(JSON.stringify({ ...defaultProject, intent: { ...defaultProject.intent, ceiling: early } })).intent.ceiling.beyond, 'rising')
})

test('a level ceiling that starts to slope behind the front takes only the back corner off the case', () => {
  const level: Intent['ceiling'] = { slope: 'back', height: 2010, from: 300, angle: 45, gap: 10, beyond: 'level' }
  const tall = { ...bookcase, depth: 600, height: 2000, ceiling: level }
  const d = solve(tall).requested
  assert.deepEqual(d.issues, [])
  assert.equal(d.height, 2000)
  // Level for the front 300 mm, then down at 45° to 1700 mm at the wall.
  assert.deepEqual(part(d, 'F-L').shape!.profile, [
    [0, 0],
    [600, 0],
    [600, 1700],
    [300, 2000],
    [0, 2000]
  ])
  assert.deepEqual([part(d, 'F-T').label, part(d, 'F-TS').label], ['Level top', 'Sloped top'])
  // Asking for more height stops 10 mm under the level ceiling instead of following the slope upward.
  assert.equal(solve({ ...tall, height: 2600 }).requested.height, 2000)
  assert.equal(ceilingFill(tall), 2000)
  assert.equal(ceilingFill({ ...tall, ceiling: { ...level, beyond: 'rising' } }), 2300)
  // Level over the whole case, it is a plain height limit with a square top.
  const under = solve({ ...tall, height: 2600, ceiling: { ...level, from: 0 } }).requested
  assert.equal(under.height, 2000)
  assert.equal(part(under, 'F-L').shape, undefined)
  assert.ok(under.notes.some(n => n.startsWith('The level ceiling limits this case to 2000 mm')))
  // The room in section, from the wall outward: knee, bend, level.
  assert.deepEqual(ceilingProfile(level, 900, 2320), [
    [0, 1710],
    [300, 2010],
    [900, 2010]
  ])
  assert.deepEqual(ceilingProfile({ ...level, beyond: 'rising' }, 900, 2320), [
    [0, 1710],
    [610, 2320]
  ])
  // In 3D the slope is a surface behind the case; the level part, seen from above, is drawn see-through.
  const room = isoScene(d, { fronts: 'closed' }).room!
  assert.deepEqual(
    room.ceilings.map(strip => [strip.sloped, strip.above]),
    [
      [true, false],
      [false, true]
    ]
  )
  assert.equal(room.text, 'ceiling 45°')
  assert.equal(isoScene(solve(bookcase).requested, { fronts: 'closed' }).room, undefined)
})

test('a slope measured from the floor up: a straight wall, then the angle, then a flat ceiling', () => {
  // A 200 mm straight wall, then 45° up to a flat ceiling at 2400 mm: the slope ends 2200 mm out.
  const attic = withKnee({ ...roof, beyond: 'level', height: 2400, angle: 45 }, 200)
  assert.ok(Math.abs(attic.from - 2200) < 1e-9)
  assert.equal(Math.round(kneeOf(attic)), 200)
  assert.equal(Math.round(ceilingAt(attic, 400)), 600)
  assert.equal(ceilingAt(attic, 3000), 2400)
  // A new angle keeps the straight wall; so does a new flat ceiling height.
  const steeper = withAngle(attic, 60)
  assert.ok(Math.abs(kneeOf(steeper) - 200) < 1e-9)
  assert.ok(Math.abs(steeper.from - 2200 / Math.tan(Math.PI / 3)) < 0.001)
  const taller = withCeilingHeight(attic, 2600)
  assert.ok(Math.abs(taller.from - 2400) < 1e-9)
  assert.equal(Math.round(kneeOf(taller)), 200)
  // Where the slope ends, measured instead of the angle: the angle follows to a tenth of a degree.
  const measured = withReach(attic, 1100)
  assert.equal(measured.angle, 63.4)
  assert.ok(Math.abs(kneeOf(measured) - 200) < 1e-9)
  // An angle out of range while typing keeps the wall where it was.
  assert.equal(Math.round(kneeOf(withAngle(withAngle(attic, 80), 30))), 200)
  // A slope all the way up: the straight wall is the height at the wall, even straight from the floor.
  const rising = withKnee(roof, 0)
  assert.deepEqual([rising.height, rising.from], [0, 0])
  // A case against a 200 mm wall rises with the slope to its front.
  assert.equal(solve({ ...bookcase, depth: 400, height: 2000, ceiling: withKnee(roof, 200) }).requested.height, Math.floor(200 + 400 * tan40 - 10))
  // At a steep angle a plain box under it still gets every millimetre: 200 mm at the wall less the 10 mm gap.
  assert.equal(solve({ ...bookcase, depth: 400, height: 2000, ceiling: { ...steeper, top: 'flat', shelf: 400 } }).requested.height, 190)
})

test('a flat top is an open shelf at the front, and behind it the case still fills the space under the slope', () => {
  // A 200 mm straight wall at 45°, 600 mm deep: the ceiling is 800 mm up at the front.
  const attic = { ...withKnee({ ...roof, angle: 45 }, 200), top: 'flat' as const }
  const case600 = { ...bookcase, width: 2000, depth: 600, height: 2000, back: true, shelves: [] }
  const d = solve({ ...case600, ceiling: attic }).requested
  assert.deepEqual(d.issues, [])
  // The front 250 mm is level, 10 mm under the slope where it meets it, far above the 190 mm the wall leaves.
  assert.equal(d.height, 540)
  assert.deepEqual([part(d, 'F-T').label, part(d, 'F-TS').label], ['Level top', 'Sloped top'])
  assert.equal(part(d, 'F-T').box.d, 250)
  assert.deepEqual(part(d, 'F-L').shape!.profile, [
    [0, 0],
    [594, 0],
    [594, 196],
    [250, 540],
    [0, 540]
  ])
  assert.equal(part(d, 'F-K').box.h, 190)
  assert.ok(d.notes.some(n => n.includes('The level part is an open shelf with 260 mm up to the ceiling at the front.')))
  assert.equal(ceilingFill({ ...case600, ceiling: attic }), 540)
  // Another depth for the shelf puts it higher or lower; a lower case has a deeper one.
  assert.equal(solve({ ...case600, ceiling: { ...attic, shelf: 150 } }).requested.height, 640)
  assert.equal(solve({ ...case600, ceiling: { ...attic, shelf: 400 } }).requested.height, 390)
  assert.equal(part(solve({ ...case600, height: 450, ceiling: attic }).requested, 'F-T').box.d, 340)
  // Sliding doors keep their track under the same level top.
  const slide = solve({ ...case600, doors: 'sliding', ceiling: attic }).requested
  assert.deepEqual(slide.issues, [])
  assert.equal(part(slide, 'F-T').box.d, 250)
  // Where the ceiling is level over the front, the shelf still gets room to put something on it.
  const level = { ...withKnee({ ...attic, beyond: 'level', height: 2400 }, 2000) }
  assert.equal(solve({ ...case600, height: 2400, ceiling: level }).requested.height, 2190)
})

test('a shelf on top as deep as the case makes a plain box under the slope', () => {
  const flat = { ...roof, top: 'flat' as const, shelf: 400 }
  const d = solve({ ...bookcase, depth: 400, height: 2000, back: true, ceiling: flat }).requested
  assert.deepEqual(d.issues, [])
  // 1000 mm at the wall less the 10 mm gap: the back included, with nothing cut at an angle.
  assert.equal(d.height, 990)
  assert.equal(part(d, 'F-L').shape, undefined)
  assert.equal(part(d, 'F-T').label, 'Top')
  assert.equal(part(d, 'F-K').box.h, 990)
  assert.ok(!d.parts.some(p => p.cut?.includes('Bevel')))
  assert.ok(d.notes.some(n => n.startsWith('Flat top under the sloped ceiling: the case stops at 990 mm') && n.includes('open shelf with 345 mm')))
  // A lower case than that is left as it is; a wall too low for any case says to follow the slope.
  assert.equal(solve({ ...bookcase, depth: 400, height: 800, ceiling: flat }).requested.height, 800)
  const low = solve({ ...bookcase, depth: 400, height: 2000, ceiling: withKnee(flat, 100) }).requested
  assert.match(low.issues[0].reason, /meets the wall, 100 mm up: too low for a case\. Make the shelf on top less deep, or let the top follow the slope\./)
  // A shelf above a flat top the ceiling holds down is left out: a taller case would not fit.
  const held = solve({ ...bookcase, depth: 400, height: 2000, ceiling: withKnee(flat, 700) })
  assert.match(held.requested.issues[0].reason, /The ceiling keeps the case at 690 mm, which leaves no room for this shelf\./)
  assert.deepEqual(held.options[0].changes, [{ key: 'Bay 1 shelves left out', from: 'none', to: 'S03', unit: '' }])
  // A saved file from before the choice existed follows the slope.
  const saved = JSON.parse(JSON.stringify(defaultProject))
  saved.intent.ceiling = { slope: 'back', height: 1000, from: 0, angle: 40, gap: 10, beyond: 'rising' }
  assert.equal(readProject(JSON.stringify(saved)).intent.ceiling.top, undefined)
  saved.intent.ceiling = { ...saved.intent.ceiling, top: 'flat', shelf: 300 }
  assert.equal(readProject(JSON.stringify(saved)).intent.ceiling.shelf, 300)
})

/** Changes made one after another in the editor, as it applies them. */
function editor(start: Intent) {
  let intent = start
  let placed: Placed | undefined
  return {
    change(patch: Partial<Intent>) {
      const next = follow(intent, { ...intent, ...patch }, placed)
      intent = next.intent
      placed = next.placed
      return intent
    },
    /** Top faces of the shelves in the first bay, once everything is inside the case. */
    shelves() {
      const d = solve(intent).requested
      assert.deepEqual(d.issues, [])
      const shelves = d.parts.filter(p => p.role === 'Shelf' && p.bay === 0)
      for (const s of shelves) assert.ok(s.box.y + s.box.h < d.height - 18 && s.box.d >= 100, 'inside the case')
      return shelves.map(s => s.box.y + s.box.h)
    }
  }
}
const loft = examples.find(e => e.id === 'loft')!.project.intent

test('under a lower slope the attic example goes on filling the space, with its shelves inside', () => {
  const e = editor(loft)
  const before = e.shelves()
  e.change({ width: 2000 })
  // It filled the space 400 mm deep, so it fills it 600 mm deep.
  assert.equal(e.change({ depth: 600 }).height, 1590)
  // Typed a figure at a time: what is there on the way leaves no trace.
  for (const wall of [2, 20, 200]) e.change({ ceiling: withKnee(loft.ceiling, wall) })
  assert.equal(solve(e.change({})).requested.height, 790)
  assert.equal(e.shelves().length, 2)
  const sloped = e.change({}).ceiling
  assert.equal(e.change({ ceiling: { ...sloped, top: 'flat' } }).height, 540)
  assert.equal(e.shelves().length, 1)
  assert.equal(e.change({ ceiling: sloped }).height, 790)
  assert.equal(e.shelves().length, 2)
  // Back under the first ceiling the shelves are where they were put.
  assert.equal(e.change({ ceiling: loft.ceiling }).height, 1590)
  assert.deepEqual(e.shelves(), before)
})

test('shelves follow a case made lower, and stay where a person puts them', () => {
  const e = editor(examples.find(x => x.id === 'bookcase')!.project.intent)
  const before = e.shelves()
  e.change({ height: 900 })
  assert.equal(e.shelves().length, 2)
  e.change({ height: 1800 })
  assert.deepEqual(e.shelves(), before)
  // One that still fits is left alone.
  e.change({ height: 1700 })
  assert.deepEqual(e.shelves(), before)
  // Put outside the case by hand it is reported, not moved.
  const shelves = e.change({}).shelves.map((s, n) => (n ? s : { ...s, y: 1900 }))
  assert.deepEqual(e.change({ shelves }).shelves, shelves)
  // A locked shelf count is not changed, and a case that did not fill the space is not made taller.
  const locked = editor({ ...loft, locks: ['levels'] })
  assert.equal(locked.change({ ceiling: withKnee(loft.ceiling, 200) }).shelves, loft.shelves)
  assert.equal(editor({ ...loft, height: 900 }).change({ depth: 600 }).height, 900)
})

test('a project saved with a flat top at the height of the wall opens with the space filled', () => {
  const saved = { ...loft, width: 2000, depth: 600, ceiling: { ...withKnee(loft.ceiling, 200), top: 'flat' as const } }
  for (const height of [1390, 190]) {
    const d = solve(settled({ ...saved, height })).requested
    assert.deepEqual(d.issues, [])
    assert.equal(d.height, 540)
    assert.equal(d.parts.filter(p => p.role === 'Shelf' && p.bay === 0).length, 1)
  }
  assert.equal(settled(loft), loft)
})

test('a window moved into the slope becomes a roof window there, a second one goes beside it, and both keep their depth in the roof', async () => {
  const { added, edited } = await import('../src/app/roomEdit')
  const { reveal, siteOf } = await import('../src/room')
  const { shareHash, readShare } = await import('../src/project')
  let i: Intent = { ...bookcase, depth: 400, height: 2000, ceiling: roof }
  const ids: string[] = []
  for (let n = 0; n < 2; n++) {
    const { patch, id } = added(i, 'window')
    i = { ...i, ...patch }
    i = { ...i, ...edited(i, id, { on: 'slope' }) }
    ids.push(id)
  }
  const [a, b] = ids.map(id => siteOf(i).things.find(t => t.id === id)!)
  assert.equal(a.on, 'slope')
  assert.equal(a.width, 780)
  // Up the slope from where it starts, and no higher than the room.
  assert.ok(a.y! >= 1000 && a.y! + a.height * Math.sin((40 * Math.PI) / 180) <= siteOf(i).height)
  assert.ok(b.at >= a.at + a.width, 'the second roof window sits beside the first, not on it')
  // Deeper in a roof than a wall by default, the frame set toward the outside; both can be changed and are kept.
  assert.equal(reveal(a).wall, 280)
  i = { ...i, ...edited(i, a.id, { wall: 320, set: 90 }) }
  const shared = await readShare(await shareHash({ ...defaultProject, intent: i }))
  const back = shared!.intent.site!.things.find(t => t.id === a.id)!
  assert.deepEqual(reveal(back), { wall: 320, set: 90 })
  const met = solve(i).requested.setting!.met.find(m => m.thing.id === a.id)!
  assert.ok(met.box.h > 0 && met.box.d > 0, 'it has a place in the slope')
})
