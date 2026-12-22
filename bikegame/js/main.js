// Menüs, Steuerung, Spielstand und Spielschleife.
import { WORLDS } from './worlds.js';
import { buildLevel, groundY } from './levels.js';
import { createSim, PPM } from './sim.js';
import { View } from './view.js';
import { U, makeRider } from './models.js';
import { makeBikeBody, makeWheel } from './bikes.js';
import { createParent } from './parent.js';
import * as THREE from '../vendor/three.module.min.js';
import { audio, unlock, play, setEngine, setSong } from './audio.js';

const $ = id => document.getElementById(id);
const planck = window.planck;
const buzz = ms => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms); };

// ---- Katalog (wie im iPhone-Spiel) ----
const S_ = (maxSpin, spinAccel, leanAir, maxLeanAir, leanGround = 16, airFloat = 0, pitch = 1) =>
  ({ maxSpin, spinAccel, leanAir, maxLeanAir, leanGround, maxLeanGround: 3.4, airFloat, pitch });
const BIKES = [
  ['flitzer', 'Flitzer', 0, 0, 'Ausgewogen, gut zum Lernen', S_(46, 80, 60, 10.5), 2, 3, 2],
  ['fire', 'Feuerwehr-Bike', 15, 250, 'Wie der Flitzer, mit Blaulicht und Sirene', S_(47, 82, 62, 10.5), 2, 3, 2],
  ['pink', 'Pinke Rakete', 30, 500, 'Etwas schneller, dreht flink in der Luft', S_(49, 86, 70, 11.5, 16, 0, 1.1), 3, 3, 3],
  ['motocross', 'Motocross', 50, 1200, 'Rot-weiß, viel Grip, federt weich', S_(48, 92, 64, 11, 18, 0.12), 3, 4, 4],
  ['dino', 'Dino-Bike', 65, 1600, 'Springt hoch, brüllt am Checkpoint', S_(48, 88, 64, 11, 16, 0.18, 0.85), 3, 3, 4],
  ['chopper', 'Chopper', 80, 2000, 'Schwer und stabil, tiefer Motorsound', S_(50, 80, 46, 8.5, 12, 0, 0.7), 3, 5, 2],
  ['unicorn', 'Einhorn-Bike', 110, 3500, 'Regenbogen-Spur, springt am höchsten', S_(50, 90, 72, 11.5, 16, 0.24, 1.2), 4, 3, 5],
  ['sport', 'Sportbike', 150, 6000, 'Das schnellste, aber nervös', S_(57, 104, 62, 10.5, 14, 0, 1.35), 5, 2, 3],
  ['gold', 'Gold-Dirtbike', 190, 15000, 'Das beste Bike in allem, ganz in Gold', S_(55, 102, 74, 12, 18, 0.16, 1.05), 5, 5, 5],
].map(([id, name, stars, price, blurb, stats, tempo, grip, jump]) => ({ id, name, stars, price, blurb, stats, tempo, grip, jump }));
const HELMETS = [['standard', 'Standard-Helm', 0], ['mx', 'Motocross-Helm', 300], ['cat', 'Katzenohren', 600], ['unicorn', 'Einhorn-Helm', 800],
  ['flames', 'Flammen-Helm', 1200], ['fire', 'Feuerwehr-Helm', 700], ['police', 'Polizei-Helm', 700], ['medic', 'Sanitäter-Helm', 700],
  ['astro', 'Astronauten-Helm', 2000], ['gold', 'Gold-Helm', 5000]].map(([id, name, price]) => ({ id, name, price }));
const OUTFIT_LIST = [['classic', 'Klassik'], ['mx', 'Motocross-Trikot'], ['glitter', 'Einhorn-Fee'], ['space', 'Raumanzug'], ['ninja', 'Ninja'],
  ['jungle', 'Dschungel'], ['ocean', 'Ozean'], ['fire', 'Feuerwehr-Anzug'], ['police', 'Polizei-Anzug'], ['medic', 'Sanitäter-Anzug']]
  .map(([id, name]) => ({ id, name, price: 0 }));

// ---- Spielstand im Browser ----
const KEY = 'bikegame-v1';
const P = { coins: 0, stars: {}, best: {}, own: {}, bike: 'flitzer', helmet: 'standard', outfit: 'classic', last: 0, sound: true, music: true, motor: true };
try { Object.assign(P, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch {} };
audio.on = P.sound; audio.musicOn = P.music; audio.motorOn = P.motor;

const FLAT = [];
WORLDS.forEach((w, wi) => w.plans.forEach((_, i) => FLAT.push({ wi, i, id: `${w.prefix}-${i + 1}` })));
const stars = n => P.stars[FLAT[n].id] || 0;
const unlocked = n => n === 0 || stars(n - 1) > 0 || stars(n) > 0;
const total = () => Object.values(P.stars).reduce((a, b) => a + b, 0);
const bikeInfo = () => BIKES.find(b => b.id === P.bike) ?? BIKES[0];

// ---- Spiel ----
let view, sim, level, index = 0, paused = true, menu = 'levels', rpm = 0;
const keys = {}, touch = {};
let testPilot = false;

function load(n) {
  index = n;
  const f = FLAT[n];
  level = buildLevel(WORLDS[f.wi], f.i);
  view.load(level, { bike: P.bike, helmet: P.helmet, outfit: P.outfit }, n * 131);
  sim = createSim(planck, level, bikeInfo().stats, onEvent);
  view.snapCam = true;
  setSong(level.theme);
  P.last = n; save();
  $('levelName').textContent = `${WORLDS[f.wi].title} ${f.i + 1} · ${level.name}`;
  hud();
}
function restart() { hide(); sim.reset(); view.snapCam = true; paused = false; hud(); }
function start(n) { load(n); hide(); paused = false; $('hints').hidden = false; }

const fmt = t => t.toFixed(1).replace('.', ',') + ' s';
function hud() {
  $('time').textContent = fmt(Math.max(0, sim.elapsed - sim.bonus));
  $('coins').textContent = sim.runCoins;
  const bx = sim.bike.body.getPosition().x * PPM;
  $('progress').style.width = Math.max(0, Math.min(100, (bx - level.startX) / (level.finishX - level.startX) * 100)) + '%';
}
let flashTimer;
function flash(text, small = '') {
  const e = $('flash');
  e.innerHTML = `<b>${text}</b><span>${small}</span>`;
  e.classList.remove('show'); void e.offsetWidth; e.classList.add('show');
}
function toast(text) { const e = $('toast'); e.textContent = text; e.classList.add('show'); clearTimeout(flashTimer); flashTimer = setTimeout(() => e.classList.remove('show'), 1400); }

function onEvent(name, d) {
  if (!view) return;
  const bx = () => d.x * U;
  switch (name) {
    case 'start': $('hints').hidden = true; break;
    case 'coin': play('coin'); view.burst(d.x * U, d.y * U, 6, { color: 0xffe17a, size: 0.07, life: 0.35 }, 1.2); break;
    case 'crash': play('crash'); flash('Hoppla!'); buzz(120); break;
    case 'fall': play('crash'); flash('Hoppla!'); break;
    case 'spawn': view.snapCam = true; break;
    case 'land': play('land'); buzz(15);
      if (d.v < -650) { const p = sim.bike.body.getPosition(); view.burst(p.x * PPM * U, p.y * PPM * U - 0.3, 10, { color: 0xffe17a, size: 0.06, life: 0.4, g: -5 }, 2); }
      break;
    case 'spin': play('star'); break;
    case 'flip': flash(d.flips === 1 ? 'SALTO!' : d.flips === 2 ? 'DOPPEL-SALTO!' : d.flips + '-FACH-SALTO!', `−${d.flips},0 s`); play('flip'); break;
    case 'checkpoint': play(P.bike === 'fire' ? 'siren' : P.bike === 'dino' ? 'roar' : 'checkpoint'); toast('Checkpoint!'); break;
    case 'toast': toast(d.text); break;
    case 'bounce': play('boing'); view.bouncers[d.k].scale.y = 0.4; break;
    case 'bump': play('land'); break;
    case 'loopin': play('boing'); break;
    case 'looped': play('star'); toast('Looping!'); break;
    case 'water': play('water'); break;
    case 'fireout': play('coin'); toast('Brand gelöscht!'); view.burst(bx(), (d.y + 140) * U, 14, { color: 0xb8bec8, size: 0.35, grow: 0.5, life: 1.4 }, 0.8); break;
    case 'helped': play('checkpoint'); toast(level.theme === 'ambulance' ? 'Geholfen!' : 'Gefasst!');
      view.burst(bx(), (d.y + 100) * U, 10, { color: level.theme === 'ambulance' ? 0xff5a8a : 0xffe17a, size: 0.1, life: 0.8 }, 1.3); break;
    case 'wall': play('crash'); toast('Durchbruch!'); view.burst(bx(), (d.y + 60) * U, 40, { color: 0xffffff, size: 0.14, life: 0.9, g: -7 }, 3.5); break;
    case 'avalanche': play('roar'); toast('Lawine! Schnell weiter!'); break;
    case 'splash': play('splash'); view.burst(bx(), d.y * U, 30, { color: level.theme === 'cave' ? 0xff9a1a : 0xcff4ff, size: 0.12, g: -9, life: 0.8 }, 3); break;
    case 'finish': finish(d.time, d.stars); break;
  }
}

function finish(time, got) {
  play('finish'); setEngine(0, 0, false);
  const old = P.best[level.id], best = old == null || time < old;
  if (best) P.best[level.id] = time;
  const before = P.stars[level.id] || 0, fresh = Math.max(0, got - before);
  P.stars[level.id] = Math.max(before, got);
  const reward = sim.runCoins + 20 + 10 * got + 5 * sim.runFlips + 50 * fresh;
  P.coins += reward; save();
  const p = sim.bike.body.getPosition();
  view.burst(level.finishX * U, p.y * PPM * U + 1, 80, { color: [0xff6a1a, 0xffd23f, 0x2ee28a, 0x4fc3ff, 0xc86bff], size: 0.11, life: 2, g: -4 }, 3.5);
  const n = index;
  setTimeout(() => {
    if (index !== n || sim.state !== 'finished' || parent.busy()) return;
    show('result', `
      <h2>Geschafft!</h2>
      <div class="bigstars">${'<i class="on">★</i>'.repeat(got)}${'<i>★</i>'.repeat(3 - got)}</div>
      <p class="time">${fmt(time)} ${best ? '<em>Neue Bestzeit!</em>' : `<small>Bestzeit ${fmt(P.best[level.id])}</small>`}</p>
      <p class="sub">★★★ unter ${fmt(level.star3)} · ★★ unter ${fmt(level.star2)}</p>
      <p class="sub">+${reward} Münzen</p>
      <div class="row">
        <button data-a="levels">Levels</button><button data-a="restart">Nochmal</button>
        ${n + 1 < FLAT.length ? '<button class="primary" data-a="next">Weiter ›</button>' : ''}
      </div>`);
  }, 1000);
}

// ---- Menüs ----
function hide() { menu = null; $('overlay').hidden = true; stopPreview(); }
function show(name, html) {
  menu = name; paused = true;
  setEngine(0, 0, false);
  for (const k in touch) delete touch[k];
  stopPreview();
  $('overlay').className = name;
  $('card').innerHTML = html;
  $('overlay').hidden = false;
}

let worldTab = null;
function levelsMenu(w = worldTab ?? FLAT[index].wi) {
  worldTab = w;
  const first = FLAT.findIndex(f => f.wi === w), W = WORLDS[w];
  const tabs = WORLDS.map((x, i) => {
    const f = FLAT.findIndex(f => f.wi === i), s = x.plans.reduce((a, _, k) => a + stars(f + k), 0);
    return `<button class="tab${i === w ? ' sel' : ''}${unlocked(f) ? '' : ' locked'}" style="--c:${x.color}" data-a="world" data-v="${i}">${unlocked(f) ? '' : '🔒 '}${x.title}<small>★ ${s}/${x.plans.length * 3}</small></button>`;
  }).join('');
  const list = W.plans.map((p, i) => {
    const n = first + i, open = unlocked(n), s = stars(n);
    return `<button class="level${n === index ? ' sel' : ''}" style="--c:${W.color}" data-a="level" data-v="${n}" ${open ? '' : 'disabled'}>
      <b>${open ? i + 1 : '🔒'}</b><span>${p[0]}</span><i>${'★'.repeat(s)}<u>${'★'.repeat(3 - s)}</u></i></button>`;
  }).join('');
  show('levels', `
    <header><h1>STUNT<em>FLITZER</em> 3D</h1><div class="stat">★ ${total()}</div><div class="stat gold">● ${P.coins}</div>
      <button class="primary" data-a="garage">Garage</button></header>
    <nav>${tabs}</nav>
    <div class="grid">${list}</div>
    <footer><button data-a="sound">Ton ${audio.on ? 'an' : 'aus'}</button><button data-a="music">Musik ${audio.musicOn ? 'an' : 'aus'}</button>
      <button data-a="motor">Motor ${audio.motorOn ? 'an' : 'aus'}</button>
      <button data-a="help">So geht's</button><button class="hold" data-hold>🔒 Eltern</button></footer>`);
  $('card').querySelector('.tab.sel')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}

function pause() {
  if (menu || sim.state === 'finished') return;
  play('click');
  show('pause', `<h2>Pause</h2><div class="col">
    <button class="primary" data-a="resume">Weiter</button><button data-a="restart">Neu starten</button><button data-a="levels">Level wählen</button>
    <button data-a="sound">Ton ${audio.on ? 'an' : 'aus'}</button><button data-a="music">Musik ${audio.musicOn ? 'an' : 'aus'}</button>
    <button data-a="motor">Motor ${audio.motorOn ? 'an' : 'aus'}</button></div>`);
}

const help = () => show('pause', `<h2>So geht's</h2>
  <p><b>Gas</b> und <b>Bremse</b> rechts, <b>Kippen</b> links. In der Luft kippen = Salto, jeder Salto zieht 1 Sekunde ab.</p>
  <p>Am Computer: Pfeiltasten oder WASD, P = Pause, R = Neustart.</p>
  <p>Nicht auf dem Kopf landen. Stachelblöcke: vorher dosiert bremsen.</p>
  <p>Eltern: In der Levelauswahl das Schloss gedrückt halten. Dort gibt es den Pausen-Wecker.</p>
  <p>Tipp fürs Handy: im Browser-Menü „Zum Home-Bildschirm“, dann läuft das Spiel wie eine App.</p>
  <button class="primary" data-a="levels">Alles klar</button>`);

// ---- Garage mit drehender 3D-Vorschau ----
let tab = 0, pick = 0, preview = null;
const LISTS = [BIKES, HELMETS, OUTFIT_LIST], SEL = ['bike', 'helmet', 'outfit'];
function stopPreview() { if (preview) { cancelAnimationFrame(preview.raf); preview.r.dispose(); preview.r.forceContextLoss(); preview = null; } }
function garage() {
  const item = LISTS[tab][pick], key = SEL[tab];
  const owns = !item.price || P.own[key + '-' + item.id];
  let action, cls = 'primary', note = '';
  if (P[key] === item.id) { action = 'Ausgewählt ✓'; cls = 'done'; }
  else if (owns) action = tab === 0 ? 'Auswählen' : tab === 1 ? 'Aufsetzen' : 'Anziehen';
  else if (item.stars > total()) { action = `🔒 ab ${item.stars} ★`; cls = 'locked'; note = `Dir fehlen noch ${item.stars - total()} Sterne.`; }
  else { action = `Kaufen · ${item.price}`; if (P.coins < item.price) { cls = 'locked'; note = `Dir fehlen noch ${item.price - P.coins} Münzen.`; } }
  const bar = (n, v) => `<div class="bar"><span>${n}</span>${'<s class="on"></s>'.repeat(v)}${'<s></s>'.repeat(5 - v)}</div>`;
  show('garage', `
    <header><h2>Garage</h2><div class="stat">★ ${total()}</div><div class="stat gold">● ${P.coins}</div><button data-a="levels">Zurück</button></header>
    <nav>${['Motorräder', 'Helme', 'Outfits'].map((n, i) => `<button class="tab${i === tab ? ' sel' : ''}" data-a="gtab" data-v="${i}">${n}</button>`).join('')}</nav>
    <div class="shop">
      <button class="arrow" data-a="gstep" data-v="-1">‹</button>
      <canvas id="preview" width="520" height="360"></canvas>
      <div class="info"><h3>${item.name}</h3><p>${item.blurb ?? (item.price ? item.price + ' Münzen' : 'Gratis')}</p>
        ${tab === 0 ? bar('Tempo', item.tempo) + bar('Grip', item.grip) + bar('Sprung', item.jump) : ''}
        <button class="${cls}" data-a="gbuy">${action}</button><p class="sub">${note}</p></div>
      <button class="arrow" data-a="gstep" data-v="1">›</button>
    </div>`);
  const look = { bike: P.bike, helmet: P.helmet, outfit: P.outfit, [key]: item.id };
  const canvas = $('preview'), r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 520 / 360, 0.1, 20), g = new THREE.Group();
  g.add(makeBikeBody(look.bike), makeRider(look.helmet, look.outfit));
  for (const x of [-0.32, 0.34]) { const w = makeWheel(look.bike, x > 0); w.position.set(x, -0.14, 0); g.add(w); }
  const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(2, 3, 2);
  scene.add(g, new THREE.HemisphereLight(0xffffff, 0x333355, 1.8), sun);
  cam.position.set(0, 0.5, 2.5); cam.lookAt(0, 0.13, 0);
  const spin = () => { g.rotation.y = Math.sin(performance.now() / 1600) * 1.1; r.render(scene, cam); preview.raf = requestAnimationFrame(spin); };
  preview = { r, raf: 0 };
  spin();
}

const ACTIONS = {
  resume: () => { hide(); paused = false; },
  restart,
  levels: () => levelsMenu(),
  next: () => start(Math.min(index + 1, FLAT.length - 1)),
  level: v => start(+v),
  world: v => levelsMenu(+v),
  sound: () => { P.sound = audio.on = !audio.on; save(); menu === 'levels' ? levelsMenu() : (menu = null, pause()); },
  music: () => { P.music = audio.musicOn = !audio.musicOn; save(); menu === 'levels' ? levelsMenu() : (menu = null, pause()); },
  help,
  motor: () => { P.motor = audio.motorOn = !audio.motorOn; save(); menu === 'levels' ? levelsMenu() : (menu = null, pause()); },
  pkey: v => parent.key(v),
  p: v => parent.action(v),
  pwipe: v => parent.wipe(v),
  garage: () => { tab = 0; pick = Math.max(0, BIKES.findIndex(b => b.id === P.bike)); garage(); },
  gtab: v => { tab = +v; pick = Math.max(0, LISTS[tab].findIndex(x => x.id === P[SEL[tab]])); garage(); },
  gstep: v => { pick = (pick + +v + LISTS[tab].length) % LISTS[tab].length; garage(); },
  gbuy: () => {
    const item = LISTS[tab][pick], key = SEL[tab], owns = !item.price || P.own[key + '-' + item.id];
    if (!owns) {
      if ((item.stars || 0) > total() || P.coins < item.price) return;
      P.coins -= item.price; P.own[key + '-' + item.id] = true; play('buy');
    }
    P[key] = item.id; save(); load(index); garage();
  },
};
$('overlay').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]');
  if (!b || b.disabled) return;
  play('click');
  ACTIONS[b.dataset.a](b.dataset.v);
});

// ---- Pausen-Wecker ----
function wipeSave(what) {
  if (what !== 'coins') { P.stars = {}; P.best = {}; P.last = 0; }
  if (what !== 'stars') P.coins = 0;
  if (what === 'all') Object.assign(P, { own: {}, bike: 'flitzer', helmet: 'standard', outfit: 'classic' });
  save(); worldTab = 0; load(P.last);
}
const parent = createParent({ show, leave: () => levelsMenu(), wipe: wipeSave, buzz });
// Schloss 1,2 Sekunden gedrückt halten
let holdTimer;
$('overlay').addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-hold]');
  if (b) { b.classList.add('holding'); holdTimer = setTimeout(() => parent.open(), 1200); }
});
for (const n of ['pointerup', 'pointercancel', 'pointerout']) $('overlay').addEventListener(n, e => {
  clearTimeout(holdTimer); e.target.closest?.('[data-hold]')?.classList.remove('holding');
});

// ---- Steuerung ----
const KEYMAP = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'back', KeyA: 'back', ArrowRight: 'forward', KeyD: 'forward' };
addEventListener('keydown', e => {
  unlock();
  if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = true; if (!menu) e.preventDefault(); }
  if (e.code === 'KeyP' || e.code === 'Escape') menu === 'pause' ? ACTIONS.resume() : pause();
  if (e.code === 'KeyR' && !menu) restart();
});
addEventListener('keyup', e => { if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false; });

const pointers = new Map();
const buttons = [...document.querySelectorAll('[data-c]')];
function updateTouch() {
  for (const k in touch) delete touch[k];
  for (const [x, y] of pointers.values()) for (const b of buttons) {
    const r = b.getBoundingClientRect();
    if (Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2) < r.width * 0.68) touch[b.dataset.c] = true;
  }
  buttons.forEach(b => b.classList.toggle('down', !!touch[b.dataset.c]));
}
const pad = $('pad');
pad.addEventListener('pointerdown', e => { unlock(); pad.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); updateTouch(); e.preventDefault(); });
pad.addEventListener('pointermove', e => { if (pointers.has(e.pointerId)) { pointers.set(e.pointerId, [e.clientX, e.clientY]); updateTouch(); } });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(n, e => { pointers.delete(e.pointerId); updateTouch(); });
addEventListener('pointerdown', unlock);
addEventListener('contextmenu', e => e.preventDefault());
$('pauseBtn').addEventListener('click', pause);
$('restartBtn').addEventListener('click', () => { if (!menu) restart(); });
addEventListener('blur', () => { pointers.clear(); updateTouch(); for (const k in keys) keys[k] = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); setEngine(0, 0, false); } });

// ---- Schleife: fester Takt 1/60 s ----
let last = performance.now(), acc = 0;
function tick(dt) {
  if (paused) return;
  acc = Math.min(acc + dt, 0.1);
  while (acc >= 1 / 60) {
    const c = testPilot ? sim.autopilot() : { gas: keys.gas || touch.gas, brake: keys.brake || touch.brake, back: keys.back || touch.back, forward: keys.forward || touch.forward };
    sim.step(c);
    acc -= 1 / 60;
  }
  const grounded = Math.abs(sim.bike.body.getLinearVelocity().y) < 1;
  const gas = !!(sim.controls.gas && (sim.state === 'running' || sim.state === 'ready'));
  const target = grounded ? Math.max(0.08, Math.abs(sim.bike.rear.getAngularVelocity()) / bikeInfo().stats.maxSpin) : gas ? 1 : 0.35;
  rpm += (target - rpm) * Math.min(1, dt * 6);
  setEngine(rpm, gas ? 1 : 0, sim.state !== 'crashed', bikeInfo().stats.pitch);
  hud();
}
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  tick(dt);
  view.frame(sim, paused ? 0 : dt);
  requestAnimationFrame(frame);
}

try {
  view = new View($('game'));
  addEventListener('resize', () => view.resize());
  load(Math.min(P.last || 0, FLAT.length - 1));
  levelsMenu();
  parent.start();
  requestAnimationFrame(frame);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
} catch (e) {
  console.error(e);
  $('overlay').hidden = false;
  $('card').innerHTML = '<h2>Schade!</h2><p>Dieser Browser kann die 3D-Grafik nicht anzeigen. Bitte mit einem neueren Browser probieren.</p>';
}

// Nur zum Prüfen auf dem eigenen Rechner
if (location.hostname === 'localhost') window.bikegame = {
  start: n => start(n), auto: v => testPilot = v, get sim() { return sim; }, menu: () => levelsMenu(), garage: () => ACTIONS.garage(),
  run(sec) { for (let i = 0; i < sec * 60; i++) sim.step(testPilot ? sim.autopilot() : {}); view.frame(sim, 1 / 60); },
};
