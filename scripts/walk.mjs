#!/usr/bin/env node
// A small browser driver for a walk-through of Boardform by a person or a cheap AI model.
// It runs the steps of a plain text file in headless Chrome (a fresh profile every time) and prints,
// after every step, whether it worked and what the page looks like, so the tester never writes
// browser code. See tests/WALK.md for the brief that goes with it.
//
//   node scripts/walk.mjs <steps.txt> <output folder> [--phone] [--base https://cutlist.deletecookies.dev]
//
// One step per line; a line starting with # is a note:
//   goto /                       open an address (relative to --base, or a full URL)
//   click Vinyl records          click the button, link or text with that name (inside an open dialog first)
//   fill Width you have = 1400   type into the field with that label
//   press Escape                 press a key
//   see Room for                 report whether that text, button or link is on screen and its size, and scroll to it
//   list                         print the headings, buttons, links and fields on screen
//   shot created                 save a screenshot as <output folder>/created.png
//   back | reload | wait 500
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from '@playwright/test'

const args = process.argv.slice(2)
const flag = name => {
  const at = args.indexOf(name)
  return at < 0 ? undefined : args.splice(at, 2)[1]
}
const base = (flag('--base') ?? 'https://cutlist.deletecookies.dev').replace(/\/$/, '')
const phone = args.includes('--phone') && args.splice(args.indexOf('--phone'), 1).length > 0
const [file, folder] = args
if (!file || !folder) {
  console.error('usage: node scripts/walk.mjs <steps.txt> <output folder> [--phone] [--base <url>]')
  process.exit(64)
}
const out = resolve(folder)
mkdirSync(out, { recursive: true })
const steps = readFileSync(file, 'utf8')
  .split('\n')
  .map(line => line.trim())
  .filter(line => line && !line.startsWith('#'))

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext(
  phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }
)
await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined)
const page = await context.newPage()
page.setDefaultTimeout(6000)
const problems = []
page.on('pageerror', error => problems.push('script error: ' + error.message))
page.on('console', message => message.type() === 'error' && problems.push('console error: ' + message.text().slice(0, 200)))
page.on('response', response => response.status() >= 400 && problems.push('HTTP ' + response.status() + ' ' + response.url()))
page.on('requestfailed', request => problems.push('request failed: ' + request.url()))

const literal = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** What the tester can reach: the open dialog when there is one, else the page. */
const layer = async () => {
  const dialog = page.locator('dialog[open]').last()
  return (await dialog.count()) ? dialog : page
}
const ROLES = ['button', 'link', 'tab', 'checkbox', 'radio', 'menuitem', 'switch', 'option']
/** The first visible thing called `name`: an exact name, then a name that starts with it, then plain text. */
async function find(name) {
  const scope = await layer()
  const tries = [
    ...ROLES.map(role => scope.getByRole(role, { name, exact: true })),
    ...ROLES.map(role => scope.getByRole(role, { name: new RegExp('^' + literal(name), 'i') })),
    scope.getByText(name, { exact: true }),
    scope.getByText(name)
  ]
  for (const locator of tries) {
    const visible = locator.locator('visible=true')
    if (await visible.count()) return visible.first()
  }
  return null
}
async function field(label) {
  const scope = await layer()
  for (const locator of [scope.getByLabel(label, { exact: true }), scope.getByLabel(label), scope.getByPlaceholder(label)]) {
    const visible = locator.locator('visible=true')
    if (await visible.count()) return visible.first()
  }
  return null
}
const state = async () => {
  // Asked for only when there is one: waiting for a dialog that is not there took six seconds of every step.
  const open = page.locator('dialog[open]')
  const dialog = (await open.count()) ? await open.last().getAttribute('aria-labelledby') : null
  const title = dialog
    ? await page
        .locator('#' + dialog)
        .textContent()
        .catch(() => '')
    : ''
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth).catch(() => 0)
  if (wide > 1) problems.push('page scrolls sideways by ' + wide + ' px at ' + page.url())
  return '   now at ' + page.url() + (title ? ' · dialog open: "' + title + '"' : '')
}

console.log('Walk on ' + base + ' · ' + (phone ? 'phone 390 × 844' : 'desktop 1440 × 900') + ' · ' + steps.length + ' steps\n')
let failed = 0
for (const [index, step] of steps.entries()) {
  const [verb, ...rest] = step.split(' ')
  const text = rest.join(' ').trim()
  let line = ''
  try {
    if (verb === 'goto') {
      await page.goto(/^https?:/.test(text) ? text : base + (text.startsWith('/') ? text : '/' + text), { waitUntil: 'load' })
      line = 'opened, page title "' + (await page.title()) + '"'
    } else if (verb === 'click') {
      const target = await find(text)
      if (!target) throw new Error('nothing visible is called "' + text + '"')
      await target.scrollIntoViewIfNeeded()
      await target.click()
      line = 'clicked'
    } else if (verb === 'fill') {
      const cut = text.indexOf('=')
      if (cut < 0) throw new Error('write it as: fill Label = value')
      const target = await field(text.slice(0, cut).trim())
      if (!target) throw new Error('no visible field is labelled "' + text.slice(0, cut).trim() + '"')
      await target.fill(text.slice(cut + 1).trim())
      line = 'typed'
    } else if (verb === 'press') {
      await page.keyboard.press(text)
      line = 'pressed'
    } else if (verb === 'see') {
      const target = await find(text)
      const box = target && (await target.boundingBox())
      if (!box) throw new Error('"' + text + '" is NOT on screen')
      const view = page.viewportSize()
      const inView = box.y + box.height > 0 && box.y < view.height && box.x + box.width > 0 && box.x < view.width
      // Bring it into view, so a `shot` straight after shows what was checked.
      await target.scrollIntoViewIfNeeded()
      line = 'on screen, ' + Math.round(box.width) + ' × ' + Math.round(box.height) + ' px' + (inView ? '' : ' (it was out of view: scrolled to it)')
    } else if (verb === 'list') {
      const scope = await layer()
      const tree = (await (scope === page ? page.locator('body') : scope).ariaSnapshot()).split('\n')
      line = 'on screen:\n' + tree.slice(0, 140).join('\n') + (tree.length > 140 ? '\n   … ' + (tree.length - 140) + ' more lines' : '')
    } else if (verb === 'shot') {
      const path = join(out, (text || 'step-' + (index + 1)).replace(/[^\w-]+/g, '-') + '.png')
      await page.screenshot({ path })
      line = 'screenshot saved: ' + path
    } else if (verb === 'back') {
      await page.goBack()
      line = 'went back'
    } else if (verb === 'reload') {
      await page.reload()
      line = 'reloaded'
    } else if (verb === 'wait') {
      await page.waitForTimeout(Math.min(5000, Number(text) || 500))
      line = 'waited'
    } else throw new Error('unknown step "' + verb + '"')
    await page.waitForTimeout(350)
    console.log(index + 1 + '. ' + step + '\n   OK: ' + line + '\n' + (await state()))
  } catch (error) {
    failed++
    console.log(index + 1 + '. ' + step + '\n   FAILED: ' + String(error.message).split('\n')[0] + '\n' + (await state()))
  }
}
await browser.close()
const unique = [...new Set(problems)]
console.log('\n' + (steps.length - failed) + ' of ' + steps.length + ' steps worked.')
console.log(
  unique.length
    ? 'Problems the browser reported:\n' + unique.map(problem => ' - ' + problem).join('\n')
    : 'The browser reported no errors, failed requests or sideways scrolling.'
)
process.exit(failed ? 1 : 0)
