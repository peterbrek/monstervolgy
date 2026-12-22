// Kék bálna a tóban (25 m): a mélyben úszik, időnként felbukkan és fúj, farokkal lemerül, néha kiugrik a vízből
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WATER } from './world.js';

const TOP = new THREE.Color('#4f6d86'), SIDE = new THREE.Color('#6f8ea6'), BELLY = new THREE.Color('#d3d3c8'), GROOVE = new THREE.Color('#b8bbb4');
// [z, félszélesség, magasság a középvonal fölött, mélység alatta]  (z: farok -12.6 ... orr +12.6)
const SECS = [
  [-12.6, 0.16, 0.22, 0.2], [-11.8, 0.26, 0.42, 0.36], [-10.4, 0.4, 0.62, 0.55], [-8.6, 0.62, 0.82, 0.78],
  [-6.4, 0.95, 1.02, 1.0], [-3.8, 1.3, 1.22, 1.25], [-1.0, 1.6, 1.38, 1.5], [2.0, 1.78, 1.45, 1.72],
  [5.0, 1.82, 1.42, 1.86], [7.4, 1.78, 1.25, 1.84], [9.4, 1.6, 0.98, 1.6], [10.9, 1.25, 0.72, 1.18],
  [11.9, 0.8, 0.48, 0.74], [12.45, 0.36, 0.26, 0.38], [12.6, 0.08, 0.1, 0.12],
];
const PIVOT = -8.6, N = 22;
const rnd = (i, j) => { const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return x - Math.floor(x); };
function body(secs, s0, dz) {
  const pos = [], col = [];
  const P = secs.map(([z, w, t, b]) => { const r = []; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); r.push([w * Math.sign(c) * Math.pow(Math.abs(c), 0.85), s > 0 ? t * Math.pow(s, 0.9) : b * -Math.pow(-s, 1.1), z + dz]); } return r; });
  for (let s = 0; s < secs.length - 1; s++) for (let i = 0; i < N; i++) {
    const k = (i + 1) % N, a = P[s][i], b = P[s][k], c = P[s + 1][k], d = P[s + 1][i];
    const sy = Math.sin((i + 0.5) / N * Math.PI * 2), zc = (secs[s][0] + secs[s + 1][0]) / 2;
    // hát sötétebb kékesszürke, oldal világosabb, has világos; a torkon hosszanti redők; foltos bőr
    let cc = sy > 0.35 ? TOP.clone() : sy > -0.25 ? SIDE.clone() : BELLY.clone();
    if (sy <= -0.25 && zc > 0.5 && zc < 11.8 && i % 2 === 0) cc = GROOVE.clone();
    if (sy > -0.25) cc.multiplyScalar(0.9 + rnd(s + s0, i) * 0.2);
    for (const v of [a, c, b, a, d, c]) { pos.push(...v); col.push(cc.r, cc.g, cc.b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return g;
}
const colored = (g, c) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3), cc = new THREE.Color(c); for (let i = 0; i < n; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); if (!g.attributes.normal) g.computeVertexNormals(); return g; };
const place = (g, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz)));

// a tó mély részén körbejáró pálya
const PATH = { x: 169, z: 150, a: 20, b: 16 };
const SURF = WATER - 0.68, DEEP = WATER - 4.8, DIVE = WATER - 3.3; // DIVE: ha búvár van a vízben, ilyen mélyen, lassan úszik // a középvonal magassága: felszínen (a háta kilátszik) és a mélyben
const smooth = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

export class Whale {
  constructor(scene, world) {
    this.world = world;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide });
    // elülső test (mozdulatlan) és a farok (a farokcsonknál hajlik)
    const front = [body(SECS.slice(3), 3, 0)];
    for (const s of [-1, 1]) front.push(place(colored(new THREE.SphereGeometry(1, 10, 6), '#71889a'), s * 2.3, -1.4, 4.95, 0.232, s * 2.72, s * 0.35, 0.42, 0.1, 1.8));
    const fin = new THREE.BufferGeometry(); fin.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.9, 0.12, 0, -0.5, 0, 0.62, -0.75, 0, 0, 0.9, 0, 0.62, -0.75, -0.12, 0, -0.5, 0.12, 0, -0.5, -0.12, 0, -0.5, 0, 0.62, -0.75], 3));
    front.push(place(colored(fin, '#4a667e'), 0, 0.98, -6.6));
    for (const s of [-1, 1]) front.push(place(colored(new THREE.SphereGeometry(0.11, 8, 6), '#15191d'), s * 1.66, -0.05, 9.4));
    for (const s of [-1, 1]) { const pts = [[0.29, -0.12, 12.55], [0.74, -0.2, 12.0], [1.22, -0.22, 11.0], [1.5, -0.2, 9.9], [1.66, -0.14, 9.0]].map(([x, y, z]) => new THREE.Vector3(s * x, y, z)); front.push(colored(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.045, 5, false), '#1f2a33')); }
    front.push(place(colored(new THREE.SphereGeometry(0.45, 10, 6), '#4a667e'), 0, 0.95, 9.0, 0, 0, 0, 1, 0.35, 1.3));
    for (const s of [-1, 1]) front.push(place(colored(new THREE.SphereGeometry(0.12, 6, 4), '#1a2026'), s * 0.12, 1.1, 9.0, 0, 0, 0, 0.6, 0.4, 1.6));
    const tail = [body(SECS.slice(0, 4), 0, -PIVOT)];
    for (const s of [-1, 1]) tail.push(place(colored(new THREE.SphereGeometry(1, 12, 6), '#4d6a82'), s * 1.65, 0, -13.3 - PIVOT, 0, s * 1.99, 0, 0.7, 0.09, 1.75));
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ'; scene.add(this.root);
    const fm = new THREE.Mesh(mergeGeometries(front), mat); fm.castShadow = true; this.root.add(fm);
    this.tail = new THREE.Group(); this.tail.position.z = PIVOT; this.root.add(this.tail);
    const tm = new THREE.Mesh(mergeGeometries(tail), mat); tm.castShadow = true; this.tail.add(tm);
    // ütköző a helikopternek (csak ha a bálna a felszínen van)
    this.box = world.addBox(PATH.x, PATH.z, 1.9, 12.6, 0, 99); this.box.off = true; this.box.nocam = true;
    this.th = Math.random() * Math.PI * 2; this.dir = 1; this.v = 3;
    this.x = PATH.x; this.z = PATH.z; this.y = DEEP; this.yaw = 0; this.pitch = 0; this.roll = 0; this.flex = 0;
    this.state = 'deep'; this.t = 0; this.dur = 8; this.count = 0; this.blowT = 0; this.spoutT = 0; this.wakeT = 0;
    this.events = []; this.emit = null; this.place(0);
  }
  // pályapont és irány
  pathAt(th) { return { x: PATH.x + PATH.a * Math.cos(th), z: PATH.z + PATH.b * Math.sin(th), dx: -PATH.a * Math.sin(th), dz: PATH.b * Math.cos(th) }; }
  go(state, dur) { this.state = state; this.t = 0; this.dur = dur; }
  // near: a játékos közel van a tóhoz; ice: be van fagyva
  update(dt, time, near, ice, diver = false) {
    this.events.length = 0;
    this.t += dt;
    const S = this.state, t = this.t;
    let yT = DEEP, pT = 0, rT = 0, flexT = 0, vT = 3;
    if (S === 'deep') {
      if (near && this.dur - t > 5) this.dur = t + 5; // ha odaér a játékos, hamar felbukkan
      if (diver) { yT = DIVE; vT = 1.6; }
      if (t >= this.dur && !ice && !diver) { this.count++; if (this.count % 3 === 0 || Math.random() < 0.25) this.go('breach', 4.2); else this.go('rise', 2.2); }
    } else if (S === 'rise') {
      yT = SURF; pT = 0.06;
      if (t >= this.dur) { this.go('surf', 11 + Math.random() * 4); this.blowT = 0.3; }
    } else if (S === 'surf') {
      yT = SURF + Math.sin(time * 0.9) * 0.06; vT = 2.4;
      this.blowT -= dt;
      if (this.blowT <= 0 && t < this.dur - 3) { this.blowT = 4.2; this.spoutT = 1.4; this.events.push({ type: 'blow' }); }
      if (t >= this.dur || ice) this.go('dive', 4.8);
    } else if (S === 'dive') {
      // orral lefelé bukik, a farokúszó magasan kiemelkedik
      const k = Math.sin(Math.PI * Math.min(1, t / this.dur));
      yT = SURF + (DEEP - 1.2 - SURF) * smooth(t / this.dur); pT = -0.42 * k; flexT = 0.32 * k;
      if (t > 1.6 && t - dt <= 1.6) this.events.push({ type: 'fluke' });
      if (t >= this.dur) this.go('deep', 12 + Math.random() * 8);
    } else if (S === 'breach') {
      // kiugrás: ferdén kirepül, a levegőben oldalra fordul, és nagy csobbanással visszaesik
      const y0 = DEEP - 1, v0 = 13.2, yc = y0 + v0 * t - 4.9 * t * t;
      this.y = yc; this.pitch = 0.95 - 0.58 * t; this.roll = Math.min(1.5, t * 0.7); vT = 4.5;
      const prev = y0 + v0 * (t - dt) - 4.9 * (t - dt) * (t - dt);
      if (prev < WATER && yc >= WATER) this.events.push({ type: 'leap' });
      if (t > 1.2 && prev > WATER - 0.4 && yc <= WATER - 0.4) this.events.push({ type: 'splash' });
      if (t >= 2.6) this.go('after', 3.5);
    } else if (S === 'after') {
      yT = DEEP; rT = 0; pT = 0;
      if (t >= this.dur) this.go('deep', 14 + Math.random() * 8);
    }
    // mozgás a pályán
    this.v += (vT - this.v) * Math.min(1, dt * 0.8);
    const p0 = this.pathAt(this.th), len = Math.hypot(p0.dx, p0.dz);
    this.th += this.dir * this.v * dt / len;
    const p = this.pathAt(this.th);
    this.x = p.x; this.z = p.z; this.yaw = Math.atan2(p.dx * this.dir, p.dz * this.dir);
    if (S !== 'breach') {
      const k = 1 - Math.exp(-dt * (S === 'after' ? 0.9 : 1.6));
      this.y += (yT - this.y) * k; this.pitch += (pT - this.pitch) * k; this.roll += (rT - this.roll) * (1 - Math.exp(-dt * 0.8));
    }
    this.flex += (flexT - this.flex) * (1 - Math.exp(-dt * 2));
    this.place(time);
    this.effects(dt);
    return this.events;
  }
  place(time) {
    this.root.position.set(this.x, this.y, this.z); this.root.rotation.set(-this.pitch, this.yaw, this.roll);
    this.tail.rotation.x = this.flex + Math.sin(time * 1.5) * 0.1; // farokcsapás úszás közben
    this.root.updateMatrixWorld(true);
    // ütköző: csak ha a háta a víz fölött van
    const B = this.box, top = this.y + 1.45;
    B.x = this.x; B.z = this.z; B.yaw = this.yaw; B.c = Math.cos(this.yaw); B.s = Math.sin(this.yaw); B.off = top < WATER + 0.2; B._top = top + (this.state === 'breach' ? 6 : 0);
  }
  // a fúvónyílás és pontok a testen világkoordinátában
  local(x, y, z, out = new THREE.Vector3()) { return out.set(x, y, z).applyMatrix4(this.root.matrixWorld); }
  effects(dt) {
    const E = this.emit; if (!E) return;
    const W = new THREE.Color('#ffffff'), Wt = new THREE.Color('#e8f4ff'), v = new THREE.Vector3();
    // fújás: magas, táguló párafelhő
    if (this.spoutT > 0) {
      this.spoutT -= dt;
      this.local(0, 1.1, 9.0, v); const n = 2 + (Math.random() < 0.5 ? 1 : 0);
      for (let i = 0; i < n; i++) E(v.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4)), (Math.random() - 0.5) * 2.0, 6.5 + Math.random() * 3.5, (Math.random() - 0.5) * 2.0, 2.0 + Math.random() * 0.8, 0.9, W, -2.0, 3.6);
    }
    // nyomvonal a felszínen, ahol a háta kilátszik
    if (this.state === 'surf' || this.state === 'rise') {
      this.wakeT -= dt;
      if (this.wakeT <= 0) { this.wakeT = 0.08; const z = 11 - Math.random() * 18, side = Math.random() < 0.5 ? -1 : 1; this.local(side * 1.6, 0, z, v); v.y = WATER + 0.05; E(v.clone(), (Math.random() - 0.5) * 0.6, 0.15, (Math.random() - 0.5) * 0.6, 1.6, 0.55, Wt, 0, 1.4); }
    }
    for (const e of this.events) if (e.type === 'leap' || e.type === 'splash' || e.type === 'fluke') {
      // csobbanás: cseppek gyűrűben a vízfelszínen
      const big = e.type === 'splash', n = big ? 90 : e.type === 'leap' ? 50 : 22;
      const c = this.local(0, 0, e.type === 'fluke' ? -11 : big ? 2 : -3, v).clone(); c.y = WATER + 0.1;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, r = (big ? 3 : 1.5) + Math.random() * (big ? 6 : 3), sp = big ? 3 + Math.random() * 4 : 1.5 + Math.random() * 2.5;
        E(new THREE.Vector3(c.x + Math.cos(a) * r, c.y, c.z + Math.sin(a) * r), Math.cos(a) * sp, (big ? 6 : 4) + Math.random() * (big ? 7 : 4), Math.sin(a) * sp, 1.4 + Math.random() * 0.8, big ? 1.1 : 0.8, Wt, -9, 1.2);
      }
    }
  }
}
