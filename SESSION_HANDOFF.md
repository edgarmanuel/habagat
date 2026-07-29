# SESSION_HANDOFF - habagat

## State

- Date: **2026-07-30 session CLOSED** (continue tomorrow)
- Pin: **C + D** (WebGPU-first + video for can't-launch)
- Audience: **hardcore** (Inkfall = broad)
- Fantasy: **Habagat bender for baha** - wind path through flood -> high ground
- **Time of day: free** (overcast day grade currently on)
- Art: `docs/ART_DIRECTION_BAHA.md`
- Fidelity bar: **Snowflow** reel (steal craft, not snow/IP)
- Operator close verdict: **still too far from Snowflow bar** (see BUILD TO ADD)

## Run (new session root)

```bash
cd C:\Projects\habagat
npm install
npm run dev
# Android LAN: npm run dev -- --host
# Control regression (system Chrome + WebGPU; not headless Chromium):
#   chrome --remote-debugging-port=9222 --user-data-dir=tmp/chrome-test-profile http://localhost:5173/
#   node scripts/test-controls-cdp.mjs
```

Chrome + WebGPU. Android 12+ Chrome (not in-app browsers). Hard-refresh after pull.

## Controls (no keyboard)

| Action | Desktop | Phone |
|---|---|---|
| Draw wind | Click-**drag** on flood strip | One-finger drag on flood |
| Lock + ride | **Release** mouse | **Lift** finger |
| After win/lose | Click to retry | Tap to retry |

No WASD / free-look. Courier does not move while drawing.

---

## Done this session (2026-07-30)

### 1. Locked-path volume pass (Snowflow craft map -> Habagat flood)

In `src/game.ts`:

| Snowflow craft | Habagat implementation |
|---|---|
| Deformable ground / trenches that heal | Water vertex field: trench bowl + berm ridges; `CHANNEL_HEAL_S` (~11s) refill; multi-path fields stack |
| Ride the raised berm | Ride path on berm/rail height; lean + bob; foam berm tubes + trench ribbon |
| Soft continuous surface + light | Overcast day grade, soft sun, murky water PBR |
| Spell juice | Mist wind tube + orange-rim halo (not Avatar ice-blue); channel spray + ride wake |

Constants: `CHANNEL_HALF`, `BERM_OUTER`, `CHANNEL_DEPTH`, `BERM_HEIGHT`, `CHANNEL_HEAL_S`, `PATH_SAMPLE_STEP`.

### 2. Controls bugfix (critical - draw was dead)

- **Root cause:** Babylon 9 tree-shake stubs - `Scene.createPickingRay` threw  
  `Ray needs to be imported before...` on every pointer down.
- **Fix:** `import "@babylonjs/core/Culling/ray"` in `src/game.ts`.
- Also: FreeCamera -> **TargetCamera** (no mouse-look/WASD steal); `detachControl`; try/catch + screen fallback in `projectPointer`.
- Debug hook: `window.__habagat` (`getPhase`, `getDraftLen`, `getBreath`, `simDrag`) via `src/main.ts`.
- Automated test: `scripts/test-controls-cdp.mjs` (CDP to system Chrome).  
  **PASS:** simDrag aim->riding; real mouse drag drawing(19)->riding.

### 3. Dev tooling

- `playwright` devDependency (control tests only).
- `scripts/test-controls.mjs` (headless - WebGPU often fails on bundled Chromium).
- `scripts/test-controls-cdp.mjs` (preferred - real Chrome WebGPU).

### 4. Operator feedback (close)

Side-by-side: Habagat screenshot vs Snowflow frame.

- **Verdict: Habagat is too far from Snowflow.**  
  Habagat still reads as **blockout** (box character, grey flat corridor, prop kitbash).  
  Snowflow reads as **soft continuous world surface + silhouette + atmosphere**.
- Path volume code exists but **default frame still looks empty/dry** - flood does not own the image.

---

## BUILD TO ADD (tomorrow - operator lock)

**Goal:** Close the visual craft gap toward Snowflow while staying Habagat baha IP (flood monsoon, not snow).

### Priority order (fastest delta first)

1. **Surface pass - flood as one soft field** (biggest wow gap)
   - Water must own the frame: deeper murky color, strong wet specular, visible chop/wake, reflections.
   - Idle surface variation (not a flat grey asphalt read).
   - Continuous field feel like Snowflow snow - one material system.

2. **Deformation always readable**
   - On lock/ride: thick trench + raised berms must dominate midground (footprint-level readability).
   - Not thin neon tubes / sparse dots as the primary read.
   - Heal over time kept (Snowflow refill craft).

3. **Hero silhouette**
   - Replace capsule + orange brick with **readable rain-cloak silhouette** (hooded form, emergency orange accent).
   - Simple mesh OK - silhouette first (Snowflow figure is simple but clear).

4. **Soft light / atmosphere**
   - Soft key + mild haze + restrained bloom.
   - Fewer emissive props ("every window is a light" -> cull).
   - Overcast monsoon grade, not night cyberpunk (time-of-day remains free).

5. **Prop culling / polish**
   - Fewer, better: half-sunk cars, poles, waterline stain.
   - Cohesive world, less kitbash clutter.

### Later / not this next craft pass

- Gust pulse as distinct verb
- D portfolio video / domain / Vercel when strip is non-apology
- Archetype roster / score / PWA
- Full Android playtest sign-off after craft pass

### Do not

- Copy Snowflow snow IP / ice aesthetics as product identity
- Avatar waterbending clean-blue pool
- Night-only requirement
- Water down fidelity for universal browsers (C+D pin)

---

## Exact next action (tomorrow open)

1. Read this handoff + `docs/ART_DIRECTION_BAHA.md` + Snowflow frames in `tmp/snowflow-ref/`
2. **Implement BUILD TO ADD #1-3** (surface -> deformation read -> hero silhouette)
3. Playtest draw-lock-ride (controls already fixed; hard-refresh after pull)
4. Optional: re-run `node scripts/test-controls-cdp.mjs` after UI changes

### Snowflow ref

- Post: https://x.com/hey_madni/status/2082399524044296263
- Local (gitignored): `tmp/snowflow-ref/snowflow.mp4` + `frame_01.jpg`...`frame_09.jpg`

---

## Feel laws (carry)

1. No mid-draw chase  
2. Multi-try breath  
3. Snappy after lock  
4. Headless checks in `src/feel.ts`

## Repo map

| Path | Role |
|---|---|
| `src/main.ts` | WebGPU gate + boot + `__habagat` debug |
| `src/game.ts` | Scene, draw-lock-ride, channel field, visuals |
| `src/feel.ts` | Spline + snappy ease + self-test |
| `scripts/test-controls-cdp.mjs` | Control regression via system Chrome |
| `docs/ART_DIRECTION_BAHA.md` | Flood art lock |
| `SESSION_HANDOFF.md` | This file - session SSOT |
