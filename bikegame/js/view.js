// 3D-Darstellung des laufenden Spiels.
import * as THREE from '../vendor/three.module.min.js';
import { U, mat, glow, mesh, rod, canvasTex, boxG, cylG, coneG, sphG, torG, capG, icoG, makeRider } from './models.js';
import { makeBikeBody, makeWheel } from './bikes.js';
import { THEMES, skyTexture, buildScenery, pine, palm, house, rng } from './scenery.js';
import { groundY, spikeBottom, riseHeight, fireOn, fallPiece, SPIKE_H, FALL_H } from './levels.js';
import { PPM } from './sim.js';

const ZF = 0.85, ZB = -0.85;                 // vordere / hintere Kante der Fahrbahn
const dotTex = () => canvasTex(64, 64, c => {
  const g = c.createRadialGradient(32, 32, 4, 32, 32, 31);
  g.addColorStop(0, '#fff'); g.addColorStop(0.6, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
});

export class View {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(34, 2, 0.5, 120);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.5);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -7, right: 7, top: 6, bottom: -6, near: 1, far: 30 });
    this.sun.shadow.bias = -0.002;
    this.head = new THREE.PointLight(0xfff0c0, 0, 6, 1.6);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.head);
    this.dot = dotTex();
    this.parts = [];
    for (let i = 0; i < 260; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dot, transparent: true, depthWrite: false }));
      s.visible = false; this.scene.add(s); this.parts.push({ s, life: 0 });
    }
    this.pi = 0;
    this.camX = 0; this.camY = 0; this.zoom = 1;
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.r.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  emit(x, y, z, o) {
    const p = this.parts[this.pi = (this.pi + 1) % this.parts.length];
    p.life = p.max = o.life ?? 0.7;
    p.vx = o.vx ?? 0; p.vy = o.vy ?? 0; p.vz = o.vz ?? 0; p.gy = o.g ?? 0; p.size = o.size ?? 0.12; p.grow = o.grow ?? 0; p.a = o.alpha ?? 1;
    p.s.position.set(x, y, z); p.s.material.color.set(o.color ?? 0xffffff); p.s.visible = true;
  }
  burst(x, y, n, o, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8);
      this.emit(x, y, (Math.random() - 0.5) * 0.6, { ...o, vx: Math.cos(a) * v, vy: Math.sin(a) * v + speed * 0.6, color: Array.isArray(o.color) ? o.color[i % o.color.length] : o.color });
    }
  }

  dispose() {
    if (!this.root) return;
    this.scene.remove(this.root);
    this.root.traverse(o => { if (o.userData.own) o.geometry.dispose(); });
    this.scene.background?.dispose?.();
    this.root = null;
  }

  // ---- Level aufbauen ----
  load(L, look, seed) {
    this.dispose();
    const T = THEMES[L.theme];
    this.L = L; this.T = T; this.look = look;
    const root = this.root = new THREE.Group();
    this.scene.add(root);
    this.scene.background = skyTexture(T);
    this.scene.fog = new THREE.Fog(T.fog, 18, 62);
    this.hemi.color.set(T.amb); this.hemi.groundColor.set(T.soil);
    this.sun.color.set(T.sun);
    this.hemi.intensity = T.night || L.theme === 'cave' ? 1.7 : 1.45;
    this.head.intensity = T.night || L.theme === 'cave' || L.theme === 'snow' ? 6 : 0;
    this.gy = x => groundY(L.pieces, x) ?? 0;

    this.buildTerrain(L, T, root);
    const x0 = L.pieces[0][0][0] * U, x1 = L.pieces[L.pieces.length - 1].at(-1)[0] * U;
    root.add(buildScenery(L.theme, x0, x1, seed));
    this.buildProps(L, T, root);
    this.buildBike(look);
    this.snow = L.theme === 'snow';
  }

  buildTerrain(L, T, root) {
    const C = v => new THREE.Color(v);
    const road = C(T.road), road2 = C(T.road).multiplyScalar(0.9), edge = C(T.edge), soil = C(T.soil), soil2 = C(T.soil).multiplyScalar(0.8), deep = C(T.deep);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
    let pos = [], col = [];
    const quad = (a, b, c, d, ca, cc) => {       // a,b oben – c,d unten
      for (const [p, k] of [[a, ca], [c, cc], [b, ca], [b, ca], [c, cc], [d, cc]]) { pos.push(...p); col.push(k.r, k.g, k.b); }
    };
    const flush = () => {
      if (!pos.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true; m.userData.own = true;
      root.add(m);
      pos = []; col = [];
    };
    const bottom = -9;
    L.pieces.forEach((piece, pi) => {
      const pts = piece.map(p => [p[0] * U, p[1] * U]);
      if (pi === 0) pts.unshift([pts[0][0] - 8, pts[0][1]]);
      if (pi === L.pieces.length - 1) pts.push([pts.at(-1)[0] + 10, pts.at(-1)[1]]);
      const fine = [pts[0]];                      // lange Geraden unterteilen (Streifen, Ausblenden)
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil((b[0] - a[0]) / 0.45));
        for (let k = 1; k <= n; k++) fine.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
      }
      let start = fine[0][0];
      for (let i = 1; i < fine.length; i++) {
        const [ax, ay] = fine[i - 1], [bx, by] = fine[i];
        const top = Math.floor(ax / 0.9) % 2 ? road : road2;
        quad([ax, ay, ZB], [bx, by, ZB], [ax, ay, ZF], [bx, by, ZF], top, top);
        const band = (z, d0, d1, c0, c1) => quad([ax, ay - d0, z], [bx, by - d0, z], [ax, ay - d1, z], [bx, by - d1, z], c0, c1);
        band(ZF + 0.02, 0, 0.11, edge, edge);
        band(ZF, 0.11, 0.55, soil, soil);
        band(ZF, 0.55, 0.62, soil2, soil2);
        band(ZF, 0.62, 2.4, soil, deep);
        quad([ax, ay - 2.4, ZF], [bx, by - 2.4, ZF], [ax, bottom, ZF], [bx, bottom, ZF], deep, deep);
        if (T.street) quad([ax, ay + 0.004, -0.5], [bx, by + 0.004, -0.5], [ax, ay + 0.004, -0.44], [bx, by + 0.004, -0.44], edge, edge);
        if (bx - start > 14) { flush(); start = bx; }
      }
      for (const [x, y] of [fine[0], fine.at(-1)]) {   // Stirnseiten an den Schluchten
        quad([x, y, ZB], [x, y, ZF], [x, y - 2.4, ZB], [x, y - 2.4, ZF], soil, deep);
        quad([x, y - 2.4, ZB], [x, y - 2.4, ZF], [x, bottom, ZB], [x, bottom, ZF], deep, deep);
      }
      flush();
    });
    // Wasser / Lava in den Lücken
    this.waves = [];
    if (T.water) for (const g of L.gaps) {
      const w = (g.x1 - g.x0) * U, y = (g.y - 70) * U;
      const m = T.lava ? glow(T.water, { emissiveIntensity: 0.8 }) : mat(T.water, { transparent: true, opacity: 0.85, roughness: 0.15, metalness: 0.3 });
      mesh(boxG(1, 1, 1), m, g.x0 * U + w / 2, y - 1.5, -0.6, root).scale.set(w, 3, 3.6);
      for (let x = g.x0 * U + 0.3; x < g.x1 * U - 0.2; x += 0.55) {
        const b = mesh(sphG(0.2, 8), m, x, y, ZF + 0.1 * Math.sin(x * 9), root);
        b.scale.set(1.5, 0.35, 1);
        this.waves.push({ m: b, y, p: x * 3 });
      }
    }
  }

  buildProps(L, T, root) {
    const gy = this.gy, P = (x, y) => [x * U, y * U];
    const add = (o, x, y, z = 0) => { o.position.set(x * U, y * U, z); root.add(o); return o; };
    const group = (x = 0, y = 0, z = 0) => add(new THREE.Group(), x, y, z);
    // Münzen
    const gold = mat(0xffd23f, { metalness: 0.75, roughness: 0.25, emissive: 0x6a4a00, emissiveIntensity: 0.6 });
    this.coins = L.coins.map(([x, y]) => {
      const g = group(x, y);
      mesh(cylG(0.11, 0.11, 0.035, 18), gold, 0, 0, 0, g).rotation.x = Math.PI / 2;
      mesh(torG(0.075, 0.012), mat(0xfff0a0, { metalness: 0.6 }), 0, 0, 0.022, g);
      return g;
    });
    // Deko am hinteren Fahrbahnrand
    const r = rng(L.decor.length * 991 + 7);
    for (const [x, y] of L.decor) {
      const g = group(x, y, ZB + 0.18);
      if (L.theme === 'snow' || L.theme === 'alps') pine(g, 0, 0, 0, 0.45 + r() * 0.2, L.theme === 'snow');
      else if (L.theme === 'beach') r() < 0.5 ? palm(g, 0, 0, 0, 0.5) : mesh(sphG(0.11), mat(0xff8a6a), 0, 0.04, 0, g);
      else if (T.street || L.theme === 'harbor' || L.theme === 'roofs') {
        const c = mat(L.theme === 'fire' ? 0xd62828 : L.theme === 'harbor' ? 0x22304a : 0xe0a81a);
        mesh(cylG(0.08, 0.1, 0.34), c, 0, 0.17, 0, g); mesh(sphG(0.09), c, 0, 0.36, 0, g);
        mesh(cylG(0.035, 0.035, 0.24), c, 0, 0.22, 0, g).rotation.z = Math.PI / 2;
      } else { const c = glow([0x9fd8ff, 0xffa8e8, 0xb8ffb0][r() * 3 | 0], { emissiveIntensity: 0.55 });
        for (let i = 0; i < 3; i++) mesh(coneG(0.07, 0.34, 5), c, (i - 1) * 0.11, 0.14, 0, g).rotation.z = (1 - i) * 0.4; }
    }
    // Hindernisse am Boden
    for (const x of L.cacti) {
      const y = gy(x) - 4;
      for (const z of [-0.3, 0.32]) {
        const g = group(x, y, z);
        if (L.theme === 'desert') { const c = mat(0x3f9a4a);
          rod(g, c, [0, 0, 0], [0, 0.48, 0], 0.075, true); rod(g, c, [0, 0.2, 0], [0.15, 0.24, 0], 0.045, true); rod(g, c, [0.15, 0.24, 0], [0.15, 0.4, 0], 0.045, true);
          rod(g, c, [0, 0.14, 0], [-0.13, 0.17, 0], 0.04, true); rod(g, c, [-0.13, 0.17, 0], [-0.13, 0.3, 0], 0.04, true); mesh(sphG(0.035), mat(0xff5a8a), 0, 0.57, 0, g);
        } else if (T.street || L.theme === 'harbor') { mesh(boxG(0.3, 0.05, 0.3), mat(0x22252c), 0, 0.04, 0, g);
          mesh(coneG(0.13, 0.5), mat(0xff6a1a), 0, 0.3, 0, g); mesh(cylG(0.062, 0.082, 0.09), mat(0xffffff), 0, 0.3, 0, g);
        } else if (L.theme === 'beach') { const c = mat(0xe8452b); mesh(sphG(0.15), c, 0, 0.14, 0, g).scale.y = 0.65;
          for (const s of [-1, 1]) { rod(g, c, [s * 0.1, 0.18, 0], [s * 0.18, 0.36, 0], 0.025); mesh(sphG(0.065, 8), c, s * 0.19, 0.4, 0, g); mesh(sphG(0.03, 8), mat(0x15171b), s * 0.05, 0.27, 0.06, g); }
        } else { const c = L.theme === 'cave' ? mat(0x9a80c8, { flatShading: true }) : L.theme === 'snow' ? mat(0xbfefff, { roughness: 0.1, metalness: 0.4 }) : mat(0x7a3fd0, { emissive: 0x3a1070 });
          for (let i = 0; i < 3; i++) mesh(coneG(0.08, 0.55 - Math.abs(i - 1) * 0.16, 5), c, (i - 1) * 0.11, 0.24 - Math.abs(i - 1) * 0.08, 0, g).rotation.z = (1 - i) * 0.35; }
      }
    }
    const spikeCol = L.theme === 'snow' ? 0x9fe0ff : L.theme === 'beach' ? 0x7a3fa8 : L.theme === 'fire' ? 0xd9482b : 0xc9ced4;
    for (const s of L.groundSpikes) {
      const g = group(s.x, gy(s.x) - 3), w = s.w * U;
      mesh(boxG(1, 0.08, 1.5), mat(0x2a2d36), 0, 0.04, 0, g).scale.x = w;
      const n = Math.max(2, Math.round(w / 0.2));
      for (let i = 0; i < n; i++) for (const z of [-0.55, 0, 0.55]) mesh(coneG(0.09, 0.3, 6), mat(spikeCol, { metalness: 0.5, roughness: 0.3 }), -w / 2 + (i + 0.5) * w / n, 0.22, z, g);
    }
    // Fahnen und Ziel
    this.flags = L.checkpoints.map(x => {
      const g = group(x, gy(x) - 2, ZB + 0.12);
      rod(g, mat(0xdde2e8), [0, 0, 0], [0, 0.85, 0], 0.022);
      const f = mesh(boxG(0.36, 0.22, 0.02), new THREE.MeshStandardMaterial({ color: 0xe8b23a }), 0.2, 0.72, 0, g);
      return f;
    });
    {
      const g = group(L.finishX, gy(L.finishX) - 2);
      const checker = canvasTex(256, 64, c => {
        for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { c.fillStyle = (x + y) % 2 ? '#15171b' : '#fff'; c.fillRect(x * 16, y * 16, 16, 16); }
        c.fillStyle = '#ff6a1a'; c.fillRect(64, 12, 128, 40); c.fillStyle = '#fff'; c.font = 'bold 32px sans-serif'; c.textAlign = 'center'; c.fillText('ZIEL', 128, 44);
      });
      for (const z of [ZB, ZF]) rod(g, mat(0xdde2e8, { metalness: 0.6 }), [0, 0, z], [0, 1.6, z], 0.055);
      const banner = mesh(boxG(1.7, 0.42, 0.05), new THREE.MeshStandardMaterial({ map: checker }), 0, 1.6, 0, g);
      banner.rotation.y = Math.PI / 2.6;
    }
    // Sprungwolken / Sprungbretter
    this.bouncers = L.bouncers.map(x => {
      const g = group(x, gy(x));
      if (L.theme === 'beach') { mesh(boxG(1.1, 0.07, 1.2), mat(0xc8823a), 0, 0.14, 0, g); for (const s of [-0.3, 0.3]) mesh(torG(0.09, 0.025), mat(0x9aa3ad), s, 0.06, 0.4, g); }
      else { for (const [dx, rr] of [[-0.34, 0.2], [0, 0.27], [0.34, 0.2]]) mesh(sphG(rr, 12), mat(0xffffff, { emissive: 0xff9ddb, emissiveIntensity: 0.3 }), dx, 0.02, 0, g).scale.y = 0.55;
        mesh(coneG(0.12, 0.2, 4), glow(0xffd23f), 0, 0.3, ZF * 0.8, g); }
      return g;
    });
    // Pendel
    this.pendulums = L.pendulums.map(p => {
      const g = group(p.x, p.pivotY), len = p.length * U;
      rod(g, mat(0x6b7178, { metalness: 0.7 }), [0, 0, 0], [0, -len, 0], 0.025);
      mesh(sphG(0.27), mat(0x2a2d36, { metalness: 0.6, roughness: 0.35 }), 0, -len, 0, g);
      const ico = new THREE.IcosahedronGeometry(1, 0).attributes.position, seen = new Set();
      for (let i = 0; i < ico.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(ico, i).normalize(), k = v.toArray().map(n => n.toFixed(2)).join();
        if (seen.has(k)) continue; seen.add(k);
        const c = mesh(coneG(0.07, 0.2, 6), mat(spikeCol, { metalness: 0.5 }), v.x * 0.32, -len + v.y * 0.32, v.z * 0.32, g);
        c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      }
      const beam = group(p.x, p.pivotY);
      mesh(boxG(1.2, 0.14, 0.2), mat(0x44445a), 0, 0.08, 0, beam);
      rod(beam, mat(0x44445a), [0.55, 0, ZB - 0.3], [0.55, 0.1, 0], 0.06);
      rod(beam, mat(0x44445a), [0.55, -(p.length + 130) * U, ZB - 0.3], [0.55, 0, ZB - 0.3], 0.08);
      return g;
    });
    // Schwebeplatten
    this.platforms = L.platforms.map(p => {
      const g = group(p.x, p.y - 13), w = p.w * U;
      const stone = L.theme === 'cave';
      for (let x = -w / 2; x < w / 2 - 0.05; x += 0.3) mesh(boxG(1, 0.24, 1.6), mat(stone ? 0x6a5a80 : x * 10 % 2 ? 0xb8742f : 0xa0642a, { flatShading: stone }), x + Math.min(0.28, w / 2 - x) / 2, 0, 0, g).scale.x = Math.min(0.28, w / 2 - x);
      return g;
    });
    // Schneemauern und Lawine
    this.walls = L.walls.map(x => {
      const g = group(x, gy(x) - 4);
      for (let row = 0; row < 6; row++) for (let k = -3; k <= 3; k++) mesh(boxG(0.3, 0.19, 0.24), mat(row % 2 ? 0xeaf6ff : 0xcfe8ff), (row % 2) * 0.06, 0.1 + row * 0.2, k * 0.25 + (row % 2) * 0.1, g);
      return g;
    });
    this.avalanche = null;
    if (L.avalanches.length) {
      const g = this.avalanche = group(0, 0);
      const rr = rng(5);
      for (let i = 0; i < 40; i++) mesh(icoG(1, 1), mat(0xf4faff, { flatShading: true }), -rr() * 2.6, rr() * 1.8 * (1 - rr() * 0.4), (rr() - 0.5) * 2, g).scale.setScalar(0.22 + rr() * 0.45);
      g.visible = false;
    }
    // Loopings
    for (const l of L.loops) {
      const rt = l.r + 31, y = gy(l.x);
      const colr = L.theme === 'cave' ? 0xd45cc8 : 0xff6a1a;
      const ring = (x, from, len) => { for (const z of [ZB * 0.7, ZF * 0.7]) { const t = mesh(torG((rt + 4) * U, 0.05, len, 48), mat(colr, { emissive: colr, emissiveIntensity: 0.35, metalness: 0.4 }), x * U, (y + rt) * U, z, root); t.rotation.z = from; } };
      if (l.len) { ring(l.x, -Math.PI / 2, Math.PI); ring(l.x - l.len, Math.PI / 2, Math.PI);
        mesh(boxG(1, 0.1, 1.3), mat(0x5a4a6e), (l.x - l.len / 2) * U, (y + 2 * rt + 6) * U, 0, root).scale.x = l.len * U;
      } else ring(l.x, 0, Math.PI * 2);
      for (let k = 1; k < 16; k++) {
        const phi = k / 16 * Math.PI * 2, cx = phi < Math.PI ? l.x : l.x - l.len;
        if (l.len === 0 && phi < 0.5) continue;
        const px = (cx + (rt + 4) * Math.sin(phi)) * U, py = (y + rt - (rt + 4) * Math.cos(phi)) * U;
        if (py > (y + 60) * U) rod(root, mat(0x8a8098), [px, py, ZB * 0.7], [px, py, ZF * 0.7], 0.02);
      }
    }
    // brennende Häuser
    this.fires = L.fires.map(x => {
      const y = gy(x) - 6, g = group(x, y, ZB - 0.6);
      house(g, 0, 0, 0); g.scale.setScalar(1.25);
      const flames = group(x, y, ZB - 0.02);
      for (const [dx, dy, s] of [[-43, 66, 1], [41, 66, 1], [-22, 128, 0.9], [28, 134, 0.8], [0, 158, 0.75]]) {
        const f = new THREE.Group(); f.position.set(dx * U, dy * U, 0);
        mesh(coneG(0.18, 0.6, 7), glow(0xff5a1a), 0, 0.3, 0, f); mesh(coneG(0.1, 0.38, 7), glow(0xffd23f), 0, 0.19, 0.12, f);
        f.scale.setScalar(s); flames.add(f);
      }
      return flames;
    });
    // Räuber bzw. Patient mit Sanitäter, Fahrzeug daneben
    const amb = L.theme === 'ambulance';
    this.people = L.robbers.map(x => {
      const y = gy(x) - 4, fig = group(x, y, ZB - 0.15);
      const person = (dx, body, legs) => {
        const p = new THREE.Group(); p.position.x = dx;
        for (const s of [-0.08, 0.08]) rod(p, mat(legs), [s, 0, 0], [s, 0.34, 0], 0.055, true);
        rod(p, mat(body), [0, 0.38, 0], [0, 0.62, 0], 0.14, true);
        mesh(sphG(0.13), mat(0xf0b48a), 0, 0.91, 0, p);
        p.userData.arms = [-1, 1].map(s => { const a = new THREE.Group(); a.position.set(s * 0.17, 0.66, 0); rod(a, mat(body), [0, 0, 0], [s * 0.1, -0.28, 0], 0.045, true); p.add(a); return a; });
        fig.add(p); return p;
      };
      let main;
      if (amb) {
        main = person(-0.18, 0x6a7a98, 0x33405a); mesh(torG(0.12, 0.03), mat(0xffffff), 0, 0.97, 0, main).rotation.x = Math.PI / 2;
        const medic = person(0.32, 0xf26a21, 0xf26a21); mesh(boxG(0.12, 0.04, 0.02), mat(0xffffff), 0, 0.5, 0.15, medic); mesh(boxG(0.04, 0.12, 0.02), mat(0xffffff), 0, 0.5, 0.15, medic);
      } else {
        main = person(0, 0xf4f4f4, 0x33405a);
        for (let k = 0; k < 3; k++) mesh(torG(0.145, 0.022), mat(0x22252c), 0, 0.4 + k * 0.1, 0, main).rotation.x = Math.PI / 2;
        mesh(boxG(0.24, 0.06, 0.05), mat(0x15171b), 0, 0.93, 0.11, main);
        mesh(sphG(0.17), mat(0xa8803c), 0.3, 0.17, 0.05, main);
      }
      const car = group(x + 120, y - 2, ZB - 0.7);
      const body = mat(amb ? 0xf8f8f8 : 0x2b4fb0);
      mesh(boxG(1.35, amb ? 0.62 : 0.36, 0.7), body, 0, amb ? 0.45 : 0.34, 0, car);
      if (!amb) mesh(boxG(0.7, 0.3, 0.66), mat(0xf0f2f6), -0.08, 0.66, 0, car);
      mesh(boxG(0.3, 0.22, 0.72), mat(0x9fd4ff, { roughness: 0.1 }), amb ? 0.45 : 0.1, amb ? 0.58 : 0.66, 0, car);
      if (amb) { mesh(boxG(1.36, 0.1, 0.72), mat(0xf26a21), 0, 0.33, 0, car); mesh(boxG(0.26, 0.08, 0.72), mat(0xd62828), -0.25, 0.56, 0, car); mesh(boxG(0.08, 0.26, 0.72), mat(0xd62828), -0.25, 0.56, 0, car); }
      for (const s of [-0.45, 0.45]) { mesh(cylG(0.16, 0.16, 0.76), mat(0x15171b), s, 0.17, 0, car).rotation.x = Math.PI / 2; mesh(cylG(0.07, 0.07, 0.78), mat(0xc9ced4), s, 0.17, 0, car).rotation.x = Math.PI / 2; }
      const lights = [mesh(sphG(0.07), glow(0xff3b3b), -0.2, 0.86, 0, car), mesh(sphG(0.07), glow(0x3d7bff), 0, 0.86, 0, car)];
      return { fig, main, lights, caught: false };
    });
    // Fässer und Wippen (Positionen kommen aus der Physik)
    this.propViews = [];
    for (const x of L.seesaws) mesh(coneG(0.26, 0.44, 4), mat(0x6a4428), x * U, (gy(x) + 20) * U, 0, root).rotation.y = Math.PI / 4;
    const barrel = () => { const g = new THREE.Group(); mesh(cylG(0.11, 0.11, 0.32, 14), mat(0xc0392b, { metalness: 0.3 }), 0, 0, 0, g);
      for (const y of [-0.09, 0.09]) mesh(torG(0.113, 0.012), mat(0x2a2d36), 0, y, 0, g).rotation.x = Math.PI / 2; return g; };
    const plank = () => { const g = new THREE.Group(); mesh(boxG(2.8, 0.14, 1.3), mat(0xb8742f), 0, 0, 0, g); for (let x = -1.2; x <= 1.2; x += 0.4) mesh(boxG(0.03, 0.15, 1.31), mat(0x7a4a1c), x, 0, 0, g); return g; };
    for (const x of L.barrels) for (const z of [0]) { const v = barrel(); v.position.z = z; root.add(v); this.propViews.push(v); }
    for (const x of L.seesaws) { const v = plank(); root.add(v); this.propViews.push(v); }
    this.buildTraps(L, root, spikeCol);
  }

  buildTraps(L, root, spikeCol) {
    const snow = L.theme === 'snow', uni = L.theme === 'unicorn';
    const dragon = (color) => {
      const g = new THREE.Group(), m = mat(color, { flatShading: true }), belly = mat(0xffd96a);
      mesh(sphG(0.3), m, 0, 0.4, 0, g).scale.set(1.3, 0.9, 1);
      mesh(sphG(0.2), belly, -0.05, 0.3, 0.1, g).scale.set(1.3, 0.7, 1);
      mesh(sphG(0.2), m, -0.42, 0.58, 0, g); mesh(boxG(0.22, 0.13, 0.24), m, -0.6, 0.52, 0, g);
      for (const s of [-1, 1]) { mesh(sphG(0.045), glow(0xffffff), -0.52, 0.66, s * 0.13, g); mesh(sphG(0.022), mat(0x15171b), -0.56, 0.66, s * 0.155, g); mesh(coneG(0.04, 0.16, 6), belly, -0.34, 0.8, s * 0.09, g); }
      for (let i = 0; i < 4; i++) mesh(coneG(0.09 - i * 0.015, 0.26, 6), m, 0.36 + i * 0.15, 0.4 - i * 0.03, 0, g).rotation.z = -Math.PI / 2;
      const wings = [-1, 1].map(s => { const w = new THREE.Group(); w.position.set(0, 0.55, s * 0.2);
        mesh(coneG(0.34, 0.7, 3), mat(0xc86bff, { flatShading: true, side: THREE.DoubleSide }), 0.05, 0.32, 0, w).scale.z = 0.12; w.userData.s = s; g.add(w); return w; });
      g.userData.wings = wings;
      return g;
    };
    this.traps = L.spikes.map(s => {
      const g = new THREE.Group(); root.add(g);
      const o = { s, g, x: s.x * U };
      if (s.kind === 'hang') {
        const w = s.width * U, h = SPIKE_H * U;
        if (uni) { const d = dragon(0x6a35b8); d.position.y = 0.2; g.add(d); o.wings = d.userData.wings;
          for (let i = 0; i < 4; i++) mesh(coneG(0.06, 0.24, 6), mat(0xfff0a0), (i - 1.5) * w / 4, 0.14, 0, g).rotation.x = Math.PI;
        } else if (snow) {
          const ice = mat(0xbfefff, { roughness: 0.08, metalness: 0.35 });
          mesh(boxG(1, 0.3, 1.3), mat(0xeaf8ff), 0, h - 0.15, 0, g).scale.x = w + 0.08;
          for (let i = 0; i < 5; i++) for (const z of [-0.35, 0.35]) mesh(coneG(0.1, 0.62 + (i % 2) * 0.1, 6), ice, (i - 2) * w / 5, h - 0.6 - (i % 2) * 0.05, z, g).rotation.x = Math.PI;
          mesh(cylG(0.14, 0.2, 9, 7), ice, 0, h + 4.4, ZB, g);
        } else {
          mesh(boxG(1, 0.5, 1.3), mat(0x565b63, { metalness: 0.6, roughness: 0.4 }), 0, h - 0.3, 0, g).scale.x = w;
          mesh(boxG(1.01, 0.1, 1.32), mat(0xffd23f), 0, h - 0.3, 0, g).scale.x = w;
          for (let i = 0; i < 4; i++) for (const z of [-0.45, 0, 0.45]) mesh(coneG(w / 9, 0.4, 6), mat(0xc9ced4, { metalness: 0.7, roughness: 0.25 }), (i - 1.5) * w / 4, h - 0.74, z, g).rotation.x = Math.PI;
          for (let k = 0; k < 40; k++) mesh(torG(0.06, 0.016, Math.PI * 2, 10), mat(0x8a929b, { metalness: 0.7 }), 0, h + k * 0.1, 0, g).rotation.y = k % 2 ? Math.PI / 2 : 0;
        }
      } else if (s.kind === 'rise') {
        const skin = mat(snow ? 0xf4f8ff : 0xd9a05a, { flatShading: snow });
        const w = s.width * U * 0.42;
        mesh(capG(w, 2.4), skin, 0, -1.3, 0, g);
        if (snow) { mesh(sphG(0.2), mat(0x8fc8f0), 0, -0.22, w * 0.7, g).scale.z = 0.5;
          for (const d of [-1, 1]) { mesh(coneG(0.08, 0.24, 6), mat(0x8a7a6a), d * 0.24, 0.12, 0, g).rotation.z = -d * 0.5; rod(g, skin, [d * w, -0.45, 0], [d * (w + 0.22), -0.12, 0.1], 0.09, true); }
        } else for (let k = 0; k < 6; k++) mesh(torG(w, 0.035), mat(0xb87a3a), 0, -0.45 - k * 0.3, 0, g).rotation.x = Math.PI / 2;
        for (const d of [-0.11, 0.11]) { mesh(sphG(0.07), mat(0xffffff), d, -0.14, w * 0.85, g); mesh(sphG(0.033), mat(0x15171b), d, -0.14, w * 0.85 + 0.065, g); }
        mesh(boxG(0.2, 0.06, 0.05), mat(0x4a1c1c), 0, -0.34, w * 0.96, g);
        const mound = mesh(coneG(0.7, 0.3, 12), mat(snow ? 0xffffff : 0xc0703a, { flatShading: true }), s.x * U, (s.bottom + 8) * U, 0, root);
        mound.scale.z = 1.2;
      } else if (s.kind === 'fire') {
        g.position.set(s.x * U, s.bottom * U, 0);
        const d = dragon(0x2f8a58); d.position.set(1.5, 1.55, 0); g.add(d); o.wings = d.userData.wings;
        for (const [dx, rr] of [[1.25, 0.25], [1.6, 0.33], [1.95, 0.24]]) mesh(sphG(rr, 10), mat(0x8a80b0), dx, 1.55, 0, g).scale.y = 0.6;
        const fire = new THREE.Group();
        for (let i = 0; i < 16; i++) {
          const k = i / 15, m = mesh(sphG(0.1 + k * 0.24, 8), glow([0xffe066, 0xff9a1a, 0xff4a1a][i % 3], { transparent: true, opacity: 0.8 }), 0.9 - k * 1.3, 2.05 - k * 1.75, (i % 3 - 1) * 0.25, fire);
          m.userData.base = 1;
        }
        g.add(fire); o.fire = fire;
      } else {
        const stone = mat(snow ? 0x9fd0ee : 0x7a4a38, { flatShading: true });
        const arch = new THREE.Group(); arch.position.set(s.x * U, s.bottom * U, 0); root.add(arch);
        for (const d of [-2, 2]) mesh(cylG(0.28, 0.45, 5.2, 7), stone, d, 2.2, ZB - 0.4, arch);
        for (let k = -6; k <= 6; k++) mesh(icoG(0.45), stone, k * 0.34, 4.9 - k * k * 0.012, ZB - 0.3 + (k % 2) * 0.2, arch);
        const piece = snow ? mesh(coneG(0.2, 0.7, 6), mat(0xbfefff, { roughness: 0.1 }), 0, 0, 0, g) : mesh(icoG(0.24), stone, 0, 0, 0, g);
        if (snow) piece.rotation.x = Math.PI;
        o.piece = piece;
        o.shadow = mesh(cylG(0.3, 0.3, 0.01, 20), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.45 }), 0, 0, 0, root);
      }
      return o;
    });
  }

  buildBike(look) {
    for (const k of ['bikeG', 'rearG', 'frontG', 'riderG']) if (this[k]) this.scene.remove(this[k]);
    this.bikeG = new THREE.Group();
    this.bikeG.add(makeBikeBody(look.bike));
    this.riderG = new THREE.Group();
    this.riderG.add(makeRider(look.helmet, look.outfit));
    this.rearG = makeWheel(look.bike); this.frontG = makeWheel(look.bike, true);
    this.scene.add(this.bikeG, this.riderG, this.rearG, this.frontG);
  }

  // ---- jedes Bild ----
  frame(S, dt) {
    const L = this.L, t = performance.now() / 1000, bike = S.bike;
    const place = (o, b) => { const p = b.getPosition(); o.position.set(p.x * PPM * U, p.y * PPM * U, o.position.z); o.rotation.z = b.getAngle(); };
    place(this.bikeG, bike.body); place(this.rearG, bike.rear); place(this.frontG, bike.front);
    place(this.riderG, bike.rider ?? bike.body);
    const beacon = this.bikeG.children[0].userData.beacon;
    if (beacon) beacon.visible = Math.sin(t * 14) > -0.2;
    for (const [i, f] of (this.bikeG.children[0].userData.flames ?? []).entries())
      f.scale.setScalar((S.controls.gas ? 1.15 : 0.55) + Math.sin(t * 37 + i * 2) * 0.18);

    const bx = bike.body.getPosition().x * PPM, by = bike.body.getPosition().y * PPM;
    const v = bike.body.getLinearVelocity(), vx = v.x * PPM, vy = v.y * PPM, speed = Math.hypot(vx, vy);
    // Kamera
    const tx = (bx + 95 + Math.max(-60, Math.min(200, vx * 0.28))) * U, ty = (by + 62 + Math.max(-60, Math.min(60, vy * 0.08))) * U;
    const k = 1 - Math.exp(-dt * 5);
    if (this.snapCam) { this.camX = tx; this.camY = ty; this.zoom = 1; this.snapCam = false; }
    this.camX += (tx - this.camX) * k; this.camY += (ty - this.camY) * k * 0.8;
    this.zoom += (1 + Math.min(0.24, speed / 3000) - this.zoom) * k * 0.5;
    const tan = Math.tan(this.cam.fov * Math.PI / 360);
    const dist = Math.max(5.1 / (2 * tan), 8.6 / (2 * tan * this.cam.aspect)) * this.zoom;
    this.cam.position.set(this.camX - dist * 0.2, this.camY + dist * 0.2, dist);
    this.cam.lookAt(this.camX, this.camY, -0.4);
    this.sun.position.set(this.camX - 3, this.camY + 9, 7);
    this.sun.target.position.set(this.camX, this.camY - 1, 0);
    this.head.position.set(bx * U + 0.9, by * U + 0.5, 0.5);

    // Staub und Spuren
    const rear = bike.rear.getPosition();
    if (S.state === 'running' && (S.controls.gas || speed > 300) && Math.abs(vy) < 90 && speed > 60 && Math.random() < 0.6)
      this.emit(rear.x * PPM * U - 0.06, rear.y * PPM * U - 0.13, (Math.random() - 0.5) * 0.2, { color: this.L.theme === 'desert' ? 0xffc090 : 0xffffff, vx: -0.7 - Math.random(), vy: 0.3 + Math.random() * 0.5, size: 0.13, grow: 0.4, alpha: 0.5, life: 0.55 });
    if (S.state === 'running' && speed > 120 && (this.look.bike === 'unicorn' || this.look.bike === 'gold')) {
      const cols = this.look.bike === 'gold' ? [0xffe17a] : [0xff5e7e, 0xffb347, 0xffe66b, 0x7be07b, 0x6bc5ff, 0xb28dff];
      this.emit(rear.x * PPM * U - 0.12, rear.y * PPM * U + 0.05 + (Math.random() - 0.5) * 0.15, 0, { color: cols[Math.floor(t * 12) % cols.length], size: this.look.bike === 'gold' ? 0.07 : 0.2, life: 0.8, vx: -0.3 });
    }
    if (this.snow && Math.random() < 0.7) this.emit(this.camX + (Math.random() - 0.4) * 12, this.camY + 3.4, -3 + Math.random() * 4, { vx: -0.3, vy: -1.1 - Math.random() * 0.6, size: 0.05, life: 4.5, alpha: 0.9 });

    for (const p of this.parts) {
      if (!p.s.visible) continue;
      p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; continue; }
      p.vy += p.gy * dt;
      p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
      const age = 1 - p.life / p.max;
      p.s.scale.setScalar(p.size * (1 + p.grow * age * 3));
      p.s.material.opacity = p.a * Math.min(1, p.life / p.max * 2.5);
    }

    S.coins.forEach((c, i) => { const m = this.coins[i]; m.visible = !c.got; m.rotation.y = t * 3 + i * 0.4; });
    this.flags.forEach((f, i) => f.material.color.set(i < S.reached ? 0x2ee28a : 0xe8b23a));
    for (const w of this.waves) w.m.position.y = w.y + 0.06 * Math.sin(t * 2.4 + w.p);
    S.props.forEach((p, i) => { const view = this.propViews[i]; if (view) place(view, p.body); });
    S.pendulums.forEach((o, i) => this.pendulums[i].rotation.z = o.angle);
    S.platforms.forEach((o, i) => { const p = o.body.getPosition(); this.platforms[i].position.set(p.x * PPM * U, p.y * PPM * U, 0); });
    S.walls.forEach((w, i) => this.walls[i].visible = !w.broken);
    if (this.avalanche) {
      this.avalanche.visible = S.aval.idx != null;
      if (this.avalanche.visible) {
        this.avalanche.position.set(S.aval.x * U, this.gy(S.aval.x - 60) * U, 0);
        this.avalanche.children.forEach((c, i) => { c.rotation.z -= dt * (2 + i % 3); });
      }
    }
    S.fires.forEach((f, i) => {
      const g = this.fires[i], rest = Math.max(0, 1 - f.progress);
      g.visible = !f.out;
      g.children.forEach((c, k) => { const s = (0.3 + 0.7 * rest) * (1 + 0.18 * Math.sin(t * 11 + k * 2)); c.scale.set(s * 0.95, s, s); });
      if (f.progress > 0 && !f.out) for (let n = 0; n < 2; n++) {
        const sx = bx * U + 0.2, sy = by * U + 0.45, dx = f.x * U - sx, dy = (f.y + 100) * U - sy, T = 0.45;
        this.emit(sx, sy, -0.1, { color: 0x7fd3ff, vx: dx / T + (Math.random() - 0.5), vy: dy / T + 2.2, vz: -1.5 / T * 0.6, g: -9.8, size: 0.09, life: T });
      }
    });
    S.robbers.forEach((r, i) => {
      const p = this.people[i];
      const up = r.caught ? (L.theme === 'ambulance' ? 1.2 : 2.6) : 0;
      (p.main.userData.arms ?? []).forEach((a, k) => a.rotation.z += ((k ? 1 : -1) * up - a.rotation.z) * k * 0 + ((k ? 1 : -1) * up - a.rotation.z) * Math.min(1, dt * 12));
      const on = Math.sin(t * 9) > 0;
      p.lights[0].visible = on; p.lights[1].visible = !on;
    });
    this.traps.forEach((o, i) => {
      const s = o.s, st = S.spikeTime;
      if (o.wings) o.wings.forEach(w => w.rotation.x = w.userData.s * (0.5 + 0.6 * Math.sin(t * 9)));
      if (s.kind === 'hang') o.g.position.set(s.x * U, spikeBottom(s, st) * U, 0);
      else if (s.kind === 'rise') o.g.position.set(s.x * U, (s.bottom + riseHeight(s, st)) * U, 0);
      else if (s.kind === 'fire') { o.fire.visible = fireOn(s, st); o.fire.children.forEach((c, k) => c.scale.setScalar(1 + 0.25 * Math.sin(t * 22 + k))); }
      else {
        const p = fallPiece(s, st, S.traps[i].fallStart);
        o.piece.visible = o.shadow.visible = !!p;
        if (p) { o.g.position.set((s.x + p.dx) * U, (s.bottom + p.h + 20) * U, 0); o.shadow.position.set((s.x + p.dx) * U, (s.bottom + 3) * U, 0); const k = 0.4 + 0.6 * (1 - p.h / FALL_H); o.shadow.scale.set(k, 1, k); }
      }
    });
    this.bouncers.forEach(b => b.scale.y += (1 - b.scale.y) * Math.min(1, dt * 9));
    this.r.render(this.scene, this.cam);
  }
}
