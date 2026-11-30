# Rooftop Runner

An original 3D endless runner: a courier parkouring across city rooftops at dusk.
Built with Vite + TypeScript + Three.js, shipped as an offline-capable PWA on GitHub Pages.

> Status: **Milestone 4 – meta progression** (save system, shop, couriers, daily missions,
> high scores, settings, export/import). PWA polish comes in the final milestone.

## Gameplay

- **Rooftops** are assembled from procedural chunks: flat roofs, gaps to jump, aircon units
  (jump), low pipes and hanging signs (slide), water tanks (change lane), ramps up to higher
  roofs, drops to lower ones, and billboard wall-runs (the courier auto-runs along the
  billboard and lands in that lane). Every chunk is checked for fairness before it is placed,
  and harder combinations unlock with distance.
- **Parcels** line the lanes and arc over jumps. **Power-ups**: Magnet (pulls parcels in),
  Shield (absorbs one hit or rescues one fall), Drone Boost (flies above the rooftops
  collecting a sky trail of parcels), 2x Multiplier.
- **Score** = distance × multiplier + 10 per parcel + near-miss combo bonus. A near miss is
  getting out of an obstacle's way less than 0.2s before impact; chained near misses build a
  combo worth 25 × combo × multiplier each.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173/rooftop-runner/ (also on your LAN for phone testing)
npm test           # Vitest unit tests
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build
```

## Deploy to GitHub Pages

1. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Push to `main`. The workflow in `.github/workflows/deploy.yml` runs the tests, builds and
   deploys. It can also be started by hand from the Actions tab (*Run workflow*).
3. The game is served at `https://<user>.github.io/<repo>/`. The workflow passes the real
   repository name as the Vite `base`, so the path casing always matches.

## Progression and saves

- **Parcels** you collect go into your wallet. Spend them in the **Shop** on power-up
  upgrades (5 levels, each adds 20% duration) and on five couriers – Dash, Juno, Pixel,
  Rook and Nyx – which are purely cosmetic.
- **Daily deliveries**: three missions that rotate at local midnight (e.g. "Collect 300
  parcels", "Slide 20 times", "Run 600m in one run"). Each pays parcels; finishing all three
  pays a 1,000-parcel bonus.
- **Scores**: a local top-10 table and lifetime stats.
- **Settings**: sound, music, haptics (where the device supports vibration), graphics
  quality (low/high) and a left-handed HUD.
- **Saves** live in IndexedDB on the device, with a versioned schema and migrations, and the
  game asks the browser for persistent storage. Use **Settings → Export save** to download a
  JSON backup and **Import save** to restore it on a new phone (or after iOS clears website
  data).

## Art and audio

Everything is generated in code – there are no image or sound files.

- Toon (cel) shading with a 3-band light ramp, inverted-hull black outlines, and a
  screen-space halftone pass with speed lines (high quality setting).
- Dusk gradient sky, low sun, two parallax skyline layers drawn into canvas textures,
  neighbouring buildings with procedurally lit windows, antennas, string lights and
  billboards for invented brands.
- Comic text bursts ("NICE!", "WHOOSH!", "WHAM!") are HTML/CSS overlays using the
  open-licence Bangers font (SIL OFL, bundled via `@fontsource/bangers`).
- Web Audio synth: a looping beat whose tempo follows the run speed, plus jump, slide,
  parcel, power-up, near-miss, hit and UI click sounds. Audio unlocks on the first tap.

## Controls

| Action        | Touch        | Keyboard            |
| ------------- | ------------ | ------------------- |
| Change lane   | Swipe ← / →  | ← / → or A / D      |
| Jump          | Swipe ↑      | ↑, W or Space       |
| Slide / drop  | Swipe ↓      | ↓ or S              |
| Pause         | II button    | P or Esc            |
