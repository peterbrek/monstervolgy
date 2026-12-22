import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from './noise.js';
import { loft, limb } from './geom.js';
import { flat as flat0 } from './lowpoly.js';
const flat = (c, o = {}) => flat0(c, typeof o === 'number' ? { roughness: o } : o);

const DOWN = new THREE.Vector3(0, -1, 0);
export const HAIR = { barna: '#5b3a22', szoke: '#d9b56a', fekete: '#1b1612', voros: '#a4482a' };
export const SUITS = { piros: ['Piros', '#d8342a'], kek: ['Kék', '#2a62c9'], narancs: ['Narancs', '#ff8420'], zold: ['Zöld', '#2f9a4a'], fekete: ['Fekete', '#2a2b30'], lila: ['Lila', '#7a45c2'] };

function cap(r, L, mat, parent, { sx = 1, sz = 1, y = null } = {}) {
  const g = new THREE.CapsuleGeometry(r, Math.max(0.01, L - r), 6, 12); g.translate(0, y == null ? -L / 2 : y, 0); g.scale(sx, 1, sz);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; parent.add(m); return m;
}

function ik2(L1, L2, y, z, bendForward) {
  let d = Math.hypot(y, z); const dc = clamp(d, Math.abs(L1 - L2) + 0.02, (L1 + L2) * 0.999);
  y *= dc / d; z *= dc / d; d = dc;
  const base = Math.atan2(-z, -y);
  const a1 = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const t1 = bendForward ? base - a1 : base + a1;
  const ky = -L1 * Math.cos(t1), kz = -L1 * Math.sin(t1);
  const t2 = Math.atan2(-(z - kz), -(y - ky));
  return [t1, t2];
}

// Autóversenyző: overál, kesztyű, bukósisak plexivel; gyalog jár, fut, ugrik, ül, vezet, fekszik.
export class Driver {
  constructor(parent) {
    this.root = new THREE.Group(); parent.add(this.root);
    const skin = flat('#f4cfae', { roughness: 0.8, emissive: '#7a3b22', emissiveIntensity: 0.16 });
    this.m = {
      skin, jacket: flat('#d8342a', 0.6), breeches: flat('#d8342a', { roughness: 0.6 }), boots: flat('#1b1713', { roughness: 0.45 }),
      helmet: flat('#ffffff', { roughness: 0.3 }), hair: flat('#5b3a22', { roughness: 0.7 }), glove: flat('#1d1d22', { roughness: 0.7 }), stripe: flat('#ffffff', 0.6), visor: flat('#141a22', { roughness: 0.18, metalness: 0.2 }),
      dark: flat('#1a1210', { roughness: 0.4 }), white: flat('#f7f5f0', { roughness: 0.7 }), lip: flat('#d0706a', { roughness: 0.6 }), blush: flat('#f0a093', { roughness: 0.8 }),
    };
    const M = this.m;
    const mesh = (g, m, parent, shadow = true) => { const x = new THREE.Mesh(g, m); x.castShadow = shadow; x.receiveShadow = true; parent.add(x); return x; };
    const vloft = (rings, o = {}) => loft(rings.map(([y, rx, rz, z = 0]) => ({ p: [0, y, z], rx, ry: rz })), { up: [0, 0, 1], radial: 8, sub: 1, power: 2.2, ...o });
    const ball = (r, m, parent, [x, y, z], [sx, sy, sz] = [1, 1, 1], det = 0) => { const g = new THREE.IcosahedronGeometry(r, det); g.scale(sx, sy, sz); const k = mesh(g, m, parent); k.position.set(x, y, z); return k; };
    // medence (lovaglónadrág)
    this.pelvis = new THREE.Group(); this.root.add(this.pelvis);
    mesh(vloft([[-0.1, 0.05, 0.04, -0.01], [-0.078, 0.13, 0.1, -0.012], [-0.02, 0.152, 0.115, -0.012], [0.05, 0.142, 0.1, -0.008], [0.085, 0.126, 0.09, -0.004]]), M.breeches, this.pelvis);
    { const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.04, 10), M.boots); belt.position.y = 0.06; belt.scale.z = 0.78; this.pelvis.add(belt); }
    // törzs (zakó)
    this.torso = new THREE.Group(); this.torso.position.set(0, 0.05, -0.02); this.pelvis.add(this.torso);
    mesh(vloft([[-0.085, 0.157, 0.119, -0.01], [0.06, 0.133, 0.097, 0.0], [0.24, 0.15, 0.105, 0.013],
      [0.34, 0.165, 0.098, 0.004], [0.405, 0.134, 0.074, -0.008], [0.425, 0.06, 0.05, -0.005]]), M.jacket, this.torso);
    for (const sx of [-1, 1]) ball(0.055, M.jacket, this.torso, [sx * 0.163, 0.368, -0.006], [1, 0.9, 1]);
    { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.043, 0.1, 6), M.skin); c.position.y = 0.44; this.torso.add(c); }
    { const col = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.07, 8, 1, true), M.jacket); col.position.y = 0.418; this.torso.add(col); }
    // fej (kicsit nagyobb, kedvesebb arányok)
    this.head = new THREE.Group(); this.head.position.set(0, 0.47, 0); this.torso.add(this.head);
    const HG = new THREE.Group(); HG.scale.setScalar(1.08); HG.position.y = -0.004; this.head.add(HG);
    ball(0.095, M.skin, HG, [0, 0.07, 0.004], [0.9, 1.05, 0.95], 1);
    for (const sx of [-1, 1]) {
      ball(0.018, M.skin, HG, [sx * 0.08, 0.07, -0.004], [0.5, 1, 0.8]);
      ball(0.013, M.dark, HG, [sx * 0.032, 0.074, 0.087], [0.8, 1.25, 0.6]);
      ball(0.013, M.blush, HG, [sx * 0.05, 0.05, 0.076], [1, 0.55, 0.4]);
      const br = mesh(new THREE.BoxGeometry(0.024, 0.005, 0.006), M.hair, HG, false); br.position.set(sx * 0.032, 0.094, 0.088); br.rotation.z = -sx * 0.12;
    }
    ball(0.01, M.skin, HG, [0, 0.058, 0.094], [0.8, 1.0, 1]);
    { const mo = mesh(new THREE.BoxGeometry(0.022, 0.005, 0.006), M.lip, HG, false); mo.position.set(0, 0.037, 0.086); }
    // zárt bukósisak: héj, áll-rész, sötét (nem átlátszó) plexi, oldalt plexi-forgópont, középen csík
    { const hl = new THREE.Group(); hl.position.y = 0.0; HG.add(hl); this.helmetG = hl;
      const C = [0, 0.08, -0.006], RX = 0.119, RY = 0.129, RZ = 0.137, P = Math.PI, SEG = P / 9;
      const part = (ph0, phL, th0, thL, m, k = 1, shadow = true) => {
        const g = new THREE.SphereGeometry(1, Math.max(1, Math.round(phL / SEG)), Math.max(1, Math.round(thL / (P / 12))), ph0, phL, th0, thL);
        g.scale(RX * k, RY * k, RZ * k); const x = mesh(g, m, hl, shadow); x.position.set(...C); return x; };
      const v0 = P / 2 - 3 * SEG, v1 = P / 2 + 3 * SEG, t0 = 0.405 * P, t1 = 0.565 * P, tEnd = 0.78 * P;
      part(v0, 2 * P, 0, t0, M.helmet);                       // fejtető
      part(v1, 2 * P - (v1 - v0), t0, t1 - t0, M.helmet);     // a szem magasságában, a plexi kivételével
      part(v0, 2 * P, t1, tEnd - t1, M.helmet);               // alsó rész az áll-résszel
      part(v0, v1 - v0, t0, t1 - t0, M.visor, 1.0, false);
      // a nyak körüli szegély
      { const g = new THREE.TorusGeometry(1, 0.16, 4, 18); g.rotateX(Math.PI / 2); g.scale(RX * Math.sin(tEnd), 0.075, RZ * Math.sin(tEnd)); const r = mesh(g, M.dark, hl, false); r.position.set(C[0], C[1] + RY * Math.cos(tEnd), C[2]); }
      // plexi-forgópontok, áll-szellőző
      for (const sx of [-1, 1]) { const d = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 8), M.dark, hl, false); d.rotation.z = Math.PI / 2; d.position.set(sx * (RX + 0.002), C[1] + 0.012, 0.02); }
      // kiugró áll-rész (ettől lesz igazi zárt motoros sisak)
      { const g = new THREE.IcosahedronGeometry(1, 1); g.scale(0.082, 0.042, 0.05); const ch = mesh(g, M.helmet, hl); ch.position.set(0, 0.024, 0.098); }
      // csík a sisak közepén, hátulról a plexi fölé (az overál színében)
      { const g = new THREE.TorusGeometry(1, 0.07, 3, 26, 0.9 * P); g.rotateZ(-0.25 * P); g.rotateY(Math.PI / 2); g.scale(0.22, RY * 1.006, RZ * 1.006); const st = mesh(g, M.jacket, hl, false); st.position.set(...C); }
    }
    // haj a fej tetején (sisak nélkül látszik)
    { const tg = new THREE.SphereGeometry(0.098, 9, 4, 0, Math.PI * 2, 0, Math.PI * 0.5); tg.scale(0.93, 1.0, 1.04); const t = mesh(tg, M.hair, HG); t.position.set(0, 0.086, -0.01); t.rotation.x = -0.25; t.visible = false; this.hairTop = t;
      const fr = new THREE.SphereGeometry(0.095, 7, 2, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.3, Math.PI * 0.12); const f = mesh(fr, M.hair, HG); f.position.set(0, 0.088, 0.0); f.rotation.y = Math.PI; f.visible = false; this.hairFringe = f; }
    // haj
    { const hh = new THREE.SphereGeometry(0.096, 9, 4, 0, Math.PI * 2, Math.PI * 0.4, Math.PI * 0.32); const k = mesh(hh, M.hair, HG); k.position.set(0, 0.078, -0.014); }
    this.pony = new THREE.Group(); // nincs copf (az animáció csak ezt a csoportot forgatja)
    // búvárfelszerelés (csak lemerülve látszik): maszk, légzőcső, palack a hátán
    { const sc = this.scuba = []; const yel = flat('#f2c21a', { roughness: 0.35 }), blk = flat('#15181c', { roughness: 0.5 }), gl = flat('#9fd8ee', { roughness: 0.1, metalness: 0.1, emissive: '#3a7a9a', emissiveIntensity: 0.25 });
      const mk = new THREE.Group(); HG.add(mk); sc.push(mk);
      { const f = mesh(new THREE.BoxGeometry(0.15, 0.062, 0.035), blk, mk); f.position.set(0, 0.075, 0.09); const g = mesh(new THREE.BoxGeometry(0.128, 0.046, 0.01), gl, mk, false); g.position.set(0, 0.076, 0.109);
        const st = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.009, 3, 16), blk); st.rotation.x = Math.PI / 2; st.position.set(0, 0.076, 0.0); st.scale.set(1, 1.08, 1); mk.add(st);
        const mp = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.04, 6), blk, mk); mp.rotation.x = Math.PI / 2; mp.position.set(0, 0.03, 0.1); }
      const tk = new THREE.Group(); this.torso.add(tk); sc.push(tk);
      { const c = mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.42, 10), yel, tk); c.position.set(0, 0.2, -0.16); const top = mesh(new THREE.SphereGeometry(0.068, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), yel, tk); top.position.set(0, 0.41, -0.16);
        const v = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 6), blk, tk); v.position.set(0, 0.47, -0.16);
        for (const sx of [-1, 1]) { const b = mesh(new THREE.BoxGeometry(0.03, 0.02, 0.2), blk, tk); b.position.set(sx * 0.11, 0.3, -0.06); }
        const hose = mesh(new THREE.TorusGeometry(0.12, 0.012, 4, 10, Math.PI * 0.9), blk, tk); hose.rotation.y = Math.PI / 2; hose.position.set(0.06, 0.45, -0.04); }
      for (const o of sc) o.visible = false; }
    // karok
    const UA = [[0, 0.052, 0.052], [0.5, 0.045, 0.044], [1, 0.039, 0.038]], FA = [[0, 0.04, 0.039], [0.5, 0.037, 0.034], [1, 0.03, 0.027]];
    this.arms = [];
    for (const s of [-1, 1]) {
      const plane = new THREE.Group(); plane.position.set(s * 0.165, 0.36, 0.0); this.torso.add(plane);
      const up = new THREE.Group(); plane.add(up); mesh(limb(0.28, UA.map(([t, a, b]) => [t, a, b, 0]), 6, 1), M.jacket, up);
      const fo = new THREE.Group(); fo.position.y = -0.27; up.add(fo); mesh(limb(0.26, FA.map(([t, a, b]) => [t, a, b, 0]), 6, 1), M.jacket, fo);
      const hand = new THREE.Group(); hand.position.y = -0.25; fo.add(hand);
      ball(0.035, M.glove, hand, [0, -0.03, 0], [0.75, 1.1, 1.0]);
      ball(0.03, M.glove, hand, [0, -0.06, 0.012], [0.8, 0.9, 1.0]);
      const th = mesh(new THREE.BoxGeometry(0.02, 0.045, 0.02), M.glove, hand); th.position.set(s * -0.02, -0.035, 0.022); th.rotation.x = 0.6;
      this.arms.push({ s, plane, up, fo, hand });
    }
    // lábak
    const TH = [[0, 0.08, 0.086, 0], [0.4, 0.069, 0.072, 0.004], [0.8, 0.057, 0.059, 0], [1, 0.053, 0.055, 0]];
    const BO = [[-0.035, 0.061, 0.065, 0], [0.3, 0.056, 0.064, -0.012], [0.7, 0.044, 0.05, -0.004], [1, 0.039, 0.045, 0]];
    const footGeo = loft([{ p: [0, -0.012, -0.048], rx: 0.034, ry: 0.036 }, { p: [0, -0.022, 0.02], rx: 0.04, ry: 0.036 }, { p: [0, -0.034, 0.1], rx: 0.034, ry: 0.024 }, { p: [0, -0.039, 0.15], rx: 0.008, ry: 0.008 }], { up: [0, 1, 0], radial: 6, sub: 1 });
    this.legs = [];
    for (const s of [-1, 1]) {
      const plane = new THREE.Group(); this.root.add(plane);
      const th = new THREE.Group(); plane.add(th); mesh(limb(0.44, TH, 7, 1), M.breeches, th);
      const kn = new THREE.Group(); kn.position.y = -0.43; th.add(kn); mesh(limb(0.41, BO, 7, 1), M.boots, kn);
      const ft = new THREE.Group(); ft.position.y = -0.4; kn.add(ft);
      mesh(footGeo, M.boots, ft);
      const heel = mesh(new THREE.BoxGeometry(0.05, 0.03, 0.04), M.boots, ft); heel.position.set(0, -0.052, -0.03);
      // korcsolya: penge két tartóval (csak a jégen látszik)
      const sk = new THREE.Group(); sk.visible = false; ft.add(sk);
      { const steel = flat('#d9dee4', { roughness: 0.25, metalness: 0.7 }); const bl = mesh(new THREE.BoxGeometry(0.012, 0.03, 0.27), steel, sk); bl.position.set(0, -0.098, 0.04);
        const tip = mesh(new THREE.BoxGeometry(0.012, 0.03, 0.04), steel, sk); tip.position.set(0, -0.086, 0.18); tip.rotation.x = -0.6;
        for (const zz of [-0.03, 0.1]) { const st = mesh(new THREE.BoxGeometry(0.03, 0.05, 0.03), steel, sk); st.position.set(0, -0.07, zz); } }
      // uszony (búvárkodáskor)
      const fin = new THREE.Group(); fin.visible = false; ft.add(fin);
      { const fm = flat('#f2c21a', { roughness: 0.4, side: THREE.DoubleSide }), g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([-0.05, 0, -0.02, 0.05, 0, -0.02, 0.09, 0, 0.36, -0.05, 0, -0.02, 0.09, 0, 0.36, -0.09, 0, 0.36], 3)); g.computeVertexNormals();
        const p = mesh(g, fm, fin); p.position.set(0, -0.045, 0.06); const sh = mesh(new THREE.BoxGeometry(0.085, 0.05, 0.12), flat('#15181c', 0.5), fin); sh.position.set(0, -0.03, 0.04); }
      this.legs.push({ s, plane, th, kn, ft, sk, fin });
    }
    this.lean = 0.1; this.rise = 0; this.time = 0;
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3(); this._h = new THREE.Vector3(); this._f = new THREE.Vector3(); this._d = new THREE.Vector3(); this._p = new THREE.Vector3(); this._k = new THREE.Vector3(); this._fe = new THREE.Vector3(); this._u = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._e = new THREE.Euler();
    this.feetBody = [new THREE.Vector3(), new THREE.Vector3()];
  }

  attach(parent) { parent.add(this.root); this.root.position.set(0, 0, 0); this.root.rotation.set(0, 0, 0); }
  setHelmet(on) { this.helmetG.visible = on; this.hairTop.visible = !on; this.hairFringe.visible = !on; }
  setSkates(on) { for (const L of this.legs) L.sk.visible = on; }
  // búvárruha: sötét neoprén, maszk, palack, uszony; kikapcsolva visszaáll az overál színe
  setScuba(on) {
    if (on === !!this.scubaOn) return; this.scubaOn = on;
    for (const o of this.scuba) o.visible = on; for (const L of this.legs) L.fin.visible = on;
    if (on) { this._suit = this.m.jacket.color.getHex(); this.m.jacket.color.set('#1d2a38'); this.m.breeches.color.set('#1d2a38'); }
    else if (this._suit !== undefined) { this.m.jacket.color.setHex(this._suit); this.m.breeches.color.setHex(this._suit); }
  }

  // kétcsontos láb IK a gyökér koordinátáiban: H csípő, F boka, pole a térd iránya
  legTo(L, H, F, pole, footPitch = 0) {
    const L1 = 0.43, L2 = 0.41;
    const dv = this._d.subVectors(F, H); let d = dv.length(); dv.normalize();
    d = clamp(d, 0.2, (L1 + L2) * 0.995);
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const pl = this._p.copy(pole).normalize(); pl.addScaledVector(dv, -pl.dot(dv)).normalize();
    const K = this._k.copy(H).addScaledVector(dv, a).addScaledVector(pl, h);
    const Fe = this._fe.copy(H).addScaledVector(dv, d);
    L.plane.position.copy(H); L.plane.rotation.set(0, 0, 0); L.th.rotation.set(0, 0, 0); L.kn.rotation.set(0, 0, 0);
    const qT = L.th.quaternion.setFromUnitVectors(DOWN, this._u.subVectors(K, H).normalize());
    const qS = this._q.setFromUnitVectors(DOWN, this._u.subVectors(Fe, K).normalize());
    L.kn.quaternion.copy(qT).invert().multiply(qS);
    L.ft.quaternion.copy(qS).invert().multiply(this._q2.setFromEuler(this._e.set(footPitch, 0, 0)));
  }

  // gyalog: séta, futás, ülés, fekvés, fürdés
  updateFoot(dt, st) {
    this.time += dt;
    const TAU = Math.PI * 2, vs = st.v || 0, v = Math.abs(vs), pose = st.pose || 'stand'; // vs < 0: hátrafelé lépked
    this.wph = this.wph || 0;
    const run = v > 2.6, duty = run ? 0.38 : 0.6;
    const S = run ? clamp(0.55 + v * 0.14, 0.8, 1.25) : clamp(0.22 + v * 0.34, 0.3, 0.78);
    const amp = pose === 'stand' ? smoothstep(0.04, 0.45, v) : 0;
    if (amp > 0) this.wph = ((this.wph + dt * vs * duty / S) % 1 + 1) % 1;
    const lift = run ? 0.2 : 0.09, hipY = -0.03;
    const feetZ = [0, 0];
    this.pelvis.rotation.set(0, 0, 0); this.torso.rotation.set(0, 0, 0); this.head.rotation.set(0, 0, 0);
    if (pose !== 'skate') this.root.position.y = 0;
    let bob = 0;
    if (pose === 'stand') {
      bob = (run ? 0.045 : 0.02) * Math.cos(2 * TAU * this.wph) * amp - (run ? 0.05 : 0.0) * amp;
      this.pelvis.position.set(0, bob, 0);
      this.pelvis.rotation.y = Math.sin(TAU * this.wph) * 0.08 * amp;
      this.torso.rotation.x = (run ? 0.2 : 0.05) * amp + 0.02;
      this.torso.rotation.y = -Math.sin(TAU * this.wph) * 0.14 * amp;
      this.head.rotation.x = -this.torso.rotation.x * 0.7;
      this.legs.forEach((L, i) => {
        const p = (this.wph + i * 0.5) % 1; let z, y;
        if (p < duty) { const t = p / duty; z = S / 2 - t * S; y = 0; }
        else { const t = (p - duty) / (1 - duty); z = -S / 2 + (0.5 - 0.5 * Math.cos(Math.PI * t)) * S; y = Math.sin(Math.PI * t) * lift; }
        feetZ[i] = z * amp;
        const air = st.air || 0;
        const F = this._f.set(L.s * 0.11, hipY - 0.835 + y * amp - bob + air * (i ? 0.38 : 0.22), z * amp + air * (i ? 0.12 : -0.18));
        const H = this._h.set(L.s * 0.11, hipY, 0);
        this.legTo(L, H, F, this._v.set(L.s * 0.08, 0, 1), (y > 0.02 ? -0.25 : 0) * amp);
      });
      this.arms.forEach((A, i) => {
        const sw = amp * (run ? 0.9 : 0.42) * (feetZ[i] / Math.max(S / 2, 0.01));
        A.plane.rotation.set(0, 0, A.s * 0.1);
        A.up.rotation.set(sw - (st.air || 0) * 2.5, 0, (st.air || 0) * A.s * -0.35); A.fo.rotation.set(-(run ? 1.4 : 0.3) - Math.max(0, -sw) * 0.4 + (st.air || 0) * 0.5, 0, 0);
      });
      this.pony.rotation.x = 0.25 + Math.sin(this.time * 9) * 0.05 * amp + (run ? 0.25 : 0);
    } else if (pose === 'sit' || pose === 'bath' || pose === 'drive') {
      const bath = pose === 'bath', drive = pose === 'drive';
      this.pelvis.position.set(0, 0, 0);
      this.torso.rotation.x = bath ? -0.42 : -0.08; this.head.rotation.x = bath ? 0.3 : 0.05;
      this.legs.forEach((L) => {
        const H = this._h.set(L.s * 0.11, hipY, 0);
        const F = bath ? this._f.set(L.s * 0.13, hipY - 0.16, 0.8) : this._f.set(L.s * 0.14, hipY - 0.42, 0.47);
        this.legTo(L, H, F, this._v.set(L.s * 0.1, 1, 0.3), bath ? -0.6 : 0);
      });
      this.arms.forEach((A) => {
        if (drive) { A.plane.rotation.set(0, 0, A.s * 0.04); A.up.rotation.set(-0.95, 0, -A.s * 0.12); A.fo.rotation.set(-0.45, 0, 0); return; }
        A.plane.rotation.set(0, 0, A.s * (bath ? 0.5 : 0.12)); A.up.rotation.set(bath ? 0.2 : -0.45, 0, 0); A.fo.rotation.set(bath ? -0.4 : -0.85, 0, 0);
      });
      if (drive) { this.torso.rotation.x = 0.02; this.head.rotation.x = -0.05; }
      this.pony.rotation.x = bath ? 1.2 : 0.2;
    } else if (pose === 'swim') {
      // gyorsúszás: a test hasra fordítva (a gyökér forgatását a hívó adja), karok körbe, lábak csapkodnak
      this.swph = (this.swph || 0) + dt * (0.35 + v * 0.32);
      const ph = this.swph * TAU;
      this.pelvis.position.set(0, 0, 0);
      this.torso.rotation.set(0, Math.sin(ph) * 0.3, 0); this.head.rotation.set(-0.85, -Math.sin(ph) * 0.2, 0);
      this.arms.forEach((A, i) => { const a = (ph + i * Math.PI) % TAU; A.plane.rotation.set(0, 0, A.s * (0.12 + 0.2 * Math.max(0, Math.sin(a)))); A.up.rotation.set(a - Math.PI, 0, 0); A.fo.rotation.set(a < Math.PI ? -0.25 : -0.9, 0, 0); });
      this.legs.forEach((L, i) => { const H = this._h.set(L.s * 0.11, hipY, 0); const F = this._f.set(L.s * 0.12, hipY - 0.8, Math.sin(ph * 3 + i * Math.PI) * 0.14 - 0.05); this.legTo(L, H, F, this._v.set(L.s * 0.05, 0, 1), 0.9); });
      this.pony.rotation.x = 1.2;
    } else if (pose === 'dive') {
      // búvárúszás: karok a test mellett, uszonyos lábtempó (a gyökér forgatását a hívó adja)
      this.dvph = (this.dvph || 0) + dt * (0.35 + v * 0.35);
      const ph = this.dvph * TAU, idle = 1 - smoothstep(0.1, 0.6, v);
      this.pelvis.position.set(0, 0, 0);
      this.torso.rotation.set(0, Math.sin(ph) * 0.05, 0); this.head.rotation.set(-0.9, 0, 0);
      this.arms.forEach((A) => { const scull = Math.sin(this.time * 2.2 + A.s) * 0.35 * idle; A.plane.rotation.set(0, 0, A.s * (0.14 + 0.25 * idle)); A.up.rotation.set(0.12 - 0.5 * idle + scull, 0, 0); A.fo.rotation.set(-0.15 - 0.5 * idle, 0, 0); });
      this.legs.forEach((L, i) => { const H = this._h.set(L.s * 0.1, hipY, 0); const F = this._f.set(L.s * 0.1, hipY - 0.8, Math.sin(ph + i * Math.PI) * (0.2 - 0.1 * idle) - 0.04); this.legTo(L, H, F, this._v.set(L.s * 0.04, 0, 1), 1.2); });
      this.pony.rotation.x = 1.3;
    } else if (pose === 'skate') {
      // korcsolyázás: guggolva, a lökő láb oldalra-hátra nyúlik, a karok ellentétesen lengenek
      const push = clamp(st.push || 0, 0, 1);
      this.skph = (this.skph || 0) + dt * (0.45 + v * 0.06) * (0.25 + 0.75 * push);
      const side = Math.sin(this.skph * TAU), crouch = 0.07 + 0.07 * push + Math.min(0.05, v * 0.008);
      this.root.position.y = -crouch;
      this.pelvis.position.set(side * 0.05 * push, 0, 0);
      this.torso.rotation.set(0.2 + 0.25 * clamp(v / 5, 0, 1), 0, (st.lean || 0) * 0.25); this.head.rotation.x = -this.torso.rotation.x * 0.8;
      this.legs.forEach((L, i) => {
        const k = Math.max(0, (i === 0 ? side : -side)) * push, H = this._h.set(L.s * 0.11, hipY, 0);
        const F = this._f.set(L.s * (0.11 + 0.3 * k), hipY - 0.835 + crouch + 0.03 * k * k, 0.04 - 0.28 * k);
        this.legTo(L, H, F, this._v.set(L.s * 0.15, 0, 1), 0);
      });
      this.arms.forEach((A) => { const sw = side * A.s * 0.55 * push; A.plane.rotation.set(0, 0, A.s * (0.3 + 0.15 * (1 - push))); A.up.rotation.set(-0.25 - sw, 0, 0); A.fo.rotation.set(-0.35, 0, 0); });
      this.pony.rotation.x = 0.4 + v * 0.06;
    } else if (pose === 'lie') {
      this.pelvis.position.set(0, 0, 0); this.head.rotation.x = 0.12;
      this.legs.forEach((L) => { const H = this._h.set(L.s * 0.11, hipY, 0); const F = this._f.set(L.s * 0.13, hipY - 0.82, 0.02); this.legTo(L, H, F, this._v.set(0, 0, 1), -1.1); });
      this.arms.forEach((A) => { A.plane.rotation.set(0, 0, A.s * 0.16); A.up.rotation.set(0.05, 0, 0); A.fo.rotation.set(-0.15, 0, 0); });
      this.pony.rotation.x = 1.5;
    }
    this.feetBody[0].set(0, 0, 0); this.feetBody[1].set(0, 0, 0);
  }

  setLook({ suit, helmet, hair }) {
    if (suit) { const c = (SUITS[suit] || [0, suit])[1]; this.m.jacket.color.set(c); this.m.breeches.color.set(c); }
    if (helmet) this.m.helmet.color.set(helmet);
    if (hair) this.m.hair.color.set(HAIR[hair] || hair);
  }

  handWorld(i, out) { return this.arms[i].hand.getWorldPosition(out); }
}
