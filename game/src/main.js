// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is there.
// The game moves between four screens: title, play, paused and the expedition report.
//
// ?seed=N fixes the star system. ?shot=start|play|survey|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, SHIP, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld,
  EVENT_COLLECT, EVENT_DISCOVER, EVENT_DOCK, EVENT_END, EVENT_FUEL_LOW,
  EVENT_HARVEST, EVENT_SCAN,
} from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_SCAN, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(scene.screen, world.state, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  // A scan press taken this frame, fired once by the next world step.
  let scanQueued = false;

  // A click during play sets a waypoint; on the title and report screens it starts the game.
  const input = createInput(canvas, (clientX, clientY) => {
    if (screen !== SCREEN_PLAY) return;
    const point = renderer.worldFromScreen(clientX, clientY);
    const waypoint = world.state.waypoint;
    waypoint.active = true;
    waypoint.x = point.x;
    waypoint.y = point.y;
    waypoint.planet = null;
    for (const planet of world.state.planets) {
      const dx = planet.x - point.x;
      const dy = planet.y - point.y;
      if (Math.sqrt(dx * dx + dy * dy) < planet.size + 24) {
        waypoint.planet = planet;
        break;
      }
    }
    audio.unlock();
  });

  // Screen readers (and anyone watching the page's text) hear the screen changes and the log.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    audio.playClick();
    announce('Playing. Survey six worlds before the mission clock runs out.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Expedition over. Survey score ${world.state.score}. Best ${best}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_SCAN) audio.playScan();
    if (events & EVENT_DISCOVER) audio.playDiscover();
    if (events & EVENT_COLLECT) audio.playCollect();
    if (events & EVENT_HARVEST) audio.playHarvest();
    if (events & EVENT_DOCK) audio.playDock();
    if (events & EVENT_FUEL_LOW) audio.playWarning();
    if (events & EVENT_END) endGame();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_SCAN && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_SCAN && screen === SCREEN_PLAY) scanQueued = true;
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { tx: 0, ty: 0, scan: false, harvest: false }, true);
      return;
    }
    if (input.steering()) {
      world.state.waypoint.active = false;
      world.state.waypoint.planet = null;
    }
    const thrust = input.thrust();
    const scan = scanQueued;
    scanQueued = false;
    const events = world.step(STEP, {
      tx: thrust.tx,
      ty: thrust.ty,
      scan,
      harvest: input.harvesting(),
    }, false);
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(screen, world.state, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // Debug handle for automated play-testing (read-only state, never written by the page).
  window.__starlight = {
    get state() { return world.state; },
    get screen() { return screen; },
  };

  announce('Starlight Survey. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
