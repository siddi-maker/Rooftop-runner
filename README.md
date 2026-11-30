# Rooftop Runner

An original 3D endless runner. You're a courier parkouring across city rooftops at dusk:
switch between three lanes, jump gaps, slide under signs, run along billboards and grab
delivery parcels as the city speeds up around you.

It's a Progressive Web App: install it to your home screen and it plays fullscreen in
portrait and works fully offline (airplane mode) after the first load. No accounts, no
analytics, no network calls while you play.

**Play:** `https://<your-github-user>.github.io/<repo-name>/`
(for this repository: <https://siddi-maker.github.io/Rooftop-runner/>)

---

## Install on your phone

### iPhone / iPad (Safari)

1. Open the game URL in **Safari** (other browsers on iOS can't install web apps).
2. Tap the **Share** button (square with an up arrow).
3. Scroll down and tap **Add to Home Screen**, then **Add**.
4. Launch **Rooftop** from your home screen – it opens fullscreen without browser bars.

### Android (Chrome)

1. Open the game URL in **Chrome**.
2. Tap **Install** in the banner, or open the **⋮** menu → **Install app** /
   **Add to Home screen**.
3. Launch **Rooftop Runner** from your home screen or app drawer.

After the first launch everything is cached, so it works with no connection.

**Automatic updates.** The app checks GitHub Pages for a new version when it starts, when
you come back to it, after every run and every 30 minutes while open. A new version
downloads in the background and installs by itself as soon as you're on the menu – it never
interrupts a run (if one is in progress, it waits until you're back on the menu). Turn this
off in **Settings → Auto-update** to get an **"Update ready – tap to reload"** button
instead. **Settings → Check for updates** checks right away, and the version (with its
commit) is shown underneath.

## Controls

| Action                  | Touch           | Keyboard             |
| ----------------------- | --------------- | -------------------- |
| Change lane             | Swipe ← / →     | ← / → or A / D       |
| Jump                    | Swipe ↑         | ↑, W or Space        |
| Slide (fast-drop in air) | Swipe ↓        | ↓ or S               |
| Use courier ability     | Tap the screen  | E or Enter           |
| Pause                   | **II** button   | P or Esc             |

Swipes register as soon as you've moved far or fast enough (you don't need to lift your
finger), and one input is buffered during an animation so quick combos aren't lost. The
game pauses itself if you switch apps.

## Gameplay

- **Rooftops** are assembled from procedural chunks: flat roofs, gaps to jump, aircon units
  (jump), low pipes and hanging signs (slide), water tanks (change lane), ramps up to higher
  roofs, drops to lower ones, and billboard wall-runs (the courier auto-runs along the
  billboard face – turned sideways, parallel to the roof – and lands in that lane). Every chunk is checked for fairness before it's placed,
  and harder combinations unlock with distance across five difficulty tiers.
- **Speed** starts moderate and ramps up gradually to a cap.
- **Parcels** line the lanes and arc over jumps.
- **Power-ups**: Magnet (pulls parcels in), Shield (absorbs one hit or rescues one fall),
  Drone Boost (fly above the rooftops collecting a sky trail of parcels), 2x Multiplier.
- **Score** = distance × multiplier + 10 per parcel + near-miss combo bonus. A near miss is
  getting out of an obstacle's way less than 0.2s before impact; chained near misses build a
  combo worth 25 × combo × multiplier each.
- One hit ends the run (unless shielded): a short slow-motion moment, then the results.

## Progression and saves

- **Parcels** you collect go into your wallet. Spend them in the **Shop** on power-up
  upgrades (5 levels, each adds 20% duration) and on five couriers. The shop shows each
  courier on a 360° turntable – it starts facing you, spins slowly, and you can drag to turn
  it; tap any card to preview that courier, even before you buy them.
- **Courier abilities** – each charges up during a run and can be used **once per run** by
  tapping the screen (or the ability button at the bottom of the HUD):

  | Courier | Ability | How it works |
  | ------- | ------- | ------------ |
  | Dash    | All-rounder | No ability – pure skill. |
  | Juno    | Second Wind | After 1,000 m: tap for 30 s of double distance points. |
  | Pixel   | Super Magnet | After 400 parcels in a run: tap for a 30 s magnet. |
  | Rook    | Spare Shield | After 20 near misses: tap for a shield that lasts until it takes a hit. |
  | Nyx     | Spare Life | Passive: starts every run with a spare life that saves the first crash. |
- **Daily deliveries**: three missions that rotate at local midnight. Each pays parcels;
  finishing all three pays a 1,000-parcel bonus.
- **Rewards**: every completed delivery also earns a ★ star (plus a bonus star for all
  three). Stars unlock new **cities** to run in – Sunrise Heights (★4), Neon Night (★12),
  Frostline with falling snow (★22) and the rainy Noir Quarter (★28) – and **outfits** for
  your courier – Track Star (★2), Night Shift (★8), Snow Gear (★16) and Golden Courier
  (★36). Equip them from **Rewards** on the menu, or straight from the results screen when
  they unlock. A full day of deliveries is 4 stars.
- **Scores**: a local top-10 table and lifetime stats.
- **Settings**: sound, music, haptics (Android; iOS Safari has no vibration API), graphics
  quality (low/high), and a left-handed HUD.
- **Saves** live in IndexedDB on the device with a versioned schema and migrations, and the
  game asks the browser for persistent storage. Use **Settings → Export save** to download a
  JSON backup and **Import save** to restore it on a new phone, or after iOS clears website
  data (iOS can evict storage for web apps that haven't been opened for a few weeks).

## Art and audio

Everything is generated in code – there are no image or sound files (the app icon is an SVG
in `public/icon.svg`, rasterised to PNG by `npm run icons`).

- Toon (cel) shading with a 3-band light ramp, inverted-hull black outlines, and a
  screen-space halftone pass with speed lines (high quality setting).
- A procedural courier built from rounded capsule limbs with elbows and knees; poses are
  blended smoothly with squash-and-stretch, counter-rotating shoulders and hips, a bouncing
  delivery bag, and banking into lane changes.
- Five city themes (dusk, sunrise, neon night, snowy winter, rainy noir) that re-colour the
  sky, skyline, buildings, windows, lights and halftone ink, with snow and rain particles.
- Dusk gradient sky, low sun, two parallax skyline layers drawn into canvas textures,
  neighbouring buildings with procedurally lit windows, cornices, rooftop tanks and units,
  antennas, string lights and billboards for invented brands.
- Comic text bursts ("NICE!", "WHOOSH!", "WHAM!") are HTML/CSS overlays using the
  open-licence Bangers font (SIL OFL, bundled via `@fontsource/bangers`).
- Web Audio synth: a looping beat whose tempo follows the run speed, plus jump, slide,
  parcel, power-up, near-miss, hit and UI click sounds. Audio unlocks on the first tap
  (an iOS requirement).

---

## Development

Requires Node.js 20+.

```bash
npm install
npm run dev          # http://localhost:5173/rooftop-runner/ (also on your LAN: test on a phone)
npm test             # Vitest unit tests
npm run typecheck    # TypeScript (strict)
npm run build        # type-check + production build into dist/ (with service worker)
npm run preview      # serve dist/ at http://localhost:4173/rooftop-runner/
npm run icons        # regenerate PNG icons from public/icon.svg
```

The service worker is only registered in production builds, so `npm run dev` never serves
stale files. To test the PWA locally, use `npm run build && npm run preview`.

### Offline check

```bash
npm run build
npm run verify:offline
```

This serves the build, loads it once in headless Chromium (installing the service worker),
switches the browser **offline**, reloads, and checks the game boots and a run starts with no
failed requests or console errors. It needs Playwright with Chromium
(`npm i -D playwright && npx playwright install chromium`).

### Tests

`npm test` covers:

- **Chunk generation is always passable**: a fairness validator over thousands of generated
  chunks, plus an autopilot that plays the real simulation for 5 km on 24 seeds.
- **Collision detection** and player physics (jump arc, slide, buffering, gaps, ramps,
  drops, wall-runs, walls).
- **Score and multiplier maths**, near-miss combos, power-up timers and upgrades.
- **Mission date rotation** (local calendar days), progress, daily bonus and the ★ reward
  track (unlocks, equipping, migration credit for earlier missions).
- **Save migrations**, sanitising of corrupt data, export/import.
- **Swipe detection thresholds**, the fixed-timestep loop and music tempo.

## Deploy to GitHub Pages

1. In the repository on GitHub: **Settings → Pages → Build and deployment → Source:
   GitHub Actions**.
2. Push to `main`. The workflow in `.github/workflows/deploy.yml` runs the tests, builds and
   deploys with `actions/deploy-pages`. You can also run it by hand from the **Actions** tab
   (**Run workflow**).
3. If the deploy job is rejected with an environment protection error, go to **Settings →
   Environments → github-pages → Deployment branches and tags** and allow `main`.

The Vite `base` defaults to `/rooftop-runner/`; the workflow passes the real repository name
(`BASE_PATH=/<repo>/`) so the URL casing always matches.

## Performance notes

- Fixed 120 Hz simulation decoupled from rendering (with interpolation).
- Everything on the track (roofs, obstacles, parcels, pickups, scenery) is drawn with
  instanced meshes from fixed-size pools; outlines share instance matrices with their
  meshes. The game loop doesn't allocate per frame.
- Device pixel ratio is capped at 2 (1.5 on low quality), and **dynamic resolution** lowers
  the render scale if frames run long, then raises it again once it's steady at 60 fps.
- Low quality also skips the halftone pass, the second row of buildings and string lights.
- Initial load is about 200 KB gzipped (JS ~170 KB, CSS ~3 KB, font ~23 KB).

## Project structure

```
src/
  main.ts            boot, wiring, PWA registration
  pwa.ts             service worker registration + update checks
  game/              loop, state machine, player, chunks, track, collisions,
                     power-ups, scoring, difficulty (no Three.js – unit tested)
  render/            renderer, toon materials + outlines, halftone post pass, sky,
                     scenery, props, courier model/animation, particle effects
  input/             swipe recogniser, touch and keyboard bindings
  audio/             Web Audio synth engine, sound effects, music sequencer
  meta/              save schema + migrations, IndexedDB storage, missions, shop,
                     characters, stats
  ui/                HTML overlay: menu, HUD, pause, results, shop, scores, settings
tests/               Vitest specs (+ autopilot bot)
scripts/             offline verification
public/              icon.svg and generated PWA icons
```

## Credits

Game design, code, models, music and sound are original to this project. The Bangers font
is © The Bangers Project Authors, licensed under the SIL Open Font License 1.1.
