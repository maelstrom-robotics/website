import Lenis from 'lenis'

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

let lenis: Lenis | null = null

/** Smooth scrolling for mouse wheels; the browser's own under reduced motion and on touch screens. */
export function initLenis(): Lenis | null {
  if (prefersReducedMotion() || lenis) return lenis
  // Smooths a mouse wheel's steps without trailing behind the hand.
  lenis = new Lenis({ lerp: 0.15, autoRaf: true })
  return lenis
}

export const getLenis = () => lenis

/** Scroll to an anchor (or the top). Where it stops is up to the target's own scroll-margin-top (CSS). */
export function scrollToTarget(target: string | number) {
  const reduced = prefersReducedMotion()
  // Sets off quickly and settles gently; a new click redirects it mid-way.
  const glide = { duration: 1.1, easing: (t: number) => 1 - Math.pow(1 - t, 4) }
  if (typeof target === 'number') {
    if (lenis) lenis.scrollTo(target, glide)
    else window.scrollTo({ top: target, behavior: reduced ? 'auto' : 'smooth' })
    return
  }
  const el = document.querySelector<HTMLElement>(target)
  if (!el) return
  if (lenis) lenis.scrollTo(el, glide)
  else el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' })
  // Move focus for keyboard and screen-reader users without a second jump.
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1')
  el.focus({ preventScroll: true })
}
