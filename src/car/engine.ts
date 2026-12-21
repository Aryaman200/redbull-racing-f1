import { AdditiveBlending, Color, Group, MeshBasicMaterial, Shape } from 'three'
import { TAU, around, bolt, box, crease, gear, hole, lathe, merge, meshAngle, outline, plate, ring, rod, roundRect, tube, type P3 } from './kit.ts'
import { materials } from './materials.ts'
import { FIRES_AT, type Motion } from './motion.ts'
import { Part } from './part.ts'

/** Bore 80 mm, stroke 53 mm, six cylinders: 1.6 litres. The middle of the crankshaft is the origin. */
const CRANK = 0.0265
const ROD = 0.102
const DECK = 0.16
const SPACING = 0.102
const BANK = Math.PI / 4
const THROWS = [0, -240, -480].map((degrees) => (degrees / 360) * TAU)
/** How far ahead the left bank sits, so two rods can share a crankpin. */
const STAGGER = 0.011
const CAM_HEIGHT = 0.275
const CAM_APART = 0.0375
const LIFT = 0.0105

const rad = (degrees: number): number => (degrees / 180) * Math.PI
const cylinderX = (index: number): number => SPACING * (1 - (index % 3)) + (index < 3 ? STAGGER : -STAGGER)
const bankOf = (index: number): number => (index < 3 ? -1 : 1)

/** A part that lives in one bank: its own y points up along the bores. */
function tilt(part: Part, side: number): Part {
  part.group.rotation.x = side * BANK
  return part
}
/** A distance up along the bores of a bank, as seen from the crankshaft. */
const along = (side: number, distance: number, x = 0): P3 => [x, Math.cos(BANK) * distance, side * Math.sin(BANK) * distance]

export function buildEngine(): Part {
  const engine = new Part('v6', 'V6 engine', 'A 1.6 litre V6 with its two banks at 90 degrees. Each piston fires once every two turns of the crankshaft.')
  engine.add(buildCrank(), [0, -0.12, 0])
  const pistons = engine.add(new Part('pistons', 'Pistons and rods', 'Six pistons push on three shared crankpins, so a spark comes after 90 degrees of turn, then 150, and so on.'), [0, 0.02, 0])
  for (let i = 0; i < 6; i++) pistons.add(buildPiston(i), along(bankOf(i), 0.13, (1 - (i % 3)) * 0.06))
  engine.add(buildBlock(), [0, -0.3, 0])
  for (const side of [-1, 1]) engine.add(buildHead(side), along(side, 0.17))
  engine.add(buildSump(), [0, -0.4, 0])
  engine.add(buildTiming(), [0.26, 0, 0])
  engine.add(buildIntake(), [0, 0.28, 0])
  for (const side of [-1, 1]) engine.add(buildExhaust(side), [0, 0.02, side * 0.3])
  return engine
}

function buildCrank(): Part {
  const m = materials()
  const crank = new Part('crankshaft', 'Crankshaft', 'Turns the up and down of the pistons into rotation. Its three pins sit 120 degrees apart.')
  crank.animate = ({ crank: angle }) => { crank.spin.rotation.x = angle }
  const shaft = crank.add(new Part('crank-shaft', 'Shaft and webs', 'Cut from a single steel billet, with oil drilled through the middle to reach every bearing.'), [0, 0, 0])
  const pieces = [0, 1, 2, 3].map((i) => rod(0.024, 0.03, 40).translate(SPACING * (1.5 - i), 0, 0))
  THROWS.forEach((angle, i) => {
    const x = SPACING * (1 - i)
    pieces.push(rod(0.0195, 0.052, 36).translate(x, CRANK, 0).rotateX(angle))
    for (const end of [-1, 1]) pieces.push(plate(webShape(), 0.011, 0.0012).translate(x + end * 0.031, 0, 0).rotateX(angle))
  })
  pieces.push(rod(0.018, 0.075, 32).translate(0.2, 0, 0), ring(0.01, 0.034, 0.012).translate(-0.178, 0, 0))
  shaft.mesh(merge(...pieces), m.steel)
  const weights = crank.add(new Part('counterweights', 'Counterweights', 'Heavy tungsten slugs opposite each pin. They cancel the pull of the pistons so the engine can spin to 15,000 rpm.'), [0, 0, 0.11])
  weights.mesh(merge(...THROWS.flatMap((angle, i) => [-1, 1].flatMap((end) => [-0.02, 0, 0.02].map((z) =>
    rod(0.0082, 0.0135, 24).translate(SPACING * (1 - i) + end * 0.031, -0.036 + Math.abs(z) * 0.25, z).rotateX(angle))))), m.brass)
  const bearings = crank.add(new Part('main-bearings', 'Main bearings', 'Four pairs of thin shells. The shaft never touches them: it rides on a film of oil.'), [0, 0, -0.11])
  bearings.mesh(merge(...[0, 1, 2, 3].map((i) => ring(0.0245, 0.0275, 0.02, 48, 0.0004).translate(SPACING * (1.5 - i), 0, 0))), m.copper)
  const flywheel = crank.add(new Part('flywheel', 'Flex plate', 'Joins the crankshaft to the clutch, and carries the teeth that start the engine.'), [-0.12, 0, 0])
  flywheel.mesh(gear(84, 0.0016, 0.006, { bore: 0.012, spokes: 8 }).translate(-0.19, 0, 0), m.darkSteel)
  flywheel.mesh(around(bolt(0.003, 0.012).rotateY(Math.PI).translate(-0.193, 0.022, 0), 8), m.titanium)
  return crank
}

function webShape(): Shape {
  const points: [number, number][] = []
  for (let i = 0; i <= 14; i++) {
    const a = rad(-20 + (220 * i) / 14)
    points.push([Math.cos(a) * 0.024, CRANK + Math.sin(a) * 0.024])
  }
  for (let i = 0; i <= 18; i++) {
    const a = rad(198 + (144 * i) / 18)
    points.push([Math.cos(a) * 0.05, Math.sin(a) * 0.05])
  }
  return outline(points)
}

/** What fills the cylinder, coloured by what is happening to it. */
const CHARGE = { intake: new Color('#2f8fff'), compression: new Color('#7a5cff'), power: new Color('#ff7a1a'), exhaust: new Color('#6d6f72') }

function buildPiston(index: number): Part {
  const m = materials()
  const side = bankOf(index)
  const number = index + 1
  const x = cylinderX(index)
  const unit = tilt(new Part(`piston-${number}`, `Piston ${number}`, 'Under 300 grams, yet the burning fuel pushes on it with several tonnes.'), side)
  const pieces = {
    crown: unit.add(new Part(`crown-${number}`, 'Piston', 'A short, light alloy skirt under a flat crown, with pockets cut for the valves.'), [0, 0.05, 0]),
    rings: unit.add(new Part(`rings-${number}`, 'Piston rings', 'Two thin rings seal the burning gas in. The third scrapes oil off the wall.'), [0, 0.1, 0]),
    pin: unit.add(new Part(`pin-${number}`, 'Gudgeon pin', 'The hinge between piston and rod, coated to be nearly as hard as diamond.'), [0.075, 0.02, 0]),
    rod: unit.add(new Part(`rod-${number}`, 'Connecting rod', 'Titanium, with an I-shaped section that is stiff for its weight.'), [0, -0.01, 0]),
    cap: unit.add(new Part(`cap-${number}`, 'Rod cap and bolts', 'Clamps the rod around the crankpin. Its two bolts are among the most stressed in the car.'), [0, -0.06, 0]),
    shells: unit.add(new Part(`shells-${number}`, 'Big end shells', 'A pair of thin bearings between the rod and the crankpin.'), [-0.06, -0.02, 0]),
  }
  const crown = lathe([
    [-0.018, 0.0335], [-0.018, 0.0372], [0.002, 0.0385], [0.0025, 0.0372], [0.004, 0.0372], [0.0045, 0.0394], [0.0085, 0.0394], [0.0086, 0.0368],
    [0.0104, 0.0368], [0.0105, 0.0395], [0.0145, 0.0395], [0.0146, 0.0368], [0.016, 0.0368], [0.0161, 0.0396], [0.0215, 0.0396], [0.0225, 0.0386],
    [0.0225, 0.028], [0.0205, 0.02], [0.0205, 0],
  ], 72).rotateZ(Math.PI / 2)
  pieces.crown.mesh(merge(crown, lathe([[-0.018, 0.0335], [0.004, 0.0335], [0.01, 0.028], [0.01, 0]], 48).rotateZ(Math.PI / 2),
    ...[-1, 1].map((end) => ring(0.0095, 0.0145, 0.014).translate(end * 0.0225, 0, 0))), m.aluminium)
  pieces.rings.mesh(merge(...[0.0032, 0.0095, 0.0153].map((y) => ring(0.0372, 0.0399, 0.0012, 72, 0.0002).rotateZ(Math.PI / 2).translate(0, y, 0))), m.darkSteel)
  pieces.pin.mesh(ring(0.0055, 0.0093, 0.056, 40), m.steel)

  const shank = new Shape()
  shank.moveTo(-0.0085, -0.084)
  shank.lineTo(-0.0062, -0.014)
  shank.lineTo(0.0062, -0.014)
  shank.lineTo(0.0085, -0.084)
  const rodShape = merge(
    ring(0.0095, 0.0142, 0.019, 40), plate(shank, 0.005, 0.0005),
    ...[-1, 1].map((z) => box(0.015, 0.07, 0.0032, 0.0012).rotateX(z * 0.033).translate(0, -0.049, z * 0.0074)),
    halfRing(0.021, 0.0285, 0.0195, 1).translate(0, -ROD, 0),
    ...[-1, 1].map((z) => box(0.0195, 0.014, 0.009, 0.002).translate(0, -ROD + 0.008, z * 0.0285)),
  )
  pieces.rod.mesh(rodShape, m.titanium)
  pieces.cap.mesh(merge(halfRing(0.021, 0.0285, 0.0195, -1).translate(0, -ROD, 0),
    ...[-1, 1].map((z) => box(0.0195, 0.013, 0.009, 0.002).translate(0, -ROD - 0.0075, z * 0.0285))), m.titanium)
  pieces.cap.mesh(merge(...[-1, 1].map((z) => bolt(0.0032, 0.034).rotateZ(-Math.PI / 2).translate(0, -ROD - 0.0145, z * 0.0285))), m.steel)
  pieces.shells.mesh(ring(0.0197, 0.0211, 0.0185, 48, 0.0003).translate(0, -ROD, 0), m.copper)

  // The gas above the piston: blue going in, orange when it burns.
  const gas = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false })
  const charge = unit.mesh(rod(0.0385, 1, 40, 0.0001).rotateZ(Math.PI / 2).translate(0, 0.5, 0), gas, false, unit.group)
  const flash = new MeshBasicMaterial({ color: '#ffd27a', transparent: true, depthWrite: false, blending: AdditiveBlending })
  const fire = unit.mesh(rod(0.039, 0.012, 40).rotateZ(Math.PI / 2), flash, false, unit.group)
  for (const mesh of [charge, fire]) { mesh.castShadow = false; mesh.receiveShadow = false; mesh.renderOrder = 3 }

  const swinging = [pieces.rod, pieces.cap, pieces.shells]
  unit.animate = (motion) => {
    const pin = motion.crank - FIRST_SPARK + THROWS[index % 3] - side * BANK
    const height = CRANK * Math.cos(pin) + Math.sqrt(ROD ** 2 - (CRANK * Math.sin(pin)) ** 2)
    unit.spin.position.set(x, height, 0)
    const lean = Math.atan2(-CRANK * Math.sin(pin), height - CRANK * Math.cos(pin))
    for (const piece of swinging) piece.spin.rotation.x = lean
    const top = height + 0.022
    const stroke = motion.stroke(index)
    const cycle = motion.cycle(index)
    // Once the engine is in bits there is no cylinder for the gas to be in.
    const whole = Math.max(0, 1 - unit.open * 4)
    const inside = Math.max(0, whole - (unit.parent?.parent?.open ?? 0) * 4)
    charge.position.set(x, top, 0)
    charge.scale.y = Math.max(0.001, DECK + 0.006 - top)
    gas.color.copy(CHARGE[stroke])
    gas.opacity = inside * (stroke === 'power' ? 0.75 - cycle / 360 : stroke === 'compression' ? 0.25 + (cycle - 540) / 450 : 0.28)
    fire.position.set(x, top + 0.007, 0)
    flash.opacity = whole * Math.max(0, 1 - cycle / 75)
    fire.visible = flash.opacity > 0.01
    charge.visible = inside > 0.01
  }
  return unit
}
/** The crank's angle when cylinder 1 fires: its pin points up the left bank. */
const FIRST_SPARK = BANK

function halfRing(inner: number, outer: number, width: number, up: 1 | -1): ReturnType<typeof plate> {
  const shape = new Shape()
  const from = up > 0 ? 0 : Math.PI
  shape.absarc(0, 0, outer, from, from + Math.PI, false)
  shape.absarc(0, 0, inner, from + Math.PI, from, true)
  return plate(shape, width, 0.0006, 24)
}

function buildBlock(): Part {
  const m = materials()
  const block = new Part('block', 'Cylinder block', 'One aluminium casting. It also holds the back of the car on: the monocoque bolts to its front and the gearbox to its rear.')
  const casting = block.add(new Part('block-casting', 'Block casting', 'Three bores in each bank, with water running around every one.'), [0, 0, 0])
  const crankcase = outline([[-0.085, -0.055], [-0.092, -0.02], [-0.1, 0.03], [-0.082, 0.056], [-0.03, 0.075], [0, 0.085], [0.03, 0.075], [0.082, 0.056], [0.1, 0.03], [0.092, -0.02], [0.085, -0.055], [0.06, -0.055], [0.056, -0.01], [0.034, 0.048], [-0.034, 0.048], [-0.056, -0.01], [-0.06, -0.055]])
  const pieces = [plate(crankcase, 0.35, 0.003)]
  for (let i = 0; i < 4; i++) {
    const wall = outline([[-0.085, -0.05], [-0.09, 0.03], [-0.03, 0.074], [0.03, 0.074], [0.09, 0.03], [0.085, -0.05]])
    pieces.push(plate(hole(wall, 0, 0, 0.0276), 0.018, 0.001).translate(SPACING * (1.5 - i), 0, 0))
  }
  for (const side of [-1, 1]) {
    const deck = roundRect(0.352, 0.112, 0.016)
    for (let i = 0; i < 3; i++) hole(deck, cylinderX(side < 0 ? i : i + 3), 0, 0.0425)
    for (let i = 0; i < 4; i++) for (const z of [-0.047, 0.047]) hole(deck, SPACING * (1.5 - i) * 1.06, z, 0.0045)
    const bank = plate(deck, 0.095, 0.0015, 40).rotateY(Math.PI / 2).rotateX(-Math.PI / 2)
    pieces.push(bank.translate(0, DECK - 0.0475, 0).rotateX(side * BANK))
    // Ribs down the outside.
    for (let i = 0; i < 7; i++) pieces.push(box(0.005, 0.085, 0.012, 0.002).translate(0.15 - i * 0.05, DECK - 0.052, side * 0.058).rotateX(side * BANK))
    for (const end of [-1, 1]) pieces.push(ring(0.006, 0.013, 0.022, 24).translate(end * 0.178, 0.02, side * 0.095))
  }
  casting.mesh(merge(...pieces), m.cast, true)
  const liners = block.add(new Part('liners', 'Cylinder liners', 'Smooth sleeves with a hard coating, so the rings can run at 25 metres a second.'), [0, 0.17, 0])
  liners.mesh(merge(...Array.from({ length: 6 }, (_, i) => ring(0.0401, 0.0424, 0.093, 56, 0.0005).rotateZ(Math.PI / 2).translate(cylinderX(i), DECK - 0.0465, 0).rotateX(bankOf(i) * BANK))), m.steel, true)
  const studs = block.add(new Part('studs', 'Head studs', 'Long steel studs that hold the heads down against the pressure of the burning fuel.'), [0, 0.3, 0])
  studs.mesh(merge(...[-1, 1].flatMap((side) => [0, 1, 2, 3].flatMap((i) => [-0.047, 0.047].map((z) =>
    rod(0.0038, 0.125, 16).rotateZ(Math.PI / 2).translate(SPACING * (1.5 - i) * 1.06, DECK - 0.02, z).rotateX(side * BANK))))), m.darkSteel)
  return block
}

/** Height of a valve off its seat, 0..1, `degrees` after the cylinder fired. */
function valveLift(degrees: number, peak: number): number {
  const away = Math.abs(degrees - peak)
  return away > 132 ? 0 : Math.cos((away / 132) * (Math.PI / 2)) ** 2
}
const PEAK = { intake: 468, exhaust: 252 }

function buildHead(side: number): Part {
  const m = materials()
  const which = side < 0 ? 'Left' : 'Right'
  const key = side < 0 ? 'l' : 'r'
  const first = side < 0 ? 0 : 3
  // The intake is on the inside of the V.
  const inner = -side
  const head = tilt(new Part(`head-${key}`, `${which} cylinder head`, 'The roof of three cylinders. It holds the valves, the cams above them and the spark plugs.'), side)

  const casting = head.add(new Part(`head-casting-${key}`, 'Head casting', 'Gas comes in from the middle of the V and leaves on the outside. Water cools the thin wall in between.'), [0, 0, 0])
  const shape = roundRect(0.352, 0.112, 0.014)
  for (let i = 0; i < 3; i++) hole(shape, cylinderX(first + i), 0, 0.012)
  const pieces = [plate(shape, 0.036, 0.0015, 24).rotateY(Math.PI / 2).rotateX(-Math.PI / 2).translate(0, DECK + 0.022, 0)]
  for (const z of [-1, 1]) pieces.push(box(0.352, 0.052, 0.01, 0.003).translate(0, DECK + 0.06, z * 0.051))
  for (let i = 0; i < 4; i++) {
    const cradle = hole(hole(roundRect(0.112, 0.05, 0.008), -CAM_APART, 0.0, 0.0135), CAM_APART, 0.0, 0.0135)
    pieces.push(plate(cradle, 0.012, 0.0008).translate(SPACING * (1.5 - i) * 1.03, CAM_HEIGHT, 0))
    pieces.push(box(0.01, 0.07, 0.1, 0.002).translate(SPACING * (1.5 - i) * 1.03, DECK + 0.06, 0))
  }
  for (let i = 0; i < 3; i++) {
    const at = cylinderX(first + i)
    for (const z of [-1, 1]) pieces.push(ring(0.015, 0.0205, 0.022, 32).rotateY(Math.PI / 2).translate(at, DECK + 0.026, z * 0.062))
  }
  casting.mesh(merge(...pieces), m.cast, true)

  for (const kind of ['intake', 'exhaust'] as const) {
    const z = kind === 'intake' ? inner : -inner
    const lean = z * 0.16
    const big = kind === 'intake' ? 0.0165 : 0.0138
    const set = head.add(new Part(`${kind}-valves-${key}`, kind === 'intake' ? 'Intake valves' : 'Exhaust valves',
      kind === 'intake' ? 'Two for each cylinder. They let in the squeezed air from the turbo.' : 'Two for each cylinder. Hollow and filled with sodium, which carries the heat up the stem.'), [0, 0.07, z * 0.085])
    const stems = set.add(new Part(`${kind}-stems-${key}`, 'Valves', 'A thin stem and a flat head. Each one opens and shuts over a hundred times a second.'), [0, -0.045, 0])
    const springs = set.add(new Part(`${kind}-springs-${key}`, 'Air springs', 'Compressed nitrogen shuts the valves. At these speeds a steel spring would bounce.'), [0, 0.03, 0])
    const buckets = set.add(new Part(`${kind}-buckets-${key}`, 'Tappets', 'Small polished cups that the cam lobes press on.'), [0, 0.075, 0])
    const valve = merge(lathe([[0, 0], [0, big], [0.0016, big], [0.0042, big * 0.62], [0.01, 0.0042], [0.02, 0.003], [0.093, 0.003], [0.093, 0]], 36))
      .rotateZ(Math.PI / 2)
    const spring = merge(ring(0.0035, 0.0118, 0.02, 32), ring(0.0035, 0.0135, 0.004, 32).translate(-0.01, 0, 0)).rotateZ(Math.PI / 2).translate(0, 0.067, 0)
    const bucket = lathe([[0.083, 0.0105], [0.083, 0.0118], [0.097, 0.0118], [0.0985, 0.0108], [0.0985, 0]], 32).rotateZ(Math.PI / 2)
    for (let i = 0; i < 3; i++) {
      for (const pair of [-1, 1]) {
        const place = (part: Part, geometry: typeof valve, material: typeof m.steel): Group => {
          const seat = new Group()
          seat.position.set(cylinderX(first + i) + pair * 0.0185, DECK + 0.004, z * 0.0185)
          seat.rotation.x = lean
          const mover = new Group()
          seat.add(mover)
          part.spin.add(seat)
          part.mesh(geometry, material, false, mover)
          return mover
        }
        const movers = [place(stems, valve, kind === 'intake' ? m.titanium : m.inconel), place(buckets, bucket, m.steel)]
        const squashed = place(springs, spring, m.aluminium)
        const before = set.animate
        set.animate = (motion) => {
          before?.(motion)
          const lift = valveLift(motion.cycle(first + i), PEAK[kind]) * LIFT
          for (const mover of movers) mover.position.y = -lift
          squashed.position.y = -lift * 0.5
        }
      }
    }

    const cam = head.add(new Part(`${kind}-cam-${key}`, kind === 'intake' ? 'Intake camshaft' : 'Exhaust camshaft', 'Turns at half the speed of the crankshaft. Each lobe pushes one valve open at exactly the right moment.'), [0, 0.15, z * 0.05], [0, CAM_HEIGHT, z * CAM_APART])
    const lobes = [rod(0.0095, 0.35, 32)]
    for (let i = 0; i < 3; i++) {
      // Half the crank's angle, the other way round, and pointing down at the valve at full lift.
      const nose = Math.PI + rad(FIRES_AT[first + i] + PEAK[kind]) / 2 + lean
      for (const pair of [-1, 1]) lobes.push(plate(lobeShape(), 0.012, 0.0008, 10).rotateX(nose).translate(cylinderX(first + i) + pair * 0.0185, 0, 0))
    }
    cam.mesh(merge(...lobes), m.steel)
    cam.animate = ({ crank }) => { cam.spin.rotation.x = -crank / 2 }
  }

  const plugs = head.add(new Part(`plugs-${key}`, 'Spark plugs', 'One in the middle of each cylinder. The spark first lights a tiny side chamber, which fires jets of flame into the rest.'), [0, 0.24, 0])
  for (let i = 0; i < 3; i++) {
    const at = cylinderX(first + i)
    plugs.mesh(merge(rod(0.0052, 0.03, 24), around(box(0.016, 0.0011, 0.0011, 0.0002).translate(-0.021, 0.003, 0), 4)).rotateZ(Math.PI / 2).translate(at, DECK + 0.018, 0), m.steel)
    plugs.mesh(rod(0.0046, 0.055, 24).rotateZ(Math.PI / 2).translate(at, DECK + 0.06, 0), m.white)
    plugs.mesh(crease(rod(0.0078, 0.008, 6)).rotateZ(Math.PI / 2).translate(at, DECK + 0.035, 0), m.steel)
  }
  const coils = head.add(new Part(`coils-${key}`, 'Ignition coils', 'One for each plug, turning battery voltage into a spark.'), [0, 0.31, 0])
  coils.mesh(merge(...[0, 1, 2].flatMap((i) => [
    rod(0.0095, 0.055, 24).rotateZ(Math.PI / 2).translate(cylinderX(first + i), DECK + 0.112, 0), box(0.034, 0.022, 0.026, 0.004).translate(cylinderX(first + i), DECK + 0.148, 0),
  ])), m.black)

  const cover = head.add(new Part(`cover-${key}`, 'Cam cover', 'Keeps the oil in. Made of carbon fibre to save weight high up in the car.'), [0, 0.4, 0])
  const lid = new Shape()
  lid.moveTo(-0.059, 0)
  lid.lineTo(-0.059, 0.018)
  lid.bezierCurveTo(-0.056, 0.04, -0.018, 0.04, -0.015, 0.02)
  lid.lineTo(0.015, 0.02)
  lid.bezierCurveTo(0.018, 0.04, 0.056, 0.04, 0.059, 0.018)
  lid.lineTo(0.059, 0)
  cover.mesh(plate(lid, 0.356, 0.003, 20).translate(0, CAM_HEIGHT - 0.008, 0), m.yellow, true)
  cover.mesh(merge(...Array.from({ length: 5 }, (_, i) => [-1, 1].map((z) => bolt(0.0026, 0.012).rotateZ(Math.PI / 2).translate(0.15 - i * 0.075, CAM_HEIGHT + 0.004, z * 0.063))).flat(),
    ...Array.from({ length: 5 }, (_, i) => [-1, 1].map((z) => box(0.014, 0.006, 0.012, 0.002).translate(0.15 - i * 0.075, CAM_HEIGHT - 0.003, z * 0.062))).flat()), m.steel, true)
  return head
}

function lobeShape(): Shape {
  const base = 0.0132
  const points: [number, number][] = []
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * TAU
    const away = Math.abs(a > Math.PI ? a - TAU : a)
    // The cam turns half as fast as the crank, so 132 degrees of crank is 66 of cam.
    const r = base + (away > rad(66) ? 0 : Math.cos((away / rad(66)) * (Math.PI / 2)) ** 2 * LIFT)
    points.push([-Math.sin(a) * r, Math.cos(a) * r])
  }
  return outline(points)
}

function buildSump(): Part {
  const m = materials()
  const sump = new Part('sump', 'Dry sump', 'A shallow pan. Pumps suck the oil out as fast as it falls, so the engine can sit very low and never starves in a corner.')
  const pan = sump.add(new Part('pan', 'Oil pan', 'A magnesium tray, only a few centimetres deep.'), [0, 0, 0])
  pan.mesh(merge(plate(outline([[-0.086, 0], [-0.08, -0.026], [-0.05, -0.034], [0.05, -0.034], [0.08, -0.026], [0.086, 0]]), 0.35, 0.003).translate(0, -0.056, 0),
    ...Array.from({ length: 6 }, (_, i) => box(0.005, 0.01, 0.13, 0.002).translate(0.14 - i * 0.056, -0.091, 0))), m.castDark, true)
  const pumps = sump.add(new Part('oil-pumps', 'Oil pumps', 'Five stages on one shaft: one pushes clean oil in, four pull used oil and foam out.'), [0, -0.02, 0.16])
  pumps.mesh(merge(...Array.from({ length: 5 }, (_, i) => ring(0.008, 0.021, 0.026, 36).translate(0.1 - i * 0.032, -0.045, 0.104))), m.aluminium)
  pumps.mesh(rod(0.006, 0.19, 20).translate(0.04, -0.045, 0.104), m.steel)
  return sump
}

function buildTiming(): Part {
  const m = materials()
  const timing = new Part('timing', 'Timing gears', 'A train of gears, not a belt, drives the cams. It halves the speed of the crankshaft on the way up.')
  const X = 0.198
  const module = 0.0018
  const at = (id: string, name: string, about: string, out: P3) => timing.add(new Part(id, name, about), out)
  const wheel = (part: Part, teeth: number, angle: (crank: number) => number, y: number, z: number, side: number): void => {
    const bank = new Group()
    bank.rotation.x = side * BANK
    const axle = new Group()
    axle.position.set(X, y, z)
    bank.add(axle)
    part.spin.add(bank)
    part.mesh(gear(teeth, module, 0.009, { bore: 0.006, spokes: teeth > 30 ? 6 : 0 }), teeth === 40 ? m.gearGold : m.gearSteel, false, axle)
    part.mesh(rod(0.006, 0.018, 20), m.steel, false, axle)
    const before = part.animate
    part.animate = (motion: Motion) => {
      before?.(motion)
      axle.rotation.x = angle(motion.crank)
    }
  }
  const drive = at('crank-gear', 'Crank gear', 'Twenty teeth on the nose of the crankshaft.', [0, 0, 0])
  wheel(drive, 20, (c) => c, 0, 0, 0)
  const idlers = at('idlers', 'Idler gears', 'They carry the drive up each bank without changing the final ratio.', [0.06, 0, 0])
  const cams = at('cam-gears', 'Cam gears', 'Forty teeth, so each cam turns once for every two turns of the crankshaft.', [0.12, 0, 0])
  for (const side of [-1, 1]) {
    const one = (c: number): number => meshAngle(c - side * BANK, 20, 60, 0)
    const two = (c: number): number => meshAngle(one(c), 60, 67, 0)
    wheel(idlers, 60, one, 0.072, 0, side)
    wheel(idlers, 67, two, 0.1863, 0, side)
    for (const z of [-1, 1]) {
      const line = Math.atan2(z * CAM_APART, CAM_HEIGHT - 0.1863)
      wheel(cams, 40, (c) => meshAngle(two(c), 67, 40, line), CAM_HEIGHT, z * CAM_APART, side)
    }
  }
  const cover = at('timing-cover', 'Timing cover', 'Seals the gears in, with feeds for oil and water.', [0.22, 0, 0])
  const shape = outline([[-0.07, -0.06], [-0.11, 0.0], [-0.262, 0.15], [-0.268, 0.175], [-0.185, 0.262], [-0.16, 0.258], [0, 0.11], [0.16, 0.258], [0.185, 0.262], [0.268, 0.175], [0.262, 0.15], [0.11, 0.0], [0.07, -0.06]])
  cover.mesh(merge(plate(shape, 0.008, 0.002).translate(X + 0.017, 0, 0), ring(0.012, 0.03, 0.012).translate(X + 0.024, 0, 0)), m.castDark, true)
  return timing
}

function buildIntake(): Part {
  const m = materials()
  const intake = new Part('intake', 'Intake', 'Cool, squeezed air fills the box above the V, then drops down six short trumpets.')
  const plenum = intake.add(new Part('plenum', 'Plenum', 'The carbon fibre box that feeds all six cylinders evenly.'), [0, 0.13, 0])
  plenum.mesh(merge(box(0.33, 0.085, 0.15, 0.03).translate(0, 0.315, 0), ring(0.028, 0.036, 0.05, 40).translate(-0.185, 0.325, 0)), m.carbon, true)
  const trumpets = intake.add(new Part('trumpets', 'Trumpets', 'Flared tubes whose length is tuned to the engine’s favourite speed.'), [0, 0, 0])
  const throttles = intake.add(new Part('throttles', 'Throttles', 'Six round plates that open and shut together, worked by the driver’s right foot.'), [0, -0.07, 0])
  const flaps: Group[] = []
  for (let i = 0; i < 6; i++) {
    const side = bankOf(i)
    const x = cylinderX(i)
    trumpets.mesh(merge(tube([[x, 0.17, side * 0.084], [x, 0.205, side * 0.068], [x, 0.25, side * 0.05], [x, 0.3, side * 0.043]], 0.0165, { segments: 24, radial: 24 }),
      lathe([[0, 0.0165], [0.006, 0.0175], [0.012, 0.022], [0.013, 0.025], [0.0115, 0.0255]], 36).rotateZ(Math.PI / 2).translate(x, 0.297, side * 0.043)), m.carbonDull)
    const body_ = new Group()
    body_.position.set(x, 0.185, side * 0.078)
    body_.rotation.x = -side * 0.5
    throttles.spin.add(body_)
    throttles.mesh(ring(0.0168, 0.021, 0.016, 36).rotateZ(Math.PI / 2), m.aluminium, false, body_)
    const flap = new Group()
    body_.add(flap)
    throttles.mesh(merge(rod(0.0165, 0.0014, 32).rotateZ(Math.PI / 2), rod(0.002, 0.044, 12)), m.brass, false, flap)
    flaps.push(flap)
  }
  throttles.animate = ({ turnsPerSecond }) => { for (const flap of flaps) flap.rotation.x = 0.2 + Math.min(1.35, turnsPerSecond * 0.75) }
  const injectors = intake.add(new Part('injectors', 'Fuel injectors and rail', 'They spray fuel straight into each cylinder at up to 350 times the pressure of the air around us.'), [0, -0.02, -0.16])
  injectors.mesh(merge(...[-1, 1].map((side) => rod(0.0075, 0.31, 20).translate(0, 0.222, side * 0.118))), m.steel)
  injectors.mesh(merge(...Array.from({ length: 6 }, (_, i) => rod(0.006, 0.034, 16).rotateZ(Math.PI / 2).rotateX(bankOf(i) * 0.35).translate(cylinderX(i), 0.203, bankOf(i) * 0.112))), m.blue)
  return intake
}

function buildExhaust(side: number): Part {
  const m = materials()
  const key = side < 0 ? 'l' : 'r'
  const exhaust = new Part(`exhaust-${key}`, `${side < 0 ? 'Left' : 'Right'} exhaust`, 'Three pipes of equal length join into one, so the pulses reach the turbo evenly spaced. They glow at nearly 1,000 °C.')
  const primaries = exhaust.add(new Part(`primaries-${key}`, 'Primary pipes', 'Inconel walls under a millimetre thick, bent and welded by hand.'), [0, 0, 0])
  const pipes = [0, 1, 2].map((i) => {
    const x = cylinderX(side < 0 ? i : i + 3)
    // Starts at the outside face of the head.
    const y = Math.cos(BANK) * (DECK + 0.026) - Math.sin(BANK) * 0.07
    const z = Math.cos(BANK) * 0.07 + Math.sin(BANK) * (DECK + 0.026)
    return tube([[x, y, side * z], [x - 0.012, y - 0.022, side * (z + 0.022)], [x - 0.05, y - 0.02 + i * 0.006, side * (z + 0.036 - i * 0.004)], [-0.15, y + 0.035 + (i - 1) * 0.016, side * (z + 0.016)], [-0.205, y + 0.07, side * (z - 0.012)]], 0.0165, { segments: 54, radial: 20 })
  })
  primaries.mesh(merge(...pipes), m.inconel)
  primaries.mesh(merge(...[0, 1, 2].map((i) => plate(hole(roundRect(0.058, 0.044, 0.01), 0, 0, 0.016), 0.005, 0.0006).rotateY(Math.PI / 2).translate(cylinderX(side < 0 ? i : i + 3), DECK + 0.026, side * 0.074).rotateX(side * BANK))), m.steel)
  const collector = exhaust.add(new Part(`collector-${key}`, 'Collector', 'Where three pipes become one on the way to the turbine.'), [-0.12, 0.05, 0])
  collector.mesh(tube([[-0.2, 0.148, side * 0.168], [-0.235, 0.175, side * 0.15], [-0.262, 0.215, side * 0.105], [-0.272, 0.245, side * 0.062]], 0.023, { segments: 36, radial: 24 }), m.inconel)
  return exhaust
}
