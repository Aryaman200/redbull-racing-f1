import { buildBodywork, buildFloor, buildFrontWing, buildRearWing } from './aero.ts'
import { buildCell, buildMirrors, buildNose } from './chassis.ts'
import { buildCorner } from './corners.ts'
import { buildEngine } from './engine.ts'
import { buildGearbox } from './gearbox.ts'
import { ENGINE, buildBattery, buildCooling, buildFuel, buildMotor, buildTailpipe, buildTurbo } from './hybrid.ts'
import { loadModel } from './model.ts'
import { Part } from './part.ts'

/** The whole car. Building it takes a moment, so `step` is called between systems to let the page breathe. */
export async function buildCar(step: (done: number) => Promise<void>): Promise<Part> {
  await loadModel((share) => { void step(share * 0.6) })
  const car = new Part('car', 'The whole car', 'Pick any part to take it apart.')

  const power = new Part('power', 'Power unit', 'A 1.6 litre V6 with a turbo and an electric motor. Under the 2026 rules the fuel and the battery each give about half of the power.')
  const jobs: (() => void)[] = [
    () => {
      const front = car.sub('front', 'Nose and front wing', 'Comes off as one piece. A team can swap it in a pit stop in under ten seconds.', [1.05, 0.12, 0])
      front.add(buildNose(), [-0.05, 0.34, 0])
      front.add(buildFrontWing(), [0.25, 0, 0])
    },
    () => car.add(buildCell(), [0.42, 0.62, 0]),
    () => {
      const bodywork = car.add(buildBodywork(), [-0.1, 1.52, 0])
      bodywork.add(buildMirrors(), [0.3, 0.3, 0])
    },
    () => car.add(buildFloor(), [0, 0, 0]),
    () => { power.add(buildEngine(), [0, 0, 0], [ENGINE.x, ENGINE.y, 0]) },
    () => {
      power.add(buildTurbo(), [-0.1, 0.3, 0], [-0.96, 0.4, 0])
      power.add(buildMotor(), [0.05, 0, -0.35], [ENGINE.x, ENGINE.y, 0])
      power.add(buildTailpipe(), [-0.2, 0.16, 0])
      car.add(power, [-0.32, 0.62, 0])
    },
    () => car.add(buildBattery(), [0.12, 0.33, 0]),
    () => car.add(buildFuel(), [-0.14, 0.84, 0], [-0.06, 0, 0]),
    () => car.add(buildCooling(), [0, 0.34, 0]),
    () => car.add(buildGearbox(), [-0.95, 0.5, 0]),
    ...([[true, -1], [true, 1], [false, -1], [false, 1]] as const).map(([front, side]) => () => { car.add(buildCorner(front, side), [front ? 0.3 : -0.55, front ? 0.05 : 0.02, side * (front ? 0.72 : 0.85)]) }),
    () => car.add(buildRearWing(), [-1.3, 0.28, 0]),
  ]
  for (const [i, job] of jobs.entries()) {
    job()
    await step(0.6 + (0.4 * (i + 1)) / jobs.length)
  }
  return car
}
