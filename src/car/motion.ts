import { braking, makeLap, pull } from './lap.ts'

/** Everything that moves in the car follows from these few numbers, so every system always agrees. */

/** Teeth on the input and output gear of each of the eight speeds. Each pair adds up to 48, so all fit the same two shafts. */
export const GEARS = [[13, 35], [16, 32], [18, 30], [20, 28], [22, 26], [24, 24], [26, 22], [27, 21]] as const
/** Bevel pinion and crown wheel. */
export const FINAL = [13, 37] as const

const TAU = Math.PI * 2
/** Order and timing of the sparks, in degrees of crank turn. Cylinders 1 to 3 are the left bank, 4 to 6 the right. */
export const FIRES_AT = [0, 240, 480, 90, 330, 570] as const
export const FIRING_ORDER = [1, 4, 2, 5, 3, 6] as const

/** Turns per second on the screen at full speed. The real engine turns about 200 times a second, so this is 125 times slower. */
export const SLOW = 1.6

export type Stroke = 'power' | 'exhaust' | 'intake' | 'compression'
const STROKES: readonly Stroke[] = ['power', 'exhaust', 'intake', 'compression']

export class Motion {
  /** Set by the viewer. */
  turnsPerSecond = 0.7
  gear = 1
  steer = 0
  brake = 0
  /** 0 is the cornering setting of the wings, 1 the low-drag one. */
  straight = 0
  /** How hard the springs work. */
  bumps = 0.35

  /** On a lap the car drives itself: speed, gear, pedals, steering and wings all come from the road. */
  readonly lap = makeLap()
  driving = false
  /** Metres from the start line. */
  distance = 0
  /** Seconds since the start line. */
  lapTime = 0
  /** Set while the viewer holds the brake, also on a lap. */
  held = false
  /** Metres per second over the floor while the car drives in. The wheels then roll with the floor. */
  rolling: number | undefined

  /** What the dials show. `revs` is a share of the highest engine speed. */
  kmh = 0
  revs = 0.35
  throttleNow = 0
  /** How full the battery is, 0..1, and the power going into (below 0) or out of it, in kW. */
  charge = 0.72
  power = 0
  /** The brake discs: quick to glow, slow to cool. */
  heat = 0
  #speed = 0
  #sinceShift = 1

  /** Everything below follows. Angles are in radians. */
  time = 0
  crank = 0
  /** The gear as the shift drum turns: between two whole numbers during a shift. */
  drum = 1
  mainShaft = 0
  crown = 0
  readonly wheels = { left: 0, right: 0 }
  roll = 0
  turbo = 0
  wheel = 0
  steerNow = 0
  brakeNow = 0
  straightNow = 0

  /** How fast the car goes in a gear, in km/h, at the highest engine speed. */
  topOf(gear: number): number {
    const [a, b] = GEARS[gear - 1]
    return ((a / b) / (GEARS[7][0] / GEARS[7][1])) * 355
  }

  /** Starts or goes on with the lap. */
  drive(on: boolean): void {
    if (on === this.driving) return
    this.driving = on
    if (on) this.#speed = Math.min(this.lap.speed(this.distance), Math.max(3, this.kmh / 3.6))
    else { this.steer = 0; this.straight = 0; this.brake = 0 }
  }

  /** One step along the road. The driver wants to go as fast as the road allows. */
  #follow(seconds: number): void {
    const { lap } = this
    const limit = lap.speed(this.distance), soon = lap.speed(this.distance + this.#speed * 0.12)
    const slow = this.held || this.#speed > soon + 0.4
    if (slow) this.#speed = Math.max(this.held ? 4 : soon, this.#speed - braking(this.#speed) * seconds)
    else this.#speed = Math.min(limit, this.#speed + pull(this.#speed) * seconds)
    this.distance += this.#speed * seconds
    this.lapTime += seconds
    if (this.distance >= lap.length) { this.distance -= lap.length; this.lapTime = 0 }
    const bend = lap.bend(this.distance + this.#speed * 0.1)
    this.brake = slow ? 1 : 0
    // To the right is below 0, as for the steering slider.
    this.steer = Math.max(-1, Math.min(1, -bend * 42))
    this.straight = !slow && this.#speed > 58 && Math.abs(bend) < 0.0016 ? 1 : 0
    this.bumps = 0.25 + this.#speed / 110
    this.kmh = this.#speed * 3.6
    this.#sinceShift += seconds
    const share = this.kmh / this.topOf(this.gear)
    if (this.#sinceShift > 0.28) {
      if (share > 0.965 && this.gear < 8) { this.gear++; this.#sinceShift = 0 } else if (this.gear > 1 && this.kmh / this.topOf(this.gear - 1) < 0.86) { this.gear--; this.#sinceShift = 0 }
    }
    this.turnsPerSecond = Math.min(1.05, share) * SLOW
  }

  advance(seconds: number): void {
    this.time += seconds
    if (this.driving) this.#follow(seconds)
    else if (this.rolling !== undefined) {
      this.gear = 1
      this.kmh = this.rolling * 3.6
      this.turnsPerSecond = Math.max(0.2, this.kmh / this.topOf(1)) * SLOW
    } else if (this.held) {
      this.brake = 1
      this.turnsPerSecond = Math.max(0, this.turnsPerSecond - 0.4 * seconds)
    }
    const ease = (now: number, goal: number, rate: number): number => now + (goal - now) * (1 - Math.exp(-seconds * rate))
    this.steerNow = ease(this.steerNow, this.steer, 7)
    this.brakeNow = ease(this.brakeNow, this.brake, 8)
    this.straightNow = ease(this.straightNow, this.straight, 5)
    this.revs = ease(this.revs, Math.min(1, this.turnsPerSecond / SLOW), 10)
    if (!this.driving && this.rolling === undefined) this.kmh = ease(this.kmh, this.revs * this.topOf(this.gear), 4)
    this.throttleNow = ease(this.throttleNow, this.brake > 0 ? 0 : this.driving ? 1 : Math.min(1, this.revs * 1.1), 9)
    const moving = Math.min(1, this.kmh / 60)
    this.heat = this.brakeNow > 0.3 && this.revs > 0.02 ? ease(this.heat, 1, 2.6) : ease(this.heat, 0, 0.55)
    this.power = (this.throttleNow * (1 - 0.35 * this.straightNow) - this.brakeNow * 1.15) * 350 * moving
    this.power = Math.max(-350, Math.min(350, this.power))
    // A lap empties and fills it a few times over.
    this.charge = Math.min(0.97, Math.max(0.08, this.charge - (this.power / 350) * seconds * (this.power < 0 ? 0.075 : 0.021)))
    const gap = Math.min(8, Math.max(1, this.gear)) - this.drum
    this.drum += Math.sign(gap) * Math.min(Math.abs(gap), seconds * (this.driving ? 6 : 2.6))

    const turn = this.turnsPerSecond * TAU * seconds
    this.crank += turn
    const main = turn * this.ratio
    this.mainShaft -= main
    const crown = this.rolling === undefined ? (main * FINAL[0]) / FINAL[1] : (this.rolling / 0.355) * seconds
    this.crown += crown
    // In a corner the outside wheels travel further, and the differential lets them.
    const difference = this.steerNow * 0.22
    this.wheels.left += crown * (1 - difference)
    this.wheels.right += crown * (1 + difference)
    this.roll += crown
    this.turbo += turn * 5.3
    this.wheel = this.steerNow * 1.5
  }

  /** Turns of the main shaft per turn of the engine. Slides from one gear to the next during a shift. */
  get ratio(): number {
    const low = Math.floor(this.drum)
    const t = this.drum - low
    const of = (gear: number): number => {
      const [a, b] = GEARS[Math.min(8, Math.max(1, gear)) - 1]
      return a / b
    }
    return of(low) * (1 - t) + of(low + 1) * t
  }

  /** Degrees since cylinder `index` (0 to 5) last fired, 0 to 720. */
  cycle(index: number): number {
    const degrees = (this.crank / TAU) * 360 - FIRES_AT[index]
    return ((degrees % 720) + 720) % 720
  }

  stroke(index: number): Stroke {
    return STROKES[Math.floor(this.cycle(index) / 180)]
  }

  /** Height of a wheel over the road, in metres. Each corner has its own bumps. */
  bump(corner: number): number {
    const t = this.time * 2.1 + corner * 1.7
    return this.bumps * (0.010 * Math.sin(t) + 0.006 * Math.sin(t * 2.3 + corner))
  }
}
