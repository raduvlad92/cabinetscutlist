import { useId, type KeyboardEvent, type ReactNode } from 'react'
import { fmt, type Box, type Design, type Part } from './model'

export type View = 'assembly' | 'front' | 'side'
export type Fronts = 'closed' | 'open' | 'hidden'
type Props = {
  design: Design; view: View; fronts?: Fronts; selected?: string; onSelect?: (id: string) => void
  outline?: Design; bay?: number; visible?: string[]; fresh?: string[]; fittings?: string[]; hardwareVisible?: string[]
}

export function Drawing({ design:d, view, fronts='closed', selected, onSelect, outline, bay=0, visible, fresh=[], fittings=[], hardwareVisible }: Props) {
  const uid = useId().replace(/:/g, '')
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
  const iso = view==='assembly'
  const depthSwing = fronts==='open' && d.intent.doors==='hinged' ? Math.max(0,...d.doors.map(door=>parts.find(p=>p.id===door.id)?.box.w??0)) : 0
  const groundZ = wall ? nominalDepth : nominalDepth+depthSwing
  const horizontal = side ? groundZ : nominalWidth + (iso ? groundZ*0.44 : 0)
  const vertical = h + (iso ? nominalWidth*0.13+groundZ*0.31 : 0)
  const scale = Math.max(0.005,Math.min(410/horizontal,270/vertical,wall ? 0.47 : 0.63))
  const ox = 330-horizontal*scale/2 + (iso ? depthSwing*0.14*scale : side ? depthSwing*scale : 0)
  const oy = 200+vertical*scale/2 - (iso ? nominalWidth*0.13*scale : 0)
  const project = (x:number,y:number,z:number):[number,number] => iso
    ? [ox+(x+z*0.44)*scale,oy+(-(y-bottom)+x*0.13-z*0.31)*scale]
    : side ? [ox+z*scale,oy-(y-bottom)*scale] : [ox+x*scale,oy-(y-bottom)*scale]
  const pt = (x:number,y:number,z:number) => project(x,y,z).join(',')
  const move = (part:Part) => {
    const door=d.doors.find(door=>door.id===part.id)
    if (fronts!=='open'||!door) return part.box
    const run=d.runs.find(run=>run.id===door.run)
    const wanted=d.bays[bay]
    const rightGap=run&&wanted ? Math.max(0,Math.min(wanted.x+wanted.width,run.x+run.width)-Math.max(wanted.x,run.x+run.width-run.access)) : 0
    const leftGap=run&&wanted ? Math.max(0,Math.min(wanted.x+wanted.width,run.x+run.access)-Math.max(wanted.x,run.x)) : 0
    const farSide=leftGap>rightGap
    if (!door.hand) return { ...part.box,x:door.lane===(farSide ? 0 : 1) ? door.openX : part.box.x }
    return part.box
  }
  const classes = (part:Part) => (selected===part.id ? ' draw-selected' : '')+(fresh.includes(part.id) ? ' draw-fresh' : '')
  const key = (e:KeyboardEvent<SVGGElement>, id:string) => {
    if (e.key==='Enter'||e.key===' ') {e.preventDefault();onSelect?.(id)}
  }
  const drawBox = (b:Box, id:string, kind:'wood'|'hardware'|'front', cl='', part?:Part) => {
    if (b.w<=0||b.h<=0||b.d<=0) return null
    const {x,y,z,w,h:bh,d:bd}=b
    const attr = part && onSelect ? {
      role:'button', tabIndex:0, 'aria-label':part.id+' '+part.label, 'aria-pressed':selected===id,
      onClick:()=>onSelect(id), onKeyDown:(e:KeyboardEvent<SVGGElement>)=>key(e,id)
    } : {}
    const top = kind==='hardware'?'#b1b9c8':kind==='front'?'#c99d68':'#e9c894'
    const face = kind==='hardware'?'#8693a7':kind==='front'?'#ddb684':'#d0a06b'
    const right = kind==='hardware'?'#677386':kind==='front'?'#ac7c4d':'#b58654'
    const stroke = kind==='hardware'?'#536178':'#986b3d'
    const faceClass = 'surface'
    const pullX = x+w*(d.doors.find(door=>door.id===id)?.hand==='right'?.16:.84)
    if (iso) {
      const hinge = fronts==='open' && d.doors.find(door=>door.id===id&&door.hand)
      const P = hinge ? (X:number,Y:number,Z:number) => {
        const a = (hinge.hand==='left' ? -1 : 1)*hinge.angle*Math.PI/180
        const dx=X-hinge.pivot
        return pt(hinge.pivot+dx*Math.cos(a)-Z*Math.sin(a),Y,dx*Math.sin(a)+Z*Math.cos(a))
      } : pt
      const poly = (coords:number[][],fill:string) => <polygon className={faceClass} points={coords.map(([a,b,c])=>P(a,b,c)).join(' ')} fill={fill}/>
      if (kind==='hardware' && wall) {
        return <g key={id} className={'drawing-part '+cl} stroke={stroke} strokeWidth="1">
          {poly([[x,y+bh,z],[x+w,y+bh,z],[x+w,y+bh,z+bd],[x,y+bh,z+bd]],top)}
          {poly([[x+w,y+bh,z],[x+w,y+bh,z+bd],[x+w,y,z+bd]],right)}
          {poly([[x,y+bh,z],[x,y+bh,z+bd],[x,y,z+bd]],face)}
          {poly([[x,y,z+bd],[x+w,y,z+bd],[x+w,y+bh,z+bd],[x,y+bh,z+bd]],top)}
        </g>
      }
      return <g key={id} className={'drawing-part'+cl} stroke={stroke} strokeWidth="1.05" {...attr}>
        {poly([[x+w,y,z],[x+w,y,z+bd],[x+w,y+bh,z+bd],[x+w,y+bh,z]],right)}
        {poly([[x,y+bh,z],[x+w,y+bh,z],[x+w,y+bh,z+bd],[x,y+bh,z+bd]],top)}
        {poly([[x,y+bh,z],[x+w,y+bh,z],[x+w,y+bh,z+bd],[x,y+bh,z+bd]],'url(#'+uid+'grain)')}
        {poly([[x,y,z],[x+w,y,z],[x+w,y+bh,z],[x,y+bh,z]],face)}
        {kind==='front' && <line x1={Number(P(pullX,y+bh*.34,z).split(',')[0])} y1={Number(P(pullX,y+bh*.34,z).split(',')[1])} x2={Number(P(pullX,y+bh*.47,z).split(',')[0])} y2={Number(P(pullX,y+bh*.47,z).split(',')[1])} stroke="#59442c" strokeWidth="3" strokeLinecap="round"/>}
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
    return <g key={id} className={'drawing-part'+cl} {...attr}>
      {kind==='hardware'&&wall&&side ? <polygon className={faceClass} points={pt(x,y+bh,z)+' '+pt(x,y+bh,z+bd)+' '+pt(x,y,z+bd)} fill={face} stroke={stroke}/> :
        <rect className={faceClass} x={px} y={py} width={Math.max(1,rw*scale)} height={Math.max(1,bh*scale)} fill={face} stroke={stroke} strokeWidth="1"/>}
      {kind==='front'&&!side&&rw*scale>14&&<path d={'M '+(px+rw*scale*(d.doors.find(d=>d.id===id)?.hand==='right'?0.16:0.84))+' '+(py+bh*scale*.52)+' v 12'} stroke="#59442c" strokeWidth="3" strokeLinecap="round"/>}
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
  const topBoard = selectedPart?.role==='Shelf' ? selectedPart : d.parts.filter(p=>p.role==='Shelf').sort((a,b)=>b.box.y-a.box.y)[0]
  if (wall && topBoard) {
    const b=topBoard.box
    if (!side) dim.push(<g key="w">{dimension(project(b.x,b.y+b.h,b.z),project(b.x+b.w,b.y+b.h,b.z),fmt(b.w)+' mm',iso ? 35 : 29)}</g>)
    if (iso||side) dim.push(<g key="d">{dimension(project(b.x+b.w,b.y+b.h,b.z),project(b.x+b.w,b.y+b.h,b.z+b.d),fmt(b.d)+' mm',iso ? -28 : 29)}</g>)
    if (!iso) {
      const a=project(side ? d.width : -35,b.y+b.h,0)
      dim.push(<g key="y" className="dimension"><path d={'M'+a.join(',')+' v '+(oy+37-a[1])} strokeDasharray="4 4"/><text x={a[0]+(side ? 0 : -12)} y={oy+53} textAnchor={side?'start':'middle'}>{fmt(b.y+b.h)} mm to floor</text></g>)
    }
  } else if (!wall) {
    if (!side) dim.push(<g key="w">{dimension(project(0,d.height,0),project(d.width,d.height,0),fmt(d.width)+' mm',29)}</g>)
    if (iso||side) dim.push(<g key="d">{dimension(project(d.width,d.height,0),project(d.width,d.height,d.depth),fmt(d.depth)+' mm',iso ? -27 : 29)}</g>)
    if (!iso) dim.push(<g key="h">{dimension(project(0,0,0),project(0,d.height,0),fmt(d.height)+' mm',37)}</g>)
    if (!iso&&!side&&fronts!=='closed') for (const b of d.bays) {
      if (d.bays.length>4&&b.id!==bay) continue
      dim.push(<g key={'bay'+b.id}>{dimension(project(b.x,0,0),project(b.x+b.width,0,0),fmt(b.width),-22)}</g>)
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
  return <svg className={'drawing drawing-'+view} viewBox="0 0 660 390" role="group" aria-label={(iso?'Isometric assembly':side?'Side section':'Front elevation')+' drawing'}>
    <defs>
      <marker id={uid+'arrow'} viewBox="0 0 8 8" markerWidth="6" markerHeight="6" refX="4" refY="4" orient="auto-start-reverse"><path d="M 7 1 L 1 4 L 7 7" fill="none" stroke="#536b95" strokeWidth="1.2"/></marker>
      <pattern id={uid+'grain'} patternUnits="userSpaceOnUse" width="59" height="14" patternTransform="skewY(7)">
        <path d="M-6 5 C8 -1 13 13 31 6 S49 0 66 6 M-8 13 Q15 7 32 11 T65 10" fill="none" stroke="#aa7541" strokeOpacity=".25" strokeWidth=".65"/>
      </pattern>
      <filter id={uid+'shadow'} x="-.6" y="-1" width="2.3" height="3"><feGaussianBlur stdDeviation="9"/></filter>
    </defs>
    {wall && iso && <polygon points={[pt(-55,bottom-26,d.depth),pt(d.width+75,bottom-26,d.depth),pt(d.width+75,maxY+85,d.depth),pt(-55,maxY+85,d.depth)].join(' ')} fill="#e6edf9" opacity=".64"/>}
    {iso && <ellipse cx={originX+d.width*scale*.58} cy={wall ? Math.min(350,oy+22) : oy+12} rx={Math.max(28,Math.min(170,d.width*scale*.46))} ry={wall?8:15} fill="#7890af" opacity={wall?".15":".25"} filter={'url(#'+uid+'shadow)'}/>}
    {!iso && !wall && <line x1={originX-16} x2={originX+(side ? d.depth : d.width)*scale+16} y1={oy} y2={oy} stroke="#b2c1db" strokeDasharray="5 4"/>}
    {allItems.map(item=>drawBox(item.b,item.id,item.kind,item.cl,item.part))}
    {doors.map(part=>drawBox(move(part),part.id,'front',classes(part),part))}
    {frameOutline&&<polygon className="requested-outline" points={frameOutline.join(' ')}/>}
    {wallOutline.map(p=><polygon key={p.id} className="requested-outline" points={[pt(p.box.x,p.box.y,0),pt(p.box.x+p.a,p.box.y,0),pt(p.box.x+p.a,p.box.y+p.t,side?p.b:0),pt(p.box.x,p.box.y+p.t,side?p.b:0)].join(' ')}/>)}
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
    {iso&&wall&&topBoard&&(()=>{
      const b=topBoard.box
      const [x,y]=project(b.x+b.w*.72,b.y,0)
      return <g className="part-tag"><path d={'M'+x+','+(y+1)+' l25,34 h18'}/><rect x={x+43} y={y+24} width="49" height="20" rx="5"/><text x={x+67.5} y={y+38} textAnchor="middle">{topBoard.id}</text></g>
    })()}
    {side&&wall&&<line x1={project(0,bottom,nominalDepth)[0]} x2={project(0,bottom,nominalDepth)[0]} y1="60" y2="330" stroke="#8092b1" strokeDasharray="5 4"/>}
  </svg>
}
