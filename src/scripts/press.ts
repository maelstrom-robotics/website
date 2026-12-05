/**
 * Pressure headings: each heading arrives wide and light, then compresses
 * to its resting width — narrower the deeper it sits on the page.
 * Final state is authored in the markup (style="--wdth:…"), so no-JS and
 * reduced-motion visitors simply see the finished heading.
 */
import { gsap, ScrollTrigger, prefersReducedMotion } from '../lib/motion'

export function initPressHeadings() {
  if (prefersReducedMotion()) return
  document.querySelectorAll<HTMLElement>('[data-press]').forEach((h) => {
    if (h.dataset.pressReady) return
    h.dataset.pressReady = '1'
    const final = Number(h.dataset.wdth ?? 72)
    const lines = h.querySelectorAll<HTMLElement>('.press-inner')
    gsap.set(h, { '--wdth': Math.min(125, final + 36), fontWeight: 320 })
    gsap.set(lines, { yPercent: 108 })
    ScrollTrigger.create({
      trigger: h,
      start: 'top 90%',
      once: true,
      onEnter: () => {
        gsap
          .timeline()
          .to(lines, { yPercent: 0, duration: 0.95, ease: 'expo.out', stagger: 0.09 })
          .to(h, { '--wdth': final, fontWeight: 860, duration: 1.25, ease: 'expo.out' }, 0.12)
      },
    })
  })
}
