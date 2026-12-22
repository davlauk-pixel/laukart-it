// Streckenbau – Übertragung der Swift-Dateien (Level, Tricky, HardSegments, Obstacles, *Levels) nach JavaScript.
export const G = 1275;
export const SPIKE_H = 96, FALL_H = 430;
const PI = Math.PI;

function range(v, k, len, drop) {                     // JumpMath.range
  const vl = Math.sqrt(Math.max(0, v * v - 2 * G * k));
  const th = Math.atan(2 * k / len);
  const vx = vl * Math.cos(th), vy = vl * Math.sin(th);
  return vx * (vy + Math.sqrt(vy * vy + 2 * G * Math.max(0, drop))) / G;
}

export function groundY(pieces, x) {
  for (const p of pieces) {
    if (!p.length || x < p[0][0] || x > p[p.length - 1][0]) continue;
    for (let i = 1; i < p.length; i++) if (p[i][0] >= x) {
      const a = p[i - 1], b = p[i];
      const t = b[0] === a[0] ? 0 : (x - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return null;
}

// ---- Fallen ----
export const spikeBottom = (s, t) => s.amp > 0 ? s.bottom + s.amp * (0.5 + 0.5 * Math.sin(2 * PI * t / s.period + s.phase)) : s.bottom;
export const riseHeight = (s, t) => -70 + 300 * Math.max(0, Math.sin(2 * PI * t / s.period + s.phase));
export const fireOn = (s, t) => { const f = (t / s.period + s.phase / (2 * PI)) % 1; return (f < 0 ? f + 1 : f) < 0.42; };
export function fallPiece(s, t, start) {
  if (start == null || t < start) return null;
  const tau = (t - start) % s.period, k = Math.floor((t - start) / s.period);
  const h = FALL_H - 0.5 * G * tau * tau;
  return h > 0 ? { dx: [-36, 30, -6, 18][k % 4], h } : null;
}
/** Gefährlicher Bereich {x0,y0,x1,y1} oder null. */
export function hitRect(s, t, fallStart) {
  const r = (x, y, w, h) => ({ x0: x, y0: y, x1: x + w, y1: y + h });
  switch (s.kind) {
    case 'hang': return r(s.x - s.width / 2 + 6, spikeBottom(s, t) + 4, s.width - 12, SPIKE_H - 10);
    case 'rise': { const h = riseHeight(s, t); return h > 4 ? r(s.x - s.width / 2 + 6, s.bottom - 80, s.width - 12, h + 80) : null; }
    case 'fire': return fireOn(s, t) ? r(s.x - 75, s.bottom, 150, 105) : null;
    default: { const p = fallPiece(s, t, fallStart); return p ? r(s.x + p.dx - 22, s.bottom + p.h, 44, 40) : null; }
  }
}

// ---- Baumeister ----
class Builder {
  constructor(x, y) {
    this.x = x; this.y = y; this.pieces = []; this.gaps = []; this.cur = [[x, y]];
    for (const k of ['checkpoints', 'barrels', 'seesaws', 'cacti', 'bouncers', 'bridges', 'spikes', 'slow', 'ice', 'fires', 'robbers',
      'loops', 'walls', 'avalanches', 'platforms', 'groundSpikes', 'pendulums', 'coinsAbs', 'coinsGround']) this[k] = [];
  }
  sample(dx, step, f) {
    const x0 = this.x, n = Math.max(2, Math.trunc(dx / step));
    for (let i = 1; i <= n; i++) { const t = i / n; this.cur.push([x0 + dx * t, f(t)]); }
    this.x = x0 + dx; this.y = this.cur[this.cur.length - 1][1];
  }
  flat(len) { this.line(len, 0); }
  line(dx, dy) { this.x += dx; this.y += dy; this.cur.push([this.x, this.y]); }
  ease(dx, dy) { const y0 = this.y; this.sample(dx, 14, t => y0 + dy * (1 - Math.cos(PI * t)) / 2); }
  kicker(dx, dy) { const y0 = this.y; this.sample(dx, 10, t => y0 + dy * t * t); }
  bumps(len, amp, wave) {
    const y0 = this.y, k = Math.max(1, Math.round(len / wave)), x0 = this.x;
    this.sample(len, 10, t => y0 + amp * (1 - Math.cos(2 * PI * k * t)) / 2);
    for (let j = 0; j < k; j++) this.coinsGround.push([x0 + len * (j + 0.5) / k, 40]);
  }
  gap(dx, toY) {
    this.pieces.push(this.cur);
    this.gaps.push({ x0: this.x, x1: this.x + dx, y: Math.min(this.y, toY) });
    this.x += dx; this.y = toY; this.cur = [[this.x, this.y]];
  }
  coinRow(n, x0, spacing = 48, height = 36) { for (let i = 0; i < n; i++) this.coinsGround.push([x0 + i * spacing, height]); }
  coinArc(a, b, n, lift) {
    for (let i = 0; i < n; i++) {
      const t = 0.15 + 0.7 * i / Math.max(1, n - 1);
      this.coinsAbs.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + lift * Math.sin(PI * t) + 40]);
    }
  }
  here() { return [this.x, this.y]; }
}
const settle = (b, base) => { if (Math.abs(b.y - base) > 0.5) b.ease(200, base - b.y); };

// ---- Wüsten-Stücke ----
function jump(b, runup, k, len, drop, want, v, landing = 400) {
  const base = b.y;
  b.flat(runup); b.kicker(len, k);
  const lip = b.here();
  const w = Math.min(want, 0.82 * range(v, k, len, drop));
  b.gap(w, lip[1] - drop);
  b.coinArc(lip, b.here(), 5, w * 0.3);
  b.ease(landing, base - b.y);
}

function desert(c, b, d) {
  const base = b.y;
  switch (c) {
    case 'F': b.coinRow(3, b.x + 80); b.flat(300); break;
    case 'K': b.checkpoints.push(b.x + 80); b.flat(220); break;
    case 'H': { const h = 60 + 70 * d; b.ease(300, h); b.coinRow(3, b.x + 10, 40, 40); b.flat(120); b.ease(300, -h); break; }
    case 'W': b.bumps(760, 22 + 28 * d, 230 - 50 * d); break;
    case 'J': jump(b, 260, 75 + 30 * d, 210, 50 + 20 * d, 200 + 130 * d, 660); b.flat(120); break;
    case 'C': {
      b.flat(280);
      const k = 70 + 15 * d;
      b.kicker(160, k);
      const lip = b.x, r = range(700, k, 160, k);
      b.ease(110, -k);
      const n = 1 + Math.round(2.6 * d);
      let cx = lip + 100, placed = 0;
      while (placed < n && cx < lip + 0.58 * r) { b.cacti.push(cx); cx += 55; placed++; }
      b.coinRow(Math.max(1, placed) + 1, lip + 70, 55, 130);
      b.flat(420); break;
    }
    case 'S':
      b.ease(300, 130); b.flat(100);
      for (let i = 0; i < 5; i++) { b.coinsGround.push([b.x + 60, 34]); b.flat(130); b.line(6, -26); }
      b.flat(80); break;
    case 'D':
      b.ease(350, 100); b.flat(80); b.ease(500, -260); b.flat(60);
      jump(b, 0, 110, 220, 70, 300 + 140 * d, 840, 450);
      b.flat(150); b.coinRow(3, b.x - 120); b.ease(400, base - b.y); break;
    case 'I':
      jump(b, 260, 90, 200, 50, 210 + 60 * d, 660, 150);
      b.flat(420); b.coinRow(3, b.x - 300);
      jump(b, 0, 60, 160, 30, 180 + 60 * d, 560, 300);
      b.ease(200, base - b.y); break;
    case 'P': { const depth = 100 + 50 * d; b.ease(330, -depth); b.coinRow(2, b.x - 20, 50, 30); b.flat(60); b.ease(330, depth); break; }
    case 'V': b.seesaws.push(b.x + 260); b.flat(650); break;
    case 'B': b.barrels.push(b.x + 150, b.x + 176, b.x + 163); b.coinRow(3, b.x + 260); b.flat(450); break;
    case 'T': { const h = 110 + 40 * d; b.ease(260, h); b.coinRow(3, b.x + 30); b.flat(200); b.line(6, -h); b.flat(200); break; }
    case 'A': {
      const h = 240 + 90 * d;
      b.flat(120); b.ease(620, h); b.coinRow(3, b.x + 20, 44, 40); b.flat(160); b.kicker(150, 36);
      const lip = b.here(), drop = 90 + 40 * d;
      const w = Math.min(260 + 120 * d, 0.8 * range(520, 36, 150, drop));
      b.gap(w, lip[1] - drop); b.coinArc(lip, b.here(), 5, w * 0.25);
      b.ease(760, base - b.y); b.flat(120); break;
    }
    case 'Z':
      [100 + 40 * d, 150 + 60 * d, 200 + 80 * d].forEach((h, k) => {
        b.ease(300 + k * 40, h); b.coinRow(2, b.x - 10, 40, 44); b.flat(40); b.ease(300 + k * 40, -h);
      });
      b.flat(160); break;
    case 'L': {
      const h = 220 + 80 * d;
      b.ease(800, h); b.flat(200); b.kicker(170, 50);
      const lip = b.here(), drop = h + 50 - 60;
      const w = Math.min(340 + 160 * d, 0.8 * range(620, 50, 170, drop));
      b.gap(w, lip[1] - drop); b.coinArc(lip, b.here(), 6, w * 0.3);
      b.ease(520, base - b.y); b.flat(200); break;
    }
    case 'X':
      jump(b, 260, 80 + 25 * d, 210, 60, 210 + 110 * d, 660, 320);
      jump(b, 60, 70 + 20 * d, 190, 60, 190 + 100 * d, 600, 400);
      b.flat(100); break;
  }
  settle(b, base);
}

// ---- Knifflige Stücke ----
const TRICKY = new Set(['SR', 'SD', 'HR', 'N', 'WU', 'YE', 'FD', 'ST', 'IC']);
const lipHeight = (v, th, dx) => { const c = Math.cos(th); return dx * Math.tan(th) - G * dx * dx / (2 * v * v * c * c); };
const lipRange = (v, th, drop) => { const vx = v * Math.cos(th), vy = v * Math.sin(th); return vx * (vy + Math.sqrt(vy * vy + 2 * G * drop)) / G; };
function clearance(v, th, dx, half, floor) {
  let top = floor;
  for (let x = dx - half - 45; x <= dx + half + 45; x += 5) top = Math.max(top, lipHeight(v, th, Math.max(0, x)));
  return top + 108;
}
const spike = (o) => ({ amp: 0, period: 3, phase: 0, kind: 'hang', ...o });

function tricky(c, b, d) {
  const base = b.y;
  switch (c) {
    case 'SR': {
      b.flat(340);
      const k = 70 + 30 * d, len = 200, drop = 30, vs = 470 - 20 * d, z0 = b.x - 520;
      b.kicker(len, k);
      const lip = b.here(), th = Math.atan(2 * k / len);
      b.slow.push({ x0: z0, x1: lip[0], v: vs });
      const rs = lipRange(vs, th, drop);
      b.gap(0.6 * rs, lip[1] - drop);
      const dx = 0.88 * rs;
      b.spikes.push(spike({ x: lip[0] + dx, bottom: lip[1] + clearance(vs, th, dx, 32, -drop), width: 64 }));
      for (let i = 1; i <= 4; i++) { const x = rs * i / 5; b.coinsAbs.push([lip[0] + x, lip[1] + lipHeight(vs, th, x) + 30]); }
      b.ease(520, base - b.y); b.flat(160); break;
    }
    case 'SD': {
      b.flat(280);
      const k = 90 + 20 * d, len = 180, vs = 430, z0 = b.x - 480;
      b.kicker(len, k);
      const lip = b.here(), th = Math.atan(2 * k / len);
      b.slow.push({ x0: z0, x1: lip[0], v: vs });
      b.spikes.push(spike({ x: lip[0] + 130, bottom: lip[1] + clearance(vs, th, 130, 35, -60), width: 70 }));
      b.coinRow(2, lip[0] + 40, 60, 30);
      b.ease(460, -k); b.flat(200); break;
    }
    case 'HR': {
      b.flat(700);
      const x = b.x + 300;
      b.slow.push({ x0: b.x - 690, x1: x - 260, v: 420 });
      b.spikes.push(spike({ x, bottom: b.y + 14, width: 70, amp: 300, period: 3.4 - 0.6 * d, phase: x % 7 }));
      b.coinRow(3, x - 48, 48, 30); b.flat(620); break;
    }
    case 'WU': case 'YE': {
      b.flat(700);
      const x = b.x + 300;
      b.slow.push({ x0: b.x - 690, x1: x - 260, v: 420 });
      b.spikes.push(spike({ x, bottom: b.y, width: c === 'YE' ? 72 : 60, period: 3.4 - 0.6 * d, phase: x % 7, kind: 'rise' }));
      b.coinRow(3, x - 48, 48, 30); b.flat(620); break;
    }
    case 'FD': {
      b.flat(700);
      const x = b.x + 320;
      b.slow.push({ x0: b.x - 690, x1: x - 300, v: 420 });
      b.spikes.push(spike({ x, bottom: b.y, width: 150, period: 3.2 - 0.5 * d, phase: x % 6, kind: 'fire' }));
      b.coinRow(3, x - 48, 48, 30); b.flat(640); break;
    }
    case 'ST': case 'IC': {
      b.flat(360);
      const x = b.x + 300;
      b.spikes.push(spike({ x, bottom: b.y, width: 120, period: 1.25 - 0.15 * d, kind: 'fall' }));
      b.coinRow(4, x - 90, 60, 30); b.flat(640); break;
    }
    case 'N': {
      b.flat(320);
      const k = 120 + 20 * d, len = 130, drop = 120;
      b.kicker(len, k);
      const lip = b.here(), w = 0.55 * range(700, k, len, drop);
      b.gap(w, lip[1] - drop); b.coinArc(lip, b.here(), 5, 160);
      b.ease(620, base - b.y); b.flat(160); break;
    }
  }
  settle(b, base);
}

// ---- Schwere Stücke ----
const HARD = new Set(['TR', 'BW', 'SH', 'RC', 'TS', 'BB']);
function hard(c, b, d) {
  const base = b.y;
  switch (c) {
    case 'TR': {
      const h = 200 + 100 * d;
      b.flat(80); b.ease(260, -70); b.flat(40); b.ease((h + 70) / 0.5, h + 70);
      b.coinRow(3, b.x - 160, 50, 60); b.flat(90); b.kicker(150, 46);
      const lip = b.here(), drop = h + 46 - 30;
      const w = Math.min(300 + 140 * d, 0.7 * range(600, 46, 150, drop));
      b.gap(w, lip[1] - drop); b.coinArc(lip, b.here(), 5, w * 0.3);
      b.ease(480, base - b.y); b.flat(80); break;
    }
    case 'BW': {
      const depth = 220 + 90 * d;
      b.flat(60); b.ease(depth / 0.5, -depth); b.coinRow(3, b.x + 40, 50, 36); b.flat(110);
      b.ease(depth / 0.5, depth); b.flat(40); b.kicker(120, 48);
      const lip = b.here();
      b.gap(90 + 70 * d, lip[1] - 16); b.coinArc(lip, b.here(), 3, 50);
      b.ease(260, base - b.y); b.flat(60); break;
    }
    case 'SH': {
      const steps = d > 0.5 ? 4 : 3, step = 85;
      b.flat(110);
      for (let i = 0; i < steps; i++) {
        b.flat(130); b.gap(78 + 28 * d, b.y - step);
        b.coinsAbs.push([b.x - 40 - 20 * d, b.y + 90 + i * 5]);
      }
      b.flat(200);
      const k = 56;
      b.kicker(140, k);
      const lip = b.x, r = range(620, k, 140, k);
      b.ease(100, -k);
      const w = Math.min(150 + 60 * d, 0.5 * r);
      b.groundSpikes.push({ x: lip + 90 + w / 2, w });
      b.coinRow(3, lip + 60, 50, 120); b.flat(w + 150);
      b.ease(step * steps / 0.45, step * steps); b.flat(70); break;
    }
    case 'BB': {
      const dep = 200 + 80 * d;
      b.flat(100);
      const z0 = b.x;
      b.ease(dep / 0.45, -dep); b.flat(50);
      b.slow.push({ x0: z0 + 80, x1: b.x, v: 520 });
      b.gap(110 + 50 * d, b.y - 20); b.flat(60);
      tricky('SR', b, d);
      b.flat(200); b.ease((dep + 20) / 0.38, dep + 20); b.flat(70); break;
    }
    case 'RC': b.flat(60); b.bumps(3 * 620, 110 + 60 * d, 620); b.flat(60); break;
    case 'TS': {
      const depth = 190 + 70 * d;
      b.flat(60); b.ease(depth / 0.5, -depth); b.flat(110); tricky('SD', b, d); b.flat(120); tricky('SR', b, d); b.flat(80);
      b.ease(depth / 0.5, depth); b.flat(70); break;
    }
  }
  settle(b, base);
}

// ---- Bauteile: Stachelreihe, Schwebeplatten, Brücken, Pendel, Looping ----
const OBST = new Set(['BS', 'SP', 'HP', 'PL', 'PE', 'OT', ...HARD]);
const plat = (o) => ({ ampX: 0, ampY: 0, period: 1, phase: 0, ...o });
export const LOOP_R = 100;
function loop(b, tube = 0) {
  const r = LOOP_R;
  b.flat(r + 260 + tube);
  b.loops.push({ x: b.x, r, len: tube });
  const x0 = b.x, y0 = b.y + 31;
  for (let k = 0; k < 8; k++) { const phi = (k + 0.5) * 2 * PI / 8; b.coinsAbs.push([x0 + r * Math.sin(phi), y0 + r - r * Math.cos(phi)]); }
  b.flat(r + 420);
}
function obstacle(c, b, d) {
  if (HARD.has(c)) return hard(c, b, d);
  switch (c) {
    case 'BS': {
      b.flat(280);
      const k = 70 + 15 * d;
      b.kicker(160, k);
      const lip = b.x, r = range(700, k, 160, k);
      b.ease(110, -k);
      const w = Math.min(100 + 70 * d, 0.5 * r);
      b.groundSpikes.push({ x: lip + 100 + w / 2, w });
      b.coinRow(4, lip + 70, 55, 130); b.flat(420); break;
    }
    case 'SP': {
      b.flat(300);
      const y0 = b.y, x0 = b.x, w = 250, over = 10;
      for (let k = 0; k < 3; k++) {
        const cx = x0 + w / 2 + k * (w - over);
        b.platforms.push(plat({ x: cx, y: y0, w, ampY: 9 + 3 * d, period: 2.6 - 0.3 * d }));
        b.coinsAbs.push([cx, y0 + 90]);
      }
      b.gap(3 * w - 2 * over, y0); b.flat(380); break;
    }
    case 'HP': {
      b.flat(300);
      const y0 = b.y, x0 = b.x, amp = 30 + 8 * d, per = 3.4 - 0.4 * d, total = 660, apron = 150;
      b.platforms.push(plat({ x: x0 + apron / 2, y: y0, w: apron }), plat({ x: x0 + total - apron / 2, y: y0, w: apron }),
        plat({ x: x0 + 215, y: y0, w: 270, ampX: amp, period: per }), plat({ x: x0 + 445, y: y0, w: 270, ampX: amp, period: per }));
      b.coinsAbs.push([x0 + 330, y0 + 100]);
      b.gap(total, y0); b.flat(380); break;
    }
    case 'PL': {
      b.flat(300);
      const y0 = b.y, x0 = b.x, up = 8 + 5 * d, total = 640;
      b.platforms.push(plat({ x: x0 + 180, y: y0, w: 360 }), plat({ x: x0 + total - 170, y: y0 + up, w: 360 }));
      b.coinsAbs.push([x0 + 320, y0 + 100]);
      b.gap(total, y0 + up); b.flat(380); break;
    }
    case 'OT': loop(b, 380); break;
    case 'PE': {
      b.flat(420);
      const len = 320;
      b.pendulums.push({ x: b.x + 120, pivotY: b.y + len + 108, length: len, amp: 1, period: 3.2 - 0.4 * d, phase: b.x % 5 });
      b.coinRow(5, b.x - 80, 60, 34); b.flat(460); break;
    }
  }
}

// ---- Einhorn: Regenbogen und Sprungwolken ----
export const BOUNCE_VY = 900;
const bounceY = t => BOUNCE_VY * t - 0.5 * G * t * t;
function sampleArc(b, len, h, y0) {
  const n = Math.trunc(len / 12), x0 = b.x;
  for (let i = 1; i <= n; i++) { const t = i / n; b.line(x0 + len * t - b.x, y0 + h * Math.sin(PI * t) - b.y); }
}
function unicorn(c, b, d) {
  const base = b.y;
  switch (c) {
    case 'R': {
      b.flat(120);
      const x0 = b.x, h = 70 + 40 * d, len = 620, y0 = b.y;
      b.coinArc([x0, y0], [x0 + len, y0], 5, h); sampleArc(b, len, h, y0);
      b.bridges.push([x0, b.x]); b.flat(160); break;
    }
    case 'M': {
      b.flat(100);
      const x0 = b.x, h = 40 + 30 * d, y0 = b.y;
      for (let i = 0; i < 3; i++) { b.coinsGround.push([b.x + 190, 40]); sampleArc(b, 380, h, y0); }
      b.bridges.push([x0, b.x]); b.flat(160); break;
    }
    case 'U': {
      b.flat(120);
      const pad = b.x + 60;
      b.bouncers.push(pad); b.flat(360);
      const h = 150;
      b.coinArc([pad, base], [b.x + 120, base + h], 4, 160);
      b.line(6, h); b.flat(160); b.coinRow(3, b.x, 48, 36); b.flat(380); b.ease(420, -h); b.flat(80); break;
    }
    case 'Q': {
      b.flat(120);
      const pad = b.x + 60;
      b.bouncers.push(pad);
      const span = 150 + 200 * d;
      for (let cx = pad + 150; cx < pad + 150 + span; cx += 58) b.cacti.push(cx);
      for (let i = 1; i <= 5; i++) { const t = i * 0.22; b.coinsAbs.push([pad + 600 * t, base + bounceY(t) + 30]); }
      b.flat(60 + 150 + span + 420); break;
    }
    case 'G': {
      b.flat(120);
      const pad = b.x + 60;
      b.bouncers.push(pad); b.flat(210);
      const w = 200 + 180 * d;
      for (let i = 1; i <= 4; i++) { const t = i * 0.26; b.coinsAbs.push([pad + 600 * t, base + bounceY(t) + 30]); }
      b.gap(w, base); b.flat(420); break;
    }
  }
  settle(b, base);
}

// ---- Strand: Doppel-Sprungbrett ----
function beachDouble(b, d) {
  const base = b.y;
  for (const [w, after] of [[190 + 110 * d, 640], [220 + 140 * d, 420]]) {
    if (after === 640) b.flat(120);
    const pad = b.x + 60;
    b.bouncers.push(pad); b.flat(210);
    for (let i = 1; i <= 3; i++) { const t = i * 0.3; b.coinsAbs.push([pad + 600 * t, base + bounceY(t) + 30]); }
    b.gap(w, base); b.flat(after);
  }
}

// ---- Schnee ----
function snow(c, b, d) {
  const base = b.y;
  switch (c) {
    case 'E': {
      const x0 = b.x;
      b.ease(500, -60); b.coinRow(4, x0 + 100, 70, 34); b.flat(300); b.ice.push([x0, b.x]);
      jump(b, 0, 70 + 20 * d, 200, 0, 200 + 100 * d, 600, 360); b.flat(140); break;
    }
    case 'EB': {
      b.ease(300, 160); b.flat(80);
      const x0 = b.x;
      b.ease(520, -200); b.ice.push([x0, b.x]);
      jump(b, 40, 90 + 20 * d, 220, 40, 320 + 120 * d, 760, 420); b.flat(160); break;
    }
    case 'ES': {
      const x0 = b.x;
      b.bumps(760, 24 + 16 * d, 200); b.ice.push([x0, b.x]); b.flat(120); desert('C', b, d); break;
    }
    case 'SK': {
      b.flat(100); b.ease(420, 150); b.flat(60); b.ease(520, -190); b.flat(80);
      const k = 105 + 25 * d;
      b.kicker(260, k);
      const lip = b.here(), drop = 230;
      const w = Math.min(480 + 200 * d, 0.8 * range(760, k, 260, drop));
      b.gap(w, lip[1] - drop); b.coinArc(lip, b.here(), 7, w * 0.25);
      b.ease(800, base - b.y); b.flat(160); break;
    }
    case 'WL': b.flat(560); b.walls.push(b.x); b.flat(120); b.coinRow(4, b.x + 60, 48, 36); b.flat(420); break;
    case 'LA': {
      b.flat(220);
      const trigger = b.x;
      b.bumps(760, 18 + 10 * d, 250); b.flat(200); b.ease(300, 70); b.flat(80); b.ease(300, -70); b.flat(300);
      b.bumps(600, 16 + 10 * d, 200); b.flat(200);
      b.avalanches.push({ trigger, end: b.x }); break;
    }
  }
  settle(b, base);
}

// ---- Stadtwelten: brennendes Haus (BR), Räuber (RB), Patient (KR) ----
function city(c, b) {
  b.flat(320);
  const x = b.x + 160;
  (c === 'BR' ? b.fires : b.robbers).push(x);
  b.coinRow(5, x - 150, 70, 40); b.flat(620);
}

function segment(c, b, d) {
  if (c === 'O') return loop(b);
  if (c === 'PF') return obstacle('SP', b, d);
  if (c === 'BR' || c === 'RB' || c === 'KR') return city(c, b);
  if (OBST.has(c)) return obstacle(c, b, d);
  if (TRICKY.has(c)) return tricky(c, b, d);
  if (['E', 'EB', 'ES', 'SK', 'WL', 'LA'].includes(c) && b.theme === 'snow') return snow(c, b, d);
  if (c === 'E' && b.theme === 'beach') return beachDouble(b, d);
  if (['R', 'M', 'U', 'Q', 'G'].includes(c)) return unicorn(c, b, d);
  return desert(c, b, d);
}

function rand(state) {                                  // Art.rand
  state.s = (Math.imul(state.s, 1664525) + 1013904223) >>> 0;
  return (state.s >>> 8) / (1 << 24);
}

function decorFor(id, b, pieces, finish, theme) {
  const out = [];
  if (theme === 'desert') return out;
  const state = { s: [...id].reduce((a, ch) => (Math.imul(a, 31) + ch.codePointAt(0)) >>> 0, 0) };
  const near = (list, x, r) => list.some(v => Math.abs(v - x) < r);
  for (let x = 300; x < finish - 200; x += 250 + rand(state) * 370) {
    if (near(b.cacti, x, 90) || near(b.checkpoints, x, 60) || near(b.bouncers, x, 120) || near(b.fires, x, 140)
      || near(b.robbers, x, 200) || near(b.walls, x, 120) || near(b.seesaws, x, 200) || near(b.barrels, x, 80)
      || b.bridges.some(([a, z]) => x > a - 60 && x < z + 60) || b.spikes.some(s => Math.abs(s.x - x) < 200)
      || b.loops.some(l => x > l.x - l.len - 220 && x < l.x + 300)) continue;
    const y0 = groundY(pieces, x - 14), y1 = groundY(pieces, x + 14);
    if (y0 != null && y1 != null && Math.abs(y1 - y0) < 6) out.push([x, Math.min(y0, y1)]);
  }
  return out;
}

export function buildLevel(world, i) {
  const [name, plan] = world.plans[i];
  const n = world.plans.length;
  const id = `${world.prefix}-${i + 1}`;
  const d = world.d0 + (world.d1 - world.d0) * i / (n - 1);
  const b = new Builder(-500, 0);
  b.theme = world.theme;
  b.flat(1200);
  for (const c of plan.split(' ')) segment(c, b, d);
  const finish = b.x + 350;
  b.flat(900);
  b.pieces.push(b.cur);
  const coins = [...b.coinsAbs];
  for (const [x, h] of b.coinsGround) { const gy = groundY(b.pieces, x); if (gy != null) coins.push([x, gy + h]); }
  const half = v => Math.round(v * 2) / 2;
  const [s3, s2] = world.times[i] ?? [finish / 560, finish / 560 * 1.3];
  return {
    id, name, theme: world.theme, pieces: b.pieces, gaps: b.gaps, startX: 0, finishX: finish, coins,
    decor: decorFor(id, b, b.pieces, finish, world.theme), star3: half(s3), star2: half(s2),
    checkpoints: b.checkpoints, barrels: b.barrels, seesaws: b.seesaws, cacti: b.cacti, bouncers: b.bouncers, bridges: b.bridges,
    spikes: b.spikes, slow: b.slow, ice: b.ice, fires: b.fires, robbers: b.robbers, loops: b.loops, walls: b.walls,
    avalanches: b.avalanches, platforms: b.platforms, groundSpikes: b.groundSpikes, pendulums: b.pendulums,
  };
}
