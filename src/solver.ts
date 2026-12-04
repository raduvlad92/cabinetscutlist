import { profiles, recipe, type Profiles } from './catalogue'
import { fmt, round, type Bay, type Box, type Design, type Hardware, type Intent, type Issue, type Lock, type Option, type Part, type Result, type Role } from './model'
import { assembly, layout, purchases } from './workshop'

type Patch = Partial<Pick<Intent, 'width' | 'height' | 'depth' | 'bays' | 'bayMode' | 'levels' | 'doors' | 'shelves' | 'bayRules' | 'slidingMount'>>
type Repair = { patch: Patch; locks: Lock[] }
type Candidate = { intent: Intent; design: Design; repairs: Repair[]; released: Lock[] }
const EPS = 0.001
const MAX_BAYS = 12
const MAX_LEVELS = 100
const fields: Lock[] = ['width','height','depth','bays','levels','doors']
const overlap = (a: number, b: number, c: number, d: number) => Math.max(0, Math.min(b,d) - Math.max(a,c))
const intersects = (a: Box, b: Box) => overlap(a.x,a.x+a.w,b.x,b.x+b.w) > EPS && overlap(a.y,a.y+a.h,b.y,b.y+b.h) > EPS && overlap(a.z,a.z+a.d,b.z,b.z+b.d) > EPS
const box = (x: number, y: number, z: number, w: number, h: number, d: number): Box => ({ x: round(x), y: round(y), z: round(z), w: round(w), h: round(h), d: round(d) })

function evaluate(i: Intent, p: Profiles, complete = false): Candidate {
  const { material: m, rules: r, space } = i
  const t = m.thickness
  const W = i.width
  const H = i.height
  const D = i.depth
  const clearW = round(W - 2 * t)
  const clearH = round(H - 2 * t)
  const bodyD = round(D - (i.back ? m.back : 0))
  const d: Design = {
    intent: i, label: i.form === 'wall' ? 'Wall shelves' : i.doors === 'none' ? 'Open bookcase' : 'Cabinet',
    parts: [], hardware: [], purchases: [], bays: [], doors: [], runs: [], steps: [], sheets: [], issues: [], provisional: [], notes: [],
    width: W, height: H, depth: D, clearWidth: clearW, clearHeight: clearH, caseDepth: bodyD, levels: 0, bayCount: 0
  }
  const repairs: Repair[] = []
  const issue = (part: string, actual: Issue['actual'], limit: Issue['limit'], reason: string, field?: Lock, unit = 'mm') => d.issues.push({ part, actual, limit, reason, field, unit })
  const suggest = (patch: Patch, ...locks: Lock[]) => repairs.push({ patch: patch.bays === undefined ? patch : { ...patch, bayMode: 'set' }, locks })
  const down = (n: number) => round(Math.floor((n + EPS) / r.increment) * r.increment)
  const up = (n: number) => round(Math.ceil((n - EPS) / r.increment) * r.increment)
  const bound = (key: 'width'|'height'|'depth', value: number, min: number, max: number, part: string) => {
    if (value < min) {
      issue(part, value, min, 'Minimum ' + key + ' for this construction', key)
      suggest({ [key]: up(min) }, key)
    } else if (value > max) {
      issue(part, value, max, 'Available ' + key + ' in the measured space', key)
      suggest({ [key]: down(max) }, key)
    }
  }
  const add = (id: string, role: Role, label: string, b: Box, a: number, cutB: number, options: Partial<Part> = {}) => {
    const edged = ['Shelf','Top','Base','Side','Divider','Door'].includes(role)
    const edgeCountA = role === 'Door' ? 2 : 0
    const edgeCountB = edged ? role === 'Door' ? 2 : 1 : 0
    const thickness = options.t ?? t
    const part: Part = {
      id, role, label, box: b, a: round(a), b: round(cutB), t: thickness, blankA: round(a - m.edge * edgeCountA), blankB: round(cutB - m.edge * edgeCountB),
      bay: null, material: role === 'Back' ? 'Plywood back' : m.name,
      grain: m.grain ? 'Along ' + (['Side','Divider','Door','Back'].includes(role) ? 'height' : 'width') : 'Either',
      edges: edged ? m.edge ? fmt(m.edge) + ' mm ' + (role === 'Door' ? 'all edges' : 'front edge') : 'Sand exposed edges' : 'None',
      drilling: 'None', ...options
    }
    d.parts.push(part)
    return part
  }
  const hw = (id: string, sku: string, partIds: string[], extra: Partial<Hardware> = {}) => d.hardware.push({ id, sku, partIds, ...extra })
  const many = (prefix: string, sku: string, ids: string[], n: number, extra?: Partial<Hardware>) => {
    for (let j = 1; j <= n; j++) hw(prefix + '-' + j, sku, ids, extra)
  }
  const wallSku = r.substrate === 'unknown' ? 'WALL-UNKNOWN' : 'WALL-TIMBER'
  if (!(t > 0 && m.back > 0 && m.stockLength > 0 && m.stockWidth > 0 && m.density > 0 && r.increment > 0 && m.edge >= 0 && m.kerf >= 0 && m.trim >= 0 &&
    r.span > 0 && r.wallSpan > 0 && r.overhang >= 0 && r.load >= 0 && r.fit >= 0 && r.itemHeight >= 0 && r.hand >= 0 && r.itemDepth >= 0 && r.access >= 0 && r.grid >= 0 && r.doorWidth > 0 &&
    Object.values(space).every(v => v >= 0))) {
    issue('Build settings', 'Values outside range', 'Positive stock, thickness, span, density and shop increment', 'Check construction settings and measured limits.', undefined, '')
    return { intent: i, design: d, repairs, released: [] }
  }

  if (i.form === 'wall') {
    d.width = Math.max(0, ...i.shelves.map(s => s.width))
    d.height = Math.max(0, ...i.shelves.map(s => s.y))
    d.depth = Math.max(0, ...i.shelves.map(s => s.depth))
    d.levels = i.shelves.length
    if (!i.shelves.length) issue('Wall', 0, 1, 'Add a shelf to make a cut list.', undefined, '')
    if (i.shelves.length > MAX_LEVELS) issue('Wall shelves', i.shelves.length, MAX_LEVELS, 'Shelf editing limit', 'levels', '')
    for (const s of i.shelves.slice(0, MAX_LEVELS)) {
      const patchShelf = (key: 'width'|'depth'|'y', value: number, lock: Lock) => suggest({ shelves: i.shelves.map(item => item.id === s.id ? { ...item, [key]: value } : item) }, lock)
      const bracket = [...p.brackets].reverse().find(b => b.depth <= s.depth)
      const deepest = p.brackets.at(-1)?.depth ?? 0
      const shallowest = p.brackets[0]?.depth ?? 0
      const minY = (bracket?.height ?? 0) + t
      const maxDepth = Math.min(space.depth || Infinity, deepest + 50)
      const minWidth = Math.max(80, t + 40)
      const maxWidth = space.width || Infinity
      const maxY = space.height || Infinity
      for (const [key, value, min, max, field] of [
        ['width',s.width,minWidth,maxWidth,'width'], ['depth',s.depth,shallowest,maxDepth,'depth'], ['y',s.y,minY,maxY,'height']
      ] as const) {
        if (value >= min && value <= max) continue
        issue(s.id, value, value < min ? min : max, 'Available ' + (key === 'y' ? 'mounting height' : key) + ' for the board and bracket', field)
        patchShelf(key, value < min ? up(min) : down(max), field)
      }
      if (!bracket || s.width < minWidth || s.depth <= 0 || s.y < t) continue
      const load = s.width * s.depth * t * m.density / 1e9 + r.load
      const end = Math.min(r.overhang, s.width / 4)
      const count = Math.max(2, 1 + Math.ceil((s.width - 2 * end - EPS) / r.wallSpan), Math.ceil(load / bracket.kg))
      if (count > 80 || (s.width - 2 * end) / (count - 1) < 30) {
        issue(s.id, count, '30 mm minimum centre spacing', 'Required brackets cannot be fitted side by side.', 'width', '')
        continue
      }
      const x = round((d.width - s.width) / 2)
      const offsets = Array.from({ length: count }, (_, n) => round(end + n * (s.width - 2 * end) / (count - 1)))
      // Every board's rear edge sits on the wall plane (z = overall depth), so shallower boards stand off less.
      const back = d.depth
      add(s.id, 'Shelf', 'Wall shelf', box(x, s.y - t, back - s.depth, s.width, t, s.depth), s.width, s.depth, {
        shelfId: s.id, drilling: 'Underside: transfer bracket holes at centres ' + offsets.map(fmt).join(', ') + ' mm from left; bracket heels at rear.'
      })
      offsets.forEach((offset, n) => {
        const id = s.id + '-K' + (n+1)
        const b = box(x + offset - 10, s.y - t - bracket.height, back - bracket.depth, 20, bracket.height, bracket.depth)
        hw(id, bracket.sku, [s.id], { box: b })
        many(id+'-W', wallSku, [s.id], bracket.wallHoles, { note: 'Transfer fixing holes from bracket against wall.' })
        many(id+'-B', 'BOARD-SCREW', [s.id], bracket.boardHoles)
      })
      if (count > 2) {
        const bySpan = 1 + Math.ceil((s.width - 2 * end - EPS) / r.wallSpan)
        const reason = bySpan >= count ? 'supports may be at most ' + fmt(r.wallSpan) + ' mm apart with ' + fmt(end) + ' mm end overhang' : fmt(round(load)) + ' kg board and load exceeds ' + 2 * bracket.kg + ' kg on two ' + bracket.sku + ' brackets'
        d.notes.push(s.id + ' at ' + fmt(s.width) + ' mm needs ' + count + ' brackets because ' + reason + '. Extra bracket' + (count > 3 ? 's' : '') + ' at ' + offsets.slice(1, -1).map(fmt).join(', ') + ' mm from the left end (all centres ' + offsets.map(fmt).join(', ') + ' mm).')
      }
    }
    for (const shelf of d.parts) {
      for (const other of d.parts.filter(other => other.id !== shelf.id)) {
        if (intersects(shelf.box, other.box) && shelf.id < other.id) issue(shelf.id, other.id, 'Separate elevations', 'The wall boards overlap.', 'height', '')
        const hits = d.hardware.some(h => h.box && h.partIds.includes(other.id) && intersects(shelf.box, h.box))
        if (hits) {
          issue(other.id, shelf.id, 'Clear bracket zone', 'Upper bracket crosses the lower board. Move one shelf.', 'height', '')
          const support = d.hardware.find(h=>h.box&&h.partIds.includes(other.id))!.box!
          const delta = up(shelf.box.y+shelf.t-support.y)
          const shifted = (id:string,by:number) => i.shelves.map(s=>s.id===id?{...s,y:round(s.y+by)}:s)
          if (delta>0) {
            suggest({shelves:shifted(other.id,delta)},'height')
            suggest({shelves:shifted(shelf.id,-delta)},'height')
          }
        }
      }
    }
  } else {
    bound('width', W, 2 * t + 80, space.width || Infinity, 'Case')
    bound('height', H, 2 * t + 80, space.height || Infinity, 'Case')
    bound('depth', D, Math.max(90, 3 * t) + (i.back ? m.back : 0), space.depth || Infinity, 'Case')
    const auto = i.bayMode === 'auto' ? autoBays(i, p) : null
    const bays = auto ? auto.count : i.bays
    d.bayCount = bays
    if (auto && auto.count > 1) d.notes.push('Bays (Auto): ' + auto.count + ' — ' + auto.reasons.join('; ') + '. ' + (auto.count - 1 === 1 ? 'A centred full-depth partition divides' : (auto.count - 1) + ' equally spaced full-depth partitions divide') + ' the case into ' + auto.count + ' clear openings of ' + fmt(round((clearW - (auto.count - 1) * t) / auto.count)) + ' mm.')
    if (!Number.isInteger(bays) || bays < 1 || bays > MAX_BAYS) {
      issue('Bays', bays, '1–' + MAX_BAYS, 'Enter a whole bay count.', 'bays', '')
      suggest({ bays: Math.max(1,Math.min(MAX_BAYS,Math.round(bays))) }, 'bays')
    }
    if (i.scope !== 'all' && i.scope >= bays && i.doors !== 'none') issue('Door scope', i.scope + 1, bays, 'The selected opening is missing.', 'bays', '')
    if (t < 16 || t > 25) issue('Case joints', t, '16–25', 'The confirmat recipe requires these panel thicknesses.')
    if (clearW > 0 && clearH > 0 && bodyD > 0 && Number.isInteger(bays) && bays >= 1 && bays <= MAX_BAYS) {
      const bayWidth = (clearW - (bays - 1) * t) / bays
      const minBay = Math.max(80, 2 * r.fit + 40)
      const upperSpan = r.span
      if (bayWidth > upperSpan + EPS || bayWidth < minBay) {
        const tooWide = bayWidth > upperSpan
        issue('Bay 1 clear span', round(bayWidth), tooWide ? upperSpan : minBay, tooWide ? 'Side-supported shelves need an intermediate support.' : 'Bay too narrow for this recipe.', tooWide ? 'width' : 'bays')
        const n = tooWide ? Math.ceil((W - t) / (upperSpan + t)) : Math.floor((W - t) / (minBay + t))
        if (n >= 1 && n <= MAX_BAYS && n !== bays) suggest({ bays: n }, 'bays')
        suggest({ width: tooWide ? down(bays * (upperSpan + t) + t) : up(bays * (minBay + t) + t) }, 'width')
      }
      const jointZ = (from:number,to:number) => {
        const edge = Math.min(37,round((to-from)/3))
        return [round(from+edge),round(to-edge)]
      }
      const topBaseZ=jointZ(0,bodyD)
      add('F-L', 'Side', 'Left side', box(0,0,0,t,H,bodyD), H, bodyD, { drilling: 'Outside face, top/base joint centre ' + fmt(t/2) + ' mm from ends, at '+topBaseZ.map(fmt).join(', ')+' mm from front.' })
      add('F-R', 'Side', 'Right side', box(W-t,0,0,t,H,bodyD), H, bodyD, { drilling: 'Outside face, top/base joint centre ' + fmt(t/2) + ' mm from ends, at '+topBaseZ.map(fmt).join(', ')+' mm from front.' })
      add('F-T', 'Top', 'Top', box(t,H-t,0,clearW,t,bodyD), clearW, bodyD, { drilling: 'Centre edge pilot at both ends; transfer paired joint positions from sides.' })
      add('F-B', 'Base', 'Base', box(t,0,0,clearW,t,bodyD), clearW, bodyD, { drilling: 'Centre edge pilot at both ends; transfer paired joint positions from sides.' })
      for (const side of ['F-L','F-R']) for (const panel of ['F-T','F-B']) {
        topBaseZ.forEach((z,n)=>hw(side+'-'+panel+'-'+(n+1),'CASE-SCREW',[side,panel],{
          box:box(side==='F-L'?-2:W-3,(panel==='F-T'?H-t/2:t/2)-3,z-3,5,6,6),assemblyOnly:true
        }))
      }
      if (i.back) {
        add('F-K', 'Back', 'Applied back', box(0,0,bodyD,W,H,m.back), H, W, { t: m.back, drilling: 'Rear face perimeter: centre screw line on each case member; maximum 150 mm spacing.' })
        many('F-K','BACK-SCREW',['F-K','F-L','F-R','F-T','F-B'], 2 * Math.ceil(H / 150) + 2 * Math.ceil(W / 150))
      } else if (r.brace === 'rail') d.notes.push('Rear rails brace the open back and occupy ' + fmt(t) + ' mm of depth in the upper ' + recipe.railHeight + ' mm.')
      for (const id of ['F-L','F-R']) {
        hw(id+'-TIP','ANTI-TIP',[id,'F-T'])
        hw(id+'-TIP-W',wallSku,[id,'F-T'])
        many(id+'-TIP-B','BOARD-SCREW',[id,'F-T'],2)
      }
      for (let n=1; n<bays; n++) {
        const id = 'D' + n
        add(id, 'Divider', 'Divider ' + n, box(t+n*bayWidth+(n-1)*t,t,0,t,clearH,bodyD), clearH, bodyD, {
          drilling: 'Centre edge pilot at top and bottom; transfer paired fixing positions from case panels.'
        })

      }
      for (let n=0; n<bays; n++) {
        const bay: Bay = { id: n, x: round(t + n*(bayWidth+t)), width: round(bayWidth), openings: [], shelfDepth: bodyD }
        d.bays.push(bay)
        if (!i.back && r.brace === 'rail' && bay.width > 0) {
          const id = 'R' + (n+1)
          add(id,'Brace rail','Rear brace rail',box(bay.x,H-t-recipe.railHeight,bodyD-t,bay.width,recipe.railHeight,t),bay.width,recipe.railHeight,{ bay:n, drilling:'Centre edge pilot, 20 mm from upper and lower ends.' })
          many(id+'-JOINT','CASE-SCREW',[id,n ? 'D'+n : 'F-L', n === bays-1 ? 'F-R' : 'D'+(n+1)],4)
        }
      }
      const frontBays = d.bays.filter(b => i.scope === 'all' || i.scope === b.id)
      const slide = p.slide
      const trackAxis = slide.axisOffset + (slide.axesFollowThickness ? t : 0)
      const lanePitch = slide.lanePitch + (slide.axesFollowThickness ? t : 0)
      const slideSetback = slide.setback + (slide.axesFollowThickness ? Math.max(0,2*(t-18)) : 0)
      const hinge = p.hinge
      const panelMass = (w: number,h: number) => w*h*t*m.density/1e9
      if (i.doors === 'hinged') for (const bay of frontBays) {
        const bH = clearH - hinge.top - hinge.bottom
        const cap = Math.min(hinge.maxWidth, r.doorWidth)
        const countOptions = i.leaves === 'auto' ? [1,2] : [i.leaves]
        const swingCap = space.swing || Infinity
        const widths = countOptions.map(count => ({ count, width: round((bay.width-2*hinge.side-(count-1)*hinge.meeting)/count) }))
        const maxWidth = Math.min(cap, swingCap - t)
        const pick = widths.find(v => v.width > 100 && v.width <= maxWidth + EPS && hinge.limits.some(l => bH <= l.height && panelMass(v.width,bH)+hinge.fittingMass <= l.mass)) ?? widths.at(-1)!
        if (pick.width > maxWidth || pick.width <= 100) {
          issue('Bay '+(bay.id+1)+' hinged front', pick.width, pick.width <= 100 ? '> 100' : round(maxWidth), pick.width <= 100 ? 'Leaf cannot fit the specified cup and pull.' : swingCap - t < cap ? 'Measured room is too small for the hinge swing.' : 'Leaf exceeds the selected width cap.', 'width')
          const bayCap = pick.count * maxWidth + 2 * hinge.side + (pick.count-1)*hinge.meeting
          if (maxWidth > 100) suggest({ width: down(bays*(bayCap+t)+t) }, 'width')
          if (i.scope === 'all' && bays < MAX_BAYS) suggest({ bays: bays+1 }, 'bays')
        }
        if (t < hinge.minT || t > hinge.maxT) issue('Hinge front', t, hinge.minT+'–'+hinge.maxT, 'Front thickness is outside the supported inset setup.', 'doors')
        const mass = panelMass(pick.width,bH)+hinge.fittingMass
        const limit = hinge.limits.find(l => bH <= l.height && mass <= l.mass)
        if (!limit || bH < 200) {
          const end = hinge.limits.at(-1)!
          issue('Bay '+(bay.id+1)+' hinged front', fmt(bH)+' mm / '+fmt(mass)+' kg', '200–'+end.height+' mm / ≤ '+end.mass+' kg', 'Hinge-count guidance cannot support this leaf.', 'height', '')
          const maxH = Math.min(end.height, (end.mass-hinge.fittingMass)*1e9/(Math.max(1,pick.width)*t*m.density))
          suggest({ height: bH < 200 ? up(200+2*t+hinge.top+hinge.bottom) : down(maxH+2*t+hinge.top+hinge.bottom) }, 'height')
        }
        if (pick.count === 2 && i.leaves === 'auto') d.notes.push('Bay '+(bay.id+1)+' uses a hinged pair: one leaf would be '+fmt(widths[0].width)+' mm wide, over the '+fmt(round(maxWidth))+' mm '+(swingCap - t < cap ? 'measured swing room' : maxWidth === hinge.maxWidth ? 'hinge leaf limit' : 'leaf width preference')+'.')
        bay.opening = bay.width
        bay.access = Math.max(0, bay.width - pick.count * 12)
        if (bay.access < r.access) {
          issue('Bay '+(bay.id+1)+' access', round(bay.access), r.access, 'Hinges reduce the useful clear opening.', 'width')
          suggest({ width: up(bays * (r.access + pick.count * 12 + t) + t) }, 'width')
        }
        for (let n=0;n<pick.count;n++) {
          if (pick.width <= 0 || bH <= 0) continue
          const hand = pick.count === 2 ? n === 0 ? 'left' : 'right' : i.handing
          const id = 'H'+(bay.id+1)+'-'+(n+1)
          const x = bay.x+hinge.side+n*(pick.width+hinge.meeting)
          const pivot = hand === 'left' ? x : x + pick.width
          const count = limit?.count ?? 0
          const bores = Array.from({length:count},(_,j)=>round(90+j*(bH-180)/Math.max(1,count-1)+(bay.id%2?9:-9)))
          const mount = hand === 'left' ? bay.id ? 'D'+bay.id : 'F-L' : bay.id === bays-1 ? 'F-R' : 'D'+(bay.id+1)
          const direction = hand === 'left' ? 'left' : 'right'
          add(id,'Door',direction === 'left' ? 'Left hinged leaf' : 'Right hinged leaf',box(x,t+hinge.bottom,0,pick.width,bH,t),bH,pick.width,{
            bay:bay.id, drilling:'Inside face: Ø'+hinge.cup+' × '+hinge.boreDepth+' cup, centre '+fmt(hinge.boreEdge+hinge.cup/2)+' mm from '+direction+' edge, centres '+bores.map(fmt).join(', ')+' mm from bottom; use 45/9.5 screw template. Pull on opposite edge.'
          })
          const panel = d.parts.find(part => part.id === mount)
          if (panel) panel.drilling += ' ' + id + ': plate on bay '+(bay.id+1)+' face, '+fmt(hinge.plateOffset+t)+' mm from front; paired holes ±16 mm at '+bores.map(v => fmt(v+t+hinge.bottom)).join(', ')+' mm above base datum.'
          d.doors.push({id,run:bay.id+1,lane:0,hand,mass:round(mass),openX:x,travel:0,angle:hinge.angle,pivot})
          many(id+'-H',hinge.sku,[id,mount],count)
          bores.forEach((bore,j)=>hw(id+'-P-'+(j+1),hinge.plate,[id,mount],{
            box:box(hand==='left'?bay.x:bay.x+bay.width-3,bore+t+hinge.bottom-16,hinge.plateOffset+t-8,3,32,16),assemblyOnly:true
          }))
          many(id+'-PS','HINGE-SCREW',[mount],count*2,{note:'Mounting plate screws'})
          many(id+'-CS','HINGE-SCREW',[id],count*2,{note:'Hinge cup screws'})
          hw(id+'-PULL','PULL',[id])
        }
      }
      if (i.doors === 'sliding' && frontBays.length) {
        const continuous = i.scope === 'all' && i.slidingMount !== 'partitioned' && (clearW <= slide.maxTrack || i.slidingMount === 'continuous')
        const runs = continuous ? [{ x:t, width:clearW, bays:frontBays }] : frontBays.map(b => ({ x:b.x, width:b.width, bays:[b] }))
        if (runs.length > 1) d.notes.push(runs.length+' separate track runs use '+runs.length*2+' leaves and '+runs.length+' SlideLine kits, with the partitions as mounting faces.')
        else if (frontBays.length > 1) d.notes.push('One continuous track runs across '+frontBays.length+' bays; the divider'+(frontBays.length>2?'s are':' is')+' set back behind both lanes and does not split the doors.')
        if (t < slide.minT || t > slide.maxT) issue('Sliding front',t,slide.minT+'–'+slide.maxT,'Front thickness does not fit the supported lane layout.','doors')
        for (const [j, run] of runs.entries()) {
          const number = j+1
          const id = 'SL'+number
          const leafW = round((run.width-2*slide.end+slide.overlap)/2)
          const leafH = round(clearH-slide.drop)
          const length = round(run.width)
          const travel = round(Math.max(0,run.width-2*slide.end-leafW-slide.stop))
          const leftGap = [run.x+slide.end,run.x+slide.end+travel]
          const rightGap = [run.x+run.width-slide.end-travel,run.x+run.width-slide.end]
          const mass = panelMass(leafW,leafH)+slide.fittingMass
          if (length > slide.maxTrack) {
            issue('Track '+number,length,slide.maxTrack,'A profile cannot span this opening. Use pairs separated by a mounting partition.','width')
            if (i.slidingMount !== 'continuous') suggest({ bays: Math.max(bays+1,Math.ceil((W-t)/(slide.maxTrack+t))) }, 'bays')
            else suggest({ slidingMount:'partitioned', bays:Math.max(bays,Math.ceil((W-t)/(slide.maxTrack+t))) }, 'bays')
            suggest({ width:down(continuous ? slide.maxTrack+2*t : bays*(slide.maxTrack+t)+t) }, 'width')
          }
          if (leafH < 160 || leafW < slide.minLeafWidth || mass > slide.maxMass || travel < 60) {
            issue('Track '+number+' leaves',fmt(leafW)+' × '+fmt(leafH)+' / '+fmt(mass)+' kg','≥ '+slide.minLeafWidth+' × 160 / ≤ '+slide.maxMass+' kg','Leaf fittings, travel or mass exceed the supported layout.','doors','')
            if (mass > slide.maxMass) {
              const maxH = (slide.maxMass-slide.fittingMass)*1e9/(Math.max(1,leafW)*t*m.density)
              suggest({height:down(maxH+2*t+slide.drop)},'height')
              if (i.scope === 'all') suggest({ bays:Math.max(2,bays+1), slidingMount:'partitioned' }, 'bays')
            }
            if (leafH < 160) suggest({height:up(160+slide.drop+2*t)},'height')
            if (leafW < slide.minLeafWidth || travel < 60) {
              const required = Math.max(2*slide.minLeafWidth+2*slide.end-slide.overlap,120+2*slide.end+slide.overlap+2*slide.stop)
              suggest({width:up(continuous ? required+2*t : bays*(required+t)+t)},'width')
            }
          }
          for (const bay of run.bays) {
            const left = overlap(bay.x,bay.x+bay.width,leftGap[0],leftGap[1])
            const right = overlap(bay.x,bay.x+bay.width,rightGap[0],rightGap[1])
            bay.access = round(Math.max(left,right))
            bay.opening = run.width
            if (bay.access + EPS >= Math.max(60,r.access)) continue
            issue('Bay '+(bay.id+1)+' sliding access',bay.access,Math.max(60,r.access),'Parked leaves obstruct the bay. Separate tracks can expose the opening.','doors')
            if (continuous && bays > 1) suggest({slidingMount:'partitioned'},'doors')
            const target = 2*Math.max(60,r.access)+2*slide.end+slide.overlap+2*slide.stop
            suggest({width:up(continuous ? target+2*t : bays*(target+t)+t)},'width')
          }
          if (leafW <= 0 || leafH <= 0) continue
          const ids = [id+'-1',id+'-2']
          d.runs.push({id:number,x:run.x,width:run.width,length,access:travel,openLeft:round(travel),openRight:round(-travel),ids})
          ids.forEach((leaf,n) => {
            const x = round(run.x + (n ? run.width-slide.end-leafW : slide.end))
            const y = t+slide.drop/2
            add(leaf,'Door','Sliding leaf '+(n+1),box(x,y,n*lanePitch,leafW,leafH,t),leafH,leafW,{
              bay:run.bays.length === 1 ? run.bays[0].id : null, drilling:'Inside face: screw runner and guide fittings using Hettich SlideLine 12 template, fitting axes '+fmt(slide.fittingInset)+' mm from both ends. Recess pull flush, clear of the overlap.'
            })
            d.doors.push({id:leaf,run:number,lane:n,mass:round(mass),openX:round(x+(n ? -travel : travel)),travel,angle:0,pivot:x})
            hw(leaf+'-PULL','RECESSED-PULL',[leaf])
          })
          hw(id+'-KIT',slide.sku,ids)
          const profileScrews = 4 * (1 + Math.ceil(Math.max(1,length-40)/250))
          for (const item of slide.supplied) {
            const required = item.sku==='SL-PROFILE-SCREW' ? profileScrews : item.count
            for (let n=1;n<=required;n++) {
              const axis = trackAxis + ((n-1)%2)*lanePitch
              const note = item.sku === 'SL-PROFILE' ? 'Cut to '+fmt(length)+' mm. '+(n<3 ? 'Lower' : 'Upper')+' profile, axis '+fmt(axis)+' mm from front.' : undefined
              const geometry = item.sku === 'SL-PROFILE' ? box(run.x,n<3 ? t : H-t-6,axis-8,length,6,16) : undefined
              hw(id+'-'+item.sku+'-'+n,item.sku,ids,{suppliedBy:n<=item.count?id+'-KIT':undefined,note,box:geometry})
            }
          }
          for (const part of d.parts.filter(part=>part.id==='F-B'||part.id==='F-T')) {
            part.drilling += ' Track '+number+': '+(part.id==='F-B'?'upper base':'underside of top')+' face. Axes '+fmt(trackAxis)+' and '+fmt(trackAxis+lanePitch)+' mm from front, transfer fixing holes from the profiles.'
          }
        }
        if (i.slidingMount === 'auto' && !continuous && bays === 1 && i.scope === 'all' && clearW > slide.maxTrack) {
          suggest({ bays:Math.ceil((W-t)/(slide.maxTrack+t)) }, 'bays')
        }
      }
      const continuousRun = d.runs.find(run => i.scope === 'all' && d.bays.length > 1 && run.width === clearW)
      if (continuousRun) for (const part of d.parts.filter(part => part.role === 'Divider')) {
        part.box.z = slideSetback
        part.box.d = round(bodyD - slideSetback)
        part.b = part.box.d
        part.blankB = round(part.b - m.edge)
        part.drilling += ' Front edge set back '+fmt(slideSetback)+' mm behind the continuous lanes.'
      }
      for (const divider of d.parts.filter(part=>part.role==='Divider')) {
        const positions=jointZ(divider.box.z,divider.box.z+divider.box.d)
        divider.drilling += ' Pilot axes '+positions.map(n=>fmt(n-divider.box.z)).join(', ')+' mm from divider front edge.'
        for (const panel of ['F-T','F-B']) {
          const end=d.parts.find(part=>part.id===panel)!
          end.drilling += ' '+divider.id+': through the '+(panel==='F-T'?'top':'bottom')+' face, '+fmt(divider.box.x)+' mm from left end, at '+positions.map(fmt).join(', ')+' mm from front.'
          positions.forEach((z,n)=>hw(divider.id+'-'+panel+'-'+(n+1),'CASE-SCREW',[divider.id,panel],{
            box:box(divider.box.x+t/2-3,(panel==='F-T'?H:-3),z-3,6,3,6),assemblyOnly:true
          }))
        }
      }
      for (const bay of d.bays) {
        const n = bay.id
        const config = i.bayRules[n] ?? {}
        const mode = config.mode ?? i.mode
        const levels = config.levels ?? i.levels
        const hasDoor = frontBays.includes(bay)
        const front = hasDoor && i.doors === 'sliding' ? slideSetback : hasDoor && i.doors === 'hinged' ? hinge.setback : 0
        const railY = !i.back && r.brace === 'rail' ? H-t-recipe.railHeight : Infinity
        const minOpening = (config.itemHeight ?? (r.itemHeight || (mode === 'auto' ? 200 : 0))) + r.hand
        const pitch = r.grid > 0 && mode !== 'manual' ? Math.ceil((minOpening+t-EPS)/r.grid)*r.grid : minOpening+t
        const max = Math.max(0,Math.min(MAX_LEVELS,1+Math.floor((clearH-minOpening+EPS)/pitch)))
        if (mode === 'target' && (!Number.isInteger(levels) || levels < 1 || levels > MAX_LEVELS)) {
          issue('Bay '+(n+1)+' storage levels',levels,'1–'+MAX_LEVELS,'Enter a whole storage level count.','levels','')
          const corrected = Math.max(1,Math.min(MAX_LEVELS,Math.round(levels)))
          if (config.levels === undefined) suggest({levels:corrected},'levels')
          else suggest({bayRules:{...i.bayRules,[n]:{...config,levels:corrected}}},'levels')
        }
        if (max === 0 || (mode === 'target' && levels > max)) {
          issue('Bay '+(n+1)+' storage levels',mode === 'auto' ? minOpening : levels, mode === 'auto' ? clearH : max,
            mode === 'auto' ? 'No compartment can fit the requested item with hand clearance.' : 'Shelf thickness and useful opening height exceed the case.',mode === 'auto' ? 'height' : 'levels',mode === 'auto' ? 'mm' : '')
          if (max && mode !== 'auto') {
            if (config.levels === undefined) suggest({levels:max},'levels')
            else suggest({bayRules:{...i.bayRules,[n]:{...config,levels:max}}},'levels')
          }
          const want = mode === 'auto' ? 1 : Math.max(1,Math.ceil(levels))
          const required = (want-1)*pitch+minOpening+2*t
          suggest({height:up(Math.max(H,required))},'height')
        }
        const count = Math.min(MAX_LEVELS, Math.max(0,Math.floor(mode === 'auto' ? max-1 : levels-1)))
        const originals = [...i.shelves].sort((a,b)=>a.y-b.y)
        let previousY = 0
        const requested = mode === 'manual'
          ? i.shelves.filter(s => !config.omit?.includes(s.id)).map(s => ({...s,y:config.positions?.[s.id] ?? s.y}))
          : Array.from({length:count},(_,index) => {
            const s = originals[index]
            const delta = (clearH+t)*(index+1)/(count+1)
            const latest = clearH-minOpening-(count-index-1)*pitch
            const offset = r.grid ? Math.max(previousY+pitch,Math.floor((Math.min(delta,latest)+EPS)/r.grid)*r.grid) : delta
            previousY = offset
            const y = t+offset
            return s ? {...s,y:round(y)} : {id:'AUTO'+(index+1),width:0,depth:0,y:round(y),fixed:false,reuse:false}
          })
        if (mode !== 'manual' && i.shelves.some(s => s.reuse)) issue('Reused boards','Automatic positions','Manual layout','Keep reused boards in manual layout.', 'levels', '')
        if (mode === 'auto' && max > 0) d.notes.push('Bay '+(n+1)+' fits '+max+' storage '+(max === 1 ? 'level' : 'levels')+' at '+fmt(minOpening)+' mm minimum clear height.')
        const sorted = requested.sort((a,b)=>a.y-b.y || a.id.localeCompare(b.id))
        const clippedDepth = (from: number, to: number) => round(bodyD-front-(to>railY+EPS && from<H-t ? t : 0))
        bay.shelfDepth = round(bodyD-front)
        let floor = t
        const appendOpening = (ceiling: number, id: string) => {
          const height = round(ceiling-floor)
          const depth = clippedDepth(floor,ceiling)
          bay.openings.push({y:floor,height,depth})
          if (height+EPS < minOpening && (mode === 'manual' || max > 0 && (mode === 'auto' || levels <= max))) {
            issue(id,height,minOpening,'This compartment is below the requested clear height.','height')
            if (id === 'Bay '+(n+1)) suggest({height:up(H+minOpening-height)},'height')
          }
          if (depth+EPS < r.itemDepth) {
            issue(id,depth,r.itemDepth,'Front fittings or rear bracing reduce usable depth.','depth')
            suggest({depth:up(D+r.itemDepth-depth)},'depth')
          }
        }
        for (const s of sorted) {
          const id = n ? s.id+'-B'+(n+1) : s.id
          const fit = s.fixed || s.reuse ? 0 : r.fit
          const a = round(bay.width - 2*fit)
          const shelfT = s.reuse ? s.reuseThickness ?? t : t
          const maxDepth = clippedDepth(s.y-shelfT,s.y)
          const depth = s.reuse ? s.depth : s.cutDepth ?? maxDepth
          if (!s.reuse && s.cutDepth!==undefined && s.cutDepth>maxDepth+EPS) {
            issue(id,s.cutDepth,round(maxDepth),'This shelf depth exceeds the available opening.','depth')
            suggest({depth:up(D+s.cutDepth-maxDepth)},'depth')
          }
          if (mode === 'manual' && r.grid && !s.fixed && !s.reuse) {
            const gridY = round(t+r.grid*Math.round((s.y-t)/r.grid))
            if (Math.abs(gridY-s.y)>EPS) {
              issue(id,s.y,gridY,'Adjustable shelf elevation does not match the pin grid.','levels')
              if (gridY-shelfT>=floor&&gridY<=H-t) suggest({bayRules:{...i.bayRules,[n]:{...config,positions:{...config.positions,[s.id]:gridY}}}},'levels')
            }
          }
          if (s.y-shelfT < floor-EPS || s.y>H-t+EPS) {
            issue(id,s.y,fmt(floor+shelfT)+'–'+fmt(H-t),'Shelf elevation intersects an adjacent part.','height')
            if (s.y>H-t) suggest({height:up(s.y+t)},'height')
          }
          if (a <= 0 || depth < 55) {
            issue(id,Math.min(a,depth),'55 mm support depth','No board fits the shelf supports after fittings and clearances.','depth')
            if (!s.reuse && s.cutDepth===undefined && depth < 55) suggest({depth:up(D+55-depth)},'depth')
            continue
          }
          if (s.reuse && (Math.abs(s.width-a)>EPS || depth>maxDepth+EPS || n>0)) {
            issue(id,fmt(s.width)+' × '+fmt(depth),fmt(a)+' × ≤ '+fmt(maxDepth),'Locked existing board requires a matching bay and enough depth.','width','')
            if (n === 0 && Math.abs(s.width-a)>EPS) suggest({width:round((s.width+2*fit+t)*bays+t)},'width')
            if (depth>maxDepth+EPS) suggest({depth:up(D+depth-maxDepth)},'depth')
            if (bays>1) suggest({bays:1},'bays')
          }
          appendOpening(s.y-shelfT,id)
          floor = s.y
          const x = round(bay.x+fit)
          const sides = [n ? 'D'+n : 'F-L',n===bays-1 ? 'F-R' : 'D'+(n+1)]
          const rear = round(front+depth)
          const holeZ = jointZ(front,rear)
          const fixed = !!(s.fixed || s.reuse)
          const underside = s.y-shelfT
          add(id,'Shelf',s.fixed || s.reuse ? 'Fixed shelf' : 'Adjustable shelf',box(x,s.y-shelfT,front,s.reuse?s.width:a,shelfT,depth),s.reuse?s.width:a,depth,{
            bay:n,shelfId:s.id,existing:s.reuse,t:shelfT,drilling:fixed ? 'Underside: transfer holes from angles at both ends, '+holeZ.map(z=>fmt(z-front)).join(', ')+' mm from front.' : 'No board drilling. Four pins support the underside.'
          })
          sides.forEach((side,j) => {
            const joining = d.parts.find(part=>part.id===side)
            if (joining) joining.drilling += ' '+id+': '+(fixed ? 'set angle top flush with underside '+fmt(underside)+' mm up' : 'Ø5 × 8 pin centres '+fmt(underside-2.5)+' mm up')+', '+holeZ.map(fmt).join(', ')+' mm from case front on bay '+(n+1)+' face.'
            holeZ.forEach((z,k)=>{
              const fastener=id+'-S'+j+k
              if (fixed) {
                hw(fastener,'SHELF-ANGLE',[id,side],{box:box(j?bay.x+bay.width-20:bay.x,underside-20,z-5,20,20,10),assemblyOnly:true})
                many(fastener+'-SC','BOARD-SCREW',[id,side],2)
              } else hw(fastener,'PIN-5',[id,side],{box:box(j?bay.x+bay.width-9:bay.x,underside-5,z-2.5,9,5,5)})
            })
          })
        }
        appendOpening(H-t,'Bay '+(n+1))
        d.levels += bay.openings.length
      }
    }
  }
  if (d.hardware.some(h=>h.sku==='WALL-UNKNOWN')) d.provisional.push('Wall fixing points located • select anchors to suit the wall.')
  const stockL = m.stockLength-2*m.trim
  const stockW = m.stockWidth-2*m.trim
  for (const part of d.parts.filter(part=>!part.existing)) {
    const fits = part.blankA > 0 && part.blankB > 0 && (part.blankA <= stockL && part.blankB <= stockW || part.grain === 'Either' && part.blankA <= stockW && part.blankB <= stockL)
    if (fits) continue
    issue(part.id,fmt(part.blankA)+' × '+fmt(part.blankB),fmt(stockL)+' × '+fmt(stockW),'Saw blank does not fit trimmed sheet with the selected grain.',undefined,'mm')
    if (i.form === 'wall' && part.shelfId) {
      const caps = { width:stockL, depth:stockW+m.edge }
      for (const key of ['width','depth'] as const) if (part.box[key==='width'?'w':'d']>caps[key]) {
        suggest({shelves:i.shelves.map(s=>s.id===part.shelfId ? {...s,[key]:down(caps[key])}:s)},key)
      }
    } else if (i.form === 'case') {
      if (['Side','Back','Divider','Door'].includes(part.role) && part.blankA>stockL) suggest({height:down(H-(part.blankA-stockL))},'height')
      if (['Top','Base','Back'].includes(part.role) && (part.role==='Back' ? part.blankB>stockW : part.blankA>stockL)) suggest({width:down(W-(part.role==='Back' ? part.blankB-stockW : part.blankA-stockL))},'width')
      if (['Shelf','Top','Base','Side','Divider'].includes(part.role) && part.blankB>stockW) suggest({depth:down(D-(part.blankB-stockW))},'depth')
      if (['Shelf','Door','Brace rail'].includes(part.role) && d.bayCount < MAX_BAYS) suggest({bays:d.bayCount+1},'bays')
    }
  }
  d.label = d.parts.length ? !d.parts.some(p => p.role === 'Side') ? 'Wall shelves' : d.parts.some(p => p.role === 'Door') ? 'Cabinet' : 'Open bookcase' : d.label
  if (complete && !d.issues.length) {
    d.sheets = layout(d.parts,m)
    d.purchases = purchases(d.hardware,d.sheets)
    d.steps = assembly(d)
  }
  return { intent:i, design:d, repairs, released:[] }
}

/** Fewest bays that keep each clear shelf span, sliding run and hinged opening inside its limits. */
export function autoBays(i: Intent, p: Profiles = profiles): { count: number; reasons: string[] } {
  const { material: m, rules: r, space } = i
  const t = m.thickness
  const clearW = i.width - 2 * t
  const clearH = i.height - 2 * t
  const front = i.doors !== 'none' && i.scope === 'all'
  const mass = (w: number, h: number, fittings: number) => w * h * t * m.density / 1e9 + fittings
  const checks: { reason: (n: number) => string; ok: (bay: number, n: number) => boolean }[] = [
    { reason: () => 'the ' + fmt(round(clearW)) + ' mm clear width exceeds the ' + fmt(r.span) + ' mm shelf span between supports', ok: bay => bay <= r.span + EPS }
  ]
  if (front && i.doors === 'sliding' && i.slidingMount !== 'continuous') {
    const s = p.slide
    checks.push({ reason: () => 'one ' + fmt(round(clearW)) + ' mm run exceeds the ' + fmt(s.maxTrack) + ' mm maximum ' + s.sku + ' track, so the run becomes adjacent pairs', ok: (bay, n) => n > 1 || bay <= s.maxTrack + EPS })
    checks.push({ reason: () => 'a pair across one run would exceed the ' + s.maxMass + ' kg leaf limit', ok: (bay, n) => {
      const run = n > 1 ? bay : clearW
      return mass((run - 2 * s.end + s.overlap) / 2, clearH - s.drop, s.fittingMass) <= s.maxMass + EPS
    } })
  }
  if (front && i.doors === 'hinged') {
    const h = p.hinge
    const leaf = Math.min(h.maxWidth, r.doorWidth, (space.swing || Infinity) - t)
    const leaves = i.leaves === 'auto' ? 2 : i.leaves
    if (leaf > 100) checks.push({ reason: () => 'hinged leaves are limited to ' + fmt(round(leaf)) + ' mm, so ' + (leaves === 2 ? 'a pair' : 'one leaf') + ' cannot cover the opening', ok: bay => (bay - 2 * h.side - (leaves - 1) * h.meeting) / leaves <= leaf + EPS })
  }
  const failed = checks.filter(c => !c.ok(clearW, 1))
  for (let n = 1; n <= MAX_BAYS; n++) {
    const bay = (clearW - (n - 1) * t) / n
    if (checks.every(c => c.ok(bay, n))) return { count: n, reasons: failed.map(c => c.reason(n)) }
  }
  return { count: 1, reasons: [] }
}

function changes(a: Intent, b: Intent): Option['changes'] {
  const result: Option['changes'] = []
  const add = (key: string, from: string | number, to: string | number, unit = '') => {
    if (from !== to) result.push({key,from,to,unit})
  }
  if (a.form === 'wall') {
    for (const shelf of a.shelves) {
      const other = b.shelves.find(s=>s.id===shelf.id)
      if (other) {
        add(shelf.id+' width',shelf.width,other.width,'mm')
        add(shelf.id+' depth',shelf.depth,other.depth,'mm')
        add(shelf.id+' mounting height',shelf.y,other.y,'mm')
      }
    }
  } else {
    for (const key of fields) {
      if (key === 'bays' && a.bayMode === 'auto') {
        if (b.bayMode === 'set') add('bays','Auto',b.bays)
        continue
      }
      add(key,a[key],b[key],['width','height','depth'].includes(key)?'mm':'')
    }
    for (const key of new Set([...Object.keys(a.bayRules),...Object.keys(b.bayRules)].map(Number))) {
      const old = a.bayRules[key]
      const next = b.bayRules[key]
      add('Bay '+(key+1)+' levels',old?.levels??a.levels,next?.levels??b.levels)
      for (const shelf of a.shelves) add('Bay '+(key+1)+' '+shelf.id+' shelf position',old?.positions?.[shelf.id]??shelf.y,next?.positions?.[shelf.id]??shelf.y,'mm')
    }
    add('Track mounting',a.slidingMount,b.slidingMount)
  }
  return result
}

function signature(i: Intent) {
  return JSON.stringify([i.width,i.height,i.depth,i.bays,i.bayMode,i.levels,i.doors,i.slidingMount,i.shelves,i.bayRules])
}

function compare(a: number[], b: number[]) {
  return a.findIndex((v,n)=>Math.abs(v-b[n])>1e-10) < 0 ? 0 : a.reduce((order,v,n)=>order || (Math.abs(v-b[n])>1e-10 ? v-b[n] : 0),0)
}

export function solve(intent: Intent, customProfiles: Profiles = profiles): Result {
  const first = evaluate(intent,customProfiles,true)
  if (!first.design.issues.length) return {requested:first.design,options:[],conditional:[]}
  const found: Candidate[] = []
  const conditional: Candidate[] = []
  const queue = [first]
  const seen = new Set([signature(intent)])
  const ratio = (a: number,b: number) => Math.abs(b-a)/Math.max(Math.abs(a),1)
  const score = (c: Candidate) => {
    const i = c.intent
    const edits = changes(intent,i)
    const weights = edits.map(e=>({key:e.key,cost:typeof e.from==='number' && typeof e.to==='number' ? ratio(e.from,e.to) : 0}))
    const priority = weights.filter(e=>intent.priority==='dimensions' ? /width|height|depth/.test(e.key) : e.key.includes(intent.priority))
    const roles = i.doors===intent.doors ? 0 : 1
    const extras = Math.max(0,c.design.parts.length-first.design.parts.length)+Math.max(0,c.design.hardware.length-first.design.hardware.length)
    return [c.released.length,priority.reduce((n,e)=>n+e.cost,0),roles,weights.reduce((n,e)=>n+e.cost,0),extras]
  }
  for (let index=0; index<queue.length && index<140; index++) {
    const c = queue[index]
    for (const repair of c.repairs) {
      const i = {...c.intent,...repair.patch}
      const identity = signature(i)
      if (seen.has(identity) || !Object.values(repair.patch).every(v=>typeof v!=='number' || Number.isFinite(v)&&Math.abs(v)<=100000)) continue
      seen.add(identity)
      const next = evaluate(i,customProfiles)
      const edits = changes(intent,i)
      next.released = intent.locks.filter(l=>edits.some(e=>e.key.toLowerCase().includes(l) || l==='doors' && e.key==='Track mounting'))
      if (next.design.issues.length) queue.push(next)
      else (next.released.length ? conditional : found).push(next)
    }
  }
  const order = (a: Candidate,b: Candidate) => compare(score(a),score(b)) || signature(a.intent).localeCompare(signature(b.intent))
  const make = (c: Candidate): Option => ({ design:evaluate(c.intent,customProfiles,true).design,changes:changes(intent,c.intent),released:c.released })
  const ranked = found.sort(order)
  const options: Candidate[] = []
  const keys = new Set<string>()
  for (const candidate of ranked) {
    const key = changes(intent,candidate.intent).map(e=>e.key).join('/')
    if (keys.has(key)) continue
    keys.add(key)
    options.push(candidate)
    if (options.length===3) break
  }
  const releaseGroups = new Map<string,Candidate>()
  for (const c of conditional.sort(order)) if (!releaseGroups.has(c.released.join('/'))) releaseGroups.set(c.released.join('/'),c)
  return {requested:first.design,options:options.map(make),conditional:options.length ? [] : [...releaseGroups.values()].slice(0,4).map(make)}
}
