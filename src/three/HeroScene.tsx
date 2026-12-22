import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
// A lighter copy than the viewer's, built by scripts/rov-to-glb.mjs.
import ROV_LITE_URL from '../assets/models/rov-lite.glb?url'
import SceneBoundary from '../components/SceneBoundary'
import { Spring } from '../lib/spring'
import { buildRig, useFloatGltf } from './floatRig'
import { useDracoGltf } from './gltf'
import { RovShadow } from './RovScene'
import { DPR, GL, Steady, Studio, useCompiled, useGrid } from './StudioLight'
import { finishRov } from './studio'

/** Cursor or finger over the hero, −1…1 each way. */
export type Pointer = { x: number; y: number }
export type HeroSceneProps = {
  frameloop: 'always' | 'never' | 'demand'
  animate: boolean
  pointer: React.RefObject<Pointer>
  /** 0 at the top of the page → 1 once the hero has scrolled away */
  sink: React.RefObject<number>
  onReady?: () => void
}

/* The two robots side by side, in metres, at their real sizes. */
const ROV_AT = [-0.115, -0.102, 0] as const
const FLOAT_AT = [0.236, 0, 0] as const
const GROUP = { x: -0.058, y: -0.04, width: 0.78, height: 0.7 } // y, height: with room below for the shadow
const REACH = { top: 0.3, bottom: -0.293 } // the robots themselves, bobbing included
const FOV = 24
const TILT = 0.17 // the camera looks down on them a little

/** Frames the pair in whatever space the page gives them, standing clear of the caption. */
function Framing() {
  const { camera, size, gl, invalidate } = useThree()
  /** From the caption's top to the picture's foot, in pixels (0 where there's no caption). */
  const foot = useRef(0)
  useEffect(() => {
    const caption = gl.domElement.closest('[data-hero-stage]')?.querySelector('.caption')?.getBoundingClientRect()
    foot.current = caption?.height ? gl.domElement.getBoundingClientRect().bottom - caption.top : 0
    invalidate()
  }, [gl, size, invalidate])
  useFrame(() => {
    const cam = camera as THREE.PerspectiveCamera
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    // Pixels per metre: as big as fits across, down, and above the caption.
    const scale = Math.min(size.width / GROUP.width, size.height / GROUP.height, (size.height - foot.current) / (REACH.top - REACH.bottom))
    const d = size.height / (2 * half * scale)
    const y = Math.min(GROUP.y, REACH.bottom + (size.height / 2 - foot.current) / scale)
    cam.position.set(GROUP.x, y + Math.sin(TILT) * d, Math.cos(TILT) * d)
    cam.lookAt(GROUP.x, y, 0)
  })
  return null
}

type RobotProps = Omit<HeroSceneProps, 'frameloop'>

/** Leans toward the cursor on a spring, like something with weight hanging in water. */
const useLean = (pointer: React.RefObject<Pointer>, response: number) => {
  const x = useMemo(() => new Spring(0, response, 0.9), [response])
  const y = useMemo(() => new Spring(0, response, 0.9), [response])
  return (dt: number) => {
    x.target = pointer.current.x
    y.target = pointer.current.y
    return [x.step(dt), y.step(dt)] as const
  }
}

/** Parts that move with the syringe plungers (the buoyancy engine). */
const ENGINE = ['plunger_a', 'plunger_b', 'plunger_plate_a', 'plunger_plate_b', 'plunger_yoke_a', 'plunger_yoke_b', 'plunger_yoke_c']

function Float({ pointer, sink, animate, onReady }: RobotProps) {
  const gltf = useFloatGltf()
  const rig = useMemo(() => buildRig(gltf.scene, 'paper'), [gltf])
  const engine = useMemo(() => ENGINE.map((n) => rig.parts.get(n)).filter((m): m is THREE.Mesh => !!m), [rig])
  const group = useRef<THREE.Group>(null)
  const lean = useLean(pointer, 1.1)
  const rise = useMemo(() => new Spring(animate ? 1 : 0, 1.5), [animate])
  const t = useRef(0)
  const ready = useCompiled(rig.root)
  useEffect(() => {
    if (!ready) return
    rise.target = 0
    onReady?.()
  }, [ready, rise, onReady])
  useFrame((_, dtRaw) => {
    const g = group.current
    if (!g || !ready) return
    const dt = Math.min(dtRaw, 0.05)
    if (animate) t.current += dt
    const [lx, ly] = lean(dt)
    const r = rise.step(dt)
    // One slow breath every ~10 s: slower than the sway that makes people queasy.
    const breath = Math.sin(t.current * 0.62)
    g.position.set(FLOAT_AT[0] + lx * 0.008, FLOAT_AT[1] - r * 0.16 + breath * 0.007 - (sink.current ?? 0) * 0.2, FLOAT_AT[2])
    g.rotation.set(ly * 0.04, 0.42 + t.current * 0.09 + lx * 0.3, -0.045 - lx * 0.035)
    // The plungers draw water in as it sinks and push it out as it rises.
    if (animate) {
      const stroke = 0.009 * (1 + Math.sin(t.current * 0.62 - 1.2))
      for (const m of engine) m.position.y = rig.homes.get(m.name)!.y + stroke
    }
  })
  return (
    <group ref={group} visible={ready}>
      <primitive object={rig.root} />
    </group>
  )
}

function Rov({ pointer, sink, animate }: RobotProps) {
  const gltf = useDracoGltf(ROV_LITE_URL)
  const { uniforms, ready: lit } = useGrid()
  const invalidate = useThree((s) => s.invalidate)
  const object = useMemo(() => {
    const o = gltf.scene.clone(true)
    finishRov(o, uniforms)
    return o
  }, [gltf, uniforms])
  const compiled = useCompiled(object)
  const ready = lit && compiled
  const group = useRef<THREE.Group>(null)
  const body = useRef<THREE.Group>(null)
  // Heavier than the float, so it answers more slowly.
  const lean = useLean(pointer, 1.7)
  const rise = useMemo(() => new Spring(animate ? 1 : 0, 1.8), [animate])
  const t = useRef(0)
  useEffect(() => {
    if (!ready) return
    rise.target = 0
    invalidate()
  }, [ready, rise, invalidate])
  useFrame((_, dtRaw) => {
    const g = group.current
    const b = body.current
    if (!g || !b || !ready) return
    const dt = Math.min(dtRaw, 0.05)
    if (animate) t.current += dt
    const [lx, ly] = lean(dt)
    const r = rise.step(dt)
    g.position.set(ROV_AT[0] + lx * 0.012, ROV_AT[1] - (sink.current ?? 0) * 0.12, ROV_AT[2])
    g.rotation.y = -2.24 + lx * 0.2 - r * 0.5
    b.position.y = Math.sin(t.current * 0.5 + 1.1) * 0.006 - r * 0.12
    b.rotation.x = ly * 0.03
  })
  return (
    <group ref={group} visible={ready}>
      <group ref={body}>
        <primitive object={object} />
      </group>
      <RovShadow strength={0.6} size={0.86} />
    </group>
  )
}

export default function HeroScene({ frameloop, ...rest }: HeroSceneProps) {
  return (
    <Canvas dpr={DPR} frameloop={frameloop} camera={{ fov: FOV, near: 0.05, far: 12 }} gl={GL} style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
      <Studio tone="paper" />
      <Steady />
      <Framing />
      <Suspense fallback={null}>
        <Float {...rest} />
      </Suspense>
      {/* Loads after the float; if it fails, the float carries on. */}
      <SceneBoundary fallback={null}>
        <Suspense fallback={null}>
          <Rov {...rest} />
        </Suspense>
      </SceneBoundary>
    </Canvas>
  )
}
