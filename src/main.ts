import '@fontsource-variable/anybody/wdth.css'
import '@fontsource-variable/archivo/wdth.css'
import './style.css'
import { Vector3 } from 'three'
import { buildCar } from './car/index.ts'
import { FIRING_ORDER, GEARS } from './car/motion.ts'
import { Dock } from './dock.ts'
import { Title } from './title.ts'
import { View, type Shot } from './view.ts'
import { Workshop } from './workshop.ts'

const $ = <T extends Element = HTMLElement>(selector: string): T => {
  const found = document.querySelector<T>(selector)
  if (found === null) throw new Error(`Missing ${selector}`)
  return found
}
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = (n: number, low = 0, high = 1): number => Math.min(high, Math.max(low, n))
const smooth = (from: number, to: number, n: number): number => {
  const t = clamp((n - from) / (to - from))
  return t * t * (3 - 2 * t)
}

const titleLight = $('#title-light')
const title = new Title([$('#title'), titleLight], [{ words: 'RedBull', tall: 0.315 }, { words: 'racing F1', tall: 0.165 }])
await Promise.all(['900 80px', '400 80px'].flatMap((style) => [document.fonts.load(`${style} 'Anybody Variable'`), document.fonts.load(`${style} 'Archivo Variable'`)]))
title.measure()
title.loaded(0)

const car = await buildCar(async (done) => {
  title.loaded(done)
  await new Promise((resolve) => setTimeout(resolve))
}).catch((error: unknown) => {
  $('.lead').textContent = 'The car did not load. Check your connection, then reload the page.'
  throw error
})
const view = new View($<HTMLCanvasElement>('#stage'), car)
const { motion } = view
const workshop = new Workshop(view)
$('#count').textContent = String(view.stats.parts)

/* What the car does in each section. `p` is how far through the section the reader is, from 0 to 1. */
const narrow = (): boolean => window.innerWidth <= 960
const beside = (shot: Omit<Shot, 'width' | 'height'> & Partial<Shot>, width = 0.52, height = 0.66): Shot =>
  narrow() ? { ...shot, width: 0.9, height: window.innerHeight < 740 ? 0.18 : 0.28, x: 0, y: 0.48 } : { width, height, x: 0.38, y: 0.02, ...shot }
let peeking = false
const shots: Record<string, (p: number) => Shot> = {
  hero: (p) => ({ yaw: (narrow() ? 62 : 40) - 10 * p, pitch: 6, width: narrow() ? 0.98 : 0.82, height: 0.6, x: narrow() ? 0 : 0.03, y: narrow() ? -0.12 : -0.28, glass: peeking }),
  systems: (p) => {
    const apart = smooth(0.02, 0.8, p)
    return { yaw: 40 - 18 * p, pitch: 10 + 12 * apart, width: narrow() ? 0.94 : 0.67, height: narrow() ? 0.4 : 0.74, x: narrow() ? 0 : 0.31, y: narrow() ? 0.42 : -0.02, open: { car: apart } }
  },
  engine: (p) => {
    const apart = smooth(0.45, 0.9, p)
    return beside({ only: ['v6'], open: { car: 1, power: 1, v6: apart }, glass: apart < 0.15, yaw: 52 - 24 * p, pitch: 14, y: 0.2 }, 0.5, 0.58)
  },
  gearbox: (p) => {
    const apart = smooth(0.45, 0.9, p)
    return beside({ only: ['gearbox'], open: { car: 1, gearbox: apart * 0.8 }, glass: apart < 0.15, yaw: 24 - 20 * p, pitch: 16, y: 0.2 }, 0.52, 0.52)
  },
  hybrid: (p) => {
    const apart = smooth(0.5, 0.9, p)
    return beside({ only: ['battery', 'mgu-k', 'crankshaft'], open: { battery: apart, 'mgu-k': apart * 0.7 }, glass: true, yaw: 205 - 25 * p, pitch: 24 })
  },
  wheel: (p) => {
    const apart = smooth(0.45, 0.9, p)
    return beside({ only: ['corner-fr'], open: { car: 1, 'corner-fr': apart }, glass: motion.brakeNow > 0.3, yaw: 35 + 20 * p, pitch: 12 })
  },
  air: (p) => narrow()
    ? { yaw: 58 + 60 * p, pitch: 9, width: 1.05, height: 0.4, y: 0.42, air: true }
    : { yaw: 52 + 74 * p, pitch: 9, width: 0.62, height: 0.62, x: 0.36, y: 0, air: true },
  end: () => ({ yaw: 142, pitch: 10, width: narrow() ? 0.94 : 0.55, height: narrow() ? 0.3 : 0.6, x: narrow() ? 0 : 0.42, y: narrow() ? 0.56 : 0 }),
}

const sections = [...document.querySelectorAll<HTMLElement>('[data-shot]')]
const nav = $('.bar nav')
const links = new Map([...document.querySelectorAll<HTMLAnchorElement>('.bar nav a')].map((a) => [a.hash.slice(1), a]))
let current = ''
let scrolled = true
/** What the machine does where no lap is running. Each section shows its own part at a speed that suits it. */
function idle(): void {
  if (motion.driving) return
  motion.brake = motion.steer = motion.straight = 0
  motion.bumps = current === 'wheel' ? $<HTMLInputElement>('#bumps').valueAsNumber : 0.35
  $<HTMLInputElement>('#steer').value = '0'
  if (current === 'hero' || current === 'end') {
    motion.turnsPerSecond = 0
    if (arriving === 0) motion.gear = motion.drum = 1
  } else if (current === 'hybrid' || current === 'wheel') {
    // Fast enough for the brakes to have something to do.
    motion.gear = 5
    motion.turnsPerSecond = 1.1
  }
  else motion.turnsPerSecond = current === 'engine' ? $<HTMLInputElement>('#speed').valueAsNumber : 0.5
}
/** The section behind the middle of the window decides what is shown. */
function choose(): void {
  const height = window.innerHeight
  let at = sections[0]
  for (const section of sections) if (section.getBoundingClientRect().top < height * 0.5) at = section
  const box = at.getBoundingClientRect()
  const name = at.dataset.shot ?? 'hero'
  const p = clamp(-box.top / Math.max(1, name === 'hero' ? height / 2 : box.height - height))
  const fade = 1 - smooth(0.06, 0.42, window.scrollY / height)
  document.body.style.setProperty('--fade', fade.toFixed(3))
  document.body.classList.toggle('gone', fade < 0.02)
  if (name !== current) {
    current = name
    document.body.dataset.at = name
    for (const section of sections) section.classList.toggle('here', section === at)
    for (const [id, link] of links) {
      if (id !== at.id) { link.removeAttribute('aria-current'); continue }
      link.setAttribute('aria-current', 'true')
      nav.scrollTo({ left: link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2 })
    }
    Object.assign(view.turned, { yaw: 0, pitch: 0, zoom: 1 })
    idle()
  }
  view.show(shots[name](p))
}

/* The car drives in, and then out on to the lap. */
const FAR = -19
let arriving = calm ? 0 : FAR
let speed = 0
let lastNose = 0.5
view.rig.position.x = arriving
motion.gear = motion.drum = 1
motion.turnsPerSecond = 0

// Also for people who asked for less motion: then it only moves when they press this.
$('#drive').addEventListener('click', () => {
  motion.drive(false)
  arriving = FAR
  speed = 0
})
/** The viewer takes over from the lap. */
const takeOver = (): void => { motion.drive(false) }
const dock = new Dock(motion, () => {
  arriving = 0
  motion.rolling = undefined
  view.rig.position.x = 0
  motion.drive(!motion.driving)
  if (!motion.driving) idle()
})

function drive(seconds: number): void {
  const before = arriving
  if (arriving < 0) {
    // A steady run, then hard on the brakes.
    const wanted = arriving < -5 ? 11 : Math.sqrt(Math.max(0, -arriving * 24)) + 0.05
    speed += (Math.min(11, wanted) - speed) * (1 - Math.exp(-14 * seconds))
    arriving = Math.min(0, arriving + speed * seconds)
    if (arriving > -0.004) {
      arriving = 0
      speed = 0
      motion.rolling = undefined
      motion.brake = 0
      if (calm) idle()
      else motion.drive(true)
      view.rig.position.x = 0
      return
    }
  }
  speed = (arriving - before) / Math.max(seconds, 0.001)
  view.rig.position.x = arriving
  motion.brake = arriving > -5 ? 1 : 0
  motion.rolling = Math.max(0, speed)
}

/** The car leans with its speed, pedals and steering, and the camera gives way a little. */
function lean(seconds: number): void {
  const ease = 1 - Math.exp(-6 * seconds)
  const { rig, sway } = view
  const whole = current === 'hero' || current === 'air' || current === 'end'
  const on = whole && workshop.focus === undefined ? 1 : 0
  rig.rotation.z += (on * (motion.throttleNow * 0.0025 * (motion.driving ? 1 : 0) - motion.brakeNow * 0.009) - rig.rotation.z) * ease
  rig.rotation.x += (on * -motion.steerNow * 0.009 - rig.rotation.x) * ease
  const free = calm || !motion.driving ? 0 : on
  sway.yaw += (free * motion.steerNow * 3.5 - sway.yaw) * ease * 0.4
  sway.zoom += (1 + free * (motion.kmh / 345 - 0.6) * 0.05 - sway.zoom) * ease * 0.3
}

const nose = new Vector3()
function pushTitle(seconds: number): void {
  // The nose points at the letters it pushes, so turning the car moves the bulge along the word.
  nose.set(view.rig.position.x + 1.9, 0.5, 0)
  const x = clamp(view.project(nose).x / window.innerWidth, -0.4, 1.4)
  const rush = clamp((x - lastNose) / Math.max(seconds, 0.004) / 2.4, -1, 1)
  lastNose = x
  title.push(x, 0.5 + 0.5 * Math.abs(rush), -13 * rush, seconds)
}

/* Firing order. */
const order = $('#order')
const cylinders = FIRING_ORDER.map((number) => {
  const item = document.createElement('li')
  item.append(String(number))
  const stroke = document.createElement('small')
  item.append(stroke)
  order.append(item)
  return { item, stroke, index: number - 1 }
})
const speedInput = $<HTMLInputElement>('#speed')
speedInput.addEventListener('input', () => { takeOver(); motion.turnsPerSecond = speedInput.valueAsNumber })
const write = (id: string, text: string): void => { const el = $(id); if (el.textContent !== text) el.textContent = text }
function fire(): void {
  if (motion.driving) speedInput.value = String(motion.turnsPerSecond)
  write('#rpm', `${(Math.round((motion.turnsPerSecond * 125 * 60) / 50) * 50).toLocaleString('en')} rpm`)
  for (const { item, stroke, index } of cylinders) {
    const cycle = motion.cycle(index)
    const heat = cycle < 180 ? Math.exp(-cycle / 80) : cycle > 690 ? (cycle - 690) / 30 : 0
    item.style.setProperty('--fire', heat.toFixed(3))
    item.classList.toggle('hot', cycle < 180)
    const name = motion.stroke(index)
    if (stroke.textContent !== name) stroke.textContent = name
  }
}

/* Gears. */
const gearButtons = GEARS.map((_, i) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = String(i + 1)
  button.ariaLabel = `Gear ${i + 1}`
  button.addEventListener('click', () => {
    takeOver()
    if (motion.turnsPerSecond < 0.3) motion.turnsPerSecond = 0.5
    motion.gear = i + 1
  })
  $('#gears').append(button)
  return button
})
let toldGear = 0
function stretchGears(): void {
  gearButtons.forEach((button, i) => { button.style.setProperty('--on', clamp(1 - Math.abs(motion.drum - (i + 1))).toFixed(3)) })
  const { gear } = motion
  if (gear === toldGear) return
  toldGear = gear
  gearButtons.forEach((button, i) => { button.ariaPressed = String(i + 1 === gear) })
  const [a, b] = GEARS[gear - 1]
  const turns = b / a
  $('#ratio').textContent = turns >= 1
    ? `In gear ${gear}, ${a} teeth turn ${b}. The engine turns ${turns.toFixed(2)} times for each turn of the shaft, which adds force.`
    : `In gear ${gear}, ${a} teeth turn ${b}. The shaft turns ${(1 / turns).toFixed(2)} times for each turn of the engine, which adds speed.`
}

/* Electric power. */
function flow(): void {
  const { power } = motion
  write('#kw', String(Math.round(Math.abs(power) / 5) * 5))
  write('#way', power < -5 ? 'kW into the battery' : 'kW to the wheels')
  $('#flow').classList.toggle('in', power < -5)
}

/* Controls in the story. */
const steer = $<HTMLInputElement>('#steer'), bumps = $<HTMLInputElement>('#bumps')
steer.addEventListener('input', () => { takeOver(); motion.steer = -steer.valueAsNumber })
bumps.addEventListener('input', () => { takeOver(); motion.bumps = bumps.valueAsNumber })
function wheelSliders(): void {
  if (!motion.driving) return
  steer.value = String(-motion.steerNow)
  bumps.value = String(motion.bumps)
}
const wing = { bend: $('#wing-bend'), straight: $('#wing-straight') }
wing.bend.addEventListener('click', () => { takeOver(); motion.straight = 0 })
wing.straight.addEventListener('click', () => { takeOver(); motion.straight = 1 })
function wings(): void {
  const flat = motion.straight > 0.5
  wing.straight.ariaPressed = String(flat)
  wing.bend.ariaPressed = String(!flat)
}
for (const button of document.querySelectorAll<HTMLElement>('[data-hold-brake]')) {
  const hold = (on: boolean) => (event: Event): void => {
    if (event instanceof KeyboardEvent && (event.repeat || (event.key !== ' ' && event.key !== 'Enter'))) return
    if (motion.held === on) return
    motion.held = on
    motion.brake = on ? 1 : 0
    button.ariaPressed = String(on)
    // The car is slower now. It picks up speed again.
    if (!on && !motion.driving) idle()
  }
  button.addEventListener('pointerdown', (event) => { button.setPointerCapture(event.pointerId) })
  for (const type of ['pointerdown', 'keydown']) button.addEventListener(type, hold(true))
  for (const type of ['pointerup', 'pointercancel', 'keyup', 'blur']) button.addEventListener(type, hold(false))
}
for (const link of document.querySelectorAll<HTMLElement>('[data-peek]')) {
  const peek = (on: boolean) => (): void => {
    peeking = on && current === 'hero'
    view.mark(peeking ? view.part(link.dataset.peek ?? '') : undefined)
    scrolled = true
  }
  for (const type of ['pointerenter', 'focus']) link.addEventListener(type, peek(true))
  for (const type of ['pointerleave', 'blur', 'click']) link.addEventListener(type, peek(false))
}

/* Drag anywhere on the page to turn the model. */
let drag: { x: number; y: number } | undefined
$('#page').addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || (event.target as Element).closest('a, button, input, label, p') !== null) return
  drag = { x: event.clientX, y: event.clientY }
  document.documentElement.classList.add('dragging')
})
window.addEventListener('pointermove', (event) => {
  if (drag === undefined) return
  view.turned.yaw -= (event.clientX - drag.x) * 0.35
  if (event.pointerType !== 'touch') view.turned.pitch = clamp(view.turned.pitch + (event.clientY - drag.y) * 0.2, -30, 55)
  drag = { x: event.clientX, y: event.clientY }
})
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { drag = undefined; document.documentElement.classList.remove('dragging') })

/* The words of a section stay put while the page scrolls, so the Tab key has to bring its section along. */
for (const section of sections) section.addEventListener('focusin', () => { if (section.dataset.shot !== current) section.scrollIntoView() })

let wasDriving = !calm
let cameFrom: Element | null = null
function route(): void {
  const id = /^#part\/([\w-]+)$/.exec(location.hash)?.[1]
  const part = id === undefined ? undefined : view.parts.get(id)
  if (part === undefined) {
    if (workshop.focus !== undefined) {
      workshop.close()
      if (wasDriving) motion.drive(true)
      if (cameFrom instanceof HTMLElement && cameFrom !== document.body) cameFrom.focus({ preventScroll: true })
      else $('.bar .button').focus({ preventScroll: true })
    }
    current = ''
    scrolled = true
  } else {
    if (workshop.focus === undefined && dock.seen) {
      wasDriving = motion.driving || arriving < 0
      cameFrom = document.activeElement
    }
    arriving = 0
    motion.rolling = undefined
    view.rig.position.x = 0
    workshop.open(part)
  }
}
window.addEventListener('hashchange', route)
window.addEventListener('popstate', route)
window.addEventListener('scroll', () => { scrolled = true }, { passive: true })
window.addEventListener('resize', () => {
  view.resize()
  title.measure()
  scrolled = true
  if (workshop.focus !== undefined) workshop.open(workshop.focus)
})

choose()
stretchGears()
view.settle()
route()
if (workshop.focus !== undefined) view.settle()

let wasBraking = false
let last = performance.now()
function frame(now: number): void {
  // The first frame can carry a time from before the car was built.
  const seconds = clamp((now - last) / 1000, 0, 0.05)
  last = Math.max(last, now)
  const exploring = workshop.focus !== undefined
  if (!exploring) {
    if (scrolled) {
      scrolled = false
      choose()
    }
    if (arriving < 0) drive(seconds)
    const braking = motion.brakeNow > 0.3
    if (braking !== wasBraking) {
      wasBraking = braking
      if (current === 'wheel') scrolled = true
    }
    if (current === 'engine') fire()
    if (current === 'gearbox') stretchGears()
    if (current === 'hybrid') flow()
    if (current === 'wheel') wheelSliders()
    if (current === 'air') wings()
    dock.update(seconds)
  }
  lean(seconds)
  view.update(seconds)
  if (exploring) workshop.update(seconds)
  else if (current === 'hero') pushTitle(seconds)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

if (import.meta.env.DEV) Object.assign(window, { stripdown: { view, car, motion } })
