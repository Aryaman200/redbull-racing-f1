import { Group, Shape } from 'three'
import {
  TAU, around, ball, bearing, bevelGear, body, bolt, box, coil, gear, hole, lathe, merge, meshAngle, outline, plate, ring, rod, skin, tube, type P3,
} from './kit.ts'
import { materials } from './materials.ts'
import { FINAL, GEARS } from './motion.ts'
import { Part } from './part.ts'

const MODULE = 0.0035
/** The two main shafts, one above the other. Every pair of gears has 48 teeth, so they are always 84 mm apart. */
const INPUT_Y = 0.14
const OUTPUT_Y = INPUT_Y + MODULE * 24
const DROP = { teeth: 24, module: 0.00333 }
export const AXLE = { x: -1.7, y: OUTPUT_Y + DROP.teeth * DROP.module }
const FIRST = -1.055
const PITCH = 0.066
/** The middle of each of the four groups: a gear in front, a gear behind and a dog ring between them. */
const groupX = (pair: number): number => FIRST - 0.022 - pair * PITCH
const gearX = (index: number): number => groupX(Math.floor(index / 2)) + (index % 2 === 0 ? 0.022 : -0.022)
const SLIDE = 0.0062
const BARREL = { y: 0.262, z: 0.098, radius: 0.022 }
const ordinal = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']

/** Where a dog ring is: 1 locks the gear in front of it, -1 the one behind, 0 neither. The shift drum's grooves have this shape too. */
function ringAt(pair: number, drum: number): number {
  const at = (gear: number): number => {
    const g = (gear - 1) % 8
    return Math.floor(g / 2) === pair ? (g % 2 === 0 ? 1 : -1) : 0
  }
  const low = Math.floor(drum), t = drum - low
  const eased = (k: number): number => k * k * (3 - 2 * k)
  return t < 0.5 ? at(low) * eased(1 - 2 * t) : at(low + 1) * eased(2 * t - 1)
}

export function buildGearbox(): Part {
  const m = materials()
  const box_ = new Part('gearbox', 'Gearbox', 'Eight speeds. All eight pairs of gears are always meshed and turning. Changing gear only decides which one is locked to the shaft.')

  const clutch = box_.sub('clutch', 'Clutch', 'Only used to pull away from a standstill. Small enough to fit in your hand, and worked by a paddle on the steering wheel.', [0.34, 0, 0], [-0.925, INPUT_Y, 0])
  clutch.animate = ({ crank }) => { clutch.spin.rotation.x = crank }
  const basket = clutch.sub('clutch-basket', 'Basket', 'Titanium cage bolted to the engine. Its slots carry the outer plates round.', [0.07, 0, 0])
  basket.mesh(merge(ring(0.014, 0.05, 0.005).translate(0.022, 0, 0), around(box(0.046, 0.004, 0.02, 0.001).translate(0, 0.048, 0), 8)), m.titanium)
  const plates = clutch.sub('clutch-plates', 'Carbon plates', 'Four carbon plates turn with the engine and three with the gearbox. Squeezed together, they lock.', [0, 0, 0])
  for (let i = 0; i < 7; i++) {
    const outer = i % 2 === 0
    plates.mesh(merge(ring(outer ? 0.022 : 0.016, outer ? 0.045 : 0.041, 0.0034).translate(0.014 - i * 0.0048, 0, 0),
      ...(outer ? [around(box(0.0034, 0.005, 0.014, 0.0005).translate(0.014 - i * 0.0048, 0.046, 0), 8, TAU / 16)] : [])), outer ? m.brakeDisc : m.steel)
  }
  const spring = clutch.sub('clutch-spring', 'Diaphragm spring', 'One springy disc squeezes the plates with about a tonne of force.', [-0.07, 0, 0])
  const fingers = new Shape()
  fingers.absarc(0, 0, 0.042, 0, TAU, false)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU
    hole(fingers, Math.cos(a) * 0.024, Math.sin(a) * 0.024, 0.0038)
  }
  hole(fingers, 0, 0, 0.013)
  spring.mesh(merge(plate(fingers, 0.002, 0.0004).translate(-0.024, 0, 0), ring(0.037, 0.043, 0.006).translate(-0.021, 0, 0)), m.darkSteel)

  // The input shaft, with all eight driving gears fixed to it.
  const input = box_.sub('input-shaft', 'Input shaft', 'Turns with the engine. Its eight gears are fixed to it, smallest first.', [0, -0.2, 0], [0, INPUT_Y, 0])
  input.animate = ({ crank }) => { input.spin.rotation.x = crank }
  input.mesh(merge(rod(0.0125, 0.43, 36).translate(-1.145, 0, 0), gear(18, 0.0014, 0.04).translate(-0.945, 0, 0)), m.steel)
  GEARS.forEach(([teeth], i) => {
    const wheel = input.sub(`in-${i + 1}`, `${ordinal[i]} gear, driving`, `${teeth} teeth, fixed to the input shaft.`, [(3.5 - i) * 0.045, 0, 0], [gearX(i), 0, 0])
    wheel.mesh(gear(teeth, MODULE, 0.013, { bore: 0.0122 }), m.gearSteel)
  })

  const output = box_.sub('output-shaft', 'Output shaft', 'Its eight gears spin freely on needle bearings. Only the one gripped by a dog ring turns the shaft.', [0, 0, 0], [0, OUTPUT_Y, 0])
  const shaft = output.sub('main-shaft', 'Shaft', 'Splines along its length let the dog rings slide but not slip round.', [0, 0, 0])
  shaft.animate = ({ mainShaft }) => { shaft.spin.rotation.x = mainShaft }
  shaft.mesh(merge(rod(0.0125, 0.4, 36).translate(-1.215, 0, 0), ...[0, 1, 2, 3].map((p) => gear(22, 0.0016, 0.022).translate(groupX(p), 0, 0))), m.steel)
  GEARS.forEach(([a, b], i) => {
    const wheel = output.sub(`out-${i + 1}`, `${ordinal[i]} gear, driven`, `${b} teeth, turned by ${a}. In this gear the engine turns ${(b / a).toFixed(2)} times for each turn of the shaft.`, [(3.5 - i) * 0.045, 0, 0], [gearX(i), 0, 0])
    wheel.mesh(gear(b, MODULE, 0.013, { bore: 0.0145, spokes: b > 24 ? 7 : 0, dogs: true }), m.gearGold)
    wheel.animate = ({ crank }) => { wheel.spin.rotation.x = meshAngle(crank, a, b, 0) }
  })
  const dogs = [0, 1, 2, 3].map((p) => {
    const dog = output.sub(`dog-${p + 1}`, `Dog ring ${p * 2 + 1}–${p * 2 + 2}`, `Slides forwards to lock ${ordinal[p * 2].toLowerCase()} gear and back to lock ${ordinal[p * 2 + 1].toLowerCase()}. Square teeth on both faces do the gripping.`,
      [(3 - p * 2) * 0.045, 0, 0], [groupX(p), 0, 0])
    dog.mesh(merge(ring(0.0172, 0.0285, 0.012, 48, 0.0006), ring(0.028, 0.033, 0.0035, 48, 0.0004).translate(-0.0042, 0, 0), ring(0.028, 0.033, 0.0035, 48, 0.0004).translate(0.0042, 0, 0),
      ...[-1, 1].map((end) => around(box(0.005, 0.007, 0.007, 0.0008).translate(end * 0.0075, 0.0225, 0), 6, TAU / 12))), m.red)
    dog.animate = (motion) => {
      dog.spin.rotation.x = motion.mainShaft
      dog.spin.position.x = ringAt(p, motion.drum) * SLIDE
    }
    return dog
  })
  if (dogs.length !== 4) throw new Error('Eight gears need four dog rings')

  const selector = box_.sub('selector', 'Shift mechanism', 'A grooved drum turns 45 degrees for each gear. The grooves push the forks, and the forks slide the dog rings. A shift takes a few thousandths of a second.', [0, 0.1, 0.26])
  const barrel = selector.sub('barrel', 'Shift drum', 'Four grooves, one for each fork. Only one fork can be in gear at a time, because the grooves never allow two.', [0, 0.04, 0.12], [0, BARREL.y, BARREL.z])
  barrel.mesh(drumSkin(), m.steel)
  barrel.mesh(merge(rod(0.008, 0.31, 24).translate(groupX(1.5), 0, 0), gear(26, 0.0014, 0.007, { bore: 0.007 }).translate(groupX(1.5) - 0.145, 0, 0)), m.darkSteel)
  barrel.animate = ({ drum }) => { barrel.spin.rotation.x = drum * (TAU / 8) }
  const forks = selector.sub('forks', 'Selector forks', 'Each one straddles a dog ring. A pin at the other end sits in its groove on the drum.', [0, 0, 0])
  for (let p = 0; p < 4; p++) {
    const fork = forks.sub(`fork-${p + 1}`, `Fork ${p * 2 + 1}–${p * 2 + 2}`, `Moves the dog ring between ${ordinal[p * 2].toLowerCase()} and ${ordinal[p * 2 + 1].toLowerCase()} gear.`, [(1.5 - p) * 0.06, 0, 0], [groupX(p), 0, 0])
    fork.mesh(forkShape(), m.aluminium)
    fork.mesh(merge(ring(0.0062, 0.0115, 0.02, 28).translate(0, OUTPUT_Y + 0.05, 0.047), rod(0.0026, 0.012, 14).rotateY(Math.PI / 2).translate(0, BARREL.y, BARREL.z - 0.026)), m.brass)
    fork.animate = ({ drum }) => { fork.spin.position.x = ringAt(p, drum) * SLIDE }
  }
  const rail = selector.sub('rail', 'Fork rail', 'A polished bar that keeps all four forks square as they slide.', [0, 0.1, 0], [groupX(1.5), OUTPUT_Y + 0.05, 0.047])
  rail.mesh(rod(0.006, 0.32, 24), m.steel)
  const actuator = selector.sub('actuator', 'Shift actuator', 'Hydraulic pressure turns the drum the moment the driver pulls a paddle.', [-0.1, 0, 0.04], [groupX(1.5) - 0.18, BARREL.y, BARREL.z])
  actuator.mesh(merge(rod(0.021, 0.045, 32), box(0.03, 0.05, 0.022, 0.004).translate(0.002, 0.014, 0.004)), m.castDark)
  actuator.mesh(merge(...[-0.008, 0.01].map((x) => rod(0.005, 0.014, 6).rotateZ(Math.PI / 2).translate(x, 0.044, 0.004))), m.blue)

  const drop = box_.sub('drop-gears', 'Drop gears', 'The engine sits lower than the axle. This pair lifts the drive up to the right height.', [-0.1, 0.02, -0.22])
  const dropLow = drop.sub('drop-low', 'Lower drop gear', 'Fixed to the end of the output shaft.', [0, -0.03, 0], [-1.39, OUTPUT_Y, 0])
  dropLow.mesh(gear(DROP.teeth, DROP.module, 0.018, { bore: 0.0122, spokes: 6 }), m.gearSteel)
  dropLow.animate = ({ mainShaft }) => { dropLow.spin.rotation.x = mainShaft }
  const dropHigh = drop.sub('drop-high', 'Upper drop gear', 'Fixed to the pinion shaft.', [0, 0.05, 0], [-1.39, AXLE.y, 0])
  dropHigh.mesh(gear(DROP.teeth, DROP.module, 0.018, { bore: 0.0122, spokes: 6 }), m.gearGold)
  dropHigh.animate = ({ mainShaft }) => { dropHigh.spin.rotation.x = meshAngle(mainShaft, DROP.teeth, DROP.teeth, 0) }

  box_.add(buildFinalDrive(), [-0.3, 0.05, 0])

  const bearings = box_.sub('bearings', 'Shaft bearings', 'Ball bearings carry both shafts at each end, where the gears try to push them apart.', [0, 0.02, -0.16])
  bearings.mesh(merge(...[-1.012, -1.345].flatMap((x) => [INPUT_Y, OUTPUT_Y].map((y) => bearing(0.0126, 0.03, 0.011).translate(x, y, 0))),
    ...[-1.42, -1.575].map((x) => bearing(0.0126, 0.031, 0.012).translate(x, AXLE.y, 0))), m.steel)

  const hydraulics = box_.sub('hydraulics', 'Hydraulics', 'One pump powers the gear shift, clutch, differential and steering at around 200 times atmospheric pressure.', [0, 0.06, -0.36])
  hydraulics.mesh(merge(rod(0.024, 0.11, 36, 0.01).translate(-1.12, 0.29, -0.1), rod(0.012, 0.02, 24).translate(-1.055, 0.29, -0.1)), m.titanium)
  hydraulics.mesh(box(0.1, 0.05, 0.032, 0.004).translate(-1.26, 0.3, -0.1), m.aluminium)
  hydraulics.mesh(merge(...[0, 1, 2, 3].map((i) => rod(0.008, 0.026, 20).rotateZ(Math.PI / 2).translate(-1.225 - i * 0.023, 0.336, -0.1))), m.blue)
  hydraulics.mesh(merge(...[0, 1, 2].map((i) => tube([[-1.05, 0.29 + i * 0.006, -0.1], [-1.03, 0.33 + i * 0.008, -0.095], [-1.1, 0.345 + i * 0.006, -0.09], [-1.2 - i * 0.02, 0.335, -0.085], [-1.22 - i * 0.02, 0.31, -0.085]], 0.0032, { radial: 8 }))), m.steel)

  const casing = box_.sub('gearbox-casing', 'Gearbox casing', 'Carbon fibre around titanium bearing seats. The rear suspension bolts straight on to it, so it is part of the car’s skeleton.', [0, 0.44, 0])
  casing.mesh(body([[-0.895, 0.055, 0.31, 0.155, 0, 5], [-1.0, 0.065, 0.34, 0.14, 0, 5], [-1.2, 0.075, 0.36, 0.128, 0, 5], [-1.45, 0.1, 0.385, 0.12, 0, 4.5], [-1.62, 0.16, 0.4, 0.118, 0, 4], [-1.8, 0.2, 0.395, 0.1, 0, 4]], { steps: 50, around: 72 }), m.carbon, true)
  casing.mesh(merge(
    ...[-1, 1].flatMap((side) => [[-1.28, 0.36, 0.122], [-1.74, 0.375, 0.1], [-1.25, 0.1, 0.125], [-1.74, 0.21, 0.104]].map(([x, y, z]) => merge(box(0.05, 0.036, 0.012, 0.004), ring(0.005, 0.0105, 0.016, 20).rotateY(Math.PI / 2).translate(0, 0, 0.008)).rotateY(side < 0 ? Math.PI : 0).translate(x, y, side * z))),
    ...[-1, 1].map((side) => ring(0.04, 0.062, 0.02).rotateY(Math.PI / 2).translate(AXLE.x, AXLE.y, side * 0.112)),
    ...Array.from({ length: 12 }, (_, i) => bolt(0.0035, 0.012).translate(-0.892, 0.18 + Math.sin((i / 12) * TAU) * 0.128, Math.cos((i / 12) * TAU) * 0.145)).slice(1, 6),
  ), m.titanium, true)
  return box_
}

/** The drum with its grooves cut in. */
function drumSkin() {
  const { radius } = BARREL
  const from = groupX(0) + 0.034, to = groupX(3) - 0.034
  // The forks' pins reach in from the car's middle, at 270 degrees round from the top.
  const pin = -Math.PI / 2
  const rows: P3[][] = []
  const count = 150, round = 96
  const tracks = Array.from({ length: round }, (_, i) => {
    const turned = ((pin - (i / round) * TAU) / TAU) * 8
    const drum = (((turned - 1) % 8) + 8) % 8 + 1
    return [0, 1, 2, 3].map((p) => groupX(p) + ringAt(p, drum) * SLIDE)
  })
  for (let r = 0; r <= count; r++) {
    const x = from + ((to - from) * r) / count
    rows.push(tracks.map((track, i): P3 => {
      const away = Math.min(...track.map((t) => Math.abs(t - x)))
      const k = Math.min(1, Math.max(0, (0.0046 - away) / 0.0014))
      const a = (i / round) * TAU
      const deep = radius - 0.0042 * k
      return [x, Math.cos(a) * deep, Math.sin(a) * deep]
    }))
  }
  return skin(rows, true, true)
}

function forkShape() {
  const shape = new Shape()
  shape.absarc(0, OUTPUT_Y, 0.0385, -2.0, 1.85, false)
  shape.absarc(0, OUTPUT_Y, 0.0302, 1.85, -2.0, true)
  const arm = outline([[0.028, OUTPUT_Y + 0.018], [0.034, OUTPUT_Y + 0.058], [0.056, OUTPUT_Y + 0.062], [BARREL.z - 0.027, BARREL.y + 0.007], [BARREL.z - 0.027, BARREL.y - 0.007], [0.036, OUTPUT_Y - 0.004]])
  return merge(plate(shape, 0.0042, 0.0005, 28), plate(arm, 0.007, 0.001))
}

function buildFinalDrive(): Part {
  const m = materials()
  const final = new Part('final-drive', 'Final drive', 'Turns the drive through 90 degrees, slows it down one last time and shares it between the two rear wheels.')
  const cone = Math.atan(FINAL[0] / FINAL[1])
  const module = 0.0042
  const pinionR = (FINAL[0] * module) / 2, crownR = (FINAL[1] * module) / 2
  const pinion = final.sub('pinion', 'Pinion', `${FINAL[0]} teeth on a cone. It meets the crown wheel at a right angle.`, [0.12, 0, 0], [AXLE.x, AXLE.y, 0])
  pinion.animate = ({ mainShaft }) => { pinion.spin.rotation.x = -mainShaft }
  pinion.mesh(merge(bevelGear(FINAL[0], module, 0.026, cone, 0.004).rotateY(Math.PI).translate(crownR, 0, 0), rod(0.0125, 0.23, 32).translate(crownR + 0.118, 0, 0)), m.gearSteel)

  const diff = final.sub('differential', 'Differential', 'In a corner the outer wheel has further to go. Small gears inside roll round to let it turn faster. Try steering to see them move.', [0, 0, 0], [AXLE.x, AXLE.y, 0])
  const crown = diff.sub('crown-wheel', 'Crown wheel', `${FINAL[1]} teeth, so it turns once for every ${(FINAL[1] / FINAL[0]).toFixed(2)} turns of the pinion.`, [0, 0, 0.1])
  crown.mesh(bevelGear(FINAL[1], module, 0.026, Math.PI / 2 - cone, 0.04).rotateX(Math.PI / FINAL[1]).rotateY(Math.PI / 2).translate(0, 0, pinionR), m.gearGold)
  crown.mesh(around(bolt(0.0035, 0.018).translate(0.004, 0.049, 0), 10).rotateY(-Math.PI / 2).translate(0, 0, pinionR + 0.008), m.steel)
  crown.animate = ({ roll }) => { crown.spin.rotation.z = -roll }
  const carrier = diff.sub('carrier', 'Carrier', 'The cage that turns with the crown wheel and carries the small gears around with it.', [0, 0, 0.2])
  carrier.mesh(merge(
    lathe([[-0.042, 0.018], [-0.042, 0.026], [-0.034, 0.03], [-0.03, 0.043], [0.03, 0.043], [0.034, 0.03], [0.042, 0.026], [0.042, 0.018], [0.03, 0.018], [0.027, 0.036], [-0.027, 0.036], [-0.03, 0.018], [-0.042, 0.018]], 56).rotateY(Math.PI / 2),
    ...[0, 1].map((i) => ring(0.006, 0.013, 0.012).rotateZ(Math.PI / 2).translate(0, 0.042 * (i === 0 ? 1 : -1), 0))), m.titanium, true)
  carrier.animate = ({ roll }) => { carrier.spin.rotation.z = -roll }
  const spiderCone = Math.atan(10 / 16)
  const spiders = diff.sub('spiders', 'Spider gears', 'They sit still on their pin in a straight line and only start to roll in a corner.', [0, 0.12, 0])
  spiders.mesh(rod(0.0048, 0.09, 20).rotateZ(Math.PI / 2), m.steel)
  const small = [1, -1].map((end) => {
    const spot = new Group()
    spiders.spin.add(spot)
    spiders.mesh(bevelGear(10, 0.003, 0.012, spiderCone, 0.005).translate(-0.024, 0, 0).rotateZ(end * Math.PI / 2).rotateY(Math.PI / 10), m.red, false, spot)
    return { spot, end }
  })
  spiders.animate = ({ roll, wheels }) => {
    spiders.spin.rotation.z = -roll
    for (const { spot, end } of small) spot.rotation.y = end * ((wheels.right - wheels.left) / 2) * 1.6
  }
  for (const side of [-1, 1]) {
    const left = side < 0
    const half = diff.sub(left ? 'side-gear-l' : 'side-gear-r', left ? 'Left side gear' : 'Right side gear', `Drives the ${left ? 'left' : 'right'} rear wheel through its driveshaft.`, [0, 0, side * (left ? 0.12 : 0.28)])
    half.mesh(merge(bevelGear(16, 0.003, 0.012, Math.PI / 2 - spiderCone, 0.006).rotateY(side * Math.PI / 2).translate(0, 0, side * 0.015), rod(0.0135, 0.075, 28).rotateY(Math.PI / 2).translate(0, 0, side * 0.058),
      ring(0.012, 0.034, 0.024).rotateY(Math.PI / 2).translate(0, 0, side * 0.104), around(box(0.024, 0.008, 0.012, 0.002).translate(0, 0.034, 0), 3).rotateY(Math.PI / 2).translate(0, 0, side * 0.104)), m.steel)
    half.animate = ({ wheels }) => { half.spin.rotation.z = -(left ? wheels.left : wheels.right) }
  }
  const lock = diff.sub('diff-lock', 'Locking clutch', 'Computer-controlled plates that decide how much the two wheels are allowed to differ. The driver adjusts it several times a lap.', [0, 0, -0.22])
  lock.mesh(merge(...[0, 1, 2, 3, 4].map((i) => ring(0.019, 0.035, 0.0022).translate(i * 0.0034, 0, 0))).rotateY(Math.PI / 2).translate(0, 0, -0.046), m.copper)
  lock.mesh(coil(0.027, 0.0018, 0.014, 3).rotateY(Math.PI / 2).translate(0, 0, -0.063), m.steel)
  lock.mesh(around(ball(0.004, 12).translate(0, 0.03, 0), 6).rotateY(Math.PI / 2).translate(0, 0, -0.08), m.steel)
  lock.animate = ({ roll }) => { lock.spin.rotation.z = -roll }
  return final
}
