import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { edgeLinesWhenIdle, toGrey, useDracoGltf } from './gltf'
import type { PointerState } from './Vortex'

/** Built by scripts/rov-to-glb.mjs (the hero's lighter copy). Y-up, metres. */
export const ROV_LITE_URL = '/models/rov-lite.glb'

/** Hero text layout, measured from the page in CSS px (relative to the hero). */
export type HeroLayout = { w: number; h: number; copyLeft: number; copyRight: number; titleTop: number; titleBottom: number }

// The ROV's on-screen extent while it turns and tilts, in metres
// (its box is 0.365 × 0.313 × 0.352; turning and pitching make it read larger).
const ROV_W = 0.5
const ROV_H = 0.46

type Rect = { left: number; right: number; top: number; bottom: number; align: 'right' | 'center' }

/**
 * Where the ROV goes on screen: into open water the text leaves.
 * Landscape: first choice is the band above the name, beside the float
 * (high in the water, so the camera sees its underside and gripper);
 * if that band is too short, the gap below the name. Phones and portrait:
 * beside the float, above the name. Null when nothing fits: then the ROV
 * stays hidden rather than crowding the text.
 */
function placeOnScreen(L: HeroLayout, W: number, H: number, floatX: number, floatHalf: number, compact: boolean) {
  if (!L.w) return null
  const floatLeft = floatX - floatHalf
  const options: Rect[] = compact
    ? [{ left: floatX + floatHalf + 14, right: W - 36, top: 76, bottom: L.titleTop - 14, align: 'center' }]
    : [
        { left: L.copyLeft, right: floatLeft - 40, top: 96, bottom: L.titleTop - 18, align: 'right' },
        { left: L.copyRight + 28, right: floatLeft - 40, top: L.titleBottom + 12, bottom: H - 120, align: 'center' },
      ]
  const maxW = compact ? 190 : 230 // hangs back: smaller than its true size beside the float
  let best: { cx: number; cy: number; w: number } | null = null
  for (const r of options) {
    const rw = r.right - r.left
    const rh = r.bottom - r.top
    const w = Math.min(rw * 0.9, rh * (ROV_W / ROV_H) * 0.9, maxW)
    if (w < (compact ? 80 : 110) || rh < 60) continue
    const cx = r.align === 'right' ? r.right - w / 2 - 12 : r.left + rw / 2
    // Prefer the first spot; move only if another fits a much bigger ROV.
    if (!best || w > best.w * 1.35) best = { cx, cy: r.top + rh / 2, w }
  }
  return best
}

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3)

export default function HeroRov({
  layout,
  floatX,
  floatScale,
  compact,
  pointer,
  sink,
  animate,
}: {
  layout: React.RefObject<HeroLayout>
  /** the float's x in world units (it stands at z = 0) */
  floatX: number
  floatScale: number
  compact: boolean
  pointer: React.RefObject<PointerState>
  sink: React.RefObject<number>
  animate: boolean
}) {
  const gltf = useDracoGltf(ROV_LITE_URL)
  const { camera, size, viewport, invalidate } = useThree()
  const group = useRef<THREE.Group>(null)
  const st = useRef({ t: 0, x: 0, y: 0, vx: 0, vy: 0, yaw: -0.6, yawV: 0 })

  const { object, meshes } = useMemo(() => {
    const o = gltf.scene.clone(true)
    const meshes: THREE.Mesh[] = []
    o.traverse((c) => (c as THREE.Mesh).isMesh && meshes.push(c as THREE.Mesh))
    for (const m of meshes) {
      const mat = toGrey((m.material as THREE.MeshStandardMaterial).clone())
      mat.envMapIntensity = 0.55
      m.material = mat
    }
    const centre = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())
    o.position.sub(centre)
    return { object: o, meshes }
  }, [gltf])

  useEffect(() => edgeLinesWhenIdle(meshes, { angle: 40, color: '#000000', opacity: 0.45 }, invalidate), [meshes, invalidate])

  useFrame((_, dtRaw) => {
    const g = group.current
    if (!g) return
    const dt = Math.min(dtRaw, 0.05)
    const s = st.current
    if (animate) s.t += dt

    // Screen spot → world, at the ROV's depth (behind the float, in the haze).
    const W = size.width
    const H = size.height
    const fx = (0.5 + floatX / viewport.width) * W
    const fHalf = ((0.0381 * floatScale) / viewport.width) * W
    const spot = placeOnScreen(layout.current, W, H, fx, fHalf, compact)
    g.visible = !!spot
    if (!spot) return
    const d = compact ? 4.3 : 4.6
    const cam = camera as THREE.PerspectiveCamera
    const visH = 2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    const visW = visH * (W / H)
    const x = (spot.cx / W - 0.5) * visW
    const y = cam.position.y + (0.5 - spot.cy / H) * visH
    const scale = ((spot.w / W) * visW) / ROV_W

    // Holding station in the current: a heavier, slower spring than the
    // float, a slow bob, a gentle yaw, and a shove when the water is stirred.
    const p = pointer.current
    const k = 7
    const c = 2 * Math.sqrt(k) * 0.9
    s.vx += (k * (p.x - s.x) - c * s.vx) * dt
    s.vy += (k * (p.y - s.y) - c * s.vy) * dt
    s.x += s.vx * dt
    s.y += s.vy * dt
    const yawTarget = -0.7 + Math.sin(s.t * 0.21) * 0.3 + s.x * 0.35
    const ky = 5
    s.yawV += (ky * (yawTarget - s.yaw) - 2 * Math.sqrt(ky) * 0.7 * s.yawV) * dt + p.speed * Math.sign(s.vx || 1) * 2.2 * dt
    s.yaw += s.yawV * dt

    // Descends from the surface into its spot once loaded.
    const intro = animate ? ease((s.t - 0.35) / 2.6) : 1
    const down = sink.current ?? 0
    g.scale.setScalar(scale)
    g.position.set(
      x + s.x * 0.08 * scale,
      y + Math.sin(s.t * 0.62 + 1.1) * 0.035 * scale - down * 0.75 + (1 - intro) * 0.9,
      cam.position.z - d,
    )
    // Pitched a little nose-down toward the camera so the gripper underneath shows.
    // Below eye level it tips further, so the gripper still shows.
    const below = Math.min(1, Math.max(0, cam.position.y - y))
    g.rotation.set(-0.24 - below * 0.4 + s.y * 0.08, s.yaw, -s.vx * 0.06)
  })

  return (
    <group ref={group} visible={false}>
      <primitive object={object} />
    </group>
  )
}
