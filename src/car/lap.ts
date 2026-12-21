/**
 * A made-up circuit, and how fast a car can go round it. The speed at each point follows from the bend there,
 * from how hard the car can brake before the next bend and from how hard it can pull out of the last one.
 */

/** Points on the middle of the road, in metres. The car goes through them in this order. */
const CORNERS: readonly [number, number][] = [
  [0, 0], [420, -8], [780, 0], [930, 60], [925, 190], [810, 235], [690, 205], [590, 250], [560, 380], [640, 480], [790, 500], [880, 590], [840, 720],
  [690, 745], [470, 700], [250, 640], [120, 560], [140, 440], [290, 380], [330, 270], [240, 190], [60, 215], [-130, 250], [-260, 190], [-270, 60], [-170, 5],
]
const COUNT = 900
/** Metres per second. */
const TOP = 96

export interface Lap {
  /** Metres all the way round. */
  length: number
  /** The road, for drawing a map. */
  points: readonly (readonly [number, number])[]
  /** At a distance from the start: the highest speed, and how much the road bends (1 over the radius, to the right is above 0). */
  speed: (at: number) => number
  bend: (at: number) => number
  place: (at: number) => [number, number]
}

/** How hard the car pulls at a speed, after the air has taken its share. */
export const pull = (v: number): number => Math.min(13, 1000 / Math.max(v, 8)) - 0.00105 * v * v
export const braking = (v: number): number => 16 + 0.0042 * v * v

export function makeLap(): Lap {
  const n = CORNERS.length
  const raw: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => CORNERS[(i + k + n) % n])
    for (let s = 0; s < 60; s++) {
      const t = s / 60
      const at = (k: 0 | 1): number => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)
      raw.push([at(0), at(1)])
    }
  }
  // Evenly spaced along the road.
  const far = [0]
  for (let i = 1; i <= raw.length; i++) far.push(far[i - 1] + Math.hypot(raw[i % raw.length][0] - raw[i - 1][0], raw[i % raw.length][1] - raw[i - 1][1]))
  const length = far[raw.length], gap = length / COUNT
  const points: [number, number][] = []
  for (let i = 0, k = 0; i < COUNT; i++) {
    while (far[k + 1] < i * gap) k++
    const t = (i * gap - far[k]) / (far[k + 1] - far[k]), p = raw[k], q = raw[(k + 1) % raw.length]
    points.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
  }
  const around = (i: number): number => ((i % COUNT) + COUNT) % COUNT
  const sharp = points.map((p, i) => {
    const a = points[around(i - 2)], b = points[around(i + 2)]
    let turn = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0])
    if (turn > Math.PI) turn -= Math.PI * 2
    if (turn < -Math.PI) turn += Math.PI * 2
    return turn / (gap * 2)
  })
  const bends = sharp.map((_, i) => [-4, -3, -2, -1, 0, 1, 2, 3, 4].reduce((sum, k) => sum + sharp[around(i + k)] / 9, 0))
  // Sideways grip grows with speed, because the wings push harder.
  const speeds = bends.map((k) => Math.min(TOP, Math.sqrt(12 / Math.max(0.0001, Math.abs(k) - 0.0038))))
  for (let i = COUNT * 2; i > 0; i--) {
    const here = around(i - 1), next = speeds[around(i)]
    speeds[here] = Math.min(speeds[here], Math.sqrt(next * next + 2 * braking(next) * gap))
  }
  const read = (list: readonly number[]) => (at: number): number => {
    const f = (((at / gap) % COUNT) + COUNT) % COUNT, i = Math.floor(f)
    return list[i] + (list[around(i + 1)] - list[i]) * (f - i)
  }
  const xs = read(points.map((p) => p[0])), ys = read(points.map((p) => p[1]))
  return { length, points, speed: read(speeds), bend: read(bends), place: (at) => [xs(at), ys(at)] }
}
