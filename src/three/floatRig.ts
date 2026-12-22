import * as THREE from 'three'
import { makeGlass } from './glass'
import { edgeLines, preloadDracoGltf, useDracoGltf } from './gltf'

/** Built by scripts/float-to-glb.mjs from assets/Float.obj. Y-up, metres. */
export const MODEL_URL = '/models/float.glb'

export const useFloatGltf = () => useDracoGltf(MODEL_URL)
export const preloadFloat = () => preloadDracoGltf(MODEL_URL)

/** Which half of the page a scene sits in: white (paper) or black (ink). */
export type Tone = 'paper' | 'ink'

/* Finish per part. The greys themselves come from the team's CAD, which is
   already black, white and clear (see scripts/float-to-glb.mjs). */
type Look = { roughness: number; metalness: number }
const LOOKS: [RegExp, Look][] = [
  [/^cap_bottom$/, { roughness: 0.34, metalness: 0.2 }],
  [/^ballast$/, { roughness: 0.4, metalness: 0.35 }],
  [/^frame_/, { roughness: 0.6, metalness: 0 }],
  [/^motor$/, { roughness: 0.38, metalness: 0.3 }],
  [/^battery$/, { roughness: 0.5, metalness: 0 }],
  [/^syringe_[ab]$/, { roughness: 0.12, metalness: 0 }],
  [/^(depth_sensor|penetrator)$/, { roughness: 0.32, metalness: 0.6 }],
]
/** The clear parts of the CAD: the tube and the top cap. */
const CLEAR = ['tube', 'cap_top']
/** Skip edge lines on parts made of hundreds of tiny faces (threads, gears):
 *  they'd clog into a blob. */
const NO_EDGES = /^(depth_sensor|penetrator|module|light_board)$/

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
  ballast: ['ballast'],
}

export type FloatRig = {
  root: THREE.Group
  parts: Map<string, THREE.Mesh>
  homes: Map<string, THREE.Vector3>
  mats: Map<string, THREE.MeshStandardMaterial>
  /** the clear parts (tube, top cap) */
  glass: Map<string, THREE.ShaderMaterial>
  edges: Map<string, THREE.LineBasicMaterial>
  greys: Map<string, number>
}

/**
 * Clone the loaded model for one scene: per-part materials (GLTFLoader
 * shares them across clones), the finishes above, thin lines along the
 * CAD's hard edges (the same fine line the logo is drawn with, and what
 * separates white parts from a white page and black parts from a black
 * one), and rest positions for the exploded view. Root is centred on the
 * float, Y-up.
 */
export function buildRig(scene: THREE.Object3D, tone: Tone): FloatRig {
  const root = new THREE.Group()
  const src = scene.clone(true)
  root.add(src)
  const rig: FloatRig = { root, parts: new Map(), homes: new Map(), mats: new Map(), glass: new Map(), edges: new Map(), greys: new Map() }
  const meshes: THREE.Mesh[] = []
  src.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh))
  for (const mesh of meshes) {
    const name = mesh.name
    rig.parts.set(name, mesh)
    rig.homes.set(name, mesh.position.clone())
    const cad = mesh.material as THREE.MeshStandardMaterial
    const dark = cad.color.r < 0.2

    if (!NO_EDGES.test(name)) {
      // Dark parts get light lines and light parts dark ones.
      const clear = CLEAR.includes(name)
      const light = clear ? tone === 'ink' : dark
      const line = edgeLines(mesh, { angle: name === 'motor' ? 60 : 32, color: light ? '#ffffff' : '#000000', opacity: dark ? 0.5 : 0.6 })
      line.userData.opacity = line.opacity
      rig.edges.set(name, line)
    }
    if (CLEAR.includes(name)) {
      rig.glass.set(name, makeGlass(mesh, tone))
      continue
    }
    const mat = cad.clone()
    const look = LOOKS.find(([re]) => re.test(name))?.[1]
    if (look) Object.assign(mat, look)
    // Pure black swallows all shading; a very dark grey still reads as black
    // but shows its form. It needs a little more lift on the black half.
    const grey = Math.max(cad.color.r, tone === 'ink' ? 0.03 : 0.012)
    mat.color.setScalar(grey)
    mat.envMapIntensity = dark && tone === 'ink' ? 1.5 : 0.9
    if (mat.opacity < 1) {
      mat.transparent = true
      mat.depthWrite = false
    }
    mesh.material = mat
    rig.mats.set(name, mat)
    rig.greys.set(name, grey)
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
  const tube = rig.glass.get('tube')
  const tubeMesh = rig.parts.get('tube')
  if (tube && tubeMesh) {
    const fade = 1 - smooth(0.04, 0.38, t)
    tube.uniforms.uFade.value = fade
    const line = rig.edges.get('tube')
    if (line) line.opacity = line.userData.opacity * fade
    tubeMesh.visible = fade > 0.01
  }
}

/** Spotlight a hotspot's parts by dimming everything else (null = clear). */
export function highlight(rig: FloatRig, id: string | null) {
  const on = id ? new Set(HOTSPOT_PARTS[id] ?? []) : null
  for (const name of rig.parts.keys()) {
    const k = !on || on.has(name) ? 1 : 0.18
    const lit = on?.has(name) ? 1 : 0
    const mat = rig.mats.get(name)
    if (mat) {
      mat.color.setScalar(rig.greys.get(name)! * k)
      mat.emissive.set('#ffffff')
      mat.emissiveIntensity = lit * 0.1
    }
    const glass = rig.glass.get(name)
    if (glass && name !== 'tube') glass.uniforms.uFade.value = lit ? 1.6 : k
    const line = rig.edges.get(name)
    if (line && name !== 'tube') line.opacity = lit ? 1 : line.userData.opacity * k
  }
}
