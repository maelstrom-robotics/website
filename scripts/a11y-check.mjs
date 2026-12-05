/**
 * Accessibility spot-check in a visible Edge window:
 *   1. prefers-reduced-motion: screenshots the first three sections so you
 *      can confirm content is visible and nothing animates on its own
 *   2. keyboard: Tab once (should reveal the skip link), then four more,
 *      screenshots focus rings and prints the focused element
 *
 * Must live inside the project folder so `playwright` resolves.
 * Usage: node scripts/a11y-check.mjs <outDir> [url]
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const outDir = process.argv[2] ?? 'review-shots'
const url = process.argv[3] ?? 'http://localhost:5173'
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({
  headless: false,
  channel: process.env.PW_CHANNEL || 'msedge',
  args: ['--window-position=40,40'],
})

// 1) Reduced motion
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`))
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  const ids = await page.evaluate(() => [...document.querySelectorAll('section[id]')].slice(0, 3).map((s) => s.id))
  for (const id of ids) {
    await page.evaluate((i) => document.getElementById(i)?.scrollIntoView(), id)
    await page.waitForTimeout(1000)
    await page.screenshot({ path: join(outDir, `rm-${id}.png`) })
  }
  console.log(`reduced-motion shots: ${ids.join(', ')}`)
  await ctx.close()
}

// 2) Keyboard focus
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(2600)
  await page.keyboard.press('Tab')
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(outDir, 'kb-1-skiplink.png') })
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab')
    await page.waitForTimeout(120)
  }
  await page.screenshot({ path: join(outDir, 'kb-5-focus.png') })
  const focused = await page.evaluate(() => {
    const el = document.activeElement
    return el ? `${el.tagName} "${(el.textContent ?? '').trim().slice(0, 40)}"` : 'none'
  })
  console.log(`focused after 5 tabs: ${focused}`)
  await ctx.close()
}

await browser.close()
console.log('done')
