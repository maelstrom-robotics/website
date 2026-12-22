/**
 * A statement that lights up word by word as you scroll through it, at your
 * own reading pace, and dims again if you go back up. Without JavaScript or
 * under reduced motion it's simply there.
 */
import { prefersReducedMotion } from '../lib/motion'

export function initSay(el: HTMLElement) {
  if (prefersReducedMotion()) return
  const text = el.textContent ?? ''
  const words = text.trim().split(/\s+/)
  // Screen readers get the sentence whole, not a list of fragments.
  const whole = document.createElement('span')
  whole.className = 'sr-only'
  whole.textContent = text
  const pieces = document.createElement('span')
  pieces.setAttribute('aria-hidden', 'true')
  const spans = words.map((w, i) => {
    const s = document.createElement('span')
    s.textContent = w
    if (i) pieces.append(' ')
    pieces.append(s)
    return s
  })
  el.replaceChildren(whole, pieces)

  const last = new Float32Array(words.length).fill(-1)
  let ticking = false
  const update = () => {
    ticking = false
    const r = el.getBoundingClientRect()
    const vh = window.innerHeight
    // Starts as the first line comes up, done by the time the last is mid-screen.
    const p = (vh * 0.86 - r.top) / (r.height + vh * 0.3)
    const front = p * (words.length + 5)
    spans.forEach((s, i) => {
      const o = Math.round(Math.min(1, Math.max(0.16, (front - i) / 5)) * 100) / 100
      if (o === last[i]) return
      last[i] = o
      s.style.opacity = String(o)
    })
  }
  update()
  window.addEventListener(
    'scroll',
    () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(update)
    },
    { passive: true },
  )
  window.addEventListener('resize', update)
}
