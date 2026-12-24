// Dínók a Dínóparkban: low-poly, csontvázas (skinned) modellek, békés kóborlás, járás-animáció, hangok
import * as THREE from 'three';
import { DINOPARK, DINO_ZONES } from './world.js';
import { mulberry32 } from './noise.js';

const V3 = THREE.Vector3;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// ---------------- fajok ----------------
// spine: [z, y, félszélesség, magasság a középvonal fölött, alatta, csont neve (ha ízület)] – a farok hegyétől az orrig
// legs: [ízületek: csípő/váll, térd/könyök, boka/csukló, lábujjhegy], vastagságok; 'hip' = hátsó, 'chest' = mellső láb
export const SPECIES = {
  trex: {
    name: 'Tyrannosaurus rex', fact: 'a legismertebb ragadozó dínó, de itt békés', ico: '🦖', count: 1, biped: true, speed: 1.7, stride: 3.6, turn: 0.7, shy: 14, call: 'trex', box: [1.1, 5.6, 4.6], big: true,
    col: { top: '#6b5636', side: '#8a6e46', belly: '#cdb48c', stripe: '#4f3f28' }, stripes: 1.1,
    spine: [[-6.4, 2.9, 0.06, 0.06, 0.06, 'tail4'], [-5.4, 3.0, 0.16, 0.16, 0.16], [-4.4, 3.15, 0.27, 0.28, 0.27, 'tail3'], [-3.2, 3.35, 0.42, 0.44, 0.42], [-2.0, 3.55, 0.58, 0.6, 0.6, 'tail2'], [-1.0, 3.7, 0.78, 0.78, 0.84, 'tail1'],
      [0.0, 3.8, 0.95, 0.86, 1.06, 'hip'], [1.0, 3.86, 1.0, 0.9, 1.25], [2.0, 3.95, 0.9, 0.86, 1.2, 'chest'], [2.8, 4.25, 0.62, 0.62, 0.76], [3.4, 4.55, 0.5, 0.52, 0.56, 'neck'],
      [3.9, 4.78, 0.52, 0.58, 0.46, 'head'], [4.5, 4.78, 0.54, 0.52, 0.34], [5.2, 4.64, 0.43, 0.4, 0.22], [5.7, 4.52, 0.3, 0.3, 0.15], [5.98, 4.46, 0.12, 0.15, 0.07]],
    legs: [{ p: 'hip', j: [[0.75, 3.4, 0.2], [0.86, 2.0, 0.95], [0.8, 0.72, -0.25], [0.8, 0.06, 0.62]], r: [0.58, 0.36, 0.21, 0.18], foot: [0.55, 0.16], claws: true }],
    arms: [{ j: [[0.6, 3.5, 2.3], [0.72, 3.1, 2.6], [0.62, 3.25, 2.95]], r: [0.15, 0.1, 0.07] }],
    jaw: { z0: 3.85, z1: 5.85, y: 4.42, w: 0.48, d: 0.32 }, eye: [0.44, 5.0, 4.35, 0.11], teeth: true,
  },
  raptor: {
    name: 'Velociraptor', fact: 'kicsi, fürge, falkában jár', ico: '🦖', count: 4, biped: true, speed: 2.8, stride: 1.5, turn: 2.2, shy: 10, call: 'raptor', box: [0.4, 1.9, 1.6],
    col: { top: '#86683e', side: '#a3834f', belly: '#dccaa0', stripe: '#4c3a22' }, stripes: 0.35,
    spine: [[-2.0, 1.12, 0.03, 0.03, 0.03, 'tail3'], [-1.5, 1.1, 0.06, 0.06, 0.06], [-1.0, 1.08, 0.1, 0.1, 0.1, 'tail2'], [-0.5, 1.06, 0.15, 0.16, 0.16, 'tail1'], [0, 1.05, 0.22, 0.22, 0.27, 'hip'],
      [0.4, 1.08, 0.24, 0.24, 0.3], [0.75, 1.14, 0.2, 0.2, 0.26, 'chest'], [1.0, 1.3, 0.11, 0.11, 0.12], [1.15, 1.45, 0.09, 0.1, 0.1, 'neck'], [1.27, 1.55, 0.11, 0.12, 0.1, 'head'],
      [1.45, 1.55, 0.1, 0.1, 0.07], [1.62, 1.5, 0.06, 0.06, 0.04], [1.72, 1.48, 0.02, 0.03, 0.02]],
    legs: [{ p: 'hip', j: [[0.18, 0.95, 0.05], [0.22, 0.6, 0.25], [0.2, 0.25, -0.08], [0.2, 0.03, 0.18]], r: [0.15, 0.08, 0.05, 0.05], foot: [0.22, 0.05], claws: true }],
    arms: [{ j: [[0.18, 1.0, 0.8], [0.24, 0.85, 0.92], [0.2, 0.86, 1.12]], r: [0.05, 0.04, 0.03] }],
    jaw: { z0: 1.24, z1: 1.68, y: 1.46, w: 0.09, d: 0.06 }, eye: [0.1, 1.6, 1.4, 0.03], teeth: false,
  },
  brachio: {
    name: 'Brachiosaurus', fact: 'hosszú nyakával a fák tetejét is eléri', ico: '🦕', count: 3, quad: true, speed: 1.2, stride: 4.2, turn: 0.35, shy: 18, call: 'brachio', box: [1.8, 7.5, 13.5], big: true,
    col: { top: '#55684a', side: '#6c8060', belly: '#a9aa8a', stripe: '#4a5a40' }, stripes: 0,
    spine: [[-11.0, 3.0, 0.08, 0.08, 0.08, 'tail4'], [-9.6, 3.6, 0.18, 0.18, 0.18], [-8.2, 4.3, 0.3, 0.3, 0.3, 'tail3'], [-6.6, 5.0, 0.45, 0.45, 0.45], [-5.0, 5.7, 0.66, 0.7, 0.66, 'tail2'],
      [-3.4, 6.3, 0.96, 0.95, 0.96, 'tail1'], [-1.8, 6.7, 1.36, 1.3, 1.42, 'hip'], [0, 7.0, 1.6, 1.5, 1.8], [1.8, 7.4, 1.55, 1.5, 1.86, 'chest'], [3.0, 8.1, 1.0, 1.0, 1.1],
      [3.7, 9.0, 0.72, 0.66, 0.72, 'neck1'], [4.25, 10.1, 0.56, 0.52, 0.56], [4.7, 11.1, 0.46, 0.43, 0.46, 'neck2'], [5.05, 12.0, 0.39, 0.37, 0.39], [5.35, 12.75, 0.33, 0.31, 0.33, 'neck3'],
      [5.7, 13.1, 0.38, 0.44, 0.3, 'head'], [6.2, 13.15, 0.36, 0.4, 0.27], [6.65, 12.98, 0.28, 0.25, 0.2], [6.9, 12.9, 0.12, 0.12, 0.1]],
    legs: [{ p: 'chest', j: [[1.05, 6.4, 1.9], [1.15, 3.6, 2.1], [1.1, 1.0, 2.0], [1.1, 0.05, 2.25]], r: [0.62, 0.46, 0.38, 0.44], foot: [0.6, 0.32], front: true },
      { p: 'hip', j: [[1.12, 5.9, -1.8], [1.22, 3.3, -1.4], [1.16, 1.0, -1.9], [1.16, 0.05, -1.6]], r: [0.72, 0.52, 0.42, 0.46], foot: [0.66, 0.34] }],
    dome: [0, 13.5, 6.0, 0.36],
  },
  trike: {
    name: 'Triceratops', fact: 'három szarva és nagy nyakpajzsa van', ico: '🦕', count: 3, quad: true, speed: 1.4, stride: 2.4, turn: 0.8, shy: 13, call: 'trike', box: [1.3, 4.6, 3.2],
    col: { top: '#77664a', side: '#8d7854', belly: '#c4ae86', stripe: '#5e5038' }, stripes: 0,
    spine: [[-4.6, 1.8, 0.07, 0.07, 0.07, 'tail2'], [-3.7, 2.0, 0.2, 0.2, 0.2], [-2.8, 2.25, 0.38, 0.38, 0.38, 'tail1'], [-1.6, 2.55, 0.76, 0.76, 0.82], [-0.6, 2.7, 1.06, 0.96, 1.12, 'hip'],
      [0.6, 2.65, 1.16, 1.0, 1.26], [1.7, 2.45, 1.05, 0.9, 1.16, 'chest'], [2.4, 2.2, 0.7, 0.62, 0.76, 'neck'], [2.9, 2.05, 0.6, 0.6, 0.66, 'head'], [3.6, 1.85, 0.5, 0.5, 0.55], [4.2, 1.6, 0.35, 0.32, 0.4], [4.6, 1.45, 0.14, 0.17, 0.2]],
    legs: [{ p: 'chest', j: [[0.8, 1.9, 1.7], [1.0, 1.1, 1.8], [0.95, 0.45, 1.75], [0.95, 0.03, 1.95]], r: [0.4, 0.3, 0.24, 0.26], foot: [0.36, 0.2], front: true },
      { p: 'hip', j: [[0.86, 2.2, -0.7], [0.96, 1.3, -0.35], [0.9, 0.5, -0.8], [0.9, 0.03, -0.55]], r: [0.52, 0.38, 0.28, 0.3], foot: [0.4, 0.22] }],
    trike: true, eye: [0.46, 2.35, 3.25, 0.08],
  },
  stego: {
    name: 'Stegosaurus', fact: 'lemezek a hátán, tüskék a farkán', ico: '🦕', count: 2, quad: true, speed: 1.1, stride: 2.2, turn: 0.8, shy: 12, call: 'snort', box: [1.0, 4.4, 3.6],
    col: { top: '#6b8646', side: '#7e9a56', belly: '#cbc78c', stripe: '#55703a' }, stripes: 0,
    spine: [[-4.6, 1.6, 0.05, 0.05, 0.05, 'tail3'], [-3.8, 1.85, 0.12, 0.12, 0.12], [-3.0, 2.15, 0.22, 0.22, 0.22, 'tail2'], [-2.0, 2.55, 0.4, 0.42, 0.4, 'tail1'], [-0.8, 2.85, 0.76, 0.8, 0.86, 'hip'],
      [0.4, 2.7, 0.86, 0.85, 1.0], [1.4, 2.35, 0.7, 0.7, 0.85, 'chest'], [2.2, 1.95, 0.42, 0.42, 0.5, 'neck'], [2.7, 1.65, 0.26, 0.26, 0.3, 'head'], [3.1, 1.55, 0.22, 0.2, 0.22], [3.45, 1.45, 0.12, 0.12, 0.12], [3.6, 1.42, 0.04, 0.04, 0.04]],
    legs: [{ p: 'chest', j: [[0.55, 1.6, 1.4], [0.66, 0.95, 1.5], [0.6, 0.4, 1.45], [0.6, 0.03, 1.6]], r: [0.27, 0.22, 0.18, 0.2], foot: [0.28, 0.16], front: true },
      { p: 'hip', j: [[0.6, 2.3, -0.7], [0.7, 1.4, -0.35], [0.66, 0.5, -0.75], [0.66, 0.03, -0.5]], r: [0.46, 0.32, 0.24, 0.26], foot: [0.34, 0.18] }],
    stego: true, eye: [0.2, 1.72, 2.95, 0.05],
  },
  ankylo: {
    name: 'Ankylosaurus', fact: 'páncélos hát és buzogány a farka végén', ico: '🦕', count: 2, quad: true, speed: 1.0, stride: 1.6, turn: 0.9, shy: 11, call: 'snort', box: [1.3, 3.5, 2.0],
    col: { top: '#857550', side: '#978659', belly: '#cbbb8c', stripe: '#6a5c3e' }, stripes: 0,
    spine: [[-3.6, 0.9, 0.06, 0.06, 0.06, 'tail2'], [-2.8, 1.0, 0.14, 0.12, 0.12], [-2.0, 1.15, 0.3, 0.22, 0.22, 'tail1'], [-1.0, 1.35, 0.95, 0.5, 0.45, 'hip'], [0.2, 1.4, 1.25, 0.56, 0.5],
      [1.3, 1.35, 1.05, 0.5, 0.45, 'chest'], [1.9, 1.25, 0.55, 0.35, 0.35, 'neck'], [2.3, 1.15, 0.5, 0.33, 0.32, 'head'], [2.8, 1.05, 0.45, 0.28, 0.28], [3.15, 0.95, 0.3, 0.2, 0.2], [3.3, 0.92, 0.1, 0.08, 0.08]],
    legs: [{ p: 'chest', j: [[0.7, 1.0, 1.2], [0.85, 0.6, 1.3], [0.8, 0.25, 1.25], [0.8, 0.02, 1.4]], r: [0.26, 0.2, 0.16, 0.18], foot: [0.24, 0.12], front: true },
      { p: 'hip', j: [[0.75, 1.05, -0.6], [0.85, 0.6, -0.4], [0.82, 0.25, -0.65], [0.82, 0.02, -0.45]], r: [0.31, 0.24, 0.18, 0.2], foot: [0.26, 0.13] }],
    ankylo: true, eye: [0.42, 1.25, 2.55, 0.05],
  },
  para: {
    name: 'Parasaurolophus', fact: 'a fején lévő hosszú csővel trombitál', ico: '🦕', count: 4, quad: true, speed: 1.6, stride: 2.6, turn: 0.9, shy: 14, call: 'para', box: [0.9, 4.8, 4.2],
    col: { top: '#6a8b56', side: '#86a668', belly: '#d2d3a2', stripe: '#4e6c40' }, stripes: 0.8,
    spine: [[-5.0, 2.3, 0.06, 0.06, 0.06, 'tail3'], [-4.0, 2.45, 0.18, 0.2, 0.2], [-3.0, 2.6, 0.3, 0.38, 0.36, 'tail2'], [-1.9, 2.75, 0.45, 0.55, 0.55, 'tail1'], [-0.6, 2.85, 0.76, 0.76, 0.86, 'hip'],
      [0.6, 2.75, 0.8, 0.76, 0.9], [1.6, 2.55, 0.62, 0.6, 0.7, 'chest'], [2.4, 2.75, 0.32, 0.32, 0.35], [2.9, 3.15, 0.24, 0.24, 0.26, 'neck'], [3.3, 3.45, 0.26, 0.3, 0.26, 'head'],
      [3.8, 3.4, 0.24, 0.24, 0.2], [4.3, 3.2, 0.2, 0.16, 0.14], [4.6, 3.1, 0.12, 0.1, 0.08]],
    legs: [{ p: 'chest', j: [[0.5, 2.1, 1.5], [0.6, 1.3, 1.6], [0.55, 0.5, 1.55], [0.55, 0.02, 1.7]], r: [0.21, 0.15, 0.12, 0.14], foot: [0.2, 0.12], front: true },
      { p: 'hip', j: [[0.65, 2.5, -0.6], [0.76, 1.5, -0.2], [0.7, 0.55, -0.7], [0.7, 0.02, -0.4]], r: [0.5, 0.33, 0.22, 0.25], foot: [0.34, 0.16] }],
    crest: true, eye: [0.22, 3.55, 3.55, 0.05],
  },
};
export const PTERO = { name: 'Pteranodon', fact: 'repülő hüllő, a park fölött köröz', ico: '🦅' };

// ---------------- geometria-építő (merev és lágy bőrözés) ----------------
class Builder {
  constructor() { this.pos = []; this.col = []; this.si = []; this.sw = []; this.bones = {}; this.list = []; }
  bone(name, p, parent) {
    const b = new THREE.Bone(); b.name = name; b.userData.bind = p.clone(); b.userData.i = this.list.length;
    if (parent) { b.position.copy(p).sub(parent.userData.bind); parent.add(b); } else b.position.copy(p);
    this.bones[name] = b; this.list.push(b); return b;
  }
  // egy csúcs: pozíció, szín, csontsúlyok [[csont, súly], ...]
  v(p, c, w) { this.pos.push(p.x, p.y, p.z); this.col.push(c.r, c.g, c.b); const a = [0, 0, 0, 0], b = [0, 0, 0, 0]; w.slice(0, 4).forEach(([bn, ww], i) => { a[i] = this.bones[bn].userData.i; b[i] = ww; }); this.si.push(...a); this.sw.push(...b); }
  tri(a, b, c, col, wa, wb = wa, wc = wa) { this.v(a, col, wa); this.v(b, col, wb); this.v(c, col, wc); }
  // merev test: egy THREE geometria egyetlen csonthoz kötve
  rigid(geo, color, bone) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, c = new THREE.Color(color), w = [[bone, 1]];
    for (let i = 0; i < P.count; i += 3) { const a = new V3().fromBufferAttribute(P, i), b = new V3().fromBufferAttribute(P, i + 1), d = new V3().fromBufferAttribute(P, i + 2); this.tri(a, b, d, c, w); }
  }
  // gyűrűkből álló cső: rings = [{p, tx, side, up, rw, ru, rd, w:[[csont,súly]], col: (szög, i) => szín}]
  tube(rings, N, colorFn, capEnds = true) {
    const pts = rings.map((r) => { const a = []; for (let k = 0; k < N; k++) { const t = k / N * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); const sc = Math.sign(c) * Math.pow(Math.abs(c), 0.85), ss = s > 0 ? Math.pow(s, 0.9) : -Math.pow(-s, 1.05); a.push(r.p.clone().addScaledVector(r.side, r.rw * sc).addScaledVector(r.up, ss > 0 ? r.ru * ss : r.rd * ss)); } return a; });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < N; k++) {
      const k2 = (k + 1) % N, a = pts[i][k], b = pts[i][k2], c = pts[i + 1][k2], d = pts[i + 1][k], col = colorFn((k + 0.5) / N * Math.PI * 2, i);
      this.tri(a, c, b, col, rings[i].w, rings[i + 1].w, rings[i].w); this.tri(a, d, c, col, rings[i].w, rings[i + 1].w, rings[i + 1].w);
    }
    if (capEnds) for (const [i, dir] of [[0, -1], [rings.length - 1, 1]]) {
      const r = rings[i], tip = r.p.clone().addScaledVector(r.tx, dir * Math.max(r.rw, r.ru) * 0.6), col = colorFn(Math.PI * 1.5, i);
      for (let k = 0; k < N; k++) { const a = pts[i][k], b = pts[i][(k + 1) % N]; if (dir > 0) this.tri(a, b, tip, col, r.w); else this.tri(b, a, tip, col, r.w); }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.computeVertexNormals(); return g;
  }
}
const X = new V3(1, 0, 0);
// gyűrű-keret egy irány mentén
function frame(t) {
  t = t.clone().normalize();
  let side = new V3().crossVectors(new V3(0, 1, 0), t); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize();
  if (side.x < 0) side.negate();
  const up = new V3().crossVectors(t, side).normalize(); if (up.y < 0) up.negate();
  return { t, side, up };
}

export function buildCreature(S, seed) {
  const B = new Builder(), rnd = mulberry32(seed);
  const C = Object.fromEntries(Object.entries(S.col).map(([k, v]) => [k, new THREE.Color(v)]));
  const jit = (c, a = 0.06) => c.clone().multiplyScalar(1 - a + rnd() * a * 2);
  // --- gerinc: csontok
  const R = S.spine.map(([z, y, w, ht, hb, j]) => ({ p: new V3(0, y, z), w, ht, hb, j }));
  const hipI = R.findIndex((r) => r.j === 'hip');
  B.bone('hip', R[hipI].p, null);
  let par = B.bones.hip; for (let i = hipI + 1; i < R.length; i++) if (R[i].j) par = B.bone(R[i].j, R[i].p, par);
  par = B.bones.hip; for (let i = hipI - 1; i >= 0; i--) if (R[i].j) par = B.bone(R[i].j, R[i].p, par);
  // ívhossz és súlyok
  const s = [0]; for (let i = 1; i < R.length; i++) s.push(s[i - 1] + R[i].p.distanceTo(R[i - 1].p));
  const J = R.map((r, i) => r.j ? i : -1).filter((i) => i >= 0);
  const rings = R.map((r, i) => {
    let a = -1, b = -1; for (const j of J) { if (j <= i) a = j; if (j >= i && b < 0) b = j; }
    let w; if (a < 0) w = [[R[b].j, 1]]; else if (b < 0 || a === b) w = [[R[a].j, 1]]; else { const t = (s[i] - s[a]) / (s[b] - s[a]); w = [[R[a].j, 1 - t], [R[b].j, t]]; }
    const prev = R[Math.max(0, i - 1)].p, next = R[Math.min(R.length - 1, i + 1)].p, f = frame(next.clone().sub(prev));
    return { p: r.p, tx: f.t, side: f.side, up: f.up, rw: r.w, ru: r.ht, rd: r.hb, w, z: r.p.z };
  });
  const zHead = R.find((r) => r.j === 'head').p.z;
  const bodyCol = (ang, i) => {
    const sy = Math.sin(ang), z = rings[i].z;
    let c = sy > 0.3 ? C.top : sy > -0.35 ? C.side : C.belly;
    if (S.stripes && sy > -0.2 && z < zHead && Math.sin(z * 3.2 / S.stripes) > 0.55) c = C.stripe;
    return jit(c, 0.05);
  };
  B.tube(rings, 12, bodyCol);
  // --- lábak
  const legBones = [];
  for (const L of S.legs) for (const sd of [1, -1]) {
    const jp = L.j.map(([x, y, z]) => new V3(x * sd, y, z)), nm = `${L.front ? 'f' : 'h'}${sd > 0 ? 'L' : 'R'}`;
    const b0 = B.bone(nm + '0', jp[0], B.bones[L.p]), b1 = B.bone(nm + '1', jp[1], b0), b2 = B.bone(nm + '2', jp[2], b1);
    legBones.push({ nm, b: [b0, b1, b2], front: !!L.front, side: sd });
    const mk = (p, dir, r, w) => { const f = frame(dir); return { p, tx: f.t, side: f.side, up: f.up, rw: r, ru: r, rd: r, w }; };
    const d01 = jp[1].clone().sub(jp[0]), d12 = jp[2].clone().sub(jp[1]), r = L.r;
    const legRings = [
      mk(jp[0].clone().addScaledVector(d01.clone().normalize(), -r[0] * 0.5), d01, r[0] * 0.9, [[nm + '0', 1]]),
      mk(jp[0].clone().lerp(jp[1], 0.45), d01, (r[0] + r[1]) / 2 * 1.08, [[nm + '0', 1]]),
      mk(jp[1], d01.clone().add(d12), r[1], [[nm + '0', 0.5], [nm + '1', 0.5]]),
      mk(jp[1].clone().lerp(jp[2], 0.5), d12, (r[1] + r[2]) / 2, [[nm + '1', 1]]),
      mk(jp[2], d12, r[2], [[nm + '1', 0.4], [nm + '2', 0.6]]),
    ];
    B.tube(legRings, 8, (ang) => jit(Math.sin(ang) > 0.5 ? C.top : C.side, 0.04));
    // lábfej: lapos ék a lábujjak felé, ragadozóknál karmok
    const [fl, fh] = L.foot, toe = jp[3], heel = jp[2].clone(); heel.y = Math.min(heel.y, toe.y + fh + 0.05);
    const fd = toe.clone().sub(jp[2]); fd.y = 0; const fdir = fd.lengthSq() > 1e-4 ? fd.normalize() : new V3(0, 0, 1);
    const fw = new THREE.BoxGeometry(fl * (L.claws ? 0.8 : 1.1), fh, Math.max(fl * 1.3, jp[2].distanceTo(toe) * 0.8));
    fw.lookAt(fdir); fw.translate(toe.x - fdir.x * fl * 0.35, toe.y + fh / 2 - 0.02, toe.z - fdir.z * fl * 0.35);
    B.rigid(fw, jit(C.side), nm + '2');
    { const lg = new THREE.CylinderGeometry(r[2] * 0.9, r[2], Math.max(0.05, jp[2].y - toe.y - fh * 0.5), 7); lg.translate(jp[2].x, (jp[2].y + toe.y + fh * 0.5) / 2, jp[2].z); B.rigid(lg, jit(C.side), nm + '2'); }
    if (L.claws) for (const o of [-1, 0, 1]) { const cg = new THREE.ConeGeometry(fl * 0.12, fl * 0.45, 5); cg.rotateX(Math.PI / 2); cg.translate(toe.x + o * fl * 0.25, toe.y + 0.04, toe.z + fl * 0.45); B.rigid(cg, '#e9e1cf', nm + '2'); }
  }
  // --- karok (két lábon járóknál)
  if (S.arms) for (const A of S.arms) for (const sd of [1, -1]) {
    const jp = A.j.map(([x, y, z]) => new V3(x * sd, y, z)), nm = `a${sd > 0 ? 'L' : 'R'}`;
    const b0 = B.bone(nm, jp[0], B.bones.chest);
    const mk = (p, dir, r) => { const f = frame(dir); return { p, tx: f.t, side: f.side, up: f.up, rw: r, ru: r, rd: r, w: [[nm, 1]] }; };
    B.tube([mk(jp[0], jp[1].clone().sub(jp[0]), A.r[0]), mk(jp[1], jp[2].clone().sub(jp[0]), A.r[1]), mk(jp[2], jp[2].clone().sub(jp[1]), A.r[2])], 6, () => jit(C.side, 0.04));
    for (const o of [-1, 1]) { const cg = new THREE.ConeGeometry(A.r[2] * 0.5, A.r[2] * 3, 4); cg.rotateX(Math.PI * 0.75); cg.translate(jp[2].x + o * A.r[2] * 0.6, jp[2].y - A.r[2], jp[2].z + A.r[2]); B.rigid(cg, '#e9e1cf', nm); }
  }
  // --- fej: szem, állkapocs, fogak
  if (S.eye) { const [ex, ey, ez, er] = S.eye; for (const sd of [1, -1]) { const g = new THREE.SphereGeometry(er, 8, 6); g.translate(ex * sd, ey, ez); B.rigid(g, S.eyeCol || '#141414', 'head'); if (S.eyeCol) { const pu = new THREE.BoxGeometry(er * 0.35, er * 1.3, er * 0.5); pu.translate(ex * sd + sd * er * 0.75, ey, ez + er * 0.3); B.rigid(pu, '#111111', 'head'); } const g2 = new THREE.SphereGeometry(er * 0.45, 6, 4); g2.translate(ex * sd + sd * er * 0.55, ey + er * 0.35, ez + er * 0.4); B.rigid(g2, '#ffffff', 'head'); } }
  if (S.jaw) {
    const Jw = S.jaw, jb = B.bone('jaw', new V3(0, Jw.y, Jw.z0), B.bones.head);
    const N = 6, rg = [];
    for (let i = 0; i <= N; i++) { const t = i / N, z = Jw.z0 + (Jw.z1 - Jw.z0) * t, w = Jw.w * (1 - t * 0.65), d = Jw.d * (1 - t * 0.5), p = new V3(0, Jw.y - d * 0.5 + t * Jw.d * 0.3, z); rg.push({ p, tx: new V3(0, 0, 1), side: new V3(1, 0, 0), up: new V3(0, 1, 0), rw: w, ru: d * 0.5, rd: d * 0.5, w: [['jaw', 1]] }); }
    B.tube(rg, 8, (a) => jit(Math.sin(a) > 0 ? C.side : C.belly, 0.04));
    if (S.teeth) for (let i = 0; i < 9; i++) for (const sd of [1, -1]) { const t = i / 9, z = Jw.z0 + 0.25 + (Jw.z1 - Jw.z0 - 0.4) * t, w = Jw.w * (1 - t * 0.65) * 0.92; const g = new THREE.ConeGeometry(0.035, 0.12, 4); g.rotateX(Math.PI); g.translate(w * sd, Jw.y + 0.02 - t * 0.02, z); B.rigid(g, '#f4f0e2', 'head'); }
  }
  // --- fajonkénti díszek
  const rgd = (g, c, b) => B.rigid(g, c, b);
  if (S.dome) { const [x, y, z, r] = S.dome; const g = new THREE.SphereGeometry(r, 8, 6); g.scale(1, 0.75, 1.3); g.translate(x, y, z); rgd(g, S.col.top, 'head'); }
  if (S.trike) {
    // nyakpajzs (félkör lemez hátrafelé-felfelé), szarvak, csőr
    const fr = new THREE.CylinderGeometry(1.45, 1.45, 0.14, 14, 1, false, Math.PI - 1.25, 2.5); fr.rotateX(Math.PI / 2 - 0.55); fr.translate(0, 2.35, 2.55); rgd(fr, '#cf7a3a', 'head');
    for (let i = 0; i < 9; i++) { const a = -1.15 + i * 0.29, g = new THREE.ConeGeometry(0.12, 0.3, 4); g.translate(0, 0.15, 0); g.rotateZ(-a); g.rotateX(-0.55); g.translate(Math.sin(a) * 1.45, 2.35 + Math.cos(a) * 1.45 * Math.cos(0.55), 2.55 - Math.cos(a) * 1.45 * Math.sin(0.55)); rgd(g, '#f0dfb8', 'head'); }
    for (let i = 0; i < 6; i++) { const g = new THREE.SphereGeometry(0.16, 5, 4); const a = -0.9 + i * 0.36; g.translate(Math.sin(a) * 0.95, 2.4 + Math.cos(a) * 0.9 * 0.85, 2.3 - Math.cos(a) * 0.9 * 0.5); rgd(g, '#7a3a22', 'head'); }
    for (const sd of [1, -1]) { const g = new THREE.ConeGeometry(0.13, 1.2, 6); g.translate(0, 0.6, 0); g.rotateX(1.0); g.translate(0.3 * sd, 2.45, 3.05); rgd(g, '#efe3c6', 'head'); }
    { const g = new THREE.ConeGeometry(0.11, 0.5, 6); g.translate(0, 0.25, 0); g.rotateX(0.5); g.translate(0, 1.95, 4.05); rgd(g, '#efe3c6', 'head'); }
    { const g = new THREE.ConeGeometry(0.16, 0.45, 6); g.rotateX(Math.PI / 2 + 0.6); g.translate(0, 1.45, 4.62); rgd(g, '#4a4036', 'head'); }
  }
  if (S.stego) {
    // két sor váltakozó lemez a háton, négy tüske a farok végén
    const plate = (z, y, h, w, sd, bone) => { const g = new THREE.BufferGeometry(); const P = [0, 0, -w, 0, 0, w, 0, h, 0.15 * w]; g.setAttribute('position', new THREE.Float32BufferAttribute([...P, P[0], P[1], P[2], P[6], P[7], P[8], P[3], P[4], P[5]], 3)); g.scale(1, 1, 1); g.rotateZ(sd * 0.18); g.translate(sd * 0.16, y, z); rgd(g, '#c9643a', bone); const t = new THREE.ConeGeometry(0.05, h * 0.3, 4); t.translate(sd * 0.16 + Math.sin(sd * 0.18) * -h, y + h * 0.92, z + 0.15 * w); rgd(t, '#e8a640', bone); };
    const sp = (z) => { let best = R[0]; for (const r of R) if (Math.abs(r.p.z - z) < Math.abs(best.p.z - z)) best = r; return best; };
    const nb = (z) => z > 1.8 ? 'neck' : z > 0.3 ? 'chest' : z > -1.4 ? 'hip' : z > -2.5 ? 'tail1' : 'tail2';
    for (let i = 0; i < 9; i++) { const z = 2.1 - i * 0.58, r = sp(z), h = 0.45 + Math.sin(Math.min(1, (i + 1) / 8) * Math.PI) * 0.6; plate(z, r.p.y + r.ht * 0.85, h, 0.32 + h * 0.15, i % 2 ? 1 : -1, nb(z)); }
    for (const [sd, a] of [[1, 0.5], [-1, 0.5], [1, 0.95], [-1, 0.95]]) { const g = new THREE.ConeGeometry(0.07, 0.75, 5); g.translate(0, 0.37, 0); g.rotateZ(-sd * a); g.rotateX(-0.6); g.translate(sd * 0.1, 1.72, -4.05 - (a > 0.7 ? 0.3 : 0)); rgd(g, '#efe3c6', 'tail3'); }
  }
  if (S.ankylo) {
    // farokbuzogány, oldaltüskék, páncélpúpok
    for (const sd of [1, -1]) { const g = new THREE.SphereGeometry(0.34, 7, 5); g.scale(1, 0.7, 1.1); g.translate(sd * 0.22, 0.88, -3.55); rgd(g, '#cdbd92', 'tail2'); }
    for (let i = 0; i < 7; i++) for (const sd of [1, -1]) { const z = 1.3 - i * 0.42, g = new THREE.ConeGeometry(0.09, 0.32, 4); g.rotateZ(-sd * Math.PI / 2 + sd * 0.2); g.translate(sd * (1.12 - Math.abs(z) * 0.05), 1.3, z); rgd(g, '#dccca2', z > 0.3 ? 'chest' : 'hip'); }
    for (let i = 0; i < 12; i++) { const z = 1.2 - (i % 6) * 0.42, x = (i < 6 ? 0.35 : -0.35), g = new THREE.ConeGeometry(0.1, 0.18, 4); g.translate(x, 1.92, z); rgd(g, '#b8a578', z > 0.3 ? 'chest' : 'hip'); }
    for (const sd of [1, -1]) { const g = new THREE.ConeGeometry(0.07, 0.22, 4); g.rotateZ(-sd * 1.0); g.translate(sd * 0.48, 1.4, 2.4); rgd(g, '#dccca2', 'head'); }
  }
  if (S.extra) S.extra(rgd); // fajra szabott kiegészítők (pl. a cápa uszonyai)
  if (S.crest) {
    // hosszú, hátrafelé ívelő cső a fején
    const pts = [new V3(0, 3.6, 3.6), new V3(0, 3.95, 3.0), new V3(0, 4.25, 2.3), new V3(0, 4.4, 1.75)];
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.12, 6, false); rgd(g, '#d8663a', 'head');
    const cap = new THREE.SphereGeometry(0.12, 6, 4); cap.translate(0, 4.4, 1.75); rgd(cap, '#d8663a', 'head');
  }
  if (S.scutes) {
    // páncélpikkely-sorok a háton és a farkon (krokodil)
    const sp = (z) => { let best = R[0]; for (const r of R) if (Math.abs(r.p.z - z) < Math.abs(best.p.z - z)) best = r; return best; };
    const nb = (z) => z > 1.2 ? 'neck' : z > 0.5 ? 'chest' : z > -0.25 ? 'hip' : z > -0.75 ? 'tail1' : z > -1.25 ? 'tail2' : z > -1.7 ? 'tail3' : 'tail4';
    for (let z = 1.15; z > -2.2; z -= 0.17) { const r = sp(z), rows = z > -0.3 ? [-0.6, -0.2, 0.2, 0.6] : [-0.35, 0.35], h = z > -0.3 ? 0.07 : 0.09 * (1 - (-z - 0.3) / 2.2) + 0.03;
      for (const o of rows) { const g = new THREE.ConeGeometry(0.035 + h * 0.3, h, 4); g.translate(o * r.w * 0.8, r.p.y + r.ht * 0.95 + h * 0.35 - Math.abs(o) * 0.03, z); rgd(g, S.col.stripe, nb(z)); } }
  }
  // --- háló
  const geo = B.geometry();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75, metalness: 0.0, side: THREE.DoubleSide });
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(B.bones.hip); mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(B.list));
  geo.computeBoundingSphere(); mesh.boundingSphere = geo.boundingSphere.clone(); mesh.boundingSphere.radius *= 1.35;
  mesh.castShadow = true; mesh.receiveShadow = true;
  const chain = (prefix) => B.list.filter((b) => b.name.startsWith(prefix)).sort((a, b) => a.name.localeCompare(b.name));
  return { mesh, bones: B.bones, legs: legBones, tail: chain('tail'), neck: B.list.filter((b) => b.name.startsWith('neck')) };
}

// ---------------- egy dínó ----------------
class Dino {
  constructor(scene, world, S, kind, zone, seed) {
    this.world = world; this.S = S; this.kind = kind; this.zone = zone; this.rnd = mulberry32(seed);
    const C = buildCreature(S, seed);
    this.mesh = C.mesh; this.bones = C.bones; this.legs = C.legs; this.tail = C.tail; this.neck = C.neck;
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ'; this.root.add(this.mesh); scene.add(this.root);
    const a = this.rnd() * Math.PI * 2, r = Math.sqrt(this.rnd()) * zone.r * 0.8;
    this.x = zone.x + Math.cos(a) * r; this.z = zone.z + Math.sin(a) * r; this.yaw = this.rnd() * Math.PI * 2;
    this.v = 0; this.ph = this.rnd() * 6; this.state = 'idle'; this.t = 0; this.dur = 2 + this.rnd() * 6; this.tx = this.x; this.tz = this.z;
    this.look = 0; this.lookT = 0; this.graze = 0; this.callT = 6 + this.rnd() * 20; this.calling = 0; this.flee = 0; this.gait = 0;
    const [hw, hd, h] = S.box; this.h = h; this.box = world.addBox(this.x, this.z, hw, hd, this.yaw, h); this.box.nocam = true; this.box.dino = this;
    this.hipY = this.bones.hip.userData.bind.y; this.pitch = 0; this.lastStep = 0;
    this.radius = Math.max(hw, hd * 0.6);
  }
  pickTarget(awayX, awayZ) {
    const Z = this.zone, P = DINOPARK;
    if (awayX != null) { const dx = this.x - awayX, dz = this.z - awayZ, d = Math.hypot(dx, dz) || 1; this.tx = this.x + dx / d * 22; this.tz = this.z + dz / d * 22; }
    else { const a = this.rnd() * Math.PI * 2, r = Math.sqrt(this.rnd()) * Z.r; this.tx = Z.x + Math.cos(a) * r; this.tz = Z.z + Math.sin(a) * r; }
    this.tx = clamp(this.tx, P.x0 + 10, P.x1 - 10); this.tz = clamp(this.tz, P.z0 + 10, P.z1 - 10);
    // ne kóboroljon túl messze a saját helyétől
    const dz = Math.hypot(this.tx - Z.x, this.tz - Z.z); if (dz > Z.r * 1.5) { const k = Z.r * 1.5 / dz; this.tx = Z.x + (this.tx - Z.x) * k; this.tz = Z.z + (this.tz - Z.z) * k; }
  }
  update(dt, time, others, obs, events, near) {
    const S = this.S, W = this.world;
    this.t += dt;
    // ijedősség: ha jármű vagy gyalogos jön közel, békésen odébb áll
    let threat = null;
    for (const o of obs) { const d = Math.hypot(o.x - this.x, o.z - this.z) - this.radius; if (d < S.shy + o.v * 0.8 && (!threat || d < threat.d)) threat = { ...o, d }; }
    if (threat && (this.state !== 'walk' || this.flee <= 0)) { this.pickTarget(threat.x, threat.z); this.state = 'walk'; this.t = 0; this.flee = 3 + this.rnd() * 2; }
    this.flee -= dt;
    if (this.state === 'idle') {
      if (this.t > this.dur) { this.pickTarget(); this.state = 'walk'; this.t = 0; }
    } else if (Math.hypot(this.tx - this.x, this.tz - this.z) < 2 + this.radius * 0.5 || this.t > 40) { this.state = 'idle'; this.t = 0; this.dur = 3 + this.rnd() * (S.big ? 12 : 8); }
    // kormányzás: a cél felé, kikerülve a többieket és az akadályokat
    let wantV = 0, dyaw = 0;
    if (this.state === 'walk') {
      let dx = this.tx - this.x, dz = this.tz - this.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      for (const o of others) { if (o === this) continue; const ex = this.x - o.x, ez = this.z - o.z, d = Math.hypot(ex, ez), m = this.radius + o.radius + 2.5; if (d < m && d > 0.01) { dx += ex / d * (m - d) / m * 1.6; dz += ez / d * (m - d) / m * 1.6; } }
      for (const o of obs) { const ex = this.x - o.x, ez = this.z - o.z, d = Math.hypot(ex, ez), m = this.radius + 5; if (d < m && d > 0.01) { dx += ex / d * (m - d) / m * 2; dz += ez / d * (m - d) / m * 2; } }
      const want = Math.atan2(dx, dz); dyaw = wrapA(want - this.yaw);
      wantV = S.speed * (this.flee > 0 ? 1.6 : 1) * clamp(1 - Math.abs(dyaw) / 2.2, 0.25, 1);
      this.yaw = wrapA(this.yaw + clamp(dyaw, -S.turn * dt, S.turn * dt));
    }
    this.v += (wantV - this.v) * Math.min(1, dt * 1.5);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let nx = this.x + fx * this.v * dt, nz = this.z + fz * this.v * dt;
    // ne menjen át a többi dínón
    for (const o of others) { if (o === this) continue; const ex = nx - o.x, ez = nz - o.z, d = Math.hypot(ex, ez), m = (this.radius + o.radius) * 0.9; if (d < m && d > 0.01) { nx = o.x + ex / d * m; nz = o.z + ez / d * m; } }
    this.x = nx; this.z = nz;
    // talaj, dőlés a lejtőhöz
    const y = W.heightAt(this.x, this.z), L = Math.max(1, S.box[1] * 0.6);
    const pitchT = -Math.atan2(W.heightAt(this.x + fx * L, this.z + fz * L) - W.heightAt(this.x - fx * L, this.z - fz * L), 2 * L) * 0.8;
    this.pitch += (pitchT - this.pitch) * Math.min(1, dt * 3);
    this.root.position.set(this.x, y, this.z); this.root.rotation.set(this.pitch, this.yaw, 0);
    const B = this.box; B.x = this.x; B.z = this.z; B.yaw = this.yaw; B.c = Math.cos(this.yaw); B.s = Math.sin(this.yaw); B._top = y + this.h;
    // hívás (bőgés, trombitálás) – csak ha a játékos a közelben van
    this.callT -= dt;
    if (this.callT <= 0) { this.callT = 12 + this.rnd() * 22; if (near) { this.calling = 1.6; events.push({ type: 'call', call: S.call, x: this.x, z: this.z }); } }
    this.calling = Math.max(0, this.calling - dt);
    if (near) this.animate(dt, time, events);
  }
  animate(dt, time, events) {
    const S = this.S, bones = this.bones;
    this.gait += ((this.v > 0.15 ? 1 : 0) - this.gait) * Math.min(1, dt * 3);
    const prev = this.ph; this.ph += this.v / S.stride * Math.PI * 2 * dt;
    const g = this.gait, ph = this.ph;
    // lábak: hátsók ellentétesen, mellsők átlósan
    const A = S.biped ? 0.55 : 0.36, K = S.biped ? 0.7 : 0.5;
    for (const L of this.legs) {
      const off = (L.side > 0 ? 0 : Math.PI) + (L.front ? Math.PI : 0), th = ph + off;
      const sw = Math.sin(th), lift = Math.max(0, Math.cos(th));
      const r0 = -A * sw * g, r1 = K * lift * g;
      L.b[0].rotation.x = r0; L.b[1].rotation.x = r1; L.b[2].rotation.x = -(r0 + r1) * 0.85;
    }
    // lépéshang a nagyoknál
    if (S.big && g > 0.5 && Math.floor((prev) / Math.PI) !== Math.floor(ph / Math.PI)) events.push({ type: 'step', x: this.x, z: this.z, big: S.box[2] });
    // test: billegés, ringás
    const bob = S.biped ? (1 - Math.cos(2 * ph)) * 0.5 : (1 - Math.cos(2 * ph)) * 0.5;
    bones.hip.position.y = this.hipY - bob * (S.biped ? 0.07 : 0.05) * this.hipY * 0.25 * g;
    bones.hip.rotation.z = Math.sin(ph) * (S.biped ? 0.05 : 0.025) * g;
    bones.hip.rotation.y = Math.sin(ph) * 0.04 * g;
    // farok: lassú legyezés
    this.tail.forEach((b, i) => { b.rotation.y = Math.sin(time * 1.1 + i * 0.7 + this.ph * 0.5) * 0.06 * (i + 1) * (0.5 + g * 0.5); b.rotation.x = Math.sin(time * 0.7 + i) * 0.015 * (i + 1); });
    // fej: körülnéz, legel, hívásnál felemeli
    this.lookT -= dt; if (this.lookT <= 0) { this.lookT = 1.5 + this.rnd() * 4; this.lookTo = (this.rnd() - 0.5) * (this.state === 'idle' ? 1.2 : 0.4); this.grazeTo = this.state === 'idle' && !S.biped && this.rnd() < 0.6 ? 1 : 0; }
    this.look += ((this.lookTo || 0) - this.look) * Math.min(1, dt * 1.5);
    this.graze += ((this.calling > 0 ? -0.6 : this.grazeTo || 0) - this.graze) * Math.min(1, dt * 1.2);
    const nk = this.neck.length ? this.neck : [bones.chest];
    const gz = S.quad ? (S.box[2] > 10 ? 0.12 : 0.32) : 0.12;
    for (const b of nk) { b.rotation.y = this.look / (nk.length + 1); b.rotation.x = this.graze * gz + (S.box[2] > 10 ? Math.sin(time * 0.4 + this.ph * 0.1) * 0.05 : 0); }
    bones.head.rotation.y = this.look / (nk.length + 1); bones.head.rotation.x = this.graze * gz * 0.8 + Math.sin(time * 1.7) * 0.02;
    if (bones.jaw) bones.jaw.rotation.x = this.calling > 0 ? Math.sin(Math.min(1, this.calling / 1.6) * Math.PI) * 0.45 : Math.max(0, Math.sin(time * 0.9) - 0.9) * 0.6;
    if (bones.aL) { bones.aL.rotation.x = Math.sin(time * 1.3) * 0.15; bones.aR.rotation.x = Math.sin(time * 1.3 + 1) * 0.15; }
  }
}

// ---------------- Pteranodon: köröz a park fölött ----------------
class Ptero {
  constructor(scene, i) {
    const k = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: '#a2774f', flatShading: true, roughness: 0.8, side: THREE.DoubleSide }), wm = new THREE.MeshStandardMaterial({ color: '#8a5e40', flatShading: true, roughness: 0.85, side: THREE.DoubleSide });
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), mat); body.scale.set(0.3, 0.28, 0.9); k.add(body);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.7, 6), mat); head.rotation.x = Math.PI / 2; head.position.set(0, 0.2, 1.4); k.add(head);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.1, 1.0, 4), new THREE.MeshStandardMaterial({ color: '#c8643a', flatShading: true })); crest.rotation.x = -Math.PI / 2 - 0.3; crest.position.set(0, 0.35, 0.35); k.add(crest);
    this.wings = [];
    for (const sd of [1, -1]) {
      const sh = new THREE.Group(); sh.position.set(sd * 0.22, 0.1, 0.2); k.add(sh);
      const g1 = new THREE.BufferGeometry(); g1.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, sd * 1.7, 0, 0.25, 0, 0, -0.55, sd * 1.7, 0, 0.25, sd * 1.7, 0, -0.45, 0, 0, -0.55], 3)); g1.computeVertexNormals();
      sh.add(new THREE.Mesh(g1, wm));
      const tip = new THREE.Group(); tip.position.set(sd * 1.7, 0, 0); sh.add(tip);
      const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.25, sd * 1.8, 0, -0.35, 0, 0, -0.45], 3)); g2.computeVertexNormals();
      tip.add(new THREE.Mesh(g2, wm)); this.wings.push({ sh, tip, sd });
    }
    k.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.root = k; scene.add(k);
    this.r = 55 + i * 18; this.a = i * 2.1; this.h = 30 + i * 6; this.w = 0.12 - i * 0.015; this.flapT = 0; this.i = i;
    const P = DINOPARK; this.cx = (P.x0 + P.x1) / 2; this.cz = (P.z0 + P.z1) / 2 + (i - 1) * 40;
    this.callT = 10 + i * 7; this.x = this.cx; this.z = this.cz;
  }
  update(dt, time, world, events, near) {
    this.a += this.w * dt;
    const x = this.cx + Math.cos(this.a) * this.r, z = this.cz + Math.sin(this.a) * this.r * 0.8, y = world.heightAt(x, z) * 0.3 + this.h + Math.sin(time * 0.3 + this.i) * 4;
    const dx = -Math.sin(this.a) * this.r, dz = Math.cos(this.a) * this.r * 0.8;
    this.root.position.set(x, y, z); this.root.rotation.set(0, Math.atan2(dx, dz), -0.35); this.x = x; this.z = z;
    // időnként csapkod, máskor siklik
    const flap = (Math.sin(time * 0.35 + this.i * 2) > 0.2) ? 1 : 0; this.flapT += (flap - this.flapT) * Math.min(1, dt * 2);
    const f = Math.sin(time * 4.2 + this.i) * 0.55 * this.flapT;
    for (const W of this.wings) { W.sh.rotation.z = W.sd * (f + 0.05); W.tip.rotation.z = W.sd * f * 0.6; }
    this.callT -= dt; if (this.callT <= 0) { this.callT = 15 + Math.random() * 20; if (near) events.push({ type: 'call', call: 'ptero', x, z }); }
  }
}

// ---------------- az egész park ----------------
export class Dinos {
  constructor(scene, world) {
    this.world = world; this.list = []; this.pteros = []; this.events = [];
    let seed = 7;
    for (const Z of DINO_ZONES) { const S = SPECIES[Z.k]; for (let i = 0; i < S.count; i++) this.list.push(new Dino(scene, world, S, Z.k, Z, seed++ * 1013)); }
    for (let i = 0; i < 3; i++) this.pteros.push(new Ptero(scene, i));
  }
  // obs: a játékos és a járművek [{x, z, v}], cam: a kamera helye
  update(dt, time, obs, cam) {
    const E = this.events; E.length = 0;
    const P = DINOPARK, inPark = cam.x > P.x0 - 120 && cam.x < P.x1 + 120 && cam.z > P.z0 - 120 && cam.z < P.z1 + 120;
    const near = obs.filter((o) => o.x > P.x0 - 30 && o.x < P.x1 + 30 && o.z > P.z0 - 30 && o.z < P.z1 + 30);
    for (const d of this.list) d.update(dt, time, this.list, near, E, inPark && Math.hypot(d.x - cam.x, d.z - cam.z) < 260);
    for (const p of this.pteros) p.update(dt, time, this.world, E, inPark);
    return E;
  }
  // a legközelebbi dínó (a névkiíráshoz)
  nearest(x, z, ptero = false) { let best = null, bd = 1e9; for (const d of this.list) { const dd = Math.hypot(d.x - x, d.z - z) - d.radius; if (dd < bd) { bd = dd; best = d; } } if (ptero) for (const p of this.pteros) { const dd = Math.hypot(p.x - x, p.z - z) - 6; if (dd < bd) { bd = dd; best = { kind: 'ptero', S: PTERO }; } } return best ? { d: best, dist: bd } : null; }
}
