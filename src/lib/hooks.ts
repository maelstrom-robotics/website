import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { gsap, prefersReducedMotion } from './motion'

/** Live media-query hook for prefers-reduced-motion. */
export function useReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)', prefersReducedMotion())
}

export function useMediaQuery(query: string, initial = false): boolean {
  const [match, setMatch] = useState(() =>
    typeof window === 'undefined' ? initial : window.matchMedia(query).matches,
  )
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatch(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return match
}

/** Scoped GSAP context with automatic cleanup (StrictMode-safe). */
export function useGsap<T extends HTMLElement = HTMLDivElement>(
  fn: (ctx: gsap.Context) => void,
  deps: unknown[] = [],
) {
  const scope = useRef<T | null>(null)
  useLayoutEffect(() => {
    // gsap.context wants the element itself, not the ref object —
    // otherwise "Invalid scope" warnings and silently unbound tweens.
    const ctx = gsap.context((self) => fn(self), scope.current ?? undefined)
    return () => ctx.revert()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return scope
}

/** True while the element is anywhere near the viewport. */
export function useNearViewport<T extends Element>(margin = '200px') {
  const ref = useRef<T | null>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: margin })
    io.observe(el)
    return () => io.disconnect()
  }, [margin])
  return { ref, near }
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
