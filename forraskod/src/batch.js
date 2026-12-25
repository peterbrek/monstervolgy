import * as THREE from 'three';

// Rajzhívás-csökkentők: kevesebb, de látványra ugyanaz.

const V = new THREE.Vector3();

// Nem indexelt geometria felosztása vízszintes négyzetháló szerint, hogy ami nem látszik, azt a gép ne rajzolja ki.
export function splitByGrid(geo, size) {
  if (geo.index) geo = geo.toNonIndexed();
  const p = geo.attributes.position, n = p.count / 3, cells = new Map();
  for (let f = 0; f < n; f++) {
    const x = (p.getX(f * 3) + p.getX(f * 3 + 1) + p.getX(f * 3 + 2)) / 3, z = (p.getZ(f * 3) + p.getZ(f * 3 + 1) + p.getZ(f * 3 + 2)) / 3;
    const k = Math.floor(x / size) * 4096 + Math.floor(z / size); let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(f);
  }
  const out = [];
  for (const list of cells.values()) {
    const g = new THREE.BufferGeometry();
    for (const name in geo.attributes) {
      const A = geo.attributes[name], s = A.itemSize, src = A.array, dst = new src.constructor(list.length * 3 * s);
      list.forEach((f, i) => dst.set(src.subarray(f * 3 * s, f * 3 * s + 3 * s), i * 3 * s)); g.setAttribute(name, new THREE.BufferAttribute(dst, s, A.normalized));
    }
    g.computeBoundingSphere(); out.push(g);
  }
  return out;
}
// egy háló lecserélése a felosztott darabjaira
export function splitMesh(mesh, size) {
  const P = mesh.parent, res = splitByGrid(mesh.geometry, size).map((g) => { const m = new THREE.Mesh(g, mesh.material); m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.renderOrder = mesh.renderOrder; m.position.copy(mesh.position); m.quaternion.copy(mesh.quaternion); m.scale.copy(mesh.scale); P.add(m); return m; });
  P.remove(mesh); mesh.geometry.dispose(); return res;
}

// Mozgó alkatrészekből álló modell (sofőr, járművek, sorompó) kirajzolása egyetlen rajzhívással: minden alkatrész egy „csont”.
// Az eredeti hálók a jelenetben maradnak (a mozgatás változatlan), csak a rajzolásukat veszi át az összevont háló.
// A színek és a láthatóság változásait magától követi.
const HIDDEN = 31;
class PartSkeleton extends THREE.Skeleton {
  constructor(parts) { super([]); this.parts = parts; this.boneMatrices = new Float32Array(parts.length * 16); this.bones = parts; this.boneInverses = []; }
  init() {} calculateInverses() {} pose() {}
  update() {
    const B = this.boneMatrices, P = this.parts;
    for (let i = 0; i < P.length; i++) {
      let vis = true; for (let o = P[i]; o; o = o.parent) if (!o.visible) { vis = false; break; }
      if (vis) P[i].matrixWorld.toArray(B, i * 16); else B.fill(0, i * 16, i * 16 + 16);
    }
    if (this.boneTexture !== null) this.boneTexture.needsUpdate = true;
  }
}
// opts: { root, accept(material) → bool, material: a közös (csúcsszínes) anyag, radius: a modell sugara a gyökér körül, cast }
export class RigBatch {
  constructor(scene, { root, accept, material, radius = 4, cast = true, lift = 1 }) {
    this.root = root; this.lift = lift; const parts = [];
    root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && accept(o.material, o)) parts.push(o); });
    this.parts = parts; if (!parts.length) return;
    let n = 0; const geos = parts.map((m) => { const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry; n += g.attributes.position.count; return g; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Uint8Array(n * 4);
    let o = 0; this.ranges = [];
    geos.forEach((g, i) => {
      const c = g.attributes.position.count; pos.set(g.attributes.position.array.subarray(0, c * 3), o * 3); if (g.attributes.normal) nor.set(g.attributes.normal.array.subarray(0, c * 3), o * 3);
      const vc = parts[i].material.vertexColors && g.attributes.color ? g.attributes.color.array.slice(0, c * 3) : null;
      for (let k = 0; k < c; k++) { si[(o + k) * 4] = i; sw[(o + k) * 4] = 255; }
      this.ranges.push({ m: parts[i].material, o, c, vc, hex: -1 }); o += c;
      parts[i].layers.set(HIDDEN);
    });
    const G = this.geo = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('color', new THREE.BufferAttribute(col, 3));
    G.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); G.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    const S = this.mesh = new THREE.SkinnedMesh(G, material); S.bindMode = 'detached'; S.bind(new PartSkeleton(parts), new THREE.Matrix4());
    S.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius); S.castShadow = cast; S.receiveShadow = true; S.matrixAutoUpdate = false; S.userData.batch = this;
    scene.add(S); this.update();
  }
  update() {
    if (!this.mesh) return;
    let vis = true; for (let o = this.root; o; o = o.parent) if (!o.visible) { vis = false; break; }
    this.mesh.visible = vis; if (!vis) return;
    this.root.updateWorldMatrix(true, false);
    this.mesh.boundingSphere.center.setFromMatrixPosition(this.root.matrixWorld).y += this.lift;
    const col = this.geo.attributes.color; let dirty = false;
    for (const r of this.ranges) {
      const hex = r.m.color.getHex(); if (hex === r.hex) continue; r.hex = hex; dirty = true;
      const c = r.m.color, a = col.array;
      for (let k = 0; k < r.c; k++) { const j = (r.o + k) * 3; if (r.vc) { a[j] = c.r * r.vc[k * 3]; a[j + 1] = c.g * r.vc[k * 3 + 1]; a[j + 2] = c.b * r.vc[k * 3 + 2]; } else { a[j] = c.r; a[j + 1] = c.g; a[j + 2] = c.b; } }
    }
    if (dirty) col.needsUpdate = true;
  }
}

// példányosított háló határoló gömbje a megadott pontokból (hogy a látómezőn kívül ne rajzolódjon)
export function sphereOf(points, margin) {
  const b = new THREE.Box3(); for (const p of points) b.expandByPoint(V.set(p.x, p.y || 0, p.z));
  const s = b.getBoundingSphere(new THREE.Sphere()); s.radius += margin; return s;
}
