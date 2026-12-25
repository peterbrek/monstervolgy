import * as THREE from 'three';
import { makeNoise2D, fbm, mulberry32, hash2, clamp, lerp, smoothstep } from './noise.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeTreeAssets } from './trees.js';
import { SKY_GLSL } from './atmos.js';

// A völgy: dombok, erdők, tó, kisváros, országút, tereppálya, ugratópark.
export const SIZE = 800, HALF = 400, SEG = 320, CELL = SIZE / SEG, G = SEG + 1;
export const WATER = -1.1;
// a pálya széle: a jármű és a gyalogos eddig mehet. Innen kifelé a völgy lankás dombokban folytatódik (csak látvány),
// a hegyek messze, a láthatáron vannak, így nem zárják be a völgyet.
export const EDGE = 358, HILL0 = 342, RIM = EDGE + 0.4; // RIM: az alacsony fakerítés vonala
export const SUN_DIR = new THREE.Vector3(0.55, 0.64, 0.42).normalize();
export const HOME = { x: -60, z: 62, r: 44 };
export const HOUSE = { x: -74, z: 52 };
export const GARAGE = { x: -51, z: 52, w: 11, d: 11 };
export const HELIPAD = { x: -58, z: 26, r: 9, y: 0, top: 0.12 }; // helikopter-leszálló a ház mellett (északra) // a régi garázs helye: itt parkol a markoló
export const TOWN = { x0: 20, x1: 300, z0: -190, z1: -20, y: 1.0 };
export const XL = [40, 100, 160, 220, 280], ZL = [-170, -110, -50];
export const RW = 5, SW = 3.5, CURB = 0.14;
// Dínópark a völgy nyugati részén (a régi ugratópark és tereppálya helyén): kerítéssel körbevett terület, egy kapuval a ház felől
export const DINOPARK = { x0: -328, x1: -110, z0: -262, z1: 130 };
// a dínók kedvenc helyei (tisztások az erdőben): faj, közép, sugár
export const DINO_ZONES = [
  { k: 'brachio', x: -240, z: -70, r: 42 }, { k: 'trex', x: -226, z: -180, r: 30 }, { k: 'trike', x: -196, z: 40, r: 28 },
  { k: 'stego', x: -262, z: 30, r: 24 }, { k: 'para', x: -180, z: -120, r: 26 }, { k: 'ankylo', x: -268, z: -130, r: 22 }, { k: 'raptor', x: -200, z: -20, r: 22 },
];
export const LAKE = { x: 175, z: 152, r: 55 };
export const REG = {
  hill: { x: -35, z: -288, r: 100, h: 14 },
  rocks: { x: 312, z: 62, r: 62 },
  forW: { x: -305, z: 40, r: 95 }, forS: { x: 30, z: 262, r: 118 }, forNE: { x: 318, z: -300, r: 82 }, forC: { x: 62, z: 118, r: 42 },
  beach: { x: 176, z: 96 },
};
export const SPAWN = {
  monster: { x: -44, z: 77, yaw: Math.PI / 2 },
  police: { x: 192, z: -66, yaw: 0 },
  fire: { x: 250, z: -67, yaw: 0 },
  ambulance: { x: 130, z: -126, yaw: 0 },
  digger: { x: -51, z: 50, yaw: 0 },
  heli: { x: -58, z: 26, yaw: Math.PI },
  train: { x: 190, z: -220, yaw: Math.PI / 2 },
};
// vasút: lekerekített sarkú kör a völgyben (sarok x, z, ív sugara); a városon kívül keresztezi az utat (sorompó)
const RAIL_POLY = [[-12, -220, 55], [318, -220, 55], [318, 262, 70], [-12, 262, 60]];
// megálló a város északi szélén: peron a sín déli oldalán, mögötte állomásépület és tér
export const STATION = { x0: 115, x1: 215, zc: -220, pz0: -218.25, pz1: -210, top: TOWN.y + 0.5 };
const STN_FLAT = { x0: 92, x1: 238, z0: -230, z1: -186 };
export const RAIL_TOP = 0.6; // a sínkorona a sínprofil fölött
function filletLoop(P, step = 3) {
  const out = [], n = P.length;
  for (let i = 0; i < n; i++) {
    const [x, z, r] = P[i], [px, pz] = P[(i + n - 1) % n], [nx, nz] = P[(i + 1) % n];
    const l1 = Math.hypot(x - px, z - pz), l2 = Math.hypot(nx - x, nz - z), d1 = [(x - px) / l1, (z - pz) / l1], d2 = [(nx - x) / l2, (nz - z) / l2];
    const cx = x - d1[0] * r + d2[0] * r, cz = z - d1[1] * r + d2[1] * r;
    const a0 = Math.atan2(-d2[1], -d2[0]), a1 = Math.atan2(d1[1], d1[0]);
    let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    const na = Math.max(3, Math.ceil(Math.abs(da) * r / step));
    for (let k = 0; k <= na; k++) { const a = a0 + da * k / na; out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
    const [qx, qz, qr] = P[(i + 1) % n], ex = x + d2[0] * r, ez = z + d2[1] * r, sx = qx - d2[0] * qr, sz = qz - d2[1] * qr;
    const L = Math.hypot(sx - ex, sz - ez), ns = Math.floor(L / step);
    for (let k = 1; k < ns; k++) out.push([ex + (sx - ex) * k / ns, ez + (sz - ez) * k / ns]);
  }
  return out;
}
export const WORLD_VERSION = 1;
const ROAD_A = [[-51, 74], [-50, 86], [-22, 90], [6, 78], [24, 46], [34, 10], [40, -20]];
const ROAD_B = [[160, -20], [161, 12], [168, 52], [176, 84]];
// a park útja: körút a park belsejében, és bekötőút a háztól a kapun át
const PARK_LOOP = [[-136, 66], [-170, 96], [-224, 104], [-274, 82], [-302, 30], [-304, -42], [-298, -112], [-278, -178], [-238, -226], [-186, -238], [-146, -214], [-130, -156], [-146, -98], [-166, -40], [-152, 18]];
const PARK_SPUR = [[-52, 77], [-72, 75], [-96, 70], [-112, 68], [-130, 66]];

// valósághű talaj- és növényszínek (fényképek alapján: a fű tompa olajzöld, a föld és a homok szürkésbarna)
const COL = {
  grassA: new THREE.Color('#56692f'), grassB: new THREE.Color('#74803c'), dry: new THREE.Color('#978a57'),
  forest: new THREE.Color('#47542f'), dirt: new THREE.Color('#8b6f50'), dirt2: new THREE.Color('#7a6146'), dirtL: new THREE.Color('#a68d6a'),
  sand: new THREE.Color('#c9b48c'), jungle: new THREE.Color('#48632d'), mud: new THREE.Color('#6d5f48'), lakeDeep: new THREE.Color('#2e4a4c'), rock: new THREE.Color('#7a7772'),
  rock2: new THREE.Color('#948f87'), snow: new THREE.Color('#eceff3'), gravel: new THREE.Color('#8c877e'), town: new THREE.Color('#7a7f6b'), yard: new THREE.Color('#928a7b'),
};

const nA = makeNoise2D(11), nB = makeNoise2D(23), nC = makeNoise2D(37), nD = makeNoise2D(53), nE = makeNoise2D(71);
const dist = (x, z, p) => Math.hypot(x - p.x, z - p.z);
export const rectMask = (x, z, r, blend) => smoothstep(-blend, 0, x - r.x0) * smoothstep(-blend, 0, r.x1 - x) * smoothstep(-blend, 0, z - r.z0) * smoothstep(-blend, 0, r.z1 - z);
export const inRect = (x, z, r, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;

// Távolságmező egy görbéhez 2 m-es rácson (a legközelebbi pont sorszámával)
class Field {
  constructor(pts, reach) {
    const N = this.N = SIZE / 2;
    this.d = new Float32Array(N * N).fill(999); this.k = new Int32Array(N * N).fill(-1);
    const rc = Math.ceil(reach / 2);
    pts.forEach((p, k) => {
      const ci = Math.floor((p.x + HALF) / 2), cj = Math.floor((p.z + HALF) / 2);
      for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
        const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const cx = -HALF + (i + 0.5) * 2, cz = -HALF + (j + 0.5) * 2;
        const d = Math.hypot(cx - p.x, cz - p.z); const q = j * N + i;
        if (d < this.d[q]) { this.d[q] = d; this.k[q] = k; }
      }
    });
  }
  idx(x, z) { const i = Math.floor((x + HALF) / 2), j = Math.floor((z + HALF) / 2); return i < 0 || j < 0 || i >= this.N || j >= this.N ? -1 : j * this.N + i; }
  at(x, z) { const q = this.idx(x, z); return q < 0 ? 999 : this.d[q]; }
  kAt(x, z) { const q = this.idx(x, z); return q < 0 ? -1 : this.k[q]; }
}

// Görbe (út, pálya): 1 m-es pontok, magassági profil, pontos legközelebbi pont
class Ribbon {
  constructor(ctrl, closed, reach) {
    const V = (x, z) => new THREE.Vector3(x, 0, z);
    this.curve = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => V(x, z)), closed, 'centripetal');
    this.len = this.curve.getLength(); this.closed = closed;
    this.pts = this.curve.getSpacedPoints(Math.max(2, Math.round(this.len)));
    if (closed) this.pts.pop();
    this.n = this.pts.length; this.step = this.len / (closed ? this.n : this.n - 1);
    this.field = new Field(this.pts, reach);
    this.prof = new Float32Array(this.n);
  }
  P(k) { const n = this.n; return this.pts[this.closed ? ((k % n) + n) % n : clamp(k, 0, n - 1)]; }
  // pontos távolság és paraméter (s méterben) a 2 m-es mező alapján
  near(x, z) {
    const k = this.field.kAt(x, z); if (k < 0) return null;
    let best = { d: 999, s: 0, side: 0 };
    for (const a of [k - 1, k]) {
      if (!this.closed && (a < 0 || a + 1 >= this.n)) continue;
      const A = this.P(a), B = this.P(a + 1), ex = B.x - A.x, ez = B.z - A.z, L2 = ex * ex + ez * ez || 1;
      const t = clamp(((x - A.x) * ex + (z - A.z) * ez) / L2, 0, 1), px = A.x + ex * t, pz = A.z + ez * t, d = Math.hypot(x - px, z - pz);
      if (d < best.d) best = { d, s: (a + t) * this.step, side: Math.sign((x - A.x) * ez - (z - A.z) * ex) };
    }
    return best;
  }
  profAt(s) { const f = s / this.step, i = Math.floor(f), t = f - i; const a = this.prof[this.closed ? ((i % this.n) + this.n) % this.n : clamp(i, 0, this.n - 1)], b = this.prof[this.closed ? (((i + 1) % this.n) + this.n) % this.n : clamp(i + 1, 0, this.n - 1)]; return a + (b - a) * t; }
  pointAt(s) { const u = this.closed ? (((s / this.len) % 1) + 1) % 1 : clamp(s / this.len, 0, 1); return this.curve.getPointAt(u); }
  tangentAt(s) { const u = this.closed ? (((s / this.len) % 1) + 1) % 1 : clamp(s / this.len, 0, 1); return this.curve.getTangentAt(u); }
  // pozíció, profil-magasság és irány (érintő) az s pontban, a sűrű pontok között lineárisan
  frameAt(s, o = {}) {
    const n = this.n, f = s / this.step, i = Math.floor(f), t = f - i;
    const A = this.P(i), B = this.P(i + 1), A0 = this.P(i - 1), B1 = this.P(i + 2);
    o.x = A.x + (B.x - A.x) * t; o.z = A.z + (B.z - A.z) * t; o.y = this.profAt(s);
    const tx = (B.x - A0.x) * (1 - t) + (B1.x - A.x) * t, tz = (B.z - A0.z) * (1 - t) + (B1.z - A.z) * t, l = Math.hypot(tx, tz) || 1;
    o.tx = tx / l; o.tz = tz / l; void n; return o;
  }
  smoothProfile(fn, win) {
    const raw = this.pts.map((p) => fn(p.x, p.z)), n = this.n, w = Math.max(1, Math.round(win / this.step));
    for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -w; k <= w; k++) { const j = this.closed ? ((i + k) % n + n) % n : clamp(i + k, 0, n - 1); s += raw[j]; c++; } this.prof[i] = s / c; }
  }
}

// rámpa-profil (magasság az alap fölött); u a haladás iránya, v oldalt
const BS = 2.1, SS = 1.05;
const sm = (t) => t * t * (3 - 2 * t);
function rampProfile(r, u) {
  const H = r.H;
  if (r.type === 'kicker') { if (u < 0) return -1; if (u <= r.L) return H * (u / r.L) * (u / r.L); const b = H - (u - r.L) * BS; return b > 0 ? b : -1; }
  if (r.type === 'land') { if (u < -H / BS) return -1; if (u < 0) return H + u * BS; if (u <= r.L) return H * (1 - sm(u / r.L)); return -1; }
  if (r.type === 'table') {
    if (u < 0) return -1; if (u <= r.L1) return H * Math.pow(u / r.L1, 1.35);
    if (u <= r.L1 + r.L2) return H; const t = (u - r.L1 - r.L2) / r.L3; return t <= 1 ? H * (1 - sm(t)) : -1;
  }
  return -1;
}
export function rampHeight(r, x, z) {
  const dx = x - r.x, dz = z - r.z;
  if (Math.abs(dx) > r.R || Math.abs(dz) > r.R) return -1;
  if (r.type === 'mound') { const d = Math.hypot(dx, dz); if (d >= r.Rm) return -1; const c = Math.cos(Math.PI / 2 * d / r.Rm); return r.H * c * c; }
  const s = Math.sin(r.yaw), c = Math.cos(r.yaw), u = dx * s + dz * c, v = dx * c - dz * s;
  const p = rampProfile(r, u); if (p < 0) return -1;
  const av = Math.abs(v); if (av <= r.w) return p;
  const h = p - (av - r.w) * SS; return h > 0 ? h : -1;
}

export class World {
  constructor(scene, quality) {
    this.scene = scene; this.quality = quality;
    this.group = new THREE.Group(); scene.add(this.group);
    this.circles = new Map(); this.boxes = []; this.ramps = [];
    this.buildCurves();
    this.buildHeights();
    this.buildRamps();
    this.buildGrids();
    this.buildTerrain();
    this.buildOuter();
    this.buildWater();
    this.buildSky();
  }

  // ---------- görbék ----------
  buildCurves() {
    this.roadA = new Ribbon(ROAD_A, false, 16);
    this.roadB = new Ribbon(ROAD_B, false, 16);
    this.parkLoop = new Ribbon(PARK_LOOP, true, 16);
    this.parkSpur = new Ribbon(PARK_SPUR, false, 16);
    this.roads = [this.roadA, this.roadB, this.parkLoop, this.parkSpur];
    const base = (x, z) => this.baseHeight(x, z);
    this.roadA.smoothProfile(base, 18); this.roadB.smoothProfile(base, 18); this.parkLoop.smoothProfile(base, 24); this.parkSpur.smoothProfile(base, 18);
    // a bekötőút a körúthoz simul
    { const S = this.parkSpur, L = this.parkLoop, e = S.pts[S.n - 1], q = L.near(e.x, e.z), py = q ? L.profAt(q.s) : S.prof[S.n - 1];
      for (let i = 0; i < S.n; i++) { const d = (S.n - 1 - i) * S.step; if (d < 24) S.prof[i] = lerp(py, S.prof[i], smoothstep(4, 24, d)); } }
    // a kapu: ahol a bekötőút átmegy a park keleti kerítésén
    { const S = this.parkSpur; let bi = 0; for (let i = 0; i < S.n; i++) if (Math.abs(S.pts[i].x - DINOPARK.x1) < Math.abs(S.pts[bi].x - DINOPARK.x1)) bi = i;
      const f = S.frameAt(bi * S.step); this.dinoGate = { x: DINOPARK.x1, z: f.z, tx: f.tx, tz: f.tz }; }
    // vasút: hosszú ablakkal simított profil (enyhe emelkedők), a megállóban vízszintes, a város szintjén
    this.rail = new Ribbon(filletLoop(RAIL_POLY), true, 18);
    this.rail.smoothProfile(base, 60);
    { const R = this.rail; for (let i = 0; i < R.n; i++) { const p = R.pts[i]; R.prof[i] = Math.max(WATER + 1.5, lerp(R.prof[i], TOWN.y, rectMask(p.x, p.z, STN_FLAT, 50))); } }
    // a sorompós átkelő: ahol a vasút keresztezi a ház felé vezető utat; az út profilja ott a sínhez igazodik
    { const R = this.rail, A = this.roadA; let best = null;
      for (let i = 0; i < R.n; i++) { const p = R.pts[i], q = A.near(p.x, p.z); if (q && (!best || q.d < best.d)) best = { d: q.d, s: i * R.step, rs: q.s }; }
      const f = R.frameAt(best.s), ra = A.frameAt(best.rs);
      this.xing = { s: best.s, rs: best.rs, x: f.x, z: f.z, y: f.y, tx: f.tx, tz: f.tz, rtx: ra.tx, rtz: ra.tz };
      for (let i = 0; i < A.n; i++) { const ds = Math.abs(i * A.step - best.rs); if (ds < 30) A.prof[i] = lerp(f.y, A.prof[i], smoothstep(6, 30, ds)); } }
  }
  roadDist(x, z) { let d = 1e9; for (const R of this.roads) { const v = R.field.at(x, z); if (v < d) d = v; } return d; }
  railDist(x, z) { return this.rail.field.at(x, z); }
  // a park területén belül (0..1, a széle felé elhalványul)
  parkMask(x, z, m = 0) { return rectMask(x, z, DINOPARK, m); }
  inPark(x, z, pad = 0) { return inRect(x, z, DINOPARK, -pad); }
  // távolság a kerítéstől (a park négy oldalától)
  fenceDist(x, z) { const P = DINOPARK; const dx = Math.max(P.x0 - x, x - P.x1, 0), dz = Math.max(P.z0 - z, z - P.z1, 0); if (dx > 0 || dz > 0) return Math.hypot(dx, dz); return Math.min(x - P.x0, P.x1 - x, z - P.z0, P.z1 - z); }

  baseHeight(x, z) {
    const h0 = fbm(nA, x * 0.0042, z * 0.0042, 4) * 7; // lankás dombok
    let h = 1.2 + (h0 > 0 ? h0 : h0 * 0.15) + fbm(nB, x * 0.02, z * 0.02, 3) * 1.3;
    const de = Math.max(Math.abs(x), Math.abs(z));
    if (this._oldRim) { const m = smoothstep(348, 396, de); h += m * (40 + 22 * nC(x * 0.013, z * 0.013)) + m * m * 18 + m * 5 * nE(x * 0.05, z * 0.05); } // csak a faültetéshez, lásd plantTrees
    else if (de > HILL0) h += smoothstep(HILL0, 540, de) * (16 + 13 * nC(x * 0.006 + 3, z * 0.006 - 7));
    // nagy domb (kilátóval)
    const dh = dist(x, z, REG.hill);
    if (dh < REG.hill.r) { const c = Math.cos(Math.PI / 2 * dh / REG.hill.r); h += REG.hill.h * c * c + 2.5 * nE(x * 0.04, z * 0.04) * c; }
    // sziklás dombság
    const dr = dist(x, z, REG.rocks);
    if (dr < REG.rocks.r) h += (1 - smoothstep(REG.rocks.r * 0.3, REG.rocks.r, dr)) * (3 + 2.2 * nE(x * 0.035, z * 0.035) + 1.2 * nB(x * 0.1, z * 0.1));
    // tó
    const dl0 = dist(x, z, LAKE);
    h = lerp(Math.min(h, 1.0), h, smoothstep(LAKE.r + 22, LAKE.r + 80, dl0));
    const dl = dl0 + nD(x * 0.03, z * 0.03) * 6;
    h = lerp(-4.2, h, smoothstep(LAKE.r * 0.35, LAKE.r + 22, dl));
    h -= 8 * (1 - smoothstep(LAKE.r * 0.2, LAKE.r * 0.85, dl)); // a tó közepe mély (búvárkodás, bálna); a partvonal nem változik
    // sík részek: otthon, kisváros
    h = lerp(0, h, smoothstep(HOME.r, HOME.r + 40, dist(x, z, HOME)));
    h = lerp(h, TOWN.y, rectMask(x, z, TOWN, 34));
    return h;
  }

  rawHeight(x, z) {
    let h = this.baseHeight(x, z);
    // utak: sima profil, enyhe töltés
    for (const R of this.roads) {
      const q = R.near(x, z); if (!q || q.d > RW + 9) continue;
      h = lerp(R.profAt(q.s) + 0.05, h, smoothstep(RW + 0.8, RW + 9, q.d));
    }
    const qr = this.rail.near(x, z);
    if (qr && qr.d < 16) {
      const p = this.rail.profAt(qr.s);
      h = lerp(p, h, smoothstep(3.4, 15, qr.d));
      const X = this.xing;
      if (X && Math.abs(qr.s - X.s) < 30) { const rq = this.roadA.near(x, z); if (rq && rq.d < RW + 2) h = Math.max(h, p + 0.5 * (1 - smoothstep(2.5, 9, qr.d)) * (1 - smoothstep(RW, RW + 2, rq.d))); }
    }
    h = lerp(h, TOWN.y, rectMask(x, z, STN_FLAT, 16));
    { const dp = dist(x, z, HELIPAD); if (dp < HELIPAD.r + 12) h = lerp(HELIPAD.y, h, smoothstep(HELIPAD.r + 1, HELIPAD.r + 12, dp)); }
    return h;
  }

  buildHeights() {
    this.H = new Float32Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++)
      this.H[j * G + i] = this.rawHeight(-HALF + i * CELL, -HALF + j * CELL);
    this.hillTop = { x: REG.hill.x, z: REG.hill.z, y: this.heightAt(REG.hill.x, REG.hill.z) };
  }

  heightAt(x, z) {
    const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
    let i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0) i = 0; if (j < 0) j = 0; if (i > SEG - 1) i = SEG - 1; if (j > SEG - 1) j = SEG - 1;
    const u = clamp(fx - i, 0, 1), v = clamp(fz - j, 0, 1), H = this.H;
    const h00 = H[j * G + i], h10 = H[j * G + i + 1], h01 = H[(j + 1) * G + i], h11 = H[(j + 1) * G + i + 1];
    if (u + v <= 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
    return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }
  slopeAt(x, z) {
    const e = 1.5;
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z), dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return Math.hypot(dx, dz) / (2 * e);
  }
  inTown(x, z, m = 0) { return inRect(x, z, TOWN, m); }
  onStreet(x, z) {
    if (!inRect(x, z, TOWN, -0.01)) return false;
    for (const xl of XL) if (Math.abs(x - xl) < RW && z > ZL[0] - RW && z < (xl === 40 || xl === 160 ? TOWN.z1 + 0.5 : ZL[2] + RW)) return true;
    for (const zl of ZL) if (Math.abs(z - zl) < RW && x > XL[0] - RW && x < XL[4] + RW) return true;
    return false;
  }
  // a járművek és a gyalogos talaja: terep + járdaszegély + rámpák
  groundAt(x, z) {
    let h = this.heightAt(x, z);
    if (x > TOWN.x0 && x < TOWN.x1 && z > TOWN.z0 && z < TOWN.z1) h = this.onStreet(x, z) ? Math.max(h, TOWN.y + 0.02) : Math.max(h, TOWN.y + CURB);
    for (const r of this.ramps) { const rh = rampHeight(r, x, z); if (rh > 0 && r.base + rh > h) h = r.base + rh; }
    if (this.rail.field.at(x, z) < 2.7) {
      const qr = this.rail.near(x, z);
      if (qr && qr.d < 2.7) {
        let b = 0.42 * (1 - smoothstep(1.8, 2.7, qr.d));
        if (Math.abs(qr.s - this.xing.s) < 12 && this.roadA.field.at(x, z) < RW + 0.6) b = 0.55;
        h = Math.max(h, this.rail.profAt(qr.s) + b);
      }
    }
    const S = STATION; if (x > S.x0 && x < S.x1 && z > S.pz0 && z < S.pz1) h = Math.max(h, S.top);
    if (Math.abs(x - HELIPAD.x) < HELIPAD.r && Math.abs(z - HELIPAD.z) < HELIPAD.r && dist(x, z, HELIPAD) < HELIPAD.r) h = Math.max(h, HELIPAD.top);
    return h;
  }
  onRamp(x, z) { for (const r of this.ramps) if (rampHeight(r, x, z) > 0.05) return r; return null; }
  surfaceAt(x, z) {
    if (this.inTown(x, z)) return this.onStreet(x, z) ? 'asphalt' : 'pave';
    if (dist(x, z, HELIPAD) < HELIPAD.r) return 'pave';
    const h = this.heightAt(x, z);
    if (h < WATER - 0.05) return 'water';
    if (this.roadDist(x, z) < RW) return 'asphalt';
    if (this.onRamp(x, z) || this.railDist(x, z) < 2.5) return 'dirt';
    if (inRect(x, z, STN_FLAT, -4)) return 'pave';
    if (h < WATER + 0.8) return 'sand';
    return 'grass';
  }
  forestAt(x, z) {
    let f = smoothstep(0.1, 0.36, fbm(nD, x * 0.007 + 40, z * 0.007 - 20, 3)) * 0.5;
    for (const k of ['forW', 'forS', 'forNE', 'forC']) { const R = REG[k]; f += 0.95 * (1 - smoothstep(R.r * 0.45, R.r, dist(x, z, R))); }
    const dh = dist(x, z, REG.hill); f += 0.45 * (1 - smoothstep(30, REG.hill.r, dh)) * smoothstep(18, 34, dh);
    f = clamp(f, 0, 1);
    f *= smoothstep(HOME.r + 10, HOME.r + 40, dist(x, z, HOME));
    f *= 1 - rectMask(x, z, TOWN, 24);
    f *= smoothstep(LAKE.r + 4, LAKE.r + 18, dist(x, z, LAKE));
    // a dínóparkban sűrűbb dzsungel, de a dínók kedvenc helyein tisztás, a kerítés mentén szabad sáv
    const pm = rectMask(x, z, DINOPARK, 30); if (pm > 0) { f = lerp(f, Math.max(f, 0.55 + 0.35 * smoothstep(-0.2, 0.4, nD(x * 0.02, z * 0.02))), pm); for (const Z of DINO_ZONES) f *= smoothstep(Z.r * 0.75, Z.r + 14, dist(x, z, Z)); }
    f *= smoothstep(4, 10, Math.abs(this.fenceDist(x, z)));
    f *= smoothstep(RW + 3, RW + 12, this.roadDist(x, z));
    f *= smoothstep(6, 18, this.railDist(x, z));
    f *= 1 - rectMask(x, z, STN_FLAT, 12);
    return f;
  }

  groundColor(x, z, h, slope, out) {
    const n1 = nB(x * 0.035, z * 0.035) * 0.5 + 0.5, n2 = nC(x * 0.008 + 10, z * 0.008) * 0.5 + 0.5;
    out.copy(COL.grassA).lerp(COL.grassB, n1);
    out.lerp(COL.dry, smoothstep(0.62, 0.9, n2) * 0.55);
    out.lerp(COL.forest, this.forestAt(x, z) * 0.75);
    { const de = Math.max(Math.abs(x), Math.abs(z)); if (de > 362) out.lerp(COL.forest, this.outerWood(x, z) * 0.6 * smoothstep(362, 400, de)); } // a külső dombok színébe simul
    if (h < WATER + 0.9) out.lerp(COL.sand, smoothstep(WATER + 0.9, WATER + 0.2, h));
    if (h < WATER - 0.3) out.lerp(COL.mud, smoothstep(WATER - 0.3, WATER - 1.4, h));
    if (h < WATER - 1.2) out.lerp(COL.lakeDeep, smoothstep(WATER - 1.2, WATER - 9, h) * 0.75); // mélyben kékesebb meder (az átlátszó vízen át látszik a mélység)
    out.lerp(n1 > 0.5 ? COL.rock : COL.rock2, smoothstep(0.5, 0.8, slope) * 0.9);
    const dr = dist(x, z, REG.rocks); out.lerp(COL.rock2, (1 - smoothstep(REG.rocks.r * 0.4, REG.rocks.r, dr)) * smoothstep(0.45, 0.7, nE(x * 0.05, z * 0.05)) * 0.8);
    out.lerp(COL.rock, smoothstep(24, 32, h));
    out.lerp(COL.snow, smoothstep(44, 52, h + n2 * 6));
    if (inRect(x, z, TOWN, 2)) out.lerp(COL.town, 0.9);
    if (dist(x, z, HOME) < 34 && Math.abs(x - GARAGE.x) < 9 && z > GARAGE.z - 8 && z < GARAGE.z + 26) out.lerp(COL.yard, 0.7);
    { const pm = rectMask(x, z, DINOPARK, 20); if (pm > 0) out.lerp(COL.jungle, pm * 0.35); }
    { const fd = Math.abs(this.fenceDist(x, z)); if (fd < 3) out.lerp(COL.dirt2, (1 - smoothstep(1, 3, fd)) * 0.7); }
    const rl = this.railDist(x, z); if (rl < 5) out.lerp(COL.gravel, (1 - smoothstep(2.4, 4.6, rl)) * 0.75);
    if (inRect(x, z, STN_FLAT, 2)) out.lerp(COL.town, rectMask(x, z, STN_FLAT, 6) * 0.85);
    const rd = this.roadDist(x, z); if (rd < RW + 3) out.lerp(COL.gravel, (1 - smoothstep(RW, RW + 2.5, rd)) * 0.8);
    return out;
  }

  // 2 m-es rácsok: talajszín, fűsűrűség
  buildGrids() {
    const N = SIZE / 2, c = new THREE.Color();
    this.gN = N; this.gc = new Float32Array(N * N * 3); this.gd = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = -HALF + (i + 0.5) * 2, z = -HALF + (j + 0.5) * 2;
      const h = this.heightAt(x, z), sl = this.slopeAt(x, z);
      this.groundColor(x, z, h, sl, c);
      const k = j * N + i;
      this.gc[k * 3] = c.r; this.gc[k * 3 + 1] = c.g; this.gc[k * 3 + 2] = c.b;
      let d = 0.55 + 0.45 * smoothstep(-0.3, 0.5, nE(x * 0.02, z * 0.02));
      d *= 1 - this.forestAt(x, z) * 0.55;
      d *= smoothstep(WATER + 0.3, WATER + 0.8, h);
      d *= 1 - smoothstep(0.45, 0.65, sl);
      d *= 1 - smoothstep(22, 28, h);
      d *= smoothstep(RW + 0.5, RW + 2.5, this.roadDist(x, z));
      d *= smoothstep(2.6, 5, this.railDist(x, z));
      if (inRect(x, z, STN_FLAT, -2)) d = 0;
      if (inRect(x, z, TOWN, 1)) d = 0;
      if (Math.abs(x - HOUSE.x) < 9 && Math.abs(z - HOUSE.z) < 9) d = 0;
      if (Math.abs(x - GARAGE.x) < 9 && z > GARAGE.z - 10 && z < GARAGE.z + 26) d = 0;
      this.gd[k] = d;
    }
  }
  gridColor(x, z, out) {
    const N = this.gN; let i = clamp(Math.floor((x + HALF) / 2), 0, N - 1), j = clamp(Math.floor((z + HALF) / 2), 0, N - 1);
    const k = (j * N + i) * 3; return out.setRGB(this.gc[k], this.gc[k + 1], this.gc[k + 2]);
  }
  grassDensity(x, z) {
    const N = this.gN; const i = Math.floor((x + HALF) / 2), j = Math.floor((z + HALF) / 2);
    if (i < 0 || j < 0 || i >= N || j >= N) return 0;
    if (this.ramps.length && this.onRamp(x, z)) return 0;
    return this.gd[j * N + i];
  }

  // ---------- terep ----------
  buildTerrain() {
    const pos = new Float32Array(G * G * 3), col = new Float32Array(G * G * 3);
    const c = new THREE.Color();
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const k = j * G + i, x = -HALF + i * CELL, z = -HALF + j * CELL, h = this.H[k];
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      this.groundColor(x, z, h, this.slopeAt(x, z), c);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    const idx = new Uint32Array(SEG * SEG * 6); let n = 0;
    for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
      const A = j * G + i, B = (j + 1) * G + i, C = j * G + i + 1, D = (j + 1) * G + i + 1;
      idx[n++] = A; idx[n++] = B; idx[n++] = C; idx[n++] = C; idx[n++] = B; idx[n++] = D;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying vec3 vTW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vTW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 vTW;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 gq = (vTW.xz + ${HALF.toFixed(1)}) / ${CELL.toFixed(5)}; vec2 ci = floor(gq); vec2 fq = fract(gq); float tri = step(1.0, fq.x + fq.y);
          float rq = fract(sin(dot(ci + vec2(tri * 0.37, tri * 0.71), vec2(12.9898, 78.233))) * 43758.5453);
          diffuseColor.rgb *= 0.92 + rq * 0.16; }`);
    };
    // a terep 8×8 darabban: a látómezőn kívüli részeket nem rajzolja ki (közös csúcsadatok, külön indexek – így nincs varrat)
    this.terrain = { material: mat, geometry: g };
    const NB = 8, BS_ = SEG / NB;
    for (let bj = 0; bj < NB; bj++) for (let bi = 0; bi < NB; bi++) {
      const ix = new Uint32Array(BS_ * BS_ * 6); let k = 0, lo = 1e9, hi = -1e9;
      for (let j = bj * BS_; j < (bj + 1) * BS_; j++) { const o = (j * SEG + bi * BS_) * 6; ix.set(idx.subarray(o, o + BS_ * 6), k); k += BS_ * 6; }
      for (let j = bj * BS_; j <= (bj + 1) * BS_; j++) for (let i = bi * BS_; i <= (bi + 1) * BS_; i++) { const h = this.H[j * G + i]; if (h < lo) lo = h; if (h > hi) hi = h; }
      const bg = new THREE.BufferGeometry(); for (const n in g.attributes) bg.setAttribute(n, g.attributes[n]); bg.setIndex(new THREE.BufferAttribute(ix, 1));
      const w = BS_ * CELL, c = new THREE.Vector3(-HALF + (bi + 0.5) * w, (lo + hi) / 2, -HALF + (bj + 0.5) * w); bg.boundingSphere = new THREE.Sphere(c, Math.hypot(w / 2, w / 2, (hi - lo) / 2));
      const m = new THREE.Mesh(bg, mat); m.receiveShadow = true; this.group.add(m);
    }
    this.buildRoadMeshes();
  }

  // ---------- külső táj: a pálya széle után lankás, erdős dombok, a láthatáron alacsony, havas csúcsú hegyek ----------
  outerHeight(x, z) {
    const r = Math.hypot(x, z), a = Math.atan2(z, x); let h = this.baseHeight(x, z);
    const m = smoothstep(620, 960, r); if (m <= 0) return h;
    const gap = 0.45 + 0.55 * smoothstep(-0.45, 0.4, nB(Math.cos(a) * 1.7 + 5, Math.sin(a) * 1.7)); // néhol szinte kinyílik a völgy
    const ridge = 1 - Math.min(1, Math.abs(fbm(nD, x * 0.0042, z * 0.0042, 3)) * 1.9);
    h += m * gap * (30 + 58 * ridge * ridge + 9 * nE(x * 0.02, z * 0.02));
    return h * (1 - smoothstep(985, 1100, r) * 0.9);
  }
  buildOuter() {
    const NP = 224, U = [0, 0.012, 0.03, 0.055, 0.085, 0.12, 0.16, 0.205, 0.255, 0.31, 0.37, 0.43, 0.49, 0.55, 0.61, 0.67, 0.73, 0.79, 0.85, 0.92, 1], NR = U.length, B0 = 392, R1 = 1110;
    const pos = new Float32Array(NP * NR * 3), col = new Float32Array(NP * NR * 3), c = new THREE.Color(), r = mulberry32(77);
    for (let i = 0; i < NP; i++) {
      // a pálya négyzetes széléről indul, és kifelé körré kerekedik
      const t = i / NP * 4, side = Math.floor(t), f = (t - side) * 2 - 1, [ux, uz] = side === 0 ? [f, -1] : side === 1 ? [1, f] : side === 2 ? [-f, 1] : [-1, -f], l = Math.hypot(ux, uz);
      for (let k = 0; k < NR; k++) {
        const jit = k > 2 && k < NR - 1 ? (r() - 0.5) * 0.016 : 0, u = U[k] + jit, x = lerp(ux * B0, ux / l * R1, u), z = lerp(uz * B0, uz / l * R1, u), h = this.outerHeight(x, z) - (k === 0 ? 1.2 : k === 1 ? 0.12 : 0), o = (i * NR + k) * 3;
        pos[o] = x; pos[o + 1] = h; pos[o + 2] = z;
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const idx = []; for (let i = 0; i < NP; i++) for (let k = 0; k < NR - 1; k++) { const A = i * NR + k, B = ((i + 1) % NP) * NR + k; if ((i + k) % 2) idx.push(A, B, A + 1, A + 1, B, B + 1); else idx.push(A, B, B + 1, A, B + 1, A + 1); }
    g.setIndex(idx); g.computeVertexNormals();
    const N = g.attributes.normal;
    for (let i = 0; i < NP * NR; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], rr = Math.hypot(x, z), n1 = nB(x * 0.035, z * 0.035) * 0.5 + 0.5, wood = this.outerWood(x, z), steep = 1 - N.getY(i);
      c.copy(COL.grassA).lerp(COL.grassB, n1).lerp(COL.dry, smoothstep(0.62, 0.9, nC(x * 0.008 + 10, z * 0.008) * 0.5 + 0.5) * 0.55).lerp(COL.forest, wood * 0.6);
      const hi = smoothstep(620, 900, rr); c.lerp(COL.forest, hi * (1 - smoothstep(38, 58, y)) * 0.8);
      c.lerp(n1 > 0.5 ? COL.rock : COL.rock2, Math.max(smoothstep(42, 62, y + n1 * 10), smoothstep(0.12, 0.3, steep) * hi * 0.7));
      c.lerp(COL.snow, smoothstep(66, 80, y + n1 * 10)); c.multiplyScalar(0.93 + r() * 0.14);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.outerMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    // nyolc cikkben, hogy ami nincs a képen, az ne rajzolódjon ki
    const S = 8, per = NP / S * (NR - 1) * 6, V = new THREE.Vector3();
    for (let s = 0; s < S; s++) {
      const sg = new THREE.BufferGeometry(), ix = idx.slice(s * per, (s + 1) * per); for (const n in g.attributes) sg.setAttribute(n, g.attributes[n]); sg.setIndex(ix);
      const b = new THREE.Box3(); for (const i of ix) b.expandByPoint(V.fromBufferAttribute(g.attributes.position, i)); sg.boundingSphere = b.getBoundingSphere(new THREE.Sphere());
      this.group.add(new THREE.Mesh(sg, this.outerMat));
    }
    this.outer = { pos, idx, NP, NR, per, S };
  }
  // mennyire erdős a külső dombvidék (0..1)
  outerWood(x, z) { return smoothstep(-0.12, 0.35, nD(x * 0.009 + 20, z * 0.009) + 0.25 * nB(x * 0.03, z * 0.03)); }
  // a külső dombok fái: nagyon egyszerű fenyők és lombgömbök (messziről így is erdőnek látszanak)
  plantOuter(TA) {
    const { pos, idx, NR, per, S } = this.outer, r = mulberry32(2025), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (let k = 0; k < S; k++) {
      const con = [], dec = [];
      for (let t = 0; t < 2600 && con.length + dec.length < 210; t++) {
        const f = k * per + Math.floor(r() * per / 3) * 3, ring = idx[f] % NR; if (ring < 1 || ring > 11 || r() > 1.25 - ring * 0.07) continue;
        let a = r(), b = r(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
        const A = idx[f] * 3, B = idx[f + 1] * 3, C = idx[f + 2] * 3, at = (o) => pos[A + o] + (pos[B + o] - pos[A + o]) * a + (pos[C + o] - pos[A + o]) * b, x = at(0), y = at(1), z = at(2);
        if (Math.max(Math.abs(x), Math.abs(z)) < HALF + 2 || y > 40 || r() > 0.08 + this.outerWood(x, z) * 0.92) continue;
        const pine = r() < 0.35 + smoothstep(8, 28, y) * 0.5, sc = 0.8 + r() * 0.6, tint = 0.8 + r() * 0.35;
        p.set(x, y - 0.3, z); q.setFromAxisAngle(up, r() * 6.28); s.set(sc, sc * (0.9 + r() * 0.25), sc); m.compose(p, q, s); (pine ? con : dec).push([m.clone(), c.clone().setRGB(tint, tint * (0.95 + r() * 0.1), tint * 0.92)]);
      }
      for (const [list, geo, mat] of [[con, TA.farCon, TA.conMat], [dec, TA.farDec, TA.decMat]]) {
        if (!list.length) continue; const im = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach(([M, C], i) => { im.setMatrixAt(i, M); im.setColorAt(i, C); }); im.computeBoundingSphere(); this.group.add(im);
      }
    }
  }

  // országút: aszfaltszalag szaggatott felezővonallal
  buildRoadMeshes() {
    const asph = new THREE.MeshLambertMaterial({ color: '#55585e', flatShading: true }); this.asphaltMat = asph; asph.userData.keepMat = true; // télen havas: nem olvasztható a sima színek közé
    const lineM = new THREE.MeshLambertMaterial({ color: '#f2f0e6' }); this.lineMat = lineM;
    const geos = [], lines = [];
    for (const R of this.roads) {
      const pos = [], idx = [], pts = R.closed ? [...R.pts, R.pts[0]] : R.pts, lp = [], li = [];
      const across = [-RW, -RW * 0.45, 0, RW * 0.45, RW];
      pts.forEach((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        const tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1, nx = -tz / l, nz = tx / l;
        for (const o of across) { const x = p.x + nx * o, z = p.z + nz * o; pos.push(x, Math.max(this.heightAt(x, z), this.inTown(x, z) ? TOWN.y : -99) + 0.05, z); }
        if (i > 0) { const A = (i - 1) * 5, B = i * 5; for (let k = 0; k < 4; k++) idx.push(A + k, B + k, A + k + 1, A + k + 1, B + k, B + k + 1); }
        // felezővonal: 3 m vonal, 3 m szünet
        if (i % 6 < 3 && i < pts.length - 1) {
          const y = this.heightAt(p.x, p.z) + 0.07, w = 0.09, q = pts[i + 1], y2 = this.heightAt(q.x, q.z) + 0.07, o = lp.length / 3;
          lp.push(p.x + nx * w, y, p.z + nz * w, p.x - nx * w, y, p.z - nz * w, q.x + nx * w, y2, q.z + nz * w, q.x - nx * w, y2, q.z - nz * w);
          li.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
        }
      });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); geos.push(g);
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setIndex(li); lg.computeVertexNormals(); lines.push(lg);
    }
    // a park útjai külön, kicsit előrébb tolva rajzolódnak (a csatlakozásnál ne villogjon)
    const pa = asph.clone(); pa.polygonOffset = true; pa.polygonOffsetFactor = -1; pa.polygonOffsetUnits = -2; this.parkAsphalt = pa;
    const pa2 = asph.clone(); pa2.polygonOffset = true; pa2.polygonOffsetFactor = -1; pa2.polygonOffsetUnits = -4; this.parkAsphalt2 = pa2;
    const add = (g, mt) => { const m = new THREE.Mesh(g, mt); m.receiveShadow = true; this.group.add(m); };
    add(mergeGeometries(geos.slice(0, 2)), asph); add(geos[3], pa); add(geos[2], pa2);
    add(mergeGeometries(lines.slice(0, 2)), lineM);
    const pl = lineM.clone(); pl.polygonOffset = true; pl.polygonOffsetFactor = -1; pl.polygonOffsetUnits = -6; add(mergeGeometries(lines.slice(2)), pl);
  }

  // ---------- rámpák ----------
  addRamp(o) {
    const r = { w: 3, H: 1.5, L: 6, yaw: 0, stunt: false, ...o };
    if (r.type === 'mound') r.R = r.Rm + 0.5;
    else { const len = r.type === 'table' ? r.L1 + r.L2 + r.L3 : r.type === 'land' ? r.L + r.H / BS : r.L + r.H / BS; r.R = Math.hypot(len + 1, r.w + r.H / SS + 1); }
    r.base = o.base ?? this.heightAt(r.x, r.z);
    this.ramps.push(r); return r;
  }
  buildRamps() {
    const E = Math.PI / 2, S = 0;
    // néhány ugrató a mezőn és a domb lábánál
    this.addRamp({ type: 'kicker', x: -44, z: 150, yaw: S, w: 3.5, H: 1.8, L: 7 });
    this.addRamp({ type: 'mound', x: 92, z: 30, Rm: 9, H: 2.6 });
    this.addRamp({ type: 'kicker', x: 250, z: 20, yaw: E, w: 3.5, H: 2.0, L: 7 });
    // gyűjtött rámpa-háló
    this.buildRampMesh();
  }
  buildRampMesh() {
    const pos = [], col = [], c = new THREE.Color(), dirt = new THREE.Color('#a8794a'), dirt2 = new THREE.Color('#9a6c40');
    const stA = new THREE.Color('#f2a83a'), stB = new THREE.Color('#e5462f'), side = new THREE.Color('#8a6a48'), white = new THREE.Color('#f4efe2');
    const tri = (a, b, d, cc) => { pos.push(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2]); for (let k = 0; k < 3; k++) col.push(cc.r, cc.g, cc.b); };
    for (const r of this.ramps) {
      const pt = (u, v) => { let x, z; if (r.type === 'mound') { x = r.x + u; z = r.z + v; } else { const s = Math.sin(r.yaw), cc = Math.cos(r.yaw); x = r.x + u * s + v * cc; z = r.z + u * cc - v * s; } const h = rampHeight(r, x, z); return [x, r.base + Math.max(0, h) - (h <= 0 ? 0.25 : 0), z, h]; };
      let us, vs;
      if (r.type === 'mound') {
        // sugárirányú háló
        const NR = 6, NA = 14;
        for (let i = 0; i < NR; i++) for (let a = 0; a < NA; a++) {
          const r0 = r.Rm * i / NR, r1 = r.Rm * (i + 1) / NR, a0 = a / NA * Math.PI * 2, a1 = (a + 1) / NA * Math.PI * 2;
          const P = (rr, aa) => { const p = pt(Math.cos(aa) * rr, Math.sin(aa) * rr); if (rr >= r.Rm - 0.01) p[1] = r.base - 0.2; return p; };
          const A = P(r0, a0), B = P(r1, a0), C = P(r1, a1), D = P(r0, a1);
          c.copy((i + a) % 2 ? dirt : dirt2).multiplyScalar(0.95 + hash2(i * 7 + a, Math.round(r.x)) * 0.12);
          tri(A, B, C, c); if (i > 0) tri(A, C, D, c);
        }
        continue;
      }
      const len = r.type === 'table' ? r.L1 + r.L2 + r.L3 : r.L;
      us = []; const u0 = r.type === 'land' ? -r.H / BS : 0;
      for (let u = u0; u < len; u += r.type === 'table' ? 1.0 : 0.75) us.push(u);
      us.push(len);
      if (r.type === 'kicker') { us.push(len + 0.02); us.push(len + r.H / BS); }
      if (r.type === 'land') { us.unshift(u0); us.splice(1, 0, -0.01); }
      const wf = r.w + r.H / SS;
      vs = [-wf, -r.w, -r.w * 0.33, r.w * 0.33, r.w, wf];
      for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < vs.length - 1; j++) {
        const A = pt(us[i], vs[j]), B = pt(us[i + 1], vs[j]), C = pt(us[i + 1], vs[j + 1]), D = pt(us[i], vs[j + 1]);
        const top = j > 0 && j < vs.length - 2;
        if (top && r.stunt) c.copy(Math.floor((us[i] - u0) / 1.5) % 2 ? stA : stB);
        else if (top) c.copy((i % 2 ? dirt : dirt2));
        else c.copy(r.stunt ? side : dirt2).multiplyScalar(0.9);
        if (r.stunt && top && (j === 1 || j === vs.length - 3) && Math.abs(vs[j] - vs[j + 1]) > 0) c.lerp(white, 0);
        c.multiplyScalar(0.94 + hash2(i * 13 + j, Math.round(r.z)) * 0.1);
        tri(A, B, C, c); tri(A, C, D, c);
      }
      // végfal (a kicker hátulja a talajig, a land eleje)
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    this.rampMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    const m = new THREE.Mesh(g, this.rampMat); m.castShadow = true; m.receiveShadow = true; this.group.add(m);
  }

  // ---------- víz: tó, pocsolya ----------
  waterMaterial(lake, center = LAKE) {
    const u = {
      uTime: this.waterUniforms.uTime, uSun: { value: SUN_DIR }, uSunC: { value: new THREE.Color(3, 3, 3) }, uDeep: { value: new THREE.Color(lake ? '#1b5b6a' : '#5d4f38') },
      uShallow: { value: new THREE.Color(lake ? '#4f8a86' : '#75624a') }, uFar: { value: new THREE.Color('#56604f') },
      uLake: { value: new THREE.Vector3(center.x, center.z, center.r) }, tSky: { value: null }, uSunD: { value: new THREE.Vector3(0, 1, 0) }, uGain: { value: new THREE.Vector3() }, uNHor: { value: new THREE.Color(0, 0, 0) },
      uIce: { value: 0 }, uLight: this.waterLight || (this.waterLight = { value: new THREE.Color(1, 1, 1) }),
    };
    const mat = new THREE.ShaderMaterial({
      transparent: true, fog: false, depthWrite: false, uniforms: u,
      vertexShader: `uniform float uTime, uIce; varying vec3 vW;
        void main(){ vec4 w = modelMatrix*vec4(position,1.0); float t = uTime;
          w.y += (sin(w.x*0.33 + t*1.1) + sin(w.z*0.41 - t*0.9) + 0.6*sin((w.x + w.z)*0.85 + t*1.7)) * 0.05 * (1.0 - uIce);
          vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float uTime, uIce; uniform vec3 uSun, uSunC, uDeep, uShallow, uFar, uLake, uLight, uGain, uNHor; varying vec3 vW;
        ${SKY_GLSL}
        void main(){
          vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); if (n.y < 0.0) n = -n;
          vec3 v = normalize(cameraPosition - vW);
          // apró hullámok: a tükörkép kicsit megremeg
          n = normalize(n + vec3(sin(vW.x*1.7 + uTime*1.6 + sin(vW.z*1.1)*1.5), 0.0, cos(vW.z*1.9 - uTime*1.4 + sin(vW.x*0.9)*1.5)) * 0.02 * (1.0 - uIce));
          float c = clamp(dot(n, v), 0.0, 1.0), F = 0.02 + 0.98*pow(1.0 - c, 5.0);
          float dc = distance(vW.xz, uLake.xy); float deep = smoothstep(uLake.z*0.95, uLake.z*0.3, dc);
          // tükröződés: az ég valódi színe abból az irányból, alul a hegyek sötétebb sávja
          vec3 r = reflect(-v, n); r.y = abs(r.y);
          vec3 refl = mix(uFar, skyAt(r) * uGain + uNHor, smoothstep(0.0, 0.16, r.y));
          float sp = pow(max(dot(r, uSun), 0.0), 220.0);
          vec3 body = mix(uShallow, uDeep, deep) * uLight;
          float aB = 0.26 + deep*0.24; // a víz átlátszó: felülről belátni, lapos szögből tükröz
          float a = F + (1.0 - F)*aB;
          vec3 col = (refl*F + body*aB*(1.0 - F)) / a;
          if (uIce > 0.0) { float cr = step(0.93, fract(sin(dot(floor(vW.xz*0.45), vec2(12.9898,78.233)))*43758.5453));
            vec3 ice = mix(vec3(0.6,0.7,0.76), vec3(0.8,0.84,0.88), smoothstep(uLake.z*0.95, uLake.z*0.6, dc)*0.6) - cr*0.07;
            ice = mix(ice * uLight, refl, F*0.5);
            col = mix(col, ice, uIce); a = mix(a, 0.97, uIce); }
          col += uSunC * sp * F * 6.0 * (1.0 - uIce*0.6) / a; // napcsillanás
          gl_FragColor = vec4(col, min(a, 0.97));
          #include <colorspace_fragment>
        }`,
    });
    return mat;
  }
  waterDisk(R, cell) {
    const n = Math.ceil((2 * R) / cell), r = mulberry32(Math.round(R * 7)), pos = [], idx = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      let x = -R + i * cell, z = -R + j * cell;
      if (i > 0 && i < n && j > 0 && j < n) { x += (r() - 0.5) * cell * 0.6; z += (r() - 0.5) * cell * 0.6; }
      pos.push(x, 0, z);
    }
    const W = n + 1, in_ = (k) => Math.hypot(pos[k * 3], pos[k * 3 + 2]) < R + cell * 0.7;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const A = j * W + i, B = (j + 1) * W + i, C = j * W + i + 1, D = (j + 1) * W + i + 1;
      if ((i + j) % 2) { if (in_(A) && in_(B) && in_(C)) idx.push(A, B, C); if (in_(C) && in_(B) && in_(D)) idx.push(C, B, D); }
      else { if (in_(A) && in_(B) && in_(D)) idx.push(A, B, D); if (in_(A) && in_(D) && in_(C)) idx.push(A, D, C); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeBoundingSphere();
    return g;
  }
  buildWater() {
    this.waterUniforms = { uTime: { value: 0 } };
    this.water = new THREE.Mesh(this.waterDisk(LAKE.r + 30, 3.2), this.waterMaterial(true)); this.lakeMat = this.water.material;
    this.water.position.set(LAKE.x, WATER, LAKE.z); this.water.renderOrder = 2;
    this.group.add(this.water);
  }

  // ---------- ég, felhők ----------
  buildSky() {
    this.horizon = new THREE.Color('#cfe2ee');
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: {}, vertexShader: 'void main(){ gl_Position = vec4(0.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }' });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), mat);
    this.sky.frustumCulled = false; this.sky.renderOrder = 1; // a tájék után rajzolva: a takart részét nem számolja ki
    this.scene.add(this.sky);
    const r = mulberry32(17);
    this.cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.35, flatShading: true, fog: false });
    this.clouds = new THREE.Group(); const all = [];
    for (let i = 0; i < 20; i++) {
      const parts = [], n = 4 + Math.floor(r() * 3), sc = 12 + r() * 9;
      for (let k = 0; k < n; k++) {
        const g = new THREE.IcosahedronGeometry(sc * (0.75 + r() * 0.55) * (k === 0 || k === n - 1 ? 0.75 : 1), 0);
        g.scale(1, 0.58, 0.85); g.rotateY(r() * 3); g.translate((k - (n - 1) / 2) * sc * 1.15 + (r() - 0.5) * sc * 0.4, (r() - 0.3) * sc * 0.35, (r() - 0.5) * sc * 0.6);
        parts.push(g.index ? g.toNonIndexed() : g);
      }
      const cg = mergeGeometries(parts);
      const a = r() * Math.PI * 2, d = 260 + r() * 380;
      cg.rotateY(-a + Math.PI / 2 + (r() - 0.5) * 0.6); cg.translate(Math.cos(a) * d, 110 + r() * 90, Math.sin(a) * d);
      all.push(cg);
    }
    const cm = new THREE.Mesh(mergeGeometries(all), this.cloudMat); cm.frustumCulled = false; this.clouds.add(cm);
    this.scene.add(this.clouds);
  }

  // ---------- fák, sziklák ----------
  // extra: [{x, z, type, s}] a városi fák (a város építése után hívandó)
  plantTrees(extra = []) {
    const colorize = (g, c, vary = 0, seed = 1) => {
      const n = g.attributes.position.count, arr = new Float32Array(n * 3), r = mulberry32(seed), tmp = new THREE.Color();
      for (let i = 0; i < n; i++) { tmp.copy(c).multiplyScalar(1 - vary + r() * vary * 2); arr[i * 3] = tmp.r; arr[i * 3 + 1] = tmp.g; arr[i * 3 + 2] = tmp.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); return g;
    };
    const jit = (g, amt, seed) => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const h = hash2(Math.round(x * 97 + seed), Math.round(y * 89 + z * 61)), h2 = hash2(Math.round(z * 73 - seed), Math.round(x * 51 + y * 37));
        p.setXYZ(i, x * (1 + (h - 0.5) * amt), y + (h2 - 0.5) * amt * 0.8, z * (1 + (h2 - 0.5) * amt));
      }
      return g;
    };
    const prep = (g) => { const ng = g.index ? g.toNonIndexed() : g; ng.deleteAttribute('uv'); return ng; };
    const rockGeo = colorize(jit(prep(new THREE.IcosahedronGeometry(1, 1)), 0.45, 3), new THREE.Color('#8d8880'), 0.12, 21);
    rockGeo.scale(1, 0.62, 1); rockGeo.computeVertexNormals();
    this.treeUniforms = { uTime: { value: 0 } };
    const TA = makeTreeAssets(this.treeUniforms.uTime); this.treeAssets = TA;
    const rockMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }); this.rockMat = rockMat;
    const TYPES = { con: [TA.con, TA.conMat], dec: [TA.dec, TA.decMat], birch: [TA.birch, TA.birchMat], bush: [TA.bush, TA.bushMat], rock: [rockGeo, rockMat] };
    const CH = 134, NC = Math.ceil(SIZE / CH);
    const chunks = [];
    for (let i = 0; i < NC * NC; i++) { const o = {}; for (const k in TYPES) o[k] = []; chunks.push(o); }
    const chunkOf = (x, z) => clamp(Math.floor((z + HALF) / CH), 0, NC - 1) * NC + clamp(Math.floor((x + HALF) / CH), 0, NC - 1);
    let rnd = mulberry32(99), ghost = false;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const blocked = (x, z, r) => this.roadDist(x, z) < RW + 3 + r || Math.abs(this.fenceDist(x, z)) < 4 + r ||
      this.railDist(x, z) < 6 + r || inRect(x, z, STN_FLAT, 4 + r) ||
      inRect(x, z, TOWN, 6) || dist(x, z, HOME) < HOME.r + 2 || dist(x, z, HELIPAD) < HELIPAD.r + 8 || dist(x, z, LAKE) < LAKE.r + 4 ||
      Math.abs(x) > HALF - 4 || Math.abs(z) > HALF - 4 || dist(x, z, this.hillTop) < 14 || this.onRamp(x, z) ||
      DINO_ZONES.some((Z) => dist(x, z, Z) < Z.r * 0.7);
    this.treeSpots = [];
    const tg = new Map(), TG = 10;
    const crowded = (x, z, d) => {
      const i0 = Math.floor((x - d) / TG), i1 = Math.floor((x + d) / TG), j0 = Math.floor((z - d) / TG), j1 = Math.floor((z + d) / TG);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = tg.get(i * 4096 + j); if (a) for (const t of a) if (Math.hypot(t.x - x, t.z - z) < d + t.sp) return true; }
      return false;
    };
    const addTree = (x, z, type, sc, y = null) => {
      // kb. minden második fa helyett bokor: azon a járművek átmennek
      if (type !== 'bush' && rnd() < 0.5) { type = 'bush'; sc = 0.75 + (sc - 0.6) * 0.5; }
      { const k = Math.floor(x / TG) * 4096 + Math.floor(z / TG); let a = tg.get(k); if (!a) tg.set(k, a = []); a.push({ x, z, sp: type === 'con' ? 4.6 : type === 'birch' ? 3.4 : type === 'bush' ? 2.6 : 4.0 }); }
      if (ghost) { for (let i = 0; i < 5; i++) rnd(); return; }
      const h = y ?? this.heightAt(x, z);
      p.set(x, h - 0.15, z); q.setFromAxisAngle(up, rnd() * Math.PI * 2); s.set(sc * (0.9 + rnd() * 0.2), sc, sc * (0.9 + rnd() * 0.2));
      m.compose(p, q, s);
      const tint = 0.85 + rnd() * 0.3;
      chunks[chunkOf(x, z)][type].push({ m: m.clone(), c: new THREE.Color(tint, tint * (0.95 + rnd() * 0.1), tint * 0.9) });
      if (type !== 'bush') this.addCircle(x, z, (type === 'birch' ? 0.3 : 0.4) * sc, 50).tree = true;
      this.treeSpots.push({ x, z, type });
    };
    const addRock = (x, z, sc) => {
      if (ghost) { for (let i = 0; i < 6; i++) rnd(); return; }
      const h = this.heightAt(x, z);
      p.set(x, h - sc * 0.15, z); q.setFromEuler(new THREE.Euler(rnd() * 0.3, rnd() * 6.28, rnd() * 0.3)); s.set(sc * (0.8 + rnd() * 0.5), sc, sc * (0.8 + rnd() * 0.5));
      m.compose(p, q, s);
      chunks[chunkOf(x, z)].rock.push({ m: m.clone(), c: new THREE.Color(1, 1, 1).multiplyScalar(0.85 + rnd() * 0.25) });
      // a kisebb sziklákon a járművek átgurulnak (csak dudor), a nagyok megállítják
      if (sc > 0.8) { const c = this.addCircle(x, z, sc * 0.85, sc * 0.55); if (sc <= 1.45) { c.soft = true; c.bump = sc * 0.42; } }
    };
    const step = 7, BAND = 338;
    const plantCell = (gx, gz, rim) => {
      const x = gx + rnd() * step, z = gz + rnd() * step, de = Math.max(Math.abs(x), Math.abs(z)), band = de > BAND; if (rim && (!band || Math.abs(de - RIM) < 2.8)) return; ghost = !rim && band; // a kerítés sávja szabad
      const f = this.forestAt(x, z), h = this.heightAt(x, z), sl = this.slopeAt(x, z);
      let pr = f * 0.5 + 0.01; if (rim) pr = Math.max(pr, 0.03 + 0.3 * this.outerWood(x, z) * smoothstep(EDGE - 6, EDGE + 16, Math.max(Math.abs(x), Math.abs(z)))); // a pálya szélén túl ligetes erdő kezdődik
      if (h > 30) pr *= 0.4; if (h > 40) pr = 0;
      if (sl > 0.6) pr *= 0.2;
      if (rnd() < pr && !blocked(x, z, 1)) {
        if (h < WATER + 0.6) return;
        const type = rnd() < 0.18 ? 'birch' : rnd() < 0.3 + smoothstep(4, 18, h) * 0.55 ? 'con' : 'dec';
        if (crowded(x, z, type === 'con' ? 4.6 : type === 'birch' ? 3.4 : 4.0)) return;
        addTree(x, z, type, 0.8 + rnd() * 0.65);
      } else {
        const rk = 1 - smoothstep(REG.rocks.r * 0.3, REG.rocks.r, dist(x, z, REG.rocks));
        const prr = 0.008 + smoothstep(0.35, 0.8, sl) * 0.1 + smoothstep(20, 35, h) * 0.05 + rk * 0.22;
        if (rnd() < prr && !blocked(x, z, 1.5) && h > WATER + 0.2) addRock(x, z, (0.35 + rnd() * 1.0) * (h > 20 || rk > 0.5 ? 1.7 : 1));
      }
    };
    // a völgy belsejének fái ugyanott maradnak, ahol a magas hegyperem idején voltak (a véletlensor a régi peremmel fut végig, a szélső sáv fái nélkül)
    { const H = this.H, O = this.H = H.slice(); this._oldRim = true;
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const x = -HALF + i * CELL, z = -HALF + j * CELL; if (Math.max(Math.abs(x), Math.abs(z)) > HILL0) O[j * G + i] = this.rawHeight(x, z); }
      this._oldRim = false;
      for (let gz = -HALF; gz < HALF; gz += step) for (let gx = -HALF; gx < HALF; gx += step) plantCell(gx, gz, false);
      this.H = H; ghost = false; }
    // a szélső sáv új fái, saját véletlensorral
    { const keep = rnd; rnd = mulberry32(431); for (const a of tg.values()) for (let i = a.length - 1; i >= 0; i--) if (Math.max(Math.abs(a[i].x), Math.abs(a[i].z)) > BAND) a.splice(i, 1);
      for (let gz = -HALF; gz < HALF; gz += step) for (let gx = -HALF; gx < HALF; gx += step) if (Math.max(Math.abs(gx + 3.5), Math.abs(gz + 3.5)) > BAND - 8) plantCell(gx, gz, true);
      rnd = keep; }
    this.plantOuter(TA);
    // néhány fa az otthon körül
    const free = (x, z) => this.railDist(x, z) > 7 && !inRect(x, z, STN_FLAT, 3);
    for (const [x, z] of [[-96, 40], [-92, 78], [-30, 36], [-26, 96], [-100, 96], [-60, 104], [-28, 60], [-84, 22]]) if (free(x, z)) addTree(x, z, rnd() < 0.3 ? 'con' : 'dec', 0.9 + rnd() * 0.4);
    for (const t of extra) if (free(t.x, t.z)) addTree(t.x, t.z, t.type || 'dec', t.s || 0.85, t.y);
    this.chunks = [];
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const cx = -HALF + (i % NC + 0.5) * CH, cz = -HALF + (Math.floor(i / NC) + 0.5) * CH;
      for (const type in TYPES) {
        const list = c[type]; if (!list.length) continue;
        const [geo, mat] = TYPES[type];
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((it, k) => { im.setMatrixAt(k, it.m); im.setColorAt(k, it.c); });
        im.computeBoundingSphere(); im.castShadow = false; im.receiveShadow = type === 'rock';
        this.group.add(im); this.chunks.push({ mesh: im, x: cx, z: cz });
      }
    }
    this.allTrees = {}; for (const type in TYPES) this.allTrees[type] = [];
    chunks.forEach((c) => { for (const type in TYPES) for (const it of c[type]) this.allTrees[type].push(it.m); });
    this.shadowProxies = {};
    for (const type in TYPES) this.addShadowProxy(type, ...TYPES[type]);
    this._lastShadow = new THREE.Vector3(1e9, 1e9, 1e9);
    this.buildRim();
  }
  // alacsony, kétléces fakerítés a pálya szélén: 4 méteres mezők, a terepet követve; szakaszonként rajzolódik, messziről nem
  buildRim() {
    const box = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.deleteAttribute('uv'); g.translate(x, y, z); const C = new THREE.Color(c), n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [C.r, C.g, C.b]).flat(), 3)); return g; };
    const N = 180, L = 2 * RIM / N, geo = mergeGeometries([box(0.17, 1.4, 0.17 / L, 0, 0.35, 0, '#97836a'), box(0.06, 0.14, 1.02, 0.1, 0.44, 0.5, '#ab9875'), box(0.06, 0.14, 1.02, 0.1, 0.84, 0.5, '#a3906e')]);
    this.rimMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const r = mulberry32(58), m = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), c = new THREE.Color(), PER = 20;
    for (let s = 0; s < 4; s++) for (let a = 0; a < N; a += PER) {
      const n = Math.min(PER, N - a), im = new THREE.InstancedMesh(geo, this.rimMat, n); let mx = 0, mz = 0;
      const at = (k) => { const t = -RIM + k * L; const [x, z] = s === 0 ? [t, -RIM] : s === 1 ? [RIM, t] : s === 2 ? [-t, RIM] : [-RIM, -t]; return [x, this.heightAt(x, z), z]; };
      for (let i = 0; i < n; i++) {
        const p = at(a + i), q = at(a + i + 1), sy = 0.95 + r() * 0.1; Z.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]); X.set(Z.z / L, 0, -Z.x / L); Y.set((r() - 0.5) * 0.05, sy, (r() - 0.5) * 0.05);
        m.makeBasis(X, Y, Z).setPosition(p[0], p[1], p[2]); im.setMatrixAt(i, m); const t = 0.84 + r() * 0.3; im.setColorAt(i, c.setRGB(t, t * (0.96 + r() * 0.05), t * (0.9 + r() * 0.12))); mx += p[0] / n; mz += p[2] / n;
      }
      im.computeBoundingSphere(); im.castShadow = im.receiveShadow = true; this.group.add(im); this.chunks.push({ mesh: im, x: mx, z: mz, far: 280 });
    }
  }
  // csak árnyékot vető példányok a játékos körül (a képen nem rajzolódnak); télen a lombhullatóknak csak a törzse vet árnyékot
  addShadowProxy(type, geo, mat) {
    const slim = (g) => { const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position); if (g.index) o.setIndex(g.index); return o; };
    const im = new THREE.InstancedMesh(slim(geo), mat, 260); im.count = 0; im.castShadow = true; im.frustumCulled = false; im.layers.set(1);
    im.userData.full = im.geometry;
    if (type === 'dec' || type === 'birch' || type === 'bush') {
      const p = geo.attributes.position, lf = geo.attributes.leaf, a = [];
      for (let i = 0; i < p.count; i++) if (lf.getX(i) < 0.5) a.push(p.getX(i), p.getY(i), p.getZ(i));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); im.userData.bare = g;
    }
    this.group.add(im); this.shadowProxies[type] = im;
  }
  // L: a fény iránya. A sáv a nap felé hosszabb: alacsony napállásnál a messzebbi fák hosszú árnyéka is ideér
  updateShadowProxies(x, z, L, bare) {
    const l = this._lastShadow, a = Math.atan2(L.x, L.z);
    if (!this.shadowProxies || (Math.hypot(x - l.x, z - l.y) < 6 && Math.abs(a - l.z) < 0.04 && this._bare === bare)) return;
    l.set(x, z, a); this._bare = bare;
    const h = Math.hypot(L.x, L.z) || 1, lx = L.x / h, lz = L.z / h, far = Math.min(78, 40 + 9 * h / Math.max(0.08, L.y)), R = 42;
    for (const type in this.shadowProxies) {
      const im = this.shadowProxies[type]; let n = 0; const cap = im.instanceMatrix.count;
      im.geometry = bare && im.userData.bare ? im.userData.bare : im.userData.full;
      if (im.geometry.attributes.position.count) for (const m of this.allTrees[type]) { const e = m.elements, dx = e[12] - x, dz = e[14] - z, al = dx * lx + dz * lz, ac = dx * lz - dz * lx; if (al > -R && al < far && ac > -R && ac < R && n < cap) im.setMatrixAt(n++, m); }
      im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true;
    }
  }
  updateChunks(cam) { if (this.chunks) for (const c of this.chunks) c.mesh.visible = Math.hypot(c.x - cam.x, c.z - cam.z) < (c.far || 400); }

  // ---------- ütközők ----------
  addCircle(x, z, r, h = 99) {
    const c = { x, z, r, h };
    const i0 = Math.floor((x - r) / 8), i1 = Math.floor((x + r) / 8), j0 = Math.floor((z - r) / 8), j1 = Math.floor((z + r) / 8);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = i * 4096 + j; let a = this.circles.get(k); if (!a) { a = []; this.circles.set(k, a); } a.push(c); }
    return c;
  }
  addBox(x, z, hw, hd, yaw, h, data = null) {
    const b = { x, z, hw, hd, yaw, c: Math.cos(yaw), s: Math.sin(yaw), h, data, br: Math.hypot(hw, hd) };
    this.boxes.push(b); return b;
  }
  // járműkerék alatti dudor a kisebb sziklákon
  bumpAt(x, z) {
    const a = this.circles.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8)); if (!a) return 0;
    let b = 0;
    for (const c of a) {
      if (!c.soft) continue;
      const dx = x - c.x, dz = z - c.z, q = (dx * dx + dz * dz) / (c.r * c.r);
      if (q < 1) { const t = 1 - q; b = Math.max(b, c.bump * t * t); }
    }
    return b;
  }
  // kamera-szakasz: az első fal/épület metszése (0..1), y magasságban
  segmentHit(ax, az, bx, bz, y, pad = 0.2, skip = null) {
    let best = 1; const mx = Math.min(ax, bx), Mx = Math.max(ax, bx), mz = Math.min(az, bz), Mz = Math.max(az, bz);
    for (const b of this.boxes) {
      if (b.only || b.off || b.nocam || b.h + 0.05 < y || b === skip) continue;
      if (b.x + b.br + pad < mx || b.x - b.br - pad > Mx || b.z + b.br + pad < mz || b.z - b.br - pad > Mz) continue;
      const tl = (px, pz) => { const dx = px - b.x, dz = pz - b.z; return [dx * b.c - dz * b.s, dx * b.s + dz * b.c]; };
      const [a0, f0] = tl(ax, az), [a1, f1] = tl(bx, bz);
      let t0 = 0, t1 = 1; const da = a1 - a0, df = f1 - f0, ha = b.hw + pad, hf = b.hd + pad;
      const slab = (o, d, h) => { if (Math.abs(d) < 1e-9) return o >= -h && o <= h; let u0 = (-h - o) / d, u1 = (h - o) / d; if (u0 > u1) [u0, u1] = [u1, u0]; t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); return t0 <= t1; };
      if (slab(a0, da, ha) && slab(f0, df, hf) && t0 < best) best = t0;
    }
    return best;
  }
  // kör (p, r) kitolása az akadályokból; lift: a test alja a talaj fölött; skip: saját ütköző
  resolve(p, r, lift = 0, who = 'foot', skip = null) {
    let hit = false;
    const i = Math.floor(p.x / 8), j = Math.floor(p.z / 8);
    const seen = this._seen || (this._seen = new Set()); seen.clear();
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = this.circles.get((i + di) * 4096 + (j + dj)); if (!a) continue;
      for (const c of a) {
        if (seen.has(c)) continue; seen.add(c);
        if (lift > c.h || (c.soft && who === 'car')) continue;
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = r + c.r;
        if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; hit = true; }
      }
    }
    for (const b of this.boxes) {
      if (b === skip || b.off) continue;
      const dx = p.x - b.x, dz = p.z - b.z;
      if (Math.abs(dx) > b.br + r || Math.abs(dz) > b.br + r) continue;
      if (b.only && b.only !== who) continue;
      if (lift > b.h) continue;
      const la = dx * b.c - dz * b.s, lf = dx * b.s + dz * b.c;
      const ca = clamp(la, -b.hw, b.hw), cf = clamp(lf, -b.hd, b.hd);
      const ea = la - ca, ef = lf - cf; const d = Math.hypot(ea, ef);
      if (d >= r) continue;
      if (d < 1e-4) {
        const pa = b.hw - Math.abs(la), pf = b.hd - Math.abs(lf);
        if (pa < pf) { const na = (Math.sign(la) || 1) * (b.hw + r); p.x = b.x + na * b.c + lf * b.s; p.z = b.z - na * b.s + lf * b.c; }
        else { const nf = (Math.sign(lf) || 1) * (b.hd + r); p.x = b.x + la * b.c + nf * b.s; p.z = b.z - la * b.s + nf * b.c; }
        hit = b; continue;
      }
      const k = r / d; const na = ca + ea * k, nf = cf + ef * k;
      p.x = b.x + na * b.c + nf * b.s; p.z = b.z - na * b.s + nf * b.c; hit = b;
    }
    return hit;
  }

  // ---------- térkép ----------
  renderMap(size = 512) {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const ctx = cv.getContext('2d'); const img = ctx.createImageData(size, size); const c = new THREE.Color();
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const x = -HALF + (i + 0.5) / size * SIZE, z = -HALF + (j + 0.5) / size * SIZE;
      const h = this.heightAt(x, z);
      this.gridColor(x, z, c);
      let r = c.r, g = c.g, b = c.b;
      const f = this.forestAt(x, z); r *= 1 - f * 0.35; g *= 1 - f * 0.25; b *= 1 - f * 0.35;
      if (h < WATER) { const t = clamp((WATER - h) / 1.5, 0.4, 1); r = lerp(r, 0.12, t); g = lerp(g, 0.32, t); b = lerp(b, 0.55, t); }
      if (this.inTown(x, z)) { r = 0.62; g = 0.64; b = 0.6; if (this.onStreet(x, z)) { r = 0.28; g = 0.29; b = 0.31; } }
      if (this.roadDist(x, z) < RW) { r = 0.28; g = 0.29; b = 0.31; }
      if (this.onRamp(x, z)) { r = 0.85; g = 0.45; b = 0.2; }
      if (x > STATION.x0 && x < STATION.x1 && z > STATION.pz0 && z < STATION.pz1) { r = 0.78; g = 0.77; b = 0.74; }
      { const rd = this.railDist(x, z); if (rd < 2.2) { r = 0.3; g = 0.24; b = 0.2; } }
      const shade = clamp(1 + (this.heightAt(x - 2, z - 2) - h) * 0.12, 0.65, 1.35) * (Math.max(Math.abs(x), Math.abs(z)) > EDGE ? 0.55 : 1); // a pálya szélén túl sötétebb
      const k = (j * size + i) * 4;
      img.data[k] = Math.pow(clamp(r * shade, 0, 1), 1 / 2.2) * 255; img.data[k + 1] = Math.pow(clamp(g * shade, 0, 1), 1 / 2.2) * 255;
      img.data[k + 2] = Math.pow(clamp(b * shade, 0, 1), 1 / 2.2) * 255; img.data[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // vasút: sötét vonal fehér szaggatással (térképjel)
    { const R = this.rail, k = size / SIZE, P = (x) => (x + HALF) * k; ctx.beginPath();
      for (let i = 0; i <= R.n; i++) { const q = R.pts[i % R.n]; i ? ctx.lineTo(P(q.x), P(q.z)) : ctx.moveTo(P(q.x), P(q.z)); }
      ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#3a3330'; ctx.lineWidth = Math.max(2.5, 3.2 * k); ctx.setLineDash([]); ctx.stroke();
      ctx.strokeStyle = '#f4f1ea'; ctx.lineWidth = Math.max(1.2, 1.4 * k); ctx.setLineDash([5 * k * 1.6, 5 * k * 1.6]); ctx.stroke(); ctx.setLineDash([]); }
    // a dínópark kerítése (barna vonal, a kapunál nyitott)
    { const k = size / SIZE, P = DINOPARK, G = this.dinoGate, X = (x) => (x + HALF) * k;
      ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = Math.max(2, 2.2 * k); ctx.setLineDash([]); ctx.beginPath();
      ctx.moveTo(X(P.x1), X(G.z - 10)); ctx.lineTo(X(P.x1), X(P.z0)); ctx.lineTo(X(P.x0), X(P.z0)); ctx.lineTo(X(P.x0), X(P.z1)); ctx.lineTo(X(P.x1), X(P.z1)); ctx.lineTo(X(P.x1), X(G.z + 10)); ctx.stroke(); }
    // a pálya szélének fakerítése
    { const k = size / SIZE; ctx.strokeStyle = '#a08a64'; ctx.lineWidth = Math.max(1.5, 1.6 * k); ctx.setLineDash([]); ctx.strokeRect((HALF - RIM) * k, (HALF - RIM) * k, 2 * RIM * k, 2 * RIM * k); }
    // helikopter-leszálló: szürke kör fehér H-val
    { const k = size / SIZE, cx = (HELIPAD.x + HALF) * k, cy = (HELIPAD.z + HALF) * k, r = HELIPAD.r * k;
      ctx.fillStyle = '#5b6066'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, r * 0.12); ctx.beginPath(); ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = `bold ${Math.round(r * 1.0)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H', cx, cy + r * 0.05); ctx.textBaseline = 'alphabetic'; }
    return cv;
  }
}
