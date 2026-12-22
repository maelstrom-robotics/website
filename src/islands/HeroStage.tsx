import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import SceneBoundary from '../components/SceneBoundary'
import { useMediaQuery, usePageVisible, useReducedMotion } from '../lib/hooks'
import type { PointerState } from '../three/Vortex'
import type { HeroLayout } from '../three/HeroRov'

const HeroScene = lazy(() => import('../three/HeroScene'))

/**
 * The hero's WebGL layer. Reads the cursor (or a sideways finger drag)
 * anywhere over the hero, keeps rendering only while the hero is on
 * screen and the tab is visible, and freezes into a still frame under
 * reduced motion. A failure leaves the CSS water behind it intact.
 */
export default function HeroStage() {
  const reduced = useReducedMotion()
  // Phones and portrait tablets: float centred above the name.
  const compact = useMediaQuery('(max-width: 767px), (max-aspect-ratio: 1/1)')
  const pageVisible = usePageVisible()
  const [inView, setInView] = useState(true)
  const [ready, setReady] = useState(false)
  const [nameRight, setNameRight] = useState(0)
  const host = useRef<HTMLDivElement>(null)
  const pointer = useRef<PointerState>({ x: 0, y: 0, speed: 0 })
  const sink = useRef(0)
  const layout = useRef<HeroLayout>({ w: 0, h: 0, copyLeft: 0, copyRight: 0, titleTop: 0, titleBottom: 0 })

  useEffect(() => {
    const hero = host.current?.closest('section') as HTMLElement | null
    if (!hero) return

    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: '80px' })
    io.observe(hero)

    // Where the text sits, from layout offsets (unaffected by the intro and
    // scroll transforms), so the ROV can be placed in the open water.
    const copy = hero.querySelector<HTMLElement>('.copy')
    const title = hero.querySelector<HTMLElement>('[data-hero-title]')
    const sub = hero.querySelector<HTMLElement>('.sub')
    const measure = () => {
      if (!copy || !title || !sub) return
      const titleTop = copy.offsetTop + title.offsetTop
      layout.current = {
        w: hero.clientWidth,
        h: hero.clientHeight,
        copyLeft: copy.offsetLeft + title.offsetLeft,
        copyRight: copy.offsetLeft + Math.max(sub.offsetLeft + sub.offsetWidth, 0),
        titleTop,
        titleBottom: titleTop + title.offsetHeight,
      }
      // Right edge of the name: "MAELSTROM" is 5.45em wide at rest (worked out,
      // not measured, because the name is still changing width as it arrives).
      setNameRight(layout.current.copyLeft + parseFloat(getComputedStyle(title).fontSize) * 5.45)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(hero)
    document.fonts?.ready.then(measure)

    let lastX = 0
    let lastY = 0
    let lastT = performance.now()
    let touching = false
    const move = (clientX: number, clientY: number) => {
      const r = hero.getBoundingClientRect()
      const x = ((clientX - r.left) / r.width) * 2 - 1
      const y = ((clientY - r.top) / r.height) * 2 - 1
      const now = performance.now()
      const dt = Math.max(16, now - lastT)
      const v = Math.hypot(clientX - lastX, clientY - lastY) / dt
      lastX = clientX
      lastY = clientY
      lastT = now
      pointer.current.x = Math.max(-1, Math.min(1, x))
      pointer.current.y = Math.max(-1, Math.min(1, y))
      pointer.current.speed = Math.min(1, pointer.current.speed * 0.6 + v * 0.35)
    }
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      move(e.clientX, e.clientY)
    }
    const onTouchStart = (e: TouchEvent) => {
      touching = true
      const t = e.touches[0]
      lastX = t.clientX
      lastY = t.clientY
    }
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0]
      if (t) move(t.clientX, t.clientY)
    }
    const onTouchEnd = () => (touching = false)

    // Speed decays when the cursor rests; on touch screens with no finger
    // down, a slow current keeps the water moving on its own.
    let raf = 0
    const start = performance.now()
    const idle = () => {
      pointer.current.speed *= 0.94
      if (!touching && window.matchMedia('(pointer: coarse)').matches) {
        const t = (performance.now() - start) / 1000
        pointer.current.x += (Math.sin(t * 0.21) * 0.6 - pointer.current.x) * 0.01
        pointer.current.y += (Math.cos(t * 0.17) * 0.35 - pointer.current.y) * 0.01
      }
      // Sink: how far the hero has scrolled away (0 → 1).
      const r = hero.getBoundingClientRect()
      sink.current = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)))
      raf = requestAnimationFrame(idle)
    }
    raf = requestAnimationFrame(idle)

    window.addEventListener('pointermove', onPointer, { passive: true })
    hero.addEventListener('touchstart', onTouchStart, { passive: true })
    hero.addEventListener('touchmove', onTouchMove, { passive: true })
    hero.addEventListener('touchend', onTouchEnd, { passive: true })
    return () => {
      io.disconnect()
      ro.disconnect()
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onPointer)
      hero.removeEventListener('touchstart', onTouchStart)
      hero.removeEventListener('touchmove', onTouchMove)
      hero.removeEventListener('touchend', onTouchEnd)
    }
  }, [])

  const onReady = useCallback(() => setReady(true), [])
  // Reduced motion: render on demand only — a still, handsome frame.
  const frameloop = reduced ? 'demand' : inView && pageVisible ? 'always' : 'never'

  return (
    <div ref={host} className="hero-gl" data-ready={ready ? 'true' : 'false'}>
      <SceneBoundary fallback={null}>
        <Suspense fallback={null}>
          <HeroScene frameloop={frameloop} animate={!reduced} compact={compact} pointer={pointer} sink={sink} layout={layout} nameRight={nameRight} onReady={onReady} />
        </Suspense>
      </SceneBoundary>
    </div>
  )
}
