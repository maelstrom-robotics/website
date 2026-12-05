import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import SceneBoundary from '../components/SceneBoundary'
import Vortex, { type PointerState } from './Vortex'
import HeroRov, { type HeroLayout } from './HeroRov'
import { buildRig, useFloatGltf, type FloatRig } from './floatRig'
import { makeGlass } from './glass'

export type HeroSceneProps = {
  frameloop: 'always' | 'never' | 'demand'
  animate: boolean
  compact: boolean
  pointer: React.RefObject<PointerState>
  /** 0 at the top of the page → 1 once the hero has scrolled away. */
  sink: React.RefObject<number>
  /** where the hero text sits, so the ROV can use the open water */
  layout: React.RefObject<HeroLayout>
  onReady?: () => void
}

/** Soft studio reflections without any network fetch (no HDR files). */
function Environment() {
  const { gl, scene } = useThree()
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.75
    return () => {
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])
  return null
}

/** Where the float sits: centred above the text on phones and portrait
 *  screens; otherwise right of the name, kept ~0.3 units in from the edge. */
function useFloatX(compact: boolean) {
  const width = useThree((s) => s.viewport.width)
  return compact ? 0 : Math.min(0.95, width / 2 - 0.3)
}
const floatScale = (compact: boolean) => (compact ? 1.25 : 2.35)

/**
 * The hero shows the float whole, so its tube is clear acrylic and the
 * parts inside show (syringes, motor, battery, frame, sensors). End caps
 * are machined metal.
 */
function heroLook(rig: FloatRig) {
  const tube = rig.parts.get('tube')
  if (tube) makeGlass(tube)
  for (const name of ['cap_top', 'cap_bottom']) {
    const cap = rig.parts.get(name)
    if (cap) {
      cap.material = new THREE.MeshPhysicalMaterial({ color: '#d9dedf', metalness: 0.95, roughness: 0.2, envMapIntensity: 1.2 })
    }
  }
  return rig
}

/** Parts that move with the syringe plungers (the buoyancy engine). */
const ENGINE = ['plunger_a', 'plunger_b', 'plunger_plate_a', 'plunger_plate_b', 'plunger_yoke_a', 'plunger_yoke_b', 'plunger_yoke_c']
const BOB = 0.85 // rad/s
const STROKE = 0.018 // m

const FLOAT_H = 0.589 // m, cap to cap

function HeroFloat({ pointer, sink, animate, compact, layout, onReady }: Omit<HeroSceneProps, 'frameloop'>) {
  const gltf = useFloatGltf()
  const rig = useMemo(() => heroLook(buildRig(gltf.scene)), [gltf])
  const engine = useMemo(() => ENGINE.map((n) => rig.parts.get(n)).filter((m): m is THREE.Mesh => !!m), [rig])
  const group = useRef<THREE.Group>(null)
  const spring = useRef({ x: 0, y: 0, vx: 0, vy: 0 })
  const t = useRef(0)
  const x = useFloatX(compact)
  const size = useThree((st) => st.size)
  const viewport = useThree((st) => st.viewport)

  useEffect(() => {
    onReady?.()
  }, [onReady])

  // Phones and portrait: fit the float into the water between the nav and
  // the name (a little may tuck behind the name on short screens).
  const fit = () => {
    if (!compact) return { y: 0.05, s: floatScale(false) }
    const L = layout.current
    if (!L.w) return { y: 0.41, s: floatScale(true) }
    const pxPerUnit = size.height / viewport.height
    const room = L.titleTop - 72
    const s = Math.min(1.45, Math.max(0.9, room / 0.85 / pxPerUnit / FLOAT_H))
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
    // Rises into view once loaded, then holds depth: a slow bob and turn.
    const intro = animate ? 1 - Math.pow(1 - Math.min(1, t.current / 1.9), 3) : 1
    const base = fit()
    g.scale.setScalar(base.s)
    g.position.set(x + s.x * 0.05, base.y + Math.sin(t.current * BOB) * 0.025 - down * 1.1 - (1 - intro) * 0.9, 0)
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
function Water({ compact, pointer, sink, animate }: Pick<HeroSceneProps, 'compact' | 'pointer' | 'sink' | 'animate'>) {
  const x = useFloatX(compact)
  return (
    <Vortex
      count={compact ? 3200 : 9000}
      pointer={pointer}
      sink={sink}
      animate={animate}
      x={x}
      clear={compact ? 0.4 : 0.55}
      core={0.0381 * floatScale(compact) * 1.5}
    />
  )
}

function Rov({ compact, pointer, sink, animate, layout }: Pick<HeroSceneProps, 'compact' | 'pointer' | 'sink' | 'animate' | 'layout'>) {
  const x = useFloatX(compact)
  return (
    <HeroRov layout={layout} floatX={x} floatScale={floatScale(compact)} compact={compact} pointer={pointer} sink={sink} animate={animate} />
  )
}

function Lights() {
  return (
    <>
      <hemisphereLight args={['#bfe2e4', '#02080a', 0.45]} />
      {/* Key: surface light from above and to the left */}
      <directionalLight position={[-1.6, 5, 2.6]} intensity={2.8} color="#eef7f4" />
      {/* Rim from behind-right: a bright edge that cuts the robots out of the water */}
      <directionalLight position={[3.2, 1.4, -2.4]} intensity={2.4} color="#a6e4ea" />
      {/* Second rim, left, fainter */}
      <directionalLight position={[-3.4, 0.6, -2.2]} intensity={1.1} color="#7fc3cb" />
      {/* Fill from the front so the parts inside the tube read */}
      <directionalLight position={[0.8, 0.4, 4]} intensity={0.9} color="#d9ecec" />
    </>
  )
}

export default function HeroScene({ frameloop, animate, compact, pointer, sink, layout, onReady }: HeroSceneProps) {
  return (
    <Canvas
      dpr={[1, compact ? 1.5 : 1.75]}
      frameloop={frameloop}
      camera={{ fov: 32, position: [0, 0.04, 3.4], near: 0.05, far: 30 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
      aria-hidden="true"
    >
      {/* Water haze: nothing on the float (3.4 m away), a little on the ROV behind it. */}
      <fog attach="fog" args={['#0d262c', 3.8, 6.8]} />
      <Environment />
      <Lights />
      <Water compact={compact} pointer={pointer} sink={sink} animate={animate} />
      <Suspense fallback={null}>
        <HeroFloat pointer={pointer} sink={sink} animate={animate} compact={compact} layout={layout} onReady={onReady} />
      </Suspense>
      {/* Loads after the float; if it fails, the float and water carry on. */}
      <SceneBoundary fallback={null}>
        <Suspense fallback={null}>
          <Rov compact={compact} pointer={pointer} sink={sink} animate={animate} layout={layout} />
        </Suspense>
      </SceneBoundary>
    </Canvas>
  )
}
