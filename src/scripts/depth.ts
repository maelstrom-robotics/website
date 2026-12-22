/**
 * Page depth: maps scroll position onto MATE's float-mission depths.
 * Each section owns a depth range (content.ts → sections); the reference
 * line slides from the top of the viewport (page top = 0.0 m) to the
 * bottom of the viewport (page bottom = 4.0 m), so both ends are exact.
 */
import { sections } from '../content'

type Range = { id: string; top: number; height: number; d0: number; d1: number }
export type DepthState = { depth: number; id: string; progress: number }
type Listener = (s: DepthState) => void

let ranges: Range[] = []
let maxScroll = 1
let raf = 0
let started = false
const listeners = new Set<Listener>()
let last: DepthState = { depth: 0, id: sections[0].id, progress: 0 }

function measure() {
  const doc = document.documentElement
  maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight)
  const tops = sections.map((s) => {
    const el = document.getElementById(s.id)
    return el ? el.getBoundingClientRect().top + window.scrollY : null
  })
  ranges = []
  sections.forEach((s, i) => {
    const top = tops[i]
    if (top == null) return
    const nextTop = tops.slice(i + 1).find((t) => t != null) ?? doc.scrollHeight
    ranges.push({ id: s.id, top, height: Math.max(1, nextTop - top), d0: s.depth[0], d1: s.depth[1] })
  })
}

export function depthAt(scrollY: number): DepthState {
  if (!ranges.length) return last
  const t = Math.min(1, Math.max(0, scrollY / maxScroll))
  const ref = scrollY + window.innerHeight * t
  let r = ranges[0]
  for (const x of ranges) if (ref >= x.top) r = x
  const p = Math.min(1, Math.max(0, (ref - r.top) / r.height))
  return { depth: r.d0 + (r.d1 - r.d0) * p, id: r.id, progress: t }
}

/** The other way round: the scroll position where the gauge reads this depth. */
export function scrollFor(depth: number) {
  let lo = 0
  let hi = maxScroll
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (depthAt(mid).depth < depth) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

function tick() {
  raf = 0
  last = depthAt(window.scrollY)
  listeners.forEach((fn) => fn(last))
}
const schedule = () => {
  if (!raf) raf = requestAnimationFrame(tick)
}

function start() {
  if (started) return
  started = true
  measure()
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', () => {
    measure()
    schedule()
  })
  // Layout settles as fonts and lazy scenes arrive; re-measure then.
  document.fonts?.ready.then(() => {
    measure()
    schedule()
  })
  new ResizeObserver(() => {
    measure()
    schedule()
  }).observe(document.body)
  schedule()
}

export function onDepth(fn: Listener) {
  listeners.add(fn)
  start()
  fn(last)
  return () => listeners.delete(fn)
}
