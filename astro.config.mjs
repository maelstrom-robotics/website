// @ts-check
import { defineConfig } from 'astro/config'
import react from '@astrojs/react'
import tailwindcss from '@tailwindcss/vite'

// Static site: `npm run build` writes dist/, which Vercel (or Netlify) serves.
export default defineConfig({
  site: 'https://maelstrom-robotics.vercel.app',
  output: 'static',
  // React only powers the interactive islands (3D scenes, contact form);
  // everything else ships as plain HTML.
  integrations: [react()],
  // The desktop app's launch.json uses autoPort and injects PORT; without
  // this the dev server starts on 4321 while the preview waits elsewhere.
  server: { port: Number(process.env.PORT) || 4321 },
  devToolbar: { enabled: false },
  // Content Security Policy, emitted as a <meta> tag with hashes of
  // Astro's own inline scripts (island hydration), so no 'unsafe-inline'
  // for scripts. The 3D model decoder (Draco) needs WebAssembly and a
  // blob: worker; headings and the depth gauge use inline style="" attrs.
  // vercel.json adds the header-only rules (no framing, HSTS, nosniff).
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self'",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        'upgrade-insecure-requests',
      ],
      scriptDirective: { resources: ["'self'", "'wasm-unsafe-eval'"] },
      // style="" attributes only (style-src-attr); <style> stays hashed.
      styleDirective: { resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' }] },
    },
  },
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      // Astro already crawls every src component at startup (including the
      // lazy 3D files), so their deps pre-bundle up front.
      include: [
        'three',
        '@react-three/fiber',
        'gsap',
        'gsap/ScrollTrigger',
        'lenis',
      ],
      // This site doesn't use @react-three/drei (three's own loaders and
      // OrbitControls do the job). If it's ever added: Norton quarantines
      // drei's minified pre-bundle as a false positive, which 504s every 3D
      // scene in dev — keep it excluded here and never add it to `include`.
      // Leave Norton alone — this is the agreed workaround.
      exclude: ['@react-three/drei'],
    },
    build: {
      chunkSizeWarningLimit: 1200,
      // Never inline fonts/images as data: URIs — they'd need a looser CSP
      // (font-src data:), and separate files cache better anyway.
      assetsInlineLimit: 0,
    },
  },
})
