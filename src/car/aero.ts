import { MeshStandardMaterial } from 'three'
import { body, merge, tube } from './kit.ts'
import { materials } from './materials.ts'
import { real } from './model.ts'
import { Part } from './part.ts'

const SIDES = [-1, 1] as const
const word = (side: number): string => (side < 0 ? 'Left' : 'Right')
const key = (side: number): string => (side < 0 ? 'l' : 'r')

export function buildFrontWing(): Part {
  const front = new Part('front-wing', 'Front wing', 'The first thing the air meets. It makes about a quarter of the downforce and decides how air reaches everything behind it.')
  real(front.sub('fw-main', 'Main plane', 'Shaped like an aeroplane’s wing upside down, so it pulls the car on to the road.', [0.1, -0.02, 0]), 'fw-main')
  for (const s of SIDES) {
    for (const [n, home, out, move] of [[1, [2.64, 0.212, 0], [-0.03, 0.13, s * 0.06], 0.1], [2, [2.5, 0.25, 0], [-0.12, 0.25, s * 0.06], 0.3]] as const) {
      const name = `fw-flap${n}-${key(s)}`
      const flap = front.sub(name, `${word(s)} ${n === 1 ? 'lower' : 'upper'} flap`, 'Tilts flat on the straights to cut drag, then springs back for the corners. New for 2026.', [...out], [...home])
      real(flap, name, { home: [...home] })
      flap.animate = ({ straightNow }) => { flap.spin.rotation.z = straightNow * move }
    }
    real(front.sub(`fw-end-${key(s)}`, `${word(s)} endplate`, 'Keeps the high pressure above the wing from spilling round its end, and steers air past the front tyre.', [0, 0.04, s * 0.22]), `fw-end-${key(s)}`)
  }
  return front
}

export function buildBodywork(): Part {
  const m = materials()
  const bodywork = new Part('bodywork', 'Bodywork', 'Thin carbon skins. They carry almost no load: their whole job is to guide air.')
  real(bodywork.sub('engine-cover', 'Engine cover', 'Wraps the engine and gearbox as tightly as the heat allows. The fin keeps the car steady in fast corners.', [0, 0.42, 0]), 'engine-cover', { casing: true })
  const airbox = bodywork.sub('airbox', 'Airbox and roll hoop', 'The scoop over the driver’s head feeds the turbo. Inside it is a titanium hoop that can hold the car’s weight upside down.', [0, 0.66, 0])
  real(airbox, 'airbox', { casing: true })
  airbox.mesh(merge(tube([[-0.12, 0.72, -0.14], [-0.12, 0.86, -0.085], [-0.12, 1.0, 0], [-0.12, 0.86, 0.085], [-0.12, 0.72, 0.14]], 0.011, { segments: 60 }), body([[-0.2, 0.8, 1.0, 0.07, 0, 2.4], [-0.196, 0.8, 1.0, 0.07, 0, 2.4]], { steps: 1, around: 48, caps: true })), m.titanium)
  real(bodywork.sub('tcam', 'TV camera', 'The view from above the driver’s head. Its colour tells a team’s two cars apart.', [0, 0.95, 0]), 'tcam')
  for (const s of SIDES) {
    real(bodywork.sub(`sidepod-${key(s)}`, `${word(s)} sidepod`, 'A tunnel for cooling air. The deep cut underneath speeds up the air on its way to the rear.', [0, 0.1, s * 0.62]), `sidepod-${key(s)}`, { casing: true })
  }
  return bodywork
}

export function buildFloor(): Part {
  const m = materials()
  const floor = new Part('floor', 'Floor', 'Air squeezed between the car and the road rushes to the back and sucks the car down. Much of the downforce comes from here.')
  real(floor.sub('floor-main', 'Floor panel', 'One large carbon panel with curled edges that seal it against air leaking in from the sides.', [0, 0, 0]), 'floor-main')
  real(floor.sub('diffuser', 'Diffuser', 'The ramp at the back. As the air slows down here it pulls more air under the whole car.', [-0.32, 0.04, 0]), 'diffuser')
  const plank = floor.sub('plank', 'Plank', 'A strip that wears away if the car runs too low. Losing more than 1 mm means disqualification.', [0, -0.13, 0])
  for (const mesh of real(plank, 'plank')) mesh.material = m.pad
  real(floor.sub('fences', 'Floor fences', 'They split the air at the front edge and spin some of it into tight whirls that seal the sides.', [0.26, 0.05, 0]), 'fences')
  real(floor.sub('floor-edges', 'Floor edges', 'Thin strips that keep dirty air from the tyres away from the floor.', [0, 0.1, 0]), 'floor-edges')
  for (const s of SIDES) real(floor.sub(`boards-${key(s)}`, `${word(s)} side boards`, 'New for 2026: slats that pull the rough air behind the front tyre inwards, so a following car has cleaner air.', [0.05, 0.06, s * 0.3]), `boards-${key(s)}`)
  return floor
}

export function buildRearWing(): Part {
  const { carbonDull } = materials()
  const rear = new Part('rear-wing', 'Rear wing', 'Holds the back of the car down. On the straights the flap opens, and the car gains speed.')
  real(rear.sub('rw-main', 'Main plane', 'Deeper in the middle, where the air is cleaner.', [0, 0, 0]), 'rw-main')
  const hinge = [-2.205, 0.872, 0] as const
  const flap = rear.sub('rw-flap', 'Active flap', 'Swings flat in a fraction of a second when the driver picks straight mode.', [-0.1, 0.2, 0], [...hinge])
  real(flap, 'rw-flap', { home: [...hinge] })
  flap.animate = ({ straightNow }) => { flap.spin.rotation.z = straightNow * 0.55 }
  for (const s of SIDES) real(rear.sub(`rw-end-${key(s)}`, `${word(s)} endplate`, 'Joins the planes and calms the whirl of air that trails from the wing’s tip.', [0, 0, s * 0.28]), `rw-end-${key(s)}`)
  real(rear.sub('rw-pylon', 'Pylons', 'Two slim supports carry hundreds of kilos of load down to the gearbox.', [0.08, -0.22, 0]), 'rw-pylon').forEach((mesh) => { if (!Array.isArray(mesh.material) && mesh.material.name === 'redbull_detail') mesh.material = carbonDull })
  real(rear.sub('rw-actuator', 'Flap actuator', 'A small hydraulic ram in a slim pod pushes the flap round its hinge.', [0.06, 0.42, 0]), 'rw-actuator')
  real(rear.sub('rear-crash', 'Rear crash structure', 'Crumples in a backwards hit to protect the driver’s spine.', [-0.1, -0.3, 0]), 'rear-crash')
  const lamp = rear.sub('rain-light', 'Rain light', 'Flashes when the car slows to recharge its battery, to warn the driver behind.', [-0.28, -0.3, 0])
  // Its own copy, because this one flashes.
  let red = new MeshStandardMaterial()
  for (const mesh of real(lamp, 'rain-light')) {
    if (!(mesh.material instanceof MeshStandardMaterial) || mesh.material.name !== 'rear_light_2') continue
    mesh.material = red = mesh.material.clone()
  }
  lamp.animate = ({ time, brakeNow }) => { red.emissiveIntensity = brakeNow > 0.1 && Math.sin(time * 24) < 0 ? 0 : 0.6 + brakeNow * 3 }
  return rear
}
