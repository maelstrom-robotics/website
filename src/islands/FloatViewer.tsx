import { lazy, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import SceneBoundary from '../components/SceneBoundary'
import ZoomButtons from '../components/ZoomButtons'
import { float } from '../content'
import { useFrameloop, useMediaQuery, useOnScreen } from '../lib/hooks'
import { scrollToTarget } from '../lib/motion'
import { Turntable } from '../three/turntable'

const FloatScene = lazy(() => import('../three/FloatScene'))
const IDS = float.parts.map((p) => p.id)

/** Must match the media query in FloatShowpiece.astro. */
const TOUR = '(prefers-reduced-motion: no-preference) and (scripting: enabled)'
/** Words beside the float rather than under it. Must match FloatShowpiece.astro too. */
const WIDE = '(min-width: 1024px), (min-width: 640px) and (max-height: 560px)'
/** Share of the scroll spent on the whole float before the first part. */
const OPENING = 0.13

const stopAt = (p: number) => (p < OPENING ? p / OPENING : 1 + ((p - OPENING) / (1 - OPENING)) * IDS.length)
/** Scroll position (0–1) that lands squarely on part `i` (1 = first). */
const progressAt = (i: number) => OPENING + ((i - 1 + 0.24) / IDS.length) * (1 - OPENING)

/**
 * The float, taken apart as you scroll. The section holds still while the
 * camera goes down the float, stopping at each part; the words are ordinary
 * page text (FloatShowpiece.astro) that this switches between. Under reduced
 * motion nothing holds or moves: the float is shown apart, with every part
 * listed beside it.
 */
export default function FloatViewer() {
  const tour = useMediaQuery(TOUR)
  const wide = useMediaQuery(WIDE)
  const { ref: host, near, visible } = useOnScreen<HTMLDivElement>('700px')
  const frameloop = useFrameloop(visible)
  const stop = useRef(0)
  const [touched, setTouched] = useState(false)
  const table = useMemo(() => new Turntable({ yaw: 0, pitch: 0, minPitch: -0.5, maxPitch: 0.6, minZoom: 0.7, maxZoom: 1.5, drift: 0.05 }), [])

  useEffect(() => {
    table.drift = tour ? 0.05 : 0
    table.onTouched = () => setTouched(true)
  }, [table, tour])

  // Scroll → where the tour is → which words are showing.
  useEffect(() => {
    const section = host.current?.closest<HTMLElement>('[data-float]')
    if (!section || !tour) return
    const track = section.querySelector<HTMLElement>('[data-track]')!
    const parts = [...section.querySelectorAll<HTMLElement>('[data-part]')]
    const links = [...section.querySelectorAll<HTMLElement>('[data-goto]')]
    let shown = -1
    const show = (i: number) => {
      if (i === shown) return
      shown = i
      section.dataset.stop = i === 0 ? 'opening' : 'part'
      parts.forEach((el, k) => (el.dataset.state = k + 1 === i ? 'on' : k + 1 < i ? 'past' : 'next'))
      links.forEach((el, k) => (k + 1 === i ? el.setAttribute('aria-current', 'step') : el.removeAttribute('aria-current')))
    }
    const read = () => {
      const r = track.getBoundingClientRect()
      const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - window.innerHeight)))
      // Never quite reaches n + 1: the last part stays put to the end.
      stop.current = Math.min(IDS.length, stopAt(p))
      const u = stop.current
      show(u < 1 ? (u > 0.65 ? 1 : 0) : Math.min(IDS.length, Math.floor(u) + (u % 1 > 0.76 ? 1 : 0)))
    }
    read()
    window.addEventListener('scroll', read, { passive: true })
    window.addEventListener('resize', read)

    const jump = (e: Event) => {
      e.preventDefault()
      const i = links.indexOf(e.currentTarget as HTMLElement) + 1
      const top = track.getBoundingClientRect().top + window.scrollY
      scrollToTarget(top + progressAt(i) * (track.offsetHeight - window.innerHeight))
    }
    links.forEach((l) => l.addEventListener('click', jump))
    return () => {
      window.removeEventListener('scroll', read)
      window.removeEventListener('resize', read)
      links.forEach((l) => l.removeEventListener('click', jump))
      delete section.dataset.stop
    }
  }, [host, tour])

  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -0.4, ArrowRight: 0.4 }[e.key]
    if (!step) return
    e.preventDefault()
    table.nudge(step, 0)
  }

  return (
    <div ref={host} className="viewer">
      <div className="viewer-gl" tabIndex={0} role="group" aria-label={float.viewer.label} onKeyDown={keys}>
        {near && (
          <SceneBoundary fallback={<p className="viewer-msg">{float.viewer.failed}</p>}>
            <Suspense fallback={null}>
              <FloatScene frameloop={frameloop} stop={stop} parts={IDS} table={table} shift={wide && tour ? 0.1 : 0} still={!tour} />
            </Suspense>
          </SceneBoundary>
        )}
      </div>
      <div className="viewer-bar">
        <p className="viewer-hint" data-off={touched} aria-hidden="true">
          {float.viewer.hint}
        </p>
        <ZoomButtons onZoom={(k) => table.zoomBy(k)} label="the float" />
      </div>
    </div>
  )
}
