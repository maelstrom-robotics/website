import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { edgeLinesWhenIdle, toGrey, useDracoGltf } from './gltf'

/** Built by scripts/rov-to-glb.mjs from the Onshape export. Y-up, metres. */
export const ROV_URL = '/models/rov.glb'

export type RovProps = {
  frameloop: 'always' | 'never' | 'demand'
  zoom: React.RefObject<number>
  animate: boolean
}

function Environment() {
  const { gl, scene } = useThree()
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.42
    return () => {
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])
  return null
}

function Rov({ zoom, animate }: Omit<RovProps, 'frameloop'>) {
  const gltf = useDracoGltf(ROV_URL)
  const { camera, gl, invalidate } = useThree()
  const controls = useRef<OrbitControls | null>(null)
  const idle = useRef(0)
  const clock = useRef(0)
  // 0 → 1 as the ROV drops into view the first time it's shown (instant under reduced motion).
  const intro = useRef(animate ? 0 : 1)
  const holder = useRef<THREE.Group>(null)
  const tmp = useMemo(() => new THREE.Vector3(), [])

  // Own copy with its own materials; fit to a unit-ish size.
  const { object, meshes, radius } = useMemo(() => {
    const o = gltf.scene.clone(true)
    const meshes: THREE.Mesh[] = []
    o.traverse((c) => (c as THREE.Mesh).isMesh && meshes.push(c as THREE.Mesh))
    for (const m of meshes) {
      const mat = toGrey((m.material as THREE.MeshStandardMaterial).clone())
      mat.envMapIntensity = 0.9
      m.material = mat
    }
    const box = new THREE.Box3().setFromObject(o)
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    o.position.sub(sphere.center)
    return { object: o, meshes, radius: sphere.radius }
  }, [gltf])

  useEffect(() => edgeLinesWhenIdle(meshes, { angle: 40, color: '#000000', opacity: 0.55 }, invalidate), [meshes, invalidate])

  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement)
    c.enablePan = false
    c.enableZoom = false
    c.enableDamping = true
    c.dampingFactor = 0.08
    c.rotateSpeed = 0.8
    c.minPolarAngle = 0.35
    c.maxPolarAngle = 2.1
    c.autoRotateSpeed = -0.9 // turns toward the open front and the gripper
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
    const c = controls.current
    if (!c) return
    const dt = Math.min(dtRaw, 0.05)
    idle.current += dt
    c.autoRotate = animate && idle.current > 1.5
    // Arrives from above like it's diving in, with a quarter turn, then
    // holds station with a slow bob.
    if (animate) {
      clock.current += dt
      intro.current = Math.min(1, intro.current + dt / 1.9)
    }
    const e = 1 - Math.pow(1 - intro.current, 3)
    const bob = animate ? Math.sin(clock.current * 0.7) * radius * 0.018 : 0
    const h = holder.current
    if (h) {
      h.position.y = (1 - e) * radius * 0.6 + bob
      h.rotation.y = (1 - e) * -0.9
    }
    // Modest framing: the whole robot with room around it, whatever the
    // stage's shape (fit its bounding sphere to the narrower field of view).
    const cam = camera as THREE.PerspectiveCamera
    const halfV = THREE.MathUtils.degToRad(cam.fov / 2)
    const halfH = Math.atan(Math.tan(halfV) * cam.aspect)
    const dist = (radius / Math.sin(Math.min(halfV, halfH))) * 1.08 * (zoom.current ?? 1)
    tmp.copy(camera.position).sub(c.target).setLength(dist)
    camera.position.copy(c.target).add(tmp)
    c.update()
  })

  return (
    <group ref={holder}>
      <primitive object={object} />
    </group>
  )
}

export default function RovScene({ frameloop, ...rest }: RovProps) {
  return (
    <Canvas
      dpr={[1, 1.75]}
      frameloop={frameloop}
      camera={{ fov: 30, position: [0.82, 0.5, 0.27], near: 0.02, far: 30 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0, touchAction: 'pan-y' }}
    >
      <Environment />
      {/* One strong side light and little fill: on a white page the form has
          to come from its shadows. */}
      <hemisphereLight args={['#ffffff', '#666666', 1]} />
      <directionalLight position={[1.6, 3.4, 1.2]} intensity={3.1} />
      <directionalLight position={[-3, 1.4, -2.2]} intensity={0.7} />
      <Suspense fallback={null}>
        <Rov {...rest} />
      </Suspense>
    </Canvas>
  )
}
