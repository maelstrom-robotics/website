import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import SceneBoundary from '../components/SceneBoundary'
import { useNearViewport, usePageVisible, useReducedMotion } from '../lib/hooks'

const RovScene = lazy(() => import('../three/RovScene'))

/**
 * A small drag-to-turn viewport for the ROV CAD. Loads when scrolled
 * near, renders only while on screen, turns slowly on its own when left
 * alone (not under reduced motion). Zoom buttons live in the .astro.
 */
export default function RovViewer() {
  const reduced = useReducedMotion()
  const pageVisible = usePageVisible()
  const { ref: host, near } = useNearViewport<HTMLDivElement>('350px')
  const [inView, setInView] = useState(false)
  const zoom = useRef(1)

  useEffect(() => {
    const stage = host.current?.closest<HTMLElement>('[data-rov-stage]')
    if (!stage) return
    const btns = [...stage.querySelectorAll<HTMLButtonElement>('[data-rov-zoom]')]
    const onZoom = (e: Event) => {
      const dir = (e.currentTarget as HTMLElement).dataset.rovZoom
      zoom.current = Math.min(1.7, Math.max(0.55, zoom.current * (dir === 'in' ? 0.84 : 1.19)))
    }
    btns.forEach((b) => b.addEventListener('click', onZoom))
    const io = new IntersectionObserver(([en]) => setInView(en.isIntersecting), { rootMargin: '60px' })
    io.observe(stage)
    return () => {
      btns.forEach((b) => b.removeEventListener('click', onZoom))
      io.disconnect()
    }
  }, [host])

  const frameloop = reduced ? 'demand' : inView && pageVisible ? 'always' : 'never'

  return (
    <div ref={host} className="rov-viewer">
      {near && (
        <SceneBoundary fallback={<p className="viewer-msg">The 3D view couldn’t load.</p>}>
          <Suspense fallback={<p className="viewer-msg">Loading the ROV…</p>}>
            <RovScene frameloop={frameloop} zoom={zoom} animate={!reduced} />
          </Suspense>
        </SceneBoundary>
      )}
    </div>
  )
}
