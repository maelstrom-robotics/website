/**
 * The current: the logo's ribbon of fine lines, let loose behind the robots.
 * Same construction as the logo (about 18 lines that spread, cross at a
 * knot and spread again), with the knots travelling slowly downstream. It
 * bends toward the cursor and runs faster when the water is stirred.
 *
 * Plain 2D canvas with no libraries, so it's moving in the first frame,
 * before the 3D arrives. Paused off screen and in hidden tabs; one still
 * frame under reduced motion.
 */
import { prefersReducedMotion } from '../lib/motion'
import { Spring } from '../lib/spring'

export function initCurrent(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  const hero = canvas.closest<HTMLElement>('section')
  const stage = hero?.querySelector<HTMLElement>('[data-hero-stage]')
  if (!ctx || !hero || !stage) return
  const reduced = prefersReducedMotion()
  let W = 0
  let H = 0
  // Where the robots are: the ribbon runs behind them. On phones it keeps to
  // the gap between the name and the words; elsewhere it runs top to bottom.
  let box = { x: 0, top: 0, bottom: 0, w: 0, tall: false }
  let ink: CanvasGradient
  let flow = 0
  let speed = 0
  let stir = 0
  const lean = new Spring(0, 1.4)
  const height = new Spring(0, 1.4)

  const size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    W = hero.clientWidth
    H = hero.clientHeight
    const h = hero.getBoundingClientRect()
    const s = stage.getBoundingClientRect()
    const tall = s.height > h.height * 0.55
    box = { x: s.left - h.left + s.width / 2, top: tall ? 0 : s.top - h.top, bottom: s.bottom - h.top, w: s.width, tall }
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    // The lines are drawn in an ink that thins out at both ends, so they
    // never run under the menu or the words.
    const span = box.bottom - box.top
    ink = ctx.createLinearGradient(0, box.top, 0, box.bottom)
    const stops: [number, number][] = box.tall ? [[52 / span, 0], [150 / span, 1], [0.8, 1], [0.98, 0]] : [[0, 0], [0.18, 1], [0.7, 1], [0.96, 0]]
    for (const [at, a] of stops) ink.addColorStop(Math.min(1, Math.max(0, at)), `rgba(0, 0, 0, ${a * 0.62})`)
  }

  const draw = () => {
    ctx.clearRect(0, 0, W, H)
    ctx.strokeStyle = ink
    ctx.lineWidth = 0.9
    const { tall } = box
    const span = box.bottom - box.top
    const lines = tall ? 19 : 14
    const steps = 72
    const spread = Math.min(box.w * (tall ? 0.72 : 0.9), span * (tall ? 0.66 : 1))
    const sway = box.w * 0.1
    for (let i = 0; i < lines; i++) {
      const u = i / (lines - 1) - 0.5
      ctx.beginPath()
      for (let s = 0; s <= steps; s++) {
        const t = s / steps
        const y = box.top + (t * 1.24 - 0.12) * span
        // Line i's twist runs a little behind its neighbour's, so knots are
        // woven rather than pinched to a point.
        const twist = Math.sin(t * 6.6 - flow * 0.32 + u * 1.15 + 0.7)
        const spine = Math.sin(t * 4.1 - flow * 0.17) * sway + (0.5 - t) * box.w * 0.24
        // The cursor pushes the lines nearest its height.
        const near = Math.exp(-Math.pow((y / H) * 2 - 1 - height.value, 2) * 2.2)
        const x = box.x + spine + u * spread * twist * (0.72 + 0.28 * Math.cos(t * 5 + flow * 0.11)) + lean.value * near * box.w * 0.08
        const yy = y + u * spread * 0.34 * Math.cos(t * 6.6 - flow * 0.32 + 0.4)
        if (s) ctx.lineTo(x, yy)
        else ctx.moveTo(x, yy)
      }
      ctx.stroke()
    }
  }

  size()
  draw()
  new ResizeObserver(() => {
    size()
    draw()
  }).observe(hero)
  document.fonts?.ready.then(() => {
    size()
    draw()
  })
  if (reduced) return

  let lx = 0
  let ly = 0
  hero.addEventListener(
    'pointermove',
    (e) => {
      const r = hero.getBoundingClientRect()
      lean.target = ((e.clientX - r.left) / r.width) * 2 - 1
      height.target = ((e.clientY - r.top) / r.height) * 2 - 1
      speed = Math.min(1, speed + Math.hypot(e.clientX - lx, e.clientY - ly) * 0.003)
      lx = e.clientX
      ly = e.clientY
    },
    { passive: true },
  )
  hero.addEventListener('pointerleave', () => (lean.target = 0))

  let raf = 0
  let last = 0
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016)
    last = now
    lean.step(dt)
    height.step(dt)
    speed *= Math.exp(-3 * dt)
    stir += (speed - stir) * Math.min(1, dt * 3)
    flow += dt * (1 + stir * 3)
    draw()
    raf = requestAnimationFrame(frame)
  }
  new IntersectionObserver(([e]) => {
    cancelAnimationFrame(raf)
    if (e.isIntersecting) raf = requestAnimationFrame(frame)
  }).observe(hero)
}
