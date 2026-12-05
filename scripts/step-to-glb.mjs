/**
 * Float CAD → web model.  Run with:  npm run model
 *
 * Reads assets/Float.step (Onshape STEP export, metres) with OpenCascade
 * (occt-import-js, WebAssembly), keeps every part separate and names it
 * by its role, then writes a Draco-compressed public/models/float.glb.
 *
 * Clean-up applied to the CAD (reported to the team 2026-11-30):
 *  - "Origin Cube" is an Onshape helper body → dropped.
 *  - The light-sensor board's chips sit ~12 cm outside the float in the
 *    export (not mated to their board) → anything whose centre is outside
 *    the tube's radius is dropped.
 *
 * Roles for the unnamed "Part 1/2/3" bodies are recognised by their CAD
 * colour and size; the team confirmed: orange-red block = motor, green box
 * = battery pack, purple = internal frame. Unrecognised parts are kept
 * (named part_N) so a re-export never silently loses geometry.
 *
 * Output space: Y-up, float axis on the origin, float vertically centred.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import occtimportjs from 'occt-import-js'
import draco3d from 'draco3dgltf'
import { Document, NodeIO } from '@gltf-transform/core'
import { KHRDracoMeshCompression } from '@gltf-transform/extensions'
import { dedup, draco, prune, weld } from '@gltf-transform/functions'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(root, 'assets', 'Float.step')
const OUT = path.join(root, 'public', 'models', 'float.glb')
const DRACO_SRC = path.join(root, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'draco', 'gltf')
const DRACO_DST = path.join(root, 'public', 'draco')

const decodeName = (s) =>
  s.replace(/\\X2\\([0-9A-F]+)\\X0\\/g, (_, hex) => {
    let out = ''
    for (let i = 0; i < hex.length; i += 4) out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16))
    return out
  })

const rgb = (m) => (m.color ? m.color.map((c) => Math.round(c * 255)) : [190, 190, 190])
const near = (a, b, tol = 14) => a.every((v, i) => Math.abs(v - b[i]) <= tol)

function bbox(arr) {
  const mn = [Infinity, Infinity, Infinity]
  const mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < arr.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      if (arr[i + a] < mn[a]) mn[a] = arr[i + a]
      if (arr[i + a] > mx[a]) mx[a] = arr[i + a]
    }
  }
  return { mn, mx, size: mx.map((v, a) => v - mn[a]), ctr: mx.map((v, a) => (v + mn[a]) / 2) }
}

const occt = await occtimportjs()
const res = occt.ReadStepFile(new Uint8Array(fs.readFileSync(SRC)), {
  linearUnit: 'meter',
  linearDeflectionType: 'bounding_box_ratio',
  linearDeflection: 0.0006,
  angularDeflection: 0.2,
})
if (!res.success) throw new Error('OpenCascade could not read assets/Float.step')

const meshes = res.meshes.map((m, i) => ({
  i,
  m,
  name: decodeName(m.name || ''),
  color: rgb(m),
  box: bbox(m.attributes.position.array),
}))

// The tube defines the float's axis and radius.
const tube = meshes.find((x) => /enclosure/i.test(x.name))
if (!tube) throw new Error('No "Enclosure" body found — the tube defines the float axis')
const axis = [tube.box.ctr[0], tube.box.ctr[1]]
const radius = Math.max(tube.box.size[0], tube.box.size[1]) / 2

const dropped = []
const kept = meshes.filter((x) => {
  if (/origin cube/i.test(x.name)) return dropped.push(`${x.name} (CAD helper)`), false
  const off = Math.hypot(x.box.ctr[0] - axis[0], x.box.ctr[1] - axis[1])
  if (off > radius * 1.25) return dropped.push(`${x.name} (${(off * 1000).toFixed(0)} mm off-axis)`), false
  return true
})

// Vertical extent of what's left → centre the float on the origin.
const zMin = Math.min(...kept.map((x) => x.box.mn[2]))
const zMax = Math.max(...kept.map((x) => x.box.mx[2]))
const zMid = (zMin + zMax) / 2

const PURPLE = [52, 2, 69]
const ORANGE_RED = [239, 62, 0]
const GREEN = [58, 128, 35]
const ORANGE = [244, 119, 0]
const DARK_BLUE = [11, 30, 116]
const BLACK = [0, 0, 0]
const GRAY = [210, 210, 210]

function role(x) {
  const n = x.name
  const s = x.box.size.map((v) => v * 1000)
  const wide = Math.max(s[0], s[1])
  if (/syringe_barrel/i.test(n)) return 'syringe'
  if (/syringe_plunger/i.test(n)) return 'plunger'
  if (/bar30|bar02|ms5837/i.test(n)) return 'depth_sensor'
  if (/wlp|bulkhead|penetrator/i.test(n)) return 'penetrator'
  if (/^board/i.test(n)) return 'light_board'
  if (/enclosure/i.test(n)) return 'tube'
  if (n === '包覆2') return 'module'
  if (near(x.color, PURPLE)) return 'frame'
  if (near(x.color, ORANGE_RED)) return 'motor'
  if (near(x.color, GREEN)) return 'battery'
  if (near(x.color, DARK_BLUE)) return 'ring'
  if (near(x.color, BLACK) && wide < 20) return 'syringe_tip'
  if (near(x.color, ORANGE) && wide < 40) return 'plunger_plate'
  if (near(x.color, GRAY) && wide > 70) return 'cap'
  if (wide < 70 && s[2] < 15) return 'plunger_yoke'
  return 'part'
}

// Name each body: role plus a suffix that's stable across re-exports
// (sorted by height, then by side).
const byRole = new Map()
for (const x of kept) {
  x.role = role(x)
  if (!byRole.has(x.role)) byRole.set(x.role, [])
  byRole.get(x.role).push(x)
}
for (const [r, list] of byRole) {
  list.sort((a, b) => a.box.ctr[2] - b.box.ctr[2] || a.box.ctr[1] - b.box.ctr[1])
  list.forEach((x, k) => {
    if (list.length === 1) x.node = r
    else if (r === 'cap' || r === 'frame') x.node = `${r}_${k === 0 ? 'bottom' : k === list.length - 1 ? 'top' : k}`
    else x.node = `${r}_${String.fromCharCode(97 + k)}`
  })
}

// ---- Build the glTF document ----
const doc = new Document()
const buffer = doc.createBuffer()
const scene = doc.createScene('Float')
const floatNode = doc.createNode('float')
scene.addChild(floatNode)

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
const materials = new Map()
function materialFor(x) {
  const key = x.color.join(',')
  if (!materials.has(key)) {
    const [r, g, b] = x.color.map((v) => srgbToLinear(v / 255))
    materials.set(key, doc.createMaterial(`mat_${x.role}`).setBaseColorFactor([r, g, b, 1]).setRoughnessFactor(0.55).setMetallicFactor(0.1))
  }
  return materials.get(key)
}

let tris = 0
for (const x of kept) {
  const p = x.m.attributes.position.array
  const nrm = x.m.attributes.normal?.array
  const n = p.length / 3
  // CAD is Z-up; glTF is Y-up:  (x, y, z) → (x, z, -y), axis on origin.
  const pos = new Float32Array(n * 3)
  for (let k = 0; k < n; k++) {
    pos[k * 3] = p[k * 3] - axis[0]
    pos[k * 3 + 1] = p[k * 3 + 2] - zMid
    pos[k * 3 + 2] = -(p[k * 3 + 1] - axis[1])
  }
  const c = bbox(pos).ctr
  for (let k = 0; k < n; k++) for (let a = 0; a < 3; a++) pos[k * 3 + a] -= c[a]
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(x.m.index.array)).setBuffer(buffer))
    .setMaterial(materialFor(x))
  if (nrm) {
    const nn = new Float32Array(n * 3)
    for (let k = 0; k < n; k++) {
      nn[k * 3] = nrm[k * 3]
      nn[k * 3 + 1] = nrm[k * 3 + 2]
      nn[k * 3 + 2] = -nrm[k * 3 + 1]
    }
    prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nn).setBuffer(buffer))
  }
  tris += x.m.index.array.length / 3
  const node = doc.createNode(x.node).setMesh(doc.createMesh(x.node).addPrimitive(prim)).setTranslation(c)
  node.setExtras({ role: x.role, cadName: x.name })
  floatNode.addChild(node)
}

doc.createExtension(KHRDracoMeshCompression).setRequired(true)
await doc.transform(weld(), dedup(), prune(), draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10 }))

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
console.log(`float.glb: ${kept.length} parts, ${tris} triangles, ${kb} KB`)
console.log(`height ${((zMax - zMin) * 1000).toFixed(1)} mm, tube Ø ${(radius * 2000).toFixed(1)} mm`)
console.log('parts:', kept.map((x) => x.node).join(', '))
console.log('dropped:', dropped.join('; '))
