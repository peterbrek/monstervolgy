import * as THREE from 'three';
import { buildCreature } from './dinos.js';
import { LAKE, WATER } from './world.js';

// Barátságos cápa a tóban: körbe-körbe úszik a mélyben, időnként a hátúszója kibukkan a vízből és szeli a felszínt.
// Kíváncsi, de nem bánt senkit: a búvár és az úszó körül tisztes távolságban köröz, kitér a bálna elől. Télen a jég alatt marad.
const tri = (pts) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.computeVertexNormals(); return g; };
const fin = (a, b, c, t = 0.025) => {
  // vékony, háromszög alapú uszony (két lap + élek)
  const n = new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a)).cross(new THREE.Vector3().subVectors(new THREE.Vector3(...c), new THREE.Vector3(...a))).normalize().multiplyScalar(t);
  const A = [a, b, c].map((p) => [p[0] + n.x, p[1] + n.y, p[2] + n.z]), B = [a, b, c].map((p) => [p[0] - n.x, p[1] - n.y, p[2] - n.z]);
  const P = [A[0], A[1], A[2], B[0], B[2], B[1]]; for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; P.push(A[i], B[i], B[j], A[i], B[j], A[j]); }
  return tri(P);
};
export const SHARK = {
  name: 'Cápa', ico: '🦈', quad: true,
  col: { top: '#5d7383', side: '#7a8e9b', belly: '#eef0ec', stripe: '#5d7383' }, stripes: 0,
  spine: [[-1.92, 0, 0.03, 0.04, 0.03, 'tail3'], [-1.6, 0, 0.07, 0.09, 0.07], [-1.25, 0, 0.12, 0.15, 0.12, 'tail2'], [-0.8, 0, 0.2, 0.25, 0.2, 'tail1'],
    [-0.3, 0, 0.28, 0.33, 0.28, 'hip'], [0.2, 0, 0.32, 0.36, 0.31], [0.7, 0, 0.31, 0.34, 0.29, 'chest'], [1.1, 0, 0.26, 0.27, 0.22, 'head'],
    [1.4, -0.02, 0.19, 0.2, 0.15], [1.62, -0.04, 0.11, 0.12, 0.08], [1.76, -0.05, 0.03, 0.04, 0.03]],
  legs: [], eye: [0.17, 0.06, 1.33, 0.035],
  extra(rgd) {
    const top = '#5d7383', dark = '#4c6070';
    rgd(fin([0, 0.3, 0.3], [0, 0.3, -0.45], [0, 0.98, -0.42]), top, 'hip'); // hátúszó
    rgd(fin([0, 0.14, -1.1], [0, 0.12, -1.35], [0, 0.32, -1.38], 0.015), top, 'tail2'); // második hátúszó
    rgd(fin([0, -0.11, -1.1], [0, -0.1, -1.32], [0, -0.28, -1.36], 0.015), dark, 'tail2'); // farok alatti úszó
    for (const s of [1, -1]) rgd(fin([0.26 * s, -0.16, 0.8], [0.26 * s, -0.18, 0.4], [0.9 * s, -0.46, 0.28]), dark, 'chest'); // mellúszók
    for (const s of [1, -1]) rgd(fin([0.16 * s, -0.2, -0.55], [0.15 * s, -0.18, -0.8], [0.36 * s, -0.33, -0.85], 0.015), dark, 'tail1'); // hasúszók
    rgd(fin([0, 0.06, -1.78], [0, -0.04, -1.86], [0, 0.82, -2.42]), top, 'tail3'); // farokúszó felső
    rgd(fin([0, 0.02, -1.8], [0, -0.06, -1.82], [0, -0.52, -2.22]), top, 'tail3'); // farokúszó alsó
    for (const s of [1, -1]) for (let i = 0; i < 5; i++) { const g = new THREE.BoxGeometry(0.012, 0.16, 0.02); g.rotateX(-0.25); g.translate(0.27 * s - s * i * 0.006, -0.02, 0.98 - i * 0.07); rgd(g, '#41525e', 'head'); } // kopoltyúrések
    { const g = new THREE.TorusGeometry(0.16, 0.012, 3, 10, Math.PI * 0.7); g.rotateX(Math.PI / 2); g.rotateY(Math.PI / 2 + Math.PI * 0.35 / 1); g.scale(1, 1, 0.6); g.translate(0, -0.15, 1.42); rgd(g, '#2a2a2a', 'head'); } // mosolygó száj
  },
};
const CRUISE = WATER - 3.2, FIN = WATER - 0.62, DEEPEST = WATER - 7;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Shark {
  constructor(scene, world) {
    this.world = world;
    const C = buildCreature(SHARK, 777);
    this.mesh = C.mesh; this.bones = C.bones; this.tail = C.tail;
    this.mesh.scale.setScalar(1.15);
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ'; this.root.add(this.mesh); scene.add(this.root);
    this.x = LAKE.x + 14; this.z = LAKE.z - 6; this.y = CRUISE; this.yaw = 0; this.pitch = 0; this.roll = 0;
    this.v = 2; this.ph = 0; this.state = 'cruise'; this.t = 0; this.dur = 25; this.tx = this.x; this.tz = this.z; this.pick();
    this.fin = false; this.circle = 0;
  }
  depth(x, z) { return WATER - this.world.heightAt(x, z); }
  pick() { for (let k = 0; k < 40; k++) { const a = Math.random() * Math.PI * 2, r = 8 + Math.random() * (LAKE.r * 0.62), x = LAKE.x + Math.cos(a) * r, z = LAKE.z + Math.sin(a) * r; if (this.depth(x, z) > 3.2) { this.tx = x; this.tz = z; return; } } this.tx = LAKE.x; this.tz = LAKE.z; }
  // people: [{x, y, z}] úszó/búvár; whale; ice: befagyott-e a tó
  update(dt, time, people, whale, ice, near) {
    const ev = []; this.t += dt;
    if (Math.hypot(this.tx - this.x, this.tz - this.z) < 5) this.pick();
    if (this.t > this.dur) {
      if (this.state === 'cruise' && !ice && Math.random() < 0.6) { this.state = 'fin'; this.dur = 12 + Math.random() * 8; ev.push({ type: 'fin', x: this.x, z: this.z }); }
      else { this.state = 'cruise'; this.dur = 20 + Math.random() * 20; }
      this.t = 0;
    }
    if (ice && this.state === 'fin') { this.state = 'cruise'; this.t = 0; }
    // kíváncsi: ha búvár van a közelben, körülötte köröz 7 méterre
    let p = null, pd = 1e9; for (const o of people) { const d = Math.hypot(o.x - this.x, o.z - this.z); if (d < pd) { pd = d; p = o; } }
    let gx = this.tx - this.x, gz = this.tz - this.z, yT = this.state === 'fin' ? FIN : CRUISE;
    if (p && p.under && pd < 22) {
      const a = Math.atan2(this.x - p.x, this.z - p.z) + 0.6; gx = p.x + Math.sin(a) * 7 - this.x; gz = p.z + Math.cos(a) * 7 - this.z; yT = Math.min(WATER - 1.2, p.y + 0.8);
    }
    let gl = Math.hypot(gx, gz) || 1; gx /= gl; gz /= gl;
    // tisztes távolság: úszó/búvár 5 m, bálna (a teste mentén) 9 m
    if (p && pd < 5.5) { gx += (this.x - p.x) / pd * (5.5 - pd) * 0.8; gz += (this.z - p.z) / pd * (5.5 - pd) * 0.8; if (this.state === 'fin' && !p.under) yT = CRUISE; }
    if (whale) {
      const sy = Math.sin(whale.yaw), cy = Math.cos(whale.yaw), dx = this.x - whale.x, dz = this.z - whale.z, al = Math.max(-12, Math.min(12, dx * sy + dz * cy));
      const qx = whale.x + sy * al, qz = whale.z + cy * al, d = Math.hypot(this.x - qx, this.z - qz);
      if (d < 9 && Math.abs(this.y - whale.y) < 4) { gx += (this.x - qx) / (d || 1) * (9 - d) * 0.35; gz += (this.z - qz) / (d || 1) * (9 - d) * 0.35; }
    }
    // a part felé ne menjen: a sekély vízből befelé fordul
    const ahead = this.depth(this.x + Math.sin(this.yaw) * 5, this.z + Math.cos(this.yaw) * 5);
    if (ahead < 2.4) { gx += (LAKE.x - this.x) * 0.08; gz += (LAKE.z - this.z) * 0.08; }
    const want = Math.atan2(gx, gz), turn = wrap(want - this.yaw), tr = Math.min(1, dt * 0.9);
    this.yaw += turn * tr; this.roll += (-turn * 0.5 - this.roll) * Math.min(1, dt * 2);
    const vT = this.state === 'fin' ? 1.8 : 2.3; this.v += (vT - this.v) * Math.min(1, dt);
    this.x += Math.sin(this.yaw) * this.v * dt; this.z += Math.cos(this.yaw) * this.v * dt;
    const bot = this.world.heightAt(this.x, this.z) + 0.7; yT = Math.max(yT, bot, DEEPEST); if (ice) yT = Math.min(yT, WATER - 1.6);
    const py = this.y; this.y += (yT - this.y) * Math.min(1, dt * 0.6);
    this.pitch += (Math.atan2(-(this.y - py) / Math.max(dt, 1e-3), Math.max(this.v, 0.5)) - this.pitch) * Math.min(1, dt * 3);
    this.root.position.set(this.x, this.y, this.z); this.root.rotation.set(this.pitch, this.yaw, this.roll);
    this.fin = this.y > WATER - 1.0; // kilátszik a hátúszó
    if (near) {
      this.ph += dt * (2.2 + this.v * 0.9);
      this.tail.forEach((b, i) => { b.rotation.y = Math.sin(this.ph - i * 0.8) * (0.1 + i * 0.09); });
      this.bones.hip.rotation.y = -Math.sin(this.ph + 0.6) * 0.05; this.bones.head.rotation.y = Math.sin(this.ph + 1.2) * 0.04;
    }
    return ev;
  }
}
