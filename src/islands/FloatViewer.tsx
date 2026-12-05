import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import SceneBoundary from '../components/SceneBoundary'
import { useMediaQuery, useNearViewport, usePageVisible, useReducedMotion } from '../lib/hooks'
import { gsap, ScrollTrigger } from '../lib/motion'
import type { Projected } from '../three/ExplodedScene'

const ExplodedScene = lazy(() => import('../three/ExplodedScene'))

/**
 * The float, taken apart by scroll. Desktop: the section pins and the
 * labels (server-rendered <li data-part>) fan out on an arc with leader
 * lines to their real parts. Phones: the float explodes as it passes and
 * the list below highlights each part in turn. Reduced motion: shown
 * fully exploded, every label on, nothing moving on its own.
 */
export default function FloatViewer() {
  const reduced = useReducedMotion()
  const wide = useMediaQuery('(min-width: 1024px)')
  const pageVisible = usePageVisible()
  const { ref: host, near } = useNearViewport<HTMLDivElement>('400px')
  const [inView, setInView] = useState(false)
  const explode = useRef(reduced ? 1 : 0)
  const hover = useRef<string | null>(null)
  const zoom = useRef(1)
  const progress = useRef(reduced ? 1 : 0)
  const dom = useRef<{
    stage: HTMLElement | null
    items: HTMLElement[]
    lines: Map<string, SVGLineElement>
    caption: HTMLElement | null
    shown: string
    labelW: number
  }>({ stage: null, items: [], lines: new Map(), caption: null, shown: '', labelW: 0 })

  // Wire up the server-rendered labels, leader lines and zoom buttons.
  useEffect(() => {
    const stage = host.current?.closest<HTMLElement>('[data-stage]') ?? null
    if (!stage) return
    const items = [...stage.querySelectorAll<HTMLElement>('[data-part]')]
    const svg = stage.querySelector<SVGSVGElement>('[data-leaders]')
    const lines = new Map<string, SVGLineElement>()
    if (svg) {
      svg.replaceChildren()
      for (const li of items) {
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
        line.setAttribute('class', 'leader')
        svg.appendChild(line)
        lines.set(li.dataset.part!, line)
      }
    }
    dom.current = { stage, items, lines, caption: stage.querySelector<HTMLElement>('[data-part-caption]'), shown: '', labelW: 0 }
    // Label width (same for all) — keeps arc labels inside the stage.
    const measure = () => (dom.current.labelW = items[0]?.offsetWidth ?? 0)
    measure()
    window.addEventListener('resize', measure)
    // Reduced motion keeps the calm, static list layout with every label.
    if (reduced) delete stage.dataset.live
    else stage.dataset.live = 'true'

    const enter = (e: Event) => (hover.current = (e.currentTarget as HTMLElement).dataset.part ?? null)
    const leave = () => (hover.current = null)
    items.forEach((li) => {
      li.addEventListener('pointerenter', enter)
      li.addEventListener('pointerleave', leave)
    })
    const zoomBtns = [...stage.querySelectorAll<HTMLButtonElement>('[data-zoom]')]
    const onZoom = (e: Event) => {
      const dir = (e.currentTarget as HTMLElement).dataset.zoom
      zoom.current = Math.min(1.6, Math.max(0.55, zoom.current * (dir === 'in' ? 0.84 : 1.19)))
    }
    zoomBtns.forEach((b) => b.addEventListener('click', onZoom))

    const io = new IntersectionObserver(([en]) => setInView(en.isIntersecting), { rootMargin: '100px' })
    io.observe(stage)
    return () => {
      items.forEach((li) => {
        li.removeEventListener('pointerenter', enter)
        li.removeEventListener('pointerleave', leave)
      })
      zoomBtns.forEach((b) => b.removeEventListener('click', onZoom))
      window.removeEventListener('resize', measure)
      io.disconnect()
    }
  }, [host, reduced])

  // Scroll drives the explode.
  useEffect(() => {
    const stage = dom.current.stage
    if (reduced || !stage) {
      explode.current = 1
      progress.current = 1
      return
    }
    const track = stage.closest<HTMLElement>('[data-float-track]')
    if (wide && track) {
      // Desktop: the section is pinned; scroll takes the float apart.
      const st = ScrollTrigger.create({
        trigger: track,
        start: 'top top',
        end: 'bottom bottom',
        scrub: 0.5,
        onUpdate: (s) => (progress.current = s.progress),
      })
      return () => st.kill()
    }
    // Phones: no pin, so the float comes apart on its own once it's in
    // view — otherwise it would explode while scrolling off the screen.
    progress.current = 0
    let tween: gsap.core.Tween | null = null
    const st = ScrollTrigger.create({
      trigger: stage,
      start: 'top 55%',
      once: true,
      onEnter: () => {
        tween = gsap.to(progress, { current: 1, duration: 3.4, ease: 'power2.inOut' })
      },
    })
    return () => {
      st.kill()
      tween?.kill()
    }
  }, [reduced, wide])

  // Every frame: explode from scroll, labels on the arc, leaders to parts.
  const onProject = useCallback(
    (p: Projected) => {
      const { stage, items, lines } = dom.current
      if (!stage || reduced) return
      const prog = progress.current
      explode.current = Math.min(1, prog / 0.9)
      const n = items.length
      const W = stage.clientWidth
      const H = stage.clientHeight
      const canvasW = wide ? W * 0.7 : W
      // Labels light top-to-bottom as the parts separate; the newest one
      // shows its description (hover shows any other).
      const thresholds = items.map((_, i) => 0.3 + (i / Math.max(1, n - 1)) * 0.52)
      const current = thresholds.reduce((c, at, i) => (prog >= at ? i : c), -1)
      // Readout panel: the hovered part, else the newest one.
      const showId = hover.current ?? (current >= 0 ? items[current].dataset.part! : '')
      const cap = dom.current.caption
      if (cap && showId !== dom.current.shown) {
        dom.current.shown = showId
        const src = items.find((x) => x.dataset.part === showId)
        cap.dataset.has = src ? 'true' : 'false'
        if (src) {
          cap.querySelector('.rp-name')!.textContent = src.querySelector('.part-name')?.textContent ?? ''
          cap.querySelector('.rp-body')!.textContent = src.querySelector('.part-body')?.textContent ?? ''
        }
      }
      items.forEach((li, i) => {
        const id = li.dataset.part!
        const on = prog >= thresholds[i]
        if (li.dataset.on !== String(on)) li.dataset.on = String(on)
        const isCurrent = String(i === current)
        if (li.dataset.current !== isCurrent) li.dataset.current = isCurrent
        const line = lines.get(id)
        if (!wide) {
          line?.setAttribute('opacity', '0')
          return
        }
        // Pagani's spec arc, fanned to the right of the float.
        const cx = canvasW * 0.5
        const cy = H * 0.5
        const R = Math.min(W * 0.36, H * 0.44)
        const a = ((-58 + (i / Math.max(1, n - 1)) * 116) * Math.PI) / 180
        const lx = Math.min(cx + R * Math.cos(a) + W * 0.06, W - dom.current.labelW - 16)
        const ly = cy + R * Math.sin(a)
        li.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0)`
        const pt = p[id]
        if (line && pt) {
          line.setAttribute('x1', lx.toFixed(1))
          line.setAttribute('y1', ly.toFixed(1))
          line.setAttribute('x2', pt.x.toFixed(1))
          line.setAttribute('y2', pt.y.toFixed(1))
          line.setAttribute('opacity', on && pt.visible ? '1' : '0')
        }
      })
    },
    [reduced, wide],
  )

  const frameloop = reduced ? 'demand' : inView && pageVisible ? 'always' : 'never'

  return (
    <div ref={host} className="viewer">
      {near && (
        <SceneBoundary fallback={<p className="viewer-msg">The 3D view couldn’t load. The parts are listed here.</p>}>
          <Suspense fallback={<p className="viewer-msg">Loading the float…</p>}>
            <ExplodedScene frameloop={frameloop} explode={explode} hover={hover} zoom={zoom} animate={!reduced} onProject={onProject} />
          </Suspense>
        </SceneBoundary>
      )}
    </div>
  )
}
