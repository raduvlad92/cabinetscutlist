import { ChevronDown, ChevronsUpDown, Copy, LockKeyhole, Plus, Settings2, Trash2, UnlockKeyhole, X } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { fmt, parseLength, type BayRule, type Design, type Intent, type Lock, type Mode, type Project, type Shelf, type Style } from './model'
import { references, recipe } from './catalogue'

export type Unit = 'mm'|'cm'
type Reporter = (id:string, label:string|null)=>void
type FieldProps = {
  label:string; value:number; onChange:(value:number)=>void; missing:Reporter; unit?:Unit|'kg'|'kg/m³'|'';
  optional?:boolean; lock?:boolean; onLock?:()=>void; children?:ReactNode
}
export function NumberField({label,value,onChange,missing,unit='mm',optional,lock,onLock,children}:FieldProps) {
  const id=useId()
  const [raw,setRaw]=useState<string|null>(null)
  const [error,setError]=useState(false)
  useEffect(()=>()=>missing(id,null),[id,missing])
  const display=optional&&value===0 ? '' : fmt(unit==='cm'?value/10:value)
  const update=(text:string)=>{
    const parsed=optional&&!text.trim() ? 0 :
      ['mm','cm'].includes(unit) ? parseLength(text,unit as Unit) : /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text.trim()) ? Number(text.replace(',','.')) : null
    const valid=parsed!==null&&Number.isFinite(parsed)&&Math.abs(parsed)<=100000
    setRaw(text)
    setError(!valid)
    missing(id,valid?null:label)
    if (valid && parsed!==value) onChange(parsed)
  }
  return <div className="number-field">
    <label htmlFor={id}>{label}{children}</label>
    <div className="field-box">
      <input id={id} inputMode="decimal" autoComplete="off" spellCheck={false} value={raw??display} aria-invalid={error||undefined}
        placeholder={optional?'No limit':undefined}
        onChange={e=>update(e.target.value)}
        onBlur={()=>{if(!error)setRaw(null)}}
        onKeyDown={e=>{
          if (e.key==='Enter') e.currentTarget.blur()
          if (e.key==='Escape') {setRaw(null);setError(false);missing(id,null)}
          if (e.key==='ArrowUp'||e.key==='ArrowDown') { e.preventDefault();update(String(Number(display||0)+(e.key==='ArrowUp'?1:-1))) }
        }}/>
      {unit&&<span>{unit}</span>}
      {onLock&&<button type="button" className={'input-lock'+(lock?' active':'')} aria-label={(lock?'Unlock ':'Lock ')+label} aria-pressed={lock} onClick={onLock} title={(lock?'Unlock ':'Lock ')+label}>{lock?<LockKeyhole size={13}/>:<UnlockKeyhole size={13}/>}</button>}
    </div>
    {error&&<small className="field-error">{raw?.trim()?'Enter a valid number.':'This value is missing.'}</small>}
  </div>
}
function Select({label,value,onChange,children}: {label:string;value:string|number;onChange:(s:string)=>void;children:ReactNode}) {
  return <label className="select-field"><span>{label}</span><span className="select-wrap"><select value={value} onChange={e=>onChange(e.target.value)}>{children}</select><ChevronDown size={14}/></span></label>
}
function Toggle({label,checked,onChange,detail}: {label:string;checked:boolean;onChange:()=>void;detail?:string}) {
  return <label className="toggle-row"><span>{label}{detail&&<small>{detail}</small>}</span><input type="checkbox" checked={checked} onChange={onChange}/><span className="switch"/></label>
}
function FieldGrid({children}: {children:ReactNode}) { return <div className="field-grid">{children}</div> }

type Props = {
  project:Project; update:(patch:Partial<Intent>)=>void; metadata:(patch:Partial<Project>)=>void;
  updateShelf:(id:string,patch:Partial<Shelf>)=>void; add:(id?:string)=>void; remove:(id:string)=>void;
  selected:Shelf|undefined; select:(s:string)=>void; convert:(doors:Style)=>void; unit:Unit; missing:Reporter;
  design:Design; bay:number; setBay:(bay:number)=>void; resolvedBays:number
}
const modes = <><option value="manual">Manual positions</option><option value="target">Target count</option><option value="auto">Auto fit items</option></>
export function Controls({project,update,metadata,updateShelf,add,remove,selected,select,convert,unit,missing,design,bay,setBay,resolvedBays}:Props) {
  const i=project.intent
  const wall=i.form==='wall'
  const [all,setAll]=useState(false)
  const [active,setActive]=useState<'size'|'shelves'|'doors'>('size')
  const toggleLock=(lock:Lock)=>{
    const locks=i.locks.includes(lock)?i.locks.filter(l=>l!==lock):[...i.locks,lock]
    // Locking an Auto bay count fixes the count currently shown.
    update(lock==='bays'&&i.bayMode==='auto'&&!i.locks.includes(lock)?{locks,bayMode:'set',bays:resolvedBays}:{locks})
  }
  const field = (label:string,key:'width'|'height'|'depth'|'bays'|'levels',unitValue:Unit|''=unit) => <NumberField label={label} value={i[key]} onChange={v=>update({[key]:v})} unit={unitValue} missing={missing} lock={i.locks.includes(key)} onLock={()=>toggleLock(key)}/>
  const config=i.bayRules[bay]??{}
  const bayRule=(patch:Partial<BayRule>)=>update({bayRules:{...i.bayRules,[bay]:{...config,...patch}}})
  const bayCount=i.bayMode==='auto'?Math.max(1,resolvedBays):Math.max(1,Math.min(12,Math.floor(i.bays)))
  const chooseStyle=(doors:Style)=> wall&&doors!=='none'?convert(doors):update({doors})
  const moveWall=(patch:Partial<Shelf>)=>{
    if (!selected) return
    if (all) update({shelves:i.shelves.map(s=>({...s,...patch,y:patch.y===undefined?s.y:s.y+patch.y-selected.y}))})
    else updateShelf(selected.id,patch)
  }
  const positions = selected ? config.positions?.[selected.id] ?? selected.y : 0
  const setElevation = (y:number) => {
    if (!selected) return
    if (bayCount>1&&!all) bayRule({positions:{...config.positions,[selected.id]:y}})
    else if (bayCount>1) update({
      shelves:i.shelves.map(s=>s.id===selected.id?{...s,y}:s),
      bayRules:Object.fromEntries(Object.entries(i.bayRules).map(([n,b])=>[n,{...b,positions:Object.fromEntries(Object.entries(b.positions??{}).filter(([id])=>id!==selected.id))}]))
    })
    else updateShelf(selected.id,{y})
  }
  const below=selected?[...i.shelves].filter(s=>s.y<selected.y||s.y===selected.y&&s.id<selected.id).sort((a,b)=>b.y-a.y)[0]:undefined
  const spacingField=selected&&below&&<NumberField label={'Spacing above '+below.id} value={(bayCount>1&&!all?positions:selected.y)-(bayCount>1&&!all?config.positions?.[below.id]??below.y:below.y)} onChange={v=>{
    const base=bayCount>1&&!all?config.positions?.[below.id]??below.y:below.y
    if(wall) update({spacing:v,shelves:i.shelves.map(s=>s.id===selected.id?{...s,y:base+v}:s)})
    else setElevation(base+v)
  }} unit={unit} missing={missing}/>
  const spaceEvenly=()=>{
    const t=i.material.thickness
    const order=[...i.shelves].sort((a,b)=>a.y-b.y)
    const pitch=(i.height-2*t+t)/(order.length+1)
    const ys=new Map(order.map((s,n)=>[s.id,Math.round(t+pitch*(n+1))]))
    update({mode:'manual',shelves:i.shelves.map(s=>({...s,y:ys.get(s.id)!})),bayRules:Object.fromEntries(Object.entries(i.bayRules).map(([n,b])=>[n,{...b,positions:undefined}]))})
  }
  return <aside className="controls panel" aria-label="Project controls" data-active={active}>
    <div className="pane-heading"><span className="pane-icon"><Settings2 size={17}/></span><div><h2>Configure</h2><p>{wall?'Wall shelf dimensions':'Cabinet dimensions and parts'}</p></div></div>
    <div className="controls-content">
      {wall && <>
        {selected && <section className="controls-group">
          <div className="section-title"><h3>Shelf dimensions</h3></div>
          <FieldGrid>
            <NumberField label="Width" value={selected.width} onChange={width=>moveWall({width})} unit={unit} missing={missing}/>
            <NumberField label="Depth" value={selected.depth} onChange={depth=>moveWall({depth})} unit={unit} missing={missing}/>
          </FieldGrid>
          <NumberField label="Mounting height" value={selected.y} onChange={y=>moveWall({y})} unit={unit} missing={missing}/>
          <p className="hint">Measured from the floor to the top of the board.</p>
          {spacingField}
          {i.shelves.length>1&&!below&&<NumberField label="Spacing for the next shelf" value={i.spacing} onChange={spacing=>update({spacing})} unit={unit} missing={missing}/>}
          {i.shelves.length>1&&<Toggle label="Edit all wall shelves" checked={all} onChange={()=>setAll(!all)}/>}
        </section>}
        <section className="controls-group shelf-group">
          <div className="section-title"><h3>Wall shelves</h3><span className="counter">{i.shelves.length}</span></div>
          <div className="shelf-list">
            {i.shelves.map((s,n)=><button key={s.id} className={'shelf-button'+(selected?.id===s.id?' current':'')} onClick={()=>select(s.id)} aria-pressed={selected?.id===s.id}>
              <span className="shelf-figure"><i/><i/></span><span><strong>Shelf {n+1}</strong><small>{s.id} · {fmt(s.y)} mm high</small></span><span className="selection-dot"/>
            </button>)}
          </div>
          <button className="button add-button" disabled={i.shelves.length>=100} onClick={()=>add()}><Plus size={17}/> Add shelf</button>
          {i.shelves.length>1&&selected&&<div className="inline-actions"><button onClick={()=>add(selected.id)}><Copy size={13}/> Duplicate</button><button onClick={()=>remove(selected.id)}><Trash2 size={13}/> Remove</button></div>}
        </section>
      </>}
      {!wall && <>
        <div className="segmented mobile-controls" aria-label="Active controls">
          {(['size','shelves','doors'] as const).map(group=><button key={group} aria-label={'Edit '+group} aria-pressed={active===group} onClick={()=>setActive(group)}>{group}</button>)}
        </div>
        <section className="controls-group case-size">
          <div className="section-title"><h3>Overall dimensions</h3></div>
          <FieldGrid>{field('Overall width','width')}{field('Overall height','height')}</FieldGrid>
          {field('Overall depth','depth')}
          <p className="hint">Finished size with inset fronts closed.</p>
        </section>
        <section className="controls-group case-size">
          <div className="section-title"><h3>Structure</h3><span className="counter">{Math.max(0,bayCount-1)} dividers</span></div>
          <FieldGrid><NumberField label="Bays" value={i.bayMode==='auto'?bayCount:i.bays} onChange={bays=>update({bays,bayMode:'set'})} unit="" missing={missing} lock={i.locks.includes('bays')} onLock={()=>toggleLock('bays')}/><div className="counter-buttons"><button className="button square" aria-label="Remove divider" disabled={bayCount<=1} onClick={()=>update({bays:bayCount-1,bayMode:'set',scope:i.scope!=='all'&&i.scope>=bayCount-1?'all':i.scope})}>−</button><button className="button square" aria-label="Add divider" disabled={bayCount>=12} onClick={()=>update({bays:bayCount+1,bayMode:'set'})}><Plus size={17}/></button></div></FieldGrid>
          <Toggle label="Auto bay count" checked={i.bayMode==='auto'} onChange={()=>update(i.bayMode==='auto'?{bayMode:'set',bays:bayCount}:{bayMode:'auto',locks:i.locks.filter(l=>l!=='bays')})} detail={i.bayMode==='auto'?'Fewest bays within shelf span and door limits':'Dividers as entered'}/>
          <Toggle label="Back panel" checked={i.back} onChange={()=>update({back:!i.back})} detail={i.back?i.material.back+' mm applied plywood':i.rules.brace==='rail'?'Rear bracing rails':'Wall-restraint bracing'}/>
        </section>
        <section className="controls-group case-shelf-controls">
          <div className="section-title"><h3>Shelves</h3><span className="counter">{design.levels} levels</span></div>
          <Select label="Shelf layout" value={i.mode} onChange={mode=>update({mode:mode as Mode})}>{modes}</Select>
          {i.mode==='target'&&field('Levels per bay','levels','')}
          {i.mode==='auto'&&<p className="hint">Auto fits items using Build settings. Default item height is 200 mm.</p>}
          <details className="disclosure bay-controls">
            <summary>Set up a bay <ChevronDown size={15}/></summary>
            <Select label="Active bay" value={Math.min(bay,bayCount-1)} onChange={v=>setBay(Number(v))}>{Array.from({length:bayCount},(_,n)=><option key={n} value={n}>Bay {n+1}</option>)}</Select>
            <Select label="Bay layout" value={config.mode??'global'} onChange={v=>bayRule({mode:v==='global'?undefined:v as Mode,levels:v==='target'?(config.levels??1):undefined})}><option value="global">Follow project</option>{modes}</Select>
            {config.mode==='target'&&<NumberField label="Levels in this bay" value={config.levels??1} onChange={levels=>bayRule({levels})} unit="" missing={missing} lock={i.locks.includes('levels')} onLock={()=>toggleLock('levels')}/>}
            {config.mode==='auto'&&<NumberField label="Item height in this bay" value={config.itemHeight??i.rules.itemHeight??0} onChange={itemHeight=>bayRule({itemHeight})} unit={unit} missing={missing}/>}
            <button className="text-button" onClick={()=>bayRule({mode:'target',levels:1})}>Leave this bay tall</button>
          </details>
          {i.mode==='manual'&&<div className="case-shelves">
            {i.shelves.length>0&&<Select label="Editable shelf" value={selected?.id??i.shelves[0].id} onChange={select}>{i.shelves.map(s=><option value={s.id} key={s.id}>{s.id} · {fmt(s.y)} mm</option>)}</Select>}
            {selected&&<>
              {bayCount>1&&<Toggle label="Edit elevation across bays" checked={all} onChange={()=>setAll(!all)}/>}
              <NumberField label="Shelf elevation" value={bayCount>1&&!all?positions:selected.y} onChange={setElevation} unit={unit} missing={missing}/>
              {spacingField}
              {!selected.reuse&&<>
                <Toggle label="Fixed shelf joints" checked={!!selected.fixed} onChange={()=>updateShelf(selected.id,{fixed:!selected.fixed})}/>
                <details className="disclosure"><summary>Shelf depth override <ChevronDown size={14}/></summary>
                  <NumberField label="Cut depth" value={selected.cutDepth??0} onChange={cutDepth=>updateShelf(selected.id,{cutDepth:cutDepth||undefined})} unit={unit} missing={missing} optional/>
                  <p className="hint">Leave blank to use the available depth.</p>
                </details>
              </>}
              {selected.reuse&&<p className="hint">Reusing {fmt(selected.width)} × {fmt(selected.depth)} mm board.</p>}
              {bayCount>1&&<Toggle label={'Include in bay '+(bay+1)} checked={!config.omit?.includes(selected.id)} onChange={()=>bayRule({omit:config.omit?.includes(selected.id)?config.omit.filter(id=>id!==selected.id):[...config.omit??[],selected.id]})}/>}
              <div className="inline-actions"><button onClick={()=>add(selected.id)}><Copy size={13}/> Duplicate</button><button onClick={()=>remove(selected.id)}><Trash2 size={13}/> Remove</button></div>
            </>}
            <div className="shelf-actions"><button className="button add-button" disabled={i.shelves.length>=100} onClick={()=>add()}><Plus size={16}/> Add shelf</button>{i.shelves.length>1&&<button className="button" onClick={spaceEvenly}>Space evenly</button>}</div>
          </div>}
        </section>
        <section className="controls-group case-doors">
          <div className="section-title"><h3>Doors</h3><button className={'icon-button mini'+(i.locks.includes('doors')?' active':'')} aria-label={(i.locks.includes('doors')?'Unlock':'Lock')+' door style'} aria-pressed={i.locks.includes('doors')} onClick={()=>toggleLock('doors')}>{i.locks.includes('doors')?<LockKeyhole size={15}/>:<UnlockKeyhole size={15}/>}</button></div>
          <div className="segmented doors-tabs" aria-label="Door style">{(['none','hinged','sliding'] as const).map(style=><button key={style} onClick={()=>chooseStyle(style)} aria-pressed={i.doors===style}>{style}</button>)}</div>
          {i.doors!=='none'&&<Select label="Cover" value={i.scope} onChange={v=>update({scope:v==='all'?'all':Number(v)})}><option value="all">Whole front</option>{Array.from({length:bayCount},(_,n)=><option value={n} key={n}>Bay {n+1}</option>)}</Select>}
          {i.doors==='hinged'&&<>
            <Select label="Leaves per opening" value={i.leaves} onChange={v=>update({leaves:v==='auto'?'auto':Number(v) as 1|2})}><option value="auto">Auto</option><option value="1">One leaf</option><option value="2">Two leaves</option></Select>
            <Select label="Single-leaf handing" value={i.handing} onChange={v=>update({handing:v as Intent['handing']})}><option value="left">Left-hinged</option><option value="right">Right-hinged</option></Select>
          </>}
          {i.doors==='sliding'&&i.scope==='all'&&<Select label="Track mounting" value={i.slidingMount} onChange={v=>update({slidingMount:v as Intent['slidingMount']})}><option value="auto">Auto</option><option value="continuous">Continuous track</option><option value="partitioned">One pair per bay</option></Select>}
        </section>
      </>}
      {wall&&<details className="disclosure parts-options"><summary><ChevronsUpDown size={16}/> Parts options <ChevronDown size={15}/></summary><div className="option-stack"><button className="button" onClick={()=>convert('none')}>Make a bookcase</button><button className="button" onClick={()=>convert('hinged')}>Make a cabinet</button><button className="button" onClick={()=>convert('sliding')}>Add sliding fronts</button></div></details>}
      <details className="disclosure settings">
        <summary><Settings2 size={16}/> Build settings <ChevronDown size={15}/></summary>
        <BuildSettings i={i} update={update} unit={unit} missing={missing} room={project.room} changeRoom={room=>metadata({room})} onLock={toggleLock}/>
      </details>
    </div>
  </aside>
}
function BuildSettings({i,update,unit,missing,room,changeRoom,onLock}: {i:Intent;update:(patch:Partial<Intent>)=>void;unit:Unit;missing:Reporter;room:string;changeRoom:(room:string)=>void;onLock:(key:Lock)=>void}) {
  type NumberKeys<T> = { [K in keyof T]: T[K] extends number?K:never }[keyof T]
  const metric = (label:string,group:'material'|'rules'|'space',key:string,unitValue:FieldProps['unit']=unit,optional=false) => {
    const values=i[group] as Record<string,number>
    return <NumberField label={label} value={values[key]} onChange={v=>update({[group]:{...i[group],[key]:v}})} unit={unitValue} missing={missing} optional={optional}/>
  }
  const m = (label:string,key:NumberKeys<Intent['material']>,type?:FieldProps['unit'])=>metric(label,'material',key,type)
  const r = (label:string,key:NumberKeys<Intent['rules']>,type?:FieldProps['unit'])=>metric(label,'rules',key,type)
  const lockNames:Record<Lock,string>={width:'Width',height:i.form==='wall'?'Mounting height':'Height',depth:'Depth',bays:'Bay count',levels:'Shelf count',doors:'Door style'}
  return <div className="build-settings">
    <label className="text-field">Room <input maxLength={200} value={room} placeholder="Optional project label" onChange={e=>changeRoom(e.target.value)}/></label>
    <details className="disclosure"><summary>Measured space <ChevronDown size={14}/></summary>
      <FieldGrid>{metric('Available width','space','width',unit,true)}{metric('Available height','space','height',unit,true)}</FieldGrid>
      <FieldGrid>{metric('Available depth','space','depth',unit,true)}{metric('Swing room','space','swing',unit,true)}</FieldGrid>
    </details>
    <details className="disclosure"><summary>Board material & stock <ChevronDown size={14}/></summary>
      <label className="text-field">Material name <input value={i.material.name} maxLength={80} onChange={e=>update({material:{...i.material,name:e.target.value}})}/></label>
      <FieldGrid>{m('Panel thickness','thickness')}{m('Back thickness','back')}</FieldGrid>
      <FieldGrid>{m('Sheet length','stockLength')}{m('Sheet width','stockWidth')}</FieldGrid>
      <FieldGrid>{m('Saw kerf','kerf')}{m('Edge trim','trim')}</FieldGrid>
      <FieldGrid>{m('Edging thickness','edge')}{m('Density','density','kg/m³')}</FieldGrid>
      <Toggle label="Keep grain direction" checked={i.material.grain} onChange={()=>update({material:{...i.material,grain:!i.material.grain}})}/>
    </details>
    <details className="disclosure"><summary>Joinery & clearances <ChevronDown size={14}/></summary>
      <p className="hint">{recipe.description}</p>
      <FieldGrid>{r('Shelf span cap','span')}{r('Pin grid','grid')}</FieldGrid>
      <FieldGrid>{r('Adjustable side gap','fit')}{r('Shop increment','increment')}</FieldGrid>
      <FieldGrid>{r('Item height','itemHeight')}{r('Hand clearance','hand')}</FieldGrid>
      <FieldGrid>{r('Item depth','itemDepth')}{r('Clear access','access')}</FieldGrid>
      <Select label="Backless bracing" value={i.rules.brace} onChange={brace=>update({rules:{...i.rules,brace:brace as Intent['rules']['brace']}})}><option value="rail">Rear brace rails</option><option value="wall">Fixed to wall</option></Select>
    </details>
    <details className="disclosure"><summary>Hardware profiles <ChevronDown size={14}/></summary>
      <FieldGrid>{r('Planning wall span','wallSpan')}{r('End overhang','overhang')}</FieldGrid>
      <FieldGrid>{r('Shelf design load','load','kg')}{r('Preferred hinge width','doorWidth')}</FieldGrid>
      <Select label="Wall substrate" value={i.rules.substrate} onChange={substrate=>update({rules:{...i.rules,substrate:substrate as Intent['rules']['substrate']}})}><option value="unknown">Unknown · select anchors</option><option value="timber">Structural timber</option></Select>
      <ul className="references"><li><a href={references.brackets} target="_blank" rel="noreferrer">Element System Ina drawings</a></li><li><a href={references.hinge} target="_blank" rel="noreferrer">Blum 71B3750 variant</a> · <a href={references.inset} target="_blank" rel="noreferrer">Inset</a> · <a href={references.plates} target="_blank" rel="noreferrer">Plate</a> · <a href={references.hingeCount} target="_blank" rel="noreferrer">Counts</a></li><li><a href={references.slide} target="_blank" rel="noreferrer">Hettich SlideLine 12 installation</a> · <a href={references.kit} target="_blank" rel="noreferrer">9111010 contents</a></li></ul>
      <p className="hint">Span, shelf load, hinge setback and access allowance are planning inputs. Transfer fixing holes from the fittings or their templates.</p>
    </details>
    <details className="disclosure"><summary>Repair priorities & locks <ChevronDown size={14}/></summary>
      <Select label="Prefer to keep" value={i.priority} onChange={v=>update({priority:v as Intent['priority']})}><option value="dimensions">Entered dimensions</option>{(Object.keys(lockNames) as Lock[]).filter(k=>i.form==='case'||['width','height','depth'].includes(k)).map(key=><option key={key} value={key}>{lockNames[key]}</option>)}</Select>
      <div className="lock-list">{(Object.keys(lockNames) as Lock[]).filter(k=>i.form==='case'||['width','height','depth'].includes(k)).map(key=><button key={key} className="button" aria-pressed={i.locks.includes(key)} onClick={()=>onLock(key)}>{i.locks.includes(key)?<LockKeyhole size={13}/>:<UnlockKeyhole size={13}/>} {lockNames[key]}</button>)}</div>
      {i.locks.length>0&&<button className="text-button" onClick={()=>update({locks:[]})}><X size={14}/> Clear locks</button>}
    </details>
  </div>
}
