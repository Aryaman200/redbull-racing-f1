import { Group, Matrix4, Shape, Vector3, type BufferGeometry, type Material, type Mesh } from 'three'
import { STEER, rackPush } from './chassis.ts'
import { AXLE } from './gearbox.ts'
import { around, ball, bearing, box, coil, hole, lathe, merge, outline, plate, ring, rod, v, type P3 } from './kit.ts'
import { materials } from './materials.ts'
import { real } from './model.ts'
import type { Motion } from './motion.ts'
import { Part } from './part.ts'

type Point = (motion: Motion) => Vector3
const fixed = (x: number, y: number, z: number): Point => {
  const p = v(x, y, z)
  return () => p
}

const X = new Vector3(), Y = new Vector3(), Z = new Vector3(), turn = new Matrix4()
/** Stretches a 1 m long shape between two points that may move. Its flat side faces the wind. */
function link(part: Part, geometry: BufferGeometry, material: Material, a: Point, b: Point, spin?: (motion: Motion) => number): Mesh {
  const frame = new Group()
  part.spin.add(frame)
  const mesh = part.mesh(geometry, material, false, frame)
  const before = part.animate
  part.animate = (motion) => {
    before?.(motion)
    const from = a(motion), to = b(motion)
    X.subVectors(to, from)
    const length = X.length()
    X.divideScalar(length)
    Z.set(1, 0, 0).addScaledVector(X, -X.x)
    if (Z.lengthSq() < 0.01) Z.set(0, 0, 1).addScaledVector(X, -X.z)
    Z.normalize()
    Y.crossVectors(Z, X)
    frame.quaternion.setFromRotationMatrix(turn.makeBasis(X, Y, Z))
    frame.position.copy(from)
    frame.scale.set(length, 1, 1)
    if (spin !== undefined) mesh.rotation.x = spin(motion)
  }
  return mesh
}

interface Setup {
  front: boolean
  side: -1 | 1
  id: string
  hub: P3
  /** Half the tyre's width, and its outer radius. */
  half: number
  radius: number
  disc: number
  /** Shapes are made around x with +x facing out, then turned on to the axle. */
  toAxle: (geometry: BufferGeometry) => BufferGeometry
  turning: (part: Part) => void
}

export function buildCorner(front: boolean, side: -1 | 1): Part {
  const id = `${front ? 'f' : 'r'}${side < 0 ? 'l' : 'r'}`
  const index = (front ? 0 : 2) + (side < 0 ? 0 : 1)
  const hub: P3 = front ? [1.7, 0.355, side * 0.775] : [-1.7, 0.355, side * 0.735]
  const corner = new Part(`corner-${id}`, `${front ? 'Front' : 'Rear'} ${side < 0 ? 'left' : 'right'} corner`,
    front ? 'Wheel, brake, hub and suspension. It steers, stops and soaks up bumps all at once.' : 'Wheel, brake, hub and suspension, plus the driveshaft that brings the power here.')
  const steer = (motion: Motion): number => (front ? motion.steerNow * STEER.angle : 0)
  const angle = (motion: Motion): number => -(side < 0 ? motion.wheels.left : motion.wheels.right)
  const setup: Setup = {
    front, side, id, hub, ...(front ? { half: 0.14, radius: 0.3525, disc: 0.164 } : { half: 0.1875, radius: 0.355, disc: 0.142 }),
    toAxle: (geometry) => geometry.rotateY((-side * Math.PI) / 2),
    turning: (part) => { part.animate = (motion) => { part.spin.rotation.z = angle(motion) } },
  }
  /** A point on the upright, which moves with bumps and steering. */
  const onHub = (x: number, y: number, inboard: number): Point => {
    const p = new Vector3()
    return (motion) => {
      const s = steer(motion), z = -side * inboard
      return p.set(hub[0] + Math.cos(s) * x + Math.sin(s) * z, hub[1] + motion.bump(index) + y, hub[2] - Math.sin(s) * x + Math.cos(s) * z)
    }
  }
  const riding = (name: string, title: string, about: string, out: P3): Part => {
    const part = corner.sub(`${name}-${id}`, title, about, out, hub)
    part.animate = (motion) => {
      part.spin.position.y = motion.bump(index)
      part.spin.rotation.y = steer(motion)
    }
    return part
  }

  buildWheel(riding('wheel', 'Wheel', 'Changed in about two seconds at a pit stop, by a team of around twenty people.', [0, 0, side * 0.74]), setup)
  buildBrakes(riding('brakes', 'Brakes', 'From 300 km/h to a standstill in about four seconds. The discs glow at up to 1,000 °C.', [0, 0, side * 0.32]), setup)
  buildUpright(riding('upright', 'Upright and hub', 'Everything at this corner hangs on this one piece of machined aluminium.', [0, 0, side * 0.08]), setup)
  buildSuspension(corner.sub(`suspension-${id}`, 'Suspension', 'Slim carbon arms hold the wheel. The spring and damper hide inside the car, out of the wind.', [0, 0, -side * 0.12]), setup, index)
  if (!front) buildDriveshaft(corner, setup, fixed(AXLE.x, AXLE.y, side * 0.104), onHub(0, 0, 0.075), angle)
  return corner
}

function buildDriveshaft(corner: Part, { side, id }: Setup, a: Point, b: Point, angle: (motion: Motion) => number): void {
  const m = materials()
  const shaft = corner.sub(`driveshaft-${id}`, 'Driveshaft', 'Brings the engine’s power to the wheel. The joints at its ends let the wheel move up and down.', [0, -0.16, 0])
  link(shaft, merge(rod(0.0125, 1, 28, 0.0005).translate(0.5, 0, 0), around(box(0.9, 0.0022, 0.004, 0.0008).translate(0.5, 0.0125, 0), 6)), m.titanium, a, b, (motion) => side * angle(motion))
  for (const [end, way] of [[a, -1], [b, 1]] as const) {
    const joint = new Group()
    shaft.spin.add(joint)
    shaft.mesh(merge(around(merge(rod(0.0055, 0.03, 16).rotateZ(Math.PI / 2).translate(0, 0.016, 0), ball(0.0095).translate(0, 0.028, 0)), 3), ball(0.017)).rotateY(Math.PI / 2), m.steel, false, joint)
    shaft.mesh(lathe([[-0.03, 0.0135], [-0.022, 0.024], [0, 0.034], [0.014, 0.036], [0.014, 0.039], [-0.002, 0.037], [-0.024, 0.027], [-0.032, 0.0155], [-0.03, 0.0135]], 40).rotateY((way * side * -Math.PI) / 2), m.rubber, true, joint)
    const before = shaft.animate
    shaft.animate = (motion) => {
      before?.(motion)
      joint.position.copy(end(motion))
      joint.rotation.z = angle(motion)
    }
  }
}

function buildWheel(wheel: Part, { front, side, hub, id, turning }: Setup): void {
  const piece = (name: string, title: string, about: string, out: number): void => {
    const part = wheel.sub(`${name}-${id}`, title, about, [0, 0, side * out])
    real(part, `${name}-${id}`, { home: hub, casing: true })
    turning(part)
  }
  piece('tyre', 'Tyre', 'Smooth rubber that turns sticky near 100 °C. The colour on the side tells everyone which rubber mix it is.', 0)
  piece('rim', 'Rim', 'Forged magnesium, 18 inches across.', 0.3)
  piece('cover', 'Wheel cover', 'Smooths the air as it leaves the wheel.', 0.46)
  // On the rear wheels the nut is part of the cover.
  if (front) piece('nut', 'Wheel nut', 'A single nut holds the wheel on. Left and right tighten in opposite directions.', 0.6)
}

function buildBrakes(brakes: Part, { side, disc: size, hub, id, toAxle, turning }: Setup): void {
  const m = materials()
  const out = (z: number, y = 0, x = 0): P3 => [x, y, side * z]
  const AT = 0.012
  const inner = size - 0.062
  const disc = brakes.sub(`disc-${id}`, 'Disc', 'Carbon, with over a thousand tiny holes through its edge so air can cool it from inside.', out(0))
  const glowing = m.brakeDisc.clone()
  glowing.emissive.set('#ffffff')
  // Dull red at first, then orange, and hottest where the pads rub. `emissive` carries the heat.
  glowing.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vOut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOut = length(position.xy);')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOut;')
      .replace('#include <emissivemap_fragment>', `float rub = smoothstep(${inner.toFixed(4)}, ${(inner + 0.03).toFixed(4)}, vOut) * (1.0 - 0.45 * smoothstep(${(size - 0.022).toFixed(4)}, ${size.toFixed(4)}, vOut));
        float hot = totalEmissiveRadiance.r * (0.4 + 0.75 * rub);
        totalEmissiveRadiance = vec3(2.4 * hot, 0.5 * hot * hot, 0.03 * hot * hot * hot);`)
  }
  disc.mesh(toAxle(merge(ring(inner, size, 0.0095, 96, 0.001).translate(AT + 0.0108, 0, 0), ring(inner, size, 0.0095, 96, 0.001).translate(AT - 0.0108, 0, 0),
    around(box(0.012, 0.052, 0.0032, 0.0008).translate(AT, (size + inner) / 2, 0), 60))), glowing)
  turning(disc)
  const spin = disc.animate
  disc.animate = (motion) => {
    spin?.(motion)
    glowing.emissiveIntensity = motion.heat * (0.95 + 0.08 * Math.sin(motion.time * 9))
  }
  const bell = brakes.sub(`bell-${id}`, 'Disc bell', 'Titanium link between the hot disc and the cooler hub.', out(0.11))
  bell.mesh(toAxle(merge(lathe([[-0.012, inner - 0.004], [AT + 0.01, inner - 0.004], [AT + 0.012, 0.062], [AT + 0.018, 0.04], [AT + 0.012, 0.04], [AT + 0.006, 0.058], [AT + 0.004, inner - 0.01], [-0.012, inner - 0.01], [-0.012, inner - 0.004]], 64),
    around(rod(0.004, 0.03, 14).translate(AT, inner + 0.001, 0), 12))), m.titanium)
  turning(bell)

  // The caliper sits behind the axle.
  const middle = side > 0 ? 0 : Math.PI
  const arc = (from: number, to: number, at: number, spread: number, width: number, x: number, bevel = 0.0015): BufferGeometry => {
    const shape = new Shape()
    shape.absarc(0, 0, to, middle + at - spread, middle + at + spread, false)
    shape.absarc(0, 0, from, middle + at + spread, middle + at - spread, true)
    return plate(shape, width, bevel, 30).translate(x, 0, 0)
  }
  const caliper = brakes.sub(`caliper-${id}`, 'Caliper', 'Cut from one block of aluminium alloy. It clamps the disc from both sides.', out(0, 0, -0.17))
  caliper.mesh(toAxle(merge(...[1, -1].map((end) => arc(inner + 0.002, size + 0.018, 0, 0.62, 0.02, AT + end * 0.048, 0.004)), ...[-0.5, 0, 0.5].map((a) => arc(size + 0.006, size + 0.02, a, 0.12, 0.1, AT, 0.002)))), m.yellow, true)
  const places = (geometry: BufferGeometry, x: number): BufferGeometry => merge(...[-0.4, 0, 0.4].map((a) => geometry.clone().translate(x, Math.sin(middle + a) * (size - 0.03), Math.cos(middle + a) * (size - 0.03))))
  for (const end of [1, -1]) {
    const pads = brakes.sub(`pad-${end > 0 ? 'outer' : 'inner'}-${id}`, `${end > 0 ? 'Outer' : 'Inner'} pad and pistons`, 'Three pistons press a carbon pad against the disc. The friction turns speed into heat.', out(end * 0.085, 0, -0.1))
    pads.mesh(toAxle(arc(inner + 0.005, size - 0.002, 0, 0.52, 0.011, AT + end * 0.0245)), m.pad)
    pads.mesh(toAxle(places(ring(0.007, 0.0145, 0.022, 30), AT + end * 0.041)), m.titanium)
    pads.animate = ({ brakeNow }) => { pads.spin.position.z = -side * end * 0.0032 * brakeNow }
  }
  const duct = brakes.sub(`duct-${id}`, 'Brake duct', 'Scoops cold air on to the disc and keeps its heat away from the tyre.', out(-0.14, 0.02))
  real(duct, `duct-${id}`, { casing: true, home: hub })
}

function buildUpright(upright: Part, { side, front, id, toAxle, turning }: Setup): void {
  const m = materials()
  const out = (z: number): P3 => [0, 0, side * z]
  const main = upright.sub(`upright-body-${id}`, 'Upright', 'Holds the bearings, the brake caliper and the ends of all the suspension arms.', out(0))
  const back = front ? -0.125 : -0.115
  const shape = hole(outline([[0.014, 0.182], [0.028, 0.168], [0.07, 0.03], [0.07, -0.03], [0.03, -0.155], [0.012, -0.168], [-0.012, -0.168], [-0.03, -0.155], [-0.068, -0.045], [back, -0.014], [back, 0.014], [-0.068, 0.045], [-0.028, 0.168], [-0.014, 0.182]]), 0, 0, 0.044)
  for (const y of [0.1, -0.095]) hole(shape, 0, y, 0.021)
  main.mesh(merge(plate(shape, 0.03, 0.004, 24).rotateY(Math.PI / 2).translate(0, 0, -side * 0.078), toAxle(ring(0.044, 0.057, 0.056).translate(-0.062, 0, 0))), m.aluminium)
  const hub = upright.sub(`hub-${id}`, 'Hub', 'Turns with the wheel. Pegs on its face carry the drive and the braking force.', out(0.13))
  hub.mesh(toAxle(merge(lathe([[-0.098, 0.014], [-0.098, 0.03], [-0.03, 0.03], [-0.026, 0.056], [0.0, 0.056], [0.004, 0.034], [0.08, 0.033], [0.085, 0.024], [0.11, 0.0225], [0.11, 0.014], [-0.098, 0.014]], 56), around(rod(0.0055, 0.05, 16).translate(0.02, 0.046, 0), 6))), m.titanium)
  turning(hub)
  const bearings = upright.sub(`bearings-${id}`, 'Wheel bearings', 'A pair of ceramic ball bearings lets the wheel turn with almost no drag.', out(-0.1))
  bearings.mesh(toAxle(merge(bearing(0.0302, 0.0438, 0.013).translate(-0.045, 0, 0), bearing(0.0302, 0.0438, 0.013).translate(-0.08, 0, 0))), m.steel)
  const sensor = upright.sub(`sensor-${id}`, 'Speed sensor', 'Counts teeth as they pass, to measure how fast this wheel is turning.', [0, 0.1, -side * 0.06])
  sensor.mesh(merge(rod(0.006, 0.04, 18).rotateZ(Math.PI / 2).translate(0.03, 0.066, -side * 0.095), box(0.014, 0.012, 0.014, 0.003).translate(0.03, 0.088, -side * 0.095)), m.black)
}

function buildSuspension(suspension: Part, { front, side: s, id }: Setup, index: number): void {
  const m = materials()
  /**
   * An arm from the model. Its inner end stays with the car and its outer end goes with the wheel.
   * Over a few millimetres that is the same as sliding each slice of it up by its share.
   */
  const arm = (name: string, title: string, about: string, out: P3, inner: number, outer: number, push?: (motion: Motion) => number): void => {
    const part = suspension.sub(name === 'upper' || name === 'lower' ? `${name}-arm-${id}` : `${name}-${id}`, title, about, out)
    const meshes = real(part, `${name}-${id}`)
    for (const mesh of meshes) mesh.matrixAutoUpdate = false
    part.animate = (motion) => {
      const k = motion.bump(index) / (s * (outer - inner))
      for (const mesh of meshes) {
        mesh.matrix.set(1, 0, 0, 0, 0, 1, k, -k * s * inner, 0, 0, 1, push?.(motion) ?? 0, 0, 0, 0, 1)
        mesh.matrixWorldNeedsUpdate = true
      }
    }
  }
  arm('upper', 'Upper wishbone', 'Two arms that meet at the wheel in a V, so the wheel can go up and down but not forwards or back.', [0, 0.16, 0], front ? 0.12 : 0.09, front ? 0.58 : 0.52)
  arm('lower', 'Lower wishbone', 'Takes the larger share of the load. In a corner it carries more than a tonne.', [0, -0.12, 0], front ? 0.14 : 0.2, front ? 0.57 : 0.49)
  arm('track', front ? 'Track rod' : 'Toe link', front ? 'Pushes and pulls the front of the upright to steer the wheel.' : 'Stops the rear wheel from steering itself. Its length is set to a fraction of a millimetre.', [front ? 0.15 : -0.15, 0, 0], front ? 0.03 : 0.08, 0.57, front ? (motion) => rackPush(motion.steerNow) : undefined)
  arm('pushrod', 'Pushrod', 'When the wheel hits a bump, this rod carries the push up into the car.', [0, 0.04, s * 0.1], front ? 0.146 : 0.07, front ? 0.55 : 0.48)

  // A rocker turns the push into movement of the spring and damper.
  const REACH = 0.06, KNEE = 0.05
  const pivot: P3 = front ? [1.65, 0.612, s * 0.078] : [-1.36, 0.555, s * 0.078]
  const swing = (motion: Motion): number => (motion.bump(index) * 0.82) / REACH
  const knee = new Vector3()
  const kneeAt: Point = (motion) => {
    const a = swing(motion)
    return front ? knee.set(pivot[0], pivot[1] - Math.sin(a) * KNEE, pivot[2] - s * Math.cos(a) * KNEE) : knee.set(pivot[0] - Math.sin(a) * KNEE, pivot[1] + Math.cos(a) * KNEE, pivot[2])
  }
  const inboard = suspension.sub(`inboard-${id}`, 'Rocker, spring and damper', 'The parts that actually soak up the bump. At speed the car hardly moves: a few millimetres at most.', [0, front ? 0.24 : 0.14, front ? -s * 0.02 : s * 0.06])
  const rocker = inboard.sub(`rocker-${id}`, 'Rocker', 'A lever on a pivot that turns an upward push into a push on the damper.', [0, 0.05, 0], pivot)
  const corners: [number, number][] = front
    ? [[REACH + 0.008, 0.008], [REACH + 0.008, -0.008], [0, -0.017], [-KNEE - 0.008, -0.008], [-KNEE - 0.008, 0.008], [0, 0.017]]
    : [[REACH + 0.008, 0.007], [REACH + 0.008, -0.007], [0, -0.016], [-0.015, 0], [-0.009, KNEE + 0.008], [0.009, KNEE + 0.008], [0.016, 0.018]]
  const lever = merge(plate(hole(outline(front ? corners.map(([a, b]): [number, number] => [a * s, b]) : corners), 0, 0, 0.0075), 0.014, 0.002), ring(0.0075, 0.013, 0.026))
  rocker.mesh(front ? lever : lever.rotateY(Math.PI / 2), m.titanium)
  rocker.animate = (motion) => {
    if (front) rocker.spin.rotation.x = -s * swing(motion)
    else rocker.spin.rotation.z = swing(motion)
  }
  const bar = inboard.sub(`torsion-${id}`, 'Torsion bar', 'The main spring. Instead of squashing a coil, the car twists this steel bar.', front ? [-0.12, 0, 0] : [0, 0, -s * 0.06], pivot)
  const length = front ? 0.2 : 0.1, way = front ? -1 : 1
  bar.mesh(merge(rod(0.0062, length, 24).translate((way * length) / 2, 0, 0), rod(0.0085, 0.018, 8).translate(way * length, 0, 0)).rotateY(front ? 0 : (s * Math.PI) / 2), m.blue)

  const damper = inboard.sub(`damper-${id}`, 'Damper', 'Oil forced through tiny holes calms the car, so it does not keep bouncing. The light red coil only helps the torsion bar.', [0, -0.04, front ? 0 : s * 0.07])
  const foot = front ? v(pivot[0], 0.43, s * 0.045) : v(-1.555, 0.605, pivot[2])
  const frame = new Group(), slider = new Group()
  frame.position.copy(foot)
  damper.spin.add(frame)
  frame.add(slider)
  damper.mesh(merge(rod(0.0145, 0.1, 32, 0.002).translate(0.058, 0, 0), ring(0.015, 0.0225, 0.005).translate(0.04, 0, 0), ring(0.004, 0.009, 0.012).rotateY(Math.PI / 2), rod(0.0065, 0.02, 16)), m.yellow, false, frame)
  damper.mesh(merge(rod(0.005, 0.09, 20).translate(-0.045, 0, 0), ring(0.005, 0.0215, 0.005).translate(-0.022, 0, 0), ring(0.004, 0.009, 0.012).rotateY(Math.PI / 2)), m.steel, false, slider)
  const rest = (front ? 0.18 : 0.195) - 0.0675
  const spring = damper.mesh(coil(0.0185, 0.0023, rest, 8), m.red, false, frame)
  spring.position.x = 0.0425
  const dir = new Vector3(), ahead = new Vector3(1, 0, 0)
  damper.animate = (motion) => {
    dir.subVectors(kneeAt(motion), foot)
    const now = dir.length()
    frame.quaternion.setFromUnitVectors(ahead, dir.divideScalar(now))
    slider.position.x = now
    spring.scale.x = (now - 0.0675) / rest
  }
}
