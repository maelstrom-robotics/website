/**
 * Finds anything wider than a 375px phone viewport (the cause of sideways
 * scrolling on mobile). Prints page scrollWidth vs viewport and the first
 * offending elements.
 *
 * Must live inside the project folder so `playwright` resolves.
 * Usage: node scripts/probe-overflow.mjs [url]
 */
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://localhost:5173'
const browser = await chromium.launch({ headless: false, channel: process.env.PW_CHANNEL || 'msedge' })
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } })
const page = await ctx.newPage()
await page.goto(url, { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)

const report = await page.evaluate(() => {
  const vw = document.documentElement.clientWidth
  // Elements inside an overflow-hidden/clip ancestor can't cause page
  // scroll — skip them so the list names only real culprits.
  const clipped = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX
      if (o === 'hidden' || o === 'clip') return true
    }
    return false
  }
  const bad = []
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect()
    if (r.right > vw + 1 && r.width > 8 && !clipped(el)) {
      bad.push(`${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').slice(0, 70)}  right=${Math.round(r.right)} w=${Math.round(r.width)}`)
    }
  }
  return { viewport: vw, scrollWidth: document.documentElement.scrollWidth, offenders: bad.slice(0, 25) }
})

console.log(report.scrollWidth > report.viewport ? 'OVERFLOW' : 'OK — no horizontal scroll')
console.log(JSON.stringify(report, null, 1))
await browser.close()
