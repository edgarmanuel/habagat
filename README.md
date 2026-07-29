# HABAGAT

**Habagat bender for the baha.** Flooded PH monsoon night: draw wind across the
water, lock to **cut a path through the flood**, ride the rail to high ground.
(Airbender-family *mechanic* only - original fantasy, not Avatar IP.)

Art direction: `docs/ART_DIRECTION_BAHA.md` (operator flood refs).

## Audience split

| Product | Audience |
|---|---|
| **Inkfall** | Broad - any modern browser, PWA, casual share |
| **Habagat** | **Hardcore** - WebGPU, Android 12+ / desktop Chrome, fidelity over reach |

Can't launch Habagat -> portfolio **video (D)**, or send people to Inkfall.

**Stack pin:** **C + D** - WebGPU-first live play; recorded video for can't-launch.

**Device floor:** Android **12+** Chrome (WebGPU-capable GPU).

## Play (live)

```bash
cd C:\Projects\habagat
npm install
npm run dev
```

Open the local URL in **Chrome** (desktop or Android 12+ with WebGPU).

### Controls

- **Desktop:** click-drag on the **street** (not the sky), release to lock
- **Phone (Android 12+ Chrome + WebGPU):** finger-draw on the street, lift to lock
- Courier does **not** move while you draw (draw-then-lock)
- **Breath** multi-try budget; short/cancel strokes cost less
- Reach the **lantern** at the far end of the strip

### Mobile notes

- Same full-screen WebGPU scene as desktop (hardcore - not a separate lite game)
- Slightly wider FOV / camera pulled back; fewer rain particles
- Needs Chrome with WebGPU; otherwise gate + Inkfall link / portfolio video
- Open in **Chrome**, not Facebook in-app browser

### Feel laws (from Inkfall)

1. No mid-draw chase  
2. Multi-try breath  
3. Snappy after lock  
4. Headless checks in `src/feel.ts`  

## Can't launch (D path)

If WebGPU is missing, the app shows a gate screen. Portfolio share uses a
**recorded video / still** - do not water down fidelity for universal live launch.

Set `PORTFOLIO_VIDEO_URL` in `src/main.ts` when the clip is ready. Capture notes:
`docs/VIDEO_CAPTURE.md`.

## Deploy

```bash
npm run build
npx vercel ./dist --yes --prod
```

Domain later: `habagat.egaimanuel.tech`

## Repo map

| Path | Role |
|---|---|
| `src/main.ts` | WebGPU gate + boot |
| `src/game.ts` | Scene, draw-lock-ride, look strip |
| `src/feel.ts` | Spline + snappy ease + self-test |
| `docs/` | Session + video capture |

Planning SSOT still lives under inkfall until fully migrated:
`C:\Projects\inkfall\docs\NEXT_HABAGAT.md`
