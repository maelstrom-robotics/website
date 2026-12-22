import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'

/**
 * A row of choices where the highlight slides from one to the next. It's a
 * normal radio group underneath, so arrow keys and screen readers just work.
 * `value` null = nothing chosen (the highlight fades away).
 */
export default function Segmented({
  name,
  label,
  options,
  value,
  onChange,
  labelledBy,
}: {
  name: string
  label?: string
  labelledBy?: string
  options: readonly { value: string; label: string }[]
  value: string | null
  onChange: (value: string) => void
}) {
  const row = useRef<HTMLDivElement>(null)
  const [clip, setClip] = useState<CSSProperties>({ opacity: 0 })
  // The highlight is a second, inverted copy of the row, cut down to the
  // chosen option. That way the lettering changes colour exactly at its edge.
  useLayoutEffect(() => {
    const el = row.current
    if (!el) return
    const place = () => {
      const on = el.querySelector<HTMLElement>(`[data-value="${value}"]`)
      if (!on) return setClip((c) => ({ ...c, opacity: 0 }))
      const W = el.clientWidth
      const left = on.offsetLeft
      const right = W - left - on.offsetWidth
      const inset = on.offsetTop
      setClip({ clipPath: `inset(${inset}px ${right}px ${inset}px ${left}px round 999px)`, opacity: 1 })
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(el)
    return () => ro.disconnect()
  }, [value, options])
  return (
    <div className="seg" role="radiogroup" aria-label={label} aria-labelledby={labelledBy} ref={row}>
      {options.map((o) => (
        <label key={o.value} className="seg-item" data-value={o.value}>
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} onClick={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
      <div className="seg-on" aria-hidden="true" style={clip}>
        {options.map((o) => (
          <span key={o.value} className="seg-item">
            <span>{o.label}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
