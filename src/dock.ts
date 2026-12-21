import type { Motion } from './car/motion.ts'

const $ = <T extends Element = HTMLElement>(selector: string): T => {
  const found = document.querySelector<T>(selector)
  if (found === null) throw new Error(`Missing ${selector}`)
  return found
}
const SVG = 'http://www.w3.org/2000/svg'

/** The strip along the bottom: where the car is on its lap, and what it is doing there. */
export class Dock {
  readonly #motion: Motion
  readonly #lights: HTMLElement[]
  readonly #dot: SVGCircleElement
  readonly #done: SVGPathElement
  readonly #length: number
  readonly #button = $('#lap')
  #said = ''
  #since = 9
  /** Whether the page itself has been on screen yet. */
  seen = false

  constructor(motion: Motion, press: () => void) {
    this.#motion = motion
    this.#lights = Array.from({ length: 30 }, () => document.createElement('i'))
    $('#lights').append(...this.#lights)
    const { points } = motion.lap
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1])
    const left = Math.min(...xs), top = Math.min(...ys)
    const map = $<SVGSVGElement>('#map')
    map.setAttribute('viewBox', `${left - 30} ${top - 30} ${Math.max(...xs) - left + 60} ${Math.max(...ys) - top + 60}`)
    const road = `M${points.filter((_, i) => i % 4 === 0).map((p) => `${p[0].toFixed(0)} ${p[1].toFixed(0)}`).join('L')}Z`
    const path = (): SVGPathElement => {
      const el = document.createElementNS(SVG, 'path')
      el.setAttribute('d', road)
      map.append(el)
      return el
    }
    path()
    this.#done = path()
    this.#done.classList.add('done')
    this.#length = this.#done.getTotalLength()
    this.#done.style.strokeDasharray = String(this.#length)
    this.#dot = document.createElementNS(SVG, 'circle')
    this.#dot.setAttribute('r', '34')
    map.append(this.#dot)
    this.#button.addEventListener('click', press)
  }

  #text(id: string, text: string): void {
    const el = $(id)
    if (el.textContent !== text) el.textContent = text
  }

  #say(): string {
    const { driving, rolling, brakeNow, straightNow, throttleNow, steerNow, kmh, lapTime } = this.#motion
    if (rolling !== undefined) return 'Driving in, ready for a lap.'
    if (brakeNow > 0.5 && kmh > 20) return driving ? 'Braking. The discs glow and the motor charges the battery.' : 'Braking. The motor charges the battery.'
    if (!driving) return kmh < 5 ? 'Standing still. Drive a lap to see every system work together.' : 'You have control. Every page shows the same car.'
    if (lapTime < 3) return 'Across the line for a new lap.'
    if (straightNow > 0.6) return 'Flat out, with the wings laid flat.'
    if (Math.abs(steerNow) > 0.25) return `${steerNow > 0 ? 'Left' : 'Right'} bend. The outer wheels turn faster.`
    return throttleNow > 0.6 ? 'On the throttle. The battery adds up to 350 kW.' : 'Off the pedals.'
  }

  update(seconds: number): void {
    const m = this.#motion
    this.seen = true
    const lit = Math.round(Math.min(1, Math.max(0, (m.revs - 0.5) / 0.47)) * 30)
    this.#lights.forEach((light, i) => { light.classList.toggle('on', i < lit) })
    this.#text('#d-gear', String(Math.round(m.drum)))
    this.#text('#d-speed', String(Math.round(m.kmh)))
    for (const [id, n] of [['#d-throttle', m.throttleNow], ['#d-brake', m.brakeNow], ['#d-battery', m.charge]] as const) $(id).style.setProperty('--n', n.toFixed(3))
    const [x, y] = m.lap.place(m.distance)
    this.#dot.setAttribute('cx', x.toFixed(1))
    this.#dot.setAttribute('cy', y.toFixed(1))
    this.#done.style.strokeDashoffset = String(this.#length * (1 - m.distance / m.lap.length))
    const on = String(m.driving)
    if (this.#button.ariaPressed !== on) {
      this.#button.ariaPressed = on
      this.#button.textContent = m.driving ? 'Pause the lap' : m.distance > 0 ? 'Carry on' : 'Drive a lap'
    }
    // A line stays long enough to read, but never while the pedals say something else.
    this.#since += seconds
    const say = this.#say()
    const turned = say.startsWith('Braking') !== this.#said.startsWith('Braking')
    if (say !== this.#said && this.#since > (turned ? 0.25 : 1.6)) {
      this.#since = 0
      this.#said = say
      this.#text('#say', say)
    }
  }
}
