import { useLoader } from '@react-three/fiber'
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
