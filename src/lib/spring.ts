/**
 * Springs, described by two numbers: `response` is how quickly it gets there
 * (seconds), `damping` is how much it overshoots (1 = not at all).
 *
 * A spring always sets off from where it is, at the speed it's already
 * going. So it can be caught, reversed or sent somewhere else at any moment
 * without a jump, which a fixed-length animation can't do.
 */
export class Spring {
  value: number
  target: number
  velocity = 0
  response: number
  damping: number

  constructor(value: number, response = 0.4, damping = 1) {
    this.value = value
    this.target = value
    this.response = response
    this.damping = damping
  }

  /** Move `dt` seconds along. Exact at any frame rate, so slow phones don't wobble. */
  step(dt: number) {
    const w = (2 * Math.PI) / this.response
    const x = this.value - this.target
    const v = this.velocity
    if (this.damping >= 1) {
      const c = v + w * x
      const e = Math.exp(-w * dt)
      this.value = this.target + (x + c * dt) * e
      this.velocity = (v - w * c * dt) * e
    } else {
      const z = this.damping
      const wd = w * Math.sqrt(1 - z * z)
      const e = Math.exp(-z * w * dt)
      const cos = Math.cos(wd * dt)
      const sin = Math.sin(wd * dt)
      const b = (v + z * w * x) / wd
      this.value = this.target + e * (x * cos + b * sin)
      this.velocity = e * (v * cos - (z * w * b + wd * x) * sin)
    }
    return this.value
  }

  /** Go straight there, standing still. */
  jump(value: number) {
    this.value = this.target = value
    this.velocity = 0
  }

  resting(within = 0.001) {
    return Math.abs(this.value - this.target) < within && Math.abs(this.velocity) < within * 10
  }
}

/** Where something let go at this speed would come to rest (units per second in, units out). */
export const project = (velocity: number, rate = 0.998) => ((velocity / 1000) * rate) / (1 - rate)

/** Past an edge, follow less and less: resistance instead of a wall. */
export const rubberband = (over: number, size: number, c = 0.55) => (over * size * c) / (size + c * Math.abs(over))

/** Keep `v` within [min, max], giving softly beyond them. */
export function soften(v: number, min: number, max: number) {
  const size = max - min
  if (v < min) return min + rubberband(v - min, size)
  if (v > max) return max + rubberband(v - max, size)
  return v
}

/** Recent positions of a finger or cursor, for its speed when it lets go. */
export class Tracker {
  private samples: { x: number; y: number; t: number }[] = []
  add(x: number, y: number, t = performance.now()) {
    this.samples.push({ x, y, t })
    while (this.samples.length > 2 && t - this.samples[0].t > 100) this.samples.shift()
  }
  clear() {
    this.samples.length = 0
  }
  /** px per second. Zero if it was held still before letting go. */
  velocity(now = performance.now()) {
    const a = this.samples[0]
    const b = this.samples[this.samples.length - 1]
    if (!a || !b || a === b || now - b.t > 70) return { x: 0, y: 0 }
    const dt = Math.max(8, b.t - a.t) / 1000
    return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt }
  }
}

/**
 * Run springs outside React and three.js until they settle. Returns `wake`:
 * call it after changing a target.
 */
export function runSprings(springs: Spring[], draw: () => void, onRest?: () => void) {
  let raf = 0
  let last = 0
  const frame = (now: number) => {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60)
    last = now
    springs.forEach((s) => s.step(dt))
    const done = springs.every((s) => s.resting())
    if (done) springs.forEach((s) => s.jump(s.target))
    draw()
    if (done) {
      raf = 0
      last = 0
      onRest?.()
    } else raf = requestAnimationFrame(frame)
  }
  return () => {
    if (!raf) raf = requestAnimationFrame(frame)
  }
}
