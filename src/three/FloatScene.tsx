import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { Spring } from '../lib/spring'
import { applyExplode, buildRig, spotlight, stepLight, useFloatGltf } from './floatRig'
import { DPR, GL, Steady, Studio, useCompiled } from './StudioLight'
import type { Turntable } from './turntable'

const FOV = 28

/**
 * The shot list. Where the camera looks (metres on the exploded float), how
 * far back it stands, and the float's turn and tilt. Ids match content.ts.
 */
type Shot = { at: [number, number, number]; back: number; yaw: number; tilt: number }
const WHOLE: Shot = { at: [0, 0, 0], back: 1.52, yaw: 0.42, tilt: 0.1 }
const APART: Shot = { at: [0, 0.06, 0], back: 2.7, yaw: 0.42, tilt: 0.05 }
const SHOTS: Record<string, Shot> = {
  sensor: { at: [0, 0.588, 0], back: 0.34, yaw: 0.34, tilt: 0.3 },
  penetrator: { at: [0, 0.59, 0], back: 0.3, yaw: 3.3, tilt: 0.16 },
  light: { at: [0.016, 0.361, 0.03], back: 0.27, yaw: 3.3, tilt: 0.13 }, // from behind: the side it's mounted on
  battery: { at: [0, 0.236, 0], back: 0.5, yaw: 0.62, tilt: 0.14 },
  motor: { at: [0, 0.147, 0], back: 0.44, yaw: 0.66, tilt: 0.3 },
  syringes: { at: [0, -0.142, 0], back: 0.82, yaw: 0.5, tilt: 0.12 },
  frame: { at: [0, 0.1, 0], back: 1.5, yaw: 0.8, tilt: 0.1 },
  caps: { at: [0, -0.398, 0], back: 0.42, yaw: 0.3, tilt: 0.34 },
  ballast: { at: [0, -0.474, 0], back: 0.42, yaw: 0.3, tilt: 0.46 },
}

export type FloatProps = {
  frameloop: 'always' | 'never' | 'demand'
  /** Where the tour is: 0 = the whole float, 1 = first part, 2 = second… and anything between. */
  stop: React.RefObject<number>
  parts: readonly string[]
  table: Turntable
  /** Shift the float right by this share of the width, to leave room for the words. */
  shift: number
  /** Reduced motion: every part laid out, nothing moving. */
  still: boolean
}

const smooth = (a: number, b: number, t: number) => THREE.MathUtils.smoothstep(t, a, b)

/** Holds on each stop, then travels to the next one. */
export function travel(stop: number, parts: number) {
  const i = Math.min(parts, Math.floor(stop))
  const u = stop - i
  const go = i >= parts ? 0 : i === 0 ? smooth(0.3, 1, u) : smooth(0.52, 1, u)
  return { from: i, to: Math.min(parts, i + 1), go, current: go > 0.5 ? Math.min(parts, i + 1) : i }
}

function Float({ stop, parts, table, still }: Omit<FloatProps, 'frameloop' | 'shift'>) {
  const gltf = useFloatGltf()
  const rig = useMemo(() => buildRig(gltf.scene, 'ink'), [gltf])
  const { camera, gl, size, invalidate } = useThree()
  const turn = useRef<THREE.Group>(null)
  const compiled = useCompiled(rig.root)
  const shown = useRef({ apart: -1, current: -1 })
  const clock = useRef(0)
  // The camera is on springs, so a wheel's jumps come out as one move.
  const rail = useMemo(() => {
    const s = still ? APART : WHOLE
    return { x: new Spring(s.at[0], 0.5), y: new Spring(s.at[1], 0.5), z: new Spring(s.at[2], 0.5), back: new Spring(s.back, 0.5), yaw: new Spring(s.yaw, 0.6), tilt: new Spring(s.tilt, 0.6) }
  }, [still])

  useEffect(() => {
    table.onChange = invalidate
    return table.attach(gl.domElement)
  }, [table, gl, invalidate])

  useFrame((_, dtRaw) => {
    const g = turn.current
    if (!g) return
    const dt = Math.min(dtRaw, 0.05)
    const s = still ? 0 : stop.current
    const t = travel(s, parts.length)
    const shot = (i: number) => (i === 0 ? WHOLE : SHOTS[parts[i - 1]])
    const a = still ? APART : shot(t.from)
    const b = still ? APART : shot(t.to)
    const mix = (x: number, y: number) => x + (y - x) * t.go
    rail.x.target = mix(a.at[0], b.at[0])
    rail.y.target = mix(a.at[1], b.at[1])
    rail.z.target = mix(a.at[2], b.at[2])
    // Pull back a touch while travelling, so the move has an arc to it.
    const lift = t.from > 0 ? Math.sin(t.go * Math.PI) * 0.1 : 0
    rail.back.target = mix(a.back, b.back) + lift
    rail.yaw.target = mix(a.yaw, b.yaw)
    rail.tilt.target = mix(a.tilt, b.tilt)
    for (const spring of Object.values(rail)) spring.step(dt)

    const apart = still ? 1 : smooth(0.26, 0.92, s)
    if (Math.abs(apart - shown.current.apart) > 0.0004) {
      applyExplode(rig, apart)
      shown.current.apart = apart
    }
    if (t.current !== shown.current.current) {
      // Moving on: turn back to the angle this shot was planned at.
      if (shown.current.current >= 0 && table.touched) table.goTo(0, 0)
      shown.current.current = t.current
    }
    spotlight(rig, t.current && !still ? parts[t.current - 1] : null, Math.sin(t.go * Math.PI))
    const lights = stepLight(rig, dt)
    const moving = table.update(dt)

    // Hanging in the water: a few degrees either way, every 15 s. It holds
    // still in your hand, and never strays from the angle the shot needs.
    if (!still && !table.dragging) clock.current += dt
    g.rotation.y = rail.yaw.value + table.yaw + Math.sin(clock.current * 0.42) * 0.06
    const d = rail.back.value * table.zoom.value
    const p = rail.tilt.value + table.pitch.value
    camera.position.set(rail.x.value, rail.y.value + Math.sin(p) * d, rail.z.value + Math.cos(p) * d)
    camera.lookAt(rail.x.value, rail.y.value, rail.z.value)
    table.grip = (2 * d * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / size.height / 0.038
    table.grip = Math.min(table.grip, 0.014)
    if (moving || lights) invalidate()
  })

  return (
    <group ref={turn} visible={compiled}>
      <primitive object={rig.root} />
    </group>
  )
}

/** Marine snow: specks hanging in the water. They slide past as the camera goes down. */
function Snow({ still }: { still: boolean }) {
  const points = useMemo(() => {
    const n = 420
    let seed = 7
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
    const pos = new Float32Array(n * 3)
    const look = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      // Keep a clear column round the float.
      const a = rand() * Math.PI * 2
      const r = 0.13 + Math.pow(rand(), 0.7) * 1.05
      pos.set([Math.cos(a) * r * 1.25, rand() * 2.6 - 1.3, Math.sin(a) * r * 0.8 - 0.25], i * 3)
      look.set([0.4 + Math.pow(rand(), 3) * 1.8, 0.25 + rand() * 0.75], i * 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aLook', new THREE.BufferAttribute(look, 2))
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uPx: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec2 aLook; uniform float uTime, uPx; varying float vA;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + 1.3 + uTime * 0.012 * (0.5 + aLook.y), 2.6) - 1.3;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          // Close to the lens they go large and faint, like dust out of focus.
          float near = smoothstep(0.5, 0.12, d);
          gl_PointSize = uPx * aLook.x * (1.0 + near * 9.0) / max(d, 0.1);
          vA = aLook.y * smoothstep(0.03, 0.2, d) * smoothstep(3.4, 0.6, d) * mix(0.6, 0.06, near);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() { float s = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(vec3(1.0), s * s * vA); }`,
    })
    return new THREE.Points(g, m)
  }, [])
  useEffect(
    () => () => {
      points.geometry.dispose()
      ;(points.material as THREE.Material).dispose()
    },
    [points],
  )
  useFrame(({ gl }, dt) => {
    const u = (points.material as THREE.ShaderMaterial).uniforms
    if (!still) u.uTime.value += Math.min(dt, 0.05)
    u.uPx.value = gl.getPixelRatio() * 2.6
  })
  return <primitive object={points} frustumCulled={false} />
}

/** Slides the picture sideways without changing its perspective. */
function Shift({ by }: { by: number }) {
  const { camera, size, invalidate } = useThree()
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    cam.setViewOffset(size.width, size.height, -size.width * by, 0, size.width, size.height)
    invalidate()
    return () => cam.clearViewOffset()
  }, [camera, size, by, invalidate])
  return null
}

export default function FloatScene({ frameloop, shift, ...rest }: FloatProps) {
  return (
    <Canvas dpr={DPR} frameloop={frameloop} camera={{ fov: FOV, near: 0.03, far: 12 }} gl={GL} style={{ position: 'absolute', inset: 0 }}>
      <Studio tone="ink" intensity={1.25} light={1.6} />
      <Steady />
      <Shift by={shift} />
      <Suspense fallback={null}>
        <Float {...rest} />
        <Snow still={rest.still} />
      </Suspense>
    </Canvas>
  )
}
