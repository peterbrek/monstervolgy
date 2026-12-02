import * as THREE from 'three';
import { Kit } from './cars.js';
import { STATION, TOWN, RW, RAIL_TOP } from './world.js';
import { clamp } from './noise.js';

// Vasút: zúzottkő ágy, betonaljak, sínek; Kerékfalva megálló (peron, tető, padok, óra, állomásépület);
// fénysorompó a ház felé vezető úton (két piros villogó, szabad jelzésnél lassan villogó fehér, félkaros sorompó).
export const GAUGE = 1.435;
const UP = Math.PI / 2 - 0.06;

export class Railway {
  constructor(scene, world, atlas) {
    this.world = world; this.rail = world.rail; this.atlas = atlas;
    this.group = new THREE.Group(); scene.add(this.group);
    this.VC = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.lampMat = new THREE.MeshLambertMaterial({ color: '#fff6dc', emissive: '#ffe2a0', emissiveIntensity: 0.08 });
    this.buildTrack();
    this.buildStation();
    this.buildCrossing();
  }

  // ---------- pálya ----------
  buildTrack() {
    const R = this.rail, L = R.len, N = Math.ceil(L / 2), f = {};
    const pos = [], col = [], c = new THREE.Color();
    const secs = [];
    for (let i = 0; i <= N; i++) { R.frameAt((i % N) * L / N, f); secs.push({ x: f.x, z: f.z, y: f.y, lx: f.tz, lz: -f.tx }); }
    const P = (S, o, h) => [S.x + S.lx * o, S.y + h, S.z + S.lz * o];
    const quad = (a, b, d, e, color, jit = 0) => {
      c.set(color); if (jit) c.multiplyScalar(1 + (Math.random() - 0.5) * jit);
      for (const p of [a, b, d, a, d, e]) { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); }
    };
    // keresztmetszetek jobbról balra (o: oldalirányú eltolás, h: magasság a profil fölött)
    const BAL = [[-2.3, -0.32], [-1.55, 0.33], [1.55, 0.33], [2.3, -0.32]], BCOL = ['#80796e', '#958f84', '#80796e'];
    const g = GAUGE / 2 + 0.035, RT = RAIL_TOP, RB = 0.45;
    const rails = [g, -g].map((o) => [[o - 0.04, RB], [o - 0.04, RT], [o + 0.04, RT], [o + 0.04, RB]]), RCOL = ['#6e6158', '#cfd2d6', '#6e6158'];
    for (let i = 0; i < N; i++) {
      const A = secs[i], B = secs[i + 1];
      for (let j = 0; j < 3; j++) quad(P(A, ...BAL[j]), P(B, ...BAL[j]), P(B, ...BAL[j + 1]), P(A, ...BAL[j + 1]), BCOL[j], 0.08);
      for (const X of rails) for (let j = 0; j < 3; j++) quad(P(A, ...X[j]), P(B, ...X[j]), P(B, ...X[j + 1]), P(A, ...X[j + 1]), RCOL[j]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, this.VC); m.receiveShadow = true; m.frustumCulled = false; this.group.add(m);
    // betonaljak
    const SP = 0.68, NS = Math.floor(L / SP), sl = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, 0.12, 0.24), new THREE.MeshLambertMaterial({ color: '#a19b92' }), NS);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < NS; i++) { R.frameAt(i * SP, f); p.set(f.x, f.y + 0.39, f.z); q.setFromAxisAngle(up, Math.atan2(f.tx, f.tz)); M.compose(p, q, s1); sl.setMatrixAt(i, M); }
    sl.receiveShadow = true; sl.frustumCulled = false; this.group.add(sl); this.sleeperMat = sl.material;
  }

  // ---------- megálló ----------
  buildStation() {
    const S = STATION, W = this.world, k = new Kit(), gy = TOWN.y, ty = S.top;
    const cx = (S.x0 + S.x1) / 2, pl = S.x1 - S.x0, pd = S.pz1 - S.pz0, pzc = (S.pz0 + S.pz1) / 2;
    // peron: beton, a szélén sárga figyelmeztető csík
    k.box(pl, ty - gy + 0.3, pd, '#aca69b', cx, (ty + gy - 0.3) / 2, pzc);
    k.box(pl, 0.06, pd - 0.3, '#cdc8be', cx, ty - 0.02, pzc + 0.15);
    k.box(pl, 0.06, 0.3, '#e8e4db', cx, ty - 0.019, S.pz0 + 0.15);
    k.box(pl, 0.02, 0.14, '#f2c33a', cx, ty + 0.012, S.pz0 + 0.55);
    W.addBox(cx, pzc, pl / 2, pd / 2, 0, 0.7).only = 'car';
    // tető oszlopokon
    const tz = pzc + 0.4, tx0 = 130, tx1 = 200, th = ty + 3.4;
    for (let x = tx0 + 5; x <= tx1 - 5; x += 10) { k.cyl(0.11, 0.13, th - ty, 7, '#2f5d3a', x, (th + ty) / 2, S.pz1 - 1.4); W.addCircle(x, S.pz1 - 1.4, 0.16, 99); }
    k.box(tx1 - tx0, 0.2, 5.6, '#4f6270', (tx0 + tx1) / 2, th + 0.1, tz, 0.04);
    k.box(tx1 - tx0, 0.32, 0.12, '#2f5d3a', (tx0 + tx1) / 2, th, tz - 2.8);
    k.box(tx1 - tx0, 0.32, 0.12, '#2f5d3a', (tx0 + tx1) / 2, th + 0.22, tz + 2.8);
    k.box(tx1 - tx0, 0.14, 0.3, '#2f5d3a', (tx0 + tx1) / 2, th - 0.12, S.pz1 - 1.4);
    // lámpák a tető alatt (éjjel világítanak)
    const lk = new Kit();
    for (let x = tx0 + 10; x < tx1; x += 10) lk.box(1.4, 0.06, 0.22, '#ffffff', x, th - 0.05, tz - 0.9);
    this.group.add(lk.mesh(this.lampMat));
    this.lampSpots = [];
    for (let x = tx0 + 10; x < tx1; x += 20) this.lampSpots.push({ x, z: tz - 0.9 });
    // padok a peronon, háttal a város felé
    const bench = (x) => {
      const z = S.pz1 - 2.6;
      k.box(1.7, 0.08, 0.45, '#9a6a3e', x, ty + 0.45, z); k.box(1.7, 0.42, 0.06, '#9a6a3e', x, ty + 0.78, z + 0.24);
      for (const s of [-0.75, 0.75]) k.box(0.08, 0.45, 0.45, '#33363b', x + s, ty + 0.22, z);
      W.addBox(x, z, 0.88, 0.3, 0, 1.2).only = 'foot';
    };
    for (const x of [140, 152, 178, 190]) bench(x);
    // állomásnév-táblák két oszlopon, a sín felé fordítva
    for (const x of [122, 208]) {
      const tz2 = S.pz0 + 2.2, top = ty + 2.6;
      for (const s of [-1.5, 1.5]) { k.cyl(0.06, 0.06, top - ty + 0.3, 6, '#2f5d3a', x + s, (top + ty + 0.3) / 2, tz2); W.addCircle(x + s, tz2, 0.1, 99); }
      this.sign('Kerékfalva', x, top, tz2, 0.62);
    }
    // óra a tető alatt, két oldalán számlap
    this.clock = [];
    { const y = th - 0.75, x = 165, z = tz - 0.2;
      k.box(0.08, 0.5, 0.08, '#2f5d3a', x, th - 0.3, z);
      for (const sd of [-1, 1]) {
        k.cyl(0.38, 0.38, 0.06, 18, '#2b2d33', x, y, z + sd * 0.05, Math.PI / 2); k.cyl(0.33, 0.33, 0.02, 18, '#f7f5ef', x, y, z + sd * 0.085, Math.PI / 2);
        const hg = new THREE.Group(); hg.position.set(x, y, z + sd * 0.1); hg.rotation.y = sd > 0 ? 0 : Math.PI; this.group.add(hg);
        const mk = (len, w, c) => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.015), new THREE.MeshBasicMaterial({ color: c })); m.position.y = len / 2 - 0.04; g.add(m); hg.add(g); return g; };
        this.clock.push({ h: mk(0.2, 0.035, '#1c1d20'), m: mk(0.29, 0.022, '#1c1d20') });
      }
    }
    // állomásépület: krémszínű falak, piros nyeregtető, ablakok, ajtók, név a peron és a város felé
    { const x0 = S.bx0, x1 = S.bx1, z0 = S.bz0, z1 = S.bz1, h = 3.6, bxc = (x0 + x1) / 2, bzc = (z0 + z1) / 2, bw = x1 - x0, bd = z1 - z0;
      k.box(bw + 0.2, 0.45, bd + 0.2, '#a99d8a', bxc, gy + 0.2, bzc);
      k.box(bw, h, bd, '#efe1c3', bxc, gy + h / 2, bzc);
      k.side([[z0 - 0.01, gy + h], [z1 + 0.01, gy + h], [bzc, gy + h + 1.9]], bw, '#efe1c3', x1);
      const rl = Math.hypot(bd / 2 + 0.7, 2.05), ra = Math.atan2(2.05, bd / 2 + 0.7);
      for (const sd of [-1, 1]) k.box(bw + 1.0, 0.18, rl, '#b5462f', bxc, gy + h + 0.95, bzc + sd * (bd / 4 + 0.35), sd * ra);
      k.box(bw + 1.0, 0.16, 0.3, '#8f3524', bxc, gy + h + 1.98, bzc);
      for (const sd of [-1, 1]) {
        const fz = sd > 0 ? z1 + 0.03 : z0 - 0.03;
        for (let x = x0 + 3; x < x1 - 2; x += 4) { if (Math.abs(x - bxc) < 2.5) continue; k.box(1.3, 1.5, 0.08, '#3d5363', x, gy + 1.95, fz); k.box(1.5, 0.12, 0.14, '#ffffff', x, gy + 1.15, fz); }
        k.box(1.6, 2.4, 0.08, '#6b4a2e', bxc, gy + 1.2, fz); k.box(1.9, 0.14, 0.16, '#ffffff', bxc, gy + 2.45, fz);
        this.sign('Kerékfalva', bxc, gy + 3.05, fz + sd * 0.03, 0.5, sd > 0 ? 0 : Math.PI, true);
      }
      W.addBox(bxc, bzc, bw / 2 + 0.1, bd / 2 + 0.1, 0, 99);
      // tér az épület előtt (a város felé)
      k.box(56, 0.06, 12.5, '#c7c2b8', bxc, gy + 0.03, (z1 + TOWN.z0) / 2 + 0.25);
    }
    const sm = k.mesh(this.VC); sm.castShadow = true; this.group.add(sm);
  }
  // kétoldalú felirat (vagy egyoldalú, ha a falon van)
  sign(text, x, y, z, h, ry = 0, oneSided = false) {
    const s = this.atlas.add(text, { bg: '#1d4fa0', fg: '#ffffff', border: '#ffffff' });
    const a = this.atlas.plane(s, h); a.position.set(x, y, z); a.rotation.y = ry; this.group.add(a);
    if (!oneSided) { const b = this.atlas.plane(s, h); b.position.set(x, y, z + 0.03); b.rotation.y = ry + Math.PI; this.group.add(b); const bk = new THREE.Mesh(new THREE.BoxGeometry(h * s.aspect + 0.12, h + 0.12, 0.02), new THREE.MeshLambertMaterial({ color: '#2b2d33' })); bk.position.set(x, y, z + 0.015); bk.rotation.y = ry; this.group.add(bk); }
  }

  // ---------- fénysorompó ----------
  buildCrossing() {
    const X = this.world.xing, W = this.world;
    const T = { x: X.tx, z: X.tz }, D = { x: X.rtx, z: X.rtz };
    // burkolat a sínek között és mellett, az út teljes szélességében (a sín irányába fektetve)
    { const k = new Kit(), cosA = Math.abs(T.x * D.x + T.z * D.z), sinA = Math.sqrt(Math.max(0.2, 1 - cosA * cosA)), len = (2 * RW + 0.6) / sinA;
      k.box(4.6, 0.1, len, '#3a3c40', 0, 0, 0);
      const m = k.mesh(this.VC); m.castShadow = false; m.position.set(X.x, X.y + 0.5, X.z); m.rotation.y = Math.atan2(T.x, T.z); this.group.add(m); }
    this.red = [0, 1].map(() => new THREE.MeshStandardMaterial({ color: '#5a1410', emissive: '#ff2a1a', emissiveIntensity: 0.05, flatShading: true }));
    this.white = new THREE.MeshStandardMaterial({ color: '#d8d8d0', emissive: '#ffffff', emissiveIntensity: 0.05, flatShading: true });
    this.arms = []; this.boxes = [];
    const railD = (px, pz) => Math.abs((px - X.x) * T.z - (pz - X.z) * T.x);
    for (const k of [-1, 1]) {
      const v = { x: -k * D.x, z: -k * D.z }, right = { x: -v.z, z: v.x }, left = { x: v.z, z: -v.x };
      const o = RW + 1.1, L = 2 * RW + 1.4;
      let a = 4; for (; a < 20; a += 0.25) { const bx = X.x + D.x * k * a, bz = X.z + D.z * k * a; if (railD(bx + right.x * o, bz + right.z * o) > 4.8 && railD(bx - right.x * o, bz - right.z * o) > 4.8) break; }
      const px = X.x + D.x * k * a + right.x * o, pz = X.z + D.z * k * a + right.z * o, py = W.heightAt(px, pz);
      // oszlop: Szent András-kereszt, villogók, az autó felé fordítva
      const post = new THREE.Group(); post.position.set(px, py, pz); post.rotation.y = Math.atan2(-v.x, -v.z); this.group.add(post);
      const pk = new Kit();
      pk.cyl(0.08, 0.09, 3.7, 8, '#f2f2ee', 0, 1.85, 0);
      for (let i = 0; i < 4; i++) pk.cyl(0.085, 0.095, 0.3, 8, '#d8231d', 0, 0.35 + i * 0.75, 0);
      for (const r of [Math.PI / 4, -Math.PI / 4]) { pk.box(1.3, 0.26, 0.03, '#d8231d', 0, 3.4, 0.09, 0, 0, r); pk.box(1.18, 0.15, 0.03, '#ffffff', 0, 3.4, 0.105, 0, 0, r); }
      pk.box(1.0, 0.5, 0.16, '#1c1d20', 0, 2.55, 0.1); pk.box(0.32, 0.3, 0.16, '#1c1d20', 0, 2.95, 0.1);
      for (const s of [-1, 1]) pk.box(0.3, 0.06, 0.18, '#1c1d20', s * 0.3, 2.8, 0.2);
      const pm = pk.mesh(this.VC); post.add(pm);
      const lens = (mat, x, y) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 12), mat); m.rotation.x = Math.PI / 2; m.position.set(x, y, 0.2); post.add(m); };
      lens(this.red[0], -0.3, 2.55); lens(this.red[1], 0.3, 2.55); lens(this.white, 0, 2.95);
      W.addCircle(px, pz, 0.14, 99);
      // sorompókar: a csukló az oszlop mellett, a kar az úton keresztben
      const hx = px + left.x * 0.45, hz = pz + left.z * 0.45;
      const hk = new Kit(); hk.box(0.36, 1.1, 0.36, '#cfd3d8', 0, 0.55, 0); hk.box(0.44, 0.3, 0.44, '#2b2d33', 0, 1.15, 0);
      const housing = hk.mesh(this.VC); housing.position.set(hx, W.heightAt(hx, hz), hz); this.group.add(housing);
      const yaw = Math.atan2(-left.z, left.x);
      const og = new THREE.Group(); og.position.set(hx, W.heightAt(hx, hz) + 1.05, hz); og.rotation.y = yaw; this.group.add(og);
      const ig = new THREE.Group(); og.add(ig);
      const ak = new Kit();
      for (let i = 0; i < Math.ceil(L); i++) { const l = Math.min(1, L - i); ak.box(l, 0.12, 0.1, i % 2 ? '#ffffff' : '#d8231d', 0.25 + i + l / 2, 0, 0); }
      ak.box(0.6, 0.32, 0.26, '#2b2d33', -0.4, 0, 0); ak.box(0.3, 0.16, 0.16, '#1c1d20', 0, 0, 0);
      const am = ak.mesh(this.VC); ig.add(am);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.12), this.red[0]); tip.position.set(L + 0.2, 0.08, 0); ig.add(tip);
      ig.rotation.z = UP;
      const bx = hx + left.x * (L / 2 + 0.25), bz = hz + left.z * (L / 2 + 0.25);
      const box = W.addBox(bx, bz, L / 2 + 0.3, 0.3, yaw, 1.5); box.off = true; box.nocam = true;
      this.arms.push({ ig, ang: UP }); this.boxes.push(box);
    }
    this.state = { want: false, t: 0, lit: false, trapped: false };
  }

  // a vonat helyzetéből: kell-e csukni a sorompót
  update(dt, time, train, player, night) {
    const X = this.world.xing, L = this.rail.len, st = this.state;
    const wrap = (d) => ((d % L) + L) % L;
    let want = false;
    if (train) {
      const sp = train.span(), lo = sp.lo, hi = lo + sp.len, v = train.vs();
      if (wrap(X.s - lo + 10) < sp.len + 20) want = true;           // a vonat a kereszteződésben
      else if (v > 0.3 && wrap(X.s - hi) < 30 + v * 11) want = true;  // a sín irányában közeledik
      else if (v < -0.3 && wrap(lo - X.s) < 30 - v * 11) want = true; // a másik irányból közeledik
    }
    if (want && !st.want) st.t = 0;
    st.want = want; st.t += dt;
    // csukás: előbb villog, 2 mp múlva ereszkedik a kar; nyitás: a kar felemelkedik, aztán fehér villogás
    const target = want && st.t > 2 ? 0 : UP;
    let allUp = true;
    for (const a of this.arms) {
      a.ang += clamp(target - a.ang, -dt * 0.42, dt * 0.55);
      a.ig.rotation.z = a.ang; if (a.ang < UP - 0.02) allUp = false;
    }
    const red = want || !allUp; st.lit = red;
    const ph = Math.floor(time * 2) % 2, k = night ? 4.0 : 2.6;
    this.red[0].emissiveIntensity = red && ph === 0 ? k : 0.05; this.red[1].emissiveIntensity = red && ph === 1 ? k : 0.05;
    this.white.emissiveIntensity = !red && (time % 2) < 1 ? k * 0.7 : 0.05;
    // ütközők: ha a kar lent van, megállítják az autót és a gyalogost; aki bent rekedt, ki tud menni
    const down = this.arms[0].ang < 0.35;
    if (down && player) {
      const inside = Math.hypot(player.x - X.x, player.z - X.z) < 9;
      if (!st.boxOn && inside) st.trapped = true;
      if (!inside) st.trapped = false;
    }
    st.boxOn = down && !st.trapped;
    for (const b of this.boxes) b.off = !st.boxOn;
    return { bell: red, x: X.x, z: X.z, closed: down };
  }
  updateClock(tod) {
    const h = (tod % 12) / 12 * Math.PI * 2, m = (tod % 1) * Math.PI * 2;
    for (const c of this.clock) { c.h.rotation.z = -h; c.m.rotation.z = -m; }
  }
  setNight(n) { this.lampMat.emissiveIntensity = 0.08 + n * 2.6; }
}
