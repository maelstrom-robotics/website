import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { applyExplode, buildRig, highlight, HOTSPOT_PARTS, useFloatGltf } from './floatRig'

export type Projected = Record<string, { x: number; y: number; visible: boolean }>

export type ExplodedProps = {
  frameloop: 'always' | 'never' | 'demand'
  /** 0 assembled → 1 exploded (written by the scroll driver). */
  explode: React.RefObject<number>
  /** Hotspot id under the cursor, or null. */
  hover: React.RefObject<string | null>
  /** User zoom multiplier (buttons / pinch). */
  zoom: React.RefObject<number>
  animate: boolean
  /** Called every frame with each hotspot's position in canvas pixels. */
  onProject: (p: Projected) => void
}

function Environment() {
  const { gl, scene } = useThree()
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.5
    return () => {
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])
  return null
}

const ease = (t: number) => t * t * (3 - 2 * t)

function Float({ explode, hover, zoom, animate, onProject }: Omit<ExplodedProps, 'frameloop'>) {
  const gltf = useFloatGltf()
  const rig = useMemo(() => buildRig(gltf.scene, 'ink'), [gltf])
  const { camera, gl, size, invalidate } = useThree()
  const controls = useRef<OrbitControls | null>(null)
  const shown = useRef({ explode: -1, hover: '' as string | null })
  const idle = useRef(0)
  const tmp = useMemo(() => new THREE.Vector3(), [])

  // Orbit by drag; the wheel stays with the page. Pinch-zoom on touch.
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement)
    c.enablePan = false
    c.enableZoom = false
    c.enableDamping = true
    c.dampingFactor = 0.08
    c.rotateSpeed = 0.8
    c.minPolarAngle = 0.55
    c.maxPolarAngle = 2.2
    c.autoRotateSpeed = 0.7
    c.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE }
    if (window.matchMedia('(pointer: coarse)').matches) c.enableZoom = true
    const reset = () => {
      idle.current = 0
      c.autoRotate = false
    }
    c.addEventListener('start', reset)
    c.addEventListener('change', () => invalidate())
    controls.current = c
    return () => {
      c.removeEventListener('start', reset)
      c.dispose()
    }
  }, [camera, gl, invalidate])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05)
    const c = controls.current
    const t = Math.min(1, Math.max(0, explode.current ?? 0))
    if (Math.abs(t - shown.current.explode) > 0.0005) {
      applyExplode(rig, t)
      shown.current.explode = t
    }
    if (hover.current !== shown.current.hover) {
      highlight(rig, hover.current)
      shown.current.hover = hover.current
    }
    if (c) {
      idle.current += dt
      c.autoRotate = animate && idle.current > 2.2
      // Frame the whole float: modest when assembled, wider once exploded.
      const k = ease(t)
      c.target.set(0, 0.07 * k, 0)
      const dist = THREE.MathUtils.lerp(1.8, 2.95, k) * (zoom.current ?? 1)
      tmp.copy(camera.position).sub(c.target).setLength(dist)
      camera.position.copy(c.target).add(tmp)
      c.update()
    }
    // Hotspot anchors → canvas pixels.
    const out: Projected = {}
    for (const [id, names] of Object.entries(HOTSPOT_PARTS)) {
      const mesh = rig.parts.get(names[0])
      if (!mesh) continue
      mesh.getWorldPosition(tmp)
      tmp.project(camera)
      out[id] = {
        x: (tmp.x * 0.5 + 0.5) * size.width,
        y: (-tmp.y * 0.5 + 0.5) * size.height,
        visible: tmp.z < 1 && mesh.visible,
      }
    }
    onProject(out)
  })

  return <primitive object={rig.root} />
}

export default function ExplodedScene({ frameloop, ...rest }: ExplodedProps) {
  return (
    <Canvas
      dpr={[1, 1.75]}
      frameloop={frameloop}
      camera={{ fov: 28, position: [0.55, 0.25, 1.75], near: 0.02, far: 30 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0, touchAction: 'pan-y' }}
    >
      <Environment />
      <hemisphereLight args={['#ffffff', '#000000', 0.7]} />
      <directionalLight position={[1.2, 4, 2.4]} intensity={2.4} />
      {/* Strong rims from behind, so the black parts stand off the black page */}
      <directionalLight position={[-3, 1.4, -2.2]} intensity={3.2} />
      <directionalLight position={[3, 0.6, -2]} intensity={2.4} />
      <directionalLight position={[2.2, -1.6, 2.8]} intensity={0.5} />
      <Suspense fallback={null}>
        <Float {...rest} />
      </Suspense>
    </Canvas>
  )
}
