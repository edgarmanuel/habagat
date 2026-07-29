# SESSION_HANDOFF - habagat

## State

- Date: 2026-07-30 (**session closed**)
- Pin: **C + D** (WebGPU-first + video for can't-launch)
- Audience: **hardcore** (Inkfall = broad)
- Fantasy: **Habagat bender for baha** - wind path through flood -> high ground
- **Time of day: free** (not night-only - operator)
- Art: `docs/ART_DIRECTION_BAHA.md`
- Fidelity bar: **Snowflow** reel (steal craft, not snow/IP) - see below

## Run (new session root)

```bash
cd C:\Projects\habagat
npm install
npm run dev
# Android LAN: npm run dev -- --host
```

Chrome + WebGPU. Android 12+ Chrome (not in-app browsers).

## Exact next action (operator lock)

**Implement against the Snowflow bar** - map craft to Habagat monsoon/baha (original IP only):

| Snowflow craft | Habagat target |
|---|---|
| Deformable ground / trenches that heal | Wind lock **parts flood** into temporary channel/rail that reads as volume |
| Ride the raised berm | Courier **surfs locked wind path** over water (thick rail + spray, not thin neon lines) |
| Soft continuous surface + light | Day/overcast flood grade + murky water material that feels like one field |
| Chase cam + cloak silhouette | Keep elevated chase; orange cloak readable in rain |
| Spell ribbons / juice | Wind tube + mist + emergency orange (not ice-blue Avatar read) |

Concrete order for next session:

1. Read this + `docs/ART_DIRECTION_BAHA.md` + inkfall `docs/LEARNINGS.md` feel laws
2. **Locked-path volume pass** - berm-like channel + spray + ride feel (primary wow)
3. **Day / overcast flood lighting** if path already reads
4. Playtest desktop + Android 12+ Chrome (draw-lock-ride)
5. Optional: D portfolio video when strip is non-apology; Vercel/domain when proud

### Snowflow ref (local, gitignored)

- Post: https://x.com/hey_madni/status/2082399524044296263
- Cached: `tmp/snowflow-ref/snowflow.mp4` + `frame_01.jpg`...`frame_09.jpg` (re-download if missing)

## Done this session (2026-07-30 close)

- **Input fix:** Babylon pick used render-buffer coords -> double-scaled with DPR; dead controls. Fixed to CSS canvas coords + plane project + pick-plane + fallback
- **Android controls:** finger aim offset, one-finger only, coalesced samples, window capture backup, overscroll/pull-to-refresh block, visualViewport resize, DPR cap, in-app browser gate, larger draft UX
- **Snowflow bar reviewed** (frames sampled) - next session implements against it
- Camera inputs cleared (no FreeCamera steal); tap-to-retry on win/lose

## Not done

- Snowflow-bar path volume / water deformation / day grade
- Gust pulse verb
- Hero mesh / D video / domain
- Archetype roster / score / PWA

## Feel laws (carry)

1. No mid-draw chase  
2. Multi-try breath  
3. Snappy after lock  
4. Headless checks in `src/feel.ts`
