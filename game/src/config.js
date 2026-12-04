// Every tuning number, colour and world fact in one place. The camera shows a 1280x800
// window onto a 3600x2600 star system, so no rule below depends on the screen size.

export const VIEW = { width: 1280, height: 800 };

export const WORLD = { width: 3600, height: 2600, centreX: 1800, centreY: 1300 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Mission length in seconds: the clock that makes every route a decision. */
export const MISSION_SECONDS = 240;

export const SHIP = {
  radius: 14,
  thrust: 460,
  drag: 0.55,
  maxSpeed: 560,
  fuelMax: 120,
  fuelBurn: 4,
  scanCost: 2,
  scanRange: 170,
  harvestRange: 78,
  harvestRate: 7,
  harvestFuel: 1.2,
};

export const STATION = { x: 1800, y: 1760, radius: 46, dockRange: 110, refuelRate: 30 };

export const STAR = { x: WORLD.centreX, y: WORLD.centreY, radius: 92 };

export const SCORE = {
  scanPlanet: 50,
  anomaly: 150,
  asteroid: 10,
  oreEach: 2,
  dockBonus: 0,
};

/** Ranks shown on the expedition report, by survey score. */
export const RANKS = [
  { at: 900, name: 'Master Cartographer' },
  { at: 600, name: 'Pathfinder First Class' },
  { at: 350, name: 'Seasoned Surveyor' },
  { at: 150, name: 'Junior Surveyor' },
  { at: 0, name: 'Cadet' },
];

// The six worlds of the Aurel Reach, in orbit order. angle is the starting angle in radians,
// speed the orbital drift; ore is what a harvest run yields, fuelIce what an ice harvest refuels.
// anomaly is the hidden discovery a first scan reveals (empty string: none).
export const PLANETS = [
  {
    name: 'Vessa', kind: 'rocky', orbit: 380, size: 26, speed: 0.055, angle: 0.6,
    color: '#b98a5e', dark: '#7d5a38', ore: 42, fuelIce: 0,
    blurb: 'a cratered rocky world, old lava plains',
    anomaly: '',
  },
  {
    name: 'Mirell', kind: 'ice', orbit: 560, size: 30, speed: 0.042, angle: 2.4,
    color: '#bfe6f2', dark: '#6fa8c4', ore: 18, fuelIce: 65,
    blurb: 'an ice world, glaciers over a dark sea',
    anomaly: '',
  },
  {
    name: 'Tarkesh', kind: 'desert', orbit: 760, size: 34, speed: 0.033, angle: 4.4,
    color: '#d9a441', dark: '#8f6524', ore: 84, fuelIce: 0,
    blurb: 'a dune world, rust-red storms',
    anomaly: '',
  },
  {
    name: 'Halcyon', kind: 'relic', orbit: 980, size: 28, speed: 0.026, angle: 1.3,
    color: '#7fe0c3', dark: '#2e7d68', ore: 30, fuelIce: 0,
    blurb: 'a quiet teal world, something built here once',
    anomaly: 'Ancient Beacon',
  },
  {
    name: 'Nyxara', kind: 'gas', orbit: 1220, size: 54, speed: 0.019, angle: 5.5,
    color: '#c9a2e8', dark: '#7d5ba6', ore: 120, fuelIce: 0,
    blurb: 'a banded gas giant, rich moonlets',
    anomaly: '',
  },
  {
    name: 'Ember', kind: 'lava', orbit: 1450, size: 30, speed: 0.015, angle: 3.3,
    color: '#ff7a3c', dark: '#8f2f10', ore: 165, fuelIce: 0,
    blurb: 'a lava world at the edge of the Reach',
    anomaly: '',
  },
];

export const ASTEROIDS = { count: 26, minOrbit: 1020, maxOrbit: 1520, oreMin: 3, oreMax: 6 };

/** The rich field the Ancient Beacon reveals: 8 fat asteroids at a seeded spot. */
export const RICH_FIELD = { count: 8, oreMin: 9, oreMax: 12, spread: 260 };

export const PALETTE = {
  backdrop: '#04060f',
  deep: '#0a1024',
  panel: 'rgba(8, 14, 32, 0.78)',
  panelEdge: '#2b3d63',
  text: '#e8eefc',
  muted: '#93a3c4',
  accent: '#7fe0c3',
  amber: '#f2c94c',
  fuel: '#4fc3f7',
  ore: '#f2a54c',
  danger: '#ff6b5e',
  log: '#a8c8ff',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best survey score is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-survey.best';
