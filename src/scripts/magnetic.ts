/**
 * [data-magnetic] buttons lean a little toward the cursor, like iPad's
 * pointer settling onto a button. Critically damped springs: they come back
 * without wobbling. Fine pointers only; nothing under reduced motion.
 */
import { prefersReducedMotion } from '../lib/motion'
import { runSprings, Spring } from '../lib/spring'

export function initMagnetic() {
  if (prefersReducedMotion() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
  document.querySelectorAll<HTMLElement>('[data-magnetic]').forEach((el) => {
    const x = new Spring(0, 0.35)
    const y = new Spring(0, 0.35)
    // `translate`, not `transform`: the press effect owns that one.
    const wake = runSprings([x, y], () => (el.style.translate = x.value || y.value ? `${x.value.toFixed(2)}px ${y.value.toFixed(2)}px` : ''))
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect()
      x.target = (e.clientX - (r.left + r.width / 2 - x.value)) * 0.14
      y.target = (e.clientY - (r.top + r.height / 2 - y.value)) * 0.2
      wake()
    })
    el.addEventListener('pointerleave', () => {
      x.target = y.target = 0
      wake()
    })
  })
}
