import * as THREE from 'three';
import { mulberry32, clamp, damp, dampAngle, wrapAngle } from './noise.js';
import { sphereOf } from './batch.js';

// Járókelők a járdán. Zebrán zöldnél kelnek át; ha jármű közeledik feléjük, félreugranak.
const SKIN = ['#f4cfae', '#e8b48c', '#c98e62', '#8d5a3b', '#f1d4bd'];
const HAIR = ['#2a1d14', '#5b3a22', '#d9b56a', '#a4482a', '#1b1612', '#8a8a8a', '#e8d8b0'];
const SHIRT = ['#e8453c', '#2f8fd6', '#43a85a', '#f2c33a', '#8a55d0', '#ff8a3d', '#f27aaa', '#ffffff', '#2a3a5a', '#3fb5b0', '#c0d84a'];
const PANTS = ['#2a3a5a', '#3b3f48', '#6b4a2e', '#1d2a55', '#5a6a7a', '#c9b89a', '#2b2b2b'];

export class Peds {
  constructor(scene, world, town, n = 40) {
    this.world = world; this.town = town; this.n = n;
    const rnd = this.rnd = mulberry32(777);
    const mat = new THREE.MeshLambertMaterial({ flatShading: true });
    const mk = (geo, count) => { const m = new THREE.InstancedMesh(geo, mat, count); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.setColorAt(0, new THREE.Color()); scene.add(m); return m; };
    const torso = new THREE.BoxGeometry(0.42, 0.6, 0.25); torso.translate(0, 1.16, 0);
    const head = new THREE.IcosahedronGeometry(0.15, 1); head.translate(0, 1.62, 0);
    const hair = new THREE.SphereGeometry(0.163, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.56); hair.translate(0, 1.64, -0.012);
    const leg = new THREE.BoxGeometry(0.16, 0.86, 0.18); leg.translate(0, -0.43, 0);
    const arm = new THREE.BoxGeometry(0.11, 0.6, 0.12); arm.translate(0, -0.29, 0);
    this.M = { torso: mk(torso, n), head: mk(head, n), hair: mk(hair, n), leg: mk(leg, n * 2), arm: mk(arm, n * 2) };
    const nodes = town.nodes, c = new THREE.Color();
    this.list = [];
    for (let i = 0; i < n; i++) {
      const a = nodes[Math.floor(rnd() * nodes.length)], nb = a.nb.filter((e) => !e.cross), b = nodes[(nb[Math.floor(rnd() * nb.length)] || a.nb[0]).to];
      const t = rnd();
      const kid = rnd() < 0.22;
      const p = {
        from: a.id, to: b.id, x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: 0, yaw: Math.atan2(b.x - a.x, b.z - a.z),
        sp: kid ? 1.25 + rnd() * 0.3 : 0.95 + rnd() * 0.5, v: 0, off: (rnd() - 0.5) * 1.3, ph: rnd(), sc: kid ? 0.62 + rnd() * 0.1 : 0.92 + rnd() * 0.14,
        st: 'walk', wait: 0, cross: null, leap: null, rec: 0, look: 0, fist: 0,
      };
      const sk = SKIN[Math.floor(rnd() * SKIN.length)], sh = SHIRT[Math.floor(rnd() * SHIRT.length)], pa = PANTS[Math.floor(rnd() * PANTS.length)], ha = HAIR[Math.floor(rnd() * HAIR.length)];
      this.M.torso.setColorAt(i, c.set(sh)); this.M.head.setColorAt(i, c.set(sk)); this.M.hair.setColorAt(i, c.set(ha));
      for (const s of [0, 1]) { this.M.leg.setColorAt(i * 2 + s, c.set(pa)); this.M.arm.setColorAt(i * 2 + s, c.set(sh)); }
      this.list.push(p);
    }
    this.sphere = sphereOf(nodes, 8);
    for (const k in this.M) { this.M[k].instanceColor.needsUpdate = true; this.M[k].boundingSphere = this.sphere; this.M[k].frustumCulled = true; }
    this._m = new THREE.Matrix4(); this._b = new THREE.Matrix4(); this._p = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._z = new THREE.Matrix4().makeScale(0, 0, 0);
    this.yelpT = 0;
  }

  // a következő csomópont kiválasztása
  pick(p, time) {
    const nodes = this.town.nodes, n = nodes[p.to], opts = n.nb.filter((e) => e.to !== p.from);
    const walks = opts.filter((e) => !e.cross), cross = opts.filter((e) => e.cross);
    let e;
    if (cross.length && this.rnd() < 0.4) e = cross[Math.floor(this.rnd() * cross.length)];
    else e = (walks.length ? walks : opts.length ? opts : n.nb)[Math.floor(this.rnd() * (walks.length || opts.length || n.nb.length))];
    p.from = p.to; p.to = e.to; p.cross = e.cross;
    if (e.cross && !this.town.pedGo(e.cross, time)) p.st = 'wait';
  }

  // jármű közeledik? → félreugrás
  threat(p, cars) {
    for (const car of cars) {
      if (car.fly) continue; // a fejük fölött repülő helikopter elől nem ugranak el
      const s = car.speed, D = car.D;
      const dx = p.x - car.x, dz = p.z - car.z;
      if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue;
      // már a jármű alatt / mellette: azonnal ki
      const L = car.localXZ(p.x, p.z), hw = D.wid / 2 + 0.45, hl = D.len / 2 + 0.45;
      if (Math.abs(L.l) < hw && Math.abs(L.f) < hl) return { car, side: Math.sign(L.l) || 1, need: hw + 1.4 - Math.abs(L.l), now: true };
      if (s < 1.0) continue;
      const ux = car.vx / s, uz = car.vz / s, ahead = dx * ux + dz * uz, lat = dx * -uz + dz * ux; // lat: a haladási iránytól balra pozitív
      const t = ahead / s;
      if (t < -0.15 || t > 1.5 || ahead < -D.len / 2) continue;
      if (Math.abs(lat) < D.wid / 2 + 1.1) {
        const side = Math.abs(lat) < 0.25 ? (this.rnd() < 0.5 ? -1 : 1) : Math.sign(lat);
        return { car, side, ux, uz, need: D.wid / 2 + 2.0 - side * lat };
      }
    }
    return null;
  }

  update(dt, time, cars, player, camPos, sound) {
    const W = this.world, T = this.town, nodes = T.nodes, far = this.sphere.center.distanceTo(camPos) > this.sphere.radius + 150;
    for (const k in this.M) this.M[k].visible = !far;
    if (far) return 0; // a városból nézve túl messze: nem látszanak, nem is számolnak
    this.yelpT -= dt;
    let events = 0;
    for (let i = 0; i < this.n; i++) {
      const p = this.list[i];
      // veszély
      if (p.st !== 'leap') {
        const th = this.threat(p, cars);
        if (th) {
          // ugrás iránya: a jármű haladására merőlegesen
          let nx, nz;
          if (th.ux !== undefined) { nx = -th.uz * th.side; nz = th.ux * th.side; }
          else { const c = Math.cos(th.car.yaw), s = Math.sin(th.car.yaw); nx = c * th.side; nz = -s * th.side; }
          const d = clamp(th.need, 1.2, 5.5);
          const tgt = { x: p.x + nx * d, z: p.z + nz * d };
          W.resolve(tgt, 0.3, 0, 'foot');
          p.leap = { t: 0, dur: th.now ? 0.35 : 0.55, x0: p.x, z0: p.z, x1: tgt.x, z1: tgt.z, h: th.now ? 0.5 : 0.75 };
          if (th.now) { p.x += nx * 0.6; p.z += nz * 0.6; }
          p.st = 'leap'; p.yaw = Math.atan2(th.car.x - p.x, th.car.z - p.z); events++;
          if (sound && this.yelpT < 0 && Math.hypot(p.x - camPos.x, p.z - camPos.z) < 45) { sound.yelp(p.sc < 0.8); this.yelpT = 0.6; }
        }
      }
      if (p.st === 'leap') {
        const L = p.leap; L.t += dt; const u = clamp(L.t / L.dur, 0, 1), e = 1 - (1 - u) * (1 - u);
        p.x = L.x0 + (L.x1 - L.x0) * e; p.z = L.z0 + (L.z1 - L.z0) * e;
        p.air = Math.sin(Math.PI * u) * L.h;
        if (u >= 1) { p.st = 'rec'; p.rec = 0.9 + this.rnd() * 0.6; p.air = 0; p.fist = 1; }
      } else if (p.st === 'rec') {
        p.rec -= dt; p.v = damp(p.v, 0, 8, dt); if (p.rec <= 0) { p.st = 'walk'; p.fist = 0; }
      } else if (p.st === 'wait') {
        p.v = damp(p.v, 0, 8, dt);
        const b = nodes[p.to]; p.yaw = dampAngle(p.yaw, Math.atan2(b.x - p.x, b.z - p.z), 6, dt);
        if (T.pedGo(p.cross, time)) p.st = 'walk';
      } else {
        const a = nodes[p.from], b = nodes[p.to];
        const ex = b.x - a.x, ez = b.z - a.z, el = Math.hypot(ex, ez) || 1, ox = -ez / el * p.off, oz = ex / el * p.off;
        const tx = b.x + ox, tz = b.z + oz, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
        if (d < 0.35) this.pick(p, time);
        else {
          p.yaw = dampAngle(p.yaw, Math.atan2(dx, dz), 7, dt);
          p.v = damp(p.v, p.sp, 4, dt);
          p.x += Math.sin(p.yaw) * p.v * dt; p.z += Math.cos(p.yaw) * p.v * dt;
        }
      }
      // a gyalogos sofőr kikerülése, álló járművek kikerülése
      if (player) { const dx = p.x - player.x, dz = p.z - player.z, d = Math.hypot(dx, dz); if (d < 0.65 && d > 1e-3) { p.x = player.x + dx / d * 0.65; p.z = player.z + dz / d * 0.65; } }
      if (p.st !== 'leap') { const q = { x: p.x, z: p.z }; W.resolve(q, 0.28, 0, 'foot'); p.x = q.x; p.z = q.z; }
      p.y = W.groundAt(p.x, p.z);
      if (p.v > 0.1) p.ph = (p.ph + dt * p.v * 0.9 / p.sc) % 1;
    }
    this.draw(time, camPos);
    return events;
  }

  draw(time, camPos) {
    const M = this.M, m = this._m, b = this._b, q = this._q, e = this._e, v = this._v, s = this._s, Z = this._z;
    for (let i = 0; i < this.n; i++) {
      const p = this.list[i];
      if (Math.abs(p.x - camPos.x) > 170 || Math.abs(p.z - camPos.z) > 170) {
        M.torso.setMatrixAt(i, Z); M.head.setMatrixAt(i, Z); M.hair.setMatrixAt(i, Z);
        for (const k of [0, 1]) { M.leg.setMatrixAt(i * 2 + k, Z); M.arm.setMatrixAt(i * 2 + k, Z); }
        continue;
      }
      const leap = p.st === 'leap', u = leap ? clamp(p.leap.t / p.leap.dur, 0, 1) : 0;
      const sideTilt = leap ? Math.sin(Math.PI * u) * 0.5 : 0;
      q.setFromEuler(e.set(leap ? -0.15 : 0, p.yaw, sideTilt, 'YXZ'));
      b.compose(v.set(p.x, p.y + (p.air || 0), p.z), q, s.setScalar(p.sc));
      const walk = p.st === 'walk' ? Math.min(1, p.v / 0.6) : 0, sw = Math.sin(p.ph * Math.PI * 2);
      const bob = walk * Math.abs(Math.cos(p.ph * Math.PI * 2)) * 0.03;
      m.copy(b).multiply(this._p.makeTranslation(0, bob, 0));
      M.torso.setMatrixAt(i, m); M.head.setMatrixAt(i, m); M.hair.setMatrixAt(i, m);
      for (const k of [0, 1]) {
        const sg = k ? 1 : -1;
        // lábak
        let la = sw * 0.6 * walk * sg;
        if (leap) la = (k ? 0.9 : -0.5) * Math.sin(Math.PI * u);
        q.setFromEuler(e.set(la, 0, 0)); m.compose(v.set(sg * 0.11, 0.88 + bob, 0), q, s.set(1, 1, 1)); m.premultiply(b);
        M.leg.setMatrixAt(i * 2 + k, m);
        // karok
        let aa = -sw * 0.55 * walk * sg, az = sg * 0.08;
        if (leap) { aa = -2.6; az = sg * 0.5; }
        else if (p.st === 'rec') { aa = -2.2 + Math.sin(time * 16 + i) * 0.35 * (k ? 1 : 0); az = sg * 0.25; if (!k) aa = -0.2; }
        else if (p.st === 'wait') { aa = 0.05; az = sg * 0.06; }
        q.setFromEuler(e.set(aa, 0, az)); m.compose(v.set(sg * 0.27, 1.42 + bob, 0), q, s.set(1, 1, 1)); m.premultiply(b);
        M.arm.setMatrixAt(i * 2 + k, m);
      }
    }
    for (const k in M) M[k].instanceMatrix.needsUpdate = true;
  }
}
void wrapAngle;
