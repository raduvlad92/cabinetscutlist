import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Fonts, planPages, renderPage, robots, sitemap } from '../src/site/pages'

/** Writes the plan pages, the sitemap and robots.txt into the built site. Run after `vite build`. */
const out = join(import.meta.dirname, '..', 'dist')
const assets = readdirSync(join(out, 'assets'))
const font = (name: string) => {
  const file = assets.find(f => f.startsWith(name + '-') && f.endsWith('.woff2'))
  return file ? '../assets/' + file : undefined
}
const fonts: Fonts = {
  body: font('barlow-latin-400-normal'),
  bold: font('barlow-latin-600-normal'),
  display: font('barlow-semi-condensed-latin-600-normal')
}
for (const page of planPages) {
  mkdirSync(join(out, page.slug), { recursive: true })
  writeFileSync(join(out, page.slug, 'index.html'), renderPage(page, fonts))
}
writeFileSync(join(out, 'sitemap.xml'), sitemap())
writeFileSync(join(out, 'robots.txt'), robots())
console.log('Plan pages: ' + planPages.map(page => '/' + page.slug + '/').join(' '))
