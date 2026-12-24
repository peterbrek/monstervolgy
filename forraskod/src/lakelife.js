import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAKE, WATER } from './world.js';
import { mulberry32 } from './noise.js';

// Élet a tó mélyén: halrajok körbe úsznak (a búvár elől kitérnek), hínár ring a fenéken, kövek.
export class LakeLife {
  constructor(scene, world) {
    this.world = world; const rnd = mulberry32(4242);
    const depthAt = (x, z) => WATER - world.heightAt(x, z);
    // ---------- hínár ----------
    const spots = [];
    for (let k = 0; k < 4000 && spots.length < 90; k++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * LAKE.r, x = LAKE.x + Math.cos(a) * r, z = LAKE.z + Math.sin(a) * r, d = depthAt(x, z); if (d > 1.6 && d < 10) spots.push([x, z, d]); }
    const blade = (() => { const g1 = new THREE.PlaneGeometry(0.28, 1, 1, 3), g2 = g1.clone(); g2.rotateY(Math.PI / 2); for (const g of [g1, g2]) { g.translate(0, 0.5, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y * 0.7)); p.setZ(i, p.getZ(i) * (1 - y * 0.7)); } } return mergeGeometries([g1, g2]); })();
    this.weed = new THREE.InstancedMesh(blade, new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide }), spots.length);
    this.weedData = spots.map(([x, z, d], i) => { const h = Math.min(d - 0.6, 0.9 + rnd() * 2.2); this.weed.setColorAt(i, new THREE.Color().setHSL(0.26 + rnd() * 0.08, 0.55, 0.22 + rnd() * 0.12)); return { x, z, y: world.heightAt(x, z) - 0.05, h, s: 0.8 + rnd() * 0.7, ph: rnd() * 6.28, ry: rnd() * 3 }; });
    scene.add(this.weed);
    // ---------- kövek a fenéken ----------
    { const parts = []; let n = 0;
      for (let k = 0; k < 600 && n < 16; k++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * LAKE.r * 0.85, x = LAKE.x + Math.cos(a) * r, z = LAKE.z + Math.sin(a) * r; if (depthAt(x, z) < 2.5) continue; n++;
        const s = 0.5 + rnd() * 1.1, g = new THREE.IcosahedronGeometry(s, 0); g.scale(1, 0.6 + rnd() * 0.3, 0.9); g.translate(x, world.heightAt(x, z) + s * 0.2, z); parts.push(g); }
      const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ color: '#6a7466', flatShading: true })); m.receiveShadow = true; scene.add(m); }
    // ---------- halrajok ----------
    const fish = (() => { const b = new THREE.IcosahedronGeometry(1, 1); b.scale(0.07, 0.1, 0.24); const t = new THREE.ConeGeometry(0.1, 0.16, 3); t.rotateX(Math.PI / 2); t.scale(0.35, 1, 1); t.translate(0, 0, -0.3); return mergeGeometries([b.toNonIndexed(), t.toNonIndexed()]); })();
    const SCH = [{ r: 9, w: 0.32, n: 14, col: '#ff8a2a' }, { r: 16, w: -0.22, n: 16, col: '#c9d3dc' }, { r: 24, w: 0.17, n: 12, col: '#f2d04a' }, { r: 13, w: -0.28, n: 10, col: '#5ac0d8' }];
    const total = SCH.reduce((a, s) => a + s.n, 0);
    this.fishMesh = new THREE.InstancedMesh(fish, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.4, flatShading: true }), total);
    this.fish = []; let id = 0; const c = new THREE.Color();
    SCH.forEach((S, si) => { for (let i = 0; i < S.n; i++) { this.fish.push({ id: id, si, S, ox: (rnd() - 0.5) * 3, oy: (rnd() - 0.5) * 1.2, oz: (rnd() - 0.5) * 3, ph: rnd() * 6.28, x: LAKE.x, y: WATER - 3, z: LAKE.z, yaw: 0 }); this.fishMesh.setColorAt(id, c.set(S.col).offsetHSL(0, 0, (rnd() - 0.5) * 0.15)); id++; } });
    this.schools = SCH.map((S, i) => ({ S, a: i * 1.7, x: 0, y: 0, z: 0 }));
    scene.add(this.fishMesh); this.fishMesh.frustumCulled = false; this.weed.frustumCulled = false;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
    this.updateWeed(0); this.update(0, 0, null, true);
  }
  updateWeed(time) {
    const m = this._m, q = this._q, e = this._e, v = this._v, s = this._s;
    this.weedData.forEach((w, i) => { q.setFromEuler(e.set(Math.sin(time * 0.9 + w.ph) * 0.18, w.ry, Math.cos(time * 0.7 + w.ph) * 0.14)); m.compose(v.set(w.x, w.y, w.z), q, s.set(w.s, w.h, w.s)); this.weed.setMatrixAt(i, m); });
    this.weed.instanceMatrix.needsUpdate = true;
  }
  // diver: {x, y, z} ha búvár van a vízben (a halak kitérnek előle)
  update(dt, time, diver, near, shark = null) {
    if (!near) return;
    const W = this.world, m = this._m, q = this._q, e = this._e, v = this._v, s = this._s;
    for (const sc of this.schools) {
      sc.a += dt * sc.S.w * 0.9;
      sc.x = LAKE.x + Math.cos(sc.a) * sc.S.r; sc.z = LAKE.z + Math.sin(sc.a) * sc.S.r * 0.85;
      const bot = W.heightAt(sc.x, sc.z); sc.y = Math.min(WATER - 0.9, (bot + WATER) / 2 + Math.sin(time * 0.3 + sc.S.r) * 0.6);
    }
    for (const f of this.fish) {
      const sc = this.schools[f.si], wob = Math.sin(time * 1.3 + f.ph);
      let x = sc.x + f.ox + Math.sin(time * 0.7 + f.ph) * 0.6, y = sc.y + f.oy + wob * 0.2, z = sc.z + f.oz + Math.cos(time * 0.6 + f.ph) * 0.6;
      if (diver) { const dx = x - diver.x, dy = y - diver.y, dz = z - diver.z, d = Math.hypot(dx, dy, dz); if (d < 3.2 && d > 0.01) { const k = (3.2 - d) / d; x += dx * k; y += dy * k * 0.5; z += dz * k; } }
      if (shark) { const dx = x - shark.x, dy = y - shark.y, dz = z - shark.z, d = Math.hypot(dx, dy, dz); if (d < 4.5 && d > 0.01) { const k = (4.5 - d) / d; x += dx * k; y += dy * k * 0.5; z += dz * k; } }
      y = Math.min(y, WATER - 0.35); y = Math.max(y, W.heightAt(x, z) + 0.3);
      const vx = x - f.x, vz = z - f.z; if (Math.abs(vx) + Math.abs(vz) > 1e-4) f.yaw = Math.atan2(vx, vz);
      f.x = x; f.y = y; f.z = z;
      q.setFromEuler(e.set(0, f.yaw + Math.sin(time * 9 + f.ph) * 0.18, 0)); m.compose(v.set(x, y, z), q, s.setScalar(1));
      this.fishMesh.setMatrixAt(f.id, m);
    }
    this.fishMesh.instanceMatrix.needsUpdate = true;
    this.updateWeed(time);
  }
}
