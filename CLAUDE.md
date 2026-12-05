# Website build — standing instructions

These carry over from the WildSight build (Nov 2026). They describe how this
user wants a site made, what they've decided once and shouldn't be re-asked,
and the machine-specific traps that already cost hours. Read this file and
`CLAUDEwebdesign.md` in full before doing anything else.

---

## 1. Who you're working with

- **Not a web developer.** Explain every choice in plain language. No jargon
  without a one-line translation. The finished site must run with one
  command (`npm run dev`) and deploy easily (static build → Netlify/Vercel).
- Wants to be told the truth about status: what was checked, what failed,
  what was skipped. Never claim "done" without verifying in a real browser.
- Prefers a decision with a recommendation over a menu of options.

## 2. The design law and how it ranks

`CLAUDEwebdesign.md` (in this folder) is the design law. Precedence:

1. **Absolute, never break:** its hard bans (no purple/violet/indigo primary,
   no purple-blue/pink gradients, no gradient-filled headline words, no
   meaningless stat rows, no emoji in headings, no "Why choose us",
   no default glassmorphism, no pill-badge clutter, no centered-everything,
   no default Inter-only type) and its quality floor (WCAG AA contrast,
   mobile-first at 375/768/1024/1440, visible focus states, keyboard
   navigable, full `prefers-reduced-motion` support).
2. **The user's brief and brand** — their colors, logo, references.
3. **Where the law counsels restraint/minimal motion, the user's style
   overrides it:** the WildSight style was intentionally *maximal but
   choreographed* — something alive on every screen within the first second,
   one focal animation per screen with quiet support around it. Default to
   that for new sites too, but **confirm the motion level in the interview**
   since a different company may want less.

Run the law's §9 vibe-code checklist before calling anything finished.

## 3. Content truth rules (non-negotiable)

- **All site content comes from the user's source files and their answers.**
  Never invent specs, claims, features, partners, testimonials, team members,
  prices, or numbers. Unknown → ask or omit.
- **If you can't reach the source material, STOP and say so.** Don't build on
  guesses. (WildSight: the Drive connector first lacked file scopes and
  returned "requires additional permissions" — the fix was reconnecting with
  Drive access checked.)
- **When sources conflict** (two different prices, two sets of specs), ask
  which is canonical — don't pick one silently.
- **Visuals must match claims.** If a label says "battery here", a battery
  must actually be there. The user caught a 3D label pointing at an empty
  airframe; it was a real bug.
- **Personal contact details** (phone numbers, personal emails) — confirm
  before publishing. WildSight published only the team email.
- Keep every string in one file (`src/content.ts`) with a header comment
  saying all claims trace to the sources.

## 4. Process (follow in order)

**Step 0 — gather before designing**
1. Read `CLAUDEwebdesign.md` in full.
2. Read every source document the user names — **all tabs** of multi-tab
   Google Docs. Large docs overflow tool output and get saved to a file;
   extract with PowerShell `ConvertFrom-Json` and read the whole thing.
   Slides decks come back as text only (no colors/images) — ask for brand
   colors separately.
3. If assets are promised (logo, 3D model, photos) and not yet in
   `./assets`, wait for them; don't substitute placeholders silently.
4. Inspect every asset and report what you found (size, format, contents)
   before building around it. **Check real file formats by magic bytes** —
   WildSight's `wild.png` was actually WebP and three `.jpg` headshots were
   PNGs.

**Step 1 — interview:** up to 8 questions, only on what the files don't
answer (audience, site's single job, primary CTA, tone, structure,
brand colors/logo, motion level, conflicting facts). Use AskUserQuestion,
recommended option first.

**Step 2 — plan, then wait for approval:** palette (4–6 named hex values,
AA-checked), type (display + body + utility/mono), section map, the full
animation inventory (interactive vs ambient), hero approach, any 3D
approach. Run the plan past the law's "would I make this for any site?"
critique first.

**Step 3 — build.** `git init` immediately (if not a repo); **commit after
every working feature** with clear messages.

**Step 4 — review pass** (see §8). Report exactly what you checked and what
you changed.

## 5. Preferences already decided (don't re-ask)

- **Keep the page condensed** — it shouldn't take long to scroll. Tighten
  sections unless they're meant to be short.
- **Single cinematic page** with anchor nav was the WildSight choice; confirm
  structure per company.
- **Brand colors lead**; natural/subject-derived colors support them.
- **Placeholders for assets still coming** (e.g. team headshots) — design them
  to look intentional, and make them auto-swap when the real file lands
  (WildSight: drop `public/team/<INITIALS>.jpg`, no code change).
- **Use the design skills:** `frontend-design`, `ui-ux-pro-max`, `design`,
  `ui-styling` (shadcn/ui). Treat `ui-ux-pro-max`'s `--design-system` output
  as input, not gospel — for WildSight it suggested terminal-green on black,
  which fit neither the brand nor the subject.
- **3D scenes open at a modest framing** with explicit zoom +/− buttons (and
  pinch on touch) rather than filling the frame by default.
- **Contact:** a validated form that composes a pre-filled `mailto:` works
  on any static host with no backend. Offer Formspree/Netlify Forms as an
  upgrade; don't sign up for services on the user's behalf.
- **Leave antivirus alone.** Norton flags some dev files (see §9); work
  around it, never disable or bypass it.

## 6. Stack

Vite + React + TypeScript + Tailwind v4 (`@tailwindcss/vite`) +
three.js via `@react-three/fiber` + `@react-three/drei` when there's 3D,
GSAP + ScrollTrigger for scroll choreography, Lenis for smooth scroll.
Self-host fonts via `@fontsource`. Starter configs are in `tooling/`.

Performance floor: fast first paint (lazy-load 3D chunks), pause rAF/WebGL
when offscreen or tab hidden, cap DPR (`dpr={[1, 1.75]}`), Draco-compress
models, error boundary around every lazy 3D chunk so a failure never blanks
the page.

## 7. Motion patterns that worked

Mask-reveal headline lines timed with the hero scene · cursor-steered hero
with spring physics (+ touch drag) · magnetic buttons · tilt cards ·
staggered `[data-reveal]` scroll reveals · count-up numerals · canvas
sparklines/particles/fireflies paused offscreen · scroll-scrubbed SVG
path draws · sticky scroll-driven 3D explode with hotspots anchored to the
real moving parts · a fixed scroll-progress rail as the signature thread.

Reduced motion: static but handsome — no preloader, static 3D frame,
content never hidden behind animation (author content visible; JS hides it
before animating, so no-JS and reduced-motion users see everything).

## 8. Verification (required before saying "done")

- The Claude desktop app's embedded preview panel **did not render this
  kind of app** (hidden renderer, zero subresources loaded, screenshots time
  out). Don't rely on it.
- **Working path:** Playwright driving a **visible Microsoft Edge** window —
  `chromium.launch({ headless: false, channel: 'msedge' })`. Playwright's own
  downloaded Chromium fails on this machine ("side-by-side configuration is
  incorrect" / `spawn UNKNOWN`). Browser launches needed to run outside the
  Bash sandbox.
- Scripts that `import 'playwright'` must live **inside the project folder**
  (module resolution fails from the scratchpad).
- Templates in `tooling/`: `review.mjs` (screenshots every section at 1440
  and 375, steers the hero, drags any canvas, opens the mobile menu),
  `a11y-check.mjs` (reduced-motion render + keyboard tab focus),
  `probe-overflow.mjs` (finds anything wider than a 375px viewport).
- Check: console errors = 0, no horizontal scroll at 375, every interaction
  clicked, reduced motion, keyboard focus visible, then the law's §9
  checklist. **Look at the screenshots** — several real bugs were only
  visible there.

## 9. Machine quirks & traps (Windows box)

- **Node isn't on the tool-shell PATH.** PowerShell:
  `$env:Path = "C:\Program Files\nodejs;$env:APPDATA\npm;$env:Path"`.
  Bash: `export PATH="/c/Program Files/nodejs:$PATH"`. pnpm isn't installed.
- **`.claude/launch.json`:** full `node.exe` path +
  `node_modules/vite/bin/vite.js`, `"autoPort": true`, no `--port` flag —
  **and** `vite.config.ts` must read `process.env.PORT`, or Vite starts on
  5173 while the panel waits on its assigned port.
- **Norton quarantines Vite's pre-bundled `@react-three/drei`**
  (`node_modules/.vite/deps/@react-three_drei.js`) as a trojan false
  positive → 504 "Outdated Optimize Dep" → every 3D scene dies in dev only.
  Fix (already in `tooling/vite.config.ts`): `optimizeDeps.exclude:
  ['@react-three/drei']` plus nested includes for its CJS deps. Production
  builds aren't flagged.
- **Orphan Vite dev servers pile up** and fight over `node_modules/.vite`.
  Before debugging dev weirdness, kill every node process running vite and
  clear `node_modules/.vite`.
- **Lazy 3D chunks:** list them in `optimizeDeps.entries` so their deps
  pre-bundle at startup instead of re-optimizing mid-session.
- **Tailwind v4 content scanning:** if the repo root holds big non-code files
  (a 12 MB `.x_t` CAD export did it), the native scanner hangs — once as a
  240 GB allocation crash. Use `@import 'tailwindcss' source('.');` in
  `src/index.css` to scan only `src/`.
- **Tailwind v4 `translate-*` utilities set the `translate` property**, not
  `transform` — override `translate` (the skip link stayed hidden until this
  was fixed).
- **`gsap.context(fn, scope)` needs the element** (`ref.current`), not the
  ref object — otherwise "Invalid scope" warnings and silently unbound tweens.
- **No block elements inside `<p>`** (a `<div>` in a `<p>` broke hydration).
- **Inline `whitespace-nowrap` spans need breakable spaces between them** —
  one line of them stretched the mobile page to 1017px wide.
- **Renamed assets get cached** — a 404'd image stays broken until a hard
  refresh (Ctrl+Shift+R).
- **System.Drawing (GDI+) can't decode WebP** — "Out of memory" error.

### 3D model pipeline (if the company has a CAD model)
- Onshape: right-click the assembly tab → Export → glTF, **Binary (.glb)**,
  units **meters**, resolution **Fine**, keep part structure/names.
- Optimize, keeping parts separable:
  `npx @gltf-transform/cli join in.glb s1.glb --keepMeshes true` →
  `weld s1.glb s2.glb` → `draco s2.glb public/models/model.glb`
  (WildSight: 12.5 MB → 0.7 MB, all 17 parts preserved). Copy the decoder
  from `node_modules/three/examples/jsm/libs/draco/gltf/` to `public/draco/`.
- **GLTFLoader sanitizes node names** — spaces become underscores
  (`Drone Base Plate` → `Drone_Base_Plate`). Match normalized names, or
  parts silently fail to attach.
- GLTF colors arrive in **linear** space; materials are **shared** across
  clones — clone materials per scene before recoloring.
- CAD exports are often a bare frame. If the copy describes components
  (electronics, sensors), model them and verify they render where labeled.

## 10. Reference implementation

The WildSight site is at `C:\Users\amrit3090\Documents\GitHub\wildsight-website`.
Borrow **patterns and tooling**, never its visual identity — every new site
needs its own palette, type, layout, and signature. Useful files:
`src/lib/motion.ts`, `src/lib/hooks.ts`, `src/components/{Reveal,
MagneticButton,TiltCard,CountUp,SceneBoundary,Fireflies}.tsx`,
`src/sections/Contact.tsx`, `src/three/*` (rig/explode/hotspot anchoring),
`scripts/*`.

## 11. Deploy

Static build: `npm run build` → `dist/`. Recommended: connect the GitHub repo
to Netlify or Vercel (build `npm run build`, publish `dist`) for automatic
deploys on every push. `dist/` stays gitignored.
