import { useId, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { fmt, round, type Box, type Design, type Part } from './model'
import { IsoView } from './IsoView'
import { PlanView } from './PlanView'
import { ina, openBox, pull } from './shapes'

export type View = 'assembly' | 'front' | 'side' | 'plan'
export type Fronts = 'closed' | 'open' | 'hidden'
type Props = {
  design: Design; view: View; fronts?: Fronts; selected?: string; onSelect?: (id: string) => void
  outline?: Design; bay?: number; visible?: string[]; fresh?: string[]; fittings?: string[]; hardwareVisible?: string[]
  onMove?: (id: string, deltaMm: number, phase: 'start' | 'move' | 'end' | 'step') => void
}

export function Drawing(props: Props) {
  if (props.view === 'plan') return <PlanView design={props.design} fronts={props.fronts ?? 'closed'} selected={props.selected} onSelect={props.onSelect} bay={props.bay}/>
  if (props.view === 'assembly') return <IsoView {...props} fronts={props.fronts ?? 'closed'}/>
  return <Elevation {...props}/>
}

function Elevation({ design:d, view, fronts='closed', selected, onSelect, outline, bay=0, visible, fresh=[], fittings=[], hardwareVisible, onMove }: Props) {
  const uid = useId().replace(/:/g, '')
  const dragging = useRef<{ id: string; start: number; k: number } | null>(null)
  const wall = d.intent.form==='wall'
  const parts = d.parts.filter(p=>(p.role!=='Door'||fronts!=='hidden')&&(!visible||visible.includes(p.id)) &&
    (view!=='side'||wall||p.bay===null||p.bay===bay||p.role==='Door'&&fronts==='open'))
  const ghostSection = view==='side' && !wall
  const hw = d.hardware.filter(h=>h.box && (hardwareVisible ? hardwareVisible.includes(h.id)||fittings.includes(h.id) : !h.assemblyOnly))
  const selectedPart = parts.find(p=>p.id===selected)
  const nominalWidth = Math.max(1,d.width,outline?.width??0)
  const maxY = Math.max(1,d.height,outline?.height??0)
  const nominalDepth = Math.max(1,d.depth,outline?.depth??0)
  const lowerEdge = wall ? Math.min(...d.parts.map(p=>p.box.y),...d.hardware.filter(h=>h.box).map(h=>h.box!.y),maxY) : 0
  const bottom = wall ? Math.max(0,Math.min(maxY-240,lowerEdge-120)) : 0
  const h = Math.max(120,maxY-bottom)
  const side = view==='side'
  const depthSwing = fronts==='open' && d.intent.doors==='hinged' ? Math.max(0,...d.doors.map(door=>parts.find(p=>p.id===door.id)?.box.w??0)) : 0
  const groundZ = wall ? nominalDepth : nominalDepth+depthSwing
  const horizontal = side ? groundZ : nominalWidth
  const scale = Math.max(0.005,Math.min(410/horizontal,270/h,wall ? 0.47 : 0.63))
  const ox = 330-horizontal*scale/2 + (side ? depthSwing*scale : 0)
  const oy = 200+h*scale/2
  const project = (x:number,y:number,z:number):[number,number] => side ? [ox+z*scale,oy-(y-bottom)*scale] : [ox+x*scale,oy-(y-bottom)*scale]
  const pt = (x:number,y:number,z:number) => project(x,y,z).join(',')
  const move = (part:Part) => fronts==='open' ? openBox(d,part,bay) : part.box
  const classes = (part:Part) => (selected===part.id ? ' draw-selected' : '')+(fresh.includes(part.id) ? ' draw-fresh' : '')
  const movable = (part?:Part) => !!(onMove && part?.role==='Shelf' && (view==='front'||view==='side'))
  const key = (e:KeyboardEvent<SVGGElement>, id:string, part?:Part) => {
    if (e.key==='Enter'||e.key===' ') {e.preventDefault();onSelect?.(id)}
    if (movable(part) && (e.key==='ArrowUp'||e.key==='ArrowDown')) {e.preventDefault();onMove!(id,(e.key==='ArrowUp'?1:-1)*(e.shiftKey?10:1),'step')}
  }
  const dragAttr = (part?:Part) => !part || !movable(part) ? {} : {
    style:{cursor:'ns-resize',touchAction:'none'},
    onPointerDown:(e:PointerEvent<SVGGElement>)=>{
      const k = e.currentTarget.ownerSVGElement?.getScreenCTM()?.d || 1
      dragging.current = { id:part.id, start:e.clientY, k:k*scale }
      e.currentTarget.setPointerCapture?.(e.pointerId)
      onMove!(part.id,0,'start')
    },
    onPointerMove:(e:PointerEvent<SVGGElement>)=>{
      const g = dragging.current
      if (g?.id===part.id) onMove!(part.id,-(e.clientY-g.start)/g.k,'move')
    },
    onPointerUp:(e:PointerEvent<SVGGElement>)=>{
      const g = dragging.current
      if (g?.id!==part.id) return
      dragging.current = null
      onMove!(part.id,-(e.clientY-g.start)/g.k,'end')
    }
  }
  const drawBox = (b:Box, id:string, kind:'wood'|'hardware'|'front', cl='', part?:Part) => {
    if (b.w<=0||b.h<=0||b.d<=0) return null
    const {x,y,z,w,h:bh,d:bd}=b
    const attr = part && onSelect ? {
      role:'button', tabIndex:0, 'aria-label':part.id+' '+part.label+(movable(part)?' (drag or use arrow keys to move)':''), 'aria-pressed':selected===id,
      onClick:()=>onSelect(id), onKeyDown:(e:KeyboardEvent<SVGGElement>)=>key(e,id,part), ...dragAttr(part)
    } : {}
    const face = kind==='hardware'?'#8693a7':kind==='front'?'#ddb684':'#d0a06b'
    const stroke = kind==='hardware'?'#536178':'#986b3d'
    const faceClass = 'surface'
    if (kind==='hardware' && d.hardware.find(item=>item.id===id)?.sku.startsWith('10928-')) {
      // Ina bracket: the tapered wall leg with its rib and screw holes from the front, the bent L in section.
      const g = ina(b)
      if (side) return <g key={id} className={'drawing-part'+cl}><polygon className={faceClass} points={g.profile.map(([pz,py])=>pt(0,py,pz)).join(' ')} fill="#f4f5f8" stroke="#8a94a6" strokeLinejoin="round"/></g>
      const [rx,ry] = project(g.cx-g.ribWidth/2,g.top,0)
      return <g key={id} className={'drawing-part'+cl}>
        <polygon className={faceClass} points={g.leg.map(([px,py])=>pt(px,py,0)).join(' ')} fill="#f4f5f8" stroke="#8a94a6" strokeLinejoin="round"/>
        <rect x={rx} y={ry} width={g.ribWidth*scale} height={(g.top-g.bottom-g.tip)*scale} fill="#e2e6ee" stroke="#a7b0c0" strokeWidth=".6"/>
        {g.holes.map((hole,n)=>{const [cx,cy]=project(hole.x,hole.y,0);return <circle key={n} cx={cx} cy={cy} r={Math.max(1.1,hole.r*scale)} fill="#5b6576"/>})}
      </g>
    }
    const hinge = fronts==='open' && d.doors.find(door=>door.id===id&&door.hand)
    const cosine = hinge ? Math.cos(hinge.angle*Math.PI/180) : 1
    const sweep = hinge ? w*Math.sin(hinge.angle*Math.PI/180) : 0
    const doorX = hinge ? hinge.hand==='left' ? hinge.pivot+w*cosine : hinge.pivot : x
    const [px,py]=project(hinge?doorX:x,y+bh,hinge?-sweep:z)
    const rw = side ? bd+(hinge?sweep:0) : hinge ? Math.abs(w*cosine) : w
    if (ghostSection && (part?.role==='Divider'||part?.role==='Side')) {
      if (part.id!==selected && part.id!=='F-L') return null
      return <g key={id} className={'drawing-part section-guide'+cl} {...attr}><rect className={faceClass} x={px} y={py} width={rw*scale} height={bh*scale} fill="none" stroke="#8599b7" strokeDasharray="4 4"/></g>
    }
    const handle = kind==='front' && !side && !hinge && part ? pull(d,part,b) : undefined
    const [hx,hy] = handle ? project(handle.x-handle.width/2,handle.y+handle.length/2,0) : [0,0]
    return <g key={id} className={'drawing-part'+cl} {...attr}>
      <rect className={faceClass} x={px} y={py} width={Math.max(1,rw*scale)} height={Math.max(1,bh*scale)} fill={face} stroke={stroke} strokeWidth="1"/>
      {handle&&<rect x={hx} y={hy} width={Math.max(2.5,handle.width*scale)} height={Math.max(6,handle.length*scale)} rx={Math.max(1.2,handle.width*scale/2)}
        fill={handle.kind==='bar'?'#4a505c':'#6b7180'} stroke="#3c424d" strokeWidth=".6"/>}
    </g>
  }
  const dimension = (p1:[number,number],p2:[number,number],label:string, offset:number, tone='') => {
    const a=Math.atan2(p2[1]-p1[1],p2[0]-p1[0])
    const nx=Math.sin(a)*offset
    const ny=-Math.cos(a)*offset
    const [x1,y1]=[p1[0]+nx,p1[1]+ny]
    const [x2,y2]=[p2[0]+nx,p2[1]+ny]
    const mx=(x1+x2)/2
    const my=(y1+y2)/2
    return <g className={'dimension '+tone}>
      <path d={'M'+p1.join(',')+' L'+x1+','+y1+' M'+p2.join(',')+' L'+x2+','+y2}/>
      <line x1={x1} y1={y1} x2={x2} y2={y2} markerStart={'url(#'+uid+'arrow)'} markerEnd={'url(#'+uid+'arrow)'}/>
      <rect x={mx-(label.length*3.8+8)} y={my-10} width={label.length*7.6+16} height="20" rx="4"/>
      <text x={mx} y={my+4} textAnchor="middle">{label}</text>
    </g>
  }
  const dim: ReactNode[]=[]
  const topBoard = selectedPart?.role==='Shelf' ? selectedPart : parts.filter(p=>p.role==='Shelf').sort((a,b)=>b.box.y-a.box.y)[0]
  if (visible && !parts.length) {
    // An assembly step without parts yet shows only its fittings.
  } else if (wall && topBoard) {
    const b=topBoard.box
    if (!side) dim.push(<g key="w">{dimension(project(b.x,b.y+b.h,b.z),project(b.x+b.w,b.y+b.h,b.z),fmt(b.w)+' mm',29)}</g>)
    if (side) dim.push(<g key="d">{dimension(project(b.x+b.w,b.y+b.h,b.z),project(b.x+b.w,b.y+b.h,b.z+b.d),fmt(b.d)+' mm',29)}</g>)
    const centres = d.hardware.filter(h=>h.box&&h.partIds.includes(topBoard.id)&&h.sku.startsWith('10928-')).map(h=>round(h.box!.x+h.box!.w/2))
    const drop = Math.max(0,...d.hardware.filter(h=>h.box&&h.partIds.includes(topBoard.id)).map(h=>h.box!.h))
    if (!side&&centres.length) {
      const stops=[b.x,...centres,b.x+b.w]
      stops.slice(1).forEach((x,n)=>dim.push(<g key={'k'+n}>{dimension(project(stops[n],b.y,0),project(x,b.y,0),fmt(round(x-stops[n])),-(drop*scale+16),'chain')}</g>))
    }
    const a=project(side ? d.width : -35,b.y+b.h,0)
    dim.push(<g key="y" className="dimension"><path d={'M'+a.join(',')+' v '+(oy+37-a[1])} strokeDasharray="4 4"/><text x={a[0]+(side ? 0 : -12)} y={oy+53} textAnchor={side?'start':'middle'}>{fmt(b.y+b.h)} mm to floor</text></g>)
  } else if (!wall) {
    if (!side) dim.push(<g key="w">{dimension(project(0,d.height,0),project(d.width,d.height,0),fmt(d.width)+' mm',29)}</g>)
    if (side) dim.push(<g key="d">{dimension(project(d.width,d.height,0),project(d.width,d.height,d.depth),fmt(d.depth)+' mm',29)}</g>)
    dim.push(<g key="h">{dimension(project(0,0,0),project(0,d.height,0),fmt(d.height)+' mm',37)}</g>)
    if (!side&&fronts!=='closed') for (const b of d.bays) {
      if (d.bays.length>4&&b.id!==bay) continue
      dim.push(<g key={'bay'+b.id}>{dimension(project(b.x,0,0),project(b.x+b.width,0,0),fmt(b.width),-22)}</g>)
    }
    const active = d.bays[bay]
    if (active&&(side||fronts!=='closed'||d.intent.doors==='none')) active.openings.forEach((o,n)=>{
      if (o.height*scale<18) return
      const at = side ? d.depth : d.width
      dim.push(<g key={'open'+n}>{dimension(project(side?0:at,o.y,side?at:0),project(side?0:at,o.y+o.height,side?at:0),fmt(o.height),-24,'chain')}</g>)
    })
    if (side&&active) {
      const shelf = (selectedPart?.role==='Shelf'&&selectedPart.bay===active.id ? selectedPart : undefined) ?? d.parts.filter(p=>p.role==='Shelf'&&p.bay===active.id).sort((a,b)=>b.box.y-a.box.y)[0]
      if (shelf) {
        const sb=shelf.box
        dim.push(<g key="shelf-depth">{dimension(project(0,sb.y+sb.h,sb.z),project(0,sb.y+sb.h,sb.z+sb.d),shelf.id+' '+fmt(sb.d),14,'chain')}</g>)
        if (sb.z>0) dim.push(<g key="setback">{dimension(project(0,sb.y,0),project(0,sb.y,sb.z),fmt(sb.z)+' setback',-14,'chain')}</g>)
      }
    }
  }
  const originX = project(0,0,0)[0]
  const frameOutline = outline && outline.intent.form==='case'
    ? side ? [pt(0,0,0),pt(0,0,outline.depth),pt(0,outline.height,outline.depth),pt(0,outline.height,0)]
      : [pt(0,0,0),pt(outline.width,0,0),pt(outline.width,outline.height,0),pt(0,outline.height,0)] : null
  const wallOutline = outline && wall ? outline.parts.filter(p=>p.role==='Shelf').filter((p)=>{
    const other=d.parts.find(q=>q.id===p.id)
    return !other || p.a!==other.a || p.b!==other.b || p.box.y!==other.box.y
  }) : []
  const allItems = [
    ...parts.filter(p=>p.role!=='Door').map(part=>({id:part.id,b:part.box,kind:'wood' as const,cl:classes(part),part})),
    ...hw.map(item=>({id:item.id,b:item.box!,kind:'hardware' as const,cl:fittings.includes(item.id)?' draw-fresh':'',part:undefined}))
  ]
  allItems.sort((a,b)=> ((b.b.z+b.b.d/2)-(a.b.z+a.b.d/2))*.55+(a.b.y-b.b.y)*.95 || b.b.x-a.b.x)
  const doors = parts.filter(p=>p.role==='Door').sort((a,b)=>b.box.z-a.box.z)
  return <svg className={'drawing drawing-'+view} viewBox="0 0 660 390" role="group" aria-label={(side?'Side section':'Front elevation')+' drawing'}>
    <defs>
      <marker id={uid+'arrow'} viewBox="0 0 8 8" markerWidth="6" markerHeight="6" refX="4" refY="4" orient="auto-start-reverse"><path d="M 7 1 L 1 4 L 7 7" fill="none" stroke="#536b95" strokeWidth="1.2"/></marker>
    </defs>
    {!wall && <line x1={originX-16} x2={originX+(side ? d.depth : d.width)*scale+16} y1={oy} y2={oy} stroke="#b2c1db" strokeDasharray="5 4"/>}
    {allItems.map(item=>drawBox(item.b,item.id,item.kind,item.cl,item.part))}
    {doors.map(part=>drawBox(move(part),part.id,'front',classes(part),part))}
    {frameOutline&&<polygon className="requested-outline" points={frameOutline.join(' ')}/>}
    {wallOutline.map(p=><polygon key={p.id} className="requested-outline" points={[pt(p.box.x,p.box.y,p.box.z),pt(p.box.x+p.a,p.box.y,p.box.z),pt(p.box.x+p.a,p.box.y+p.t,p.box.z+(side?p.b:0)),pt(p.box.x,p.box.y+p.t,p.box.z+(side?p.b:0))].join(' ')}/>)}
    {fronts==='open'&&!wall&&d.intent.doors==='sliding'&&d.runs.map(run=>{
      const part=d.parts.find(p=>p.id===run.ids[1])
      if (!part||side) return null
      const moved=run.ids.map(id=>d.parts.find(p=>p.id===id)!).find(p=>move(p).x!==p.box.x)!
      if (!moved) return null
      const b=move(moved)
      return <g key={run.id}>{dimension(project(moved.box.x+moved.box.w/2,moved.box.y,0),project(b.x+b.w/2,b.y,0),fmt(run.access)+' mm travel',-20,'travel')}</g>
    })}
    {fronts==='open'&&!wall&&d.intent.doors==='hinged'&&side&&depthSwing>0&&<g className="dimension">
      <path d={'M'+pt(0,d.height*.25,0)+' q -32 20 '+(-depthSwing*scale)+',18'} strokeDasharray="4 3" markerEnd={'url(#'+uid+'arrow)'}/>
      <text x={project(0,d.height*.25,-depthSwing/2)[0]} y={project(0,d.height*.25,0)[1]+34} textAnchor="middle">{d.doors[0]?.angle}° swing</text>
    </g>}
    {dim}
    {side&&wall&&<line x1={project(0,bottom,nominalDepth)[0]} x2={project(0,bottom,nominalDepth)[0]} y1="60" y2="330" stroke="#8092b1" strokeDasharray="5 4"/>}
  </svg>
}
