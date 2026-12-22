// Alle Töne und die Musik entstehen direkt im Browser (keine Audiodateien).
let ctx, master, music, engine, engineGain, beat, depth, filter, noiseBuf, musicTimer, step = 0, next = 0, song = 0;
export const audio = { on: true, musicOn: true, motorOn: true };

export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
  music = ctx.createGain(); music.gain.value = 0.16; music.connect(master);
  // Motor: tiefes, weiches Blubbern (ein dumpfer Ton, der im Takt an- und abschwillt)
  engine = ctx.createOscillator(); engine.type = 'triangle'; engine.frequency.value = 55;
  filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 220;
  engineGain = ctx.createGain(); engineGain.gain.value = 0;
  const thump = ctx.createGain(); thump.gain.value = 0.55;
  beat = ctx.createOscillator(); beat.frequency.value = 9;
  depth = ctx.createGain(); depth.gain.value = 0.45;
  beat.connect(depth); depth.connect(thump.gain); beat.start();
  engine.connect(filter); filter.connect(thump); thump.connect(engineGain); engineGain.connect(master); engine.start();
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  musicTimer = setInterval(schedule, 120);
  if (ctx.state === 'suspended') ctx.resume();
}

function tone(f, dur, o = {}) {
  if (!ctx) return;
  const t = o.at ?? ctx.currentTime + (o.delay ?? 0);
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = o.type ?? 'triangle';
  osc.frequency.setValueAtTime(f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol ?? 0.25, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g); g.connect(o.out ?? master);
  osc.start(t); osc.stop(t + dur + 0.02);
}
function noise(dur, freq, vol, at, out) {
  if (!ctx) return;
  const t = at ?? ctx.currentTime;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(out ?? master); s.start(t); s.stop(t + dur);
}

export function play(name) {
  if (!ctx || !audio.on) return;
  const seq = (notes, len, o = {}) => notes.forEach((f, i) => tone(f, len * 1.6, { ...o, delay: i * len }));
  switch (name) {
    case 'click': tone(660, 0.06, { vol: 0.12 }); break;
    case 'coin': seq([988, 1319], 0.06, { type: 'square', vol: 0.09 }); break;
    case 'checkpoint': seq([523, 784], 0.1); break;
    case 'finish': seq([523, 659, 784, 1047, 784, 1047], 0.11); break;
    case 'star': seq([1047, 1568], 0.08); break;
    case 'flip': seq([659, 880, 1175], 0.07, { type: 'square', vol: 0.12 }); break;
    case 'crash': noise(0.35, 400, 0.8); tone(160, 0.35, { to: 40, type: 'sawtooth' }); break;
    case 'land': noise(0.12, 180, 0.6); break;
    case 'boing': tone(180, 0.3, { to: 700 }); break;
    case 'splash': noise(0.5, 1400, 0.5); break;
    case 'water': noise(0.8, 2600, 0.2); break;
    case 'buy': seq([784, 988, 1319], 0.09); break;
    case 'siren': [0, 0.5].forEach(d => { tone(622, 0.24, { delay: d, type: 'square', vol: 0.08 }); tone(466, 0.24, { delay: d + 0.25, type: 'square', vol: 0.08 }); }); break;
    case 'roar': noise(0.7, 140, 0.9); tone(110, 0.7, { to: 60, type: 'sawtooth', vol: 0.3 }); break;
  }
}

// Nur beim Gasgeben hörbar, sonst still
export function setEngine(rpm, throttle, on, pitch = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  engine.frequency.setTargetAtTime((50 + rpm * 38) * pitch, t, 0.08);
  beat.frequency.setTargetAtTime((8 + rpm * 13) * pitch, t, 0.1);
  filter.frequency.setTargetAtTime(180 + rpm * 220, t, 0.1);
  engineGain.gain.setTargetAtTime(on && throttle && audio.on && audio.motorOn ? 0.11 : 0, t, throttle ? 0.06 : 0.15);
}

// Eigene kleine Melodien je Welt: [Grundton, Tempo, Tonfolge (Halbtöne, null = Pause), Bass]
const SONGS = {
  desert: [196, 132, [0, null, 3, 5, 7, null, 5, 3, 0, null, -2, 0, 3, null, null, null], [0, -5, -2, -5]],
  unicorn: [262, 100, [7, 12, 16, null, 14, 12, 9, null, 11, 14, 19, null, 16, null, null, null], [0, -3, -7, -5]],
  snow: [247, 92, [0, 7, 12, 14, 15, null, 12, null, 10, 14, 17, null, 15, null, null, null], [0, -4, -2, -5]],
  fire: [220, 126, [0, 0, 5, null, 7, 5, 9, null, 12, 9, 7, 5, 7, null, null, null], [0, 5, 7, 0]],
  police: [175, 118, [0, 3, 0, 6, 7, null, 6, 3, 0, 3, 5, 3, 0, null, -2, null], [0, 0, 5, 3]],
  ambulance: [233, 96, [4, 7, 9, null, 7, 4, 2, null, 4, 9, 7, null, 2, null, null, null], [0, -3, 5, 7]],
  beach: [262, 112, [0, 4, 7, 9, null, 7, 4, null, 5, 9, 12, 9, 7, null, null, null], [0, 5, 7, 5]],
  cave: [147, 84, [0, null, 1, null, 7, null, 6, null, 0, null, 3, 1, 0, null, null, null], [0, 1, 0, -2]],
  roofs: [208, 140, [0, 7, 3, 10, 7, 12, 10, 7, 5, 12, 8, 15, 12, 10, 8, 7], [0, 0, 5, 3]],
  harbor: [220, 104, [0, 4, 7, 7, 9, 7, 4, null, 2, 5, 9, 9, 7, null, null, null], [0, -3, -7, -5]],
  alps: [294, 120, [0, 4, 7, 4, 12, null, 7, null, 5, 9, 7, 4, 2, 4, 0, null], [0, 7, 5, 7]],
};
export function setSong(theme) { song = theme; step = 0; }
function schedule() {
  if (!ctx || ctx.state !== 'running' || !song) return;
  const [root, bpm, mel, bass] = SONGS[song], len = 60 / bpm / 2;
  if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
  while (next < ctx.currentTime + 0.35) {
    if (audio.musicOn && audio.on) {
      const i = step % 64, n = mel[i % 16], lift = i >= 32 && i < 48 ? 5 : 0, f = s => root * 2 ** (s / 12);
      if (n != null) tone(f(n + lift + (i >= 48 ? 12 : 0)), len * 1.7, { at: next, vol: 0.28, out: music });
      if (i % 4 === 0) tone(f(bass[Math.floor(i / 16) % 4] + lift - 12), len * 3.4, { at: next, vol: 0.45, type: 'sine', out: music });
      if (i % 4 === 2) noise(0.04, 6000, 0.25, next, music);
    }
    next += len; step++;
  }
}
