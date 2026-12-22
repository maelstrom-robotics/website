/**
 * Float CAD → web model.  Run with:  npm run model
 *
 * Reads assets/Float.obj (Onshape OBJ export, metres), keeps every part
 * separate and names it by its role, then writes a Draco-compressed
 * src/assets/models/float.glb.
 *
 * Notes on the 2026-12-22 export:
 *  - Same float as the November STEP file, with a 30 mm shorter tube:
 *    559 mm tall instead of 589 mm.
 *  - The team recoloured it black, white and clear. The export names each
 *    material by its colour ("0.917_0.917_0.917_0_0.85" = red, green, blue,
 *    unused, transparency), so no .mtl file is needed. Colours are written
 *    as greys, because the site is black and white.
 *  - The light-sensor board's chips still sit ~12 cm outside the float (not
 *    mated to their board) → anything whose centre is outside the tube's
 *    radius is dropped.
 *
 * Roles for the unnamed "Part 1/2/3" bodies are recognised by size; the
 * team confirmed which is which on 2026-11-30 (motor, battery pack, internal
 * frame). Unrecognised parts are kept (named part_N) and reported, so a
 * re-export never silently loses geometry.
 *
 * Output space: Y-up, float axis on the origin, float vertically centred.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import draco3d from 'draco3dgltf'
import { MeshoptSimplifier } from 'meshoptimizer'
import { Document, NodeIO } from '@gltf-transform/core'
import { KHRDracoMeshCompression } from '@gltf-transform/extensions'
import { dedup, draco, prune, simplify, weld } from '@gltf-transform/functions'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(root, 'assets', 'Float.obj')
const OUT = path.join(root, 'src', 'assets', 'models', 'float.glb')
const DRACO_SRC = path.join(root, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'draco', 'gltf')
const DRACO_DST = path.join(root, 'public', 'draco')

// ---- Read the OBJ: one body per "g" line ----
const V = []
const N = []
const bodies = []
let body = null
let mtl = null // stays in force until the next usemtl, across bodies
for (const line of fs.readFileSync(SRC, 'utf8').split('\n')) {
  const [key, ...rest] = line.trim().split(/\s+/)
  if (key === 'v') V.push(rest.map(Number))
  else if (key === 'vn') N.push(rest.map(Number))
  else if (key === 'g') bodies.push((body = { name: rest.join(' '), mtl: new Map(), pos: [], nrm: [] }))
  else if (key === 'usemtl') mtl = rest[0]
  else if (key === 'f') {
    if (rest.length !== 3) throw new Error('Float.obj has faces that are not triangles; re-export from Onshape')
    body.mtl.set(mtl, (body.mtl.get(mtl) ?? 0) + 1)
    for (const c of rest) {
      const [v, , n] = c.split('/').map(Number)
      body.pos.push(...V[v - 1])
      body.nrm.push(...N[n - 1])
    }
  }
}

function bbox(arr) {
  const mn = [Infinity, Infinity, Infinity]
  const mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < arr.length; i++) {
    const a = i % 3
    if (arr[i] < mn[a]) mn[a] = arr[i]
    if (arr[i] > mx[a]) mx[a] = arr[i]
  }
  return { mn, mx, size: mx.map((v, a) => v - mn[a]), ctr: mx.map((v, a) => (v + mn[a]) / 2) }
}
/** Main material of a body → grey level (0–1, sRGB) and opacity. */
function finish(b) {
  const [name] = [...b.mtl.entries()].sort((x, y) => y[1] - x[1])[0]
  const [r, g, bl, , clear] = name.split('_').map(Number)
  return { grey: 0.2126 * r + 0.7152 * g + 0.0722 * bl, opacity: 1 - clear }
}
for (const b of bodies) Object.assign(b, { box: bbox(b.pos), ...finish(b) })

// The tube defines the float's axis and radius.
const tube = bodies.find((b) => /enclosure/i.test(b.name))
if (!tube) throw new Error('No "Enclosure" body found — the tube defines the float axis')
const axis = [tube.box.ctr[0], tube.box.ctr[1]]
const radius = Math.max(tube.box.size[0], tube.box.size[1]) / 2

const dropped = []
const kept = bodies.filter((b) => {
  if (/origin cube/i.test(b.name)) return dropped.push(`${b.name} (CAD helper)`), false
  const off = Math.hypot(b.box.ctr[0] - axis[0], b.box.ctr[1] - axis[1])
  if (off > radius * 1.25) return dropped.push(`${b.name} (${(off * 1000).toFixed(0)} mm off-axis)`), false
  return true
})

// Vertical extent of what's left → centre the float on the origin.
const zMin = Math.min(...kept.map((b) => b.box.mn[2]))
const zMax = Math.max(...kept.map((b) => b.box.mx[2]))
const zMid = (zMin + zMax) / 2

/** Unnamed bodies, by size in mm (x, y, z), within 2 mm. */
const BY_SIZE = [
  ['motor', [51.4, 42.3, 36]],
  ['battery', [30, 52, 59]],
  ['syringe_tip', [13.9, 12, 26]],
  ['plunger_plate', [35, 28, 3]],
  ['plunger_yoke', [35, 18, 3]],
  ['plunger_yoke', [35, 63, 11]],
]
function role(b) {
  const n = b.name
  const s = b.box.size.map((v) => v * 1000)
  if (/syringe_barrel/i.test(n)) return 'syringe'
  if (/syringe_plunger/i.test(n)) return 'plunger'
  if (/bar30|bar02|ms5837/i.test(n)) return 'depth_sensor'
  if (/wlp|bulkhead|penetrator/i.test(n)) return 'penetrator'
  if (/ballast/i.test(n)) return 'ballast'
  if (/^board/i.test(n)) return 'light_board'
  if (/enclosure/i.test(n)) return 'tube'
  if (n === '包覆2') return 'module'
  const hit = BY_SIZE.find(([, want]) => want.every((v, a) => Math.abs(v - s[a]) < 2))
  if (hit) return hit[0]
  if (Math.min(s[0], s[1]) > 70 && s[2] < 60) return 'cap'
  if (Math.min(s[0], s[1]) > 50 && s[2] > 100) return 'frame'
  return 'part'
}

// Name each body: role plus a suffix that's stable across re-exports
// (sorted by height, then by side).
const byRole = new Map()
for (const b of kept) {
  b.role = role(b)
  if (!byRole.has(b.role)) byRole.set(b.role, [])
  byRole.get(b.role).push(b)
}
for (const [r, list] of byRole) {
  list.sort((a, b) => a.box.ctr[2] - b.box.ctr[2] || a.box.ctr[1] - b.box.ctr[1])
  list.forEach((b, k) => {
    if (list.length === 1) b.node = r
    else if (r === 'cap' || r === 'frame') b.node = `${r}_${k === 0 ? 'bottom' : k === list.length - 1 ? 'top' : k}`
    else b.node = `${r}_${String.fromCharCode(97 + k)}`
  })
}

// ---- Build the glTF document ----
const doc = new Document()
const buffer = doc.createBuffer()
const scene = doc.createScene('Float')
const floatNode = doc.createNode('float')
scene.addChild(floatNode)
const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))

for (const b of kept) {
  const n = b.pos.length / 3
  // CAD is Z-up; glTF is Y-up:  (x, y, z) → (x, z, -y), axis on origin.
  const pos = new Float32Array(n * 3)
  const nrm = new Float32Array(n * 3)
  for (let k = 0; k < n; k++) {
    pos[k * 3] = b.pos[k * 3] - axis[0]
    pos[k * 3 + 1] = b.pos[k * 3 + 2] - zMid
    pos[k * 3 + 2] = -(b.pos[k * 3 + 1] - axis[1])
    nrm[k * 3] = b.nrm[k * 3]
    nrm[k * 3 + 1] = b.nrm[k * 3 + 2]
    nrm[k * 3 + 2] = -b.nrm[k * 3 + 1]
  }
  const c = bbox(pos).ctr
  for (let k = 0; k < pos.length; k++) pos[k] -= c[k % 3]
  const g = srgbToLinear(b.grey)
  const mat = doc.createMaterial(b.node).setBaseColorFactor([g, g, g, b.opacity]).setRoughnessFactor(0.55).setMetallicFactor(0.1)
  if (b.opacity < 1) mat.setAlphaMode('BLEND')
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nrm).setBuffer(buffer))
    .setMaterial(mat)
  const node = doc.createNode(b.node).setMesh(doc.createMesh(b.node).addPrimitive(prim)).setTranslation(c)
  node.setExtras({ role: b.role, cadName: b.name })
  floatNode.addChild(node)
}

const tris = () => doc.getRoot().listMeshes().reduce((t, m) => t + m.listPrimitives()[0].getIndices().getCount() / 3, 0)
await doc.transform(weld())
const before = tris()
// Thins out the threads and fillets (0.05% of each part's size: invisible).
await MeshoptSimplifier.ready
doc.createExtension(KHRDracoMeshCompression).setRequired(true)
await doc.transform(
  simplify({ simplifier: MeshoptSimplifier, ratio: 0, error: Number(process.env.FLOAT_ERROR ?? 0.0005) }),
  dedup(),
  prune({ keepExtras: true }),
  draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10 }),
)

const io = new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
})
fs.mkdirSync(path.dirname(OUT), { recursive: true })
await io.write(OUT, doc)

// Decoder for the browser (GLTFLoader + DRACOLoader read from /draco/).
fs.mkdirSync(DRACO_DST, { recursive: true })
for (const f of ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js']) {
  fs.copyFileSync(path.join(DRACO_SRC, f), path.join(DRACO_DST, f))
}

const kb = (fs.statSync(OUT).size / 1024).toFixed(0)
console.log(`float.glb: ${kept.length} parts, ${before} → ${tris()} triangles, ${kb} KB`)
console.log(`height ${((zMax - zMin) * 1000).toFixed(1)} mm, tube Ø ${(radius * 2000).toFixed(1)} mm`)
for (const b of kept) console.log(`  ${b.node.padEnd(16)} grey ${b.grey.toFixed(2)}  opacity ${b.opacity.toFixed(2)}  y ${((b.box.ctr[2] - zMid) * 1000).toFixed(0)} mm  "${b.name}"`)
console.log('dropped:', dropped.join('; '))
const unknown = kept.filter((b) => b.role === 'part')
if (unknown.length) console.warn(`\n! ${unknown.length} part(s) not recognised: add them to BY_SIZE so their labels follow.`)
