import type { Group} from 'three';
import { BufferAttribute, Mesh, type BufferGeometry, type MeshStandardMaterial } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { P3 } from './kit.ts'
import { finish, isSticker } from './materials.ts'
import type { Part } from './part.ts'

/**
 * The outside of the car: "2026 Redbull RB22" by Tyler_Dave, CC BY 4.0, cut into parts by scripts/car.ts.
 * Everything that moves inside the car is made in code, next to it.
 */
const pieces = new Map<string, { geometry: BufferGeometry; material: MeshStandardMaterial }[]>()

export async function loadModel(progress: (share: number) => void): Promise<void> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  // The server may not say how long the file is.
  const size = 6_000_000
  const { scene } = await loader.loadAsync(`${import.meta.env.BASE_URL}models/rb22.glb`, ({ loaded }) => { progress(Math.min(1, loaded / size)) })
  scene.updateMatrixWorld(true)
  for (const node of scene.children) {
    const list: { geometry: BufferGeometry; material: MeshStandardMaterial }[] = []
    node.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return
      const geometry = mesh.geometry as BufferGeometry
      // Numbers are packed small in the file. Here they become metres.
      for (const name of ['position', 'normal', 'uv'] as const) {
        if (!geometry.hasAttribute(name)) continue
        const packed = geometry.getAttribute(name)
        const n = packed.itemSize
        const array = new Float32Array(packed.count * n)
        for (let i = 0; i < packed.count; i++) for (let k = 0; k < n; k++) array[i * n + k] = packed.getComponent(i, k)
        geometry.setAttribute(name, new BufferAttribute(array, n))
      }
      geometry.applyMatrix4(mesh.matrixWorld)
      list.push({ geometry, material: mesh.material as MeshStandardMaterial })
    })
    pieces.set(node.name, list)
  }
}

interface Options {
  /** Turns to glass when looking inside. */
  casing?: boolean
  /** Where the part's own middle is. */
  home?: P3
  into?: Group
  /** Leave these materials out. */
  without?: readonly string[]
}
/** Adds the shapes called `name` in the model file to a part. */
export function real(part: Part, name: string, { casing = false, home = [0, 0, 0], into, without = [] }: Options = {}): Mesh[] {
  const list = pieces.get(name)
  if (list === undefined) throw new Error(`No shape called ${name}`)
  return list.filter(({ material }) => !without.includes(material.name)).map(({ geometry, material }) => {
    const mesh = part.mesh(geometry.clone().translate(-home[0], -home[1], -home[2]), finish(material), casing, into)
    if (isSticker(material.name)) {
      mesh.castShadow = false
      mesh.renderOrder = 1
    }
    return mesh
  })
}
