import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture } from './geom.js';
import { DECO_VC, ROOF_MATS } from './deco.js';

if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

export const keep = (t) => { t.userData.keep = true; return t; };

const PLAIN_VC = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const PLAIN_STD = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0 });
// a háló geometriája a csoport koordinátáiban, az anyag színével a csúcsokban
function colored(m, inv) {
  let g = m.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)); if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const c = m.material.color, n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.morphAttributes = {}; return g;
}

// statikus hálók összevonása anyagonként (kevesebb rajzhívás telefonon)
export function mergeStatic(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMat = new Map(); const victims = [];
  const deco = [];
  group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !o.userData.dynamic && !Array.isArray(o.material) && o.material.userData.deco) deco.push(o); });
  if (deco.length > 1) {
    const merged = mergeGeometries(deco.map((m) => colored(m, inv)));
    if (merged) { const mesh = new THREE.Mesh(merged, DECO_VC); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); for (const d of deco) d.parent.remove(d); }
  }
  // egyszínű, minta és fény nélküli anyagok: a szín a csúcsokba kerül, így anyagfajtánként egyetlen rajzhívás marad
  for (const [vc, ok] of [[PLAIN_VC, (m) => m.isMeshLambertMaterial], [PLAIN_STD, (m) => m.isMeshStandardMaterial && m.metalness < 0.3]]) {
    const list = [];
    group.traverse((o) => { const m = o.material; if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !o.userData.dynamic && !Array.isArray(m) && ok(m) && !m.vertexColors && !m.map && !m.transparent && m.side === THREE.FrontSide && !m.polygonOffset && m.emissive.getHex() === 0 && !m.userData.keepMat && !m.userData.deco && !ROOF_MATS.includes(m)) list.push(o); });
    for (const cast of [true, false]) {
      const part = list.filter((o) => o.castShadow === cast); if (part.length < 2) continue;
      const merged = mergeGeometries(part.map((o) => colored(o, inv))); if (!merged) continue;
      const mesh = new THREE.Mesh(merged, vc); mesh.castShadow = cast; mesh.receiveShadow = true; group.add(mesh); for (const o of part) o.parent.remove(o);
    }
  }
  group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.dynamic || Array.isArray(o.material) || o.material === DECO_VC || o.material === PLAIN_VC || o.material === PLAIN_STD) return;
    let a = byMat.get(o.material); if (!a) { a = []; byMat.set(o.material, a); } a.push(o); victims.push(o);
  });
  for (const [mat, list] of byMat) {
    if (list.length < 2) { const i = victims.indexOf(list[0]); victims.splice(i, 1); continue; }
    const geos = list.map((m) => {
      let g = m.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      if (g.index) g = g.toNonIndexed();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      if (!mat.map && g.attributes.uv) g.deleteAttribute('uv');
      if (mat.map && !g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!mat.vertexColors && g.attributes.color) g.deleteAttribute('color');
      g.morphAttributes = {};
      return g;
    });
    const merged = mergeGeometries(geos); if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = list.some((m) => m.castShadow); mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const v of victims) v.parent.remove(v);
}

// Feliratok egy közös textúrán (egy anyag → egy rajzhívás az összevonás után).
// add(text, opts) → { u0, v0, u1, v1, aspect }
export class SignAtlas {
  constructor(w = 1024, rows = 24) {
    this.w = w; this.rows = rows; this.rh = 64; this.h = rows * this.rh; this.n = 0;
    this.cv = document.createElement('canvas'); this.cv.width = w; this.cv.height = this.h;
    this.ctx = this.cv.getContext('2d');
    this.tex = keep(new THREE.CanvasTexture(this.cv)); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mat = new THREE.MeshLambertMaterial({ map: this.tex, emissive: '#ffffff', emissiveMap: this.tex, emissiveIntensity: 0.12 });
  }
  add(text, { bg = '#ffffff', fg = '#2b2b2b', border = null, font = '900 44px ui-rounded, system-ui', width = 0, icon = '' } = {}) {
    const c = this.ctx, row = this.n++, y = row * this.rh;
    c.font = font; const tw = c.measureText((icon ? icon + ' ' : '') + text).width;
    const W = Math.min(this.w, Math.max(width, Math.ceil(tw + 40)));
    c.fillStyle = bg; c.beginPath(); c.roundRect(2, y + 3, W - 4, this.rh - 6, 12); c.fill();
    if (border) { c.strokeStyle = border; c.lineWidth = 5; c.stroke(); }
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText((icon ? icon + ' ' : '') + text, W / 2, y + this.rh / 2 + 2);
    this.tex.needsUpdate = true;
    return { u0: 0, u1: W / this.w, v0: 1 - (y + this.rh) / this.h, v1: 1 - y / this.h, aspect: W / this.rh };
  }
  // egy felirat-tábla (sík) a szöveggel; h a tábla magassága méterben
  plane(slot, h) {
    const w = h * slot.aspect, g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? slot.u1 : slot.u0, uv.getY(i) ? slot.v1 : slot.v0);
    const m = new THREE.Mesh(g, this.mat); m.receiveShadow = true; return m;
  }
}

export function textTex(text, { w = 256, h = 64, bg = '#ffffff', fg = '#2b2b2b', font = 'bold 40px system-ui', border = null, round = 10 } = {}) {
  return keep(canvasTexture(w, h, (ctx) => {
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(2, 2, w - 4, h - 4, round); ctx.fill();
    if (border) { ctx.strokeStyle = border; ctx.lineWidth = 6; ctx.stroke(); }
    ctx.fillStyle = fg; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, w / 2, h / 2 + 2);
  }));
}
