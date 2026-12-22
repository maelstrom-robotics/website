/**
 * Logo + icon assets.  Run with:  npm run icons
 *
 * From assets/logo.png (1080×1080, black on white) it traces the logo to
 * vector, so it's sharp at any size and can be drawn in black or white:
 *  - public/logo/logo.svg         the whole logo: #mark (frame + lines) and
 *                                 #word (the MAELSTROM lettering). Coloured
 *                                 by whatever uses it (currentColor).
 *  - src/data/logo.json           its viewBox and the wordmark's own box
 *  - public/favicon.svg / favicon-32.png, public/apple-touch-icon.png
 *
 * The PNG has a few stray 1–2 px specks between the letters (left over from
 * where the lines were cut away behind them); those are not traced.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

// The tracer ships as a browser module; give it the few globals it looks for.
globalThis.require = createRequire(import.meta.url)
globalThis.__filename = fileURLToPath(import.meta.url)
globalThis.__dirname = path.dirname(globalThis.__filename)
globalThis.ImageData ??= class ImageData {
  constructor(data, width, height) {
    Object.assign(this, { data, width, height })
  }
}
const { init, potrace } = await import('esm-potrace-wasm')
await init()

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(root, 'assets', 'logo.png')
const OUT = path.join(root, 'public')
fs.mkdirSync(path.join(OUT, 'logo'), { recursive: true })

const UP = 6 // trace at 6× so the thin lines (1.3 px in the PNG) stay smooth
const meta = await sharp(SRC).metadata()
const W = meta.width * UP
const H = meta.height * UP
async function inked(blur) {
  const grey = await sharp(SRC).flatten({ background: '#fff' }).greyscale().resize(W, H, { kernel: 'cubic' }).blur(blur).raw().toBuffer()
  return grey.map((v) => (v < 128 ? 1 : 0))
}
// The light blur evens out the PNG's pixel steps along the curved lines.
const ink = await inked(3)
// The lettering is traced from a crisper copy, so its corners stay square.
const crisp = await inked(0.8)

// ---- Split the art into connected shapes: letters, lines, specks ----
const label = new Int32Array(W * H)
const shapes = [null]
const stack = []
for (let s = 0; s < W * H; s++) {
  if (!ink[s] || label[s]) continue
  const id = shapes.length
  const sh = { n: 0, x0: W, x1: 0, y0: H, y1: 0 }
  label[s] = id
  stack.push(s)
  while (stack.length) {
    const p = stack.pop()
    const x = p % W
    const y = (p / W) | 0
    sh.n++
    if (x < sh.x0) sh.x0 = x
    if (x > sh.x1) sh.x1 = x
    if (y < sh.y0) sh.y0 = y
    if (y > sh.y1) sh.y1 = y
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const q = p + dy * W + dx
        if (q >= 0 && q < W * H && ink[q] && !label[q]) {
          label[q] = id
          stack.push(q)
        }
      }
  }
  shapes.push(sh)
}
const px = (v) => v / UP
const letters = new Set()
const specks = new Set()
shapes.forEach((s, id) => {
  if (!s) return
  const h = px(s.y1 - s.y0)
  const area = s.n / UP / UP
  // Letters are solid, ~50 px tall and sit on the wordmark's line.
  if (h > 45 && h < 65 && area > 500) letters.add(id)
  else if (area < 6) specks.add(id)
})
if (letters.size !== 9) throw new Error(`Expected the 9 letters of MAELSTROM, found ${letters.size}`)
console.log(`logo: ${letters.size} letters, ${shapes.length - 1 - letters.size - specks.size} line shapes, ${specks.size} stray specks skipped`)

const boxOf = (ids) => {
  const l = [...ids].map((i) => shapes[i])
  const x0 = px(Math.min(...l.map((s) => s.x0)))
  const y0 = px(Math.min(...l.map((s) => s.y0)))
  const x1 = px(Math.max(...l.map((s) => s.x1)) + 1)
  const y1 = px(Math.max(...l.map((s) => s.y1)) + 1)
  return [x0, y0, x1 - x0, y1 - y0].map((v) => +v.toFixed(1))
}

/** Trace the shapes `keep` accepts → SVG path data in the PNG's own pixels. */
async function trace(keep, { alphamax, opttolerance }) {
  const rgba = new Uint8ClampedArray(W * H * 4).fill(255)
  for (let i = 0; i < W * H; i++) if (keep(i)) rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = 0
  const out = await potrace(new ImageData(rgba, W, H), { turdsize: 0, alphamax, opticurve: 1, opttolerance, pathonly: false, extractcolors: false })
  const [, tx, ty, sx, sy] = out.match(/translate\(([-\d.]+),\s*([-\d.]+)\)\s*scale\(([-\d.]+),\s*([-\d.]+)\)/).map(Number)
  const d = [...out.matchAll(/<path[^>]* d="([^"]+)"/g)].map((m) => m[1]).join(' ')
  return toPixels(d, { tx, ty, sx, sy })
}
/** Potrace writes integers in a flipped, ×10 space; bake that away. */
function toPixels(d, { tx, ty, sx, sy }) {
  const r = (v) => String(+v.toFixed(1))
  let out = ''
  let cur = [0, 0] // current point, in rounded output units, so errors don't build up
  let start = [0, 0]
  let raw = [0, 0]
  let rawStart = [0, 0]
  const abs = ([x, y]) => [(x * sx + tx) / UP, (y * sy + ty) / UP]
  const rel = (p) => [+(p[0] - cur[0]).toFixed(1), +(p[1] - cur[1]).toFixed(1)]
  const join = (n) => n.map(r).reduce((s, v) => s + (s && !v.startsWith('-') ? ' ' : '') + v, '')
  for (const [, cmd, args] of d.matchAll(/([MmLlCcZz])([^MmLlCcZz]*)/g)) {
    const n = (args.match(/-?\d*\.?\d+/g) ?? []).map(Number)
    if (/z/i.test(cmd)) {
      out += 'z'
      cur = start
      raw = rawStart
      continue
    }
    const step = /c/i.test(cmd) ? 6 : 2
    for (let i = 0; i < n.length; i += step) {
      const pts = []
      for (let k = 0; k < step; k += 2) {
        const p = [n[i + k], n[i + k + 1]]
        pts.push(cmd === cmd.toLowerCase() ? [raw[0] + p[0], raw[1] + p[1]] : p)
      }
      const end = pts[pts.length - 1]
      if (/m/i.test(cmd) && i === 0) {
        const p = abs(end).map((v) => +v.toFixed(1))
        out += `M${join(p)}`
        cur = start = p
        rawStart = end
      } else {
        const q = pts.map((p) => rel(abs(p)))
        out += (step === 6 ? 'c' : 'l') + join(q.flat())
        const e = q[q.length - 1]
        cur = [+(cur[0] + e[0]).toFixed(1), +(cur[1] + e[1]).toFixed(1)]
      }
      raw = end
    }
  }
  return out
}

const lines = await trace((i) => label[i] && !letters.has(label[i]) && !specks.has(label[i]), { alphamax: 1, opttolerance: 3 })
/** The crisp copy, limited to some letters and the pixels hugging them. */
const HUG = [-5, 0, 5].flatMap((dy) => [-5, 0, 5].map((dx) => dy * W + dx))
const lettering = (ids) => trace((i) => crisp[i] && HUG.some((o) => ids.has(label[i + o])), { alphamax: 0.75, opttolerance: 0.6 })
const word = await lettering(letters)
const M = [...letters].sort((a, b) => shapes[a].x0 - shapes[b].x0)[0]

// ---- The frame: straight bars, measured from the PNG and drawn exactly ----
const raw = await sharp(SRC).flatten({ background: '#fff' }).greyscale().raw().toBuffer()
const at = (x, y) => 1 - raw[y * meta.width + x] / 255
/** Edge positions of a bar crossing the scan from a to b (sub-pixel). */
function bar(a, b, read) {
  let sum = 0
  let mid = 0
  for (let k = a; k <= b; k++) {
    const v = read(k)
    sum += v
    mid += v * (k + 0.5)
  }
  mid /= sum
  return [mid - sum / 2, mid + sum / 2]
}
const [fx0, fy0, fw, fh] = boxOf(shapes.map((_, i) => i).filter((i) => i && !specks.has(i) && !letters.has(i)))
const [x0, y0, x1, y1] = [fx0, fy0, fx0 + fw, fy0 + fh].map(Math.round)
const clearRow = y0 + Math.round(fh * 0.7) // rows and columns the ribbon doesn't touch
const left = bar(x0 - 3, x0 + 8, (x) => at(x, clearRow))
const right = bar(x1 - 8, x1 + 2, (x) => at(x, clearRow))
const top = bar(y0 - 3, y0 + 8, (y) => at(x0 + 40, y))
const bottom = bar(y1 - 8, y1 + 2, (y) => at(x1 - 40, y))
const wordTop = px(Math.min(...[...letters].map((i) => shapes[i].y0)))
const wordBottom = px(Math.max(...[...letters].map((i) => shapes[i].y1)))
const rect = (ax, ay, bx, by) => `M${[ax, ay].map((v) => +v.toFixed(2)).join(' ')}H${+bx.toFixed(2)}V${+by.toFixed(2)}H${+ax.toFixed(2)}z`
const frame = [
  rect(left[0], top[0], right[1], top[1]),
  rect(left[0], bottom[0], right[1], bottom[1]),
  // the sides stop short of the lettering, where the traced ends take over
  ...[left, right].flatMap(([a, b]) => [rect(a, top[0], b, wordTop - 8), rect(a, wordBottom + 14, b, bottom[1])]),
].join('')

const all = boxOf(shapes.map((_, i) => i).filter((i) => i && !specks.has(i)))
const wordBox = boxOf(letters)
const markBox = boxOf(shapes.map((_, i) => i).filter((i) => i && !specks.has(i) && !letters.has(i)))

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${all.join(' ')}" fill="currentColor"><g id="mark"><path d="${lines}"/><path d="${frame}"/></g><path id="word" d="${word}"/></svg>\n`
fs.writeFileSync(path.join(OUT, 'logo', 'logo.svg'), svg)
fs.mkdirSync(path.join(root, 'src', 'data'), { recursive: true })
fs.writeFileSync(path.join(root, 'src', 'data', 'logo.json'), JSON.stringify({ all, mark: markBox, word: wordBox, wordPath: word }, null, 2) + '\n')

// ---- Icons ----
// Home-screen icon: the whole logo, with its fine lines drawn heavier so they
// survive being shrunk. Browser tab: at 32 px the lines can't be seen at all,
// so it's the logo's own M inside the logo's square frame.
const [mx, my, mw, mh] = markBox
const pad = 95
const touch = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="${mx - pad} ${my - pad} ${mw + pad * 2} ${mh + pad * 2}"><rect x="0" y="0" width="1080" height="1080" fill="#fff"/><path d="${lines}" stroke="#000" stroke-width="3"/><path d="${frame}" stroke="#000" stroke-width="3"/><path d="${word}"/></svg>`
await sharp(Buffer.from(touch)).png({ compressionLevel: 9 }).toFile(path.join(OUT, 'apple-touch-icon.png'))
const m = boxOf([M])
const k = 20 / m[2] // the M is 20 px wide in the 32 px icon
const tab = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path fill="#fff" d="M0 0h32v32H0z"/><path d="M1 1h30v30H1z" fill="none" stroke="#000" stroke-width="2"/><path transform="translate(${6 - m[0] * k} ${16 - (m[1] + m[3] / 2) * k}) scale(${k})" d="${await lettering(new Set([M]))}" stroke="#000" stroke-width="1.5"/></svg>`
fs.writeFileSync(path.join(OUT, 'favicon.svg'), tab + '\n')
await sharp(Buffer.from(tab), { density: 72 }).png({ compressionLevel: 9 }).toFile(path.join(OUT, 'favicon-32.png'))

console.log(`viewBox ${all.join(' ')}`)
for (const f of ['logo/logo.svg', 'favicon.svg', 'favicon-32.png', 'apple-touch-icon.png']) {
  console.log(f.padEnd(22), `${(fs.statSync(path.join(OUT, f)).size / 1024).toFixed(1)} KB`)
}
