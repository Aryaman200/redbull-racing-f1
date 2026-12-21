import { CanvasTexture, Group, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { body, bolt, box, capped, cut, gear, lathe, merge, plate, ring, rod, roundRect, section, tube, type P3, type Station } from './kit.ts'
import { COLOURS, materials } from './materials.ts'
import { real } from './model.ts'
import { Part } from './part.ts'

/** The back of the survival cell, which the model does not have: it is hidden under the bodywork. */
const SHELL: Station[] = [
  [0.56, 0.13, 0.6, 0.27, 0, 3.4, 0.58], [0.3, 0.12, 0.62, 0.3, 0, 3.4, 0.6], [0, 0.11, 0.665, 0.3, 0, 3.4, 0.6], [-0.35, 0.11, 0.69, 0.285, 0, 3.4, 0.6],
]
/** The driver and the things they touch sit this far back from where they were drawn. */
const BACK = -0.18
function inMouth(x: number, y: number, z: number): boolean {
  return y > 0.42 && x > 0.04 && Math.abs(z) < 0.235
}

export function buildNose(): Part {
  const m = materials()
  const nose = new Part('nose', 'Nose', 'A crash structure first and a shape second. It crushes bit by bit to bring the driver to a stop.')
  const cone = nose.sub('nose-shell', 'Nose shell', 'Carbon fibre layers laid by hand, then baked under pressure.', [0, 0, 0])
  real(cone, 'nose-shell', { casing: true })
  const crush = nose.sub('crush', 'Crush tube', 'Has to absorb a full-speed hit without passing more than a set force to the driver.', [0, 0.28, 0])
  const tubeShape: Station[] = [[2.62, 0.25, 0.36, 0.045, 0, 4], [2.3, 0.26, 0.44, 0.07, 0, 4], [1.84, 0.27, 0.55, 0.095, 0, 4]]
  crush.mesh(body(tubeShape, { steps: 30, around: 48 }), m.carbonDull)
  const inside = section(tubeShape)
  crush.mesh(merge(...[2.5, 2.3, 2.1, 1.9].map((x) => {
    const [, top] = inside.at(x, Math.PI / 2), [, low] = inside.at(x, -Math.PI / 2), [, , w] = inside.at(x, 0)
    return plate(roundRect(w * 1.9, (top - low) * 0.94, 0.02), 0.006).translate(x, (top + low) / 2, 0)
  })), m.aluminium)
  real(nose.sub('nose-cameras', 'Camera pods', 'Two pods that carry the pictures you see on television.', [0.1, 0.14, 0]), 'nose-cameras')
  return nose
}

export function buildCell(): Part {
  const m = materials()
  const cell = new Part('cell', 'Survival cell', 'The driver sits inside this. Everything else on the car bolts to it, and in a crash everything else is allowed to break.')
  const tub = cell.sub('monocoque', 'Monocoque', 'About 35 kg of carbon fibre and honeycomb that can carry the weight of several buses.', [0, 0, 0])
  real(tub, 'monocoque', { casing: true })
  real(tub, 'tub-inside', { casing: true })
  tub.mesh(cut(body(SHELL, { steps: 90, around: 168 }), inMouth), m.carbonDull, true)
  const shell = section(SHELL)
  const bulkhead = (x: number, inset: number) => body([-0.004, 0.004].map((d): Station => [x + d, shell.at(x, -Math.PI / 2)[1] + inset, shell.at(x, Math.PI / 2)[1] - inset, shell.at(x, 0)[2] - inset, 0, 3.4]), { steps: 1, around: 72, caps: true })
  tub.mesh(merge(bulkhead(-0.335, 0.012), bulkhead(0.03, 0.018)), m.carbon, true)

  real(cell.sub('halo', 'Halo', 'A titanium hoop that could hold up a London bus. It has saved several lives since 2018.', [0.1, 1.02, 0]), 'halo')
  real(cell.sub('headrest', 'Headrest', 'Soft foam around the helmet that spreads the force of an impact. It lifts out in seconds for a rescue.', [-0.62, 0.3, 0]), 'headrest')

  const driver = buildDriver()
  cell.add(driver, [0, 0.52, 0], [BACK, 0, 0])
  const seat = cell.sub('seat', 'Seat', 'Moulded to one driver’s body. They lie almost flat, with their feet higher than their hips.', [0, 0.2, 0.62])
  real(seat, 'seat')
  real(seat, 'belts')
  cell.add(buildSteering(), [0.52, 0.34, 0])
  const pedals = cell.sub('pedals', 'Pedals', 'Only two. The clutch is a paddle on the wheel. The brake needs over 100 kg of leg force.', [0.42, 0, -0.4], [BACK, 0, 0])
  const arms = [-1, 1].map((s) => {
    const pivot = new Group()
    pivot.position.set(1.33, 0.265, s * 0.062)
    pedals.spin.add(pivot)
    pedals.mesh(merge(box(0.014, 0.15, 0.016, 0.004).translate(0, 0.075, 0), box(0.012, 0.085, 0.072, 0.005).translate(-0.006, 0.16, 0), box(0.02, 0.1, 0.005, 0.002).translate(-0.014, 0.16, s * 0.036)), s < 0 ? m.red : m.aluminium, false, pivot)
    return pivot
  })
  pedals.mesh(merge(box(0.1, 0.014, 0.2, 0.004).translate(1.32, 0.25, 0), ...[-0.026, 0.026].map((z) => rod(0.013, 0.08, 24).translate(1.37, 0.31, -0.062 + z * 0.6))), m.titanium)
  pedals.animate = ({ brakeNow, throttleNow }) => {
    arms[0].rotation.z = -brakeNow * 0.2
    arms[1].rotation.z = -throttleNow * 0.3
  }
  return cell
}

function buildDriver(): Part {
  const m = materials()
  const driver = new Part('driver', 'Driver', 'Loses up to 3 kg of sweat in a hot race, and feels five times their own weight in a fast corner.')
  const helmet = driver.sub('helmet', 'Helmet', 'Carbon fibre, strong enough to stop a metal block at 250 km/h.', [0, 0.2, 0])
  const C: P3 = [0.375, 0.742, 0]
  const shape = lathe([[0.135, 0], [0.132, 0.03], [0.12, 0.066], [0.09, 0.1], [0.045, 0.122], [-0.01, 0.127], [-0.06, 0.12], [-0.1, 0.106], [-0.112, 0.094], [-0.1, 0.08]], 72).rotateZ(Math.PI / 2).scale(1.12, 1, 0.96)
  helmet.mesh(shape.clone().translate(...C), m.navy)
  helmet.mesh(cut(shape.clone().scale(1.004, 1.004, 1.004), (_, y, z) => y < 0.02 || Math.abs(z) > 0.034).translate(...C), m.yellow)
  helmet.mesh(cut(shape.clone().scale(1.003, 1.003, 1.003), (_, y, z) => y < 0.02 || Math.abs(Math.abs(z) - 0.044) > 0.01).translate(...C), m.red)
  helmet.mesh(box(0.14, 0.078, 0.2, 0.036).translate(C[0] + 0.06, C[1] - 0.068, 0), m.navy)
  helmet.mesh(cut(lathe([[-0.034, 0.12], [-0.034, 0.1295], [-0.012, 0.1315], [0.02, 0.1305], [0.048, 0.1245], [0.048, 0.117], [-0.034, 0.12]], 96).rotateZ(Math.PI / 2).scale(1.125, 1, 0.965).translate(C[0] + 0.003, C[1], 0), (x) => x < C[0] + 0.028), m.visor)
  helmet.mesh(merge(...[-1, 1].map((s) => rod(0.015, 0.012, 24).rotateY(Math.PI / 2).translate(C[0] + 0.01, C[1] + 0.002, s * 0.124)), box(0.07, 0.006, 0.02, 0.002).translate(C[0] - 0.02, C[1] + 0.13, 0)), m.black)
  const suit = driver.sub('suit', 'Race suit', 'Fireproof layers that keep the heat of a fire out for long enough to escape.', [0, 0, 0])
  const limb = (points: P3[], r: number) => capped(points, r, { segments: 40, radial: 20 })
  suit.mesh(body([[0.19, 0.44, 0.64, 0.15, 0, 2.6], [0.3, 0.34, 0.62, 0.195, 0, 2.6], [0.42, 0.25, 0.5, 0.18, 0, 2.6], [0.55, 0.2, 0.37, 0.17, 0, 2.6], [0.62, 0.21, 0.34, 0.14, 0, 2.6]], { steps: 30, around: 48, caps: true }), m.suit)
  suit.mesh(merge(...[-1, 1].flatMap((s) => [
    limb([[0.28, 0.56, s * 0.15], [0.42, 0.49, s * 0.2], [0.58, 0.48, s * 0.195], [0.74, 0.55, s * 0.15]], 0.046), limb([[0.58, 0.28, s * 0.09], [0.8, 0.41, s * 0.1], [0.94, 0.44, s * 0.098], [1.12, 0.36, s * 0.075], [1.26, 0.31, s * 0.065]], 0.056),
  ])), m.suit)
  suit.mesh(merge(...[-1, 1].flatMap((s) => [limb([[0.72, 0.54, s * 0.155], [0.77, 0.572, s * 0.142], [0.8, 0.598, s * 0.135]], 0.037), box(0.06, 0.2, 0.075, 0.025).translate(1.285, 0.375, s * 0.064)])), m.black)
  const hans = driver.sub('hans', 'Neck support', 'Ties the helmet to the shoulders so the head cannot whip forwards in a crash.', [-0.16, 0.1, 0])
  hans.mesh(tube([[0.44, 0.585, -0.085], [0.32, 0.64, -0.1], [0.24, 0.675, -0.07], [0.215, 0.69, 0], [0.24, 0.675, 0.07], [0.32, 0.64, 0.1], [0.44, 0.585, 0.085]], 0.018, { segments: 60, radial: 14 }), m.carbon)
  return driver
}

function buildSteering(): Part {
  const m = materials()
  const steering = new Part('steering', 'Steering', 'Turns the wheel’s movement into a sideways push on the front wheels, with help from hydraulic pressure.')
  const HUB: P3 = [0.67, 0.6083, 0]
  const turning = (part: Part): Group => {
    const turn = new Group()
    turn.position.set(...HUB)
    part.spin.add(turn)
    const before = part.animate
    part.animate = (motion) => { before?.(motion); turn.rotation.x = -motion.wheel }
    return turn
  }
  const wheel = steering.sub('steering-wheel', 'Steering wheel', 'Not really a wheel any more: more like a game controller with over twenty switches.', [-0.1, 0.12, 0])
  const piece = (id: string, name: string, about: string, out: P3, shapes: string[], without: string[] = []): Part => {
    const part = wheel.sub(id, name, about, out)
    const turn = turning(part)
    for (const shape of shapes) real(part, shape, { home: HUB, into: turn, without })
    return part
  }
  piece('wheel-body', 'Body and grips', 'Carbon fibre, with grips moulded to the driver’s hands.', [0, 0, 0], ['wheel-body', 'wheel-grips'])
  piece('wheel-controls', 'Switches and dials', 'Brake balance, differential, engine modes, radio, drink. All reachable with a thumb at 300 km/h.', [-0.07, 0, 0], ['wheel-controls'], ['clearled', 'black_s'])
  piece('paddles', 'Paddles', 'Right for a higher gear, left for a lower one. The bottom pair works the clutch.', [0.07, 0, 0], ['wheel-paddles'])
  piece('wheel-hub', 'Quick release', 'One pull and the wheel comes off, so the driver can climb out.', [0.15, 0, 0], ['wheel-hub'])

  const screen = wheel.sub('wheel-screen', 'Screen and shift lights', 'Shows the gear, speed and battery charge. The lights say when to change up.', [-0.14, 0.02, 0])
  const glass = turning(screen)
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 300 })
  const c = canvas.getContext('2d')
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  screen.mesh(new PlaneGeometry(0.0875, 0.0515).rotateY(-Math.PI / 2).translate(-0.0103, 0.0454, 0), new MeshBasicMaterial({ map: texture }), false, glass).castShadow = false
  const lights = Array.from({ length: 15 }, (_, i) => {
    const material = new MeshBasicMaterial({ color: '#222222' })
    screen.mesh(box(0.002, 0.0026, 0.0034, 0.0008).translate(-0.0103, 0.0815 - Math.abs(i - 7) * 0.00012, (i - 7) * 0.0054), material, false, glass).castShadow = false
    return material
  })
  let drawn = -1
  const beforeScreen = screen.animate
  screen.animate = (motion) => {
    beforeScreen?.(motion)
    const { revs } = motion
    lights.forEach((light, i) => { light.color.set(i / 15 < (revs - 0.55) / 0.4 ? (i < 5 ? '#19d04b' : i < 10 ? '#ff2a2a' : '#5a7bff') : '#22262a') })
    // Redrawn ten times a second.
    const tick = Math.floor(motion.time * 10)
    if (tick === drawn || c === null) return
    drawn = tick
    const text = (words: string, x: number, y: number, font: string, colour: string): void => {
      c.font = font
      c.fillStyle = colour
      c.fillText(words, x, y)
    }
    c.fillStyle = '#05070d'
    c.fillRect(0, 0, 512, 300)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    text(String(Math.round(motion.drum)), 256, 160, `900 220px 'Anybody Variable', sans-serif`, '#ffffff')
    text(String(Math.round(motion.kmh)), 88, 74, `700 74px 'Archivo Variable', sans-serif`, '#ffffff')
    text('km/h', 88, 128, `600 32px 'Archivo Variable', sans-serif`, '#9fb0d8')
    text(`${Math.round(motion.charge * 100)}%`, 88, 216, `700 54px 'Archivo Variable', sans-serif`, '#39e07a')
    c.fillStyle = '#1c2438'
    c.fillRect(424, 34, 44, 232)
    c.fillStyle = motion.brakeNow > 0.1 ? '#39e07a' : COLOURS.yellow
    const tall = 232 * Math.max(0.02, motion.charge)
    c.fillRect(424, 266 - tall, 44, tall)
    texture.needsUpdate = true
  }

  const column = steering.sub('column', 'Steering column', 'Built to collapse in a crash instead of moving towards the driver.', [0.12, 0.05, 0])
  const along = Math.atan2(0.5 - 0.608, 1.74 - 0.79)
  const line = new Group()
  line.position.set(0.79, 0.608, 0)
  line.rotation.z = along
  const shaft = new Group()
  line.add(shaft)
  column.spin.add(line)
  const length = Math.hypot(1.74 - 0.79, 0.108)
  column.mesh(merge(rod(0.0095, length, 24).translate(length / 2, 0, 0), gear(20, 0.0018, 0.03).translate(0.03, 0, 0), rod(0.017, 0.05, 24).translate(length * 0.5, 0, 0)), m.steel, false, shaft)
  real(column, 'column')
  column.animate = ({ wheel: angle }) => { shaft.rotation.x = -angle }

  const rack = steering.sub('rack', 'Rack and pinion', 'A small gear rolls along a toothed bar and pushes it sideways.', [0.3, -0.06, 0])
  const bar = new Group()
  bar.position.set(1.77, 0.468, 0)
  rack.spin.add(bar)
  rack.mesh(merge(rod(0.0085, 0.17, 24).rotateY(Math.PI / 2), ...Array.from({ length: 19 }, (_, i) => box(0.012, 0.0036, 0.0024, 0.0005).translate(0, 0.0095, (i - 9) * 0.0056))), m.steel, false, bar)
  const roll = new Group()
  roll.position.set(1.77, 0.4925, 0)
  rack.spin.add(roll)
  rack.mesh(gear(16, 0.0018, 0.016), m.gearGold, false, roll)
  rack.mesh(merge(ring(0.0155, 0.021, 0.11, 36).rotateY(Math.PI / 2).translate(1.77, 0.466, 0), ...[-1, 1].map((s) => bolt(0.004, 0.02).translate(1.798, 0.466, s * 0.04)), box(0.05, 0.05, 0.05, 0.012).translate(1.77, 0.494, 0)), m.castDark, true)
  rack.animate = ({ steerNow }) => {
    const push = rackPush(steerNow)
    bar.position.z = push
    roll.rotation.x = push / 0.0144
  }
  return steering
}
/** How far the steering rack moves for a given input. The front wheels' steering arms reach 65 mm ahead of the axle. */
export const STEER = { angle: 0.3, arm: 0.065 }
export const rackPush = (steer: number): number => -Math.sin(steer * STEER.angle) * STEER.arm

export function buildMirrors(): Part {
  const mirrors = new Part('mirrors', 'Mirrors', 'The only view behind. They shake so much at speed that drivers mostly trust the radio.')
  real(mirrors, 'mirrors')
  return mirrors
}
