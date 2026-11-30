/**
 * Offline smoke test for the production build.
 *
 *   npm run build && npm run verify:offline
 *
 * Serves dist/ with `vite preview`, loads the game once (installing the service worker),
 * then switches the browser offline, reloads, and checks the game boots and a run starts
 * with no failed requests or console errors. Needs Playwright with Chromium available
 * (`npm i -D playwright && npx playwright install chromium` if you don't have it).
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  console.error('Playwright is not installed: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}

const PORT = 4179;
const BASE = process.env.BASE_PATH ?? '/rooftop-runner/';
const URL = `http://localhost:${PORT}${BASE}`;

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'inherit' });
const stop = () => server.kill('SIGTERM');

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(URL);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('preview server did not start');
}

const problems = [];
try {
  await waitForServer();
  console.log('server up');
  const browser = await playwright.chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const context = await browser.newContext({ ...playwright.devices['iPhone 13'] });
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

  // 1. First, online visit: the service worker installs and precaches everything.
  await page.goto(URL);
  console.log('loaded');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  // The worker doesn't claim the page that installed it (updates are user-confirmed), so
  // reload once to be controlled by it – like a returning visitor.
  await page.reload();
  const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
  if (!controlled) throw new Error('page is not controlled by the service worker');
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    let n = 0;
    for (const k of keys) n += (await (await caches.open(k)).keys()).length;
    return n;
  });
  console.log(`service worker active, ${cached} files precached`);

  // 2. Go offline and reload.
  await context.setOffline(true);
  const failed = [];
  page.on('requestfailed', (r) => failed.push(r.url()));
  await page.reload();
  await page.getByRole('button', { name: 'Play' }).waitFor({ timeout: 10000 });
  await page.getByRole('button', { name: 'Play' }).tap();
  await page.waitForTimeout(2500);
  const hud = await page.locator('.hud.active').count();
  const score = await page.locator('.hud .score div').first().textContent();
  if (!hud) problems.push('HUD not visible after starting a run offline');
  if (!score || Number(score) <= 0) problems.push(`score did not advance offline (got ${score})`);
  for (const f of failed) problems.push(`request failed offline: ${f}`);
  console.log(`offline run started, score ${score}`);
  await browser.close();
} catch (e) {
  problems.push(String(e));
} finally {
  stop();
}

if (problems.length) {
  console.error('OFFLINE CHECK FAILED\n' + problems.map((p) => ` - ${p}`).join('\n'));
  process.exit(1);
}
console.log('OFFLINE CHECK PASSED');
