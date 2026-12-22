/** Geometry for the waterline (components/Waterline.astro), in SVG units. */
const width = 1440
const height = 180
const COUNT = 13
const TOP = 12 // room for the first line's swell
const GAP = (height - TOP) / COUNT

/** Each line is thicker than the one above; the last ones touch. */
function lines(t: number) {
  return Array.from({ length: COUNT }, (_, i) => {
    const k = i / (COUNT - 1)
    const w = 1 + (GAP + 7) * Math.pow(k, 1.75)
    const y0 = TOP + GAP * (i + 0.5)
    // Calmer the deeper it goes, flat by the last line.
    const amp = 7 * (1 - k * k)
    let d = ''
    for (let x = -30; x <= width + 30; x += 30) {
      const y =
        y0 +
        amp * Math.sin(x * 0.0072 + t * 0.55 + i * 0.34) +
        amp * 0.45 * Math.sin(x * 0.0171 - t * 0.8 + i * 0.6)
      d += `${d ? 'L' : 'M'}${x} ${y.toFixed(1)}`
    }
    return { d, w: +w.toFixed(2) }
  })
}

export const waterline = { width, height, lines }
