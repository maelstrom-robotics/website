import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import ROV_URL from '../assets/models/rov.glb?url'
import SHADOW_URL from '../assets/models/rov-shadow.webp?url'
import light from '../data/rov-light.json'
import { Spring } from '../lib/spring'
import { useDracoGltf } from './gltf'
import { DPR, GL, Steady, Studio, useCompiled, useGrid } from './StudioLight'
import { finishRov } from './studio'
import type { Turntable } from './turntable'

const FOV = 24

export type RovProps = {
  frameloop: 'always' | 'never' | 'demand'
  table: Turntable
  animate: boolean
  onReady?: () => void
}

/** The soft shadow under the ROV, worked out from the real shape (scripts/bake-light.mjs). */
export function RovShadow({ strength = 0.8, size = 1, material }: { strength?: number; size?: number; material?: React.Ref<THREE.MeshBasicMaterial> }) {
  const map = useLoader(THREE.TextureLoader, SHADOW_URL)
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={light.floor.y - 0.03} renderOrder={-1}>
      <planeGeometry args={[light.floor.size * size, light.floor.size * size]} />
      <meshBasicMaterial ref={material} map={map} color="#000000" transparent opacity={strength} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

/** The model is built by scripts/rov-to-glb.mjs from the Onshape export. Y-up, metres. */
function Rov({ table, animate, onReady }: Omit<RovProps, 'frameloop'>) {
  const gltf = useDracoGltf(ROV_URL)
  const { uniforms, ready: lit } = useGrid()
  const { camera, gl, size, invalidate } = useThree()
  const turn = useRef<THREE.Group>(null)
  const shadow = useRef<THREE.MeshBasicMaterial>(null)
  // Comes down into place the first time it's shown (already there under reduced motion).
  const arrive = useMemo(() => new Spring(animate ? 1 : 0, 1.3), [animate])

  const object = useMemo(() => {
    const o = gltf.scene.clone(true)
    finishRov(o, uniforms)
    return o
  }, [gltf, uniforms])

  const compiled = useCompiled(object)
  const ready = lit && compiled

  useEffect(() => {
    table.onChange = invalidate
    return table.attach(gl.domElement)
  }, [table, gl, invalidate])
  useEffect(() => {
    if (!ready) return
    arrive.target = 0
    onReady?.()
    invalidate()
  }, [ready, arrive, onReady, invalidate])

  useFrame((_, dtRaw) => {
    const g = turn.current
    if (!g || !ready) return
    const dt = Math.min(dtRaw, 0.05)
    const moving = table.update(dt)
    const a = arrive.step(dt)
    g.rotation.y = table.yaw + a * 0.7 // comes round the same way it then keeps turning
    g.position.y = a * 0.1

    // Whole robot in view whatever the stage's shape, turned to any corner.
    const cam = camera as THREE.PerspectiveCamera
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    const p = table.pitch.value
    // Seen from above or below it takes up more height, so step back a little.
    const tall = Math.cos(p) * 0.165 + Math.abs(Math.sin(p)) * 0.262
    const need = Math.max((0.262 / (half * cam.aspect)) * 1.04, (tall / half) * 0.96) + 0.2
    const d = need * table.zoom.value
    cam.position.set(0, -0.012 + Math.sin(p) * d, Math.cos(p) * d)
    cam.lookAt(0, -0.012, 0)
    // The surface under the finger moves with the finger.
    table.grip = (2 * d * half) / size.height / 0.22
    // No floor to look at from underneath.
    if (shadow.current) shadow.current.opacity = 0.8 * THREE.MathUtils.smoothstep(p, -0.02, 0.16) * (1 - a * 0.7)
    if (moving || !arrive.resting()) invalidate()
  })

  return (
    <group ref={turn} visible={ready}>
      <primitive object={object} />
      <RovShadow material={shadow} />
    </group>
  )
}

export default function RovScene({ frameloop, ...rest }: RovProps) {
  return (
    <Canvas dpr={DPR} frameloop={frameloop} camera={{ fov: FOV, near: 0.05, far: 12 }} gl={GL} style={{ position: 'absolute', inset: 0 }}>
      <Studio tone="paper" />
      <Steady />
      <Suspense fallback={null}>
        <Rov {...rest} />
      </Suspense>
    </Canvas>
  )
}
