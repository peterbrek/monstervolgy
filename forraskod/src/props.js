import * as THREE from 'three';
import { mulberry32, clamp } from './noise.js';
import { lam, bunting } from './deco.js';
import { mergeStatic } from './util.js';
import { LAKE, REG, HOME, HALF, EDGE, DINO_ZONES } from './world.js';

const B = (g, w, h, d, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
const C = (g, rt, rb, h, seg, m, x, y, z) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };

// Kellékek: kilátó, strand, útjelző táblák, aranycsillagok.
export class Props {
  constructor(scene, world, atlas, knock) {
    this.world = world; this.atlas = atlas; this.knock = knock;
    const g = this.group = new THREE.Group(); scene.add(g);
    this.rnd = mulberry32(5150);
    this.buildHill();
    this.buildBeach();
    this.buildSigns();
    mergeStatic(g);
    this.buildStars(scene);
  }

  sign(text, x, y, z, ry, h = 0.7, opt = {}) {
    const s = this.atlas.add(text, opt), a = this.atlas.plane(s, h), b2 = this.atlas.plane(s, h);
    a.position.set(x, y, z); a.rotation.y = ry; b2.position.set(x - Math.sin(ry) * 0.03, y, z - Math.cos(ry) * 0.03); b2.rotation.y = ry + Math.PI;
    this.group.add(a); this.group.add(b2); return h * s.aspect;
  }
  post(x, z, h, m = lam('#7a5236')) { const y = this.world.heightAt(x, z); C(this.group, 0.07, 0.08, h, 6, m, x, y + h / 2, z); this.world.addCircle(x, z, 0.12, 99); return y; }

  // ---------- kilátó a dombtetőn ----------
  buildHill() {
    const W = this.world, g = this.group, T = W.hillTop, wood = lam('#8a5a36'), dark = lam('#5f3b22'), roofM = lam('#a5503a');
    const y = W.heightAt(T.x, T.z);
    for (const [a, b2] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]]) B(g, 0.35, 9, 0.35, wood, T.x + a, y + 4.5, T.z + b2);
    for (const hh of [3, 6]) { B(g, 4, 0.2, 4, dark, T.x, y + hh, T.z); }
    B(g, 4.6, 0.25, 4.6, wood, T.x, y + 8.6, T.z); for (const s of [-1, 1]) { B(g, 4.6, 1, 0.12, wood, T.x, y + 9.2, T.z + s * 2.25); B(g, 0.12, 1, 4.6, wood, T.x + s * 2.25, y + 9.2, T.z); }
    const r = new THREE.Mesh(new THREE.ConeGeometry(3.6, 2.4, 4), roofM); r.position.set(T.x, y + 11.4, T.z); r.rotation.y = Math.PI / 4; r.castShadow = true; g.add(r);
    for (const [a, b2] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]]) B(g, 0.2, 1.4, 0.2, wood, T.x + a, y + 10.2, T.z + b2);
    W.addBox(T.x, T.z, 2.1, 2.1, 0, 99).top = y + 12.7;
    this.sign('KILÁTÓ', T.x, y + 2.2, T.z + 2.0, 0, 0.6, { bg: '#f4efe2', fg: '#5f3b22', border: '#5f3b22' });
  }

  // ---------- strand ----------
  buildBeach() {
    const W = this.world, g = this.group, b0 = REG.beach;
    const cols = ['#e8453c', '#2f8fd6', '#f2c33a', '#43a85a'];
    for (let k = 0; k < 4; k++) {
      const x = b0.x - 18 + k * 12, z = b0.z - 6 + (k % 2) * 3, y = W.heightAt(x, z); // a homokon, nem a vízben
      this.knock.add('umbrella', x, z, 0, cols[k], y);
      B(g, 1.8, 0.08, 0.8, lam(cols[(k + 2) % 4]), x + 1.6, y + 0.06, z + 0.6);
    }
    // vízimentő-torony
    { const x = b0.x + 30, z = b0.z + 8, y = W.heightAt(x, z), wood = lam('#e8e2d6');
      for (const [a, c] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) B(g, 0.15, 3, 0.15, wood, x + a, y + 1.5, z + c);
      B(g, 2.2, 0.15, 2.2, wood, x, y + 3, z); B(g, 2.2, 1.3, 0.1, lam('#e8453c'), x, y + 3.7, z + 1.05); B(g, 2.6, 0.12, 2.6, lam('#e8453c'), x, y + 4.6, z);
      for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(g, 0.08, 1.5, 0.08, wood, x + a, y + 3.8, z + c);
      W.addBox(x, z, 1.1, 1.1, 0, 99).top = y + 4.8; }
    this.sign('STRAND', b0.x - 3, W.heightAt(b0.x - 3, b0.z - 6) + 2.4, b0.z - 6, 0, 0.75, { bg: '#2f8fd6', fg: '#ffffff', border: '#ffffff', icon: '🏖️' });
    for (const s of [-1, 1]) this.post(b0.x - 3 + s * 1.6, b0.z - 6, 2.3, lam('#cfd3d8'));
    void LAKE;
  }

  // ---------- útjelző táblák ----------
  buildSigns() {
    const W = this.world, x = -30, z = 98, y = this.post(x, z, 3.2, lam('#cfd3d8'));
    this.sign('Kerékfalva →', x + 0.1, y + 2.8, z, -Math.PI / 2, 0.45, { bg: '#ffffff', fg: '#1d3a8a', border: '#1d3a8a' });
    this.sign('← Dínópark', x + 0.1, y + 2.3, z, -Math.PI / 2, 0.45, { bg: '#ffffff', fg: '#3a7a2a', border: '#3a7a2a' });
    const x2 = 166, z2 = 6, y2 = this.post(x2 + 6, z2, 3.0, lam('#cfd3d8'));
    this.sign('↓ Strand', x2 + 6.1, y2 + 2.6, z2, -Math.PI / 2, 0.45, { bg: '#ffffff', fg: '#2f6fb8', border: '#2f6fb8' });
    void W; void HOME;
  }

  // ---------- aranycsillagok ----------
  buildStars(scene) {
    const W = this.world, L = W.parkLoop;
    const at = (x, z, h = 1.4) => ({ x, z, y: W.groundAt(x, z) + h });
    const onL = (f, h = 1.4) => { const p = L.pointAt(f * L.len); return at(p.x, p.z, h); };
    const Z = Object.fromEntries(DINO_ZONES.map((z) => [z.k, z]));
    const G = W.dinoGate;
    const list = [
      // dínópark: a kapu fölött (helikopterrel), a dínók tisztásain, a park útján, magasan a brachiosaurusok fölött
      at(G.x, G.z, 13.6), at(Z.trike.x + 8, Z.trike.z - 6), at(Z.stego.x - 6, Z.stego.z + 8), at(Z.raptor.x, Z.raptor.z), at(Z.para.x - 10, Z.para.z + 4), at(Z.ankylo.x + 4, Z.ankylo.z - 6),
      at(Z.trex.x + 12, Z.trex.z + 6), at(Z.brachio.x, Z.brachio.z, 22), at(Z.brachio.x + 20, Z.brachio.z + 14),
      onL(0.12), onL(0.33), onL(0.52), onL(0.71), onL(0.9),
      // Kerékfalva
      at(130, -64, 1.4), at(100, -80, 1.4), at(218, -140, 1.4), at(250, -130, 1.4), at(70, -128, 1.4), at(190, -128, 1.4), at(160, -170, 1.4),
      // domb, kilátó
      at(W.hillTop.x + 7, W.hillTop.z + 4, 1.4), at(W.hillTop.x - 40, W.hillTop.z + 38, 1.4), at(W.hillTop.x + 50, W.hillTop.z + 30, 1.4),
      // tó, sziklák, rétek, erdők
      at(176, 104, 1.4), at(150, 105, 1.4), at(REG.rocks.x, REG.rocks.z, 1.6), at(REG.rocks.x - 30, REG.rocks.z + 25, 1.6),
      at(-44, 166, 1.4), at(92, 30, 1.4), at(264, 20, 1.4), at(-96, 10, 1.4), at(30, 200, 1.4), at(-260, 140, 1.4), at(-90, -60, 1.4),
    ].filter((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) < EDGE - 8);
    this.stars = list.map((p, i) => ({ id: i, ...p, taken: false }));
    const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.32 : 0.75; if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 1 }); geo.translate(0, 0, -0.11);
    this.starMat = new THREE.MeshStandardMaterial({ color: '#ffd23a', emissive: '#ffb000', emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.4, flatShading: true });
    this.starMesh = new THREE.InstancedMesh(geo, this.starMat, this.stars.length); this.starMesh.castShadow = true; this.starMesh.frustumCulled = false;
    scene.add(this.starMesh);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
  }
  updateStars(time) {
    const m = this._m, q = this._q, v = this._v, s = this._s;
    for (const st of this.stars) {
      if (st.taken && !(st.pop > 0)) { m.makeScale(0, 0, 0); this.starMesh.setMatrixAt(st.id, m); continue; }
      let sc = 1, lift = 0;
      if (st.pop > 0) { st.pop -= 1 / 60; sc = 1 + (1 - st.pop / 0.5) * 0.8; lift = (1 - st.pop / 0.5) * 1.6; if (st.pop <= 0) sc = 0; }
      q.setFromEuler(this._e.set(0, time * 2.2 + st.id, 0)); m.compose(v.set(st.x, st.y + Math.sin(time * 2 + st.id) * 0.2 + lift, st.z), q, s.setScalar(sc));
      this.starMesh.setMatrixAt(st.id, m);
    }
    this.starMesh.instanceMatrix.needsUpdate = true;
  }
  // gyűjtés: (x, y, z) a jármű/gyalogos közepe, r a gyűjtési sugár
  collect(x, y, z, r, rv = 2.2) {
    const got = [];
    for (const st of this.stars) {
      if (st.taken) continue;
      if (Math.hypot(st.x - x, st.z - z) < r && Math.abs(st.y - y) < rv) { st.taken = true; st.pop = 0.5; got.push(st); }
    }
    return got;
  }
}
void clamp;
