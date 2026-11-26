import test from 'node:test'
import assert from 'node:assert/strict'
import { addShelf, defaultIntent, frameProject, parseLength, type Intent } from '../src/model'
import { profiles } from '../src/catalogue'
import { solve } from '../src/solver'
import { groupParts } from '../src/workshop'

const fixture = {
  ...profiles,
  hinge: { ...profiles.hinge, maxWidth:500 },
  slide: { ...profiles.slide, minLeafWidth:120, axesFollowThickness:false, end:2, overlap:30, drop:10, setback:60 }
}
const wall = structuredClone(defaultIntent)
const cabinet: Intent = {
  ...frameProject(wall,'none',false), depth:300, back:true, shelves:[{id:'S01',width:800,depth:250,y:350}],
  rules:{...wall.rules,span:2000}, material:{...wall.material,stockWidth:3000,stockLength:5000}
}
const part = (d: ReturnType<typeof solve>['requested'],id:string) => d.parts.find(p=>p.id===id)!
const qty = (d: ReturnType<typeof solve>['requested'],sku:string) => d.purchases.find(p=>p.sku===sku)?.required ?? 0

test('initial shelf, second shelf, undo snapshot, and conversion width choices', () => {
  const a=solve(wall,fixture).requested
  const next=addShelf(wall)
  const b=solve(next,fixture).requested
  assert.deepEqual(a.issues,[])
  assert.deepEqual([a.parts.length,qty(a,'10928-00012'),b.parts.length,qty(b,'10928-00012')],[1,2,2,4])
  assert.deepEqual(solve(wall,fixture).requested.parts,a.parts)
  const outside=solve(frameProject(next,'none',false),fixture).requested
  const reuse=solve(frameProject(next,'none',true),fixture).requested
  assert.deepEqual([outside.width,part(outside,'S01').a,reuse.width,part(reuse,'S01').a],[800,764,836,800])
  assert.deepEqual(outside.parts.filter(p=>p.shelfId).map(p=>p.id),['S01','S02'])
  assert.equal(next.form,'wall')
  assert.equal(groupParts(b.parts).length,1)
})

test('applied back, openings and adjustable shelf fitting clearance', () => {
  const open=solve({...cabinet,back:false},fixture).requested
  const d=solve(cabinet,fixture).requested
  assert.deepEqual([d.clearWidth,d.clearHeight,open.caseDepth,d.caseDepth],[764,964,300,294])
  assert.deepEqual(['F-L','F-R','F-T','F-B'].map(id=>[part(d,id).a,part(d,id).b]),[[1000,294],[1000,294],[764,294],[764,294]])
  assert.deepEqual([part(d,'F-K').box.w,part(d,'F-K').box.h,part(d,'S01').a],[800,1000,762])
  assert.ok(part(open,'R1'))
  assert.equal(qty(open,'CASE-SCREW')-qty(d,'CASE-SCREW'),4)
  assert.equal(open.bays[0].openings.at(-1)?.depth,282)
})

test('hinged / sliding / open cuts and hardware share resolved geometry', () => {
  const hinge=solve({...cabinet,doors:'hinged'},fixture).requested
  const slide=solve({...cabinet,doors:'sliding'},fixture).requested
  const open=solve(cabinet,fixture).requested
  assert.deepEqual([hinge.issues,slide.issues,open.issues],[[],[],[]])
  assert.deepEqual(hinge.doors.map(h=>[part(hinge,h.id).box.w,part(hinge,h.id).box.h]),[[379,960],[379,960]])
  assert.deepEqual(slide.doors.map(h=>[part(slide,h.id).box.w,part(slide,h.id).box.h]),[[395,954],[395,954]])
  assert.equal(part(slide,'S01').b,234)
  assert.equal(part(open,'S01').b,294)
  assert.equal(qty(slide,'9111010'),1)
  assert.equal(slide.purchases.find(p=>p.sku==='SL-PROFILE')?.packs,0)
  assert.equal(qty(open,'9111010')+qty(open,'71B3750'),0)
  assert.ok(hinge.steps.at(-1)?.newParts.includes('H1-2'))
})

test('long run gets a centre support, four leaves and two kits', () => {
  const result=solve({...cabinet,width:2400,doors:'sliding'},fixture)
  const d=result.options[0].design
  assert.deepEqual([d.width,d.bays.length,d.runs.length,qty(d,'9111010')],[2400,2,2,2])
  assert.deepEqual(d.bays.map(b=>b.width),[1173,1173])
  assert.deepEqual(d.doors.map(h=>part(d,h.id).box.w),[599.5,599.5,599.5,599.5])
  assert.equal(part(d,'D1').box.d,294)
})

test('span repair ranks width and bay-count priorities and reports locked alternatives', () => {
  const request={...cabinet,width:1200,rules:{...cabinet.rules,span:800}}
  const result=solve(request,fixture)
  assert.equal(result.requested.bays[0].width,1164)
  assert.deepEqual(result.options.map(o=>[o.design.width,o.design.bays.length,o.design.bays[0].width]),[[1200,2,573],[836,1,800]])
  assert.equal(solve({...request,priority:'bays'},fixture).options[0].design.width,836)
  const blocked=solve({...request,locks:['width','bays']},fixture)
  assert.equal(blocked.options.length,0)
  assert.deepEqual(blocked.conditional.map(o=>o.released).sort(),[['bays'],['width']])
  assert.equal(blocked.requested.purchases.length,0)
})

test('compartment thresholds and alternatives follow the thickness arithmetic', () => {
  const request: Intent={...cabinet,mode:'target',levels:4,height:800,rules:{...cabinet.rules,itemHeight:200}}
  const {options}=solve(request,fixture)
  assert.deepEqual(options.map(o=>[o.design.height,o.design.levels]),[[800,3],[890,4]])
  assert.equal(solve({...request,mode:'auto',height:889},fixture).requested.levels,3)
  assert.equal(solve({...request,mode:'auto',height:890},fixture).requested.levels,4)
  const tooShort=solve({...request,mode:'auto',height:195},fixture)
  assert.ok(tooShort.requested.issues.some(i=>i.reason.includes('No compartment')))
})

test('extra wall support, blocked hinge, inaccessible sliding bay and oversized stock', () => {
  const long=solve({...wall,shelves:[{...wall.shelves[0],width:1450}]},fixture).requested
  assert.equal(qty(long,'10928-00012'),3)
  const blocked=solve({...cabinet,doors:'hinged',space:{...cabinet.space,swing:90}},fixture)
  assert.ok(blocked.requested.issues.some(i=>i.reason.includes('swing')))
  const access=solve({...cabinet,width:1500,bays:3,doors:'sliding',rules:{...cabinet.rules,access:230}},fixture)
  assert.ok(access.requested.issues.some(i=>i.part==='Bay 2 sliding access'))
  assert.ok(access.options[0].design.bays.every(b => (b.access ?? 0) >= 230))
  const stock=solve({...wall,material:{...wall.material,stockLength:700}},fixture)
  assert.ok(stock.requested.issues.some(i=>i.reason.includes('trimmed sheet')))
  assert.equal(stock.options[0].design.parts[0].a,690)
  assert.equal(stock.options[0].design.sheets.flatMap(s=>s.placements).length,1)
})

test('measured elevations, material blanks, per-bay shelf rules and decimal inputs', () => {
  assert.equal(parseLength('80,5 cm'),805)
  assert.equal(parseLength('80.5','cm'),805)
  assert.equal(parseLength(''),null)
  const a=solve(wall).requested
  const b=solve({...wall,shelves:[{...wall.shelves[0],y:1400}] }).requested
  assert.deepEqual(a.purchases,b.purchases)
  assert.deepEqual([a.parts[0].a,a.parts[0].b],[b.parts[0].a,b.parts[0].b])
  const d=solve({...cabinet,bays:2,bayRules:{1:{mode:'target',levels:1}},material:{...cabinet.material,edge:1}},fixture).requested
  assert.deepEqual(d.bays.map(b=>b.openings.length),[2,1])
  assert.equal(part(d,'S01').blankB,293)
})

test('pin grid uses rounded pitches while allowing a shorter top compartment', () => {
  const d = solve({...cabinet,height:908,mode:'auto',rules:{...cabinet.rules,itemHeight:200,grid:32}},fixture).requested
  assert.deepEqual(d.issues,[])
  assert.deepEqual(d.bays[0].openings.map(o=>o.height),[206,206,206,200])
  const manual = solve({...cabinet,rules:{...cabinet.rules,grid:32}},fixture)
  assert.ok(manual.requested.issues.some(i=>i.reason.includes('pin grid')))
  assert.equal(manual.options[0].design.parts.find(p=>p.id==='S01')!.box.y+18,338)
})

test('production kit follows the installation drawing and supplies the profile fixings once', () => {
  const d=solve({...cabinet,doors:'sliding'}).requested
  assert.equal(part(d,'SL1-1').box.w,392)
  assert.equal(part(d,'SL1-2').box.z,37)
  assert.equal(qty(d,'SL-PROFILE'),4)
  assert.equal(qty(d,'SL-GUIDE-SCREW'),8)
  assert.equal(qty(d,'SL-RUNNER-SCREW'),12)
  assert.equal(d.purchases.find(p=>p.sku==='SL-PROFILE-SCREW')?.packs,0)
  assert.deepEqual(d.hardware.filter(h=>h.sku==='SL-PROFILE').map(h=>h.note?.match(/axis ([\d.]+)/)?.[1]),['24.5','61.5','24.5','61.5'])
})

test('reuse retains a board thickness independently of the framing stock', () => {
  const existing=frameProject(wall,'none',true)
  const result=solve({...existing,material:{...existing.material,thickness:19}},fixture)
  assert.equal(part(result.options[0].design,'S01').t,18)
  assert.equal(part(result.options[0].design,'S01').a,800)
  assert.equal(part(result.options[0].design,'F-L').t,19)
})
