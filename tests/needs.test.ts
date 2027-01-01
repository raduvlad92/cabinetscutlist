import assert from 'node:assert/strict'
import test from 'node:test'
import { buildPack, glossary, shelfChecks } from '../src/buildpack'
import { wholeWidth } from '../src/app/edit'
import { examples } from '../src/examples'
import { defaultProject, type Project, type Style } from '../src/model'
import { capacity, capacityText, kindFor, needFor, needs, planFor } from '../src/needs'
import { buildCards, fingerprint } from '../src/pack/BuildMode'
import { compactHash, readProject, readShare, shareHash } from '../src/project'
import { solve } from '../src/solver'
import { planPages, renderPage, robots, SITE, sitemap } from '../src/site/pages'

const need = (id: string) => needFor(id)!

test('a plan for a need can be built, measured and loaded at every size', () => {
  const doors: Style[] = ['none', 'hinged', 'sliding']
  let plans = 0
  for (const n of needs)
    for (const style of doors)
      for (let width = 300; width <= 2400; width += 150)
        for (let height = 300; height <= 2400; height += 300) {
          const { design: d, project } = planFor(n, { width, height, doors: style })
          const where = [n.id, style, width, height].join(' ')
          assert.deepEqual(d.issues, [], where)
          assert.ok(
            d.parts.every(p => Number.isInteger(p.a) && Number.isInteger(p.b)),
            'whole millimetres: ' + where
          )
          assert.ok(
            shelfChecks(d, { many: n.stuff, kg: n.load }).checks.every(c => c.ok),
            'shelves carry a full row: ' + where
          )
          assert.ok(d.levels >= 1, where)
          plans++
          assert.equal(project.purpose, n.id)
          // A wardrobe is laid out column by column, round its rails.
          if (n.id === 'clothes') continue
          // One level is the floor of the case; every level above it stands on a shelf with a name.
          assert.equal(project.intent.shelves.length, d.levels / d.bays.length - 1, 'named shelves: ' + where)
        }
  assert.equal(plans, needs.length * 3 * 15 * 8)
})

test('the standard sizes give the plans the start screen promises', () => {
  const books = planFor(need('books'), { width: 800, height: 1800, doors: 'none' })
  assert.equal(books.design.bays.length, 1)
  assert.equal(books.design.levels, 6)
  assert.equal(books.project.intent.depth, 250)
  assert.equal(books.project.name, 'Bookcase')
  assert.equal(capacityText(books.design, need('books')), 'about 160 books')
  const records = planFor(need('records'), { width: 1000, height: 1100, doors: 'none' })
  assert.equal(records.design.bays.length, 2)
  assert.equal(records.design.levels, 6)
  assert.equal(records.project.intent.depth, 330)
  assert.equal(capacityText(records.design, need('records')), 'about 630 records')
  // Doors need room in front of the stored things, so the case is deeper behind them.
  assert.ok(planFor(need('records'), { width: 1000, height: 1100, doors: 'hinged' }).project.intent.depth > 330)
  const shoes = planFor(need('shoes'), { width: 800, height: 1000, doors: 'none' })
  assert.equal(capacity(shoes.design, need('shoes')), shoes.design.levels * 3)
  assert.match(capacityText(shoes.design, need('shoes')), /^\d+ pairs$/)
  // Something else: the levels follow the item that was measured, and nothing is counted.
  const custom = planFor(need('custom'), { width: 900, height: 1500, doors: 'none', item: { height: 400, depth: 350 } })
  assert.ok(custom.design.bays.every(bay => bay.openings.every(o => o.height >= 430)))
  assert.equal(capacityText(custom.design, need('custom')), '')
})

test('what a project is for survives saving and sharing, and nonsense is dropped', async () => {
  const { project } = planFor(need('pantry'), { width: 600, height: 1800, doors: 'none' })
  assert.equal(readProject(JSON.stringify(project)).purpose, 'pantry')
  assert.equal((await readShare('#' + (await shareHash(project))))?.purpose, 'pantry')
  assert.equal(readProject(JSON.stringify({ ...project, purpose: 'anvils' })).purpose, undefined)
  assert.equal(readProject(JSON.stringify({ ...project, purpose: undefined })).purpose, undefined)
})

test('build mode goes from getting ready, through every cut and step, to done', () => {
  const { design } = planFor(need('records'), { width: 1000, height: 1100, doors: 'none' })
  const self = buildCards(design, buildPack(design, 'self'))
  assert.deepEqual(
    self.map(c => c.kind),
    ['ready', 'sheet', 'sheet', 'sheet', ...design.steps.map(() => 'step'), 'finish']
  )
  assert.equal(self[1].title, 'Cut sheet 1 of 3: Plywood back')
  assert.equal(self.find(c => c.kind === 'step')?.title, 'Mark and drill the boards')
  assert.equal(new Set(self.map(c => c.id)).size, self.length)
  // The place in a build is kept for the same boards, however the project file was saved, and for no others.
  const { project } = planFor(need('records'), { width: 1000, height: 1100, doors: 'none' })
  const reopened = solve(readProject(JSON.stringify(project)).intent).requested
  assert.equal(fingerprint(reopened, 'self'), fingerprint(design, 'self'))
  assert.notEqual(fingerprint(design, 'store'), fingerprint(design, 'self'))
  assert.notEqual(fingerprint(solve({ ...project.intent, width: 990 }).requested, 'self'), fingerprint(design, 'self'))
  assert.notEqual(fingerprint(solve({ ...project.intent, doors: 'hinged' }).requested, 'self'), fingerprint(design, 'self'))
  const store = buildCards(design, buildPack(design, 'store'))
  assert.deepEqual(
    store.map(c => c.kind),
    ['ready', 'store', ...design.steps.map(() => 'step'), 'finish']
  )
})

test('every plan page is complete, links home and opens the planner on its need', () => {
  assert.deepEqual(
    planPages.map(p => p.slug),
    ['bookcase-plans', 'record-shelf-plans', 'shoe-rack-plans', 'file-shelf-plans', 'pantry-shelf-plans']
  )
  for (const page of planPages) {
    const html = renderPage(page)
    assert.ok(html.includes('<link rel="canonical" href="' + SITE + '/' + page.slug + '/">'), page.slug)
    assert.ok(html.includes('<h1>' + page.heading + '</h1>'), page.slug)
    assert.ok(html.includes('<a class="brand" href="../#home" aria-label="Boardform home"'), page.slug)
    assert.ok(html.includes('href="../#for=' + page.need.id + '"'), page.slug)
    assert.equal(html.match(/href="\.\.\/#for=\w+&amp;w=\d+&amp;h=\d+"/g)?.length, 3, page.slug)
    assert.equal(html.match(/<title>/g)?.length, 1)
    assert.ok(page.description.length <= 165, page.slug + ' description is ' + page.description.length)
    assert.doesNotMatch(html, /undefined|NaN|\[object/, page.slug)
    // Every other plan page is one link away.
    for (const other of planPages) if (other !== page) assert.ok(html.includes('href="../' + other.slug + '/"'), page.slug + ' → ' + other.slug)
  }
  // The example on the bookcase page is the plan the planner makes for the same size.
  const books = renderPage(planPages[0])
  assert.ok(books.includes('Room for about 160 books'))
  assert.ok(books.includes('<td class="num">5</td><td>Adjustable shelf</td><td class="num">762 × 244</td>'))
  assert.equal(sitemap().match(/<loc>/g)?.length, 6)
  assert.ok(sitemap().includes('<loc>' + SITE + '/record-shelf-plans/</loc>'))
  assert.ok(robots().includes('Sitemap: ' + SITE + '/sitemap.xml'))
})

test('the workshop words are the ones this design uses, and a record shelf is not called a bookcase', () => {
  const { design } = planFor(need('records'), { width: 1000, height: 1100, doors: 'none' })
  const terms = (pack: ReturnType<typeof buildPack>) => pack.words.map(w => w.term)
  const self = terms(buildPack(design, 'self'))
  for (const term of ['Bay', 'Level', 'Divider', 'Applied back', 'Rip', 'Crosscut', 'Kerf', 'Confirmat', 'Shelf pin', 'Restraint angle', 'Sag'])
    assert.ok(self.includes(term), term)
  for (const term of ['Leaf', 'Hinge cup', 'Run']) assert.ok(!self.includes(term), term)
  // With the store cutting there is no sawing to explain.
  const store = terms(buildPack(design, 'store'))
  assert.ok(!store.includes('Rip') && !store.includes('Kerf') && store.includes('Confirmat'))
  const built = (id: string) => solve(examples.find(e => e.id === id)!.project.intent).requested
  const cabinet = built('cabinet')
  assert.ok(terms(buildPack(cabinet, 'self')).includes('Leaf') && terms(buildPack(cabinet, 'self')).includes('Hinge cup'))
  assert.ok(terms(buildPack(built('sliding'), 'self')).includes('Run'))
  const wall = built('wall')
  assert.ok(!terms(buildPack(wall, 'self')).includes('Bay') && !terms(buildPack(wall, 'self')).includes('Confirmat'))
  assert.ok(glossary(wall, 'self', buildPack(wall, 'self').plan).every(w => w.meaning.endsWith('.')))
  assert.equal(design.label, 'Open bookcase')
  assert.equal(kindFor(design.label, need('records')), 'Open shelving')
  assert.equal(kindFor(design.label, need('books')), 'Open bookcase')
  assert.equal(kindFor(design.label), 'Open bookcase')
  assert.equal(kindFor('Cabinet', need('records')), 'Cabinet')
})

test('the short link behind the phone code opens the same project, at about a third of the size', async () => {
  const doors: Style[] = ['none', 'hinged', 'sliding']
  const projects = [
    defaultProject,
    ...examples.map(e => e.project),
    ...needs.flatMap(n => doors.map(style => planFor(n, { ...n.size, doors: style }).project)),
    // A project that drops and renames what the starting project has.
    { ...defaultProject, name: '', room: 'Hall — "north" wall', intent: { ...defaultProject.intent, shelves: [], locks: ['width', 'bays'] as const } }
  ] as Project[]
  for (const project of projects) {
    const short = await compactHash(project)
    assert.match(short, /^p=c[\w-]*$/, project.name)
    assert.deepEqual(await readShare('#' + short), readProject(JSON.stringify(project)), project.name)
    assert.deepEqual(await readShare('#' + (await shareHash(project))), readProject(JSON.stringify(project)), project.name)
  }
  const { project } = planFor(need('records'), { width: 1400, height: 1500, doors: 'none' })
  const [short, full] = [await compactHash(project), await shareHash(project)]
  assert.ok(short.length < full.length / 2, short.length + ' against ' + full.length)
  assert.ok(short.length < 320, 'short enough for an easy code: ' + short.length)
  // Nonsense in a short link is refused like any damaged file, and cannot reach past the project.
  const pack = async (value: unknown) => {
    const stream = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('deflate-raw'))
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
    return '#p=c' + Buffer.from(bytes).toString('base64url')
  }
  await assert.rejects(readShare(await pack({ intent: { width: 'wide' } })))
  await assert.rejects(readShare(await pack({ intent: { '-': ['width'] } })))
  await assert.rejects(readShare('#p=c!!!'))
  const odd = await readShare(await pack(JSON.parse('{"__proto__":{"polluted":true},"name":"Odd"}')))
  assert.equal(odd?.name, 'Odd')
  assert.equal(({} as { polluted?: boolean }).polluted, undefined)
  assert.equal((await readShare(await pack({})))?.name, defaultProject.name)
})

test('a case whose boards come out at fractions is offered a width that makes them whole', () => {
  const start = planFor(need('records'), { width: 1400, height: 1500, doors: 'none' }).project.intent
  const whole = (i: typeof start) => wholeWidth(solve(i).requested)
  // The start screen already settles on whole boards.
  assert.equal(whole(start), null)
  // Typed back to the room's width, three bays no longer divide evenly.
  const offer = whole({ ...start, width: 1400 })
  assert.ok(offer && offer.width < 1400 && offer.width >= 1388, JSON.stringify(offer))
  assert.ok(offer.odd % 1 !== 0)
  const fixed = solve({ ...start, width: offer.width }).requested
  assert.equal(fixed.issues.length, 0)
  assert.ok(fixed.parts.every(p => p.a % 1 === 0 && p.b % 1 === 0))
  assert.equal(whole({ ...start, width: offer.width }), null)
  // A locked width is left alone, and so is a wall shelf.
  assert.equal(whole({ ...start, width: 1400, locks: ['width'] }), null)
  assert.equal(wholeWidth(solve(defaultProject.intent).requested), null)
})
