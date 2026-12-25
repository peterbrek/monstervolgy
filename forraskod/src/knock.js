import * as THREE from 'three';
import { Kit } from './cars.js';
import { damp } from './noise.js';
import { sphereOf } from './batch.js';

// Feldönthető apróságok: utcai lámpa, közlekedési lámpa, pad, gumifal, szalmabála, strandernyő, postaláda.
// Ha jármű nekik megy, kidőlnek / elrepülnek; ha a játékos messzire jár, visszaállnak a helyükre.
// Fajtánként egy-egy InstancedMesh (alkatrészenként), így kevés a rajzhívás.
const GRAV = 13, CELL = 8;
const UP = new THREE.Vector3(0, 1, 0);

export class Knockables {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.types = {}; this.items = []; this.grid = new Map(); this.active = new Set();
    this.VC = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._qy = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._a = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
    this.defineTypes();
  }

  // parts: [{ geo, mat, tint }] – tint: az elem saját színe (instanceColor)
  // lie: fekvéskor a helyi +z (pl. a lámpakar) iránya a dőlés tengelyéhez képest (0: vele párhuzamos, π/2: a repülés irányába)
  type(name, parts, o) { this.types[name] = { name, parts, list: [], r: o.r, h: o.h, mass: o.mass || 1, tall: !!o.tall, lie: o.lie ?? null, rest: o.rest || 0, sound: o.sound || 'thud', meshes: [] }; }
  defineTypes() {
    const VC = this.VC, kit = () => new Kit();
    // utcai lámpa (a kar +z felé nyúlik); a fénytest anyagát a város adja (setLampMat)
    { const k = kit(); k.cyl(0.07, 0.1, 4.6, 6, '#454a52', 0, 2.3, 0); k.box(0.08, 0.08, 1.8, '#454a52', 0, 4.55, 0.85); k.box(0.5, 0.16, 0.32, '#2f3238', 0, 4.5, 1.75);
      this.lampGlass = new THREE.BoxGeometry(0.4, 0.06, 0.24); this.lampGlass.translate(0, 4.4, 1.75);
      this.type('lamp', [{ geo: k.geo(), mat: VC }, { geo: this.lampGlass, mat: null, key: 'lamp' }], { r: 0.2, h: 5, mass: 1.2, tall: true, lie: 0, rest: 0.1, sound: 'clang' }); }
    // pad
    { const k = kit(); k.box(1.8, 0.08, 0.5, '#9a6a3e', 0, 0.45, 0); k.box(1.8, 0.45, 0.08, '#9a6a3e', 0, 0.75, -0.24); for (const s of [-1, 1]) k.box(0.08, 0.45, 0.5, '#33363b', s * 0.78, 0.22, 0);
      this.type('bench', [{ geo: k.geo(), mat: VC }], { r: 0.75, h: 1.0, mass: 0.8, sound: 'wood' }); }
    // gumifal (három gumi egymáson)
    for (const [n, mid] of [['tireW', '#e8e4da'], ['tireR', '#e8453c']]) {
      const k = kit(); for (let i = 0; i < 3; i++) k.add(new THREE.TorusGeometry(0.42, 0.2, 5, 9), i === 1 ? mid : '#2a2a2e', 0, 0.2 + i * 0.4, 0, Math.PI / 2);
      this.type(n, [{ geo: k.geo(), mat: VC }], { r: 0.62, h: 1.3, mass: 0.6, sound: 'rubber' });
    }
    // szalmabála
    { const k = kit(); k.cyl(0.7, 0.7, 1.4, 10, '#e0be62', 0, 0.7, 0, 0, 0, Math.PI / 2); k.cyl(0.71, 0.71, 0.06, 10, '#b8963a', 0.3, 0.7, 0, 0, 0, Math.PI / 2); k.cyl(0.71, 0.71, 0.06, 10, '#b8963a', -0.3, 0.7, 0, 0, 0, Math.PI / 2);
      this.type('hay', [{ geo: k.geo(), mat: VC }], { r: 0.8, h: 1.4, mass: 0.7, sound: 'soft' }); }
    // strandernyő (a ponyva színe elemenként)
    { const k = kit(); k.cyl(0.05, 0.05, 2.6, 5, '#eeeeee', 0, 1.3, 0);
      const c = new THREE.ConeGeometry(1.6, 0.7, 8); c.translate(0, 2.6, 0);
      this.type('umbrella', [{ geo: k.geo(), mat: VC }, { geo: c, mat: new THREE.MeshLambertMaterial({ flatShading: true }), tint: true }], { r: 0.35, h: 3, mass: 0.4, tall: true, rest: 0.35, sound: 'soft' }); }
    // postaláda
    { const k = kit(); k.box(0.1, 1.1, 0.1, '#7a5236', 0, 0.55, 0); k.box(0.45, 0.35, 0.6, '#d0402e', 0, 1.25, 0);
      this.type('mailbox', [{ geo: k.geo(), mat: VC }], { r: 0.3, h: 1.4, mass: 0.5, tall: true, rest: 0.22, sound: 'clang' }); }
  }
  // közlekedési lámpa típusok (a lencsék anyagát a város fázis-anyagai adják)
  defineTrafficLights(sig, pedSig) {
    const lens = new THREE.CylinderGeometry(0.13, 0.13, 0.06, 8); lens.rotateX(Math.PI / 2);
    const k = new Kit();
    k.cyl(0.08, 0.1, 3.6, 6, '#3a3d44', 0, 1.8, 0);
    k.box(0.42, 1.15, 0.3, '#25272c', 0, 3.1, 0); k.box(0.6, 1.35, 0.04, '#f2c33a', 0, 3.1, -0.17);
    k.box(0.22, 0.6, 0.3, '#25272c', 0, 2.1, 0);
    const body = k.geo();
    for (const axis of ['x', 'z']) {
      const parts = [{ geo: body, mat: this.VC }];
      ['r', 'y', 'g'].forEach((c, i) => { const g = lens.clone(); g.translate(0, 3.1 + 0.36 - i * 0.36, 0.16); parts.push({ geo: g, mat: sig[axis][c] }); });
      // gyalogos-lámpa: a helyi −x felé néz
      for (const [c, dy] of [['r', 0.14], ['g', -0.14]]) { const g = new THREE.BoxGeometry(0.04, 0.18, 0.18); g.translate(-0.12, 2.1 + dy, 0); parts.push({ geo: g, mat: pedSig[axis][c] }); }
      this.type('light' + axis, parts, { r: 0.2, h: 4, mass: 1.3, tall: true, lie: Math.PI / 2, rest: 0.2, sound: 'clang' });
    }
  }
  setLampMat(m) { for (const p of this.types.lamp.parts) if (p.key === 'lamp') p.mat = m; }

  add(name, x, z, ry = 0, color = null, y = null) {
    const T = this.types[name];
    const it = { T, i: T.list.length, hx: x, hz: z, hy: y ?? this.world.groundAt(x, z), hry: ry, color, state: 'up', x, z, y: 0, vx: 0, vy: 0, vz: 0, tilt: 0, w: 0, spin: 0, ws: 0, ax: 1, az: 0, t: 0, landed: false };
    it.y = it.hy;
    T.list.push(it); this.items.push(it);
    const k = Math.floor(x / CELL) * 4096 + Math.floor(z / CELL); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(it);
    return it;
  }
  build() {
    const c = new THREE.Color();
    for (const T of Object.values(this.types)) {
      if (!T.list.length) continue;
      const sphere = sphereOf(T.list.map((it) => ({ x: it.hx, y: it.hy, z: it.hz })), 30); // ráhagyás: a kidőlt darabok elrepülhetnek
      for (const p of T.parts) {
        const im = new THREE.InstancedMesh(p.geo, p.mat, T.list.length);
        im.castShadow = true; im.receiveShadow = true; im.boundingSphere = sphere;
        if (p.tint) { T.list.forEach((it) => im.setColorAt(it.i, c.set(it.color || '#ffffff'))); }
        this.scene.add(im); T.meshes.push(im);
      }
      for (const it of T.list) this.write(it);
    }
  }
  write(it) {
    const q = this._q, m = this._m;
    this._qy.setFromAxisAngle(UP, it.hry + it.spin);
    q.setFromAxisAngle(this._a.set(it.ax, 0, it.az), it.tilt).multiply(this._qy);
    m.compose(this._v.set(it.x, it.y, it.z), q, this._s);
    for (const im of it.T.meshes) { im.setMatrixAt(it.i, m); im.instanceMatrix.needsUpdate = true; }
  }
  reset(it) {
    it.state = 'up'; it.x = it.hx; it.z = it.hz; it.y = it.hy; it.tilt = 0; it.spin = 0; it.w = 0; it.ws = 0; it.vx = it.vy = it.vz = 0; it.landed = false;
    this.active.delete(it); this.write(it);
  }
  resetAll() { for (const it of this.items) if (it.state !== 'up') this.reset(it); }

  // jármű ütközése: a (p, r) körrel érintett álló elemek feldőlnek; visszaadja, hány elemet ütött el
  hit(p, r, lift, car) {
    let n = 0;
    const i0 = Math.floor((p.x - r - 1) / CELL), i1 = Math.floor((p.x + r + 1) / CELL), j0 = Math.floor((p.z - r - 1) / CELL), j1 = Math.floor((p.z + r + 1) / CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const a = this.grid.get(i * 4096 + j); if (!a) continue;
      for (const it of a) {
        if (it.state !== 'up' || lift > it.T.h) continue;
        const dx = it.x - p.x, dz = it.z - p.z, d = Math.hypot(dx, dz);
        if (d > r + it.T.r) continue;
        this.knock(it, car, dx / (d || 1), dz / (d || 1)); n++;
      }
    }
    return n;
  }
  knock(it, car, nx, nz) {
    const T = it.T, s = car.speed, sm = 1 / Math.sqrt(T.mass);
    // a magas oszlopok inkább kidőlnek, a könnyű dolgok messzebbre repülnek
    const kv = Math.min(1.15, (T.tall ? 0.5 : 0.7) * (1 + Math.random() * 0.4) * sm);
    it.vx = car.vx * kv + nx * (1.5 + s * 0.12); it.vz = car.vz * kv + nz * (1.5 + s * 0.12);
    it.vy = Math.min(9, 1.5 + s * 0.28) * sm * (T.tall ? 0.6 : 1);
    const hv = Math.hypot(it.vx, it.vz) || 1;
    it.ax = it.vz / hv; it.az = -it.vx / hv; // a dőlés tengelye: a repülés irányára merőleges
    it.w = (2.5 + s * 0.35) * sm; it.ws = (Math.random() - 0.5) * (1 + s * 0.2);
    it.state = 'fly'; it.t = 0; it.landed = false; it.y += 0.02;
    this.active.add(it);
    // a jármű kicsit lassul
    const slow = 1 - 0.05 * T.mass; car.vx *= slow; car.vz *= slow;
    car.events.push({ type: 'knock', sound: T.sound, v: s });
  }
  // gyalogos: az álló elemek kikerülése
  resolveFoot(p, r) {
    const i = Math.floor(p.x / CELL), j = Math.floor(p.z / CELL);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = this.grid.get((i + di) * 4096 + (j + dj)); if (!a) continue;
      for (const it of a) {
        const rr = it.state === 'up' ? it.T.r * 0.8 : 0; if (!rr) continue;
        const dx = p.x - it.x, dz = p.z - it.z, d = Math.hypot(dx, dz), m = r + rr;
        if (d < m && d > 1e-4) { p.x = it.x + dx / d * m; p.z = it.z + dz / d * m; }
      }
    }
  }

  update(dt, camPos) {
    if (dt <= 0) return;
    for (const it of this.active) {
      const T = it.T;
      if (it.state === 'fly') {
        it.t += dt;
        it.vy -= GRAV * dt;
        it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt;
        it.tilt += it.w * dt; it.spin += it.ws * dt;
        const g = this.world.groundAt(it.x, it.z) + T.rest * Math.abs(Math.sin(it.tilt)); // fekve a test vastagsága
        if (it.y <= g) {
          it.y = g;
          if (it.vy < -2) { it.vy = -it.vy * 0.25; it.vx *= 0.55; it.vz *= 0.55; it.w *= 0.5; it.ws *= 0.5; }
          else { it.vy = 0; it.landed = true; }
        }
        if (it.landed) {
          it.vx *= Math.exp(-5 * dt); it.vz *= Math.exp(-5 * dt); it.w *= Math.exp(-6 * dt); it.ws *= Math.exp(-6 * dt);
          // a földön fekve: a magas dolgok elfekszenek, a többi oldalára vagy talpra billen
          const tgt = T.tall ? Math.PI / 2 : Math.round(it.tilt / (Math.PI / 2)) * (Math.PI / 2);
          it.tilt = damp(it.tilt, tgt, 7, dt);
          // a lámpakar ne meredjen az ég felé: a test a tengelye körül oldalára fordul
          let d = 0;
          if (T.lie !== null) {
            d = (Math.atan2(it.ax, it.az) + T.lie - it.hry - it.spin) % Math.PI;
            if (d > Math.PI / 2) d -= Math.PI; else if (d < -Math.PI / 2) d += Math.PI;
            it.spin += d * (1 - Math.exp(-7 * dt)); it.ws = 0;
          }
          if (Math.hypot(it.vx, it.vz) < 0.15 && Math.abs(it.tilt - tgt) < 0.02 && Math.abs(d) < 0.03) { it.state = 'down'; it.t = 0; }
        }
        if (it.t > 8) { it.state = 'down'; it.t = 0; }
        this.write(it);
      } else if (it.state === 'down') {
        it.t += dt;
        // visszaáll, ha már nem látszik közelről (a játékos messzire ment)
        const dc = Math.hypot(camPos.x - it.hx, camPos.z - it.hz), dp = Math.hypot(camPos.x - it.x, camPos.z - it.z);
        if ((it.t > 5 && dc > 70 && dp > 70) || (it.t > 1 && dc > 150)) this.reset(it);
      }
    }
  }
}
