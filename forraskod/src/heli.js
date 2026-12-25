// Helikopter és helikopter-leszálló
// A helikopter a többi járműhöz hasonló felületet ad a játéknak (kind, D, x/y/z, yaw, speed, vf, air, events, seat, box ...),
// de nem gurul: a ▲ Fel / ▼ Le gombbal emelkedik és süllyed, a Gáz előre, a Hátra fékez/hátrál, a nyilak fordítják.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Kit } from './cars.js';
import { WATER, EDGE, HELIPAD } from './world.js';
import { clamp, damp, smoothstep, wrapAngle } from './noise.js';
import { keep } from './util.js';

export const HELI = { CEIL: 40, CLIMB: 5.5, SINK: 4.5, VBACK: 7, YAW: 1.25 };
const ORANGE = '#f2741c', WHITE = '#f1f3f4', DARK = '#2b2f34', GREY = '#8d939a';
const GLASS = new THREE.Color('#1a2731'), GLASS_N = new THREE.Color('#0b1116');

// ---------- törzs: nyolcszögletű keresztmetszetek (letört sarkokkal), az ablakvonalnál osztva ----------
// [z, félszélesség, alja, ablakvonal, teteje, letörés]
const SECS = [
  [-2.70, 0.40, 1.42, 1.78, 2.18, 0.14],
  [-2.30, 0.62, 1.12, 1.62, 2.26, 0.24],
  [-1.75, 0.88, 0.70, 1.40, 2.24, 0.34],
  [-1.25, 0.98, 0.58, 1.40, 2.36, 0.40],
  [-0.32, 1.00, 0.56, 1.40, 2.38, 0.42],
  [-0.18, 1.00, 0.56, 1.40, 2.38, 0.42],
  [0.70, 1.00, 0.56, 1.40, 2.38, 0.42],
  [1.55, 0.94, 0.60, 1.30, 2.22, 0.44],
  [2.20, 0.76, 0.70, 1.20, 1.92, 0.40],
  [2.62, 0.46, 0.86, 1.12, 1.52, 0.24],
  [2.80, 0.18, 1.02, 1.12, 1.24, 0.08],
];
const ring = ([, hw, yb, yw, yt, c]) => [[hw - c, yb], [hw, yb + c], [hw, yw], [hw, yt - c], [hw - c, yt], [-hw + c, yt], [-hw, yt - c], [-hw, yw], [-hw, yb + c], [-hw + c, yb]];
// melyik felület üveg, melyik narancs (felül) és melyik fehér (alul)
function faceKind(j, zc) {
  const upper = j >= 2 && j <= 6;
  if (zc > 0.62 && upper) return 'glass';                                   // szélvédő és a tető eleje
  if ((j === 2 || j === 6) && zc > -1.3 && zc < 0.62 && Math.abs(zc + 0.25) > 0.1) return 'glass'; // oldalablakok (ajtók), köztük oszlop
  return upper ? 'top' : 'low';
}
function buildFuselage() {
  const P = { glass: [], top: [], low: [] };
  const tri = (list, a, b, c, out) => {
    // kifelé néző oldal
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (a[0] + b[0] + c[0]) / 3 - out[0], my = (a[1] + b[1] + c[1]) / 3 - out[1], mz = (a[2] + b[2] + c[2]) / 3 - out[2];
    if (nx * mx + ny * my + nz * mz < 0) list.push(...a, ...c, ...b); else list.push(...a, ...b, ...c);
  };
  const R = SECS.map(ring);
  for (let s = 0; s < SECS.length - 1; s++) {
    const za = SECS[s][0], zb = SECS[s + 1][0], zc = (za + zb) / 2, ra = R[s], rb = R[s + 1];
    const cy = (SECS[s][2] + SECS[s][4] + SECS[s + 1][2] + SECS[s + 1][4]) / 4;
    for (let j = 0; j < 10; j++) {
      const k = (j + 1) % 10, L = P[faceKind(j, zc)];
      const a = [ra[j][0], ra[j][1], za], b = [ra[k][0], ra[k][1], za], c = [rb[k][0], rb[k][1], zb], d = [rb[j][0], rb[j][1], zb];
      tri(L, a, b, c, [0, cy, zc]); tri(L, a, c, d, [0, cy, zc]);
    }
  }
  // végek lezárása
  for (const [s, dir] of [[0, -1], [SECS.length - 1, 1]]) {
    const z = SECS[s][0], r = R[s], cy = (SECS[s][2] + SECS[s][4]) / 2, cen = [0, cy, z];
    for (let j = 0; j < 10; j++) { const k = (j + 1) % 10; tri(P.top, cen, [r[j][0], r[j][1], z], [r[k][0], r[k][1], z], [0, cy, z - dir]); }
  }
  const geo = (arr, col) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); g.computeVertexNormals();
    if (col) { const c = new THREE.Color(col), n = arr.length / 3, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
    return g;
  };
  return { body: [geo(P.top, ORANGE), geo(P.low, WHITE)], glass: geo(P.glass) };
}

export class Heli {
  constructor(scene, world, sp) {
    this.world = world; this.kind = 'heli';
    this.D = { name: 'Helikopter', camDist: 13, camH: 2.6, camPitch: 0.3, wr: 0, L0: 0, vmax: 30, len: 6, wid: 2.4, top: 3.5, step: 0, seat: [-0.42, 0.98, 0.85], siren: null };
    this.VC = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5, metalness: 0.1 });
    this.glass = new THREE.MeshBasicMaterial({ color: GLASS.clone(), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    this.head = new THREE.MeshStandardMaterial({ color: '#fff8e2', emissive: '#ffefbf', emissiveIntensity: 0.05, flatShading: true });
    this.navR = new THREE.MeshStandardMaterial({ color: '#e0453a', emissive: '#ff2a1a', emissiveIntensity: 0.2 });
    this.navG = new THREE.MeshStandardMaterial({ color: '#3ac25a', emissive: '#22ff55', emissiveIntensity: 0.2 });
    this.navW = new THREE.MeshStandardMaterial({ color: '#f4f4f4', emissive: '#ffffff', emissiveIntensity: 0.2 });
    this.beacon = new THREE.MeshStandardMaterial({ color: '#d8352a', emissive: '#ff2010', emissiveIntensity: 0.1 });
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ'; scene.add(this.root);
    this.build();
    this.seat = new THREE.Group(); this.seat.position.set(...this.D.seat); this.root.add(this.seat);
    this.box = world.addBox(0, 0, 1.2, 2.8, 0, 3.4); this.box.veh = true; this.box.car = this;
    // elmosódott árnyék a talajon: repülés közben ebből látszik, milyen magasan van
    this.shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), this.shadowMat); this.shadow.renderOrder = 2; scene.add(this.shadow);
    this.corners = []; this.events = []; this.siren = false;
    this.rpm = 0; this.rot = 0; this.trot = 0; this.driven = false; this.ice = false; this.alt = 0;
    this.reset(sp.x, sp.z, sp.yaw);
  }

  build() {
    const k = new Kit(), F = buildFuselage(), R = this.root;
    const body = new THREE.Mesh(mergeGeometries([...F.body]), this.VC); body.castShadow = true; body.receiveShadow = true; R.add(body);
    const gl = new THREE.Mesh(F.glass, this.glass); R.add(gl);
    // hajtómű-burkolat a tetőn, kipufogók
    k.box(1.25, 0.5, 2.35, ORANGE, 0, 2.6, -0.72); k.box(1.0, 0.2, 2.0, ORANGE, 0, 2.92, -0.82);
    k.box(1.27, 0.08, 1.2, WHITE, 0, 2.42, -0.4);
    for (const s of [-1, 1]) k.cyl(0.13, 0.15, 0.5, 8, DARK, s * 0.42, 2.66, -2.02, -(Math.PI / 2 - 0.25));
    // rotortengely, agy
    k.cyl(0.1, 0.13, 0.48, 8, DARK, 0, 3.24, -0.35); k.cyl(0.28, 0.28, 0.16, 10, GREY, 0, 3.42, -0.35);
    // farok: kúpos gerenda, függőleges és vízszintes vezérsík
    k.cyl(0.19, 0.4, 4.5, 8, ORANGE, 0, 1.8, -4.85, -Math.PI / 2);
    k.box(0.1, 1.5, 0.95, ORANGE, 0, 2.55, -6.75, -0.45); k.box(0.11, 0.35, 0.7, WHITE, 0, 3.12, -7.0, -0.45);
    k.box(0.08, 0.6, 0.5, ORANGE, 0, 1.32, -6.72, 0.45);
    k.box(1.9, 0.07, 0.5, ORANGE, 0, 1.86, -5.6); for (const s of [-1, 1]) k.box(0.06, 0.45, 0.48, WHITE, s * 0.96, 1.9, -5.6);
    k.box(0.06, 0.06, 4.0, WHITE, 0.3, 1.84, -4.6); k.box(0.06, 0.06, 4.0, WHITE, -0.3, 1.84, -4.6);
    // csúszótalpak
    for (const s of [-1, 1]) {
      k.cyl(0.055, 0.055, 3.4, 6, DARK, s * 1.08, 0.06, 0.05, Math.PI / 2);
      k.cyl(0.055, 0.055, 0.42, 6, DARK, s * 1.08, 0.17, 1.86, Math.PI / 2 - 0.75);
      for (const z of [-0.95, 1.05]) { const dx = 0.5, dy = 0.54; k.cyl(0.05, 0.05, Math.hypot(dx, dy), 6, DARK, s * (1.08 - dx / 2), 0.06 + dy / 2, z, 0, 0, s * Math.atan2(dx, dy)); }
    }
    for (const z of [-0.95, 1.05]) k.cyl(0.05, 0.05, 1.2, 6, DARK, 0, 0.6, z, 0, 0, Math.PI / 2);
    // ajtókeret, kapaszkodó
    for (const s of [-1, 1]) k.box(0.04, 0.05, 0.4, GREY, s * 1.02, 1.25, 0.2);
    const m = k.mesh(this.VC); R.add(m);
    // lámpák: piros bal, zöld jobb (a vízszintes vezérsík végén), fehér hátul, villogó a tetőn és alul, leszállófény az orr alatt
    const lamp = (mat, x, y, z, s = 0.11) => { const l = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), mat); l.position.set(x, y, z); R.add(l); };
    lamp(this.navR, 1.0, 1.9, -5.6); lamp(this.navG, -1.0, 1.9, -5.6); lamp(this.navW, 0, 1.85, -7.12);
    lamp(this.beacon, 0, 3.08, -1.55, 0.16); lamp(this.beacon, 0, 0.5, -0.4, 0.16);
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 10), this.head); hl.position.set(0, 0.84, 2.25); hl.rotation.x = 0.5; R.add(hl);
    // főrotor: négy lapát, gyors forgásnál áttetsző korong
    this.discMat = new THREE.MeshBasicMaterial({ color: '#2f3338', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    this.rotor = new THREE.Group(); this.rotor.position.set(0, 3.5, -0.35); R.add(this.rotor);
    const bk = new Kit();
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; bk.box(0.32, 0.05, 5.0, '#2a2d32', Math.sin(a) * 2.8, 0, Math.cos(a) * 2.8, 0, a, 0); bk.box(0.33, 0.06, 0.35, '#e8c23a', Math.sin(a) * 5.15, 0, Math.cos(a) * 5.15, 0, a, 0); }
    const blades = new THREE.Mesh(bk.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: 1 })); blades.castShadow = true;
    this.bladeMat = blades.material; this.rotor.add(blades);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(5.3, 36).rotateX(-Math.PI / 2), this.discMat); disc.renderOrder = 3; this.rotor.add(disc);
    // farokrotor
    this.trotor = new THREE.Group(); this.trotor.position.set(-0.16, 2.72, -6.98); R.add(this.trotor);
    const tk = new Kit(); tk.box(0.04, 1.5, 0.14, '#2a2d32', 0, 0, 0); tk.box(0.04, 0.14, 1.5, '#2a2d32', 0, 0, 0);
    const tb = new THREE.Mesh(tk.geo(), this.bladeMat); this.trotor.add(tb);
    const tdisc = new THREE.Mesh(new THREE.CircleGeometry(0.78, 20).rotateY(Math.PI / 2), this.discMat); this.trotor.add(tdisc);
  }

  // talaj, amire le lehet szállni: terep, a leszálló, lapos tető; víz fölött nem (csak ha be van fagyva)
  support(x, z, y = this.y) {
    const W = this.world; let h = W.groundAt(x, z), water = false;
    if (!this.ice && WATER - W.heightAt(x, z) > 0.05 && h < WATER + 0.9) { h = WATER + 0.9; water = true; }
    for (const b of W.boxes) {
      if (b.roofY == null || b.roofY <= h) continue;
      const dx = x - b.x, dz = z - b.z; if (Math.abs(dx) > b.br || Math.abs(dz) > b.br) continue;
      const la = dx * b.c - dz * b.s, lf = dx * b.s + dz * b.c;
      if (Math.abs(la) < b.hw - 0.3 && Math.abs(lf) < b.hd - 0.3 && y >= b.roofY - 0.4) { h = b.roofY; water = false; }
    }
    return { h, water };
  }
  // ütközés épületekkel, fákkal, oszlopokkal – csak ha a helikopter alacsonyabban van a tetejüknél
  collide(p, y) {
    const W = this.world, r = 1.7; let hit = false;
    for (const b of W.boxes) {
      if (b.off || b === this.box || b.only === 'foot') continue;
      const dx = p.x - b.x, dz = p.z - b.z; if (Math.abs(dx) > b.br + r || Math.abs(dz) > b.br + r) continue;
      const top = b.car ? b.car.y + (b.car.D.top || 3) : (b._top ?? (b._top = b.top ?? W.groundAt(b.x, b.z) + (b.h >= 50 ? 9 : b.h)));
      if (y >= top - 0.05) continue;
      const la = dx * b.c - dz * b.s, lf = dx * b.s + dz * b.c;
      if (b.roofY != null && y >= b.roofY - 0.4 && Math.abs(la) < b.hw && Math.abs(lf) < b.hd) continue; // a lapos tetőn áll
      const ca = clamp(la, -b.hw, b.hw), cf = clamp(lf, -b.hd, b.hd), ea = la - ca, ef = lf - cf, d = Math.hypot(ea, ef);
      if (d >= r) continue;
      let na, nf;
      if (d < 1e-4) { const pa = b.hw - Math.abs(la), pf = b.hd - Math.abs(lf); if (pa < pf) { na = (Math.sign(la) || 1) * (b.hw + r); nf = lf; } else { na = la; nf = (Math.sign(lf) || 1) * (b.hd + r); } }
      else { const q = r / d; na = ca + ea * q; nf = cf + ef * q; }
      p.x = b.x + na * b.c + nf * b.s; p.z = b.z - na * b.s + nf * b.c; hit = true;
    }
    const i = Math.floor(p.x / 8), j = Math.floor(p.z / 8);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = W.circles.get((i + di) * 4096 + (j + dj)); if (!a) continue;
      for (const c of a) {
        if (c.soft) continue;
        const top = c._top ?? (c._top = W.groundAt(c.x, c.z) + (c.tree ? 9.5 : c.h >= 50 ? 6 : c.h));
        if (y >= top) continue;
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), mm = r + c.r;
        if (d < mm && d > 1e-4) { p.x = c.x + dx / d * mm; p.z = c.z + dz / d * mm; hit = true; }
      }
    }
    return hit;
  }

  reset(x, z, yaw) {
    if (this.support(x, z, 999).water) { x = HELIPAD.x; z = HELIPAD.z; } // víz fölé mentve: inkább a leszállóra
    this.x = x; this.z = z; this.yaw = yaw;
    this.y = this.support(x, z, 999).h;
    this.vx = this.vz = this.vy = this.vf = this.vl = this.yawRate = this.acc = 0;
    this.speed = 0; this.thr = 0; this.air = 0; this.fly = false; this.pitch = 0; this.roll = 0; this.alt = 0;
    this.groundTilt(1);
    this.pose(0);
  }
  state() { return { x: +this.x.toFixed(2), z: +this.z.toFixed(2), yaw: +this.yaw.toFixed(3) }; }
  fwd() { return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; }
  // az ajtó a jobb oldalon, a pilótaülés mellett
  doorXZ() { const f = this.fwd(), o = this.D.wid / 2 + 0.9; return { x: this.x - Math.cos(this.yaw) * o + f.x * 0.8, z: this.z + Math.sin(this.yaw) * o + f.z * 0.8 }; }
  localXZ(px, pz) { const dx = px - this.x, dz = pz - this.z; return { l: dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw), f: dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw) }; }
  clearance() { return 0; }
  // leszállva a talaj dőléséhez igazodik
  groundTilt(t) {
    const f = this.fwd(), lx = Math.cos(this.yaw), lz = -Math.sin(this.yaw), y = this.y + 0.5;
    const gf = this.support(this.x + f.x * 1.6, this.z + f.z * 1.6, y).h, gb = this.support(this.x - f.x * 1.6, this.z - f.z * 1.6, y).h;
    const gl = this.support(this.x + lx * 1.08, this.z + lz * 1.08, y).h, gr = this.support(this.x - lx * 1.08, this.z - lz * 1.08, y).h;
    this.pitch += (clamp(Math.atan2(gf - gb, 3.2), -0.3, 0.3) - this.pitch) * t;
    this.roll += (clamp(Math.atan2(gl - gr, 2.16), -0.3, 0.3) - this.roll) * t;
  }

  update(dt, ctrl) {
    this.events.length = 0;
    const n = Math.max(1, Math.ceil(dt / (1 / 60))), h = dt / n;
    for (let i = 0; i < n; i++) this.step(h, ctrl || {});
    this.pose(dt);
  }
  step(h, ctrl) {
    const D = this.D, drv = this.driven;
    this.rpm = drv ? Math.min(1, this.rpm + h * 0.42) : Math.max(0, this.rpm - h * 0.16);
    const thr = drv ? clamp(ctrl.thr || 0, -1, 1) : 0, steer = drv ? clamp(ctrl.steer || 0, -1, 1) : 0, lift = drv ? clamp(ctrl.lift || 0, -1, 1) : 0;
    this.thr = thr; this.lift = lift;
    const ready = this.rpm > 0.92;
    const g0 = this.support(this.x, this.z).h, agl = this.y - g0;
    // függőleges mozgás: Fel = emelkedik, Le = süllyed (a talaj közelében lassan), semmi = lebeg
    let vyT = 0;
    if (this.air) {
      if (lift > 0) vyT = HELI.CLIMB * lift;
      else if (lift < 0) vyT = -Math.min(HELI.SINK, 0.7 + agl * 0.55) * -lift;
      if (!drv || !ready) vyT = -Math.min(3, 0.6 + agl * 0.4); // vezető nélkül lassan leereszkedik
      if (agl > HELI.CEIL) vyT = Math.min(vyT, -(agl - HELI.CEIL) * 0.6 - 0.2);
      else if (lift > 0 && agl > HELI.CEIL - 0.8) { vyT = Math.min(vyT, (HELI.CEIL - agl) * 2); this.events.push({ type: 'ceiling' }); }
    } else if (lift > 0) {
      if (ready) { this.air = 1; vyT = HELI.CLIMB * lift; this.events.push({ type: 'takeoff' }); }
      else this.events.push({ type: 'spinup' });
    } else if (drv && Math.abs(thr) > 0.5 && ready) this.events.push({ type: 'grounded' });
    this.vy = damp(this.vy, vyT, 2.6, h);
    // vízszintes mozgás csak a levegőben: Gáz = előre, Hátra = fék, megállva hátrafelé; a nyilak fordítanak
    if (this.air && agl > 0.25) {
      const vfT = thr > 0 ? thr * D.vmax : thr * HELI.VBACK;
      const acc = clamp((vfT - this.vf) * 0.9, thr < 0 && this.vf > 0 ? -9 : -5, 5);
      this.vf += acc * h; this.acc = damp(this.acc, acc, 4, h);
      this.yawRate = damp(this.yawRate, steer * HELI.YAW, 3.5, h);
    } else { this.vf = damp(this.vf, 0, 5, h); this.yawRate = damp(this.yawRate, 0, 6, h); this.acc = damp(this.acc, 0, 4, h); }
    this.vl = damp(this.vl, 0, 1.5, h);
    this.yaw = wrapAngle(this.yaw + this.yawRate * h);
    const f = this.fwd(), lx = Math.cos(this.yaw), lz = -Math.sin(this.yaw);
    this.vx = f.x * this.vf + lx * this.vl; this.vz = f.z * this.vf + lz * this.vl;
    let nx = this.x + this.vx * h, nz = this.z + this.vz * h, ny = this.y + this.vy * h;
    // a pálya széle
    const LIM = EDGE - 6; // a kerítés előtt, hogy leszállva se lógjon bele
    if (Math.max(Math.abs(nx), Math.abs(nz)) > LIM) { nx = clamp(nx, -LIM, LIM); nz = clamp(nz, -LIM, LIM); this.vf *= 0.5; this.events.push({ type: 'edge' }); }
    // épületek, fák
    const p = { x: nx, z: nz };
    if (this.collide(p, ny)) { const bx = p.x - nx, bz = p.z - nz, bl = Math.hypot(bx, bz); if (bl > 1e-4 && this.vx * bx + this.vz * bz < 0) { this.vf *= 0.85; if (Math.abs(this.vf) > 4) this.events.push({ type: 'bump', v: Math.abs(this.vf) * 0.3 }); } }
    nx = p.x; nz = p.z;
    // talaj
    const s = this.support(nx, nz, ny);
    if (this.air) {
      if (ny <= s.h) {
        ny = s.h;
        if (s.water) { this.vy = Math.max(0, this.vy); if (lift < 0) this.events.push({ type: 'water' }); }
        else if (lift < 0 || !drv || !ready) { this.events.push({ type: 'touch', v: -this.vy }); this.air = 0; this.vy = 0; }
        else this.vy = Math.max(this.vy, 0.8); // alacsonyan repülve a domb felfelé tolja
      }
    } else { ny = s.h; this.vy = 0; }
    this.x = nx; this.z = nz; this.y = ny;
    this.alt = this.y - s.h; this.fly = !!this.air && this.alt > 2.5;
    // dőlés: gyorsuláskor és repüléskor előre bólint, kanyarban bedől
    if (this.air) {
      const pT = -clamp(this.acc * 0.035 + this.vf / D.vmax * 0.13, -0.24, 0.3);
      const rT = -clamp(this.yawRate * 0.22 * clamp(Math.abs(this.vf) / 8, 0.15, 1), -0.32, 0.32);
      this.pitch = damp(this.pitch, pT, 3, h); this.roll = damp(this.roll, rT, 3, h);
    } else this.groundTilt(1 - Math.exp(-8 * h));
    this.speed = Math.hypot(this.vx, this.vz);
    this.rot += this.rpm * 30 * h; this.trot += this.rpm * 90 * h;
  }

  pose() {
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.set(-this.pitch, this.yaw, this.roll);
    this.rotor.rotation.y = this.rot; this.trotor.rotation.x = this.trot;
    const blur = smoothstep(0.45, 1, this.rpm);
    this.bladeMat.opacity = 1 - 0.8 * blur; this.bladeMat.transparent = blur > 0.01; this.bladeMat.depthWrite = blur < 0.3;
    this.discMat.opacity = 0.2 * blur; this.discMat.visible = blur > 0.01;
    const B = this.box; B.x = this.x; B.z = this.z; B.yaw = this.yaw; B.c = Math.cos(this.yaw); B.s = Math.sin(this.yaw); B.off = this.alt > 1.2;
    // árnyékfolt a talajon
    const g = this.y - this.alt, a = clamp(this.alt / 45, 0, 1);
    this.shadow.position.set(this.x, g + 0.08 + Math.min(0.4, this.alt * 0.01), this.z); this.shadow.rotation.y = this.yaw;
    this.shadow.scale.set(1.5 + a * 0.8, 1, 3.4 + a * 1.2); this.shadowMat.opacity = this.air ? 0.34 * (1 - a * 0.6) : 0.18;
    this.root.updateMatrixWorld(true);
  }
  setNight(n) {
    this.head.emissiveIntensity = 0.05 + n * 2.6; this.glass.color.copy(GLASS).lerp(GLASS_N, Math.min(1, n));
    const on = this.rpm > 0.05 ? 0.6 + n * 2.2 : 0.15;
    this.navR.emissiveIntensity = this.navG.emissiveIntensity = this.navW.emissiveIntensity = on;
  }
  updateLights(time) { this.beacon.emissiveIntensity = this.rpm > 0.05 && (time * 1.3) % 1 < 0.12 ? 4 : 0.1; }
}

// ---------- helikopter-leszálló a ház mellett: betonkör H betűvel, peremfények, szélzsák ----------
export class Helipad {
  constructor(scene, world) {
    const P = HELIPAD; this.group = new THREE.Group(); scene.add(this.group);
    const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d');
    c.fillStyle = '#6d7278'; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) { const v = 95 + Math.random() * 30 | 0; c.fillStyle = `rgb(${v},${v + 3},${v + 7})`; c.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
    c.strokeStyle = '#f2c21b'; c.lineWidth = 16; c.beginPath(); c.arc(256, 256, 236, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#ffffff'; c.lineWidth = 18; c.beginPath(); c.arc(256, 256, 178, 0, Math.PI * 2); c.stroke();
    c.fillStyle = '#ffffff'; c.fillRect(186, 150, 42, 212); c.fillRect(284, 150, 42, 212); c.fillRect(226, 236, 60, 40);
    const tex = keep(new THREE.CanvasTexture(cv)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), side = new THREE.MeshStandardMaterial({ color: '#8c9196', roughness: 0.9 });
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(P.r, P.r + 0.2, 0.6, 48), [side, top, side]);
    pad.position.set(P.x, P.top - 0.3, P.z); pad.rotation.y = Math.PI / 2; pad.receiveShadow = true; this.group.add(pad);
    // peremfények (éjjel zölden világítanak)
    this.lampMat = new THREE.MeshStandardMaterial({ color: '#c9f2c0', emissive: '#6dff5a', emissiveIntensity: 0.05 });
    const k = new Kit(), lk = new Kit();
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, x = P.x + Math.cos(a) * (P.r - 0.35), z = P.z + Math.sin(a) * (P.r - 0.35); k.cyl(0.1, 0.12, 0.1, 8, '#3a3e43', x, P.top + 0.05, z); lk.cyl(0.08, 0.1, 0.1, 8, '#ffffff', x, P.top + 0.15, z); }
    // szélzsák oszlopon
    const wx = P.x + P.r + 3, wz = P.z - 4, wy = 0;
    k.cyl(0.07, 0.09, 5.2, 8, '#f1f1f1', wx, wy + 2.6, wz); for (let i = 0; i < 3; i++) k.cyl(0.095, 0.095, 0.4, 8, '#e0453a', wx, wy + 0.6 + i * 1.6, wz);
    k.cyl(0.18, 0.18, 0.12, 8, '#3a3e43', wx, wy + 0.06, wz); world.addCircle(wx, wz, 0.15, 99);
    const vc = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.7 });
    const m = k.mesh(vc); this.group.add(m); this.group.add(lk.mesh(this.lampMat));
    this.sock = new THREE.Group(); this.sock.rotation.order = 'YXZ'; this.sock.position.set(wx, wy + 5.0, wz); this.group.add(this.sock);
    const sk = new Kit();
    for (let i = 0; i < 5; i++) { const r0 = 0.34 - i * 0.045, r1 = r0 - 0.045; sk.add(new THREE.CylinderGeometry(r1, r0, 0.42, 12, 1, true), i % 2 ? '#ffffff' : '#ff6a1a', 0, 0, 0.12 + 0.21 + i * 0.42, Math.PI / 2); }
    sk.add(new THREE.TorusGeometry(0.34, 0.025, 6, 16), '#3a3e43', 0, 0, 0.1);
    const sm = new THREE.Mesh(sk.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })); sm.castShadow = true;
    this.sock.add(sm); this.sockYaw = 2.2;
  }
  update(time) { this.sock.rotation.set(0.12 + Math.sin(time * 1.7) * 0.06, this.sockYaw + Math.sin(time * 0.43) * 0.18, 0); }
  setNight(n) { this.lampMat.emissiveIntensity = 0.05 + n * 2.4; }
}
