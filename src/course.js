// Course definition: one long downhill run.
// Distance along the course is `s` (world z = -s). Everything here is pure
// math so physics and visuals agree on where water, snow, ice and road are.
//
// Sections:
//   0 – 600       river (kayak)               -> waterfall lip
//   600 – 1030    valley flight (glider)      -> ridge
//   1030 – 1380   ski slope (skis)            -> snow narrows into the chute
//   1380 – 1780   ice chute (bobsled)         -> ice meets road
//   1780 – 2250   mountain road (rollerblade) -> road-end jump
//   2260 – 2780   ocean (surf)                -> beach finish

export const RIVER_END = 600;
export const RIVER_HALF = 14;
export const SLOPE = 0.15;
export const LIP_Y = -RIVER_END * SLOPE; // -90
export const VALLEY_Y = -230;

export const SNOW_START = 1030;
export const SNOW_FLAT_END = 1100;
export const SNOW_Y = -178;
export const SNOW_SLOPE = 0.3;
export const SNOW_HALF = 40;

export const BOB_START = 1380;
export const BOB_Y = SNOW_Y - (BOB_START - SNOW_FLAT_END) * SNOW_SLOPE; // -262
export const BOB_SLOPE = 0.22;
export const BOB_HALF = 9.5;
export const BOB_FLAT = 3;

export const ROAD_START = 1780;
export const ROAD_Y = BOB_Y - (ROAD_START - BOB_START) * BOB_SLOPE; // -350
export const ROAD_END = 2250;
export const ROAD_SLOPE = 0.06;
export const ROAD_HALF = 7;
export const ROAD_END_Y = ROAD_Y - (ROAD_END - ROAD_START) * ROAD_SLOPE; // ~-378

export const OCEAN_START = 2260;
export const OCEAN_END = 2780;
export const OCEAN_Y = -400;
export const OCEAN_HALF = 85;
export const FINISH_S = 2700;
export const COURSE_END = 2840;
export const PAR_TIME = 100;

// Wave settings (waves roll toward the beach, the same way you travel)
export const WAVE = { len: 55, speed: 9, amp: 4.5 };

// Section list used by the HUD progress bar and banners
export const SECTIONS = [
  { id: 'river', name: 'RIVER', from: 0, to: RIVER_END, color: '#1e88d8' },
  { id: 'sky', name: 'SKY', from: RIVER_END, to: SNOW_START, color: '#2ec4b6' },
  { id: 'snow', name: 'SKI SLOPE', from: SNOW_START, to: BOB_START, color: '#e8f4ff' },
  { id: 'ice', name: 'ICE CHUTE', from: BOB_START, to: ROAD_START, color: '#7fd1ff' },
  { id: 'road', name: 'MOUNTAIN ROAD', from: ROAD_START, to: OCEAN_START, color: '#555b66' },
  { id: 'ocean', name: 'OCEAN', from: OCEAN_START, to: FINISH_S, color: '#0077b6' },
];

function baseCx(s) {
  return 26 * Math.sin(s / 110) + 10 * Math.sin(s / 41 + 1.3);
}
function bend(s, from, to, amp, rate) {
  if (s <= from) return 0;
  const u = Math.min(s, to) - from;
  return amp * (1 - Math.cos(u / rate));
}
export function cx(s) {
  return baseCx(s) + bend(s, BOB_START, ROAD_START, 14, 30) + bend(s, ROAD_START, ROAD_END, 30, 45);
}
export function cxSlope(s) {
  return cx(s + 0.5) - cx(s - 0.5);
}
export function cxCurve(s) {
  return cx(s + 1) - 2 * cx(s) + cx(s - 1);
}
export function trackYaw(s) {
  return Math.atan2(-cxSlope(s), 1);
}

export function waterY(s) {
  return -Math.max(0, Math.min(s, RIVER_END)) * SLOPE;
}

export function section(s) {
  if (s < RIVER_END) return 'water';
  if (s >= SNOW_START && s < BOB_START) return 'snow';
  if (s >= BOB_START && s < ROAD_START) return 'ice';
  if (s >= ROAD_START && s < ROAD_END) return 'road';
  if (s >= OCEAN_START && s < OCEAN_END) return 'ocean';
  return null;
}
export function trackY(s) {
  if (s < RIVER_END) return waterY(s);
  if (s < SNOW_START) return null;
  if (s < SNOW_FLAT_END) return SNOW_Y;
  if (s < BOB_START) return SNOW_Y - (s - SNOW_FLAT_END) * SNOW_SLOPE;
  if (s < ROAD_START) return BOB_Y - (s - BOB_START) * BOB_SLOPE;
  if (s < ROAD_END) return ROAD_Y - (s - ROAD_START) * ROAD_SLOPE;
  if (s >= OCEAN_START && s < OCEAN_END) return OCEAN_Y;
  return null;
}
export function halfWidth(s) {
  const sec = section(s);
  if (sec === 'water') return RIVER_HALF;
  if (sec === 'snow') {
    // funnel into the ice chute
    const t = Math.max(0, Math.min(1, (s - (BOB_START - 70)) / 60));
    return SNOW_HALF + (BOB_HALF - SNOW_HALF) * t;
  }
  if (sec === 'ice') return BOB_HALF;
  if (sec === 'road') return ROAD_HALF;
  if (sec === 'ocean') return OCEAN_HALF;
  return 0;
}

// Cross-section of the bobsled chute: flat floor, curved walls
export function chuteProfile(off) {
  const a = Math.abs(off);
  return a < BOB_FLAT ? 0 : (a - BOB_FLAT) * (a - BOB_FLAT) * 0.18;
}
export function chuteSlope(off) {
  const a = Math.abs(off);
  return a < BOB_FLAT ? 0 : Math.sign(off) * 2 * 0.18 * (a - BOB_FLAT);
}

function smooth(t) { return t * t * (3 - 2 * t); }
function waveAmp(s) {
  const up = smooth(Math.max(0, Math.min(1, (s - OCEAN_START - 10) / 80)));
  const down = 1 - 0.8 * smooth(Math.max(0, Math.min(1, (s - (FINISH_S - 30)) / 70)));
  return 0.6 + WAVE.amp * up * down;
}
// Ocean surface height at (x, s) at game time t
export function oceanY(x, s, t) {
  const ph = ((s - WAVE.speed * t) / WAVE.len) * Math.PI * 2;
  const crest = Math.pow(0.5 + 0.5 * Math.cos(ph), 2.5);
  return OCEAN_Y + waveAmp(s) * crest + 0.3 * Math.sin(x * 0.15 + t * 1.7);
}

// Height of the ridable surface at (x, s, t), or null if there is none
export function surfaceY(x, s, t) {
  const sec = section(s);
  if (!sec) return null;
  if (sec === 'ice') return trackY(s) + chuteProfile(x - cx(s));
  if (sec === 'ocean') return oceanY(x, s, t);
  return trackY(s);
}

// A rough "floor" height used for colours, scenery and the camera
export function baseY(s) {
  const t = trackY(s);
  if (t !== null) return t;
  if (s < SNOW_START) return VALLEY_Y;
  return OCEAN_Y;
}

export const POOL = { s: 625, r: 26, x: cx(625) };

// Which ground mode fits a surface
export const MODE_FOR = { water: 'kayak', snow: 'ski', ice: 'bobsled', road: 'wheels', ocean: 'surf' };
// Places where you switch modes on the ground
export const SWITCH_LINES = [BOB_START, ROAD_START];

// Cheap deterministic value noise
function hash(x, y) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = smooth(x - xi), yf = smooth(y - yi);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
function fbm(x, y) {
  return noise(x, y) * 0.6 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.1;
}

// What a craft at (x, s) would land on, if anything
export function surfaceAt(x, s) {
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
    let h = VALLEY_Y + n * 22;
    h += Math.max(0, fbm(x / 40 + 5, s / 40 + 9) - 0.5) * 110;
    h += wall(d, 85, 0.9, 200);
    const pd = Math.hypot(x - POOL.x, s - POOL.s) / POOL.r;
    if (pd < 1.4) h = VALLEY_Y - 4 + (h - (VALLEY_Y - 4)) * smooth(Math.max(0, Math.min(1, (pd - 0.9) / 0.5)));
    if (s > 950) h = Math.max(h, SNOW_Y - 3 - (SNOW_START - s) * 0.9 + n * 6);
    return h;
  }
  if (s < BOB_START) {
    const base = trackY(s);
    const hw = halfWidth(s);
    if (d < hw) return base - 0.05 + (d > hw - 6 ? (d - (hw - 6)) * 0.3 : 0);
    return base + 1.8 + (d - hw) * 0.7 + n * 10 + wall(d, 70, 0.9, 180);
  }
  if (s < ROAD_START) {
    const base = trackY(s);
    if (d < BOB_HALF + 1) return base + chuteProfile(Math.min(d, BOB_HALF)) - 0.4;
    return base + chuteProfile(BOB_HALF) + 0.5 + (d - BOB_HALF - 1) * 0.6 + n * 8 + wall(d, 60, 0.9, 180);
  }
  if (s < ROAD_END) {
    const base = trackY(s);
    if (d < ROAD_HALF + 5) return base - 0.25;
    const side = Math.sign(x - cx(s)) * Math.sign(cxSlope(s) || 1);
    const shoulder = d - ROAD_HALF - 5;
    if (side > 0) return base + shoulder * 1.1 + n * 12 + wall(d, 50, 0.8, 160);
    return base - Math.min(40, shoulder * 0.8) + n * 8 + wall(d, 90, 0.9, 160);
  }
  // Ocean: sea floor, rocky headlands at the sides, sandy beach at the end
  if (s < OCEAN_START) return OCEAN_Y - 8; // gap below the road-end cliff
  let h = OCEAN_Y - 8 + n * 3;
  if (d > OCEAN_HALF + 5) h = OCEAN_Y + (d - OCEAN_HALF - 5) * 0.9 + n * 20 + wall(d, 120, 0.8, 160);
  const beach = s - (FINISH_S + 25);
  if (beach > 0) h = Math.max(h, OCEAN_Y - 3 + beach * 0.12 + n * 1.5);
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
  const gates = [
    ...[110, 230, 370, 520].map((s) => ({ s, off: (R() * 2 - 1) * 6, w: 5, kind: 'buoy' })),
    ...[1150, 1215, 1280, 1330].map((s, i) => ({ s, off: (i % 2 ? 1 : -1) * (10 + R() * 8), w: 6, kind: 'flag' })),
  ].map((g) => ({ ...g, hit: false }));
  const ramps = [
    ...[175, 330, 465].map((s) => ({ s, off: (R() * 2 - 1) * 6, kind: 'log', power: 9, w: 2.3 })),
    ...[1185, 1300].map((s) => ({ s, off: (R() * 2 - 1) * 14, kind: 'kicker', power: 13, w: 4 })),
  ];
  const boosts = [
    ...[60, 290, 430, 560].map((s) => ({ s, off: (R() * 2 - 1) * 5, len: 14, kind: 'rapids', w: 4.5 })),
    ...[1850, 1960, 2080, 2190].map((s) => ({ s, off: (R() * 2 - 1) * 3, len: 8, kind: 'pad', w: 2.6 })),
  ];
  const clear = [...gates, ...ramps, ...boosts];
  const isClear = (s) => clear.every((c) => Math.abs(c.s - s) > 12);
  const obstacles = [];
  for (let s = 70; s < RIVER_END - 20; s += 16 + R() * 18) {
    if (isClear(s)) obstacles.push({ s, off: (R() * 2 - 1) * (RIVER_HALF - 3), r: 1.2 + R() * 1.1, kind: 'rock' });
  }
  for (let s = SNOW_FLAT_END + 20; s < BOB_START - 80; s += 9 + R() * 10) {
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
    { s: ROAD_END + 40, off: 0, x: cx(ROAD_END) + cxSlope(ROAD_END - 1) * 40, y: ROAD_END_Y - 4 },
  ].map((r) => ({ x: cx(r.s) + r.off, ...r, radius: 6, hit: false }));
  const thermals = [
    { s: 790, off: -24, radius: 14 },
    { s: 940, off: 26, radius: 14 },
  ].map((t) => ({ ...t, x: cx(t.s) + t.off }));
  return { obstacles, gates, ramps, boosts, rings, thermals };
}
