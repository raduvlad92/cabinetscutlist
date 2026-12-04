import { z } from 'zod'
import { defaultProject, type Design, type Project } from './model'
import { groupParts } from './workshop'

const metric = z.number().min(-100000).max(100000)
const shelf = z.object({id:z.string().regex(/^S\d{2,6}$/),width:metric,depth:metric,y:metric,fixed:z.boolean().optional(),reuse:z.boolean().optional(),reuseThickness:metric.optional(),cutDepth:metric.optional()})
const mode = z.enum(['manual','target','auto'])
const lock = z.enum(['width','height','depth','bays','levels','doors'])
const index = z.string().regex(/^(?:[0-9]|1[01])$/)
const schema = z.object({
  version:z.literal(2), name:z.string().max(200), room:z.string().max(200),
  intent:z.object({
    form:z.enum(['wall','case']),width:metric,height:metric,depth:metric,shelves:z.array(shelf).max(100),spacing:metric,nextId:z.number().int().min(1).max(999999),
    bays:metric, bayMode:z.enum(['auto','set']), mode, levels:metric, back:z.boolean(), doors:z.enum(['none','hinged','sliding']),scope:z.union([z.literal('all'),z.number().int().min(0).max(11)]),
    handing:z.enum(['left','right']),leaves:z.union([z.literal('auto'),z.literal(1),z.literal(2)]),slidingMount:z.enum(['auto','continuous','partitioned']),
    locks:z.array(lock).max(6),priority:z.union([z.literal('dimensions'),lock]),
    bayRules:z.record(index,z.object({
      mode:mode.optional(),levels:metric.optional(),omit:z.array(z.string().max(12)).max(100).optional(),itemHeight:metric.optional(),
      positions:z.record(z.string().regex(/^S\d{2,6}$/),metric).optional()
    })),
    space:z.object({width:metric,height:metric,depth:metric,swing:metric}),
    material:z.object({name:z.string().max(80),thickness:metric,back:metric,density:metric,stockLength:metric,stockWidth:metric,grain:z.boolean(),edge:metric,kerf:metric,trim:metric}),
    rules:z.object({span:metric,wallSpan:metric,overhang:metric,load:metric,fit:metric,itemHeight:metric,hand:metric,itemDepth:metric,access:metric,grid:metric,
      brace:z.enum(['rail','wall']),substrate:z.enum(['unknown','timber']),doorWidth:metric,increment:metric})
  })
}).refine(p => new Set(p.intent.shelves.map(s=>s.id)).size===p.intent.shelves.length &&
  p.intent.shelves.every(s=>Number(s.id.slice(1))<p.intent.nextId),{message:'Shelf IDs must be unique and precede the next ID.'})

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
export function initialProject(): Project {
  try {
    const stored=localStorage.getItem(storageKey)
    if (stored) return readProject(stored)
  } catch { return defaultProject }
  return defaultProject
}
export function saveDownload(name: string, data: string, type: string) {
  const url=URL.createObjectURL(new Blob([data],{type}))
  const anchor=document.createElement('a')
  anchor.href=url
  anchor.download=name
  anchor.click()
  setTimeout(()=>URL.revokeObjectURL(url), 2000)
}
export const fileSlug = (name:string) => name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'boardform'
type Cell = string | number
const cell = (v:Cell) => typeof v==='number' ? String(v) : '"'+(/^[=+@-]/.test(v)?"'":'')+v.replaceAll('"','""')+'"'
const csv = (rows:Cell[][]) => rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n'

export function cutCSV(d: Design, status: string) {
  return csv([['Status','Part IDs','Bay','Role','Description','Material','Thickness mm','Quantity','Finished length mm','Finished width mm','Saw blank length mm','Saw blank width mm','Grain','Edge treatment','Machining / reference','Action'],
    ...groupParts(d.parts).map(({part:p,ids,bays,label})=>[status,ids.join(' / '),bays.map(b=>b+1).join(' / '),p.role,label,p.material,p.t,ids.length,p.a,p.b,p.blankA,p.blankB,p.grain,p.edges,p.drilling,p.existing?'Reuse':'Cut'])])
}
export function shopCSV(d: Design, status: string) {
  return csv([['Status','SKU','Item','Required','Supplied by kits','Pack size','Packs to buy','Units','Notes','Quantity rule'],
    ...d.purchases.map(p=>[status,p.sku,p.name,p.required,p.supplied,p.pack,p.packs,p.unit,p.note??'',p.rule??'']),
    ...d.runs.map(r=>[status,'TRACK CUT','Run '+r.id+' · cut '+r.length+' mm',4,4,'',0,'pc','Two upper and two lower profiles from the kit.',''])])
}
