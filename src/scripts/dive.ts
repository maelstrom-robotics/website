/**
 * A dive chart (components/DiveChart.astro). The float rides the line as you
 * scroll; put a cursor or a finger on the chart and it follows you instead,
 * exactly under it, then glides back to where the scroll has it when you
 * leave. The step it's on lights up.
 *
 * Without JavaScript or under reduced motion the whole dive is simply drawn.
 */
import { prefersReducedMotion } from '../lib/motion'
import { runSprings, Spring } from '../lib/spring'
import { scramble } from './scramble'

const clamp = (v: number) => Math.min(1, Math.max(0, v))

export function initDive(fig: HTMLElement, svg: SVGSVGElement) {
  if (prefersReducedMotion()) return
  const line = svg.querySelector<SVGPathElement>('[data-line]')!
  const mark = svg.querySelector<SVGGElement>('[data-float-mark]')!
  const gauge = svg.querySelector<SVGTextElement>('[data-gauge-text]')!
  const marks = [...svg.querySelectorAll<SVGElement>('[data-at]')].map((el) => ({ el, x: Number(el.dataset.at) }))
  const numbers = [...svg.querySelectorAll<SVGElement>('[data-number]')]
  const phases = [...fig.querySelectorAll<HTMLElement>('[data-phase]')]
  const packet = fig.querySelector<HTMLElement>('[data-packet]')!
  const W = svg.viewBox.baseVal.width
  const narrow = 'narrow' in svg.dataset
  if (narrow) gauge.setAttribute('text-anchor', 'middle')
  const showing = () => svg.clientWidth > 0 // the other chart is hidden at this width

  // Where the line is at every x, and how much of it has been drawn by then.
  const total = line.getTotalLength()
  const N = 500
  const table = Array.from({ length: N + 1 }, (_, i) => {
    const p = line.getPointAtLength((i / N) * total)
    return { x: p.x, y: p.y, l: (i / N) * total }
  })
  const x0 = table[0].x
  const x1 = table[N].x
  const on = (x: number) => {
    let lo = 0
    let hi = N
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1
      if (table[m].x <= x) lo = m
      else hi = m
    }
    const [a, b] = [table[lo], table[hi]]
    const k = b.x > a.x ? clamp((x - a.x) / (b.x - a.x)) : 0
    return { y: a.y + (b.y - a.y) * k, l: a.l + (b.l - a.l) * k }
  }
  const surface = table[0].y
  const deepest = Math.max(...table.map((p) => p.y))

  const pos = new Spring(0, 0.45)
  let now = -1
  const draw = () => {
    if (!showing()) return
    const t = clamp(pos.value)
    const x = x0 + (x1 - x0) * t
    const p = on(x)
    line.style.strokeDasharray = `${p.l.toFixed(1)} ${(total + 10).toFixed(1)}`
    mark.setAttribute('transform', `translate(${x.toFixed(1)} ${p.y.toFixed(1)})`)
    gauge.textContent = `${(((p.y - surface) / (deepest - surface)) * 4).toFixed(1)} m`
    // The reading sits beside the float, on its other side near the right-hand
    // end. (On the narrow chart it's above the float.)
    if (!narrow) {
      const flip = x > W - 90
      gauge.setAttribute('x', flip ? '-17' : '17')
      gauge.setAttribute('text-anchor', flip ? 'end' : 'start')
    }
    for (const m of marks) m.el.toggleAttribute('data-on', m.x <= x + 0.5)
    const step = Math.min(phases.length - 1, Math.floor(t * phases.length))
    if (step !== now) {
      now = step
      svg.dataset.now = phases[step].dataset.phase
      fig.dataset.now = svg.dataset.now
      phases.forEach((el, i) => el.toggleAttribute('data-on', i === step))
      numbers.forEach((el, i) => el.toggleAttribute('data-on', i === step))
    }
  }
  const wake = runSprings([pos], draw)
  draw()

  /* ---- Following the scroll ---- */
  let held = false
  let scrolled = 0
  const read = () => {
    if (!showing()) return
    const r = svg.getBoundingClientRect()
    const vh = window.innerHeight
    scrolled = clamp((vh * 0.78 - r.top) / (vh * 0.5 + r.height * 0.45))
    if (!held) {
      pos.target = scrolled
      wake()
    }
    // The packet arrives while the float is holding at 2 m and sending.
    if (scrolled > 0.42 && !packet.dataset.arrived) {
      packet.dataset.arrived = 'true'
      scramble(packet)
    }
  }
  new IntersectionObserver(
    ([e]) => {
      if (e.isIntersecting) {
        read()
        window.addEventListener('scroll', read, { passive: true })
      } else window.removeEventListener('scroll', read)
    },
    { rootMargin: '20% 0px' },
  ).observe(svg)
  new ResizeObserver(() => {
    now = -1
    read()
    draw()
  }).observe(svg)

  /* ---- Following a hand ---- */
  const under = (e: PointerEvent) => {
    const r = svg.getBoundingClientRect()
    return clamp((((e.clientX - r.left) / r.width) * W - x0) / (x1 - x0))
  }
  let down: { id: number; x: number } | null = null
  svg.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return
    held = true
    pos.response = 0.16 // catch up with the cursor quickly, rather than jump to it
    pos.target = under(e)
    wake()
  })
  svg.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') down = { id: e.pointerId, x: e.clientX }
  })
  svg.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') {
      if (!down || e.pointerId !== down.id) return
      if (!held) {
        if (Math.abs(e.clientX - down.x) < 8) return
        svg.setPointerCapture(e.pointerId)
        held = true
        pos.response = 0.16
      }
    }
    if (Math.abs(pos.value - under(e)) < 0.02) {
      pos.jump(under(e)) // caught up: exactly under the hand from here on
      draw()
    } else {
      pos.target = under(e)
      wake()
    }
  })
  const leave = () => {
    down = null
    if (!held) return
    held = false
    pos.response = 0.6
    pos.target = scrolled
    wake()
  }
  svg.addEventListener('pointerleave', leave)
  svg.addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && leave())
  svg.addEventListener('pointercancel', leave)
}
