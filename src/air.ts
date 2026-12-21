import { Box3, BufferAttribute, CatmullRomCurve3, Color, DoubleSide, Group, Mesh, Raycaster, ShaderMaterial, TubeGeometry, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import type { Motion } from './car/motion.ts'
import type { Part } from './car/part.ts'

const FROM = 3.9, TO = -5.2, STEPS = 120
const SKIN = ['nose', 'front-wing', 'monocoque', 'halo', 'headrest', 'helmet', 'bodywork', 'rear-wing', 'floor', 'tyre-fl', 'tyre-fr', 'tyre-rl', 'tyre-rr']

/** Ribbons of air that follow the real shape of the car: its height is measured from above along each line. */
export class Air {
  readonly group = new Group()
  readonly #car: Part
  readonly #material = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { uMoved: { value: 0 }, uShown: { value: 0 }, uFlat: { value: 0 }, uCool: { value: new Color('#1d3fb4') }, uWarm: { value: new Color('#e1062c') } },
    vertexShader: /* glsl */ `
      attribute vec2 aLift; attribute float aPhase;
      uniform float uFlat; varying float vAlong, vPhase, vPush;
      void main() {
        vAlong = uv.x; vPhase = aPhase; vPush = mix(aLift.x, aLift.y, uFlat);
        vec3 p = position; p.y += vPush;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uMoved, uShown; uniform vec3 uCool, uWarm;
      varying float vAlong, vPhase, vPush;
      void main() {
        float run = fract(vAlong * 2.2 - uMoved + vPhase);
        float comet = pow(run, 2.2);
        float ends = smoothstep(0.0, 0.12, vAlong) * smoothstep(1.0, 0.72, vAlong);
        gl_FragColor = vec4(mix(uCool, uWarm, clamp(vPush * 1.5, 0.0, 1.0)), (0.1 + 0.85 * comet) * ends * uShown);
        #include <colorspace_fragment>
      }`,
  })
  #shown = 0
  #made = false

  constructor(car: Part, rig: Group) {
    this.#car = car
    this.group.visible = false
    rig.add(this.group)
  }

  /** Measures the car. Only works while it is whole. */
  #make(): void {
    this.#made = true
    const meshes: Mesh[] = []
    for (const part of this.#car.all()) {
      if (!SKIN.some((id) => part.path.some((p) => p.id === id))) continue
      for (const mesh of part.meshes) if (mesh.castShadow) meshes.push(mesh)
    }
    const boxes = meshes.map((mesh) => {
      const { geometry } = mesh as Mesh & { geometry: { boundsTree?: MeshBVH } }
      geometry.boundsTree ??= new MeshBVH(geometry)
      geometry.computeBoundingBox()
      return (geometry.boundingBox ?? new Box3()).clone().applyMatrix4(mesh.matrixWorld)
    })
    const ray = new Raycaster(), down = new Vector3(0, -1, 0)
    const top = (x: number, z: number): number => {
      let high = 0
      ray.set(new Vector3(x, 2, z), down)
      meshes.forEach((mesh, i) => {
        const b = boxes[i]
        if (b.max.y <= high || x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) return
        const local = ray.ray.clone().applyMatrix4(mesh.matrixWorld.clone().invert())
        const hit = (mesh.geometry as Mesh['geometry'] & { boundsTree: MeshBVH }).boundsTree.raycastFirst(local, DoubleSide)
        if (hit !== null) high = Math.max(high, mesh.localToWorld(hit.point).y)
      })
      return high
    }
    const xs = Array.from({ length: STEPS + 1 }, (_, i) => FROM + ((TO - FROM) * i) / STEPS)
    const lines: [number, number][] = []
    for (let i = 0; i < 17; i++) lines.push([(i - 8) * 0.115, 0.12 + 0.05 * (i % 2)])
    for (let i = 0; i < 9; i++) lines.push([(i - 4) * 0.2, 0.75 + 0.12 * (i % 2)])
    lines.forEach(([z, start], n) => {
      const heights = xs.map((x) => top(x, z))
      // Air turns gently: it rises before it gets to a bump and stays up for longer after it.
      const ys = xs.map((_, i) => {
        let y = start
        for (let k = -14; k <= 14; k++) {
          const near = heights[Math.min(STEPS, Math.max(0, i + k))]
          y = Math.max(y, (near + 0.035) * Math.exp(-((k / (k > 0 ? 9 : 13)) ** 2)))
        }
        return y
      })
      const soft = ys.map((_, i) => [-3, -2, -1, 0, 1, 2, 3].reduce((sum, k) => sum + ys[Math.min(STEPS, Math.max(0, i + k))] / 7, 0))
      const path = new CatmullRomCurve3(xs.map((x, i) => new Vector3(x, Math.max(soft[i], heights[i] + 0.02), z * (1 + 0.1 * Math.exp(-((x + 4.5) ** 2) / 4)))))
      const geometry = new TubeGeometry(path, 220, 0.0052, 5)
      const at = geometry.getAttribute('position'), count = at.count
      const lift = new Float32Array(count * 2), phase = new Float32Array(count).fill((n * 0.381) % 1)
      for (let i = 0; i < count; i++) {
        // Behind the rear wing the air is thrown upwards, much less so when its flap lies flat.
        const behind = Math.max(0, -2.15 - at.getX(i))
        const wing = Math.abs(z) < 0.6 && at.getY(i) > 0.45 ? 1 : 0.35
        lift[i * 2] = wing * (behind * 0.42 - behind * behind * 0.045)
        lift[i * 2 + 1] = wing * (behind * 0.09 - behind * behind * 0.012)
      }
      geometry.setAttribute('aLift', new BufferAttribute(lift, 2))
      geometry.setAttribute('aPhase', new BufferAttribute(phase, 1))
      const mesh = new Mesh(geometry, this.#material)
      mesh.renderOrder = 4
      mesh.frustumCulled = false
      this.group.add(mesh)
    })
  }

  update(motion: Motion, wanted: boolean, seconds: number): void {
    if (wanted && !this.#made && this.#car.open === 0 && this.#car.kids.every((k) => k.shown === 1)) this.#make()
    this.#shown += ((wanted ? 1 : 0) - this.#shown) * (1 - Math.exp(-5 * seconds))
    this.group.visible = this.#made && this.#shown > 0.01
    const { uniforms } = this.#material
    uniforms.uShown.value = this.#shown
    uniforms.uFlat.value = motion.straightNow
    uniforms.uMoved.value = (uniforms.uMoved.value as number) + seconds * (0.15 + motion.kmh / 330)
  }
}
