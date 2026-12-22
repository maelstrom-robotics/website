import { useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'

/** One shared Draco decoder (files in public/draco/, copied by npm run model). */
let draco: DRACOLoader | null = null
const withDraco = (loader: GLTFLoader) => {
  draco ??= new DRACOLoader().setDecoderPath('/draco/')
  loader.setDRACOLoader(draco)
}

export const useDracoGltf = (url: string) => useLoader(GLTFLoader, url, withDraco)
export const preloadDracoGltf = (url: string) => useLoader.preload(GLTFLoader, url, withDraco)

/** The site is black and white: replace a material's colour with its grey. */
export function toGrey(mat: THREE.MeshStandardMaterial) {
  const { r, g, b } = mat.color
  mat.color.setScalar(0.2126 * r + 0.7152 * g + 0.0722 * b)
  return mat
}

/** Thin lines along a mesh's hard edges, like the logo's line art. */
export function edgeLines(mesh: THREE.Mesh, { angle, color, opacity }: { angle: number; color: string; opacity: number }) {
  const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity })
  const lines = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, angle), material)
  lines.raycast = () => {} // never in the way of a drag
  mesh.add(lines)
  return material
}

/**
 * Edge lines for a big model, one mesh at a time in the browser's spare
 * moments, so working them out (~0.2 s in all) never stalls the page.
 * Returns a function that stops it.
 */
export function edgeLinesWhenIdle(meshes: THREE.Mesh[], look: Parameters<typeof edgeLines>[1], onStep: () => void) {
  const queue = [...meshes]
  let stopped = false
  const wait = (fn: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 30))
  const step = () => {
    const mesh = queue.shift()
    if (stopped || !mesh) return
    edgeLines(mesh, look)
    onStep()
    wait(step)
  }
  wait(step)
  return () => {
    stopped = true
  }
}
