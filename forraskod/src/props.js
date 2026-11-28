import * as THREE from 'three';
import { mulberry32, clamp } from './noise.js';
import { lam, bunting } from './deco.js';
import { mergeStatic } from './util.js';
import { JUMPPARK, LAKE, REG, HOME, HALF } from './world.js';

const B = (g, w, h, d, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
const C = (g, rt, rb, h, seg, m, x, y, z) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };

// Kellékek: pályakapuk, lelátó, gumifalak, kilátó, strand, útjelző táblák, aranycsillagok.
export class Props {
  constructor(scene, world, atlas) {
    this.world = world; this.atlas = atlas;
    const g = this.group = new THREE.Group(); scene.add(g);
    this.rnd = mulberry32(5150);
    this.buildTrack();
    this.buildPark();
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

  // ---------- tereppálya ----------
  buildTrack() {
    const W = this.world, g = this.group, T = W.track;
    const red = lam('#e8453c'), wh = lam('#f4f1ea'), dark = lam('#2b2d33'), yel = lam('#f2c33a');
    // rajt/cél kapu
    const G0 = W.gates[0], nx = G0.fz, nz = -G0.fx, wd = G0.w + 1.2;
    for (const s of [-1, 1]) {
      const x = G0.x + nx * s * wd, z = G0.z + nz * s * wd, y = W.heightAt(x, z);
      B(g, 0.9, 6.2, 0.9, s < 0 ? red : wh, x, y + 3.1, z, G0.yaw); W.addCircle(x, z, 0.65, 99);
    }
    { const y = G0.y + 6.0; const bar = B(g, wd * 2 + 1, 1.3, 0.4, dark, G0.x, y, G0.z, G0.yaw + Math.PI / 2); void bar;
      // kockás csík
      for (let k = 0; k < 16; k++) for (let r = 0; r < 2; r++) { const u = -wd + (k + 0.5) * (wd * 2 / 16); B(g, wd * 2 / 16, 0.3, 0.44, (k + r) % 2 ? wh : dark, G0.x + nx * u, y - 0.85 - r * 0.3 + 0.0, G0.z + nz * u, G0.yaw + Math.PI / 2); }
      this.sign('START  •  CÉL', G0.x - G0.fx * 0.22, y + 0.05, G0.z - G0.fz * 0.22, G0.yaw + Math.PI, 0.9, { bg: '#2b2d33', fg: '#ffd23a', border: '#ffd23a' });
      // a rajtvonal
      const lg = []; for (let k = 0; k < 12; k++) for (let r = 0; r < 2; r++) if ((k + r) % 2) { const u = -G0.w + (k + 0.5) * (G0.w * 2 / 12); const p = new THREE.PlaneGeometry(G0.w * 2 / 12, 0.6); p.rotateX(-Math.PI / 2); p.rotateY(G0.yaw); p.translate(G0.x + nx * u + G0.fx * (r - 0.5) * 0.6, W.heightAt(G0.x + nx * u, G0.z + nz * u) + 0.06, G0.z + nz * u + G0.fz * (r - 0.5) * 0.6); lg.push(p); }
      for (const p of lg) { const m = new THREE.Mesh(p, wh); m.receiveShadow = true; g.add(m); }
    }
    // ellenőrzőpontok: két zászlórúd
    this.flags = [];
    W.gates.forEach((Gk, k) => {
      if (k === 0) return;
      const nx2 = Gk.fz, nz2 = -Gk.fx;
      for (const s of [-1, 1]) {
        const x = Gk.x + nx2 * s * (Gk.w + 0.8), z = Gk.z + nz2 * s * (Gk.w + 0.8), y = this.post(x, z, 4.2, wh);
        const f = B(g, 0.05, 0.8, 1.2, k % 2 ? yel : red, x, y + 3.7, z + 0, Gk.yaw); f.position.x -= Gk.fx * 0.6; f.position.z -= Gk.fz * 0.6;
        this.sign(String(k), x, y + 2.6, z, Gk.yaw + Math.PI, 0.7, { bg: '#ffffff', fg: '#2b2d33', border: '#2b2d33', width: 64 });
      }
    });
    // gumifalak a kanyarok külső ívén
    const tire = new THREE.TorusGeometry(0.42, 0.2, 5, 9); tire.rotateX(Math.PI / 2);
    const tm = lam('#2a2a2e'), tmW = lam('#e8e4da'), tmR = lam('#e8453c');
    for (let s = 6; s < T.len; s += 9) {
      const t0 = T.tangentAt(s), t1 = T.tangentAt(s + 8), turn = t0.x * t1.z - t0.z * t1.x;
      if (Math.abs(turn) < 0.06) continue;
      const p = T.pointAt(s), side = turn > 0 ? 1 : -1, nx3 = t0.z * side, nz3 = -t0.x * side;
      for (let q = 0; q < 2; q++) {
        const x = p.x + nx3 * (11.5 + q * 0.95) + t0.x * q * 0.6, z = p.z + nz3 * (11.5 + q * 0.95) + t0.z * q * 0.6, y = W.heightAt(x, z);
        if (W.onRamp(x, z) || W.trackDist(x, z) < 9.5) continue;
        for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(tire, k === 1 ? (q ? tmR : tmW) : tm); m.position.set(x, y + 0.2 + k * 0.4, z); m.castShadow = true; g.add(m); }
        W.addCircle(x, z, 0.6, 1.3);
      }
    }
    // lelátó a rajt mellett
    { const s0 = 30, p = T.pointAt(s0), t = T.tangentAt(s0), nx4 = t.z, nz4 = -t.x, off = 20, cx = p.x + nx4 * off, cz = p.z + nz4 * off, y = W.heightAt(cx, cz), ry = Math.atan2(nx4, nz4);
      const gr = new THREE.Group(); gr.position.set(cx, y, cz); gr.rotation.y = ry; g.add(gr);
      const seats = ['#2f8fd6', '#f2c33a', '#e8453c', '#43a85a'];
      for (let r = 0; r < 4; r++) { B(gr, 14, 0.5 + r * 0.6, 1.4, lam('#9aa0a8'), 0, (0.5 + r * 0.6) / 2, r * 1.3); B(gr, 13.6, 0.18, 0.5, lam(seats[r]), 0, 0.5 + r * 0.6 + 0.09, r * 1.3 - 0.2); }
      for (const sx of [-6.8, 6.8]) B(gr, 0.2, 4.6, 0.2, lam('#6b7078'), sx, 2.3, 4.6);
      const rf = B(gr, 15, 0.2, 5.8, lam('#e8453c'), 0, 4.6, 2.2); rf.rotation.x = -0.12;
      this.world.addBox(cx + nx4 * 2.0, cz + nz4 * 2.0, 7.2, 3.0, ry, 99);
      this.sign('TEREPPÁLYA', cx + nx4 * 4.7 - nx4 * 0.25, y + 3.8, cz + nz4 * 4.7, ry + Math.PI, 0.8, { bg: '#ffffff', fg: '#b14a1a', border: '#b14a1a', icon: '🏁' });
    }
  }

  // ---------- ugratópark ----------
  buildPark() {
    const W = this.world, g = this.group, P = JUMPPARK, wh = lam('#f4f1ea');
    // bejárati kapu a ház felől
    const ex = P.x1 + 1, ez = 84;
    for (const s of [-1, 1]) { const y = W.heightAt(ex, ez + s * 7); B(g, 0.5, 4.6, 0.5, lam(s < 0 ? '#e8453c' : '#2f8fd6'), ex, y + 2.3, ez + s * 7); W.addCircle(ex, ez + s * 7, 0.4, 99); }
    B(g, 0.3, 1.2, 15, lam('#2b2d33'), ex, W.heightAt(ex, ez) + 4.4, ez);
    this.sign('UGRATÓPARK', ex + 0.18, W.heightAt(ex, ez) + 4.4, ez, Math.PI / 2, 0.9, { bg: '#2b2d33', fg: '#ff8a1f', border: '#ff8a1f', icon: '🚀' });
    // zászlófüzérek a park szélén
    const poles = [[P.x0 + 2, P.z0 + 2], [P.x0 + 2, P.z1 - 2], [(P.x0 + P.x1) / 2, P.z0 + 1], [(P.x0 + P.x1) / 2, P.z1 - 1], [P.x1 - 2, P.z0 + 2], [P.x1 - 2, P.z1 - 2]];
    for (const [x, z] of poles) this.post(x, z, 5, wh);
    const pts = (a, b) => [[a[0], W.heightAt(a[0], a[1]) + 4.8, a[1]], [b[0], W.heightAt(b[0], b[1]) + 4.8, b[1]]];
    bunting(g, pts(poles[0], poles[2]), { sag: 1.2, step: 1.4, size: 0.6 }); bunting(g, pts(poles[2], poles[4]), { sag: 1.2, step: 1.4, size: 0.6, seed: 5 });
    bunting(g, pts(poles[1], poles[3]), { sag: 1.2, step: 1.4, size: 0.6, seed: 7 }); bunting(g, pts(poles[3], poles[5]), { sag: 1.2, step: 1.4, size: 0.6, seed: 9 });
    // szalmabálák a szélén
    const hay = lam('#e0be62');
    for (let k = 0; k < 10; k++) { const x = P.x0 + 6 + k * 9, z = P.z1 + 2.5; if (Math.abs(x - ex) < 9) continue; const m = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.4, 10), hay); m.rotation.z = Math.PI / 2; m.position.set(x, W.heightAt(x, z) + 0.7, z); m.castShadow = true; g.add(m); W.addCircle(x, z, 0.8, 1.2); }
  }

  // ---------- kilátó a dombtetőn ----------
  buildHill() {
    const W = this.world, g = this.group, T = W.hillTop, wood = lam('#8a5a36'), dark = lam('#5f3b22'), roofM = lam('#a5503a');
    const y = W.heightAt(T.x, T.z);
    for (const [a, b2] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]]) B(g, 0.35, 9, 0.35, wood, T.x + a, y + 4.5, T.z + b2);
    for (const hh of [3, 6]) { B(g, 4, 0.2, 4, dark, T.x, y + hh, T.z); }
    B(g, 4.6, 0.25, 4.6, wood, T.x, y + 8.6, T.z); for (const s of [-1, 1]) { B(g, 4.6, 1, 0.12, wood, T.x, y + 9.2, T.z + s * 2.25); B(g, 0.12, 1, 4.6, wood, T.x + s * 2.25, y + 9.2, T.z); }
    const r = new THREE.Mesh(new THREE.ConeGeometry(3.6, 2.4, 4), roofM); r.position.set(T.x, y + 11.4, T.z); r.rotation.y = Math.PI / 4; r.castShadow = true; g.add(r);
    for (const [a, b2] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]]) B(g, 0.2, 1.4, 0.2, wood, T.x + a, y + 10.2, T.z + b2);
    W.addBox(T.x, T.z, 2.1, 2.1, 0, 99);
    this.sign('KILÁTÓ', T.x, y + 2.2, T.z + 2.0, 0, 0.6, { bg: '#f4efe2', fg: '#5f3b22', border: '#5f3b22' });
  }

  // ---------- strand ----------
  buildBeach() {
    const W = this.world, g = this.group, b0 = REG.beach;
    const cols = ['#e8453c', '#2f8fd6', '#f2c33a', '#43a85a'];
    for (let k = 0; k < 4; k++) {
      const x = b0.x - 18 + k * 12, z = b0.z + 6 + (k % 2) * 3, y = W.heightAt(x, z);
      C(g, 0.05, 0.05, 2.6, 5, lam('#eeeeee'), x, y + 1.3, z);
      const u = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.7, 8), lam(cols[k])); u.position.set(x, y + 2.6, z); u.castShadow = true; g.add(u);
      W.addCircle(x, z, 0.1, 99);
      B(g, 1.8, 0.08, 0.8, lam(cols[(k + 2) % 4]), x + 1.6, y + 0.06, z + 0.6);
    }
    // vízimentő-torony
    { const x = b0.x + 30, z = b0.z + 8, y = W.heightAt(x, z), wood = lam('#e8e2d6');
      for (const [a, c] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) B(g, 0.15, 3, 0.15, wood, x + a, y + 1.5, z + c);
      B(g, 2.2, 0.15, 2.2, wood, x, y + 3, z); B(g, 2.2, 1.3, 0.1, lam('#e8453c'), x, y + 3.7, z + 1.05); B(g, 2.6, 0.12, 2.6, lam('#e8453c'), x, y + 4.6, z);
      for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(g, 0.08, 1.5, 0.08, wood, x + a, y + 3.8, z + c);
      W.addBox(x, z, 1.1, 1.1, 0, 99); }
    this.sign('STRAND', b0.x - 3, W.heightAt(b0.x - 3, b0.z - 6) + 2.4, b0.z - 6, 0, 0.75, { bg: '#2f8fd6', fg: '#ffffff', border: '#ffffff', icon: '🏖️' });
    for (const s of [-1, 1]) this.post(b0.x - 3 + s * 1.6, b0.z - 6, 2.3, lam('#cfd3d8'));
    void LAKE;
  }

  // ---------- útjelző táblák ----------
  buildSigns() {
    const W = this.world, x = -30, z = 98, y = this.post(x, z, 3.2, lam('#cfd3d8'));
    this.sign('Kerékfalva →', x + 0.1, y + 2.8, z, -Math.PI / 2, 0.45, { bg: '#ffffff', fg: '#1d3a8a', border: '#1d3a8a' });
    this.sign('← Ugratópark', x + 0.1, y + 2.3, z, -Math.PI / 2, 0.45, { bg: '#ffffff', fg: '#b14a1a', border: '#b14a1a' });
    this.sign('↑ Tereppálya', x + 0.1, y + 1.8, z, -Math.PI / 2, 0.45, { bg: '#ffffff', fg: '#3a7a2a', border: '#3a7a2a' });
    const x2 = 166, z2 = 6, y2 = this.post(x2 + 6, z2, 3.0, lam('#cfd3d8'));
    this.sign('↓ Strand', x2 + 6.1, y2 + 2.6, z2, -Math.PI / 2, 0.45, { bg: '#ffffff', fg: '#2f6fb8', border: '#2f6fb8' });
    void W; void HOME;
  }

  // ---------- aranycsillagok ----------
  buildStars(scene) {
    const W = this.world, T = W.track, L = T.len;
    const at = (x, z, h = 1.4) => ({ x, z, y: W.groundAt(x, z) + h });
    const onT = (f, h) => { const p = T.pointAt(f * L); return at(p.x, p.z, h); };
    const list = [
      // ugratópark: a nagy ugrások íve fölött
      at(-148, 74, 8.5), at(-155, 98, 7.0), at(-172, 60, 5.8), at(-160, 72, 2.2), at(-200, 6, 8.0), at(-140, 40, 5.2), at(-178, 118, 5.8),
      // tereppálya
      onT(0.1 + 9 / L, 5.6), onT(0.25 + 22 / L, 5.8), onT(0.63 + 13 / L, 7.0), onT(0.47, 1.4), onT(0.54, 1.2), onT(0.75, 1.4), onT(0.9 + 16 / L, 5.2),
      // Kerékfalva
      at(130, -64, 1.4), at(100, -80, 1.4), at(218, -140, 1.4), at(250, -130, 1.4), at(70, -128, 1.4), at(190, -128, 1.4), at(160, -170, 1.4),
      // domb, kilátó
      at(W.hillTop.x + 7, W.hillTop.z + 4, 1.4), at(W.hillTop.x - 40, W.hillTop.z + 38, 1.4), at(W.hillTop.x + 50, W.hillTop.z + 30, 1.4),
      // tó, sziklák, rétek, erdők
      at(176, 104, 1.4), at(150, 105, 1.4), at(REG.rocks.x, REG.rocks.z, 1.6), at(REG.rocks.x - 30, REG.rocks.z + 25, 1.6),
      at(-10, 166, 6.2), at(92, 30, 5.0), at(264, 20, 6.2), at(-110, 10, 1.4), at(30, 200, 1.4), at(-260, 140, 1.4), at(-90, -60, 1.4),
    ].filter((p) => Math.abs(p.x) < HALF - 20 && Math.abs(p.z) < HALF - 20);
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
