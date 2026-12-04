// Playwright driver: serves game/ on :8080, takes the screenshots in shots.json, and
// play-tests the real game (keyboard + mouse) before any screenshot is trusted.
// Usage: node tools/shoot.mjs [--shots-only] [--playtest-only]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shots = JSON.parse(readFileSync(join(root, 'shots.json'), 'utf8'));
const shotsOnly = process.argv.includes('--shots-only');
const playtestOnly = process.argv.includes('--playtest-only');

const server = spawn('node', ['serve.ts', '--port', '8080'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
let serverOut = '';
server.stdout.on('data', (d) => { serverOut += d; });
server.stderr.on('data', (d) => { serverOut += d; });

async function waitForServer() {
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch('http://127.0.0.1:8080/index.html');
      if (res.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`server never came up: ${serverOut}`);
}

const failures = [];
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
}

const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1148/chrome-linux/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

async function newTrackedPage() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const problems = { consoleErrors: [], pageErrors: [], external: [] };
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => problems.pageErrors.push(String(err)));
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith('http://localhost:8080') && !url.startsWith('http://127.0.0.1:8080')) {
      problems.external.push(url);
    }
  });
  return { page, problems };
}

try {
  await waitForServer();

  if (!playtestOnly) {
    for (const shot of shots) {
      const { page, problems } = await newTrackedPage();
      await page.goto(`http://localhost:8080/${shot.query}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
      await page.waitForTimeout(150);
      const path = join(root, 'screenshots', shot.name);
      await page.screenshot({ path, type: 'jpeg', quality: 82 });
      const bytes = statSync(path).size;
      check(`shot ${shot.name}`, problems.consoleErrors.length === 0 && problems.pageErrors.length === 0 && problems.external.length === 0 && bytes <= 262144,
        `${bytes} bytes; console=${JSON.stringify(problems.consoleErrors)} page=${JSON.stringify(problems.pageErrors)} ext=${JSON.stringify(problems.external)}`);
      await page.close();
    }
  }

  if (!shotsOnly) {
    const { page, problems } = await newTrackedPage();
    await page.goto('http://localhost:8080/?seed=1', { waitUntil: 'load' });
    await page.waitForTimeout(600);
    check('title screen shows', await page.evaluate(() => window.__starlight.screen === 'title'));

    // Start with Space, then thrust up and watch the ship move and fuel burn.
    const before = await page.evaluate(() => ({ x: window.__starlight.state.ship.x, y: window.__starlight.state.ship.y, fuel: window.__starlight.state.ship.fuel }));
    await page.keyboard.press('Space');
    await page.waitForTimeout(200);
    check('Space starts the game', await page.evaluate(() => window.__starlight.screen === 'play'));
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1500);
    await page.keyboard.up('KeyW');
    const afterThrust = await page.evaluate(() => ({ x: window.__starlight.state.ship.x, y: window.__starlight.state.ship.y, fuel: window.__starlight.state.ship.fuel }));
    check('WASD thrust moves the ship and burns fuel',
      Math.abs(afterThrust.y - before.y) > 20 && afterThrust.fuel < before.fuel,
      `dy=${(afterThrust.y - before.y).toFixed(0)} fuel ${before.fuel.toFixed(1)}→${afterThrust.fuel.toFixed(1)}`);

    // Mouse waypoint: click far from the ship and watch the autopilot steer there.
    const waypointBefore = await page.evaluate(() => ({ x: window.__starlight.state.ship.x, y: window.__starlight.state.ship.y }));
    await page.mouse.click(1100, 200);
    await page.waitForTimeout(1200);
    const waypointAfter = await page.evaluate(() => ({ x: window.__starlight.state.ship.x, y: window.__starlight.state.ship.y, active: window.__starlight.state.waypoint.active }));
    check('mouse click sets a waypoint the ship flies toward',
      waypointAfter.active && Math.hypot(waypointAfter.x - waypointBefore.x, waypointAfter.y - waypointBefore.y) > 30,
      `moved ${Math.hypot(waypointAfter.x - waypointBefore.x, waypointAfter.y - waypointBefore.y).toFixed(0)}px`);

    // Scan: place the ship beside Vessa through the debug handle, press Space in the real loop.
    const scanSetup = await page.evaluate(() => {
      const s = window.__starlight.state;
      const planet = s.planets[0];
      s.ship.x = planet.x + planet.size + 60;
      s.ship.y = planet.y;
      s.ship.vx = 0;
      s.ship.vy = 0;
      s.ship.fuel = 100;
      return planet.name;
    });
    await page.keyboard.press('Space');
    await page.waitForTimeout(1600);
    const scanResult = await page.evaluate(() => {
      const s = window.__starlight.state;
      return { scanned: s.planets[0].scanned, log: s.log.length, score: s.score };
    });
    check(`scan works (${scanSetup})`, scanResult.scanned && scanResult.score >= 50 && scanResult.log >= 3,
      JSON.stringify(scanResult));

    // Harvest: hold E beside the same planet and watch ore grow. Match the planet's
    // orbital velocity so the ship stays in harvest range while it drifts.
    const oreBefore = await page.evaluate(() => {
      const s = window.__starlight.state;
      const planet = s.planets[0];
      s.ship.x = planet.x + planet.size + 30;
      s.ship.y = planet.y;
      s.ship.vx = -Math.sin(planet.angle) * planet.orbit * planet.speed;
      s.ship.vy = Math.cos(planet.angle) * planet.orbit * planet.speed;
      return s.ore;
    });
    await page.keyboard.down('KeyE');
    await page.waitForTimeout(2500);
    await page.keyboard.up('KeyE');
    const oreAfter = await page.evaluate(() => window.__starlight.state.ore);
    check('holding E harvests ore', oreAfter > oreBefore, `ore ${oreBefore}→${oreAfter}`);

    // Asteroid scoop: place the ship on top of a drifting rock and watch ore grow.
    const scoopBefore = await page.evaluate(() => {
      const s = window.__starlight.state;
      const rock = s.asteroids.find((r) => !r.collected);
      s.ship.x = rock.x;
      s.ship.y = rock.y;
      s.ship.vx = rock.vx;
      s.ship.vy = rock.vy;
      return { ore: s.ore, rockOre: rock.ore };
    });
    await page.waitForTimeout(400);
    const scoopAfter = await page.evaluate(() => window.__starlight.state.ore);
    check('flying through an asteroid scoops its ore', scoopAfter >= scoopBefore.ore + scoopBefore.rockOre,
      `ore ${scoopBefore.ore}→${scoopAfter} (rock held ${scoopBefore.rockOre})`);

    // Docking: place the ship at the station and watch fuel refill.
    await page.evaluate(() => {
      const s = window.__starlight.state;
      s.ship.x = 1800;
      s.ship.y = 1760;
      s.ship.vx = 0;
      s.ship.vy = 0;
      s.ship.fuel = 40;
    });
    await page.waitForTimeout(1500);
    const docked = await page.evaluate(() => ({ fuel: window.__starlight.state.ship.fuel, docked: window.__starlight.state.docked }));
    check('docking at Kestrel Station refuels', docked.docked && docked.fuel > 40, JSON.stringify(docked));

    // Pause and resume.
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(200);
    check('P pauses', await page.evaluate(() => window.__starlight.screen === 'paused'));
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(200);
    check('P resumes', await page.evaluate(() => window.__starlight.screen === 'play'));

    // Mission end: fast-forward the clock through the debug handle and watch the report.
    await page.evaluate(() => { window.__starlight.state.elapsed = 239.5; });
    await page.waitForTimeout(1200);
    check('clock expiry shows the expedition report', await page.evaluate(() => window.__starlight.screen === 'over'));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    check('Enter restarts from the report', await page.evaluate(() => window.__starlight.screen === 'play'));

    check('playtest: zero console errors', problems.consoleErrors.length === 0, JSON.stringify(problems.consoleErrors));
    check('playtest: zero pageerrors', problems.pageErrors.length === 0, JSON.stringify(problems.pageErrors));
    check('playtest: zero external requests', problems.external.length === 0, JSON.stringify(problems.external));
    await page.close();
  }
} finally {
  await browser.close();
  server.kill();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed: ${failures.join(', ')}`);
  process.exit(1);
}
console.log('\nAll checks passed.');
