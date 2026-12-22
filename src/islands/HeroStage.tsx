import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import SceneBoundary from '../components/SceneBoundary'
import { useFrameloop, useOnScreen, useReducedMotion } from '../lib/hooks'
import type { Pointer } from '../three/HeroScene'

const HeroScene = lazy(() => import('../three/HeroScene'))

/**
 * Both robots, side by side in the space the page leaves for them. They lean
 * toward the cursor (or a finger moving sideways) from anywhere in the hero.
 * Draws only while on screen; a still picture under reduced motion. If it
 * fails, the rest of the hero is unaffected.
 */
export default function HeroStage() {
  const reduced = useReducedMotion()
  const { ref: host, visible } = useOnScreen<HTMLDivElement>()
  const frameloop = useFrameloop(visible)
  const [ready, setReady] = useState(false)
  const pointer = useRef<Pointer>({ x: 0, y: 0 })
  const sink = useRef(0)

  useEffect(() => {
    const hero = host.current?.closest<HTMLElement>('[data-hero]')
    if (!hero) return
    const aim = (x: number, y: number) => {
      const r = hero.getBoundingClientRect()
      pointer.current.x = Math.max(-1, Math.min(1, ((x - r.left) / r.width) * 2 - 1))
      pointer.current.y = Math.max(-1, Math.min(1, ((y - r.top) / r.height) * 2 - 1))
    }
    const move = (e: PointerEvent) => e.pointerType !== 'touch' && aim(e.clientX, e.clientY)
    const touch = (e: TouchEvent) => aim(e.touches[0].clientX, e.touches[0].clientY)
    const rest = () => (pointer.current = { x: 0, y: 0 })
    const scroll = () => (sink.current = Math.min(1, Math.max(0, window.scrollY / Math.max(1, hero.offsetHeight))))
    scroll()
    hero.addEventListener('pointermove', move, { passive: true })
    hero.addEventListener('pointerleave', rest)
    hero.addEventListener('touchmove', touch, { passive: true })
    hero.addEventListener('touchend', rest)
    window.addEventListener('scroll', scroll, { passive: true })
    return () => {
      hero.removeEventListener('pointermove', move)
      hero.removeEventListener('pointerleave', rest)
      hero.removeEventListener('touchmove', touch)
      hero.removeEventListener('touchend', rest)
      window.removeEventListener('scroll', scroll)
    }
  }, [host])

  const onReady = useCallback(() => {
    setReady(true)
    host.current?.closest<HTMLElement>('[data-hero-stage]')?.setAttribute('data-ready', 'true') // the caption waits for this
  }, [host])
  return (
    <div ref={host} className="hero-gl" data-ready={ready}>
      <SceneBoundary fallback={null}>
        <Suspense fallback={null}>
          <HeroScene frameloop={frameloop} animate={!reduced} pointer={pointer} sink={sink} onReady={onReady} />
        </Suspense>
      </SceneBoundary>
    </div>
  )
}
