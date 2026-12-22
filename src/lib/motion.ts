import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'

gsap.registerPlugin(ScrollTrigger)

export { gsap, ScrollTrigger }

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

let lenis: Lenis | null = null

/** Smooth scroll driving GSAP's clock; no-op under reduced motion. */
export function initLenis(): Lenis | null {
  if (prefersReducedMotion() || lenis) return lenis
  lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1 })
  lenis.on('scroll', ScrollTrigger.update)
  gsap.ticker.add((time) => {
    lenis?.raf(time * 1000)
  })
  gsap.ticker.lagSmoothing(0)
  return lenis
}

export const getLenis = () => lenis

/** Scroll to an anchor (or the top) with the nav height accounted for. */
export function scrollToTarget(target: string | number) {
  const reduced = prefersReducedMotion()
  if (typeof target === 'number') {
    if (lenis) lenis.scrollTo(target)
    else window.scrollTo({ top: target, behavior: reduced ? 'auto' : 'smooth' })
    return
  }
  const el = document.querySelector<HTMLElement>(target)
  if (!el) return
  if (lenis) lenis.scrollTo(el, { offset: -64 })
  else window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 64, behavior: reduced ? 'auto' : 'smooth' })
  // Move focus for keyboard and screen-reader users without a second jump.
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1')
  el.focus({ preventScroll: true })
}
