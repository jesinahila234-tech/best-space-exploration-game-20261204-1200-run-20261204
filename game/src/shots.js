// The screenshot scenes behind ?shot=start|play|survey|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot (fly
// to the nearest uncharted world, scan it, mine a little, move on; fly home to refuel when
// the tank runs low, and steer around the star instead of through it), so the frame is what
// a real game looks like and the same seed always gives the same frame.
import { SHIP, STAR, STATION, STEP } from './config.js';
import { EVENT_END } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 55;
const SURVEY_SECONDS = 115;
const END_LIMIT_SECONDS = 300;
const HARVEST_SECONDS = 4;
const REFUEL_AT = 35;
const REFUEL_UNTIL = 95;
const STAR_KEEP_OUT = 420;

function distance(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Steer toward (targetX, targetY) until `stopAt` away, then hold; bends around the star. */
function steerTo(state, control, targetX, targetY, stopAt) {
  const ship = state.ship;
  const dx = targetX - ship.x;
  const dy = targetY - ship.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  let wantX = 0;
  let wantY = 0;
  if (d > stopAt) {
    const speed = Math.min(SHIP.maxSpeed, 130 + d * 0.5);
    wantX = (dx / d) * speed;
    wantY = (dy / d) * speed;
  }
  // Repulsion from the star: bend the course around it instead of flying through it.
  const starDx = ship.x - STAR.x;
  const starDy = ship.y - STAR.y;
  const starD = Math.sqrt(starDx * starDx + starDy * starDy);
  if (starD < STAR_KEEP_OUT && starD > 1) {
    const push = ((STAR_KEEP_OUT - starD) / STAR_KEEP_OUT) * 520;
    wantX += (starDx / starD) * push;
    wantY += (starDy / starD) * push;
  }
  control.tx = Math.max(-1, Math.min(1, (wantX - ship.vx) / SHIP.thrust));
  control.ty = Math.max(-1, Math.min(1, (wantY - ship.vy) / SHIP.thrust));
}

/**
 * The autopilot's control for one step. `memory` is the staging's own scratch (which planet
 * it is working on, how long it has mined there, whether it is flying home to refuel).
 */
function pilotControl(state, memory) {
  const ship = state.ship;
  const control = { tx: 0, ty: 0, scan: false, harvest: false };

  // Low tank: fly home, dock, and wait for a full tank before surveying again.
  if (memory.mode === 'refuel') {
    if (state.docked && ship.fuel > REFUEL_UNTIL) {
      memory.mode = 'survey';
      memory.planet = null;
    } else {
      steerTo(state, control, STATION.x, STATION.y, 60);
      return control;
    }
  } else if (ship.fuel < REFUEL_AT && !state.scan.active) {
    memory.mode = 'refuel';
    memory.planet = null;
    steerTo(state, control, STATION.x, STATION.y, 60);
    return control;
  }

  const unscanned = state.planets.filter((planet) => !planet.scanned);
  let target = memory.planet;
  if (target !== null && (target.scanned && target.oreLeft === 0 && target.fuelLeft === 0)) {
    memory.planet = null;
    target = null;
  }
  if (target === null) {
    let bestDistance = Infinity;
    for (const planet of unscanned) {
      const d = distance(ship.x, ship.y, planet.x, planet.y);
      if (d < bestDistance) {
        bestDistance = d;
        target = planet;
      }
    }
    if (target === null) {
      for (const planet of state.planets) {
        const d = distance(ship.x, ship.y, planet.x, planet.y);
        if ((planet.oreLeft > 0 || planet.fuelLeft > 0) && d < bestDistance) {
          bestDistance = d;
          target = planet;
        }
      }
    }
    memory.planet = target;
    memory.harvestTime = 0;
  }
  if (target === null) return control;

  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const gap = d - target.size;

  // In scan range of an uncharted world: sweep it.
  if (gap < SHIP.scanRange && !target.scanned && !state.scan.active) {
    control.scan = true;
  }
  // Close enough to mine: hold still and hold E for a few seconds.
  if (target.scanned && gap < SHIP.harvestRange && (target.oreLeft > 0 || target.fuelLeft > 0)) {
    memory.harvestTime += STEP;
    control.harvest = true;
    if (memory.harvestTime > HARVEST_SECONDS) {
      memory.planet = null;
      memory.harvestTime = 0;
    }
  }
  // Steer: ease off as it arrives; while scanning or mining, hold position instead.
  if (!state.scan.active && !control.harvest) {
    const stopAt = target.scanned ? target.size + SHIP.harvestRange * 0.6 : target.size + SHIP.scanRange * 0.6;
    steerTo(state, control, target.x, target.y, stopAt);
  } else {
    steerTo(state, control, target.x, target.y, target.size + SHIP.harvestRange * 0.6);
  }
  return control;
}

/**
 * Set `world` to the named scene (start, play, survey or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  const memory = { planet: null, harvestTime: 0, mode: 'survey' };
  if (name !== 'play' && name !== 'survey' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, { tx: 0, ty: 0, scan: false, harvest: false }, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : name === 'survey' ? SURVEY_SECONDS : PLAY_SECONDS;
  let ended = false;
  for (let index = 0; index < limit / STEP; index += 1) {
    const control = pilotControl(world.state, memory);
    if (world.step(STEP, control, false) & EVENT_END) {
      ended = true;
      break;
    }
  }
  return { screen: ended ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
