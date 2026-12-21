/**
 * Cuts the RB22 model into the pieces that the site takes apart, and packs it for the web.
 * Usage: node scripts/car.ts <path to 2026_redbull_rb22.glb>
 * In the model x is to the car's left, y up and z forwards. The site uses x forwards and z to the right.
 */
import { Document, NodeIO, type Material, type Primitive } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, meshopt, prune, textureCompress, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'

type V = [number, number, number]
interface Piece { material: string; faces: number[]; a: V; b: V; count: number }
interface Soup { material: Material; position: Float32Array; normal: Float32Array; uv: Float32Array | undefined }

const [source] = process.argv.slice(2)
if (source === undefined) throw new Error('Give the path of the downloaded model')
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const input = await io.read(source)

/** Corners joined by shared points, or only by shared indices when `loose`. */
function pieces(primitive: Primitive, at: Float32Array, loose: boolean): Map<number, number[]> {
  const index = primitive.getIndices()?.getArray()
  if (index === undefined || index === null) throw new Error('No index')
  const n = at.length / 3
  const up = Array.from({ length: n }, (_, i) => i)
  if (!loose) {
    const seen = new Map<string, number>()
    for (let i = 0; i < n; i++) {
      const key = `${Math.round(at[i * 3] * 1e4)},${Math.round(at[i * 3 + 1] * 1e4)},${Math.round(at[i * 3 + 2] * 1e4)}`
      const first = seen.get(key)
      if (first === undefined) seen.set(key, i)
      else up[i] = first
    }
  }
  const find = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i] } return i }
  for (let i = 0; i < index.length; i += 3) { up[find(index[i + 1])] = find(index[i]); up[find(index[i + 2])] = find(index[i]) }
  const found = new Map<number, number[]>()
  for (let i = 0; i < index.length; i += 3) {
    const root = find(index[i])
    const list = found.get(root)
    if (list === undefined) found.set(root, [i])
    else list.push(i)
  }
  return found
}

/** Which part a piece belongs to. '' throws it away and undefined means: whatever it is stuck to. */
function partOf({ material: m, a, b, count }: Piece): string | undefined {
  const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2
  const X = Math.abs(x), near = x > 0 ? a[0] : -b[0], far = Math.max(Math.abs(a[0]), Math.abs(b[0]))
  const s = x > 0 ? 'l' : 'r'
  const corner = `${z > 0 ? 'f' : 'r'}${s}`
  const tall = b[1] - a[1], long = b[2] - a[2]
  const is = (...names: string[]): boolean => names.some((n) => m.startsWith(n))

  if (is('sidewall')) return `tyre-${corner}`
  if (is('discs', 'gp21_LCD', 'kers_blue')) return ''
  if (is('redbull_wheel_hub')) {
    const off = Math.hypot(y - 0.325, Math.abs(z) - 1.7)
    if (tall < 0.085 && off < 0.02 && near > 0.85) return `nut-${corner}`
    if (near > 0.895 && tall < 0.47) return `cover-${corner}`
    return `rim-${corner}`
  }
  // The steering wheel.
  if (is('redbull_steeringwheel', 'sw_decals', 'clearled') || (is('black_s') && z > 0.5) || (is('redbull_carbon2') && far < 0.14 && z > 0.65 && z < 0.7 && y > 0.5)) {
    if (near > 0.06 && count > 1500) return 'wheel-grips'
    // Lettering across the front belongs to the body, not to the switches.
    if (is('sw_decals') && b[0] - a[0] > 0.045) return 'wheel-body'
    if (z > 0.735) return 'wheel-hub'
    if (z > 0.696) return 'wheel-paddles'
    if (is('redbull_carbon2') || count > 1200) return 'wheel-body'
    return 'wheel-controls'
  }
  if (is('gp21_cinture', 'chrome', 'black_s')) return 'belts'
  if (is('redbull_mirror', 'glass')) return 'mirrors'
  if (is('redbull_color')) return 'tcam'

  // Suspension arms and what turns with the wheels.
  if (is('redbull_carbon2') && count > 300 && near > 0.03 && near < 0.2 && far > 0.48 && far < 0.62 && Math.abs(z) > 1.1 && Math.abs(z) < 1.95 && tall < 0.32 && y > 0.25) {
    if (z > 0) return `${long > 0.3 ? (y > 0.45 ? 'upper' : 'lower') : z < 1.68 ? 'pushrod' : 'track'}-${corner}`
    return `${y > 0.465 ? 'upper' : y > 0.4 ? 'pushrod' : z < -1.6 ? 'track' : 'lower'}-${corner}`
  }
  if (z > 1.3 && z < 2.04 && X > 0.5 && !is('redbull_decals', 'redbull_paint')) return `duct-${corner}`
  if (z < -1.38 && z > -2.08 && X > 0.475 && y < 0.6 && !is('redbull_decals', 'redbull_paint') && long < 0.8) return `duct-${corner}`

  if (is('redbull_decals', 'redbull_number')) return undefined
  if (count < 130 && !is('redbull_paint', 'redbull_carbon2', 'generics2')) return undefined

  // Front wing and nose.
  if (z > 1.9 && z < 2.3 && y > 0.3 && near > 0.03 && far < 0.3) return 'nose-cameras'
  if (z > 1.95) {
    if (near > 0.5) return `fw-end-${s}`
    if (far < 0.18 && (y > 0.205 || z < 2.2) && !is('redbull_detail')) return 'nose-shell'
    if (far < 0.135 && is('redbull_carbon2', 'redbull_paint') && tall > 0.06) return 'nose-shell'
    if (near > 0.05 && z < 2.6 && far > 0.4) return `fw-flap${z < 2.435 ? 2 : 1}-${s}`
    return 'fw-main'
  }
  if (z > 1.79 && is('redbull_paint')) return 'nose-shell'

  // The back.
  if (z < -1.85 && y > 0.6) {
    if (near > 0.33) return `rw-end-${s}`
    if (far > 0.3) return z < -2.16 ? 'rw-flap' : 'rw-main'
    if (b[1] < 0.8) return 'rw-pylon'
    return 'rw-actuator'
  }
  if (z < -1.85 && near > 0.33 && y > 0.3) return `rw-end-${s}`
  if (is('redbull_detail') && z < -1.3 && y > 0.43 && far < 0.11) {
    if (count > 1000 && count < 2000) return 'tailpipe'
    // The rest are struts that hold the rear wing, and scraps of the pipe's lower end, which the site makes itself.
    if (count > 2000 || z < -1.9) return 'rw-pylon'
    return ''
  }
  if (is('redbull_carbon2') && far < 0.07 && z < -1.3 && z > -2.1 && y > 0.42 && y < 0.47) return z < -1.9 ? 'rw-pylon' : ''
  if (z < -2.2 && y < 0.5) return z < -2.4 ? 'rain-light' : 'rear-crash'
  if (is('redbull_paint') && z < -1.9 && y < 0.5) return 'rear-crash'

  // Panels that only hide the empty inside of the model. The site has its own insides.
  if (is('generics2')) {
    if (b[1] < 0.075) return 'plank'
    if (z < 0.07 && a[2] > -1.4 && b[2] < 0.45) return ''
    if (X < 0.05 && far < 0.06 && z > 0.7 && z < 1.05 && y > 0.5) return 'column'
    if (z > 1.75) return 'monocoque'
    if (a[2] > 0 && b[2] < 0.95 && b[1] < 0.6) return far < 0.3 ? 'seat' : ''
    return 'tub-inside'
  }
  if (is('redbull_carbon2') && y > 0.46 && z < -0.9 && far < 0.4) return ''

  // The middle.
  if (is('redbull_carbon2') && near > 0.24 && z > 0.58 && z < 0.7 && y > 0.5 && y < 0.56 && far < 0.5) return 'monocoque'
  if (y > 1.035 && z < 0.1 && z > -0.5) return 'tcam'
  if (is('redbull_carbon2', 'rear_light') && near > 0.2 && y > 0.6 && z > 0.5 && z < 0.8) return y > 0.645 || is('rear_light') ? 'mirrors' : `sidepod-${s}`
  if (is('redbull_paint') && ((y > 0.775 && z > 0.15 && z < 1.1) || (X < 0.06 && y > 0.69 && z > 0.78 && z < 1.05) || (near > 0.24 && y > 0.7 && z > 0.15 && z < 0.45 && far < 0.34))) return 'halo'
  if (is('redbull_paint') && y > 0.655 && far < 0.28 && z > -0.04 && z < 0.5) return 'headrest'
  if (z < 0.02 && z > -0.37 && y > 0.74 && far < 0.25) return 'airbox'
  if (is('redbull_paint')) {
    if (z > 0.75) return 'monocoque'
    if (X < 0.3 && z > -0.03 && y > 0.5) return 'monocoque'
    if (near > 0.05 && X > 0.24 && z > -1) return `sidepod-${s}`
    return 'engine-cover'
  }
  if (is('redbull_carbon1')) return 'monocoque'
  if (is('redbull_carbon3')) {
    if (near > 0.7) return `boards-${s}`
    if (far < 0.14 && y < 0.3) return 'floor-main'
    if (z < -1.1) return 'engine-cover'
    if (near > 0.2 && far > 0.85 && z > 0.8) return `boards-${s}`
    if (near > 0.14) return b[2] < 1.15 ? `sidepod-${s}` : 'monocoque'
  }
  if (y < 0.36 && z < 1.3) {
    if (z < -1.36) return 'diffuser'
    if (is('redbull_carbon2') && near > 0.05 && far < 0.42 && z > 0.5 && tall > 0.1) return 'fences'
    if (is('redbull_carbon2') && near > 0.68 && far < 0.8) return 'floor-edges'
    return 'floor-main'
  }
  if (is('redbull_carbon2') && z < 0.8 && z > -1 && near > 0.2) return `sidepod-${s}`
  return undefined
}

/** Points on the parts that are already known, so that stickers and screws can find theirs. */
const CELL = 0.03
const known = new Map<string, { p: V; part: string }[]>()
const cellOf = (p: V): string => p.map((n) => Math.floor(n / CELL)).join()
function remember(tri: V[], part: string): void {
  const [p, q, r] = tri
  const size = Math.max(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]), Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]))
  const n = Math.min(40, Math.ceil(size / 0.015))
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n - i; j++) {
      const u = i / n, v = j / n, w = 1 - u - v
      const at: V = [0, 1, 2].map((k) => p[k] * w + q[k] * u + r[k] * v) as V
      const key = cellOf(at)
      const list = known.get(key)
      if (list === undefined) known.set(key, [{ p: at, part }])
      else list.push({ p: at, part })
    }
  }
}
function nearest(p: V): string | undefined {
  let best = Infinity, part: string | undefined
  for (let reach = 1; reach <= 3 && part === undefined; reach++) {
    for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (let k = -reach; k <= reach; k++) {
      for (const c of known.get(cellOf([p[0] + i * CELL, p[1] + j * CELL, p[2] + k * CELL])) ?? []) {
        const d = (c.p[0] - p[0]) ** 2 + (c.p[1] - p[1]) ** 2 + (c.p[2] - p[2]) ** 2
        if (d < best) { best = d; part = c.part }
      }
    }
  }
  return part
}

const parts = new Map<string, Map<Material, { position: number[]; normal: number[]; uv: number[] }>>()
function put(part: string, soup: Soup, index: ArrayLike<number>, face: number): void {
  let byMaterial = parts.get(part)
  if (byMaterial === undefined) parts.set(part, byMaterial = new Map<Material, { position: number[]; normal: number[]; uv: number[] }>())
  let into = byMaterial.get(soup.material)
  if (into === undefined) byMaterial.set(soup.material, into = { position: [], normal: [], uv: [] })
  for (let k = 0; k < 3; k++) {
    const i = index[face + k]
    const { position: p, normal: n, uv } = soup
    // To the site's axes, with the tyres on the ground.
    into.position.push(p[i * 3 + 2], p[i * 3 + 1] + 0.03, -p[i * 3])
    into.normal.push(n[i * 3 + 2], n[i * 3 + 1], -n[i * 3])
    into.uv.push(uv?.[i * 2] ?? 0, uv?.[i * 2 + 1] ?? 0)
  }
}

/** Whether a triangle is part of a narrow strip. */
function thin(p: V, q: V, r: V): boolean {
  const a = q.map((n, i) => n - p[i]), b = r.map((n, i) => n - p[i])
  const area = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
  return area / Math.max(Math.hypot(...a), Math.hypot(...b), Math.hypot(...q.map((n, i) => n - r[i]))) < 0.012
}

interface Later { soup: Soup; index: ArrayLike<number>; faces: number[]; sticker: boolean }
const later: Later[] = []
for (const node of input.getRoot().listNodes()) {
  const m = node.getWorldMatrix()
  for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
    const p = primitive.getAttribute('POSITION'), n = primitive.getAttribute('NORMAL'), uv = primitive.getAttribute('TEXCOORD_0'), material = primitive.getMaterial()
    const index = primitive.getIndices()?.getArray()
    if (p === null || n === null || material === null || index === undefined || index === null) continue
    const soup: Soup = { material, position: new Float32Array(p.getCount() * 3), normal: new Float32Array(p.getCount() * 3), uv: uv === null ? undefined : new Float32Array(p.getCount() * 2) }
    const e: number[] = []
    for (let i = 0; i < p.getCount(); i++) {
      const [x, y, z] = p.getElement(i, e)
      soup.position.set([m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]], i * 3)
      const [a, b, c] = n.getElement(i, e)
      soup.normal.set([m[0] * a + m[4] * b + m[8] * c, m[1] * a + m[5] * b + m[9] * c, m[2] * a + m[6] * b + m[10] * c], i * 3)
      if (uv !== null && soup.uv !== undefined) soup.uv.set(uv.getElement(i, e).slice(0, 2), i * 2)
    }
    const point = (i: number): V => [soup.position[i * 3], soup.position[i * 3 + 1], soup.position[i * 3 + 2]]
    const groups: number[][] = []
    const joined = pieces(primitive, soup.position, false)
    const split = pieces(primitive, soup.position, true)
    const big = new Set<number>()
    for (const faces of joined.values()) {
      // The bodywork is welded into a few huge shells. Those come apart along the modeller's own panel edges.
      if (faces.length > 4000 && !material.getName().startsWith('redbull_steering')) for (const f of faces) big.add(f)
      else groups.push(faces)
    }
    for (const faces of split.values()) if (big.has(faces[0])) groups.push(faces)
    for (const faces of groups) {
      const a: V = [9, 9, 9], b: V = [-9, -9, -9]
      for (const f of faces) for (let k = 0; k < 3; k++) point(index[f + k]).forEach((q, d) => { a[d] = Math.min(a[d], q); b[d] = Math.max(b[d], q) })
      const part = partOf({ material: material.getName(), faces, a, b, count: faces.length })
      if (part === undefined) { later.push({ soup, index, faces, sticker: /decals|number/.test(material.getName()) || (a[0] < -0.05 && b[0] > 0.05) || b[1] - a[1] > 0.25 || b[2] - a[2] > 0.25 }); continue }
      if (part === '') continue
      for (const f of faces) {
        // The outline of a gap that floats in the air once the sidepod is off.
        if (material.getName().startsWith('redbull_carbon3') && part.startsWith('sidepod') && point(index[f])[2] > 0.66 && thin(point(index[f]), point(index[f + 1]), point(index[f + 2]))) continue
        put(part, soup, index, f)
        remember([point(index[f]), point(index[f + 1]), point(index[f + 2])], part)
      }
    }
  }
}
let lost = 0
for (const { soup, index, faces, sticker } of later) {
  const middle = (list: number[]): V => {
    const sum: V = [0, 0, 0]
    for (const f of list) for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) sum[d] += soup.position[index[f + k] * 3 + d] / (list.length * 3)
    return sum
  }
  const all = sticker ? undefined : nearest(middle(faces)) ?? nearest([soup.position[index[faces[0]] * 3], soup.position[index[faces[0]] * 3 + 1], soup.position[index[faces[0]] * 3 + 2]])
  for (const f of faces) {
    let part = sticker ? nearest(middle([f])) : all
    // Lines printed on the side of the cell, right next to the sidepod's inlet.
    if (sticker && part?.startsWith('sidepod') === true) {
      const [x, y, z] = middle([f])
      if (z > 0.55 && (Math.abs(x) < 0.36 || (z > 0.64 && y < 0.56))) part = 'monocoque'
    }
    if (part === undefined) lost++
    else put(part, soup, index, f)
  }
}

const out = new Document()
out.getRoot().getAsset().extras = input.getRoot().getAsset().extras ?? {}
const buffer = out.createBuffer(), scene = out.createScene()
const copied = new Map<Material, Material>()
/** Only names and pictures are kept. The site sets how each material shines. */
function copy(from: Material): Material {
  let to = copied.get(from)
  if (to !== undefined) return to
  to = out.createMaterial(from.getName().replace(/\.\d+$/, '')).setDoubleSided(true).setAlphaMode(from.getAlphaMode()).setBaseColorFactor(from.getBaseColorFactor())
  const picture = from.getBaseColorTexture()
  const image = picture?.getImage()
  if (picture !== null && image !== null && image !== undefined) to.setBaseColorTexture(out.createTexture(from.getName()).setImage(image).setMimeType(picture.getMimeType()))
  copied.set(from, to)
  return to
}
for (const [id, byMaterial] of [...parts].sort(([a], [b]) => a.localeCompare(b))) {
  const mesh = out.createMesh(id)
  let count = 0
  for (const [material, { position, normal, uv }] of byMaterial) {
    count += position.length / 9
    mesh.addPrimitive(out.createPrimitive().setMaterial(copy(material))
      .setAttribute('POSITION', out.createAccessor().setType('VEC3').setArray(new Float32Array(position)).setBuffer(buffer))
      .setAttribute('NORMAL', out.createAccessor().setType('VEC3').setArray(new Float32Array(normal)).setBuffer(buffer))
      .setAttribute('TEXCOORD_0', out.createAccessor().setType('VEC2').setArray(new Float32Array(uv)).setBuffer(buffer)))
  }
  scene.addChild(out.createNode(id).setMesh(mesh))
  console.info(id.padEnd(18), count)
}
console.info('not placed:', lost)
await out.transform(dedup(), weld(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 90 }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14 }))
await io.write('public/models/rb22.glb', out)
