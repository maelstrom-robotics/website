import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from './motion'

/** Live media-query hook for prefers-reduced-motion. */
export function useReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)', prefersReducedMotion())
}

export function useMediaQuery(query: string, initial = false): boolean {
  const [match, setMatch] = useState(() => (typeof window === 'undefined' ? initial : window.matchMedia(query).matches))
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatch(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return match
}

/** Whether an element is on screen, and whether it has come anywhere near it yet. */
export function useOnScreen<T extends Element>(near = '400px') {
  const ref = useRef<T | null>(null)
  const [state, setState] = useState({ near: false, visible: false })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const a = new IntersectionObserver(([e]) => e.isIntersecting && setState((s) => (s.near ? s : { ...s, near: true })), { rootMargin: near })
    const b = new IntersectionObserver(([e]) => setState((s) => ({ ...s, visible: e.isIntersecting })), { rootMargin: '40px' })
    a.observe(el)
    b.observe(el)
    return () => {
      a.disconnect()
      b.disconnect()
    }
  }, [near])
  return { ref, ...state }
}

/** True only while the tab is visible (hidden tabs suspend rAF). */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(typeof document === 'undefined' ? true : !document.hidden)
  useEffect(() => {
    const onVis = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  return visible
}

/**
 * When a 3D view should draw: all the time while it's on screen in a visible
 * tab, never otherwise, and only when something changes under reduced motion.
 */
export function useFrameloop(visible: boolean): 'always' | 'never' | 'demand' {
  const reduced = useReducedMotion()
  const page = usePageVisible()
  return reduced ? 'demand' : visible && page ? 'always' : 'never'
}
