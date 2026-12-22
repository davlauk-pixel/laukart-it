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
