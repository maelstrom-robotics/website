/**
 * Soft light, worked out once.  Run with:  npm run model  (last step), or
 *   node scripts/bake-light.mjs
 *
 * Casts rays around the robots to see how much light can reach each point,
 * and saves the answer. It's what gives the 3D views their depth (dark
 * inside the frame, soft shading where parts meet) without the visitor's
 * phone having to work any of it out. Everything goes in src/assets/models/.
 *
 *  - ROV: a small 3D grid of light around the robot, stored as one grey
 *    picture of its slices, rov-light.webp (layout in
 *    src/data/rov-light.json), plus the soft shadow on the floor under it,
 *    rov-shadow.webp. The models themselves aren't touched.
 *  - Float: two numbers per vertex, stored in float.glb (attribute _LIGHT):
 *    x = shading with the float put together, y = each part on its own.
 *    The site blends the two as the float comes apart. Long parts like the
 *    frame's legs only have points at their ends, so their triangles are
 *    split first; otherwise there'd be nowhere to store the shading. The
 *    shapes don't change.
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MODELS = path.join(root, 'src', 'assets', 'models')
const DATA = path.join(root, 'src', 'data')

const VOXEL = 0.0075 // m, grid spacing
const PAD = 0.018 // m, empty margin round the ROV

/* ---------- ray casting (worker threads) ---------- */

const hash = (i) => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453
  return s - Math.floor(s)
}
/** Evenly spread directions: a whole sphere, or a hemisphere weighted to straight up. */
function spread(n, sphere) {
  const golden = Math.PI * (3 - Math.sqrt(5))
  return Array.from({ length: n }, (_, i) => {
    const u = (i + 0.5) / n
    const y = sphere ? 1 - 2 * u : Math.sqrt(1 - u)
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    return [r * Math.cos(i * golden), y, r * Math.sin(i * golden)]
  })
}

if (!isMainThread) {
  const bvhs = workerData.sets.map((s) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s), 3))
    return new MeshBVH(g, { maxLeafTris: 6 })
  })
  const ray = new THREE.Ray()
  const n = new THREE.Vector3()
  const t = new THREE.Vector3()
  const b = new THREE.Vector3()
  const shade = (d, reach) => Math.pow(1 - d / reach, 1.25)

  /** Surface points: how open is the hemisphere above each one? */
  function surface({ pos, nrm, set, from, to, rays, reach }) {
    const P = new Float32Array(pos)
    const N = new Float32Array(nrm)
    const dirs = spread(rays, false)
    const out = new Float32Array(to - from)
    const bad = new Uint8Array(to - from)
    for (let v = from; v < to; v++) {
      n.fromArray(N, v * 3).normalize()
      t.set(Math.abs(n.x) > 0.8 ? 0 : 1, Math.abs(n.x) > 0.8 ? 1 : 0, 0).cross(n).normalize()
      b.crossVectors(n, t)
      const a = hash(v) * Math.PI * 2
      const [cs, sn] = [Math.cos(a), Math.sin(a)]
      ray.origin.fromArray(P, v * 3).addScaledVector(n, 4e-4)
      let dark = 0
      let inside = 0
      for (const [dx, dy, dz] of dirs) {
        const x = dx * cs - dz * sn
        const z = dx * sn + dz * cs
        ray.direction.set(t.x * x + n.x * dy + b.x * z, t.y * x + n.y * dy + b.y * z, t.z * x + n.z * dy + b.z * z)
        const hit = bvhs[set].raycastFirst(ray, THREE.DoubleSide, 0, reach)
        if (!hit) continue
        dark += shade(hit.distance, reach)
        if (hit.distance < 0.004 && hit.face.normal.dot(ray.direction) > 0) inside++
      }
      out[v - from] = 1 - dark / rays
      if (inside > rays * 0.45) bad[v - from] = 1
    }
    return { out, bad }
  }

  /**
   * Grid points: how open is each direction? Kept as an average (c0) plus
   * which way the openness leans (c1), enough to shade any surface that
   * passes through, whichever way it faces.
   */
  function grid({ dims, min, step, from, to, rays, reach }) {
    const dirs = spread(rays, true)
    const out = new Float32Array((to - from) * 4)
    const bad = new Uint8Array(to - from)
    for (let i = from; i < to; i++) {
      const x = i % dims[0]
      const y = Math.floor(i / dims[0]) % dims[1]
      const z = Math.floor(i / (dims[0] * dims[1]))
      ray.origin.set(min[0] + (x + 0.5) * step, min[1] + (y + 0.5) * step, min[2] + (z + 0.5) * step)
      let c0 = 0
      let [cx, cy, cz] = [0, 0, 0]
      let inside = 0
      for (const d of dirs) {
        ray.direction.set(d[0], d[1], d[2])
        const hit = bvhs[0].raycastFirst(ray, THREE.DoubleSide, 0, reach)
        const open = hit ? 1 - shade(hit.distance, reach) : 1
        if (hit && hit.face.normal.dot(ray.direction) > 0) inside++
        c0 += open
        cx += open * d[0]
        cy += open * d[1]
        cz += open * d[2]
      }
      const o = (i - from) * 4
      out[o] = c0 / rays
      out[o + 1] = cx / rays
      out[o + 2] = cy / rays
      out[o + 3] = cz / rays
      if (inside > rays * 0.5) bad[i - from] = 1
    }
    return { out, bad }
  }
  parentPort.on('message', (job) => {
    const r = job.type === 'grid' ? grid(job) : surface(job)
    parentPort.postMessage({ id: job.id, ...r })
  })
}

/* ---------- main thread ---------- */

/** Run jobs across every core; `done(job, result)` for each. */
async function run(sets, jobs, done) {
  const pool = Array.from({ length: Math.max(1, Math.min(8, os.cpus().length)) }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { sets } }))
  await new Promise((resolve, reject) => {
    let next = 0
    let left = jobs.length
    const give = (w) => {
      if (next < jobs.length) w.postMessage({ id: next, ...jobs[next++] })
    }
    for (const w of pool) {
      w.on('error', reject)
      w.on('message', (m) => {
        done(jobs[m.id], m)
        if (--left === 0) resolve()
        else give(w)
      })
      give(w)
      give(w)
    }
  })
  await Promise.all(pool.map((w) => w.terminate()))
}

/** Split long triangles until no edge is longer than `max`. Shared edges split alike, so nothing opens up. */
function subdivide(pos, nrm, idx, max) {
  const P = Array.from(pos)
  const N = Array.from(nrm)
  let tris = Array.from(idx)
  const mids = new Map()
  const long = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) > max
  const mid = (a, b) => {
    const k = a < b ? a * 16777216 + b : b * 16777216 + a
    if (!mids.has(k)) {
      mids.set(k, P.length / 3)
      for (let c = 0; c < 3; c++) P.push((P[a * 3 + c] + P[b * 3 + c]) / 2)
      const n = [0, 1, 2].map((c) => N[a * 3 + c] + N[b * 3 + c])
      const l = Math.hypot(...n) || 1
      N.push(...n.map((v) => v / l))
    }
    return mids.get(k)
  }
  for (let again = true; again; ) {
    again = false
    const out = []
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]]
      const [ab, bc, ca] = [long(a, b), long(b, c), long(c, a)]
      const n = +ab + +bc + +ca
      if (n) again = true
      if (n === 0) out.push(a, b, c)
      else if (n === 3) {
        const [x, y, z] = [mid(a, b), mid(b, c), mid(c, a)]
        out.push(a, x, z, x, b, y, z, y, c, x, y, z)
      } else if (n === 1) {
        const [p, q, r] = ab ? [a, b, c] : bc ? [b, c, a] : [c, a, b] // long edge first
        const m = mid(p, q)
        out.push(p, m, r, m, q, r)
      } else {
        const [p, q, r] = !ab ? [a, b, c] : !bc ? [b, c, a] : [c, a, b] // short edge first
        const [y, z] = [mid(q, r), mid(r, p)]
        out.push(p, q, y, p, y, z, z, y, r)
      }
    }
    tris = out
  }
  return { pos: new Float32Array(P), nrm: new Float32Array(N), idx: new Uint32Array(tris) }
}

const shared = (arr) => {
  const s = new Float32Array(new SharedArrayBuffer(arr.length * 4))
  s.set(arr)
  return s
}

async function main() {
  const { NodeIO } = await import('@gltf-transform/core')
  const { KHRDracoMeshCompression } = await import('@gltf-transform/extensions')
  const { draco, prune } = await import('@gltf-transform/functions')
  const { default: draco3d } = await import('draco3dgltf')
  const { default: sharp } = await import('sharp')
  const io = new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({
    'draco3d.encoder': await draco3d.createEncoderModule(),
    'draco3d.decoder': await draco3d.createDecoderModule(),
  })

  /** Every mesh of a model, in place, with whether it's see-through. */
  async function read(file, maxEdge = Infinity) {
    const doc = await io.read(path.join(MODELS, file))
    const parts = []
    for (const node of doc.getRoot().listNodes()) {
      const T = node.getWorldTranslation()
      for (const prim of node.getMesh()?.listPrimitives() ?? []) {
        const clear = (prim.getMaterial()?.getBaseColorFactor()[3] ?? 1) < 0.9
        let g = { pos: prim.getAttribute('POSITION').getArray(), nrm: prim.getAttribute('NORMAL').getArray(), idx: prim.getIndices().getArray() }
        if (!clear) g = subdivide(g.pos, g.nrm, g.idx, maxEdge)
        const world = shared(Float32Array.from(g.pos, (v, i) => v + T[i % 3]))
        parts.push({ prim, world, pos: g.pos, nrm: shared(g.nrm), idx: g.idx, clear })
      }
    }
    return { doc, parts }
  }
  /** Triangles for the ray caster. Clear parts are left out: light passes through them. */
  const soup = (parts) => {
    const list = parts.length > 1 ? parts.filter((p) => !p.clear) : parts
    const out = new Float32Array(new SharedArrayBuffer(list.reduce((s, p) => s + p.idx.length, 0) * 12))
    let o = 0
    for (const p of list) for (const v of p.idx) for (let c = 0; c < 3; c++) out[o++] = p.world[v * 3 + c]
    return out.buffer
  }
  const CHUNK = 1200
  const chunks = (n) => Array.from({ length: Math.ceil(n / CHUNK) }, (_, i) => ({ from: i * CHUNK, to: Math.min(n, (i + 1) * CHUNK) }))
  const only = process.argv.slice(2)
  const want = (k) => !only.length || only.includes(k)

  /* ----- ROV: a grid of light, and its shadow ----- */
  if (want('rov') && fs.existsSync(path.join(MODELS, 'rov.glb'))) {
    const t0 = Date.now()
    const { parts } = await read('rov.glb')
    const lo = [Infinity, Infinity, Infinity]
    const hi = [-Infinity, -Infinity, -Infinity]
    for (const p of parts) p.world.forEach((v, i) => ((lo[i % 3] = Math.min(lo[i % 3], v)), (hi[i % 3] = Math.max(hi[i % 3], v))))
    const min = lo.map((v) => v - PAD)
    const dims = hi.map((v, i) => Math.ceil((v + PAD - min[i]) / VOXEL))
    const total = dims[0] * dims[1] * dims[2]
    const cells = new Float32Array(total * 4)
    const bad = new Uint8Array(total)

    const S = 96
    const HALF = 0.42
    const fp = new Float32Array(new SharedArrayBuffer(S * S * 12))
    const fn = new Float32Array(new SharedArrayBuffer(S * S * 12))
    for (let i = 0; i < S * S; i++) {
      fp.set([((i % S) + 0.5) / S * 2 * HALF - HALF, lo[1] - 0.03, (Math.floor(i / S) + 0.5) / S * 2 * HALF - HALF], i * 3)
      fn[i * 3 + 1] = 1
    }
    const floor = new Float32Array(S * S)

    await run(
      [soup(parts)],
      [
        ...chunks(total).map((c) => ({ ...c, type: 'grid', dims, min, step: VOXEL, rays: 160, reach: 0.24 })),
        ...chunks(S * S).map((c) => ({ ...c, type: 'floor', pos: fp.buffer, nrm: fn.buffer, set: 0, rays: 200, reach: 0.34 })),
      ],
      (job, r) => {
        if (job.type === 'floor') floor.set(r.out, job.from)
        else {
          cells.set(r.out, job.from * 4)
          bad.set(r.bad, job.from)
        }
      },
    )
    // Grid points inside solid parts know nothing: borrow from their neighbours.
    const at = (x, y, z) => x + dims[0] * (y + dims[1] * z)
    for (let pass = 0; pass < 4; pass++) {
      const was = Uint8Array.from(bad)
      for (let z = 0; z < dims[2]; z++)
        for (let y = 0; y < dims[1]; y++)
          for (let x = 0; x < dims[0]; x++) {
            const i = at(x, y, z)
            if (!was[i]) continue
            const sum = [0, 0, 0, 0]
            let k = 0
            for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
              const [X, Y, Z] = [x + dx, y + dy, z + dz]
              if (X < 0 || Y < 0 || Z < 0 || X >= dims[0] || Y >= dims[1] || Z >= dims[2]) continue
              const j = at(X, Y, Z)
              if (was[j]) continue
              for (let c = 0; c < 4; c++) sum[c] += cells[j * 4 + c]
              k++
            }
            if (!k) continue
            for (let c = 0; c < 4; c++) cells[i * 4 + c] = sum[c] / k
            bad[i] = 0
          }
    }
    // One grey picture: 4 blocks (one per number), slices side by side.
    const cols = 13
    const rows = Math.ceil(dims[2] / cols)
    const W = cols * dims[0]
    const H = rows * dims[1] * 4
    const px = Buffer.alloc(W * H)
    for (let c = 0; c < 4; c++)
      for (let z = 0; z < dims[2]; z++)
        for (let y = 0; y < dims[1]; y++)
          for (let x = 0; x < dims[0]; x++) {
            const v = cells[at(x, y, z) * 4 + c]
            const e = c === 0 ? v : v * 2 + 0.5
            px[((c * rows + Math.floor(z / cols)) * dims[1] + y) * W + (z % cols) * dims[0] + x] = Math.round(Math.min(1, Math.max(0, e)) * 255)
          }
    const out = path.join(MODELS, 'rov-light.webp')
    await sharp(px, { raw: { width: W, height: H, channels: 1 } }).webp({ quality: 82, effort: 6 }).toFile(out)
    fs.mkdirSync(DATA, { recursive: true })
    fs.writeFileSync(path.join(DATA, 'rov-light.json'), JSON.stringify({ dims, min: min.map((v) => +v.toFixed(5)), step: VOXEL, cols, rows, floor: { y: +(lo[1]).toFixed(4), size: HALF * 2 } }, null, 2) + '\n')

    // Even out the grain a couple of times, then draw the shadow.
    for (let pass = 0; pass < 3; pass++) {
      const was = Float32Array.from(floor)
      for (let i = 0; i < S * S; i++) {
        const [x, y] = [i % S, Math.floor(i / S)]
        let sum = 0
        let k = 0
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            if (x + dx < 0 || y + dy < 0 || x + dx >= S || y + dy >= S) continue
            sum += was[(y + dy) * S + x + dx]
            k++
          }
        floor[i] = sum / k
      }
    }
    const sh = Buffer.alloc(S * S * 4)
    for (let i = 0; i < S * S; i++) {
      const x = ((i % S) + 0.5) / S - 0.5
      const y = (Math.floor(i / S) + 0.5) / S - 0.5
      // Fades to nothing by the picture's edge, so no square shows.
      const edge = THREE.MathUtils.smoothstep(0.5 - Math.hypot(x, y), 0, 0.22)
      sh[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, (1 - floor[i]) * edge)) * 255)
    }
    const shOut = path.join(MODELS, 'rov-shadow.webp')
    await sharp(sh, { raw: { width: S, height: S, channels: 4 } }).resize(256, 256, { kernel: 'cubic' }).webp({ quality: 80, alphaQuality: 90 }).toFile(shOut)
    console.log(`rov-light.webp: ${dims.join('×')} grid, ${W}×${H} px, ${(fs.statSync(out).size / 1024).toFixed(0)} KB; rov-shadow.webp ${(fs.statSync(shOut).size / 1024).toFixed(1)} KB; ${((Date.now() - t0) / 1000).toFixed(0)} s`)
  }

  /* ----- Float: shading per vertex ----- */
  if (want('float')) {
    const t0 = Date.now()
    const file = path.join(MODELS, 'float.glb')
    const before = fs.statSync(file).size
    const { doc, parts } = await read('float.glb', 0.011)
    const jobs = []
    for (const [i, p] of parts.entries()) {
      const n = p.world.length / 3
      Object.assign(p, { a: new Float32Array(n), b: new Float32Array(n), bad: new Uint8Array(n) })
      for (const c of chunks(n)) {
        const base = { ...c, type: 'surface', pos: p.world.buffer, nrm: p.nrm.buffer, rays: 128, reach: 0.05 }
        jobs.push({ ...base, set: 0, part: i, slot: 'a' }, { ...base, set: i + 1, part: i, slot: 'b' })
      }
    }
    await run([soup(parts), ...parts.map((p) => soup([p]))], jobs, (job, r) => {
      parts[job.part][job.slot].set(r.out, job.from)
      if (job.slot === 'a') parts[job.part].bad.set(r.bad, job.from)
    })
    const buffer = doc.getRoot().listBuffers()[0]
    for (const p of parts) {
      const n = p.a.length
      const near = Array.from({ length: n }, () => [])
      for (let i = 0; i < p.idx.length; i += 3) {
        const [a, b, c] = [p.idx[i], p.idx[i + 1], p.idx[i + 2]]
        near[a].push(b, c)
        near[b].push(c, a)
        near[c].push(a, b)
      }
      // Points touching or inside another part: take the part's own shading.
      for (let v = 0; v < n; v++) if (p.bad[v]) p.a[v] = p.b[v] * 0.55
      const light = new Uint8Array(n * 2)
      ;[p.a, p.b].forEach((arr, k) => {
        for (let v = 0; v < n; v++) {
          const m = near[v].length ? near[v].reduce((s, w) => s + arr[w], 0) / near[v].length : arr[v]
          light[v * 2 + k] = Math.round(Math.min(1, Math.max(0, arr[v] * 0.5 + m * 0.5)) * 255)
        }
      })
      const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
      p.prim
        .setAttribute('POSITION', accessor('VEC3', Float32Array.from(p.pos)))
        .setAttribute('NORMAL', accessor('VEC3', Float32Array.from(p.nrm)))
        .setIndices(accessor('SCALAR', n < 65535 ? Uint16Array.from(p.idx) : Uint32Array.from(p.idx)))
        .setAttribute('_LIGHT', accessor('VEC2', light).setNormalized(true))
    }
    doc.createExtension(KHRDracoMeshCompression).setRequired(true)
    await doc.transform(prune({ keepExtras: true, keepAttributes: true }), draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10, quantizeGeneric: 8 }))
    await io.write(file, doc)
    console.log(`float.glb: shading for ${parts.reduce((s, p) => s + p.a.length, 0)} points, ${(before / 1024).toFixed(0)} → ${(fs.statSync(file).size / 1024).toFixed(0)} KB; ${((Date.now() - t0) / 1000).toFixed(0)} s`)
  }
}

if (isMainThread) await main()
