/**
 * Magnetic buttons: [data-magnetic] elements lean toward the cursor with a
 * spring, and settle back when it leaves. Fine pointers only; nothing
 * under reduced motion.
 */
import { gsap, prefersReducedMotion } from '../lib/motion'

export function initMagnetic() {
  if (prefersReducedMotion() || !window.matchMedia('(pointer: fine)').matches) return
  document.querySelectorAll<HTMLElement>('[data-magnetic]').forEach((el) => {
    if (el.dataset.magneticReady) return
    el.dataset.magneticReady = '1'
    const x = gsap.quickTo(el, 'x', { duration: 0.45, ease: 'power3.out' })
    const y = gsap.quickTo(el, 'y', { duration: 0.45, ease: 'power3.out' })
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect()
      x((e.clientX - (r.left + r.width / 2)) * 0.3)
      y((e.clientY - (r.top + r.height / 2)) * 0.35)
    })
    el.addEventListener('pointerleave', () => {
      gsap.to(el, { x: 0, y: 0, duration: 0.7, ease: 'elastic.out(1, 0.42)' })
    })
  })
}
