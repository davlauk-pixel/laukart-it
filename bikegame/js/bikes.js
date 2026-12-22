// Die neun Motorräder: jedes mit eigener Form und eigenen Rädern. Alles im Code gebaut.
// Feste Maße für alle (wegen der Physik): Achsen bei x -0.32 und 0.34, y -0.14, Radradius ca. 0.17.
// Die Hände des Fahrers liegen bei (0.2, 0.2).
import * as THREE from '../vendor/three.module.min.js';
import { mat, glow, mesh, rod, canvasTex, boxG, cylG, coneG, sphG, torG } from './models.js';

const REAR = [-0.32, -0.14], FRONT = [0.34, -0.14];
const chrome = () => mat(0xe4e9ef, { metalness: 0.95, roughness: 0.15 });
const steel = () => mat(0xaab2bd, { metalness: 0.8, roughness: 0.3 });
const dark = () => mat(0x22252c, { metalness: 0.4, roughness: 0.5 });
const black = () => mat(0x131418, { roughness: 0.9 });
const paint = (c, o = {}) => mat(c, { roughness: 0.28, metalness: 0.25, ...o });

/** Flaches Teil mit beliebigem Seitenumriss. */
function panel(g, material, pts, depth, z = 0) {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 });
  geo.translate(0, 0, -depth / 2);
  return mesh(geo, material, 0, 0, z, g);
}
const ball = (g, material, r, x, y, z = 0, sx = 1, sy = 1, sz = 1) => { const m = mesh(sphG(r), material, x, y, z, g); m.scale.set(sx, sy, sz); return m; };
const cone = (g, material, r, h, x, y, z, angle, s = 8) => { const m = mesh(coneG(r, h, s), material, x, y, z, g); m.rotation.z = angle; return m; };
const fender = (g, material, axle, radius, from, arc, width = 2.4, thick = 0.022) => {
  const m = mesh(torG(radius, thick, arc, 14), material, axle[0], axle[1], 0, g);
  m.rotation.z = from; m.scale.z = width; return m;
};
const fork = (g, material, head, r = 0.018, z = 0.065) => { for (const s of [-z, z]) rod(g, material, [FRONT[0], FRONT[1], s], [head[0], head[1], s], r); };
const swing = (g, material, r = 0.022) => { for (const z of [-0.065, 0.065]) rod(g, material, [REAR[0], REAR[1], z], [-0.03, -0.04, z], r); };
const bars = (g, material, x = 0.2, y = 0.2) => {
  rod(g, material, [x, y, -0.13], [x, y, 0.13], 0.014);
  for (const z of [-0.13, 0.13]) rod(g, black(), [x, y, z], [x - 0.01, y, z * 1.35], 0.02, true);
};
const engine = (g, block = dark(), fins = steel(), w = 0.17) => {
  mesh(boxG(w, 0.12, 0.13), block, 0.03, -0.04, 0, g);
  for (let i = 0; i < 4; i++) mesh(boxG(w - 0.04, 0.012, 0.155), fins, 0.04, -0.07 + i * 0.028, 0, g);
};
function number(g, text, x, y, z, size = 0.085) {
  const tex = canvasTex(64, 64, c => {
    c.fillStyle = '#fff'; c.beginPath(); c.arc(32, 32, 31, 0, 7); c.fill();
    c.fillStyle = '#15171b'; c.font = `bold ${text.length > 2 ? 27 : 40}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 32, 35);
  });
  for (const s of [-1, 1]) {
    const p = mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: tex, transparent: true }), x, y, s * z, g);
    if (s < 0) p.rotation.y = Math.PI;
  }
}
/** Flackernde Flamme am Auspuff (view.js lässt sie zucken). */
function flame(g, x, y, z, color = 0xff8a1a) {
  const f = new THREE.Group(); f.position.set(x, y, z); g.add(f);
  cone(f, glow(color), 0.045, 0.17, -0.085, 0, 0, Math.PI / 2);
  cone(f, glow(0xfff08a), 0.025, 0.1, -0.05, 0, 0, Math.PI / 2);
  (g.userData.flames ??= []).push(f);
}

const BODY = {
  // Kleines orangenes Geländemotorrad
  flitzer(g) {
    const p = paint(0xff6a1a), w = paint(0xffffff);
    fork(g, steel(), [0.21, 0.19]); swing(g, dark()); engine(g);
    panel(g, p, [[-0.06, 0.05], [0.02, 0.15], [0.15, 0.16], [0.24, 0.09], [0.19, 0.02], [0.02, 0.0]], 0.12);
    rod(g, black(), [-0.24, 0.11, 0], [0, 0.11, 0], 0.035, true);
    panel(g, p, [[-0.42, 0.17], [-0.2, 0.11], [-0.04, 0.08], [-0.14, 0.0], [-0.26, 0.04]], 0.1);
    fender(g, p, FRONT, 0.2, 0.75, 1.25);
    number(g, '7', -0.18, 0.06, 0.066);
    rod(g, steel(), [0.0, -0.09, 0.09], [-0.2, -0.03, 0.09], 0.02); rod(g, chrome(), [-0.2, -0.03, 0.09], [-0.4, 0.04, 0.09], 0.032, true);
    bars(g, steel()); ball(g, glow(0xfff3b0), 0.035, 0.26, 0.16);
  },
  // Feuerwehr: Kasten, Leiter obendrauf, Schlauchrolle, Blaulicht
  fire(g) {
    const red = paint(0xd1201f), yellow = paint(0xffd23f), white = paint(0xf6f6f6);
    fork(g, chrome(), [0.21, 0.19], 0.024); swing(g, dark(), 0.028); engine(g);
    panel(g, red, [[-0.06, 0.02], [0.0, 0.16], [0.18, 0.17], [0.31, 0.08], [0.3, -0.01], [0.13, 0.02]], 0.15);
    panel(g, red, [[-0.46, 0.14], [-0.17, 0.14], [-0.15, -0.0], [-0.44, -0.0]], 0.19);
    mesh(boxG(0.3, 0.035, 0.212), white, -0.31, 0.06, 0, g);
    mesh(torG(0.05, 0.022), yellow, -0.3, 0.06, 0.125, g); mesh(cylG(0.018, 0.018, 0.04), steel(), -0.3, 0.06, 0.125, g).rotation.x = Math.PI / 2;
    for (const z of [-0.085, 0.085]) rod(g, chrome(), [-0.58, 0.19, z], [-0.14, 0.19, z], 0.012);
    for (let i = 0; i < 7; i++) rod(g, chrome(), [-0.56 + i * 0.065, 0.19, -0.085], [-0.56 + i * 0.065, 0.19, 0.085], 0.009);
    rod(g, black(), [-0.14, 0.115, 0], [0.02, 0.115, 0], 0.033, true);
    fender(g, red, FRONT, 0.2, 0.6, 1.8, 2.6, 0.028);
    rod(g, chrome(), [-0.44, 0.19, 0], [-0.44, 0.31, 0], 0.012);
    g.userData.beacon = ball(g, glow(0x3d7bff), 0.052, -0.44, 0.34);
    number(g, '112', 0.14, 0.085, 0.087, 0.1);
    bars(g, chrome()); ball(g, glow(0xfff3b0), 0.042, 0.33, 0.08);
  },
  // Pinke Rakete: runder Raketenrumpf, Spitze, Flossen, Flamme
  pink(g) {
    const p = paint(0xff3fa9), v = paint(0x8b5cf6), w = paint(0xffffff);
    fork(g, chrome(), [0.22, 0.14]); swing(g, v); engine(g, v, w, 0.13);
    rod(g, p, [-0.27, 0.05, 0], [0.22, 0.05, 0], 0.085);
    cone(g, v, 0.085, 0.2, 0.32, 0.05, 0, -Math.PI / 2, 16);
    ball(g, w, 0.022, 0.43, 0.05);
    for (const x of [-0.16, 0.19]) mesh(torG(0.086, 0.011), w, x, 0.05, 0, g).rotation.y = Math.PI / 2;
    for (const s of [-1, 1]) { ball(g, glow(0x7fe3ff), 0.035, 0.08, 0.055, s * 0.078, 1, 1, 0.4); mesh(torG(0.038, 0.009), chrome(), 0.08, 0.055, s * 0.086, g); }
    panel(g, v, [[-0.3, 0.08], [-0.48, 0.3], [-0.38, 0.3], [-0.14, 0.11]], 0.03);
    for (const s of [-1, 1]) panel(g, v, [[-0.3, 0.03], [-0.48, -0.06], [-0.35, -0.06], [-0.14, 0.0]], 0.022, s * 0.09);
    cone(g, steel(), 0.075, 0.09, -0.3, 0.05, 0, -Math.PI / 2, 14);
    flame(g, -0.34, 0.05, 0);
    rod(g, black(), [-0.2, 0.13, 0], [-0.02, 0.13, 0], 0.03, true);
    bars(g, v);
  },
  // Motocross: hochbeinig, spitze Schutzbleche, Startnummer vorn
  motocross(g) {
    const r = paint(0xe5261f), w = paint(0xffffff), y = paint(0xffd21a);
    fork(g, chrome(), [0.2, 0.22], 0.015);
    for (const z of [-0.065, 0.065]) rod(g, black(), [FRONT[0] - 0.01, FRONT[1] + 0.03, z], [0.28, 0.035, z], 0.036);
    swing(g, chrome());
    rod(g, y, [-0.21, -0.07, 0], [-0.13, 0.09, 0], 0.034);                       // Federbein
    for (let i = 0; i < 4; i++) mesh(torG(0.04, 0.009), dark(), -0.2 + i * 0.022, -0.05 + i * 0.044, 0, g).rotation.set(Math.PI / 2, -0.45, 0);
    engine(g, black(), chrome(), 0.14);
    panel(g, r, [[-0.04, 0.05], [0.04, 0.18], [0.15, 0.19], [0.26, 0.07], [0.2, -0.04], [0.11, 0.05]], 0.13);
    panel(g, w, [[0.06, 0.07], [0.16, 0.14], [0.24, 0.07], [0.19, 0.0]], 0.165);
    rod(g, black(), [-0.24, 0.15, 0], [0.04, 0.155, 0], 0.03, true);
    panel(g, w, [[-0.55, 0.25], [-0.24, 0.13], [-0.1, 0.09], [-0.22, 0.06], [-0.42, 0.17]], 0.1);
    panel(g, r, [[-0.3, 0.12], [-0.1, 0.09], [-0.18, -0.01], [-0.3, 0.03]], 0.14);
    panel(g, r, [[0.22, 0.09], [0.36, 0.11], [0.55, 0.07], [0.37, 0.065], [0.24, 0.05]], 0.11);
    panel(g, w, [[0.2, 0.2], [0.25, 0.22], [0.29, 0.1], [0.24, 0.09]], 0.12);
    number(g, '25', -0.2, 0.055, 0.087, 0.09);
    rod(g, steel(), [0.0, -0.08, 0.09], [-0.18, 0.04, 0.09], 0.02); rod(g, black(), [-0.18, 0.04, 0.09], [-0.42, 0.15, 0.09], 0.036, true);
    bars(g, black(), 0.2, 0.225);
  },
  // Dino: Kopf mit Zähnen vorn, Zackenkamm, langer Schwanz
  dino(g) {
    const green = paint(0x38a855, { roughness: 0.7 }), belly = paint(0xd9e85a, { roughness: 0.7 }), spike = paint(0xff8a2a), white = paint(0xffffff);
    fork(g, green, [0.21, 0.16], 0.03); swing(g, green, 0.034); engine(g, mat(0x1f5a32), belly);
    ball(g, green, 0.12, -0.02, 0.05, 0, 1.6, 0.8, 0.75);
    ball(g, belly, 0.1, 0.01, 0.01, 0, 1.6, 0.55, 0.85);
    rod(g, green, [0.12, 0.07, 0], [0.3, 0.15, 0], 0.06, true);                  // Hals
    ball(g, green, 0.095, 0.34, 0.17, 0, 1.15, 0.95, 0.95);
    panel(g, green, [[0.36, 0.22], [0.54, 0.17], [0.54, 0.12], [0.36, 0.12]], 0.1);
    panel(g, green, [[0.34, 0.08], [0.5, 0.045], [0.5, 0.02], [0.32, 0.03]], 0.085);
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      cone(g, white, 0.012, 0.04, 0.41 + i * 0.038, 0.1, s * 0.05, Math.PI, 5);
      if (i < 3) cone(g, white, 0.011, 0.032, 0.4 + i * 0.038, 0.065, s * 0.042, 0, 5);
    }
    for (const s of [-1, 1]) { ball(g, white, 0.033, 0.36, 0.215, s * 0.077); ball(g, black(), 0.017, 0.375, 0.218, s * 0.104); }
    rod(g, green, [-0.14, 0.06, 0], [-0.4, 0.12, 0], 0.06, true); rod(g, green, [-0.4, 0.12, 0], [-0.55, 0.22, 0], 0.034, true);
    cone(g, green, 0.034, 0.12, -0.6, 0.27, 0, 0.8);
    [[-0.54, 0.28], [-0.45, 0.21], [-0.36, 0.19], [-0.27, 0.16], [-0.18, 0.15]].forEach(([x, y]) => cone(g, spike, 0.038, 0.095, x, y, 0, 0.35, 4));
    rod(g, black(), [-0.2, 0.13, 0], [0.0, 0.13, 0], 0.028, true);
    bars(g, spike);
  },
  // Chopper: lange flache Gabel, hoher Lenker, Lehne, Chrom
  chopper(g) {
    const blk = paint(0x17181d, { metalness: 0.6, roughness: 0.2 }), orange = paint(0xff7a18), leather = mat(0x7a4420, { roughness: 0.85 });
    fork(g, chrome(), [0.12, 0.11], 0.017, 0.07);
    swing(g, chrome(), 0.02); engine(g, chrome(), blk, 0.18);
    for (const x of [-0.01, 0.08]) rod(g, chrome(), [x, -0.01, 0], [x + (x < 0 ? -0.03 : 0.03), 0.07, 0], 0.035, true);
    ball(g, blk, 0.085, 0.04, 0.105, 0, 1.75, 0.72, 0.85);
    panel(g, orange, [[-0.08, 0.1], [0.16, 0.135], [0.08, 0.108], [0.14, 0.09], [-0.05, 0.085]], 0.158);
    rod(g, leather, [-0.2, 0.08, 0], [-0.05, 0.07, 0], 0.045, true);
    for (const z of [-0.055, 0.055]) rod(g, chrome(), [-0.27, 0.05, z], [-0.43, 0.42, z], 0.012);
    rod(g, leather, [-0.385, 0.3, 0], [-0.415, 0.37, 0], 0.05, true);
    fender(g, blk, REAR, 0.205, 0.35, 2.0, 3.4, 0.028);
    for (const y of [-0.085, -0.035]) { rod(g, chrome(), [0.08, y + 0.01, 0.1], [-0.55, y, 0.1], 0.025); ball(g, black(), 0.022, -0.552, y, 0.1); }
    for (const z of [-0.12, 0.12]) { rod(g, chrome(), [0.12, 0.11, z * 0.6], [0.13, 0.25, z], 0.012); rod(g, chrome(), [0.13, 0.25, z], [0.2, 0.2, z], 0.012); rod(g, black(), [0.2, 0.2, z], [0.19, 0.2, z * 1.3], 0.021, true); }
    ball(g, chrome(), 0.048, 0.18, 0.1); ball(g, glow(0xfff3b0), 0.033, 0.215, 0.1);
  },
  // Einhorn: Pferdekopf mit Horn, Mähne, Flügel, Regenbogenschweif
  unicorn(g) {
    const w = paint(0xfdf6ff, { roughness: 0.55 }), pink = paint(0xff8ad8), lila = paint(0xb28dff);
    const rainbow = [0xff5e7e, 0xffb347, 0xffe66b, 0x7be07b, 0x6bc5ff, 0xb28dff].map(c => mat(c));
    fork(g, pink, [0.21, 0.16], 0.024); swing(g, lila, 0.028); engine(g, lila, pink, 0.13);
    ball(g, w, 0.115, -0.05, 0.045, 0, 1.75, 0.78, 0.78);
    rod(g, w, [0.13, 0.07, 0], [0.29, 0.24, 0], 0.052, true);                    // Hals
    ball(g, w, 0.07, 0.33, 0.28, 0, 1.1, 1, 0.9);
    rod(g, w, [0.34, 0.27, 0], [0.45, 0.19, 0], 0.042, true);
    ball(g, pink, 0.03, 0.47, 0.18, 0, 1, 1, 1.2);
    for (const s of [-1, 1]) { ball(g, black(), 0.014, 0.355, 0.295, s * 0.062); cone(g, w, 0.022, 0.07, 0.3, 0.36, s * 0.04, 0.2, 5); }
    cone(g, glow(0xffd96a), 0.022, 0.19, 0.39, 0.41, 0, -0.55);
    rainbow.forEach((m, i) => ball(g, m, 0.036, 0.29 - i * 0.033, 0.33 - i * 0.04, 0));
    rainbow.forEach((m, i) => { rod(g, m, [-0.23, 0.09 - i * 0.012, (i - 2.5) * 0.016], [-0.42 - i * 0.012, 0.19 - i * 0.04, (i - 2.5) * 0.02], 0.016, true);
      rod(g, m, [-0.42 - i * 0.012, 0.19 - i * 0.04, (i - 2.5) * 0.02], [-0.54 - i * 0.008, 0.11 - i * 0.045, (i - 2.5) * 0.022], 0.012, true); });
    for (const s of [-1, 1]) [pink, lila, w].forEach((m, i) => panel(g, m, [[0.08, 0.04], [-0.3 + i * 0.07, 0.22 - i * 0.075], [-0.14 + i * 0.05, 0.03 - i * 0.03]], 0.012, s * (0.1 + i * 0.016)));
    rod(g, pink, [-0.2, 0.13, 0], [0.02, 0.13, 0], 0.03, true);
    bars(g, lila);
  },
  // Sportbike: glatte Vollverkleidung, Windschild, spitzes Heck
  sport(g) {
    const blue = paint(0x1466ff, { metalness: 0.5, roughness: 0.18 }), w = paint(0xf2f7ff), navy = paint(0x0d1526);
    fork(g, steel(), [0.22, 0.14], 0.024); swing(g, navy, 0.03);
    panel(g, blue, [[-0.07, -0.08], [-0.03, 0.14], [0.13, 0.19], [0.29, 0.17], [0.45, 0.07], [0.4, 0.0], [0.2, 0.01], [0.16, -0.1]], 0.155);
    panel(g, w, [[-0.04, -0.04], [0.14, 0.05], [0.4, 0.065], [0.19, 0.02], [0.13, -0.065]], 0.182);
    panel(g, navy, [[-0.06, -0.075], [0.15, -0.095], [0.12, -0.12], [-0.03, -0.11]], 0.14);
    panel(g, blue, [[-0.55, 0.22], [-0.34, 0.2], [-0.04, 0.1], [-0.08, 0.04], [-0.28, 0.09]], 0.11);
    panel(g, w, [[-0.46, 0.2], [-0.2, 0.14], [-0.32, 0.13]], 0.136);
    mesh(boxG(0.035, 0.03, 0.08), glow(0xff2d2d), -0.55, 0.215, 0, g);
    rod(g, black(), [-0.22, 0.12, 0], [-0.04, 0.11, 0], 0.028, true);
    panel(g, mat(0x9fd4ff, { transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.3 }), [[0.24, 0.17], [0.25, 0.27], [0.3, 0.26], [0.38, 0.13]], 0.09);
    for (const s of [-1, 1]) ball(g, glow(0xfff3b0), 0.03, 0.4, 0.075, s * 0.055, 1.3, 0.6, 1);
    fender(g, blue, FRONT, 0.195, 0.9, 1.2, 2.8, 0.022);
    number(g, '1', -0.02, 0.05, 0.105, 0.08);
    rod(g, chrome(), [-0.05, -0.09, 0.095], [-0.36, 0.03, 0.095], 0.026); rod(g, navy, [-0.3, 0.008, 0.095], [-0.45, 0.066, 0.095], 0.042);
    bars(g, navy);
  },
  // Gold-Bike: Krone, goldene Schwingen, zwei Düsen
  gold(g) {
    const gold = mat(0xffc93a, { metalness: 0.75, roughness: 0.22, emissive: 0x3a2600 }), blk = paint(0x15171b), gem = glow(0xff2d55);
    fork(g, gold, [0.22, 0.18], 0.026); swing(g, gold, 0.03); engine(g, blk, gold);
    panel(g, gold, [[-0.07, 0.01], [0.0, 0.16], [0.18, 0.19], [0.36, 0.1], [0.45, 0.02], [0.27, 0.04], [0.16, -0.02]], 0.15);
    panel(g, blk, [[0.02, 0.05], [0.2, 0.12], [0.34, 0.08], [0.18, 0.035]], 0.176);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++)
      panel(g, gold, [[0.0, 0.05 - i * 0.035], [-0.5 + i * 0.09, 0.3 - i * 0.085], [-0.36 + i * 0.09, 0.14 - i * 0.07], [-0.08, -0.0 - i * 0.03]], 0.012, s * (0.095 + i * 0.012));
    for (const z of [-0.07, 0.07]) { rod(g, gold, [-0.4, 0.05, z], [-0.14, 0.05, z], 0.05); mesh(torG(0.05, 0.012), blk, -0.4, 0.05, z, g).rotation.y = Math.PI / 2; flame(g, -0.4, 0.05, z, 0x3db8ff); }
    rod(g, blk, [-0.22, 0.13, 0], [0.0, 0.13, 0], 0.032, true);
    mesh(cylG(0.05, 0.05, 0.035, 14), gold, 0.33, 0.2, 0, g);                    // Krone
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; cone(g, gold, 0.015, 0.06, 0.33 + Math.cos(a) * 0.04, 0.245, Math.sin(a) * 0.04, 0, 5); ball(g, gem, 0.01, 0.33 + Math.cos(a) * 0.04, 0.28, Math.sin(a) * 0.04); }
    for (const s of [-1, 1]) ball(g, gem, 0.022, 0.12, 0.1, s * 0.09);
    bars(g, gold); ball(g, glow(0xfff3b0), 0.035, 0.43, 0.045);
  },
};

export function makeBikeBody(kind) {
  const g = new THREE.Group();
  (BODY[kind] ?? BODY.flitzer)(g);
  return g;
}

// ---- Räder ----
const hub = (g, m, r = 0.032, w = 0.13) => { mesh(cylG(r, r, w), m, 0, 0, 0, g).rotation.x = Math.PI / 2; };
const spokes = (g, m, n, len, thick, depth = 0.014) => { for (let i = 0; i < n; i++) mesh(boxG(len, thick, depth), m, 0, 0, 0, g).rotation.z = i / n * Math.PI; };
function knobby(g, rimM, { tube = 0.04, knobs = 18, width = 0.096 } = {}) {
  const rubber = black();
  mesh(torG(0.17 - tube, tube), rubber, 0, 0, 0, g);
  for (let i = 0; i < knobs; i++) { const a = i / knobs * Math.PI * 2; mesh(boxG(0.032, 0.026, width), rubber, Math.cos(a) * 0.163, Math.sin(a) * 0.163, 0, g).rotation.z = a; }
  mesh(torG(0.17 - tube * 2.3, 0.012), rimM, 0, 0, 0, g);
}
const tire = (g, tube, wide = 1) => { mesh(torG(0.175 - tube, tube), black(), 0, 0, 0, g).scale.z = wide; };

const WHEEL = {
  flitzer(g) { const r = dark(); knobby(g, r); spokes(g, steel(), 6, 0.19, 0.012); hub(g, paint(0xff6a1a)); },
  fire(g) { tire(g, 0.045, 1.25); const red = paint(0xd1201f); mesh(torG(0.09, 0.012), chrome(), 0, 0, 0, g);
    spokes(g, red, 4, 0.17, 0.034, 0.03); hub(g, chrome(), 0.045, 0.14); },
  pink(g) { tire(g, 0.035); const w = paint(0xffffff); mesh(cylG(0.11, 0.11, 0.05, 24), paint(0xff3fa9), 0, 0, 0, g).rotation.x = Math.PI / 2;
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; for (const z of [-0.028, 0.028]) mesh(coneG(0.025, 0.07, 4), w, Math.cos(a) * 0.055, Math.sin(a) * 0.055, z, g).rotation.z = a - Math.PI / 2; }
    hub(g, w, 0.028, 0.08); },
  motocross(g) { knobby(g, mat(0x1f6fff, { metalness: 0.6, roughness: 0.3 }), { tube: 0.03, knobs: 14, width: 0.085 }); spokes(g, chrome(), 9, 0.22, 0.006); hub(g, paint(0xe5261f), 0.028); },
  dino(g) { const rubber = black(); mesh(torG(0.11, 0.048), rubber, 0, 0, 0, g);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; mesh(coneG(0.028, 0.05, 5), paint(0xd9e85a), Math.cos(a) * 0.157, Math.sin(a) * 0.157, 0, g).rotation.z = a - Math.PI / 2; }
    mesh(cylG(0.07, 0.07, 0.1, 6), paint(0x38a855), 0, 0, 0, g).rotation.x = Math.PI / 2; hub(g, paint(0xff8a2a), 0.028); },
  chopper(g, front) { tire(g, front ? 0.026 : 0.052, front ? 1 : 1.7); for (const z of [-1, 1]) mesh(torG(front ? 0.133 : 0.11, 0.008), mat(0xf4f1e6), 0, 0, z * (front ? 0.02 : 0.075), g);
    mesh(torG(front ? 0.118 : 0.075, 0.012), chrome(), 0, 0, 0, g); spokes(g, chrome(), 12, front ? 0.24 : 0.16, 0.005); hub(g, chrome(), 0.035); },
  unicorn(g) { mesh(torG(0.14, 0.033), paint(0xb28dff), 0, 0, 0, g); mesh(torG(0.105, 0.009), paint(0xffffff), 0, 0, 0, g);
    [0xff5e7e, 0xffb347, 0xffe66b, 0x7be07b, 0x6bc5ff, 0xff8ad8].forEach((c, i) => { const a = i / 6 * Math.PI * 2;
      rod(g, mat(c), [0, 0, 0], [Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0], 0.01); ball(g, mat(c), 0.026, Math.cos(a) * 0.07, Math.sin(a) * 0.07); });
    hub(g, glow(0xffd96a), 0.03); },
  sport(g) { tire(g, 0.032, 1.2); const r = mat(0x0d1526, { metalness: 0.7, roughness: 0.3 }); mesh(torG(0.108, 0.014), r, 0, 0, 0, g);
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; rod(g, r, [0, 0, 0], [Math.cos(a) * 0.108, Math.sin(a) * 0.108, 0], 0.017); }
    mesh(torG(0.12, 0.004), glow(0x3db8ff), 0, 0, 0.022, g); mesh(cylG(0.062, 0.062, 0.02, 20), chrome(), 0, 0, 0.03, g).rotation.x = Math.PI / 2; hub(g, r); },
  gold(g) { tire(g, 0.038, 1.2); const gold = mat(0xffc93a, { metalness: 0.75, roughness: 0.22, emissive: 0x3a2600 });
    mesh(torG(0.105, 0.016), gold, 0, 0, 0, g); spokes(g, gold, 4, 0.2, 0.022, 0.03);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ball(g, gold, 0.012, Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0.042); }
    hub(g, gold, 0.045, 0.14); ball(g, glow(0xff2d55), 0.018, 0, 0, 0.075); },
};

export function makeWheel(kind, front = false) {
  const g = new THREE.Group();
  (WHEEL[kind] ?? WHEEL.flitzer)(g, front);
  return g;
}
