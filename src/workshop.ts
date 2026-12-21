import { Vector3, type Mesh } from 'three'
import type { Part } from './car/part.ts'
import type { View } from './view.ts'

const $ = <T extends Element = HTMLElement>(selector: string): T => {
  const found = document.querySelector<T>(selector)
  if (found === null) throw new Error(`Missing ${selector}`)
  return found
}
const SVG = 'http://www.w3.org/2000/svg'

/** These face the driver. */
const FROM_BEHIND = new Set(['steering-wheel', 'wheel-body', 'wheel-controls', 'wheel-screen', 'rw-actuator', 'rain-light', 'rear-wing', 'diffuser'])

interface Label { part: Part; button: HTMLButtonElement; row: HTMLButtonElement; line: SVGPathElement; dot: SVGCircleElement; spots: Vector3[]; at: number; missed: number; right: boolean; y: number; placed: boolean }

/** The part of the page where you take the car apart yourself. */
export class Workshop {
  readonly #view: View
  readonly #root = $('#workshop')
  readonly #apart = $<HTMLInputElement>('#apart')
  #focus: Part | undefined
  #labels: Label[] = []
  #marked: Part | undefined
  #glass = false
  #straight = false
  #braking = false
  /** Seconds since the last move to another part. Labels pick their side once things have settled. */
  #since = 0
  /** The label whose anchor is checked next. */
  #turn = 0

  constructor(view: View) {
    this.#view = view
    const { motion } = view
    this.#apart.addEventListener('input', () => { this.#show() })
    const range = (id: string, set: (value: number) => void): void => {
      const input = $<HTMLInputElement>(id)
      input.addEventListener('input', () => { set(input.valueAsNumber) })
    }
    range('#pace', (n) => { motion.turnsPerSecond = n })
    // To the right on the slider is to the driver's right.
    range('#steer2', (n) => { motion.steer = -n })
    range('#bumps2', (n) => { motion.bumps = n })
    const shift = (by: number) => () => { motion.gear = Math.min(8, Math.max(1, motion.gear + by)); this.#values() }
    $('#up').addEventListener('click', shift(1))
    $('#down').addEventListener('click', shift(-1))
    const toggle = (id: string, flip: () => boolean): void => {
      const button = $(id)
      button.addEventListener('click', () => { button.ariaPressed = String(flip()) })
    }
    toggle('#glass', () => { this.#glass = !this.#glass; this.#show(); return this.#glass })
    toggle('#brake', () => { this.#braking = !this.#braking; motion.brake = this.#braking ? 1 : 0; this.#show(); return this.#braking })
    toggle('#wings', () => { this.#straight = !this.#straight; motion.straight = this.#straight ? 1 : 0; return this.#straight })
    $('#leave').addEventListener('click', () => { history.pushState(null, '', location.pathname + location.search); window.dispatchEvent(new HashChangeEvent('hashchange')) })
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || this.#focus === undefined) return
      if (this.#focus.parent === undefined) $('#leave').click()
      else go(this.#focus.parent)
    })
    this.#point()
  }

  get focus(): Part | undefined { return this.#focus }

  open(part: Part): void {
    const first = this.#focus === undefined
    this.#focus = part
    this.#since = 0
    this.#root.hidden = false
    document.documentElement.classList.add('exploring')
    $('#page').inert = true
    const { motion } = this.#view
    if (first) {
      motion.drive(false)
      motion.turnsPerSecond = 0.45
      motion.brake = motion.steer = motion.straight = 0
      motion.bumps = 0.5
      this.#braking = this.#straight = false
      for (const id of ['#brake', '#wings']) $(id).ariaPressed = 'false'
    }
    this.#mark(undefined)
    this.#view.turned.zoom = 1
    this.#apart.value = part.kids.length > 0 ? '1' : '0'
    this.#fill(part)
    this.#values()
    this.#show()
    $('#part-name').focus({ preventScroll: true })
  }

  close(): void {
    if (this.#focus === undefined) return
    this.#focus = undefined
    this.#mark(undefined)
    this.#root.hidden = true
    document.documentElement.classList.remove('exploring')
    $('#page').inert = false
    Object.assign(this.#view.turned, { yaw: 0, pitch: 0, zoom: 1 })
    const { motion } = this.#view
    motion.brake = motion.steer = motion.straight = 0
  }

  #values(): void {
    const { motion } = this.#view
    $<HTMLInputElement>('#pace').value = String(motion.turnsPerSecond)
    $<HTMLInputElement>('#steer2').value = String(-motion.steer)
    $<HTMLInputElement>('#bumps2').value = String(motion.bumps)
    $('#gear').textContent = String(motion.gear)
  }

  #show(): void {
    const part = this.#focus
    if (part === undefined) return
    const whole = part.parent === undefined
    const open: Record<string, number> = {}
    // What it came out of stays apart, so the part does not jump back home.
    for (const above of part.path) open[above.id] = above === part ? this.#apart.valueAsNumber : 1
    const small = window.innerWidth <= 960
    const bench = $('#bench').offsetHeight
    document.documentElement.style.setProperty('--bench', `${bench}px`)
    // On a phone the model stands above the list.
    const free = 1 - (bench + $('.panel').offsetHeight) / window.innerHeight
    const panel = small ? 0 : $('.panel').getBoundingClientRect().width / window.innerWidth
    this.#view.show({
      ...(whole ? {} : { only: [part.id] }), open, glass: this.#glass || (this.#braking && part.path.some((p) => p.id.startsWith('corner'))), yaw: FROM_BEHIND.has(part.id) ? 222 : 38, pitch: whole ? 24 : 20,
      ...(small ? { width: 0.92, height: free * 0.74, x: 0, y: 1 - free * 1.06 } : { width: (1 - panel) * (whole ? 0.62 : 0.5), height: 0.68, x: panel, y: 0.07 }),
    })
  }

  #fill(part: Part): void {
    $('#part-name').textContent = part.name
    $('#part-about').textContent = part.about
    $('#crumbs').replaceChildren(...part.path.slice(0, -1).map((above) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = above.name
      button.addEventListener('click', () => { go(above) })
      return button
    }))
    const has = (...ids: string[]): boolean => part.parent === undefined || part.path.some((p) => ids.includes(p.id)) || ids.includes(part.id)
    const show: Record<string, boolean> = {
      apart: part.kids.length > 0, gear: has('gearbox', 'steering-wheel'), steer: has('corner-fl', 'corner-fr', 'steering', 'differential', 'final-drive'),
      bumps: part.path.some((p) => p.id.startsWith('corner')), brake: has('corner-fl', 'corner-fr', 'corner-rl', 'corner-rr', 'battery', 'pedals', 'cell', 'rain-light'), wings: has('front', 'rear-wing'),
    }
    for (const control of document.querySelectorAll<HTMLElement>('#bench [data-for]')) control.hidden = !show[control.dataset.for ?? '']

    const lines = $('#lines')
    lines.replaceChildren()
    this.#labels = part.kids.map((kid): Label => {
      const button = document.createElement('button'), row = document.createElement('button')
      const line = document.createElementNS(SVG, 'path'), dot = document.createElementNS(SVG, 'circle')
      dot.setAttribute('r', '3')
      lines.append(line, dot)
      button.type = row.type = 'button'
      button.textContent = kid.name
      button.tabIndex = -1
      row.textContent = kid.name
      if (kid.kids.length > 0) {
        const count = document.createElement('span')
        count.textContent = `${[...kid.all()].filter((p) => p.kids.length === 0).length} parts`
        row.append(count)
      }
      for (const b of [button, row]) {
        b.addEventListener('click', () => { go(kid) })
        b.addEventListener('pointerenter', () => { this.#mark(kid) })
        b.addEventListener('pointerleave', () => { this.#mark(undefined) })
      }
      row.addEventListener('focus', () => { this.#mark(kid) })
      row.addEventListener('blur', () => { this.#mark(undefined) })
      return { part: kid, button, row, line, dot, spots: [], at: 0, missed: 0, right: true, y: 0, placed: false }
    })
    $('#labels').replaceChildren(...this.#labels.map((l) => l.button))
    $('#pieces').replaceChildren(...this.#labels.map((l) => {
      const item = document.createElement('li')
      item.append(l.row)
      return item
    }))
  }

  #mark(part: Part | undefined): void {
    if (part === this.#marked) return
    this.#marked = part
    this.#view.mark(part)
    for (const l of this.#labels) for (const el of [l.button, l.row, l.line, l.dot]) el.classList.toggle('on', l.part === part)
  }

  /** Names on both sides of the model, each tied to its part. */
  update(seconds: number): void {
    if (this.#focus === undefined || window.innerWidth <= 960) return
    this.#since += seconds
    const panel = $('.panel').getBoundingClientRect().width, right = window.innerWidth - 32
    // The blue leans, so names further down can start further left.
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
    const leftAt = (y: number): number => panel + (2.5 - (3 * y) / window.innerHeight) * rem + 18
    const spots = this.#labels.map((label) => {
      // Once the parts have all come, each name is tied to a place on its own part.
      if (this.#since > 1 && label.spots.length === 0 && label.part.shown > 0.99) label.spots = spotsOn(label.part)
      const spot = label.spots.at(label.at)
      return this.#view.project(spot === undefined ? this.#view.middle(label.part) : label.part.group.localToWorld(spot.clone()))
    })
    this.#anchor(spots)
    // Choose sides: half of the names go left, half right, with the leftmost parts on the left.
    if (this.#since < 1.4 || this.#labels.some((l) => !l.placed)) {
      const order = this.#labels.map((_, i) => i).sort((a, b) => spots[a].x - spots[b].x)
      order.forEach((i, rank) => { this.#labels[i].right = rank >= this.#labels.length / 2 })
    }
    for (const side of [false, true]) {
      const mine = this.#labels.map((l, i) => ({ l, at: spots[i] })).filter(({ l }) => l.right === side).sort((a, b) => a.at.y - b.at.y)
      const top = side ? 96 : 60, bottom = window.innerHeight - $('#bench').offsetHeight - 40
      const gap = Math.min(40, (bottom - top) / Math.max(1, mine.length))
      const ys = mine.map(({ at }) => at.y)
      for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], i === 0 ? top : ys[i - 1] + gap)
      for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i], i === ys.length - 1 ? bottom : ys[i + 1] - gap)
      mine.forEach(({ l, at }, i) => {
        const left = leftAt(ys[i])
        l.y = l.placed ? l.y + (ys[i] - l.y) * (1 - Math.exp(-9 * seconds)) : ys[i]
        l.placed = true
        l.button.classList.toggle('right', side)
        l.button.style.transform = side ? `translate(${right - window.innerWidth}px, ${l.y - 13}px)` : `translate(${left}px, ${l.y - 13}px)`
        const edge = side ? right - l.button.offsetWidth - 8 : left + l.button.offsetWidth + 8
        const bend = edge + (side ? -22 : 22)
        l.line.setAttribute('d', `M${edge} ${l.y}H${bend}L${at.x} ${at.y}`)
        l.dot.setAttribute('cx', String(at.x))
        l.dot.setAttribute('cy', String(at.y))
      })
    }
  }

  /** One label a frame: if its spot is hidden, it moves to one that can be seen. */
  #anchor(now: readonly { x: number; y: number }[]): void {
    const focus = this.#focus
    if (focus === undefined || this.#labels.length === 0 || this.#since < 1) return
    this.#turn = (this.#turn + 1) % this.#labels.length
    const label = this.#labels[this.#turn]
    const seen = ({ x, y }: { x: number; y: number }): boolean => this.#view.pick(x, y, focus) === label.part
    if (seen(now[this.#turn])) { label.missed = 0; return }
    // Teeth and spokes pass by, so one miss does not count.
    if (++label.missed < 3) return
    const found = label.spots.findIndex((spot) => seen(this.#view.project(label.part.group.localToWorld(spot.clone()))))
    if (found >= 0) label.at = found
    // Try again later if nothing of it can be seen.
    label.missed = found >= 0 ? 0 : -20
  }

  #point(): void {
    const root = this.#root
    const points = new Map<number, { x: number; y: number }>()
    let moved = 0, spread = 0
    const onModel = (event: Event): boolean => event.target === root || event.target === $('#labels')
    root.addEventListener('pointerdown', (event) => {
      if (!onModel(event)) return
      root.setPointerCapture(event.pointerId)
      points.set(event.pointerId, { x: event.clientX, y: event.clientY })
      moved = 0
    })
    root.addEventListener('pointermove', (event) => {
      const last = points.get(event.pointerId)
      if (last === undefined) {
        if (!onModel(event) || this.#focus === undefined || event.pointerType === 'touch') return
        const found = this.#view.pick(event.clientX, event.clientY, this.#focus)
        this.#mark(found === this.#focus ? undefined : found)
        root.classList.toggle('pointing', found !== undefined && found !== this.#focus)
        return
      }
      const dx = event.clientX - last.x, dy = event.clientY - last.y
      moved += Math.abs(dx) + Math.abs(dy)
      points.set(event.pointerId, { x: event.clientX, y: event.clientY })
      const { turned } = this.#view
      if (points.size === 1) {
        turned.yaw -= dx * 0.35
        turned.pitch += dy * 0.3
      } else {
        const [a, b] = [...points.values()]
        const now = Math.hypot(a.x - b.x, a.y - b.y)
        if (spread > 0) this.#zoom(spread / now)
        spread = now
      }
    })
    const end = (event: PointerEvent): void => {
      if (!points.delete(event.pointerId)) return
      spread = 0
      if (event.type === 'pointerup' && moved < 6 && this.#focus !== undefined) {
        const found = this.#view.pick(event.clientX, event.clientY, this.#focus)
        if (found !== undefined && found !== this.#focus) go(found)
      }
    }
    root.addEventListener('pointerup', end)
    root.addEventListener('pointercancel', end)
    root.addEventListener('wheel', (event) => {
      if (!onModel(event)) return
      event.preventDefault()
      this.#zoom(Math.exp(event.deltaY * 0.0012))
    }, { passive: false })
  }
  #zoom(by: number): void {
    this.#view.turned.zoom = Math.min(2.2, Math.max(0.18, this.#view.turned.zoom * by))
  }
}

/** Places on the surface of a part, the most central ones first. They stay with the part when it moves away. */
function spotsOn(part: Part): Vector3[] {
  const meshes: Mesh[] = [...part.all()].flatMap((p) => p.meshes)
  const each = Math.max(2, Math.ceil(90 / meshes.length))
  part.group.updateWorldMatrix(true, true)
  const spots: Vector3[] = []
  for (const mesh of meshes) {
    const at = mesh.geometry.getAttribute('position'), index = mesh.geometry.getIndex()
    const faces = (index?.count ?? at.count) / 3
    for (let i = 0; i < each; i++) {
      // The middle of a face is never just past an edge.
      const face = Math.floor(((i + 0.5) / each) * faces)
      const spot = new Vector3(), corner = new Vector3()
      for (let k = 0; k < 3; k++) spot.addScaledVector(corner.fromBufferAttribute(at, index?.getX(face * 3 + k) ?? face * 3 + k), 1 / 3)
      spots.push(part.group.worldToLocal(mesh.localToWorld(spot)))
    }
  }
  const middle = spots.reduce((sum, p) => sum.addScaledVector(p, 1 / spots.length), new Vector3())
  return spots.sort((a, b) => a.distanceToSquared(middle) - b.distanceToSquared(middle)).slice(0, 60)
}

export const go = (part: Part): void => { location.hash = `part/${part.id}` }
