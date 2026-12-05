/**
 * Visual review driver. Opens a VISIBLE Edge window (so requestAnimationFrame
 * and WebGL actually run), then at desktop and mobile widths:
 *   - screenshots the hero, then sweeps the cursor to test steering
 *   - screenshots every <section id> on the page
 *   - drag-orbits the largest canvas outside the hero (3D viewers)
 *   - opens and screenshots the mobile menu
 * Prints any console errors / page errors it sees.
 *
 * Must live inside the project folder so `playwright` resolves.
 * Usage: node scripts/review.mjs <outDir> [url]
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const outDir = process.argv[2] ?? 'review-shots'
const url = process.argv[3] ?? 'http://localhost:5173'
mkdirSync(outDir, { recursive: true })

// Playwright's bundled Chromium fails on this machine; Edge works.
const browser = await chromium.launch({
  headless: false,
  channel: process.env.PW_CHANNEL || 'msedge',
  args: ['--window-position=40,40'],
})

const shoot = async (page, name) => {
  await page.screenshot({ path: join(outDir, `${name}.png`) })
  console.log(`shot: ${name}`)
}

async function walk(width, height, tag) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  page.on('console', (m) => m.type() === 'error' && console.log(`[console.error] ${m.text().slice(0, 200)}`))
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message.slice(0, 200)}`))

  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(2600) // preloader + hero entrance
  await shoot(page, `${tag}-00-hero`)

  // Cursor steering sweep across the hero
  await page.mouse.move(width * 0.2, height * 0.4)
  await page.waitForTimeout(300)
  await page.mouse.move(width * 0.8, height * 0.55, { steps: 24 })
  await page.waitForTimeout(900)
  await shoot(page, `${tag}-01-hero-steered`)

  // Every section after the hero (already shot above)
  const ids = await page.evaluate(() =>
    [...document.querySelectorAll('section[id], footer[id]')].slice(1).map((s) => s.id),
  )
  // While each section is on screen, note its biggest three.js canvas.
  // three.js stamps its canvases with data-engine, which separates them from
  // 2D ambient canvases (particles, sparklines). Lazy 3D viewers often
  // unmount once scrolled away, so this has to happen in the loop.
  let target = null
  let targetArea = 0
  let n = 2
  for (const id of ids) {
    await page.evaluate((i) => document.getElementById(i)?.scrollIntoView({ block: 'start' }), id)
    await page.waitForTimeout(1400)
    await shoot(page, `${tag}-${String(n++).padStart(2, '0')}-${id}`)
    const area = await page.evaluate((i) => {
      let max = 0
      for (const c of document.getElementById(i)?.querySelectorAll('canvas[data-engine^="three"]') ?? []) {
        const r = c.getBoundingClientRect()
        max = Math.max(max, r.width * r.height)
      }
      return max
    }, id)
    if (area > targetArea) {
      target = id
      targetArea = area
    }
  }

  // Drag-orbit the main 3D viewer
  if (target) {
    await page.evaluate((i) => document.getElementById(i)?.scrollIntoView({ block: 'start' }), target)
    await page.waitForTimeout(1800)
    const box = await page.locator(`#${target} canvas[data-engine^="three"]`).first().boundingBox()
    if (box) {
      const cx = box.x + box.width / 2
      const cy = box.y + Math.min(box.height / 2, height / 2)
      await page.mouse.move(cx, cy)
      await page.mouse.down()
      await page.mouse.move(cx + 160, cy - 40, { steps: 16 })
      await page.mouse.up()
      await page.waitForTimeout(700)
      await shoot(page, `${tag}-90-${target}-orbited`)
    }
  }

  // Mobile menu
  if (width < 768) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(500)
    const menu = page.locator('button[aria-label*="menu" i]').first()
    if (await menu.count()) {
      await menu.click()
      await page.waitForTimeout(700)
      await shoot(page, `${tag}-91-menu-open`)
      await page.keyboard.press('Escape')
    }
  }
  await ctx.close()
}

await walk(1440, 900, 'desktop')
await walk(375, 812, 'mobile')
await browser.close()
console.log('done')
