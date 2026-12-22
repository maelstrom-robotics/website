/**
 * Social preview image (public/og.jpg, 1200×630): a real capture of the
 * hero in a visible Edge window, with the menu and depth gauge hidden.
 * On a machine without Edge: PW_PATH=/path/to/chromium (runs hidden).
 * Run against a running preview:  node scripts/make-og.mjs [url]
 * Must live inside the project folder so `playwright` resolves.
 */
import { chromium } from 'playwright'
import sharp from 'sharp'

const url = process.argv[2] ?? 'http://localhost:4321'
const path = process.env.PW_PATH
const browser = await chromium.launch(
  path
    ? { executablePath: path, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }
    : { headless: false, channel: process.env.PW_CHANNEL || 'msedge' },
)
// bypassCSP: the site's CSP (rightly) blocks the style tag injected below.
// Captured at 1440×756 (same shape as 1200×630), twice as sharp, then scaled
// down. Reduced motion, so everything is already in place.
const ctx = await browser.newContext({ viewport: { width: 1440, height: 756 }, deviceScaleFactor: 2, reducedMotion: 'reduce', bypassCSP: true })
const page = await ctx.newPage()
await page.goto(url, { waitUntil: 'load' })
await page.addStyleTag({ content: '[data-nav], [data-gauge], .caption, .actions { display: none !important; } .main { padding-top: 4.5rem !important; } html { scrollbar-width: none; }' })
await page.waitForSelector('.hero-gl[data-ready="true"]', { timeout: 60000 })
await page.waitForTimeout(path ? 9000 : 3000) // software rendering is slow
const shot = await page.screenshot({ type: 'png' })
await sharp(shot).resize(1200, 630).jpeg({ quality: 86, mozjpeg: true }).toFile('public/og.jpg')
await browser.close()
console.log('wrote public/og.jpg')
