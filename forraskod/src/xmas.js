import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EDGE, HOME, WATER } from './world.js';

// Karácsony télen: a völgyben elrejtett ajándékok (gyűjthetők, mint a csillagok) és nagy, kivilágított fenyőfa Kerékfalva főterén.
// Az ajándékok minden télen újra elbújnak; a megtaláltak a ház karácsonyfája alá kerülnek.
export const GIFT_N = 24;

const PAL = [['#d63a3a', '#f4d03a'], ['#2f7ad0', '#f4f4f4'], ['#3a9a4a', '#e83a3a'], ['#f4f4f4', '#d6262c'], ['#9a4ad0', '#f4d03a'], ['#f2a02a', '#2f6fd0']];

export class Xmas {
  constructor(scene, world, town, stars) {
    this.world = world; this.on = false;
    // ---------- ajándékok a völgyben ----------
    const W = world, F = town.fountain;
    // [x, z, magasság a talaj fölött] — a magasan lebegőket helikopterrel lehet elérni
    const cand = [
      [-46, 40], [-96, 30], [-58, 6], [-20, 92], [22, 42], [62, 2], [112, 58], [204, 98], [232, 192], [300, 62], [292, -40], [244, -204],
      [118, -206], [40, -172], [2, -236], [-82, -202], [-150, -120], [-250, -30], [-204, 112], [-62, 150], [40, 282], [-140, 252], [182, 282],
      [169, 150, 12], // a tó közepe fölött
    ];
    const blocked = (x, z) => {
      if (Math.max(Math.abs(x), Math.abs(z)) > EDGE - 14) return true;
      if (W.surfaceAt(x, z) === 'water') return true;
      for (const b of W.boxes) { if (b.off || b.only) continue; const dx = x - b.x, dz = z - b.z, lx = dx * b.c + dz * b.s, lz = -dx * b.s + dz * b.c; if (Math.abs(lx) < b.hw + 1.5 && Math.abs(lz) < b.hd + 1.5) return true; }
      for (const c of W.circles) if (Math.hypot(x - c.x, z - c.z) < c.r + 1.2) return true;
      for (const st of stars) if (Math.hypot(x - st.x, z - st.z) < 10) return true;
      return false;
    };
    this.gifts = cand.slice(0, GIFT_N).map(([x0, z0, h], i) => {
      let x = x0, z = z0;
      if (!h) for (let k = 0; k < 60 && blocked(x, z); k++) { const a = k * 2.4, r = 2 + k * 0.8; x = x0 + Math.cos(a) * r; z = z0 + Math.sin(a) * r; }
      return { id: i, x, z, y: (h ? Math.max(W.groundAt(x, z), WATER) : W.groundAt(x, z)) + (h || 0.75), taken: false, pop: 0 };
    });
    const box = new THREE.BoxGeometry(1, 0.9, 1);
    const rib = mergeGeometries([new THREE.BoxGeometry(1.03, 0.93, 0.2), new THREE.BoxGeometry(0.2, 0.93, 1.03), (() => { const g = new THREE.TorusGeometry(0.17, 0.06, 4, 8); g.rotateY(Math.PI / 4); g.translate(-0.12, 0.6, 0); return g; })(), (() => { const g = new THREE.TorusGeometry(0.17, 0.06, 4, 8); g.rotateY(Math.PI / 4); g.translate(0.12, 0.6, 0); return g; })()].map((g) => (g.index ? g.toNonIndexed() : g)));
    const n = this.gifts.length;
    this.boxMesh = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, emissive: '#ffffff', emissiveIntensity: 0.12 }), n);
    this.ribMesh = new THREE.InstancedMesh(rib, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.3, emissive: '#ffffff', emissiveIntensity: 0.2 }), n);
    const c = new THREE.Color();
    for (const g of this.gifts) { const [bc, rc] = PAL[g.id % PAL.length]; this.boxMesh.setColorAt(g.id, c.set(bc)); this.ribMesh.setColorAt(g.id, c.set(rc)); }
    for (const m of [this.boxMesh, this.ribMesh]) { m.castShadow = true; m.frustumCulled = false; m.visible = false; scene.add(m); }
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();

    // ---------- nagy fenyőfa a főtéren, a szökőkút és a városháza között ----------
    const tg = this.tree = new THREE.Group(); tg.visible = false; scene.add(tg);
    const tx = F.x, tz = F.z - 9.5, gy = W.groundAt(tx, tz) + 0.1; this.treeAt = { x: tx, z: tz };
    const lam = (col) => new THREE.MeshLambertMaterial({ color: col });
    const parts = []; const add = (geo, col, x, y, z, ry = 0) => { geo.rotateY(ry); geo.translate(x, y, z); const g = geo.index ? geo.toNonIndexed() : geo; const cc = new THREE.Color(col), k = g.attributes.position.count, a = new Float32Array(k * 3); for (let i = 0; i < k; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(key)) g.deleteAttribute(key); parts.push(g); };
    add(new THREE.CylinderGeometry(1.7, 1.9, 0.6, 10), '#b8322c', tx, gy + 0.3, tz); add(new THREE.CylinderGeometry(0.35, 0.45, 1.4, 7), '#5a3a22', tx, gy + 1.2, tz);
    const tiers = [[3.2, 3.0, 2.6], [2.6, 2.7, 4.3], [2.0, 2.4, 5.9], [1.35, 2.0, 7.3], [0.75, 1.5, 8.5]];
    tiers.forEach(([r, h, y], i) => add(new THREE.ConeGeometry(r, h, 9), i % 2 ? '#2f7e46' : '#276c3c', tx, gy + y, tz, i * 0.35));
    const coneR = (y) => { let r = 0; for (const [tr, th, ty] of tiers) { const t = (ty + th / 2 - y) / th; if (t >= 0 && t <= 1) r = Math.max(r, tr * t); } return r; };
    const balls = ['#d6262c', '#f2c230', '#2f6fd0', '#e8e8f0'];
    for (let i = 0; i < 40; i++) { const y = 1.8 + (i / 40) * 6.6, a = i * 2.39, r = coneR(y) + 0.08; add(new THREE.IcosahedronGeometry(0.2, 0), balls[i % 4], tx + Math.cos(a) * r, gy + y, tz + Math.sin(a) * r); }
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + 0.3, r = 2.4 + (i % 2) * 0.5, w = 0.7 + (i % 3) * 0.2; const [bc, rc] = PAL[i % PAL.length]; add(new THREE.BoxGeometry(w, w * 0.8, w), bc, tx + Math.cos(a) * r, gy + w * 0.4, tz + Math.sin(a) * r, a); add(new THREE.BoxGeometry(w + 0.03, w * 0.8 + 0.03, 0.15), rc, tx + Math.cos(a) * r, gy + w * 0.4, tz + Math.sin(a) * r, a); }
    const tm = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })); tm.castShadow = true; tm.receiveShadow = true; tg.add(tm);
    { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.32 : 0.8; if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: false }); g.translate(0, 0, -0.1); this.star = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffd23a' })); this.star.position.set(tx, gy + 9.75, tz); tg.add(this.star); }
    // izzók spirálban
    const nb = 90, bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffffff' }), nb), m4 = new THREE.Matrix4();
    for (let i = 0; i < nb; i++) { const t = i / nb, y = 1.6 + t * 7, a = t * Math.PI * 2 * 6.5, r = coneR(y) + 0.1; m4.makeTranslation(tx + Math.cos(a) * r, gy + y, tz + Math.sin(a) * r); bulbs.setMatrixAt(i, m4); bulbs.setColorAt(i, c.set('#ffffff')); }
    tg.add(bulbs); this.bulbs = bulbs; this.bulbCols = ['#ffd27a', '#ff4a4a', '#4ac8ff', '#6aff6a', '#ffef9a'];
    this.treeBox = world.addBox(tx, tz, 2.0, 2.0, 0, gy + 9); this.treeBox.off = true;
    void lam; void HOME;
  }

  setWinter(on) { this.on = on; this.boxMesh.visible = this.ribMesh.visible = on; this.tree.visible = on; this.treeBox.off = !on; }
  setTaken(ids) { for (const g of this.gifts) { g.taken = ids.includes(g.id); g.pop = 0; } }

  update(time, night = 0) {
    if (!this.on) return;
    const m = this._m, q = this._q, v = this._v, s = this._s;
    for (const g of this.gifts) {
      if (g.taken && !(g.pop > 0)) { m.makeScale(0, 0, 0); this.boxMesh.setMatrixAt(g.id, m); this.ribMesh.setMatrixAt(g.id, m); continue; }
      let sc = 1, lift = 0;
      if (g.pop > 0) { g.pop -= 1 / 60; const k = 1 - g.pop / 0.5; sc = 1 + k * 0.6; lift = k * 1.8; if (g.pop <= 0) sc = 0; }
      q.setFromEuler(this._e.set(0, time * 1.4 + g.id, Math.sin(time * 1.7 + g.id) * 0.08));
      m.compose(v.set(g.x, g.y + Math.sin(time * 2 + g.id) * 0.15 + lift, g.z), q, s.setScalar(sc));
      this.boxMesh.setMatrixAt(g.id, m); this.ribMesh.setMatrixAt(g.id, m);
    }
    this.boxMesh.instanceMatrix.needsUpdate = true; this.ribMesh.instanceMatrix.needsUpdate = true;
    const b = this.bulbs, c = this._c || (this._c = new THREE.Color()), lvl = 0.6 + 0.9 * night;
    for (let i = 0; i < b.count; i++) { const tw = Math.sin(time * 2.1 + i * 2.3) > -0.4 ? 1 : 0.3; c.set(this.bulbCols[(i + Math.floor(time * 0.6)) % this.bulbCols.length]).multiplyScalar(lvl * tw); b.setColorAt(i, c); }
    b.instanceColor.needsUpdate = true;
    this.star.rotation.y = time * 0.6;
  }

  // gyűjtés: (x, y, z) a jármű/gyalogos közepe, r a gyűjtési sugár
  collect(x, y, z, r, rv = 2.2) {
    const got = [];
    if (!this.on) return got;
    for (const g of this.gifts) {
      if (g.taken) continue;
      if (Math.hypot(g.x - x, g.z - z) < r + 0.3 && Math.abs(g.y - y) < rv) { g.taken = true; g.pop = 0.5; got.push(g); }
    }
    return got;
  }
}
