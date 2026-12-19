import * as THREE from 'three';
import './style.css';
import {
  cx, trackYaw, trackY, groundH, buildFeatures, inLake, lakeDist, section, halfWidth, surfaceAt, baseY,
  RIVER_END, LAKE, POOL, FINISH_S, VALLEY_Y, ROAD_START, ROAD_END, SNOW_START, SNOW_Y, PAR_TIME, MODE_FOR,
} from './course.js';
import { buildWorld } from './world.js';
import { makeCraft } from './models.js';
import { input, pollInput } from './input.js';
import { initAudio, setAmbience, sfx } from './audio.js';

// ---------- Tuning ----------
const G = 25;                 // gravity
const GLIDE_BASE_PITCH = -0.14;
const STALL_SPEED = 16;
const MODE_LABEL = { kayak: 'KAYAK', glider: 'GLIDER', ski: 'SKIS', wheels: 'WHEELS' };
const MODE_IDX = { kayak: 0, glider: 1, ski: 2, wheels: 3 };
const MODES = ['kayak', 'glider', 'ski', 'wheels'];
// Handling per ground surface: cruise speed, extra speed when pushing, steering rate, how hard the track pulls you along
const HANDLING = {
  water: { base: 20, push: 10, steer: 1.9, align: 0.8, brake: 8 },
  snow: { base: 33, push: 8, steer: 2.5, align: 0.25, brake: 10 },
  road: { base: 36, push: 12, steer: 1.8, align: 0.7, brake: 14 },
  lake: { base: 6, push: 10, steer: 1.9, align: 0, brake: 3 },
};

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
const parts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.25, vertexColors: true, transparent: true, opacity: 0.9 }));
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
const BEST_KEY = 'extreme-kayak-best-v2';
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
  for (const t of features.thermals) t.shown = false;
  const s = 0;
  game = {
    mode: 'kayak',          // kayak | glider
    state: 'ground',        // ground | air | lake
    pos: new THREE.Vector3(cx(s), trackY(s), -s),
    vel: new THREE.Vector3(),
    speed: 0,
    yaw: trackYaw(s),
    pitch: 0,               // glider flight-path angle
    spin: 0,                // kayak air spin trick angle
    roll: 0, rollT: 0, rollDir: 1,
    look: { wing: 0, ski: 0, wheels: 0 },
    fromGlider: false, switchBonus: false, wrongShown: false, wheelRot: 0,
    score: 0, mult: 1,
    time: 0,
    boost: 0, bumpCd: 0, rockCd: 0,
    leftLipAt: null, lipBonus: false,
    toGroundAt: null,
    stallShown: false,
    rec: [], recT: 0,
    prevS: s,
  };
  shake = 0;
  craft.visible = true;
  for (const k of ['wings', 'skis', 'wheels']) craft.userData[k].scale.setScalar(0.001);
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
// One button. In the air it swaps between the glider and the ground mode that
// fits what is below you. On the ground it switches to the mode the surface
// ahead needs (skis -> wheels where the snow meets the road).
function groundModeAhead() {
  const g = game;
  const f = fwd(g.yaw);
  for (const d of [0, 15, 30, 50, 75, 100]) {
    const surf = surfaceAt(g.pos.x + f.x * d, -(g.pos.z + f.z * d));
    if (surf) return MODE_FOR[surf];
  }
  return 'kayak';
}

function transform() {
  const g = game;
  if (g.state === 'air') {
    sfx.transform();
    emit(g.pos, 25, 10, 0x2ec4b6, 4);
    const ahead = groundModeAhead();
    if (g.mode !== 'glider' && ahead !== g.mode) {
      // Mid-air swap between ground modes, e.g. wheels -> kayak over the lake
      awardSpin();
      g.mode = ahead;
      g.toGroundAt = g.time;
      g.fromGlider = true;
    } else if (g.mode !== 'glider') {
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
      g.mode = groundModeAhead();
      g.vel.copy(fwd(g.yaw, g.pitch)).multiplyScalar(g.speed);
      g.spin = 0;
      g.toGroundAt = g.time;
      g.fromGlider = true;
    }
    return;
  }
  // On the ground or lake
  const s = -g.pos.z;
  let want = g.state === 'lake' ? 'kayak' : MODE_FOR[section(s)] || g.mode;
  // Switching early for the surface just ahead is allowed (and is how you nail the line)
  if (g.state === 'ground' && want === g.mode) {
    const nextSurf = section(s + 25);
    if (nextSurf) want = MODE_FOR[nextSurf];
  }
  if (want === g.mode) return;
  g.mode = want;
  g.wrongShown = false;
  sfx.transform();
  emit(g.pos, 20, 8, 0x2ec4b6, 4);
  if (!g.switchBonus && want === 'wheels') {
    g.switchBonus = true;
    const d = Math.abs(s - ROAD_START);
    if (d < 8) { addScore(600, 'PERFECT SWITCH', 'gold'); bumpCombo(); sfx.perfect(); }
    else if (d < 25) { addScore(250, 'GOOD SWITCH', 'green'); }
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
function updateGround(dt, lake) {
  const g = game;
  const s = -g.pos.z;
  const surf = lake ? 'lake' : section(s);
  if (!surf) { g.state = 'air'; g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed); return; }
  const H = HANDLING[surf];
  const need = lake ? 'kayak' : MODE_FOR[surf];
  const early = !lake && MODE_FOR[section(s + 25)] === g.mode; // switched a moment early for the next surface
  const wrong = g.mode !== need && !early;
  if (wrong && !g.wrongShown) {
    g.wrongShown = true;
    popup(`Wrong gear! ${input.usingPad ? 'A' : 'SPACE'} → ${MODE_LABEL[need]}`, 'red');
  }
  let target = input.brake ? H.brake : H.base + (input.paddle ? H.push : 0);
  if (g.boost > 0) target += 18;
  if (wrong) target = Math.min(target, 10);
  g.speed += (target - g.speed) * (g.speed < target ? 0.9 : (wrong ? 2.5 : 0.6)) * dt;
  g.yaw -= input.steer * H.steer * dt;
  if (!lake) g.yaw += angDiff(trackYaw(s), g.yaw) * H.align * dt;
  const f = fwd(g.yaw);
  g.pos.x += f.x * g.speed * dt;
  g.pos.z += f.z * g.speed * dt;
  const ns = -g.pos.z;
  g.boost -= dt; g.bumpCd -= dt; g.rockCd -= dt;

  if (lake) {
    g.pos.y = LAKE.y;
    if (lakeDist(g.pos.x, ns) > 0.98) {
      const dir = new THREE.Vector3(LAKE.x - g.pos.x, 0, -LAKE.s - g.pos.z).normalize();
      g.pos.addScaledVector(dir, 1.5);
      if (g.bumpCd <= 0) { g.speed *= 0.6; g.bumpCd = 0.4; sfx.bump(); }
    }
    if (ns >= FINISH_S) { sfx.perfect(); endRun(true); return; }
    g.score += g.speed * dt * 2;
    return;
  }

  // Ends of sections
  if (surf === 'water' && ns >= RIVER_END) {
    g.state = 'air';
    g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed + 6);
    g.vel.y = 3;
    g.leftLipAt = g.time;
    sfx.jump();
    return;
  }
  if (surf === 'road' && ns >= ROAD_END) {
    g.state = 'air';
    g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed);
    g.vel.y = 6 + g.speed * 0.05;
    sfx.jump();
    popup('BIG AIR!', 'gold');
    return;
  }
  if (!section(ns)) { g.state = 'air'; g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed); return; }
  g.pos.y = trackY(ns);

  // Edges: river banks, snow banks, guard rails
  const off = g.pos.x - cx(ns);
  const lim = halfWidth(ns) - 1.2;
  if (Math.abs(off) > lim) {
    g.pos.x = cx(ns) + Math.sign(off) * lim;
    g.yaw += angDiff(trackYaw(ns), g.yaw) * 0.5;
    if (g.bumpCd <= 0) { g.speed *= surf === 'road' ? 0.85 : 0.8; g.bumpCd = 0.4; sfx.bump(); shake = 0.3; emit(g.pos, 10, 6, surf === 'road' ? 0xffd60a : 0xffffff); }
  }
  // Obstacles
  for (const ob of features.obstacles) {
    if (Math.abs(ob.s - ns) > 5) continue;
    const rx = cx(ob.s) + ob.off, rz = -ob.s;
    const dx = g.pos.x - rx, dz = g.pos.z - rz;
    const d = Math.hypot(dx, dz);
    if (d < ob.r + 0.9 && g.rockCd <= 0) {
      g.rockCd = 0.6;
      g.speed *= ob.kind === 'cone' ? 0.7 : 0.35;
      g.mult = 1;
      g.pos.x = rx + (dx / (d || 1)) * (ob.r + 1);
      g.pos.z = rz + (dz / (d || 1)) * (ob.r + 1);
      shake = 0.6;
      sfx.bump();
      emit(g.pos, 20, 8, ob.kind === 'cone' ? 0xff7b00 : 0xffffff);
      popup(ob.kind === 'cone' ? 'Cone! combo lost' : 'OUCH! combo lost', 'red');
    }
  }
  // Gates and slalom flags
  for (const gt of features.gates) {
    if (!gt.hit && g.prevS < gt.s && ns >= gt.s) {
      gt.hit = true;
      if (Math.abs(g.pos.x - (cx(gt.s) + gt.off)) < gt.w) { addScore(150, gt.kind === 'flag' ? 'SLALOM' : 'GATE', 'green'); bumpCombo(); sfx.gate(); }
      else popup(gt.kind === 'flag' ? 'Missed flag' : 'Missed gate');
    }
  }
  // Speed boosts
  for (const bp of features.boosts) {
    if (ns > bp.s - 1 && ns < bp.s + bp.len && Math.abs(g.pos.x - (cx(ns) + bp.off)) < bp.w) {
      if (g.boost < 0.5) { popup(bp.kind === 'pad' ? 'BOOST!' : 'RAPIDS!', 'blue'); sfx.gate(); }
      g.boost = 1.3;
    }
  }
  // Ramps and kickers
  for (const rp of features.ramps) {
    if (Math.abs(ns - rp.s) < 2.5 && Math.abs(g.pos.x - (cx(rp.s) + rp.off)) < rp.w) {
      g.state = 'air';
      g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed);
      g.vel.y = rp.power + g.speed * 0.15;
      g.pos.y += 1.5;
      sfx.jump();
      popup('AIR! hold ← → to spin');
      return;
    }
  }
  // Spray and carving
  if (!wrong && g.speed > 14 && Math.random() < 0.4) {
    const col = surf === 'road' ? 0x8a8a8a : 0xffffff;
    emit(new THREE.Vector3(g.pos.x - f.x * 2.5, g.pos.y + 0.3, g.pos.z - f.z * 2.5), 1, 3, col, 2);
  }
  if (surf === 'snow' && !wrong && Math.abs(input.steer) > 0.5 && g.speed > 20) {
    g.score += Math.abs(input.steer) * g.speed * dt * 1.5; // carving points
    if (Math.random() < 0.8) emit(new THREE.Vector3(g.pos.x, g.pos.y + 0.3, g.pos.z), 2, 8, 0xffffff, 4);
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

function land(surf) {
  const g = game;
  const need = MODE_FOR[surf];
  const lake = inLake(g.pos.x, -g.pos.z);
  g.speed = Math.min(lake ? 40 : 90, Math.hypot(g.vel.x, g.vel.z));
  g.wrongShown = false;
  if (g.mode === 'glider') {
    g.mode = need;
    g.speed *= 0.4;
    g.mult = 1;
    popup(`Belly flop! Switch to ${MODE_LABEL[need]} before you land`, 'red');
  } else {
    const rem = awardSpin();
    if (g.mode !== need) {
      g.speed *= 0.5;
    } else if (g.fromGlider) {
      const word = surf === 'water' ? 'SPLASHDOWN' : 'LANDING';
      if (g.time - g.toGroundAt < 2.0 && rem < 1.0) { addScore(1000, `PERFECT ${word}`, 'gold'); bumpCombo(); sfx.perfect(); }
      else addScore(300, word[0] + word.slice(1).toLowerCase(), 'blue');
    } else if (rem > 1.0) {
      g.speed *= 0.5;
      popup('Sketchy landing', 'red');
    }
  }
  g.fromGlider = false;
  if (surf === 'water') { sfx.splash(); emit(g.pos, lake ? 60 : 25, lake ? 14 : 8, 0xffffff, lake ? 12 : 6); }
  else { sfx.bump(); emit(g.pos, 25, 8, surf === 'snow' ? 0xffffff : 0x8a8a8a, 5); }
  g.state = lake ? 'lake' : 'ground';
}

function touchdown() {
  const g = game;
  const s = -g.pos.z;
  if (inLake(g.pos.x, s) && g.pos.y <= LAKE.y) { g.pos.y = LAKE.y; land('water'); return; }
  const sec = section(s);
  const ty = trackY(s);
  if (sec) {
    const off = g.pos.x - cx(s);
    const hw = halfWidth(s);
    // The river is forgiving (you drop between the banks); snow and road need you on them
    if (sec === 'water' || Math.abs(off) <= hw + 1) {
      if (g.pos.y <= ty) {
        g.pos.y = ty;
        g.pos.x = cx(s) + Math.max(-hw + 1.2, Math.min(hw - 1.2, off));
        land(sec);
      }
      return;
    }
  }
  if (Math.hypot(g.pos.x - POOL.x, s - POOL.s) < POOL.r && g.pos.y <= VALLEY_Y) {
    sfx.splash();
    emit(g.pos, 80, 14, 0xffffff, 16);
    crash('TOOK THE PLUNGE!');
    return;
  }
  if (g.pos.y <= groundH(g.pos.x, g.pos.z) + 0.3) crash(sec === 'road' ? 'OFF THE ROAD!' : 'WIPEOUT!');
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
    if (g.state === 'ground') updateGround(dt, false);
    else if (g.state === 'lake') updateGround(dt, true);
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
    +craft.rotation.y.toFixed(3), +b.rotation.x.toFixed(3), +b.rotation.z.toFixed(3), MODE_IDX[g.mode],
  ]);
}

// ---------- Visual sync ----------
function syncVisuals(dt, t) {
  const g = game;
  if (!g) return;
  const ud = craft.userData;
  craft.visible = phase !== 'over' || craft.visible;
  craft.position.copy(g.pos);
  const grounded = g.state !== 'air';
  const surf = g.state === 'lake' ? 'lake' : section(-g.pos.z);
  const onWater = grounded && (surf === 'water' || surf === 'lake');
  const lift = { kayak: 0.35, ski: 0.5, wheels: 0.8 }[g.mode] || 0.35;
  craft.position.y += grounded ? lift + (onWater ? Math.sin(t * 6) * 0.08 : 0) : 0;
  craft.rotation.y = g.yaw + (g.mode !== 'glider' && g.state === 'air' ? g.spin : 0);
  let pitch = 0, roll = 0;
  if (g.mode === 'glider') { pitch = g.pitch; roll = -input.steer * 0.6 + g.roll; }
  else if (g.state === 'ground') {
    pitch = -Math.atan(surf === 'snow' ? 0.3 : surf === 'road' ? 0.08 : 0.15);
    roll = input.steer * (g.mode === 'ski' ? -0.45 : g.mode === 'wheels' ? -0.12 : 0.25); // skis lean into the carve
  }
  else if (g.state === 'air') pitch = Math.max(-0.8, Math.min(0.6, Math.atan2(g.vel.y, Math.hypot(g.vel.x, g.vel.z)))) * 0.7;
  ud.body.rotation.x += (pitch - ud.body.rotation.x) * Math.min(1, dt * 8);
  ud.body.rotation.z = g.mode === 'glider' && g.rollT > 0 ? roll : ud.body.rotation.z + (roll - ud.body.rotation.z) * Math.min(1, dt * 8);
  const lk = g.look, kk = Math.min(1, dt * 12);
  lk.wing += ((g.mode === 'glider' ? 1 : 0) - lk.wing) * kk;
  lk.ski += ((g.mode === 'ski' ? 1 : 0) - lk.ski) * kk;
  lk.wheels += ((g.mode === 'wheels' ? 1 : 0) - lk.wheels) * kk;
  ud.wings.scale.setScalar(Math.max(0.001, lk.wing));
  ud.skis.scale.setScalar(Math.max(0.001, lk.ski));
  ud.wheels.scale.setScalar(Math.max(0.001, lk.wheels));
  g.wheelRot -= (g.state === 'ground' ? g.speed : 0) / 0.55 * dt;
  for (const w of ud.wheelSpin) w.rotation.x = g.wheelRot;
  ud.paddle.visible = g.mode === 'kayak' && lk.wing < 0.5;
  ud.paddle.rotation.z = Math.sin(t * (input.paddle ? 12 : 6)) * 0.5;
  ud.paddle.rotation.y = Math.sin(t * (input.paddle ? 12 : 6) + 1) * 0.3;

  // Shadow on whatever is below
  const s = -g.pos.z;
  let below = groundH(g.pos.x, g.pos.z);
  if (section(s) && Math.abs(g.pos.x - cx(s)) < halfWidth(s)) below = trackY(s);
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
      const gm = MODES[a[7]] || 'kayak', gu = ghostCraft.userData;
      gu.wings.scale.setScalar(gm === 'glider' ? 1 : 0.001);
      gu.skis.scale.setScalar(gm === 'ski' ? 1 : 0.001);
      gu.wheels.scale.setScalar(gm === 'wheels' ? 1 : 0.001);
      gu.paddle.visible = gm === 'kayak';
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
  hud.mode.textContent = MODE_LABEL[g.mode];
  hud.mode.className = g.mode;
  let prompt = '';
  if (phase === 'play') {
    const btn = input.usingPad ? 'A' : 'SPACE';
    const groundSurf = g.state === 'lake' ? 'lake' : g.state === 'ground' ? section(s) : null;
    const need = groundSurf === 'lake' ? 'kayak' : MODE_FOR[groundSurf];
    if (groundSurf && need && g.mode !== need) prompt = `${btn} → ${MODE_LABEL[need]}!`;
    else if (g.state === 'air' && !glider && g.leftLipAt !== null && !g.lipBonus) prompt = `${btn} → GLIDER!`;
    else if (g.state === 'air' && !glider && groundModeAhead() !== g.mode) prompt = `${btn} → ${MODE_LABEL[groundModeAhead()]} before you land!`;
    else if (glider) {
      const ahead = groundModeAhead();
      const hgt2 = g.pos.y - (trackY(s + 30) ?? (inLake(g.pos.x, s + 30) ? LAKE.y : baseY(s)));
      if (s > SNOW_START - 200 && s < SNOW_START && g.pos.y < SNOW_Y + 8) prompt = 'Too low! Climb over the ridge ↓';
      else if (hgt2 < 30 && surfaceAt(g.pos.x, s + 30)) prompt = `${btn} → ${MODE_LABEL[ahead]} just before you land!`;
    } else if (g.state === 'ground' && section(s) === 'water' && s > RIVER_END - 80) prompt = 'Waterfall ahead! Get ready to transform';
    else if (g.state === 'ground' && g.mode === 'ski' && s > ROAD_START - 60) prompt = `Road ahead! ${btn} → WHEELS at the line`;
    else if (g.state === 'ground' && section(s) === 'road' && s > ROAD_END - 120) prompt = 'Big jump ahead! Splash down in the lake';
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
