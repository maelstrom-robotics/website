/**
 * Decode effect (Den of Wolves' scramble, adapted): characters cycle
 * through glyphs and settle left-to-right into the real text, like a
 * packet arriving. The final text is the element's own content, so
 * nothing is lost without JS or under reduced motion.
 */
const GLYPHS = '0123456789:.-_/#ABCDEFKMTUVkpa°'

export function scramble(el: HTMLElement, seconds = 1.2) {
  const target = el.textContent ?? ''
  el.setAttribute('aria-label', target)
  const start = performance.now()
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / (seconds * 1000))
    const settled = Math.floor(t * target.length)
    let out = target.slice(0, settled)
    for (let i = settled; i < target.length; i++) {
      out += target[i] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0]
    }
    el.textContent = out
    if (t < 1) requestAnimationFrame(step)
    else {
      el.textContent = target
      el.removeAttribute('aria-label')
    }
  }
  requestAnimationFrame(step)
}
