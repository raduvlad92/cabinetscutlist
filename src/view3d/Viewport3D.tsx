import { RotateCcw } from 'lucide-react'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Item } from '../contents'
import type { Design } from '../model'
import { type P3, toScene } from './geometry'
import { createMaterials, type Materials, STAGE } from './materials'
import { buildModel, disposeModel, type Fronts, type Model } from './scene'

type Props = {
  design: Design
  fronts: Fronts
  bay?: number
  selected?: string
  onSelect?: (id: string) => void
  outline?: Design
  fresh?: string[]
  /** The things the case holds, drawn on its shelves. */
  items?: Item[]
  /** Called once if WebGL cannot start, so the caller can show the drawn view instead. */
  onUnavailable: () => void
}

type Engine = {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  materials: Materials
  sun: THREE.DirectionalLight
  model: Model | null
  /** How far the leaves are open, 0 to 1, and where they are heading. */
  open: number
  target: number
  framed: string
  frame: number
  last: number
  invalidate: () => void
  fit: (keepDirection: boolean) => void
}

/** The view the model opens in: from the front, a little to the right and above. */
const HOME = new THREE.Vector3(Math.sin(0.5) * Math.cos(0.3), Math.sin(0.3), Math.cos(0.5) * Math.cos(0.3))
const ease = (t: number) => t * t * (3 - 2 * t)

/**
 * The live 3D view. The design is rebuilt as a scene on every change; the camera orbits, leaves swing or
 * slide when the fronts are opened, and a part is selected by clicking it. Dimensions and part buttons
 * are drawn over the canvas in the DOM, so they stay sharp, selectable by keyboard and readable by tests.
 */
export default function Viewport3D({ design, fronts, bay = 0, selected, onSelect, outline, fresh = [], items, onUnavailable }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const engine = useRef<Engine | null>(null)
  const select = useRef(onSelect)
  select.current = onSelect
  const [, redraw] = useState(0)
  const freshKey = fresh.join(',')

  // The renderer, lights and controls live as long as the component; `onUnavailable` is only called while it is created.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the engine is created once
  useEffect(() => {
    const element = host.current
    if (!element) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      onUnavailable()
      return
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.domElement.className = 'viewport-canvas'
    element.prepend(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(30, 1, 10, 100000)
    scene.add(new THREE.HemisphereLight('#ffffff', '#9fb5aa', 1.25))
    const sun = new THREE.DirectionalLight('#fff6e8', 2.6)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.0005
    sun.shadow.normalBias = 2
    sun.shadow.radius = 5
    const fill = new THREE.DirectionalLight('#dbe9ff', 0.55)
    scene.add(sun, sun.target, fill)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = !still
    controls.dampingFactor = 0.09
    controls.maxPolarAngle = Math.PI / 2 - 0.03
    controls.minPolarAngle = 0.08
    controls.zoomSpeed = 0.8

    const state: Engine = {
      renderer,
      scene,
      camera,
      controls,
      sun,
      materials: createMaterials(),
      model: null,
      open: 0,
      target: 0,
      framed: '',
      frame: 0,
      last: 0,
      invalidate() {
        if (!state.frame) state.frame = requestAnimationFrame(tick)
      },
      fit(keepDirection) {
        const model = state.model
        if (!model) return
        const sphere = model.bounds.getBoundingSphere(new THREE.Sphere())
        const direction = keepDirection ? camera.position.clone().sub(controls.target).normalize() : HOME.clone()
        // The nearest distance at which every corner of the model is inside the view, plus room for the dimensions.
        const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize()
        const up = new THREE.Vector3().crossVectors(direction, right)
        const tan = Math.tan((camera.fov * Math.PI) / 360)
        const { min, max } = model.bounds
        let distance = 0
        for (const x of [min.x, max.x]) {
          for (const y of [min.y, max.y]) {
            for (const z of [min.z, max.z]) {
              const corner = new THREE.Vector3(x, y, z).sub(sphere.center)
              distance = Math.max(
                distance,
                Math.abs(corner.dot(up)) / tan + corner.dot(direction),
                Math.abs(corner.dot(right)) / (tan * camera.aspect) + corner.dot(direction)
              )
            }
          }
        }
        distance *= 1.32
        controls.target.copy(sphere.center)
        camera.position.copy(sphere.center).addScaledVector(direction, distance)
        camera.near = distance / 60
        camera.far = distance * 14
        camera.updateProjectionMatrix()
        controls.minDistance = sphere.radius * 0.5
        controls.maxDistance = distance * 2.6
        scene.fog = new THREE.Fog(STAGE.mat, distance * 1.5, distance * 4.5)
        // The sun stands front-left and high; its shadow box covers the model with room for open leaves.
        const reach = sphere.radius * 1.9
        sun.position.copy(sphere.center).add(new THREE.Vector3(-0.55, 1.15, 0.8).multiplyScalar(sphere.radius * 3))
        sun.target.position.copy(sphere.center)
        const box = sun.shadow.camera
        box.left = box.bottom = -reach
        box.right = box.top = reach
        box.near = sphere.radius * 0.5
        box.far = sphere.radius * 8
        box.updateProjectionMatrix()
        fill.position.copy(sphere.center).add(new THREE.Vector3(1, 0.35, 0.9).multiplyScalar(sphere.radius * 3))
        controls.update()
      }
    }
    engine.current = state

    function tick(now: number) {
      state.frame = 0
      const dt = Math.min(0.05, (now - (state.last || now)) / 1000)
      state.last = now
      let moving = false
      if (state.open !== state.target) {
        const step = still ? 1 : 1 - Math.exp(-dt * 9)
        state.open += (state.target - state.open) * step
        if (Math.abs(state.target - state.open) < 0.002) state.open = state.target
        else moving = true
        pose(state)
      }
      if (controls.update()) moving = true
      const model = state.model
      if (model) {
        // Walls and ceilings are seen from inside the room only: from behind or above they would hide the model.
        model.wall.visible = camera.position.z > -model.wallZ + 1
      }
      renderer.render(scene, camera)
      redraw(n => n + 1)
      if (moving) state.invalidate()
      else state.last = 0
    }

    const resize = () => {
      const { clientWidth: width, clientHeight: height } = element
      if (!width || !height) return
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      state.fit(true)
      state.invalidate()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    controls.addEventListener('change', state.invalidate)

    // A click that is not a drag selects the part under the pointer.
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let down: [number, number] | null = null
    const hit = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect()
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(pointer, camera)
      const found = state.model ? raycaster.intersectObjects(state.model.pickable, false)[0] : undefined
      return found?.object.userData.partId as string | undefined
    }
    const onDown = (event: PointerEvent) => {
      down = [event.clientX, event.clientY]
    }
    const onUp = (event: PointerEvent) => {
      if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) return
      const id = hit(event)
      if (id) select.current?.(id)
    }
    const onMove = (event: PointerEvent) => {
      if (event.buttons) return
      renderer.domElement.style.cursor = hit(event) ? 'pointer' : 'grab'
    }
    const home = () => {
      state.fit(false)
      state.invalidate()
    }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)
    renderer.domElement.addEventListener('pointermove', onMove)
    renderer.domElement.addEventListener('dblclick', home)
    resize()

    return () => {
      observer.disconnect()
      cancelAnimationFrame(state.frame)
      controls.dispose()
      if (state.model) disposeModel(state.model)
      state.materials.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      engine.current = null
    }
  }, [])

  // The model follows the design.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `fresh` is tracked by its joined ids
  useEffect(() => {
    const state = engine.current
    if (!state) return
    if (state.model) {
      state.scene.remove(state.model.root)
      disposeModel(state.model)
    }
    const hidden = fronts === 'hidden'
    state.model = buildModel(design, state.materials, { fronts: hidden ? 'hidden' : 'closed', bay, selected, fresh, outline, items })
    state.scene.add(state.model.root)
    pose(state)
    // Reframe only when the overall size changes, so selecting a part or typing a shelf height keeps the view.
    const size = state.model.bounds.getSize(new THREE.Vector3())
    const key = [design.intent.form, Math.round(size.x), Math.round(size.y), Math.round(size.z)].join('/')
    if (key !== state.framed) {
      state.fit(state.framed !== '')
      state.framed = key
    }
    state.invalidate()
  }, [design, fronts === 'hidden', bay, selected, freshKey, outline, items])

  useEffect(() => {
    const state = engine.current
    if (!state) return
    state.target = fronts === 'open' ? 1 : 0
    state.invalidate()
  }, [fronts])

  const state = engine.current
  const model = state?.model
  const width = host.current?.clientWidth ?? 0
  const height = host.current?.clientHeight ?? 0
  const project = (p: P3) => {
    const v = toScene(p).project(state!.camera)
    return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height, seen: v.z < 1 }
  }
  const order = model?.hotspots ?? []
  const current = order.some(spot => spot.id === selected) ? selected : order[0]?.id
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = event.currentTarget.parentElement?.children[(index + step + order.length) % order.length]
    if (next instanceof HTMLElement) next.focus()
  }

  return (
    <div className="viewport3d" ref={host}>
      {model && width > 0 && (
        <svg className="viewport-overlay" width={width} height={height} aria-hidden="true">
          {model.dimensions.map(d => {
            const plus = (p: P3, k: number): P3 => [p[0] + d.offset[0] * k, p[1] + d.offset[1] * k, p[2] + d.offset[2] * k]
            const [a, b, a1, b1, a2, b2] = [
              project(d.a),
              project(d.b),
              project(plus(d.a, 1)),
              project(plus(d.b, 1)),
              project(plus(d.a, 1.18)),
              project(plus(d.b, 1.18))
            ]
            if (![a, b, a1, b1].every(p => p.seen)) return null
            const [mx, my] = [(a1.x + b1.x) / 2, (a1.y + b1.y) / 2]
            const half = d.label.length * 3.6 + 9
            return (
              <g className="dim3d" key={d.label + d.a.join()}>
                <path d={`M${a.x},${a.y} L${a2.x},${a2.y} M${b.x},${b.y} L${b2.x},${b2.y} M${a1.x},${a1.y} L${b1.x},${b1.y}`} />
                <circle cx={a1.x} cy={a1.y} r="2.4" />
                <circle cx={b1.x} cy={b1.y} r="2.4" />
                <rect x={mx - half} y={my - 10.5} width={half * 2} height="21" rx="4" />
                <text x={mx} y={my + 4.5} textAnchor="middle">
                  {d.label}
                </text>
              </g>
            )
          })}
          {model.labels.map(label => {
            const p = project(label.at)
            return p.seen ? (
              <text className="label3d" key={label.text} x={p.x + 10} y={p.y + 4}>
                {label.text}
              </text>
            ) : null
          })}
        </svg>
      )}
      {model && onSelect && (
        <div className="viewport-parts" role="group" aria-label="Parts">
          {order.map((spot, index) => {
            const p = width > 0 ? project(spot.at) : { x: 0, y: 0 }
            return (
              <button
                key={spot.id}
                type="button"
                aria-label={spot.label}
                aria-pressed={spot.id === selected}
                tabIndex={spot.id === current ? 0 : -1}
                style={{ left: p.x, top: p.y }}
                onClick={() => onSelect(spot.id)}
                onKeyDown={event => move(event, index)}
              />
            )
          })}
        </div>
      )}
      <button
        type="button"
        className="viewport-home"
        aria-label="Reset view"
        title="Reset view"
        onClick={() => {
          engine.current?.fit(false)
          engine.current?.invalidate()
        }}
      >
        <RotateCcw size={15} />
      </button>
    </div>
  )
}

/** Puts every leaf where the current openness says it is. */
function pose(state: Engine) {
  const k = ease(state.open)
  for (const leaf of state.model?.leaves ?? []) {
    leaf.group.rotation.y = leaf.turn * k
    leaf.group.position.x = leaf.home + leaf.travel * k
  }
}
