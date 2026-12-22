/**
 * Lets things in as you reach them. Marks every [data-reveal] element that
 * starts below the screen as waiting, then lets it in once it's a little way
 * into view. Nothing is hidden without JavaScript or under reduced motion,
 * and whatever is already on screen at the start stays put.
 */
import { prefersReducedMotion } from '../lib/motion'

export function initReveal() {
  if (prefersReducedMotion()) return
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        io.unobserve(e.target)
        const el = e.target as HTMLElement
        el.dataset.reveal = 'in'
        // Clean up, so nothing keeps its own layer afterwards.
        setTimeout(() => (el.dataset.reveal = ''), 2200)
      }
    },
    { rootMargin: '0px 0px -10% 0px' },
  )
  const fold = window.innerHeight * 0.92
  document.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => {
    if (el.getBoundingClientRect().top < fold) return
    el.dataset.reveal = 'wait'
    io.observe(el)
  })
}
