import * as THREE from 'three'
import { preloadDracoGltf, useDracoGltf } from './gltf'

/** Built by scripts/step-to-glb.mjs from assets/Float.step. Y-up, metres. */
export const MODEL_URL = '/models/float.glb'

export const useFloatGltf = () => useDracoGltf(MODEL_URL)
export const preloadFloat = () => preloadDracoGltf(MODEL_URL)

/* Look per part. Colours are the CAD's own (lifted slightly where the
   CAD tone vanishes against dark water). Node names come from the GLB. */
type Look = { color: string; roughness: number; metalness: number; opacity?: number }
const LOOKS: [RegExp, Look][] = [
  [/^tube$/, { color: '#c4cbcc', roughness: 0.36, metalness: 0.55 }],
  [/^cap_/, { color: '#d6dada', roughness: 0.3, metalness: 0.65 }],
  [/^ring$/, { color: '#22358c', roughness: 0.4, metalness: 0.25 }],
  [/^frame_/, { color: '#43125a', roughness: 0.55, metalness: 0.05 }],
  [/^motor$/, { color: '#ef3e00', roughness: 0.45, metalness: 0.1 }],
  [/^battery$/, { color: '#3d8526', roughness: 0.6, metalness: 0.05 }],
  [/^syringe_[ab]$/, { color: '#a6d6ff', roughness: 0.1, metalness: 0, opacity: 0.42 }],
  [/^plunger_[ab]$/, { color: '#e6e6e6', roughness: 0.5, metalness: 0 }],
  [/^plunger_plate/, { color: '#f47700', roughness: 0.5, metalness: 0.05 }],
  [/^plunger_yoke/, { color: '#cbcbcb', roughness: 0.45, metalness: 0.35 }],
  [/^syringe_tip/, { color: '#161616', roughness: 0.5, metalness: 0.1 }],
  [/^(depth_sensor|penetrator)$/, { color: '#202020', roughness: 0.35, metalness: 0.6 }],
  [/^light_board$/, { color: '#f0a060', roughness: 0.6, metalness: 0.05 }],
  [/^module$/, { color: '#9aa6dc', roughness: 0.5, metalness: 0.05 }],
]

/** Exploded offset per part (metres, before scaling): a vertical stack. */
const EXPLODE: Record<string, [number, number, number]> = {
  ring: [0, -0.2, 0],
  cap_bottom: [0, -0.15, 0],
  syringe_tip_a: [0, -0.1, 0],
  syringe_tip_b: [0, -0.1, 0],
  syringe_a: [0, -0.05, 0],
  syringe_b: [0, -0.05, 0],
  frame_bottom: [0, 0, 0],
  plunger_a: [0, 0.03, 0],
  plunger_b: [0, 0.03, 0],
  plunger_plate_a: [0, 0.07, 0],
  plunger_plate_b: [0, 0.07, 0],
  plunger_yoke_a: [0, 0.07, 0],
  plunger_yoke_b: [0, 0.07, 0],
  plunger_yoke_c: [0, 0.07, 0],
  motor: [0, 0.115, 0],
  battery: [0, 0.165, 0],
  frame_top: [0, 0.2, 0],
  light_board: [0.075, 0.2, 0.02],
  module: [-0.07, 0.225, 0],
  cap_top: [0, 0.27, 0],
  depth_sensor: [-0.012, 0.335, 0],
  penetrator: [0.012, 0.335, 0],
  tube: [0, 0.8, 0],
}

/** Hotspot id (content.ts → float.parts) → parts it names. First = anchor. */
export const HOTSPOT_PARTS: Record<string, string[]> = {
  sensor: ['depth_sensor'],
  penetrator: ['penetrator'],
  light: ['light_board'],
  battery: ['battery'],
  motor: ['motor'],
  syringes: ['syringe_a', 'syringe_b', 'plunger_a', 'plunger_b', 'syringe_tip_a', 'syringe_tip_b'],
  frame: ['frame_bottom', 'frame_top'],
  caps: ['cap_bottom', 'cap_top'],
}

export type FloatRig = {
  root: THREE.Group
  parts: Map<string, THREE.Mesh>
  homes: Map<string, THREE.Vector3>
  mats: Map<string, THREE.MeshStandardMaterial>
}

/**
 * Clone the loaded model for one scene: per-part materials (GLTFLoader
 * shares them across clones), the looks above, and rest positions for
 * the exploded view. Root is centred on the float, Y-up.
 */
export function buildRig(scene: THREE.Object3D): FloatRig {
  const root = new THREE.Group()
  const src = scene.clone(true)
  root.add(src)
  const parts = new Map<string, THREE.Mesh>()
  const homes = new Map<string, THREE.Vector3>()
  const mats = new Map<string, THREE.MeshStandardMaterial>()
  src.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const name = mesh.name
    const look = LOOKS.find(([re]) => re.test(name))?.[1]
    const mat = (mesh.material as THREE.MeshStandardMaterial).clone()
    if (look) {
      mat.color.set(look.color)
      mat.roughness = look.roughness
      mat.metalness = look.metalness
      if (look.opacity !== undefined) {
        mat.transparent = true
        mat.opacity = look.opacity
        mat.depthWrite = false
      }
    }
    mat.envMapIntensity = 0.8
    mesh.material = mat
    parts.set(name, mesh)
    homes.set(name, mesh.position.clone())
    mats.set(name, mat)
  })
  return { root, parts, homes, mats }
}

const smooth = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

/** 0 = assembled, 1 = fully exploded. The tube lifts away first. */
export function applyExplode(rig: FloatRig, t: number) {
  const tubeT = smooth(0.02, 0.42, t)
  const partT = smooth(0.2, 0.86, t)
  for (const [name, mesh] of rig.parts) {
    const home = rig.homes.get(name)!
    const off = EXPLODE[name] ?? [0, 0, 0]
    const k = name === 'tube' ? tubeT : partT
    mesh.position.set(home.x + off[0] * k, home.y + off[1] * k, home.z + off[2] * k)
  }
  const tube = rig.mats.get('tube')
  const tubeMesh = rig.parts.get('tube')
  if (tube && tubeMesh) {
    const fade = 1 - smooth(0.04, 0.38, t)
    tube.transparent = fade < 1
    tube.opacity = fade
    tube.depthWrite = fade > 0.98
    tubeMesh.visible = fade > 0.01
  }
}

/** Glow a hotspot's parts (or clear with null). */
export function highlight(rig: FloatRig, id: string | null) {
  const on = new Set(id ? HOTSPOT_PARTS[id] ?? [] : [])
  for (const [name, mat] of rig.mats) {
    mat.emissive.set(on.has(name) ? '#ff6b4a' : '#000000')
    mat.emissiveIntensity = on.has(name) ? 0.35 : 0
  }
}
