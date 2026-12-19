// Procedural audio with WebAudio: surface sounds, sound effects and a music
// loop, so the game needs no audio files.
let ctx, master, sfxBus, musicBus, noiseBuf;
let loops = {};
let muted = false;
try { muted = localStorage.getItem('extreme-kayak-muted') === '1'; } catch { /* storage blocked */ }

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.6;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);
  sfxBus = ctx.createGain();
  sfxBus.connect(master);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0.22;
  musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  loops = {
    water: loop('lowpass', 600, 1),
    hiss: loop('highpass', 2500, 1),       // snow carving
    scrape: loop('bandpass', 4200, 8),     // bobsled runners on ice
    rumble: loop('bandpass', 260, 2),      // rollerblade on asphalt
    surf: loop('lowpass', 380, 0.7),       // ocean
    wind: loop('bandpass', 900, 1),
  };
  // A whine for the rollerblade wheels
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.value = 200;
  const og = ctx.createGain();
  og.gain.value = 0;
  o.connect(og).connect(sfxBus);
  o.start();
  loops.whine = { f: o.frequency, g: og };
}

function loop(type, freq, q) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  src.playbackRate.value = 0.7 + Math.random() * 0.6;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = 0;
  src.connect(f).connect(g).connect(sfxBus);
  src.start();
  return { f: f.frequency, g };
}

export function isMuted() { return muted; }
export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem('extreme-kayak-muted', muted ? '1' : '0'); } catch { /* storage blocked */ }
  if (master) master.gain.setTargetAtTime(muted ? 0 : 0.6, ctx.currentTime, 0.05);
  return muted;
}

// surface: water | snow | ice | road | ocean | air | null
export function setAmbience(surface, speed, airSpeed) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const k = Math.min(1, speed / 30);
  const lv = {
    water: surface === 'water' ? 0.35 * k + 0.05 : 0,
    hiss: surface === 'snow' ? 0.22 * k : 0,
    scrape: surface === 'ice' ? 0.18 * k : 0,
    rumble: surface === 'road' ? 0.5 * k : 0,
    surf: surface === 'ocean' ? 0.45 : 0,
    wind: Math.min(1, airSpeed / 60) * 0.25,
    whine: surface === 'road' ? 0.025 * k : 0,
  };
  for (const [name, v] of Object.entries(lv)) loops[name].g.gain.setTargetAtTime(v, t, 0.12);
  loops.wind.f.setTargetAtTime(400 + airSpeed * 18, t, 0.1);
  loops.whine.f.setTargetAtTime(120 + speed * 9, t, 0.1);
  loops.scrape.f.setTargetAtTime(3000 + speed * 40, t, 0.1);
}
export function silenceAmbience() {
  if (!ctx) return;
  for (const l of Object.values(loops)) l.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
}

function tone(freq, dur, type = 'square', vol = 0.2, slideTo = null, when = 0, bus = sfxBus) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function burst(dur, freq, vol = 0.4, when = 0, bus = sfxBus, type = 'lowpass') {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (type === 'lowpass') f.frequency.exponentialRampToValueAtTime(80, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(bus);
  src.start(t, Math.random());
  src.stop(t + dur + 0.02);
}

export const sfx = {
  transform: () => { tone(220, 0.25, 'sawtooth', 0.1, 880); burst(0.3, 3000, 0.18); tone(1400, 0.08, 'square', 0.05, null, 0.18); },
  perfect: () => { tone(660, 0.12, 'square', 0.1); tone(990, 0.12, 'square', 0.1, null, 0.08); tone(1320, 0.25, 'square', 0.1, null, 0.16); },
  ring: () => { tone(1200, 0.18, 'triangle', 0.2, 1800); tone(1800, 0.15, 'triangle', 0.1, null, 0.06); },
  gate: () => tone(880, 0.12, 'triangle', 0.15),
  bump: () => { burst(0.25, 800, 0.5); tone(90, 0.15, 'sine', 0.3, 50); },
  crash: () => { burst(0.9, 1500, 0.7); tone(120, 0.6, 'sawtooth', 0.2, 40); },
  splash: () => { burst(0.7, 2500, 0.5); burst(0.4, 5000, 0.2, 0.05, sfxBus, 'highpass'); },
  land: () => { burst(0.2, 900, 0.45); tone(70, 0.18, 'sine', 0.4, 40); },
  jump: () => tone(300, 0.15, 'triangle', 0.15, 600),
  trick: () => { tone(520, 0.12, 'square', 0.08, 1040); tone(780, 0.15, 'square', 0.08, 1560, 0.08); },
  bail: () => { tone(400, 0.4, 'sawtooth', 0.12, 90); burst(0.4, 1200, 0.4); },
  flow: (n) => { for (let i = 0; i < Math.min(n, 5); i++) tone(523 * Math.pow(1.122, i * 2), 0.1, 'square', 0.07, null, i * 0.05); },
  whoosh: () => burst(0.5, 1800, 0.25, 0, sfxBus, 'bandpass'),
  beep: (hi) => tone(hi ? 880 : 440, 0.15, 'square', 0.12),
  finish: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'square', 0.1, null, i * 0.12)); },
};

// ---------- Music: a driving four-bar loop ----------
const BPM = 138;
const STEP = 60 / BPM / 4; // sixteenth note
// A minor -> F -> C -> G
const BASS = [45, 41, 48, 43];
const CHORDS = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]];
const LEAD = [
  [69, 0, 72, 0, 76, 0, 72, 0, 74, 0, 72, 0, 69, 0, 67, 0],
  [65, 0, 69, 0, 72, 0, 69, 0, 72, 0, 74, 0, 72, 0, 69, 0],
  [67, 0, 72, 0, 76, 0, 79, 0, 76, 0, 72, 0, 76, 0, 77, 0],
  [79, 0, 77, 0, 74, 0, 71, 0, 74, 0, 79, 0, 83, 0, 81, 0],
];
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
let musicOn = false, nextTime = 0, step = 0, timer = null, intensity = 1;

function scheduleStep(i, t) {
  const bar = Math.floor(i / 16) % 4, s = i % 16;
  const when = t - ctx.currentTime;
  // Kick on the beat, snare on 2 and 4, hats on off-beats
  if (s % 4 === 0) tone(150, 0.18, 'sine', 0.55, 45, when, musicBus);
  if (s === 4 || s === 12) burst(0.14, 3500, 0.22, when, musicBus, 'highpass');
  if (s % 2 === 1) burst(0.04, 8000, 0.08, when, musicBus, 'highpass');
  // Bass: eighth notes with an octave bounce
  if (s % 2 === 0) tone(mtof(BASS[bar] + (s % 4 === 2 ? 12 : 0)), STEP * 1.8, 'sawtooth', 0.14, null, when, musicBus);
  // Chord stabs
  if (s === 0 || s === 6 || s === 10) for (const n of CHORDS[bar]) tone(mtof(n), STEP * 1.5, 'square', 0.025, null, when, musicBus);
  // Lead only when things are intense
  const ln = LEAD[bar][s];
  if (ln && intensity > 0.5) tone(mtof(ln), STEP * 1.7, 'triangle', 0.07, null, when, musicBus);
}

function tick() {
  if (!ctx || !musicOn) return;
  while (nextTime < ctx.currentTime + 0.15) {
    scheduleStep(step, nextTime);
    nextTime += STEP;
    step++;
  }
}

export function startMusic() {
  if (!ctx || musicOn) return;
  musicOn = true;
  nextTime = ctx.currentTime + 0.05;
  step = 0;
  timer = setInterval(tick, 30);
}
export function stopMusic() {
  musicOn = false;
  clearInterval(timer);
}
export function setMusicIntensity(v) { intensity = v; }
