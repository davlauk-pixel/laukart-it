// Die 11 Welten: Farben, Himmel, Boden und Kulissen.
import * as THREE from '../vendor/three.module.min.js';
import { U, mat, glow, mesh, rod, canvasTex, boxG, cylG, coneG, sphG, torG, capG, icoG } from './models.js';

// sky: oben/unten, edge: Kante, road: Fahrbahn, soil/deep: Erdreich, sun: Lichtfarbe
export const THEMES = {
  desert: { sky: ['#3b2a6b', '#ff9a62'], fog: 0xf08a66, road: 0xd98a4a, edge: 0xffc08a, soil: 0xa24b26, deep: 0x3d1812, sun: 0xffe0b8, amb: 0xb89adf, orb: ['#ffe9a8', 0.75, 0.62] },
  unicorn: { sky: ['#6a5ad8', '#ffc4e6'], fog: 0xf0c0ee, road: 0xffffff, edge: 0xff9ddb, soil: 0xd9c8ff, deep: 0x8a74d8, sun: 0xffffff, amb: 0xd8c8ff, orb: ['#fff6c8', 0.2, 0.7] },
  snow: { sky: ['#050b2a', '#27508a'], fog: 0x244878, road: 0xf2f8ff, edge: 0xffffff, soil: 0x8fb6dc, deep: 0x1c3558, sun: 0xcfe0ff, amb: 0x7f9fd8, orb: ['#eef4ff', 0.78, 0.75], aurora: true },
  fire: { sky: ['#2a2352', '#ff7a4a'], fog: 0xc4685a, road: 0x4a4d57, edge: 0xd9d6cf, soil: 0x6b4a44, deep: 0x241a20, sun: 0xffd2a0, amb: 0x9c90c8, orb: ['#ffd08a', 0.8, 0.55], street: true },
  police: { sky: ['#04081c', '#1f2f66'], fog: 0x1a2756, road: 0x454a5a, edge: 0xb8c0d0, soil: 0x333a55, deep: 0x10142a, sun: 0xb8ccff, amb: 0x7080c0, orb: ['#f4f2da', 0.18, 0.76], street: true, night: true },
  ambulance: { sky: ['#5b78b8', '#ffd0a8'], fog: 0xe8c0b0, road: 0x53575f, edge: 0xf0ece4, soil: 0x86685c, deep: 0x362a2a, sun: 0xfff0d8, amb: 0xc0c8e8, orb: ['#fff0c0', 0.22, 0.55], street: true },
  beach: { sky: ['#1f8ee8', '#c8f2ff'], fog: 0xbfe8f8, road: 0xffe0a0, edge: 0xfff2c8, soil: 0xd9a860, deep: 0x8a6438, sun: 0xfff6dc, amb: 0xbfdcff, orb: ['#fff8c0', 0.76, 0.78], water: 0x1d9fc8 },
  cave: { sky: ['#0a0614', '#2a1b44'], fog: 0x1c1232, road: 0x7d6a98, edge: 0xc9a8ff, soil: 0x46345e, deep: 0x140d20, sun: 0xd8c0ff, amb: 0x8a70c0, water: 0xff5a14, lava: true },
  roofs: { sky: ['#08051e', '#5a2a72'], fog: 0x3c1e58, road: 0x6a5a78, edge: 0xff7ab8, soil: 0x7a3f4e, deep: 0x20101e, sun: 0xe0c8ff, amb: 0x9070c0, orb: ['#ffe8f4', 0.7, 0.72], night: true },
  harbor: { sky: ['#2f80d0', '#d8efff'], fog: 0xc0dcf0, road: 0xa9a39a, edge: 0xffd23f, soil: 0x6d6862, deep: 0x2c2c30, sun: 0xffffff, amb: 0xc0d8f8, orb: ['#fffbe0', 0.2, 0.75], water: 0x1c6f9a },
  alps: { sky: ['#3a86e0', '#dff4ff'], fog: 0xcfe8f8, road: 0x63b84a, edge: 0x8fdc62, soil: 0x8a6038, deep: 0x3a2616, sun: 0xfff6e0, amb: 0xc8dcff, orb: ['#fff4b0', 0.8, 0.76] },
};

export function skyTexture(T) {
  return canvasTex(512, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, T.sky[0]); g.addColorStop(0.72, T.sky[1]); g.addColorStop(1, T.sky[1]);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    if (T.night || T.aurora) for (let i = 0; i < 160; i++) {
      c.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.7})`;
      c.fillRect(Math.random() * w, Math.random() * h * 0.6, 1.5, 1.5);
    }
    if (T.aurora) for (const [col, y] of [['60,255,170', 120], ['90,190,255', 170], ['190,120,255', 90]]) {
      c.lineWidth = 34; c.strokeStyle = `rgba(${col},0.13)`; c.beginPath();
      for (let x = 0; x <= w; x += 8) c.lineTo(x, y + 36 * Math.sin(x / 70 + y));
      c.stroke();
    }
    if (T.orb) {
      const [col, ox, oy] = T.orb, x = ox * w, y = (1 - oy) * h;
      const r = c.createRadialGradient(x, y, 0, x, y, 70);
      r.addColorStop(0, col); r.addColorStop(0.3, col); r.addColorStop(0.34, col + '55'); r.addColorStop(1, col + '00');
      c.fillStyle = r; c.fillRect(x - 70, y - 70, 140, 140);
    }
  });
}

// Fester Zufall, damit jedes Level immer gleich aussieht
export function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) >>> 8) / 16777216; }

const windowTex = new Map();
function windows(wall, lit) {
  const key = wall + lit;
  if (!windowTex.has(key)) windowTex.set(key, canvasTex(64, 128, c => {
    c.fillStyle = wall; c.fillRect(0, 0, 64, 128);
    const r = rng(key.length * 77 + wall.charCodeAt(1));
    for (let y = 8; y < 120; y += 16) for (let x = 7; x < 56; x += 15) { c.fillStyle = r() < 0.45 ? lit : 'rgba(10,14,34,0.75)'; c.fillRect(x, y, 9, 10); }
  }));
  return windowTex.get(key);
}
function building(g, r, x, y, z, w, h, wall, lit, night) {
  const t = windows(wall, lit);
  const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: night ? t : null, emissive: night ? 0x777777 : 0x000000 });
  mesh(boxG(1, 1, 1), m, x, y + h / 2, z, g).scale.set(w, h, w * 0.7);
  mesh(boxG(1, 1, 1), mat(0x2a2638), x, y + h + 0.08, z, g).scale.set(w * 1.08, 0.16, w * 0.78);
  if (r() < 0.4) rod(g, mat(0x44445a), [x, y + h, z], [x, y + h + 0.9, z], 0.025);
}
export function pine(g, x, y, z, s, snow) {
  mesh(cylG(0.09, 0.12, 0.4), mat(0x6a4428), x, y + 0.2 * s, z, g).scale.setScalar(s);
  [0, 1, 2].forEach(i => {
    mesh(coneG(0.55 - i * 0.12, 0.7, 8), mat(snow ? 0x2f6a6a : 0x2f8a48, { flatShading: true }), x, y + (0.65 + i * 0.36) * s, z, g).scale.setScalar(s);
    if (snow) mesh(coneG(0.3 - i * 0.06, 0.26, 8), mat(0xf4faff), x, y + (0.88 + i * 0.36) * s, z, g).scale.setScalar(s);
  });
}
function mountain(g, x, y, z, w, h, color, cap) {
  mesh(coneG(1, 1, 6), mat(color, { flatShading: true }), x, y + h / 2, z, g).scale.set(w, h, w * 0.6);
  if (cap) mesh(coneG(1, 1, 6), mat(0xffffff, { flatShading: true }), x, y + h * 0.83, z + 0.02, g).scale.set(w * 0.35, h * 0.35, w * 0.22);
}
function cloud(g, x, y, z, s, color) {
  const m = mat(color, { roughness: 1, emissive: color, emissiveIntensity: 0.25 });
  for (const [dx, dy, r] of [[0, 0, 0.6], [0.6, -0.08, 0.45], [-0.6, -0.1, 0.42], [0.2, 0.28, 0.42]])
    mesh(sphG(1, 10), m, x + dx * s, y + dy * s, z, g).scale.setScalar(r * s);
}
export function palm(g, x, y, z, s) {
  let px = x, py = y;
  for (let i = 0; i < 4; i++) { const nx = px + 0.09 * s * i, ny = py + 0.42 * s; rod(g, mat(0x9a6a38), [px, py, z], [nx, ny, z], 0.07 * s); px = nx; py = ny; }
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    const leaf = mesh(coneG(0.16, 1.1, 4), mat(0x2f9a4a, { flatShading: true }), px + Math.cos(a) * 0.45 * s, py - 0.08 * s, z + Math.sin(a) * 0.45 * s, g);
    leaf.scale.set(s, s, s * 0.35);
    leaf.rotation.set(Math.sin(a) * 1.9, 0, -Math.cos(a) * 1.9);
  }
}

/** Kulissen für die ganze Streckenlänge. */
export function buildScenery(theme, x0, x1, seed) {
  const g = new THREE.Group(), r = rng(seed + 11), T = THEMES[theme];
  const row = (step, z, fn) => { for (let x = x0 - 8; x < x1 + 12; x += step * (0.7 + r() * 0.7)) fn(x, z - r() * 2.5); };
  switch (theme) {
    case 'desert':
      row(9, -34, (x, z) => mountain(g, x, -5, z, 5 + r() * 4, 6 + r() * 5, 0xb0567a));
      row(8, -17, (x, z) => {
        const h = 2.5 + r() * 3.5, w = 1.4 + r() * 1.6;
        mesh(cylG(0.75, 1, 1, 7), mat(0xc0603a, { flatShading: true }), x, -4 + h / 2, z, g).scale.set(w, h, w * 0.6);
        mesh(cylG(1, 0.95, 0.25, 7), mat(0xd9844a, { flatShading: true }), x, -4 + h, z, g).scale.set(w * 0.78, 1, w * 0.48);
      });
      row(4, -4.5, (x, z) => {
        if (r() < 0.55) { const s = 0.6 + r() * 0.7, c = mat(0x3f7a44);
          rod(g, c, [x, -1.6, z], [x, 0.2 + s, z], 0.13 * s, true);
          rod(g, c, [x, 0, z], [x + 0.35 * s, 0.05, z], 0.08 * s, true); rod(g, c, [x + 0.35 * s, 0.05, z], [x + 0.35 * s, 0.5 * s, z], 0.08 * s, true);
        } else mesh(icoG(1), mat(0xa8582f, { flatShading: true }), x, -0.8, z, g).scale.set(0.7 + r(), 0.5 + r() * 0.6, 0.6);
      });
      break;
    case 'unicorn':
      row(5, -20, (x, z) => cloud(g, x, -3 + r() * 9, z, 1.2 + r(), 0xfff0ff));
      row(12, -12, (x, z) => [0xff5e7e, 0xffb347, 0xffe66b, 0x7be07b, 0x6bc5ff, 0xb28dff].forEach((c, i) =>
        mesh(torG(3.4 - i * 0.2, 0.1, Math.PI), mat(c, { emissive: c, emissiveIntensity: 0.35 }), x, -1.6, z, g)));
      row(7, -7, (x, z) => {
        const y = -1.5 + r() * 3, s = 0.7 + r() * 0.6;
        mesh(coneG(1, 1.2, 7), mat(0xb89ae8, { flatShading: true }), x, y - 0.6 * s, z, g).rotation.x = Math.PI;
        mesh(cylG(1, 1, 0.2, 7), mat(0x9ae0b0), x, y + 0.08, z, g).scale.set(s, 1, s);
        if (r() < 0.6) { rod(g, mat(0xffffff), [x, y, z], [x, y + 0.7, z], 0.07); mesh(sphG(0.38), mat(0xff9ddb), x, y + 0.95, z, g); }
        else mesh(icoG(0.35), glow(0x9fd8ff), x, y + 0.7, z, g).scale.y = 1.7;
      });
      break;
    case 'snow':
      row(9, -32, (x, z) => mountain(g, x, -6, z, 5 + r() * 4, 7 + r() * 5, 0x3a5a90, true));
      row(2.6, -10, (x, z) => pine(g, x, -2.7, z, 1.3 + r(), true));
      row(5, -4, (x, z) => r() < 0.7 ? pine(g, x, -2.7, z, 1.2 + r() * 0.6, true) : snowman(g, x, -2.4, z));
      break;
    case 'fire': case 'police': case 'ambulance': {
      const pal = theme === 'fire' ? ['#8a3f3a', '#6a4a62', '#a8603c'] : theme === 'police' ? ['#243058', '#2f2a52', '#1f3a58'] : ['#c87a62', '#e0b088', '#7a90b0'];
      row(2.6, -19, (x, z) => building(g, r, x, -5, z, 1.6 + r(), 5 + r() * 6, pal[2], '#ffe9a0', T.night));
      row(3.1, -9, (x, z) => building(g, r, x, -3, z, 1.5 + r() * 0.8, 2.6 + r() * 2.6, pal[r() * 2 | 0], '#ffd870', theme !== 'ambulance'));
      row(6, -2.6, (x, z) => { rod(g, mat(0x333844), [x, -3, -2.4], [x, 1.7, -2.4], 0.04); rod(g, mat(0x333844), [x, 1.7, -2.4], [x + 0.4, 1.8, -2.4], 0.03); mesh(sphG(0.11), glow(0xffe6a0), x + 0.45, 1.74, -2.4, g); });
      break;
    }
    case 'beach':
      row(14, -30, (x, z) => { if (r() < 0.5) mountain(g, x, -3, z, 4, 3 + r() * 2, 0x3f9a78); else { mesh(boxG(1.4, 0.3, 0.5), mat(0xd63a3a), x, -1.3, z + 6, g); mesh(coneG(0.7, 1.8, 3), mat(0xffffff), x, -0.2, z + 6, g); } });
      row(7, -20, (x, z) => cloud(g, x, 3 + r() * 5, z, 0.9 + r(), 0xffffff));
      row(5.5, -5.5, (x, z) => palm(g, x, -2.7, z, 1.4 + r() * 0.7));
      row(7, -3.4, (x, z) => r() < 0.5 ? parasol(g, r, x, -2.7, z) : mesh(sphG(0.8), mat(0xf0c878), x, -2.7, z, g).scale.set(1.8, 0.6, 1));
      break;
    case 'cave':
      row(2.4, -9, (x, z) => mesh(icoG(1, 0), mat(0x2e2048, { flatShading: true }), x, -3 + r() * 2, z, g).scale.set(2 + r(), 2 + r() * 3, 1));
      row(1.7, -6, (x, z) => { const h = 1 + r() * 2.6; mesh(coneG(0.4, 1, 6), mat(0x4a3670, { flatShading: true }), x, 6.4 - h / 2, z, g).scale.set(1, h, 1); g.children[g.children.length - 1].rotation.x = Math.PI; });
      row(4.5, -4, (x, z) => {
        const col = [0x55e0ff, 0xd45cc8, 0x8affb0][r() * 3 | 0], y = -1.4 + r() * 0.5;
        for (let i = 0; i < 3; i++) { const c = mesh(coneG(0.16, 0.9, 5), glow(col, { emissiveIntensity: 0.7 }), x + (i - 1) * 0.22, y + 0.4, z, g); c.rotation.z = (1 - i) * 0.4; }
      });
      break;
    case 'roofs':
      row(3, -26, (x, z) => building(g, r, x, -10, z, 2 + r(), 9 + r() * 8, '#1c1440', '#8ad8ff', true));
      row(2.8, -10, (x, z) => building(g, r, x, -9, z, 1.6 + r(), 6 + r() * 4, r() < 0.5 ? '#3a2050' : '#2a2a58', '#ffd870', true));
      row(7, -3.2, (x, z) => { if (r() < 0.5) { rod(g, mat(0x5a4858), [x - 0.3, -2, z], [x - 0.3, -0.3, z], 0.05); rod(g, mat(0x5a4858), [x + 0.3, -2, z], [x + 0.3, -0.3, z], 0.05);
          mesh(cylG(0.55, 0.55, 0.8), mat(0x8a5a48), x, 0.1, z, g); mesh(coneG(0.62, 0.45), mat(0x4a3040), x, 0.72, z, g); }
        else { mesh(boxG(0.6, 2.4, 0.6), mat(0x7a3f4e), x, -1, z, g); mesh(boxG(0.72, 0.16, 0.72), mat(0x2a1a28), x, 0.28, z, g); } });
      break;
    case 'harbor':
      row(16, -28, (x, z) => crane(g, x, -3, z));
      row(8, -18, (x, z) => r() < 0.6 ? cloud(g, x, 3 + r() * 5, z, 1 + r(), 0xffffff) : lighthouse(g, x, -3, z + 3));
      row(4.2, -7, (x, z) => { const n = 1 + (r() * 3 | 0); for (let i = 0; i < n; i++) mesh(boxG(2.2, 0.8, 1), mat([0xd8482b, 0x2b7fb8, 0xe0a81a, 0x3f9a58][r() * 4 | 0]), x + (r() - 0.5) * 0.4, -1.9 + i * 0.82, z, g); });
      break;
    case 'alps':
      row(10, -34, (x, z) => mountain(g, x, -6, z, 5 + r() * 4, 8 + r() * 5, 0x6a86b0, true));
      row(8, -18, (x, z) => mesh(sphG(1, 12), mat(0x4fa848, { flatShading: true }), x, -5, z, g).scale.set(6 + r() * 3, 2.5 + r() * 2.5, 3));
      row(3.4, -9, (x, z) => pine(g, x, -2.7, z, 1.1 + r() * 0.8, false));
      row(6, -4, (x, z) => r() < 0.45 ? house(g, x, -2.7, z) : sheep(g, x, -2.2, z));
      break;
  }
  // Boden hinter der Strecke, damit nichts in der Luft schwebt
  const floor = { desert: 0xb8603a, snow: 0xb8d4f0, fire: 0x3a2c38, police: 0x161c38, ambulance: 0x6a5860, beach: 0xf0d090, cave: 0x170f24, alps: 0x55a844 }[theme];
  if (floor) {
    const w = x1 - x0 + 60, m = mesh(boxG(1, 1, 1), mat(floor, { roughness: 1 }), x0 + w / 2 - 30, -3.7, theme === 'beach' ? -9.5 : -14, g);
    m.scale.set(w, 2, theme === 'beach' ? 15 : 24);
    if (theme === 'beach') mesh(boxG(1, 1, 1), mat(T.water, { roughness: 0.2, metalness: 0.3 }), x0 + w / 2 - 30, -4, -32, g).scale.set(w, 2, 30);
  }
  g.traverse(o => { o.castShadow = false; });
  return g;
}

function snowman(g, x, y, z) {
  [[0.35, 0], [0.25, 0.48], [0.17, 0.84]].forEach(([r, h]) => mesh(sphG(r), mat(0xf4faff), x, y + h, z, g));
  mesh(coneG(0.04, 0.2, 6), mat(0xff8a2a), x, y + 0.84, z + 0.22, g).rotation.x = Math.PI / 2;
  mesh(cylG(0.13, 0.13, 0.2), mat(0x22252c), x, y + 1.06, z, g);
}
function parasol(g, r, x, y, z) {
  rod(g, mat(0xffffff), [x, y, z], [x, y + 1.3, z], 0.03);
  mesh(coneG(0.75, 0.35, 10), mat([0xff5a5a, 0xffd23f, 0x4fa3ff][r() * 3 | 0], { flatShading: true }), x, y + 1.35, z, g);
}
function crane(g, x, y, z) {
  const m = mat(0xe8a81a);
  rod(g, m, [x, y, z], [x, y + 7, z], 0.18); rod(g, m, [x - 1.5, y + 6.6, z], [x + 4, y + 6.6, z], 0.12);
  rod(g, m, [x, y + 7.6, z], [x + 3.6, y + 6.6, z], 0.04); rod(g, mat(0x22252c), [x + 3.2, y + 6.6, z], [x + 3.2, y + 4, z], 0.025);
  mesh(boxG(0.8, 0.5, 0.5), mat(0x2b7fb8), x + 3.2, y + 3.8, z, g);
}
function lighthouse(g, x, y, z) {
  for (let i = 0; i < 4; i++) mesh(cylG(0.5 - i * 0.05 - 0.05, 0.5 - i * 0.05, 0.9), mat(i % 2 ? 0xffffff : 0xd8382b), x, y + 0.45 + i * 0.9, z, g);
  mesh(cylG(0.3, 0.3, 0.45), glow(0xfff0a0), x, y + 3.85, z, g); mesh(coneG(0.45, 0.4), mat(0x333844), x, y + 4.3, z, g);
}
export function house(g, x, y, z) {
  mesh(boxG(1.4, 0.9, 1), mat(0xf4ead8), x, y + 0.45, z, g);
  mesh(coneG(1.15, 0.75, 4), mat(0xb8442e, { flatShading: true }), x, y + 1.27, z, g).rotation.y = Math.PI / 4;
  mesh(boxG(0.3, 0.45, 0.05), mat(0x6a4428), x - 0.3, y + 0.22, z + 0.51, g);
  mesh(boxG(0.32, 0.28, 0.05), mat(0x7fc8f0), x + 0.3, y + 0.5, z + 0.51, g);
  mesh(boxG(0.18, 0.5, 0.18), mat(0x8a5a48), x + 0.35, y + 1.35, z, g);
}
function sheep(g, x, y, z) {
  const wool = mat(0xfaf8f2, { roughness: 1 }), dark = mat(0x33302c);
  for (const [dx, dy, r] of [[0, 0, 0.27], [0.2, 0.03, 0.2], [-0.2, 0.02, 0.21], [0, 0.15, 0.19]]) mesh(sphG(r, 10), wool, x + dx, y + dy, z, g);
  mesh(sphG(0.13), dark, x + 0.4, y + 0.12, z, g);
  for (const dx of [-0.2, 0.18]) rod(g, dark, [x + dx, y - 0.15, z], [x + dx, y - 0.5, z], 0.035);
}
