import { BoxGeometry, CatmullRomCurve3, type BufferGeometry, type Mesh } from 'three'
import { TAU, around, ball, bearing, body, bolt, box, gear, lathe, merge, meshAngle, plate, ring, rod, roundRect, skin, spline, tube, v, type P3 } from './kit.ts'
import { materials } from './materials.ts'
import { real } from './model.ts'
import { Part } from './part.ts'

/** The middle of the crankshaft, in the car. */
export const ENGINE = { x: -0.7, y: 0.14 }

/** Curved blades between a hub and a shroud. Each profile point is [x, radius], from the open end to the rim. */
function impeller(count: number, hub: readonly [number, number][], tip: readonly [number, number][], twist: number): BufferGeometry {
  const ts = hub.map((_, i) => i / (hub.length - 1))
  const line = (points: readonly [number, number][], k: 0 | 1) => spline(ts, points.map((p) => p[k]))
  const hx = line(hub, 0), hr = line(hub, 1), tx = line(tip, 0), tr = line(tip, 1)
  const rows = Array.from({ length: 15 }, (_, i): P3[] => {
    const t = i / 14
    const a = twist * (1 - (1 - t) ** 1.7)
    const point = (x: number, r: number, side: number): P3 => {
      const b = a + (side * 0.00055) / Math.max(r, 0.006)
      return [x, Math.cos(b) * r, Math.sin(b) * r]
    }
    return [point(hx(t), hr(t) - 0.001, -1), point(tx(t), tr(t), -1), point(tx(t), tr(t), 1), point(hx(t), hr(t) - 0.001, 1)]
  })
  const end = hub[hub.length - 1]
  return merge(around(skin(rows, true, true), count), lathe([[hub[0][0] + 0.006, 0], [hub[0][0] + 0.004, hub[0][1] * 0.7], ...hub, [end[0] - 0.0025, end[1]], [end[0] - 0.004, 0]], 48))
}

/** A snail-shaped housing that grows all the way round. */
function scroll(inner: number, small: number, large: number): BufferGeometry {
  const rows = Array.from({ length: 65 }, (_, i): P3[] => {
    const t = i / 64
    const r = small + (large - small) * t
    const a = t * TAU
    return Array.from({ length: 24 }, (_, k): P3 => {
      const b = (k / 24) * TAU
      const reach = inner + r * 0.85 + Math.cos(b) * r
      return [Math.sin(b) * r, Math.cos(a) * reach, Math.sin(a) * reach]
    })
  })
  return skin(rows, true, true)
}

export function buildTurbo(): Part {
  const m = materials()
  const turbo = new Part('turbo', 'Turbocharger', 'Exhaust gas spins the turbine, which shares a shaft with the compressor. That squeezes fresh air into the engine at up to 125,000 rpm.')
  const compressor = turbo.sub('compressor', 'Compressor', 'Draws air in at its middle and flings it out at the rim, several times denser.', [0.13, 0, 0])
  const turn = (part: Part): void => { part.animate = ({ turbo: angle }) => { part.spin.rotation.x = angle } }
  const cWheel = compressor.sub('compressor-wheel', 'Compressor wheel', 'Cut from one piece of aluminium. The tips of its blades go faster than sound.', [-0.02, 0, 0])
  cWheel.mesh(impeller(13, [[0.058, 0.008], [0.046, 0.011], [0.036, 0.019], [0.032, 0.04]], [[0.056, 0.029], [0.047, 0.0295], [0.0405, 0.0325], [0.0375, 0.04]], 1.25), m.aluminium)
  turn(cWheel)
  const cHousing = compressor.sub('compressor-housing', 'Compressor housing', 'Slows the fast air down, which turns its speed into pressure.', [0.09, 0, 0])
  cHousing.mesh(merge(scroll(0.042, 0.0095, 0.02).translate(0.035, 0, 0), lathe([[0.088, 0.037], [0.09, 0.04], [0.086, 0.041], [0.06, 0.034], [0.046, 0.044], [0.044, 0.041], [0.056, 0.0305], [0.088, 0.037]], 56),
    tube([[0.035, 0.06, -0.004], [0.035, 0.062, -0.04], [0.035, 0.06, -0.078]], 0.0205, { radial: 24 })), m.cast, true)
  const turbine = turbo.sub('turbine', 'Turbine', 'Takes energy from exhaust gas that would otherwise be thrown away.', [-0.13, 0, 0])
  const tWheel = turbine.sub('turbine-wheel', 'Turbine wheel', 'A nickel alloy that stays strong when it glows orange.', [0.02, 0, 0])
  tWheel.mesh(impeller(11, [[0.06, 0.008], [0.048, 0.011], [0.038, 0.018], [0.032, 0.037]], [[0.058, 0.03], [0.05, 0.0305], [0.0425, 0.032], [0.039, 0.037]], -1.1).rotateY(Math.PI), m.inconel)
  turn(tWheel)
  const tHousing = turbine.sub('turbine-housing', 'Turbine housing', 'One inlet for each bank of cylinders, so their pulses do not get in each other’s way.', [-0.09, 0, 0])
  tHousing.mesh(merge(scroll(0.039, 0.012, 0.021).translate(-0.038, 0, 0), lathe([[-0.085, 0.037], [-0.085, 0.041], [-0.056, 0.036], [-0.045, 0.044], [-0.043, 0.04], [-0.054, 0.0318], [-0.085, 0.037]], 56)), m.inconel, true)
  const core = turbo.sub('turbo-core', 'Shaft and bearings', 'Ball bearings hold a shaft as thin as a pencil, with oil and water keeping them cool.', [0, 0, 0])
  core.mesh(merge(rod(0.005, 0.1, 24)), m.steel)
  core.mesh(merge(bearing(0.0052, 0.013, 0.008).translate(0.018, 0, 0), bearing(0.0052, 0.013, 0.008).translate(-0.018, 0, 0)), m.steel)
  core.mesh(merge(lathe([[-0.03, 0.013], [-0.03, 0.036], [-0.026, 0.036], [-0.022, 0.021], [0.022, 0.021], [0.026, 0.036], [0.03, 0.036], [0.03, 0.013], [-0.03, 0.013]], 48), ring(0.004, 0.008, 0.018).rotateZ(Math.PI / 2).translate(0, 0.028, 0)), m.castDark, true)
  const gate = turbo.sub('wastegate', 'Wastegate', 'Opens to let exhaust skip the turbine when there is already enough pressure.', [0, 0.15, 0.06])
  gate.mesh(merge(rod(0.017, 0.032, 32, 0.005).rotateZ(Math.PI / 2).translate(-0.045, 0.098, 0.03), rod(0.0035, 0.04, 14).rotateZ(Math.PI / 2).translate(-0.045, 0.07, 0.03)), m.titanium)
  return turbo
}

export function buildTailpipe(): Part {
  const m = materials()
  const pipe = new Part('tailpipe', 'Tailpipe', 'One pipe out of the back. The exhaust also blows under the rear wing, which helps it work.')
  pipe.mesh(merge(tube([[-1.035, 0.4, 0], [-1.1, 0.41, 0], [-1.2, 0.46, 0], [-1.3, 0.505, 0], [-1.4, 0.545, 0], [-1.5, 0.57, 0], [-1.6, 0.582, 0], [-1.7, 0.583, 0]], 0.0505, { segments: 60, radial: 36 }), ring(0.0505, 0.057, 0.01).translate(-1.05, 0.4, 0), ring(0.0495, 0.0545, 0.014).translate(-1.7, 0.583, 0)), m.inconel)
  for (const mesh of real(pipe, 'tailpipe')) if (!Array.isArray(mesh.material) && mesh.material.name === 'redbull_detail') mesh.material = m.inconel
  return pipe
}

export function buildMotor(): Part {
  const m = materials()
  const motor = new Part('mgu-k', 'Electric motor', 'The MGU-K. It adds 350 kW, almost half of the car’s power, and turns into a generator under braking to charge the battery.')
  const M = 0.0018
  const X = 0.186
  const reach = ((48 + 61 * 2 + 16) * M) / 2
  const line = Math.atan2(-0.1647, -0.03)
  const at = (d: number): [number, number] => [Math.cos(line) * d, Math.sin(line) * d]
  const first = at(((48 + 61) * M) / 2)
  const [y, z] = at(reach)
  const idle = (c: number): number => meshAngle(c, 48, 61, line)
  const fast = (c: number): number => meshAngle(idle(c), 61, 16, line)

  const gears = motor.sub('motor-gears', 'Reduction gears', 'The motor turns three times for each turn of the crankshaft.', [0.2, 0, 0])
  const drive = gears.sub('motor-drive', 'Crank-side gear', '48 teeth, bolted to the nose of the crankshaft.', [0.05, 0, 0], [X, 0, 0])
  drive.mesh(gear(48, M, 0.006, { bore: 0.018, spokes: 8 }), m.gearSteel)
  drive.animate = ({ crank }) => { drive.spin.rotation.x = crank }
  const idler = gears.sub('motor-idler', 'Idler', '61 teeth, bridging the gap between engine and motor.', [0.1, 0, 0], [X, first[0], first[1]])
  idler.mesh(merge(gear(61, M, 0.006, { bore: 0.008, spokes: 7 }), ring(0.004, 0.008, 0.016)), m.gearGold)
  idler.animate = ({ crank }) => { idler.spin.rotation.x = idle(crank) }
  const small = gears.sub('motor-pinion', 'Motor gear', '16 teeth, on the end of the motor’s shaft.', [0.05, 0, 0], [X, y, z])
  small.mesh(gear(16, M, 0.008, { bore: 0.006 }), m.gearSteel)
  small.animate = ({ crank }) => { small.spin.rotation.x = fast(crank) }

  const rotor = motor.sub('motor-rotor', 'Rotor', 'Strong magnets inside a carbon fibre sleeve, which stops them flying apart.', [0, 0, 0], [0.08, y, z])
  rotor.mesh(merge(rod(0.0075, 0.23, 28).translate(0.012, 0, 0), rod(0.0245, 0.105, 48, 0.001)), m.steel)
  for (let i = 0; i < 2; i++) rotor.mesh(around(box(0.1, 0.0035, 0.0165, 0.001).translate(0, 0.0255, 0), 4, i * (TAU / 8)), i === 0 ? m.red : m.blue)
  rotor.animate = ({ crank }) => { rotor.spin.rotation.x = fast(crank) }
  const stator = motor.sub('motor-stator', 'Stator', 'Copper coils around iron teeth. Switching the current round them pulls the rotor along.', [-0.2, 0, 0], [0.08, y, z])
  stator.mesh(merge(ring(0.0455, 0.0515, 0.1, 60), around(box(0.1, 0.018, 0.0055, 0.001).translate(0, 0.038, 0), 12)), m.darkSteel)
  stator.mesh(around(box(0.118, 0.0115, 0.0125, 0.004).translate(0, 0.0385, 0), 12), m.copper)
  const shell = motor.sub('motor-housing', 'Housing', 'Water runs through channels in the wall to carry the heat away.', [0, -0.04, -0.2], [0.08, y, z])
  shell.mesh(merge(ring(0.0515, 0.0585, 0.135, 60), ...[0, 1, 2, 3, 4].map((i) => ring(0.058, 0.0615, 0.004, 60).translate(-0.05 + i * 0.025, 0, 0)), lathe([[0.066, 0.01], [0.066, 0.056], [0.071, 0.054], [0.071, 0.01], [0.066, 0.01]], 48),
    lathe([[-0.066, 0.01], [-0.066, 0.056], [-0.071, 0.054], [-0.071, 0.01], [-0.066, 0.01]], 48)), m.aluminium, true)
  shell.mesh(merge(...[0, 1, 2].map((i) => rod(0.008, 0.03, 20).rotateZ(Math.PI / 2).translate(-0.045 + i * 0.022, 0.066, -0.02))), m.orange)
  return motor
}

export function buildBattery(): Part {
  const m = materials()
  const C = { x: -0.16, y: 0.185 }
  const battery = new Part('battery', 'Battery', 'Sits under the fuel, the safest and lowest spot in the car. It can be charged and emptied again on every lap.')
  const tray = battery.sub('battery-tray', 'Tray', 'Carbon fibre, tested to survive a heavy crash.', [0, -0.1, 0])
  tray.mesh(merge(box(0.36, 0.01, 0.5, 0.004).translate(C.x, C.y - 0.076, 0), ...[-1, 1].flatMap((s) => [box(0.36, 0.11, 0.008, 0.003).translate(C.x, C.y - 0.02, s * 0.246), box(0.008, 0.11, 0.5, 0.003).translate(C.x + s * 0.176, C.y - 0.02, 0)])), m.carbon, true)
  const modules = battery.sub('battery-modules', 'Cell modules', 'Eight blocks of cells, all joined in a line to reach a high voltage.', [0, 0, 0])
  const cell = merge(rod(0.0094, 0.062, 14, 0.001), rod(0.0035, 0.066, 10, 0.0005)).rotateZ(Math.PI / 2)
  for (let i = 0; i < 8; i++) {
    const col = i % 4, row = Math.floor(i / 4)
    const x = C.x + (row === 0 ? 0.082 : -0.082), z = -0.174 + col * 0.116
    const block = modules.sub(`module-${i + 1}`, `Module ${i + 1}`, 'Thirty-five cells in a cooled frame. They are built for power, not for range.', [(row === 0 ? 1 : -1) * 0.09, 0.02, (col - 1.5) * 0.07])
    block.mesh(merge(...Array.from({ length: 35 }, (_, k) => cell.clone().translate(x - 0.064 + (k % 7) * 0.0213, C.y - 0.032, z - 0.044 + Math.floor(k / 7) * 0.022))), m.navy)
    block.mesh(merge(...[0, 1, 2, 3, 4].map((k) => new BoxGeometry(0.136, 0.0015, 0.008).translate(x, C.y + 0.0015, z - 0.044 + k * 0.022))), m.copper)
    block.mesh(merge(...[-1, 1].map((s) => new BoxGeometry(0.156, 0.05, 0.002).translate(x, C.y - 0.034, z + s * 0.0565)), new BoxGeometry(0.156, 0.004, 0.113).translate(x, C.y - 0.067, z)), m.aluminium)
  }
  const bars = battery.sub('busbars', 'Busbars', 'Thick copper strips that link the modules together.', [0, 0.09, 0])
  bars.mesh(merge(...Array.from({ length: 7 }, (_, i) => {
    const along = i === 3
    return box(along ? 0.18 : 0.022, 0.003, along ? 0.022 : 0.07, 0.001).translate(along ? C.x : C.x + (i < 3 ? 0.082 : -0.082), C.y + 0.0075, along ? 0.2 : -0.116 + (i % 4) * 0.116 - (i > 3 ? 0 : 0))
  })), m.copper)
  const electronics = battery.sub('electronics', 'Control electronics', 'Turns the battery’s direct current into the fast-switching current the motor needs.', [0, 0.17, 0])
  electronics.mesh(merge(box(0.15, 0.036, 0.2, 0.006).translate(C.x + 0.08, C.y + 0.03, -0.115), box(0.15, 0.036, 0.2, 0.006).translate(C.x + 0.08, C.y + 0.03, 0.115), box(0.12, 0.03, 0.4, 0.006).translate(C.x - 0.09, C.y + 0.027, 0)), m.aluminium)
  electronics.mesh(merge(...Array.from({ length: 13 }, (_, i) => [-1, 1].map((s) => new BoxGeometry(0.13, 0.008, 0.003).translate(C.x + 0.08, C.y + 0.051, s * 0.115 + (i - 6) * 0.014))).flat()), m.castDark)
  const lid = battery.sub('battery-lid', 'Lid', 'Sealed, and marked orange because what is inside can kill.', [0, 0.28, 0])
  lid.mesh(box(0.36, 0.012, 0.5, 0.005).translate(C.x, C.y + 0.066, 0), m.carbon, true)
  lid.mesh(merge(box(0.1, 0.002, 0.06, 0.0008).translate(C.x, C.y + 0.0735, 0), ...[-1, 1].map((s) => box(0.3, 0.002, 0.008, 0.0008).translate(C.x, C.y + 0.0735, s * 0.18))), m.orange)

  const cable = battery.sub('cables', 'High-voltage cables', 'Three orange cables to the motor. The lights show which way the energy flows: forwards to the battery when braking.', [-0.1, 0.04, -0.2])
  const runs = [0, 1, 2].map((i): P3[] => [[C.x - 0.17, 0.2, -0.12 - i * 0.026], [C.x - 0.23, 0.2, -0.17 - i * 0.022], [-0.5, 0.18 + i * 0.008, -0.22 - i * 0.014], [-0.6, 0.18, -0.2 - i * 0.012], [ENGINE.x + 0.035 + i * 0.022, 0.176, -0.186]])
  cable.mesh(merge(...runs.map((r) => tube(r, 0.0085))), m.orange)
  const beads: { mesh: Mesh; curve: CatmullRomCurve3; offset: number }[] = []
  for (const run of runs) {
    const curve = new CatmullRomCurve3(run.map((p) => v(...p)), false, 'catmullrom', 0.5)
    for (let i = 0; i < 3; i++) beads.push({ mesh: cable.mesh(ball(0.0115, 12), m.white), curve, offset: i / 3 })
  }
  let flow = 0, last = 0
  cable.animate = ({ time, brakeNow, turnsPerSecond }) => {
    flow += (time - last) * (brakeNow > 0.1 ? -1 : 1) * Math.min(1, turnsPerSecond * 2) * 0.6
    last = time
    for (const { mesh, curve, offset } of beads) curve.getPoint((((flow + offset) % 1) + 1) % 1, mesh.position)
  }
  return battery
}

export function buildFuel(): Part {
  const m = materials()
  const fuel = new Part('fuel', 'Fuel cell', 'Right behind the driver, at the middle of the car, so the balance stays the same as it empties.')
  const bag = fuel.sub('bladder', 'Bladder', 'Rubber and Kevlar, from the same makers as helicopter tanks. It bends in a crash instead of splitting.', [0, 0, 0])
  bag.mesh(body([[-0.33, 0.3, 0.6, 0.23, 0, 4.5], [-0.3, 0.275, 0.65, 0.26, 0, 4.5], [-0.12, 0.27, 0.67, 0.275, 0, 4.2], [0.0, 0.275, 0.65, 0.26, 0, 4.5], [0.03, 0.3, 0.6, 0.23, 0, 4.5]], { steps: 40, around: 80, caps: true }), m.bladder, true)
  const inside = fuel.sub('baffles', 'Baffles and collector', 'Walls with one-way doors keep the fuel near the pumps, even in a corner that would throw it to one side.', [0, 0.45, 0])
  const wall = (): BufferGeometry => {
    const shape = roundRect(0.42, 0.27, 0.05)
    return plate(shape, 0.003, 0.0005)
  }
  inside.mesh(merge(wall().translate(-0.22, 0.46, 0), wall().translate(-0.08, 0.46, 0), box(0.12, 0.1, 0.14, 0.02).translate(-0.15, 0.345, 0)), m.white)
  const pumps = fuel.sub('fuel-pumps', 'Lift pumps', 'Four small electric pumps fill the collector. A stronger one feeds the engine.', [0, 0.3, 0.42])
  pumps.mesh(merge(...[-1, 1].flatMap((s) => [-0.24, -0.06].map((x) => rod(0.016, 0.07, 28).rotateZ(Math.PI / 2).translate(x, 0.325, s * 0.17))), rod(0.024, 0.12, 32).translate(-0.15, 0.43, 0)), m.aluminium)
  const cap = fuel.sub('filler', 'Filler and breather', 'Filled once, before the race. Refuelling during it is not allowed.', [0, 0.2, 0])
  cap.mesh(merge(plate(roundRect(0.16, 0.16, 0.03), 0.008).rotateZ(Math.PI / 2).translate(-0.15, 0.672, 0), around(bolt(0.003, 0.012).translate(0.004, 0.068, 0), 10).rotateZ(Math.PI / 2).translate(-0.15, 0.672, 0), rod(0.028, 0.02, 32).rotateZ(Math.PI / 2).translate(-0.15, 0.684, 0)), m.red)
  return fuel
}

export function buildCooling(): Part {
  const m = materials()
  const cooling = new Part('cooling', 'Cooling', 'Air enters the sidepods and passes through these cores. Each one takes heat from something different.')
  const core = (length: number, height: number, depth: number): BufferGeometry[] => [
    merge(...Array.from({ length: Math.round(length / 0.0052) }, (_, i) => new BoxGeometry(0.0011, height, depth).translate(-length / 2 + (i + 0.5) * 0.0052, 0, 0)),
      ...Array.from({ length: Math.round(height / 0.017) }, (_, i) => new BoxGeometry(length, 0.0032, depth * 0.86).translate(0, -height / 2 + (i + 0.5) * 0.017, 0))),
    merge(...[-1, 1].map((e) => rod(0.021, height + 0.02, 24, 0.004).rotateZ(Math.PI / 2).translate(e * (length / 2 + 0.014), 0, 0)), ...[-1, 1].map((e) => box(length + 0.03, 0.005, depth + 0.004, 0.0015).translate(0, (e * height) / 2, 0))),
  ]
  for (const side of [-1, 1]) {
    const left = side < 0
    const pod = cooling.sub(left ? 'cool-left' : 'cool-right', left ? 'Left cooler pack' : 'Right cooler pack', left ? 'Cools the air squeezed by the turbo, and the battery.' : 'Cools the water and oil of the engine.', [0, 0.06, side * 0.2])
    const add = (id: string, name: string, about: string, size: [number, number, number], place: P3, out: P3): void => {
      const p = pod.sub(id, name, about, out)
      const [fins, tanks] = core(...size)
      const set = (g: BufferGeometry): BufferGeometry => g.rotateX(side * 0.62).rotateY(side * 0.16).translate(place[0], place[1], side * place[2])
      p.mesh(set(fins), m.core)
      p.mesh(set(tanks), m.aluminium)
    }
    if (left) {
      add('intercooler', 'Intercooler', 'The turbo heats air as it squeezes it. Cooling it again packs in more oxygen.', [0.46, 0.3, 0.05], [0.1, 0.375, 0.52], [0, 0, 0])
      add('ers-cooler', 'Battery cooler', 'A separate loop that keeps the battery and its electronics at an even temperature.', [0.3, 0.2, 0.034], [-0.16, 0.3, 0.5], [-0.14, 0.04, -0.14])
    } else {
      add('radiator', 'Water radiator', 'Water leaves the engine at about 120 °C, kept from boiling by pressure.', [0.46, 0.3, 0.05], [0.1, 0.375, 0.52], [0, 0, 0])
      add('oil-cooler', 'Oil cooler', 'Oil carries heat away from the pistons and bearings, where water cannot reach.', [0.3, 0.2, 0.034], [-0.16, 0.3, 0.5], [-0.14, 0.04, 0.14])
    }
  }
  const pipes = cooling.sub('cooling-pipes', 'Pipes', 'Blue brings cool liquid to the engine and red takes hot liquid away.', [0, 0.02, 0])
  for (const [material, dy] of [[m.hose, 0], [m.red, 0.05]] as const) {
    pipes.mesh(merge(...[-1, 1].map((s) => tube([[-0.14, 0.24 + dy, s * 0.5], [-0.3, 0.2 + dy, s * 0.44], [-0.44, 0.17 + dy, s * 0.36], [-0.52, 0.16 + dy, s * 0.22], [-0.56, 0.17 + dy, s * 0.13]], 0.0155, { radial: 18 }))), material)
  }
  const charge = cooling.sub('charge-pipes', 'Air pipes', 'Cold air from the box above the driver’s head goes to the turbo, then out to the intercooler and back to the engine.', [0, 0.3, 0])
  charge.mesh(merge(
    tube([[-0.06, 0.86, 0], [-0.25, 0.84, 0], [-0.55, 0.72, 0], [-0.8, 0.59, 0], [-0.885, 0.5, 0]], 0.042, { segments: 60, radial: 30 }),
    tube([[-0.925, 0.46, -0.075], [-0.9, 0.47, -0.2], [-0.7, 0.46, -0.32], [-0.4, 0.45, -0.42], [-0.16, 0.44, -0.48]], 0.027, { segments: 60, radial: 24 }),
    tube([[0.0, 0.5, -0.46], [-0.2, 0.55, -0.36], [-0.42, 0.53, -0.18], [-0.52, 0.47, -0.04]], 0.027, { segments: 50, radial: 24 }),
  ), m.carbon)
  return cooling
}
