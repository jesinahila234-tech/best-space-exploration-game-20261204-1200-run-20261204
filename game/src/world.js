// The game's rules and state, with no drawing and no browser in it: the survey ship Kestrel,
// the six worlds of the Aurel Reach, drifting asteroids, the home station, scanning, harvesting,
// fuel, the mission clock and the expedition log. step() advances one fixed step and returns
// what happened as bit flags, so the caller can react (sound, announcements) without the world
// knowing about screens or speakers. Nothing here allocates after createWorld returns.
import {
  ASTEROIDS, MISSION_SECONDS, PLANETS, RICH_FIELD, SCORE, SHIP, STAR, STATION, WORLD,
} from './config.js';
import { range } from './random.js';

export const EVENT_SCAN = 1;
export const EVENT_DISCOVER = 2;
export const EVENT_COLLECT = 4;
export const EVENT_DOCK = 8;
export const EVENT_END = 16;
export const EVENT_FUEL_LOW = 32;
export const EVENT_HARVEST = 64;

const SCAN_SECONDS = 0.8;
const STAR_DANGER = STAR.radius + 26;

function distance(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

function makeStars(random) {
  const stars = [];
  for (let index = 0; index < 240; index += 1) {
    stars.push({
      x: random() * WORLD.width,
      y: random() * WORLD.height,
      size: 0.6 + random() * 1.7,
      layer: random() < 0.5 ? 0.25 : 0.55,
      phase: random() * Math.PI * 2,
    });
  }
  return stars;
}

function makeNebulae(random) {
  const hues = ['#3b2a6e', '#173a4d', '#4d2a3a', '#1d3a2e'];
  const blobs = [];
  for (let index = 0; index < 7; index += 1) {
    blobs.push({
      x: random() * WORLD.width,
      y: random() * WORLD.height,
      radius: 320 + random() * 420,
      color: hues[index % hues.length],
    });
  }
  return blobs;
}

function makeAsteroid(random, orbitMin, orbitMax, oreMin, oreMax, rich) {
  const angle = random() * Math.PI * 2;
  const orbit = range(random, orbitMin, orbitMax);
  const size = rich ? range(random, 15, 20) : range(random, 9, 15);
  const points = [];
  const corners = 7 + Math.floor(random() * 3);
  for (let index = 0; index < corners; index += 1) {
    points.push(range(random, 0.7, 1.15));
  }
  return {
    x: WORLD.centreX + Math.cos(angle) * orbit,
    y: WORLD.centreY + Math.sin(angle) * orbit,
    startX: 0, startY: 0,
    vx: range(random, -6, 6),
    vy: range(random, -6, 6),
    size,
    ore: Math.floor(range(random, oreMin, oreMax + 1)),
    rich,
    collected: false,
    spin: random() * Math.PI * 2,
    spinSpeed: range(random, -0.4, 0.4),
    points,
  };
}

export function createWorld(random) {
  const stars = makeStars(random);
  const nebulae = makeNebulae(random);
  const planets = PLANETS.map((def) => ({
    ...def,
    startAngle: def.angle,
    x: 0,
    y: 0,
    scanned: false,
    oreLeft: def.ore,
    fuelLeft: def.fuelIce,
    anomalyFound: false,
  }));
  const asteroids = [];
  for (let index = 0; index < ASTEROIDS.count; index += 1) {
    const rock = makeAsteroid(random, ASTEROIDS.minOrbit, ASTEROIDS.maxOrbit, ASTEROIDS.oreMin, ASTEROIDS.oreMax, false);
    rock.startX = rock.x;
    rock.startY = rock.y;
    asteroids.push(rock);
  }
  // The rich field waits, hidden, until the Ancient Beacon is found.
  const richField = [];
  const richAngle = random() * Math.PI * 2;
  const richOrbit = range(random, 1080, 1380);
  for (let index = 0; index < RICH_FIELD.count; index += 1) {
    const rock = makeAsteroid(random, 0, 1, RICH_FIELD.oreMin, RICH_FIELD.oreMax, true);
    rock.x = WORLD.centreX + Math.cos(richAngle) * richOrbit + range(random, -RICH_FIELD.spread, RICH_FIELD.spread);
    rock.y = WORLD.centreY + Math.sin(richAngle) * richOrbit + range(random, -RICH_FIELD.spread, RICH_FIELD.spread);
    rock.startX = rock.x;
    rock.startY = rock.y;
    richField.push(rock);
  }

  const ship = {
    x: STATION.x, y: STATION.y - 130, vx: 0, vy: 0, angle: -Math.PI / 2,
    fuel: SHIP.fuelMax, thrusting: false,
  };
  const particles = [];
  for (let index = 0; index < 160; index += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#ffffff' });
  }
  const rings = [];
  for (let index = 0; index < 8; index += 1) {
    rings.push({ active: false, x: 0, y: 0, radius: 0, maxRadius: 1, life: 0 });
  }

  const state = {
    ship, planets, asteroids, richField, richRevealed: false,
    stars, nebulae, particles, rings,
    score: 0, ore: 0, elapsed: 0, timeLeft: MISSION_SECONDS,
    log: [], surveyed: 0, discoveries: 0, asteroidsCollected: 0, oreMined: 0,
    fuelRefuelled: 0, docked: false, fuelWarned: false, solarWarned: false,
    lastHeatWarn: -100,
    scan: { active: false, planet: null, progress: 0 },
    harvesting: null, harvestAccumulator: 0,
    waypoint: { active: false, x: 0, y: 0, planet: null },
    ended: false,
  };

  function updatePlanetPositions() {
    for (const planet of planets) {
      planet.x = WORLD.centreX + Math.cos(planet.angle) * planet.orbit;
      planet.y = WORLD.centreY + Math.sin(planet.angle) * planet.orbit;
    }
  }

  function driftRocks(rocks, dt) {
    for (const rock of rocks) {
      if (rock.collected) continue;
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.spin += rock.spinSpeed * dt;
    }
  }

  function addLog(text) {
    const total = Math.floor(state.elapsed);
    const minutes = String(Math.floor(total / 60)).padStart(2, '0');
    const seconds = String(total % 60).padStart(2, '0');
    state.log.push({ time: `T+${minutes}:${seconds}`, text });
    if (state.log.length > 40) state.log.shift();
  }

  function freeParticle() {
    for (const particle of particles) if (!particle.active) return particle;
    return particles[0];
  }

  function spawnParticle(x, y, vx, vy, life, size, color) {
    const particle = freeParticle();
    particle.active = true;
    particle.x = x;
    particle.y = y;
    particle.vx = vx;
    particle.vy = vy;
    particle.life = life;
    particle.maxLife = life;
    particle.size = size;
    particle.color = color;
  }

  function burst(x, y, color, count, speed) {
    for (let index = 0; index < count; index += 1) {
      const angle = random() * Math.PI * 2;
      const pace = range(random, speed * 0.3, speed);
      spawnParticle(x, y, Math.cos(angle) * pace, Math.sin(angle) * pace, range(random, 0.35, 0.7), range(random, 1.5, 3), color);
    }
  }

  function freeRing() {
    for (const ring of rings) if (!ring.active) return ring;
    return rings[0];
  }

  function spawnRing(x, y, maxRadius) {
    const ring = freeRing();
    ring.active = true;
    ring.x = x;
    ring.y = y;
    ring.radius = 8;
    ring.maxRadius = maxRadius;
    ring.life = 1;
  }

  function nearestPlanetInRange(maxRange) {
    let best = null;
    let bestDistance = Infinity;
    for (const planet of planets) {
      const d = distance(ship.x, ship.y, planet.x, planet.y) - planet.size;
      if (d < maxRange && d < bestDistance) {
        best = planet;
        bestDistance = d;
      }
    }
    return best;
  }

  function startScan(planet) {
    state.scan.active = true;
    state.scan.planet = planet;
    state.scan.progress = 0;
    spawnRing(planet.x, planet.y, planet.size + 120);
  }

  function finishScan(planet) {
    state.scan.active = false;
    state.scan.planet = null;
    planet.scanned = true;
    state.surveyed += 1;
    state.score += SCORE.scanPlanet;
    spawnRing(planet.x, planet.y, planet.size + 190);
    burst(planet.x, planet.y, '#7fe0c3', 14, 90);
    let events = EVENT_SCAN;
    if (planet.anomaly && !planet.anomalyFound) {
      planet.anomalyFound = true;
      state.discoveries += 1;
      state.score += SCORE.anomaly;
      state.richRevealed = true;
      events |= EVENT_DISCOVER;
      addLog(`DISCOVERY — ${planet.anomaly} on ${planet.name}! A rich asteroid field lights up on the chart.`);
    } else if (planet.fuelIce > 0) {
      addLog(`Scanned ${planet.name} — ${planet.blurb}. Ice holds ${planet.fuelLeft} fuel.`);
    } else {
      addLog(`Scanned ${planet.name} — ${planet.blurb}. Ore reserves: ${planet.oreLeft}.`);
    }
    return events;
  }

  function reset() {
    ship.x = STATION.x;
    ship.y = STATION.y - 130;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.fuel = SHIP.fuelMax;
    ship.thrusting = false;
    for (const planet of planets) {
      planet.angle = planet.startAngle;
      planet.scanned = false;
      planet.oreLeft = planet.ore;
      planet.fuelLeft = planet.fuelIce;
      planet.anomalyFound = false;
    }
    for (const rock of asteroids) {
      rock.collected = false;
      rock.x = rock.startX;
      rock.y = rock.startY;
    }
    for (const rock of richField) {
      rock.collected = false;
      rock.x = rock.startX;
      rock.y = rock.startY;
    }
    for (const particle of particles) particle.active = false;
    for (const ring of rings) ring.active = false;
    state.score = 0;
    state.ore = 0;
    state.elapsed = 0;
    state.timeLeft = MISSION_SECONDS;
    state.log.length = 0;
    state.surveyed = 0;
    state.discoveries = 0;
    state.asteroidsCollected = 0;
    state.oreMined = 0;
    state.fuelRefuelled = 0;
    state.docked = false;
    state.fuelWarned = false;
    state.solarWarned = false;
    state.lastHeatWarn = -100;
    state.scan.active = false;
    state.scan.planet = null;
    state.scan.progress = 0;
    state.harvesting = null;
    state.harvestAccumulator = 0;
    state.waypoint.active = false;
    state.waypoint.planet = null;
    state.richRevealed = false;
    state.ended = false;
    updatePlanetPositions();
    addLog('Expedition launched from Kestrel Station. Chart the Aurel Reach.');
    addLog('Objective: survey 6 worlds, harvest ore, return before T+04:00.');
  }

  // Events raised by helpers that run inside step() (collectRock); folded into step's return.
  let pendingEvents = 0;

  /**
   * One fixed step. `control` carries the thrust vector (tx, ty, each -1..1), a one-shot
   * `scan` press and a held `harvest` flag. With `harmless` set (the title screen's backdrop)
   * the clock, fuel and log stand still while the system drifts.
   */
  function step(dt, control, harmless) {
    let events = 0;
    pendingEvents = 0;
    for (const planet of planets) planet.angle += planet.speed * dt;
    updatePlanetPositions();
    driftRocks(asteroids, dt);
    driftRocks(richField, dt);
    for (const particle of particles) {
      if (!particle.active) continue;
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.active = false;
        continue;
      }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
    for (const ring of rings) {
      if (!ring.active) continue;
      ring.life -= dt * 1.4;
      ring.radius += (ring.maxRadius - ring.radius) * dt * 3;
      if (ring.life <= 0) ring.active = false;
    }
    if (harmless) return events;

    state.elapsed += dt;
    state.timeLeft = Math.max(0, MISSION_SECONDS - state.elapsed);

    // --- Steering: keys thrust directly; a mouse waypoint steers by itself. ---
    let tx = control.tx;
    let ty = control.ty;
    if ((tx === 0 && ty === 0) && state.waypoint.active) {
      const target = state.waypoint.planet ?? state.waypoint;
      const dx = target.x - ship.x;
      const dy = target.y - ship.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const stopAt = state.waypoint.planet ? state.waypoint.planet.size + SHIP.scanRange * 0.55 : 26;
      if (d < stopAt) {
        state.waypoint.active = false;
        state.waypoint.planet = null;
      } else {
        const want = Math.min(SHIP.maxSpeed, 140 + d * 0.55);
        const vx = (dx / d) * want;
        const vy = (dy / d) * want;
        tx = Math.max(-1, Math.min(1, (vx - ship.vx) / SHIP.thrust));
        ty = Math.max(-1, Math.min(1, (vy - ship.vy) / SHIP.thrust));
      }
    }
    const thrusting = (tx !== 0 || ty !== 0) && ship.fuel > 0;
    ship.thrusting = thrusting;
    if (thrusting) {
      const length = Math.sqrt(tx * tx + ty * ty) || 1;
      ship.vx += (tx / length) * SHIP.thrust * dt;
      ship.vy += (ty / length) * SHIP.thrust * dt;
      ship.fuel = Math.max(0, ship.fuel - SHIP.fuelBurn * dt);
      ship.angle = Math.atan2(ship.vy, ship.vx);
      const backX = ship.x - Math.cos(ship.angle) * 16;
      const backY = ship.y - Math.sin(ship.angle) * 16;
      spawnParticle(backX, backY, -ship.vx * 0.12 + range(random, -14, 14), -ship.vy * 0.12 + range(random, -14, 14), range(random, 0.25, 0.45), range(random, 2, 3.5), '#ffb347');
      if (ship.fuel <= 20 && !state.fuelWarned) {
        state.fuelWarned = true;
        events |= EVENT_FUEL_LOW;
        addLog('WARNING — fuel below 20. Dock at Kestrel Station or harvest ice on Mirell.');
      }
      if (ship.fuel > 25) state.fuelWarned = false;
    }
    const drag = Math.exp(-SHIP.drag * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < 40) { ship.x = 40; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > WORLD.width - 40) { ship.x = WORLD.width - 40; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < 40) { ship.y = 40; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > WORLD.height - 40) { ship.y = WORLD.height - 40; ship.vy = -Math.abs(ship.vy) * 0.5; }

    // --- The star pushes a careless pilot away (warned at most once per 10 s). ---
    const starDistance = distance(ship.x, ship.y, STAR.x, STAR.y);
    if (starDistance < STAR_DANGER) {
      const pushX = (ship.x - STAR.x) / starDistance;
      const pushY = (ship.y - STAR.y) / starDistance;
      ship.x = STAR.x + pushX * STAR_DANGER;
      ship.y = STAR.y + pushY * STAR_DANGER;
      ship.vx = pushX * 160;
      ship.vy = pushY * 160;
      if (state.elapsed - state.lastHeatWarn > 10) {
        state.lastHeatWarn = state.elapsed;
        addLog('Heat warning — too close to Aurel! Pulled clear.');
      }
    }

    // --- Emergency solar trickle: an empty tank slowly recovers, so a stranded pilot can
    // always limp home; it never replaces docking or ice. ---
    if (ship.fuel < 12) {
      ship.fuel = Math.min(12, ship.fuel + 1.2 * dt);
      if (!state.solarWarned) {
        state.solarWarned = true;
        addLog('Emergency solar trickle online — fuel recovering slowly.');
      }
    } else if (ship.fuel > 25) {
      state.solarWarned = false;
    }

    // --- Docking refuels, slowly, while the clock keeps running. ---
    const stationDistance = distance(ship.x, ship.y, STATION.x, STATION.y);
    if (stationDistance < STATION.dockRange) {
      if (!state.docked) {
        state.docked = true;
        events |= EVENT_DOCK;
        addLog('Docked at Kestrel Station — refuelling.');
      }
      const gained = Math.min(SHIP.fuelMax - ship.fuel, STATION.refuelRate * dt);
      ship.fuel += gained;
      state.fuelRefuelled += gained;
    } else {
      state.docked = false;
    }

    // --- Scanning: press Space near an unscanned world; hold still-ish for the sweep. ---
    if (control.scan && !state.scan.active) {
      const planet = nearestPlanetInRange(SHIP.scanRange);
      if (planet && !planet.scanned && ship.fuel >= SHIP.scanCost) {
        ship.fuel -= SHIP.scanCost;
        startScan(planet);
      } else if (planet && planet.scanned) {
        addLog(`${planet.name} is already charted.`);
      }
    }
    if (state.scan.active) {
      const planet = state.scan.planet;
      const d = distance(ship.x, ship.y, planet.x, planet.y) - planet.size;
      if (d > SHIP.scanRange + 60) {
        state.scan.active = false;
        state.scan.planet = null;
        addLog(`Scan of ${planet.name} lost — drifted out of range.`);
      } else {
        state.scan.progress += dt / SCAN_SECONDS;
        if (state.scan.progress >= 1) events |= finishScan(planet);
      }
    }

    // --- Harvesting: hold E close to a world to mine ore (or melt ice for fuel). ---
    const harvestPlanet = nearestPlanetInRange(SHIP.harvestRange);
    if (control.harvest && harvestPlanet && (harvestPlanet.oreLeft > 0 || harvestPlanet.fuelLeft > 0)) {
      if (state.harvesting !== harvestPlanet) {
        state.harvesting = harvestPlanet;
        state.harvestAccumulator = 0;
        addLog(harvestPlanet.fuelIce > 0 && harvestPlanet.fuelLeft > 0
          ? `Melting ice on ${harvestPlanet.name} — fuel flowing in.`
          : `Mining ore on ${harvestPlanet.name}.`);
      }
      state.harvestAccumulator += dt;
      if (harvestPlanet.fuelIce > 0 && harvestPlanet.fuelLeft > 0) {
        const gained = Math.min(SHIP.fuelMax - ship.fuel, 14 * dt);
        ship.fuel += gained;
        harvestPlanet.fuelLeft = Math.max(0, harvestPlanet.fuelLeft - 14 * dt);
        state.fuelRefuelled += gained;
        if (state.harvestAccumulator > 0.5) {
          state.harvestAccumulator = 0;
          events |= EVENT_HARVEST;
        }
      } else if (harvestPlanet.oreLeft > 0) {
        ship.fuel = Math.max(0, ship.fuel - SHIP.harvestFuel * dt);
        const mined = SHIP.harvestRate * dt;
        state.oreMined += mined;
        const whole = Math.floor(state.oreMined);
        if (whole > 0) {
          state.oreMined -= whole;
          const take = Math.min(whole, harvestPlanet.oreLeft);
          harvestPlanet.oreLeft -= take;
          state.ore += take;
          state.score += take * SCORE.oreEach;
          burst(ship.x, ship.y, '#f2a54c', 2, 40);
          events |= EVENT_HARVEST;
          if (harvestPlanet.oreLeft === 0) addLog(`${harvestPlanet.name} is mined out.`);
        }
      }
    } else if (state.harvesting !== null) {
      state.harvesting = null;
      state.harvestAccumulator = 0;
    }

    // --- Asteroids: fly through one to scoop its ore. ---
    for (let index = 0; index < asteroids.length; index += 1) collectRock(asteroids[index]);
    if (state.richRevealed) {
      for (let index = 0; index < richField.length; index += 1) collectRock(richField[index]);
    }

    if (state.timeLeft <= 0 && !state.ended) {
      state.ended = true;
      events |= EVENT_END;
    }
    return events | pendingEvents;
  }

  /** Scoop one rock if the ship flies through it; returns nothing, sets events through closure. */
  function collectRock(rock) {
    if (rock.collected) return;
    const d = distance(ship.x, ship.y, rock.x, rock.y);
    if (d >= SHIP.radius + rock.size + 2) return;
    rock.collected = true;
    state.asteroidsCollected += 1;
    state.ore += rock.ore;
    state.score += SCORE.asteroid + rock.ore * SCORE.oreEach;
    burst(rock.x, rock.y, '#f2a54c', 10, 70);
    addLog(`Scooped an asteroid — +${rock.ore} ore${rock.rich ? ' (rich vein!)' : ''}.`);
    pendingEvents |= EVENT_COLLECT;
  }

  reset();
  return { state, reset, step };
}
