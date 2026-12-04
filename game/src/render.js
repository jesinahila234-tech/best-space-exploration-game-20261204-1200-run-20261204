// Drawing only: the world's state and the current screen in, pixels out. A 1280x800 camera
// window follows the ship across the star system; the margin is filled with the backdrop
// colour. Canvas shapes and text only — every planet, the ship and the station are drawn
// here, so the art is the code.
import { FONT, PALETTE, RANKS, SHIP, STAR, STATION, VIEW, WORLD } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const LOG_LINES = 6;
const MAP = { x: 16, y: 0, width: 210, height: 152 };

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function rankFor(score) {
  for (const rank of RANKS) if (score >= rank.at) return rank.name;
  return 'Cadet';
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const camera = { x: 0, y: 0, scale: 1, offsetX: 0, offsetY: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    camera.scale = Math.min(width / VIEW.width, height / VIEW.height);
    camera.offsetX = (width - VIEW.width * camera.scale) / 2;
    camera.offsetY = (height - VIEW.height * camera.scale) / 2;
  }

  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function worldToScreen(x, y) {
    // View coordinates (0..1280, 0..800): the canvas transform applies scale and offset.
    return { x: x - camera.x, y: y - camera.y };
  }

  function onScreen(x, y, margin) {
    return x > camera.x - margin && x < camera.x + VIEW.width + margin
      && y > camera.y - margin && y < camera.y + VIEW.height + margin;
  }

  function drawBackground(state) {
    const gradient = context.createLinearGradient(0, 0, 0, VIEW.height);
    gradient.addColorStop(0, '#05070f');
    gradient.addColorStop(0.6, PALETTE.backdrop);
    gradient.addColorStop(1, PALETTE.deep);
    context.fillStyle = gradient;
    context.fillRect(0, 0, VIEW.width, VIEW.height);

    for (const blob of state.nebulae) {
      const screen = worldToScreen(blob.x, blob.y);
      const radius = blob.radius;
      const glow = context.createRadialGradient(screen.x, screen.y, 0, screen.x, screen.y, radius);
      glow.addColorStop(0, blob.color);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      context.globalAlpha = 0.16;
      context.fillStyle = glow;
      context.fillRect(screen.x - radius, screen.y - radius, radius * 2, radius * 2);
    }
    context.globalAlpha = 1;

    for (const star of state.stars) {
      // Parallax layers wrap across the view, so the sky is never empty.
      const span = VIEW.width + 40;
      const sx = (((star.x - camera.x * star.layer) % span) + span) % span - 20;
      const spanY = VIEW.height + 40;
      const sy = (((star.y - camera.y * star.layer) % spanY) + spanY) % spanY - 20;
      const twinkle = 0.55 + 0.45 * Math.sin(state.elapsed * 1.7 + star.phase);
      context.globalAlpha = twinkle;
      context.fillStyle = '#dfe8ff';
      context.fillRect(sx, sy, star.size, star.size);
    }
    context.globalAlpha = 1;
  }

  function drawOrbitRings(state) {
    context.strokeStyle = 'rgba(147, 163, 196, 0.16)';
    context.lineWidth = 1;
    for (const planet of state.planets) {
      const centre = worldToScreen(STAR.x, STAR.y);
      context.beginPath();
      context.arc(centre.x, centre.y, planet.orbit, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawStar() {
    const centre = worldToScreen(STAR.x, STAR.y);
    const radius = STAR.radius;
    const glow = context.createRadialGradient(centre.x, centre.y, radius * 0.2, centre.x, centre.y, radius * 3.2);
    glow.addColorStop(0, 'rgba(255, 214, 130, 0.55)');
    glow.addColorStop(0.4, 'rgba(255, 170, 80, 0.18)');
    glow.addColorStop(1, 'rgba(255, 170, 80, 0)');
    context.fillStyle = glow;
    context.fillRect(centre.x - radius * 3.2, centre.y - radius * 3.2, radius * 6.4, radius * 6.4);
    const body = context.createRadialGradient(centre.x - radius * 0.3, centre.y - radius * 0.3, radius * 0.1, centre.x, centre.y, radius);
    body.addColorStop(0, '#fff6d8');
    body.addColorStop(0.6, '#ffd67e');
    body.addColorStop(1, '#ff9a3c');
    context.fillStyle = body;
    context.beginPath();
    context.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
    context.fill();
    text('AUREL', centre.x, centre.y + radius + 18, 13, PALETTE.muted, 'center');
  }

  function drawPlanet(planet) {
    if (!onScreen(planet.x, planet.y, planet.size + 40)) return;
    const screen = worldToScreen(planet.x, planet.y);
    const radius = planet.size;
    context.save();
    context.beginPath();
    context.arc(screen.x, screen.y, radius, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = planet.color;
    context.fillRect(screen.x - radius, screen.y - radius, radius * 2, radius * 2);
    if (planet.kind === 'gas') {
      const bands = [planet.dark, planet.color, '#e8c8f2', planet.color, planet.dark, '#b98ad9'];
      for (let index = 0; index < bands.length; index += 1) {
        context.fillStyle = bands[index];
        const bandY = screen.y - radius + (index * radius * 2) / bands.length;
        context.fillRect(screen.x - radius, bandY, radius * 2, (radius * 2) / bands.length);
      }
    } else if (planet.kind === 'ice') {
      context.fillStyle = 'rgba(255,255,255,0.85)';
      context.beginPath();
      context.ellipse(screen.x, screen.y - radius * 0.62, radius * 0.9, radius * 0.34, 0, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(90,140,170,0.7)';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(screen.x - radius * 0.7, screen.y + radius * 0.2);
      context.lineTo(screen.x - radius * 0.1, screen.y + radius * 0.45);
      context.lineTo(screen.x + radius * 0.5, screen.y + radius * 0.1);
      context.stroke();
    } else if (planet.kind === 'lava') {
      context.strokeStyle = '#ffb347';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(screen.x - radius * 0.8, screen.y - radius * 0.2);
      context.lineTo(screen.x - radius * 0.2, screen.y + radius * 0.3);
      context.lineTo(screen.x + radius * 0.4, screen.y - radius * 0.1);
      context.stroke();
      context.beginPath();
      context.moveTo(screen.x - radius * 0.3, screen.y - radius * 0.7);
      context.lineTo(screen.x + radius * 0.2, screen.y - radius * 0.3);
      context.stroke();
    } else if (planet.kind === 'relic') {
      context.strokeStyle = 'rgba(232,238,252,0.85)';
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(screen.x, screen.y, radius * 0.62, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = '#e8eefc';
      for (let index = 0; index < 6; index += 1) {
        const angle = (index / 6) * Math.PI * 2;
        context.beginPath();
        context.arc(screen.x + Math.cos(angle) * radius * 0.62, screen.y + Math.sin(angle) * radius * 0.62, 2, 0, Math.PI * 2);
        context.fill();
      }
    } else {
      // Rocky and desert worlds: crater dots and dune arcs in the darker tone.
      context.fillStyle = planet.dark;
      const craters = planet.kind === 'rocky'
        ? [[-0.35, -0.2, 0.22], [0.3, 0.25, 0.16], [0.1, -0.5, 0.12], [-0.1, 0.45, 0.18]]
        : [[-0.4, 0.1, 0.3], [0.35, -0.3, 0.24], [0.05, 0.5, 0.2]];
      for (const [cx, cy, cr] of craters) {
        context.beginPath();
        context.arc(screen.x + cx * radius, screen.y + cy * radius, cr * radius, 0, Math.PI * 2);
        context.fill();
      }
    }
    // Shade: light from the star.
    const shade = context.createRadialGradient(
      screen.x - radius * 0.4, screen.y - radius * 0.4, radius * 0.2,
      screen.x, screen.y, radius * 1.05,
    );
    shade.addColorStop(0, 'rgba(255,255,255,0.10)');
    shade.addColorStop(0.7, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.42)');
    context.fillStyle = shade;
    context.fillRect(screen.x - radius, screen.y - radius, radius * 2, radius * 2);
    context.restore();

    // Ring for a world worth visiting: dotted when unscanned, solid when charted.
    context.strokeStyle = planet.scanned ? 'rgba(127,224,195,0.75)' : 'rgba(232,238,252,0.4)';
    context.lineWidth = planet.scanned ? 2 : 1.5;
    context.setLineDash(planet.scanned ? [] : [4, 6]);
    context.beginPath();
    context.arc(screen.x, screen.y, radius + 7, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
    text(planet.name, screen.x, screen.y - radius - 13, 14, planet.scanned ? PALETTE.accent : PALETTE.text, 'center');
    if (!planet.scanned) text('unscanned', screen.x, screen.y + radius + 18, 11, PALETTE.muted, 'center');
    else if (planet.oreLeft > 0) text(`ore ${Math.floor(planet.oreLeft)}`, screen.x, screen.y + radius + 18, 11, PALETTE.ore, 'center');
  }

  function drawStation(state) {
    if (!onScreen(STATION.x, STATION.y, 120)) return;
    const screen = worldToScreen(STATION.x, STATION.y);
    const radius = STATION.radius;
    const spin = state.elapsed * 0.25;
    context.strokeStyle = '#8fa8d8';
    context.lineWidth = 3;
    context.beginPath();
    context.arc(screen.x, screen.y, radius, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = '#5a6f9e';
    context.lineWidth = 2;
    for (let index = 0; index < 4; index += 1) {
      const angle = spin + (index * Math.PI) / 2;
      context.beginPath();
      context.moveTo(screen.x + Math.cos(angle) * radius * 0.4, screen.y + Math.sin(angle) * radius * 0.4);
      context.lineTo(screen.x + Math.cos(angle) * radius, screen.y + Math.sin(angle) * radius);
      context.stroke();
    }
    context.fillStyle = '#c9d6f2';
    context.beginPath();
    context.arc(screen.x, screen.y, radius * 0.32, 0, Math.PI * 2);
    context.fill();
    text('KESTREL STATION', screen.x, screen.y + radius + 18, 12, PALETTE.muted, 'center');
    if (state.docked) text('DOCKED — refuelling', screen.x, screen.y + radius + 36, 12, PALETTE.fuel, 'center');
  }

  function drawRock(rock, state) {
    if (!onScreen(rock.x, rock.y, 40)) return;
    const screen = worldToScreen(rock.x, rock.y);
    const size = rock.size;
    context.save();
    context.translate(screen.x, screen.y);
    context.rotate(rock.spin);
    context.fillStyle = rock.rich ? '#c98f4e' : '#8d97ad';
    context.strokeStyle = rock.rich ? '#ffd27e' : '#5d6a7d';
    context.lineWidth = 1;
    context.beginPath();
    for (let index = 0; index < rock.points.length; index += 1) {
      const angle = (index / rock.points.length) * Math.PI * 2;
      const r = size * rock.points[index];
      if (index === 0) context.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
      else context.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
    if (rock.rich && state.richRevealed) {
      context.fillStyle = '#ffd27e';
      context.beginPath();
      context.arc(screen.x, screen.y - size - 8, 2.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawShip(state) {
    const ship = state.ship;
    const screen = worldToScreen(ship.x, ship.y);
    const flicker = 0.8 + 0.2 * Math.sin(state.elapsed * 47);
    context.save();
    context.translate(screen.x, screen.y);
    if (ship.thrusting) {
      const flame = 26 * flicker;
      const flameGradient = context.createLinearGradient(-14, 0, -14 - flame, 0);
      flameGradient.addColorStop(0, 'rgba(255, 200, 90, 0.95)');
      flameGradient.addColorStop(1, 'rgba(255, 110, 40, 0)');
      context.fillStyle = flameGradient;
      context.beginPath();
      context.moveTo(-12, -6);
      context.lineTo(-14 - flame, 0);
      context.lineTo(-12, 6);
      context.closePath();
      context.fill();
    }
    context.rotate(ship.angle);
    // The Kestrel: a dart silhouette, pale hull, teal spine, amber cockpit.
    context.fillStyle = '#e6edf9';
    context.beginPath();
    context.moveTo(20, 0);
    context.lineTo(-12, 11);
    context.lineTo(-6, 0);
    context.lineTo(-12, -11);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.accent;
    context.fillRect(-2, -2.5, 12, 5);
    context.fillStyle = '#ffb347';
    context.beginPath();
    context.arc(8, 0, 3.2, 0, Math.PI * 2);
    context.fill();
    context.restore();
    // Scan sweep in progress: a ring closing on the scanned world.
    if (state.scan.active && state.scan.planet) {
      const planet = worldToScreen(state.scan.planet.x, state.scan.planet.y);
      const radius = state.scan.planet.size;
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(planet.x, planet.y, radius + 12, -Math.PI / 2, -Math.PI / 2 + state.scan.progress * Math.PI * 2);
      context.stroke();
      text(`SCANNING ${state.scan.planet.name}… ${Math.floor(state.scan.progress * 100)}%`, planet.x, planet.y - radius - 30, 13, PALETTE.accent, 'center');
    }
  }

  function drawParticles(state) {
    for (const particle of state.particles) {
      if (!particle.active) continue;
      const screen = worldToScreen(particle.x, particle.y);
      context.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      context.fillStyle = particle.color;
      context.beginPath();
      context.arc(screen.x, screen.y, particle.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    for (const ring of state.rings) {
      if (!ring.active) continue;
      const screen = worldToScreen(ring.x, ring.y);
      context.globalAlpha = Math.max(0, ring.life);
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(screen.x, screen.y, ring.radius, 0, Math.PI * 2);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  function drawWaypoint(state) {
    const waypoint = state.waypoint;
    if (!waypoint.active) return;
    const target = waypoint.planet ?? waypoint;
    const screen = worldToScreen(target.x, target.y);
    const pulse = 8 + 3 * Math.sin(state.elapsed * 5);
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(screen.x, screen.y - pulse - 6);
    context.lineTo(screen.x + pulse, screen.y);
    context.lineTo(screen.x, screen.y + pulse + 6);
    context.lineTo(screen.x - pulse, screen.y);
    context.closePath();
    context.stroke();
    if (waypoint.planet) text(`→ ${waypoint.planet.name}`, screen.x, screen.y - pulse - 14, 12, PALETTE.accent, 'center');
  }

  function drawHud(state) {
    context.fillStyle = PALETTE.panel;
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(12, 12, 470, 64, 10);
    context.fill();
    context.stroke();

    // Fuel bar.
    text('FUEL', 26, 34, 13, PALETTE.muted);
    const fuelX = 78;
    const fuelWidth = 150;
    context.fillStyle = '#12233a';
    context.fillRect(fuelX, 22, fuelWidth, 14);
    const fuelFraction = state.ship.fuel / SHIP.fuelMax;
    context.fillStyle = fuelFraction < 0.2 ? PALETTE.danger : PALETTE.fuel;
    context.fillRect(fuelX, 22, fuelWidth * fuelFraction, 14);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(fuelX, 22, fuelWidth, 14);
    text(`${Math.floor(state.ship.fuel)}`, fuelX + fuelWidth + 10, 34, 14, PALETTE.text);

    text('ORE', 26, 62, 13, PALETTE.muted);
    text(`${state.ore}`, 78, 62, 16, PALETTE.ore);
    text('SURVEY', 150, 62, 13, PALETTE.muted);
    text(`${state.score}`, 222, 62, 16, PALETTE.accent);
    text('TIME', 310, 62, 13, PALETTE.muted);
    const timeText = formatClock(state.timeLeft);
    text(timeText, 362, 62, 16, state.timeLeft < 30 ? PALETTE.danger : PALETTE.text);

    // Objective, top right.
    const objective = `SURVEY ${state.surveyed}/6 WORLDS`;
    const objectiveWidth = 210;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(VIEW.width - objectiveWidth - 12, 12, objectiveWidth, 40, 10);
    context.fill();
    context.stroke();
    text(objective, VIEW.width - 12 - objectiveWidth / 2, 38, 14, PALETTE.text, 'center');
  }

  function drawLog(state) {
    const panelX = VIEW.width - 316;
    const panelY = 64;
    const panelWidth = 304;
    const panelHeight = 24 + LOG_LINES * 20 + 12;
    context.fillStyle = PALETTE.panel;
    context.strokeStyle = PALETTE.panelEdge;
    context.beginPath();
    context.roundRect(panelX, panelY, panelWidth, panelHeight, 10);
    context.fill();
    context.stroke();
    text('EXPEDITION LOG', panelX + 12, panelY + 20, 12, PALETTE.muted);
    const entries = state.log.slice(-LOG_LINES);
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      const y = panelY + 44 + index * 20;
      text(entry.time, panelX + 12, y, 12, PALETTE.muted);
      const line = entry.text.length > 34 ? `${entry.text.slice(0, 33)}…` : entry.text;
      text(line, panelX + 66, y, 12, entry.text.startsWith('DISCOVERY') ? PALETTE.accent : PALETTE.log);
    }
  }

  function drawMinimap(state) {
    MAP.y = VIEW.height - MAP.height - 16;
    context.fillStyle = PALETTE.panel;
    context.strokeStyle = PALETTE.panelEdge;
    context.beginPath();
    context.roundRect(MAP.x, MAP.y, MAP.width, MAP.height, 10);
    context.fill();
    context.stroke();
    const scaleX = MAP.width / WORLD.width;
    const scaleY = MAP.height / WORLD.height;
    const mapX = (x) => MAP.x + x * scaleX;
    const mapY = (y) => MAP.y + y * scaleY;
    context.fillStyle = '#ffd67e';
    context.beginPath();
    context.arc(mapX(STAR.x), mapY(STAR.y), 5, 0, Math.PI * 2);
    context.fill();
    for (const planet of state.planets) {
      context.fillStyle = planet.scanned ? planet.color : '#5a6f9e';
      context.beginPath();
      context.arc(mapX(planet.x), mapY(planet.y), planet.scanned ? 4 : 3, 0, Math.PI * 2);
      context.fill();
      if (!planet.scanned) {
        context.strokeStyle = '#8fa8d8';
        context.beginPath();
        context.arc(mapX(planet.x), mapY(planet.y), 5.5, 0, Math.PI * 2);
        context.stroke();
      }
    }
    if (state.richRevealed) {
      context.fillStyle = '#ffd27e';
      for (const rock of state.richField) {
        if (rock.collected) continue;
        context.fillRect(mapX(rock.x) - 1, mapY(rock.y) - 1, 2, 2);
      }
    }
    context.fillStyle = '#c9d6f2';
    context.fillRect(mapX(STATION.x) - 3, mapY(STATION.y) - 3, 6, 6);
    // The camera's window.
    context.strokeStyle = 'rgba(232,238,252,0.35)';
    context.strokeRect(mapX(camera.x), mapY(camera.y), VIEW.width * scaleX, VIEW.height * scaleY);
    // The ship.
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(mapX(state.ship.x), mapY(state.ship.y), 3.5, 0, Math.PI * 2);
    context.fill();
    text('AUREL REACH', MAP.x + 4, MAP.y + MAP.height - 8, 11, PALETTE.muted);
  }

  function drawPrompt(state) {
    let prompt = '';
    if (state.scan.active && state.scan.planet) {
      prompt = `Scanning ${state.scan.planet.name}… hold position`;
    } else if (state.harvesting) {
      const planet = state.harvesting;
      prompt = planet.fuelIce > 0 && planet.fuelLeft > 0
        ? `Melting ice on ${planet.name} — fuel +`
        : `Mining ore on ${planet.name} — hold E`;
    } else {
      let nearest = null;
      let nearestDistance = Infinity;
      for (const planet of state.planets) {
        const dx = planet.x - state.ship.x;
        const dy = planet.y - state.ship.y;
        const d = Math.sqrt(dx * dx + dy * dy) - planet.size;
        if (d < nearestDistance) {
          nearestDistance = d;
          nearest = planet;
        }
      }
      if (state.docked) prompt = 'Docked at Kestrel Station — refuelling…';
      else if (nearest && nearestDistance < SHIP.scanRange && !nearest.scanned) prompt = `SPACE — scan ${nearest.name}`;
      else if (nearest && nearestDistance < SHIP.harvestRange && nearest.oreLeft > 0) prompt = 'Hold E — harvest ore';
      else if (nearest && nearestDistance < SHIP.harvestRange && nearest.fuelLeft > 0) prompt = 'Hold E — melt ice for fuel';
      else if (state.ship.fuel < 20) prompt = 'Fuel low — click Kestrel Station on the map to fly home';
      else if (nearest) prompt = `Fly to ${nearest.name} — click it to set a course`;
    }
    if (prompt === '') return;
    context.font = `14px ${FONT}`;
    const width = context.measureText(prompt).width + 28;
    const x = (VIEW.width - width) / 2;
    const y = VIEW.height - 44;
    context.fillStyle = PALETTE.panel;
    context.strokeStyle = PALETTE.panelEdge;
    context.beginPath();
    context.roundRect(x, y, width, 30, 15);
    context.fill();
    context.stroke();
    text(prompt, VIEW.width / 2, y + 20, 14, PALETTE.text, 'center');
  }

  function drawPanel(title, lines, prompt, accent) {
    context.fillStyle = 'rgba(3, 5, 12, 0.55)';
    context.fillRect(0, 0, VIEW.width, VIEW.height);
    const width = 620;
    const height = 120 + lines.length * 32 + 64;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    context.fillStyle = 'rgba(8, 14, 32, 0.92)';
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(x, y, width, height, 14);
    context.fill();
    context.stroke();
    text(title, VIEW.width / 2, y + 62, 44, accent ?? PALETTE.text, 'center');
    let lineY = y + 108;
    for (const line of lines) {
      text(line, VIEW.width / 2, lineY, 17, PALETTE.text, 'center');
      lineY += 32;
    }
    if (prompt) text(prompt, VIEW.width / 2, y + height - 26, 15, PALETTE.muted, 'center');
  }

  function drawTitle(state, best) {
    drawPanel('STARLIGHT SURVEY', [
      'A deep-field expedition in the Aurel Reach.',
      'Fly the survey ship Kestrel. Scan six worlds,',
      'harvest ore, find what the ancients left behind —',
      'and be home before the mission clock runs out.',
      '',
      'WASD / arrows — thrust    SPACE — scan    E — harvest',
      'Click a planet — set a course    P — pause',
    ], best > 0 ? `Best survey score: ${best}   ·   Press SPACE or click to launch` : 'Press SPACE or click to launch', PALETTE.accent);
  }

  function drawOver(state, best) {
    const lines = [
      `Worlds surveyed: ${state.surveyed} / 6`,
      `Discoveries: ${state.discoveries}    ·    Asteroids scooped: ${state.asteroidsCollected}`,
      `Ore hauled: ${state.ore}    ·    Fuel refuelled: ${Math.floor(state.fuelRefuelled)}`,
      '',
      `FINAL SURVEY SCORE: ${state.score}`,
      `Rank: ${rankFor(state.score)}`,
    ];
    drawPanel('EXPEDITION REPORT', lines, state.score >= best && state.score > 0 ? 'A new best survey!   ·   Press ENTER to fly again' : 'Press ENTER to fly again', PALETTE.amber);
  }

  function drawPaused() {
    drawPanel('PAUSED', ['The Reach waits. The clock does not — it is stopped too.'], 'Press P to resume', PALETTE.text);
  }

  function draw(screen, state, best) {
    resize();
    const ship = state.ship;
    camera.x = clamp(ship.x - VIEW.width / 2, 0, WORLD.width - VIEW.width);
    camera.y = clamp(ship.y - VIEW.height / 2, 0, WORLD.height - VIEW.height);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.setTransform(camera.scale, 0, 0, camera.scale, camera.offsetX, camera.offsetY);
    drawBackground(state);
    drawOrbitRings(state);
    drawStar();
    drawStation(state);
    for (const planet of state.planets) drawPlanet(planet);
    for (const rock of state.asteroids) drawRock(rock, state);
    if (state.richRevealed) {
      for (const rock of state.richField) drawRock(rock, state);
    }
    drawWaypoint(state);
    drawShip(state);
    drawParticles(state);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      drawHud(state);
      drawLog(state);
      drawMinimap(state);
      drawPrompt(state);
    }
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_OVER) drawOver(state, best);
    else if (screen === SCREEN_PAUSED) drawPaused();
  }

  return {
    draw,
    /** Convert a client (mouse) point to world coordinates. */
    worldFromScreen(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      const viewX = (((clientX - rect.left) * ratio) - camera.offsetX) / camera.scale;
      const viewY = (((clientY - rect.top) * ratio) - camera.offsetY) / camera.scale;
      return { x: camera.x + viewX, y: camera.y + viewY };
    },
  };
}
