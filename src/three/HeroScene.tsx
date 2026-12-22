import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import SceneBoundary from '../components/SceneBoundary'
import Vortex, { type PointerState } from './Vortex'
import HeroRov, { type HeroLayout } from './HeroRov'
import { buildRig, useFloatGltf } from './floatRig'

export type HeroSceneProps = {
  frameloop: 'always' | 'never' | 'demand'
  animate: boolean
  compact: boolean
  pointer: React.RefObject<PointerState>
  /** 0 at the top of the page → 1 once the hero has scrolled away. */
  sink: React.RefObject<number>
  /** where the hero text sits, so the ROV can use the open water */
  layout: React.RefObject<HeroLayout>
  /** right edge of the team name, CSS px */
  nameRight: number
  onReady?: () => void
}

/** Soft studio reflections without any network fetch (no HDR files). */
function Environment() {
  const { gl, scene } = useThree()
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.55
    return () => {
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])
  return null
}

/** Where the float sits: centred above the text on phones and portrait
 *  screens; otherwise right of the name and clear of it, kept ~0.3 units in
 *  from the edge. */
function useFloatX(compact: boolean, nameRight: number) {
  const width = useThree((s) => s.viewport.width)
  const px = useThree((s) => s.size.width)
  if (compact) return 0
  const clearOfName = ((nameRight + 48) / px - 0.5) * width + 0.0381 * floatScale(false)
  return Math.min(Math.max(0.95, clearOfName), width / 2 - 0.3)
}
const floatScale = (compact: boolean) => (compact ? 1.25 : 2.35)

/** Parts that move with the syringe plungers (the buoyancy engine). */
const ENGINE = ['plunger_a', 'plunger_b', 'plunger_plate_a', 'plunger_plate_b', 'plunger_yoke_a', 'plunger_yoke_b', 'plunger_yoke_c']
const BOB = 0.85 // rad/s
const STROKE = 0.018 // m

const FLOAT_H = 0.559 // m, ballast to sensor tips

function HeroFloat({ pointer, sink, animate, compact, layout, nameRight, onReady }: Omit<HeroSceneProps, 'frameloop'>) {
  const gltf = useFloatGltf()
  const rig = useMemo(() => buildRig(gltf.scene, 'paper'), [gltf])
  const engine = useMemo(() => ENGINE.map((n) => rig.parts.get(n)).filter((m): m is THREE.Mesh => !!m), [rig])
  const group = useRef<THREE.Group>(null)
  const spring = useRef({ x: 0, y: 0, vx: 0, vy: 0 })
  const t = useRef(0)
  const x = useFloatX(compact, nameRight)
  const size = useThree((st) => st.size)
  const viewport = useThree((st) => st.viewport)

  useEffect(() => {
    onReady?.()
  }, [onReady])

  // Phones and portrait: fit the float into the space between the top of
  // the page and the name. It stops short of the name: black lettering over
  // the float's black base would be unreadable.
  const fit = () => {
    if (!compact) return { y: 0.05, s: floatScale(false) }
    const L = layout.current
    if (!L.w) return { y: 0.41, s: floatScale(true) }
    const pxPerUnit = size.height / viewport.height
    const room = L.titleTop - 72
    const s = Math.min(1.7, Math.max(0.4, (room - 14) / pxPerUnit / FLOAT_H))
    const hPx = s * FLOAT_H * pxPerUnit
    return { y: 0.04 + (size.height / 2 - (72 + hPx / 2)) / pxPerUnit, s }
  }

  useFrame((_, dtRaw) => {
    const g = group.current
    if (!g) return
    const dt = Math.min(dtRaw, 0.05)
    if (animate) t.current += dt
    const p = pointer.current
    const s = spring.current
    // Springy lean toward the cursor, like a current pushing the hull.
    const k = 14
    const c = 2 * Math.sqrt(k) * 0.8
    s.vx += (k * (p.x - s.x) - c * s.vx) * dt
    s.vy += (k * (p.y - s.y) - c * s.vy) * dt
    s.x += s.vx * dt
    s.y += s.vy * dt
    const down = sink.current ?? 0
    // Rises into view once loaded (on phones it drops in from the top, so it
    // never crosses the text), then holds depth: a slow bob and turn.
    const intro = animate ? 1 - Math.pow(1 - Math.min(1, t.current / 1.9), 3) : 1
    const base = fit()
    g.scale.setScalar(base.s)
    g.position.set(x + s.x * 0.05, base.y + Math.sin(t.current * BOB) * 0.025 - down * 1.1 - (1 - intro) * (compact ? -0.9 : 0.9), 0)
    g.rotation.set(s.y * 0.12 + down * 0.25, t.current * 0.16 + s.x * 0.35, -s.x * 0.16)
    // The engine holding depth: plungers draw water in (up) while the float
    // is sinking, and push it out while it rises. CAD pose at rest.
    if (animate) {
      const stroke = STROKE * (1 - Math.cos(t.current * BOB)) * 0.5
      for (const m of engine) {
        const home = rig.homes.get(m.name)
        if (home) m.position.set(home.x, home.y + stroke, home.z)
      }
    }
  })

  return (
    <group ref={group} scale={floatScale(compact)}>
      <primitive object={rig.root} />
    </group>
  )
}

/** The whirlpool, centred on the float, kept out of the hull. */
function Water({ compact, pointer, sink, animate, layout, nameRight }: Pick<HeroSceneProps, 'compact' | 'pointer' | 'sink' | 'animate' | 'layout' | 'nameRight'>) {
  const x = useFloatX(compact, nameRight)
  return (
    <Vortex
      count={compact ? 900 : 2200}
      pointer={pointer}
      sink={sink}
      animate={animate}
      x={x}
      compact={compact}
      layout={layout}
      clear={compact ? 0.4 : 0.55}
      core={0.0381 * floatScale(compact) * 1.5}
    />
  )
}

function Rov({ compact, pointer, sink, animate, layout, nameRight }: Pick<HeroSceneProps, 'compact' | 'pointer' | 'sink' | 'animate' | 'layout' | 'nameRight'>) {
  const x = useFloatX(compact, nameRight)
  return (
    <HeroRov layout={layout} floatX={x} floatScale={floatScale(compact)} compact={compact} pointer={pointer} sink={sink} animate={animate} />
  )
}

function Lights() {
  return (
    <>
      <hemisphereLight args={['#ffffff', '#444444', 0.45]} />
      {/* Key: from above and to the left. White parts need the shadow side. */}
      <directionalLight position={[-2.6, 4.2, 2.2]} intensity={2.3} />
      {/* Fill from the front so the parts inside the tube read */}
      <directionalLight position={[0.8, 0.4, 4]} intensity={0.45} />
    </>
  )
}

export default function HeroScene({ frameloop, animate, compact, pointer, sink, layout, nameRight, onReady }: HeroSceneProps) {
  return (
    <Canvas
      dpr={[1, compact ? 1.5 : 1.75]}
      frameloop={frameloop}
      camera={{ fov: 32, position: [0, 0.04, 3.4], near: 0.05, far: 30 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
      aria-hidden="true"
    >
      {/* Haze: nothing on the float (3.4 m away), a little on the ROV behind it. */}
      <fog attach="fog" args={['#ffffff', 3.9, 8.5]} />
      <Environment />
      <Lights />
      <Water compact={compact} pointer={pointer} sink={sink} animate={animate} layout={layout} nameRight={nameRight} />
      <Suspense fallback={null}>
        <HeroFloat pointer={pointer} sink={sink} animate={animate} compact={compact} layout={layout} nameRight={nameRight} onReady={onReady} />
      </Suspense>
      {/* Loads after the float; if it fails, the float and water carry on. */}
      <SceneBoundary fallback={null}>
        <Suspense fallback={null}>
          <Rov compact={compact} pointer={pointer} sink={sink} animate={animate} layout={layout} nameRight={nameRight} />
        </Suspense>
      </SceneBoundary>
    </Canvas>
  )
}
