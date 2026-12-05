import { Component, type ReactNode } from 'react'

const RELOAD_FLAG = 'scene-reload-once'

function isStaleChunkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('Outdated Optimize Dep')
  )
}

/**
 * Wrap every lazy-loaded 3D chunk in this. A failing chunk renders the
 * fallback instead of unmounting the whole page.
 *
 * Stale-chunk failures (dev-server re-optimization, or a new deploy
 * replacing hashed chunk names) are cured by reloading once — guarded by a
 * session flag so a genuinely broken script can't cause a reload loop.
 */
export default class SceneBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    if (isStaleChunkError(error) && !sessionStorage.getItem(RELOAD_FLAG)) {
      sessionStorage.setItem(RELOAD_FLAG, '1')
      window.location.reload()
    }
  }

  render() {
    if (this.state.failed) return this.props.fallback ?? null
    return this.props.children
  }
}
