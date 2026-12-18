import * as THREE from 'three';
import './style.css';
import {
  cx, riverYaw, waterY, groundH, buildFeatures, inLake, lakeDist,
  RIVER_END, RIVER_HALF, LAKE, POOL, FINISH_S, VALLEY_Y,
} from './course.js';
import { buildWorld } from './world.js';
import { makeCraft } from './models.js';
import { input, pollInput } from './input.js';
import { initAudio, setAmbience, sfx } from './audio.js';

// ---------- Tuning ----------
const G = 25;                 // gravity
const GLIDE_BASE_PITCH = -0.14;
const STALL_SPEED = 16;
const PAR_TIME = 75;          // seconds; faster finishes earn a time bonus

// ---------- Renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfeaff, 160, 750);
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.5, 4000);
scene.add(new THREE.HemisphereLight(0xdff3ff, 0x5a7d4a, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.3);
sun.position.set(-80, 160, 60);
scene.add(sun);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

let features = buildFeatures();
const world = buildWorld(scene, features);

const craft = makeCraft();
scene.add(craft);
const ghostCraft = makeCraft({ ghost: true });
ghostCraft.visible = false;
scene.add(ghostCraft);

const shadow = new THREE.Mesh(
  new THREE.CircleGeometry(1.6, 12),
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }),
);
shadow.rotation.x = -Math.PI / 2;
scene.add(shadow);

// ---------- Particles ----------
const PMAX = 600;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(PMAX * 3);
const pCol = new Float32Array(PMAX * 3);
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const parts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.35, vertexColors: true, transparent: true, opacity: 0.9 }));
parts.frustumCulled = false;
scene.add(parts);
const pv = Array.from({ length: PMAX }, () => ({ v: new THREE.Vector3(), life: 0 }));
let pNext = 0;
function emit(p, n, spread, color = 0xffffff, up = 6) {
  const c = new THREE.Color(color);
  for (let k = 0; k < n; k++) {
    const i = pNext; pNext = (pNext + 1) % PMAX;
    pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
    pCol[i * 3] = c.r; pCol[i * 3 + 1] = c.g; pCol[i * 3 + 2] = c.b;
    pv[i].v.set((Math.random() - 0.5) * spread, Math.random() * up, (Math.random() - 0.5) * spread);
    pv[i].life = 0.6 + Math.random() * 0.6;
  }
}
function updateParticles(dt) {
  for (let i = 0; i < PMAX; i++) {
    const q = pv[i];
    if (q.life <= 0) { pPos[i * 3 + 1] = -9999; continue; }
    q.life -= dt;
    q.v.y -= 15 * dt;
    pPos[i * 3] += q.v.x * dt; pPos[i * 3 + 1] += q.v.y * dt; pPos[i * 3 + 2] += q.v.z * dt;
  }
  pGeo.attributes.position.needsUpdate = true;
  pGeo.attributes.color.needsUpdate = true;
}

// ---------- HUD ----------
const $ = (id) => document.getElementById(id);
const hud = {
  score: $('score'), mult: $('mult'), speed: $('speed'), time: $('time'), best: $('best'),
  mode: $('mode'), prompt: $('prompt'), popups: $('popups'), title: $('title'), results: $('results'),
  count: $('countdown'),
};
function popup(text, cls = '') {
  const d = document.createElement('div');
  d.className = 'popup ' + cls;
  d.textContent = text;
  hud.popups.appendChild(d);
  while (hud.popups.children.length > 4) hud.popups.firstChild.remove();
  setTimeout(() => d.remove(), 1400);
}

// ---------- Best run + ghost ----------
const BEST_KEY = 'extreme-kayak-best-v1';
let best = null;
try { best = JSON.parse(localStorage.getItem(BEST_KEY)); } catch { best = null; }
function showBest() { hud.best.textContent = best ? `Best ${Math.round(best.score)}` : 'Best —'; }
showBest();

// ---------- Game state ----------
let game; // run state
let phase = 'title'; // title | countdown | play | over
let countdown = 0;
let shake = 0;
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();

function newRun() {
  for (const g of features.gates) g.hit = false;
  for (const r of features.rings) { r.hit = false; r.mesh.visible = true; }
  const s = 0;
  game = {
    mode: 'kayak',          // kayak | glider
    state: 'water',         // water | air | lake
    pos: new THREE.Vector3(cx(s), waterY(s), -s),
    vel: new THREE.Vector3(),
    speed: 0,
    yaw: riverYaw(s),
    pitch: 0,               // glider flight-path angle
    spin: 0,                // kayak air spin trick angle
    roll: 0, rollT: 0, rollDir: 1,
    wing: 0,
    score: 0, mult: 1,
    time: 0,
    boost: 0, bumpCd: 0, rockCd: 0,
    leftLipAt: null, lipBonus: false,
    toKayakAt: null,
    stallShown: false,
    rec: [], recT: 0,
    prevS: s,
  };
  shake = 0;
  craft.visible = true;
  craft.userData.wings.scale.setScalar(0.001);
  camPos.set(game.pos.x, game.pos.y + 4, game.pos.z + 10);
  hud.results.classList.add('hidden');
}

function addScore(points, label, cls) {
  const p = Math.round(points * game.mult);
  game.score += p;
  if (label) popup(`${label} +${p}`, cls);
}
function bumpCombo() { game.mult = Math.min(4, game.mult + 0.5); }

const fwd = (yaw, pitch = 0) => new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

function startRun() {
  initAudio();
  newRun();
  phase = 'countdown';
  countdown = 3;
  hud.title.classList.add('hidden');
  sfx.beep(false);
}

function endRun(finished, reason) {
  phase = 'over';
  let timeBonus = 0;
  if (finished) {
    timeBonus = Math.max(0, Math.round((PAR_TIME - game.time) * 40));
    game.score += timeBonus;
  }
  const total = Math.round(game.score);
  const isBest = !best || total > best.score;
  if (isBest) {
    best = { score: total, frames: game.rec, finished };
    try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch { /* storage full or blocked */ }
    showBest();
  }
  hud.results.innerHTML = `
    <h2>${finished ? 'FINISH!' : reason || 'WIPEOUT!'}</h2>
    <div class="big">${total}</div>
    ${finished ? `<div>Time ${game.time.toFixed(1)}s · time bonus +${timeBonus}</div>` : ''}
    ${isBest ? '<div class="newbest">New best! Your ghost will race you next time.</div>' : `<div>Best ${best.score}</div>`}
    <div class="hint">Press <b>R</b> / <b>Start</b> or tap to go again</div>`;
  hud.results.classList.remove('hidden');
  setAmbience(0, 0, 0);
}

function crash(reason) {
  sfx.crash();
  emit(game.pos, 80, 20, 0xffffff, 14);
  emit(game.pos, 30, 16, 0xff5a1f, 10);
  shake = 1.2;
  craft.visible = false;
  endRun(false, reason);
}

// ---------- Transform ----------
function transform() {
  const g = game;
  if (g.state !== 'air') return;
  sfx.transform();
  emit(g.pos, 25, 10, 0x2ec4b6, 4);
  if (g.mode === 'kayak') {
    awardSpin();
    g.mode = 'glider';
    const hs = Math.hypot(g.vel.x, g.vel.z);
    g.speed = Math.max(g.vel.length(), 22);
    g.pitch = Math.max(-0.8, Math.min(0.35, Math.atan2(g.vel.y, hs)));
    if (hs > 1) g.yaw = Math.atan2(-g.vel.x, -g.vel.z);
    if (g.leftLipAt !== null && !g.lipBonus) {
      g.lipBonus = true;
      const dtl = g.time - g.leftLipAt;
      if (dtl < 0.45) { addScore(1000, 'PERFECT TRANSFORM', 'gold'); bumpCombo(); sfx.perfect(); }
      else if (dtl < 1.0) { addScore(500, 'GREAT TRANSFORM', 'green'); bumpCombo(); }
      else if (dtl < 2.0) { addScore(200, 'Transform'); }
    }
  } else {
    g.mode = 'kayak';
    g.vel.copy(fwd(g.yaw, g.pitch)).multiplyScalar(g.speed);
    g.spin = 0;
    g.toKayakAt = g.time;
  }
}

function awardSpin() {
  const g = game;
  const turns = Math.floor(Math.abs(g.spin) / (Math.PI * 2) + 0.15);
  if (turns > 0) {
    addScore(300 * turns, turns > 1 ? `${turns * 360} SPIN` : '360 SPIN', 'green');
    bumpCombo();
    sfx.trick();
  }
  const rem = Math.abs(angDiff(g.spin, 0));
  g.spin = 0;
  return rem;
}

// ---------- Physics per state ----------
function updateWater(dt, lake) {
  const g = game;
  const s = -g.pos.z;
  const target = input.brake ? 8 : (lake ? (input.paddle ? 16 : 6) : 20 + (input.paddle ? 10 : 0)) + (g.boost > 0 ? 18 : 0);
  g.speed += (target - g.speed) * (g.speed < target ? 0.9 : 0.6) * dt;
  g.yaw -= input.steer * 1.9 * dt;
  if (!lake) g.yaw += angDiff(riverYaw(s), g.yaw) * 0.8 * dt;
  const f = fwd(g.yaw);
  g.pos.x += f.x * g.speed * dt;
  g.pos.z += f.z * g.speed * dt;
  const ns = -g.pos.z;
  g.boost -= dt; g.bumpCd -= dt; g.rockCd -= dt;

  if (!lake) {
    g.pos.y = waterY(ns);
    // Banks
    const off = g.pos.x - cx(ns);
    const lim = RIVER_HALF - 1.2;
    if (Math.abs(off) > lim) {
      g.pos.x = cx(ns) + Math.sign(off) * lim;
      g.yaw += angDiff(riverYaw(ns), g.yaw) * 0.5;
      if (g.bumpCd <= 0) { g.speed *= 0.8; g.bumpCd = 0.4; sfx.bump(); shake = 0.3; emit(g.pos, 10, 6); }
    }
    // Rocks
    for (const r of features.rocks) {
      if (Math.abs(r.s - ns) > 5) continue;
      const rx = cx(r.s) + r.off, rz = -r.s;
      const dx = g.pos.x - rx, dz = g.pos.z - rz;
      const d = Math.hypot(dx, dz);
      if (d < r.r + 0.9 && g.rockCd <= 0) {
        g.rockCd = 0.6;
        g.speed *= 0.35;
        g.mult = 1;
        g.pos.x = rx + (dx / (d || 1)) * (r.r + 1);
        g.pos.z = rz + (dz / (d || 1)) * (r.r + 1);
        shake = 0.6;
        sfx.bump();
        emit(g.pos, 20, 8);
        popup('OUCH! combo lost', 'red');
      }
    }
    // Gates
    for (const gt of features.gates) {
      if (!gt.hit && g.prevS < gt.s && ns >= gt.s) {
        gt.hit = true;
        if (Math.abs(g.pos.x - (cx(gt.s) + gt.off)) < gt.w) { addScore(150, 'GATE', 'green'); bumpCombo(); sfx.gate(); }
        else popup('Missed gate');
      }
    }
    // Rapids
    for (const rp of features.rapids) {
      if (ns > rp.s - 1 && ns < rp.s + rp.len && Math.abs(g.pos.x - (cx(ns) + rp.off)) < 4.5) {
        if (g.boost < 0.5) { popup('RAPIDS!', 'blue'); sfx.gate(); }
        g.boost = 1.3;
      }
    }
    // Ramps
    for (const rp of features.ramps) {
      if (Math.abs(ns - rp.s) < 2.5 && Math.abs(g.pos.x - (cx(rp.s) + rp.off)) < 2.3) {
        g.state = 'air';
        g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed);
        g.vel.y = 9 + g.speed * 0.18;
        g.pos.y += 1.5;
        sfx.jump();
        popup('AIR! hold ← → to spin');
        return;
      }
    }
    // Waterfall lip
    if (ns >= RIVER_END) {
      g.state = 'air';
      g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed + 6);
      g.vel.y = 3;
      g.leftLipAt = g.time;
      sfx.jump();
      return;
    }
    if (g.speed > 14 && Math.random() < 0.4) emit(new THREE.Vector3(g.pos.x - f.x * 2.5, g.pos.y + 0.3, g.pos.z - f.z * 2.5), 1, 3, 0xffffff, 2);
  } else {
    g.pos.y = LAKE.y;
    if (lakeDist(g.pos.x, ns) > 0.98) {
      // Shoreline: push back toward the middle
      const dir = new THREE.Vector3(LAKE.x - g.pos.x, 0, -LAKE.s - g.pos.z).normalize();
      g.pos.addScaledVector(dir, 1.5);
      if (g.bumpCd <= 0) { g.speed *= 0.6; g.bumpCd = 0.4; sfx.bump(); }
    }
    if (ns >= FINISH_S) { sfx.perfect(); endRun(true); return; }
  }
  g.score += g.speed * dt * 2;
}

function updateAir(dt) {
  const g = game;
  g.vel.y -= G * dt;
  g.pos.addScaledVector(g.vel, dt);
  g.spin += -input.steer * 7 * dt;
  touchdown();
}

function updateGlider(dt) {
  const g = game;
  let target = GLIDE_BASE_PITCH + input.pitch * 0.5;
  if (g.speed < STALL_SPEED) {
    target = Math.min(target, -0.45);
    if (!g.stallShown) { popup('STALL! dive for speed', 'red'); g.stallShown = true; }
  } else g.stallShown = false;
  g.pitch += (target - g.pitch) * 2.5 * dt;
  const accel = -G * Math.sin(g.pitch) * 0.9 - 0.0022 * g.speed * g.speed;
  g.speed = Math.min(95, Math.max(5, g.speed + accel * dt));
  g.yaw -= input.steer * 1.3 * dt;
  g.vel.copy(fwd(g.yaw, g.pitch)).multiplyScalar(g.speed);
  const s = -g.pos.z;
  for (const th of features.thermals) {
    if (Math.hypot(g.pos.x - th.x, s - th.s) < th.radius) {
      g.vel.y += 16;
      if (!th.shown) { popup('THERMAL ↑', 'gold'); th.shown = true; setTimeout(() => (th.shown = false), 1500); }
    }
  }
  g.pos.addScaledVector(g.vel, dt);
  // Barrel roll trick
  if ((input.rollL || input.rollR) && g.rollT <= 0) { g.rollT = 0.7; g.rollDir = input.rollL ? 1 : -1; }
  if (g.rollT > 0) {
    g.rollT -= dt;
    g.roll = g.rollDir * (1 - Math.max(0, g.rollT) / 0.7) * Math.PI * 2;
    if (g.rollT <= 0) { g.roll = 0; addScore(400, 'BARREL ROLL', 'green'); bumpCombo(); sfx.trick(); }
  }
  touchdown();
}

function touchdown() {
  const g = game;
  const s = -g.pos.z;
  // Back on the river (after a ramp jump)
  if (s < RIVER_END && g.pos.y <= waterY(s)) {
    g.pos.y = waterY(s);
    g.pos.x = cx(s) + Math.max(-RIVER_HALF + 1.2, Math.min(RIVER_HALF - 1.2, g.pos.x - cx(s)));
    g.speed = Math.hypot(g.vel.x, g.vel.z);
    if (g.mode === 'glider') { g.mode = 'kayak'; g.speed *= 0.4; popup('Belly flop!', 'red'); g.mult = 1; }
    const rem = awardSpin();
    if (rem > 1.0) { g.speed *= 0.5; popup('Sketchy landing', 'red'); }
    sfx.splash();
    emit(g.pos, 25, 8);
    g.state = 'water';
    return;
  }
  // Splashdown on the lake
  if (inLake(g.pos.x, s) && g.pos.y <= LAKE.y) {
    g.pos.y = LAKE.y;
    g.speed = Math.min(40, Math.hypot(g.vel.x, g.vel.z));
    if (g.mode === 'glider') {
      g.mode = 'kayak';
      g.speed *= 0.4;
      g.mult = 1;
      popup('Belly flop! Switch to kayak before you hit the water', 'red');
    } else {
      const rem = awardSpin();
      if (g.toKayakAt !== null && g.time - g.toKayakAt < 2.0 && rem < 1.0) { addScore(1000, 'PERFECT SPLASHDOWN', 'gold'); bumpCombo(); sfx.perfect(); }
      else addScore(300, 'Splashdown', 'blue');
    }
    sfx.splash();
    emit(g.pos, 60, 14, 0xffffff, 12);
    g.state = 'lake';
    return;
  }
  // Plunge pool under the falls
  if (Math.hypot(g.pos.x - POOL.x, s - POOL.s) < POOL.r && g.pos.y <= VALLEY_Y) {
    sfx.splash();
    emit(g.pos, 80, 14, 0xffffff, 16);
    crash('TOOK THE PLUNGE!');
    return;
  }
  if (g.pos.y <= groundH(g.pos.x, g.pos.z) + 0.3) crash('WIPEOUT!');
}

// Rings can be flown through in either mode
function checkRings() {
  const g = game;
  const s = -g.pos.z;
  for (const r of features.rings) {
    if (r.hit || !(g.prevS < r.s && s >= r.s)) continue;
    if (Math.hypot(g.pos.x - r.x, g.pos.y - r.y) < r.radius + 0.5) {
      r.hit = true;
      r.mesh.visible = false;
      addScore(250, 'RING', 'gold');
      bumpCombo();
      sfx.ring();
      emit(g.pos, 30, 10, 0xffd60a, 6);
    }
  }
}

// ---------- Main update ----------
function update(dt) {
  pollInput();
  if (window.__ekForce) Object.assign(input, window.__ekForce);

  if (phase === 'title') {
    if (input.start) startRun();
  } else if (phase === 'over') {
    if (input.restart || input.start) startRun();
  } else if (phase === 'countdown') {
    if (input.restart) { startRun(); return; }
    const before = Math.ceil(countdown);
    countdown -= dt;
    if (Math.ceil(countdown) !== before && countdown > 0) sfx.beep(false);
    if (countdown <= 0) { phase = 'play'; sfx.beep(true); popup('GO!', 'gold big'); }
  } else if (phase === 'play') {
    if (input.restart) { startRun(); return; }
    const g = game;
    g.time += dt;
    if (input.transform) transform();
    if (g.state === 'water') updateWater(dt, false);
    else if (g.state === 'lake') updateWater(dt, true);
    else if (g.mode === 'glider') updateGlider(dt);
    else updateAir(dt);
    if (phase === 'play') {
      checkRings();
      g.prevS = -g.pos.z;
      g.recT += dt;
      if (g.recT >= 0.05) { g.recT = 0; recordFrame(); }
    }
  }
}

function recordFrame() {
  const g = game;
  const b = craft.userData.body;
  g.rec.push([
    +g.time.toFixed(2), +g.pos.x.toFixed(2), +g.pos.y.toFixed(2), +g.pos.z.toFixed(2),
    +craft.rotation.y.toFixed(3), +b.rotation.x.toFixed(3), +b.rotation.z.toFixed(3), g.mode === 'glider' ? 1 : 0,
  ]);
}

// ---------- Visual sync ----------
function syncVisuals(dt, t) {
  const g = game;
  if (!g) return;
  const ud = craft.userData;
  craft.visible = phase !== 'over' || craft.visible;
  craft.position.copy(g.pos);
  const onWater = g.state !== 'air';
  craft.position.y += onWater ? 0.35 + Math.sin(t * 6) * 0.08 : 0;
  craft.rotation.y = g.yaw + (g.mode === 'kayak' && g.state === 'air' ? g.spin : 0);
  let pitch = 0, roll = 0;
  if (g.mode === 'glider') { pitch = g.pitch; roll = -input.steer * 0.6 + g.roll; }
  else if (g.state === 'water') { pitch = -Math.atan(0.15); roll = input.steer * 0.25; }
  else if (g.state === 'air') pitch = Math.max(-0.8, Math.min(0.6, Math.atan2(g.vel.y, Math.hypot(g.vel.x, g.vel.z)))) * 0.7;
  ud.body.rotation.x += (pitch - ud.body.rotation.x) * Math.min(1, dt * 8);
  ud.body.rotation.z = g.mode === 'glider' && g.rollT > 0 ? roll : ud.body.rotation.z + (roll - ud.body.rotation.z) * Math.min(1, dt * 8);
  g.wing += ((g.mode === 'glider' ? 1 : 0) - g.wing) * Math.min(1, dt * 12);
  ud.wings.scale.setScalar(Math.max(0.001, g.wing));
  ud.paddle.visible = g.wing < 0.5;
  ud.paddle.rotation.z = Math.sin(t * (input.paddle ? 12 : 6)) * 0.5;
  ud.paddle.rotation.y = Math.sin(t * (input.paddle ? 12 : 6) + 1) * 0.3;

  // Shadow on whatever is below
  const s = -g.pos.z;
  let below = groundH(g.pos.x, g.pos.z);
  if (s < RIVER_END && Math.abs(g.pos.x - cx(s)) < RIVER_HALF) below = waterY(s);
  if (inLake(g.pos.x, s)) below = LAKE.y;
  shadow.position.set(g.pos.x, below + 0.15, g.pos.z);
  const hgt = g.pos.y - below;
  shadow.visible = craft.visible && hgt < 80;
  shadow.material.opacity = 0.35 * Math.max(0, 1 - hgt / 80);

  // Ghost
  ghostCraft.visible = false;
  if (best && best.frames && best.frames.length && phase === 'play') {
    const fr = best.frames;
    let i = Math.min(fr.length - 1, Math.floor(g.time / 0.05));
    while (i > 0 && fr[i][0] > g.time) i--;
    while (i < fr.length - 1 && fr[i + 1][0] <= g.time) i++;
    if (g.time <= fr[fr.length - 1][0]) {
      const a = fr[i], b = fr[Math.min(fr.length - 1, i + 1)];
      const k = b[0] > a[0] ? (g.time - a[0]) / (b[0] - a[0]) : 0;
      ghostCraft.visible = true;
      ghostCraft.position.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k + 0.3, a[3] + (b[3] - a[3]) * k);
      ghostCraft.rotation.y = a[4];
      ghostCraft.userData.body.rotation.set(a[5], 0, a[6]);
      ghostCraft.userData.wings.scale.setScalar(a[7] ? 1 : 0.001);
      ghostCraft.userData.paddle.visible = !a[7];
    }
  }

  // Camera
  const glider = g.mode === 'glider';
  const fh = fwd(g.yaw);
  const dist = glider ? 13 : 9.5, height = glider ? 4.5 : 3.6;
  const want = new THREE.Vector3(g.pos.x - fh.x * dist, g.pos.y + height, g.pos.z - fh.z * dist);
  const camGround = groundH(want.x, want.z) + 1.5;
  if (want.y < camGround) want.y = camGround;
  const k = 1 - Math.exp(-dt * 6);
  camPos.lerp(want, phase === 'over' ? k * 0.3 : k);
  const look = new THREE.Vector3(g.pos.x + fh.x * 8, g.pos.y + 1.2, g.pos.z + fh.z * 8);
  camLook.lerp(look, k * 1.5);
  camera.position.copy(camPos);
  if (shake > 0) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    shake = Math.max(0, shake - dt * 2);
  }
  camera.lookAt(camLook);
  const sp = g.state === 'air' && !glider ? g.vel.length() : g.speed;
  camera.fov += ((68 + Math.min(30, sp * 0.3)) - camera.fov) * k;
  camera.updateProjectionMatrix();

  // HUD
  hud.score.textContent = Math.round(g.score).toLocaleString();
  hud.mult.textContent = `x${g.mult.toFixed(1)}`;
  hud.mult.className = g.mult > 1 ? 'hot' : '';
  hud.speed.textContent = `${Math.round(sp * 3.6)} km/h`;
  hud.time.textContent = `${g.time.toFixed(1)}s`;
  hud.mode.textContent = glider ? 'GLIDER' : 'KAYAK';
  hud.mode.className = glider ? 'glider' : 'kayak';
  let prompt = '';
  if (phase === 'play') {
    const pad = input.usingPad;
    const btn = pad ? 'A' : 'SPACE';
    if (g.state === 'air' && !glider && g.leftLipAt !== null) prompt = `${btn} → GLIDER!`;
    else if (glider && s > 1080 && !inLake(g.pos.x, s + 40)) prompt = 'Line up with the lake →';
    else if (glider && s > 1080) prompt = `${btn} → KAYAK just before splashdown!`;
    else if (g.state === 'water' && s > RIVER_END - 80) prompt = 'Waterfall ahead! Get ready to transform';
  }
  hud.prompt.textContent = prompt;
  hud.count.textContent = phase === 'countdown' ? Math.ceil(countdown) : '';

  // Sound
  if (phase === 'play') setAmbience(onWater ? Math.min(1, g.speed / 25) : 0, Math.min(1, sp / 60), sp);
}

// ---------- Loop ----------
newRun();
let last = performance.now();
let tSec = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  step(dt);
  requestAnimationFrame(frame);
}
function step(dt, render = true) {
  tSec += dt;
  update(dt);
  syncVisuals(dt, tSec);
  updateParticles(dt);
  world.update(tSec, camera, dt);
  if (render) renderer.render(scene, camera);
}
if (!new URLSearchParams(location.search).has('manual')) requestAnimationFrame(frame);

$('restartBtn').addEventListener('click', () => startRun());
hud.title.addEventListener('click', () => startRun());
hud.results.addEventListener('click', () => startRun());

// Test hook: lets automated checks step the game without real time
window.__ek = { step, get game() { return game; }, get phase() { return phase; }, startRun, features };
