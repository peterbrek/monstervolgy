import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, clamp } from './noise.js';
import { lam } from './deco.js';
import { mergeStatic } from './util.js';
import { TOWN, XL, ZL, RW, SW, CURB } from './world.js';

// Kerékfalva: utcák, járdák, zebrák, közlekedési lámpák, épületek, gyalogos-útvonalak.
const Y = TOWN.y, TOP = Y + CURB;
const FH = 3.1; // emeletmagasság
export const ZEBRA_D = RW + 2.5; // a zebra közepe a kereszteződés közepétől
export const LIGHT_CYCLE = 24;

const B = (g, w, h, d, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
const C = (g, rt, rb, h, seg, m, x, y, z) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };

export class Town {
  constructor(scene, world, atlas) {
    this.world = world; this.atlas = atlas;
    const g = this.group = new THREE.Group(); scene.add(g);
    this.treeSpots = []; this.foot = []; this.lampSpots = [];
    this.glassMat = new THREE.MeshLambertMaterial({ color: '#3d5363', emissive: '#ffcf7a', emissiveIntensity: 0, flatShading: true });
    this.glassDark = new THREE.MeshLambertMaterial({ color: '#33465a', emissive: '#9fc3e8', emissiveIntensity: 0, flatShading: true });
    this.lampMat = new THREE.MeshLambertMaterial({ color: '#fff3d0', emissive: '#ffd890', emissiveIntensity: 0.1 });
    this.lineMat = world.lineMat;
    this.rnd = mulberry32(4242);
    this.buildGround();
    this.buildMarkings();
    this.buildLights();
    this.buildLamps();
    this.buildBlocks();
    this.buildPedGraph();
    mergeStatic(g);
  }

  // ---------- burkolat ----------
  buildGround() {
    const g = this.group, side = lam('#bdb8ad'), curb = lam('#9c978d'), grass = lam('#79a94e'), plaza = lam('#d8c9a8'), apron = lam('#8f9196');
    this.sideMat = side; this.grassMat = grass;
    const asph = this.world.asphaltMat;
    // úttest-darabok a kereszteződések között és a kereszteződések
    const quads = [];
    const Q = (x0, z0, x1, z1) => { const p = new THREE.PlaneGeometry(x1 - x0, z1 - z0); p.rotateX(-Math.PI / 2); p.translate((x0 + x1) / 2, Y + 0.02, (z0 + z1) / 2); quads.push(p); };
    for (const xl of XL) {
      for (let j = 0; j < ZL.length; j++) Q(xl - RW, ZL[j] - RW, xl + RW, ZL[j] + RW);
      for (let j = 0; j < ZL.length - 1; j++) Q(xl - RW, ZL[j] + RW, xl + RW, ZL[j + 1] - RW);
      if (xl === 40 || xl === 160) Q(xl - RW, ZL[2] + RW, xl + RW, TOWN.z1 + 0.6);
    }
    for (const zl of ZL) for (let i = 0; i < XL.length - 1; i++) Q(XL[i] + RW, zl - RW, XL[i + 1] - RW, zl + RW);
    const rm = new THREE.Mesh(mergeGeometries(quads), asph); rm.receiveShadow = true; g.add(rm);
    // járdaszigetek: a háztömbök és a külső sáv
    const slab = (x0, z0, x1, z1, inner = null) => {
      B(g, x1 - x0, CURB, z1 - z0, curb, (x0 + x1) / 2, Y + CURB / 2 - 0.001, (z0 + z1) / 2).castShadow = false;
      const t = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), side); t.rotation.x = -Math.PI / 2; t.position.set((x0 + x1) / 2, TOP + 0.002, (z0 + z1) / 2); t.receiveShadow = true; g.add(t);
      if (inner) { const [a, b, c, d, m] = inner; const p = new THREE.Mesh(new THREE.PlaneGeometry(c - a, d - b), m); p.rotation.x = -Math.PI / 2; p.position.set((a + c) / 2, TOP + 0.006, (b + d) / 2); p.receiveShadow = true; g.add(p); }
    };
    this.blocks = [];
    for (let i = 0; i < XL.length - 1; i++) for (let j = 0; j < ZL.length - 1; j++) {
      const b = { i, j, x0: XL[i] + RW, x1: XL[i + 1] - RW, z0: ZL[j] + RW, z1: ZL[j + 1] - RW };
      b.ix0 = b.x0 + SW; b.ix1 = b.x1 - SW; b.iz0 = b.z0 + SW; b.iz1 = b.z1 - SW;
      this.blocks.push(b);
    }
    this.blockKind = { '0,0': 'flats', '1,0': 'hospital', '2,0': 'church', '3,0': 'school', '0,1': 'shops', '1,1': 'square', '2,1': 'police', '3,1': 'fire' };
    for (const b of this.blocks) {
      const k = this.blockKind[b.i + ',' + b.j];
      const m = k === 'square' ? plaza : k === 'police' || k === 'fire' || k === 'hospital' ? apron : grass;
      slab(b.x0, b.z0, b.x1, b.z1, [b.ix0, b.iz0, b.ix1, b.iz1, m]);
    }
    const T = TOWN;
    slab(T.x0, T.z0, T.x1, ZL[0] - RW, [T.x0, T.z0, T.x1, ZL[0] - RW - SW, grass]);
    slab(T.x0, ZL[0] - RW, XL[0] - RW, ZL[2] + RW, [T.x0, ZL[0] - RW - SW, XL[0] - RW - SW, ZL[2] + RW + SW, grass]);
    slab(XL[4] + RW, ZL[0] - RW, T.x1, ZL[2] + RW, [XL[4] + RW + SW, ZL[0] - RW - SW, T.x1, ZL[2] + RW + SW, grass]);
    for (const [a, b] of [[T.x0, 40 - RW], [40 + RW, 160 - RW], [160 + RW, T.x1]]) slab(a, ZL[2] + RW, b, T.z1, [a + (a === T.x0 ? 0 : SW), ZL[2] + RW + SW, b - (b === T.x1 ? 0 : SW), T.z1, grass]);
    // a város széle: alacsony szegély a terep felé
    for (const [x, z, w, d] of [[(T.x0 + T.x1) / 2, T.z0, T.x1 - T.x0, 0.3], [T.x0, (T.z0 + T.z1) / 2, 0.3, T.z1 - T.z0], [T.x1, (T.z0 + T.z1) / 2, 0.3, T.z1 - T.z0]]) B(g, w, 0.5, d, curb, x, Y - 0.1, z);
  }

  // ---------- útburkolati jelek, zebrák ----------
  arms(xl, zl) {
    const a = [];
    if (zl > ZL[0]) a.push([0, -1]);
    if (zl < ZL[2] || xl === 40 || xl === 160) a.push([0, 1]);
    if (xl > XL[0]) a.push([-1, 0]);
    if (xl < XL[4]) a.push([1, 0]);
    return a;
  }
  buildMarkings() {
    const geos = [], g = this.group;
    const R = (cx, cz, w, d) => { const p = new THREE.PlaneGeometry(w, d); p.rotateX(-Math.PI / 2); p.translate(cx, Y + 0.035, cz); geos.push(p); };
    this.inters = [];
    for (const xl of XL) for (const zl of ZL) {
      const arms = this.arms(xl, zl); this.inters.push({ x: xl, z: zl, arms });
      for (const [ax, az] of arms) {
        // zebra: 9 csík a menetiránnyal párhuzamosan
        for (let k = 0; k < 9; k++) {
          const o = -RW + 0.6 + k * 1.1;
          if (ax === 0) R(xl + o, zl + az * ZEBRA_D, 0.55, 3); else R(xl + ax * ZEBRA_D, zl + o, 3, 0.55);
        }
        // stopvonal a beérkező sávban (jobb kéz felől)
        const rx = az, rz = -ax;
        const sd = ZEBRA_D + 2.0;
        if (ax === 0) R(xl + rx * RW / 2, zl + az * sd, RW - 0.4, 0.35); else R(xl + ax * sd, zl + rz * RW / 2, 0.35, RW - 0.4);
      }
    }
    // felezővonal: 3 m vonal / 3 m szünet a kereszteződések között
    const dash = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L; for (let s = 1.5; s < L - 1.5; s += 6) { const cx = x0 + ux * (s + 1.5), cz = z0 + uz * (s + 1.5); if (Math.abs(ux) > 0.5) R(cx, cz, 3, 0.16); else R(cx, cz, 0.16, 3); } };
    for (const xl of XL) { for (let j = 0; j < ZL.length - 1; j++) dash(xl, ZL[j] + ZEBRA_D + 2.5, xl, ZL[j + 1] - ZEBRA_D - 2.5); if (xl === 40 || xl === 160) dash(xl, ZL[2] + ZEBRA_D + 2.5, xl, TOWN.z1); }
    for (const zl of ZL) for (let i = 0; i < XL.length - 1; i++) dash(XL[i] + ZEBRA_D + 2.5, zl, XL[i + 1] - ZEBRA_D - 2.5, zl);
    const m = new THREE.Mesh(mergeGeometries(geos), this.lineMat); m.receiveShadow = true; g.add(m);
  }

  // ---------- közlekedési lámpák ----------
  buildLights() {
    const g = this.group, pole = lam('#3a3d44'), head = lam('#25272c'), back = lam('#f2c33a');
    const mk = (c) => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.05 });
    this.sig = { x: { r: mk('#ff3b2e'), y: mk('#ffc21a'), g: mk('#39e06a') }, z: { r: mk('#ff3b2e'), y: mk('#ffc21a'), g: mk('#39e06a') } };
    this.pedSig = { x: { r: mk('#ff3b2e'), g: mk('#39e06a') }, z: { r: mk('#ff3b2e'), g: mk('#39e06a') } };
    const lens = new THREE.CylinderGeometry(0.13, 0.13, 0.06, 8); lens.rotateX(Math.PI / 2);
    for (const I of this.inters) {
      if (I.arms.length < 3) continue;
      for (const [ax, az] of I.arms) {
        const rx = az, rz = -ax; // a beérkező autó jobb oldala
        const px = I.x + ax * (RW + 1.4) + rx * (RW + 0.7), pz = I.z + az * (RW + 1.4) + rz * (RW + 0.7);
        const axis = ax === 0 ? 'z' : 'x', ry = Math.atan2(ax, az);
        C(g, 0.08, 0.1, 3.6, 6, pole, px, TOP + 1.8, pz);
        const hg = new THREE.Group(); hg.position.set(px, TOP + 3.1, pz); hg.rotation.y = ry; g.add(hg);
        B(hg, 0.42, 1.15, 0.3, head, 0, 0, 0); B(hg, 0.6, 1.35, 0.04, back, 0, 0, -0.17);
        ['r', 'y', 'g'].forEach((c, i) => { const l = new THREE.Mesh(lens, this.sig[axis][c]); l.position.set(0, 0.36 - i * 0.36, 0.16); hg.add(l); });
        // gyalogos-lámpa a zebra felé (a keresztező irány)
        const pg = new THREE.Group(); pg.position.set(px, TOP + 2.1, pz); pg.rotation.y = Math.atan2(-rx, -rz); g.add(pg);
        B(pg, 0.3, 0.6, 0.22, head, 0, 0, 0);
        const paxis = axis; // a gyalogos ezt az utat keresztezi: akkor mehet, ha ennek az autói pirosat kapnak
        const pr = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.04), this.pedSig[paxis].r); pr.position.set(0, 0.14, 0.12); pg.add(pr);
        const pgg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.04), this.pedSig[paxis].g); pgg.position.set(0, -0.14, 0.12); pg.add(pgg);
        this.world.addCircle(px, pz, 0.16, 99);
      }
    }
  }
  // fázis: 'g' | 'y' | 'r' az adott irányú autóknak
  phase(axis, t) {
    const p = ((t % LIGHT_CYCLE) + LIGHT_CYCLE) % LIGHT_CYCLE, h = LIGHT_CYCLE / 2;
    const q = axis === 'x' ? p : (p + h) % LIGHT_CYCLE;
    return q < h - 3 ? 'g' : q < h - 1 ? 'y' : 'r';
  }
  // gyalogos átkelhet-e azon az úton, amelyen az autók 'axis' irányban haladnak
  pedGo(axis, t) { const p = ((t % LIGHT_CYCLE) + LIGHT_CYCLE) % LIGHT_CYCLE, h = LIGHT_CYCLE / 2, q = axis === 'x' ? (p + h) % LIGHT_CYCLE : p; return q > 0.6 && q < h - 3.5; }
  update(t, night) {
    for (const axis of ['x', 'z']) {
      const ph = this.phase(axis, t);
      for (const c of ['r', 'y', 'g']) this.sig[axis][c].emissiveIntensity = ph === c ? 2.2 : 0.04;
      const go = this.pedGo(axis, t), blink = !go && ((t % LIGHT_CYCLE + LIGHT_CYCLE) % LIGHT_CYCLE) % 1 < 0.5;
      this.pedSig[axis].g.emissiveIntensity = go ? 2 : 0.04; this.pedSig[axis].r.emissiveIntensity = go ? 0.04 : 2;
      void blink;
    }
  }

  // ---------- utcai lámpák, padok ----------
  buildLamps() {
    const g = this.group, pole = lam('#454a52'), near = (x, z) => this.inters.some((I) => Math.abs(I.x - x) < ZEBRA_D + 3 && Math.abs(I.z - z) < ZEBRA_D + 3);
    const lamp = (x, z, nx, nz) => {
      C(g, 0.07, 0.1, 4.6, 6, pole, x, TOP + 2.3, z);
      const arm = B(g, 0.08, 0.08, 1.8, pole, x + nx * 0.85, TOP + 4.55, z + nz * 0.85); arm.rotation.y = Math.atan2(nx, nz);
      const hd = B(g, 0.5, 0.16, 0.32, lam('#2f3238'), x + nx * 1.75, TOP + 4.5, z + nz * 1.75); hd.rotation.y = Math.atan2(nx, nz);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.24), this.lampMat); b.position.set(x + nx * 1.75, TOP + 4.4, z + nz * 1.75); b.rotation.y = Math.atan2(nx, nz); g.add(b);
      this.world.addCircle(x, z, 0.16, 99); this.lampSpots.push({ x: x + nx, z: z + nz });
    };
    const along = (x0, z0, x1, z1, axisX) => {
      const L = Math.hypot(x1 - x0, z1 - z0);
      // ritkán, felváltva a két oldalon, a járda belső szélén (messzebb az úttesttől)
      let k = 0;
      for (let s = 20; s < L - 8; s += 42) {
        const t = s / L, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
        for (const sd of [k++ % 2 ? 1 : -1]) {
          const o = RW + SW - 0.6, px = axisX ? x : x + sd * o, pz = axisX ? z + sd * o : z;
          if (near(px, pz) || this.driveway(px, pz)) continue;
          lamp(px, pz, axisX ? 0 : -sd, axisX ? -sd : 0);
        }
      }
    };
    for (const xl of XL) along(xl, ZL[0], xl, (xl === 40 || xl === 160) ? TOWN.z1 : ZL[2], false);
    for (const zl of ZL) along(XL[0], zl, XL[4], zl, true);
  }
  // kocsibejárók (itt nincs lámpa)
  driveway(x, z) { return (Math.abs(z - (ZL[2] - RW - 1.5)) < 3 && (Math.abs(x - 192) < 8 || Math.abs(x - 250) < 9)) || (Math.abs(z - (ZL[1] - RW - 1.5)) < 3 && Math.abs(x - 130) < 8) || (Math.abs(z - (ZL[1] + RW + 1)) < 3 && Math.abs(x - 130) < 8); }

  // ---------- épületek ----------
  // o: {x0,z0,x1,z1, floors, wall, roof:'flat'|'gable', roofCol, front:[nx,nz], sign, signOpt, shop, awning, door}
  building(o) {
    const g = this.group, r = this.rnd, fl = o.floors || 2, H = fl * FH + 0.4, wall = lam(o.wall || '#e9dcc4'), trim = lam(o.trim || '#f7f3ea');
    const cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2, w = o.x1 - o.x0, d = o.z1 - o.z0;
    B(g, w, H, d, wall, cx, TOP + H / 2, cz);
    B(g, w + 0.2, 0.35, d + 0.2, lam(o.base || '#8c8478'), cx, TOP + 0.17, cz);
    for (let k = 1; k < fl; k++) B(g, w + 0.12, 0.14, d + 0.12, trim, cx, TOP + k * FH + 0.2, cz);
    const [fx, fz] = o.front || [0, 1];
    const faces = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    for (const [nx, nz] of faces) {
      const len = nx === 0 ? w : d, n = Math.max(1, Math.floor((len - 1.6) / 3.0)), sp = len / n;
      const isFront = nx === fx && nz === fz;
      for (let f = 0; f < fl; f++) for (let k = 0; k < n; k++) {
        const u = -len / 2 + sp * (k + 0.5);
        if (isFront && f === 0 && (Math.abs(u) < 1.6 || o.shop || o.garageDoors)) continue;
        const wx = nx === 0 ? cx + u : cx + nx * (w / 2 + 0.02), wz = nz === 0 ? cz + u : cz + nz * (d / 2 + 0.02), wy = TOP + f * FH + 1.75;
        const gw = o.slim ? 0.8 : 1.15;
        const gm = r() < 0.55 ? this.glassMat : this.glassDark;
        const win = new THREE.Mesh(new THREE.BoxGeometry(nx === 0 ? gw : 0.08, 1.3, nx === 0 ? 0.08 : gw), gm); win.position.set(wx, wy, wz); g.add(win);
        B(g, nx === 0 ? gw + 0.3 : 0.18, 0.1, nx === 0 ? 0.18 : gw + 0.3, trim, wx + nx * 0.04, wy - 0.72, wz + nz * 0.04);
        if (o.shutters) for (const s of [-1, 1]) B(g, nx === 0 ? 0.42 : 0.06, 1.35, nx === 0 ? 0.06 : 0.42, lam(o.shutters), wx + (nx === 0 ? s * (gw / 2 + 0.26) : nx * 0.04), wy, wz + (nz === 0 ? s * (gw / 2 + 0.26) : nz * 0.04));
      }
    }
    // bejárat
    const ex = cx + fx * (w / 2 + 0.03), ez = cz + fz * (d / 2 + 0.03), along = fx === 0;
    if (o.door !== false && !o.garageDoors) {
      const dw = o.doorW || 1.5;
      B(g, along ? dw : 0.1, 2.35, along ? 0.1 : dw, lam(o.doorCol || '#7a4a2e'), ex, TOP + 1.18, ez);
      B(g, along ? dw + 0.4 : 0.16, 0.16, along ? 0.16 : dw + 0.4, trim, ex, TOP + 2.45, ez);
    }
    if (o.shop) { // nagy kirakat
      const sw = (along ? w : d) - 3.2;
      for (const s of [-1, 1]) { const kw = sw / 2 - 0.4, off = s * (0.95 + kw / 2); const win = new THREE.Mesh(new THREE.BoxGeometry(along ? kw : 0.08, 1.9, along ? 0.08 : kw), this.glassMat); win.position.set(ex + (along ? off : 0), TOP + 1.45, ez + (along ? 0 : off)); g.add(win); }
    }
    if (o.awning) { // csíkos napellenző
      const aw = (along ? w : d) - 0.6, n = Math.round(aw / 0.75);
      for (let k = 0; k < n; k++) { const u = -aw / 2 + (k + 0.5) * aw / n; const a = B(g, along ? aw / n : 1.6, 0.08, along ? 1.6 : aw / n, lam(k % 2 ? '#ffffff' : o.awning), ex + (along ? u : fx * 0.75), TOP + 2.85, ez + (along ? fz * 0.75 : u)); a.rotation[along ? 'x' : 'z'] = (along ? fz : -fx) * 0.32; }
    }
    if (o.sign) {
      const slot = this.atlas.add(o.sign, o.signOpt || {}), pl = this.atlas.plane(slot, o.signH || 0.85);
      pl.position.set(ex + fx * 0.06, TOP + (o.signY || (o.shop ? 3.45 : 2.95)), ez + fz * 0.06); pl.rotation.y = Math.atan2(fx, fz); g.add(pl);
    }
    // tető
    const rc = o.roofCol || '#c0573e';
    if (o.roof === 'gable') {
      const alongX = w >= d, L = alongX ? w : d, Wd = alongX ? d : w, rise = Math.min(3.2, Wd * 0.42);
      const tri = new THREE.Shape(); tri.moveTo(-Wd / 2, 0); tri.lineTo(Wd / 2, 0); tri.lineTo(0, rise); tri.closePath();
      const tg = new THREE.ExtrudeGeometry(tri, { depth: L, bevelEnabled: false }); tg.translate(0, 0, -L / 2);
      const gm = new THREE.Mesh(tg, wall); if (alongX) gm.rotation.y = Math.PI / 2; gm.position.set(cx, TOP + H, cz); gm.castShadow = true; g.add(gm);
      const half = Wd / 2 + 0.45, len = Math.hypot(half, rise + 0.3), ang = Math.atan2(rise, Wd / 2);
      for (const s of [-1, 1]) {
        if (alongX) { const sl = B(g, L + 0.7, 0.18, len, lam(rc), cx, TOP + H + rise / 2 + 0.02, cz + s * Wd / 4); sl.rotation.x = s * ang; }
        else { const sl = B(g, len, 0.18, L + 0.7, lam(rc), cx + s * Wd / 4, TOP + H + rise / 2 + 0.02, cz); sl.rotation.z = -s * ang; }
      }
      if (o.chimney) B(g, 0.7, 2.0, 0.7, lam('#8a5a48'), cx + (alongX ? w * 0.25 : 0), TOP + H + rise * 0.7, cz + (alongX ? 0 : d * 0.25));
    } else {
      B(g, w + 0.3, 0.25, d + 0.3, lam(o.roofCol || '#8b8f94'), cx, TOP + H + 0.12, cz);
      for (const [a, b, ww, dd] of [[0, d / 2, w + 0.3, 0.25], [0, -d / 2, w + 0.3, 0.25], [w / 2, 0, 0.25, d + 0.3], [-w / 2, 0, 0.25, d + 0.3]]) B(g, ww, 0.5, dd, trim, cx + a, TOP + H + 0.45, cz + b);
      if (!o.noRoofBits) for (let k = 0; k < 2; k++) B(g, 1.4 + r(), 0.8, 1.2, lam('#9ea3a8'), cx + (r() - 0.5) * w * 0.5, TOP + H + 0.6, cz + (r() - 0.5) * d * 0.5);
    }
    this.world.addBox(cx, cz, w / 2 + 0.1, d / 2 + 0.1, 0, 99);
    this.foot.push({ x0: o.x0, z0: o.z0, x1: o.x1, z1: o.z1, col: o.mapCol || o.wall || '#e9dcc4' });
    return { cx, cz, w, d, H, ex, ez };
  }

  tree(x, z, s = 0.8, type = 'dec') { this.treeSpots.push({ x, z, s, type, y: TOP }); }
  bench(x, z, ry) {
    const g = this.group, wood = lam('#9a6a3e'), iron = lam('#33363b'), gr = new THREE.Group(); gr.position.set(x, TOP, z); gr.rotation.y = ry; g.add(gr);
    B(gr, 1.8, 0.08, 0.5, wood, 0, 0.45, 0); B(gr, 1.8, 0.45, 0.08, wood, 0, 0.75, -0.24);
    for (const s of [-1, 1]) B(gr, 0.08, 0.45, 0.5, iron, s * 0.78, 0.22, 0);
    this.world.addBox(x, z, ry ? 0.3 : 0.95, ry ? 0.95 : 0.3, 0, 0.6);
  }
  flowerBed(x, z, w, d) {
    const g = this.group; B(g, w, 0.35, d, lam('#8a8378'), x, TOP + 0.17, z); B(g, w - 0.3, 0.06, d - 0.3, lam('#6d4b33'), x, TOP + 0.36, z);
    const cols = ['#e8453c', '#f2c33a', '#f27aaa', '#ffffff', '#8a55d0'];
    for (let k = 0; k < Math.round(w * d * 1.4); k++) { const f = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), lam(cols[k % 5])); f.position.set(x + (this.rnd() - 0.5) * (w - 0.5), TOP + 0.48, z + (this.rnd() - 0.5) * (d - 0.5)); g.add(f); }
    this.world.addBox(x, z, w / 2, d / 2, 0, 0.4);
  }

  buildBlocks() {
    const g = this.group, at = this.atlas, b = (i, j) => this.blocks.find((q) => q.i === i && q.j === j);
    // --- Üzletsor (0,1): a déli utcára néz
    {
      const q = b(0, 1), shops = [['PÉKSÉG', '#f6d27a', '#c8742a', '🥐'], ['FAGYIZÓ', '#f7b9cf', '#e0507e', '🍦'], ['VIRÁGBOLT', '#bfe3b0', '#3f9a4a', '🌷'], ['ÚJSÁGOS', '#b9d4f2', '#2f6fb8', '📰']];
      const w = (q.ix1 - q.ix0) / 4;
      shops.forEach(([t, col, acc, ic], k) => this.building({ x0: q.ix0 + k * w + 0.3, x1: q.ix0 + (k + 1) * w - 0.3, z0: q.iz1 - 11, z1: q.iz1 - 1.5, floors: 2, wall: col, roof: k % 2 ? 'gable' : 'flat', roofCol: k % 2 ? '#c0573e' : '#9a8f84', front: [0, 1], shop: true, awning: acc, sign: t, signOpt: { bg: '#ffffff', fg: acc, icon: ic, border: acc }, signH: 0.8 }));
      this.building({ x0: q.ix0 + 1, x1: q.ix0 + 17, z0: q.iz0 + 1.5, z1: q.iz0 + 12, floors: 2, wall: '#f2e6c8', roof: 'gable', roofCol: '#b8503a', front: [0, -1], shutters: '#4e9b8f', chimney: true });
      this.building({ x0: q.ix1 - 17, x1: q.ix1 - 1, z0: q.iz0 + 1.5, z1: q.iz0 + 12, floors: 2, wall: '#e5d0e8', roof: 'gable', roofCol: '#7a4a8a', front: [0, -1], shutters: '#6a4c93', chimney: true });
      this.tree(q.ix0 + 22, q.iz0 + 8, 0.75); this.tree(q.ix0 + 22, q.iz0 + 18, 0.7, 'birch');
    }
    // --- Fő tér (1,1): városháza, szökőkút
    {
      const q = b(1, 1), cx = (q.x0 + q.x1) / 2;
      const th = this.building({ x0: cx - 15, x1: cx + 15, z0: q.iz0 + 1, z1: q.iz0 + 14, floors: 2, wall: '#f3e3b6', trim: '#fffaf0', roof: 'gable', roofCol: '#a5503a', front: [0, 1], sign: 'VÁROSHÁZA', signOpt: { bg: '#fff8e8', fg: '#7a3a2a', border: '#c9a24a', font: '900 40px Georgia, serif' }, signY: 3.3, doorW: 2.2, slim: true, shutters: '#8a5a3a' });
      // óratorony
      B(g, 4, 6, 4, lam('#f3e3b6'), cx, TOP + th.H + 3, th.cz); B(g, 4.6, 0.3, 4.6, lam('#fffaf0'), cx, TOP + th.H + 6.1, th.cz);
      const sp = new THREE.Mesh(new THREE.ConeGeometry(3.1, 4.2, 4), lam('#4f7a6a')); sp.position.set(cx, TOP + th.H + 8.3, th.cz); sp.rotation.y = Math.PI / 4; sp.castShadow = true; g.add(sp);
      for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const cf = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.12, 12), lam('#ffffff')); cf.rotation.x = Math.PI / 2; cf.rotation.y = Math.atan2(nx, nz); cf.position.set(cx + nx * 2.05, TOP + th.H + 3.6, th.cz + nz * 2.05); g.add(cf);
        const h1 = B(g, 0.1, 0.7, 0.05, lam('#2a2a2a'), cx + nx * 2.13, TOP + th.H + 3.85, th.cz + nz * 2.13); h1.rotation.y = Math.atan2(nx, nz);
        const h2 = B(g, 0.5, 0.1, 0.05, lam('#2a2a2a'), cx + nx * 2.13 + nz * 0.2, TOP + th.H + 3.6, th.cz + nz * 2.13 - nx * 0.2); h2.rotation.y = Math.atan2(nx, nz);
      }
      // szökőkút
      const fz = (q.iz0 + 14 + q.iz1) / 2 + 2, stone = lam('#c9c2b4');
      C(g, 5, 5.2, 0.7, 14, stone, cx, TOP + 0.35, fz);
      const wm = new THREE.MeshLambertMaterial({ color: '#7cc8e0', emissive: '#3a8aa8', emissiveIntensity: 0.25 }); this.fountainWater = wm;
      const wt = C(g, 4.5, 4.5, 0.1, 14, wm, cx, TOP + 0.62, fz); wt.castShadow = false;
      C(g, 0.6, 0.9, 1.8, 8, stone, cx, TOP + 1.3, fz); C(g, 1.6, 1.4, 0.3, 10, stone, cx, TOP + 2.2, fz);
      this.fountain = { x: cx, y: TOP + 2.4, z: fz };
      this.world.addCircle(cx, fz, 5.2, 0.9);
      for (const [dx, dz] of [[-12, -6], [12, -6], [-12, 10], [12, 10]]) this.tree(cx + dx, fz + dz, 0.7);
      for (const [dx, dz, ry] of [[-8, 9, 0], [8, 9, 0], [-9.5, 0, Math.PI / 2], [9.5, 0, Math.PI / 2]]) this.bench(cx + dx, fz + dz, ry);
      this.flowerBed(cx - 17, fz, 4, 10); this.flowerBed(cx + 17, fz, 4, 10);
    }
    // --- Rendőrség (2,1)
    {
      const q = b(2, 1), cx = 190;
      const o = this.building({ x0: cx - 17, x1: cx + 17, z0: q.iz0 + 1, z1: q.iz0 + 22, floors: 2, wall: '#dfe8f2', trim: '#ffffff', base: '#3a5f9a', roof: 'flat', roofCol: '#6f7d8c', front: [0, 1], sign: 'RENDŐRSÉG', signOpt: { bg: '#1f4f9a', fg: '#ffffff', border: '#ffffff' }, signH: 1.0, signY: 3.2, doorW: 2, mapCol: '#9cb6dc' });
      B(g, o.w + 0.1, 0.4, 0.12, lam('#2f5fb0'), cx, TOP + 0.62, o.ez + 0.02);
      // parkolóhely jelölése
      this.parking(192, -66, 0); this.parking(178, -66, 0);
    }
    // --- Tűzoltóság (3,1)
    {
      const q = b(3, 1), cx = 250;
      const o = this.building({ x0: cx - 16, x1: cx + 16, z0: q.iz0 + 1, z1: q.iz0 + 23, floors: 2, wall: '#b8473a', trim: '#f2ece2', base: '#5a3a32', roof: 'flat', roofCol: '#6b5a54', front: [0, 1], sign: 'TŰZOLTÓSÁG', signOpt: { bg: '#ffffff', fg: '#c0281e', border: '#c0281e' }, signH: 1.0, signY: 6.0, garageDoors: true, mapCol: '#d0574a' });
      for (const dx of [-8, 0, 8]) { B(g, 6, 4.4, 0.12, lam('#e8e2d6'), cx + dx, TOP + 2.2, o.ez + 0.02); for (let k = 0; k < 6; k++) B(g, 5.8, 0.06, 0.14, lam('#c9c0b2'), cx + dx, TOP + 0.5 + k * 0.7, o.ez + 0.04); }
      // tömlőszárító torony
      const tx = cx + 18.6, tz = o.cz - 6;
      B(g, 5, 15, 5, lam('#b8473a'), tx, TOP + 7.5, tz); B(g, 5.6, 0.4, 5.6, lam('#f2ece2'), tx, TOP + 15.2, tz);
      for (let f = 1; f < 5; f++) { const w = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, 0.08), this.glassDark); w.position.set(tx, TOP + f * 3.2, tz + 2.55); g.add(w); }
      this.world.addBox(tx, tz, 2.6, 2.6, 0, 99); this.foot.push({ x0: tx - 2.5, z0: tz - 2.5, x1: tx + 2.5, z1: tz + 2.5, col: '#d0574a' });
      this.parking(250, -67, 0, 4.2, 9.5);
    }
    // --- Kórház (1,0): a déli utcára néz, előtte a mentőbeálló
    {
      const q = b(1, 0), cx = 130;
      const o = this.building({ x0: cx - 19, x1: cx + 19, z0: q.iz0 + 1, z1: q.iz0 + 24, floors: 3, wall: '#f4f6f6', trim: '#d9e3e6', base: '#8aa0a8', roof: 'flat', roofCol: '#a3aab0', front: [0, 1], sign: 'KÓRHÁZ', signOpt: { bg: '#ffffff', fg: '#d0241c', border: '#d0241c', icon: '✚' }, signH: 1.1, signY: 4.35, doorW: 2.4, mapCol: '#f0f0f0' });
      // vörös kereszt a tetőn
      B(g, 6, 0.1, 1.6, lam('#e02a22'), cx, TOP + o.H + 0.3, o.cz); B(g, 1.6, 0.1, 6, lam('#e02a22'), cx, TOP + o.H + 0.3, o.cz);
      // előtető a bejárat fölött
      B(g, 8, 0.25, 4, lam('#d9e3e6'), cx, TOP + 3.0, o.ez + 2); for (const s of [-1, 1]) C(g, 0.12, 0.12, 2.9, 6, lam('#c8d0d4'), cx + s * 3.6, TOP + 1.45, o.ez + 3.7);
      this.world.addCircle(cx - 3.6, o.ez + 3.7, 0.15, 99); this.world.addCircle(cx + 3.6, o.ez + 3.7, 0.15, 99);
      this.parking(130, -126, 0, 3.4, 7);
    }
    // --- Panelházak és játszótér (0,0)
    {
      const q = b(0, 0);
      this.building({ x0: q.ix0 + 1, x1: q.ix1 - 1, z0: q.iz0 + 1, z1: q.iz0 + 12, floors: 4, wall: '#f0d9a8', trim: '#ffffff', roof: 'flat', front: [0, 1], mapCol: '#e8cf96' });
      this.building({ x0: q.ix0 + 1, x1: q.ix0 + 13, z0: q.iz0 + 15, z1: q.iz1 - 1, floors: 3, wall: '#b9d9d2', trim: '#ffffff', roof: 'flat', front: [1, 0], mapCol: '#a8cfc6' });
      this.playground(q.ix0 + 28, (q.iz0 + 15 + q.iz1) / 2);
    }
    // --- Templom és park (2,0)
    {
      const q = b(2, 0), cx = 190, z0 = q.iz0 + 2, z1c = z0 + 22;
      const o = this.building({ x0: cx - 7, x1: cx + 7, z0, z1: z0 + 22, floors: 2, wall: '#f4efe4', trim: '#e0d6c4', roof: 'gable', roofCol: '#7a5a48', front: [0, 1], slim: true, door: true, doorW: 2, mapCol: '#efe6d4' });
      B(g, 5, 13, 5, lam('#f4efe4'), cx, TOP + 6.5, z1c + 1.4 - 2); B(g, 5.4, 0.3, 5.4, lam('#e0d6c4'), cx, TOP + 13.1, z1c - 0.6);
      const sp = new THREE.Mesh(new THREE.ConeGeometry(2.6, 7, 4), lam('#5a7a8a')); sp.position.set(cx, TOP + 16.7, z1c - 0.6); sp.rotation.y = Math.PI / 4; sp.castShadow = true; g.add(sp);
      B(g, 0.15, 1.4, 0.15, lam('#e8c04a'), cx, TOP + 20.8, z1c - 0.6); B(g, 0.8, 0.15, 0.15, lam('#e8c04a'), cx, TOP + 20.9, z1c - 0.6);
      this.world.addBox(cx, z1c - 0.6, 2.6, 2.6, 0, 99);
      for (let k = 0; k < 4; k++) this.tree(q.ix0 + 5 + (k % 2) * 8, q.iz0 + 7 + Math.floor(k / 2) * 18, 0.65 + (k % 3) * 0.1, k % 3 ? 'dec' : 'con');
      for (let k = 0; k < 2; k++) this.tree(q.ix1 - 5, q.iz0 + 8 + k * 20, 0.7, k % 2 ? 'birch' : 'dec');
      this.bench(cx - 10, q.iz1 - 3, 0); this.bench(cx + 10, q.iz1 - 3, 0);
    }
    // --- Iskola és sportpálya (3,0)
    {
      const q = b(3, 0), cx = 250;
      this.building({ x0: cx - 19, x1: cx + 19, z0: q.iz0 + 1, z1: q.iz0 + 13, floors: 2, wall: '#f6dc7a', trim: '#ffffff', roof: 'gable', roofCol: '#b14a34', front: [0, 1], sign: 'ISKOLA', signOpt: { bg: '#ffffff', fg: '#2f6fb8', border: '#2f6fb8', icon: '🎒' }, signY: 3.25, doorW: 2.2, mapCol: '#f0d070' });
      this.pitch(cx, (q.iz0 + 14 + q.iz1) / 2 + 0.5, 34, 20);
    }
    // --- külső sáv: fák, házak a város szélén
    for (let x = 30; x < 296; x += 28) { if (Math.abs(x - 40) < 10 || Math.abs(x - 160) < 10) continue; this.tree(x, TOWN.z0 + 5, 0.7 + (x % 5) * 0.06, x % 3 ? 'dec' : 'con'); }
    for (let z = -150; z < -60; z += 32) { this.tree(TOWN.x0 + 5, z, 0.7, 'dec'); this.tree(TOWN.x1 - 5, z + 12, 0.7, 'con'); }
    const cols = ['#f2e6c8', '#f7d6c4', '#d8e8c8', '#e6dcf2', '#fbe7b0'];
    let ci = 0;
    for (const [a, c2] of [[50, 150], [170, 290]]) for (let x = a; x < c2 - 10; x += 22) {
      if (Math.abs(x - 40) < 12 || Math.abs(x - 160) < 12) continue;
      this.building({ x0: x, x1: x + 12, z0: ZL[2] + RW + SW + 3, z1: ZL[2] + RW + SW + 12, floors: 1, wall: cols[ci++ % 5], roof: 'gable', roofCol: ['#c0573e', '#8a4a3a', '#5a6a7a'][ci % 3], front: [0, -1], shutters: '#4e7a9b', chimney: ci % 2 === 0 });
      if (ci % 2) this.tree(x + 17, ZL[2] + RW + SW + 10, 0.65);
    }
    // helységnévtábla az országút felől
    { const slot = at.add('KERÉKFALVA', { bg: '#ffffff', fg: '#1d3a8a', border: '#1d3a8a', font: '900 46px system-ui' }), pl = at.plane(slot, 1.0); pl.position.set(29, TOP + 2.2, TOWN.z1 - 3); pl.rotation.y = 0; g.add(pl);
      const p2 = at.plane(slot, 1.0); p2.position.set(29, TOP + 2.2, TOWN.z1 - 3.04); p2.rotation.y = Math.PI; g.add(p2);
      for (const s of [-1, 1]) C(g, 0.05, 0.05, 2.4, 5, lam('#8a8f96'), 29 + s * 1.8, TOP + 1.2, TOWN.z1 - 3);
      this.world.addBox(29, TOWN.z1 - 3, 2, 0.1, 0, 3); }
  }
  parking(x, z, yaw, hw = 1.8, hd = 3.2) {
    const geos = []; const L = (cx, cz, w, d) => { const p = new THREE.PlaneGeometry(w, d); p.rotateX(-Math.PI / 2); p.translate(cx, TOP + 0.012, cz); geos.push(p); };
    L(x - hw, z, 0.15, hd * 2); L(x + hw, z, 0.15, hd * 2); L(x, z - hd, hw * 2 + 0.15, 0.15);
    const m = new THREE.Mesh(mergeGeometries(geos), this.lineMat); this.group.add(m);
  }
  playground(x, z) {
    const g = this.group, red = lam('#e8453c'), yel = lam('#f2c33a'), blu = lam('#2f8fd6'), sand = lam('#e9d6a0'), wood = lam('#a0714a');
    B(g, 7, 0.25, 6, sand, x - 4, TOP + 0.12, z); for (const [a, b2, w, d] of [[-4, 3, 7, 0.3], [-4, -3, 7, 0.3], [-7.5, 0, 0.3, 6], [-0.5, 0, 0.3, 6]]) B(g, w, 0.4, d, wood, x + a, TOP + 0.2, z + b2);
    this.world.addBox(x - 4, z, 3.6, 3.1, 0, 0.35);
    // csúszda
    B(g, 1.4, 2.2, 1.4, blu, x + 6, TOP + 1.1, z - 3); const sl = B(g, 0.9, 0.12, 4, yel, x + 6, TOP + 1.2, z - 0.2); sl.rotation.x = -0.55;
    this.world.addBox(x + 6, z - 3, 0.8, 0.8, 0, 2.2);
    // hinta
    for (const s of [-1, 1]) { const p = B(g, 0.15, 2.8, 0.15, red, x + 4 + s * 2.2, TOP + 1.4, z + 5); p.rotation.z = s * 0.12; this.world.addCircle(x + 4 + s * 2.2, z + 5, 0.15, 99); }
    B(g, 4.8, 0.15, 0.15, red, x + 4, TOP + 2.8, z + 5);
    for (const s of [-1, 1]) { B(g, 0.04, 1.7, 0.04, lam('#55585e'), x + 4 + s * 0.9, TOP + 1.95, z + 5); B(g, 0.6, 0.06, 0.3, yel, x + 4 + s * 0.9, TOP + 1.1, z + 5); }
    this.tree(x - 12, z - 6, 0.6); this.tree(x - 12, z + 7, 0.65); this.bench(x - 4, z + 7.5, 0);
  }
  pitch(x, z, w, d) {
    const g = this.group, geos = [];
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lam('#5fa041')); p.rotation.x = -Math.PI / 2; p.position.set(x, TOP + 0.01, z); p.receiveShadow = true; g.add(p);
    const L = (cx, cz, ww, dd) => { const q = new THREE.PlaneGeometry(ww, dd); q.rotateX(-Math.PI / 2); q.translate(cx, TOP + 0.02, cz); geos.push(q); };
    L(x, z - d / 2, w, 0.15); L(x, z + d / 2, w, 0.15); L(x - w / 2, z, 0.15, d); L(x + w / 2, z, 0.15, d); L(x, z, 0.15, d);
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; L(x + Math.cos(a) * 3, z + Math.sin(a) * 3, 0.3, 0.3); }
    g.add(new THREE.Mesh(mergeGeometries(geos), this.lineMat));
    const wh = lam('#ffffff');
    for (const s of [-1, 1]) {
      const gx = x + s * (w / 2 - 0.2);
      for (const t of [-1, 1]) C(g, 0.06, 0.06, 2, 5, wh, gx, TOP + 1, z + t * 3);
      const cb = B(g, 0.12, 0.12, 6, wh, gx, TOP + 2, z);
      void cb; this.world.addCircle(gx, z - 3, 0.1, 99); this.world.addCircle(gx, z + 3, 0.1, 99);
    }
  }

  // ---------- gyalogos-útvonalak ----------
  buildPedGraph() {
    const nodes = this.nodes = [], loops = [];
    const loopOf = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    const o = SW / 2;
    for (const q of this.blocks) loops.push(loopOf(q.x0 + o, q.z0 + o, q.x1 - o, q.z1 - o));
    loops.push(loopOf(XL[0] - RW - o, ZL[0] - RW - o, XL[4] + RW + o, ZL[2] + RW + o));
    // zebrák: két végpont a két szomszédos hurkon
    const cross = [];
    for (const I of this.inters) for (const [ax, az] of I.arms) {
      const cx = I.x + ax * ZEBRA_D, cz = I.z + az * ZEBRA_D, rx = az, rz = -ax, e = RW + o;
      cross.push({ a: [cx + rx * e, cz + rz * e], b: [cx - rx * e, cz - rz * e], axis: ax === 0 ? 'z' : 'x' });
    }
    // hurkok csomópontjai a zebra-végpontokkal kiegészítve
    const loopNodes = loops.map(() => []);
    const project = (p) => {
      let best = null;
      loops.forEach((L, li) => { for (let k = 0; k < 4; k++) { const A = L[k], Bq = L[(k + 1) % 4], ex = Bq[0] - A[0], ez = Bq[1] - A[1], L2 = ex * ex + ez * ez, t = clamp(((p[0] - A[0]) * ex + (p[1] - A[1]) * ez) / L2, 0, 1), px = A[0] + ex * t, pz = A[1] + ez * t, d = Math.hypot(p[0] - px, p[1] - pz); if (!best || d < best.d) best = { d, li, k, t, x: px, z: pz }; } });
      return best;
    };
    const mk = (x, z) => { const n = { id: nodes.length, x, z, nb: [] }; nodes.push(n); return n; };
    for (const c of cross) {
      const pa = project(c.a), pb = project(c.b); if (!pa || !pb || pa.d > 2.5 || pb.d > 2.5 || pa.li === pb.li) continue;
      const na = mk(pa.x, pa.z), nb = mk(pb.x, pb.z);
      loopNodes[pa.li].push({ n: na, k: pa.k, t: pa.t }); loopNodes[pb.li].push({ n: nb, k: pb.k, t: pb.t });
      na.nb.push({ to: nb.id, cross: c.axis }); nb.nb.push({ to: na.id, cross: c.axis });
    }
    loops.forEach((L, li) => {
      const list = loopNodes[li];
      for (let k = 0; k < 4; k++) list.push({ n: mk(L[k][0], L[k][1]), k, t: 0 });
      list.sort((a, b) => a.k - b.k || a.t - b.t);
      for (let i = 0; i < list.length; i++) { const a = list[i].n, b = list[(i + 1) % list.length].n; a.nb.push({ to: b.id, cross: null }); b.nb.push({ to: a.id, cross: null }); }
    });
  }

  drawMap(ctx, toS, k) {
    ctx.fillStyle = '#c9c3b6';
    for (const q of this.blocks) { const [x, y] = toS(q.x0, q.z0); ctx.fillRect(x, y, (q.x1 - q.x0) * k, (q.z1 - q.z0) * k); }
    for (const f of this.foot) { const [x, y] = toS(f.x0, f.z0); ctx.fillStyle = f.col; ctx.fillRect(x, y, (f.x1 - f.x0) * k, (f.z1 - f.z0) * k); ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1; ctx.strokeRect(x, y, (f.x1 - f.x0) * k, (f.z1 - f.z0) * k); }
  }
}

// ---------- otthon: garázs, kocsibeálló, postaláda ----------
export function buildHome(scene, world, atlas, GARAGE) {
  const g = new THREE.Group(); scene.add(g);
  const { x, z, w, d } = GARAGE, H = 4.6, wall = lam('#d9cbb0'), wood = lam('#7a5236'), roofC = lam('#5f6b78');
  const back = z - d / 2, front = z + d / 2;
  // falak (elöl nagy kapu)
  B(g, w, H, 0.25, wall, x, H / 2, back); B(g, 0.25, H, d, wall, x - w / 2, H / 2, z); B(g, 0.25, H, d, wall, x + w / 2, H / 2, z);
  for (const s of [-1, 1]) B(g, 1.3, H, 0.25, wall, x + s * (w / 2 - 0.65), H / 2, front);
  B(g, w, H - 3.9, 0.25, wall, x, 3.9 + (H - 3.9) / 2, front);
  // nyitott kapu: felhúzott szárny
  B(g, w - 2.6, 0.12, 2.4, lam('#e0d8c8'), x, 3.8, front - 1.3);
  B(g, w + 0.8, 0.25, d + 1.2, roofC, x, H + 0.12, z); B(g, w + 0.9, 0.35, 0.3, wood, x, H - 0.05, front + 0.6);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, d - 0.3), lam('#8d8a84')); fl.rotation.x = -Math.PI / 2; fl.position.set(x, 0.03, z); g.add(fl);
  // munkapad, gumik
  B(g, 2.6, 0.9, 0.7, wood, x - w / 2 + 1.6, 0.45, back + 0.6); for (let k = 0; k < 3; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.22, 6, 10), lam('#2a2a2e')); t.rotation.x = Math.PI / 2; t.position.set(x + w / 2 - 1.1, 0.25 + k * 0.42, back + 1.0); g.add(t); }
  // felirat
  const slot = atlas.add('MONSTER GARÁZS', { bg: '#2a2d33', fg: '#ffd23a', border: '#ffd23a', font: '900 42px system-ui' }), pl = atlas.plane(slot, 0.8);
  pl.position.set(x, 4.25, front + 0.14); g.add(pl);
  // ütközők: hátfal, oldalfalak, kapu két oldala
  world.addBox(x, back, w / 2, 0.2, 0, 99); world.addBox(x - w / 2, z, 0.2, d / 2, 0, 99); world.addBox(x + w / 2, z, 0.2, d / 2, 0, 99);
  for (const s of [-1, 1]) world.addBox(x + s * (w / 2 - 0.65), front, 0.65, 0.2, 0, 99);
  world.addBox(x - w / 2 + 1.6, back + 0.6, 1.3, 0.35, 0, 0.9);
  // kocsibeálló kavicsos sáv és postaláda
  const mb = new THREE.Group(); mb.position.set(x + 4.6, 0, front + 13); g.add(mb);
  B(mb, 0.1, 1.1, 0.1, wood, 0, 0.55, 0); B(mb, 0.45, 0.35, 0.6, lam('#d0402e'), 0, 1.25, 0);
  world.addCircle(x + 4.6, front + 13, 0.2, 1.3);
  mergeStatic(g);
  return g;
}
