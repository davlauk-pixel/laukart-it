// Spiellogik und Physik (planck.js = Box2D). Kennt keine Grafik: meldet Ereignisse über emit().
import { groundY, hitRect, spikeBottom, riseHeight, BOUNCE_VY, SPIKE_H } from './levels.js';

export const PPM = 150;
const PI = Math.PI;
const CAT = { ground: 1, chassis: 2, wheel: 4, prop: 8, rider: 16, debris: 32, hazard: 64 };
export const WHEEL_R = 17;
const CRASH_LINE = 20;
const norm = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createSim(planck, level, stats, emit) {
  const V = (x, y) => planck.Vec2(x / PPM, y / PPM);
  const world = new planck.World({ gravity: planck.Vec2(0, -8.5) });
  const began = [];
  world.on('begin-contact', c => {
    const a = c.getFixtureA().getBody(), b = c.getFixtureB().getBody();
    const wm = c.getWorldManifold(null);
    const p = wm && wm.pointCount !== 0 && wm.points[0] ? wm.points[0] : a.getPosition();
    began.push({ a, b, x: p.x * PPM, y: p.y * PPM });
  });

  function body(type, x, y, shapes, o = {}) {
    const b = world.createBody({ type, position: V(x, y), angle: o.angle || 0, linearDamping: o.ld || 0,
      angularDamping: o.ad || 0, bullet: !!o.bullet, allowSleep: false });
    for (const s of shapes) b.createFixture(s, { density: 1, friction: o.friction ?? 0.2, restitution: o.rest ?? 0,
      isSensor: !!o.sensor, filterCategoryBits: o.cat, filterMaskBits: o.mask });
    if (o.mass && type === 'dynamic') {
      const md = { mass: 0, center: planck.Vec2(), I: 0 };
      b.getMassData(md);
      md.I *= o.mass / md.mass; md.mass = o.mass;
      b.setMassData(md);
    }
    b.cat = o.cat;
    return b;
  }
  const circle = (r, cx = 0, cy = 0) => planck.Circle(V(cx, cy), r / PPM);
  const box = (w, h, cx = 0, cy = 0) => planck.Box(w / 2 / PPM, h / 2 / PPM, V(cx, cy), 0);
  const poly = pts => planck.Polygon(pts.map(p => V(p[0], p[1])));
  const chain = pts => {
    const v = [];
    for (const p of pts) { const q = V(p[0], p[1]); const l = v[v.length - 1]; if (!l || Math.hypot(q.x - l.x, q.y - l.y) > 0.008) v.push(q); }
    return planck.Chain(v, false);
  };
  const gy = x => groundY(level.pieces, x);
  const hazard = (x, y, shape) => body('static', x, y, [shape], { cat: CAT.hazard, mask: CAT.chassis | CAT.wheel, sensor: true });
  const ground = (pts, friction = 1, cat = CAT.ground) => body('static', 0, 0, [chain(pts)], { cat, mask: 0xffff, friction });

  // ---- feste Strecke ----
  level.pieces.forEach((p, i) => {
    const first = p[0], last = p[p.length - 1];
    ground([[first[0], i === 0 ? first[1] + 900 : -760], ...p, [last[0], i === level.pieces.length - 1 ? last[1] + 900 : -760]]);
  });
  for (const x of level.cacti) hazard(x, (gy(x) ?? 0) - 4, box(14, 40, 0, 22));
  for (const g of level.groundSpikes) hazard(g.x, (gy(g.x) ?? 0) + 13, box(g.w - 14, 26));

  const pendulums = level.pendulums.map(p => ({ p, angle: 0, body: hazard(p.x, p.pivotY - p.length, circle(34)) }));
  const platforms = level.platforms.map(p => ({ p, x: p.x, y: p.y - 13,
    body: body('kinematic', p.x, p.y - 13, [poly([[-p.w / 2, -13], [p.w / 2, -13], [p.w / 2, -1], [p.w / 2 - 30, 13], [30 - p.w / 2, 13], [-p.w / 2, -1]])], { cat: CAT.prop, mask: CAT.chassis | CAT.wheel | CAT.rider, friction: 1 }) }));

  const loops = level.loops.map(l => {
    const rt = l.r + 31, y = gy(l.x) ?? 0;
    const half = (from, to) => {
      const pts = [], cx = from < PI ? l.x : l.x - l.len;
      for (let k = 0; k <= 28; k++) { const phi = from + (to - from) * k / 28; pts.push([cx + rt * Math.sin(phi), y + rt - rt * Math.cos(phi)]); }
      if (from < PI && l.len > 0) pts.push([l.x - l.len, y + 2 * rt]);
      return body('static', 0, 0, [chain(pts)], { cat: CAT.ground, mask: CAT.chassis | CAT.wheel | CAT.rider, friction: 0.35 });
    };
    const st = { l, phase: 0, asc: half(0, PI), desc: half(PI, 2 * PI) };
    setSolid(st.desc, false);
    return st;
  });
  function setSolid(b, on) {
    for (let f = b.getFixtureList(); f; f = f.getNext()) { f.setFilterData({ groupIndex: 0, categoryBits: on ? CAT.ground : 0, maskBits: on ? 0xffff : 0 }); }
  }

  const traps = level.spikes.map(s => {
    const w = s.kind === 'fire' ? 150 : s.kind === 'fall' ? 44 : s.width - 12;
    const h = s.kind === 'fire' ? 105 : s.kind === 'fall' ? 40 : s.kind === 'rise' ? 220 : SPIKE_H - 10;
    return { s, h, fallStart: null, body: hazard(s.x, -9000, box(w, h)) };
  });

  const coins = level.coins.map(([x, y]) => ({ x, y, got: false }));
  const fires = level.fires.map(x => ({ x, y: (gy(x) ?? 0) - 6, progress: 0, out: false }));
  const robbers = level.robbers.map(x => ({ x, y: (gy(x) ?? 0) - 4, caught: false }));
  const walls = level.walls.map(x => ({ x, broken: false }));
  const aval = { idx: null, x: 0, done: new Set() };

  // ---- bewegliche Dinge (Fässer, Wippen) ----
  let props = [], joints = [];
  function buildProps() {
    joints.forEach(j => world.destroyJoint(j)); joints = [];
    props.forEach(p => { world.destroyBody(p.body); if (p.hinge) world.destroyBody(p.hinge); }); props = [];
    level.barrels.forEach((x, i) => {
      props.push({ type: 'barrel', hit: false, body: body('dynamic', x, (gy(x) ?? 0) + 16 + (i % 3 === 2 ? 33 : 0), [box(22, 32)],
        { cat: CAT.debris, mask: CAT.ground | CAT.debris, mass: 0.06, rest: 0.3 }) });
    });
    for (const x of level.seesaws) {
      const y = (gy(x) ?? 0) + 40;
      const hinge = body('static', x, y, [circle(2)], { cat: 0, mask: 0 });
      const plank = body('dynamic', x, y, [box(280, 14)], { cat: CAT.prop, mask: CAT.chassis | CAT.wheel | CAT.rider | CAT.prop,
        mass: 1, friction: 1, ad: 0.6, angle: 0.27 });
      joints.push(world.createJoint(new planck.RevoluteJoint({ enableLimit: true, lowerAngle: -0.54, upperAngle: 0,
        enableMotor: true, motorSpeed: 0, maxMotorTorque: 0.02 }, hinge, plank, V(x, y))));
      props.push({ type: 'seesaw', x, y, body: plank, hinge });
    }
  }

  // ---- Bike ----
  let bike = null;
  function destroyBike() {
    if (!bike) return;
    for (const b of [bike.body, bike.rear, bike.front, bike.rider]) if (b) world.destroyBody(b);
    bike = null;
  }
  const riderShapes = () => [poly([[-15, 13], [-5, 11], [8, 36], [-1, 40]]), circle(11, 11, 44)];
  function makeBike(x, y) {
    const main = body('dynamic', x, y, [poly([[-30, -2], [8, -11], [28, 2], [26, 14], [-2, 15], [-30, 8]]), ...riderShapes()],
      { cat: CAT.chassis, mask: CAT.ground | CAT.prop | CAT.hazard, mass: 1.3, friction: 0.4, ld: 0.02, ad: 0.7, bullet: true });
    const wheel = (ox, oy) => body('dynamic', x + ox, y + oy, [circle(WHEEL_R)],
      { cat: CAT.wheel, mask: CAT.ground | CAT.prop | CAT.hazard, mass: 0.35, friction: 1, rest: 0.05, ld: 0.02, ad: 0.15, bullet: true });
    const rear = wheel(-32, -14), front = wheel(34, -14);
    for (const w of [rear, front]) world.createJoint(new planck.RevoluteJoint({}, main, w, w.getPosition()));
    bike = { body: main, rear, front, rider: null };
  }
  const px = b => b.getPosition().x * PPM, py = b => b.getPosition().y * PPM;
  const vx = b => b.getLinearVelocity().x * PPM, vy = b => b.getLinearVelocity().y * PPM;
  const setVel = (b, x, y) => b.setLinearVelocity(planck.Vec2(x / PPM, y / PPM));
  const force = (b, x, y) => b.applyForceToCenter(planck.Vec2(x / PPM, y / PPM), true);   // wie SpriteKit
  function touching(b, mask) {
    for (let e = b.getContactList(); e; e = e.next) if (e.contact.isTouching() && (e.other.cat & mask)) return true;
    return false;
  }
  const solid = CAT.ground | CAT.prop;
  const parts = () => [bike.body, bike.rear, bike.front];

  // ---- Zustand ----
  const S = {
    level, state: 'ready', elapsed: 0, bonus: 0, reached: 0, runCoins: 0, runFlips: 0, speed: 1, time: 0,
    spikeTime: 0, platformTime: 0, coins, fires, robbers, walls, aval, traps, pendulums, platforms, loops,
    get props() { return props; }, get bike() { return bike; }, controls: {},
  };
  let timers = [], crashRequested = false, stuckT = 0, stuckX = 0, stuckY = 0, wasAir = false, airTime = 0, airFlips = 0,
    flipAngle = 0, lastAngle = 0, lastVy = 0, bounceCd = 0, loopHint = -1e9, splashDone = false;
  const after = (sec, fn) => timers.push({ t: sec, fn });

  function spawn(x) {
    destroyBike();
    makeBike(x, (gy(x) ?? 0) + 34);
    traps.forEach(t => t.fallStart = null);
    wasAir = false; flipAngle = 0; lastAngle = 0; crashRequested = false;
    emit('spawn');
  }
  function resetLoop(st) { st.phase = 0; setSolid(st.asc, true); setSolid(st.desc, false); }

  S.reset = function () {
    timers = []; S.speed = 1;
    S.elapsed = S.bonus = S.reached = S.runCoins = S.runFlips = 0;
    coins.forEach(c => c.got = false);
    fires.forEach(f => { f.progress = 0; f.out = false; });
    robbers.forEach(r => r.caught = false);
    walls.forEach(w => w.broken = false);
    aval.idx = null; aval.done.clear();
    loops.forEach(resetLoop);
    buildProps(); spawn(level.startX);
    S.state = 'ready';
  };

  function respawn() {
    const x = S.reached > 0 ? level.checkpoints[S.reached - 1] : level.startX;
    timers = []; S.speed = 1;
    aval.idx = null; aval.done.clear();
    loops.forEach(resetLoop);
    buildProps(); spawn(x);
    S.state = S.elapsed > 0 ? 'running' : 'ready';
  }

  function crash() {
    if (S.state !== 'running' && S.state !== 'ready') return;
    S.state = 'crashed';
    emit('crash', { x: px(bike.body) });
    // Fahrer fliegt vom Bike
    const p = bike.body.getPosition(), v = bike.body.getLinearVelocity();
    const r = body('dynamic', p.x * PPM, p.y * PPM, riderShapes(), { cat: CAT.rider, mask: solid, mass: 0.5, friction: 0.6, rest: 0.25, angle: bike.body.getAngle() });
    r.setLinearVelocity(planck.Vec2(v.x * 0.7, Math.max(v.y, 0) + 260 / PPM));
    r.setAngularVelocity((4 + Math.random() * 4) * (Math.random() < 0.5 ? 1 : -1));
    bike.rider = r;
    after(1.4, respawn);
  }
  function fell() {
    if (S.state !== 'running' && S.state !== 'ready') return;
    S.state = 'crashed';
    emit('fall', { x: px(bike.body) });
    after(0.9, respawn);
  }
  function finish() {
    S.state = 'finished';
    const time = Math.max(0, S.elapsed - S.bonus);
    emit('finish', { time, stars: time <= level.star3 ? 3 : time <= level.star2 ? 2 : 1 });
  }

  function drive(c, grounded, dt) {
    const { body: cb, rear: rb, front: fb } = bike;
    const rearDown = touching(rb, solid), frontDown = touching(fb, solid);
    const a = norm(cb.getAngle()), hx = Math.cos(a), hy = Math.sin(a);
    const along = vx(cb) * hx + vy(cb) * hy;
    const top = stats.maxSpin * WHEEL_R;
    const total = cb.getMass() + rb.getMass() + fb.getMass();
    const grip = level.ice.some(([x0, x1]) => px(cb) >= x0 && px(cb) <= x1) ? 0.3 : 1;
    if (c.gas) {
      const want = Math.min(stats.maxSpin, Math.max(0, along) / WHEEL_R + 14);
      rb.setAngularVelocity(Math.min(rb.getAngularVelocity(), -want));
      if (rearDown && along < top) {
        const acc = grip * stats.spinAccel / 10 * (1 - Math.max(0, along) / top * 0.6);
        force(cb, hx * acc * total, hy * acc * total);
      }
    }
    if (c.brake) {
      if (along > 40) {
        const k = Math.pow(0.002, dt);
        rb.setAngularVelocity(rb.getAngularVelocity() * k); fb.setAngularVelocity(fb.getAngularVelocity() * k);
        if (rearDown || frontDown) force(cb, -hx * 9 * grip * total, -hy * 9 * grip * total);
      } else {
        rb.setAngularVelocity(Math.max(rb.getAngularVelocity(), 6));
        if (rearDown && along > -150) force(cb, -hx * 3 * total, -hy * 3 * total);
      }
    }
    if (!grounded && stats.airFloat > 0 && vy(cb) > -300) force(cb, 0, stats.airFloat * 8.5 * total);
    const lean = (c.back ? 1 : 0) - (c.forward ? 1 : 0);
    cb.setAngularDamping(grounded ? 0.7 : 0.15);
    if (!lean && grounded) {
      let w = cb.getAngularVelocity() * Math.pow(0.04, dt);
      if (a > 0.9) w = Math.min(w, -1.5);
      cb.setAngularVelocity(w);
    }
    if (lean || !grounded) {
      const acc = grounded ? stats.leanGround : stats.leanAir, max = grounded ? stats.maxLeanGround : stats.maxLeanAir;
      const w = clamp(cb.getAngularVelocity() + lean * acc * dt, -max, max);
      if (!grounded) {                                          // Bike dreht um den Schwerpunkt
        let m = 0, cx = 0, cy = 0, ux = 0, uy = 0;
        for (const b of parts()) m += b.getMass();
        for (const b of parts()) { const k = b.getMass() / m; cx += px(b) * k; cy += py(b) * k; ux += vx(b) * k; uy += vy(b) * k; }
        for (const b of parts()) setVel(b, ux - w * (py(b) - cy), uy + w * (px(b) - cx));
      }
      cb.setAngularVelocity(w);
    }
  }

  function trackFlips(airborne, dt) {
    const angle = bike.body.getAngle();
    if (airborne) {
      if (!wasAir) { airTime = 0; flipAngle = norm(lastAngle); airFlips = 0; }
      airTime += dt;
      flipAngle += norm(angle - lastAngle);
      lastVy = vy(bike.body);
      const full = Math.floor(Math.abs(flipAngle) / (2 * PI));
      if (full > airFlips && S.state === 'running') {
        airFlips = full;
        emit('spin');
        S.speed = 0.55; after(0.22, () => S.speed = 1);
      }
    } else if (wasAir) {
      const flips = Math.floor((Math.abs(flipAngle) + 1.7) / (2 * PI));
      if ((S.state === 'running' || S.state === 'ready') && lastVy < -420) emit('land', { v: lastVy });
      if (flips >= 1 && airTime > 0.35) after(0.25, () => {
        if (S.state !== 'running') return;
        S.bonus += flips; S.runFlips += flips; emit('flip', { flips });
      });
    }
    wasAir = airborne; lastAngle = angle;
  }

  function moveTraps() {
    const bx = bike ? px(bike.body) : -1e9;
    for (const t of traps) {
      const s = t.s;
      if (s.kind === 'fall' && t.fallStart == null && bx > s.x - 320 && bx < s.x + 200) t.fallStart = S.spikeTime;
      const r = hitRect(s, S.spikeTime, t.fallStart);
      if (r) t.body.setTransform(V((r.x0 + r.x1) / 2, r.y1 - t.h / 2), 0);
      else t.body.setTransform(V(s.x, -9000), 0);
    }
  }
  function movePlatforms(dt) {
    S.platformTime += dt;
    for (const o of pendulums) {
      const p = o.p;
      o.angle = p.amp * Math.sin(2 * PI * S.platformTime / p.period + p.phase);
      o.body.setTransform(V(p.x + p.length * Math.sin(o.angle), p.pivotY - p.length * Math.cos(o.angle)), 0);
    }
    for (const o of platforms) {
      const p = o.p, s = Math.sin(2 * PI * S.platformTime / p.period + p.phase);
      setVel(o.body, (p.x + p.ampX * s - px(o.body)) / dt, (p.y - 13 + p.ampY * s - py(o.body)) / dt);
    }
  }

  function updateLoops() {
    const bx = px(bike.body), by = py(bike.body), speed = Math.hypot(vx(bike.body), vy(bike.body));
    const gravity = on => parts().forEach(b => b.setGravityScale(on ? 1 : 0));
    for (const st of loops) {
      const l = st.l, rt = l.r + 31, y = gy(l.x) ?? 0, yc = y + rt;
      const boost = () => {
        let rot;
        if (bx >= l.x) rot = Math.atan2(by - yc, bx - l.x) + PI / 2;
        else if (bx > l.x - l.len) rot = by > yc ? PI : 0;
        else { let th = Math.atan2(by - yc, bx - (l.x - l.len)); if (th < -PI / 2) th += 2 * PI; rot = th + PI / 2; }
        const sp = Math.max(470, speed);
        parts().forEach(b => setVel(b, Math.cos(rot) * sp, Math.sin(rot) * sp));
        // Räder mit dem Rahmen auf die neue Drehung setzen
        const c = Math.cos(rot), s = Math.sin(rot), p = bike.body.getPosition();
        bike.body.setTransform(p, rot); bike.body.setAngularVelocity(0);
        for (const [w, ox, oy] of [[bike.rear, -32, -14], [bike.front, 34, -14]])
          w.setTransform(planck.Vec2(p.x + (ox * c - oy * s) / PPM, p.y + (ox * s + oy * c) / PPM), w.getAngle());
      };
      if (st.phase === 0) {
        if (!(bx > l.x - 5 && bx < l.x + 60 && by < y + 70)) continue;
        if (speed >= 330) { st.phase = 1; gravity(false); emit('loopin'); }
        else if (Math.abs(loopHint - l.x) > 1) { loopHint = l.x; emit('toast', { text: 'Mehr Tempo!' }); }
      } else if (st.phase === 1) {
        boost();
        if (bx < l.x - l.len - 6 && by > yc - 0.4 * rt) { setSolid(st.asc, false); setSolid(st.desc, true); st.phase = 2; }
        else if (bx > l.x + rt + 80 || by > yc + rt + 60) { gravity(true); st.phase = 0; }
      } else if (st.phase === 2) {
        boost();
        if (by < y + 31 + 0.3 * rt && bx > l.x - l.len - 40) { gravity(true); st.phase = 3; emit('looped'); }
      } else if (bx > l.x + rt + 60 || bx < l.x - l.len - rt - 200) resetLoop(st);
    }
  }
  const inLoop = () => loops.some(l => l.phase === 1 || l.phase === 2);

  function extras(dt) {
    const bx = px(bike.body), by = py(bike.body);
    // Münzen
    for (const c of coins) if (!c.got && Math.abs(c.x - bx - 4) < 44 && Math.hypot(c.x - bx - 4, c.y - by - 14) < 40) {
      c.got = true; S.runCoins++; emit('coin', c);
    }
    // Fässer
    for (const p of props) {
      if (p.type !== 'barrel' || p.hit || Math.abs(px(p.body) - bx - 50) >= 18 || Math.abs(py(p.body) - by) >= 70) continue;
      p.hit = true;
      setVel(p.body, Math.max(vx(bike.body), 200) * 1.3 + Math.random() * 120, 280 + Math.random() * 200);
      p.body.setAngularVelocity(-14 + Math.random() * 8);
      emit('bump');
    }
    // Sprungwolken / Sprungbretter
    bounceCd = Math.max(0, bounceCd - dt);
    if (!bounceCd) for (let k = 0; k < level.bouncers.length; k++) {
      const x = level.bouncers[k], y = gy(x) ?? 0;
      if (![bike.rear, bike.front].some(w => Math.abs(px(w) - x) < 52 && py(w) - WHEEL_R - y < 14) || vy(bike.body) >= 300) continue;
      parts().forEach(b => setVel(b, vx(b), BOUNCE_VY));
      bike.body.setAngularVelocity(0); bounceCd = 0.5; emit('bounce', { k, x, y }); break;
    }
    // brennende Häuser
    for (const f of fires) {
      if (f.out || Math.abs(f.x - bx) >= 430) continue;
      if (!f.progress) emit('water');
      f.progress += dt / 0.95;
      if (f.progress >= 1) { f.out = true; S.runCoins += 3; emit('fireout', f); }
      break;
    }
    for (const r of robbers) if (!r.caught && Math.abs(r.x - bx) < 170) { r.caught = true; S.runCoins += 3; emit('helped', r); }
    // Schneemauern
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i], y = gy(w.x) ?? 0;
      if (w.broken || !(px(bike.front) + WHEEL_R >= w.x - 30 && bx < w.x + 40 && by < y + 130)) continue;
      if (vx(bike.body) >= 380) { w.broken = true; parts().forEach(b => setVel(b, vx(b) * 0.88, vy(b))); emit('wall', { i, x: w.x, y }); }
      else { emit('toast', { text: 'Mehr Tempo!' }); crashRequested = true; }
      break;
    }
    // Lawine
    if (aval.idx == null) {
      level.avalanches.some((a, k) => {
        if (aval.done.has(k) || bx < a.trigger || bx >= a.end) return false;
        aval.idx = k; aval.x = a.trigger - 760; emit('avalanche'); return true;
      });
    } else {
      const a = level.avalanches[aval.idx];
      aval.x += 380 * dt;
      if (bx > a.end + 200 || aval.x > a.end + 400) { aval.done.add(aval.idx); aval.idx = null; }
      else if (aval.x > bx - 30) { emit('toast', { text: 'Die Lawine hat dich!' }); crashRequested = true; }
    }
    // Wasser
    if (by > -150) splashDone = false;
    if (!splashDone && (level.theme === 'beach' || level.theme === 'harbor' || level.theme === 'cave')
      && level.gaps.some(g => bx > g.x0 && bx < g.x1 && by < g.y - 60)) { splashDone = true; emit('splash', { x: bx, y: by }); }
  }

  /** Ein Schritt von 1/60 s. */
  S.step = function (controls) {
    const dt = 1 / 60;
    S.controls = controls;
    S.time += dt;
    S.spikeTime += dt * S.speed;
    if (crashRequested) { crashRequested = false; crash(); }
    moveTraps();
    movePlatforms(dt * S.speed);
    const grounded = touching(bike.rear, solid) || touching(bike.front, solid);
    const airborne = !(grounded || touching(bike.body, CAT.ground)) && !inLoop();
    if (S.state === 'ready' && controls.gas) { S.state = 'running'; emit('start'); }
    if (S.state === 'running' || S.state === 'ready') drive(controls, grounded, dt);
    else if (S.state === 'finished') { const k = Math.pow(0.02, dt); bike.rear.setAngularVelocity(bike.rear.getAngularVelocity() * k); bike.front.setAngularVelocity(bike.front.getAngularVelocity() * k); }
    trackFlips(airborne, dt);
    if (S.state === 'running') {
      S.elapsed += dt;
      updateLoops();
      extras(dt);
      const x = px(bike.body), y = py(bike.body);
      if (S.reached < level.checkpoints.length && x > level.checkpoints[S.reached]) { S.reached++; emit('checkpoint', { i: S.reached - 1 }); }
      if (x > level.finishX) finish();
      if (Math.hypot(x - stuckX, y - stuckY) > 80 || !controls.gas) { stuckX = x; stuckY = y; stuckT = 0; }
      else if ((stuckT += dt) > 3) { stuckT = 0; fell(); }
      if (y < -520) fell();
    }
    // Zeitgeber (auch Neustart nach Sturz)
    for (const t of [...timers]) if ((t.t -= dt) <= 0 && timers.includes(t)) { timers.splice(timers.indexOf(t), 1); t.fn(); }
    if (S.speed > 0) world.step(dt * S.speed, 10, 8);
    for (const c of began.splice(0)) contact(c);
  };

  function contact({ a, b, x, y }) {
    if (!bike || (S.state !== 'running' && S.state !== 'ready')) return;
    if ((a.cat | b.cat) & CAT.hazard) {
      const o = a.cat & CAT.hazard ? b : a;
      if (o === bike.body || o === bike.rear || o === bike.front) crashRequested = true;
      return;
    }
    if (a !== bike.body && b !== bike.body) return;
    const o = a === bike.body ? b : a;
    if (!(o.cat & CAT.ground) || inLoop()) return;
    const p = bike.body.getPosition(), r = bike.body.getAngle();
    const dx = x - p.x * PPM, dy = y - p.y * PPM;
    if (-dx * Math.sin(r) + dy * Math.cos(r) > CRASH_LINE) crashRequested = true;
  }

  /** Testfahrer (nur zum Prüfen der Level). */
  S.autopilot = function () {
    const c = { gas: true };
    const bx = px(bike.body), v = vx(bike.body), a = norm(bike.body.getAngle());
    const z = level.slow.find(z => bx >= z.x0 && bx <= z.x1);
    if (z) { if (v > z.v + 25) { c.gas = false; c.brake = true; } else if (v > z.v - 15) c.gas = false; }
    const wait = (dist) => { c.gas = false; if (dist < Math.max(220, v * v / 450 + 90)) c.brake = true; };
    for (const { s } of traps) {
      if (!(s.kind !== 'hang' || s.amp > 0) || s.kind === 'fall') continue;
      const dist = s.x - Math.max(s.width, 90) / 2 - (bx + 60);
      if (dist <= -140 || dist >= 420) continue;
      const y = gy(s.x) ?? 0, pass = Math.max(0, dist) + s.width + 170;
      const end = Math.min(Math.sqrt(2 * pass / 650), pass / Math.max(v, 1) + 0.25);
      for (let t = 0; t <= end; t += 0.03) {
        const r = hitRect(s, S.spikeTime + t, null);
        if (r && r.x0 < s.x + 90 && r.x1 > s.x - 90 && r.y0 < y + 140 && r.y1 > y - 20) { if (dist > 0) wait(dist); break; }
      }
    }
    for (const { p } of pendulums) {
      const dist = p.x - bx;
      if (dist <= 60 || dist >= 700) continue;
      const y = gy(p.x) ?? 0, arr = dist / Math.max(v, 250);
      for (let t = Math.max(0, arr - 0.2); t <= arr + 0.4; t += 0.04) {
        const ang = p.amp * Math.sin(2 * PI * (S.platformTime + t) / p.period + p.phase);
        if (Math.abs(p.length * Math.sin(ang)) < 150 && p.pivotY - p.length * Math.cos(ang) < y + 175) {
          c.gas = false; if (dist < Math.max(260, v * v / 450 + 120)) c.brake = true; break;
        }
      }
    }
    if (!(touching(bike.rear, solid) || touching(bike.front, solid))) {
      c.brake = false;
      if (a < -0.15) c.back = true; else if (a > 0.25) c.forward = true;
    }
    return c;
  };

  S.reset();
  return S;
}
