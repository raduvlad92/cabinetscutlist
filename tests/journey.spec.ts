import { expect, type Page, test } from '@playwright/test'

/**
 * The first-time builder's way through Boardform: say what it will hold, get a plan, build it one step
 * at a time, and get home from anywhere by the logo. The smoke test at the end presses every button on
 * the start screen.
 */
const app = (page: Page) => page.locator('.app')
const start = (page: Page) => page.locator('.welcome')
/** The start screen folded into a bar over the editor. */
const bar = (page: Page) => page.getByRole('button', { name: /^Start something new/ })
const hide = (page: Page) => start(page).getByRole('button', { name: 'Hide the start screen' })
const logo = (page: Page) => page.locator('.topbar').getByRole('link', { name: 'Boardform home' })
const create = (page: Page) => start(page).getByRole('button', { name: /Create this plan/ })
const result = (page: Page) => start(page).locator('.sizer-result strong')
/** The second step: the cut list, the shopping and the build. */
const cutList = (page: Page) =>
  page
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('button', { name: /Cut list/ })
    .click()
/** Script errors and anything the page asked for that did not arrive. */
const faults = (page: Page) => {
  const found: string[] = []
  page.on('pageerror', error => found.push(error.message))
  page.on('response', response => {
    if (response.status() >= 400) found.push(response.status() + ' ' + response.url())
  })
  return found
}
const fitsWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test('say what it will hold: a record shelf sized to the room, with the records counted', async ({ page }) => {
  const errors = faults(page)
  await page.goto('/')
  await expect(start(page).getByRole('heading', { name: 'What will it hold?' })).toBeVisible()
  await start(page)
    .getByRole('button', { name: /^Vinyl records/ })
    .click()
  await expect(result(page)).toHaveText('3 levels in each of 2 bays, room for about 630 records')
  await start(page).getByLabel('Width you have').fill('1400')
  await expect(result(page)).toHaveText('3 levels in each of 3 bays, room for about 880 records')
  // Three equal bays in whole millimetres: the case is made 2 mm narrower than the room, and says so.
  await expect(start(page).locator('.sizer-note')).toHaveText('2 mm narrower than your space, so every board measures a whole millimetre.')
  expect(await fitsWidth(page)).toBe(true)
  await create(page).click()
  // The start screen folds into a bar; one click opens it again.
  await expect(start(page)).toBeHidden()
  await expect(bar(page)).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByLabel('Project name')).toHaveValue('Record shelf')
  await expect(page.getByRole('status').filter({ hasText: /“Record shelf” is ready: .* 2 mm narrower than your space/ })).toBeVisible()
  // First the finished piece in its room, with nothing about boards; then the workshop.
  await expect(app(page).locator('.design-panel')).toContainText('Room for about 880 records')
  await expect(app(page).locator('.overview')).toHaveCount(0)
  await app(page).getByRole('button', { name: 'Next: cut list' }).click()
  await expect(app(page).locator('.overview')).toContainText('≈ 880 records')
  await expect(app(page).locator('.overview')).toContainText('3 levels')
  await expect(app(page).locator('.overview')).toContainText('In each of 3 bays')
  await expect(app(page).locator('.overview')).toContainText('No doors')
  // A record shelf is not called a bookcase.
  await expect(page.locator('.topbar')).toContainText('Open shelving')
  await expect(page.locator('.topbar')).not.toContainText('bookcase')
  await expect(app(page).getByRole('complementary', { name: 'Project controls' }).getByRole('textbox', { name: 'Overall width' })).toHaveValue('1398')
  // The pack knows what the shelves are for.
  await app(page).getByRole('button', { name: 'Open build pack', exact: true }).click()
  const pack = page.getByRole('dialog')
  await expect(pack.getByRole('heading', { name: 'Record shelf', exact: true })).toBeVisible()
  await expect(pack.getByText(/Room for about 880 records/)).toBeVisible()
  await expect(pack.getByText(/a full row of records/i).first()).toBeVisible()
  await expect(pack.locator('.pack-eyebrow')).toHaveText('Open shelving · build pack')
  // The workshop's words are explained for someone who has never heard them.
  await expect(pack.getByRole('heading', { name: 'Workshop words' })).toBeVisible()
  await expect(pack.locator('.pack-words dt', { hasText: 'Confirmat' })).toBeVisible()
  await expect(pack.locator('.pack-words dt', { hasText: 'Crosscut' })).toBeVisible()
  await expect(pack.locator('.pack-words dt', { hasText: 'Leaf' })).toHaveCount(0)
  await pack.getByRole('button', { name: 'Back to the design' }).click()
  // The new plan is one step back from what was there before.
  await app(page).getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByLabel('Project name')).not.toHaveValue('Record shelf')
  expect(errors).toEqual([])
})

test('ready-made designs: pick one, see it full, and come back to the start screen as it was left', async ({ page }) => {
  const errors = faults(page)
  await page.goto('/')
  await start(page)
    .getByRole('button', { name: /^Shoes/ })
    .click()
  // The first design is the one the sizes start from.
  const designs = start(page).getByRole('group', { name: /Pick a ready-made design/ })
  await expect(designs.getByRole('button', { name: /^Shoe rack/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(designs.getByRole('button')).toHaveCount(4)
  const cupboard = designs.getByRole('button', { name: /^Shoe cupboard/ })
  await cupboard.click()
  await expect(cupboard).toHaveAttribute('aria-pressed', 'true')
  await expect(start(page).getByLabel('Width you have')).toHaveValue('800')
  await expect(start(page).getByLabel('Height you have')).toHaveValue('1000')
  await expect(start(page).getByRole('button', { name: 'Hinged doors', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(start(page).getByRole('img', { name: /The finished shoe rack, drawn full/ })).toBeVisible()
  await expect(result(page)).toHaveText('5 levels, room for 15 pairs')
  expect(await fitsWidth(page)).toBe(true)
  await create(page).click()
  await expect(start(page)).toBeHidden()
  // The plan is named after the design, and its doors start open to show the shoes in the 3D view.
  await expect(page.getByLabel('Project name')).toHaveValue('Shoe cupboard')
  const close = app(page).getByRole('button', { name: 'Close doors' })
  await expect(close).toBeVisible()
  // The button says what a click does.
  await app(page).getByRole('button', { name: 'Hide shoes' }).click()
  await expect(app(page).getByRole('button', { name: 'Show shoes' })).toBeVisible()
  // Behind closed doors the shoes would not show: showing them opens the doors again.
  await close.click()
  await expect(app(page).getByRole('button', { name: 'Open doors' })).toBeVisible()
  await app(page).getByRole('button', { name: 'Show shoes' }).click()
  await expect(app(page).getByRole('button', { name: 'Hide shoes' })).toBeVisible()
  await expect(close).toBeVisible()
  // Opened again, the start screen is as it was left, ready to change one's mind.
  await bar(page).click()
  await expect(start(page)).toBeVisible()
  await expect(start(page).getByRole('heading', { name: /Design it here/ })).toBeFocused()
  await expect(start(page).getByRole('button', { name: /^Shoes/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(cupboard).toHaveAttribute('aria-pressed', 'true')
  await start(page)
    .getByRole('button', { name: /^Vinyl records/ })
    .click()
  await designs.getByRole('button', { name: /^Record cube/ }).click()
  await expect(result(page)).toHaveText('2 levels in each of 2 bays, room for about 310 records')
  // A reload keeps the bar folded: a returning visitor goes straight to the editor.
  await page.reload()
  await expect(start(page)).toBeHidden()
  await expect(bar(page)).toBeVisible()
  expect(errors).toEqual([])
})

test('build mode: one step at a time, the place is kept, and the logo leads home from every screen', async ({ page }) => {
  const errors = faults(page)
  // The address a plan page links to opens the start screen on that need.
  await page.goto('/#for=books')
  await expect(start(page).getByRole('button', { name: /^Books/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(result(page)).toHaveText('6 levels, room for about 160 books')
  expect(new URL(page.url()).hash).toBe('')
  await create(page).click()
  await cutList(page)
  await app(page).getByRole('button', { name: 'Start building', exact: true }).click()
  const build = page.getByRole('dialog')
  await expect(build.getByRole('heading', { name: 'Before you start' })).toBeVisible()
  await expect(build.locator('.build-count')).toHaveText('0 of 9 done')
  await expect(build.getByRole('link', { name: 'Boardform home' })).toBeVisible()
  await build.getByRole('button', { name: 'Done, next' }).click()
  await expect(build.getByRole('heading', { name: 'Cut sheet 1 of 3: Plywood back' })).toBeVisible()
  await build.getByRole('button', { name: 'Done, next' }).click()
  await expect(build.locator('.build-count')).toHaveText('2 of 9 done')
  await expect(build.getByRole('progressbar', { name: 'Build progress' })).toHaveAttribute('aria-valuenow', '2')
  // Any step is one tap away in the list.
  await build
    .getByRole('navigation', { name: 'All steps' })
    .getByRole('button', { name: /Assemble the case/ })
    .click()
  await expect(build.getByRole('heading', { name: 'Assemble the case' })).toBeVisible()
  expect(await build.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  const wake = build.getByRole('button', { name: /Keep screen on|Screen stays on/ })
  if (await wake.count()) await wake.click()
  // A reload in the middle of the build (a phone waking its tab) comes back in build mode, with the
  // ticks kept, on the first step not yet done.
  await page.reload()
  await expect(build.locator('.build-count')).toHaveText('2 of 9 done')
  await expect(build.getByRole('heading', { name: 'Cut sheet 2 of 3: Birch plywood' })).toBeVisible()
  // Home from build mode.
  await build.getByRole('link', { name: 'Boardform home' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(start(page).getByRole('heading', { name: 'What will it hold?' })).toBeVisible()
  await hide(page).click()
  // Leaving build mode is remembered too: the next reload opens the editor.
  await page.reload()
  await expect(app(page).getByRole('button', { name: 'Start building', exact: true })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // Home from the build pack.
  await app(page).getByRole('button', { name: 'Open build pack', exact: true }).click()
  await page.getByRole('dialog').getByRole('link', { name: 'Boardform home' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(start(page)).toBeVisible()
  await hide(page).click()
  await expect(start(page)).toBeHidden()
  await expect(bar(page)).toBeFocused()
  // Home from the editor, and the project is still there behind the start screen.
  await expect(logo(page)).toBeVisible()
  await logo(page).click()
  await expect(start(page)).toBeVisible()
  await expect(page.getByLabel('Project name')).toHaveValue('Bookcase')
  expect(errors).toEqual([])
})

test('a plan passed to a phone opens there in build mode, still knowing what it holds', async ({ page, context, browser, isMobile }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await start(page)
    .getByRole('button', { name: /^Shoes/ })
    .click()
  await expect(result(page)).toHaveText('5 levels, room for 15 pairs')
  await create(page).click()
  await cutList(page)
  await app(page).getByRole('button', { name: 'Start building', exact: true }).click()
  const build = page.getByRole('dialog')
  // A wide screen offers a code for the phone; a phone has no use for one.
  const code = build.getByRole('img', { name: 'QR code that opens this plan on a phone' })
  if (isMobile) await expect(build.locator('.phone-link')).toBeHidden()
  else await expect(code).toBeVisible()
  await build
    .getByRole('navigation', { name: 'All steps' })
    .getByRole('button', { name: /It is built/ })
    .click()
  await build.getByRole('button', { name: 'Copy a link to this plan' }).click()
  await expect(build.getByText('Link copied', { exact: true })).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  expect(link).toMatch(/#p=z[\w-]+$/)
  // The code carries the same link with "&build" on the end.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const bench = await phone.newPage()
  await bench.goto(link + '&build')
  const opened = bench.getByRole('dialog')
  await expect(opened.getByRole('heading', { name: 'Before you start' })).toBeVisible()
  await expect(opened.locator('.build-eyebrow')).toContainText('Shoe rack')
  expect(new URL(bench.url()).hash).toBe('')
  await opened.getByRole('button', { name: 'Back to the design' }).click()
  await cutList(bench)
  await expect(bench.locator('.app .overview')).toContainText('15 pairs')
  await phone.close()
})

test('smoke: every button on the start screen answers, and the logo always leads back to it', async ({ page }) => {
  const errors = faults(page)
  await page.goto('/')
  await expect(logo(page)).toBeVisible()
  // Each thing to store opens its sizes with a plan ready to create.
  for (const [name, counted] of [
    ['Clothes', 'hangers'],
    ['Books', 'books'],
    ['Vinyl records', 'records'],
    ['Shoes', 'pairs'],
    ['Files and folders', 'files'],
    ['Jars and tins', 'jars']
  ]) {
    const need = start(page).getByRole('button', { name: new RegExp('^' + name) })
    await need.click()
    await expect(need).toHaveAttribute('aria-pressed', 'true')
    await expect(result(page)).toContainText(counted)
    await expect(create(page)).toBeEnabled()
  }
  // Something else asks for the size of the item itself.
  await start(page)
    .getByRole('button', { name: /^Something else/ })
    .click()
  await start(page).getByLabel('Tallest item').fill('400')
  await start(page).getByLabel('Deepest item').fill('350')
  await expect(result(page)).toContainText('level')
  // An item taller than the room gives a plan that does not fit, and the start screen says so loudly.
  await start(page).getByLabel('Height you have').fill('300')
  await expect(start(page).getByRole('alert')).toContainText('Larger than the space you gave: 800 × 466 mm')
  await start(page).getByLabel('Height you have').fill('1200')
  await expect(start(page).getByRole('alert')).toHaveCount(0)
  for (const fronts of ['Hinged doors', 'Sliding doors', 'Open shelves']) {
    const choice = start(page).getByRole('button', { name: fronts, exact: true })
    await choice.click()
    await expect(choice).toHaveAttribute('aria-pressed', 'true')
    await expect(create(page)).toBeEnabled()
  }
  // A size nobody could build is refused, with the sizes that work.
  await start(page).getByLabel('Width you have').fill('90')
  await expect(create(page)).toBeDisabled()
  await expect(start(page).getByText('300 to 2400 mm')).toBeVisible()
  // The plan for the last good size is not left on show beside a size that cannot be built.
  await expect(start(page).getByText('Give sizes within the limits and the plan appears here.')).toBeVisible()
  await expect(result(page)).toHaveCount(0)
  await start(page).getByLabel('Width you have').fill('900')
  await expect(create(page)).toBeEnabled()
  expect(await fitsWidth(page)).toBe(true)
  // Each example opens as a project, and the logo brings the start screen back.
  for (const [title, name] of [
    ['Wall shelf', 'Wall shelf'],
    ['Bookcase', 'Bookcase'],
    ['Cabinet', 'Cabinet'],
    ['Sliding doors', 'Sliding-door sideboard'],
    ['Under a slope', 'Attic bookcase'],
    ['Fitted wardrobe', 'Fitted wardrobe']
  ]) {
    await start(page)
      .getByRole('group', { name: 'Or start from an example' })
      .getByRole('button', { name: new RegExp('^' + title) })
      .click()
    await expect(start(page)).toBeHidden()
    await expect(page.getByLabel('Project name')).toHaveValue(name)
    // The folded bar and the logo both open it again.
    if (name === 'Cabinet') await bar(page).click()
    else await logo(page).click()
    await expect(start(page)).toBeVisible()
  }
  await hide(page).click()
  await expect(start(page)).toBeHidden()
  // Every tab of the design step opens, then the workshop.
  for (const tab of ['Size', 'Room', 'Inside', 'Look', 'Strength']) {
    const button = app(page).getByRole('group', { name: 'What to change' }).getByRole('button', { name: tab, exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
  }
  await cutList(page)
  // The drawing views and the export menu answer too.
  const views = app(page).getByRole('group', { name: 'Drawing view' })
  for (const view of ['Front', 'Side', 'Plan', '3D']) {
    await views.getByRole('button', { name: view, exact: true }).click()
    await expect(views.getByRole('button', { name: view, exact: true })).toHaveAttribute('aria-pressed', 'true')
  }
  const exporter = app(page).getByRole('button', { name: 'Export', exact: true })
  await exporter.click()
  await expect(exporter).toHaveAttribute('aria-expanded', 'true')
  await expect(app(page).getByRole('button', { name: 'Save project file', exact: true })).toBeVisible()
  await exporter.click()
  await expect(exporter).toHaveAttribute('aria-expanded', 'false')
  // The plan pages are one link away at the foot of the page.
  for (const plans of ['Bookcase plans', 'Record shelf plans', 'Shoe rack plans', 'File shelf plans', 'Pantry shelf plans'])
    await expect(page.locator('.app-footer').getByRole('link', { name: plans, exact: true })).toHaveAttribute('href', /-plans\/$/)
  expect(await fitsWidth(page)).toBe(true)
  expect(errors).toEqual([])
})

test('a wardrobe is fitted to the room: walls, a radiator left clear or covered, an outlet inside', async ({ page }) => {
  const errors = faults(page)
  await page.goto('/')
  await start(page)
    .getByRole('button', { name: /^Clothes/ })
    .click()
  await expect(result(page)).toContainText('hangers')
  await create(page).click()
  const panel = app(page).getByRole('complementary', { name: 'Design options' })
  await panel.getByRole('button', { name: 'Room', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Both sides' })).toHaveAttribute('aria-pressed', 'true')
  await panel.getByLabel('Length of the wall', { exact: true }).fill('3000')
  // The wardrobe fills the wall, so it grows with it.
  await panel.getByRole('button', { name: 'Size', exact: true }).click()
  await expect(panel.getByRole('textbox', { name: 'Width', exact: true })).toHaveValue('3000')
  await panel.getByRole('button', { name: 'Room', exact: true }).click()
  await panel.getByRole('button', { name: 'Add a radiator' }).click()
  const radiator = panel.getByRole('region', { name: 'Radiator' })
  await expect(radiator.getByRole('button', { name: 'Leave it clear' })).toHaveAttribute('aria-pressed', 'true')
  await expect(radiator.getByText('Left clear: nothing is built in front of it.')).toBeVisible()
  await radiator.getByRole('button', { name: /^Cover it/ }).click()
  await expect(radiator.getByText(/lift out .* to reach it/)).toBeVisible()
  await radiator.getByRole('button', { name: 'The room' }).click()
  await panel.getByRole('button', { name: 'Add a power outlet' }).click()
  await expect(panel.getByRole('region', { name: 'Power outlet' }).getByText(/the outlet comes through the back/)).toBeVisible()
  expect(await fitsWidth(page)).toBe(true)
  await panel.getByRole('button', { name: 'Next: cut list' }).click()
  // The workshop knows about both: the panel to cut, and the openings.
  await expect(app(page).getByRole('complementary', { name: 'Workshop lists' })).toContainText('Lift-out panel')
  await app(page).getByRole('group', { name: 'Drawing view' }).getByRole('button', { name: 'Front', exact: true }).click()
  await expect(app(page).locator('.drawing-stage .room-thing.hidden')).toHaveCount(2)
  // A reload keeps the room and the step.
  await page.reload()
  await expect(app(page).locator('.overview')).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('button', { name: /Design/ })
    .click()
  await panel.getByRole('button', { name: 'Room', exact: true }).click()
  await expect(panel.getByRole('list', { name: 'In the room' }).getByRole('listitem')).toHaveCount(2)
  expect(errors).toEqual([])
})

test('the page for a mistyped address shows the way home', async ({ page }) => {
  // Someone who has been here before, so the start screen no longer opens by itself.
  await page.goto('/')
  await hide(page).click()
  await page.goto('/404.html')
  await expect(page.getByRole('heading', { name: "This page doesn't exist" })).toBeVisible()
  await page.getByRole('link', { name: 'Boardform home' }).click()
  await expect(start(page).getByRole('heading', { name: 'What will it hold?' })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/')
  expect(new URL(page.url()).hash).toBe('')
  // The button under the message opens the planner as it was left.
  await page.goto('/404.html')
  await page.getByRole('link', { name: 'Open Boardform' }).click()
  await expect(app(page)).toBeVisible()
  await expect(start(page)).toBeHidden()
  await expect(bar(page)).toBeVisible()
})

test('plan pages lead into the planner at the size picked, and home by the logo', async ({ page }) => {
  test.skip(!process.env.CI && !process.env.BOARDFORM_TEST_URL, 'The plan pages are written by the build, so the dev server does not have them.')
  const errors = faults(page)
  await page.goto('/record-shelf-plans/')
  await expect(page.getByRole('heading', { level: 1, name: 'Vinyl record shelf plans, sized to your room' })).toBeVisible()
  await expect(page.getByText('Room for about 630 records', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Front view, 1000 mm wide and 1100 mm tall' })).toBeVisible()
  expect(await fitsWidth(page)).toBe(true)
  await page.getByRole('link', { name: '1400 × 1500 mm' }).click()
  await expect(start(page).getByRole('button', { name: /^Vinyl records/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(start(page).getByLabel('Width you have')).toHaveValue('1400')
  await expect(start(page).getByLabel('Height you have')).toHaveValue('1500')
  await expect(result(page)).toHaveText('4 levels in each of 3 bays, room for about 1170 records')
  expect(new URL(page.url()).hash).toBe('')
  await page.goto('/bookcase-plans/')
  await page.getByRole('link', { name: 'Size it to my wall' }).first().click()
  await expect(start(page).getByRole('button', { name: /^Books/ })).toHaveAttribute('aria-pressed', 'true')
  // The logo leads to the start screen, also for someone who closed it on an earlier visit.
  await hide(page).click()
  await page.goto('/pantry-shelf-plans/')
  await page.getByRole('banner').getByRole('link', { name: 'Boardform home' }).click()
  await expect(start(page).getByRole('heading', { name: 'What will it hold?' })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/')
  expect(new URL(page.url()).hash).toBe('')
  const map = await page.request.get('/sitemap.xml')
  expect(map.ok()).toBe(true)
  expect((await map.text()).match(/<loc>/g)).toHaveLength(6)
  expect(await (await page.request.get('/robots.txt')).text()).toContain('Sitemap: ')
  expect(errors).toEqual([])
})
