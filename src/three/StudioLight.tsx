import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { gridUniforms, KEY, loadGrid, photographRoom, type Tone } from './studio'

/** Settings every canvas on the site shares. Neutral tone mapping keeps greys grey and whites white. */
export const GL = { antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.NeutralToneMapping } as const

/** Sharpness: up to 1.75 pixels per pixel, before `Steady` has its say. */
export const DPR: [number, number] = [1, 1.75]

/**
 * Keeps the motion smooth on slower graphics chips by drawing fewer pixels
 * when frames run late. If that doesn't make them any quicker, pixels weren't
 * the problem (phones in low-power mode cap the frame rate, for one), so it
 * goes back to full sharpness and leaves things alone.
 */
export function Steady() {
  const setDpr = useThree((s) => s.setDpr)
  const dpr = useThree((s) => s.viewport.dpr)
  const m = useRef({ sum: 0, n: 0, skip: 30, before: 0, from: 0, done: false })
  useFrame((_, dt) => {
    const s = m.current
    if (s.done || dt > 0.2) return
    if (s.skip > 0) return void s.skip--
    s.sum += dt * 1000
    if (++s.n < 50) return
    const ms = s.sum / s.n
    s.sum = s.n = 0
    s.skip = 15
    if (s.before && ms > s.before * 0.88) {
      setDpr(s.from)
      s.done = true
    } else if (ms > 20 && dpr > 1) {
      s.before = ms
      s.from = dpr
      setDpr(Math.max(1, dpr * 0.72))
    } else s.before = 0
  })
  return null
}

/**
 * Prepares an object's materials off to the side, so the page doesn't stall
 * the moment it scrolls into view. True once it's fit to show.
 */
export function useCompiled(object: THREE.Object3D) {
  const { gl, scene, camera, invalidate } = useThree()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let live = true
    const done = () => {
      if (!live) return
      setReady(true)
      invalidate()
    }
    gl.compileAsync(object, camera, scene).then(done, done)
    return () => {
      live = false
    }
  }, [gl, scene, camera, object, invalidate])
  return ready
}

/** The studio's reflections plus its one key light. */
export function Studio({ tone, intensity = 1, light = 1.4 }: { tone: Tone; intensity?: number; light?: number }) {
  const { gl, scene, invalidate } = useThree()
  useEffect(() => {
    const map = photographRoom(gl, tone)
    scene.environment = map.texture
    scene.environmentIntensity = intensity
    invalidate()
    return () => {
      scene.environment = null
      map.dispose()
    }
  }, [gl, scene, tone, intensity, invalidate])
  return <directionalLight position={KEY} intensity={light} />
}

/** The ROV's shading grid (one download, shared by the hero and the viewer). `ready` once it's in. */
export function useGrid() {
  const invalidate = useThree((s) => s.invalidate)
  const uniforms = useMemo(gridUniforms, [])
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let live = true
    loadGrid().then((t) => {
      if (!live) return
      uniforms.uGrid.value = t
      setReady(true)
      invalidate()
    })
    return () => {
      live = false
    }
  }, [uniforms, invalidate])
  return { uniforms, ready }
}
