import {
  BackSide, Box3, BoxGeometry, CanvasTexture, Color, DirectionalLight, Group, Mesh, MeshBasicMaterial, NeutralToneMapping, HalfFloatType, LinearMipmapLinearFilter, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  Raycaster, Scene, ShaderMaterial, ShadowMaterial, SphereGeometry, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, type BufferGeometry, type Object3D,
} from 'three'
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh'
import { Air } from './air.ts'
import { Motion } from './car/motion.ts'
import { seeThrough, type Part } from './car/part.ts'

/** What to look at, and from where. */
export interface Shot {
  /** Only these are there. Leave out for the whole car. */
  only?: string[]
  /** How far each named part is taken apart, 0..1. */
  open?: Record<string, number>
  glass?: boolean
  /** Show the air flowing over the car. */
  air?: boolean
  yaw: number
  pitch: number
  /** The part of the window to fill, and where its middle is, from -1 to 1. */
  width: number
  height: number
  x?: number
  y?: number
}

const damp = (now: number, goal: number, rate: number, seconds: number): number => now + (goal - now) * (1 - Math.exp(-rate * seconds))
const radians = Math.PI / 180

export class View {
  readonly motion = new Motion()
  readonly camera = new PerspectiveCamera(26, 1, 0.02, 80)
  readonly car: Part
  /** Moves the whole car along the ground. */
  readonly rig = new Group()
  readonly parts = new Map<string, Part>()
  readonly #list: Part[]
  readonly #scene = new Scene()
  readonly #renderer: WebGLRenderer
  readonly #sun = new DirectionalLight('#fff8ee', 2.6)
  readonly #ground: Mesh[] = []
  /** The car upside down, as the shiny floor shows it. */
  readonly #mirror = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4, generateMipmaps: true, minFilter: LinearMipmapLinearFilter })
  readonly #road: ShaderMaterial
  readonly air: Air
  /** A small lean of the whole view, from what the car is doing. */
  readonly sway = { yaw: 0, zoom: 1 }
  #shot: Shot = { yaw: 35, pitch: 10, width: 0.8, height: 0.6 }
  #dirty = true
  #glass = false
  /** Where the camera looks, how far away it is, and where the view's middle is on the screen. */
  readonly #target = new Vector3(0, 0.5, 0)
  readonly #targetGoal = new Vector3(0, 0.5, 0)
  #distance = 9
  #distanceGoal = 9
  #yaw = 35
  #pitch = 10
  readonly #shift = new Vector2()
  /** The viewer's own turning and zooming, on top of the shot. */
  readonly turned = { yaw: 0, pitch: 0, zoom: 1 }
  readonly #turnedNow = { yaw: 0, pitch: 0, zoom: 1 }
  #size = new Vector2(1, 1)
  #groundShown = 1
  #highlight: Mesh[] = []
  #highlighted: Part | undefined
  readonly #marker = new MeshBasicMaterial({ color: '#e1062c', transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })

  constructor(canvas: HTMLCanvasElement, car: Part) {
    this.car = car
    this.#list = [...car.all()]
    for (const part of this.#list) this.parts.set(part.id, part)
    this.#renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
    this.#renderer.toneMapping = NeutralToneMapping
    this.#renderer.toneMappingExposure = 1.08
    this.#renderer.shadowMap.enabled = true
    this.#renderer.shadowMap.type = PCFShadowMap
    this.rig.add(car.group)
    this.#scene.add(this.rig)
    this.#scene.environment = studio(this.#renderer)
    this.#sun.castShadow = true
    this.#sun.shadow.mapSize.set(4096, 4096)
    this.#sun.shadow.radius = 6
    this.#sun.shadow.bias = -0.0005
    this.#sun.shadow.normalBias = 0.02
    this.#scene.add(this.#sun, this.#sun.target)
    const catcher = new Mesh(new PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new ShadowMaterial({ color: '#060c22', opacity: 0.34 }))
    catcher.receiveShadow = true
    const blob = new Mesh(new PlaneGeometry(6.6, 2.9).rotateX(-Math.PI / 2).translate(0, 0.001, 0), new MeshBasicMaterial({ map: softBlob(), transparent: true, depthWrite: false, toneMapped: false }))
    this.#road = road(this.#mirror)
    const shine = new Mesh(new PlaneGeometry(26, 14).rotateX(-Math.PI / 2).translate(0, 0.002, 0), this.#road)
    this.#ground.push(catcher, blob, shine)
    this.air = new Air(car, this.rig)
    for (const mesh of this.#ground) { mesh.renderOrder = -1; this.#scene.add(mesh) }
    this.resize()
  }

  part(id: string): Part {
    const part = this.parts.get(id)
    if (part === undefined) throw new Error(`No part called ${id}`)
    return part
  }

  resize(): void {
    const width = window.innerWidth, height = window.innerHeight
    this.#size.set(width, height)
    this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.#renderer.setSize(width, height, false)
    const ratio = this.#renderer.getPixelRatio()
    this.#mirror.setSize(Math.ceil((width * ratio) / 2), Math.ceil((height * ratio) / 2))
    ;(this.#road.uniforms.uSize.value as Vector2).set(width * ratio, height * ratio)
    this.camera.aspect = width / height
    this.#dirty = true
  }

  show(shot: Shot): void {
    this.#shot = shot
    const open = shot.open ?? {}
    const only = shot.only?.map((id) => this.part(id))
    for (const part of this.#list) {
      const inside = only === undefined || only.some((o) => isWithin(part, o))
      const above = only?.some((o) => o !== part && isWithin(o, part)) ?? false
      part.shownGoal = inside || above ? 1 : 0
      // What holds the part is let go of at once; only its other children drift away.
      for (const mesh of part.meshes) mesh.layers.set(above && !inside ? 1 : 0)
      part.openGoal = open[part.id] ?? 0
    }
    const glass = shot.glass ?? false
    if (glass !== this.#glass) {
      this.#glass = glass
      seeThrough(this.car, glass)
    }
    this.#dirty = true
  }

  /** Puts everything straight where it is going. */
  settle(): void {
    this.#frame()
    for (const part of this.#list) { part.open = part.openGoal; part.shown = part.shownGoal }
    this.#target.copy(this.#targetGoal)
    this.#distance = this.#distanceGoal
    this.#yaw = this.#shot.yaw
    this.#pitch = this.#shot.pitch
    this.#shift.set(this.#shot.x ?? 0, this.#shot.y ?? 0)
  }

  /** Works out how far back to stand, from where everything will end up. */
  #frame(): void {
    this.#dirty = false
    const kept = this.#list.map((p) => [p.open, p.shown] as const)
    for (const part of this.#list) { part.open = part.openGoal; part.shown = part.shownGoal }
    for (const part of this.#list) { part.place(); part.animate?.(this.motion) }
    const { x } = this.rig.position
    this.rig.position.x = 0
    this.rig.updateMatrixWorld(true)
    const boxes: Box3[] = []
    const box = this.boundsOf(this.#shot.only?.map((id) => this.part(id)) ?? [this.car], boxes)
    this.rig.position.x = x
    this.#list.forEach((p, i) => { [p.open, p.shown] = kept[i] })
    if (box.isEmpty()) return

    box.getCenter(this.#targetGoal)
    const yaw = this.#shot.yaw * radians, pitch = this.#shot.pitch * radians
    const back = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    const up = new Vector3().crossVectors(back, right)
    const tall = Math.tan((this.camera.fov / 2) * radians)
    const wide = tall * this.camera.aspect
    // The corners of every shape, as seen from the camera: across, up and towards it.
    const points: Vector3[] = []
    const middle = this.#targetGoal.clone()
    for (const b of boxes) {
      for (let i = 0; i < 8; i++) {
        const p = new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(middle)
        points.push(new Vector3(p.dot(right), p.dot(up), p.dot(back)))
      }
    }
    // Step back until it all fits, then slide sideways until it sits in the middle. A few rounds settle it.
    let far = 1, across = 0, high = 0
    for (let round = 0; round < 6; round++) {
      far = 0.01
      for (const p of points) far = Math.max(far, p.z + Math.abs(p.x - across) / (wide * this.#shot.width), p.z + Math.abs(p.y - high) / (tall * this.#shot.height))
      let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity
      for (const p of points) {
        const d = far - p.z
        l = Math.min(l, (p.x - across) / d)
        r = Math.max(r, (p.x - across) / d)
        b = Math.min(b, (p.y - high) / d)
        t = Math.max(t, (p.y - high) / d)
      }
      across += ((l + r) / 2) * far
      high += ((b + t) / 2) * far
    }
    this.#targetGoal.addScaledVector(right, across).addScaledVector(up, high)
    this.#distanceGoal = Math.max(0.12, far)
  }

  /** `each`, if given, also receives the box of every single shape. */
  boundsOf(parts: readonly Part[], each?: Box3[]): Box3 {
    const box = new Box3(), one = new Box3()
    for (const top of parts) {
      for (const part of top.all()) {
        if (part.shown < 0.5) continue
        for (const mesh of part.meshes) {
          if (!mesh.visible || !mesh.layers.isEnabled(0)) continue
          if (mesh.geometry.boundingBox === null) mesh.geometry.computeBoundingBox()
          if (mesh.geometry.boundingBox === null) continue
          box.union(one.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld))
          each?.push(one.clone())
        }
      }
    }
    return box
  }

  update(seconds: number): void {
    this.motion.advance(seconds)
    for (const part of this.#list) {
      part.open = Math.abs(part.openGoal - part.open) < 0.0005 ? part.openGoal : damp(part.open, part.openGoal, 5.5, seconds)
      part.shown = Math.abs(part.shownGoal - part.shown) < 0.002 ? part.shownGoal : damp(part.shown, part.shownGoal, 8, seconds)
    }
    if (this.#dirty) this.#frame()
    for (const part of this.#list) {
      part.place()
      if (part.group.visible) part.animate?.(this.motion)
    }
    this.#target.lerp(this.#targetGoal, 1 - Math.exp(-5 * seconds))
    // Distance is damped as a ratio, so going from the car to a piston ring takes the same time as coming back.
    this.#distance = Math.exp(damp(Math.log(this.#distance), Math.log(this.#distanceGoal), 5, seconds))
    this.#yaw = damp(this.#yaw, this.#shot.yaw, 4.5, seconds)
    this.#pitch = damp(this.#pitch, this.#shot.pitch, 4.5, seconds)
    for (const k of ['yaw', 'pitch', 'zoom'] as const) this.#turnedNow[k] = damp(this.#turnedNow[k], this.turned[k], 10, seconds)
    this.#shift.x = damp(this.#shift.x, this.#shot.x ?? 0, 5, seconds)
    this.#shift.y = damp(this.#shift.y, this.#shot.y ?? 0, 5, seconds)

    const yaw = (this.#yaw + this.#turnedNow.yaw + this.sway.yaw) * radians
    const pitch = Math.min(85, Math.max(this.#shot.only === undefined ? 1.5 : -80, this.#pitch + this.#turnedNow.pitch)) * radians
    const distance = this.#distance * this.#turnedNow.zoom * this.sway.zoom
    const { camera } = this
    camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(this.#target)
    camera.near = Math.max(0.005, distance * 0.02)
    camera.far = distance * 4 + 30
    camera.lookAt(this.#target)
    const { x: w, y: h } = this.#size
    camera.setViewOffset(w, h, (-this.#shift.x * w) / 2, (this.#shift.y * h) / 2, w, h)
    camera.updateMatrixWorld()

    // The studio goes round with the camera, so the light is always good.
    this.#scene.environmentRotation.y = yaw
    const reach = Math.max(0.3, this.#distance * 0.36)
    this.#sun.target.position.copy(this.#target)
    this.#sun.position.set(Math.sin(yaw - 0.7) * 0.75, 1.5, Math.cos(yaw - 0.7) * 0.75).multiplyScalar(reach * 2.2).add(this.#target)
    const s = this.#sun.shadow.camera
    s.left = s.bottom = -reach * 1.5
    s.right = s.top = reach * 1.5
    s.near = reach * 0.2
    s.far = reach * 7
    s.updateProjectionMatrix()

    this.#groundShown = damp(this.#groundShown, this.#shot.only === undefined ? 1 : 0, 9, seconds)
    for (const mesh of this.#ground) {
      mesh.visible = this.#groundShown > 0.02
      mesh.position.x = this.rig.position.x
    }
    ;(this.#ground[0].material as ShadowMaterial).opacity = 0.34 * this.#groundShown
    ;(this.#ground[1].material as MeshBasicMaterial).opacity = this.#groundShown * (1 - 0.65 * this.car.open)
    this.air.update(this.motion, this.#shot.air ?? false, seconds)
    const shine = this.#groundShown * (1 - this.car.open)
    this.#ground[2].visible = shine > 0.02
    if (shine > 0.02) {
      this.#road.uniforms.uStrength.value = shine
      this.#road.uniforms.uMoved.value = this.motion.roll * 0.355
      this.#reflect()
    }
    this.#renderer.render(this.#scene, camera)
  }

  #reflect(): void {
    const { rig } = this
    const { shadowMap } = this.#renderer
    for (const mesh of this.#ground) mesh.visible = false
    const air = this.air.group.visible
    this.air.group.visible = false
    rig.scale.y = -1
    shadowMap.autoUpdate = false
    this.#renderer.setRenderTarget(this.#mirror)
    this.#renderer.clear()
    this.#renderer.render(this.#scene, this.camera)
    this.#renderer.setRenderTarget(null)
    shadowMap.autoUpdate = true
    rig.scale.y = 1
    this.air.group.visible = air
    for (const mesh of this.#ground) mesh.visible = true
  }

  /** A point in the car, in window pixels. */
  project(point: Vector3): { x: number; y: number } {
    const p = point.project(this.camera)
    return { x: ((p.x + 1) / 2) * this.#size.x, y: ((1 - p.y) / 2) * this.#size.y }
  }

  /** The middle of a part as it is right now. */
  middle(part: Part): Vector3 {
    return this.boundsOf([part]).getCenter(new Vector3())
  }

  readonly #ray = new Raycaster()
  /** The piece of `within` under the pointer. */
  pick(x: number, y: number, within: Part): Part | undefined {
    this.#ray.setFromCamera(new Vector2((x / this.#size.x) * 2 - 1, 1 - (y / this.#size.y) * 2), this.camera)
    const meshes: Mesh[] = []
    for (const part of within.all()) {
      if (part.shown < 0.6) continue
      for (const mesh of part.meshes) {
        // Looking through glass also means pointing through it.
        if (!mesh.visible || (this.#glass && mesh.userData.casing !== undefined)) continue
        quick(mesh)
        meshes.push(mesh)
      }
    }
    for (const hit of this.#ray.intersectObjects<Object3D>(meshes, false)) {
      const found = hit.object.userData.part as Part
      let at: Part | undefined = found
      while (at !== undefined && at.parent !== within && at !== within) at = at.parent
      if (at !== undefined && (at !== within || within.kids.length === 0)) return at
    }
    return undefined
  }

  mark(part: Part | undefined): void {
    if (part === this.#highlighted) return
    this.#highlighted = part
    for (const mesh of this.#highlight) mesh.removeFromParent()
    this.#highlight = []
    if (part === undefined) return
    for (const p of part.all()) {
      for (const mesh of p.meshes) {
        const cover = new Mesh(mesh.geometry, this.#marker)
        cover.renderOrder = 5
        cover.layers.mask = mesh.layers.mask
        mesh.add(cover)
        this.#highlight.push(cover)
      }
    }
  }

  get stats(): { parts: number; triangles: number; calls: number } {
    const { triangles, calls } = this.#renderer.info.render
    return { parts: this.#list.filter((p) => p.kids.length === 0).length, triangles, calls }
  }
}

const isWithin = (part: Part, top: Part): boolean => {
  for (let at: Part | undefined = part; at !== undefined; at = at.parent) if (at === top) return true
  return false
}

/** A search tree makes pointing at a shape with a million triangles instant. Built the first time it is needed. */
function quick(mesh: Mesh): void {
  const geometry = mesh.geometry as BufferGeometry & { boundsTree?: MeshBVH }
  if (geometry.boundsTree !== undefined) return
  geometry.boundsTree = new MeshBVH(geometry)
  mesh.raycast = acceleratedRaycast
}

function softBlob(): CanvasTexture {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1024, height: 450 })
  const c = canvas.getContext('2d')
  if (c === null) throw new Error('No 2D canvas')
  // The picture covers 6.6 by 2.9 metres.
  const at = (x: number, z: number): [number, number] => [(x / 6.6 + 0.5) * 1024, (z / 2.9 + 0.5) * 450]
  const patch = (x: number, z: number, long: number, wide: number, blur: number, dark: number): void => {
    c.filter = `blur(${blur}px)`
    c.fillStyle = `rgba(4, 8, 26, ${dark})`
    c.beginPath()
    c.ellipse(...at(x, z), (long / 6.6) * 512, (wide / 2.9) * 225, 0, 0, Math.PI * 2)
    c.fill()
  }
  patch(-0.1, 0, 4.6, 1.5, 34, 0.5)
  patch(-0.2, 0, 3.0, 1.3, 14, 0.5)
  for (const x of [-1.7, 1.7]) for (const z of [-0.76, 0.76]) { patch(x, z, 0.5, 0.42, 9, 0.6); patch(x, z, 0.22, 0.34, 4, 0.8) }
  return new CanvasTexture(canvas)
}

/** The polished floor: a soft reflection of the car, and joints in the floor that pass by as the wheels turn. */
function road(mirror: WebGLRenderTarget): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uMirror: { value: mirror.texture }, uSize: { value: new Vector2(1, 1) }, uStrength: { value: 1 }, uMoved: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vAt;
      void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMirror; uniform vec2 uSize; uniform float uStrength, uMoved;
      varying vec2 vAt;
      void main() {
        vec2 uv = gl_FragCoord.xy / uSize;
        vec4 seen = textureLod(uMirror, uv, 1.2) * 0.5 + textureLod(uMirror, uv, 2.6) * 0.5;
        float fade = smoothstep(1.0, 0.25, length(vAt / vec2(6.5, 5.5)));
        float along = abs(fract((vAt.x + uMoved) / 1.6) - 0.5) * 1.6;
        float joint = (1.0 - smoothstep(0.006, 0.006 + fwidth(vAt.x) * 1.5, along)) * 0.16;
        float glass = seen.a * 0.34 * fade;
        float alpha = (glass + joint * fade * (1.0 - glass)) * uStrength;
        gl_FragColor = vec4(mix(vec3(0.02, 0.04, 0.14), seen.rgb / max(seen.a, 0.001), glass / max(0.0001, glass + joint * fade)), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

/** A photo studio. The walls are dim, so that the long lamps draw sharp bright lines along the paint. */
function studio(renderer: WebGLRenderer) {
  const scene = new Scene()
  const add = (geometry: BufferGeometry, colour: string, strength: number, place?: [number, number, number], look = false): void => {
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(strength), side: BackSide }))
    if (place !== undefined) mesh.position.set(...place)
    if (look) mesh.lookAt(0, 0, 0)
    scene.add(mesh)
  }
  add(new SphereGeometry(20, 32, 16), '#b9c4dc', 0.42)
  add(new SphereGeometry(19, 32, 16, 0, Math.PI * 2, Math.PI * 0.53, Math.PI), '#8f9bb4', 0.5)
  const lamp = (w: number, h: number, strength: number, place: [number, number, number], colour = '#ffffff'): void => { add(new BoxGeometry(w, h, 0.1), colour, strength, place, true) }
  lamp(13, 3.4, 8, [0, 10, 1.5])
  lamp(13, 0.5, 14, [0, 9, 6])
  lamp(0.9, 10, 12, [-9, 3.5, 5], '#eaf1ff')
  lamp(1.4, 10, 8, [9, 3, 4], '#fff3e2')
  lamp(14, 0.5, 9, [0, 2.6, 11])
  lamp(10, 0.9, 12, [0, 4.5, -10], '#dfe9ff')
  lamp(1, 7, 9, [-7, 4, -8], '#dfe9ff')
  const maker = new PMREMGenerator(renderer)
  const { texture } = maker.fromScene(scene, 0.008, 0.1, 100, { size: 512 })
  maker.dispose()
  return texture
}
