/**
 * Shapes that car parts are made of. Units are metres. In the car, x points forwards, y up and z to
 * the driver's right, with the origin on the ground midway between the axles.
 * Anything round is built around the x axis, because most shafts in the car run along it.
 */
import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Path, Shape, SphereGeometry,
  TubeGeometry, Vector2, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export type P3 = readonly [number, number, number]
export const TAU = Math.PI * 2
export const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z)

/** Smooth curve through points, which never swings past them (Fritsch and Carlson). */
export function spline(xs: readonly number[], ys: readonly number[]): (x: number) => number {
  const n = xs.length
  const slope = Array.from({ length: n - 1 }, (_, i) => (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]))
  const m = xs.map((_, i) => {
    if (i === 0) return slope[0]
    if (i === n - 1) return slope[n - 2]
    return slope[i - 1] * slope[i] <= 0 ? 0 : (2 * slope[i - 1] * slope[i]) / (slope[i - 1] + slope[i])
  })
  return (x) => {
    let i = 0
    while (i < n - 2 && x > xs[i + 1]) i++
    const h = xs[i + 1] - xs[i]
    const t = Math.min(1, Math.max(0, (x - xs[i]) / h))
    const t2 = t * t, t3 = t2 * t
    return ys[i] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + ys[i + 1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2)
  }
}

/** Skin over rows of points. Rows must all have the same length. */
export function skin(rows: readonly (readonly P3[])[], around = false, caps = false): BufferGeometry {
  const n = rows[0].length
  const position: number[] = []
  const index: number[] = []
  for (const row of rows) for (const p of row) position.push(...p)
  const wide = around ? n : n - 1
  for (let r = 0; r < rows.length - 1; r++) {
    for (let i = 0; i < wide; i++) {
      const a = r * n + i, b = r * n + ((i + 1) % n), c = a + n, d = b + n
      index.push(a, c, b, b, c, d)
    }
  }
  if (caps) {
    for (const [r, flip] of [[0, false], [rows.length - 1, true]] as const) {
      const row = rows[r]
      const first = position.length / 3
      for (const p of row) position.push(...p)
      const middle = row.reduce<[number, number, number]>((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0])
      position.push(...middle)
      for (let i = 0; i < n; i++) {
        const a = first + i, b = first + ((i + 1) % n)
        if (flip) index.push(a, first + n, b)
        else index.push(a, b, first + n)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** One cross-section of a body: x, bottom, top, half width, middle z, and how boxy it is (2 is an ellipse). */
export type Station = readonly [x: number, low: number, high: number, half: number, z?: number, boxy?: number, waist?: number]

/** A smooth closed body through cross-sections. `waist` is how far up the widest point sits, 0..1. */
export function body(stations: readonly Station[], options: { steps?: number; around?: number; caps?: boolean; from?: number; to?: number } = {}): BufferGeometry {
  const { steps = 70, around = 64, caps = false, from = 0, to = 1 } = options
  const order = [...stations].sort((a, b) => a[0] - b[0])
  const xs = order.map((s) => s[0])
  const line = (i: number, fallback: number) => spline(xs, order.map((s) => (s[i]) ?? fallback))
  const low = line(1, 0), high = line(2, 0), half = line(3, 0), mid = line(4, 0), boxy = line(5, 2.6), waist = line(6, 0.5)
  const rows: P3[][] = []
  for (let r = 0; r <= steps; r++) {
    const x = xs[0] + ((xs[xs.length - 1] - xs[0]) * r) / steps
    const e = 2 / boxy(x)
    const centre = low(x) + (high(x) - low(x)) * waist(x)
    const row: P3[] = []
    const full = from === 0 && to === 1
    for (let i = 0; i < (full ? around : around + 1); i++) {
      const a = (from + ((to - from) * i) / around) * TAU
      const c = Math.cos(a), s = Math.sin(a)
      const y = centre + (s > 0 ? high(x) - centre : centre - low(x)) * Math.sign(s) * Math.abs(s) ** e
      row.push([x, y, mid(x) + half(x) * Math.sign(c) * Math.abs(c) ** e])
    }
    rows.push(row)
  }
  return skin(rows, from === 0 && to === 1, caps)
}

export interface Rib { z: number; x: number; y: number; chord: number; angle: number; thick?: number; camber?: number }

/** A wing through ribs. `x` and `y` are the leading edge, and a positive angle lifts the trailing edge. */
export function wing(ribs: readonly Rib[], steps = 40): BufferGeometry {
  const order = [...ribs].sort((a, b) => a.z - b.z)
  const zs = order.map((r) => r.z)
  const line = (pick: (r: Rib) => number) => spline(zs, order.map(pick))
  const x = line((r) => r.x), y = line((r) => r.y), chord = line((r) => r.chord), angle = line((r) => (r.angle * Math.PI) / 180)
  const thick = line((r) => r.thick ?? 0.1), camber = line((r) => r.camber ?? 0.09)
  const half = 18
  const rows: P3[][] = []
  for (let s = 0; s <= steps; s++) {
    const z = zs[0] + ((zs[zs.length - 1] - zs[0]) * s) / steps
    const row: P3[] = []
    for (let i = 0; i < half * 2; i++) {
      const over = i < half
      const t = over ? i / half : 1 - (i - half) / half
      const c = (1 - Math.cos(Math.PI * t)) / 2
      const thickness = 5 * thick(z) * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1015 * c ** 4) + 0.004
      // Bent downwards, the opposite way to an aeroplane's wing.
      const h = -camber(z) * 4 * c * (1 - c) + (over ? thickness : -thickness)
      const cos = Math.cos(angle(z)), sin = Math.sin(angle(z))
      row.push([x(z) - chord(z) * (c * cos - h * sin), y(z) + chord(z) * (c * sin + h * cos), z])
    }
    rows.push(row)
  }
  return crease(skin(rows, true, true), 0.9)
}

/** Sharp edges where faces meet at more than `angle` radians, smooth elsewhere. */
export function crease(geometry: BufferGeometry, angle = 0.6): BufferGeometry {
  const plain = plainOf(geometry)
  const p = (plain.getAttribute('position') as BufferAttribute).array
  const corners = p.length / 3
  const flat = new Float32Array(p.length), weight = new Float32Array(corners), normal = new Float32Array(p.length)
  const meeting = new Map<string, number[]>()
  const edge = (a: number, b: number): [number, number, number, number] => {
    const x = p[b * 3] - p[a * 3], y = p[b * 3 + 1] - p[a * 3 + 1], z = p[b * 3 + 2] - p[a * 3 + 2]
    return [x, y, z, Math.hypot(x, y, z) || 1]
  }
  for (let t = 0; t < corners; t += 3) {
    const e = [edge(t, t + 1), edge(t + 1, t + 2), edge(t + 2, t)]
    const [a, , c] = e
    const nx = a[2] * c[1] - a[1] * c[2], ny = a[0] * c[2] - a[2] * c[0], nz = a[1] * c[0] - a[0] * c[1]
    const size = Math.hypot(nx, ny, nz) || 1
    for (let k = 0; k < 3; k++) {
      const i = t + k, out = e[k], back = e[(k + 2) % 3]
      flat.set([nx / size, ny / size, nz / size], i * 3)
      // A triangle counts by the angle it fills at this corner, so thin ones do not bend the light.
      weight[i] = Math.acos(Math.min(1, Math.max(-1, -(out[0] * back[0] + out[1] * back[1] + out[2] * back[2]) / (out[3] * back[3]))))
      const key = `${Math.round(p[i * 3] * 1e5)},${Math.round(p[i * 3 + 1] * 1e5)},${Math.round(p[i * 3 + 2] * 1e5)}`
      const here = meeting.get(key)
      if (here === undefined) meeting.set(key, [i])
      else here.push(i)
    }
  }
  const limit = Math.cos(angle)
  for (const here of meeting.values()) {
    for (const i of here) {
      const x = flat[i * 3], y = flat[i * 3 + 1], z = flat[i * 3 + 2]
      let sx = 0, sy = 0, sz = 0
      for (const j of here) {
        const u = flat[j * 3], v_ = flat[j * 3 + 1], w = flat[j * 3 + 2]
        if (x * u + y * v_ + z * w < limit) continue
        sx += u * weight[j]
        sy += v_ * weight[j]
        sz += w * weight[j]
      }
      const size = Math.hypot(sx, sy, sz) || 1
      normal.set([sx / size, sy / size, sz / size], i * 3)
    }
  }
  plain.setAttribute('normal', new BufferAttribute(normal, 3))
  return plain
}

/** Only positions and normals, with no index, so any two can be merged. */
function plainOf(geometry: BufferGeometry): BufferGeometry {
  const flat = geometry.index === null ? geometry.clone() : geometry.toNonIndexed()
  for (const name of Object.keys(flat.attributes)) if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name)
  flat.clearGroups()
  return flat
}

export function merge(...parts: BufferGeometry[]): BufferGeometry {
  return mergeGeometries(parts.map(plainOf))
}

/** Turned on a lathe around x. Each point is [x, radius]. */
export function lathe(profile: readonly (readonly [number, number])[], segments = 64, angle = 0.5): BufferGeometry {
  return crease(new LatheGeometry(profile.map(([x, r]) => new Vector2(r, x)), segments).rotateZ(-Math.PI / 2), angle)
}

/** A hollow ring or tube around x. */
export function ring(inner: number, outer: number, width: number, segments = 64, bevel = Math.min(width, outer - inner) * 0.12): BufferGeometry {
  const w = width / 2, b = bevel
  return lathe([[-w, inner + b], [-w, outer - b], [-w + b, outer], [w - b, outer], [w, outer - b], [w, inner + b], [w - b, inner], [-w + b, inner], [-w, inner + b]], segments)
}

/** A solid round bar along x. */
export function rod(radius: number, length: number, segments = 32, bevel = radius * 0.12): BufferGeometry {
  const w = length / 2
  return lathe([[-w, 0], [-w, radius - bevel], [-w + bevel, radius], [w - bevel, radius], [w, radius - bevel], [w, 0]], segments)
}

export function box(x: number, y: number, z: number, radius = Math.min(x, y, z) * 0.15): BufferGeometry {
  return new RoundedBoxGeometry(x, y, z, 3, radius)
}

export function tube(points: readonly P3[], radius: number, options: { segments?: number; radial?: number; closed?: boolean; tension?: number } = {}): BufferGeometry {
  const { segments = points.length * 12, radial = 14, closed = false, tension = 0.5 } = options
  const curve = new CatmullRomCurve3(points.map((p) => v(...p)), closed, 'catmullrom', tension)
  return new TubeGeometry(curve, segments, radius, radial, closed)
}

/** A tube with rounded ends. */
export const capped = (points: readonly P3[], radius: number, options: { segments?: number; radial?: number } = {}): BufferGeometry =>
  merge(tube(points, radius, options), ball(radius).translate(...points[0]), ball(radius).translate(...points[points.length - 1]))

/** A flat outline in the y-z plane, with holes, given thickness along x. Points are [z, y]. */
export function plate(outline: Shape, width: number, bevel = 0.0008, curve = 12): BufferGeometry {
  return crease(new ExtrudeGeometry(outline, {
    depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, bevelOffset: -bevel, curveSegments: curve,
  }).translate(0, 0, -(width - bevel * 2) / 2).rotateY(-Math.PI / 2), 0.5)
}

export function outline(points: readonly (readonly [number, number])[]): Shape {
  return new Shape(points.map(([a, b]) => new Vector2(a, b)))
}

export function hole(shape: Shape, a: number, b: number, radius: number): Shape {
  const path = new Path()
  path.absarc(a, b, radius, 0, TAU, true)
  shape.holes.push(path)
  return shape
}

export function roundRect(width: number, height: number, radius: number): Shape {
  const w = width / 2, h = height / 2, r = radius
  const s = new Shape()
  s.moveTo(-w + r, -h)
  s.lineTo(w - r, -h).absarc(w - r, -h + r, r, -Math.PI / 2, 0, false)
  s.lineTo(w, h - r).absarc(w - r, h - r, r, 0, Math.PI / 2, false)
  s.lineTo(-w + r, h).absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false)
  s.lineTo(-w, -h + r).absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5, false)
  return s
}

export interface GearOptions { bore?: number; spokes?: number; dogs?: boolean }

/** A spur gear around x, with one tooth pointing straight up. `module` is the pitch diameter over the number of teeth. */
export function gear(teeth: number, module: number, width: number, { bore = 0, spokes = 0, dogs = false }: GearOptions = {}): BufferGeometry {
  const pitch = (teeth * module) / 2
  const root = pitch - 1.2 * module
  const shape = new Shape(gearOutline(teeth, module))
  if (bore > 0) hole(shape, 0, 0, bore)
  if (spokes > 0 && root - bore > 0.012) {
    const middle = (root + bore) / 2
    const size = Math.min((root - bore) * 0.27, (Math.PI * middle) / spokes * 0.72)
    for (let i = 0; i < spokes; i++) hole(shape, middle * Math.cos((i * TAU) / spokes), middle * Math.sin((i * TAU) / spokes), size)
  }
  const wheel = plate(shape, width, Math.min(0.0006, module * 0.2), 10)
  if (!dogs) return wheel
  // Square teeth on both faces, which the sliding dog ring locks on to.
  const dog = box(0.006, 0.007, 0.008, 0.001)
  const reach = bore + 0.008
  return merge(wheel, around(dog.clone().translate(width / 2 + 0.0025, reach, 0), 6), around(dog.translate(-width / 2 - 0.0025, reach, 0), 6))
}

function gearOutline(teeth: number, module: number): Vector2[] {
  const pitch = (teeth * module) / 2
  const points: Vector2[] = []
  const step = TAU / teeth
  // Radius and half the tooth's width there, as a share of the pitch: a close stand-in for an involute.
  const flank = [[pitch - 1.2 * module, 0.36], [pitch - 0.55 * module, 0.31], [pitch, 0.245], [pitch + 0.55 * module, 0.17], [pitch + 0.95 * module, 0.1]] as const
  for (let t = 0; t < teeth; t++) {
    const at = (radius: number, offset: number): void => {
      const a = (t + offset) * step
      points.push(new Vector2(-Math.sin(a) * radius, Math.cos(a) * radius))
    }
    for (const [r, h] of flank) at(r, -h)
    for (const [r, h] of [...flank].reverse()) at(r, h)
  }
  return points
}

/** A bevel gear around x, with its cone's tip towards +x at `apex`. */
export function bevelGear(teeth: number, module: number, width: number, cone: number, bore: number): BufferGeometry {
  const big = gearOutline(teeth, module)
  const pitch = (teeth * module) / 2
  const apex = pitch / Math.tan(cone)
  const rows = [0, 0.5, 1].map((t) => {
    const along = width * t * Math.cos(cone)
    const k = 1 - along / apex
    return big.map((p): P3 => [along, p.y * k, -p.x * k])
  })
  const back = big.map((_, i): P3 => {
    const a = Math.atan2(big[i].x, big[i].y)
    return [-width * 0.35, Math.cos(a) * pitch * 0.78, -Math.sin(a) * pitch * 0.78]
  })
  const inner = (x: number) => big.map((_, i): P3 => {
    const a = Math.atan2(big[i].x, big[i].y)
    return [x, Math.cos(a) * bore, -Math.sin(a) * bore]
  })
  return crease(skin([inner(-width * 0.35), back, ...rows, inner(width * Math.cos(cone) * 0.92), inner(-width * 0.35)], true), 0.45)
}

/** Copies placed evenly around x. */
export function around(geometry: BufferGeometry, count: number, offset = 0): BufferGeometry {
  return merge(...Array.from({ length: count }, (_, i) => geometry.clone().rotateX(offset + (i * TAU) / count)))
}

/** A hex-headed bolt along x. The head faces +x and sits at the origin. */
export function bolt(radius: number, length: number): BufferGeometry {
  return merge(
    crease(new CylinderGeometry(radius * 1.75, radius * 1.75, radius * 1.3, 6).rotateZ(Math.PI / 2).translate(radius * 0.65, 0, 0)),
    rod(radius * 2.1, radius * 0.3, 20).translate(0, 0, 0),
    rod(radius, length, 14).translate(-length / 2, 0, 0),
  )
}

/** A coil spring along x, starting at the origin. */
export function coil(radius: number, wire: number, length: number, turns: number): BufferGeometry {
  const points = Array.from({ length: turns * 12 + 1 }, (_, i): P3 => {
    const t = i / (turns * 12)
    return [t * length, Math.cos(t * turns * TAU) * radius, Math.sin(t * turns * TAU) * radius]
  })
  return tube(points, wire, { segments: turns * 24, radial: 8 })
}

/** The angle of gear 2 that meshes with gear 1 at angle `a1`. `line` points from 1 to 2, from +y towards +z. */
export function meshAngle(a1: number, teeth1: number, teeth2: number, line: number): number {
  return line + Math.PI - (Math.PI - teeth1 * (line - a1)) / teeth2
}

export const ball = (radius: number, segments = 20): BufferGeometry => new SphereGeometry(radius, segments, Math.ceil(segments * 0.6))

/** A ball bearing around x. */
export function bearing(inner: number, outer: number, width: number): BufferGeometry {
  const wall = (outer - inner) * 0.26
  const middle = (inner + outer) / 2
  const size = (outer - inner) * 0.29
  const count = Math.floor((TAU * middle) / (size * 2.5))
  return merge(ring(inner, inner + wall, width, 48), ring(outer - wall, outer, width, 48), around(ball(size, 12).translate(0, middle, 0), count))
}

/** The cross-sections of `body`, to place other things on its surface. */
export function section(stations: readonly Station[]): { at: (x: number, angle: number) => P3; top: (x: number, z: number) => number } {
  const order = [...stations].sort((a, b) => a[0] - b[0])
  const line = (i: number, fallback: number) => spline(order.map((s) => s[0]), order.map((s) => (s[i]) ?? fallback))
  const low = line(1, 0), high = line(2, 0), half = line(3, 0), mid = line(4, 0), boxy = line(5, 2.6), waist = line(6, 0.5)
  const centre = (x: number): number => low(x) + (high(x) - low(x)) * waist(x)
  return {
    at: (x, angle) => {
      const e = 2 / boxy(x), c = Math.cos(angle), s = Math.sin(angle), m = centre(x)
      return [x, m + (s > 0 ? high(x) - m : m - low(x)) * Math.sign(s) * Math.abs(s) ** e, mid(x) + half(x) * Math.sign(c) * Math.abs(c) ** e]
    },
    top: (x, z) => {
      const m = centre(x), across = Math.min(1, Math.abs((z - mid(x)) / half(x)))
      return m + (high(x) - m) * (1 - across ** boxy(x)) ** (1 / boxy(x))
    },
  }
}

/** Removes every triangle whose middle is inside. */
export function cut(geometry: BufferGeometry, inside: (x: number, y: number, z: number) => boolean): BufferGeometry {
  const flat = plainOf(geometry)
  const p = flat.getAttribute('position'), n = flat.getAttribute('normal')
  const position: number[] = [], normal: number[] = []
  for (let i = 0; i < p.count; i += 3) {
    const middle = (pick: (k: number) => number): number => (pick(i) + pick(i + 1) + pick(i + 2)) / 3
    if (inside(middle((k) => p.getX(k)), middle((k) => p.getY(k)), middle((k) => p.getZ(k)))) continue
    for (let k = i; k < i + 3; k++) {
      position.push(p.getX(k), p.getY(k), p.getZ(k))
      normal.push(n.getX(k), n.getY(k), n.getZ(k))
    }
  }
  const out = new BufferGeometry()
  out.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  out.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3))
  return out
}

export const steps = (from: number, to: number, count: number): number[] => Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count)
