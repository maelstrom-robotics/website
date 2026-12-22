/**
 * ROV CAD → web models.  Run with:  npm run model   (or node scripts/rov-to-glb.mjs)
 *
 * Reads the Onshape glTF export in assets/ (44 MB, ~600k triangles, 15k+
 * primitives) and writes two small copies:
 *  - src/assets/models/rov.glb       detailed, for the drag-to-turn viewer
 *  - src/assets/models/rov-lite.glb  lighter, for the hero (shown small)
 * Each one:
 *  - drops parts that sit outside the frame (three servos float ~20 cm
 *    away in the export, like the float's stray chips),
 *  - merges every part that shares a material into one mesh (the robot is
 *    shown whole, so ~30 draw calls instead of 15,000),
 *  - turns it upright (Onshape is Z-up; the web is Y-up) and centres it,
 *  - simplifies with meshoptimizer (the connectors alone were 100k+
 *    triangles each) and Draco-compresses.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import draco3d from 'draco3dgltf'
import { MeshoptSimplifier } from 'meshoptimizer'
import { getBounds, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, KHRDracoMeshCompression } from '@gltf-transform/extensions'
import { dedup, draco, flatten, join, prune, simplify, transformMesh, weld } from '@gltf-transform/functions'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ASSETS = path.join(root, 'assets')
const MODELS = path.join(root, 'src', 'assets', 'models')

// Simplification error, as a fraction of each mesh's size.
const BUILDS = [
  { file: 'rov.glb', error: Number(process.env.ROV_ERROR ?? 0.0012) },
  // Lite: also skips parts under 25 mm (screws, connectors, bearings) —
  // invisible at hero size, and most of the triangles.
  { file: 'rov-lite.glb', error: Number(process.env.ROV_LITE_ERROR ?? 0.006), minPartMm: 25 },
]

const src = fs.readdirSync(ASSETS).find((f) => /^main assembly.*\.glb$/i.test(f))
if (!src) {
  console.log('rov: no "Main Assembly*.glb" in assets/ — skipping')
  process.exit(0)
}

await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
})

const count = (rootDef) => {
  let t = 0
  for (const m of rootDef.listMeshes()) for (const p of m.listPrimitives()) t += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3
  return Math.round(t)
}

// column-major 4×4: a · b
const mul = (a, b) => {
  const o = new Array(16).fill(0)
  for (let col = 0; col < 4; col++)
    for (let row = 0; row < 4; row++)
      for (let k = 0; k < 4; k++) o[col * 4 + row] += a[k * 4 + row] * b[col * 4 + k]
  return o
}

function worldBox(node) {
  const mesh = node.getMesh()
  const M = node.getWorldMatrix()
  const mn = [Infinity, Infinity, Infinity]
  const mx = [-Infinity, -Infinity, -Infinity]
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')
    const a = pos.getMin([0, 0, 0])
    const b = pos.getMax([0, 0, 0])
    for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) {
      const v = [
        M[0] * x + M[4] * y + M[8] * z + M[12],
        M[1] * x + M[5] * y + M[9] * z + M[13],
        M[2] * x + M[6] * y + M[10] * z + M[14],
      ]
      for (let k = 0; k < 3; k++) {
        mn[k] = Math.min(mn[k], v[k])
        mx[k] = Math.max(mx[k], v[k])
      }
    }
  }
  return { mn, mx, ctr: mn.map((v, k) => (v + mx[k]) / 2), vol: mx.reduce((s, v, k) => s * Math.max(1e-6, v - mn[k]), 1) }
}

async function build({ file, error, minPartMm = 0 }, first) {
  const doc = await io.read(path.join(ASSETS, src))
  const rootDef = doc.getRoot()
  if (first) console.log(`rov: ${src} — ${rootDef.listNodes().length} nodes, ${count(rootDef)} unique triangles`)

  // ---- 1. Drop parts outside the frame ----
  const parts = rootDef.listNodes().filter((n) => n.getMesh()).map((n) => ({ n, ...worldBox(n) }))
  // The frame = union of the ten largest bodies (plates, rails).
  const big = [...parts].sort((a, b) => b.vol - a.vol).slice(0, 10)
  const fmn = [0, 1, 2].map((k) => Math.min(...big.map((p) => p.mn[k])))
  const fmx = [0, 1, 2].map((k) => Math.max(...big.map((p) => p.mx[k])))
  const pad = fmx.map((v, k) => (v - fmn[k]) * 0.12)
  const dropped = []
  for (const p of parts) {
    const outside = p.ctr.some((c, k) => c < fmn[k] - pad[k] || c > fmx[k] + pad[k])
    if (outside) {
      dropped.push(`${p.n.getName()} (${p.ctr.map((c) => Math.round(c * 1000)).join(', ')} mm)`)
      p.n.setMesh(null)
    }
  }
  if (first) console.log(`rov: frame ${fmx.map((v, k) => Math.round((v - fmn[k]) * 1000)).join(' × ')} mm; dropped ${dropped.length}: ${dropped.join('; ')}`)
  if (minPartMm) {
    let small = 0
    for (const p of parts) {
      if (!p.n.getMesh()) continue
      const largest = Math.max(...p.mx.map((v, k) => v - p.mn[k])) * 1000
      if (largest < minPartMm) {
        p.n.setMesh(null)
        small++
      }
    }
    console.log(`${file}: skipped ${small} parts under ${minPartMm} mm`)
  }

  // ---- 2. Merge, weld, simplify ----
  await doc.transform(dedup(), prune(), flatten(), join({ keepMeshes: false, keepNamed: false }), weld())
  await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: 0, error, lockBorder: false }), dedup(), prune())

  // ---- 3. Upright (Z-up → Y-up) and centred on the origin ----
  const scene = rootDef.listScenes()[0]
  const b = getBounds(scene)
  const c = b.min.map((v, k) => (v + b.max[k]) / 2)
  // x' = x, y' = z, z' = -y, after moving the centre to the origin.
  const UP = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, -c[0], -c[2], c[1], 1]
  const meshNodes = []
  scene.traverse((n) => n.getMesh() && meshNodes.push(n))
  const uses = new Map()
  for (const n of meshNodes) uses.set(n.getMesh(), (uses.get(n.getMesh()) ?? 0) + 1)
  // Read every world matrix before changing any node.
  const worlds = meshNodes.map((n) => n.getWorldMatrix())
  meshNodes.forEach((n, i) => {
    // Bake each node's own placement into its vertices, then turn upright.
    let mesh = n.getMesh()
    if (uses.get(mesh) > 1) n.setMesh((mesh = mesh.clone()))
    transformMesh(mesh, mul(UP, worlds[i]))
  })
  // Any parent groups must be identity too, or baked parts would move twice.
  scene.traverse((n) => n.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]))

  // ---- 4. Compress ----
  doc.createExtension(KHRDracoMeshCompression).setRequired(true)
  await doc.transform(prune(), draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10 }))
  for (const ext of rootDef.listExtensionsUsed()) {
    if (ext.extensionName !== 'KHR_draco_mesh_compression' && ext.extensionName !== 'KHR_materials_emissive_strength') ext.dispose()
  }
  const out = path.join(MODELS, file)
  fs.mkdirSync(MODELS, { recursive: true })
  await io.write(out, doc)

  const nb = getBounds(scene)
  console.log(
    `${file}: ${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${count(rootDef)} triangles, ${rootDef.listMeshes().length} meshes, ` +
      `size ${nb.max.map((v, k) => Math.round((v - nb.min[k]) * 1000)).join(' × ')} mm (x × y-up × z)`,
  )
}

for (const [i, b] of BUILDS.entries()) await build(b, i === 0)
