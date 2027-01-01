import {
  ArrowDown,
  ArrowDownToLine,
  Box,
  Check,
  ChevronDown,
  CircleAlert,
  CloudCheck,
  CloudOff,
  Eye,
  EyeOff,
  FileDown,
  Grid2X2,
  Layers,
  Link2,
  Package,
  PanelTop,
  Columns2,
  Printer,
  Redo2,
  Ruler,
  SquareDashedBottom,
  Undo2,
  Upload,
  X
} from 'lucide-react'
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { buildPack } from '../buildpack'
import { Controls, type Unit } from '../Controls'
import { Drawing, type Fronts, type View } from '../Drawing'
import type { Example } from '../examples'
import { contents } from '../contents'
import { defaultProject, fmt, frameProject, type Design, type Intent, type Look, type Project, type Shelf, type Style } from '../model'
import { capacityText, kindFor, limitsFor, needFor, needs } from '../needs'
import { Outputs, PrintPlan, type OutputTab } from '../Outputs'
import { BuildMode } from '../pack/BuildMode'
import { BuildPack, PackCard } from '../pack/BuildPack'
import { usePackPrefs } from '../pack/prefs'
import { PrintCutting, PrintLabels } from '../pack/sheets'
import { compactHash, cutCSV, fileSlug, readProject, readShare, saveDownload, shareHash, shopCSV } from '../project'
import { columnOptions, solve } from '../solver'
import { Brand } from './Brand'
import { insertShelf, shelfStep, snapShelf, wholeWidth } from './edit'
import { ErrorBoundary } from './ErrorBoundary'
import { ColumnsCard, ConversionPanel, conversionDiff, FramePrompt, Openings, plural, RepairPanel } from './panels'
import { markTyping, type Merge, useProject } from './useProject'
import { DesignPhase } from './design/DesignPhase'
import { firstVisit, markWelcomeSeen, type Plan, type StartAsk, Welcome } from './Welcome'

const ControlsPane = memo(Controls)
const OutputsPane = memo(Outputs)

/** A callback with a stable identity that always runs the latest version, so memoised children stay still. */
const BUILD_OPEN = 'boardform-build-open'
/** The work has two steps: what it looks like in its room, then how it is cut and built. */
type Phase = 'design' | 'build'
const PHASE = 'boardform-phase'
const PHASES: { id: Phase; label: string; short: string }[] = [
  { id: 'design', label: 'Design', short: 'Design' },
  { id: 'build', label: 'Cut list and build', short: 'Cut list' }
]
const savedPhase = (): Phase => {
  try {
    return sessionStorage.getItem(PHASE) === 'build' ? 'build' : 'design'
  } catch {
    return 'design'
  }
}

function useEvent<A extends unknown[], R>(handler: (...args: A) => R): (...args: A) => R {
  const latest = useRef(handler)
  latest.current = handler
  return useCallback((...args: A) => latest.current(...args), [])
}

const VIEWS = [
  { id: 'assembly', label: '3D', icon: Box },
  { id: 'front', label: 'Front', icon: PanelTop },
  { id: 'side', label: 'Side', icon: Columns2 },
  { id: 'plan', label: 'Plan', icon: SquareDashedBottom }
] as const
const VIEW_NAMES: Record<View, string> = { assembly: '3D view', front: 'Front elevation', side: 'Side section', plan: 'Plan' }

export function App() {
  const { project, commit, update, undo, redo, replace, canUndo, canRedo, saved, problem, dismissProblem } = useProject()
  const intent = project.intent
  const [unit, setUnit] = useState<Unit>('mm')
  const [phase, setPhaseState] = useState<Phase>(savedPhase)
  const [view, setView] = useState<View>('assembly')
  const [fronts, setFronts] = useState<Fronts>('closed')
  const [tab, setTab] = useState<OutputTab>('cuts')
  const [selected, setSelected] = useState('')
  const [bay, setBay] = useState(0)
  const [invalid, setInvalid] = useState<Record<string, string>>({})
  const [optionIndex, setOptionIndex] = useState(0)
  const [exportOpen, setExportOpen] = useState(false)
  const [message, setMessage] = useState('')
  /** The message that announced a plan made on the start screen: it describes that plan, so an edit takes it down. */
  const ready = useRef('')
  const [conversion, setConversion] = useState<{ doors: Style; reuse: boolean } | null>(null)
  const [printing, setPrinting] = useState<false | 'plan' | 'labels' | 'cutting'>(false)
  /** The start screen is open on a first visit; after that it waits, folded into a bar, over the editor. */
  const [startOpen, setStartOpen] = useState(firstVisit)
  const [packOpen, setPackOpen] = useState(false)
  // Build mode comes back after a reload in the same tab: a phone on the bench reloads pages it had put to sleep.
  const [buildOpen, setBuildOpenState] = useState(() => {
    try {
      return sessionStorage.getItem(BUILD_OPEN) === '1'
    } catch {
      return false
    }
  })
  const setBuildOpen = useEvent((open: boolean) => {
    setBuildOpenState(open)
    try {
      if (open) sessionStorage.setItem(BUILD_OPEN, '1')
      else sessionStorage.removeItem(BUILD_OPEN)
    } catch {
      /* private mode: build mode simply does not come back after a reload */
    }
  })
  /** Change step. The page starts at its top again, as a new page would. */
  const setPhase = useEvent((next: Phase, scroll = true) => {
    setPhaseState(next)
    try {
      sessionStorage.setItem(PHASE, next)
    } catch {
      /* private mode: a reload starts at the design again */
    }
    if (scroll && next !== phase) window.scrollTo({ top: 0 })
  })
  const [startAsk, setStartAsk] = useState<StartAsk>()
  const [prefs, setPrefs] = usePackPrefs()
  const importInput = useRef<HTMLInputElement>(null)
  const stage = useRef<HTMLElement>(null)

  // The drawing and lists follow the inputs a moment later when a solve is slow, so typing never stalls.
  const settled = useDeferredValue(intent)
  const wall = intent.form === 'wall'
  const proposed = useMemo(
    () => (conversion && settled.form === 'wall' ? frameProject(settled, conversion.doors, conversion.reuse) : null),
    [settled, conversion]
  )
  const result = useMemo(() => solve(proposed ?? settled), [proposed, settled])
  const wallDesign = useMemo(() => (proposed ? solve(settled).requested : null), [proposed, settled])
  const incomplete = Object.values(invalid)
  const alternative = result.options[optionIndex] ?? result.options[0]
  const unfinished = incomplete.length > 0
  const whole = useMemo(() => (proposed || unfinished ? null : wholeWidth(result.requested)), [proposed, unfinished, result])
  const conditional = !alternative ? (result.conditional[optionIndex] ?? result.conditional[0]) : undefined
  const option = alternative ?? conditional
  const design = option?.design ?? result.requested
  const kind = alternative ? 'alternative' : conditional ? 'conditional' : 'none'
  const status = incomplete.length
    ? 'Previous numeric result'
    : proposed
      ? 'Conversion preview' + (alternative ? ' · Closest option' : conditional ? ' · Conditional option' : '')
      : alternative
        ? 'Closest option'
        : conditional
          ? 'Conditional option'
          : design.issues.length
            ? 'Requested outline'
            : 'Current design'
  const current = status === 'Current design'
  const enabled = !incomplete.length && !conditional && !proposed && !design.issues.length
  // The build pack reads a design that can be built as it stands.
  // A project started from what it holds is checked against that load, and says how much of it fits.
  const need = needFor(project.purpose)
  const pack = useMemo(
    () => (enabled ? buildPack(design, prefs.cutting, need && need.id !== 'custom' ? { many: need.stuff, kg: need.load } : undefined) : null),
    [enabled, design, prefs.cutting, need]
  )
  const holds = need && enabled ? capacityText(design, need) : ''
  // The 3D view shows the case full of what it was made for, until that is switched off.
  const [showItems, setShowItems] = useState(true)
  const itemWord = need ? (need.id === 'custom' ? 'boxes' : need.stuff) : ''
  const items = useMemo(
    () => (need && showItems && view === 'assembly' && design.intent.form === 'case' ? contents(design, need.id) : undefined),
    [need, showItems, view, design]
  )
  const selection = (design.parts.some(p => p.id === selected) ? selected : '') || design.parts.find(p => p.role === 'Shelf')?.id || ''
  // Until a part is picked, the caption and lists name the first shelf but the drawing marks nothing, so
  // a fresh project shows no outline through its closed doors.
  const highlight = selection === selected ? selection : ''
  const chosenPart = design.parts.find(p => p.id === selection)
  const selectedShelf = intent.shelves.find(s => s.id === (chosenPart?.shelfId ?? selected)) ?? intent.shelves[0]
  const bayCount = Math.max(1, intent.bayMode === 'auto' ? result.requested.bayCount : Math.min(12, Math.floor(intent.bays)))
  const activeBay = Math.max(0, Math.min(bay, bayCount - 1))
  const drawingBay = Math.min(bay, Math.max(0, design.bays.length - 1))
  const diff = useMemo(() => (proposed && wallDesign ? conversionDiff(wallDesign, design) : null), [proposed, wallDesign, design])
  const columns = useMemo(
    () => (!proposed && !option && settled.form === 'case' ? columnOptions(settled, result.requested) : null),
    [proposed, option, settled, result]
  )
  const outline = option ? result.requested : undefined
  const unitValue = (n: number) => fmt(unit === 'cm' ? n / 10 : n)

  const change = useEvent((patch: Partial<Intent>, merge?: Merge) => {
    update(patch, merge)
    setOptionIndex(0)
    // "The plan is ready, 4 levels in each of 3 bays" stops being true at the first edit.
    setMessage(now => (now && now === ready.current ? '' : now))
  })
  const setLook = useEvent((look: Look) => commit(p => ({ ...p, look })))
  const metadata = useEvent((patch: { name?: string; room?: string }) => commit(p => ({ ...p, ...patch })))
  const stepBack = useEvent(() => {
    undo()
    setOptionIndex(0)
    setConversion(null)
  })
  const stepForward = useEvent(() => {
    redo()
    setOptionIndex(0)
    setConversion(null)
  })
  const report = useCallback(
    (id: string, label: string | null) =>
      setInvalid(previous => {
        if ((label === null && !(id in previous)) || previous[id] === label) return previous
        const next = { ...previous }
        if (label === null) delete next[id]
        else next[id] = label
        return next
      }),
    []
  )
  const select = useEvent((id: string) => {
    const part = design.parts.find(p => p.id === id)
    if (part?.bay !== null && part?.bay !== undefined) setBay(part.bay)
    setSelected(id)
    if (part?.role === 'Door' && fronts === 'hidden') setFronts('closed')
  })
  const updateShelf = useEvent((id: string, patch: Partial<Shelf>) => change({ shelves: intent.shelves.map(s => (s.id === id ? { ...s, ...patch } : s)) }))
  const remove = useEvent((id: string) => {
    change({ shelves: intent.shelves.filter(s => s.id !== id) })
    setSelected('')
  })
  const add = useEvent((id?: string) => {
    if (intent.shelves.length >= 100) return
    const next = insertShelf(
      intent,
      result.requested,
      intent.shelves.find(s => s.id === id)
    )
    change(next)
    setSelected(next.shelves.at(-1)!.id)
  })
  /** On a phone the drawing sits below the controls, so a change made elsewhere scrolls it into view. */
  const showStage = () => {
    if (window.innerWidth >= 780) return
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    requestAnimationFrame(() => stage.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' }))
  }
  const convert = useEvent((doors: Style) => {
    setConversion({ doors, reuse: false })
    setOptionIndex(0)
    setFronts('closed')
    showStage()
  })
  /** Fold the start screen into its bar. It keeps what was picked, so opening it again carries on. */
  const foldStart = useEvent(() => {
    setStartOpen(false)
    markWelcomeSeen()
  })
  const openExamples = useEvent(() => {
    setStartOpen(true)
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  })
  /** The logo leads home from anywhere: back to the editor with the start screen on top. */
  const home = useEvent(() => {
    setPackOpen(false)
    setBuildOpen(false)
    setExportOpen(false)
    openExamples()
  })
  /** Start again from an example. It is one undo step, so the previous project is never lost. */
  const start = useEvent((example: Example) => {
    const edited = JSON.stringify(project) !== JSON.stringify(defaultProject)
    replace(structuredClone(example.project))
    setConversion(null)
    setSelected('')
    setBay(0)
    setInvalid({})
    setOptionIndex(0)
    setFronts('closed')
    setView('assembly')
    setTab('cuts')
    setMessage(edited ? 'Started a new project from the “' + example.title + '” example. Undo brings back your previous one.' : '')
    setPhase('design', false)
    foldStart()
    showStage()
  })
  /** Start from what the furniture will hold. Like an example, it is one undo step. */
  const create = useEvent((plan: Plan) => {
    const edited = JSON.stringify(project) !== JSON.stringify(defaultProject)
    replace(structuredClone(plan.project))
    setConversion(null)
    setSelected('')
    setBay(0)
    setInvalid({})
    setOptionIndex(0)
    // Doors start open, so the 3D view shows what the plan was made to hold.
    setFronts(plan.design.doors.length ? 'open' : 'closed')
    setView('assembly')
    setTab('cuts')
    const bays = plan.design.bays.length
    ready.current =
      '“' +
      plan.project.name +
      '” is ready: ' +
      (plan.need.id === 'clothes'
        ? plural(bays, 'column')
        : plural(plan.design.levels / Math.max(1, bays), 'level') + (bays > 1 ? ' in each of ' + bays + ' bays' : '')) +
      (plan.holds ? ', room for ' + plan.holds : '') +
      '. ' +
      (plan.note ? plan.note + ' ' : '') +
      'Make it yours here, then go on to the cut list.' +
      (edited ? ' Undo brings back your previous project.' : '')
    setMessage(ready.current)
    const said = ready.current
    setTimeout(() => setMessage(now => (now === said ? '' : now)), 20000)
    setPhase('design', false)
    foldStart()
    showStage()
  })
  const apply = useEvent(() => {
    if (conditional || incomplete.length || design.issues.length) return
    change(design.intent)
    setConversion(null)
    setOptionIndex(0)
  })

  /** Drag or arrow-key a shelf in the front or side view. A whole drag is one undo step. */
  const drag = useRef<{ id: string; y: number; pushed: boolean } | null>(null)
  const moveShelf = useEvent((partId: string, delta: number, phase: 'start' | 'move' | 'end' | 'step' | 'cancel', large?: boolean) => {
    const part = result.requested.parts.find(p => p.id === partId)
    const shelf = intent.shelves.find(s => s.id === part?.shelfId)
    if (phase === 'cancel') {
      drag.current = null
      return
    }
    if (!part || !shelf || proposed || option || (shelf.reuse && !wall)) return
    const bayIndex = part.bay ?? 0
    const rule = intent.bayRules[bayIndex]
    if (!wall && (rule?.mode ?? intent.mode) !== 'manual') return
    const perBay = !wall && result.requested.bayCount > 1
    const read = (i: Intent) => (perBay ? (i.bayRules[bayIndex]?.positions?.[shelf.id] ?? shelf.y) : i.shelves.find(s => s.id === shelf.id)!.y)
    const write = (i: Intent, y: number): Intent => {
      const snapped = snapShelf(i, shelf, y)
      if (!perBay) return { ...i, shelves: i.shelves.map(s => (s.id === shelf.id ? { ...s, y: snapped } : s)) }
      const r = i.bayRules[bayIndex] ?? {}
      return { ...i, bayRules: { ...i.bayRules, [bayIndex]: { ...r, positions: { ...r.positions, [shelf.id]: snapped } } } }
    }
    if (phase === 'step') {
      commit(p => ({ ...p, intent: write(p.intent, read(p.intent) + shelfStep(p.intent, shelf, Math.sign(delta), !!large)) }))
      return
    }
    if (phase === 'start') {
      drag.current = { id: partId, y: read(intent), pushed: false }
      return
    }
    const d = drag.current
    if (!d || d.id !== partId) return
    if (phase === 'end') drag.current = null
    if (Math.abs(delta) < 0.5) return
    const first = !d.pushed
    d.pushed = true
    commit(p => ({ ...p, intent: write(p.intent, d.y + delta) }), first ? 'new' : 'join')
  })

  const download = (type: 'project' | 'cuts' | 'shopping') => {
    const name = fileSlug(project.name)
    if (type === 'project') saveDownload(name + '.boardform.json', JSON.stringify(project, null, 2) + '\n', 'application/json')
    else if (enabled) saveDownload(name + '-' + type + '.csv', type === 'cuts' ? cutCSV(design, status) : shopCSV(design, status), 'text/csv;charset=utf-8')
    setExportOpen(false)
  }
  const importFile = async (file?: File) => {
    if (!file) return
    try {
      if (file.size > 1024 * 1024) throw new Error('size')
      replace(readProject(await file.text()))
      setConversion(null)
      setSelected('')
      setBay(0)
      setInvalid({})
      setMessage('Project imported.')
    } catch {
      setMessage('This file could not be imported. Choose a project saved from Boardform (a .boardform.json file under 1 MB).')
    }
    setExportOpen(false)
    if (importInput.current) importInput.current.value = ''
  }
  /** The print layout is built only when it is about to be printed: the plan, or a sheet from the build pack. */
  const printAs = useEvent((kind: 'plan' | 'labels' | 'cutting') => {
    setExportOpen(false)
    flushSync(() => setPrinting(kind))
    window.print()
  })
  const print = useEvent(() => printAs('plan'))
  const openPack = useEvent(() => {
    setBuildOpen(false)
    setPackOpen(true)
  })
  const closePack = useEvent(() => setPackOpen(false))
  const openBuild = useEvent(() => {
    setPackOpen(false)
    setBuildOpen(true)
  })
  const closeBuild = useEvent(() => setBuildOpen(false))
  /** Copy a link that opens this project. Without clipboard access the link goes to the address bar instead. */
  const shareUrl = useEvent(async () => location.origin + location.pathname + '#' + (await shareHash(project)))
  /** A shorter link to the same project with a note to open in build mode: what the QR code on the bench screen carries. */
  const buildUrl = useEvent(async () => location.origin + location.pathname + '#' + (await compactHash(project)) + '&build')
  const copyLink = useEvent(async (): Promise<'copied' | 'address'> => {
    const url = await shareUrl()
    try {
      await navigator.clipboard.writeText(url)
      return 'copied'
    } catch {
      history.replaceState(null, '', url)
      return 'address'
    }
  })
  const share = async () => {
    setExportOpen(false)
    setMessage(
      (await copyLink()) === 'copied'
        ? 'Link copied. Whoever opens it gets their own copy of this project; nothing is uploaded.'
        : 'The link to this project is now in the address bar. Copy it from there.'
    )
  }
  /** A shared link opens its project as one undo step, so the project that was here is not lost. */
  const openShared = useEvent((shared: Project) => {
    const edited = JSON.stringify(project) !== JSON.stringify(defaultProject)
    replace(shared)
    setConversion(null)
    setSelected('')
    setBay(0)
    setInvalid({})
    setOptionIndex(0)
    foldStart()
    setMessage('Opened a shared project, now saved in this browser.' + (edited ? ' Undo brings back the one you had.' : ''))
  })

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const editing = e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)
      if (e.key === 'Escape' && !editing) {
        setExportOpen(false)
        setConversion(null)
      }
      if (!(e.metaKey || e.ctrlKey) || editing) return
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) stepForward()
        else stepBack()
      }
      if (e.key.toLowerCase() === 'y') {
        e.preventDefault()
        stepForward()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [stepBack, stepForward])
  useEffect(() => {
    const read = async () => {
      const hash = location.hash
      // `#for=records` opens the start screen on that need, and `#for=records&w=1400&h=1500` on that
      // size as well: the addresses the plan pages link to.
      const query = new URLSearchParams(hash.startsWith('#for=') ? hash.slice(1) : '')
      const asked = needFor(query.get('for') ?? undefined)
      if (asked) {
        history.replaceState(null, '', location.pathname + location.search)
        const side = (key: string, [low, high]: readonly [number, number]) => {
          const mm = Number(query.get(key))
          return Number.isInteger(mm) && mm >= low && mm <= high ? mm : null
        }
        const limits = limitsFor(asked)
        const width = side('w', limits.width)
        const height = side('h', limits.height)
        setStartAsk({ need: asked.id, size: width && height ? { width, height } : undefined })
        home()
        return
      }
      // `#home` is where the logo on the plan pages and the not-found page leads: the start screen.
      if (hash === '#home') {
        history.replaceState(null, '', location.pathname + location.search)
        home()
        return
      }
      if (!hash.startsWith('#p=')) return
      history.replaceState(null, '', location.pathname + location.search)
      try {
        // A link scanned from the bench screen ends in &build and opens straight in build mode.
        const toBuild = hash.endsWith('&build')
        const shared = await readShare(toBuild ? hash.slice(0, -6) : hash)
        if (shared) {
          openShared(shared)
          if (toBuild) setBuildOpen(true)
        }
      } catch {
        setMessage('This link could not be opened. Ask for a new one, or for the project file (Export → Save project file).')
      }
    }
    void read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [openShared, home, setBuildOpen])
  // An undo behind the open pack can leave a design that cannot be built: the pack closes with it.
  useEffect(() => {
    if (pack) return
    setPackOpen(false)
    setBuildOpen(false)
  }, [pack, setBuildOpen])
  useEffect(() => {
    const media = window.matchMedia('print')
    const before = () => flushSync(() => setPrinting(kind => kind || 'plan'))
    const after = () => setPrinting(kind => (media.matches ? kind || 'plan' : false))
    const changed = () => (media.matches ? before() : after())
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    media.addEventListener('change', changed)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
      media.removeEventListener('change', changed)
    }
  }, [])

  const counts = summary(design, holds)
  const caseDrawing = design.intent.form === 'case'
  const kindLabel = kindFor(result.requested.intent.form === intent.form ? result.requested.label : wall ? 'Wall shelves' : 'Open bookcase', need)
  const notice = message || problem
  const conversionPanel = proposed && conversion && (
    <ConversionPanel
      conversion={conversion}
      setConversion={next => {
        setOptionIndex(0)
        setConversion(next)
      }}
      diff={diff}
      intent={intent}
      design={design}
      blocked={!!conditional || !!incomplete.length || !!design.issues.length}
      apply={apply}
    />
  )
  return (
    <div className="app" data-phase={phase}>
      <header className="topbar">
        <Brand home={home} />
        <div className="project-title">
          <h1 className="sr-only">{project.name || 'Untitled project'}</h1>
          <input
            aria-label="Project name"
            maxLength={200}
            value={project.name}
            onChange={e => {
              markTyping()
              metadata({ name: e.target.value })
            }}
            placeholder="Untitled project"
          />
          {kindLabel.toLowerCase() !== project.name.trim().toLowerCase() && <span className="project-kind">{kindLabel}</span>}
          {project.room && <span className="project-room">{project.room}</span>}
        </div>
        <nav className="phases" aria-label="Steps">
          {PHASES.map((p, n) => (
            <button type="button" key={p.id} aria-current={phase === p.id ? 'step' : undefined} onClick={() => setPhase(p.id)}>
              <b>{n + 1}</b>
              <span className="long">{p.label}</span>
              <span className="short">{p.short}</span>
            </button>
          ))}
        </nav>
        <div className="topbar-actions">
          <span className="saved" role="status">
            {saved ? <CloudCheck size={15} /> : <CloudOff size={15} />}
            <span>{saved ? 'Saved on this device' : 'Not saved on this device'}</span>
          </span>
          <div className="history-actions" role="group" aria-label="History">
            <button type="button" className="icon-button" aria-label="Undo" title="Undo" onClick={stepBack} disabled={!canUndo}>
              <Undo2 size={17} />
            </button>
            <button type="button" className="icon-button" aria-label="Redo" title="Redo" onClick={stepForward} disabled={!canRedo}>
              <Redo2 size={17} />
            </button>
          </div>
          <div className="unit-switch" role="group" aria-label="Display units">
            <button type="button" aria-pressed={unit === 'mm'} onClick={() => setUnit('mm')}>
              mm
            </button>
            <button type="button" aria-pressed={unit === 'cm'} onClick={() => setUnit('cm')}>
              cm
            </button>
          </div>
          <div className="export-wrap">
            <button
              type="button"
              className="button primary export-button"
              aria-label="Export"
              aria-expanded={exportOpen}
              onClick={() => setExportOpen(!exportOpen)}
            >
              <ArrowDownToLine size={16} />
              <span>Export</span>
              <ChevronDown size={14} />
            </button>
            {exportOpen && (
              <div className="export-menu">
                <button type="button" onClick={() => download('project')}>
                  <FileDown size={17} /> Save project file
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false)
                    importInput.current?.click()
                  }}
                >
                  <Upload size={16} /> Open project file
                </button>
                <button type="button" onClick={() => void share()}>
                  <Link2 size={16} /> Copy share link
                </button>
                <hr />
                <button type="button" disabled={!enabled} onClick={() => download('cuts')}>
                  <ArrowDownToLine size={16} /> Download cut CSV
                </button>
                <button type="button" disabled={!enabled} onClick={() => download('shopping')}>
                  <ArrowDownToLine size={16} /> Download shopping CSV
                </button>
                <button type="button" disabled={!enabled} onClick={print}>
                  <Printer size={16} /> Print A4 plan
                </button>
              </div>
            )}
          </div>
          <input
            ref={importInput}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            tabIndex={-1}
            aria-label="Open project file"
            onChange={e => void importFile(e.target.files?.[0])}
          />
        </div>
      </header>
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button
            type="button"
            className="icon-button"
            onClick={() => {
              setMessage('')
              dismissProblem()
            }}
            aria-label="Dismiss message"
          >
            <X size={15} />
          </button>
        </div>
      )}
      <Welcome open={startOpen} expand={openExamples} collapse={foldStart} choose={start} create={create} unit={unit} ask={startAsk} />
      {phase === 'design' ? (
        <DesignPhase
          project={project}
          result={result}
          change={change}
          setLook={setLook}
          need={need}
          holds={holds}
          unit={unit}
          missing={report}
          fronts={fronts}
          setFronts={setFronts}
          showItems={showItems}
          setShowItems={setShowItems}
          itemWord={itemWord}
          bay={activeBay}
          setBay={setBay}
          convert={convert}
          next={() => setPhase('build')}
          ask={conversionPanel}
        />
      ) : (
        <main className="workspace">
          <ErrorBoundary label="The settings" resetKey={intent}>
            <ControlsPane
              intent={intent}
              room={project.room}
              update={change}
              metadata={metadata}
              updateShelf={updateShelf}
              add={add}
              remove={remove}
              selected={selectedShelf}
              select={select}
              convert={convert}
              openExamples={openExamples}
              unit={unit}
              missing={report}
              design={design}
              bay={activeBay}
              setBay={setBay}
              resolvedBays={result.requested.bayCount || 1}
            />
          </ErrorBoundary>
          <div className="centre">
            <section className="panel stage-panel" ref={stage} aria-label="Live drawing">
              <div className="stage-toolbar">
                <div className="segmented view-tabs" role="group" aria-label="Drawing view">
                  {VIEWS.map(({ id, label, icon: Icon }) => (
                    <button type="button" key={id} onClick={() => setView(id)} aria-pressed={view === id}>
                      <Icon size={14} />
                      {label}
                    </button>
                  ))}
                </div>
                {need && caseDrawing && view === 'assembly' && (
                  <button
                    type="button"
                    className="contents-toggle"
                    title={showItems ? 'Take the ' + itemWord + ' off the shelves in the drawing' : 'Put the ' + itemWord + ' on the shelves in the drawing'}
                    onClick={() => {
                      setShowItems(!showItems)
                      // Behind closed doors the things would not show: the doors open to show them.
                      if (!showItems && fronts === 'closed' && design.doors.length) setFronts('open')
                    }}
                  >
                    {/* The label says what a click does: a first-timer read "Show books" over shelves full of books as broken. */}
                    {showItems ? <EyeOff size={14} /> : <Eye size={14} />}
                    {showItems ? 'Hide ' : 'Show '}
                    {itemWord}
                  </button>
                )}
                {caseDrawing && design.intent.doors !== 'none' && (
                  <div className="front-toolbar">
                    <span id="fronts-label">Fronts</span>
                    <div className="segmented" role="group" aria-labelledby="fronts-label">
                      {(['closed', 'open', 'hidden'] as const).map(s => (
                        <button type="button" key={s} onClick={() => setFronts(s)} aria-pressed={s === fronts}>
                          {s}
                        </button>
                      ))}
                    </div>
                    {design.bays.length > 1 && fronts !== 'hidden' && (
                      <label className="drawing-bay">
                        Access
                        <select aria-label="Preview access to bay" value={drawingBay} onChange={e => setBay(Number(e.target.value))}>
                          {design.bays.map(b => (
                            <option key={b.id} value={b.id}>
                              Bay {b.id + 1}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                )}
              </div>
              <div className="drawing-stage" data-view={view}>
                <span className="stage-label">{VIEW_NAMES[view]}</span>
                {!current && <div className="stage-status">{status}</div>}
                <ErrorBoundary label="The drawing" resetKey={design}>
                  <Drawing
                    interactive
                    design={design}
                    view={view}
                    fronts={fronts}
                    selected={highlight}
                    onSelect={select}
                    outline={outline}
                    bay={drawingBay}
                    fresh={diff?.added}
                    items={items}
                    onMove={moveShelf}
                  />
                </ErrorBoundary>
                <span className="stage-scale">
                  <Ruler size={13} /> {view === 'assembly' ? 'Drag to turn, scroll to zoom' : unit === 'cm' ? 'Drawing dimensions in mm' : 'mm'}
                </span>
              </div>
              <div className="drawing-caption">
                <span>{chosenPart ? chosenPart.id + ' · ' + chosenPart.label : kindFor(design.label, need)}</span>
                <span>
                  {chosenPart
                    ? unitValue(chosenPart.a) + ' × ' + unitValue(chosenPart.b) + ' × ' + unitValue(chosenPart.t) + ' ' + unit
                    : 'Select a board to inspect'}
                </span>
              </div>
            </section>
            <div className={'overview panel' + (counts.length > 3 ? ' four' : '')} role="group" aria-label="Part summary">
              {counts.map(({ icon: Icon, value, label }) => (
                <div key={label}>
                  <span className="overview-icon">
                    <Icon size={17} />
                  </span>
                  <span>
                    <strong>{value}</strong>
                    <small>{label}</small>
                  </span>
                </div>
              ))}
            </div>
            <nav className="mobile-list" aria-label="On this page">
              <a href="#workshop" className="button">
                Cut list <ArrowDown size={16} />
              </a>
              <a href="#settings" className="button">
                Settings <ArrowDown size={16} />
              </a>
            </nav>
            {pack && <PackCard pack={pack} open={openPack} build={openBuild} />}
            {incomplete.length > 0 && (
              <div className="notice alert" role="status">
                <CircleAlert size={17} />
                <div>
                  <strong>Complete {incomplete.join(', ')}</strong>
                  <p>The preceding numeric result is displayed. Workshop exports are paused.</p>
                </div>
              </div>
            )}
            {whole && (
              <div className="notice whole" role="status">
                <Ruler size={17} />
                <div>
                  <strong>Some boards measure a fraction of a millimetre</strong>
                  <p>
                    {fmt(whole.odd)} mm is hard to mark and cut. At {fmt(whole.width)} mm wide, {fmt(intent.width - whole.width)} mm less, every board is a
                    whole number.
                  </p>
                  <button type="button" className="button" onClick={() => change({ width: whole.width })}>
                    Make it {fmt(whole.width)} mm wide
                  </button>
                </div>
              </div>
            )}
            {conversionPanel}
            {columns && (
              <ColumnsCard
                columns={columns}
                doors={intent.doors}
                choose={bays => change({ bays, bayMode: 'set', scope: intent.scope === 'all' || intent.scope < bays ? intent.scope : 'all' })}
              />
            )}
            {!proposed && wall && intent.shelves.length >= 2 && <FramePrompt convert={convert} />}
            <div aria-live="polite">
              {result.requested.issues.length > 0 && (
                <RepairPanel
                  result={result}
                  option={option}
                  kind={kind}
                  index={optionIndex}
                  setIndex={setOptionIndex}
                  canApply={!conditional && !proposed && !incomplete.length}
                  apply={apply}
                />
              )}
            </div>
            {caseDrawing && design.bays.length > 0 && <Openings design={design} />}
            {!design.issues.length && design.notes.length > 0 && (
              <ul className="drawing-notes">
                {design.notes.map(note => (
                  <li key={note}>
                    <Check size={14} />
                    {note}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <ErrorBoundary label="The workshop lists" resetKey={design}>
            <OutputsPane
              design={design}
              status={status}
              current={current}
              enabled={enabled}
              selected={selection}
              select={select}
              name={project.name}
              tab={tab}
              setTab={setTab}
              unit={unit}
              print={print}
              openPack={pack ? openPack : undefined}
              openBuild={pack ? openBuild : undefined}
              pack={pack}
            />
          </ErrorBoundary>
        </main>
      )}
      <footer className="app-footer">
        <span>Boardform</span>
        <span>
          Free, no sign-up.{' '}
          <a href="https://github.com/raduvlad92/cabinetscutlist/issues" target="_blank" rel="noreferrer">
            Report a problem or suggest a feature
          </a>
        </span>
        <span>Everything stays in this browser</span>
        <nav aria-label="Plans by what they hold">
          {needs.map(
            n =>
              n.page && (
                <a key={n.id} href={'./' + n.page.slug + '/'}>
                  {n.page.label}
                </a>
              )
          )}
        </nav>
      </footer>
      {pack && packOpen && (
        <BuildPack
          design={design}
          name={project.name}
          pack={pack}
          prefs={prefs}
          setPrefs={setPrefs}
          close={closePack}
          home={home}
          build={openBuild}
          holds={holds}
          kind={kindFor(design.label, need)}
          print={printAs}
          share={copyLink}
        />
      )}
      {pack && buildOpen && (
        <BuildMode
          design={design}
          name={project.name}
          pack={pack}
          prefs={prefs}
          close={closeBuild}
          home={home}
          openPack={openPack}
          share={copyLink}
          phoneLink={buildUrl}
        />
      )}
      {enabled && printing === 'plan' && <PrintPlan design={design} name={project.name || 'Untitled project'} room={project.room} status={status} />}
      {pack && printing === 'labels' && <PrintLabels design={design} plan={pack.plan} name={project.name || 'Untitled project'} />}
      {pack && printing === 'cutting' && <PrintCutting design={design} plan={pack.plan} name={project.name || 'Untitled project'} />}
    </div>
  )
}

function summary(d: Design, holds: string) {
  if (d.intent.form === 'wall') {
    const shelves = d.parts.filter(p => p.role === 'Shelf')
    const brackets = d.hardware.filter(h => h.sku.startsWith('10928-'))
    return [
      {
        icon: Layers,
        value: plural(shelves.length, 'wall shelf', 'wall shelves'),
        label: shelves.length ? shelves.map(s => fmt(s.box.y + s.t)).join(', ') + ' mm above the floor' : 'Height above the floor'
      },
      { icon: Grid2X2, value: plural(brackets.length, 'bracket'), label: 'Hold it on the wall' },
      { icon: Ruler, value: fmt(d.intent.material.thickness) + ' mm', label: 'Board thickness' }
    ]
  }
  const even = d.bays.length > 1 && d.bays.every(bay => bay.openings.length === d.bays[0].openings.length)
  return [
    ...(holds ? [{ icon: Package, value: holds.replace(/^about /, '≈ '), label: 'Room for' }] : []),
    // Bays with the same levels are counted once: "4 levels" in each of 3 bays reads better than "12 levels".
    even
      ? { icon: Layers, value: plural(d.levels / d.bays.length, 'level'), label: 'In each of ' + d.bays.length + ' bays' }
      : { icon: Layers, value: plural(d.levels, 'level'), label: 'Storage levels' },
    { icon: Grid2X2, value: plural(d.bays.length, 'bay'), label: plural(d.parts.length, 'board') + ' to cut' },
    d.doors.length
      ? { icon: Box, value: plural(d.doors.length, 'door'), label: d.intent.doors === 'sliding' ? 'Sliding fronts' : 'Hinged fronts' }
      : { icon: Box, value: 'Open shelves', label: 'No doors' }
  ]
}
