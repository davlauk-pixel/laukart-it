// 3D-Bausteine: alles im Code gebaut, keine fremden Bilder.
import * as THREE from '../vendor/three.module.min.js';

export const U = 0.01;                       // 100 Spielpunkte = 1 Einheit
const mats = new Map();
export function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.05, ...o }));
  return mats.get(key);
}
export const glow = (color, o = {}) => mat(color, { emissive: color, emissiveIntensity: 0.9, ...o });

export function mesh(geo, material, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  if (parent) parent.add(m);
  return m;
}
const G = new Map();
const geo = (key, make) => { if (!G.has(key)) G.set(key, make()); return G.get(key); };
export const boxG = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cylG = (r1, r2, h, s = 12) => geo(`c${r1},${r2},${h},${s}`, () => new THREE.CylinderGeometry(r1, r2, h, s));
export const coneG = (r, h, s = 10) => geo(`k${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
export const sphG = (r, s = 16) => geo(`s${r},${s}`, () => new THREE.SphereGeometry(r, s, Math.max(8, s * 3 / 4 | 0)));
export const torG = (r, t, a = Math.PI * 2, s = 28) => geo(`t${r},${t},${a},${s}`, () => new THREE.TorusGeometry(r, t, 10, s, a));
export const capG = (r, l) => geo(`p${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 4, 10));
export const icoG = (r, d = 0) => geo(`i${r},${d}`, () => new THREE.IcosahedronGeometry(r, d));

/** Stange zwischen zwei Punkten. */
export function rod(parent, material, a, b, r, round = false) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
  const m = new THREE.Mesh(round ? new THREE.CapsuleGeometry(r, len, 4, 10) : new THREE.CylinderGeometry(r, r, len, 10), material);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = true;
  parent.add(m);
  return m;
}

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---- Motorrad ----
export const BIKE_LOOK = {
  flitzer: { paint: 0xff6a1a, trim: 0xffffff, seat: 0x1b1f2a, rim: 0x2b2f36, num: '7' },
  fire: { paint: 0xd62828, trim: 0xffd23f, seat: 0x1b1f2a, rim: 0xc9ced4, num: '112', light: true },
  pink: { paint: 0xff4fb3, trim: 0xb28dff, seat: 0x3a1650, rim: 0xffffff, num: '8' },
  motocross: { paint: 0xe8321e, trim: 0xffffff, seat: 0x15171b, rim: 0x15171b, num: '25' },
  dino: { paint: 0x3fae5a, trim: 0xd9e85a, seat: 0x1f4a2a, rim: 0x2b2f36, num: '5', spikes: true },
  chopper: { paint: 0x23262d, trim: 0xd0d6dd, seat: 0x6a3b1f, rim: 0xd0d6dd, num: '', long: true },
  unicorn: { paint: 0xfdf6ff, trim: 0xff8ad8, seat: 0xb28dff, rim: 0xffc6ee, num: '', horn: true },
  sport: { paint: 0x1f6fff, trim: 0xe8f2ff, seat: 0x0d1526, rim: 0x2b2f36, num: '1', fairing: true },
  gold: { paint: 0xf5c542, trim: 0x15171b, seat: 0x15171b, rim: 0xf5c542, num: '1', shiny: true },
};

export function makeWheel(kind) {
  const L = BIKE_LOOK[kind] ?? BIKE_LOOK.flitzer;
  const g = new THREE.Group();
  const rubber = mat(0x17181c, { roughness: 0.95 }), rim = mat(L.rim, { metalness: 0.6, roughness: 0.35 });
  mesh(torG(0.130, 0.040), rubber, 0, 0, 0, g);
  for (let i = 0; i < 18; i++) {                               // Stollen
    const a = i / 18 * Math.PI * 2;
    mesh(boxG(0.032, 0.026, 0.096), rubber, Math.cos(a) * 0.163, Math.sin(a) * 0.163, 0, g).rotation.z = a;
  }
  mesh(torG(0.098, 0.012), rim, 0, 0, 0, g);
  for (let i = 0; i < 6; i++) mesh(boxG(0.19, 0.012, 0.014), rim, 0, 0, 0, g).rotation.z = i / 6 * Math.PI;
  mesh(cylG(0.032, 0.032, 0.13), mat(0x9aa3ad, { metalness: 0.7, roughness: 0.3 }), 0, 0, 0, g).rotation.x = Math.PI / 2;
  return g;
}

export function makeBikeBody(kind) {
  const L = BIKE_LOOK[kind] ?? BIKE_LOOK.flitzer;
  const g = new THREE.Group();
  const paint = mat(L.paint, L.shiny ? { metalness: 0.85, roughness: 0.25 } : { roughness: 0.3, metalness: 0.2 });
  const trim = mat(L.trim, { roughness: 0.4, metalness: 0.2 });
  const dark = mat(0x22252c, { metalness: 0.4, roughness: 0.5 }), steel = mat(0xbfc6cf, { metalness: 0.85, roughness: 0.25 });
  const rearAxle = [-0.32, -0.14], frontAxle = [0.34, -0.14];
  const head = L.long ? [0.17, 0.17] : [0.21, 0.19];
  for (const z of [-0.065, 0.065]) {
    rod(g, steel, [frontAxle[0], frontAxle[1], z], [head[0], head[1], z], 0.018);
    rod(g, paint, [head[0] + 0.04, head[1] - 0.07, z], [frontAxle[0] - 0.035, frontAxle[1] + 0.09, z], 0.028);
    rod(g, dark, [rearAxle[0], rearAxle[1], z], [-0.03, -0.04, z], 0.022);
  }
  rod(g, dark, [-0.03, -0.05, 0], [head[0] - 0.01, head[1] - 0.05, 0], 0.026);
  rod(g, dark, [-0.03, -0.05, 0], [-0.22, 0.08, 0], 0.022);
  mesh(boxG(0.17, 0.12, 0.13), dark, 0.03, -0.03, 0, g);                       // Motor
  for (let i = 0; i < 4; i++) mesh(boxG(0.13, 0.012, 0.15), steel, 0.04, -0.06 + i * 0.028, 0, g);
  mesh(sphG(0.1), paint, 0.08, 0.1, 0, g).scale.set(1.35, 0.75, 0.85);          // Tank
  mesh(sphG(0.1), trim, 0.09, 0.085, 0, g).scale.set(0.9, 0.28, 0.9);
  rod(g, mat(L.seat, { roughness: 0.9 }), [-0.23, 0.11, 0], [0.0, 0.105, 0], 0.035, true);
  const tail = mesh(boxG(0.18, 0.035, 0.11), paint, -0.29, 0.11, 0, g); tail.rotation.z = -0.3;
  const fender = mesh(torG(0.2, 0.022, 1.25, 12), paint, frontAxle[0], frontAxle[1] + 0.02, 0, g);
  fender.rotation.z = 0.75; fender.scale.z = 2.4;
  const plate = canvasTex(64, 64, c => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#15171b'; c.font = `bold ${L.num.length > 2 ? 28 : 40}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(L.num || '★', 32, 35);
  });
  for (const s of [-1, 1]) {
    mesh(boxG(0.17, 0.1, 0.014), paint, -0.14, 0.035, s * 0.072, g).rotation.z = -0.25;
    const p = mesh(new THREE.PlaneGeometry(0.085, 0.085), new THREE.MeshStandardMaterial({ map: plate }), -0.14, 0.038, s * 0.081, g);
    if (s < 0) p.rotation.y = Math.PI;
  }
  rod(g, steel, [-0.02, -0.075, 0.09], [-0.2, -0.03, 0.09], 0.02);              // Auspuff
  rod(g, steel, [-0.2, -0.03, 0.09], [-0.39, 0.035, 0.09], 0.034, true);
  rod(g, steel, [head[0], head[1], -0.13], [head[0], head[1], 0.13], 0.014);
  for (const z of [-0.13, 0.13]) rod(g, mat(L.seat), [head[0], head[1], z], [head[0] - 0.01, head[1], z * 1.35], 0.02, true);
  mesh(sphG(0.033), glow(0xfff3b0), head[0] + 0.045, head[1] - 0.03, 0, g);
  if (L.light) { g.userData.beacon = mesh(sphG(0.04), glow(0x3d7bff), -0.33, 0.17, 0, g); rod(g, dark, [-0.33, 0.11, 0], [-0.33, 0.16, 0], 0.012); }
  if (L.spikes) for (let i = 0; i < 5; i++) mesh(coneG(0.03, 0.08, 6), trim, 0.13 - i * 0.09, 0.17 - (i > 1 ? 0.025 : 0), 0, g);
  if (L.horn) { mesh(coneG(0.028, 0.16, 8), glow(0xffd96a), head[0] + 0.09, head[1] + 0.07, 0, g).rotation.z = -0.8;
    [0xff5e7e, 0xffb347, 0x7be07b, 0x6bc5ff].forEach((c, i) => mesh(sphG(0.038), mat(c), -0.3 - i * 0.035, 0.12 - i * 0.02, 0, g)); }
  if (L.fairing) { mesh(sphG(0.1), paint, 0.2, 0.08, 0, g).scale.set(0.9, 1.15, 0.9);
    mesh(sphG(0.07), mat(0x9fd4ff, { transparent: true, opacity: 0.65, roughness: 0.1 }), 0.2, 0.19, 0, g).scale.set(0.7, 1, 1); }
  return g;
}

// ---- Fahrer ----
export const OUTFITS = {
  classic: [0x1a2440, 0xff6a1a], mx: [0xd62828, 0xffffff], glitter: [0xfdf3ff, 0xff8ad8], space: [0xe9edf2, 0x4fa3ff],
  ninja: [0x15171b, 0xe53935], jungle: [0x2e7d32, 0xffd23f], ocean: [0x0b5fa5, 0x5ce1e6], fire: [0xe3b230, 0xe2e8ee],
  police: [0x1c3a7a, 0xffd23f], medic: [0xf26a21, 0xe2e8ee],
};
const HELMET_COLOR = { standard: 0x1f6fff, mx: 0xe8321e, cat: 0xff7ac0, unicorn: 0xfdf6ff, flames: 0x17181c, fire: 0xd62828,
  police: 0x1c3a7a, medic: 0xf4f6f8, astro: 0xeef2f7, gold: 0xf5c542 };

/** Ursprung = Ursprung des Motorrads. */
export function makeRider(helmet, outfit) {
  const g = new THREE.Group();
  const [suitC, stripeC] = OUTFITS[outfit] ?? OUTFITS.classic;
  const suit = mat(suitC), stripe = mat(stripeC), boot = mat(0x1b1d22), skin = mat(0xf0b48a);
  const hip = [-0.11, 0.17], sh = [0.01, 0.36];
  for (const s of [-1, 1]) {
    const z = s * 0.075;
    rod(g, suit, [hip[0], hip[1], z * 0.7], [0.06, 0.16, z], 0.046, true);
    rod(g, suit, [0.06, 0.16, z], [-0.02, -0.02, z * 1.25], 0.038, true);
    rod(g, boot, [-0.025, -0.035, z * 1.25], [0.05, -0.055, z * 1.25], 0.034, true);
    rod(g, suit, [sh[0], sh[1], s * 0.1], [0.07, 0.25, s * 0.13], 0.034, true);
    rod(g, suit, [0.07, 0.25, s * 0.13], [0.19, 0.2, s * 0.14], 0.03, true);
    mesh(sphG(0.032), boot, 0.2, 0.2, s * 0.14, g);
    rod(g, stripe, [hip[0], hip[1] + 0.02, s * 0.085], [sh[0], sh[1] - 0.02, s * 0.092], 0.016, true);
  }
  rod(g, suit, [hip[0], hip[1], 0], [sh[0], sh[1], 0], 0.078, true);
  const hx = 0.085, hy = 0.47;
  const hm = mat(HELMET_COLOR[helmet] ?? 0x1f6fff, helmet === 'gold' ? { metalness: 0.9, roughness: 0.2 } : { roughness: 0.25, metalness: 0.2 });
  if (helmet === 'astro') {
    mesh(sphG(0.085), skin, hx, hy, 0, g);
    mesh(sphG(0.13), mat(0xbfe4ff, { transparent: true, opacity: 0.35, roughness: 0.05 }), hx, hy, 0, g);
    mesh(torG(0.095, 0.022), hm, hx - 0.01, hy - 0.09, 0, g).rotation.x = Math.PI / 2;
  } else {
    mesh(sphG(0.11), hm, hx, hy, 0, g);
    mesh(sphG(0.078), mat(0x0d1526, { roughness: 0.08, metalness: 0.7 }), hx + 0.055, hy - 0.005, 0, g).scale.set(0.75, 0.62, 1.08);
    mesh(boxG(0.09, 0.025, 0.13), hm, hx + 0.07, hy - 0.075, 0, g);
    mesh(torG(0.112, 0.012, Math.PI), stripe, hx, hy, 0, g);
  }
  if (helmet === 'mx') mesh(boxG(0.13, 0.014, 0.14), mat(0xffffff), hx + 0.09, hy + 0.085, 0, g).rotation.z = 0.15;
  if (helmet === 'cat') for (const s of [-1, 1]) mesh(coneG(0.038, 0.09, 4), hm, hx - 0.01, hy + 0.12, s * 0.065, g).rotation.x = s * 0.35;
  if (helmet === 'unicorn') mesh(coneG(0.025, 0.14, 8), glow(0xffd96a), hx + 0.07, hy + 0.14, 0, g).rotation.z = -0.45;
  if (helmet === 'flames') for (let i = 0; i < 4; i++) { const f = mesh(coneG(0.028, 0.1, 6), glow(i % 2 ? 0xffc21a : 0xff5a1a), hx - 0.04 - i * 0.03, hy + 0.1 - i * 0.025, 0, g); f.rotation.z = 0.9 + i * 0.2; }
  if (helmet === 'fire') { mesh(torG(0.115, 0.018, Math.PI * 0.8), mat(0xd0d6dd, { metalness: 0.8 }), hx, hy, 0, g).rotation.z = 0.4; }
  if (helmet === 'police') mesh(sphG(0.03), glow(0x4fa3ff), hx, hy + 0.115, 0, g);
  if (helmet === 'medic') { mesh(boxG(0.075, 0.025, 0.235), mat(0xd62828), hx - 0.02, hy + 0.01, 0, g); mesh(boxG(0.025, 0.075, 0.233), mat(0xd62828), hx - 0.02, hy + 0.01, 0, g); }
  return g;
}
