// Course definition: one long downhill run.
// Distance along the course is `s` (world z = -s). Everything here is pure
// math so physics and visuals agree on where water, snow and road are.
//
// Sections:
//   0 – 600      river (kayak)            -> waterfall lip
//   600 – 1030   valley flight (glider)   -> ridge
//   1030 – 1500  ski slope (skis)         -> snow meets road
//   1500 – 2080  mountain road (wheels)   -> road-end jump
//   2080 – end   lake (kayak) with the finish arch

export const RIVER_END = 600;
export const RIVER_HALF = 14;
export const SLOPE = 0.15;
export const LIP_Y = -RIVER_END * SLOPE; // -90
export const VALLEY_Y = -230;

export const SNOW_START = 1030;
export const SNOW_FLAT_END = 1120;
export const SNOW_Y = -178;
export const SNOW_SLOPE = 0.3;
export const SNOW_HALF = 40;

export const ROAD_START = 1500;
export const ROAD_END = 2080;
export const ROAD_Y = SNOW_Y - (ROAD_START - SNOW_FLAT_END) * SNOW_SLOPE; // -279
export const ROAD_SLOPE = 0.08;
export const ROAD_HALF = 7;

export const LAKE = { s: 2230, rx: 90, rs: 140, y: -365, x: 0 };
export const FINISH_S = 2320;
export const COURSE_END = 2440;
export const PAR_TIME = 95;

function baseCx(s) {
  return 26 * Math.sin(s / 110) + 10 * Math.sin(s / 41 + 1.3);
}
// The road winds more than the rest of the course
function roadBend(s) {
  if (s <= ROAD_START) return 0;
  const u = Math.min(s, ROAD_END) - ROAD_START;
  return 30 * (1 - Math.cos(u / 45));
}
export function cx(s) {
  return baseCx(s) + roadBend(s);
}
export function cxSlope(s) {
  return (cx(s + 0.5) - cx(s - 0.5));
}
export function riverYaw(s) {
  return Math.atan2(-cxSlope(s), 1);
}
export const trackYaw = riverYaw;

export function waterY(s) {
  return -Math.max(0, Math.min(s, RIVER_END)) * SLOPE;
}

// Surface type of the ridable track at distance s (ignores the lake)
export function section(s) {
  if (s < RIVER_END) return 'water';
  if (s >= SNOW_START && s < ROAD_START) return 'snow';
  if (s >= ROAD_START && s < ROAD_END) return 'road';
  return null;
}
export function trackY(s) {
  if (s < RIVER_END) return waterY(s);
  if (s < SNOW_START) return null;
  if (s < SNOW_FLAT_END) return SNOW_Y;
  if (s < ROAD_START) return SNOW_Y - (s - SNOW_FLAT_END) * SNOW_SLOPE;
  if (s < ROAD_END) return ROAD_Y - (s - ROAD_START) * ROAD_SLOPE;
  return null;
}
export function halfWidth(s) {
  const sec = section(s);
  return sec === 'water' ? RIVER_HALF : sec === 'snow' ? SNOW_HALF : sec === 'road' ? ROAD_HALF : 0;
}
// A rough "floor" height used for colours, scenery and the camera
export function baseY(s) {
  const t = trackY(s);
  if (t !== null) return t;
  if (s < SNOW_START) return VALLEY_Y;
  return LAKE.y;
}

LAKE.x = cx(LAKE.s);
export const POOL = { s: 625, r: 26, x: cx(625) };

// Which ground mode fits a surface
export const MODE_FOR = { water: 'kayak', snow: 'ski', road: 'wheels' };

// Cheap deterministic value noise
function hash(x, y) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
function smooth(t) { return t * t * (3 - 2 * t); }
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = smooth(x - xi), yf = smooth(y - yi);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
function fbm(x, y) {
  return noise(x, y) * 0.6 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.1;
}

export function lakeDist(x, s) {
  const dx = (x - LAKE.x) / LAKE.rx, ds = (s - LAKE.s) / LAKE.rs;
  return Math.sqrt(dx * dx + ds * ds);
}
export function inLake(x, s) { return lakeDist(x, s) < 1; }

// What a craft at (x, s) would land on, if anything
export function surfaceAt(x, s) {
  if (inLake(x, s)) return 'water';
  const sec = section(s);
  if (sec && Math.abs(x - cx(s)) <= halfWidth(s) + 1) return sec;
  return null;
}

const wall = (d, from, k, cap) => Math.min(cap, Math.pow(Math.max(0, d - from), 1.25) * k);

// Ground height at world (x, z)
export function groundH(x, z) {
  const s = -z;
  const d = Math.abs(x - cx(s));
  const n = fbm(x / 40, s / 40);
  if (s < RIVER_END) {
    const base = waterY(s);
    if (d < RIVER_HALF) return base - 3;
    const bank = d - RIVER_HALF;
    let h = base + Math.min(bank * 1.4, 10) + Math.max(0, bank - 8) * 0.9 + n * 8 * Math.min(1, bank / 10);
    h += wall(d, 70, 0.7, 130);
    if (s < -20) h = Math.max(h, base + (-20 - s) * 1.5); // back wall behind start
    return h;
  }
  if (s < SNOW_START) {
    // Valley below the falls
    let h = VALLEY_Y + n * 22;
    h += Math.max(0, fbm(x / 40 + 5, s / 40 + 9) - 0.5) * 110;
    h += wall(d, 85, 0.9, 200);
    const pd = Math.hypot(x - POOL.x, s - POOL.s) / POOL.r;
    if (pd < 1.4) h = VALLEY_Y - 4 + (h - (VALLEY_Y - 4)) * smooth(Math.max(0, Math.min(1, (pd - 0.9) / 0.5)));
    // Ridge rising up to the ski slope
    if (s > 950) h = Math.max(h, SNOW_Y - 3 - (SNOW_START - s) * 0.9 + n * 6);
    return h;
  }
  if (s < ROAD_START) {
    const base = trackY(s);
    if (d < SNOW_HALF) return base - 0.05 + (d > SNOW_HALF - 6 ? (d - (SNOW_HALF - 6)) * 0.3 : 0);
    return base + 1.8 + (d - SNOW_HALF) * 0.7 + n * 10 + wall(d, 70, 0.9, 180);
  }
  if (s < ROAD_END) {
    const base = trackY(s);
    if (d < ROAD_HALF + 5) return base - 0.25;
    // Uphill side on the outside of the bend, a drop on the inside
    const side = Math.sign(x - cx(s)) * Math.sign(cxSlope(s) || 1);
    const shoulder = d - ROAD_HALF - 5;
    if (side > 0) return base + shoulder * 1.1 + n * 12 + wall(d, 50, 0.8, 160);
    return base - Math.min(40, shoulder * 0.8) + n * 8 + wall(d, 90, 0.9, 160);
  }
  // Lake basin
  let h = LAKE.y + 4 + n * 18;
  h += wall(d, 100, 0.9, 200);
  const ld = lakeDist(x, s);
  if (ld < 1.3) {
    const t = Math.max(0, (ld - 0.85) / 0.45);
    h = LAKE.y - 5 + (h - (LAKE.y - 5)) * smooth(Math.min(1, t));
  }
  // Cliff right after the road end
  if (s < ROAD_END + 6) h = Math.min(h, LAKE.y - 2);
  if (s > COURSE_END - 40) h += (s - (COURSE_END - 40)) * 3;
  return h;
}

// Seeded random for placing objects
export function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildFeatures() {
  const R = rng(7);
  // Gates: buoys on the river, slalom flags on the snow
  const gates = [
    ...[110, 230, 370, 520].map((s) => ({ s, off: (R() * 2 - 1) * 6, w: 5, kind: 'buoy' })),
    ...[1170, 1250, 1330, 1410, 1470].map((s, i) => ({ s, off: (i % 2 ? 1 : -1) * (10 + R() * 8), w: 6, kind: 'flag' })),
  ].map((g) => ({ ...g, hit: false }));
  // Ramps: logs on the river, snow kickers, and the big road-end ramp
  const ramps = [
    ...[175, 330, 465].map((s) => ({ s, off: (R() * 2 - 1) * 6, kind: 'log', power: 9, w: 2.3 })),
    ...[1210, 1370].map((s) => ({ s, off: (R() * 2 - 1) * 14, kind: 'kicker', power: 13, w: 4 })),
  ];
  // Speed boosts: rapids on the river, boost pads on the road
  const boosts = [
    ...[60, 290, 430, 560].map((s) => ({ s, off: (R() * 2 - 1) * 5, len: 14, kind: 'rapids', w: 4.5 })),
    ...[1570, 1690, 1840, 1970].map((s) => ({ s, off: (R() * 2 - 1) * 3, len: 8, kind: 'pad', w: 2.6 })),
  ];
  const clear = [...gates, ...ramps, ...boosts];
  const isClear = (s) => clear.every((c) => Math.abs(c.s - s) > 12);
  // Obstacles: rocks in the river, trees on the slope, cones on the road
  const obstacles = [];
  for (let s = 70; s < RIVER_END - 20; s += 16 + R() * 18) {
    if (isClear(s)) obstacles.push({ s, off: (R() * 2 - 1) * (RIVER_HALF - 3), r: 1.2 + R() * 1.1, kind: 'rock' });
  }
  for (let s = SNOW_FLAT_END + 20; s < ROAD_START - 25; s += 9 + R() * 10) {
    if (isClear(s)) obstacles.push({ s, off: (R() * 2 - 1) * (SNOW_HALF - 5), r: 1.3, kind: 'tree' });
  }
  for (let s = ROAD_START + 40; s < ROAD_END - 30; s += 30 + R() * 30) {
    if (isClear(s)) obstacles.push({ s, off: (R() < 0.5 ? -1 : 1) * (2 + R() * 3), r: 0.7, kind: 'cone' });
  }
  const rings = [
    { s: 670, off: 0, y: LIP_Y - 20 },
    { s: 750, off: -16, y: LIP_Y - 36 },
    { s: 830, off: 12, y: LIP_Y - 50 },
    { s: 905, off: 24, y: LIP_Y - 45 },
    { s: 975, off: -4, y: LIP_Y - 62 },
    { s: 2128, off: 0, x: cx(ROAD_END) + cxSlope(ROAD_END - 1) * 48, y: ROAD_Y - (ROAD_END - ROAD_START) * ROAD_SLOPE - 1 },
  ].map((r) => ({ x: cx(r.s) + r.off, ...r, radius: 6, hit: false }));
  const thermals = [
    { s: 790, off: -24, radius: 14 },
    { s: 940, off: 26, radius: 14 },
  ].map((t) => ({ ...t, x: cx(t.s) + t.off }));
  return { obstacles, gates, ramps, boosts, rings, thermals };
}
