# Rooftop Runner

An original 3D endless runner: a courier parkouring across city rooftops at dusk.
Built with Vite + TypeScript + Three.js, shipped as an offline-capable PWA on GitHub Pages.

> Status: **Milestone 1 – greybox** (lanes, controls, jump/slide, basic chunks, collisions,
> game over, restart). Art, audio, meta-progression and PWA polish come in later milestones.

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

## Controls

| Action        | Touch        | Keyboard            |
| ------------- | ------------ | ------------------- |
| Change lane   | Swipe ← / →  | ← / → or A / D      |
| Jump          | Swipe ↑      | ↑, W or Space       |
| Slide / drop  | Swipe ↓      | ↓ or S              |
| Pause         | II button    | P or Esc            |
