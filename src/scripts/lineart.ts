/**
 * The task drawings (components/LineArt.astro): families of fine lines, the
 * way the logo is drawn. They move slowly while on screen and lean toward
 * the cursor; one still picture under reduced motion.
 */
import { prefersReducedMotion } from '../lib/motion'
import { Spring } from '../lib/spring'

type Draw = (c: CanvasRenderingContext2D, W: number, H: number, t: number, lean: number) => void

const noise = (i: number) => {
  const s = Math.sin(i * 127.1) * 43758.5453
  return s - Math.floor(s)
}

const ART: Record<string, Draw> = {
  /** Blades rooted along the seabed, bending together as the current passes. */
  bed(c, W, H, t, lean) {
    const n = 64
    const floor = H * 0.93
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1)
      const x = W * (0.07 + 0.86 * u)
      const mound = 0.42 + 0.58 * Math.sin(Math.PI * (0.08 + 0.84 * u)) * (0.75 + 0.25 * Math.sin(u * 9 + 0.6))
      const h = H * 0.74 * mound * (0.7 + 0.3 * noise(i))
      const wave = Math.sin(u * 7.5 - t * 0.75) * 0.6 + Math.sin(u * 15 - t * 1.05 + 1) * 0.25 + lean * 0.9
      const bend = W * 0.085 * wave
      c.globalAlpha = 0.35 + 0.6 * noise(i + 40)
      c.beginPath()
      c.moveTo(x, floor)
      c.bezierCurveTo(x, floor - h * 0.45, x + bend * 0.35, floor - h * 0.75, x + bend, floor - h)
      c.stroke()
    }
    c.globalAlpha = 0.5
    c.beginPath()
    c.moveTo(W * 0.04, floor)
    c.lineTo(W * 0.96, floor)
    c.stroke()
  },
  /** One tilted ring, turned a little for each copy, leaving an eye in the middle. */
  orbit(c, W, H, t, lean) {
    const n = 40
    const R = Math.min(W * 0.4, H * 0.44)
    c.save()
    c.translate(W / 2, H * 0.52)
    c.scale(1.16, 0.92)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI + t * 0.07 + lean * 0.35
      const breathe = 0.035 * Math.sin(t * 0.4 + i * 0.32)
      c.globalAlpha = 0.3 + 0.42 * (0.5 + 0.5 * Math.sin(a * 2 + 0.8))
      c.beginPath()
      c.ellipse(0, 0, R, R * (0.36 + breathe), a, 0, Math.PI * 2)
      c.stroke()
    }
    c.restore()
  },
  /** Down, hold, down, up: the same profile traced by a ribbon of lines. */
  dive(c, W, H, t, lean) {
    const n = 22
    const steps = 90
    const smooth = (a: number, b: number, x: number) => {
      const k = Math.min(1, Math.max(0, (x - a) / (b - a)))
      return k * k * (3 - 2 * k)
    }
    const depth = (x: number) => 0.5 * smooth(0.1, 0.3, x) + 0.5 * smooth(0.48, 0.66, x) - smooth(0.68, 0.93, x)
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1) - 0.5
      c.globalAlpha = 0.32 + 0.6 * (1 - Math.abs(u) * 1.6)
      c.beginPath()
      for (let s = 0; s <= steps; s++) {
        const x = s / steps
        const d = depth(x - u * 0.1 + lean * 0.015)
        // The ribbon closes to a thread at the hold and opens on the way.
        const open = 0.035 + 0.1 * Math.abs(Math.sin(x * 6.2 - t * 0.22 + 0.4))
        const y = H * (0.2 + d * 0.6 + u * open * 1.9)
        const px = W * (0.05 + 0.9 * x)
        if (s) c.lineTo(px, y)
        else c.moveTo(px, y)
      }
      c.stroke()
    }
  },
}

export function initLineArt(canvas: HTMLCanvasElement) {
  if (canvas.dataset.ready) return
  canvas.dataset.ready = 'true'
  const ctx = canvas.getContext('2d')
  const art = ART[canvas.dataset.lineart ?? '']
  if (!ctx || !art) return
  let W = 0
  let H = 0
  let t = 3
  const lean = new Spring(0, 0.9)
  const ink = getComputedStyle(canvas).color
  const draw = () => {
    ctx.clearRect(0, 0, W, H)
    ctx.strokeStyle = ink
    ctx.lineWidth = 1.1
    ctx.lineCap = 'round'
    art(ctx, W, H, t, lean.value)
    ctx.globalAlpha = 1
  }
  new ResizeObserver(() => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    W = canvas.clientWidth
    H = canvas.clientHeight
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    draw()
  }).observe(canvas)
  if (prefersReducedMotion()) return

  const card = canvas.parentElement!
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect()
    if (e.pointerType === 'mouse') lean.target = ((e.clientX - r.left) / r.width) * 2 - 1
  })
  card.addEventListener('pointerleave', () => (lean.target = 0))
  let raf = 0
  let last = 0
  const frame = (now: number) => {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
    last = now
    t += dt
    lean.step(dt)
    draw()
    raf = requestAnimationFrame(frame)
  }
  new IntersectionObserver(([e]) => {
    cancelAnimationFrame(raf)
    last = 0
    if (e.isIntersecting) raf = requestAnimationFrame(frame)
  }).observe(canvas)
}
