/**
 * Sponsor logos → web.  Run with:  npm run sponsors
 *
 * Every image in assets/sponsors/ (png, jpg, webp or svg, as the sponsor
 * supplies it) becomes public/sponsors/<name>.webp: transparent margins
 * trimmed, at most 1200 px wide (sharp on retina screens), never upscaled, colours untouched.
 * "<name>" is the file name minus any "-logo" suffix, e.g.
 * assets/sponsors/stepperonline-logo.png → public/sponsors/stepperonline.webp.
 * Then list the sponsor in `sponsors` in src/content.ts.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(root, 'assets', 'sponsors')
const OUT = path.join(root, 'public', 'sponsors')
fs.mkdirSync(OUT, { recursive: true })

for (const file of fs.readdirSync(SRC).filter((f) => /\.(png|jpe?g|webp|svg)$/i.test(f))) {
  const name = path.parse(file).name.replace(/-logo$/i, '').toLowerCase()
  const out = path.join(OUT, `${name}.webp`)
  const img = sharp(path.join(SRC, file), { density: 300 }).trim({ threshold: 4 })
  const { width } = await img.clone().toBuffer({ resolveWithObject: true }).then((r) => r.info)
  await img
    .resize({ width: Math.min(1200, width), withoutEnlargement: true })
    .webp({ quality: 92, alphaQuality: 100, effort: 6 })
    .toFile(out)
  const meta = await sharp(out).metadata()
  console.log(`${file} → public/sponsors/${name}.webp  ${meta.width}×${meta.height}  ${(fs.statSync(out).size / 1024).toFixed(1)} KB`)
}
