import { buildPack, hours } from '../buildpack'
import { fmt, type Design } from '../model'
import { capacityText, type Need, needs, planFor } from '../needs'
import { groupParts } from '../workshop'

/**
 * The plan pages: one static page for each thing people search plans for ("bookcase plans", "record
 * shelf plans"). Every figure on a page is worked out by the same solver the planner runs, so a page
 * can never promise a board the planner would not draw. Written into the build by scripts/pages.ts.
 */
export const SITE = 'https://cutlist.deletecookies.dev'

type Copy = {
  title: string
  description: string
  heading: string
  lede: string
  /** Where the furniture goes, for the button: "Size it to my wall". */
  place: string
  facts: string[]
  /** Other rooms to show the plan in, as width × height in mm. */
  sizes: [number, number][]
}

const copy: Partial<Record<Need['id'], Copy>> = {
  books: {
    title: 'Bookcase Plans with a Cut List, Sized to Your Wall | Boardform',
    description:
      'Free bookcase plans in your own width and height: shelf spacing that fits real books, shelves that will not sag, a cut list, a shopping list and build steps.',
    heading: 'Bookcase plans, sized to your wall',
    lede: 'Most bookcase plans come in one size. Give Boardform the width and height you have and it works out the bays, the shelf spacing and every board, then hands you the cut list, the shopping list and the build steps.',
    place: 'wall',
    facts: [
      'Levels are 270 mm clear. Most hardbacks are under 240 mm tall, and the extra 30 mm lets you tip a book out by its top.',
      'A full row of books weighs about 30 kg a metre. An 18 mm plywood shelf carries that up to 770 mm between supports before it starts to sag, so a wider bookcase gets an upright in the middle.',
      'The case is 250 mm deep: 240 mm for the books and the rest for the back panel. The back is what keeps a bookcase from leaning sideways.',
      'A tall case is fixed to the wall under its top. The plan lists the two restraint angles and where they go.'
    ],
    sizes: [
      [600, 1200],
      [1200, 2000],
      [1800, 2200]
    ]
  },
  records: {
    title: 'Vinyl Record Shelf Plans with a Cut List | Boardform',
    description:
      'Free record shelf plans in your own size: levels that fit 12-inch LPs, shelves strong enough for 60 kg a metre, a cut list, a shopping list and build steps.',
    heading: 'Vinyl record shelf plans, sized to your room',
    lede: 'Records are heavy and all one size, so a record shelf has to be right. Give Boardform the width and height you have and it works out how many bays and levels fit, how many records they hold and every board to cut.',
    place: 'room',
    facts: [
      'An LP in its sleeve is 315 mm square. Each level is 335 mm clear and the case 330 mm deep, so the sleeves sit inside the front edge.',
      'Records weigh about 60 kg a metre, twice as much as books. No shelf runs more than 650 mm between uprights, which keeps 18 mm plywood flat for years.',
      'About 220 records fit on a metre of shelf. The planner counts them for your size as you type.',
      'A full record shelf is heavy. The plan gives the weight of the empty case and of its heaviest board, so you know what you are lifting.'
    ],
    sizes: [
      [700, 750],
      [1400, 1500],
      [2000, 1100]
    ]
  },
  shoes: {
    title: 'Shoe Rack Plans with a Cut List, Sized to Your Hallway | Boardform',
    description:
      'Free shoe rack plans in your own width and height: levels spaced for shoes and trainers, a count of the pairs it holds, a cut list, a shopping list and build steps.',
    heading: 'Shoe rack plans, sized to your hallway',
    lede: 'Hallways come in awkward widths. Give Boardform the space you have and it works out the levels, counts the pairs that fit and lists every board, so the rack fills the gap exactly.',
    place: 'hallway',
    facts: [
      'A pair of adult shoes takes about 230 mm of shelf and up to 320 mm of depth.',
      'Levels are 170 mm clear: right for shoes and trainers. For boots, pick “Something else” in the planner and give the height of the boot.',
      'Shoes are light, about 10 kg a metre, so a shelf can run up to 850 mm without an upright.',
      'Hinged or sliding doors are one tap in the planner. It makes the case deeper, so the shoes still fit behind them.'
    ],
    sizes: [
      [600, 800],
      [1000, 1200],
      [1200, 1800]
    ]
  },
  files: {
    title: 'File Shelf Plans for A4 Lever Arch Files, with a Cut List | Boardform',
    description:
      'Free office shelf plans in your own size: levels that fit A4 lever arch files, shelves that carry them without sagging, a cut list, a shopping list and build steps.',
    heading: 'File shelf plans for A4 folders',
    lede: 'Office shelving off the peg rarely fits the alcove. Give Boardform the width and height you have and it fits the levels to A4 lever arch files, counts the files and lists every board.',
    place: 'office',
    facts: [
      'An A4 lever arch file is 320 mm tall, 285 mm deep and 80 mm wide. Levels are 345 mm clear, so a file tilts out without catching the shelf above.',
      'Full files weigh about 35 kg a metre. Shelves stay under 770 mm between supports, so they stay flat.',
      'The case is 300 mm deep, so the spines sit just inside the front edge.',
      'About 12 files fit on a metre of shelf. The planner counts them for your size as you type.'
    ],
    sizes: [
      [600, 800],
      [1000, 1800],
      [1600, 2000]
    ]
  },
  pantry: {
    title: 'Pantry Shelf Plans with a Cut List, Sized to Your Cupboard | Boardform',
    description:
      'Free pantry shelf plans in your own width and height: levels spaced for jars and tins, shelves that hold full jars, a cut list, a shopping list and build steps.',
    heading: 'Pantry shelf plans, sized to your cupboard',
    lede: 'A pantry works when every jar is in reach. Give Boardform the width and height of the space and it spaces the levels for jars and tins, counts what fits and lists every board.',
    place: 'cupboard',
    facts: [
      'A one-litre preserving jar is about 180 mm tall and 95 mm across. Levels are 220 mm clear, so a hand reaches the back row.',
      'Full jars weigh about 40 kg a metre of shelf, so no shelf runs more than 680 mm between supports.',
      'The case is 250 mm deep: two rows of jars, one behind the other.',
      'Plywood and the screws in the list suit a dry pantry. In a damp cellar, seal the cut edges before you load the shelves.'
    ],
    sizes: [
      [400, 1200],
      [900, 2000],
      [1200, 2200]
    ]
  }
}

export type PlanPage = { need: Need; slug: string; label: string } & Copy
/** The pages, in the order they are listed everywhere. */
export const planPages: PlanPage[] = needs.flatMap(need => {
  const text = copy[need.id]
  return need.page && text ? [{ need, ...need.page, ...text }] : []
})

const esc = (text: string | number) =>
  String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const plural = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many)

/** One plan with everything a page says about it. */
function planFacts(need: Need, width: number, height: number) {
  const { design: d } = planFor(need, { width, height, doors: 'none' })
  const pack = buildPack(d, 'self', { many: need.stuff, kg: need.load })
  const perBay = d.levels / Math.max(1, d.bays.length)
  return {
    d,
    pack,
    size: fmt(d.intent.width) + ' × ' + fmt(d.intent.height) + ' × ' + fmt(d.intent.depth) + ' mm',
    layout: plural(perBay, 'level') + (d.bays.length > 1 ? ' in each of ' + d.bays.length + ' bays' : ''),
    holds: capacityText(d, need),
    sheets: d.sheets.filter(s => s.t === d.intent.material.thickness).length,
    time: hours(pack.effort.minutes)
  }
}

const LOGO =
  '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#143a30"/><g fill="none" stroke="#f5b82e" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><rect x="13" y="13" width="38" height="38" rx="4"/><path d="M13 26.5h38M13 39.5h38M32 26.5v13"/></g></svg>'

/** The case from the front, with its width and height written on it. */
function drawing(d: Design): string {
  const line = Math.max(d.width, d.height) / 130
  const text = Math.max(d.width, d.height) / 24
  const pad = text * 2.4
  const boards = d.parts
    .filter(p => p.role !== 'Back' && p.role !== 'Door')
    .map(p => `<rect x="${p.box.x}" y="${d.height - p.box.y - p.box.h}" width="${p.box.w}" height="${p.box.h}"/>`)
    .join('')
  return (
    `<svg viewBox="${[-pad, -line, d.width + pad + line, d.height + pad + line].join(' ')}" role="img" aria-label="Front view, ${fmt(d.width)} mm wide and ${fmt(d.height)} mm tall">` +
    `<g fill="#ecd9b4" stroke="#143a30" stroke-width="${line}" stroke-linejoin="round">${boards}</g>` +
    `<g fill="none" stroke="#5b665f" stroke-width="${line * 0.7}">` +
    `<path d="M0 ${d.height + pad * 0.42}h${d.width}M0 ${d.height + pad * 0.2}v${pad * 0.44}M${d.width} ${d.height + pad * 0.2}v${pad * 0.44}"/>` +
    `<path d="M${-pad * 0.42} 0v${d.height}M${-pad * 0.64} 0h${pad * 0.44}M${-pad * 0.64} ${d.height}h${pad * 0.44}"/></g>` +
    `<g fill="#27312c" font-size="${text}" font-family="inherit" text-anchor="middle">` +
    `<text x="${d.width / 2}" y="${d.height + pad * 0.94}">${fmt(d.width)} mm</text>` +
    `<text transform="translate(${-pad * 0.6} ${d.height / 2}) rotate(-90)">${fmt(d.height)} mm</text></g></svg>`
  )
}

export type Fonts = { body?: string; bold?: string; display?: string }

const css = (fonts: Fonts) =>
  [
    fonts.body && `@font-face{font-family:Barlow;font-weight:400;font-display:swap;src:url(${fonts.body}) format("woff2")}`,
    fonts.bold && `@font-face{font-family:Barlow;font-weight:600;font-display:swap;src:url(${fonts.bold}) format("woff2")}`,
    fonts.display && `@font-face{font-family:"Barlow Semi Condensed";font-weight:600;font-display:swap;src:url(${fonts.display}) format("woff2")}`,
    ':root{--ink:#1b211e;--sub:#47524c;--line:#d5d9d0;--green:#1d4a3e;--deep:#143a30;--tape:#f5b82e;--paper:#f2f3ee;--display:"Barlow Semi Condensed",Barlow,system-ui,sans-serif}',
    '*{box-sizing:border-box}',
    'body{margin:0;font:400 17px/1.6 Barlow,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--paper);-webkit-text-size-adjust:100%}',
    'a{color:var(--green)}',
    'a:focus-visible{outline:2px solid #0d62c9;outline-offset:3px;border-radius:4px}',
    '.top{background:var(--deep)}',
    '.top div{display:flex;align-items:center;justify-content:space-between;gap:12px;max-width:1080px;margin:0 auto;padding:10px 20px}',
    '.brand{display:inline-flex;align-items:center;gap:10px;min-height:44px;color:#fff;text-decoration:none;font:600 22px/1 var(--display);letter-spacing:.01em}',
    '.brand svg{width:34px;height:34px;border:1px solid rgba(255,255,255,.22);border-radius:8px}',
    '.top .open{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:8px;background:var(--tape);color:#1d1a0c;font-weight:600;text-decoration:none;white-space:nowrap}',
    'main{max-width:1080px;margin:0 auto;padding:0 20px 40px}',
    '.hero{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:40px;align-items:center;padding:44px 0 36px}',
    '.eyebrow{margin:0 0 10px;font-size:14px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--green)}',
    'h1{margin:0 0 16px;font:600 46px/1.06 var(--display);letter-spacing:-.005em}',
    '.lede{margin:0 0 24px;font-size:19px;color:var(--sub);max-width:56ch}',
    '.cta{display:inline-flex;align-items:center;min-height:52px;padding:0 24px;border-radius:10px;background:var(--green);color:#fff;font-size:18px;font-weight:600;text-decoration:none}',
    '.cta:hover{background:var(--deep)}',
    '.fine{margin:12px 0 0;font-size:15px;color:var(--sub)}',
    'figure{margin:0;padding:20px;border:1px solid var(--line);border-radius:14px;background:#fff}',
    'figure svg{display:block;width:100%;max-height:430px}',
    'figcaption{margin-top:12px;font-size:15px;color:var(--sub);text-align:center}',
    'section{padding:30px 0;border-top:1px solid var(--line)}',
    'h2{margin:0 0 6px;font:600 30px/1.15 var(--display)}',
    'h3{margin:26px 0 8px;font:600 21px/1.2 var(--display)}',
    'section>p{margin:0 0 14px;color:var(--sub);max-width:70ch}',
    '.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:18px 0 4px;padding:0;list-style:none}',
    '.stats li{padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:#fff}',
    '.stats strong{display:block;font:600 22px/1.2 var(--display)}',
    '.stats span{font-size:14px;color:var(--sub)}',
    '.scroll{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:#fff}',
    'table{width:100%;border-collapse:collapse;font-size:16px}',
    'th,td{padding:10px 14px;text-align:left;border-bottom:1px solid var(--line);white-space:nowrap}',
    'th{font-size:13px;letter-spacing:.05em;text-transform:uppercase;color:var(--sub);background:#f8f9f5}',
    'tr:last-child td{border-bottom:0}',
    'td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}',
    'td a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}',
    '.facts,.steps,.gets{margin:12px 0 0;padding:0;list-style:none;display:grid;gap:10px;max-width:78ch}',
    '.facts li,.gets li{padding-left:22px;position:relative}',
    '.facts li::before,.gets li::before{content:"";position:absolute;left:0;top:.62em;width:10px;height:10px;border-radius:3px;background:var(--tape)}',
    '.steps{counter-reset:step}',
    '.steps li{counter-increment:step;padding:12px 14px 12px 54px;position:relative;border:1px solid var(--line);border-radius:10px;background:#fff}',
    '.steps li::before{content:counter(step);position:absolute;left:14px;top:12px;width:28px;height:28px;border-radius:50%;background:var(--deep);color:#fff;font-weight:600;font-size:15px;display:grid;place-items:center}',
    '.steps strong{display:block}',
    '.steps span{color:var(--sub);font-size:16px}',
    '.close{text-align:center;padding:40px 0 10px}',
    '.close p{margin-inline:auto}',
    'footer{border-top:1px solid var(--line);background:#e9ebe4}',
    'footer div{max-width:1080px;margin:0 auto;padding:22px 20px 30px;font-size:15px;color:var(--sub)}',
    'footer nav{display:flex;flex-wrap:wrap;gap:4px 18px;margin-bottom:10px}',
    'footer a{display:inline-flex;align-items:center;min-height:40px;font-weight:600}',
    'footer p{margin:0;max-width:80ch}',
    '@media (max-width:800px){body{font-size:16px}.hero{grid-template-columns:1fr;gap:24px;padding:28px 0 26px}h1{font-size:34px}.lede{font-size:17px}h2{font-size:26px}.cta{width:100%;justify-content:center}figure{padding:14px}figure svg{max-height:340px}main{padding-inline:16px}.top div{padding-inline:16px}th,td{padding:9px 10px;font-size:15px;white-space:normal}th{font-size:12px;letter-spacing:.03em}td.num,th.num{white-space:nowrap}.wide{display:none}footer a{min-height:44px}}'
  ]
    .filter(Boolean)
    .join('\n')

/** The whole page for one need. `fonts` are addresses of the planner's own font files, when the build has them. */
export function renderPage(page: PlanPage, fonts: Fonts = {}): string {
  const { need } = page
  const url = SITE + '/' + page.slug + '/'
  const open = '../#for=' + need.id
  const main = planFacts(need, need.size.width, need.size.height)
  const { d, pack } = main
  const check = pack.strength.checks.slice().sort((a, b) => b.span - a.span)[0]
  const stats = [
    [main.size, 'Width × height × depth'],
    [main.holds ? 'Room for ' + main.holds : main.layout, main.holds ? main.layout : 'Storage levels'],
    [plural(d.parts.length, 'board'), 'from ' + plural(main.sheets, 'sheet') + ' of ' + fmt(d.intent.material.thickness) + ' mm plywood'],
    [main.time, pack.effort.span.toLowerCase() + ', cutting it yourself'],
    [Math.round(pack.load.total) + ' kg', 'empty' + (pack.load.heaviest ? ', heaviest board ' + Math.round(pack.load.heaviest.kg) + ' kg' : '')],
    ...(check ? [[check.capacity + ' kg a shelf', 'before it sags; a full row of ' + need.stuff + ' is ' + check.full + ' kg']] : [])
  ]
  const cuts = groupParts(d.parts)
    .map(
      g =>
        `<tr><td class="num">${g.ids.length}</td><td>${esc(g.label)}</td><td class="num">${fmt(g.part.a)} × ${fmt(g.part.b)}</td><td class="num">${fmt(g.part.t)}</td><td class="wide">${esc(g.part.material)}</td></tr>`
    )
    .join('')
  const buys = d.purchases
    .filter(p => p.sku !== 'WALL-UNKNOWN')
    .map(p => `<tr><td>${esc(p.name.replace(/ · /g, ', '))}</td><td class="num">${p.required} ${esc(p.unit)}</td></tr>`)
    .join('')
  const steps = d.steps.map(s => `<li><strong>${esc(s.title)}</strong><span>${esc(s.text)}</span></li>`).join('')
  const others = page.sizes
    .map(([w, h]) => {
      const other = planFacts(need, w, h)
      return `<tr><td><a href="${open}&amp;w=${w}&amp;h=${h}">${fmt(w)} × ${fmt(h)} mm</a></td><td>${esc(other.layout)}</td><td>${esc(other.holds || '—')}</td><td class="num wide">${other.d.parts.length}</td><td class="num wide">${other.sheets}</td><td class="num">${esc(other.time)}</td></tr>`
    })
    .join('')
  const links = planPages
    .filter(other => other.slug !== page.slug)
    .map(other => `<a href="../${other.slug}/">${esc(other.label)}</a>`)
    .join('')
  const thing = need.name.toLowerCase()
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#143a30">
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.description)}">
<link rel="canonical" href="${url}">
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../apple-touch-icon.png">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Boardform">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(page.heading)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:image" content="${SITE}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="A bookcase drawn in Boardform next to its cut list">
<meta name="twitter:card" content="summary_large_image">
<style>
${css(fonts)}
</style>
</head>
<body>
<header class="top"><div>
<a class="brand" href="../#home" aria-label="Boardform home" title="Boardform home">${LOGO}boardform</a>
<a class="open" href="${open}">Open the planner</a>
</div></header>
<main>
<div class="hero">
<div>
<p class="eyebrow">Free plans, no sign-up</p>
<h1>${esc(page.heading)}</h1>
<p class="lede">${esc(page.lede)}</p>
<a class="cta" href="${open}">Size it to my ${esc(page.place)}</a>
<p class="fine">Opens the planner with ${esc(need.title.toLowerCase())} picked. Nothing to install, nothing uploaded.</p>
</div>
<figure>${drawing(d)}<figcaption>The example below: ${esc(main.layout)}${main.holds ? ', room for ' + esc(main.holds) : ''}.</figcaption></figure>
</div>
<section>
<h2>An example ${esc(thing)}, ${esc(fmt(d.intent.width))} mm wide</h2>
<p>Worked out by the planner for a space ${esc(fmt(need.size.width))} mm wide and ${esc(fmt(need.size.height))} mm tall. Change either number and every figure here changes with it.</p>
<ul class="stats">${stats.map(([value, label]) => `<li><strong>${esc(value)}</strong><span>${esc(label)}</span></li>`).join('')}</ul>
<h3>Cut list</h3>
<div class="scroll"><table><thead><tr><th class="num">Qty</th><th>Board</th><th class="num">Length × width, mm</th><th class="num">Thick, mm</th><th class="wide">Material</th></tr></thead><tbody>${cuts}</tbody></table></div>
<h3>Shopping list</h3>
<div class="scroll"><table><thead><tr><th>Item</th><th class="num">Needed</th></tr></thead><tbody>${buys}</tbody></table></div>
<p class="fine">Plus fixings that suit your wall. In the planner you can swap the plywood for the board your store sells.</p>
<h3>How it goes together</h3>
<ol class="steps">${steps}</ol>
</section>
<section>
<h2>Why these sizes</h2>
<ul class="facts">${page.facts.map(fact => `<li>${esc(fact)}</li>`).join('')}</ul>
</section>
<section>
<h2>The same ${esc(thing)} in other sizes</h2>
<p>Three more spaces, worked out the same way. Pick one to open it in the planner, or type your own size there.</p>
<div class="scroll"><table><thead><tr><th>Space, width × height</th><th>Layout</th><th>Holds</th><th class="num wide">Boards</th><th class="num wide">Sheets</th><th class="num">Build time</th></tr></thead><tbody>${others}</tbody></table></div>
</section>
<section>
<h2>What the planner adds</h2>
<ul class="gets">
<li>A 3D view and dimensioned drawings of your own size, with doors if you want them.</li>
<li>A cutting diagram for each sheet, with the cuts in the order to make them, and a cut list your store can work from.</li>
<li>A build pack: the time it takes, the tools you need, what each shelf carries, what it costs and labels for every board.</li>
<li>A build mode for the bench: one step at a time on your phone, with the screen kept on and your place saved.</li>
<li>A link that holds the whole plan, to send to whoever is helping. No account, and nothing is uploaded.</li>
</ul>
</section>
<section class="close">
<h2>Make it fit your ${esc(page.place)}</h2>
<p>Two numbers, a few seconds, and the plan is yours to print or build from.</p>
<a class="cta" href="${open}">Size it to my ${esc(page.place)}</a>
</section>
</main>
<footer><div>
<nav aria-label="More plans">${links}<a href="../#home">Boardform home</a></nav>
<p>Times, weights, loads and counts are planning values worked out from the board sizes. Check the drawing against your own space before you cut.</p>
</div></footer>
</body>
</html>
`
}

export const sitemap = () =>
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  [SITE + '/', ...planPages.map(page => SITE + '/' + page.slug + '/')].map(loc => '  <url><loc>' + loc + '</loc></url>').join('\n') +
  '\n</urlset>\n'

export const robots = () => 'User-agent: *\nAllow: /\n\nSitemap: ' + SITE + '/sitemap.xml\n'
