import '@fontsource/dm-sans/latin-400.css'
import '@fontsource/dm-sans/latin-500.css'
import '@fontsource/dm-sans/latin-600.css'
import '@fontsource/dm-sans/latin-700.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import { ArrowDown, ArrowDownToLine, ArrowRight, Box, Check, SquareDashedBottom, ChevronDown, CircleAlert, Cloud, Columns2, Cuboid, FileDown, Grid2X2, Layers, PanelTop, Printer, Redo2, Ruler, Undo2, Upload, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Controls, type Unit } from './Controls'
import { Drawing, type Fronts, type View } from './Drawing'
import { Outputs, PrintPlan, type OutputTab } from './Outputs'
import { addShelf, fmt, frameProject, type Design, type Intent, type Project, type Shelf, type Style } from './model'
import { cutCSV, fileSlug, initialProject, readProject, saveDownload, shopCSV, storageKey } from './project'
import { solve } from './solver'
import './styles.css'

type History = {before:Project[]; current:Project; after:Project[]}
const plural = (n:number,s:string,p=s+'s')=>n+' '+(n===1?s:p)
function App() {
  const [history,setHistory]=useState<History>(()=>({before:[],current:initialProject(),after:[]}))
  const project=history.current
  const intent=project.intent
  const [unit,setUnit]=useState<Unit>('mm')
  const [view,setView]=useState<View>('assembly')
  const [fronts,setFronts]=useState<Fronts>('closed')
  const [tab,setTab]=useState<OutputTab>('cuts')
  const [selected,setSelected]=useState('')
  const [bay,setBay]=useState(0)
  const [invalid,setInvalid]=useState<Record<string,string>>({})
  const [optionIndex,setOptionIndex]=useState(0)
  const [exportOpen,setExportOpen]=useState(false)
  const [message,setMessage]=useState('')
  const [saved,setSaved]=useState(true)
  const [conversion,setConversion]=useState<{doors:Style;reuse:boolean}|null>(null)
  const importInput=useRef<HTMLInputElement>(null)
  const drawingRef=useRef<HTMLElement>(null)
  const commit=useCallback((change:(p:Project)=>Project)=>{
    setHistory(h=>{
      const next=change(h.current)
      if(JSON.stringify(next)===JSON.stringify(h.current))return h
      return {before:[...h.before.slice(-79),h.current],current:next,after:[]}
    })
    setOptionIndex(0)
  },[])
  const update=(patch:Partial<Intent>)=>commit(p=>({...p,intent:{...p.intent,...patch}}))
  const metadata=(patch:Partial<Project>)=>commit(p=>({...p,...patch}))
  const undo=useCallback(()=>{
    setHistory(h=>h.before.length?{before:h.before.slice(0,-1),current:h.before.at(-1)!,after:[h.current,...h.after]}:h)
    setOptionIndex(0);setConversion(null)
  },[])
  const redo=useCallback(()=>{
    setHistory(h=>h.after.length?{before:[...h.before,h.current],current:h.after[0],after:h.after.slice(1)}:h)
    setOptionIndex(0);setConversion(null)
  },[])
  useEffect(()=>{
    try {localStorage.setItem(storageKey,JSON.stringify(project));setSaved(true)}
    catch {setSaved(false)}
  },[project])
  useEffect(()=>{
    const handler=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){setExportOpen(false);setConversion(null)}
      if(!(e.metaKey||e.ctrlKey)||(e.target instanceof HTMLElement&&['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)))return
      if(e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)redo();else undo()}
      if(e.key.toLowerCase()==='y'){e.preventDefault();redo()}
    }
    window.addEventListener('keydown',handler)
    return ()=>window.removeEventListener('keydown',handler)
  },[undo,redo])
  const report=useCallback((id:string,label:string|null)=>setInvalid(previous=>{
    if(label===null&&!(id in previous)||previous[id]===label)return previous
    const next={...previous};if(label===null)delete next[id];else next[id]=label
    return next
  }),[])
  const wall=intent.form==='wall'
  const proposed=useMemo(()=>conversion&&wall ? frameProject(intent,conversion.doors,conversion.reuse):null,[intent,conversion,wall])
  const result=useMemo(()=>solve(proposed??intent),[proposed,intent])
  const wallDesign=useMemo(()=>proposed?solve(intent).requested:null,[proposed,intent])
  const incomplete=Object.values(invalid)
  const alternative=result.options[optionIndex]??result.options[0]
  const conditional=!alternative ? (result.conditional[optionIndex]??result.conditional[0]):undefined
  const option=alternative??conditional
  const design=option?.design??result.requested
  const status=incomplete.length?'Previous numeric result':proposed?'Conversion preview'+(alternative?' · Closest option':conditional?' · Conditional option':''):alternative?'Closest option':conditional?'Conditional option':design.issues.length?'Requested outline':'Current design'
  const enabled=!incomplete.length&&!conditional&&!proposed&&!design.issues.length
  const selection=(design.parts.some(p=>p.id===selected)?selected:'')||design.parts.find(p=>p.role==='Shelf')?.id||''
  const chosenPart=design.parts.find(p=>p.id===selection)
  const selectedShelf=intent.shelves.find(s=>s.id===(chosenPart?.shelfId??selected))??intent.shelves[0]
  const activeBay=Math.max(0,Math.min(bay,Math.max(1,intent.bayMode==='auto'?result.requested.bayCount:Math.min(12,Math.floor(intent.bays)))-1))
  const drawingBay=Math.min(bay,Math.max(0,design.bays.length-1))
  const select=(id:string)=>{
    const part=design.parts.find(p=>p.id===id)
    if (part?.bay!==null&&part?.bay!==undefined) setBay(part.bay)
    setSelected(id)
    if(part?.role==='Door'&&fronts==='hidden')setFronts('closed')
  }
  const updateShelf=(id:string,patch:Partial<Shelf>)=>update({shelves:intent.shelves.map(s=>s.id===id?{...s,...patch}:s)})
  const drag=useRef<{id:string;y:number;pushed:boolean}|null>(null)
  /** Drag or arrow-key a shelf in the front or side view. A whole drag is one undoable change. */
  const moveShelf=(partId:string,delta:number,phase:'start'|'move'|'end'|'step')=>{
    const part=result.requested.parts.find(p=>p.id===partId)
    const shelf=intent.shelves.find(s=>s.id===part?.shelfId)
    if(!part||!shelf||proposed||option||shelf.reuse&&!wall)return
    const bayIndex=part.bay??0
    const rule=intent.bayRules[bayIndex]
    if(!wall&&(rule?.mode??intent.mode)!=='manual')return
    const perBay=!wall&&result.requested.bayCount>1
    const read=(i:Intent)=>{const s=i.shelves.find(s=>s.id===shelf.id)!;return perBay?i.bayRules[bayIndex]?.positions?.[shelf.id]??s.y:s.y}
    const write=(p:Project,y:number):Project=>{
      const i=p.intent,t=i.material.thickness,grid=i.rules.grid
      const snapped=!wall&&grid>0&&!shelf.fixed?Math.round(t+grid*Math.round((y-t)/grid)):Math.round(y)
      if(!perBay)return {...p,intent:{...i,shelves:i.shelves.map(s=>s.id===shelf.id?{...s,y:snapped}:s)}}
      const r=i.bayRules[bayIndex]??{}
      return {...p,intent:{...i,bayRules:{...i.bayRules,[bayIndex]:{...r,positions:{...r.positions,[shelf.id]:snapped}}}}}
    }
    if(phase==='step'){commit(p=>write(p,read(p.intent)+delta));return}
    if(phase==='start'){drag.current={id:partId,y:read(intent),pushed:false};return}
    const d=drag.current
    if(!d||d.id!==partId)return
    if(phase==='end')drag.current=null
    if(Math.abs(delta)<0.5)return
    const first=!d.pushed
    d.pushed=true
    setHistory(h=>{
      const next=write(h.current,d.y+delta)
      return first?{before:[...h.before.slice(-79),h.current],current:next,after:[]}:{...h,current:next}
    })
  }
  const remove=(id:string)=>{update({shelves:intent.shelves.filter(s=>s.id!==id)});setSelected('')}
  const add=(id?:string)=>{
    if(intent.shelves.length>=100)return
    const source=intent.shelves.find(s=>s.id===id)
    const next=addShelf(intent,source)
    if(!wall){
      const added=next.shelves.at(-1)!
      const levels=[intent.material.thickness,...intent.shelves.map(s=>s.y).filter(y=>y>intent.material.thickness&&y<intent.height-intent.material.thickness).sort((a,b)=>a-b),intent.height-intent.material.thickness]
      let best=0
      for(let n=1;n<levels.length-1;n++)if(levels[n+1]-levels[n]>levels[best+1]-levels[best])best=n
      added.y=Math.round((levels[best]+levels[best+1]+intent.material.thickness)/2)
    }
    update(next);setSelected(next.shelves.at(-1)!.id)
  }
  const convert=(doors:Style)=>{
    setConversion({doors,reuse:false});setOptionIndex(0);setFronts('closed')
    if(window.innerWidth<780) requestAnimationFrame(()=>drawingRef.current?.scrollIntoView({behavior:'smooth',block:'start'}))
  }
  const apply=()=>{
    if(conditional||incomplete.length||design.issues.length)return
    update(design.intent);setConversion(null);setOptionIndex(0)
  }
  const download=(type:'project'|'cuts'|'shopping')=>{
    const name=fileSlug(project.name)
    if(type==='project') saveDownload(name+'.boardform.json',JSON.stringify(project,null,2)+'\n','application/json')
    else if(enabled) saveDownload(name+'-'+type+'.csv',type==='cuts'?cutCSV(design,status):shopCSV(design,status),'text/csv;charset=utf-8')
    setExportOpen(false)
  }
  const importFile=async(file?:File)=>{
    if(!file)return
    try{
      if(file.size>1024*1024)throw new Error('size')
      const p=readProject(await file.text())
      commit(()=>p);setConversion(null);setSelected('');setBay(0);setInvalid({});setMessage('Project imported.')
    }catch{setMessage('Could not import this file. Choose a valid Boardform version 1 JSON project.')}
    setExportOpen(false)
    if(importInput.current)importInput.current.value=''
  }
  const counts=summary(design)
  const diff=proposed&&wallDesign?conversionDiff(wallDesign,design):null
  const caseDrawing=design.intent.form==='case'
  const outline=option?result.requested:undefined
  const unitValue=(n:number)=>fmt(unit==='cm'?n/10:n)
  return <>
    <header className="app-header">
      <div className="header-inner">
        <div className="brand"><span className="brand-mark"><Box size={22} strokeWidth={1.9}/></span><span>boardform<small>Shelf & cabinet configurator</small></span></div>
        <div className="header-right"><span className="saved"><Cloud size={15}/>{saved?'Saved on this device':'Autosave unavailable'}</span><div className="header-divider"/><div className="unit-switch" aria-label="Display units"><button aria-pressed={unit==='mm'} onClick={()=>setUnit('mm')}>mm</button><button aria-pressed={unit==='cm'} onClick={()=>setUnit('cm')}>cm</button></div></div>
      </div>
    </header>
    <main className="app-shell">
      <div className="project-bar">
        <div className="project-left"><h1><input aria-label="Project name" maxLength={200} value={project.name} onChange={e=>metadata({name:e.target.value})} placeholder="Untitled project"/></h1><div className="project-meta"><span className="project-kind"><i/>{result.requested.intent.form===intent.form?result.requested.label:wall?'Wall shelves':'Open bookcase'}</span>{project.room&&<span>{project.room}</span>}</div></div>
        <div className="project-actions">
          <div className="history-actions"><button className="icon-button" aria-label="Undo" title="Undo" onClick={undo} disabled={!history.before.length}><Undo2 size={18}/></button><button className="icon-button" aria-label="Redo" title="Redo" onClick={redo} disabled={!history.after.length}><Redo2 size={18}/></button></div>
          <div className="export-wrap"><button className="button primary export-button" aria-expanded={exportOpen} onClick={()=>setExportOpen(!exportOpen)}><ArrowDownToLine size={16}/><span>Export</span><ChevronDown size={14}/></button>
            {exportOpen&&<div className="export-menu"><button onClick={()=>download('project')}><FileDown size={17}/> Save project JSON</button><button onClick={()=>{setExportOpen(false);importInput.current?.click()}}><Upload size={16}/> Import project JSON</button><hr/><button disabled={!enabled} onClick={()=>download('cuts')}><ArrowDownToLine size={16}/> Download cut CSV</button><button disabled={!enabled} onClick={()=>download('shopping')}><ArrowDownToLine size={16}/> Download shopping CSV</button><button disabled={!enabled} onClick={()=>{setExportOpen(false);window.print()}}><Printer size={16}/> Print A4 plan</button></div>}
          </div>
          <input ref={importInput} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label="Import Boardform file" onChange={e=>void importFile(e.target.files?.[0])}/>
        </div>
      </div>
      {message&&<div className="toast" role="status">{message}<button className="icon-button" onClick={()=>setMessage('')} aria-label="Dismiss message"><X size={15}/></button></div>}
      <div className="workspace">
        <Controls project={project} update={update} metadata={metadata} updateShelf={updateShelf} add={add} remove={remove} selected={selectedShelf} select={select} convert={convert} unit={unit} missing={report} design={design} bay={activeBay} setBay={setBay} resolvedBays={result.requested.bayCount||1}/>
        <div className="centre">
          <section className="panel drawing-panel" ref={drawingRef}>
            <div className="drawing-toolbar">
              <div className="drawing-heading"><span className="pane-icon"><Cuboid size={18}/></span><div><h2>Live drawing</h2><p>Updates as you edit</p></div></div>
              <div className="segmented view-tabs" aria-label="Drawing view">
                {([{id:'assembly',label:'3D',icon:Box},{id:'front',label:'Front',icon:PanelTop},{id:'side',label:'Side',icon:Columns2},{id:'plan',label:'Plan',icon:SquareDashedBottom}] as const).map(({id,label,icon:Icon})=><button key={id} onClick={()=>setView(id)} aria-pressed={view===id}><Icon size={14}/>{label}</button>)}
              </div>
            </div>
            {caseDrawing&&design.intent.doors!=='none'&&<div className="front-toolbar"><span>Fronts</span><div className="segmented" aria-label="Front visibility">{(['closed','open','hidden'] as const).map(s=><button key={s} onClick={()=>setFronts(s)} aria-pressed={s===fronts}>{s}</button>)}</div>
              {design.bays.length>1&&fronts!=='hidden'&&<label className="drawing-bay">Access <select aria-label="Preview access to bay" value={drawingBay} onChange={e=>setBay(Number(e.target.value))}>{design.bays.map(b=><option key={b.id} value={b.id}>Bay {b.id+1}</option>)}</select></label>}
            </div>}
            <div className="drawing-stage">
              <div className="stage-label"><i/> {view==='assembly'?'ISOMETRIC':view==='front'?'FRONT ELEVATION':view==='side'?'SIDE SECTION':'PLAN'}</div>
              {status!=='Current design'&&<div className="stage-status">{status}</div>}
              <Drawing design={design} view={view} fronts={fronts} selected={selection} onSelect={select} outline={outline} bay={drawingBay} fresh={diff?.added} onMove={moveShelf}/>
              <div className="stage-scale"><Ruler size={13}/> {unit==='cm'?'Drawing dimensions in mm':'mm'}</div>
            </div>
            <div className="drawing-caption"><span><i/>{chosenPart?chosenPart.id+' · '+chosenPart.label:design.label}</span><span>{chosenPart?unitValue(chosenPart.a)+' × '+unitValue(chosenPart.b)+' × '+unitValue(chosenPart.t)+' '+unit:'Select a board to inspect'}</span></div>
          </section>
          <div className="overview panel" aria-label="Part summary">
            {counts.map(({icon:Icon,value,label})=><div key={label}><span className="overview-icon"><Icon size={17}/></span><span><strong>{value}</strong><small>{label}</small></span></div>)}
          </div>
          <a href="#workshop" className="button mobile-list">Cut list and shopping <ArrowDown size={16}/></a>
          {incomplete.length>0&&<div className="notice alert" role="status"><CircleAlert size={17}/><div><strong>Complete {incomplete.join(', ')}</strong><p>The preceding numeric result is displayed. Workshop exports are paused.</p></div></div>}
          {proposed&&conversion&&<section className="panel conversion">
            <div className="conversion-heading"><div><h3>{conversion.doors==='none'?'Bookcase preview':'Cabinet preview'}</h3><p>The original wall shelves are retained until you apply the frame.</p></div><button className="icon-button" onClick={()=>setConversion(null)} aria-label="Close conversion preview"><X size={17}/></button></div>
            {conversion.doors!=='none'&&<div className="segmented" aria-label="Conversion fronts">{(['hinged','sliding'] as const).map(doors=><button key={doors} aria-pressed={conversion.doors===doors} onClick={()=>{setOptionIndex(0);setConversion({...conversion,doors})}}>{doors} fronts</button>)}</div>}
            <div className="conversion-choices">
              <button className="button" aria-pressed={!conversion.reuse} onClick={()=>{setOptionIndex(0);setConversion({...conversion,reuse:false})}}>Keep outside width</button>
              <button className="button" aria-pressed={conversion.reuse} onClick={()=>{setOptionIndex(0);setConversion({...conversion,reuse:true})}}>Reuse my existing boards</button>
            </div>
            {diff&&<dl className="conversion-delta">
              <div><dt>Adds</dt><dd>{diff.parts.join(' · ')||'No new panels'}</dd></div>
              {diff.supports.length>0&&<div><dt>Supports</dt><dd>{diff.supports.join(' · ')}</dd></div>}
              {diff.replaced&&<div><dt>Replaces</dt><dd>{diff.replaced}</dd></div>}
            </dl>}
            <ul className="board-deltas">{intent.shelves.slice(0,12).map(s=>{
              const p=design.parts.find(p=>p.id===s.id)
              const lowest=Math.min(...intent.shelves.map(x=>x.y))
              return <li key={s.id}><strong>{s.id}</strong> {fmt(s.width)} × {fmt(s.depth)} mm <ArrowRight size={13}/> {p?fmt(p.a)+' × '+fmt(p.b)+' mm'+(p.existing?' · reused as cut':' · recut')+' · '+(s.y===lowest?'lowest shelf':fmt(s.y-lowest)+' mm above the lowest'):'Check constraints'}</li>
            })}</ul>
            <div className="conversion-footer"><button className="button" onClick={()=>setConversion(null)}>Keep wall shelves</button><button className="button primary" disabled={!!conditional||!!incomplete.length||!!design.issues.length} onClick={apply}>Apply {conversion.doors==='none'?'bookcase':'cabinet'}</button></div>
          </section>}
          {!proposed&&wall&&intent.shelves.length>=2&&<section className="panel suggestion"><span className="suggestion-icon"><Grid2X2 size={20}/></span><div><h3>Build around your shelves</h3><p>Preview a frame with your current boards.</p><div><button className="button" onClick={()=>convert('none')}>Make a bookcase <ArrowRight size={14}/></button><button className="button" onClick={()=>convert('hinged')}>Make a cabinet <ArrowRight size={14}/></button></div></div></section>}
          {result.requested.issues.length>0&&<section className="panel repair" aria-label="Design constraints">
            <div className="repair-heading"><span className="pane-icon"><CircleAlert size={17}/></span><div><h3>{alternative?'Closest option':conditional?'Conditional options':'Adjust the request'}</h3><p>{conditional?'The current locks exclude a buildable option.':'Closest within the supported construction methods.'}</p></div></div>
            <ul className="issues">{result.requested.issues.map((issue,n)=><li key={n}><strong>{issue.part}</strong> · {typeof issue.actual==='number'?fmt(issue.actual):issue.actual}{issue.unit?' '+issue.unit:''} <span> / limit {issue.limit}{typeof issue.limit==='number'&&issue.unit?' '+issue.unit:''}</span><small>{issue.reason}</small></li>)}</ul>
            {(result.options.length>1||result.conditional.length>1)&&<div className="repair-options">{(alternative?result.options:result.conditional).map((o,n)=><button className="button" key={n} aria-pressed={n===optionIndex} onClick={()=>setOptionIndex(n)}>{alternative?n===0?'Closest option':'Alternative '+n:'Release '+o.released.join(' + ')}</button>)}</div>}
            {option&&<>
              {conditional&&<p className="hint">Release {option.released.join(' and ')} to make these changes available.</p>}
              <table className="changes"><thead><tr><th>Change</th><th>Requested</th><th>Preview</th></tr></thead><tbody>{option.changes.map(c=><tr key={c.key}><td>{c.key}</td><td>{c.from} {c.unit}</td><td>{c.to} {c.unit}</td></tr>)}</tbody></table>
              {!conditional&&!proposed&&<button className="button primary" disabled={!!incomplete.length} onClick={apply}><Check size={15}/> Use this option</button>}
            </>}
          </section>}
          {caseDrawing&&design.bays.length>0&&<details className="panel bay-summary"><summary>Clear openings <ChevronDown size={15}/></summary><div>{design.bays.map(b=><p key={b.id}><strong>Bay {b.id+1}</strong> · {fmt(b.width)} mm wide · {b.openings.map(o=>fmt(o.height)+' × '+fmt(o.depth)).join(', ')} mm (height × depth){b.access!==undefined?' · '+fmt(b.access)+' mm accessible':''}</p>)}</div></details>}
          {!design.issues.length&&design.notes.map(note=><p className="drawing-note" key={note}><Check size={14}/>{note}</p>)}
        </div>
        <Outputs design={design} status={status} enabled={enabled} selected={selection} select={select} name={project.name} tab={tab} setTab={setTab} unit={unit}/>
      </div>
      <footer className="app-footer"><span><Box size={15}/> Boardform</span><span>{design.provisional[0]??'Workshop drawings and cut dimensions'}</span><span>Local workspace</span></footer>
    </main>
    {enabled&&<PrintPlan design={design} name={project.name||'Untitled project'} room={project.room} status={status}/>}
  </>
}
/** What a frame conversion adds, replaces and keeps, read from the two resolved designs. */
function conversionDiff(before:Design,after:Design){
  const had=new Set(before.parts.map(p=>p.id))
  const added=after.parts.filter(p=>!had.has(p.id)&&!(p.shelfId&&had.has(p.shelfId)))
  const byRole=new Map<string,string[]>()
  for(const p of added)byRole.set(p.role,[...byRole.get(p.role)??[],p.id])
  const names:Record<string,[string,string]>={Side:['side','sides'],Top:['top','tops'],Base:['base','bases'],Divider:['divider','dividers'],Back:['back','backs'],'Brace rail':['rear brace rail','rear brace rails'],Door:['door leaf','door leaves'],Shelf:['shelf','shelves']}
  const count=(d:Design,test:(sku:string)=>boolean)=>d.hardware.filter(h=>test(h.sku)).length
  const supports=[[count(after,s=>s==='SHELF-ANGLE'),'corner angles'],[count(after,s=>s==='PIN-5'),'shelf pins'],[count(after,s=>s==='71B3750'),'hinges'],[count(after,s=>s==='9111010'),'sliding kits'],[count(after,s=>s==='ANTI-TIP'),'wall restraints']] as const
  const brackets=before.hardware.filter(h=>h.sku.startsWith('10928-'))
  return {
    added:added.map(p=>p.id),
    parts:[...byRole].map(([role,ids])=>ids.join(', ')+' '+names[role][ids.length===1?0:1]),
    supports:supports.filter(([n])=>n>0).map(([n,label])=>n+' '+label),
    replaced:brackets.length?brackets.length+' wall brackets ('+[...new Set(brackets.map(b=>b.sku))].join(', ')+') and their '+count(before,s=>s.startsWith('WALL-'))+' wall fixings':'',
  }
}
function summary(d:Design){
  if(d.intent.form==='wall'){
    const shelves=d.parts.filter(p=>p.role==='Shelf')
    const brackets=d.hardware.filter(h=>h.sku.startsWith('10928-'))
    return [{icon:Layers,value:plural(shelves.length,'wall shelf','wall shelves'),label:shelves.length?shelves.map(s=>fmt(s.box.y+s.t)).join(', ')+' mm elevation':'Shelf elevations'}, {icon:Grid2X2,value:plural(brackets.length,'bracket'),label:'Wall supports'}, {icon:Ruler,value:fmt(d.intent.material.thickness)+' mm',label:'Board thickness'}]
  }
  return [{icon:Layers,value:plural(d.levels,'level'),label:'Storage levels'},{icon:Grid2X2,value:plural(d.bays.length,'bay'),label:plural(d.parts.length,'board')},{icon:Box,value:plural(d.doors.length,'leaf','leaves'),label:'Door fronts'}]
}
createRoot(document.getElementById('root')!).render(<App/>)
