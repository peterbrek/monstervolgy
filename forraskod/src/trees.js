import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from './noise.js';
import { hashF, jitter } from './lowpoly.js';

// Low-poly fák: kúpokból álló fenyő, ikozaéder-lombos lombos fa, nyír és almafa; alacsony bokor.
// Csúcsszín laponként + "leaf" attribútum (0 = törzs/ág, 1 = lomb, 2 = gyümölcs) az évszakokhoz.

function part(geo, colors, leaf, { vary = 0.09, seed = 1, jit = 0, pick } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  if (jit) jitter(g, jit, seed);
  const p = g.attributes.position, n = p.count / 3, col = new Float32Array(p.count * 3), lf = new Float32Array(p.count);
  const cs = (Array.isArray(colors) ? colors : [colors]).map((c) => new THREE.Color(c)), c = new THREE.Color();
  for (let f = 0; f < n; f++) {
    const x = p.getX(f * 3), y = p.getY(f * 3), z = p.getZ(f * 3);
    const h = hashF(x + seed, y * 1.3, z - seed);
    c.copy(pick ? pick(f, h, y) : cs[Math.floor(hashF(z, x + seed, y) * cs.length) % cs.length]).multiplyScalar(1 - vary + h * vary * 2);
    const lv = leaf === 1 ? 1 + hashF(z * 1.7, y + seed, x * 1.3) * 0.45 : leaf;
    for (let k = 0; k < 3; k++) { const i = f * 3 + k; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; lf[i] = lv; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('leaf', new THREE.BufferAttribute(lf, 1));
  return g;
}
function done(parts) { const g = mergeGeometries(parts); g.computeVertexNormals(); g.computeBoundingSphere(); return g; }

const DEC = {
  trunk: [0.19, 0.33, 3.8], br: 1, seed: 44, greens: ['#4a6630', '#567238', '#637d3f', '#40592b'],
  clusters: [[1.8, 0, 4.9, 0], [1.45, 1.15, 4.2, 0.35], [1.4, -1.05, 4.3, -0.45], [1.3, 0.25, 5.9, -0.3], [1.2, -0.4, 3.8, 1.05], [1.15, 0.55, 3.9, -1.05], [1.0, -0.7, 5.5, 0.6]],
};
const BIRCH = {
  trunk: [0.1, 0.19, 5.6], br: 0.6, seed: 46, greens: ['#6a8440', '#768e47', '#829850', '#5e783a'], birch: true,
  clusters: [[1.2, 0, 6.4, 0], [1.0, 0.7, 5.5, 0.3], [1.0, -0.6, 5.7, -0.4], [0.95, 0.2, 7.3, -0.2], [0.85, -0.3, 4.9, 0.6], [0.8, 0.4, 5.0, -0.7], [0.75, -0.5, 6.8, 0.4]],
};
const APPLE = {
  trunk: [0.16, 0.26, 2.3], br: 0.75, seed: 48, greens: ['#4c6832', '#587439', '#435d2d'], apple: true,
  clusters: [[1.6, 0, 3.4, 0], [1.3, 1.1, 2.9, 0.3], [1.3, -1.0, 3.0, -0.4], [1.15, 0.3, 4.1, -0.3], [1.1, -0.5, 2.7, 1.0], [1.05, 0.6, 2.8, -1.0]],
};

function decGeo(P = DEC) {
  const parts = [], r = mulberry32(P.seed);
  const trunkC = P.birch ? null : '#5e4a3a';
  const tg = new THREE.CylinderGeometry(P.trunk[0], P.trunk[1], P.trunk[2], 6, P.birch ? 7 : 1, true); tg.translate(0, P.trunk[2] / 2, 0);
  parts.push(part(tg, trunkC || '#dad6cc', 0, P.birch ? { vary: 0.04, pick: (f, h) => new THREE.Color(h < 0.3 ? '#3a332c' : '#dad6cc') } : { vary: 0.07 }));
  for (const [rx, rz, y, len] of [[0.75, 0.2, 3.0, 1.9], [-0.7, -0.4, 3.3, 1.7], [0.3, -0.9, 3.6, 1.5], [-0.2, 0.8, 3.9, 1.4]]) {
    const b = new THREE.CylinderGeometry(0.06 * P.br, 0.12 * P.br, len * P.br, 4, 1, true); b.translate(0, len * P.br / 2, 0); b.rotateZ(rx); b.rotateX(rz); b.translate(0, y * P.trunk[2] / 3.8, 0);
    parts.push(part(b, P.birch ? '#c9c4b9' : '#5e4a3a', 0));
  }
  P.clusters.forEach(([R, cx, cy, cz], i) => {
    const g = new THREE.IcosahedronGeometry(R * 1.02, 0); g.scale(1, 0.86, 1); g.rotateY(r() * 6); g.rotateX((r() - 0.5) * 0.6); g.translate(cx, cy, cz);
    parts.push(part(g, P.greens, 1, { vary: 0.1, seed: P.seed + i * 7, jit: R * 0.22, pick: (f, h, y) => new THREE.Color(P.greens[(i + Math.floor(h * 2)) % P.greens.length]).multiplyScalar(0.86 + Math.min(0.24, Math.max(0, (y - cy + R) / (2 * R)) * 0.28)) }));
    if (P.apple) for (let k = 0; k < 3; k++) {
      const a = r() * 6.28, e = (r() - 0.2) * 1.2, d = R * 0.92;
      const f = new THREE.OctahedronGeometry(0.11, 0); f.translate(cx + Math.cos(a) * Math.cos(e) * d, cy + Math.sin(e) * d * 0.86, cz + Math.sin(a) * Math.cos(e) * d);
      parts.push(part(f, r() < 0.8 ? '#d0322a' : '#e8b020', 2, { vary: 0.05 }));
    }
  });
  return done(parts);
}

// bokor: néhány lapos lombgömb a földön (a járművek átmennek rajta)
function bushGeo() {
  const parts = [], r = mulberry32(91), greens = ['#42592c', '#4c6432', '#384e27', '#566d38'];
  const cl = [[0.95, 0, 0.72, 0], [0.75, 0.75, 0.58, 0.3], [0.75, -0.7, 0.6, -0.25], [0.7, 0.2, 0.55, -0.8], [0.65, -0.3, 0.52, 0.8], [0.6, 0.1, 1.15, 0.1]];
  cl.forEach(([R, cx, cy, cz], i) => {
    const g = new THREE.IcosahedronGeometry(R, 0); g.scale(1, 0.8, 1); g.rotateY(r() * 6); g.translate(cx, cy, cz);
    parts.push(part(g, greens, 1, { vary: 0.1, seed: 91 + i * 7, jit: R * 0.2, pick: (f, h, y) => new THREE.Color(greens[(i + Math.floor(h * 2)) % greens.length]).multiplyScalar(0.84 + Math.min(0.26, Math.max(0, (y - cy + R) / (2 * R)) * 0.3)) }));
  });
  return done(parts);
}

function conGeo() {
  const parts = [], r = mulberry32(77);
  // az alsó ágak lovasmagasság fölött kezdődnek, hogy át lehessen lovagolni a fák között
  const t = new THREE.CylinderGeometry(0.11, 0.3, 10.4, 6, 1, true); t.translate(0, 5.2, 0); parts.push(part(t, '#54402f', 0));
  const tiers = [[2.8, 2.75, 3.3], [4.55, 2.3, 3.0], [6.25, 1.8, 2.75], [7.85, 1.25, 2.6]];
  const greens = ['#2f4a34', '#36533a', '#29422f', '#3d5a40'];
  tiers.forEach(([y0, rad, h], i) => {
    const c = new THREE.ConeGeometry(rad, h, 7, 1, false); c.translate(0, y0 + h / 2, 0); c.rotateY(r() * 3);
    parts.push(part(c, greens[i], 1, { vary: 0.1, seed: 77 + i * 13, jit: 0.16 }));
  });
  return done(parts);
}

// fa-anyag: lapos árnyalás, csúcsszín, szél a példány helye szerint, "leaf" átadása az évszak-kódnak
function treeMat(uTime) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'uniform float uTime; attribute float leaf; varying float vLeaf;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vLeaf = leaf;
      #ifdef USE_INSTANCING
      float ph = instanceMatrix[3][0]*0.21 + instanceMatrix[3][2]*0.17;
      float sw = max(position.y - 2.0, 0.0) * 0.018;
      transformed.x += sin(uTime*1.3 + ph + position.y*0.3) * sw; transformed.z += cos(uTime*1.1 + ph*1.3) * sw;
      #endif`);
    sh.fragmentShader = 'varying float vLeaf;\n' + sh.fragmentShader;
  };
  m.customProgramCacheKey = () => 'lp-tree';
  return m;
}

// távoli fák: két ötoldalú kúp, illetve egy lapított lombgömb törzzsel (10–26 háromszög)
function farCon() {
  const parts = []; [[1.6, 2.5, 5.2], [5.2, 1.7, 5.0]].forEach(([y, rad, h], i) => { const c = new THREE.ConeGeometry(rad, h, 5, 1, true); c.translate(0, y + h / 2, 0); c.rotateY(i); parts.push(part(c, ['#2f4a34', '#36533a', '#29422f'], 1, { seed: 5 + i })); }); return done(parts);
}
function farDec() {
  const t = new THREE.CylinderGeometry(0.2, 0.32, 3.2, 3, 1, true); t.translate(0, 1.6, 0);
  const g = new THREE.IcosahedronGeometry(2.5, 0); g.scale(1, 0.95, 1); g.translate(0, 4.6, 0); return done([part(t, '#5e4a3a', 0), part(g, ['#4a6630', '#567238', '#40592b'], 1, { seed: 9, jit: 0.5 })]);
}

export function makeTreeAssets(uTime) {
  return {
    farCon: farCon(), farDec: farDec(),
    dec: decGeo(DEC), con: conGeo(), birch: decGeo(BIRCH), apple: decGeo(APPLE), bush: bushGeo(),
    decMat: treeMat(uTime), conMat: treeMat(uTime), autMat: treeMat(uTime), birchMat: treeMat(uTime), appleMat: treeMat(uTime), bushMat: treeMat(uTime),
  };
}
