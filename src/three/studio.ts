import * as THREE from 'three'
import GRID_URL from '../assets/models/rov-light.webp?url'
import grid from '../data/rov-light.json'

/** Which half of the page a scene sits in: white (paper) or black (ink). */
export type Tone = 'paper' | 'ink'

/* ---------- The room ----------
   A photo studio drawn as a handful of glowing and black panels, blurred
   into reflections. No image files.
   White half: a white room with tall black cards at the sides. The cards
   reflect in the robots' edges, which is how products are photographed on
   white: the outline goes dark instead of melting into the page.
   Black half: the reverse. A black room with bright strips at the sides,
   so black parts are drawn by the light along their edges. */

/** Towards the key light, a big softbox up and to the left of the camera. */
export const KEY = new THREE.Vector3(-0.55, 0.78, 0.62).normalize()

type Panel = {
  at: [number, number, number]
  size: [number, number]
  light: number
  /** how soft its edges are (0 = a hard card, 1 = fades from the middle) */
  soft?: number
  /** brightness at its foot, as a share of the top: gives flat panels a gradient */
  foot?: number
}
const ROOMS: Record<Tone, { walls: [top: number, middle: number, floor: number]; panels: Panel[] }> = {
  paper: {
    walls: [1.1, 0.4, 0.16],
    panels: [
      { at: [-3.4, 4.4, 3.4], size: [4.6, 3.6], light: 10, soft: 0.5 }, // key
      { at: [0, 5.6, -1], size: [8, 1.8], light: 5, soft: 0.6 }, // overhead strip
      { at: [5, 0.9, 3.2], size: [2.6, 5], light: 1.5, soft: 0.9, foot: 0.05 }, // right fill
      { at: [-5.2, 0, -1.9], size: [2.2, 9], light: 0.01 }, // black cards
      { at: [5.4, 0, -1.8], size: [2.6, 9], light: 0.01 },
      // Bounce cards, low down: seen from slightly above, that's what the big
      // flat panels reflect. Their fade is the gradient you see on them.
      { at: [-5, -1.7, 2.1], size: [5, 4.4], light: 3.4, soft: 0.9, foot: 0 },
      { at: [5.1, -1.9, -1], size: [3.6, 3.6], light: 0.9, soft: 0.95, foot: 0 },
    ],
  },
  ink: {
    walls: [0.03, 0.012, 0.004],
    panels: [
      { at: [-3.6, 4.2, 3], size: [4, 3], light: 9, soft: 0.5 },
      { at: [-5, 0.6, -2], size: [2, 9], light: 11, soft: 0.6 }, // rims, from behind
      { at: [5, 0.6, -2], size: [2, 9], light: 10, soft: 0.6 },
      { at: [4.2, 0.4, 3.4], size: [2.6, 7], light: 2.4, soft: 0.9, foot: 0.3 }, // right fill
      { at: [0, 5.6, 0], size: [5, 2], light: 5, soft: 0.6 },
      { at: [0, -5.4, 1], size: [6, 3], light: 0.8, soft: 0.8 },
    ],
  },
}

const panelShader = {
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform float uLight, uSoft, uFoot; varying vec2 vUv;
    void main() {
      vec2 d = min(vUv, 1.0 - vUv) * 2.0;                       // 0 at the edge, 1 in the middle
      float s = max(uSoft, 0.001);
      float feather = smoothstep(0.0, s, d.x) * smoothstep(0.0, s, d.y);
      gl_FragColor = vec4(vec3(uLight * mix(uFoot, 1.0, vUv.y)), feather);
    }`,
}
const wallShader = {
  vertexShader: /* glsl */ `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uWalls; varying vec3 vP;
    void main() {
      float y = normalize(vP).y;
      gl_FragColor = vec4(vec3(y > 0.0 ? mix(uWalls.y, uWalls.x, pow(y, 0.7)) : mix(uWalls.y, uWalls.z, pow(-y, 0.6))), 1.0);
    }`,
}

function drawRoom(tone: Tone) {
  const room = ROOMS[tone]
  const scene = new THREE.Scene()
  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(9, 48, 32),
      new THREE.ShaderMaterial({ ...wallShader, uniforms: { uWalls: { value: new THREE.Vector3(...room.walls) } }, side: THREE.BackSide }),
    ),
  )
  room.panels.forEach((p, i) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(...p.size),
      new THREE.ShaderMaterial({
        ...panelShader,
        uniforms: { uLight: { value: p.light }, uSoft: { value: p.soft ?? 0 }, uFoot: { value: p.foot ?? 1 } },
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
      }),
    )
    m.position.set(...p.at)
    m.lookAt(0, 0, 0)
    m.renderOrder = i + 1
    scene.add(m)
  })
  return scene
}

/** The room as a blurred reflection map. Call `dispose` on the result when done. */
export function photographRoom(gl: THREE.WebGLRenderer, tone: Tone) {
  const pmrem = new THREE.PMREMGenerator(gl)
  const room = drawRoom(tone)
  const target = pmrem.fromScene(room, 0.018)
  room.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.geometry.dispose()
    ;(m.material as THREE.Material).dispose()
  })
  pmrem.dispose()
  return target
}

/* ---------- Shading worked out in advance (scripts/bake-light.mjs) ---------- */

const NORMAL_AO = /* glsl */ `
  float openAO;      // how much of the room this point sees, the way it faces
  float openTo(vec3 dir); // how much it sees in one direction
`

/** Multiplies the studio's light by how much of it can reach each point. */
function shade(mat: THREE.MeshStandardMaterial, vertexHead: string, vertexBody: string, fragmentHead: string, fragmentBody: string, uniforms: Record<string, THREE.IUniform>, key: string) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${vertexHead}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertexBody}`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${NORMAL_AO}\n${fragmentHead}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${fragmentBody}`)
      .replace(
        '#include <lights_fragment_begin>',
        THREE.ShaderChunk.lights_fragment_begin.replace(
          'getDirectionalLightInfo( directionalLight, directLight );',
          'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= openTo( directLight.direction );',
        ),
      )
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
        reflectedLight.indirectDiffuse *= openAO;
        reflectedLight.indirectSpecular *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), openAO, material.roughness );
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= openAO;
        #endif`,
      )
  }
  mat.customProgramCacheKey = () => key
}

/** The ROV: look the shading up in the 3D grid. */
export function shadeFromGrid(mat: THREE.MeshStandardMaterial, uniforms: GridUniforms) {
  shade(
    mat,
    /* glsl */ `uniform vec3 uGridMin; uniform vec3 uGridSize; varying vec3 vGrid; varying mat3 vTurn;`,
    /* glsl */ `
      // A little way off the surface, so a panel's two faces don't share.
      vGrid = (transformed + objectNormal * ${(grid.step * 0.8).toFixed(5)} - uGridMin) / uGridSize;
      vTurn = mat3(modelViewMatrix);`,
    /* glsl */ `
      uniform sampler3D uGrid; varying vec3 vGrid; varying mat3 vTurn;
      vec3 openLean; float openMean;
      float openTo(vec3 dir) { return smoothstep(0.04, 0.8, openMean + 3.2 * dot(openLean, dir)); }`,
    /* glsl */ `
      {
        vec4 g = texture(uGrid, vGrid);
        openMean = g.r;
        openLean = normalize(vTurn[0]) * (g.g - 0.5) * 0.5 + normalize(vTurn[1]) * (g.b - 0.5) * 0.5 + normalize(vTurn[2]) * (g.a - 0.5) * 0.5;
        openAO = clamp(openMean + 2.0 * dot(openLean, normal), 0.0, 1.0);
        openAO = mix(openAO, openAO * openAO, 0.45);
      }`,
    uniforms,
    'rov-grid',
  )
}

/**
 * The float: shading stored per vertex, one value put together and one
 * apart. `uDim` turns a part down when another one has the spotlight.
 */
export function shadeFromVertices(mat: THREE.MeshStandardMaterial, uApart: THREE.IUniform<number>, uDim: THREE.IUniform<number>) {
  shade(
    mat,
    /* glsl */ `attribute vec2 _light; uniform float uApart; varying float vOpen;`,
    /* glsl */ `vOpen = mix(_light.x, _light.y, uApart);`,
    /* glsl */ `uniform float uDim; varying float vOpen; float openTo(vec3 dir) { return smoothstep(0.05, 0.75, vOpen) * uDim; }`,
    /* glsl */ `openAO = vOpen * mix(1.0, vOpen, 0.35) * uDim;`,
    { uApart, uDim },
    'float-vertices',
  )
}

type GridUniforms = { uGrid: THREE.IUniform<THREE.Data3DTexture | null>; uGridMin: THREE.IUniform<THREE.Vector3>; uGridSize: THREE.IUniform<THREE.Vector3> }

let gridTexture: Promise<THREE.Data3DTexture> | null = null
/** Unpacks rov-light.webp (a grey picture of the grid's slices) into a 3D texture. */
export function loadGrid() {
  gridTexture ??= (async () => {
    const [nx, ny, nz] = grid.dims
    const blob = await (await fetch(GRID_URL)).blob()
    const img = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(img, 0, 0)
    const px = ctx.getImageData(0, 0, c.width, c.height).data
    const data = new Uint8Array(nx * ny * nz * 4)
    for (let k = 0; k < 4; k++)
      for (let z = 0; z < nz; z++) {
        const ox = (z % grid.cols) * nx
        const oy = (k * grid.rows + Math.floor(z / grid.cols)) * ny
        for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) data[(x + nx * (y + ny * z)) * 4 + k] = px[((oy + y) * c.width + ox + x) * 4]
      }
    const t = new THREE.Data3DTexture(data, nx, ny, nz)
    t.format = THREE.RGBAFormat
    t.minFilter = t.magFilter = THREE.LinearFilter
    t.unpackAlignment = 1
    t.needsUpdate = true
    return t
  })()
  return gridTexture
}
export const gridUniforms = (): GridUniforms => {
  const size = new THREE.Vector3(...(grid.dims as [number, number, number])).multiplyScalar(grid.step)
  return { uGrid: { value: null }, uGridMin: { value: new THREE.Vector3(...(grid.min as [number, number, number])) }, uGridSize: { value: size } }
}

/* ---------- The ROV's finishes ---------- */

type Finish = { rough: number; metal: number; grey?: number; coat?: number }
/** By the CAD's own part names; anything else keeps its CAD grey in satin plastic. */
const FINISHES: [RegExp, Finish][] = [
  [/^Part_51/, { rough: 0.44, metal: 0, coat: 0.5, grey: 0.05 }], // side panels, deck
  [/^Part_30/, { rough: 0.34, metal: 1, grey: 0.62 }], // aluminium rails
  [/Nut_Strip|L-Bracket|Bearing|mesh6091/i, { rough: 0.3, metal: 1, grey: 0.7 }],
  [/Hex_Shaft|Spacer|Bushing/i, { rough: 0.26, metal: 1, grey: 0.6 }],
  [/Gear/i, { rough: 0.32, metal: 1, grey: 0.66 }],
  [/Belt/i, { rough: 0.85, metal: 0, grey: 0.02 }],
  [/^Part_(15|16|18|47)/, { rough: 0.4, metal: 0, coat: 0.3, grey: 0.32 }], // covers, gripper arms
]

/** Satin and metal finishes, in the CAD's own greys. */
export function finishRov(root: THREE.Object3D, uniforms: GridUniforms) {
  const meshes: THREE.Mesh[] = []
  root.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh))
  for (const m of meshes) {
    const cad = m.material as THREE.MeshStandardMaterial
    const { r, g, b } = cad.color
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    if (cad.opacity < 0.9) {
      m.material = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.06, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.3 })
      m.renderOrder = 2
      continue
    }
    const f = FINISHES.find(([re]) => re.test(m.name))?.[1] ?? { rough: 0.5, metal: 0 }
    const mat = f.coat ? new THREE.MeshPhysicalMaterial({ clearcoat: f.coat, clearcoatRoughness: 0.35 }) : new THREE.MeshStandardMaterial()
    mat.color.setScalar(f.grey ?? lum)
    mat.roughness = f.rough
    mat.metalness = f.metal
    shadeFromGrid(mat, uniforms)
    m.material = mat
  }
  return meshes
}
