/**
 * The current: the logo's ribbon of fine lines, let loose behind the float.
 * Same construction as the logo (about 18 lines that spread, cross at a
 * knot and spread again), with the knots travelling slowly downstream. It
 * bends toward the cursor and runs faster when the water is stirred.
 *
 * Plain 2D canvas with no libraries, so it's moving in the first frame,
 * before the 3D arrives. Paused off screen and in hidden tabs; one still
 * frame under reduced motion.
 */
import { prefersReducedMotion } from '../lib/motion'

export function initCurrent(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  const hero = canvas.closest<HTMLElement>('section')
  if (!ctx || !hero) return
  const reduced = prefersReducedMotion()
  let W = 0
  let H = 0
  let compact = false
  let textTop = 0
  let flow = 0
  const at = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, stir: 0, speed: 0 }

  const size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    W = hero.clientWidth
    H = hero.clientHeight
    // Same rule as the 3D scene: float centred on phones and portrait.
    compact = W < 768 || W <= H
    const title = hero.querySelector<HTMLElement>('[data-hero-title]')
    textTop = title ? title.offsetTop + (title.offsetParent as HTMLElement).offsetTop : H
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  const draw = () => {
    ctx.clearRect(0, 0, W, H)
    ctx.strokeStyle = '#000'
    ctx.lineWidth = 1
    const lines = compact ? 13 : 19
    const steps = 64
    const cx = compact ? W * 0.56 : W * 0.77
    const spread = compact ? W * 0.7 : Math.min(W * 0.36, H * 0.72)
    const sway = compact ? W * 0.1 : W * 0.05
    for (let i = 0; i < lines; i++) {
      const u = i / (lines - 1) - 0.5
      ctx.beginPath()
      for (let s = 0; s <= steps; s++) {
        const t = s / steps
        const y = (t * 1.24 - 0.12) * H
        // Line i's twist runs a little behind its neighbour's, so knots are
        // woven rather than pinched to a point.
        const twist = Math.sin(t * 6.6 - flow * 0.32 + u * 1.15 + 0.7)
        const spine = Math.sin(t * 4.1 - flow * 0.17) * sway + (0.5 - t) * W * 0.12
        // The cursor pushes the lines nearest its height.
        const near = Math.exp(-Math.pow((y / H) * 2 - 1 - at.y, 2) * 2.2)
        const x = cx + spine + u * spread * twist * (0.72 + 0.28 * Math.cos(t * 5 + flow * 0.11)) + at.x * near * W * 0.045
        const yy = y + u * spread * 0.34 * Math.cos(t * 6.6 - flow * 0.32 + 0.4)
        if (s) ctx.lineTo(x, yy)
        else ctx.moveTo(x, yy)
      }
      ctx.stroke()
    }
    // Phones and portrait: the lines fade out before they reach the name.
    if (compact) {
      const g = ctx.createLinearGradient(0, textTop - H * 0.16, 0, textTop - 6)
      g.addColorStop(0, 'rgba(0,0,0,0)')
      g.addColorStop(1, '#000')
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = g
      ctx.fillRect(0, textTop - H * 0.16, W, H)
      ctx.globalCompositeOperation = 'source-over'
    }
  }

  size()
  draw()
  new ResizeObserver(() => {
    size()
    draw()
  }).observe(hero)
  if (reduced) return

  let lx = 0
  let ly = 0
  window.addEventListener(
    'pointermove',
    (e) => {
      const r = hero.getBoundingClientRect()
      at.tx = ((e.clientX - r.left) / r.width) * 2 - 1
      at.ty = ((e.clientY - r.top) / r.height) * 2 - 1
      at.speed = Math.min(1, at.speed + Math.hypot(e.clientX - lx, e.clientY - ly) * 0.004)
      lx = e.clientX
      ly = e.clientY
    },
    { passive: true },
  )

  let raf = 0
  let last = 0
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016)
    last = now
    at.vx += (18 * (at.tx - at.x) - 7 * at.vx) * dt
    at.vy += (18 * (at.ty - at.y) - 7 * at.vy) * dt
    at.x += at.vx * dt
    at.y += at.vy * dt
    at.speed *= 0.95
    at.stir += (at.speed - at.stir) * Math.min(1, dt * 3)
    flow += dt * (1 + at.stir * 3.5)
    draw()
    raf = requestAnimationFrame(frame)
  }
  new IntersectionObserver(([e]) => {
    cancelAnimationFrame(raf)
    if (e.isIntersecting) raf = requestAnimationFrame(frame)
  }).observe(hero)
}
