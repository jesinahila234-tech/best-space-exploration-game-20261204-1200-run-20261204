// Keyboard and pointer input. Held keys give a thrust vector; one-shot presses (scan,
// start, pause) are queued as bit flags and taken once by the loop, so a press between two
// frames is never lost and never counted twice. A mouse click sets a waypoint the ship flies
// to by itself; clicking a planet targets that planet.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SCAN = 4;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const HARVEST = new Set(['KeyE']);
const CONFIRM = new Set(['Enter']);
const SCAN = new Set(['Space']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(target, onWaypoint) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let harvest = false;
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (HARVEST.has(event.code)) harvest = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (SCAN.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SCAN;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (HARVEST.has(event.code)) harvest = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
    harvest = false;
  });
  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    if (onWaypoint) onWaypoint(event.clientX, event.clientY);
  });

  return {
    /** The thrust vector this frame, each component -1, 0 or 1. */
    thrust() {
      return {
        tx: (right ? 1 : 0) - (left ? 1 : 0),
        ty: (down ? 1 : 0) - (up ? 1 : 0),
      };
    },
    /** True while the harvest key is held. */
    harvesting() {
      return harvest;
    },
    /** True while any thrust key is held (a manual steer cancels a waypoint). */
    steering() {
      return up || down || left || right;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
