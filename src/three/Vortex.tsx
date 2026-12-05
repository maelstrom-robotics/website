import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

/**
 * The maelstrom: marine snow spiralling in a slow whirlpool that pulls
 * downward. All motion runs on the GPU: angular speed falls off with
 * radius (a vortex), the funnel narrows with depth, and its axis leans
 * toward the cursor. Specks are drawn as soft points plus short trails
 * along their path, so the swirl reads even in a still frame. ~1.4% of
 * the specks are photophores in the logo's coral.
 */
const common = /* glsl */ `
  uniform float uTime;
  uniform vec2 uCenter;
  uniform float uStir;
  uniform float uSink;
  attribute float aRadius;
  attribute float aAngle;
  attribute float aHeight;
  attribute float aSpeed;
  attribute float aSeed;
  vec3 vortex(float t, out float fall) {
    fall = fract(aHeight + t * 0.016 * (0.55 + aSpeed) + uSink);
    float y = mix(1.75, -1.75, fall);
    float r = aRadius * mix(1.0, 0.46, fall);
    float core = 0.26;
    float omega = (0.55 + uStir * 1.7) * (r < core ? 1.0 : core / r) * (0.7 + aSpeed * 0.6);
    float theta = aAngle + t * omega + fall * 3.2;
    vec2 axis = uCenter * (0.2 + fall * 1.15);
    vec3 p = vec3(axis.x + cos(theta) * r, y, axis.y + sin(theta) * r * 0.8);
    p.y += sin(t * 0.45 + aSeed * 17.0) * 0.03;
    return p;
  }
  float edgeFade(float fall) {
    return smoothstep(0.0, 0.16, fall) * (1.0 - smoothstep(0.8, 1.0, fall));
  }
  // Keep specks out of the float (none swirl inside the clear tube) and
  // thin them in front of it, so the parts inside read cleanly. (The float
  // stands on this group's local axis; the camera looks down -z.)
  uniform float uClear;
  uniform float uCore;
  float hullClear(vec3 p) {
    float d = length(p.xz);
    float inside = smoothstep(uCore, uCore * 1.7, d);
    float front = mix(1.0, smoothstep(uClear * 0.45, uClear, d), step(0.0, p.z));
    return inside * front;
  }
`

const pointVertex = /* glsl */ `
  ${common}
  uniform float uPixelRatio;
  uniform float uSize;
  attribute float aSize;
  varying float vAlpha;
  varying float vGlow;
  void main() {
    float fall;
    vec3 p = vortex(uTime, fall);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = -mv.z;
    // Specks near the camera grow big and soft (out of focus), which puts
    // them clearly in front of the float rather than on its surface.
    float near = smoothstep(3.1, 1.7, dist);
    gl_PointSize = uSize * aSize * uPixelRatio / dist * (1.0 + near * 2.2);
    vGlow = step(0.986, aSeed);
    vAlpha = edgeFade(fall) * smoothstep(7.5, 1.2, dist) * hullClear(p) * mix(1.0, 0.45, near);
  }
`
const pointFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uGlow;
  uniform float uTime;
  varying float vAlpha;
  varying float vGlow;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float soft = smoothstep(0.5, 0.0, d);
    soft *= soft;
    float flicker = 0.7 + 0.3 * sin(uTime * 2.6 + gl_FragCoord.x * 0.07 + gl_FragCoord.y * 0.05);
    vec3 col = mix(uColor, uGlow, vGlow);
    float a = soft * vAlpha * mix(0.85, 1.0 * flicker, vGlow);
    gl_FragColor = vec4(col * a, a);
  }
`

const trailVertex = /* glsl */ `
  ${common}
  uniform float uTrail;
  attribute float aTail;
  varying float vAlpha;
  void main() {
    float fall;
    vec3 p = vortex(uTime - aTail * uTrail * (0.6 + aSpeed), fall);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vAlpha = edgeFade(fall) * smoothstep(7.5, 1.2, -mv.z) * hullClear(p) * (1.0 - aTail);
  }
`
const trailFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTrailAlpha;
  varying float vAlpha;
  void main() {
    float a = vAlpha * uTrailAlpha;
    gl_FragColor = vec4(uColor * a, a);
  }
`

export type PointerState = {
  /** -1..1 across the hero, where the cursor/finger is. */
  x: number
  y: number
  /** smoothed speed, 0..~1 */
  speed: number
}

export default function Vortex({
  count,
  pointer,
  sink,
  animate,
  x = 0,
  clear = 0.55,
  core = 0.12,
}: {
  count: number
  pointer: React.RefObject<PointerState>
  sink: React.RefObject<number>
  animate: boolean
  x?: number
  /** radius (world units) kept clear of specks in front of the float */
  clear?: number
  /** radius (world units) kept clear all round the float's axis */
  core?: number
}) {
  const pointMat = useRef<THREE.ShaderMaterial>(null)
  const trailMat = useRef<THREE.ShaderMaterial>(null)
  const spring = useRef({ x: 0, y: 0, vx: 0, vy: 0, stir: 0 })

  // One set of per-speck attributes; trails reuse a third of them.
  const { points, trails } = useMemo(() => {
    const rand = mulberry32(7)
    const cols = {
      aRadius: () => 0.1 + Math.pow(rand(), 1.35) * 1.35, // denser near the axis: a funnel
      aAngle: () => rand() * Math.PI * 2,
      aHeight: () => rand(),
      aSpeed: () => rand(),
      aSize: () => 0.6 + Math.pow(rand(), 2.4) * 2.4,
      aSeed: () => rand(),
    }
    const data: Record<string, Float32Array> = {}
    for (const [k, fn] of Object.entries(cols)) {
      data[k] = new Float32Array(count)
      for (let i = 0; i < count; i++) data[k][i] = fn()
    }
    const points = new THREE.BufferGeometry()
    points.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    for (const [k, arr] of Object.entries(data)) points.setAttribute(k, new THREE.BufferAttribute(arr, 1))

    const n = Math.floor(count / 3)
    const trails = new THREE.BufferGeometry()
    trails.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3))
    const tail = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) tail[i * 2 + 1] = 1
    trails.setAttribute('aTail', new THREE.BufferAttribute(tail, 1))
    for (const k of ['aRadius', 'aAngle', 'aHeight', 'aSpeed', 'aSeed']) {
      const pair = new Float32Array(n * 2)
      for (let i = 0; i < n; i++) pair[i * 2] = pair[i * 2 + 1] = data[k][i * 3]
      trails.setAttribute(k, new THREE.BufferAttribute(pair, 1))
    }
    return { points, trails }
  }, [count])

  const uniforms = useMemo(() => {
    const shared = {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector2() },
      uStir: { value: 0 },
      uSink: { value: 0 },
      uClear: { value: clear },
      uCore: { value: core },
      uColor: { value: new THREE.Color('#d7ebe6') },
    }
    return {
      point: {
        ...shared,
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.75) },
        uSize: { value: 15 },
        uGlow: { value: new THREE.Color('#ff6b4a') },
      },
      trail: { ...shared, uTrail: { value: 0.55 }, uTrailAlpha: { value: 0.5 } },
    }
  }, [])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05)
    const p = pointer.current
    const s = spring.current
    // Critically damped spring toward the cursor (k = 22).
    const k = 22
    const c = 2 * Math.sqrt(k)
    s.vx += (k * (p.x * 0.55 - s.x) - c * s.vx) * dt
    s.vy += (k * (-p.y * 0.3 - s.y) - c * s.vy) * dt
    s.x += s.vx * dt
    s.y += s.vy * dt
    s.stir += (p.speed - s.stir) * Math.min(1, dt * 3)
    const u = uniforms.point
    if (animate) u.uTime.value += dt
    u.uCenter.value.set(s.x, s.y)
    u.uStir.value = s.stir
    u.uSink.value = (sink.current ?? 0) * 0.55
    u.uClear.value = clear
    u.uCore.value = core
  })

  return (
    <group position={[x, 0, 0]}>
      <lineSegments geometry={trails} frustumCulled={false} renderOrder={1}>
        <shaderMaterial
          ref={trailMat}
          vertexShader={trailVertex}
          fragmentShader={trailFragment}
          uniforms={uniforms.trail}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>
      <points geometry={points} frustumCulled={false} renderOrder={2}>
        <shaderMaterial
          ref={pointMat}
          vertexShader={pointVertex}
          fragmentShader={pointFragment}
          uniforms={uniforms.point}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  )
}

function mulberry32(a: number) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
