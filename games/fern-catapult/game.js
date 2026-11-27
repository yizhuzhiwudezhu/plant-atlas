/* The game uses a deliberately enlarged capsule and slow-motion launch.
   Ring links retain their length. Flight, damage and landscape are game models. */
export const WORLD_WIDTH = 1440;
export const WORLD_HEIGHT = 800;
const GRAVITY = 430;
const MAX_WIND = 20;
const PHYSICS_DT = 1 / 120;
const BLAST_RADIUS = 108;
const MAX_CAMERA_SHAKE = 6;
export const CHARGE_TIME = 1.8;
const RECOIL_TIME = 0.14;
const MIN_RELEASE_POWER = 5;
const TURN_TIME = 40;
const FLIGHT_EDGE_MARGIN = 80;
const DEFAULT_WORLD_BOUNDS = { left: 0, top: 0, right: WORLD_WIDTH, bottom: WORLD_HEIGHT };
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const ease = (n) => { n = clamp(n, 0, 1); return n * n * (3 - 2 * n); };
const palette = ['#f5dd65', '#ff8079'];
const finite = (n, fallback) => Number.isFinite(Number(n)) ? Number(n) : fallback;

export function terrainY(x) {
  return 704 - 78 * Math.exp(-(((x - 235) / 245) ** 2))
    - 78 * Math.exp(-(((x - 1205) / 245) ** 2))
    - 192 * Math.exp(-(((x - 720) / 158) ** 2));
}

export function createUnits() {
  return Array.from({ length: 10 }, (_, i) => {
    const team = i < 5 ? 0 : 1;
    const slot = i % 5;
    const x = team === 0 ? 120 + slot * 79 : 1320 - slot * 79;
    return { id: `${team}-${slot}`, team, slot, x, y: terrainY(x) - 10, hp: 100, alive: true };
  });
}

export function shotOrigin(unit) {
  // The rendered capsule is centred at (0, -27), at scale 0.9.
  return { x: unit.x, y: unit.y - 27 * 0.9 };
}

function canvasViewport(rect) {
  const scale = Math.min(rect.width / WORLD_WIDTH, rect.height / WORLD_HEIGHT);
  return { scale, left: rect.left + (rect.width - WORLD_WIDTH * scale) / 2,
    top: rect.top + (rect.height - WORLD_HEIGHT * scale) / 2 };
}

/** Visible world coordinates; the launch layout stays centred inside this viewport. */
export function getWorldBounds(rect) {
  const viewport = canvasViewport(rect);
  if (!(viewport.scale > 0)) return { ...DEFAULT_WORLD_BOUNDS };
  return { left: (rect.left - viewport.left) / viewport.scale,
    right: (rect.left + rect.width - viewport.left) / viewport.scale,
    top: (rect.top - viewport.top) / viewport.scale,
    bottom: (rect.top + rect.height - viewport.top) / viewport.scale };
}

/** CSS-pixel geometry shared by the drawn dial and pointer hit testing. */
export function getAimRingGeometry(unit, rect, angle = 48) {
  const viewport = canvasViewport(rect);
  if (!(viewport.scale > 0)) return null;
  const origin = shotOrigin(unit);
  const side = unit.team === 1 ? -1 : 1;
  const radius = clamp(110 * viewport.scale, 58, 82);
  const center = { x: viewport.left + origin.x * viewport.scale, y: viewport.top + origin.y * viewport.scale };
  const radians = clamp(angle, 10, 85) * Math.PI / 180;
  return { center, radius, side, scale: viewport.scale, worldRadius: radius / viewport.scale,
    handle: { x: center.x + side * radius * Math.cos(radians), y: center.y - radius * Math.sin(radians) } };
}

function shotVelocity(angle, power, team, bounds) {
  const strength = clamp(finite(power, 60), 0, 100);
  const baseSpeed = 260 + strength * 7.2;
  // A full 45° shot can reach the opposite panorama edge even against the wind.
  // Extra speed comes in at the top of the charge, preserving short-range aim.
  const farEdge = Math.max(bounds.right, WORLD_WIDTH - bounds.left);
  const fullSpeed = Math.sqrt(farEdge * GRAVITY / (1 - MAX_WIND / GRAVITY));
  const speed = baseSpeed + Math.max(0, fullSpeed - 980) * ease((strength - 65) / 35);
  const radians = clamp(finite(angle, 48), 10, 85) * Math.PI / 180;
  return { vx: Math.cos(radians) * speed * (team === 1 ? -1 : 1), vy: -Math.sin(radians) * speed };
}

export function trajectoryPoint({ origin, angle, power, team, wind = 0, bounds = DEFAULT_WORLD_BOUNDS }, seconds) {
  const velocity = shotVelocity(angle, power, team, bounds);
  return { x: origin.x + velocity.vx * seconds + wind * seconds * seconds / 2,
    y: origin.y + velocity.vy * seconds + GRAVITY * seconds * seconds / 2 };
}

function containsCapsule(x, y, unit) {
  const center = shotOrigin(unit);
  return ((x - center.x) / 28) ** 2 + ((y - center.y) / 35) ** 2 <= 1;
}

function collisionAt(x, y, units, shooterId, clearedShooter, bounds) {
  if (x < bounds.left - FLIGHT_EDGE_MARGIN || x > bounds.right + FLIGHT_EDGE_MARGIN
    || y > bounds.bottom + FLIGHT_EDGE_MARGIN) return { type: 'bounds', x, y };
  for (const unit of units) {
    if (!unit.alive || (unit.id === shooterId && !clearedShooter)) continue;
    if (containsCapsule(x, y, unit)) {
      return { type: 'unit', x, y, unitId: unit.id };
    }
  }
  if (y >= terrainY(x)) return { type: 'terrain', x, y: terrainY(x) };
  return null;
}

function advanceProjectile(projectile, dt, wind, units, shooterId, bounds) {
  const oldX = projectile.x;
  const oldY = projectile.y;
  projectile.x += projectile.vx * dt + 0.5 * wind * dt * dt;
  projectile.y += projectile.vy * dt + 0.5 * GRAVITY * dt * dt;
  projectile.vx += wind * dt;
  projectile.vy += GRAVITY * dt;
  projectile.elapsed += dt;
  // Segment subdivision prevents a fast spore jumping through a narrow target.
  const checks = Math.max(1, Math.ceil(Math.hypot(projectile.x - oldX, projectile.y - oldY) / 5));
  const shooter = units.find(unit => unit.id === shooterId);
  for (let i = 1; i <= checks; i++) {
    const x = oldX + (projectile.x - oldX) * i / checks;
    const y = oldY + (projectile.y - oldY) * i / checks;
    if (!projectile.clearedShooter && (!shooter || !containsCapsule(x, y, shooter))) projectile.clearedShooter = true;
    const hit = collisionAt(x, y, units, shooterId, projectile.clearedShooter, bounds);
    if (hit) return hit;
  }
  return null;
}

/** Uses exactly the same fixed-step collision routine as the live game. */
export function simulateShot({ origin, x, y, angle = 48, power = 60, team = 0, wind = 0,
  units = [], shooterId = null, trace = true, maxTime, bounds = DEFAULT_WORLD_BOUNDS } = {}) {
  const start = origin || { x: finite(x, 120), y: finite(y, 600) };
  const p = { ...start, ...shotVelocity(angle, power, team, bounds), elapsed: 0, clearedShooter: false };
  const drop = Math.max(0, bounds.bottom + FLIGHT_EDGE_MARGIN - p.y);
  const timeToBottom = (-p.vy + Math.sqrt(p.vy * p.vy + 2 * GRAVITY * drop)) / GRAVITY;
  const duration = maxTime == null ? timeToBottom + PHYSICS_DT : clamp(finite(maxTime, 9), 0.1, 12);
  const path = trace ? [{ x: p.x, y: p.y, t: 0 }] : [];
  let hit = null;
  for (let step = 0; step < Math.ceil(duration / PHYSICS_DT); step++) {
    hit = advanceProjectile(p, PHYSICS_DT, finite(wind, 0), units, shooterId, bounds);
    if (trace && (step % 4 === 0 || hit)) path.push({ x: hit?.x ?? p.x, y: hit?.y ?? p.y, t: p.elapsed });
    if (hit) break;
  }
  return { ...(hit || { type: 'bounds', x: p.x, y: p.y }), time: p.elapsed, path };
}

export function damageAt(hit, unit) {
  if (!unit.alive || hit.type === 'bounds') return 0;
  if (hit.unitId === unit.id) return 100;
  const distance = Math.hypot(hit.x - unit.x, hit.y - (unit.y - 20));
  if (distance >= BLAST_RADIUS) return 0;
  return Math.round(88 * (1 - distance / BLAST_RADIUS) ** 0.65);
}

/** Searches collision-aware shots, including the hill and friendly capsules. */
export function findBestShot(units, team, wind = 0, selectedId = null,
  { difficulty = 'hard', seed = 12345, bounds = DEFAULT_WORLD_BOUNDS } = {}) {
  const settings = {
    easy: { angleStep: 15, powerStep: 10, windScale: 0, angleError: 7, powerError: 10, refine: false },
    normal: { angleStep: 10, powerStep: 5, windScale: 0.6, angleError: 3.5, powerError: 5, refine: false },
    hard: { angleStep: 10, powerStep: 5, windScale: 1, angleError: 0, powerError: 0, refine: true }
  };
  const config = settings[difficulty] || settings.normal;
  let randomState = finite(seed, 12345) >>> 0;
  const random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 4294967296;
  };
  let best = { score: -Infinity, angle: 58, power: 80, unitId: null };
  let shooters = units.filter(u => u.alive && u.team === team && (!selectedId || u.id === selectedId));
  if (difficulty === 'easy' && shooters.length) shooters = [shooters[Math.floor(random() * shooters.length)]];
  const evaluate = (unit, angle, power) => {
    const hit = simulateShot({ origin: shotOrigin(unit), angle, power, team, wind: wind * config.windScale,
      units, shooterId: unit.id, trace: false, bounds });
    let score = 0;
    let closest = 2000;
    for (const target of units) {
      if (!target.alive) continue;
      const damage = Math.min(target.hp, damageAt(hit, target));
      const value = damage + (damage >= target.hp ? 45 : 0);
      score += target.team === team ? -1.65 * value : value;
      if (target.team !== team) closest = Math.min(closest, Math.hypot(hit.x - target.x, hit.y - target.y));
    }
    score -= closest * 0.017;
    if (score > best.score) best = { score, angle, power, unitId: unit.id };
  };
  // A few hundred paths per unit are cheap enough to keep turn preparation responsive.
  for (const unit of shooters) {
    for (let angle = 30; angle <= 80; angle += config.angleStep) {
      for (let power = 30; power <= 100; power += config.powerStep) evaluate(unit, angle, power);
    }
  }
  if (best.unitId && config.refine) {
    const unit = shooters.find(u => u.id === best.unitId);
    const angle = best.angle;
    const power = best.power;
    for (let a = Math.max(10, angle - 8); a <= Math.min(85, angle + 8); a += 2) {
      for (let p = Math.max(0, power - 4); p <= Math.min(100, power + 4); p += 1) evaluate(unit, a, p);
    }
  }
  return { ...best,
    angle: clamp(best.angle + (random() * 2 - 1) * config.angleError, 10, 85),
    power: clamp(best.power + (random() * 2 - 1) * config.powerError, MIN_RELEASE_POWER, 100) };
}

function capsulePoints(loading) {
  const points = [{ x: 0, y: 0 }];
  for (let i = 0; i < 18; i++) {
    const closedAngle = (187.5 + i * 15) * Math.PI / 180;
    const loadedAngle = (225 - i * 4.3) * Math.PI / 180;
    const angle = closedAngle + (loadedAngle - closedAngle) * loading;
    const last = points[points.length - 1];
    points.push({ x: last.x + 7.2 * Math.cos(angle), y: last.y + 7.2 * Math.sin(angle) });
  }
  return points;
}

const closedRing = capsulePoints(0);
const lipLeft = closedRing[6];
const lipRight = closedRing[18];
const packedSpores = [];
for (let row = 0; row < 6; row++) {
  for (let column = -3; column <= 3; column++) {
    const x = column * 7.5 + (row % 2) * 3.1 + Math.sin(row * 3 + column) * 0.8;
    const y = -47.3 + row * 7.8 + Math.cos(row + column * 5) * 1.1;
    if ((x / 22) ** 2 + ((y + 27.5) / 24) ** 2 < 1) packedSpores.push({ x, y });
  }
}

// Coordinates on each flap are carried by two actual annulus joints.
// Along the chord we match both anchors exactly; perpendicular distances stay fixed.
function wallFrame(ring, first, last) {
  const origin = closedRing[first], restEnd = closedRing[last];
  const anchor = ring[first], movedEnd = ring[last];
  const dx = restEnd.x - origin.x, dy = restEnd.y - origin.y;
  const restLength = Math.hypot(dx, dy);
  const ux = dx / restLength, uy = dy / restLength;
  const ex = (movedEnd.x - anchor.x) / restLength, ey = (movedEnd.y - anchor.y) / restLength;
  const lengthRatio = Math.hypot(ex, ey);
  const nx = -ey / lengthRatio, ny = ex / lengthRatio;
  const a = ex * ux - nx * uy, b = ey * ux - ny * uy;
  const c = ex * uy + nx * ux, d = ey * uy + ny * ux;
  const tx = anchor.x - a * origin.x - c * origin.y;
  const ty = anchor.y - b * origin.x - d * origin.y;
  return {
    matrix: [a, b, c, d, tx, ty],
    point: (x, y) => ({ x: a * x + c * y + tx, y: b * x + d * y + ty })
  };
}

function drawWall(ctx, ring, apical, opening, team, dead) {
  const frame = apical ? wallFrame(ring, 11, 18) : wallFrame(ring, 0, 6);
  const projected = p => frame.point(p.x, p.y);
  const vertex = p => ctx.lineTo(p.x, p.y);
  const curve = (a, b, end) => ctx.bezierCurveTo(a.x, a.y, b.x, b.y, end.x, end.y);
  const lip = [lipLeft, { x: -19, y: -27.3 }, { x: -12, y: -28.9 },
    { x: -7, y: -27.2 }, { x: 3, y: -27.9 }, { x: 10, y: -27.1 },
    { x: 18, y: -28.2 }, lipRight].map(projected);
  ctx.save();
  ctx.beginPath();
  if (apical) {
    ctx.moveTo(lip[0].x, lip[0].y);
    // The free wall lifts with the distal cells; its attached edge follows each joint.
    for (let i = 7; i <= 18; i++) vertex(i < 11 ? projected(closedRing[i]) : ring[i]);
    for (let i = lip.length - 2; i >= 0; i--) vertex(lip[i]);
  } else {
    ctx.moveTo(ring[0].x, ring[0].y);
    for (let i = 1; i <= 6; i++) vertex(ring[i]);
    for (let i = 1; i < lip.length; i++) vertex(lip[i]);
    curve(frame.point(28, -12), frame.point(16, 0), ring[0]);
  }
  ctx.closePath();
  // Clip veins and spores to their own moving wall so the cleft stays clear.
  ctx.clip();
  ctx.transform(...frame.matrix);
  const skin = ctx.createRadialGradient(4, -30, 3, -1, -26, 34);
  skin.addColorStop(0, team === 0 ? '#bc9658' : '#be7c67');
  skin.addColorStop(1, team === 0 ? '#72603b' : '#775044');
  ctx.fillStyle = skin; ctx.fillRect(-95, -105, 180, 165);
  ctx.strokeStyle = 'rgba(248,225,169,.31)'; ctx.lineWidth = 0.8;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(i * 7, -55);
    ctx.quadraticCurveTo(i * 14 - 2, -29, i * 7, 1); ctx.stroke();
  }
  if (!dead) {
    for (const [i, spore] of packedSpores.entries()) {
      if ((spore.y < lipLeft.y) !== apical) continue;
      ctx.fillStyle = ['#966a67', '#ad8176', '#79575e'][i % 3];
      ctx.beginPath(); ctx.arc(spore.x, spore.y, 3.6, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = 'rgba(255,223,183,.52)';
      ctx.beginPath(); ctx.arc(spore.x - 1, spore.y - 1.2, 0.95, 0, 2 * Math.PI); ctx.fill();
    }
  }
  ctx.restore();
  ctx.save();
  ctx.lineWidth = 0.95;
  ctx.strokeStyle = 'rgba(244,207,136,' + (0.08 + opening * 0.8) + ')';
  ctx.beginPath(); ctx.moveTo(lip[0].x, lip[0].y);
  for (const point of lip.slice(1)) vertex(point);
  ctx.stroke(); ctx.restore();
}

/** Anchor is the capsule base. Closed height incl. stalk is approximately 78 px. */
export function drawCapsule(ctx, x, y, scale = 1, { loading = 0, team = 0, dead = false, selected = false } = {}) {
  const load = ease(clamp(loading, 0, 1));
  const points = capsulePoints(load);

  ctx.save(); ctx.translate(x, y); ctx.scale(team === 1 ? -scale : scale, scale);
  if (dead) ctx.globalAlpha = 0.3;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#7f9860'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(3, 10, 7, 20); ctx.stroke();
  // A strip of thin wall remains attached between the two thicker pieces.
  // Its inner edge follows the local normal as the band straightens and reverses.
  ctx.beginPath(); ctx.moveTo(points[5].x, points[5].y);
  for (let i = 6; i <= 12; i++) {
    const before = points[i - 1], after = points[i + 1];
    const dx = after.x - before.x, dy = after.y - before.y;
    const depth = (2.8 + (i % 3) * 1.65) / Math.hypot(dx, dy);
    ctx.lineTo(points[i].x - dy * depth, points[i].y + dx * depth);
  }
  for (let i = 12; i >= 5; i--) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath(); ctx.fillStyle = 'rgba(222,174,100,.45)'; ctx.fill();
  drawWall(ctx, points, false, load, team, dead);
  drawWall(ctx, points, true, load, team, dead);
  for (let i = 0; i < 18; i++) {
    const a = points[i], b = points[i + 1];
    ctx.save(); ctx.translate((a.x + b.x) / 2, (a.y + b.y) / 2); ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    const cell = ctx.createLinearGradient(0, -4.6, 0, 4.6);
    cell.addColorStop(0, team === 0 ? '#f4dc84' : '#ffb1aa'); cell.addColorStop(0.46, '#b9cec0'); cell.addColorStop(1, '#887445');
    ctx.fillStyle = cell; ctx.strokeStyle = team === 0 ? '#baa044' : '#b67468'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(-3.4, -4.1, 6.8, 8.2, 1.4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(223,244,225,.52)'; ctx.fillRect(-1.8, -2.6, 1.6, 4.2);
    ctx.restore();
  }
  if (selected && !dead) {
    ctx.strokeStyle = 'rgba(245,221,101,.9)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(4, 20, 24, 6, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

function drawFern(ctx, x, y, height, lean, color, density = 12) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(lean);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(20, -height * 0.53, 0, -height); ctx.stroke();
  for (let i = 1; i <= density; i++) {
    const t = i / (density + 1); const stemX = Math.sin(t * Math.PI) * 9;
    const sy = -height * t;
    const length = height * 0.25 * Math.sin(Math.PI * (t * 0.87 + 0.08));
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(stemX, sy);
      ctx.quadraticCurveTo(stemX + side * length * 0.7, sy - 7, stemX + side * length, sy - 29 * (height / 240));
      ctx.quadraticCurveTo(stemX + side * length * 0.74, sy + 7, stemX, sy); ctx.fill();
      for (let j = 1; j < 6; j++) {
        const q = j / 6; const px = stemX + side * length * q; const py = sy - 17 * q * (height / 240);
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + side * length * 0.16, py - 11 * (1 - q));
        ctx.lineTo(px + side * length * 0.05, py + 3); ctx.fill();
      }
    }
  }
  ctx.restore();
}

export function createGame({ canvas, onState = () => {}, onEvent = () => {}, seed = 12345,
  now: timeSource = () => performance.now() }) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable.');
  let state = null;
  let teamAim = [{ angle: 48, power: 53 }, { angle: 48, power: 53 }];
  let selectedDifficulty = 'normal';
  let chargeLimit = 100;
  let chargeRestorePower = 53;
  let lastChargeEmission = 0;
  let releasedLoading = 0;
  let chargeStartedAt = 0;
  let recoilStartedAt = 0;
  let running = false;
  let paused = false;
  let destroyed = false;
  let frameId = 0;
  let previousTime = null;
  let clock = 0;
  let phaseClock = 0;
  let aimRemaining = TURN_TIME;
  let lastSecond = TURN_TIME;
  let aiPrepared = false;
  let projectile = null;
  let shotTrail = [];
  let particles = [];
  let blast = null;
  let cameraShake = 0;
  let accumulator = 0;
  let backgroundCache = null;
  let backgroundReady = false;
  let backgroundImage = null;
  let flightBounds = { ...DEFAULT_WORLD_BOUNDS };
  const teamNames = ['金蕨队', '赤蕨队'];
  const documentObject = canvas.ownerDocument || globalThis.document;
  const windowObject = documentObject?.defaultView || globalThis;
  const requestFrame = windowObject.requestAnimationFrame.bind(windowObject);
  const cancelFrame = windowObject.cancelAnimationFrame.bind(windowObject);

  if (typeof Image !== 'undefined') {
    backgroundImage = new Image();
    backgroundImage.onload = () => { if (!destroyed) { backgroundReady = true; backgroundCache = null; } };
    backgroundImage.src = new URL('./assets/forest-panorama.webp', import.meta.url).href;
  }

  function getState() {
    if (!state) return null;
    return { ...state, paused, secondsRemaining: isHumanTurn() ? null : Math.ceil(aimRemaining), units: state.units.map(u => ({ ...u })) };
  }
  function emitState() { onState(getState()); }
  function event(type, detail = {}) { onEvent({ ...detail, type }); }
  function selectedUnit() { return state?.units.find(u => u.id === state.selectedId); }
  function isHumanTurn() { return state && (state.mode === 'local' || state.team === 0); }
  function canAim() { return running && !paused && state?.phase === 'aiming' && isHumanTurn(); }

  function selectableUnitAtPoint(clientX, clientY, rect, pointerType = 'mouse', coreOnly = false) {
    const viewport = canvasViewport(rect);
    if (!(viewport.scale > 0)) return null;
    const padding = pointerType === 'touch' ? 8 : 3;
    const radiusX = coreOnly ? 28 * viewport.scale : Math.max(pointerType === 'touch' ? 18 : 14, 28 * viewport.scale + padding);
    const radiusY = coreOnly ? 35 * viewport.scale : Math.max(pointerType === 'touch' ? 22 : 18, 35 * viewport.scale + padding);
    let nearest = null;
    let nearestDistance = Infinity;
    for (const unit of state.units) {
      if (!unit.alive || unit.team !== state.team) continue;
      const origin = shotOrigin(unit);
      const dx = clientX - (viewport.left + origin.x * viewport.scale);
      const dy = clientY - (viewport.top + origin.y * viewport.scale);
      const distance = (dx / radiusX) ** 2 + (dy / radiusY) ** 2;
      if (distance <= 1 && distance < nearestDistance) { nearest = unit; nearestDistance = distance; }
    }
    return nearest;
  }

  function unitAtClientPoint(clientX, clientY, { pointerType = 'mouse' } = {}) {
    if (!canAim() || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
    const rect = canvas.getBoundingClientRect();
    if (clientX < rect.left || clientY < rect.top || clientX > rect.left + rect.width || clientY > rect.top + rect.height) return null;
    const unit = selectableUnitAtPoint(clientX, clientY, rect, pointerType);
    return unit ? { ...unit } : null;
  }

  function aimInDirection(clientX, clientY) {
    if (!canAim() || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return false;
    const ring = getAimRingGeometry(selectedUnit(), canvas.getBoundingClientRect(), state.angle);
    if (!ring) return false;
    const dx = (clientX - ring.center.x) * ring.side;
    const dy = ring.center.y - clientY;
    const distance = Math.hypot(dx, dy);
    if (distance < 8) return false;
    let angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle < 10 || angle > 85) {
      // Dot products choose the nearest launch direction across atan2's ±180° seam.
      const lowerScore = (dx * Math.cos(10 * Math.PI / 180) + dy * Math.sin(10 * Math.PI / 180)) / distance;
      const upperScore = (dx * Math.cos(85 * Math.PI / 180) + dy * Math.sin(85 * Math.PI / 180)) / distance;
      const tied = Math.abs(lowerScore - upperScore) < 1e-12;
      angle = tied ? (state.angle > 47.5 ? 85 : 10) : lowerScore > upperScore ? 10 : 85;
    }
    if (Math.abs(state.angle - angle) > 0.01) { state.angle = angle; emitState(); }
    return true;
  }

  function aimAtClientPoint(clientX, clientY, { pointerType = 'mouse' } = {}) {
    if (!canAim() || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return false;
    const rect = canvas.getBoundingClientRect();
    if (clientX < rect.left || clientY < rect.top || clientX > rect.left + rect.width || clientY > rect.top + rect.height) return false;
    const ring = getAimRingGeometry(selectedUnit(), rect, state.angle);
    if (!ring) return false;
    const dx = (clientX - ring.center.x) * ring.side;
    const dy = ring.center.y - clientY;
    const angle = clamp(Math.atan2(dy, dx) * 180 / Math.PI, 10, 85);
    const radians = angle * Math.PI / 180;
    const nearestX = ring.center.x + ring.side * ring.radius * Math.cos(radians);
    const nearestY = ring.center.y - ring.radius * Math.sin(radians);
    const tolerance = pointerType === 'touch' ? 18 : 12;
    const distanceToArc = Math.hypot(clientX - nearestX, clientY - nearestY);
    if (distanceToArc > tolerance) return false;
    const coreUnit = selectableUnitAtPoint(clientX, clientY, rect, pointerType, true);
    if (coreUnit) {
      const center = getAimRingGeometry(coreUnit, rect).center;
      if (Math.hypot(clientX - center.x, clientY - center.y) <= 1) return false;
    }
    const onHandle = Math.hypot(clientX - ring.handle.x, clientY - ring.handle.y) <= 8;
    if (distanceToArc > 4 && !onHandle && selectableUnitAtPoint(clientX, clientY, rect, pointerType)) return false;
    if (Math.abs(state.angle - angle) > 0.01) { state.angle = angle; emitState(); }
    return true;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) flightBounds = getWorldBounds(rect);
    const ratio = Math.min(2, windowObject.devicePixelRatio || 1);
    const width = Math.max(1, Math.round((rect.width || 960) * ratio));
    const height = Math.max(1, Math.round((rect.height || 540) * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width; canvas.height = height; backgroundCache = null;
    }
    draw();
  }

  function setDifficulty(difficulty) {
    if (!['easy', 'normal', 'hard'].includes(difficulty)) return false;
    if (state && !['aiming', 'over'].includes(state.phase)) return false;
    selectedDifficulty = difficulty;
    if (state) { state.difficulty = difficulty; aiPrepared = false; emitState(); }
    return true;
  }

  function start(mode = 'ai', difficulty = selectedDifficulty) {
    if (destroyed) return null;
    selectedDifficulty = ['easy', 'normal', 'hard'].includes(difficulty) ? difficulty : 'normal';
    teamAim = [{ angle: 48, power: 53 }, { angle: 48, power: 53 }];
    state = { phase: 'aiming', team: 0, round: 1, ...teamAim[0], wind: 0,
      units: createUnits(), selectedId: '0-2', winner: null, mode: ['local', 'pvp', 'two-player'].includes(mode) ? 'local' : 'ai',
      difficulty: selectedDifficulty, chargeProgress: 0, status: '选择孢子囊，调整仰角，按住蓄力后松开发射' };
    running = true; paused = false; phaseClock = 0; clock = 0; previousTime = null;
    aimRemaining = TURN_TIME; lastSecond = TURN_TIME; aiPrepared = false; projectile = null;
    shotTrail = []; particles = []; blast = null; accumulator = 0; cameraShake = 0;
    emitState(); event('start', { mode: state.mode, difficulty: state.difficulty });
    if (!frameId) frameId = requestFrame(frame);
    draw();
    return getState();
  }

  function setAngle(value) {
    if (!canAim()) return;
    state.angle = clamp(finite(value, state.angle), 10, 85); emitState();
  }
  function setPower(value) {
    if (!canAim()) return;
    state.power = clamp(finite(value, state.power), 0, 100); emitState();
  }
  function selectUnit(index) {
    if (!canAim()) return false;
    const unit = typeof index === 'string' ? state.units.find(u => u.id === index)
      : state.units.filter(u => u.team === state.team)[index];
    if (!unit?.alive || unit.team !== state.team) return false;
    state.selectedId = unit.id; emitState(); return true;
  }

  function startCharging(limit = 100) {
    if (!state || state.phase !== 'aiming' || paused || !running || !selectedUnit()?.alive) return false;
    chargeLimit = clamp(limit, MIN_RELEASE_POWER, 100);
    chargeRestorePower = state.power; lastChargeEmission = 0;
    chargeStartedAt = timeSource();
    state.power = 0; state.chargeProgress = 0;
    state.phase = 'charging'; state.status = '环带失水外弯，弹性势能正在积累'; phaseClock = 0;
    shotTrail = []; blast = null; accumulator = 0; emitState(); event('charge', { team: state.team });
    return true;
  }
  function beginCharge() { return canAim() ? startCharging() : false; }
  function syncChargePower() {
    const elapsed = Math.max(0, (timeSource() - chargeStartedAt) / 1000);
    state.power = Math.min(chargeLimit, elapsed / CHARGE_TIME * 100);
    state.chargeProgress = state.power / 100;
  }
  function finishCharge() {
    if (!running || paused || state?.phase !== 'charging') return false;
    syncChargePower();
    releasedLoading = state.chargeProgress;
    state.power = Math.max(MIN_RELEASE_POWER, state.power);
    state.chargeProgress = state.power / 100;
    recoilStartedAt = timeSource();
    state.phase = 'recoiling'; state.status = '空化触发，环带快速回弹'; phaseClock = 0;
    emitState(); event('release', { team: state.team, power: state.power });
    return true;
  }
  function releaseCharge() { return isHumanTurn() ? finishCharge() : false; }
  function abortCharge() {
    if (state?.phase !== 'charging') return false;
    state.power = chargeRestorePower; state.chargeProgress = 0;
    state.phase = 'aiming'; state.status = '已取消蓄力，可重新调整仰角'; phaseClock = 0;
    emitState(); event('cancel', { team: state.team });
    return true;
  }
  function cancelCharge() { return isHumanTurn() ? abortCharge() : false; }
  // Programmatic fire preserves a selected power; the UI uses hold/release instead.
  function fire() { return canAim() ? startCharging(state.power) : false; }

  function launch() {
    const unit = selectedUnit();
    projectile = { ...shotOrigin(unit), ...shotVelocity(state.angle, state.power, unit.team, flightBounds), elapsed: 0, clearedShooter: false };
    state.phase = 'flying'; phaseClock = 0; accumulator = 0;
    state.status = '空化触发快速回弹 · 孢子正在飞行';
    shotTrail = [];
    event('launch', { team: state.team, power: state.power, angle: state.angle, origin: shotOrigin(unit) }); emitState();
  }

  function spawnParticle(x, y, color, speed, life) {
    const angle = Math.random() * Math.PI * 2;
    particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 30,
      life, maxLife: life, radius: 1.4 + Math.random() * 3.3, color });
  }

  function impact(hit) {
    if (state.phase !== 'flying') return;
    projectile = null; state.phase = 'impact'; phaseClock = 0;
    const damage = [];
    for (const unit of state.units) {
      const amount = Math.min(unit.hp, damageAt(hit, unit));
      if (!amount) continue;
      unit.hp -= amount; unit.alive = unit.hp > 0;
      damage.push({ id: unit.id, amount, killed: !unit.alive });
    }
    if (hit.type !== 'bounds') {
      blast = { x: hit.x, y: hit.y, color: palette[state.team], damage, time: 0 };
      cameraShake = MAX_CAMERA_SHAKE;
      for (let i = 0; i < 48; i++) spawnParticle(hit.x, hit.y, i % 3 ? palette[state.team] : '#dbe7c2', 50 + Math.random() * 220, 0.55 + Math.random() * 0.7);
    }
    state.status = hit.type === 'bounds' ? '孢子越过了战场，准备交接回合' : damage.length ? `孢子散射，命中 ${damage.length} 个孢子囊` : '孢子落在蕨丛中';
    const damageTotal = damage.reduce((total, entry) => total + entry.amount, 0);
    event('impact', { ...hit, collision: hit.type, damage, damageTotal,
      message: damageTotal ? `孢子散射 · 造成 ${damageTotal} 点伤害` : state.status }); emitState();
  }

  function nextTurn() {
    const survivors = [0, 1].map(t => state.units.filter(u => u.team === t && u.alive).length);
    if (!survivors[0] || !survivors[1]) {
      state.phase = 'over'; state.winner = survivors[0] ? 0 : survivors[1] ? 1 : 'draw';
      state.status = state.winner === 'draw' ? '双方孢子囊全部退场' : `${teamNames[state.winner]}获得胜利`;
      emitState(); event('win', { winner: state.winner }); return;
    }
    teamAim[state.team] = { angle: state.angle, power: state.power };
    state.team = 1 - state.team; state.round++;
    state.angle = teamAim[state.team].angle;
    state.power = teamAim[state.team].power;
    state.chargeProgress = 0;
    state.selectedId = state.units.find(u => u.team === state.team && u.alive)?.id;
    state.wind = Math.round(Math.sin(state.round * 2.13 + 0.4) * MAX_WIND);
    state.phase = 'aiming'; state.status = state.mode === 'ai' && state.team === 1 ? '对手正在观察风向与地形' : `${teamNames[state.team]} · 选择下一发落点`;
    phaseClock = 0; aimRemaining = TURN_TIME; lastSecond = TURN_TIME; aiPrepared = false; blast = null; shotTrail = [];
    emitState(); event('turn', { team: state.team, round: state.round });
  }

  function update(dt) {
    clock += dt; phaseClock += dt;
    cameraShake = Math.max(0, cameraShake - dt * 20);
    for (const particle of particles) {
      particle.x += particle.vx * dt; particle.y += particle.vy * dt; particle.vy += 130 * dt; particle.life -= dt;
    }
    particles = particles.filter(p => p.life > 0);
    if (blast) blast.time += dt;
    if (state.phase === 'aiming') {
      if (!isHumanTurn()) {
        aimRemaining = Math.max(0, aimRemaining - dt);
        if (Math.ceil(aimRemaining) !== lastSecond) { lastSecond = Math.ceil(aimRemaining); emitState(); }
      }
      if (!isHumanTurn() && phaseClock > 0.65 && !aiPrepared) {
        const best = findBestShot(state.units, state.team, state.wind, null,
          { difficulty: state.difficulty, seed: seed + state.round * 997, bounds: flightBounds });
        aiPrepared = true;
        if (best.unitId) { state.selectedId = best.unitId; state.angle = best.angle; state.power = best.power; emitState(); }
      }
      if (!isHumanTurn() && aiPrepared && phaseClock > 1.6) startCharging(state.power);
      else if (!isHumanTurn() && aimRemaining <= 0) { event('timeout', { team: state.team }); nextTurn(); }
    } else if (state.phase === 'charging') {
      syncChargePower();
      if (state.power >= chargeLimit) finishCharge();
      else if (timeSource() - lastChargeEmission >= 50) { lastChargeEmission = timeSource(); emitState(); }
    } else if (state.phase === 'recoiling' && timeSource() - recoilStartedAt >= RECOIL_TIME * 1000) launch();
    else if (state.phase === 'flying') {
      accumulator += dt;
      while (accumulator >= PHYSICS_DT && projectile) {
        accumulator -= PHYSICS_DT;
        const hit = advanceProjectile(projectile, PHYSICS_DT, state.wind, state.units, state.selectedId, flightBounds);
        if (hit) { impact(hit); break; }
      }
      if (projectile?.clearedShooter) {
        if (!shotTrail.length) {
          for (let i = 0; i < 13; i++) spawnParticle(projectile.x, projectile.y, palette[state.team], 30 + Math.random() * 75, 0.35);
        }
        shotTrail.push({ x: projectile.x, y: projectile.y });
        if (shotTrail.length > 100) shotTrail.shift();
      }
    } else if (state.phase === 'impact' && phaseClock >= 1.15) nextTurn();
  }

  function drawLandscape(target, left, top, width, height) {
    const right = left + width, bottom = top + height;
    const sky = target.createLinearGradient(0, top, 0, bottom);
    sky.addColorStop(0, '#071f24'); sky.addColorStop(0.5, '#123b3b'); sky.addColorStop(1, '#0a2529');
    target.fillStyle = sky; target.fillRect(left, top, width, height);
    if (backgroundReady) {
      const ratio = Math.max(width / backgroundImage.width, height / backgroundImage.height);
      const imageWidth = backgroundImage.width * ratio, imageHeight = backgroundImage.height * ratio;
      target.globalAlpha = 0.84;
      target.drawImage(backgroundImage, left + (width - imageWidth) / 2,
        top + (height - imageHeight) / 2, imageWidth, imageHeight);
      target.globalAlpha = 1;
      target.fillStyle = 'rgba(4,25,29,.18)'; target.fillRect(left, top, width, height);
    }
    const mist = target.createRadialGradient(810, 180, 15, 720, 300, 650);
    mist.addColorStop(0, 'rgba(146,176,139,.14)'); mist.addColorStop(1, 'rgba(7,27,30,0)');
    target.fillStyle = mist; target.fillRect(left, top, width, height);
    for (let i = Math.floor(left / 96) - 1; i <= Math.ceil(right / 96) + 1; i++) {
      const pose = ((i % 12) + 12) % 12;
      drawFern(target, i * 96 - 24, 710, 170 + (pose % 4) * 66, (pose % 3 - 1) * 0.22, '#143f3c', 12);
    }
    const ground = target.createLinearGradient(0, 500, 0, bottom);
    ground.addColorStop(0, '#1c4f43'); ground.addColorStop(0.2, '#153e35'); ground.addColorStop(1, 'rgba(7,30,33,.9)');
    target.fillStyle = ground; target.beginPath(); target.moveTo(left, bottom); target.lineTo(left, terrainY(left));
    for (let x = Math.ceil(left / 6) * 6; x < right; x += 6) target.lineTo(x, terrainY(x));
    target.lineTo(right, terrainY(right)); target.lineTo(right, bottom); target.closePath(); target.fill();
    target.strokeStyle = '#35684d'; target.lineWidth = 3; target.stroke();
    for (const team of [0, 1]) {
      target.save(); target.translate(team ? WORLD_WIDTH : 0, 0); if (team) target.scale(-1, 1);
      target.strokeStyle = '#6e8b56'; target.lineWidth = 4;
      target.beginPath(); target.moveTo(75, terrainY(75) + 17);
      target.bezierCurveTo(190, 636, 350, 625, 480, 665); target.stroke();
      for (let i = 0; i < 16; i++) {
        const x = 89 + i * 25; const y = terrainY(x) + 8;
        target.fillStyle = i % 2 ? '#346d4d' : '#447852';
        target.beginPath(); target.moveTo(x, y); target.quadraticCurveTo(x - 27, y + 10, x - 41, y + 40); target.quadraticCurveTo(x - 8, y + 31, x, y); target.fill();
        target.beginPath(); target.moveTo(x, y); target.quadraticCurveTo(x + 8, y + 1, x + 22, y + 31); target.quadraticCurveTo(x + 2, y + 22, x, y); target.fill();
      }
      target.restore();
    }
    for (let i = 0; i < 11; i++) drawFern(target, 590 + i * 25, terrainY(590 + i * 25) + 14,
      26 + (i % 4) * 12, (i - 5) * 0.1, i % 2 ? '#467852' : '#346747', 7);
    for (let i = 0; i < 30; i++) {
      const x = (i * 137.2 + 43) % WORLD_WIDTH; const y = terrainY(x) + 25 + (i % 5) * 13;
      target.fillStyle = 'rgba(183,219,194,.4)'; target.beginPath(); target.ellipse(x, y, 1.2, 2, 0, 0, Math.PI * 2); target.fill();
    }
    drawFern(target, 45, 850, 230, -0.5, '#082b2a', 13);
    drawFern(target, 1412, 850, 270, 0.4, '#082b2a', 13);
  }

  function drawAim(unit) {
    const origin = shotOrigin(unit);
    if (state.phase === 'aiming') {
      const ring = getAimRingGeometry(unit, canvas.getBoundingClientRect(), state.angle);
      if (!ring) return;
      const radians = state.angle * Math.PI / 180;
      const dx = ring.side * Math.cos(radians);
      const dy = -Math.sin(radians);
      ctx.strokeStyle = palette[state.team] + 'cc'; ctx.lineWidth = 1.4 / ring.scale;
      ctx.beginPath(); ctx.moveTo(origin.x - dx * 15 / ring.scale, origin.y - dy * 15 / ring.scale);
      ctx.lineTo(origin.x + dx * (ring.worldRadius + 14 / ring.scale), origin.y + dy * (ring.worldRadius + 14 / ring.scale)); ctx.stroke();
      return;
    }
    const velocity = shotVelocity(state.angle, state.power, state.team, flightBounds);
    const speed = Math.hypot(velocity.vx, velocity.vy);
    const shot = { origin, angle: state.angle, power: state.power, team: state.team, wind: state.wind, bounds: flightBounds };
    ctx.strokeStyle = palette[state.team] + 'cc'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(origin.x - velocity.vx / speed * 32, origin.y - velocity.vy / speed * 32);
    ctx.lineTo(origin.x, origin.y);
    for (let i = 1; i <= 18; i++) {
      const point = trajectoryPoint(shot, i * 0.025);
      ctx.lineTo(point.x, point.y);
    }
    ctx.stroke();
    for (let i = 1; i <= 6; i++) {
      const point = trajectoryPoint(shot, i * 0.075);
      ctx.globalAlpha = 0.85 - i * 0.09; ctx.fillStyle = palette[state.team];
      ctx.beginPath(); ctx.arc(point.x, point.y, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette[state.team]; ctx.beginPath(); ctx.arc(origin.x, origin.y, 2.8, 0, Math.PI * 2); ctx.fill();
  }

  function drawAimRing(unit) {
    const ring = getAimRingGeometry(unit, canvas.getBoundingClientRect(), state.angle);
    if (!ring) return;
    const origin = shotOrigin(unit);
    const pixel = 1 / ring.scale;
    const point = (angle, radius) => {
      const radians = angle * Math.PI / 180;
      return { x: origin.x + ring.side * radius * Math.cos(radians), y: origin.y - radius * Math.sin(radians) };
    };
    ctx.save();
    ctx.fillStyle = palette[state.team] + '14'; ctx.beginPath();
    for (let angle = 10; angle <= 85; angle++) {
      const p = point(angle, ring.worldRadius + 5 * pixel);
      if (angle === 10) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    for (let angle = 85; angle >= 10; angle--) {
      const p = point(angle, ring.worldRadius - 5 * pixel); ctx.lineTo(p.x, p.y);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = palette[state.team] + 'b3'; ctx.lineWidth = 1.1 * pixel; ctx.beginPath();
    for (let angle = 10; angle <= 85; angle++) {
      const p = point(angle, ring.worldRadius);
      if (angle === 10) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.font = `${11 * pixel}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let angle = 10; angle <= 85; angle += 5) {
      const major = [10, 45, 85].includes(angle);
      const a = point(angle, ring.worldRadius - 3 * pixel);
      const b = point(angle, ring.worldRadius + (major ? 7 : 3) * pixel);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      if (major) {
        const label = point(angle, ring.worldRadius + 18 * pixel);
        ctx.fillStyle = '#dbd9bc'; ctx.fillText(`${angle}°`, label.x, label.y);
      }
    }
    const handle = point(state.angle, ring.worldRadius);
    ctx.fillStyle = palette[state.team]; ctx.strokeStyle = '#102e2a'; ctx.lineWidth = 2 * pixel;
    ctx.beginPath(); ctx.arc(handle.x, handle.y, 6 * pixel, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.font = `600 ${13 * pixel}px system-ui`;
    ctx.textAlign = ring.side === 1 ? 'right' : 'left';
    ctx.strokeStyle = '#102d28'; ctx.lineWidth = 4 * pixel;
    const label = `${Math.round(state.angle)}°`;
    const labelWidth = ctx.measureText(label).width;
    const desiredX = origin.x - ring.side * 14 * pixel;
    const desiredLeft = ring.side === 1 ? desiredX - labelWidth : desiredX;
    const labelLeft = clamp(desiredLeft, 6 * pixel, WORLD_WIDTH - 6 * pixel - labelWidth);
    const labelX = ring.side === 1 ? labelLeft + labelWidth : labelLeft;
    const labelY = origin.y - 45 * pixel;
    ctx.strokeText(label, labelX, labelY);
    ctx.fillStyle = palette[state.team]; ctx.fillText(label, labelX, labelY);
    ctx.restore();
  }

  function draw() {
    if (destroyed) return;
    const scale = Math.min(canvas.width / WORLD_WIDTH, canvas.height / WORLD_HEIGHT);
    const offsetX = (canvas.width - WORLD_WIDTH * scale) / 2;
    const offsetY = (canvas.height - WORLD_HEIGHT * scale) / 2;
    // The panorama extends past every viewport edge, including at peak impact.
    const margin = Math.ceil(MAX_CAMERA_SHAKE * scale) + 2;
    const sceneLeft = -(offsetX + margin) / scale;
    const sceneTop = -(offsetY + margin) / scale;
    const sceneWidth = (canvas.width + 2 * margin) / scale;
    const sceneHeight = (canvas.height + 2 * margin) / scale;
    if (!backgroundCache && documentObject?.createElement) {
      backgroundCache = documentObject.createElement('canvas');
      const rasterScale = Math.min(scale, 4096 / Math.max(sceneWidth, sceneHeight));
      backgroundCache.width = Math.ceil(sceneWidth * rasterScale);
      backgroundCache.height = Math.ceil(sceneHeight * rasterScale);
      const painter = backgroundCache.getContext('2d');
      const sx = backgroundCache.width / sceneWidth, sy = backgroundCache.height / sceneHeight;
      painter.setTransform(sx, 0, 0, sy, -sceneLeft * sx, -sceneTop * sy);
      drawLandscape(painter, sceneLeft, sceneTop, sceneWidth, sceneHeight);
    }
    const shakeX = Math.sin(clock * 73) * cameraShake;
    const shakeY = Math.cos(clock * 89) * cameraShake * 0.6;
    ctx.setTransform(scale, 0, 0, scale, offsetX + shakeX * scale, offsetY + shakeY * scale);
    if (backgroundCache) {
      ctx.drawImage(backgroundCache, sceneLeft, sceneTop, sceneWidth, sceneHeight);
    } else {
      drawLandscape(ctx, sceneLeft, sceneTop, sceneWidth, sceneHeight);
    }
    // The canvas viewport clips the scene, including flight beyond the unit layout.
    ctx.save();
    for (let i = 0; i < 25; i++) {
      const x = (i * 277.13 + Math.sin(clock * 0.3 + i) * 17) % WORLD_WIDTH;
      const y = 120 + (i * 137.8) % 470 + Math.cos(clock * 0.25 + i) * 16;
      ctx.globalAlpha = 0.08 + (Math.sin(clock * 0.7 + i) + 1) * 0.08; ctx.fillStyle = '#d9e4aa';
      ctx.beginPath(); ctx.arc(x, y, 1.3 + i % 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (state) {
      for (const unit of state.units) {
        const selected = unit.id === state.selectedId && state.phase !== 'over';
        let loading = 0;
        if (selected && state.phase === 'charging') {
          loading = state.chargeProgress;
        } else if (selected && state.phase === 'recoiling') {
          loading = releasedLoading * (1 - ease((timeSource() - recoilStartedAt) / (RECOIL_TIME * 1000)));
        }
        drawCapsule(ctx, unit.x, unit.y, 0.9, { loading, team: unit.team, dead: !unit.alive, selected });
        if (!unit.alive) continue;
        ctx.fillStyle = 'rgba(2,19,23,.75)'; ctx.beginPath(); ctx.roundRect(unit.x - 22, unit.y + 25, 44, 5, 2.5); ctx.fill();
        ctx.fillStyle = palette[unit.team]; ctx.beginPath(); ctx.roundRect(unit.x - 22, unit.y + 25, 44 * unit.hp / 100, 5, 2.5); ctx.fill();
        if (selected) {
          ctx.fillStyle = palette[unit.team]; const bounce = Math.sin(clock * 4) * 3;
          ctx.beginPath(); ctx.moveTo(unit.x - 6, unit.y - 70 + bounce); ctx.lineTo(unit.x + 6, unit.y - 70 + bounce);
          ctx.lineTo(unit.x, unit.y - 63 + bounce); ctx.closePath(); ctx.fill();
        }
      }
      if (['aiming', 'charging'].includes(state.phase)) {
        drawAim(selectedUnit());
        if (isHumanTurn()) drawAimRing(selectedUnit());
      }
      if (state.phase === 'charging') {
        const center = shotOrigin(selectedUnit());
        ctx.strokeStyle = palette[state.team]; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(center.x, center.y, 43, -Math.PI / 2, -Math.PI / 2 + state.chargeProgress * Math.PI * 2); ctx.stroke();
      }
    }
    if (shotTrail.length > 1) {
      ctx.strokeStyle = palette[state.team] + '66'; ctx.lineWidth = 2; ctx.beginPath();
      shotTrail.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
    }
    if (projectile?.clearedShooter) {
      if (projectile.y < flightBounds.top + 15) {
        const px = clamp(projectile.x, flightBounds.left + 30, flightBounds.right - 30);
        ctx.fillStyle = palette[state.team]; ctx.beginPath(); ctx.moveTo(px, flightBounds.top + 16);
        ctx.lineTo(px - 6, flightBounds.top + 27); ctx.lineTo(px + 6, flightBounds.top + 27); ctx.fill();
      } else {
        ctx.save(); ctx.translate(projectile.x, projectile.y); ctx.rotate(Math.atan2(projectile.vy, projectile.vx));
        const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 22); glow.addColorStop(0, palette[state.team] + 'b3'); glow.addColorStop(1, palette[state.team] + '00');
        ctx.fillStyle = glow; ctx.fillRect(-22, -22, 44, 44);
        ctx.fillStyle = palette[state.team]; ctx.beginPath(); ctx.ellipse(0, 0, 7, 4.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#263127'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      }
    }
    if (blast) {
      const progress = Math.min(1, blast.time / 0.65);
      ctx.strokeStyle = blast.color; ctx.lineWidth = 3 * (1 - progress) + 0.5; ctx.globalAlpha = (1 - progress) * 0.7;
      ctx.beginPath(); ctx.arc(blast.x, blast.y, 8 + BLAST_RADIUS * progress, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.font = '600 18px system-ui'; ctx.textAlign = 'center';
      for (const damage of blast.damage) {
        const unit = state.units.find(u => u.id === damage.id);
        ctx.globalAlpha = clamp(1.4 - blast.time, 0, 1); ctx.fillStyle = '#fff0a0';
        ctx.fillText(`−${damage.amount}`, unit.x, unit.y - 70 - blast.time * 25);
      }
      ctx.globalAlpha = 1;
    }
    for (const p of particles) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1); ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.restore();
  }

  function frame(timestamp) {
    frameId = 0;
    if (destroyed || !running || paused || documentObject?.hidden) { previousTime = null; return; }
    const dt = previousTime === null ? 0 : Math.min(0.045, Math.max(0, (timestamp - previousTime) / 1000));
    previousTime = timestamp;
    update(dt); draw();
    frameId = requestFrame(frame);
  }

  function pause() {
    if (!running || paused) return;
    abortCharge();
    paused = true; previousTime = null; if (frameId) cancelFrame(frameId); frameId = 0;
    emitState(); event('pause');
  }
  function resume() {
    if (!running || !paused || destroyed) return;
    paused = false; previousTime = null; if (!frameId) frameId = requestFrame(frame); emitState(); event('resume');
  }
  function handleVisibility() {
    previousTime = null;
    if (documentObject?.hidden) { abortCharge(); if (frameId) cancelFrame(frameId); frameId = 0; }
    else if (running && !paused && !destroyed && !frameId) frameId = requestFrame(frame);
  }
  function pointerDown(eventObject) {
    if (eventObject.defaultPrevented || !canAim() || (eventObject.button !== undefined && eventObject.button !== 0)) return;
    const unit = unitAtClientPoint(eventObject.clientX, eventObject.clientY, { pointerType: eventObject.pointerType });
    if (unit) selectUnit(unit.id);
  }
  function keyDown(eventObject) {
    if (eventObject.defaultPrevented || !canAim() || documentObject?.querySelector?.('dialog[open]')) return;
    if (eventObject.target?.isContentEditable || /INPUT|TEXTAREA|SELECT|BUTTON|A/.test(eventObject.target?.tagName || '')) return;
    const actions = { ArrowUp: () => setAngle(state.angle + 1), ArrowDown: () => setAngle(state.angle - 1) };
    if (actions[eventObject.key]) { eventObject.preventDefault(); actions[eventObject.key](); }
    if (/^[1-5]$/.test(eventObject.key)) selectUnit(Number(eventObject.key) - 1);
  }
  function destroy() {
    destroyed = true; running = false;
    if (frameId) cancelFrame(frameId); frameId = 0;
    resizeObserver?.disconnect();
    canvas.removeEventListener('pointerdown', pointerDown); windowObject.removeEventListener?.('keydown', keyDown);
    windowObject.removeEventListener?.('blur', cancelCharge);
    windowObject.removeEventListener?.('resize', resize); documentObject?.removeEventListener?.('visibilitychange', handleVisibility);
    if (backgroundImage) backgroundImage.onload = null;
    backgroundCache = null; particles = [];
  }
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(canvas); windowObject.addEventListener?.('resize', resize);
  canvas.addEventListener('pointerdown', pointerDown); windowObject.addEventListener?.('keydown', keyDown);
  windowObject.addEventListener?.('blur', cancelCharge);
  documentObject?.addEventListener?.('visibilitychange', handleVisibility);
  resize();
  return { start, setAngle, setPower, setDifficulty, selectUnit, aimAtClientPoint, aimInDirection, unitAtClientPoint,
    beginCharge, releaseCharge, cancelCharge,
    fire, pause, resume, reset: () => start(state?.mode || 'ai', selectedDifficulty), destroy, getState };
}
