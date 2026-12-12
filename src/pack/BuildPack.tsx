import {
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  Coins,
  Copy,
  Gauge,
  Hammer,
  Link2,
  Printer,
  Recycle,
  Scissors,
  ShieldCheck,
  Tag,
  TriangleAlert,
  Weight,
  Wrench,
  X
} from 'lucide-react'
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { Brand } from '../app/Brand'
import { SupplyPicture, ToolPicture } from '../art/supplies'
import { hours, orderText, SAG, type Pack, type ShelfCheck, type ShelfLoad } from '../buildpack'
import { fmt, type Design } from '../model'
import { supplyInfo } from '../supplyInfo'
import { money, type PackPrefs } from './prefs'
import { CutSheets, Labels } from './sheets'

const plural = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many)
const percent = (n: number) => Math.round(n * 100) + '%'
const sheetsUsed = (pack: Pack) => percent(pack.plan.yield) + ' of ' + plural(pack.plan.sheets.length, 'sheet') + ' used'
type Icon = ComponentType<{ size?: number }>
const SECTIONS = [
  ['time', 'Time'],
  ['tools', 'Tools'],
  ['strength', 'Strength'],
  ['cost', 'Cost'],
  ['cutting', 'Cutting'],
  ['labels', 'Labels'],
  ['words', 'Words']
] as const
const jump = (id: string) =>
  document
    .getElementById('pack-' + id)
    ?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })

/** The figures a first-timer asks about before buying a board, under the drawing. */
export function PackCard({ pack, open, build }: { pack: Pack; open: () => void; build: () => void }) {
  const { effort, skill, load, plan } = pack
  const stats: [Icon, string, string, string][] = [
    [Clock, 'Time', 'About ' + hours(effort.minutes), effort.span + ' for a first-timer'],
    [Gauge, 'Level', skill.label, plural(pack.tools.length, 'tool') + ' needed'],
    [Weight, 'Weight', fmt(load.total) + ' kg', load.heaviest ? 'Heaviest board ' + fmt(load.heaviest.kg) + ' kg' : 'Boards only'],
    [Scissors, 'Cutting', plural(plan.cuts, 'cut'), plan.sheets.length ? sheetsUsed(pack) : 'Nothing new to cut']
  ]
  return (
    <section className="panel pack-card" aria-label="Build pack summary">
      <div className="pack-card-heading">
        <div>
          <h3>Build pack</h3>
          <p>Everything around the cut list: time, tools, what each shelf holds, a cutting order for the store and a label for every board.</p>
        </div>
        <div className="pack-card-actions">
          <button type="button" className="button primary" onClick={open}>
            Open build pack <ArrowRight size={14} />
          </button>
          <button type="button" className="button" onClick={build}>
            <Hammer size={15} /> Start building
          </button>
        </div>
      </div>
      <dl className="pack-stats">
        {stats.map(([Icon, label, value, note]) => (
          <div key={label}>
            <span className="overview-icon">
              <Icon size={17} />
            </span>
            <span>
              <dt>{label}</dt>
              <dd>{value}</dd>
              <small>{note}</small>
            </span>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Box({
  id,
  icon: Icon,
  title,
  note,
  wide,
  action,
  children
}: {
  id: string
  icon: Icon
  title: string
  note?: string
  wide?: boolean
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className={'pack-box' + (wide ? ' wide' : '')} aria-labelledby={'pack-' + id}>
      <div className="pack-box-heading">
        <span className="suggestion-icon">
          <Icon size={18} />
        </span>
        <div>
          <h3 id={'pack-' + id}>{title}</h3>
          {note && <p>{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function Strength({ check, load }: { check: ShelfCheck; load: ShelfLoad }) {
  const scale = Math.max(check.capacity, check.full) * 1.18 || 1
  const ids = check.ids.length > 3 ? check.ids.slice(0, 3).join(', ') + ' +' + (check.ids.length - 3) : check.ids.join(', ')
  return (
    <li className={check.ok ? 'ok' : 'weak'}>
      <div className="strength-heading">
        <strong>{ids}</strong>
        <span>
          {fmt(check.span)} mm {check.limit === 'brackets' ? 'between brackets' : 'span'} · {fmt(check.depth)} × {fmt(check.t)} mm
        </span>
        <b>{check.capacity} kg</b>
      </div>
      <div className="strength-bar" aria-hidden="true">
        <i style={{ width: (check.capacity / scale) * 100 + '%' }} />
        <em style={{ left: (check.full / scale) * 100 + '%' }}>{load.many}</em>
      </div>
      <p>
        {check.ok ? <Check size={14} /> : <TriangleAlert size={14} />}
        {check.limit === 'brackets'
          ? 'The brackets are rated for ' + check.capacity + ' kg on top of the board. A full row of ' + load.many + ' is ' + check.full + ' kg.'
          : check.ok
            ? 'Carries about ' + check.capacity + ' kg, evenly spread, before it sags. A full row of ' + load.many + ' is ' + check.full + ' kg.'
            : 'Would sag under a full row of ' +
              load.many +
              ' (' +
              check.full +
              ' kg). Keep it under ' +
              check.capacity +
              ' kg' +
              (check.maxSpan ? ', or shorten the span to ' + check.maxSpan + ' mm' : '') +
              '.'}
      </p>
    </li>
  )
}

type Props = {
  design: Design
  name: string
  pack: Pack
  prefs: PackPrefs
  setPrefs: (patch: Partial<PackPrefs>) => void
  close: () => void
  /** The logo's way back to the start screen. */
  home: () => void
  /** Opens the step-by-step build mode. */
  build: () => void
  /** What the furniture has room for, when the project says what it holds. */
  holds: string
  /** What kind of furniture it is, in two words. */
  kind: string
  print: (kind: 'labels' | 'cutting') => void
  share: () => Promise<'copied' | 'address'>
}

/** The build pack: a full-screen sheet over the editor, read from the design as it stands. */
export function BuildPack({ design: d, name, pack, prefs, setPrefs, close, home, build, holds, kind, print, share }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [copied, setCopied] = useState(false)
  const [linked, setLinked] = useState('')
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
    return () => element?.close()
  }, [])
  const { effort, skill, load, plan, tools, strength } = pack
  const store = pack.cutting === 'store'
  const title = name || 'Untitled project'
  const screws = d.hardware.filter(h => h.sku.includes('SCREW')).length
  const fresh = d.parts.filter(p => !p.existing).length
  const order = orderText(d, title, plan)
  const longest = Math.max(1, ...effort.phases.map(p => p.minutes))
  const missing = tools.filter(t => !prefs.owned.includes(t.id))
  const buys = d.purchases.filter(p => p.packs > 0)
  const priced = buys.filter(p => prefs.prices[p.sku] !== undefined)
  const total = priced.reduce((sum, p) => sum + p.packs * prefs.prices[p.sku], 0)
  const price = (sku: string, text: string) => {
    const prices = { ...prefs.prices }
    const value = text.trim().replace(',', '.')
    if (!value) delete prices[sku]
    else if (/^\d+(\.\d{0,2})?$/.test(value)) prices[sku] = Number(value)
    else return
    setPrefs({ prices })
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(order)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      /* no clipboard here: the order stays selectable on the page */
    }
  }
  return (
    <dialog ref={dialog} className="pack" aria-labelledby="pack-title" onClose={close}>
      <div className="pack-bar">
        <Brand home={home} />
        <span className="pack-bar-title">Build pack</span>
        <nav className="pack-jump" aria-label="Sections of the build pack">
          {SECTIONS.map(([id, label]) => (
            <button type="button" key={id} onClick={() => jump(id)}>
              {label}
            </button>
          ))}
        </nav>
        <button
          type="button"
          className="button"
          onClick={async () => {
            setLinked((await share()) === 'copied' ? 'Link copied' : 'Link is in the address bar')
            setTimeout(() => setLinked(''), 3000)
          }}
        >
          {linked ? <Check size={15} /> : <Link2 size={15} />} <span aria-live="polite">{linked || 'Copy share link'}</span>
        </button>
        <button type="button" className="button primary" onClick={close}>
          <X size={15} /> Back to the design
        </button>
      </div>
      <div className="pack-page">
        <header className="pack-hero">
          <div className="pack-hero-top">
            <div>
              <p className="pack-eyebrow">{kind} · build pack</p>
              <h2 id="pack-title">{title}</h2>
              <p className="pack-lede">
                {effort.span} for a first-timer
                {fresh > 0 && store ? ' once the store has made the ' + plural(plan.cuts, 'cut') : ''}:{' '}
                {fresh > 0 && !store ? plural(plan.cuts, 'cut') + ', ' : ''}
                {plural(screws, 'screw')} and {plural(d.parts.length, 'board')} to put together.
                {holds ? ' Room for ' + holds + '.' : ''}
              </p>
              <button type="button" className="button pack-build" onClick={build}>
                <Hammer size={15} /> Build it step by step
              </button>
            </div>
            <div className="pack-who">
              <span id="pack-who-label">Who cuts the boards?</span>
              <div className="segmented" role="group" aria-labelledby="pack-who-label">
                <button type="button" aria-pressed={!store} onClick={() => setPrefs({ cutting: 'self' })}>
                  I cut them
                </button>
                <button type="button" aria-pressed={store} onClick={() => setPrefs({ cutting: 'store' })}>
                  The store does
                </button>
              </div>
            </div>
          </div>
          <dl className="pack-figures">
            <div>
              <dt>Time</dt>
              <dd>{hours(effort.minutes)}</dd>
              <small>{effort.span.toLowerCase()}, at a careful pace</small>
            </div>
            <div>
              <dt>Level</dt>
              <dd>{skill.label}</dd>
              <small className="pack-level" role="img" aria-label={'Level ' + skill.level + ' of 4'}>
                {[1, 2, 3, 4].map(n => (
                  <i key={n} className={n <= skill.level ? 'on' : ''} />
                ))}
              </small>
            </div>
            <div>
              <dt>Weight</dt>
              <dd>{fmt(load.total)} kg</dd>
              <small>{load.heaviest ? 'heaviest board ' + fmt(load.heaviest.kg) + ' kg' : 'boards only'}</small>
            </div>
            <div>
              <dt>Boards</dt>
              <dd>{d.parts.length}</dd>
              <small>{plan.sheets.length ? sheetsUsed(pack) : 'nothing new to cut'}</small>
            </div>
            <div>
              <dt>Cost</dt>
              <dd>{priced.length ? money(total, prefs.currency) : '—'}</dd>
              <small>
                {priced.length === 0
                  ? 'add your prices below'
                  : priced.length < buys.length
                    ? buys.length - priced.length + ' items not priced yet'
                    : 'boards and fittings'}
              </small>
            </div>
          </dl>
        </header>

        <div className="pack-columns">
          <Box id="level" icon={Gauge} title={'Why it is rated ' + skill.label.toLowerCase()} note="The hardest job in the build sets the level.">
            <ul className="pack-reasons">
              {skill.reasons.map(reason => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </Box>

          <Box id="time" icon={Clock} title="Where the time goes" note={'About ' + hours(effort.minutes) + ' in all, for a careful first-timer.'}>
            <ul className="pack-phases">
              {effort.phases.map(phase => (
                <li key={phase.id}>
                  <strong>{phase.name}</strong>
                  <b>{hours(phase.minutes)}</b>
                  <span className="phase-bar" aria-hidden="true">
                    <i style={{ width: (phase.minutes / longest) * 100 + '%' }} />
                  </span>
                  <small>{phase.basis}</small>
                </li>
              ))}
            </ul>
            <p className="hint">Planning figures. Oiling or painting, and its drying time, come on top.</p>
          </Box>

          <Box
            id="tools"
            icon={Wrench}
            title="Tools this build needs"
            note={missing.length ? plural(missing.length, 'tool') + ' to borrow or buy. Tick what you already own.' : 'You have everything on the list.'}
          >
            <ul className="pack-tools">
              {tools.map(tool => {
                const owned = prefs.owned.includes(tool.id)
                return (
                  <li key={tool.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={owned}
                        onChange={() => setPrefs({ owned: owned ? prefs.owned.filter(id => id !== tool.id) : [...prefs.owned, tool.id] })}
                      />
                      <ToolPicture id={tool.id} size={40} />
                      <span>
                        <strong>{tool.name}</strong>
                        <small>{tool.why}</small>
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </Box>

          <Box
            id="strength"
            icon={ShieldCheck}
            title="What each shelf holds"
            note={'Against a full row of ' + strength.load.many + ', about ' + strength.load.kg + ' kg for every metre of shelf.'}
          >
            {strength.checks.length ? (
              <ul className="pack-strength">
                {strength.checks.map(check => (
                  <Strength key={check.ids[0]} check={check} load={strength.load} />
                ))}
              </ul>
            ) : (
              <p className="empty-copy">No shelves in this design.</p>
            )}
            <p className="hint">
              An estimate for an evenly spread load, with sag kept to 1 mm in every {SAG} mm of span after years of use. It assumes {strength.stock.family} of
              typical stiffness ({fmt(strength.stock.E)} N/mm²).
              {!strength.stock.known &&
                ' “' +
                  d.intent.material.name +
                  '” is not a board Boardform knows, so the weakest is assumed: name the material under Build settings to refine this.'}
            </p>
          </Box>

          <Box
            id="cost"
            icon={Coins}
            title="What it costs"
            note="Enter what your store charges. Prices are remembered for your next project."
            action={
              <label className="pack-currency">
                Currency
                <input value={prefs.currency} maxLength={4} onChange={e => setPrefs({ currency: e.target.value })} />
              </label>
            }
          >
            <ul className="pack-costs">
              {buys.map(p => (
                <li key={p.sku}>
                  <SupplyPicture sku={p.sku} name={p.name} size={40} />
                  <span>
                    <strong>{supplyInfo(p.sku, p).name}</strong>
                    <small>
                      {p.packs} × {p.unit === 'sheet' ? 'sheet' : p.pack > 1 ? 'pack of ' + p.pack : p.unit} · {p.name}
                    </small>
                  </span>
                  <input
                    className="pack-price"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="Price each"
                    aria-label={'Price of one ' + (p.unit === 'sheet' ? 'sheet' : p.pack > 1 ? 'pack' : 'piece') + ': ' + p.name}
                    defaultValue={prefs.prices[p.sku] ?? ''}
                    onChange={e => price(p.sku, e.target.value)}
                  />
                  <b>{prefs.prices[p.sku] !== undefined ? money(p.packs * prefs.prices[p.sku], prefs.currency) : '—'}</b>
                </li>
              ))}
            </ul>
            <div className="pack-total">
              <span>
                Total{priced.length < buys.length && priced.length > 0 ? ' so far' : ''}
                {d.purchases.some(p => p.sku === 'WALL-UNKNOWN') && <small>Wall anchors to suit your wall come on top.</small>}
              </span>
              <strong>{priced.length ? money(total, prefs.currency) : '—'}</strong>
            </div>
          </Box>
        </div>

        <Box
          id="cutting"
          icon={Scissors}
          title={store ? 'Have the store cut it' : 'Cut it in this order'}
          note={
            fresh === 0
              ? 'Every board in this design is reused: there is nothing to cut.'
              : store
                ? 'Hand over the order below. ' + plural(plan.cuts, 'cut') + ': ask what the store charges for each.'
                : 'Every cut runs edge to edge, so a circular saw on a guide rail will do. Follow the numbers on each sheet.'
          }
          action={
            fresh > 0 && (
              <button type="button" className="button" onClick={() => print('cutting')}>
                <Printer size={15} /> Print cutting sheet
              </button>
            )
          }
        >
          {fresh > 0 && (
            <>
              {store && (
                <div className="pack-order">
                  <pre>{order}</pre>
                  <button type="button" className="button" onClick={copy}>
                    {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Copied' : 'Copy the order'}
                  </button>
                </div>
              )}
              <CutSheets plan={plan} steps={!store} />
              <ul className="pack-notes">
                <li>
                  <Weight size={15} />
                  An uncut sheet is {fmt(d.intent.material.stockLength)} × {fmt(d.intent.material.stockWidth)} mm and weighs about {fmt(load.sheet)} kg.
                  {load.longest && ' Cut at the store, the longest board to carry home is ' + fmt(load.longest.mm) + ' mm.'}
                </li>
                {plan.offcuts.length > 0 && (
                  <li>
                    <Recycle size={15} />
                    You keep {plural(plan.offcuts.length, 'usable offcut')}, the largest {fmt(Math.max(...plan.offcuts.map(o => o.length)))} mm long.
                    {pack.spare &&
                      ' That is enough for ' +
                        plural(pack.spare.count, 'more shelf', 'more shelves') +
                        ' like ' +
                        pack.spare.id +
                        ' (' +
                        fmt(pack.spare.a) +
                        ' × ' +
                        fmt(pack.spare.b) +
                        ' mm).'}
                  </li>
                )}
                {plan.angled.length > 0 && (
                  <li>
                    <TriangleAlert size={15} />
                    {plan.angled.join(', ')} get an angled edge after the square cut: a store's panel saw cuts square only.
                  </li>
                )}
              </ul>
            </>
          )}
        </Box>

        <Box
          id="labels"
          icon={Tag}
          title="A label for every board"
          note="Tape one on as each board comes off the saw. The dark board in the little drawing is the one in your hand."
          action={
            <button type="button" className="button" onClick={() => print('labels')}>
              <Printer size={15} /> Print labels
            </button>
          }
        >
          <Labels design={d} plan={plan} name={title} />
        </Box>

        <Box id="words" icon={BookOpen} title="Workshop words" note="The terms this plan uses, in plain English.">
          <dl className="pack-words">
            {pack.words.map(word => (
              <div key={word.term}>
                <dt>{word.term}</dt>
                <dd>{word.meaning}</dd>
              </div>
            ))}
          </dl>
        </Box>
      </div>
    </dialog>
  )
}
