import * as THREE from 'three'
import type { Setting } from '../model'

/** How many samples of daylight a still picture gathers: every other one of the sun, the rest of the sky. */
const SAMPLES = 96
/** Nothing is shown of the gathered light until it is smooth enough not to flicker. */
const FADE: [number, number] = [12, 44]

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

/** Evenly spread numbers between 0 and 1: two of these fill a square without clumps. */
const halton = (index: number, base: number) => {
  let f = 1
  let r = 0
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    f /= base
    r += f * (i % base)
  }
  return r
}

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

/**
 * The light in the scene. While something moves it is a sun with one shadow and a plain sky. Once the picture
 * is still, many samples are gathered over the next second: the sun from slightly different places, which
 * softens its shadows, and the sky from all over the open side of the room, which darkens the corners, the
 * gaps under shelves and the foot of the furniture the way daylight does.
 */
export function createLight(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  // Without a graphics chip every sample costs a large part of a second: the plain light is the picture then.
  const software = drawnInSoftware(renderer.getContext())
  const sky = new THREE.HemisphereLight('#ffffff', '#9fb5aa', 1.25)
  const sun = new THREE.DirectionalLight('#fff6e8', 2.6)
  const dome = new THREE.DirectionalLight('#eef4ff', 0)
  const fill = new THREE.DirectionalLight('#dbe9ff', 0.55)
  for (const lamp of [sun, dome]) {
    lamp.castShadow = true
    lamp.shadow.bias = -0.0005
    lamp.shadow.normalBias = 5
  }
  if (software) dome.castShadow = false
  sun.shadow.mapSize.setScalar(software ? 1024 : 2048)
  dome.shadow.mapSize.set(1024, 1024)
  sun.shadow.radius = 5
  // The sun comes in through a window on the open side of the room: a frame that is never seen, only its shadow.
  const pane = new THREE.Mesh(windowFrame(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }))
  pane.castShadow = true
  pane.frustumCulled = false
  scene.add(sky, sun, sun.target, fill, fill.target, dome, dome.target, pane)

  let room = false
  let centre = new THREE.Vector3()
  let radius = 1000
  /** The sun's direction in a room: from the open side and above, over the shoulder that has no wall. */
  const from = new THREE.Vector3(-0.45, 1.05, 1.25)
  let count = 0
  let shown = false
  let slow = 0
  let limit = SAMPLES
  let before = 0

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  quad.frustumCulled = false
  const flat = new THREE.Scene()
  flat.add(quad)
  const eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const mix = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, share: { value: 1 } },
    vertexShader: QUAD,
    fragmentShader: 'uniform sampler2D map; uniform float share; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb, share); }',
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false
  })
  const show = new THREE.ShaderMaterial({
    uniforms: { first: { value: null }, sum: { value: null }, share: { value: 0 } },
    vertexShader: QUAD,
    fragmentShader:
      'uniform sampler2D first; uniform sampler2D sum; uniform float share; varying vec2 vUv;\nvoid main() {\n gl_FragColor = vec4(mix(texture2D(first, vUv).rgb, texture2D(sum, vUv).rgb, share), 1.0);\n #include <tonemapping_fragment>\n #include <colorspace_fragment>\n}',
    depthTest: false,
    depthWrite: false
  })
  let targets: { first: THREE.WebGLRenderTarget; one: THREE.WebGLRenderTarget; sum: THREE.WebGLRenderTarget } | null = null
  const release = () => {
    for (const t of Object.values(targets ?? {})) t.dispose()
    targets = null
  }

  /** A lamp that is off also leaves its shadow alone, which is most of its cost. */
  const light = (lamp: THREE.DirectionalLight, intensity: number) => {
    lamp.intensity = intensity
    lamp.shadow.autoUpdate = intensity > 0
  }
  /** The plain light of a moving picture. */
  const plain = () => {
    pane.visible = false
    // The room's own reflections are left out without a graphics chip, and the sky makes up for their light.
    sky.intensity = room ? (software ? 2.3 : 1.9) : 1.25
    fill.intensity = room ? 0.6 : 0.55
    light(sun, room ? 1.9 : 2.6)
    light(dome, 0)
    place(sun, from, 0)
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
  const place = (lamp: THREE.DirectionalLight, direction: THREE.Vector3, far: number) => {
    lamp.position.copy(centre).addScaledVector(direction.clone().normalize(), radius * (far || 3))
    lamp.target.position.copy(centre)
  }
  const box = (lamp: THREE.DirectionalLight, reach: number) => {
    const c = lamp.shadow.camera
    c.left = c.bottom = -reach
    c.right = c.top = reach
    c.near = radius * 0.5
    c.far = radius * 8
    c.updateProjectionMatrix()
  }

  /** One sample: the sun from a slightly different place through the window, or the sky from one new direction. */
  const sample = (n: number) => {
    const k = n >> 1
    sky.intensity = 1.05
    fill.intensity = 0.2
    pane.visible = n % 2 === 0
    if (n % 2 === 0) {
      const jitter = new THREE.Vector3(halton(k + 1, 5) - 0.5, halton(k + 1, 7) - 0.5, halton(k + 1, 3) - 0.5).multiplyScalar(0.085)
      place(sun, from.clone().normalize().add(jitter), 3)
      light(sun, 2 * 1.9)
      light(dome, 0)
      return
    }
    // Spread over the half of the sky that the open front and top of the room let in.
    const r = Math.sqrt(halton(k + 1, 2))
    const angle = halton(k + 1, 3) * Math.PI * 2
    const axis = new THREE.Vector3(0, 0.62, 0.78)
    const side = new THREE.Vector3(1, 0, 0)
    const up = new THREE.Vector3().crossVectors(axis, side)
    const direction = axis
      .clone()
      .multiplyScalar(Math.sqrt(Math.max(0, 1 - r * r)))
      .addScaledVector(side, r * Math.cos(angle))
      .addScaledVector(up, r * Math.sin(angle))
    if (direction.y < 0.06) direction.y = 0.06
    place(dome, direction, 3)
    light(dome, 2 * 2.15)
    light(sun, 0)
  }

  const size = new THREE.Vector2()
  return {
    mode(inRoom: boolean) {
      room = inRoom
      renderer.toneMapping = inRoom ? THREE.NeutralToneMapping : THREE.NoToneMapping
      renderer.toneMappingExposure = 1.06
      sky.groundColor.set(inRoom ? '#e9e1d3' : '#9fb5aa')
      plain()
    },
    resize: release,
    /** Point the light at what is shown: its shadow covers that and no more, which keeps it sharp. */
    aim(sphere: THREE.Sphere, setting: Setting | null) {
      centre = sphere.center.clone()
      radius = sphere.radius
      if (room) from.set(setting?.walls.left && !setting.walls.right ? 0.5 : -0.5, 1.05, 1.3)
      else from.set(-0.55, 1.15, 0.8)
      box(sun, radius * (room ? 1.25 : 1.9))
      box(dome, radius * 1.3)
      fill.position.copy(centre).add(new THREE.Vector3(-from.x * 2, 0.35, 0.9).multiplyScalar(radius * 3))
      fill.target.position.copy(centre)
      hang()
      plain()
    },
    /** The room moved this far to the side in the scene, and its light with it. */
    shift(by: number) {
      centre.x += by
      fill.position.x += by
      fill.target.position.x += by
      pane.position.x += by
      plain()
    },
    restart() {
      count = 0
      shown = false
    },
    /** One picture in the plain light, straight to the screen. */
    draw(camera: THREE.PerspectiveCamera) {
      plain()
      camera.clearViewOffset()
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
    },
    /** Gather a little more light into the still picture. False once it has all it needs. */
    gather(camera: THREE.PerspectiveCamera): boolean {
      renderer.getDrawingBufferSize(size)
      if (!size.x || !size.y) return false
      if (software) {
        if (count === 0) this.draw(camera)
        count = 1
        return false
      }
      if (!targets) {
        const make = (samples: number) => new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples })
        targets = { first: make(4), one: make(0), sum: make(0) }
        targets.sum.depthBuffer = false
      }
      const now = performance.now()
      if (count === 0) {
        limit = slow > 2 ? 20 : SAMPLES
        plain()
        camera.clearViewOffset()
        renderer.setRenderTarget(targets.first)
        renderer.render(scene, camera)
      } else if (before && now - before > 90) slow++
      before = now
      if (count >= limit) return false
      const { width, height } = { width: size.x, height: size.y }
      for (let k = 0; k < (slow > 2 ? 1 : 3) && count < limit; k++) {
        sample(count)
        // Each sample is also taken a fraction of a pixel aside, which smooths every edge.
        camera.setViewOffset(width, height, halton(count + 1, 2) - 0.5, halton(count + 1, 3) - 0.5, width, height)
        renderer.setRenderTarget(targets.one)
        renderer.render(scene, camera)
        count++
        mix.uniforms.map.value = targets.one.texture
        mix.uniforms.share.value = 1 / count
        quad.material = mix
        renderer.setRenderTarget(targets.sum)
        const clear = renderer.autoClear
        renderer.autoClear = false
        renderer.render(flat, eye)
        renderer.autoClear = clear
      }
      camera.clearViewOffset()
      const k = Math.min(1, Math.max(0, (count - FADE[0]) / (Math.min(limit, FADE[1]) - FADE[0])))
      show.uniforms.first.value = targets.first.texture
      show.uniforms.sum.value = targets.sum.texture
      show.uniforms.share.value = k * k * (3 - 2 * k)
      quad.material = show
      renderer.setRenderTarget(null)
      renderer.render(flat, eye)
      return count < limit
    },
    /** True once for each still picture, when it is first shown. */
    fresh() {
      if (shown) return false
      shown = true
      return true
    },
    dispose() {
      release()
      mix.dispose()
      show.dispose()
      quad.geometry.dispose()
      pane.geometry.dispose()
      pane.material.dispose()
      for (const lamp of [sun, dome]) lamp.shadow.dispose()
    }
  }
}
