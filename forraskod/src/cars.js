import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture } from './geom.js';
import { clamp, damp, wrapAngle, lerp } from './noise.js';
import { WATER, RIM } from './world.js';
import { keep } from './util.js';

// Járművek: monster truck, rendőrautó, tűzoltóautó, mentőautó, lánctalpas markoló.
// Fizika: függőleges rugózás (emelkedés, bólintás, dőlés) négy kerékkel, ütközőrugó,
// vízszintesen tapadó "bicikli-modell" oldalcsúszással; a levegőben ballisztikus repülés.
export const GRAV = 13;

export const KINDS = {
  monster: { name: 'Monster', wb: 3.3, track: 2.62, wr: 0.98, ww: 0.86, L0: 1.25, travel: 0.78, k: 12, c: 1.7, gvMax: 40, steerRate: 3.5, squat: 0.22, lean: 0.3, power: 13, vmax: 27, vrev: 8, brake: 16, grip: 7.5, steerMax: 0.5, rearSteer: 0.55,
    drag: 0.0022, Ip: 2.6, Ir: 1.6, len: 4.9, wid: 3.0, top: 3.9, deep: 1.5, step: 0.45, seat: [0.42, 1.15, -0.05], camDist: 13.5, camH: 2.6 },
  police: { name: 'Rendőrautó', wb: 2.75, track: 1.58, wr: 0.36, ww: 0.24, L0: 0.42, travel: 0.28, k: 34, c: 4.8, gvMax: 2.5, steerRate: 4.5, squat: 0.06, lean: 0.1, power: 12.5, vmax: 33, vrev: 8, brake: 18, grip: 10, steerMax: 0.55, rearSteer: 0,
    drag: 0.0025, Ip: 2.0, Ir: 0.9, len: 4.7, wid: 1.9, top: 1.75, deep: 0.55, step: 0.12, seat: [0.38, 0.24, -0.15], camDist: 9.5, camH: 1.6, siren: 'police' },
  fire: { name: 'Tűzoltóautó', wb: 4.7, track: 2.0, wr: 0.54, ww: 0.34, L0: 0.55, travel: 0.3, k: 30, c: 5.4, gvMax: 2.5, squat: 0.05, lean: 0.08, power: 6.5, vmax: 22, vrev: 6, brake: 14, grip: 9, steerMax: 0.5, rearSteer: 0,
    drag: 0.004, Ip: 6.5, Ir: 1.2, len: 8.4, wid: 2.5, top: 3.4, deep: 0.9, step: 0.2, seat: [0.5, 0.95, 2.75], camDist: 14, camH: 2.6, siren: 'fire' },
  ambulance: { name: 'Mentőautó', wb: 3.5, track: 1.8, wr: 0.4, ww: 0.26, L0: 0.48, travel: 0.28, k: 30, c: 5.0, gvMax: 2.5, squat: 0.06, lean: 0.1, power: 8.5, vmax: 27, vrev: 7, brake: 16, grip: 9.5, steerMax: 0.53, rearSteer: 0,
    drag: 0.003, Ip: 3.2, Ir: 1.0, len: 6.0, wid: 2.2, top: 2.85, deep: 0.65, step: 0.14, seat: [0.45, 0.55, 1.55], camDist: 11, camH: 2.0, siren: 'amb' },
  // lánctalpas markoló: helyben is fordul (tank), lassú, merev; az ütköző a gém miatt előre tolva (cz)
  digger: { name: 'Markoló', wb: 2.6, track: 2.0, wr: 0.4, ww: 0.56, L0: 0.35, travel: 0.12, k: 40, c: 7, gvMax: 2.5, steerRate: 3, squat: 0.02, lean: 0.02, power: 3.2, vmax: 4.6, vrev: 3.4, brake: 9, grip: 14, steerMax: 0.6, rearSteer: 0,
    drag: 0.01, Ip: 5, Ir: 3, len: 6.4, cz: 1.3, wid: 2.7, top: 3.4, deep: 1.1, step: 0.35, seat: [0.66, 1.5, 0.62], camDist: 13, camH: 2.6, camPitch: 0.5, camYaw: 0.38, tank: true, turnRate: 0.95 },
};
export const MONSTER_COLORS = { zold: ['Zöld', '#5ccf3a'], narancs: ['Narancs', '#ff8a1f'], kek: ['Kék', '#2f7fe0'], piros: ['Piros', '#e23a2e'], lila: ['Lila', '#8a4fd6'], sarga: ['Sárga', '#f5c712'] };

const tM = new THREE.Matrix4(), tQ = new THREE.Quaternion(), tE = new THREE.Euler(), tS = new THREE.Vector3(), tP = new THREE.Vector3(), tC = new THREE.Color();

// vertex-színes alkatrészgyűjtő: sok kis doboz → egyetlen háló
export class Kit {
  constructor() { this.list = []; }
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    tE.set(rx, ry, rz, 'YXZ'); tQ.setFromEuler(tE); tM.compose(tP.set(x, y, z), tQ, tS.set(1, 1, 1)); g.applyMatrix4(tM);
    tC.set(color); const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = tC.r; a[i * 3 + 1] = tC.g; a[i * 3 + 2] = tC.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.list.push(g); return g;
  }
  box(w, h, d, color, x, y, z, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
  // ferde üveglap: a karosszéria felülete fölé tolva (különben a kettő „összevillog”, élsimításnál szürkévé keveredik)
  pane(z0, y0, z1, y1, w, off = 0.035) { const L = Math.hypot(z1 - z0, y1 - y0), nz = (y1 - y0) / L * off, ny = -(z1 - z0) / L * off; return this.slab('#ffffff', 0, z0 + nz, y0 + ny, z1 + nz, y1 + ny, w, 0.03); }
  slab(color, x, z0, y0, z1, y1, w, th) { const len = Math.hypot(z1 - z0, y1 - y0); return this.box(w, th, len, color, x, (y0 + y1) / 2, (z0 + z1) / 2, -Math.atan2(y1 - y0, z1 - z0)); }
  cyl(rt, rb, h, seg, color, x, y, z, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y, z, rx, ry, rz); }
  side(pts, w, color, x0) { return this.add(sideGeo(pts, w), color, x0); }
  get n() { return this.list.length; }
  geo() { const g = mergeGeometries(this.list); this.list = []; return g; }
  mesh(mat) { const m = new THREE.Mesh(this.geo(), mat); m.castShadow = true; m.receiveShadow = true; return m; }
}
// oldalprofil (z,y pontok) kihúzva x irányban; az x0 oldalon kezdődik, befelé −x
function sideGeo(pts, th) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false, curveSegments: 2 });
  g.rotateY(-Math.PI / 2);
  return g;
}
// egységes sötét üveg: a fénytől független (a ferde szélvédőt különben kifehérítené a napfény), éjjel sötétebb
const GLASS = new THREE.Color('#1a2731'), GLASS_N = new THREE.Color('#0b1116');
// kerékív-kivágás a karosszéria oldalprofiljának alsó élén (hátulról előre haladó pontok)
function archPts(zc, yc, r, yb, n = 9) {
  const a0 = Math.asin(Math.max(-1, Math.min(1, (yb - yc) / r))), pts = [];
  for (let i = 0; i <= n; i++) { const a = Math.PI - a0 - (Math.PI - 2 * a0) * i / n; pts.push([zc + r * Math.cos(a), yc + r * Math.sin(a)]); }
  return pts;
}
// oldalsó díszcsík (vagy kockasor), ami a kerékíveknél megszakad, és a vége követi az ív vonalát.
// cells: [[z-tól, z-ig, szín], ...]; arch: { z: [kerékközepek], y, r }
function sideBand(k, x0, th, y0, y1, arch, cells) {
  const aw = (y) => Math.sqrt(Math.max(0, arch.r * arch.r - (y - arch.y) * (y - arch.y)));
  const A = [...arch.z].sort((a, b) => a - b), ys = [0, 1, 2, 3, 4, 5, 6].map((j) => y0 + (y1 - y0) * j / 6);
  for (let i = 0; i <= A.length; i++) {
    const left = (y) => i === 0 ? -1e9 : A[i - 1] + aw(y), right = (y) => i === A.length ? 1e9 : A[i] - aw(y);
    for (const [za, zb, color] of cells) {
      const l = (y) => Math.max(za, left(y)), r = (y) => Math.min(zb, right(y));
      if (ys.every((y) => r(y) - l(y) < 0.01)) continue;
      const R = (y) => Math.max(l(y) + 0.001, r(y));
      k.side([...ys.map((y) => [R(y), y]), ...ys.slice().reverse().map((y) => [l(y), y])], th, color, x0);
    }
  }
}
function wheelGeo(r, w, rim, chunky) {
  const k = new Kit();
  k.cyl(r, r, w, chunky ? 14 : 12, '#26272b', 0, 0, 0, 0, 0, Math.PI / 2);
  if (chunky) for (let i = 0; i < 14; i++) { const a = (i + 0.5) / 14 * Math.PI * 2; for (const s of [-1, 1]) k.box(w * 0.42, 0.13, 0.3, '#1c1d20', s * w * 0.26, Math.cos(a) * (r + 0.04), Math.sin(a) * (r + 0.04), a, s * 0.28); }
  for (const s of [-1, 1]) {
    k.cyl(r * 0.55, r * 0.55, 0.04, 10, rim, s * (w / 2 + 0.005), 0, 0, 0, 0, Math.PI / 2);
    k.cyl(r * 0.2, r * 0.2, 0.06, 6, '#c9ccd1', s * (w / 2 + 0.03), 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; k.box(0.03, r * 0.42, r * 0.09, '#c9ccd1', s * (w / 2 + 0.02), Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3, a); }
  }
  return k.geo();
}
function planes(tex, list, mat) {
  const geos = list.map(([w, h, x, y, z, ry]) => { const g = new THREE.PlaneGeometry(w, h); g.rotateY(ry); g.translate(x, y, z); return g; });
  const m = new THREE.Mesh(mergeGeometries(geos), mat || new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.35, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.receiveShadow = true; return m;
}
function decal(w, h, draw) { const t = keep(canvasTexture(w, h, (c, W, H) => { c.clearRect(0, 0, W, H); draw(c, W, H); })); t.anisotropy = 4; return t; }

const SIREN_PAT = {
  police: (t) => [Math.floor(t * 6) % 2 === 0 && (t * 6) % 1 < 0.6, Math.floor(t * 6) % 2 === 1 && (t * 6) % 1 < 0.6],
  fire: (t) => [(t * 2.2) % 1 < 0.5, (t * 2.2) % 1 >= 0.5],
  amb: (t) => { const q = (t * 3) % 2; return [q < 0.25 || (q > 0.4 && q < 0.65), q > 1 && (q < 1.25 || (q > 1.4 && q < 1.65))]; },
};

export class Car {
  constructor(scene, world, kind, opts = {}) {
    this.world = world; this.kind = kind; this.D = KINDS[kind]; this.opts = opts;
    const D = this.D;
    this.sag = GRAV / (4 * D.k);
    this.VC = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.65, metalness: 0.05 });
    this.paint = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.45, metalness: 0.15, color: opts.color || '#ffffff' });
    // egységes, sötétített üveg minden járművön (a házak ablakaival azonos szín); kicsit áttetsző, a vezető halványan látszik
    // a szélvédő a karosszéria ferde felületén fekszik: polygonOffset-tel mindig a karosszéria előtt rajzolódik
    // nem átlátszó: a fehér karosszéria a lebegőpontos képpufferben a 7%-os átlátszóságon át is kifehérítené
    this.glass = new THREE.MeshBasicMaterial({ color: GLASS.clone(), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
    this.glassSolid = new THREE.MeshBasicMaterial({ color: GLASS.clone(), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
    this.head = new THREE.MeshStandardMaterial({ color: '#fff8e2', emissive: '#ffefbf', emissiveIntensity: 0.06, flatShading: true });
    this.tail = new THREE.MeshStandardMaterial({ color: '#e0453a', emissive: '#c01e14', emissiveIntensity: 0.3, flatShading: true });
    if (D.siren) { this.sirA = new THREE.MeshStandardMaterial({ color: '#3a6cff', emissive: '#2a5cff', emissiveIntensity: 0.1, flatShading: true }); this.sirB = this.sirA.clone(); }
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ'; scene.add(this.root);
    this.body = this.root; // a karosszéria és minden alkatrész ebben a csoportban
    this.wheels = []; this.steerG = []; this.shocks = [];
    // kerekek (a fizika négy sarka: bal első, jobb első, bal hátsó, jobb hátsó)
    const hw = D.track / 2, hz = D.wb / 2;
    this.corners = [[hw, hz], [-hw, hz], [hw, -hz], [-hw, -hz]].map(([lx, lz]) => ({ lx, lz, comp: this.sag, g: 0, gp: null, f: 0 }));
    ({ monster: () => this.buildMonster(), police: () => this.buildPolice(), fire: () => this.buildFire(), ambulance: () => this.buildAmbulance(), digger: () => this.buildDigger() })[kind]();
    // ülés (ide kerül a sofőr)
    this.seat = new THREE.Group(); this.seat.position.set(...D.seat); this.root.add(this.seat);
    // ütköző a világban (a többi járműnek és a gyalogosnak)
    this.box = world.addBox(0, 0, D.wid / 2, D.len / 2, 0, D.top); this.box.veh = true; this.box.car = this;
    this.siren = false; this.honk = 0;
    this.reset(opts.x || 0, opts.z || 0, opts.yaw || 0);
  }

  reset(x, z, yaw) {
    const D = this.D;
    this.x = x; this.z = z; this.yaw = yaw; this.vx = 0; this.vz = 0; this.vy = 0; this.pitch = 0; this.roll = 0; this.pr = 0; this.rr = 0;
    this.steer = 0; this.spin = 0; this.air = 0; this.airMax = 0; this.lastLand = null; this.impact = 0; this.bumped = 0; this.events = [];
    const g = this.world.groundAt(x, z);
    this.y = g + D.wr + D.L0 - this.sag;
    for (const c of this.corners) { c.gp = null; c.comp = this.sag; }
    this.takeoff = null; this.contacts = 4; this.vf = 0; this.vl = 0; this.thr = 0;
    this.pose();
  }
  state() { return { x: +this.x.toFixed(2), z: +this.z.toFixed(2), yaw: +this.yaw.toFixed(3) }; }
  get speed() { return Math.hypot(this.vx, this.vz); }
  fwd() { return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; }
  // a sofőroldali ajtó előtti pont (bal oldal, +x helyi)
  doorXZ() { const D = this.D, lx = Math.cos(this.yaw), lz = -Math.sin(this.yaw), f = this.fwd(), o = D.wid / 2 + 0.85; return { x: this.x + lx * o + f.x * D.seat[2], z: this.z + lz * o + f.z * D.seat[2] }; }
  // helyi koordináták az ütközőtest közepéhez képest (a markolónál ez a gém miatt előrébb van)
  localXZ(px, pz) { const dx = px - this.x, dz = pz - this.z; return { l: dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw), f: dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw) - (this.D.cz || 0) }; }
  clearance() { // a legalsó kerék alja a talaj fölött
    let m = 99; for (const c of this.corners) m = Math.min(m, -c.compRaw); return Math.max(0, m);
  }

  // ---------- fizika ----------
  // ctrl: { thr: -1..1, steer: -1..1, turbo, hop }
  update(dt, ctrl, block) {
    const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
    this.events.length = 0;
    for (let i = 0; i < n; i++) this.step(h, ctrl, block);
    this.pose(dt);
  }
  step(h, ctrl, block) {
    const D = this.D, W = this.world, C = this.corners;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const vs = this.speed;
    const stMax = D.steerMax * lerp(1, 0.42, clamp(vs / D.vmax, 0, 1));
    this.steer = damp(this.steer, clamp(ctrl.steer, -1, 1) * stMax, D.steerRate || 4, h);
    // --- rugók
    const sp = Math.sin(this.pitch), sr = Math.sin(this.roll), cpp = Math.cos(this.pitch), crr = Math.cos(this.roll);
    let sumF = 0, tP = 0, tR = 0, nC = 0;
    // a talaj függőleges sebessége: lépcsőn (járdaszegély) kicsi, rámpán a lejtő szerinti
    const gvLim = Math.max(D.gvMax, Math.abs((this.sF || 0) * (this.vf || 0)) * 1.3 + 1);
    for (const c of C) {
      const wx = this.x + cy * c.lx + sy * c.lz, wz = this.z - sy * c.lx + cy * c.lz;
      c.g = W.groundAt(wx, wz) + W.bumpAt(wx, wz); c.wx = wx; c.wz = wz;
      c.gv = c.gp == null ? 0 : clamp((c.g - c.gp) / h, -gvLim, gvLim);
      const ay = this.y + c.lz * sp + c.lx * sr * cpp;
      const comp = c.g + D.wr + D.L0 - ay; c.compRaw = comp;
      const vc = this.vy + c.lz * this.pr * cpp + c.lx * this.rr * crr;
      let f = 0;
      if (comp > 0) { f = Math.max(0, D.k * comp + D.c * (c.gv - vc)); nC++; }
      c.f = f; c.comp = comp;
      sumF += f; tP += f * c.lz; tR += f * c.lx;
    }
    const grounded = nC > 0;
    let ay = sumF - GRAV, apr = tP / D.Ip, arr = tR / D.Ir;
    // --- vízszintes mozgás
    const fx = sy, fz = cy, lx = cy, lz = -sy;
    let vf = this.vx * fx + this.vz * fz, vl = this.vx * lx + this.vz * lz;
    const thr = clamp(ctrl.thr, -1, 1); this.thr = thr;
    let along = 0;
    if (grounded) {
      const trac = Math.min(1, nC / 4 * 1.6);
      const boost = ctrl.turbo ? 1.55 : 1, vmax = D.vmax * (ctrl.turbo ? 1.3 : 1);
      let a = 0;
      if (thr > 0.02) a = vf < -0.4 ? D.brake * thr : D.power * boost * thr * Math.max(0, 1 - vf / vmax);
      else if (thr < -0.02) a = vf > 0.4 ? -D.brake * -thr : -D.power * 0.75 * -thr * Math.max(0, 1 + vf / D.vrev);
      else a = -Math.sign(vf) * Math.min(Math.abs(vf) / h, 2.2);
      vf += a * trac * h; along = a * trac;
      vf -= vf * Math.abs(vf) * D.drag * h;
      const vl0 = vl; vl *= Math.exp(-D.grip * trac * h);
      // akadály mentén csúszva az oldalirányú lendület előre fordul, nem vész el
      if (this.hitT > 0 && Math.abs(vf) > 0.3 && vf * thr > 0) vf = Math.sign(vf) * Math.max(Math.abs(vf), Math.min(D.vmax * 0.6, Math.sqrt(vf * vf + (vl0 * vl0 - vl * vl) * 0.85)));
      // lejtő: a talaj dőlése a kerekek alapján
      const gFL = C[0].g, gFR = C[1].g, gRL = C[2].g, gRR = C[3].g;
      const sF = ((gFL + gFR) - (gRL + gRR)) / 2 / D.wb, sL = ((gFL + gRL) - (gFR + gRR)) / 2 / D.track; this.sF = sF;
      const hold = Math.abs(thr) < 0.05 && Math.abs(vf) < 1.2 && Math.abs(sF) < 0.75;
      if (!hold) { vf -= GRAV * clamp(sF, -1, 1) * 0.85 * (nC / 4) * h; }
      else vf *= Math.exp(-8 * h);
      vl -= GRAV * clamp(sL, -1, 1) * 0.5 * (nC / 4) * h;
      // kormányzás (a monsternél a hátsó kerék is fordul; a lánctalpas helyben is fordul, tolatva a kormány fordítva hat, mint az autónál)
      const yr = D.tank ? (this.steer / D.steerMax) * D.turnRate * (vf < -0.3 || (thr < -0.1 && vf < 0.3) ? -1 : 1) : vf * (Math.tan(this.steer) + Math.tan(this.steer * D.rearSteer)) / D.wb;
      this.yaw = wrapAngle(this.yaw + (yr + this.slipOff(thr, ctrl.steer, vf, h)) * trac * h);
      this.yawRate = yr;
      // terhelésátadás: gyorsításkor hátra, kanyarban kifelé dől
      apr += along * D.squat; arr += vf * yr * D.lean;
      if (ctrl.hop && this.kind === 'monster' && !this.hopT && nC >= 3) { this.vy += 7.2; this.pr += 0.6; this.hopT = 1.1; this.events.push({ type: 'hop' }); }
    } else {
      vf -= vf * Math.abs(vf) * D.drag * h;
      this.yaw = wrapAngle(this.yaw + clamp(ctrl.steer, -1, 1) * 0.9 * h);
      this.yawRate = 0;
      // a levegőben: gáz → orr fel, fék → orr le; enyhe vízszintbe állás
      apr += thr * 0.7 - this.pitch * 2.6 - this.pr * 0.7;
      arr += -this.roll * 3.5 - this.rr * 1.0;
    }
    if (this.hopT) { this.hopT -= h; if (this.hopT < 0) this.hopT = 0; }
    // --- integrálás
    this.vy += ay * h; this.pr += apr * h; this.rr += arr * h;
    this.y += this.vy * h; this.pitch += this.pr * h; this.roll += this.rr * h;
    const PL = 1.0, RL = 0.75;
    if (this.pitch > PL) { this.pitch = PL; this.pr = Math.min(this.pr, 0); } else if (this.pitch < -PL) { this.pitch = -PL; this.pr = Math.max(this.pr, 0); }
    if (this.roll > RL) { this.roll = RL; this.rr = Math.min(this.rr, 0); } else if (this.roll < -RL) { this.roll = -RL; this.rr = Math.max(this.rr, 0); }
    // --- ütközőrugó: a kerék nem mehet a lengéshatáron túl (szekvenciális impulzusok)
    let imp = 0;
    for (let it = 0; it < 3; it++) for (const c of C) {
      const s2 = Math.sin(this.pitch), r2 = Math.sin(this.roll);
      const comp = c.g + D.wr + D.L0 - (this.y + c.lz * s2 + c.lx * r2);
      if (comp <= D.travel) continue;
      const Wi = 1 + c.lz * c.lz / D.Ip + c.lx * c.lx / D.Ir, d = (comp - D.travel) / Wi;
      this.y += d; this.pitch += d * c.lz / D.Ip; this.roll += d * c.lx / D.Ir;
      const vrel = this.vy + c.lz * this.pr + c.lx * this.rr - c.gv;
      if (vrel < 0) { const j = -vrel / Wi; this.vy += j; this.pr += j * c.lz / D.Ip; this.rr += j * c.lx / D.Ir; imp += j; }
    }
    if (imp > 0) this.impact = Math.max(this.impact, imp);
    for (const c of C) c.gp = c.g;
    // --- levegőben töltött idő, landolás
    if (!grounded) {
      if (this.air === 0) this.takeoff = { x: this.x, z: this.z, y: this.y, v: vs };
      this.air += h; this.airMax = Math.max(this.airMax, this.y - this.world.groundAt(this.x, this.z));
    } else if (this.air > 0) {
      if (this.air > 0.35) this.events.push({ type: 'land', air: this.air, dist: this.takeoff ? Math.hypot(this.x - this.takeoff.x, this.z - this.takeoff.z) : 0, height: this.airMax, v: Math.max(this.impact, -this.vy) });
      this.air = 0; this.airMax = 0; this.impact = 0;
    }
    // --- vízszintes elmozdulás és ütközés
    const nfx = Math.sin(this.yaw), nfz = Math.cos(this.yaw), nlx = Math.cos(this.yaw), nlz = -Math.sin(this.yaw);
    this.vx = nfx * vf + nlx * vl; this.vz = nfz * vf + nlz * vl;
    this.vf = vf; this.vl = vl;
    const ox = this.x, oz = this.z;
    this.x += this.vx * h; this.z += this.vz * h;
    // mély víz
    const probeD = (D.cz || 0) + (vf >= 0 ? D.len / 2 : -D.len / 2), px = this.x + nfx * probeD, pz = this.z + nfz * probeD;
    if (WATER - W.heightAt(px, pz) > D.deep) {
      // a tópart is „fal”: a mélyülés iránya felé nem enged, a part mentén igen
      let gx = W.heightAt(px + 1.5, pz) - W.heightAt(px - 1.5, pz), gz = W.heightAt(px, pz + 1.5) - W.heightAt(px, pz - 1.5); const gl = Math.hypot(gx, gz);
      if (gl > 0.02) { gx /= gl; gz /= gl; } else { gx = -nfx * Math.sign(vf || 1); gz = -nfz * Math.sign(vf || 1); }
      const vn = Math.min(0, this.vx * gx + this.vz * gz); this.vx -= gx * vn; this.vz -= gz * vn;
      this.x = ox + (this.vx + gx * 0.8) * h; this.z = oz + (this.vz + gz * 0.8) * h; this.contact(gx, gz); this.hitWait = false;
      this.events.push({ type: 'deep' });
    }
    const lift = this.clearance(), R = D.wid / 2, nCirc = Math.max(2, Math.ceil(D.len / D.wid) + 1);
    let pushX = 0, pushZ = 0, rim = false, wait = false; const p = this._p || (this._p = { x: 0, z: 0 });
    for (let k = 0; k < nCirc; k++) {
      const lzk = (D.cz || 0) - D.len / 2 + R + (D.len - 2 * R) * k / (nCirc - 1);
      p.x = this.x + nfx * lzk; p.z = this.z + nfz * lzk; const qx = p.x, qz = p.z;
      const hb = W.resolve(p, R, lift + D.step, 'car', this.box); if (hb && hb.barrier) wait = true; // csukott sorompó: ott várni kell
      if (block) block(p, R, this);
      // a pálya széli kerítés: nem lehet átmenni rajta, de ferdén nekimenve végigcsúszik mellette
      { const M = RIM - 0.4 - R; if (Math.abs(p.x) > M) { p.x = Math.sign(p.x) * M; rim = true; } if (Math.abs(p.z) > M) { p.z = Math.sign(p.z) * M; rim = true; } }
      const dx = p.x - qx, dz = p.z - qz;
      if (dx || dz) { this.x += dx; this.z += dz; pushX += dx; pushZ += dz; }
    }
    if (rim) this.events.push({ type: 'edge' });
    const pl = Math.hypot(pushX, pushZ);
    if (pl > 1e-5) {
      const nx = pushX / pl, nz = pushZ / pl, vin = this.vx * nx + this.vz * nz; this.contact(nx, nz); this.hitWait = wait;
      if (vin < 0) {
        const e = vin < -2 ? 1.15 : 1; this.vx -= nx * vin * e; this.vz -= nz * vin * e;
        if (-vin > 3) this.events.push({ type: 'bump', v: -vin });
      }
    }
    this.spin += vf * h / D.wr;
    if (!grounded && Math.abs(thr) > 0.1) this.spin += thr * 14 * h;
  }

  // érintkezés egy akadállyal (n: az akadálytól elfelé mutató irány)
  contact(nx, nz) {
    if (this.hitT > 0) { nx = this.hnx * 0.7 + nx * 0.3; nz = this.hnz * 0.7 + nz * 0.3; const l = Math.hypot(nx, nz); if (l < 0.05) return; nx /= l; nz /= l; }
    this.hnx = nx; this.hnz = nz; this.hitT = 0.15;
  }
  // Ha a jármű akadálynak feszül, gázra elfordul mellőle, hogy ne akadjon el: arra, amerre a játékos kormányoz (elég egy kicsit is);
  // ferde ütközésnél magától az akadály mentén, szemből pedig rövid várakozás után a szabadabb oldal felé. Tolatva is. Visszatérés: többlet-fordulás (rad/s).
  slipOff(thr, steer, vf, h) {
    if (!(this.hitT > 0)) { this.pushT = Math.max(0, (this.pushT || 0) - h * 0.5); if (!this.pushT) this.slipSide = 0; return 0; }
    this.hitT -= h; if (Math.abs(thr) < 0.15) return 0;
    const m = thr > 0 ? 1 : -1; if (vf * m < -1) return 0; // még visszafelé gurul
    const dx = Math.sin(this.yaw) * m, dz = Math.cos(this.yaw) * m, into = -(dx * this.hnx + dz * this.hnz); if (into < 0.04) return 0;
    this.pushT = Math.min(3, (this.pushT || 0) + h);
    let side = Math.sign(dz * this.hnx - dx * this.hnz), rate; // erre fordulva simul az akadály mellé
    const st = Math.abs(steer) > 0.12 ? Math.sign(steer) * m : 0;
    if (this.hitWait && !st) { this.pushT = 0; return 0; }
    if (st && into > 0.4) { this.slipSide = side = st; rate = 0.7 + Math.min(1, Math.abs(steer) * 1.6) * 0.8; }
    else if (into < 0.94) { if (into > 0.75 && this.slipSide && this.pushT > 0.3) side = this.slipSide; rate = 0.35 + 1.5 * into; }
    else { if (this.pushT < 0.55) return 0; side = this.slipSide || side || 1; this.slipSide = side; rate = 0.75; }
    if (into <= 0.4) this.slipSide = 0;
    return side * rate * (1 + Math.min(1.5, Math.abs(vf) * 0.12)) * Math.min(1.1, Math.sqrt(5 / this.D.len));
  }

  // ---------- megjelenítés ----------
  pose(dt = 0) {
    const D = this.D;
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.set(-this.pitch, this.yaw, this.roll);
    for (let i = 0; i < 4; i++) {
      const c = this.corners[i], w = this.wheels[i]; if (!w) continue;
      const comp = clamp(c.compRaw ?? this.sag, 0, D.travel);
      const wy = -D.L0 + comp;
      w.g.position.set(c.lx, wy, w.lz ?? c.lz);
      w.m.rotation.x = this.spin;
      if (i < 2) w.g.rotation.y = this.steer; else if (D.rearSteer) w.g.rotation.y = -this.steer * D.rearSteer;
      if (w.extra) for (const e of w.extra) { e.position.y = wy; e.rotation.x = this.spin; }
      const sh = this.shocks[i]; if (sh) { const top = sh.top, bot = wy + 0.25, len = Math.max(0.1, top - bot); sh.m.position.set(c.lx * 0.78, (top + bot) / 2, c.lz); sh.m.scale.set(1, len, 1); }
    }
    if (this.axles) for (const a of this.axles) { const L = this.wheels[a.i].g.position.y, Rr = this.wheels[a.i + 1].g.position.y; a.m.position.y = (L + Rr) / 2; a.m.rotation.z = Math.atan2(L - Rr, D.track); }
    if (this.rollers) for (const r of this.rollers) r.rotation.x = this.spin * D.wr / r.userData.r;
    if (this.arm) this.poseArm(dt);
    this.box.x = this.x + Math.sin(this.yaw) * (D.cz || 0); this.box.z = this.z + Math.cos(this.yaw) * (D.cz || 0); this.box.yaw = this.yaw; this.box.c = Math.cos(this.yaw); this.box.s = Math.sin(this.yaw);
    this.box.h = Math.max(0.3, D.top + (this.y - this.world.groundAt(this.x, this.z)) - (D.wr + D.L0 - this.sag));
    this.root.updateMatrixWorld(true);
  }
  setNight(n) {
    this.head.emissiveIntensity = 0.06 + n * 2.8; this.tail.emissiveIntensity = 0.25 + n * 1.4;
    for (const m of [this.glass, this.glassSolid]) m.color.copy(GLASS).lerp(GLASS_N, Math.min(1, n));
  }
  setColor(c) { this.paint.color.set(c); }
  updateLights(time) {
    if (this.beacon) { const on = this.speed > 0.2 || this.digT >= 0; this.beacon.emissiveIntensity = on && (time * 2.5) % 1 < 0.45 ? 3.5 : 0.15; }
    if (!this.D.siren) return;
    if (!this.siren) { this.sirA.emissiveIntensity = this.sirB.emissiveIntensity = 0.1; return; }
    const [a, b] = SIREN_PAT[this.D.siren](time);
    this.sirA.emissiveIntensity = a ? 4.5 : 0.15; this.sirB.emissiveIntensity = b ? 4.5 : 0.15;
    this.flash = a || b;
  }

  // ---------- modellek ----------
  addWheels(geo, mat, o = {}) {
    this.corners.forEach((c, i) => {
      const g = new THREE.Group(); this.root.add(g);
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m);
      const w = { g, m };
      if (o.rear && i >= 2) { w.lz = o.rear[0]; w.extra = []; for (const z of o.rear.slice(1)) { const e = new THREE.Mesh(geo, mat); e.castShadow = true; e.position.set(c.lx, 0, z); this.root.add(e); w.extra.push(e); } }
      this.wheels.push(w);
    });
  }
  sirenBar(k, x0, y, z, w, n = 4) {
    const A = new Kit(), Bk = new Kit();
    k.box(w + 0.1, 0.08, 0.36, '#2b2d33', x0, y - 0.06, z);
    for (let i = 0; i < n; i++) { const x = x0 - w / 2 + w * (i + 0.5) / n; (i < n / 2 ? A : Bk).box(w / n - 0.03, 0.16, 0.3, '#ffffff', x, y + 0.05, z); }
    this.root.add(A.mesh(this.sirA)); this.root.add(Bk.mesh(this.sirB));
  }

  buildMonster() {
    const D = this.D, k = new Kit(), p = new Kit(), gl = new Kit(), hl = new Kit(), tl = new Kit();
    const dk = '#25272c', ch = '#c9ccd1', yl = '#f2c33a';
    // alváz, keresztbordák
    for (const s of [-1, 1]) k.box(0.18, 0.24, 4.6, dk, s * 0.55, 0.05, 0);
    for (const z of [-1.9, -0.6, 0.6, 1.9]) k.box(1.28, 0.16, 0.16, dk, 0, 0.05, z);
    // karosszéria (fehérre festve, a festék színe adja)
    const prof = [[2.45, 0.32], [2.55, 0.9], [2.42, 1.18], [0.9, 1.3], [0.9, 1.0], [-2.35, 1.0], [-2.45, 0.32]];
    p.side(prof, 2.3, '#ffffff', 1.15);
    p.box(2.3, 0.85, 1.55, '#ffffff', 0, 1.62, -0.05); // fülke
    p.box(2.36, 0.08, 1.7, '#ffffff', 0, 2.08, -0.05); // tető
    for (const s of [-1, 1]) p.box(0.08, 0.32, 3.35, '#ffffff', s * 1.11, 1.15, -0.95); // plató oldalfala
    p.box(2.3, 0.32, 0.08, '#ffffff', 0, 1.15, -2.42);
    // sárvédők (szélesítés)
    for (const s of [-1, 1]) for (const z of [D.wb / 2, -D.wb / 2]) { k.box(0.5, 0.08, 1.95, dk, s * 1.32, 0.88, z); k.slab(dk, s * 1.32, z + 0.97, 0.88, z + 1.25, 0.5, 0.5, 0.08); k.slab(dk, s * 1.32, z - 0.97, 0.88, z - 1.25, 0.5, 0.5, 0.08); }
    // üvegek
    gl.slab('#ffffff', 0, 0.9, 1.3, 0.72, 2.02, 2.1, 0.03); // szélvédő
    for (const s of [-1, 1]) gl.box(0.03, 0.62, 1.25, '#ffffff', s * 1.16, 1.68, -0.05);
    gl.box(2.0, 0.5, 0.03, '#ffffff', 0, 1.7, -0.84);
    // belső: műszerfal, ülés, kormány
    k.box(2.0, 0.25, 0.3, '#3b3a40', 0, 1.25, 0.6); k.box(1.9, 0.22, 0.7, '#e2483a', 0, 0.98, -0.25); k.slab('#e2483a', 0, -0.55, 1.05, -0.62, 1.7, 1.9, 0.14);
    k.add(new THREE.TorusGeometry(0.18, 0.03, 4, 12), dk, 0.42, 1.48, 0.36, 0.7); k.cyl(0.03, 0.03, 0.4, 5, dk, 0.42, 1.38, 0.5, 2.2);
    // bukócső, fényhíd, kipufogók
    for (const s of [-1, 1]) { k.cyl(0.06, 0.06, 1.2, 6, ch, s * 1.0, 1.7, -1.6); k.slab(ch, s * 1.0, -1.6, 2.3, -0.95, 2.3, 0.12, 0.12); }
    k.box(2.12, 0.12, 0.12, ch, 0, 2.3, -1.6);
    k.box(1.9, 0.12, 0.2, dk, 0, 2.2, 0.62); for (let i = 0; i < 4; i++) hl.box(0.3, 0.2, 0.06, '#ffffff', -0.72 + i * 0.48, 2.2, 0.73);
    for (const s of [-1, 1]) { k.cyl(0.09, 0.11, 1.4, 8, ch, s * 0.82, 1.9, -0.9); k.cyl(0.12, 0.09, 0.12, 8, '#3a3a40', s * 0.82, 2.62, -0.9); }
    // orr: hűtőrács, terelőrács, fényszórók
    k.box(1.4, 0.5, 0.06, ch, 0, 0.78, 2.55); for (const y of [0.64, 0.78, 0.92]) k.box(1.3, 0.05, 0.03, dk, 0, y, 2.59);
    k.box(2.4, 0.16, 0.2, dk, 0, 0.36, 2.62); for (const s of [-1, 1]) { k.box(0.12, 0.6, 0.12, dk, s * 0.7, 0.62, 2.68); hl.cyl(0.13, 0.13, 0.06, 10, '#ffffff', s * 0.86, 0.84, 2.57, Math.PI / 2); }
    k.box(2.4, 0.16, 0.2, dk, 0, 0.36, -2.5);
    for (const s of [-1, 1]) tl.box(0.2, 0.22, 0.05, '#ffffff', s * 0.95, 0.75, -2.47);
    // lengéscsillapítók felső bekötése
    this.root.add(k.mesh(this.VC)); this.root.add(p.mesh(this.paint));
    const gm = gl.mesh(this.glass); gm.castShadow = false; gm.renderOrder = 2; this.root.add(gm);
    this.root.add(hl.mesh(this.head)); this.root.add(tl.mesh(this.tail));
    // tengelyek (a két kerék között billegnek)
    this.axles = [];
    for (const i of [0, 2]) { const ag = new THREE.CylinderGeometry(0.13, 0.13, D.track - 0.6, 8); ag.rotateZ(Math.PI / 2); const m = new THREE.Mesh(ag, new THREE.MeshStandardMaterial({ color: '#2d2f35', flatShading: true })); m.position.set(0, -D.L0, this.corners[i].lz); m.castShadow = true; this.root.add(m); this.axles.push({ i, m }); }
    // rugók (színes), a kerékhez nyúlnak
    const sg = new THREE.CylinderGeometry(0.11, 0.11, 1, 8); sg.translate(0, 0, 0);
    const smat = new THREE.MeshStandardMaterial({ color: '#f2c33a', flatShading: true, roughness: 0.5, metalness: 0.3 });
    this.corners.forEach(() => { const m = new THREE.Mesh(sg, smat); m.castShadow = true; this.root.add(m); this.shocks.push({ m, top: 0.15 }); });
    // óriáskerekek
    this.addWheels(wheelGeo(D.wr, D.ww, yl, true), this.VC);
    // matrica: lángok és a név
    this.setName(this.opts.name || 'DÜBÖRGŐ');
  }
  setName(name) {
    if (this.kind !== 'monster') return;
    const mk = (flip) => decal(1024, 256, (c, W, H) => {
      c.save(); if (flip) { c.translate(W, 0); c.scale(-1, 1); }
      for (let i = 0; i < 7; i++) {
        const y0 = 40 + i * 26, L = 380 + Math.sin(i * 2.1) * 90;
        const g = c.createLinearGradient(0, 0, L, 0); g.addColorStop(0, '#ffe14a'); g.addColorStop(0.55, '#ff8a1f'); g.addColorStop(1, '#e8321e');
        c.fillStyle = g; c.beginPath(); c.moveTo(0, y0 - 14); c.quadraticCurveTo(L * 0.6, y0 - 26, L, y0 + 4); c.quadraticCurveTo(L * 0.55, y0 + 4, L * 0.4, y0 + 16); c.quadraticCurveTo(L * 0.2, y0 + 10, 0, y0 + 18); c.closePath(); c.fill();
      }
      c.restore();
      c.font = '900 italic 120px ui-rounded, system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
      const tx = flip ? W * 0.4 : W * 0.6;
      c.lineWidth = 18; c.strokeStyle = '#1b1b22'; c.strokeText(name.toUpperCase(), tx, H / 2 + 6);
      c.fillStyle = '#ffffff'; c.fillText(name.toUpperCase(), tx, H / 2 + 6);
    });
    if (this.decals) for (const d of this.decals) { this.root.remove(d); d.geometry.dispose(); d.material.map.dispose(); d.material.dispose(); }
    this.decals = [planes(mk(false), [[3.9, 0.95, 1.162, 0.66, 0.05, Math.PI / 2]]), planes(mk(true), [[3.9, 0.95, -1.162, 0.66, 0.05, -Math.PI / 2]])];
    for (const d of this.decals) this.root.add(d);
  }

  buildPolice() {
    const D = this.D, k = new Kit(), p = new Kit(), gl = new Kit(), hl = new Kit(), tl = new Kit();
    const dk = '#25272c', wh = '#e6eaef', bl = '#1f4fb0', yl = '#f5c712';
    const prof = [[2.35, -0.22], [2.4, 0.2], [2.25, 0.42], [1.05, 0.5], [0.5, 1.1], [-0.85, 1.12], [-1.6, 0.55], [-2.3, 0.5], [-2.36, -0.22],
      ...archPts(-D.wb / 2, -0.3, 0.47, -0.22), ...archPts(D.wb / 2, -0.3, 0.47, -0.22)];
    k.side(prof, 1.84, wh, 0.92);
    for (const z of [D.wb / 2, -D.wb / 2]) k.box(1.8, 0.39, 0.94, dk, 0, -0.025, z);
    // kerékívek, küszöb, csíkok
    for (const s of [-1, 1]) {
      for (const z of [D.wb / 2, -D.wb / 2]) k.add(new THREE.TorusGeometry(0.42, 0.06, 4, 8, Math.PI), dk, s * 0.93, -0.3, z, 0, Math.PI / 2);
      const ar = { z: [D.wb / 2, -D.wb / 2], y: -0.3, r: 0.5 }, xo = s > 0 ? 0.94 : -0.91;
      sideBand(k, xo, 0.03, -0.06, 0.16, ar, [[-2.2, 2.2, bl]]); sideBand(k, xo + (s > 0 ? 0.001 : 0), 0.031, 0.165, 0.215, ar, [[-2.2, 2.2, yl]]);
      sideBand(k, xo, 0.03, -0.25, -0.15, ar, [[-2.3, 2.3, dk]]);
      k.box(0.05, 0.05, 0.16, '#c9ccd1', s * 0.95, 0.35, 0.25); k.box(0.05, 0.05, 0.16, '#c9ccd1', s * 0.95, 0.35, -0.85);
      k.box(0.07, 0.1, 0.18, dk, s * 1.0, 0.5, 0.95);
    }
    // üvegek
    gl.pane(1.07, 0.5, 0.52, 1.1, 1.66); gl.pane(-0.85, 1.12, -1.57, 0.55, 1.66);
    for (const s of [-1, 1]) gl.add(sideGeo([[1.0, 0.52], [0.5, 1.06], [-0.82, 1.07], [-1.5, 0.56]], 0.03), wh, s * 0.9 + (s > 0 ? 0.03 : 0));
    // belső
    k.box(1.6, 0.18, 0.3, '#3b3a40', 0, 0.45, 0.85); k.box(1.6, 0.18, 0.5, '#3d4a63', 0, 0.12, -0.1); k.slab('#3d4a63', 0, -0.4, 0.15, -0.5, 0.75, 1.6, 0.12);
    k.add(new THREE.TorusGeometry(0.15, 0.025, 4, 12), dk, 0.38, 0.6, 0.55, 0.65); k.cyl(0.025, 0.025, 0.35, 5, dk, 0.38, 0.52, 0.68, 2.2);
    // orr, far
    k.box(1.7, 0.2, 0.12, dk, 0, -0.08, 2.38); k.box(1.0, 0.14, 0.04, dk, 0, 0.18, 2.4); k.box(1.7, 0.2, 0.12, dk, 0, -0.08, -2.36);
    for (const s of [-1, 1]) { hl.box(0.38, 0.12, 0.05, wh, s * 0.62, 0.25, 2.37); tl.box(0.34, 0.14, 0.05, wh, s * 0.66, 0.3, -2.33); }
    this.sirenBar(k, 0, 1.23, -0.2, 1.25, 4);
    this.root.add(k.mesh(this.VC));
    const gm = gl.mesh(this.glass); gm.castShadow = false; gm.renderOrder = 2; this.root.add(gm);
    this.root.add(hl.mesh(this.head)); this.root.add(tl.mesh(this.tail));
    const tex = decal(512, 128, (c, W, H) => { c.font = '900 64px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#1f4fb0'; c.fillText('RENDŐRSÉG', W / 2, H / 2 + 4); });
    this.root.add(planes(tex, [[1.9, 0.45, 0.935, 0.38, -0.25, Math.PI / 2], [1.9, 0.45, -0.935, 0.38, -0.25, -Math.PI / 2]]));
    const hood = decal(256, 64, (c, W, H) => { c.font = '900 40px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#1f4fb0'; c.fillText('112', W / 2, H / 2 + 2); });
    const hp = planes(hood, [[0.6, 0.15, 0, 0, 0, 0]]); hp.rotation.x = -Math.PI / 2 + 0.07; hp.position.set(0, 0.47, 1.6); this.root.add(hp);
    this.addWheels(wheelGeo(D.wr, D.ww, '#d9dce0', false), this.VC);
  }

  buildFire() {
    const D = this.D, k = new Kit(), hl = new Kit(), tl = new Kit();
    const rd = '#d32a1f', dk = '#25272c', ch = '#c9ccd1', wh = '#f4f1ea';
    const zf = 4.1, zc = 2.2; // a fülke eleje és hátulja
    // fülke
    k.side([[zf, -0.2], [zf + 0.05, 1.2], [zf - 0.2, 2.5], [zc, 2.55], [zc, -0.2]], 2.46, rd, 1.23);
    k.box(2.5, 0.12, 0.1, wh, 0, 0.3, zf + 0.04); k.box(2.0, 0.4, 0.06, ch, 0, 0.62, zf + 0.06);
    for (const y of [0.5, 0.62, 0.74]) k.box(1.9, 0.04, 0.03, dk, 0, y, zf + 0.1);
    k.box(2.6, 0.24, 0.22, ch, 0, -0.08, zf + 0.1);
    for (const s of [-1, 1]) { hl.box(0.36, 0.2, 0.05, '#ffffff', s * 0.85, 0.4, zf + 0.08); k.box(0.06, 0.4, 0.22, dk, s * 1.3, 1.9, zf - 0.3); }
    // ablakok: sötétített üveg a fülke felületén (a szélvédő a ferde homlokfalon, kicsit előtte)
    { const W = new Kit(), fz = (y) => zf + 0.05 - 0.25 * (y - 1.2) / 1.3;
      W.slab('#ffffff', 0, fz(1.36) + 0.025, 1.36, fz(2.36) + 0.025, 2.36, 2.1, 0.03);
      for (const s of [-1, 1]) W.box(0.03, 0.7, 1.2, '#ffffff', s * 1.245, 1.95, zc + 1.1);
      this.root.add(W.mesh(this.glassSolid)); }
    // belső
    k.box(2.2, 0.3, 0.3, '#3b3a40', 0, 1.2, zf - 0.45); k.box(2.2, 0.2, 0.6, '#3a3a40', 0, 0.85, zc + 0.55); k.slab('#3a3a40', 0, zc + 0.25, 0.9, zc + 0.15, 1.6, 2.2, 0.12);
    k.add(new THREE.TorusGeometry(0.2, 0.03, 4, 12), dk, 0.5, 1.35, zf - 0.75, 0.9); k.cyl(0.03, 0.03, 0.5, 5, dk, 0.5, 1.2, zf - 0.6, 2.4);
    // felépítmény: szertárak
    const zb0 = -4.1, zb1 = zc - 0.1;
    k.box(2.46, 2.1, zb1 - zb0, rd, 0, 0.85, (zb0 + zb1) / 2);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) { const z = zb0 + 0.5 + i * 1.5; k.box(0.04, 1.5, 1.3, ch, s * 1.245, 0.95, z); for (let r = 0; r < 6; r++) k.box(0.05, 0.03, 1.26, '#a8acb2', s * 1.25, 0.32 + r * 0.25, z); }
      k.box(0.05, 0.12, zb1 - zb0, wh, s * 1.25, 1.95, (zb1 + zb0) / 2);
    }
    k.box(2.5, 0.08, zb1 - zb0 + 0.1, '#9a2019', 0, 1.94, (zb0 + zb1) / 2);
    // létra
    for (const s of [-1, 1]) k.box(0.08, 0.12, 7.2, ch, s * 0.4, 2.25, -0.5);
    for (let i = 0; i < 20; i++) k.box(0.8, 0.05, 0.05, ch, 0, 2.25, -4.0 + i * 0.36);
    k.box(0.9, 0.3, 0.5, dk, 0, 2.05, -3.6); k.box(0.9, 0.3, 0.4, dk, 0, 2.05, 2.0);
    // tömlődob, sárvédők, far
    k.cyl(0.32, 0.32, 0.6, 10, '#e8c04a', 0, 0.95, zb0 - 0.05, 0, 0, Math.PI / 2);
    k.box(2.5, 0.2, 0.2, dk, 0, -0.08, zb0 - 0.05);
    for (const s of [-1, 1]) { tl.box(0.2, 0.2, 0.05, '#ffffff', s * 1.0, 0.25, zb0 - 0.16); for (const z of [D.wb / 2, -D.wb / 2 - 0.6]) k.box(0.4, 0.06, 1.4 + (z < 0 ? 1.2 : 0), dk, s * 1.15, 0.38, z + (z < 0 ? 0.3 : 0)); }
    this.sirenBar(k, 0, 2.65, zc + 0.45, 1.7, 4);
    for (const s of [-1, 1]) { const A = new Kit(); A.box(0.16, 0.2, 0.16, '#ffffff', s * 1.05, 2.2, zb0 + 0.05); this.root.add(A.mesh(s < 0 ? this.sirA : this.sirB)); }
    this.root.add(k.mesh(this.VC));
    this.root.add(hl.mesh(this.head)); this.root.add(tl.mesh(this.tail));
    const tex = decal(512, 128, (c, W, H) => { c.font = '900 60px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 8; c.strokeStyle = '#ffffff'; c.strokeText('TŰZOLTÓSÁG', W / 2, H / 2 + 4); c.fillStyle = '#c0281e'; c.fillText('TŰZOLTÓSÁG', W / 2, H / 2 + 4); });
    this.root.add(planes(tex, [[2.0, 0.5, 1.26, 1.2, zc + 1.0, Math.PI / 2], [2.0, 0.5, -1.26, 1.2, zc + 1.0, -Math.PI / 2]]));
    this.corners[2].lz = this.corners[3].lz = -D.wb / 2 - 0.55;
    this.addWheels(wheelGeo(D.wr, D.ww, ch, false), this.VC, { rear: [-D.wb / 2, -D.wb / 2 - 1.12] });
  }

  buildAmbulance() {
    const D = this.D, k = new Kit(), gl = new Kit(), hl = new Kit(), tl = new Kit();
    const wh = '#e9ecef', rd = '#e0281e', yl = '#f5d10f', dk = '#25272c';
    const zf = 3.0, zc = 1.45;
    // fülke (alacsonyabb orr) és doboz-felépítmény
    const AY = -0.26, AR = 0.5, aF = archPts(D.wb / 2, AY, AR, -0.2), aR = archPts(-D.wb / 2, AY, AR, -0.2), yAt = AY + Math.sqrt(AR * AR - (zc - D.wb / 2) ** 2);
    k.side([[zf, -0.2], [zf + 0.05, 0.42], [zf - 0.6, 0.72], [zc + 0.35, 1.55], [zc, 1.6], [zc, yAt], ...aF.filter(([z]) => z > zc)], 2.0, wh, 1.0);
    k.side([[zc, yAt], [zc, 2.3], [zc - 4.4, 2.3], [zc - 4.4, -0.2], ...aR, ...aF.filter(([z]) => z < zc)], 2.2, wh, 1.1);
    k.box(1.96, 0.44, 1.0, dk, 0, 0.02, D.wb / 2); k.box(2.0, 0.44, 1.0, dk, 0, 0.02, -D.wb / 2);
    k.box(2.24, 0.08, 4.44, '#e9ecef', 0, 2.33, zc - 2.2);
    for (const s of [-1, 1]) {
      // csíkok: piros sáv és sárga-kék kockák
      // a fülkén a csík követi az orr ívét, nem lóg túl rajta
      k.box(0.03, 0.28, 4.4, rd, s * 1.105, 0.5, zc - 2.2); k.side([[zc, 0.36], [zf + 0.015, 0.36], [zf + 0.03, 0.42], [zf - 0.49, 0.64], [zc, 0.64]], 0.03, rd, s > 0 ? 1.03 : -1.0);
      sideBand(k, s > 0 ? 1.1215 : -1.0905, 0.031, 0.04, 0.26, { z: [D.wb / 2, -D.wb / 2], y: -0.26, r: 0.54 },
        Array.from({ length: 9 }, (_, i) => [zc - 4.4 + i * 4.4 / 9 + 0.005, zc - 4.4 + (i + 1) * 4.4 / 9 - 0.005, i % 2 ? yl : '#2a6fd6']));
      for (const z of [D.wb / 2, -D.wb / 2]) k.add(new THREE.TorusGeometry(0.46, 0.06, 4, 8, Math.PI), dk, s * (z > 0 ? 1.0 : 1.1), -0.26, z, 0, Math.PI / 2);
      k.box(0.07, 0.12, 0.2, dk, s * 1.07, 1.05, zc + 0.35);
    }
    gl.pane(zf - 0.6, 0.72, zc + 0.35, 1.55, 1.8);
    for (const s of [-1, 1]) gl.add(sideGeo([[zf - 0.65, 0.76], [zc + 0.33, 1.5], [zc + 0.05, 1.5], [zc + 0.05, 0.76]], 0.03), wh, s * 1.0 + (s > 0 ? 0.03 : 0));
    // belső
    k.box(1.8, 0.2, 0.3, '#3b3a40', 0, 0.6, zf - 0.75); k.box(1.8, 0.2, 0.5, '#4a5560', 0, 0.35, zc + 0.5); k.slab('#4a5560', 0, zc + 0.2, 0.4, zc + 0.1, 1.05, 1.8, 0.12);
    k.add(new THREE.TorusGeometry(0.16, 0.025, 4, 12), dk, 0.45, 0.85, zf - 1.0, 0.8); k.cyl(0.025, 0.025, 0.4, 5, dk, 0.45, 0.75, zf - 0.85, 2.3);
    k.box(2.1, 0.18, 0.12, dk, 0, -0.1, zf + 0.04); k.box(2.26, 0.18, 0.12, dk, 0, -0.1, zc - 4.42);
    for (const s of [-1, 1]) { hl.box(0.34, 0.14, 0.05, wh, s * 0.68, 0.3, zf + 0.05); tl.box(0.2, 0.3, 0.05, wh, s * 0.95, 0.6, zc - 4.43); }
    // hátsó ajtó vonala
    k.box(0.03, 2.2, 0.03, '#c9ccd1', 0, 1.0, zc - 4.42);
    this.sirenBar(k, 0, 1.75, zc + 0.2, 1.5, 4);
    for (const s of [-1, 1]) { const A = new Kit(); A.box(0.18, 0.18, 0.16, '#ffffff', s * 0.95, 2.4, zc - 4.3); A.box(0.18, 0.18, 0.16, '#ffffff', s * 0.95, 2.4, zc - 0.1); this.root.add(A.mesh(s < 0 ? this.sirA : this.sirB)); }
    this.root.add(k.mesh(this.VC));
    const gm = gl.mesh(this.glass); gm.castShadow = false; gm.renderOrder = 2; this.root.add(gm);
    this.root.add(hl.mesh(this.head)); this.root.add(tl.mesh(this.tail));
    const tex = decal(512, 256, (c, W, H) => {
      c.fillStyle = '#2a6fd6'; c.save(); c.translate(90, 128); for (let i = 0; i < 3; i++) { c.rotate(Math.PI / 3); c.fillRect(-16, -62, 32, 124); } c.restore();
      c.fillStyle = '#ffffff'; c.fillRect(86, 90, 8, 76); c.beginPath(); c.arc(90, 92, 9, 0, 7); c.fill();
      c.font = '900 70px system-ui'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#e0281e'; c.fillText('MENTŐK', 168, 132);
    });
    this.root.add(planes(tex, [[2.6, 1.3, 1.112, 1.35, zc - 2.3, Math.PI / 2], [2.6, 1.3, -1.112, 1.35, zc - 2.3, -Math.PI / 2]]));
    this.addWheels(wheelGeo(D.wr, D.ww, '#d9dce0', false), this.VC);
  }

  // ---------- markoló ----------
  buildDigger() {
    const D = this.D, k = new Kit(), gl = new Kit(), hl = new Kit(), tl = new Kit();
    const yl = '#f2b705', yd = '#c98f00', dk = '#2a2b2f', gr = '#4a4d54', ch = '#b9bdc4', bk = '#1c1d20';
    const G = -(D.wr + D.L0 - this.sag); // a talaj szintje helyi koordinátában
    this.beacon = new THREE.MeshStandardMaterial({ color: '#ff9a2a', emissive: '#ff7a00', emissiveIntensity: 0.15, flatShading: true });
    // lánctalpak: stadion alakú lánc, oldalt keret, rajta bordák; a hajtó- és a feszítőkerék forog
    const z0 = -1.5, z1 = 1.5, yb = G, yt = G + 0.8, yc = (yb + yt) / 2, rr = (yt - yb) / 2;
    const stad = (r, a, b) => { const p = []; for (let i = 0; i <= 6; i++) { const t = -Math.PI / 2 + i / 6 * Math.PI; p.push([b + Math.cos(t) * r, yc + Math.sin(t) * r]); } for (let i = 0; i <= 6; i++) { const t = Math.PI / 2 + i / 6 * Math.PI; p.push([a + Math.cos(t) * r, yc + Math.sin(t) * r]); } return p; };
    this.rollers = [];
    for (const s of [-1, 1]) {
      const x = s * D.track / 2, out = x + s * D.ww / 2;
      k.side(stad(rr, z0, z1), D.ww, dk, x + D.ww / 2);
      k.side(stad(rr - 0.14, z0 + 0.15, z1 - 0.15), 0.05, gr, s > 0 ? out + 0.05 : out);
      for (let i = 0; i <= 14; i++) { const z = z0 + (z1 - z0) * i / 14; k.box(D.ww + 0.03, 0.06, 0.09, bk, x, yt + 0.01, z); k.box(D.ww + 0.03, 0.06, 0.09, bk, x, yb + 0.03, z); }
      for (const [z, r] of [[z0, rr - 0.08], [z1, rr - 0.12]]) {
        const rk = new Kit(); rk.cyl(r, r, 0.08, 10, gr, 0, 0, 0, 0, 0, Math.PI / 2);
        for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; rk.box(0.09, r * 1.6, 0.1, ch, 0, 0, 0, a); }
        rk.cyl(0.08, 0.08, 0.1, 6, ch, 0, 0, 0, 0, 0, Math.PI / 2);
        const m = rk.mesh(this.VC); m.position.set(out + s * 0.07, yc, z); m.userData.r = r; this.root.add(m); this.rollers.push(m);
      }
    }
    k.box(1.5, 0.35, 2.4, gr, 0, G + 0.45, 0);
    k.cyl(0.95, 0.95, 0.2, 14, dk, 0, G + 0.85, 0);
    // forgó felépítmény
    const hb = G + 0.95;
    k.box(2.5, 0.85, 3.0, yl, 0, hb + 0.425, -0.2);
    k.box(2.5, 0.8, 0.5, yd, 0, hb + 0.45, -1.95); k.cyl(0.4, 0.4, 2.44, 8, yd, 0, hb + 0.45, -2.1, 0, 0, Math.PI / 2);
    k.box(1.35, 0.45, 1.75, yl, -0.55, hb + 1.07, -0.8);
    k.cyl(0.07, 0.07, 0.7, 6, dk, -0.9, hb + 1.55, -0.45); k.cyl(0.09, 0.07, 0.08, 6, dk, -0.9, hb + 1.92, -0.45);
    for (const z of [-1.55, -0.05]) k.box(0.05, 0.35, 0.05, ch, -1.15, hb + 1.45, z);
    k.box(0.05, 0.05, 1.55, ch, -1.15, hb + 1.62, -0.8);
    // fülke (bal elöl)
    const cx0 = 0.18, cx1 = 1.18, cz0 = 0.0, cz1 = 1.3, cy0 = hb + 0.85, cy1 = hb + 2.5, cxm = (cx0 + cx1) / 2, czm = (cz0 + cz1) / 2;
    k.box(cx1 - cx0, 0.32, cz1 - cz0, yl, cxm, cy0 + 0.16, czm);
    for (const [x, z] of [[cx0, cz0], [cx1, cz0], [cx0, cz1], [cx1, cz1]]) k.box(0.08, cy1 - cy0, 0.08, yl, x, (cy0 + cy1) / 2, z);
    k.box(cx1 - cx0 + 0.12, 0.1, cz1 - cz0 + 0.22, yl, cxm, cy1, czm + 0.05);
    k.box(cx1 - cx0, 0.5, 0.06, yl, cxm, cy1 - 0.25, cz0);
    gl.box(cx1 - cx0 - 0.06, cy1 - cy0 - 0.4, 0.03, '#ffffff', cxm, (cy0 + 0.32 + cy1) / 2, cz1);
    for (const x of [cx0, cx1]) gl.box(0.03, cy1 - cy0 - 0.4, cz1 - cz0 - 0.06, '#ffffff', x, (cy0 + 0.32 + cy1) / 2, czm);
    gl.box(cx1 - cx0 - 0.06, cy1 - cy0 - 0.9, 0.03, '#ffffff', cxm, cy0 + 0.32 + (cy1 - cy0 - 0.9) / 2, cz0);
    // ülés, botkormányok
    k.box(0.5, 0.18, 0.5, '#3b3a40', cxm, cy0 + 0.42, czm - 0.05); k.box(0.5, 0.6, 0.12, '#3b3a40', cxm, cy0 + 0.75, czm - 0.33);
    for (const s of [-1, 1]) { k.box(0.12, 0.3, 0.3, dk, cxm + s * 0.33, cy0 + 0.45, czm + 0.15); k.cyl(0.025, 0.025, 0.25, 5, dk, cxm + s * 0.33, cy0 + 0.72, czm + 0.2); }
    // villogó a tetőn, munkalámpák
    { const B = new Kit(); B.cyl(0.09, 0.12, 0.18, 8, '#ffffff', cx0 + 0.25, cy1 + 0.14, cz0 + 0.2); this.root.add(B.mesh(this.beacon)); }
    hl.box(0.22, 0.14, 0.05, '#ffffff', cx1 - 0.2, cy1 - 0.12, cz1 + 0.06); hl.box(0.22, 0.14, 0.05, '#ffffff', -0.9, hb + 0.6, 1.31);
    for (const s of [-1, 1]) tl.box(0.18, 0.12, 0.05, '#ffffff', s * 0.95, hb + 0.6, -2.21);
    this.root.add(k.mesh(this.VC));
    const gm = gl.mesh(this.glass); gm.castShadow = false; gm.renderOrder = 2; this.root.add(gm);
    this.root.add(hl.mesh(this.head)); this.root.add(tl.mesh(this.tail));
    // gém → kar → kanál: egymásba ágyazott csoportok
    const boom = new THREE.Group(); boom.position.set(-0.3, hb + 0.55, 1.3); this.root.add(boom);
    const b = new Kit();
    b.slab(yl, 0, -0.15, 0, 2.0, 1.0, 0.42, 0.5); b.slab(yl, 0, 1.9, 1.02, 3.4, 0.55, 0.42, 0.45);
    b.cyl(0.13, 0.13, 0.56, 8, ch, 0, 0, 0, 0, 0, Math.PI / 2); b.cyl(0.12, 0.12, 0.5, 8, ch, 0, 0.55, 3.4, 0, 0, Math.PI / 2);
    b.slab(ch, 0, 0.15, -0.42, 1.45, 0.42, 0.15, 0.15); b.slab(dk, 0, 0.15, -0.42, 0.8, 0.0, 0.2, 0.2);
    b.slab(ch, 0, 1.8, 1.32, 3.05, 1.08, 0.13, 0.13); b.slab(dk, 0, 1.8, 1.32, 2.4, 1.24, 0.18, 0.18);
    hl.box(0.2, 0.14, 0.05, '#ffffff', 0, 1.25, 1.85); { const h2 = new Kit(); h2.box(0.2, 0.14, 0.05, '#ffffff', 0, 1.28, 1.9); boom.add(h2.mesh(this.head)); }
    boom.add(b.mesh(this.VC));
    const stick = new THREE.Group(); stick.position.set(0, 0.55, 3.4); boom.add(stick);
    const sk = new Kit();
    sk.slab(yl, 0, -0.1, 0.4, 0.15, -1.75, 0.34, 0.38);
    sk.slab(ch, 0, 0.25, 0.3, 0.3, -1.3, 0.11, 0.11); sk.slab(dk, 0, 0.25, 0.3, 0.27, -0.35, 0.16, 0.16);
    sk.cyl(0.1, 0.1, 0.42, 8, ch, 0, -1.75, 0.15, 0, 0, Math.PI / 2);
    stick.add(sk.mesh(this.VC));
    const bucket = new THREE.Group(); bucket.position.set(0, -1.75, 0.15); stick.add(bucket);
    const bu = new Kit();
    bu.side([[0.1, 0.12], [0.32, -0.25], [0.24, -0.66], [-0.05, -0.86], [-0.46, -0.8], [-0.2, -0.45], [-0.08, -0.06]], 0.86, dk, 0.43);
    for (let i = 0; i < 4; i++) bu.box(0.09, 0.07, 0.2, ch, -0.3 + i * 0.2, -0.8, -0.52, 0, 0, 0);
    bucket.add(bu.mesh(this.VC));
    const dirt = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), new THREE.MeshStandardMaterial({ color: '#7a5a3a', flatShading: true, roughness: 1 }));
    dirt.scale.set(1.2, 0.75, 1); dirt.position.set(0, -0.42, -0.12); dirt.visible = false; dirt.castShadow = true; bucket.add(dirt);
    this.arm = { boom, stick, bucket, dirt, tip: new THREE.Vector3() };
    this.armA = [...DIG_REST]; this.digT = -1;
  }
  // kotrás: egy teljes mozdulatsor (le, merít, emel, ürít, vissza)
  dig() { if (this.digT < 0) { this.digT = 0; this.events.push({ type: 'digStart' }); } }
  poseArm(dt) {
    const A = this.arm, a = this.armA;
    let tgt = DIG_REST;
    if (this.digT >= 0) {
      const t0 = this.digT; this.digT += dt;
      const t = this.digT; let i = 0; while (i < DIG_KEYS.length - 1 && DIG_KEYS[i + 1][0] <= t) i++;
      if (i >= DIG_KEYS.length - 1) { this.digT = -1; tgt = DIG_REST; }
      else { const [ta, ...ka] = DIG_KEYS[i], [tb, ...kb] = DIG_KEYS[i + 1], u = (t - ta) / (tb - ta), e = u * u * (3 - 2 * u); tgt = ka.map((v, j) => v + (kb[j] - v) * e); }
      const cross = (x) => t0 < x && t >= x;
      if (cross(1.25)) { A.dirt.visible = true; this.events.push({ type: 'dig', at: 'scoop' }); }
      if (cross(3.05)) { A.dirt.visible = false; this.events.push({ type: 'dig', at: 'dump' }); }
      if (this.digT < 0) A.dirt.visible = false;
    }
    for (let j = 0; j < 3; j++) a[j] = dt > 0 ? damp(a[j], tgt[j], 14, dt) : tgt[j];
    A.boom.rotation.x = a[0]; A.stick.rotation.x = a[1]; A.bucket.rotation.x = a[2];
  }
  bucketTip(out) { this.arm.bucket.updateMatrixWorld(true); return this.arm.bucket.localToWorld(out.set(-0.2, -0.75, -0.3)); }
}
// a kar szögei: gém, kar (a gémhez képest), kanál (a karhoz képest)
const DIG_REST = [-0.25, 0.45, 0.55];
const DIG_KEYS = [[0, ...DIG_REST], [0.85, 0.06, -0.35, -0.7], [1.75, 0.12, 0.5, 0.95], [2.6, -0.62, 0.55, 0.95], [3.3, -0.55, 0.05, -0.95], [4.2, ...DIG_REST]];
