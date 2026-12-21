/**
 * The big words behind the car. Their font can be squeezed to half its normal width or stretched to one and a half.
 * Each line always fills the window, so a letter that swells has to squash its neighbours.
 * The same words stand in every box: dark on the silver and white on the blue.
 */
const NARROW = 50, WIDE = 150
const SAMPLES = [NARROW, 100, WIDE] as const

interface Row { from: number; to: number; room: number }

export class Title {
  readonly #boxes: readonly HTMLElement[]
  readonly #lines: readonly { words: string; tall: number }[]
  /** One list of letters for each box. The first is the one that is measured. */
  readonly #copies: HTMLElement[][]
  readonly #letters: HTMLElement[]
  /** Each letter's width at the sample stretches, for a font size of 1 px. */
  #sizes: number[][] = []
  #rows: Row[] = []
  readonly #now: number[]

  /** `tall` is the most of the window's height that a line may use. */
  constructor(boxes: readonly HTMLElement[], lines: readonly { words: string; tall: number }[]) {
    this.#boxes = boxes
    this.#lines = lines
    this.#copies = boxes.map(() => [...lines.map((l) => l.words).join('')].map((letter) => {
      const span = document.createElement('span')
      span.textContent = letter === ' ' ? '\u00a0' : letter
      span.ariaHidden = 'true'
      return span
    }))
    this.#letters = this.#copies[0]
    this.#now = this.#letters.map(() => 60)
  }

  /** Call once the font is there. */
  measure(): void {
    const sheets = this.#copies.map((copy, k) => {
      let from = 0
      const rows = this.#lines.map(({ words }) => {
        const line = document.createElement('div')
        line.append(...copy.slice(from, from += words.length))
        line.style.fontSize = '100px'
        return line
      })
      this.#boxes[k].replaceChildren(...rows)
      return rows
    })
    this.#sizes = this.#letters.map(() => [])
    for (const sample of SAMPLES) {
      for (const letter of this.#letters) letter.style.fontStretch = `${sample}%`
      this.#letters.forEach((letter, i) => this.#sizes[i].push(letter.getBoundingClientRect().width / 100))
    }
    let from = 0
    this.#rows = this.#lines.map(({ words, tall }, k) => {
      const row = { from, to: from + words.length, room: 0 }
      from = row.to
      const room = sheets[0][k].clientWidth
      const size = Math.min(room / this.#total(row, () => 60), window.innerHeight * tall)
      for (const rows of sheets) rows[k].style.fontSize = `${size}px`
      row.room = room / size
      return row
    })
    this.#apply()
  }

  #width(i: number, stretch: number): number {
    const [a, b, c] = this.#sizes[i]
    return stretch < 100 ? a + ((b - a) * (stretch - NARROW)) / 50 : b + ((c - b) * (stretch - 100)) / 50
  }
  #total({ from, to }: Row, stretch: (i: number) => number): number {
    let sum = 0
    for (let i = from; i < to; i++) sum += this.#width(i, stretch(i))
    return sum
  }

  loaded(share: number): void {
    for (const copy of this.#copies) copy.forEach((letter, i) => { letter.style.setProperty('--on', String(0.12 + 0.88 * Math.min(1, Math.max(0, share * copy.length - i)))) })
  }

  /** Swells the letters near `x` (0 to 1 across the window) and leans all of them by `lean` degrees. */
  push(x: number, strength: number, lean: number, seconds: number): void {
    if (this.#sizes.length === 0) return
    const rate = 1 - Math.exp(-11 * seconds)
    for (const row of this.#rows) {
      const { from, to, room } = row
      const near = (i: number, spread: number): number => Math.exp(-(((i - from + 0.5) / (to - from) - x) ** 2) / spread)
      const want = this.#letters.map((_, i) => near(i, 0.018) * strength * 105)
      // Finds the stretch that the rest need, so that the word exactly fills its line.
      let low = -60, high = 170
      const fit = (i: number, c: number): number => Math.min(WIDE, Math.max(NARROW, c + want[i]))
      for (let k = 0; k < 18; k++) {
        const c = (low + high) / 2
        if (this.#total(row, (i) => fit(i, c)) > room) high = c
        else low = c
      }
      for (let i = from; i < to; i++) {
        this.#now[i] += (fit(i, low) - this.#now[i]) * rate
        const skew = `skewX(${(lean * near(i, 0.03)).toFixed(2)}deg)`
        for (const copy of this.#copies) copy[i].style.transform = skew
      }
    }
    this.#apply()
  }

  #apply(): void {
    for (const copy of this.#copies) copy.forEach((letter, i) => { letter.style.fontStretch = `${this.#now[i].toFixed(1)}%` })
  }
}
