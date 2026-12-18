// Procedural sound effects with WebAudio, so the prototype needs no audio files.
let ctx, master, noiseBuf, water, wind;

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  water = loop('lowpass', 600);
  wind = loop('bandpass', 900);
}

function loop(type, freq) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = 0;
  src.connect(f).connect(g).connect(master);
  src.start();
  return { f, g };
}

export function setAmbience(waterLevel, windLevel, speed) {
  if (!ctx) return;
  const t = ctx.currentTime;
  water.g.gain.setTargetAtTime(waterLevel * 0.35, t, 0.1);
  wind.g.gain.setTargetAtTime(windLevel * 0.25, t, 0.1);
  wind.f.frequency.setTargetAtTime(400 + speed * 18, t, 0.1);
}

function tone(freq, dur, type = 'square', vol = 0.2, slideTo = null) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur);
}

function burst(dur, freq, vol = 0.4) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(80, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur);
}

export const sfx = {
  transform: () => { tone(220, 0.25, 'sawtooth', 0.12, 880); burst(0.3, 3000, 0.2); },
  perfect: () => { tone(660, 0.12, 'square', 0.12); setTimeout(() => tone(990, 0.2, 'square', 0.12), 90); },
  ring: () => tone(1200, 0.18, 'triangle', 0.2, 1800),
  gate: () => tone(880, 0.12, 'triangle', 0.15),
  bump: () => burst(0.25, 800, 0.5),
  crash: () => { burst(0.8, 1500, 0.7); tone(120, 0.6, 'sawtooth', 0.2, 40); },
  splash: () => burst(0.6, 2500, 0.5),
  jump: () => tone(300, 0.15, 'triangle', 0.15, 600),
  trick: () => tone(520, 0.2, 'square', 0.1, 1040),
  beep: (hi) => tone(hi ? 880 : 440, 0.15, 'square', 0.12),
};
