import { project, soften, Spring, Tracker } from '../lib/spring'

/**
 * A turntable you can put your hands on. Drag and the surface stays under
 * your finger; let go and it keeps turning at the speed you gave it; catch
 * it at any point. Tilt and zoom give softly at their limits and spring
 * back. It can turn slowly by itself until someone touches it; after that it
 * stays where they put it.
 *
 * The object turns and the camera only tilts, so the studio lighting always
 * falls from the same side.
 */
type Options = {
  yaw: number
  pitch: number
  minPitch: number
  maxPitch: number
  minZoom?: number
  maxZoom?: number
  /** turning speed until it's first touched, radians per second (0 = stays put) */
  drift?: number
}

export class Turntable {
  yaw: number
  pitch: Spring
  zoom = new Spring(1, 0.45)
  /** Radians per pixel. Scenes set this so the surface tracks the finger 1:1. */
  grip = 0.006
  /** Someone has turned or zoomed it at least once. */
  touched = false
  dragging = false
  onChange?: () => void
  onTouched?: () => void
  /** Its own slow turning has taken it well away from the angle it started at. */
  onWander?: () => void

  private spin = 0
  private yawTo: Spring | null = null
  private wandered = false
  private o: Required<Options>
  private rawPitch = 0
  private rawZoom = 1
  private pointers = new Map<number, { x: number; y: number }>()
  private track = new Tracker()
  private pinch = 0

  constructor(options: Options) {
    this.o = { minZoom: 0.55, maxZoom: 1.6, drift: 0, ...options }
    this.yaw = options.yaw
    this.pitch = new Spring(options.pitch, 0.4)
  }

  set drift(v: number) {
    this.o.drift = v
  }

  /** Listen for drags and pinches on `el`. Returns a function that stops. */
  attach(el: HTMLElement) {
    // Up and down still scrolls the page on touch screens; sideways turns the model.
    el.style.touchAction = 'pan-y'
    el.style.cursor = 'grab'
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return
      el.setPointerCapture(e.pointerId)
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      // Caught: whatever it was doing stops under the finger, right now.
      this.spin = 0
      this.yawTo = null
      this.pitch.velocity = 0
      this.pitch.target = this.pitch.value
      this.rawPitch = this.pitch.value
      this.rawZoom = this.zoom.value
      this.pinch = 0
      this.dragging = true
      this.track.clear()
      this.track.add(e.clientX, e.clientY)
      el.style.cursor = 'grabbing'
    }
    const move = (e: PointerEvent) => {
      const p = this.pointers.get(e.pointerId)
      if (!p) return
      const dx = e.clientX - p.x
      const dy = e.clientY - p.y
      p.x = e.clientX
      p.y = e.clientY
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()]
        const gap = Math.hypot(a.x - b.x, a.y - b.y)
        if (this.pinch) {
          this.rawZoom *= this.pinch / gap
          this.zoom.jump(soften(this.rawZoom, this.o.minZoom, this.o.maxZoom))
          this.touch()
        }
        this.pinch = gap
        return
      }
      this.track.add(e.clientX, e.clientY)
      this.yaw += dx * this.grip
      this.rawPitch += dy * this.grip * 0.8
      this.pitch.jump(soften(this.rawPitch, this.o.minPitch, this.o.maxPitch))
      if (Math.abs(dx) + Math.abs(dy) > 2) this.touch()
      this.onChange?.()
    }
    const up = (e: PointerEvent) => {
      if (!this.pointers.delete(e.pointerId)) return
      this.pinch = 0
      if (this.pointers.size) return
      this.dragging = false
      el.style.cursor = 'grab'
      const v = e.type === 'pointercancel' ? { x: 0, y: 0 } : this.track.velocity()
      this.spin = v.x * this.grip
      // Tilt: carry on to where that speed would take it, inside the limits.
      const vp = v.y * this.grip * 0.8
      this.pitch.velocity = vp
      this.pitch.damping = Math.abs(vp) > 0.6 ? 0.85 : 1
      this.pitch.target = this.clampPitch(this.pitch.value + project(vp, 0.99))
      this.zoom.target = Math.min(this.o.maxZoom, Math.max(this.o.minZoom, this.zoom.value))
      this.onChange?.()
    }
    // A pinch on a trackpad arrives as ctrl + wheel. Plain scrolling stays with the page.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      this.zoomBy(Math.exp(e.deltaY * 0.01), 0.18)
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
    }
  }

  private touch() {
    if (this.touched) return
    this.touched = true
    this.onTouched?.()
  }
  private clampPitch(v: number) {
    return Math.min(this.o.maxPitch, Math.max(this.o.minPitch, v))
  }

  /** Swing round to a view, the short way, from wherever it is now. */
  goTo(yaw: number, pitch: number) {
    const turn = Math.PI * 2
    const near = yaw + Math.round((this.yaw - yaw) / turn) * turn
    this.yawTo = new Spring(this.yaw, 0.55)
    this.yawTo.velocity = this.spin
    this.yawTo.target = near
    this.spin = 0
    this.pitch.damping = 1
    this.pitch.target = this.clampPitch(pitch)
    this.touch()
    this.onChange?.()
  }
  /** Turn by a little (arrow keys). */
  nudge(dYaw: number, dPitch: number) {
    this.goTo((this.yawTo?.target ?? this.yaw) + dYaw, this.pitch.target + dPitch)
  }
  zoomBy(k: number, response = 0.45) {
    this.zoom.response = response
    this.zoom.target = Math.min(this.o.maxZoom, Math.max(this.o.minZoom, this.zoom.target * k))
    this.touch()
    this.onChange?.()
  }

  /** Advance one frame. True while anything is still moving. */
  update(dt: number) {
    this.zoom.step(dt)
    if (!this.dragging) {
      this.pitch.step(dt)
      if (this.yawTo) {
        this.yaw = this.yawTo.step(dt)
        if (this.yawTo.resting(0.0005)) this.yawTo = null
      } else {
        const cruise = this.touched ? 0 : this.o.drift
        this.spin += (cruise - this.spin) * (1 - Math.exp(-dt / (cruise ? 1.4 : 0.42)))
        this.yaw += this.spin * dt
        if (cruise && !this.wandered && Math.abs(this.yaw - this.o.yaw) > 0.4) {
          this.wandered = true
          this.onWander?.()
        }
      }
    }
    return this.dragging || !!this.yawTo || Math.abs(this.spin) > 0.0005 || !this.pitch.resting(0.0005) || !this.zoom.resting(0.0005)
  }
}
