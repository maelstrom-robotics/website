import * as THREE from 'three'
// ?url gives the file a name that changes with its contents, so browsers never pair new code with an old model.
import MODEL_URL from '../assets/models/float.glb?url'
import { makeGlass } from './glass'
import { useDracoGltf } from './gltf'
import { shadeFromVertices, type Tone } from './studio'
import { Spring } from '../lib/spring'

/** Built by scripts/float-to-glb.mjs from assets/Float.obj. Y-up, metres. */
export const useFloatGltf = () => useDracoGltf(MODEL_URL)

/* Finish per part. Black, white and clear come from the team's CAD
   (see scripts/float-to-glb.mjs); this only says how shiny each one is. */
type Look = { rough: number; metal?: number; coat?: number; grey?: number }
const LOOKS: [RegExp, Look][] = [
  [/^cap_bottom$/, { rough: 0.42, coat: 0.55 }],
  [/^ballast$/, { rough: 0.3, metal: 1, grey: 0.62 }],
  [/^frame_/, { rough: 0.5, coat: 0.12 }],
  [/^motor$/, { rough: 0.36, metal: 0.4, coat: 0.3 }],
  [/^battery$/, { rough: 0.46, coat: 0.7 }],
  [/^syringe_[ab]$/, { rough: 0.08 }],
  [/^plunger_[ab]$/, { rough: 0.42 }],
  [/^(depth_sensor|penetrator)$/, { rough: 0.3, metal: 1, grey: 0.2 }],
]
/** The clear parts of the CAD: the tube and the top cap. */
const CLEAR = ['tube', 'cap_top']

/** Exploded offset per part (metres, before scaling): a vertical stack. */
const EXPLODE: Record<string, [number, number, number]> = {
  ballast: [0, -0.2, 0],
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
  motor: [0, 0.105, 0],
  battery: [0, 0.128, 0], // clear of the upper frame it slots into
  frame_top: [0, 0.2, 0],
  light_board: [-0.008, 0.2, -0.085], // straight out of its mount, on the back of the frame's plate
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
  ballast: ['ballast'],
}

export type FloatRig = {
  root: THREE.Group
  parts: Map<string, THREE.Mesh>
  homes: Map<string, THREE.Vector3>
  mats: Map<string, THREE.MeshPhysicalMaterial>
  /** the clear parts (tube, top cap) */
  glass: Map<string, THREE.ShaderMaterial>
  /** how brightly each part is lit: 1 normally, `full` in the spotlight, very little while another part has it */
  lit: Map<string, { spring: Spring; uniform: { value: number }; full: number }>
  /** 0 = shaded as one assembly, 1 = each part shaded on its own */
  apart: { value: number }
}

/**
 * Clone the loaded model for one scene: per-part materials (GLTFLoader
 * shares them across clones), the finishes above, the shading worked out by
 * scripts/bake-light.mjs, and rest positions for the exploded view. Root is
 * centred on the float, Y-up.
 */
export function buildRig(scene: THREE.Object3D, tone: Tone): FloatRig {
  const root = new THREE.Group()
  const src = scene.clone(true)
  root.add(src)
  const rig: FloatRig = { root, parts: new Map(), homes: new Map(), mats: new Map(), glass: new Map(), lit: new Map(), apart: { value: 0 } }
  const meshes: THREE.Mesh[] = []
  src.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh))
  for (const mesh of meshes) {
    const name = mesh.name
    rig.parts.set(name, mesh)
    rig.homes.set(name, mesh.position.clone())
    const uniform = { value: 1 }
    const light = { spring: new Spring(1, 0.5), uniform, full: 1 }
    rig.lit.set(name, light)
    if (CLEAR.includes(name)) {
      rig.glass.set(name, makeGlass(mesh, tone))
      continue
    }
    const cad = mesh.material as THREE.MeshStandardMaterial
    const look = LOOKS.find(([re]) => re.test(name))?.[1] ?? { rough: 0.45, coat: 0.5 }
    // Pure black swallows all shading; a very dark grey still reads as black
    // but shows its form.
    const grey = look.grey ?? Math.max(cad.color.r, tone === 'ink' ? 0.045 : 0.014)
    light.full = 1.5 - grey / 2 // dark parts need more light than white ones to look lit
    const mat = new THREE.MeshPhysicalMaterial({
      roughness: look.rough,
      metalness: look.metal ?? 0,
      clearcoat: look.coat ?? 0,
      clearcoatRoughness: 0.28,
    })
    mat.color.setScalar(grey)
    if (cad.opacity < 1) {
      mat.transparent = true
      mat.opacity = tone === 'ink' ? 0.34 : 0.42
      mat.depthWrite = false
    }
    shadeFromVertices(mat, rig.apart, uniform)
    mesh.material = mat
    rig.mats.set(name, mat)
  }
  return rig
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
  rig.apart.value = partT
  const tube = rig.glass.get('tube')
  const tubeMesh = rig.parts.get('tube')
  if (tube && tubeMesh) {
    const fade = 1 - smooth(0.04, 0.38, t)
    tube.uniforms.uFade.value = fade
    tubeMesh.visible = fade > 0.01
  }
}

/** How much light the other parts keep: enough to see where you are, not enough to compete. */
const DIM = 0.12
/** …and on the way from one part to the next, when there's nothing to compete with. */
const PASSING = 0.42
/**
 * Put the light on one hotspot's parts and turn the rest down (null = all
 * lit). `between`: 0 stopped at a part, 1 halfway to the next. Eased by
 * `stepLight`.
 */
export function spotlight(rig: FloatRig, id: string | null, between = 0) {
  const on = id ? HOTSPOT_PARTS[id] : null
  const rest = DIM + (PASSING - DIM) * between
  for (const [name, l] of rig.lit) l.spring.target = !on ? 1 : on.includes(name) ? l.full : rest
}
/** Ease the lights along. True while any are still changing. */
export function stepLight(rig: FloatRig, dt: number) {
  let moving = false
  for (const [name, l] of rig.lit) {
    if (l.spring.resting()) continue
    moving = true
    l.uniform.value = l.spring.step(dt)
    if (name === 'cap_top') rig.glass.get(name)!.uniforms.uFade.value = l.uniform.value
  }
  return moving
}
