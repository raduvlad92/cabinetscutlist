import * as THREE from 'three'
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import type { Setting } from '../model'
import { LAYER, layer, sunLayers, windowLayers } from './layers'
import type { WindowLight } from './room3d'

/** Windows that let their own daylight in; any more only glow. Each costs a shadow on every pixel. */
const LIT_WINDOWS = 4
/** How far outside a window its sun stands, mm: far enough that its rays are nearly parallel. */
const SUN_DISTANCE = 6000

/** A wall with a window of six panes in it, one unit wide for each metre or so of room. */
function windowFrame() {
  const wall = new THREE.Shape([new THREE.Vector2(-6, -6), new THREE.Vector2(6, -6), new THREE.Vector2(6, 6), new THREE.Vector2(-6, 6)])
  const [w, h, bar] = [0.5, 0.52, 0.055]
  for (const column of [-1, 0])
    for (const row of [0, 1, 2]) {
      const x = column * (w + bar) + bar / 2
      const y = (row - 1.5) * (h + bar)
      wall.holes.push(new THREE.Path([new THREE.Vector2(x, y), new THREE.Vector2(x, y + h), new THREE.Vector2(x + w, y + h), new THREE.Vector2(x + w, y)]))
    }
  return new THREE.ShapeGeometry(wall)
}

export type Light = ReturnType<typeof createLight>

/** Whether pictures are worked out by the processor because there is no graphics chip, or none the browser may use. */
export function drawnInSoftware(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (!gl) return false
  const named = gl.getExtension('WEBGL_debug_renderer_info')
  return /swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))
}

let areaReady = false

/**
 * The light in the scene, the same in every frame, so nothing changes when the view stops turning. In a room:
 * a sun through a window on the open side, the sky, daylight through every window in the walls or the slope,
 * and the soft shade of daylight in corners, gaps under shelves and at the foot of the furniture, worked out
 * on the screen each frame. Shadows are worked out again only when something in the scene moves, never
 * because the camera did.
 */
export function createLight(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  // Without a graphics chip every pass costs a large part of a second: the plain light is the picture then.
  const software = drawnInSoftware(renderer.getContext())
  renderer.shadowMap.autoUpdate = false
  const sky = new THREE.HemisphereLight('#ffffff', '#9fb5aa', 1.25)
  const sun = new THREE.DirectionalLight('#fff6e8', 2.6)
  const fill = new THREE.DirectionalLight('#dbe9ff', 0.55)
  sun.castShadow = true
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 5
  sun.shadow.mapSize.setScalar(software ? 1024 : 2048)
  sun.shadow.radius = 4
  sunLayers(sun.shadow.camera.layers)
  // The sun comes in through a window on the open side of the room: a frame that is never seen, only its shadow.
  const pane = new THREE.Mesh(windowFrame(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }))
  pane.castShadow = true
  pane.frustumCulled = false
  layer(pane, LAYER.sun)
  scene.add(sky, sun, sun.target, fill, fill.target, pane)

  let room = false
  let centre = new THREE.Vector3()
  let radius = 1000
  /** The sun's direction in a room: from the open side and above, over the shoulder that has no wall. */
  const from = new THREE.Vector3(-0.45, 1.05, 1.25)

  // ── The picture: drawn straight to the screen, then the shade of daylight laid over it ──
  let shade: GTAOPass | null = null
  const size = new THREE.Vector2()
  /** How much of the screen's sharpness the shade is worked out at: it is soft, so one sample a point is plenty. */
  const shadeScale = () => Math.min(1, Math.max(0.5, 1 / renderer.getPixelRatio()))
  const overlay = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, strength: { value: 0.9 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // The picture on the screen is already in display colours: the shade is turned to them too before it darkens it.
      fragmentShader:
        'uniform sampler2D map; uniform float strength; varying vec2 vUv; void main() { float ao = mix(1.0, texture2D(map, vUv).r, strength); gl_FragColor = vec4(vec3(pow(ao, 0.4545)), 1.0); }',
      blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.ZeroFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    })
  )
  overlay.frustumCulled = false
  const flat = new THREE.Scene()
  flat.add(overlay)
  const eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  function shading() {
    if (software) return null
    if (!shade) {
      shade = new GTAOPass(scene, camera, 1, 1)
      shade.output = GTAOPass.OUTPUT.Off
      shade.updateGtaoMaterial({ radius: 260, distanceExponent: 1.4, thickness: 160, scale: 1, samples: 12, distanceFallOff: 1 })
      shade.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 7, rings: 2, samples: 12 })
      fit()
    }
    return shade
  }
  function fit() {
    if (!shade) return
    renderer.getDrawingBufferSize(size)
    const k = shadeScale()
    shade.setSize(Math.max(1, Math.round(size.x * k)), Math.max(1, Math.round(size.y * k)))
  }

  // ── Daylight through the windows ──
  type Lamp = { sun: THREE.SpotLight | null; glow: THREE.RectAreaLight }
  let lamps: Lamp[] = []
  function lamp(): Lamp {
    if (!areaReady) {
      RectAreaLightUniformsLib.init()
      areaReady = true
    }
    // The sky seen through the glass, soft and a little cool, lighting whatever faces the window.
    const glow = new THREE.RectAreaLight('#eef3ff', 0, 1, 1)
    scene.add(glow)
    if (software) return { sun: null, glow }
    // The sun through the opening: the wall round it, lined to its full depth, gives the patch its shape.
    const beam = new THREE.SpotLight('#fff0d6', 0, 0, 0.2, 0.22, 0)
    beam.castShadow = true
    beam.shadow.mapSize.setScalar(1024)
    beam.shadow.bias = -0.0004
    beam.shadow.normalBias = 4
    beam.shadow.radius = 3
    windowLayers(beam.shadow.camera.layers)
    scene.add(beam, beam.target)
    return { sun: beam, glow }
  }
  function drop(l: Lamp) {
    scene.remove(l.glow)
    l.glow.dispose()
    if (!l.sun) return
    scene.remove(l.sun, l.sun.target)
    l.sun.shadow.dispose()
    l.sun.dispose()
  }
  const down = new THREE.Vector3(0, -1, 0)
  function hangWindows(list: WindowLight[]) {
    // The biggest windows let their light in; a change in how many there are rebuilds every material, so it is kept rare.
    const lit = room ? [...list].sort((a, b) => b.width * b.height - a.width * a.height).slice(0, LIT_WINDOWS) : []
    if (lit.length !== lamps.length) {
      for (const l of lamps) drop(l)
      lamps = lit.map(lamp)
    }
    lit.forEach((w, n) => {
      const { sun: beam, glow } = lamps[n]
      glow.width = w.width * 0.9
      glow.height = w.height * 0.9
      glow.intensity = 2.2
      glow.position.copy(w.centre).addScaledVector(w.inward, 4)
      glow.lookAt(glow.position.clone().add(w.inward))
      if (!beam) return
      // In through the glass and down toward the floor, a little from one side: the sun is high and off to one side.
      const way = w.roof
        ? w.inward.clone().addScaledVector(down, 0.5).addScaledVector(w.across, 0.15)
        : w.inward.clone().multiplyScalar(Math.cos(1.05)).addScaledVector(down, Math.sin(1.05)).addScaledVector(w.across, 0.2)
      way.normalize()
      beam.position.copy(w.centre).addScaledVector(way, -SUN_DISTANCE)
      beam.target.position.copy(w.centre).addScaledVector(way, 1000)
      beam.angle = Math.min(0.6, Math.max(0.02, Math.atan((Math.hypot(w.width, w.height) * 0.75) / SUN_DISTANCE)))
      beam.intensity = 3.4
      beam.shadow.camera.near = SUN_DISTANCE * 0.6
      beam.shadow.camera.far = SUN_DISTANCE + 14000
      beam.shadow.camera.updateProjectionMatrix()
    })
  }

  const place = (lamp: THREE.DirectionalLight, direction: THREE.Vector3) => {
    lamp.position.copy(centre).addScaledVector(direction.clone().normalize(), radius * 3)
    lamp.target.position.copy(centre)
  }
  /** Hang the window between the sun and the room, so its light falls across the front and onto the floor. */
  const hang = () => {
    const direction = from.clone().normalize()
    pane.scale.setScalar(radius * 0.62)
    pane.position
      .copy(centre)
      .add(new THREE.Vector3(from.x * radius * 0.25, -radius * 0.18, 0))
      .addScaledVector(direction, radius * 1.5)
    pane.lookAt(pane.position.clone().add(direction))
  }
  const levels = () => {
    pane.visible = room
    // The room's own reflections are left out without a graphics chip, and the sky makes up for their light.
    sky.intensity = room ? (software ? 2.3 : 1.85) : 1.25
    fill.intensity = room ? (software ? 0.6 : 0.35) : 0.55
    sun.intensity = room ? 1.9 : 2.6
    place(sun, from)
  }
  const changed = () => {
    renderer.shadowMap.needsUpdate = true
  }

  return {
    mode(inRoom: boolean) {
      room = inRoom
      renderer.toneMapping = inRoom ? THREE.NeutralToneMapping : THREE.NoToneMapping
      renderer.toneMappingExposure = 1.06
      sky.groundColor.set(inRoom ? '#e9e1d3' : '#9fb5aa')
      if (!inRoom) hangWindows([])
      levels()
      changed()
    },
    /** Point the light at what is shown: its shadow covers that and no more, which keeps it sharp. */
    aim(sphere: THREE.Sphere, setting: Setting | null) {
      centre = sphere.center.clone()
      radius = sphere.radius
      if (room) from.set(setting?.walls.left && !setting.walls.right ? 0.5 : -0.5, 1.05, 1.3)
      else from.set(-0.55, 1.15, 0.8)
      const c = sun.shadow.camera
      const reach = radius * (room ? 1.25 : 1.9)
      c.left = c.bottom = -reach
      c.right = c.top = reach
      c.near = radius * 0.5
      c.far = radius * 8
      c.updateProjectionMatrix()
      fill.position.copy(centre).add(new THREE.Vector3(-from.x * 2, 0.35, 0.9).multiplyScalar(radius * 3))
      fill.target.position.copy(centre)
      hang()
      levels()
      changed()
    },
    /** The room moved this far to the side in the scene, and its light with it. */
    shift(by: number) {
      centre.x += by
      fill.position.x += by
      fill.target.position.x += by
      pane.position.x += by
      levels()
      changed()
    },
    /** The windows of the room as it now is. */
    windows(list: WindowLight[]) {
      hangWindows(list)
      changed()
    },
    /** Something in the scene moved: its shadows are worked out again for the next picture. */
    changed,
    resize: fit,
    /** One picture, straight to the screen. */
    draw() {
      // The shade first, into its own pictures, so the screen is then drawn in one go: leaving it half way costs
      // the graphics chip a save and a reload of the whole screen.
      const ao = room ? shading() : null
      ao?.render(renderer, null as never, null as never, 0, false)
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
      if (!ao) return
      overlay.material.uniforms.map.value = ao.gtaoMap
      const clear = renderer.autoClear
      renderer.autoClear = false
      renderer.render(flat, eye)
      renderer.autoClear = clear
    },
    dispose() {
      for (const l of lamps) drop(l)
      lamps = []
      shade?.dispose()
      overlay.geometry.dispose()
      overlay.material.dispose()
      pane.geometry.dispose()
      pane.material.dispose()
      sun.shadow.dispose()
    }
  }
}
