/**
 * Pressure headings: each heading arrives spread out and light, then its
 * letters press together to their resting spacing and weight.
 * Final state is authored in the CSS and markup, so no-JS and
 * reduced-motion visitors simply see the finished heading.
 */
import { gsap, ScrollTrigger, prefersReducedMotion } from '../lib/motion'

export function initPressHeadings() {
  if (prefersReducedMotion()) return
  document.querySelectorAll<HTMLElement>('[data-press]').forEach((h) => {
    if (h.dataset.pressReady) return
    h.dataset.pressReady = '1'
    const lines = h.querySelectorAll<HTMLElement>('.press-inner')
    const { fontWeight } = getComputedStyle(h)
    const track = getComputedStyle(h).getPropertyValue('--track').trim()
    gsap.set(h, { '--track': '0.3em', fontWeight: 300 })
    gsap.set(lines, { yPercent: 108 })
    ScrollTrigger.create({
      trigger: h,
      start: 'top 90%',
      once: true,
      onEnter: () => {
        gsap
          .timeline()
          .to(lines, { yPercent: 0, duration: 0.95, ease: 'expo.out', stagger: 0.09 })
          .to(h, { '--track': track, fontWeight, duration: 1.25, ease: 'expo.out' }, 0.12)
      },
    })
  })
}
