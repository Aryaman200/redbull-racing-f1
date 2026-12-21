import { Group, Mesh, Vector3, type BufferGeometry, type Material } from 'three'
import { glassOf } from './materials.ts'
import type { P3 } from './kit.ts'
import type { Motion } from './motion.ts'

/**
 * One thing that can be picked up and, if it has parts of its own, taken apart.
 * `group` is moved by taking things apart. `spin`, inside it, is moved by the machine running,
 * so a part keeps working while it floats.
 */
export class Part {
  readonly id: string
  readonly name: string
  readonly about: string
  readonly group = new Group()
  readonly spin = new Group()
  readonly kids: Part[] = []
  readonly meshes: Mesh[] = []
  parent: Part | undefined
  /** Where it goes when its parent is taken apart, next to where it belongs. */
  readonly out = new Vector3()
  readonly home = new Vector3()
  /** How far its own parts are apart, 0..1, now and soon. */
  open = 0
  openGoal = 0
  /** 1 is there, 0 is gone. */
  shown = 1
  shownGoal = 1
  animate: ((motion: Motion) => void) | undefined

  constructor(id: string, name: string, about: string) {
    this.id = id
    this.name = name
    this.about = about
    this.group.add(this.spin)
    this.group.userData.part = this
  }

  add<T extends Part>(kid: T, out: P3, home: P3 = [0, 0, 0]): T {
    kid.parent = this
    kid.out.set(...out)
    kid.home.set(...home)
    kid.group.position.set(...home)
    this.kids.push(kid)
    this.spin.add(kid.group)
    return kid
  }

  /** Makes a part of this one. */
  sub(id: string, name: string, about: string, out: P3, home?: P3): Part {
    return this.add(new Part(id, name, about), out, home)
  }

  /** Adds something to look at. A casing turns to glass when the viewer wants to see inside. */
  mesh(geometry: BufferGeometry, material: Material, casing = false, into: Group = this.spin): Mesh {
    const mesh = new Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.userData.part = this
    if (casing) mesh.userData.casing = { solid: material, glass: glassOf(material) }
    into.add(mesh)
    this.meshes.push(mesh)
    return mesh
  }

  *all(): Generator<Part> {
    yield this
    for (const kid of this.kids) yield* kid.all()
  }

  /** From the whole car down to this part. */
  get path(): Part[] {
    return this.parent === undefined ? [this] : [...this.parent.path, this]
  }

  /** Siblings leave one after the other and all arrive in the end. */
  #turn(open: number): number {
    const row = this.parent?.kids
    if (row === undefined || row.length < 2 || open <= 0 || open >= 1) return open
    const wait = (row.indexOf(this) / (row.length - 1)) * 0.5
    const t = Math.min(1, Math.max(0, (open - wait) / 0.5))
    return t * t * (3 - 2 * t)
  }

  place(): void {
    const apart = this.#turn(this.parent?.open ?? 0)
    this.group.position.copy(this.home).addScaledVector(this.out, apart)
    // A part that is leaving drifts further out as it shrinks.
    this.group.position.addScaledVector(this.out, (1 - this.shown) * 0.8)
    this.group.scale.setScalar(Math.max(0.0001, this.shown))
    this.group.visible = this.shown > 0.01
  }
}

export function seeThrough(root: Part, on: boolean): void {
  for (const part of root.all()) {
    for (const mesh of part.meshes) {
      const casing = mesh.userData.casing as { solid: Material; glass: Material } | undefined
      if (casing === undefined) continue
      mesh.material = on ? casing.glass : casing.solid
      mesh.castShadow = !on
      mesh.renderOrder = on ? 2 : 0
    }
  }
}
