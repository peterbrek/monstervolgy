import * as THREE from 'three';
import { buildCreature } from './dinos.js';
import { LAKE, WATER, REG } from './world.js';

// Krokodilok a tóparton: napoznak (tátott szájjal), aztán bemásznak a vízbe, úsznak (csak a szemük és a hátuk látszik),
// néha lebuknak, majd visszamásznak a partra. Békések: a gyalogos, a jármű, a búvár és a bálna elől kitérnek. Télen nincsenek kint.
export const CROC = {
  name: 'Krokodil', ico: '🐊', quad: true, speed: 0.7, stride: 1.0, box: [0.45, 2.2, 0.6],
  col: { top: '#4b5a2c', side: '#5f6e37', belly: '#bdb37e', stripe: '#38431f' }, stripes: 0.5,
  spine: [[-2.3, 0.3, 0.04, 0.04, 0.03, 'tail4'], [-1.9, 0.31, 0.09, 0.09, 0.07], [-1.5, 0.33, 0.15, 0.14, 0.1, 'tail3'], [-1.0, 0.35, 0.22, 0.17, 0.13, 'tail2'],
    [-0.5, 0.37, 0.31, 0.19, 0.16, 'tail1'], [0.0, 0.39, 0.4, 0.2, 0.18, 'hip'], [0.5, 0.4, 0.44, 0.2, 0.19], [1.0, 0.4, 0.4, 0.19, 0.18, 'chest'],
    [1.35, 0.4, 0.28, 0.15, 0.13, 'neck'], [1.62, 0.41, 0.25, 0.14, 0.09, 'head'], [1.92, 0.38, 0.18, 0.08, 0.05], [2.25, 0.36, 0.13, 0.06, 0.04], [2.47, 0.35, 0.08, 0.05, 0.03]],
  legs: [{ p: 'chest', j: [[0.34, 0.33, 0.9], [0.62, 0.24, 0.95], [0.67, 0.08, 1.0], [0.73, 0.02, 1.16]], r: [0.11, 0.085, 0.065, 0.07], foot: [0.17, 0.06], front: true, claws: true },
    { p: 'hip', j: [[0.36, 0.33, -0.05], [0.66, 0.24, -0.1], [0.7, 0.08, -0.15], [0.76, 0.02, 0.02]], r: [0.14, 0.11, 0.08, 0.08], foot: [0.21, 0.07], claws: true }],
  jaw: { z0: 1.5, z1: 2.44, y: 0.32, w: 0.19, d: 0.09 }, teeth: true, eye: [0.13, 0.52, 1.62, 0.05], eyeCol: '#d9b52a', scutes: true,
};
const FLOAT = WATER - 0.48, SUB = WATER - 1.7;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

class Croc {
  constructor(scene, world, spot, i) {
    this.world = world; this.spot = spot; this.i = i;
    const C = buildCreature(CROC, 900 + i * 17);
    this.mesh = C.mesh; this.bones = C.bones; this.legs = C.legs; this.tail = C.tail;
    const s = 1.0 + (i % 3) * 0.14; this.mesh.scale.setScalar(s); this.scale = s;
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ'; this.root.add(this.mesh); scene.add(this.root);
    this.x = spot.x; this.z = spot.z; this.yaw = spot.yaw; this.y = world.heightAt(this.x, this.z); this.pitch = 0;
    this.v = 0; this.ph = Math.random() * 6; this.gait = 0; this.swimK = 0; this.gape = 0;
    this.state = 'bask'; this.t = 0; this.dur = 6 + Math.random() * 20; this.tx = 0; this.tz = 0;
    this.box = world.addBox(this.x, this.z, CROC.box[0] * s, CROC.box[1] * s, this.yaw, 0.6); this.box.nocam = true;
  }
  go(st, dur) { this.state = st; this.t = 0; this.dur = dur; }
  depth(x, z) { return WATER - this.world.heightAt(x, z); }
  pickSwim() { for (let k = 0; k < 30; k++) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * LAKE.r * 0.75, x = LAKE.x + Math.cos(a) * r, z = LAKE.z + Math.sin(a) * r; if (this.depth(x, z) > 2) { this.tx = x; this.tz = z; return; } } this.tx = LAKE.x; this.tz = LAKE.z; }
  update(dt, time, obs, whale, all, events, near) {
    const W = this.world, sp = this.spot; this.t += dt;
    // a legközelebbi zavaró (gyalogos, jármű, búvár)
    let thr = null, td = 1e9; for (const o of obs) { const d = Math.hypot(o.x - this.x, o.z - this.z); if (d < td) { td = d; thr = o; } }
    const dep = this.depth(this.x, this.z), inWater = dep > 0.6;
    let vT = 0, steerTo = null, yT = Math.max(W.heightAt(this.x, this.z), inWater ? FLOAT : -99);
    const S = this.state;
    if (S === 'bask') {
      if (td < 7 && !thr.water) { this.go('toWater', 30); this.flee = true; events.push({ type: 'hiss', x: this.x, z: this.z }); }
      else if (this.t > this.dur) { this.go('toWater', 30); this.flee = false; }
      this.gapeT = Math.sin(time * 0.25 + this.i * 2) > 0.2 ? 0.55 : 0.05; // napozás közben tátja a száját
    } else if (S === 'toWater') {
      steerTo = [sp.ex, sp.ez]; vT = this.flee ? 1.5 : 0.7; this.gapeT = 0;
      if (inWater) { this.go('swim', 25 + Math.random() * 25); this.pickSwim(); events.push({ type: 'splash', x: this.x, z: this.z }); }
    } else if (S === 'swim' || S === 'sub') {
      if (Math.hypot(this.tx - this.x, this.tz - this.z) < 4) this.pickSwim();
      steerTo = [this.tx, this.tz]; vT = 1.1; this.gapeT = 0;
      if (S === 'sub') { yT = Math.max(SUB, W.heightAt(this.x, this.z) + 0.4); if (this.t > this.dur) this.go('swim', 15 + Math.random() * 15); }
      else if (this.t > this.dur) { if (Math.random() < 0.3 && dep > 2.2) this.go('sub', 6 + Math.random() * 6); else this.go('toShore', 60); }
    } else if (S === 'toShore') {
      const onLand = !inWater, tgt = onLand || Math.hypot(sp.ex - this.x, sp.ez - this.z) < 3.5 ? [sp.x, sp.z] : [sp.ex, sp.ez];
      // ha valaki a napozóhelyén áll, inkább úszik még
      if (thr && Math.hypot(thr.x - sp.x, thr.z - sp.z) < 8) { this.go('swim', 15); this.pickSwim(); }
      steerTo = tgt; vT = onLand ? 0.6 : 1.0;
      if (!inWater && Math.hypot(sp.ex - this.x, sp.ez - this.z) < 2 && this.wasWet) events.push({ type: 'out', x: this.x, z: this.z });
      if (onLand && Math.hypot(sp.x - this.x, sp.z - this.z) < 0.8) { this.go('bask', 15 + Math.random() * 25); steerTo = null; }
    }
    this.wasWet = inWater;
    // kitérés: a vízben a búvár/úszó és a felszínen levő bálna elől is
    let ax = 0, az = 0;
    if (thr && td < 6 && (this.state !== 'bask')) { ax += (this.x - thr.x) / td * (6 - td); az += (this.z - thr.z) / td * (6 - td); }
    if (whale && whale.y > WATER - 3 && inWater) { const d = Math.hypot(whale.x - this.x, whale.z - this.z); if (d < 16) { ax += (this.x - whale.x) / d * (16 - d) * 0.5; az += (this.z - whale.z) / d * (16 - d) * 0.5; } }
    for (const o of all) if (o !== this) { const d = Math.hypot(o.x - this.x, o.z - this.z); if (d < 3 && d > 0.01) { ax += (this.x - o.x) / d * (3 - d); az += (this.z - o.z) / d * (3 - d); } }
    if (steerTo || ax || az) {
      let dx = steerTo ? steerTo[0] - this.x : 0, dz = steerTo ? steerTo[1] - this.z : 0; const dl = Math.hypot(dx, dz) || 1;
      dx = dx / dl + ax * 0.4; dz = dz / dl + az * 0.4;
      const want = Math.atan2(dx, dz); this.yaw += wrap(want - this.yaw) * Math.min(1, dt * (inWater ? 1.2 : 1.6));
      if (!steerTo) vT = Math.min(1, Math.hypot(ax, az) * 0.4);
    } else if (S === 'bask') this.yaw += wrap(sp.yaw - this.yaw) * Math.min(1, dt * 0.5);
    this.v += (vT - this.v) * Math.min(1, dt * 1.5);
    let nx = this.x + Math.sin(this.yaw) * this.v * dt, nz = this.z + Math.cos(this.yaw) * this.v * dt;
    // csak a tóban és a part közvetlen közelében mozog
    if (Math.hypot(nx - LAKE.x, nz - LAKE.z) > LAKE.r + 14) { nx = this.x; nz = this.z; }
    this.x = nx; this.z = nz;
    // magasság és dőlés
    const wet = this.depth(this.x, this.z) > 0.6;
    yT = Math.max(W.heightAt(this.x, this.z), wet ? (this.state === 'sub' ? Math.max(SUB, W.heightAt(this.x, this.z) + 0.4) : FLOAT) : -99);
    this.y += (yT - this.y) * Math.min(1, dt * (wet ? 1.5 : 6));
    const L = 1.2 * this.scale, f = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const pT = wet ? 0 : Math.atan2(W.heightAt(this.x - f * L, this.z - c * L) - W.heightAt(this.x + f * L, this.z + c * L), 2 * L);
    this.pitch += (pT - this.pitch) * Math.min(1, dt * 4);
    this.swimK += ((wet ? 1 : 0) - this.swimK) * Math.min(1, dt * 2);
    this.root.position.set(this.x, this.y, this.z); this.root.rotation.set(this.pitch, this.yaw, 0);
    const B = this.box; B.x = this.x; B.z = this.z; B.yaw = this.yaw; B.c = Math.cos(this.yaw); B.s = Math.sin(this.yaw); B._top = this.y + 0.6; B.off = wet;
    if (near) this.animate(dt, time);
  }
  animate(dt, time) {
    const bones = this.bones, sw = this.swimK;
    this.gait += ((this.v > 0.1 ? 1 : 0) - this.gait) * Math.min(1, dt * 3);
    this.ph += (this.v / CROC.stride) * Math.PI * 2 * dt * (sw > 0.5 ? 0.6 : 1);
    const g = this.gait * (1 - sw), ph = this.ph;
    // napozáskor hasra fekszik, a lábak oldalra terülnek
    this.lie = (this.lie || 0) + (((this.state === 'bask' && this.v < 0.15) ? 1 : 0) - (this.lie || 0)) * Math.min(1, dt * 1.5);
    const lie = this.lie; this.mesh.position.y = -0.27 * lie * this.scale;
    for (const Lg of this.legs) {
      const off = (Lg.side > 0 ? 0 : Math.PI) + (Lg.front ? Math.PI : 0), th = ph + off, s = Math.sin(th), lift = Math.max(0, Math.cos(th));
      // járás: terpeszben lépked; úszás: a lábak a test mellé simulnak
      Lg.b[0].rotation.set(-0.45 * s * g + sw * (Lg.front ? 0.9 : 1.1) + lie * (Lg.front ? -0.35 : 0.45), 0, Lg.side * (0.25 * lift * g - sw * 0.5 + lie * 0.75));
      Lg.b[1].rotation.x = 0.4 * lift * g + sw * 0.4 - lie * 0.5; Lg.b[2].rotation.x = -Lg.b[0].rotation.x * 0.6 + lie * 0.4;
    }
    // a test és a farok kígyózik; úszáskor erősebben, a farok hajt
    const amp = 0.05 * g + 0.22 * sw * Math.min(1, this.v + 0.3);
    bones.hip.rotation.y = Math.sin(ph) * 0.08 * g; bones.chest.rotation.y = -Math.sin(ph) * 0.08 * g;
    this.tail.forEach((b, i) => { b.rotation.y = Math.sin(ph * (sw > 0.5 ? 1 : 1) + time * sw * 2.2 - i * 0.9) * amp * (0.6 + i * 0.35) + Math.sin(time * 0.3 + this.i) * 0.05 * (1 - g); });
    bones.head.rotation.x = -0.05 * sw;
    this.gape += ((this.gapeT || 0) - this.gape) * Math.min(1, dt * 1.5);
    if (bones.jaw) bones.jaw.rotation.x = this.gape;
  }
}

export class Crocs {
  constructor(scene, world) {
    this.world = world;
    // napozóhelyek a parton: a tó felé néznek, a strandtól távol
    const spots = [], beachA = Math.atan2(REG.beach.x - LAKE.x, REG.beach.z - LAKE.z);
    for (const a of [1.6, 0.5, -0.5, -1.6, 1.05, -1.05]) {
      if (Math.abs(wrap(a - beachA)) < 0.8) continue;
      const dx = Math.sin(a), dz = Math.cos(a); let r = 20, x = 0, z = 0;
      for (; r < LAKE.r + 40; r += 0.5) { x = LAKE.x + dx * r; z = LAKE.z + dz * r; if (world.heightAt(x, z) > WATER + 0.35) break; }
      let er = r; for (; er > 5; er -= 0.5) if (WATER - world.heightAt(LAKE.x + dx * er, LAKE.z + dz * er) > 1.2) break;
      spots.push({ x: x + dx * 1.5, z: z + dz * 1.5, yaw: Math.atan2(-dx, -dz), ex: LAKE.x + dx * er, ez: LAKE.z + dz * er });
    }
    this.list = spots.slice(0, 4).map((sp, i) => new Croc(scene, world, sp, i));
    this.list.forEach((c, i) => { if (i % 2) { c.x = c.spot.ex; c.z = c.spot.ez; c.go('swim', 10 + i * 5); c.pickSwim(); } });
    this.events = []; this.on = true;
  }
  update(dt, time, obs, whale, winter, cam) {
    this.events.length = 0;
    if (winter !== !this.on) { this.on = !winter; for (const c of this.list) { c.root.visible = this.on; c.box.off = true; } }
    if (!this.on) return this.events;
    for (const c of this.list) { const near = Math.hypot(c.x - cam.x, c.z - cam.z) < 140; c.update(dt, time, obs, whale, this.list, this.events, near); }
    return this.events;
  }
  nearest(x, z) { let best = null, bd = 1e9; if (!this.on) return null; for (const c of this.list) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } } return best ? { c: best, dist: bd } : null; }
}
