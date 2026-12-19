import * as THREE from 'three';
import './style.css';
import {
  cx, cxCurve, trackYaw, trackY, groundH, buildFeatures, section, halfWidth, surfaceAt, surfaceY,
  chuteProfile, chuteSlope, oceanY, baseY,
  RIVER_END, POOL, FINISH_S, VALLEY_Y, ROAD_END, SNOW_START, SNOW_Y, BOB_HALF,
  OCEAN_START, PAR_TIME, MODE_FOR, SWITCH_LINES, SECTIONS,
} from './course.js';
import { buildWorld } from './world.js';
import { makeCraft } from './models.js';
import { input, pollInput } from './input.js';
import {
  initAudio, setAmbience, silenceAmbience, sfx, startMusic, setMusicIntensity, toggleMute, isMuted,
} from './audio.js';

// ---------- Tuning ----------
const G = 25;                 // gravity
const GLIDE_BASE_PITCH = -0.14;
const STALL_SPEED = 16;
const MODES = ['kayak', 'glider', 'ski', 'wheels', 'bobsled', 'surf'];
const MODE_IDX = Object.fromEntries(MODES.map((m, i) => [m, i]));
const MODE_LABEL = { kayak: 'KAYAK', glider: 'GLIDER', ski: 'SKIS', wheels: 'ROLLERBLADE', bobsled: 'BOBSLED', surf: 'SURF' };
const GRAB_NAME = { kayak: 'PADDLE GRAB', ski: 'MUTE GRAB', wheels: 'METHOD GRAB', bobsled: 'SLED GRAB', surf: 'INDY GRAB' };
// Handling per ground surface: cruise speed, extra speed when pushing, steering rate, how hard the track pulls you along
const HANDLING = {
  water: { base: 20, push: 10, steer: 1.9, align: 0.8, brake: 8 },
  snow: { base: 33, push: 8, steer: 2.5, align: 0.25, brake: 10 },
  road: { base: 36, push: 12, steer: 1.8, align: 0.7, brake: 14 },
  ocean: { base: 22, push: 8, steer: 2.0, align: 0.15, brake: 8 },
};
const GRADES = [['S', 55000], ['A', 40000], ['B', 25000], ['C', 0]];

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

const lines = document.getElementById('speedlines');
const lctx = lines.getContext('2d');
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  lines.width = innerWidth; lines.height = innerHeight;
}
addEventListener('resize', resize);
resize();

const features = buildFeatures();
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
const PMAX = 800;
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
const tmpColor = new THREE.Color();
function emit(p, n, spread, color = 0xffffff, up = 6) {
  tmpColor.set(color);
  for (let k = 0; k < n; k++) {
    const i = pNext; pNext = (pNext + 1) % PMAX;
    pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
    pCol[i * 3] = tmpColor.r; pCol[i * 3 + 1] = tmpColor.g; pCol[i * 3 + 2] = tmpColor.b;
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
  score: $('score'), mult: $('mult'), flow: $('flow'), speed: $('speed'), time: $('time'), best: $('best'),
  mode: $('mode'), prompt: $('prompt'), popups: $('popups'), title: $('title'), results: $('results'),
  count: $('countdown'), banner: $('banner'), trick: $('trick'), flash: $('flash'),
  pause: $('pause'), mute: $('muteBtn'), prog: $('progress'), me: $('progMe'), ghost: $('progGhost'),
};
const FIRST_S = SECTIONS[0].from, LAST_S = SECTIONS[SECTIONS.length - 1].to;
hud.prog.insertAdjacentHTML('afterbegin', SECTIONS.map((sec) =>
  `<div class="seg" style="flex:${sec.to - sec.from};background:${sec.color}" title="${sec.name}"></div>`).join(''));
const progPct = (s) => `${Math.max(0, Math.min(100, ((s - FIRST_S) / (LAST_S - FIRST_S)) * 100))}%`;

function popup(text, cls = '') {
  const d = document.createElement('div');
  d.className = 'popup ' + cls;
  d.textContent = text;
  hud.popups.appendChild(d);
  while (hud.popups.children.length > 4) hud.popups.firstChild.remove();
  setTimeout(() => d.remove(), 1400);
}
function banner(text) {
  hud.banner.textContent = text;
  hud.banner.classList.remove('show');
  void hud.banner.offsetWidth;
  hud.banner.classList.add('show');
}
function flash(color = '#fff') {
  hud.flash.style.background = color;
  hud.flash.classList.remove('show');
  void hud.flash.offsetWidth;
  hud.flash.classList.add('show');
}
function showMute() { hud.mute.textContent = isMuted() ? '🔇 Sound off (M)' : '🔊 Sound on (M)'; }
showMute();

// ---------- Best run + ghost ----------
const BEST_KEY = 'extreme-kayak-best-v3';
let best = null;
try { best = JSON.parse(localStorage.getItem(BEST_KEY)); } catch { best = null; }
function showBest() { hud.best.textContent = best ? `Best ${Math.round(best.score).toLocaleString()}` : 'Best —'; }
showBest();

// ---------- Game state ----------
let game;
let phase = 'title'; // title | countdown | play | paused | over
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
    mode: 'kayak',
    state: 'ground',        // ground | air
    pos: new THREE.Vector3(cx(s), trackY(s), -s),
    vel: new THREE.Vector3(),
    speed: 0,
    yaw: trackYaw(s),
    pitch: 0,               // glider flight-path angle
    air: null,              // current jump's tricks
    roll: 0, rollT: 0, rollDir: 1,
    look: { wing: 0, ski: 0, wheels: 0, sled: 0, board: 0 },
    squash: 0,
    off: 0, offVel: 0, wallRide: false,  // bobsled
    climbVy: 0, prevSurfY: null,         // surfing
    fromGlider: false, lineDone: {}, wrongShown: false, wheelRot: 0,
    score: 0, mult: 1, flow: 0,
    cats: { distance: 0, tricks: 0, gates: 0, transforms: 0, style: 0 },
    time: 0,
    boost: 0, bumpCd: 0, rockCd: 0,
    leftLipAt: null, lipBonus: false,
    toGroundAt: null,
    stallShown: false,
    sectionIdx: -1,
    rec: [], recT: 0,
    prevS: s,
  };
  shake = 0;
  craft.visible = true;
  for (const k of ['wings', 'skis', 'wheels', 'sled', 'board']) craft.userData[k].scale.setScalar(0.001);
  camPos.set(game.pos.x, game.pos.y + 4, game.pos.z + 10);
  hud.results.classList.add('hidden');
}

function addScore(points, label, cls, cat = 'gates') {
  const p = Math.round(points * game.mult);
  game.score += p;
  game.cats[cat] += p;
  if (label) popup(`${label} +${p.toLocaleString()}`, cls);
  return p;
}
function bumpCombo() { game.mult = Math.min(4, game.mult + 0.5); }
// Flow: a chain of perfect transforms, landings and switches
function addFlow() {
  const g = game;
  g.flow++;
  if (g.flow >= 2) {
    addScore(200 * g.flow, `FLOW x${g.flow}`, 'flow', 'transforms');
    sfx.flow(g.flow);
  }
}
function breakFlow() { game.flow = 0; }

const fwd = (yaw, pitch = 0) => new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

function startRun() {
  initAudio();
  startMusic();
  setMusicIntensity(0.3);
  newRun();
  phase = 'countdown';
  countdown = 3;
  hud.title.classList.add('hidden');
  hud.pause.classList.add('hidden');
  sfx.beep(false);
}

function gradeFor(total) { return GRADES.find(([, min]) => total >= min)[0]; }

function endRun(finished, reason) {
  phase = 'over';
  const g = game;
  let timeBonus = 0;
  if (finished) {
    timeBonus = Math.max(0, Math.round((PAR_TIME - g.time) * 50));
    g.score += timeBonus;
  }
  const total = Math.round(g.score);
  const isBest = !best || total > best.score;
  if (isBest) {
    best = { score: total, frames: g.rec, finished };
    try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch { /* storage full or blocked */ }
    showBest();
  }
  const rows = [
    ['Distance & speed', g.cats.distance],
    ['Tricks', g.cats.tricks],
    ['Gates, flags & rings', g.cats.gates],
    ['Transforms & flow', g.cats.transforms],
    ['Style (carves, wall rides, surfing)', g.cats.style],
  ];
  if (finished) rows.push([`Time bonus (${g.time.toFixed(1)}s)`, timeBonus]);
  const grade = finished ? gradeFor(total) : '–';
  hud.results.innerHTML = `
    <h2>${finished ? 'FINISH!' : reason || 'WIPEOUT!'}</h2>
    <div class="grade g${grade}">${grade}</div>
    <div class="big">${total.toLocaleString()}</div>
    <table class="breakdown">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${Math.round(v).toLocaleString()}</td></tr>`).join('')}</table>
    ${isBest ? '<div class="newbest">New best! Your ghost will race you next time.</div>' : `<div>Best ${best.score.toLocaleString()} · race its ghost next run</div>`}
    <div class="hint">Press <b>R</b> / <b>Space</b> / <b>A</b> or click to go again</div>`;
  hud.results.classList.remove('hidden');
  silenceAmbience();
  setMusicIntensity(0.3);
  if (finished) sfx.finish();
}

function crash(reason) {
  sfx.crash();
  emit(game.pos, 80, 20, 0xffffff, 14);
  emit(game.pos, 30, 16, 0xff5a1f, 10);
  shake = 1.2;
  flash('#ff4d4d');
  craft.visible = false;
  endRun(false, reason);
}

// ---------- Tricks ----------
function startAir() {
  game.state = 'air';
  game.air = { spin: 0, flip: 0, grabT: 0, t: 0, armed: input.pitch === 0 };
}

function trickNames(a, mode, partial = false) {
  const names = [];
  const fl = Math.floor(Math.abs(a.flip) / (Math.PI * 2) + (partial ? 0 : 0.2));
  if (fl > 0) names.push(`${['', '', 'DOUBLE ', 'TRIPLE '][Math.min(fl, 3)] || ''}${a.flip > 0 ? 'BACKFLIP' : 'FRONTFLIP'}`);
  const sp = Math.floor(Math.abs(a.spin) / (Math.PI * 2) + (partial ? 0 : 0.15));
  if (sp > 0) names.push(`${sp * 360}`);
  if (a.grabT > 0.35) names.push(GRAB_NAME[mode] || 'GRAB');
  return { names, fl, sp };
}

// Score the jump's tricks. Returns true if the landing was clean.
function awardTricks(forgiving = false) {
  const g = game;
  const a = g.air;
  if (!a) return true;
  g.air = null;
  const remS = Math.abs(angDiff(a.spin, 0)), remF = Math.abs(angDiff(a.flip, 0));
  const { names, fl, sp } = trickNames(a, g.mode);
  if (!forgiving && (remS > 0.9 || remF > 0.9)) {
    g.speed *= 0.3;
    g.mult = 1;
    breakFlow();
    shake = 0.7;
    sfx.bail();
    flash('#ff4d4d');
    popup(names.length ? `BAILED ${names.join(' + ')}!` : 'BAILED!', 'red');
    return false;
  }
  if (!names.length) return true;
  let pts = fl * 700 + sp * 300 + (a.grabT > 0.35 ? 200 + 300 * Math.min(1, a.grabT) : 0);
  if (names.length > 1) pts *= 1.5;
  addScore(pts, names.join(' + '), names.length > 1 ? 'gold' : 'green', 'tricks');
  bumpCombo();
  sfx.trick();
  return true;
}

// ---------- Transform ----------
// One button. In the air it swaps to the ground mode the terrain below needs
// (or to the glider). On the ground it switches to the mode the surface ahead
// needs (skis -> bobsled -> rollerblade).
function groundModeAhead() {
  const g = game;
  const f = fwd(g.yaw);
  for (const d of [0, 15, 30, 50, 75, 100]) {
    const surf = surfaceAt(g.pos.x + f.x * d, -(g.pos.z + f.z * d));
    if (surf) return MODE_FOR[surf];
  }
  return g.mode === 'glider' ? 'kayak' : g.mode;
}

function transform() {
  const g = game;
  if (g.state === 'air') {
    sfx.transform();
    emit(g.pos, 25, 10, 0x2ec4b6, 4);
    const ahead = groundModeAhead();
    if (g.mode !== 'glider' && ahead !== g.mode) {
      // Mid-air swap between ground modes, e.g. rollerblade -> surf over the ocean
      g.mode = ahead;
      g.toGroundAt = g.time;
      g.fromGlider = true;
    } else if (g.mode !== 'glider') {
      awardTricks(true);
      g.mode = 'glider';
      const hs = Math.hypot(g.vel.x, g.vel.z);
      g.speed = Math.max(g.vel.length(), 22);
      g.pitch = Math.max(-0.8, Math.min(0.35, Math.atan2(g.vel.y, hs)));
      if (hs > 1) g.yaw = Math.atan2(-g.vel.x, -g.vel.z);
      if (g.leftLipAt !== null && !g.lipBonus) {
        g.lipBonus = true;
        const dtl = g.time - g.leftLipAt;
        if (dtl < 0.45) { addScore(1000, 'PERFECT TRANSFORM', 'gold', 'transforms'); bumpCombo(); addFlow(); sfx.perfect(); flash(); }
        else if (dtl < 1.0) { addScore(500, 'GREAT TRANSFORM', 'green', 'transforms'); bumpCombo(); }
        else if (dtl < 2.0) addScore(200, 'Transform', '', 'transforms');
      }
    } else {
      g.mode = ahead;
      g.vel.copy(fwd(g.yaw, g.pitch)).multiplyScalar(g.speed);
      g.air = { spin: 0, flip: 0, grabT: 0, t: 0, armed: false };
      g.toGroundAt = g.time;
      g.fromGlider = true;
    }
    return;
  }
  // On the ground
  const s = -g.pos.z;
  let want = MODE_FOR[section(s)] || g.mode;
  if (want === g.mode) {
    const nextSurf = section(s + 25);
    if (nextSurf) want = MODE_FOR[nextSurf];
  }
  if (want === g.mode) return;
  g.mode = want;
  g.wrongShown = false;
  sfx.transform();
  emit(g.pos, 20, 8, 0x2ec4b6, 4);
  for (const line of SWITCH_LINES) {
    if (g.lineDone[line] || Math.abs(s - line) > 30 || want !== MODE_FOR[section(line + 1)]) continue;
    g.lineDone[line] = true;
    const d = Math.abs(s - line);
    if (d < 8) { addScore(600, 'PERFECT SWITCH', 'gold', 'transforms'); bumpCombo(); addFlow(); sfx.perfect(); flash(); }
    else if (d < 25) addScore(250, 'GOOD SWITCH', 'green', 'transforms');
  }
}

// ---------- Physics per state ----------
function obstaclesGatesBoostsRamps(ns) {
  const g = game;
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
  for (const gt of features.gates) {
    if (!gt.hit && g.prevS < gt.s && ns >= gt.s) {
      gt.hit = true;
      if (Math.abs(g.pos.x - (cx(gt.s) + gt.off)) < gt.w) { addScore(150, gt.kind === 'flag' ? 'SLALOM' : 'GATE', 'green'); bumpCombo(); sfx.gate(); }
      else popup(gt.kind === 'flag' ? 'Missed flag' : 'Missed gate');
    }
  }
  for (const bp of features.boosts) {
    if (ns > bp.s - 1 && ns < bp.s + bp.len && Math.abs(g.pos.x - (cx(ns) + bp.off)) < bp.w) {
      if (g.boost < 0.5) { popup(bp.kind === 'pad' ? 'BOOST!' : 'RAPIDS!', 'blue'); sfx.whoosh(); }
      g.boost = 1.3;
    }
  }
  for (const rp of features.ramps) {
    if (Math.abs(ns - rp.s) < 2.5 && Math.abs(g.pos.x - (cx(rp.s) + rp.off)) < rp.w) {
      startAir();
      g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed);
      g.vel.y = rp.power + g.speed * 0.15;
      g.pos.y += 1.5;
      sfx.jump();
      popup('AIR! ← → spin · ↑ ↓ flip · Q/E grab');
      return true;
    }
  }
  return false;
}

function wrongGear(surf) {
  const g = game;
  const need = MODE_FOR[surf];
  const early = MODE_FOR[section(-g.pos.z + 25)] === g.mode; // switched a moment early for the next surface
  const wrong = g.mode !== need && !early;
  if (wrong && !g.wrongShown) {
    g.wrongShown = true;
    popup(`Wrong gear! ${input.usingPad ? 'A' : 'SPACE'} → ${MODE_LABEL[need]}`, 'red');
  }
  return wrong;
}

function updateGround(dt) {
  const g = game;
  const s = -g.pos.z;
  const surf = section(s);
  if (!surf) { startAir(); g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed); return; }
  if (surf === 'ice') { updateBob(dt); return; }
  const H = HANDLING[surf];
  const wrong = wrongGear(surf);
  let target = input.brake ? H.brake : H.base + (input.paddle ? H.push : 0);
  if (g.boost > 0) target += 18;
  if (wrong) target = Math.min(target, 10);
  g.speed += (target - g.speed) * (g.speed < target ? 0.9 : (wrong ? 2.5 : 0.6)) * dt;
  g.yaw -= input.steer * H.steer * dt;
  g.yaw += angDiff(trackYaw(s), g.yaw) * H.align * dt;
  const f = fwd(g.yaw);
  g.pos.x += f.x * g.speed * dt;
  g.pos.z += f.z * g.speed * dt;
  const ns = -g.pos.z;
  g.boost -= dt; g.bumpCd -= dt; g.rockCd -= dt;

  if (surf === 'water' && ns >= RIVER_END) {
    startAir();
    g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed + 6);
    g.vel.y = 3;
    g.leftLipAt = g.time;
    sfx.jump();
    return;
  }
  if (surf === 'road' && ns >= ROAD_END) {
    startAir();
    g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed);
    g.vel.y = 6 + g.speed * 0.05;
    sfx.jump();
    popup('BIG AIR!', 'gold');
    return;
  }
  if (!section(ns)) { startAir(); g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed); return; }

  // Edges: river banks, snow banks, guard rails, headlands
  const off = g.pos.x - cx(ns);
  const lim = halfWidth(ns) - 1.2;
  if (Math.abs(off) > lim) {
    g.pos.x = cx(ns) + Math.sign(off) * lim;
    g.yaw += angDiff(trackYaw(ns), g.yaw) * 0.5;
    if (g.bumpCd <= 0) { g.speed *= surf === 'road' ? 0.85 : 0.8; g.bumpCd = 0.4; sfx.bump(); shake = 0.3; emit(g.pos, 10, 6, surf === 'road' ? 0xffd60a : 0xffffff); }
  }

  if (surf === 'ocean') {
    const y = oceanY(g.pos.x, ns, g.time);
    const slope = (oceanY(g.pos.x, ns + 1, g.time) - oceanY(g.pos.x, ns - 1, g.time)) / 2;
    const vy = g.prevSurfY === null ? 0 : (y - g.prevSurfY) / dt;
    g.prevSurfY = y;
    g.pos.y = y;
    if (!wrong) {
      g.speed = Math.max(4, g.speed - slope * G * 0.8 * dt); // gravity along the wave face
      if (slope < -0.08 && g.speed > 18) {
        g.cats.style += g.speed * dt * 3; g.score += g.speed * dt * 3; // riding the face
        if (Math.random() < 0.7) emit(new THREE.Vector3(g.pos.x, y + 0.4, g.pos.z), 2, 6, 0xe0fbfc, 5);
      }
    }
    if (slope > 0) g.climbVy = Math.max(g.climbVy, vy);
    else if (g.climbVy > 4.5) {
      // Popped off the crest
      startAir();
      g.vel.copy(fwd(g.yaw)).multiplyScalar(g.speed);
      g.vel.y = g.climbVy * 1.15 + (input.paddle ? 3 : 0);
      g.climbVy = 0;
      g.prevSurfY = null;
      sfx.jump();
      popup('WAVE AIR!', 'blue');
      return;
    } else g.climbVy = 0;
    if (ns >= FINISH_S) { flash(); endRun(true); return; }
  } else {
    g.pos.y = trackY(ns);
    g.prevSurfY = null;
  }

  if (obstaclesGatesBoostsRamps(ns)) return;

  if (!wrong && g.speed > 14 && Math.random() < 0.4) {
    const col = surf === 'road' ? 0x8a8a8a : 0xffffff;
    emit(new THREE.Vector3(g.pos.x - f.x * 2.5, g.pos.y + 0.3, g.pos.z - f.z * 2.5), 1, 3, col, 2);
  }
  if (surf === 'snow' && !wrong && Math.abs(input.steer) > 0.5 && g.speed > 20) {
    const p = Math.abs(input.steer) * g.speed * dt * 1.5; // carving points
    g.score += p; g.cats.style += p;
    if (Math.random() < 0.8) emit(new THREE.Vector3(g.pos.x, g.pos.y + 0.3, g.pos.z), 2, 8, 0xffffff, 4);
  }
  const dp = g.speed * dt * 2;
  g.score += dp; g.cats.distance += dp;
}

// Bobsled: you ride the chute's banked walls; centrifugal force pushes you up in turns
function updateBob(dt) {
  const g = game;
  let s = -g.pos.z;
  if (g.bobEntry !== true) { g.bobEntry = true; g.off = g.pos.x - cx(s); g.offVel = 0; }
  const wrong = wrongGear('ice');
  let target = input.brake ? 20 : 46 + (input.paddle ? 6 : 0);
  if (wrong) target = 10;
  g.speed += (target - g.speed) * (g.speed < target ? 0.6 : 1.5) * dt;
  s += g.speed * dt;
  const centrifugal = -g.speed * g.speed * cxCurve(s);
  const offAcc = centrifugal - G * chuteSlope(g.off) * 1.2 + input.steer * 18 - 2.5 * g.offVel;
  g.offVel += offAcc * dt;
  g.off += g.offVel * dt;
  g.bumpCd -= dt;
  if (Math.abs(g.off) > BOB_HALF - 0.6) {
    g.off = Math.sign(g.off) * (BOB_HALF - 0.6);
    g.offVel *= -0.3;
    if (g.bumpCd <= 0) { g.speed *= 0.92; g.bumpCd = 0.3; sfx.bump(); shake = 0.35; emit(g.pos, 12, 6, 0xcff4ff); }
  }
  g.pos.set(cx(s) + g.off, trackY(s) + chuteProfile(g.off), -s);
  g.yaw = trackYaw(s) - g.offVel * 0.03;
  // Wall riding earns style points
  const high = Math.abs(g.off) > 5.5 && g.speed > 30 && !wrong;
  if (high) {
    const p = g.speed * dt * 2.5;
    g.score += p; g.cats.style += p;
    if (!g.wallRide) popup('WALL RIDE', 'blue');
    if (Math.random() < 0.6) emit(new THREE.Vector3(g.pos.x, g.pos.y + 0.3, g.pos.z), 2, 5, 0xcff4ff, 3);
  }
  g.wallRide = high;
  const dp = g.speed * dt * 2;
  g.score += dp; g.cats.distance += dp;
  if (section(s) !== 'ice') g.bobEntry = false;
}

function updateAir(dt) {
  const g = game;
  g.vel.y -= G * dt;
  g.pos.addScaledVector(g.vel, dt);
  const a = g.air;
  if (a) {
    a.t += dt;
    if (input.pitch === 0) a.armed = true;
    a.spin += -input.steer * 7 * dt;
    if (a.armed) a.flip += input.pitch * 6.5 * dt;
    if (input.grab) a.grabT += dt;
  }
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
      if (!th.shown) { popup('THERMAL ↑', 'gold'); th.shown = true; }
    }
  }
  g.pos.addScaledVector(g.vel, dt);
  if ((input.rollL || input.rollR) && g.rollT <= 0) { g.rollT = 0.7; g.rollDir = input.rollL ? 1 : -1; sfx.whoosh(); }
  if (g.rollT > 0) {
    g.rollT -= dt;
    g.roll = g.rollDir * (1 - Math.max(0, g.rollT) / 0.7) * Math.PI * 2;
    if (g.rollT <= 0) { g.roll = 0; addScore(400, 'BARREL ROLL', 'green', 'tricks'); bumpCombo(); sfx.trick(); }
  }
  touchdown();
}

function land(surf) {
  const g = game;
  const need = MODE_FOR[surf];
  g.speed = Math.min(surf === 'ocean' ? 45 : 90, Math.hypot(g.vel.x, g.vel.z));
  g.wrongShown = false;
  g.prevSurfY = null;
  g.climbVy = 0;
  g.bobEntry = false;
  g.state = 'ground';
  g.squash = 1;
  if (g.mode === 'glider') {
    g.mode = need;
    g.speed *= 0.4;
    g.mult = 1;
    g.air = null;
    breakFlow();
    popup(`Belly flop! Switch to ${MODE_LABEL[need]} before you land`, 'red');
  } else {
    const clean = awardTricks();
    if (g.mode !== need) {
      g.speed *= 0.5;
    } else if (g.fromGlider && clean) {
      const word = surf === 'water' || surf === 'ocean' ? 'SPLASHDOWN' : 'LANDING';
      if (g.time - g.toGroundAt < 2.0) { addScore(1000, `PERFECT ${word}`, 'gold', 'transforms'); bumpCombo(); addFlow(); sfx.perfect(); flash(); }
      else addScore(300, word[0] + word.slice(1).toLowerCase(), 'blue', 'transforms');
    }
  }
  g.fromGlider = false;
  if (surf === 'water' || surf === 'ocean') { sfx.splash(); emit(g.pos, 40, 12, 0xffffff, 10); }
  else { sfx.land(); emit(g.pos, 25, 8, surf === 'road' ? 0x8a8a8a : 0xffffff, 5); }
  shake = Math.max(shake, 0.25);
}

function touchdown() {
  const g = game;
  const s = -g.pos.z;
  const sec = section(s);
  if (sec) {
    const off = g.pos.x - cx(s);
    const hw = halfWidth(s);
    // The river is forgiving (you drop between the banks); everything else needs you on it
    if (sec === 'water' || Math.abs(off) <= hw + 1) {
      const sy = surfaceY(g.pos.x, s, g.time);
      if (g.pos.y <= sy) {
        g.pos.y = sy;
        if (sec !== 'ocean') g.pos.x = cx(s) + Math.max(-hw + 1.2, Math.min(hw - 1.2, off));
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
function togglePause() {
  if (phase === 'play') { phase = 'paused'; hud.pause.classList.remove('hidden'); silenceAmbience(); }
  else if (phase === 'paused') { phase = 'play'; hud.pause.classList.add('hidden'); }
}

function update(dt) {
  pollInput();
  if (window.__ekForce) Object.assign(input, window.__ekForce);
  if (input.mute) { initAudio(); toggleMute(); showMute(); }

  if (phase === 'title') {
    if (input.start) startRun();
  } else if (phase === 'over') {
    if (input.restart || input.start) startRun();
  } else if (phase === 'paused') {
    if (input.pause || input.start) togglePause();
    else if (input.restart) startRun();
  } else if (phase === 'countdown') {
    if (input.restart) { startRun(); return; }
    const before = Math.ceil(countdown);
    countdown -= dt;
    if (Math.ceil(countdown) !== before && countdown > 0) sfx.beep(false);
    if (countdown <= 0) { phase = 'play'; sfx.beep(true); popup('GO!', 'gold big'); setMusicIntensity(1); }
  } else if (phase === 'play') {
    if (input.restart) { startRun(); return; }
    if (input.pause) { togglePause(); return; }
    const g = game;
    g.time += dt;
    g.squash = Math.max(0, g.squash - dt * 4);
    if (input.transform) transform();
    if (g.state === 'ground') updateGround(dt);
    else if (g.mode === 'glider') updateGlider(dt);
    else updateAir(dt);
    if (phase === 'play') {
      checkRings();
      const s = -g.pos.z;
      let idx = -1;
      SECTIONS.forEach((sec, i) => { if (s >= sec.from) idx = i; });
      if (idx > g.sectionIdx) { g.sectionIdx = idx; if (idx > 0) banner(SECTIONS[idx].name); }
      g.prevS = s;
      g.recT += dt;
      if (g.recT >= 0.05) { g.recT = 0; recordFrame(); }
    }
  }
}

function recordFrame() {
  const g = game;
  const b = craft.userData.body;
  g.rec.push([
    +g.time.toFixed(2), +g.pos.x.toFixed(2), +craft.position.y.toFixed(2), +g.pos.z.toFixed(2),
    +craft.rotation.y.toFixed(3), +b.rotation.x.toFixed(3), +b.rotation.z.toFixed(3), MODE_IDX[g.mode],
  ]);
}

// ---------- Visual sync ----------
function syncVisuals(dt, t) {
  const g = game;
  if (!g) return;
  const ud = craft.userData;
  const s = -g.pos.z;
  const grounded = g.state === 'ground';
  const surf = section(s);
  craft.position.copy(g.pos);
  const lift = { kayak: 0.35, ski: 0.5, wheels: 0.95, bobsled: 0.5, surf: 0.55 }[g.mode] || 0.35;
  craft.position.y += grounded ? lift + (surf === 'water' ? Math.sin(t * 6) * 0.08 : 0) : 0;
  const a = g.air;
  craft.rotation.y = g.yaw + (g.mode !== 'glider' && a ? a.spin : 0);
  let pitch = 0, roll = 0;
  if (g.mode === 'glider') { pitch = g.pitch; roll = -input.steer * 0.6 + g.roll; }
  else if (grounded) {
    if (surf === 'ocean') {
      const sl = (oceanY(g.pos.x, s + 1.5, g.time) - oceanY(g.pos.x, s - 1.5, g.time)) / 3;
      pitch = Math.atan(sl);
      roll = input.steer * -0.4;
    } else if (surf === 'ice') {
      pitch = -Math.atan(0.22);
      roll = -Math.atan(chuteSlope(g.off));
    } else {
      pitch = -Math.atan(surf === 'snow' ? 0.3 : surf === 'road' ? 0.06 : 0.15);
      roll = input.steer * ({ ski: -0.45, wheels: -0.35 }[g.mode] ?? 0.25); // lean into carves
    }
  } else pitch = Math.max(-0.8, Math.min(0.6, Math.atan2(g.vel.y, Math.hypot(g.vel.x, g.vel.z)))) * 0.7;
  if (a && g.mode !== 'glider') pitch += a.flip;
  const kk = Math.min(1, dt * 10);
  ud.body.rotation.x = a && g.mode !== 'glider' ? pitch : ud.body.rotation.x + angDiff(pitch, ud.body.rotation.x) * kk;
  ud.body.rotation.z = g.mode === 'glider' && g.rollT > 0 ? roll : ud.body.rotation.z + (roll - ud.body.rotation.z) * kk;
  // Grab pose: tuck and tilt
  const grabbing = a && input.grab && g.mode !== 'glider';
  ud.body.scale.set(1 + g.squash * 0.15, 1 - g.squash * 0.25 - (grabbing ? 0.15 : 0), 1);
  const lk = g.look, km = Math.min(1, dt * 12);
  for (const [key, mode, part] of [['wing', 'glider', 'wings'], ['ski', 'ski', 'skis'], ['wheels', 'wheels', 'wheels'], ['sled', 'bobsled', 'sled'], ['board', 'surf', 'board']]) {
    lk[key] += ((g.mode === mode ? 1 : 0) - lk[key]) * km;
    ud[part].scale.setScalar(Math.max(0.001, lk[key]));
  }
  g.wheelRot -= (grounded ? g.speed : 0) / 0.34 * dt;
  for (const w of ud.wheelSpin) w.rotation.x = g.wheelRot;
  ud.paddle.visible = (g.mode === 'kayak' || g.mode === 'surf') && lk.wing < 0.5;
  ud.paddle.rotation.z = Math.sin(t * (input.paddle ? 12 : 6)) * 0.5;
  ud.paddle.rotation.y = Math.sin(t * (input.paddle ? 12 : 6) + 1) * 0.3;

  // Shadow
  let below = groundH(g.pos.x, g.pos.z);
  if (surf && Math.abs(g.pos.x - cx(s)) < halfWidth(s)) below = surfaceY(g.pos.x, s, g.time);
  shadow.position.set(g.pos.x, below + 0.15, g.pos.z);
  const hgt = g.pos.y - below;
  shadow.visible = craft.visible && hgt < 80;
  shadow.material.opacity = 0.35 * Math.max(0, 1 - hgt / 80);

  // Ghost
  ghostCraft.visible = false;
  hud.ghost.style.display = 'none';
  if (best && best.frames && best.frames.length && (phase === 'play' || phase === 'paused')) {
    const fr = best.frames;
    let i = Math.min(fr.length - 1, Math.floor(g.time / 0.05));
    while (i > 0 && fr[i][0] > g.time) i--;
    while (i < fr.length - 1 && fr[i + 1][0] <= g.time) i++;
    if (g.time <= fr[fr.length - 1][0]) {
      const fa = fr[i], fb = fr[Math.min(fr.length - 1, i + 1)];
      const k = fb[0] > fa[0] ? (g.time - fa[0]) / (fb[0] - fa[0]) : 0;
      ghostCraft.visible = true;
      ghostCraft.position.set(fa[1] + (fb[1] - fa[1]) * k, fa[2] + (fb[2] - fa[2]) * k, fa[3] + (fb[3] - fa[3]) * k);
      ghostCraft.rotation.y = fa[4];
      ghostCraft.userData.body.rotation.set(fa[5], 0, fa[6]);
      const gm = MODES[fa[7]] || 'kayak', gu = ghostCraft.userData;
      gu.wings.scale.setScalar(gm === 'glider' ? 1 : 0.001);
      gu.skis.scale.setScalar(gm === 'ski' ? 1 : 0.001);
      gu.wheels.scale.setScalar(gm === 'wheels' ? 1 : 0.001);
      gu.sled.scale.setScalar(gm === 'bobsled' ? 1 : 0.001);
      gu.board.scale.setScalar(gm === 'surf' ? 1 : 0.001);
      gu.paddle.visible = gm === 'kayak' || gm === 'surf';
      hud.ghost.style.display = 'block';
      hud.ghost.style.left = progPct(-ghostCraft.position.z);
    }
  }
  hud.me.style.left = progPct(s);

  // Camera
  const glider = g.mode === 'glider';
  const fh = fwd(g.yaw);
  const cam = glider ? [13, 4.5] : g.mode === 'bobsled' && grounded ? [8, 2.8] : !grounded ? [11, 4.2] : [9.5, 3.6];
  const want = new THREE.Vector3(g.pos.x - fh.x * cam[0], g.pos.y + cam[1], g.pos.z - fh.z * cam[0]);
  const camGround = Math.max(groundH(want.x, want.z), surfaceY(want.x, -want.z, g.time) ?? -1e9) + 1.5;
  if (want.y < camGround) want.y = camGround;
  const k = 1 - Math.exp(-dt * 6);
  camPos.lerp(want, phase === 'over' ? k * 0.3 : k);
  const look = new THREE.Vector3(g.pos.x + fh.x * 8, g.pos.y + 1.2, g.pos.z + fh.z * 8);
  camLook.lerp(look, Math.min(1, k * 1.5));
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

  // Speed lines
  lctx.clearRect(0, 0, lines.width, lines.height);
  const amt = phase === 'play' ? Math.max(0, Math.min(1, (sp - 38) / 40)) : 0;
  if (amt > 0) {
    const w = lines.width, h = lines.height, cxs = w / 2, cys = h * 0.45;
    lctx.strokeStyle = `rgba(255,255,255,${0.25 * amt})`;
    lctx.lineWidth = 2;
    lctx.beginPath();
    for (let i = 0; i < 40 * amt; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r0 = Math.max(w, h) * (0.35 + Math.random() * 0.2);
      const r1 = r0 + 60 + Math.random() * 140 * amt;
      lctx.moveTo(cxs + Math.cos(ang) * r0, cys + Math.sin(ang) * r0);
      lctx.lineTo(cxs + Math.cos(ang) * r1, cys + Math.sin(ang) * r1);
    }
    lctx.stroke();
  }

  // HUD
  hud.score.textContent = Math.round(g.score).toLocaleString();
  hud.mult.textContent = `x${g.mult.toFixed(1)}`;
  hud.mult.className = g.mult > 1 ? 'hot' : '';
  hud.flow.textContent = g.flow >= 2 ? `FLOW x${g.flow}` : '';
  hud.speed.textContent = `${Math.round(sp * 3.6)} km/h`;
  hud.time.textContent = `${g.time.toFixed(1)}s`;
  hud.mode.textContent = MODE_LABEL[g.mode];
  hud.mode.className = g.mode;
  hud.trick.textContent = a && g.mode !== 'glider' && phase === 'play' ? trickNames(a, g.mode, true).names.join(' + ') : '';
  let prompt = '';
  if (phase === 'play') {
    const btn = input.usingPad ? 'A' : 'SPACE';
    const need = grounded ? MODE_FOR[surf] : null;
    const early = grounded && MODE_FOR[section(s + 25)] === g.mode;
    if (need && g.mode !== need && !early) prompt = `${btn} → ${MODE_LABEL[need]}!`;
    else if (g.state === 'air' && !glider && g.leftLipAt !== null && !g.lipBonus) prompt = `${btn} → GLIDER!`;
    else if (g.state === 'air' && !glider && groundModeAhead() !== g.mode) prompt = `${btn} → ${MODE_LABEL[groundModeAhead()]} before you land!`;
    else if (glider) {
      const ahead = groundModeAhead();
      const ty = surfaceY(g.pos.x, s + 30, g.time);
      const hgt2 = g.pos.y - (ty ?? baseY(s));
      if (s > SNOW_START - 200 && s < SNOW_START && g.pos.y < SNOW_Y + 8) prompt = 'Too low! Climb over the ridge ↓';
      else if (hgt2 < 30 && surfaceAt(g.pos.x, s + 30)) prompt = `${btn} → ${MODE_LABEL[ahead]} just before you land!`;
    } else if (grounded && surf === 'water' && s > RIVER_END - 80) prompt = 'Waterfall ahead! Get ready to transform';
    else if (grounded) {
      for (const line of SWITCH_LINES) {
        if (s > line - 60 && s < line && !g.lineDone[line]) prompt = `${section(line + 1) === 'ice' ? 'Ice chute' : 'Road'} ahead! ${btn} → ${MODE_LABEL[MODE_FOR[section(line + 1)]]} at the line`;
      }
      if (surf === 'road' && s > ROAD_END - 120) prompt = 'Big jump ahead! Surf mode for the ocean';
      if (surf === 'ocean' && s < OCEAN_START + 60) prompt = 'Ride up the waves to launch, carve down the faces for speed';
    }
  }
  hud.prompt.textContent = prompt;
  hud.count.textContent = phase === 'countdown' ? Math.ceil(countdown) : '';

  if (phase === 'play') setAmbience(grounded ? surf : 'air', grounded ? g.speed : 0, sp);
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
  world.update(tSec, camera, dt, game && phase !== 'title' ? game.time : tSec);
  if (render) renderer.render(scene, camera);
}
if (!new URLSearchParams(location.search).has('manual')) requestAnimationFrame(frame);

$('restartBtn').addEventListener('click', () => startRun());
$('pauseBtn').addEventListener('click', () => togglePause());
hud.mute.addEventListener('click', () => { initAudio(); toggleMute(); showMute(); });
hud.title.addEventListener('click', () => startRun());
hud.results.addEventListener('click', () => startRun());
hud.pause.addEventListener('click', () => togglePause());
addEventListener('blur', () => { if (phase === 'play') togglePause(); });

// Test hook: lets automated checks step the game without real time
window.__ek = { step, get game() { return game; }, get phase() { return phase; }, get best() { return best; }, startRun, features, ghost: ghostCraft, cx, section };
