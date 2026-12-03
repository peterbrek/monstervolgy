import * as THREE from 'three';
import { RAIL_TOP, STATION } from './world.js';
import { GAUGE } from './rail.js';
import { clamp } from './noise.js';

// Zöld szuperexpressz: elöl és hátul áramvonalas orrú motorkocsi, középen egy kocsi.
// A sínen egy dimenzióban mozog (s: az első kocsi közepe a sín mentén, méterben); kormány nincs.
// A többi járművel azonos felületet ad (x, z, yaw, speed, D, doorXZ, update…), így ugyanúgy be lehet szállni.
const UNITS = [{ len: 17, nose: 1 }, { len: 16, nose: 0 }, { len: 17, nose: -1 }];
const GAP = 0.6, BOG = 5.6, WR = 0.45;
const GREEN = '#2e9e4a', DARKG = '#1d6b33', ROOF = '#23793b', UNDER = '#2f3236', WHITE = '#eef2ea';
const GLASS = new THREE.Color('#1a2731'), GLASS_N = new THREE.Color('#0b1116');

// keresztmetszetekből kihúzott test; a lapok színét a paint(szakasz, lap) adja ('glass'/'win' külön anyag)
function loft(secs, paint) {
  const G = { body: [[], []], glass: [[], []], win: [[], []] }, c = new THREE.Color();
  const ring = (S) => [[S.hw, S.yb], [S.hw, S.yw], [S.hw, S.yt - S.c], [S.hw - S.c, S.yt], [-(S.hw - S.c), S.yt], [-S.hw, S.yt - S.c], [-S.hw, S.yw], [-S.hw, S.yb]];
  const put = (g, col, ...pts) => { c.set(col); for (const p of pts) { G[g][0].push(p[0], p[1], p[2]); G[g][1].push(c.r, c.g, c.b); } };
  for (let i = 0; i < secs.length - 1; i++) {
    const A = ring(secs[i]), B = ring(secs[i + 1]), za = secs[i].z, zb = secs[i + 1].z;
    for (let f = 0; f < 8; f++) {
      const f1 = (f + 1) % 8, a0 = [...A[f], za], a1 = [...A[f1], za], b0 = [...B[f], zb], b1 = [...B[f1], zb];
      const p = paint(i, f), g = p === 'glass' ? 'glass' : p === 'win' ? 'win' : 'body', col = g === 'body' ? p : '#ffffff';
      put(g, col, a0, a1, b1, a0, b1, b0);
    }
  }
  // végek
  const cap = (S, back, col) => { const R = ring(S), cy = (S.yb + S.yt) / 2; for (let f = 0; f < 8; f++) { const p = [...R[f], S.z], q = [...R[(f + 1) % 8], S.z], m = [0, cy, S.z]; if (back) put('body', col, m, q, p); else put('body', col, m, p, q); } };
  cap(secs[0], true, secs[0].capCol || GREEN); cap(secs[secs.length - 1], false, secs[secs.length - 1].capCol || GREEN);
  const out = {};
  for (const k in G) {
    if (!G[k][0].length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(G[k][0], 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(G[k][1], 3)); g.computeVertexNormals(); out[k] = g;
  }
  return out;
}
const B0 = { hw: 1.475, yb: 0.8, yw: 2.35, yt: 3.85, c: 0.42 };

export class Train {
  constructor(scene, world, sp) {
    this.world = world; this.rail = world.rail; this.kind = 'train';
    this.D = { name: 'Vonat', camDist: 15, camH: 3.4, wr: 0, L0: 0, vmax: 44, vrev: 7, len: 17, wid: 2.95, top: 4.3, step: 0, seat: [0.62, 1.2, 6.0], siren: null };
    this.VC = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5, metalness: 0.12 });
    this.glass = new THREE.MeshBasicMaterial({ color: GLASS.clone(), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
    // utastér ablakai: nappal sötétek, éjjel melegen világítanak (az Env kezeli)
    this.win = new THREE.MeshStandardMaterial({ color: '#22313c', roughness: 0.22, metalness: 0.3, emissive: '#ffd48a', emissiveIntensity: 0, flatShading: true });
    this.win.userData.glow = 1.0;
    this.lamps = [0, 1].map(() => ({ head: new THREE.MeshStandardMaterial({ color: '#fff8e2', emissive: '#ffefbf', emissiveIntensity: 0.06, flatShading: true }), tail: new THREE.MeshStandardMaterial({ color: '#e0453a', emissive: '#c01e14', emissiveIntensity: 0.2, flatShading: true }) }));
    this.off = []; let o = 0;
    for (let i = 0; i < UNITS.length; i++) { if (i) o += UNITS[i - 1].len / 2 + GAP + UNITS[i].len / 2; this.off.push(o); }
    this.axles = []; this.units = UNITS.map((u, i) => this.buildUnit(scene, u, i));
    // vezetőfülke mindkét végén: 0 = elöl, 2 = hátul (a hátsó kocsi teste meg van fordítva, így ugyanaz a helyi ülés jó)
    this.seats = {};
    for (const c of [0, 2]) { const g = new THREE.Group(); g.position.set(...this.D.seat); this.units[c].body.add(g); this.seats[c] = g; }
    this.boxes = this.units.map((u) => { const b = world.addBox(0, 0, 1.5, u.len / 2 + 0.25, 0, 4.2); b.veh = true; b.car = this; b.nocam = true; return b; });
    this.up = this.units.map(() => ({ x: 0, z: 0, y: 0, yaw: 0 }));
    this.cab = 0; this.driven = false; this.root = this.units[0].root; this.seat = this.seats[0]; this.box = this.boxes[0];
    this.events = []; this.corners = []; this.siren = false; this.air = 0; this.vy = 0; this.thr = 0; this.pitch = 0; this.roll = 0;
    this.others = []; this.pref = null; this.blockT = 0; this.f = {}; this.g = {};
    this.reset(sp.x, sp.z, sp.yaw);
  }

  buildUnit(scene, u, idx) {
    const root = new THREE.Group(); root.rotation.order = 'YXZ'; scene.add(root);
    const h = u.len / 2, nose = u.nose, B = B0;
    // keresztmetszetek a +z orr felé; a hátsó motorkocsit tükrözve építjük (az orra −z felé néz)
    let secs;
    if (nose) secs = [{ z: -h, ...B, capCol: UNDER }, { z: 3.6, ...B }, { z: 4.6, ...B, yt: 3.78, c: 0.45 }, { z: 5.7, hw: 1.44, yb: 0.78, yw: 2.2, yt: 3.35, c: 0.5 },
      { z: 6.8, hw: 1.36, yb: 0.76, yw: 1.75, yt: 2.6, c: 0.45 }, { z: 7.7, hw: 1.2, yb: 0.76, yw: 1.4, yt: 1.85, c: 0.32 }, { z: 8.3, hw: 0.95, yb: 0.8, yw: 1.15, yt: 1.4, c: 0.22 }, { z: 8.6, hw: 0.6, yb: 0.85, yw: 1.0, yt: 1.15, c: 0.1 }];
    else secs = [{ z: -h, ...B, capCol: UNDER }, { z: h, ...B, capCol: UNDER }];
    const side = (f) => f === 1 || f === 5, roof = (f) => f >= 2 && f <= 4;
    const paint = (i, f) => {
      if (f === 7) return UNDER;
      if (nose) {
        if (i === 0) return side(f) ? 'win' : roof(f) ? ROOF : GREEN;
        if (i === 1) return roof(f) ? ROOF : GREEN;
        if (i === 2) return side(f) ? 'glass' : GREEN;
        if (i === 3) return f >= 1 && f <= 5 ? 'glass' : GREEN;
        return GREEN;
      }
      return side(f) ? 'win' : roof(f) ? ROOF : GREEN;
    };
    const L = loft(secs, paint);
    const body = new THREE.Group(); root.add(body); if (nose < 0) body.rotation.y = Math.PI;
    const add = (g, m, shadow = true) => { const x = new THREE.Mesh(g, m); x.castShadow = shadow; x.receiveShadow = true; body.add(x); return x; };
    add(L.body, this.VC); if (L.glass) add(L.glass, this.glass, false); add(L.win, this.win, false);
    // díszcsíkok, ajtók, alváz, tetőgépek (vertex-színes dobozok)
    const parts = [], box = (w, hh, d, col, x, y, z, rx = 0) => { const g = new THREE.BoxGeometry(w, hh, d); if (rx) g.rotateX(rx); g.translate(x, y, z); const cc = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) a.set([cc.r, cc.g, cc.b], k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); parts.push(g); };
    const zb = nose ? 4.4 : h - 0.1;
    for (const s of [-1, 1]) {
      const x = s * (B.hw + 0.025);
      box(0.03, 0.14, zb + h - 0.2, WHITE, x, 2.17, (zb - h) / 2);
      box(0.03, 0.3, zb + h - 0.2, DARKG, x, 0.97, (zb - h) / 2);
      for (const dz of nose ? [-6.2] : [-5.6, 5.6]) box(0.035, 2.45, 1.15, DARKG, s * (B.hw + 0.03), 0.8 + 1.33, dz);
      for (const dz of nose ? [-6.2] : [-5.6, 5.6]) box(0.04, 1.05, 0.5, '#22313c', s * (B.hw + 0.04), 2.75, dz);
    }
    box(2.5, 0.26, u.len - 0.8, UNDER, 0, 0.68, 0);
    if (nose) { box(2.2, 0.32, 1.2, UNDER, 0, 0.62, 7.4); box(1.3, 0.34, 3.2, '#6f777c', 0, 4.0, -3); box(0.9, 0.22, 1.6, '#6f777c', 0, 3.95, 1.5); }
    else for (const dz of [-4, 4]) box(1.5, 0.3, 2.2, '#6f777c', 0, 3.98, dz);
    // átjáró-harmonika a következő kocsi felé
    if (idx < UNITS.length - 1) box(2.2, 2.7, 0.9, '#2b2d33', 0, 2.3, -h - 0.25);
    const pm = new THREE.Mesh(mergeBoxes(parts), this.VC); pm.castShadow = true; pm.receiveShadow = true; body.add(pm);
    // fényszórók és zárlámpák az orron
    if (nose) {
      const lm = this.lamps[idx === 0 ? 0 : 1];
      for (const s of [-1, 1]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.08), lm.head); hl.position.set(s * 0.5, 1.13, 8.42); hl.rotation.y = s * 0.25; body.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.08), lm.tail); tl.position.set(s * 0.82, 1.06, 8.12); tl.rotation.y = s * 0.5; body.add(tl);
      }
    }
    // forgóvázak forgó kerekekkel
    const bogies = [];
    for (const bz of [BOG, -BOG]) {
      const bg = new THREE.Group(); bg.position.set(0, 0, bz); root.add(bg); bogies.push(bg);
      const fr = []; const fb = (w, hh, d, col, x, y, z) => { const g = new THREE.BoxGeometry(w, hh, d); g.translate(x, y, z); const cc = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) a.set([cc.r, cc.g, cc.b], k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); fr.push(g); };
      for (const s of [-1, 1]) { fb(0.16, 0.36, 3.1, '#3a3d42', s * 0.98, 0.5, 0); fb(0.2, 0.22, 0.5, '#8a6a2a', s * 0.98, 0.42, 0); }
      fb(1.9, 0.2, 0.6, '#3a3d42', 0, 0.62, 0);
      const fm = new THREE.Mesh(mergeBoxes(fr), this.VC); fm.castShadow = true; bg.add(fm);
      for (const az of [-1.25, 1.25]) {
        const ax = new THREE.Group(); ax.position.set(0, WR, az); bg.add(ax); this.axles.push(ax);
        const wk = [];
        for (const s of [-1, 1]) {
          const g = new THREE.CylinderGeometry(WR, WR, 0.13, 12); g.rotateZ(Math.PI / 2); g.translate(s * (GAUGE / 2 + 0.03), 0, 0); colorize(g, '#4a4e54'); wk.push(g);
          const sp = new THREE.BoxGeometry(0.14, WR * 1.6, 0.12); sp.translate(s * (GAUGE / 2 + 0.1), 0, 0); colorize(sp, '#b9bdc2'); wk.push(sp);
        }
        const axle = new THREE.CylinderGeometry(0.07, 0.07, GAUGE, 6); axle.rotateZ(Math.PI / 2); colorize(axle, '#3a3d42'); wk.push(axle);
        const wm = new THREE.Mesh(mergeBoxes(wk), this.VC); wm.castShadow = true; ax.add(wm);
      }
    }
    return { root, body, bogies, len: u.len, nose };
  }

  // ---------- helyzet ----------
  wrap(s) { const L = this.rail.len; return ((s % L) + L) % L; }
  reset(x, z, yaw) {
    const q = this.rail.near(x, z);
    let s = q ? q.s : 0;
    const f = this.rail.frameAt(s, this.f);
    this.dir = Math.sin(yaw) * f.tx + Math.cos(yaw) * f.tz >= 0 ? 1 : -1;
    this.s = this.wrap(s); this.v = 0; this.thr = 0; this.events = []; this.vx = this.vz = 0; this.vf = 0; this.speed = 0;
    this.pose(0);
  }
  state() { const u = this.up[0]; return { x: +u.x.toFixed(2), z: +u.z.toFixed(2), yaw: +u.yaw.toFixed(3) }; }
  // melyik vezetőfülkéből vezetünk: a vezető előre-iránya a fülke orra felé mutat
  setCab(c) {
    if (c !== 0 && c !== 2) c = 0;
    this.cab = c; this.root = this.units[c].root; this.seat = this.seats[c]; this.box = this.boxes[c];
    this.pose(0);
  }
  sgn() { return this.cab === 2 ? -1 : 1; }
  // beszálláskor a gyalogoshoz közelebbi fülke lesz a vezetőé
  board(px, pz) {
    let best = this.cab, bd = 1e9;
    for (const c of [0, 2]) for (const d of this.doors(c)) { const dd = Math.hypot(d.x - px, d.z - pz); if (dd < bd) { bd = dd; best = c; } }
    this.setCab(best);
  }
  // a fülke mögötti ajtók (két oldalt)
  doors(c) {
    const u = this.up[c], yaw = u.yaw + (c === 2 ? Math.PI : 0), lx = Math.cos(yaw), lz = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw), o = this.D.wid / 2 + 1.5, zz = 3.4;
    return [1, -1].map((sd) => ({ x: u.x + lx * o * sd + fx * zz, z: u.z + lz * o * sd + fz * zz }));
  }
  // a vonat végei a sín mentén (s) és a mozgás iránya a sín s-irányában
  span() { const a = this.s + this.dir * (UNITS[0].len / 2), b = this.s - this.dir * (this.off[2] + UNITS[2].len / 2); return this.dir > 0 ? { lo: this.wrap(b), len: a - b } : { lo: this.wrap(a), len: b - a }; }
  vs() { return this.dir * this.v; }
  fwd() { return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; }
  localXZ(px, pz) { const dx = px - this.x, dz = pz - this.z; return { l: dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw), f: dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw) }; }
  clearance() { return 0; }
  // beszálló ajtó a vezetőfülke mögött: a gyalogoshoz közelebbi oldalon; kiszálláskor a megállóban a peron felé
  doorXZ() {
    if (this.pref) {
      let best = null, bd = 1e9;
      for (const c of [0, 2]) for (const d of this.doors(c)) { const dd = Math.hypot(d.x - this.pref.x, d.z - this.pref.z); if (dd < bd) { bd = dd; best = d; } }
      return best;
    }
    const P = this.doors(this.cab);
    if (this.atStation()) return P[0].z > P[1].z ? P[0] : P[1];
    return P[0];
  }
  // a megállóban áll, ha a középső kocsi a peron mellett van (a vonat két vége legfeljebb kicsit lóg túl)
  atStation() { const S = STATION, m = this.up[1]; return m.x > S.x0 + 20 && m.x < S.x1 - 20 && Math.abs(m.z - S.zc) < 3; }
  // a gyalogos a vonat bármelyik kocsija mellett van-e (a beszálláshoz)
  near(px, pz, r) { for (const u of this.up) if (Math.hypot(px - u.x, pz - u.z) < r) return true; return false; }

  // ---------- mozgás ----------
  update(dt, ctrl) {
    const D = this.D, L = this.rail.len, sg = this.sgn();
    let thr = this.driven ? ctrl.thr || 0 : 0; this.thr = thr;
    // a gáz a vezető előre-irányában; a fizikai sebesség (v) az első kocsi orra felé pozitív
    let thrP = sg * thr;
    // akadály a sínen (pl. ott hagyott autó): a vonat magától megáll előtte
    const want = Math.abs(this.v) > 0.3 ? Math.sign(this.v) : Math.sign(thrP);
    let gap = 1e9;
    if (want) {
      const sp = this.span(), t = this.dir * want, lead = t > 0 ? sp.lo + sp.len : sp.lo;
      for (const c of this.others) {
        if (c === this || !c.D || c.fly || this.world.railDist(c.x, c.z) > 12) continue;
        // a jármű négy sarka: ha bármelyik a vonat űrszelvényébe lóg, akadály
        const ca = Math.cos(c.yaw), sa = Math.sin(c.yaw), hw = c.D.wid / 2, hl = c.D.len / 2;
        for (const [l, f] of [[hw, hl], [-hw, hl], [hw, -hl], [-hw, -hl], [0, 0]]) {
          const x = c.x + l * ca + f * sa, z = c.z - l * sa + f * ca, q = this.rail.near(x, z);
          if (!q || q.d > 1.85) continue;
          let g = t > 0 ? q.s - lead : lead - q.s; g = ((g % L) + L) % L; if (g < L / 2 && g < gap) gap = g;
        }
      }
    }
    const vAllow = Math.sqrt(2 * 3.6 * Math.max(0, gap - 5));
    if (thrP && Math.sign(thrP) === want && gap < 6 && Math.abs(this.v) < 0.5) { thr = thrP = 0; this.v = 0; if (this.blockT <= 0) { this.events.push({ type: 'blocked' }); this.blockT = 4; } }
    this.blockT -= dt;
    // gyorsítás, fékezés, tolatás – a vezető szemszögéből számolva
    const v = sg * this.v; let a = -Math.sign(v) * (0.04 + 0.0006 * v * v);
    if (!this.driven) a -= Math.sign(v) * 1.4; // vezető nélkül magától lefékez
    if (thr > 0) a += v < -0.1 ? 6.5 * thr : 2.4 * thr * clamp((D.vmax - v) / 6, 0, 1);
    else if (thr < 0) a += v > 0.1 ? 6.5 * thr : 1.1 * thr * clamp((D.vrev + v) / 3, 0, 1);
    let nv = v + a * dt;
    if (v > 0 && nv < 0 && thr <= 0) nv = 0; if (v < 0 && nv > 0 && thr >= 0) nv = 0;
    if (Math.abs(nv) > vAllow) nv = Math.sign(nv) * vAllow;
    this.v = sg * nv;
    this.s = this.wrap(this.s + this.dir * this.v * dt);
    this.pose(dt);
  }
  pose(dt) {
    const R = this.rail, A = this.f, B = this.g;
    for (let i = 0; i < this.units.length; i++) {
      const U = this.units[i], sc = this.s - this.dir * this.off[i];
      R.frameAt(sc + this.dir * BOG, A); R.frameAt(sc - this.dir * BOG, B);
      const mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2, my = (A.y + B.y) / 2, dx = A.x - B.x, dz = A.z - B.z, hd = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz), pitch = Math.atan2(A.y - B.y, hd);
      U.root.position.set(mx, my + RAIL_TOP, mz); U.root.rotation.set(-pitch, yaw, 0);
      // a forgóvázak a sín irányát követik
      const ya = Math.atan2(A.tx * this.dir, A.tz * this.dir), yb = Math.atan2(B.tx * this.dir, B.tz * this.dir);
      U.bogies[0].rotation.y = wrapA(ya - yaw); U.bogies[1].rotation.y = wrapA(yb - yaw);
      const bx = this.boxes[i]; bx.x = mx; bx.z = mz; bx.yaw = yaw; bx.c = Math.cos(yaw); bx.s = Math.sin(yaw);
      const P = this.up[i]; P.x = mx; P.z = mz; P.y = my + RAIL_TOP; P.yaw = yaw;
    }
    const C = this.up[this.cab]; this.x = C.x; this.z = C.z; this.y = C.y; this.yaw = wrapA(C.yaw + (this.cab === 2 ? Math.PI : 0));
    for (const ax of this.axles) ax.rotation.x += this.v * dt / WR;
    const f = this.fwd(), vf = this.sgn() * this.v; this.vx = f.x * vf; this.vz = f.z * vf; this.vf = vf; this.speed = Math.abs(this.v);
    this.root.updateMatrixWorld(true);
  }

  // ---------- fények ----------
  setNight(n) {
    const fw = (Math.abs(this.v) > 0.05 ? Math.sign(this.v) : this.sgn()) > 0, [a, b] = this.lamps;
    a.head.emissiveIntensity = (fw ? 0.06 + n * 2.8 : 0.06); a.tail.emissiveIntensity = fw ? 0.2 : 0.3 + n * 1.6;
    b.head.emissiveIntensity = (fw ? 0.06 : 0.06 + n * 2.8); b.tail.emissiveIntensity = fw ? 0.3 + n * 1.6 : 0.2;
    this.glass.color.copy(GLASS).lerp(GLASS_N, Math.min(1, n));
  }
  updateLights() { }
}
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
function colorize(g, col) { const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) a.set([c.r, c.g, c.b], k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); }
function mergeBoxes(list) {
  const out = []; for (let g of list) { if (g.index) g = g.toNonIndexed(); out.push(g); }
  let n = 0; for (const g of out) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
  for (const g of out) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(P, 3)); r.setAttribute('normal', new THREE.BufferAttribute(N, 3)); r.setAttribute('color', new THREE.BufferAttribute(C, 3)); return r;
}
