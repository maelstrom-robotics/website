import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import SceneBoundary from '../components/SceneBoundary'
import Segmented from '../components/Segmented'
import ZoomButtons from '../components/ZoomButtons'
import { rov } from '../content'
import { useFrameloop, useOnScreen, useReducedMotion } from '../lib/hooks'
import { Turntable } from '../three/turntable'

const RovScene = lazy(() => import('../three/RovScene'))

/** Turn and tilt for each view button. */
const VIEWS: Record<string, [yaw: number, tilt: number]> = {
  corner: [-2.24, 0.27],
  side: [-1.571, 0.05],
  top: [-1.571, 1.28],
  below: [-2.5, -0.62],
}

/**
 * The ROV's CAD on a turntable. Drag it and it follows your finger, let go
 * and it coasts; or jump to a view. Loads when you scroll near, draws only
 * while it's on screen, and turns slowly by itself until you touch it (not
 * under reduced motion).
 */
export default function RovViewer() {
  const reduced = useReducedMotion()
  const { ref: host, near, visible } = useOnScreen<HTMLDivElement>()
  const frameloop = useFrameloop(visible)
  const table = useMemo(() => new Turntable({ yaw: VIEWS.corner[0], pitch: VIEWS.corner[1], minPitch: -0.75, maxPitch: 1.32, minZoom: 0.52, maxZoom: 1.35 }), [])
  const [ready, setReady] = useState(false)
  const [touched, setTouched] = useState(false)
  const [view, setView] = useState<string | null>('corner')

  useEffect(() => {
    table.drift = reduced ? 0 : -0.11 // toward the open front and the gripper
    table.onTouched = () => setTouched(true)
    table.onWander = () => setView(null) // no longer the corner view, so don't say it is
  }, [table, reduced])

  const go = (v: string) => {
    setView(v)
    table.goTo(...VIEWS[v])
  }
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-0.35, 0], ArrowRight: [0.35, 0], ArrowUp: [0, 0.2], ArrowDown: [0, -0.2] }[e.key]
    if (step) table.nudge(step[0], step[1])
    else if (e.key === '+' || e.key === '=') table.zoomBy(0.84)
    else if (e.key === '-') table.zoomBy(1.19)
    else return
    e.preventDefault()
    if (step) setView(null)
  }
  const onReady = useCallback(() => setReady(true), [])

  return (
    <div ref={host} className="viewer">
      <div className="viewer-gl" data-ready={ready} tabIndex={0} role="group" aria-label={rov.viewer.label} onKeyDown={keys} onPointerMove={(e) => e.buttons && setView(null)}>
        {near && (
          <SceneBoundary fallback={<p className="viewer-msg">{rov.viewer.failed}</p>}>
            <Suspense fallback={null}>
              <RovScene frameloop={frameloop} table={table} animate={!reduced} onReady={onReady} />
            </Suspense>
          </SceneBoundary>
        )}
      </div>
      <p className="viewer-hint" data-off={touched} aria-hidden="true">
        {rov.viewer.hint}
      </p>
      <div className="viewer-bar">
        <Segmented name="rov-view" label={rov.viewer.views.label} options={rov.viewer.views.options} value={view} onChange={go} />
        <ZoomButtons onZoom={(k) => table.zoomBy(k)} label="the ROV" />
      </div>
    </div>
  )
}
