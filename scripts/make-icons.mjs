/**
 * Logo + icon assets.  Run with:  npm run icons
 *
 * From assets/logo.png (526×474 PNG, transparent; the art itself is ~320 px):
 *  - public/logo/logo.webp      trimmed full-resolution mark (never upscaled)
 *  - public/logo/logo-off.webp  same mark with its seven lights switched off
 *  - public/logo/logo-nav.webp  96 px tall, for the nav
 *  - src/data/logo-lights.json  where each light sits (percent of the mark)
 *  - public/favicon-32.png, public/apple-touch-icon.png
 *  - public/grain.png           tiling film grain
 *
 * The logo's violet body is only ~1.1–1.4:1 against the deep-water
 * background, so the icons sit on a lighter water tone to keep their shape.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(root, 'assets', 'logo.png')
const OUT = path.join(root, 'public')
fs.mkdirSync(path.join(OUT, 'logo'), { recursive: true })
fs.mkdirSync(path.join(root, 'src', 'data'), { recursive: true })

// Trim the transparent margin (threshold ignores faint stray alpha).
const trimmed = await sharp(SRC).trim({ threshold: 10 }).png().toBuffer()
const { data, info } = await sharp(trimmed).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const W = info.width
const H = info.height
console.log(`logo art: ${W}×${H} px`)

// ---- Find the seven lights: warm, saturated pixel clusters ----
const warm = new Uint8Array(W * H)
for (let i = 0; i < W * H; i++) {
  const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], a = data[i * 4 + 3]
  if (a > 160 && r > 150 && r > g + 45 && r > b + 35) warm[i] = 1
}
const seen = new Uint8Array(W * H)
const lights = []
for (let s = 0; s < W * H; s++) {
  if (!warm[s] || seen[s]) continue
  const stack = [s]
  seen[s] = 1
  let n = 0, sx = 0, sy = 0
  while (stack.length) {
    const p = stack.pop()
    const x = p % W, y = (p / W) | 0
    n++; sx += x; sy += y
    for (const q of [p - 1, p + 1, p - W, p + W]) {
      if (q < 0 || q >= W * H || seen[q] || !warm[q]) continue
      if (Math.abs((q % W) - x) > 1) continue
      seen[q] = 1
      stack.push(q)
    }
  }
  if (n >= 25) lights.push({ x: sx / n, y: sy / n, r: Math.sqrt(n / Math.PI), n })
}
// Centre light first, then the rest clockwise from the top-left.
const cx = W / 2
lights.sort((a, b) => b.n - a.n)
const centre = lights.reduce((best, l) => (Math.abs(l.x - cx) < Math.abs(best.x - cx) ? l : best), lights[0])
const rest = lights.filter((l) => l !== centre)
  .sort((a, b) => Math.atan2(a.y - H / 2, a.x - cx) - Math.atan2(b.y - H / 2, b.x - cx))
const ordered = [centre, ...rest]
console.log(`lights found: ${ordered.length}`)
fs.writeFileSync(
  path.join(root, 'src', 'data', 'logo-lights.json'),
  JSON.stringify(
    {
      width: W,
      height: H,
      lights: ordered.map((l) => ({
        x: +((l.x / W) * 100).toFixed(2),
        y: +((l.y / H) * 100).toFixed(2),
        r: +((l.r / W) * 100).toFixed(2),
      })),
    },
    null,
    2,
  ) + '\n',
)

// ---- Lights-off version: warm pixels pulled into the body's violet ----
const off = Buffer.from(data)
for (let i = 0; i < W * H; i++) {
  const r = off[i * 4], g = off[i * 4 + 1], b = off[i * 4 + 2], a = off[i * 4 + 3]
  if (a < 40) continue
  const warmth = r - Math.max(g, b)
  if (warmth < 30) continue
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const k = Math.min(1, (warmth - 30) / 90) // how much of a "light" this pixel is
  const dim = 0.32 * lum
  off[i * 4] = Math.round(r * (1 - k) + (dim + 22) * k)
  off[i * 4 + 1] = Math.round(g * (1 - k) + (dim * 0.62 + 8) * k)
  off[i * 4 + 2] = Math.round(b * (1 - k) + (dim + 30) * k)
}

const webp = { quality: 92, alphaQuality: 100, effort: 6 }
await sharp(trimmed).webp(webp).toFile(path.join(OUT, 'logo', 'logo.webp'))
await sharp(off, { raw: { width: W, height: H, channels: 4 } }).webp(webp).toFile(path.join(OUT, 'logo', 'logo-off.webp'))
await sharp(trimmed).resize({ height: 96 }).webp(webp).toFile(path.join(OUT, 'logo', 'logo-nav.webp'))

// ---- Icons on a lighter water tone so the violet silhouette reads ----
async function icon(size, pad, file, radius = 0) {
  const inner = Math.round(size * (1 - pad * 2))
  const mark = await sharp(trimmed).resize({ width: inner, height: inner, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
  const bg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
       <defs><radialGradient id="g" cx="50%" cy="42%" r="70%">
         <stop offset="0" stop-color="#3f6f76"/><stop offset="1" stop-color="#0f2a30"/>
       </radialGradient></defs>
       <rect width="${size}" height="${size}" rx="${radius}" fill="url(#g)"/>
     </svg>`,
  )
  await sharp(bg).composite([{ input: mark, gravity: 'center' }]).png({ compressionLevel: 9 }).toFile(path.join(OUT, file))
}
await icon(32, 0.04, 'favicon-32.png', 6)
await icon(180, 0.12, 'apple-touch-icon.png')

// ---- Film grain: soft, tileable, mostly transparent ----
const G = 160
const grain = Buffer.alloc(G * G * 4)
let seed = 1337
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
for (let i = 0; i < G * G; i++) {
  const v = rand()
  const light = v > 0.5
  grain[i * 4] = grain[i * 4 + 1] = grain[i * 4 + 2] = light ? 235 : 0
  grain[i * 4 + 3] = Math.round(Math.abs(v - 0.5) * 2 * 150)
}
await sharp(grain, { raw: { width: G, height: G, channels: 4 } }).png({ compressionLevel: 9 }).toFile(path.join(OUT, 'grain.png'))

for (const f of ['logo/logo.webp', 'logo/logo-off.webp', 'logo/logo-nav.webp', 'favicon-32.png', 'apple-touch-icon.png', 'grain.png']) {
  console.log(f.padEnd(22), `${(fs.statSync(path.join(OUT, f)).size / 1024).toFixed(1)} KB`)
}
