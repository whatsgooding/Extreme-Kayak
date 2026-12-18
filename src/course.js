// Course definition: one long downhill run.
// Distance along the course is `s` (world z = -s). Everything here is pure
// math so physics and visuals agree on where the water and ground are.

export const RIVER_END = 600;      // waterfall lip
export const RIVER_HALF = 14;      // river half-width
export const SLOPE = 0.15;         // river drop per unit of distance
export const LIP_Y = -RIVER_END * SLOPE;  // -90
export const VALLEY_Y = LIP_Y - 120;      // -210
export const LAKE = { s: 1270, rx: 85, rs: 140, y: VALLEY_Y, x: 0 };
export const FINISH_S = 1340;
export const COURSE_END = 1460;

export function cx(s) {
  return 26 * Math.sin(s / 110) + 10 * Math.sin(s / 41 + 1.3);
}
export function cxSlope(s) {
  return (26 / 110) * Math.cos(s / 110) + (10 / 41) * Math.cos(s / 41 + 1.3);
}
export function riverYaw(s) {
  return Math.atan2(-cxSlope(s), 1);
}
export function waterY(s) {
  return -Math.max(0, Math.min(s, RIVER_END)) * SLOPE;
}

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

LAKE.x = 26 * Math.sin(LAKE.s / 110) + 10 * Math.sin(LAKE.s / 41 + 1.3);
export const POOL = { s: 625, r: 26, x: 0 };
POOL.x = 26 * Math.sin(POOL.s / 110) + 10 * Math.sin(POOL.s / 41 + 1.3);

export function lakeDist(x, s) {
  const dx = (x - LAKE.x) / LAKE.rx, ds = (s - LAKE.s) / LAKE.rs;
  return Math.sqrt(dx * dx + ds * ds);
}
export function inLake(x, s) { return lakeDist(x, s) < 1; }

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
    h += Math.min(130, Math.pow(Math.max(0, d - 70), 1.25) * 0.7);
    if (s < -20) h = Math.max(h, base + (-20 - s) * 1.5); // back wall behind start
    return h;
  }
  // Valley below the falls
  let h = VALLEY_Y - 6 + n * 22;
  // A few hills in the flight path to dodge
  h += Math.max(0, fbm(x / 40 + 5, s / 40 + 9) - 0.5) * 110;
  // Valley walls
  h += Math.min(170, Math.pow(Math.max(0, d - 85), 1.3) * 0.9);
  // Plunge pool under the waterfall
  const pd = Math.hypot(x - POOL.x, s - POOL.s) / POOL.r;
  if (pd < 1.4) h = VALLEY_Y - 4 + (h - (VALLEY_Y - 4)) * smooth(Math.max(0, Math.min(1, (pd - 0.9) / 0.5)));
  // Lake basin
  const ld = lakeDist(x, s);
  if (ld < 1.25) {
    const t = Math.max(0, (ld - 0.85) / 0.4);
    h = VALLEY_Y - 5 + (h - (VALLEY_Y - 5)) * smooth(Math.min(1, t));
  }
  // End wall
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
  const rocks = [];
  for (let s = 70; s < RIVER_END - 20; s += 16 + R() * 18) {
    const off = (R() * 2 - 1) * (RIVER_HALF - 3);
    rocks.push({ s, off, r: 1.2 + R() * 1.1 });
  }
  const gates = [110, 230, 370, 520].map((s) => ({ s, off: (R() * 2 - 1) * 6, w: 5, hit: false }));
  const ramps = [175, 330, 465].map((s) => ({ s, off: (R() * 2 - 1) * 6 }));
  const rapids = [60, 290, 430, 560].map((s) => ({ s, off: (R() * 2 - 1) * 5, len: 14 }));
  // keep rocks clear of gates, ramps and rapids
  const clear = [...gates, ...ramps, ...rapids];
  const rocksOk = rocks.filter((r) => clear.every((c) => Math.abs(c.s - r.s) > 12));
  const rings = [
    { s: 670, off: 0, y: LIP_Y - 25 },
    { s: 760, off: -18, y: LIP_Y - 45 },
    { s: 850, off: 12, y: LIP_Y - 70 },
    { s: 935, off: 25, y: LIP_Y - 60 },
    { s: 1020, off: -5, y: LIP_Y - 85 },
    { s: 1105, off: -20, y: LIP_Y - 95 },
  ].map((r) => ({ ...r, x: cx(r.s) + r.off, radius: 6, hit: false }));
  const thermals = [
    { s: 880, off: -25, radius: 14 },
    { s: 1010, off: 28, radius: 14 },
  ].map((t) => ({ ...t, x: cx(t.s) + t.off }));
  return { rocks: rocksOk, gates, ramps, rapids, rings, thermals };
}
