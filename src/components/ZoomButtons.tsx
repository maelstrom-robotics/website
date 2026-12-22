/** A pair of zoom buttons for a 3D view. */
export default function ZoomButtons({ onZoom, label }: { onZoom: (k: number) => void; label: string }) {
  return (
    <div className="zoom">
      <button type="button" onClick={() => onZoom(1.2)} aria-label={`Zoom out from ${label}`}>
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <path d="M4.5 10h11" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      </button>
      <button type="button" onClick={() => onZoom(1 / 1.2)} aria-label={`Zoom in on ${label}`}>
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <path d="M10 4.5v11M4.5 10h11" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  )
}
