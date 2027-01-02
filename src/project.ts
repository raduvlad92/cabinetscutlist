import { z } from 'zod'
import { KINDS, type ThingKind } from './room'
import { defaultIntent, defaultProject, type Design, type Project } from './model'
import { groupParts } from './workshop'

const metric = z.number().min(-100000).max(100000)
const shelf = z.object({
  id: z.string().regex(/^S\d{2,6}$/),
  width: metric,
  depth: metric,
  y: metric,
  fixed: z.boolean().optional(),
  reuse: z.boolean().optional(),
  reuseThickness: metric.optional(),
  cutDepth: metric.optional()
})
const mode = z.enum(['manual', 'target', 'auto'])
const lock = z.enum(['width', 'height', 'depth', 'bays', 'levels', 'doors'])
const inside = z.enum(['long', 'double', 'mixed', 'shelves'])
const kinds = KINDS.map(k => k.kind) as [ThingKind, ...ThingKind[]]
const colour = z.string().max(40)
/** The measured room. Added within version 2: a project without one stands in no room in particular. */
const site = z.object({
  width: metric,
  measured: z.boolean().optional(),
  height: metric,
  depth: metric,
  left: z.boolean(),
  right: z.boolean(),
  x: metric,
  skirting: z.object({ height: metric, depth: metric, cut: z.boolean() }),
  things: z
    .array(
      z.object({
        id: z.string().regex(/^T\d{1,6}$/),
        kind: z.enum(kinds),
        on: z.enum(['back', 'left', 'right', 'slope']),
        at: metric,
        y: metric,
        width: metric,
        height: metric,
        depth: metric,
        cover: z.boolean(),
        // Added within version 2: a window or door saved before these sits in a wall of the usual thickness.
        wall: metric.optional(),
        set: metric.optional()
      })
    )
    .max(60),
  nextId: z.number().int().min(1).max(999999)
})
const index = z.string().regex(/^(?:[0-9]|1[01])$/)
/** What a project saved before the base existed stands on. Frozen here, so old files and links keep reading the same. */
const FLOOR = { kind: 'floor', height: 100, setback: 25 } as const
const schema = z
  .object({
    version: z.literal(2),
    name: z.string().max(200),
    room: z.string().max(200),
    // Added within version 2. A purpose this version does not know reads as none.
    purpose: z.enum(['clothes', 'books', 'records', 'shoes', 'files', 'pantry', 'custom']).optional().catch(undefined),
    // How it looks in the room. A colour this version does not know falls back to the usual one when it is drawn.
    look: z.object({ body: colour, front: colour, wall: colour, floor: colour }).optional().catch(undefined),
    intent: z.object({
      form: z.enum(['wall', 'case']),
      width: metric,
      height: metric,
      depth: metric,
      shelves: z.array(shelf).max(100),
      spacing: metric,
      nextId: z.number().int().min(1).max(999999),
      bays: metric,
      bayMode: z.enum(['auto', 'set']),
      mode,
      levels: metric,
      back: z.boolean(),
      doors: z.enum(['none', 'hinged', 'sliding']),
      scope: z.union([z.literal('all'), z.number().int().min(0).max(11)]),
      handing: z.enum(['auto', 'left', 'right']),
      leaves: z.union([z.literal('auto'), z.literal(1), z.literal(2)]),
      slidingMount: z.enum(['auto', 'continuous', 'partitioned']),
      locks: z.array(lock).max(6),
      priority: z.union([z.literal('dimensions'), lock]),
      bayRules: z.record(
        index,
        z.object({
          mode: mode.optional(),
          levels: metric.optional(),
          omit: z.array(z.string().max(12)).max(100).optional(),
          itemHeight: metric.optional(),
          inside: inside.optional(),
          positions: z.record(z.string().regex(/^S\d{2,6}$/), metric).optional()
        })
      ),
      space: z.object({ width: metric, height: metric, depth: metric, swing: metric }),
      // Added within version 2: files saved before the ceiling existed read as a flat ceiling, and a slope
      // saved before it could end in a level ceiling reads as one that keeps rising.
      ceiling: z
        .object({
          slope: z.enum(['none', 'back']),
          height: metric,
          from: metric,
          angle: metric,
          gap: metric,
          beyond: z.enum(['level', 'rising']).default('rising'),
          // Added within version 2: files saved before it existed follow the slope.
          top: z.enum(['slope', 'flat']).optional(),
          shelf: metric.optional()
        })
        .default(defaultIntent.ceiling),
      // Added within version 2: files saved before the base existed stand on the floor.
      base: z.object({ kind: z.enum(['floor', 'plinth', 'feet']), height: metric, setback: metric }).default(FLOOR),
      site: site.optional(),
      inside: z.literal('wardrobe').optional(),
      material: z.object({
        name: z.string().max(80),
        thickness: metric,
        back: metric,
        density: metric,
        stockLength: metric,
        stockWidth: metric,
        grain: z.boolean(),
        edge: metric,
        kerf: metric,
        trim: metric
      }),
      rules: z.object({
        span: metric,
        wallSpan: metric,
        overhang: metric,
        load: metric,
        fit: metric,
        itemHeight: metric,
        hand: metric,
        itemDepth: metric,
        access: metric,
        grid: metric,
        brace: z.enum(['rail', 'wall']),
        substrate: z.enum(['unknown', 'timber']),
        doorWidth: metric,
        increment: metric
      })
    })
  })
  .refine(
    p => new Set(p.intent.shelves.map(s => s.id)).size === p.intent.shelves.length && p.intent.shelves.every(s => Number(s.id.slice(1)) < p.intent.nextId),
    { message: 'Shelf IDs must be unique and precede the next ID.' }
  )

export const storageKey = 'boardform-project-v1'
export const PROJECT_VERSION = 2
/** Upgrade older saved files step by step. Version 1 had no bay mode: its bay count was always explicit. */
export function migrate(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const file = data as { version?: unknown; intent?: Record<string, unknown> }
  if (file.version === 1 && file.intent && typeof file.intent === 'object') return { ...file, version: 2, intent: { ...file.intent, bayMode: 'set' } }
  return data
}
export function readProject(json: string): Project {
  return schema.parse(migrate(JSON.parse(json)))
}

/**
 * A project packed into a link: its JSON, deflated where the browser can, after `#p=` in the address.
 * The part after `#` never leaves the browser, so a shared link uploads nothing.
 */
const SHARE = 'p='
const SHARE_LIMIT = 1024 * 1024
const toBase64Url = (bytes: Uint8Array) => {
  let text = ''
  for (const byte of bytes) text += String.fromCharCode(byte)
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}
const fromBase64Url = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
/** Run bytes through a compression stream, giving up past `limit` bytes of output. */
async function pump(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number) {
  const writer = stream.writable.getWriter()
  // A failed write also fails the read below, which is where it is reported.
  writer.write(bytes as BufferSource).catch(() => undefined)
  writer.close().catch(() => undefined)
  const reader = (stream.readable as ReadableStream<Uint8Array>).getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > limit) {
      await reader.cancel()
      throw new Error('size')
    }
    chunks.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.length
  }
  return out
}
/** The address fragment (without `#`) that opens this project. */
export async function shareHash(project: Project): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(project))
  try {
    return SHARE + 'z' + toBase64Url(await pump(json, new CompressionStream('deflate-raw'), SHARE_LIMIT))
  } catch {
    return SHARE + 'j' + toBase64Url(json)
  }
}
/**
 * A shorter link, for a code a phone has to scan: only what differs from a fixed starting project is
 * packed, which makes the code about a third of the size. The starting project is frozen here, apart
 * from the app's own defaults, so a link made today reads the same after those defaults change. A new
 * starting project would get a letter of its own.
 */
const COMPACT_BASE: unknown = JSON.parse(
  '{"version":2,"name":"Untitled project","room":"","intent":{"form":"wall","width":800,"height":1000,"depth":250,"shelves":[{"id":"S01","width":800,"depth":250,"y":1200}],"spacing":320,"nextId":2,"bays":1,"bayMode":"auto","bayRules":{},"mode":"manual","levels":3,"back":false,"doors":"none","scope":"all","handing":"auto","leaves":"auto","slidingMount":"auto","locks":[],"priority":"dimensions","space":{"width":0,"height":0,"depth":0,"swing":0},"ceiling":{"slope":"none","height":2400,"from":600,"angle":45,"gap":10,"beyond":"level"},"material":{"name":"Birch plywood","thickness":18,"back":6,"density":680,"stockLength":2440,"stockWidth":1220,"grain":true,"edge":0,"kerf":3,"trim":5},"rules":{"span":850,"wallSpan":650,"overhang":100,"load":16,"fit":1,"itemHeight":0,"hand":0,"itemDepth":0,"access":0,"grid":0,"brace":"rail","substrate":"unknown","doorWidth":500,"increment":1}}}'
)
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
/** What `value` changes in `base`: objects key by key, anything else whole. Keys that `value` drops are listed under "-". */
function delta(value: unknown, base: unknown): unknown {
  if (!isRecord(value) || !isRecord(base)) return JSON.stringify(value) === JSON.stringify(base) ? undefined : value
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(value)) {
    const change = key in base ? delta(value[key], base[key]) : value[key]
    if (change !== undefined) out[key] = change
  }
  const dropped = Object.keys(base).filter(key => !(key in value))
  if (dropped.length) out['-'] = dropped
  return Object.keys(out).length ? out : undefined
}
/** `base` with a change from `delta` applied. The result is checked like any project file before it is used. */
function patch(base: unknown, change: unknown): unknown {
  if (!isRecord(base) || !isRecord(change)) return change
  const out: Record<string, unknown> = { ...base }
  for (const key of Array.isArray(change['-']) ? change['-'] : []) if (typeof key === 'string') delete out[key]
  for (const [key, next] of Object.entries(change)) if (key !== '-' && key !== '__proto__') out[key] = key in base ? patch(base[key], next) : next
  return out
}
/** The address fragment (without `#`) for a code to scan. Falls back to the full link where the browser cannot deflate. */
export async function compactHash(project: Project): Promise<string> {
  // A case on the floor reads the same without its base, which keeps the code as small as before the base existed.
  const { base, ...rest } = project.intent
  const plain = JSON.stringify(base) === JSON.stringify(FLOOR) ? { ...project, intent: rest } : project
  const change = delta(JSON.parse(JSON.stringify(plain)), COMPACT_BASE) ?? {}
  try {
    return SHARE + 'c' + toBase64Url(await pump(new TextEncoder().encode(JSON.stringify(change)), new CompressionStream('deflate-raw'), SHARE_LIMIT))
  } catch {
    return shareHash(project)
  }
}
/** The project in an address fragment: null when the fragment is not a shared project; throws when it is one that cannot be read. */
export async function readShare(hash: string): Promise<Project | null> {
  const text = hash.replace(/^#/, '')
  if (!text.startsWith(SHARE)) return null
  const kind = text[SHARE.length]
  const bytes = fromBase64Url(text.slice(SHARE.length + 1))
  if (kind !== 'z' && kind !== 'j' && kind !== 'c') throw new Error('format')
  if (bytes.length > SHARE_LIMIT) throw new Error('size')
  const json = new TextDecoder().decode(kind === 'j' ? bytes : await pump(bytes, new DecompressionStream('deflate-raw'), SHARE_LIMIT))
  return readProject(kind === 'c' ? JSON.stringify(patch(COMPACT_BASE, JSON.parse(json))) : json)
}
export const backupKey = storageKey + '-unreadable'
/**
 * The project saved in this browser. A saved project that cannot be read (a newer version, or damaged
 * data) is copied to a backup key before anything overwrites it, and `problem` says so.
 */
export function loadProject(): { project: Project; problem?: string } {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(storageKey)
    if (stored) return { project: readProject(stored) }
  } catch {
    if (!stored) return { project: defaultProject, problem: 'This browser does not allow saving here. Export the project to keep it.' }
    try {
      localStorage.setItem(backupKey, stored)
    } catch {
      /* nothing more can be done */
    }
    return {
      project: defaultProject,
      problem: 'The project saved in this browser could not be read, so a new one was started. The saved data is kept until you make a change.'
    }
  }
  return { project: defaultProject }
}
/** True when every number in a value is finite: a guard against Infinity or NaN entering the project. */
export function finite(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(finite)
  if (value && typeof value === 'object') return Object.values(value).every(finite)
  return true
}
export function saveDownload(name: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export const fileSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'boardform'
type Cell = string | number
// Text that a spreadsheet would run as a formula is prefixed with an apostrophe.
const cell = (v: Cell) => (typeof v === 'number' ? String(v) : '"' + (/^[=+@\-\t\r]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"')
const csv = (rows: Cell[][]) => rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'

export function cutCSV(d: Design, status: string) {
  return csv([
    [
      'Status',
      'Part IDs',
      'Bay',
      'Role',
      'Description',
      'Material',
      'Thickness mm',
      'Quantity',
      'Finished length mm',
      'Finished width mm',
      'Saw blank length mm',
      'Saw blank width mm',
      'Extra cuts',
      'Grain',
      'Edge treatment',
      'Machining / reference',
      'Action'
    ],
    ...groupParts(d.parts).map(({ part: p, ids, bays, label }) => [
      status,
      ids.join(' / '),
      bays.map(b => b + 1).join(' / '),
      p.role,
      label,
      p.material,
      p.t,
      ids.length,
      p.a,
      p.b,
      p.blankA,
      p.blankB,
      p.cut ?? '',
      p.grain,
      p.edges,
      p.drilling,
      p.existing ? 'Reuse' : 'Cut'
    ])
  ])
}
export function shopCSV(d: Design, status: string) {
  return csv([
    ['Status', 'SKU', 'Item', 'Required', 'Supplied by kits', 'Pack size', 'Packs to buy', 'Units', 'Notes', 'Quantity rule'],
    ...d.purchases.map(p => [status, p.sku, p.name, p.required, p.supplied, p.pack, p.packs, p.unit, p.note ?? '', p.rule ?? '']),
    ...d.runs.map(r => [
      status,
      'TRACK CUT',
      'Run ' + r.id + ' · cut ' + r.length + ' mm',
      4,
      4,
      '',
      0,
      'pc',
      'Two upper and two lower profiles from the kit.',
      ''
    ])
  ])
}
