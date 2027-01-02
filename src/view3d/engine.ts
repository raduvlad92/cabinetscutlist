import * as THREE from 'three'
import { FURNITURE } from './names'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Design, Look, Setting } from '../model'
import {
  type Balance,
  type Drop,
  dropRests,
  dropStep,
  type Lean,
  leanStep,
  type Pendulum,
  pendulumRests,
  pendulumStep,
  penned,
  type Swing,
  swingRests,
  swingStep
} from '../physics'
import { placeBody } from './contents3d'
import { cameraLayers, hide } from './layers'
import { createLight, drawnInSoftware, type Light } from './light'
import { createMaterials, STAGE } from './materials'
import { settingOf } from './room3d'
import { buildModel, disposeModel, flexTo, type Model, type ModelOptions } from './scene'

/** Where a thing or the furniture was dragged to, as a place along its wall and up from the floor, in design coordinates. */
export type Moved = { along: number; up: number }
export type Handlers = {
  /** A new picture is on the screen: whatever is drawn over it has to follow. */
  frame: () => void
  part: (id: string) => void
  thing: (id: string) => void
  /** Empty wall or floor was clicked. */
  nothing: () => void
  drag: (id: string, to: Moved, phase: 'start' | 'move' | 'end') => void
  tugged: (how: 'held' | 'rocked' | 'fell') => void
}

const HOME_STAGE = new THREE.Vector3(Math.sin(0.5) * Math.cos(0.3), Math.sin(0.3), Math.cos(0.5) * Math.cos(0.3))
/** Into the room from its open side, a little to one side: toward the wall there is, or nearly straight between two. */
const homeRoom = (walls: { left: boolean; right: boolean }) => {
  const turn = walls.left && walls.right ? 0.1 : walls.right ? -0.36 : 0.36
  return new THREE.Vector3(Math.sin(turn) * Math.cos(0.07), Math.sin(0.07), Math.cos(turn) * Math.cos(0.07))
}
/** How much larger than life a bent shelf is drawn: real sags are a few millimetres. */
export const MAGNIFY = 10
/** The steady pull of the tipping test, kg: an adult leaning on the handle. */
export const TUG = 30

export type Engine = ReturnType<typeof createEngine>

/**
 * The live view: a scene that is rebuilt whenever the design changes, a camera that orbits it, and everything
 * that moves. Leaves have weight and stop where they meet something, clothes swing on their rails, things
 * drop onto their shelves and the whole piece can be pulled over. Frames are only drawn while something
 * moves, and every frame is lit the same way, so the picture does not change when it stops.
 */
export function createEngine(element: HTMLElement, handlers: Handlers) {
  // Without a graphics chip every frame takes a good part of a second: the picture is then drawn smaller, and
  // everything goes straight to where it comes to rest instead of moving there.
  const probe = document.createElement('canvas').getContext('webgl')
  const software = drawnInSoftware(probe)
  probe?.getExtension('WEBGL_lose_context')?.loseContext()
  const renderer = new THREE.WebGLRenderer({ antialias: !software, alpha: true, powerPreference: 'high-performance' })
  const still = software || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let sharpness = Math.min(window.devicePixelRatio || 1, software ? 0.75 : 2)
  renderer.setPixelRatio(sharpness)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const canvas = renderer.domElement
  canvas.className = 'viewport-canvas'
  element.prepend(canvas)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1, 10, 100000)
  cameraLayers(camera.layers)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = !still
  controls.dampingFactor = 0.09
  controls.maxPolarAngle = Math.PI / 2 - 0.03
  controls.minPolarAngle = 0.08
  controls.zoomSpeed = 0.8
  const materials = createMaterials()
  const light: Light = createLight(renderer, scene, camera)
  let environment: THREE.Texture | null = null

  let model: Model | null = null
  let setting: Setting | null = null
  let inRoom = false
  let frame = 0
  let last = 0
  let framed = ''

  // ── What moves ──
  const leaves = new Map<string, Swing>()
  let fronts = 0
  let pendulums: Pendulum[] = []
  let drops: Drop[] = []
  const flex = { now: 0, speed: 0, target: 0 }
  let lean: Lean = { angle: 0, speed: 0 }
  let tug: { time: number; balance: Balance; fixed: boolean; done: boolean } | null = null

  const invalidate = () => {
    delete canvas.dataset.still
    if (!frame) frame = requestAnimationFrame(tick)
  }

  function pose() {
    if (!model) return
    for (const leaf of model.leaves) {
      const s = leaves.get(leaf.id)
      const k = s && s.limit > 0 ? s.angle / s.limit : 0
      leaf.group.rotation.y = leaf.turn * k
      leaf.group.position.x = leaf.home + leaf.travel * k
    }
  }
  /** Give every leaf of the new model its place: the one it had, or the one the fronts are set to. */
  function adopt(next: Model) {
    const seen = new Set<string>()
    for (const leaf of next.leaves) {
      seen.add(leaf.id)
      // Sliding leaves move on the same rules: a full travel counts as a right angle.
      const limit = leaf.turn ? Math.abs(leaf.turn) : Math.PI / 2
      const old = leaves.get(leaf.id)
      if (!old) leaves.set(leaf.id, { angle: fronts * limit, speed: 0, limit, target: fronts * limit })
      else {
        const open = old.target ? old.target / old.limit : 0
        leaves.set(leaf.id, { angle: Math.min(limit, old.angle), speed: old.speed, limit, target: open * limit })
      }
    }
    for (const id of leaves.keys()) if (!seen.has(id)) leaves.delete(id)
  }

  /** Whether a closed door is in front of something at `x`, which then cannot swing out. Sliding doors always cover a part. */
  const shut = (x: number) =>
    !!model?.leaves.some(leaf => {
      if (!leaf.turn) return true
      return Math.abs(x - leaf.home + Math.sign(leaf.turn) * leaf.width * 0.5) < leaf.width * 0.5 + 60 && Math.abs(leaves.get(leaf.id)?.angle ?? 0) < 0.9
    })

  function step(dt: number): boolean {
    if (!model) return false
    let moving = false
    for (const leaf of model.leaves) {
      const s = leaves.get(leaf.id)
      if (!s || swingRests(s)) continue
      const next = still ? { ...s, angle: s.target ?? s.angle, speed: 0 } : swingStep(s, dt)
      leaves.set(leaf.id, next)
      moving = true
      // A door that swings drags air past the clothes behind it, which pulls them after it.
      if (still || !leaf.turn || Math.abs(next.speed) < 0.2) continue
      const reach = leaf.width * 1.3
      model.bodies.forEach((body, n) => {
        const near = 1 - Math.abs(body.x - leaf.home - Math.sign(leaf.turn) * -leaf.width * 0.5) / reach
        if (body.hangs && near > 0 && pendulums[n]) pendulums[n].speed -= next.speed * near * 2.6 * dt
      })
    }
    if (moving) pose()
    const sag = flex.now
    model.bodies.forEach((body, n) => {
      const drop = drops[n]
      const swing = pendulums[n]
      let dirty = false
      if (drop && !dropRests(drop)) {
        drops[n] = dropStep(drop, dt)
        dirty = true
        if (body.hangs && swing && drops[n].above === 0 && drops[n].speed === 0) swing.speed += Math.sin(n * 7.7) * 1.1
      }
      if (body.hangs && swing && !pendulumRests(swing)) {
        pendulums[n] = penned(pendulumStep(swing, 0, dt), shut(body.x) ? 12 : 400, 30)
        dirty = true
      }
      if (dirty) {
        moving = true
        placeBody(body, (drops[n]?.above ?? 0) - dip(body.rest, body.x) * sag, pendulums[n]?.angle ?? 0)
      }
    })
    if (Math.abs(flex.target - flex.now) > 0.004 || Math.abs(flex.speed) > 0.02) {
      // Boards spring: they go a little past where they come to rest.
      flex.speed += ((flex.target - flex.now) * 90 - flex.speed * 9) * dt
      flex.now = still ? flex.target : flex.now + flex.speed * dt
      bend()
      moving = true
    } else if (flex.now !== flex.target) {
      flex.now = flex.target
      flex.speed = 0
      bend()
      moving = true
    }
    if (tug) moving = pullOver(dt) || moving
    return moving
  }
  const dip = (rest: string | undefined, x: number) => (rest ? (model?.flex.find(f => f.id === rest)?.drop(x) ?? 0) : 0)
  function bend() {
    if (!model) return
    for (const f of model.flex) flexTo(f, flex.now)
    model.bodies.forEach((body, n) => {
      if (body.rest) placeBody(body, (drops[n]?.above ?? 0) - dip(body.rest, body.x) * flex.now, pendulums[n]?.angle ?? 0)
    })
  }

  /** The tipping test: a steady pull on the front, then let go. Fixed to the wall it only creaks. */
  function pullOver(dt: number): boolean {
    if (!tug || !model) return false
    tug.time += dt
    const { balance, fixed, time } = tug
    if (tug.done) {
      // Lying on its face for a moment, then stood up again.
      if (time < 1.5) return true
      lean = { angle: Math.max(0, lean.angle - dt * 2.6), speed: 0 }
      tilt(balance)
      if (lean.angle === 0) tug = null
      return true
    }
    if (fixed) {
      lean = { angle: time < 1 ? Math.abs(Math.sin(time * 34)) * 0.0035 * (1 - time) : 0, speed: 0 }
      tilt(balance)
      if (time < 1) return true
      tug = null
      handlers.tugged('held')
      return true
    }
    for (let n = 0; n < 4; n++) lean = leanStep(lean, balance, time < 1.3 ? TUG : 0, dt / 4)
    tilt(balance)
    if (lean.angle >= Math.PI / 2 - 0.001) {
      tug.done = true
      tug.time = 0
      handlers.tugged('fell')
    } else if (time > 1.4 && lean.angle === 0 && lean.speed === 0) {
      tug = null
      handlers.tugged('rocked')
    }
    return true
  }
  function tilt(balance: Balance) {
    if (!model) return
    const pivot = new THREE.Vector3(0, 0, -balance.foot)
    model.body.rotation.x = lean.angle
    model.body.position.copy(pivot).sub(pivot.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), lean.angle))
  }

  /** A picture that cannot keep up while it moves is drawn a little less sharp. */
  let heavy = 0
  function ease(since: number) {
    heavy = since > 75 && since < 1500 ? heavy + 1 : Math.max(0, heavy - 1)
    if (heavy < 6 || software || sharpness <= 0.75) return
    heavy = 0
    sharpness = Math.max(0.75, sharpness * 0.7)
    renderer.setPixelRatio(sharpness)
    light.resize()
  }

  function tick(now: number) {
    frame = 0
    const since = last ? now - last : 0
    last = now
    // A slow machine draws fewer frames, not slower ones: time is caught up with in small steps.
    let moving = false
    for (let left = Math.min(0.25, since / 1000), first = true; first || left > 0.001; left -= 0.034, first = false)
      moving = step(Math.min(0.034, Math.max(0, left))) || moving
    const turning = controls.update()
    // A wall the camera is behind makes way for the view, but keeps its shadows.
    for (const h of model?.hides ?? []) hide(h.object, h.behind(camera.position))
    // Only what moves changes a shadow; turning the view does not.
    if (moving) light.changed()
    if (moving || turning) ease(since)
    light.draw()
    handlers.frame()
    // Turning the view already asked for the next frame (its change event): one frame is asked for, never two,
    // or every frame would ask for two more and the view would be drawn ever more times a frame while it turns.
    if (moving || turning) frame ||= requestAnimationFrame(tick)
    else if (!frame) {
      last = 0
      // Says the picture is finished, for whoever wants to take one.
      canvas.dataset.still = ''
    }
  }

  function fit(keepDirection: boolean) {
    if (!model) return
    const bounds = model.room?.bounds ?? model.bounds
    const sphere = bounds.getBoundingSphere(new THREE.Sphere())
    const home = inRoom ? homeRoom(setting?.walls ?? { left: false, right: false }) : HOME_STAGE
    const direction = keepDirection ? camera.position.clone().sub(controls.target).normalize() : home.clone()
    camera.fov = inRoom ? 34 : 30
    // The nearest distance at which every corner is inside the view, plus room for the dimensions.
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize()
    const up = new THREE.Vector3().crossVectors(direction, right)
    const tan = Math.tan((camera.fov * Math.PI) / 360)
    const { min, max } = bounds
    let distance = 0
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of inRoom ? [min.z] : [min.z, max.z]) {
          const corner = new THREE.Vector3(x, y, z).sub(sphere.center)
          distance = Math.max(
            distance,
            Math.abs(corner.dot(up)) / tan + corner.dot(direction),
            Math.abs(corner.dot(right)) / (tan * camera.aspect) + corner.dot(direction)
          )
        }
    distance *= inRoom ? 1.05 : 1.32
    // In a narrow window the wall may run out of the picture, but never the furniture.
    if (inRoom) {
      let least = 0
      for (const x of [model.bounds.min.x, model.bounds.max.x])
        for (const y of [model.bounds.min.y, model.bounds.max.y]) {
          const corner = new THREE.Vector3(x, y, model.bounds.max.z).sub(sphere.center)
          least = Math.max(
            least,
            Math.abs(corner.dot(up)) / tan + corner.dot(direction),
            Math.abs(corner.dot(right)) / (tan * camera.aspect) + corner.dot(direction)
          )
        }
      distance = Math.min(distance, least * 1.5)
      distance = Math.max(distance, least * 1.1)
    }
    controls.target.copy(sphere.center)
    camera.position.copy(sphere.center).addScaledVector(direction, distance)
    camera.near = distance / 60
    camera.far = distance * 14
    camera.updateProjectionMatrix()
    controls.minDistance = sphere.radius * 0.35
    controls.maxDistance = distance * 2.2
    scene.fog = inRoom ? null : new THREE.Fog(STAGE.mat, distance * 1.5, distance * 4.5)
    light.aim(inRoom ? new THREE.Sphere(sphere.center, sphere.radius * 1.05) : sphere, setting)
    controls.update()
  }

  // ── Picking and dragging ──
  const ray = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const aim = (event: { clientX: number; clientY: number }) => {
    const rect = canvas.getBoundingClientRect()
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
    ray.setFromCamera(pointer, camera)
  }
  type Hit = { part?: string; thing?: string; cloth?: number }
  const hitAt = (event: { clientX: number; clientY: number }, clothes = false): Hit | null => {
    if (!model) return null
    aim(event)
    const held = clothes ? model.body.children.flatMap(group => group.children.filter(child => child instanceof THREE.InstancedMesh)) : []
    // A thing on a wall the camera is behind is out of reach: it is on a layer the ray does not see.
    const touch = model.room?.things.map(t => t.touch) ?? []
    const found = ray.intersectObjects([...model.pickable, ...touch, ...held], false)[0]
    if (!found) return null
    const { partId, thingId } = found.object.userData as { partId?: string; thingId?: string }
    if (found.object instanceof THREE.InstancedMesh) {
      const at = model.bodies.findIndex(body => body.parts.some(p => p.mesh === found.object && p.index === found.instanceId))
      return { cloth: at }
    }
    return { part: partId, thing: thingId }
  }
  /** Where the pointer meets the surface a thing is on, as along and up. */
  const onWall = (event: { clientX: number; clientY: number }, id: string): Moved | null => {
    if (!model || !setting) return null
    aim(event)
    const on = setting.met.find(m => m.thing.id === id)?.thing.on ?? 'back'
    const at = new THREE.Vector3()
    const slope = model?.room?.slope
    const surface =
      id === FURNITURE
        ? new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
        : on === 'slope' && slope
          ? slope
          : on === 'back' || on === 'slope'
            ? new THREE.Plane(new THREE.Vector3(0, 0, 1), setting.back)
            : new THREE.Plane(new THREE.Vector3(1, 0, 0), on === 'left' ? -setting.left : -setting.right)
    if (!ray.ray.intersectPlane(surface, at)) return null
    // Along the wall itself, which stays put while the furniture moves in front of it. Up a slope is still up.
    return { along: on === 'back' || on === 'slope' ? at.x - setting.left : setting.back + at.z, up: at.y }
  }
  let drag: { id: string; from: Moved; moved: boolean; x: number; y: number } | null = null
  const startDrag = (id: string, event: PointerEvent) => {
    const from = onWall(event, id)
    if (!from) return
    drag = { id, from, moved: false, x: event.clientX, y: event.clientY }
    controls.enabled = false
    handlers.drag(id, { along: 0, up: 0 }, 'start')
    window.addEventListener('pointermove', onDrag)
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', endDrag)
  }
  const onDrag = (event: PointerEvent) => {
    if (!drag) return
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return
    const at = onWall(event, drag.id)
    if (!at) return
    drag.moved = true
    canvas.style.cursor = 'grabbing'
    handlers.drag(drag.id, { along: at.along - drag.from.along, up: at.up - drag.from.up }, 'move')
  }
  const endDrag = () => {
    if (!drag) return
    const { id, moved } = drag
    drag = null
    controls.enabled = true
    canvas.style.cursor = ''
    window.removeEventListener('pointermove', onDrag)
    window.removeEventListener('pointerup', endDrag)
    window.removeEventListener('pointercancel', endDrag)
    handlers.drag(id, { along: 0, up: 0 }, 'end')
    if (!moved && id !== FURNITURE) handlers.thing(id)
  }

  let down: [number, number] | null = null
  const onDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button) return
    down = [event.clientX, event.clientY]
    const hit = inRoom ? hitAt(event) : null
    if (!hit?.thing) return
    // The orbit must not start: this pointer moves the thing.
    down = null
    event.stopImmediatePropagation()
    startDrag(hit.thing, event)
  }
  const onUp = (event: PointerEvent) => {
    if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) return
    down = null
    const hit = hitAt(event, inRoom)
    if (hit?.cloth !== undefined && hit.cloth >= 0) {
      nudge(hit.cloth)
      return
    }
    if (hit?.part) {
      if (inRoom && leaves.has(hit.part)) toggle(hit.part)
      handlers.part(hit.part)
    } else if (!hit) handlers.nothing()
  }
  const onMove = (event: PointerEvent) => {
    if (event.buttons || drag) return
    const hit = hitAt(event)
    canvas.style.cursor = hit?.thing ? 'move' : hit?.part ? 'pointer' : 'grab'
  }
  /** Push one garment: it swings and brushes its neighbours. */
  function nudge(n: number) {
    const body = model?.bodies[n]
    if (!body) return
    if (!body.hangs) {
      if (drops[n]) drops[n] = { above: 0.1, speed: 900, wait: 0 }
    } else
      model!.bodies.forEach((other, k) => {
        const far = Math.abs(other.x - body.x)
        if (other.hangs && far < 260 && pendulums[k]) pendulums[k].speed += 3.4 * (1 - far / 260) ** 2
      })
    invalidate()
  }
  function toggle(id: string) {
    const s = leaves.get(id)
    if (!s) return
    leaves.set(id, { ...s, target: s.target ? 0 : s.limit })
    // Sliding leaves share their opening: only one of a pair stands open.
    invalidate()
  }
  const resetView = () => {
    fit(false)
    invalidate()
  }
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = element
    if (!width || !height) return
    renderer.setSize(width, height, false)
    light.resize()
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    fit(framed !== '')
    invalidate()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(element)
  controls.addEventListener('change', invalidate)
  // Before the orbit controls see it, so a drag on a thing never turns the view.
  canvas.addEventListener('pointerdown', onDown, { capture: true })
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('dblclick', resetView)
  const size = { width: element.clientWidth, height: element.clientHeight }
  if (size.width && size.height) {
    renderer.setSize(size.width, size.height, false)
    light.resize()
    camera.aspect = size.width / size.height
  }

  return {
    camera,
    get model() {
      return model
    },
    invalidate,
    resetView,
    startDrag,
    toggle,
    /** Show a design. `settle` drops everything it holds into place instead of having it there. */
    show(design: Design, options: ModelOptions & { look: Look; settle: boolean }) {
      materials.dress(options.look)
      if (model) {
        scene.remove(model.root)
        disposeModel(model)
      }
      const room = !!options.inRoom
      if (room !== inRoom || !model) {
        inRoom = room
        scene.background = room ? materials.backdrop : null
        if (room && !environment && !software) {
          const maker = new THREE.PMREMGenerator(renderer)
          environment = maker.fromScene(new RoomEnvironment(), 0.03).texture
          maker.dispose()
        }
        scene.environment = room ? environment : null
        scene.environmentIntensity = 0.3
        light.mode(room)
      }
      const before = setting?.left
      setting = settingOf(design)
      // Everything is measured from the furniture's own corner. When it moves along the wall the camera goes with
      // the wall, so the room stands still and the furniture is what moves.
      if (room && model && before !== undefined && before !== setting.left) {
        camera.position.x += setting.left - before
        controls.target.x += setting.left - before
        light.shift(setting.left - before)
      }
      model = buildModel(design, materials, { ...options, fronts: options.fronts === 'hidden' ? 'hidden' : 'closed' })
      scene.add(model.root)
      light.windows(model.room?.windows ?? [])
      adopt(model)
      pose()
      pendulums = model.bodies.map((body, n) => ({ angle: 0, speed: options.settle && !still ? Math.sin(n * 5.3) * 0.6 : 0, length: body.length }))
      drops = model.bodies.map((body, n) =>
        options.settle && !still
          ? { above: body.hangs ? 10 : 90 + (n % 5) * 14, speed: 0, wait: (body.x / Math.max(1, design.width)) * 0.35 + (n % 7) * 0.018 }
          : { above: 0, speed: 0, wait: 0 }
      )
      if (options.settle && !still) model.bodies.forEach((body, n) => placeBody(body, drops[n].above, 0))
      if (flex.now) bend()
      if (lean.angle && tug) tilt(tug.balance)
      // Reframe only when the overall size changes, so picking something or typing a shelf height keeps the view.
      const box = (model.room?.bounds ?? model.bounds).getSize(new THREE.Vector3())
      // Another room, or another set of walls, is looked at from its own best side.
      const place = [room, design.intent.form, setting.walls.left, setting.walls.right].join('/')
      const key = [place, Math.round(box.x), Math.round(box.y), Math.round(box.z)].join('/')
      if (key !== framed) {
        fit(framed.startsWith(place + '/'))
        framed = key
      }
      invalidate()
    },
    /** Open or close every front. */
    fronts(open: number) {
      fronts = open
      for (const [id, s] of leaves) leaves.set(id, { ...s, target: open * s.limit })
      invalidate()
    },
    /** Show everything bent under its load, or straight again. */
    strain(on: boolean) {
      flex.target = on ? MAGNIFY : 0
      if (!on && !model?.flex.length) flex.now = 0
      invalidate()
    },
    tug(balance: Balance, fixed: boolean) {
      lean = { angle: 0, speed: 0 }
      tug = { time: 0, balance, fixed, done: false }
      invalidate()
    },
    dispose() {
      observer.disconnect()
      cancelAnimationFrame(frame)
      endDrag()
      controls.dispose()
      if (model) disposeModel(model)
      environment?.dispose()
      light.dispose()
      materials.dispose()
      renderer.dispose()
      canvas.remove()
    }
  }
}
