// Dínópark: kerítés, bejárati kapu fáklyákkal és felirattal, pálmák, páfrányok, sziklák
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Kit } from './cars.js';
import { DINOPARK, DINO_ZONES, RW, WATER } from './world.js';
import { mulberry32 } from './noise.js';
import { splitByGrid } from './batch.js';
import { mergeStatic } from './util.js';

const WOOD = '#6e4a2c', WOOD2 = '#5a3a22', STONE = '#8d8a84', CABLE = '#2c2f33';
const FENCE_H = 6.2, POST_STEP = 7;
const tint = (g, c) => { g = g.index ? g.toNonIndexed() : g; if (g.attributes.uv) g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3), cc = new THREE.Color(c); for (let i = 0; i < n; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };

// pálma: enyhén hajló, gyűrűs törzs, lecsüngő levelek, kókuszdiók (8 m magas, a talpa az origóban)
function palmGeo() {
  const parts = [], segs = 7, H = 8, bend = 1.4;
  let prev = new THREE.Vector3(0, 0, 0);
  for (let i = 0; i < segs; i++) {
    const t1 = (i + 1) / segs, p = new THREE.Vector3(bend * t1 * t1, H * t1, 0), d = p.clone().sub(prev), L = d.length();
    const r0 = 0.3 - i * 0.02, r1 = r0 - 0.02;
    const g = new THREE.CylinderGeometry(r1, r0, L * 1.04, 7); g.translate(0, L / 2, 0);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())));
    g.translate(prev.x, prev.y, prev.z); parts.push(tint(g, i % 2 ? '#7f6a50' : '#6b5842')); prev = p;
  }
  const top = prev;
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2 + 0.2, pos = [], len = 4.2, w = 0.75, n = 5, ca = Math.cos(a), sa = Math.sin(a);
    const pt = (u, side) => { const r = u * len, y = 0.5 * Math.sin(u * 2.2) * len * 0.35 - u * u * 1.9, ww = w * Math.sin(Math.PI * Math.min(1, u * 1.15)) * side; return [top.x + ca * r - sa * ww, top.y + y, top.z + sa * r + ca * ww]; };
    for (let i = 0; i < n; i++) { const u0 = i / n, u1 = (i + 1) / n, a0 = pt(u0, 0), a1 = pt(u1, 0); for (const sd of [-1, 1]) { const b0 = pt(u0, sd), b1 = pt(u1, sd); pos.push(...a0, ...b0, ...a1, ...a1, ...b0, ...b1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); parts.push(tint(g, k % 2 ? '#41622c' : '#547538'));
  }
  for (let k = 0; k < 3; k++) { const a = k * 2.1, g = new THREE.IcosahedronGeometry(0.22, 0); g.translate(top.x + Math.cos(a) * 0.3, top.y - 0.35, top.z + Math.sin(a) * 0.3); parts.push(tint(g, '#6a4a28')); }
  return mergeGeometries(parts);
}
// páfrány / cikász: alacsony levélrozetta
function fernGeo() {
  const parts = [];
  { const g = new THREE.CylinderGeometry(0.18, 0.26, 0.5, 6); g.translate(0, 0.25, 0); parts.push(tint(g, '#6a5236')); }
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * Math.PI * 2, pos = [], len = 1.7 + (k % 3) * 0.25, w = 0.32, n = 4, ca = Math.cos(a), sa = Math.sin(a);
    const pt = (u, side) => { const r = u * len, y = 0.45 + Math.sin(u * 2.6) * 0.75 - u * u * 0.6, ww = w * Math.sin(Math.PI * Math.min(1, u * 1.1)) * side; return [ca * r - sa * ww, y, sa * r + ca * ww]; };
    for (let i = 0; i < n; i++) { const u0 = i / n, u1 = (i + 1) / n, a0 = pt(u0, 0), a1 = pt(u1, 0); for (const sd of [-1, 1]) { const b0 = pt(u0, sd), b1 = pt(u1, sd); pos.push(...a0, ...b0, ...a1, ...a1, ...b0, ...b1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); parts.push(tint(g, k % 2 ? '#3d5b2a' : '#516f35'));
  }
  return mergeGeometries(parts);
}

export class DinoPark {
  constructor(scene, world, atlas) {
    this.world = world; this.atlas = atlas;
    this.group = new THREE.Group(); scene.add(this.group);
    this.VC = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
    this.plantMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8, side: THREE.DoubleSide });
    this.fireMat = new THREE.MeshBasicMaterial({ color: '#ffb347' });
    this.fireMat2 = new THREE.MeshBasicMaterial({ color: '#ff6a1a' });
    const k = new Kit(); this.k = k;
    this.buildFence(k);
    this.buildGate(k);
    // a kerítés és a kapu szakaszonként, hogy csak a látható rész rajzolódjon
    for (const g of splitByGrid(k.geo(), 90)) { const m = new THREE.Mesh(g, this.VC); m.castShadow = true; m.receiveShadow = true; this.group.add(m); }
    { const sg = new THREE.Group(); for (const o of [...this.group.children]) if (o.isMesh && o.material === atlas.mat) sg.add(o); this.group.add(sg); mergeStatic(sg); }
    this.buildPlants();
  }

  // magas, elektromos kerítés farönk-oszlopokkal, négy kábellel; a kapunál nyitott
  buildFence(k) {
    const W = this.world, P = DINOPARK, G = W.dinoGate, gap = 10;
    const sides = [
      [[P.x0, P.z0], [P.x1, P.z0]], [[P.x0, P.z1], [P.x1, P.z1]], [[P.x0, P.z0], [P.x0, P.z1]],
      [[P.x1, P.z0], [P.x1, G.z - gap]], [[P.x1, G.z + gap], [P.x1, P.z1]],
    ];
    const signs = [];
    for (const [[ax, az], [bx, bz]] of sides) {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / POST_STEP)), dx = (bx - ax) / n, dz = (bz - az) / n;
      // ütköző az egész oldal mentén
      const bxm = (ax + bx) / 2, bzm = (az + bz) / 2, along = Math.abs(bx - ax) > Math.abs(bz - az);
      const box = W.addBox(bxm, bzm, along ? L / 2 : 0.35, along ? 0.35 : L / 2, 0, FENCE_H); box.nocam = true;
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const x = ax + dx * i, z = az + dz * i, y = W.heightAt(x, z);
        k.cyl(0.16, 0.2, FENCE_H + 0.4, 6, i % 2 ? WOOD : WOOD2, x, y + FENCE_H / 2 - 0.2, z);
        k.box(0.5, 0.12, 0.5, '#3b3e42', x, y + FENCE_H + 0.05, z);
        if (prev) {
          for (const h of [1.1, 2.5, 3.9, 5.3]) {
            const x0 = prev.x, z0 = prev.z, y0 = prev.y + h, y1 = y + h, l = Math.hypot(x - x0, z - z0, y1 - y0);
            const g = new THREE.BoxGeometry(0.05, 0.05, l); g.lookAt(new THREE.Vector3(x - x0, y1 - y0, z - z0));
            g.translate((x0 + x) / 2, (y0 + y1) / 2, (z0 + z) / 2); k.list.push(tint(g, CABLE));
          }
        }
        if (i % 9 === 4) signs.push({ x, y, z, ax: dx, az: dz });
        prev = { x, y, z };
      }
    }
    // figyelmeztető táblák (villám), kifelé és befelé is
    const slot = this.atlas.add('⚡', { bg: '#ffd400', fg: '#1d1d1d', border: '#1d1d1d', font: '900 56px system-ui' });
    for (const s of signs) {
      const nx = -s.az, nz = s.ax, l = Math.hypot(nx, nz) || 1, ry = Math.atan2(nx / l, nz / l);
      for (const sd of [1, -1]) { const pl = this.atlas.plane(slot, 0.7); pl.position.set(s.x + nx / l * 0.24 * sd, s.y + 1.8, s.z + nz / l * 0.24 * sd); pl.rotation.y = ry + (sd < 0 ? Math.PI : 0); this.group.add(pl); }
    }
  }

  // bejárati kapu: két nagy farönk-torony kőtalpon, fáklyákkal, fölöttük gerenda a felirattal, kitárt kapuszárnyak
  buildGate(k) {
    const W = this.world, G = W.dinoGate, x = G.x, gy = W.heightAt(x, G.z);
    this.torches = [];
    for (const s of [-1, 1]) {
      const z = G.z + s * 9.2, y = W.heightAt(x, z);
      k.box(3.0, 1.6, 3.0, STONE, x, y + 0.6, z); k.box(2.6, 0.3, 2.6, '#7b7872', x, y + 1.5, z);
      for (const [ox, oz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) k.cyl(0.55, 0.6, 11.5, 8, (ox + oz) ? WOOD : WOOD2, x + ox, y + 1.5 + 5.75, z + oz);
      for (const h of [4, 8]) k.box(2.5, 0.35, 2.5, WOOD2, x, y + h, z);
      k.box(2.9, 0.6, 2.9, WOOD2, x, y + 13.1, z);
      // fáklya a torony tetején
      k.cyl(0.55, 0.35, 0.6, 8, '#3a3d42', x, y + 13.7, z);
      const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.3, 7), this.fireMat), f2 = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 6), this.fireMat2);
      f1.position.set(x, y + 14.6, z); f2.position.set(x, y + 14.4, z); this.group.add(f1, f2); this.torches.push({ f1, f2, ph: s * 1.7 });
      const b = W.addBox(x, z, 1.6, 1.6, 0, 99); b.top = y + 14;
      // kitárt kapuszárny (befelé, az út mellé)
      const dz = G.z + s * 7.6, dy = W.heightAt(x - 4.5, dz);
      for (let i = 0; i < 9; i++) k.box(0.95, 9.5, 0.35, i % 2 ? WOOD : WOOD2, x - 0.6 - i * 0.97, dy + 4.85, dz + s * 0.2);
      for (const h of [1.5, 5, 8.6]) k.box(8.9, 0.5, 0.25, WOOD2, x - 4.9, dy + h, dz + s * 0.45);
      const db = W.addBox(x - 4.9, dz + s * 0.2, 4.5, 0.4, 0, 9.5); db.nocam = true;
    }
    // gerenda a két torony között, rajta a felirat mindkét oldalon
    k.box(1.6, 2.2, 21.6, WOOD2, x, gy + 11.6, G.z); k.box(1.9, 0.4, 22.4, WOOD, x, gy + 12.85, G.z);
    const slot = this.atlas.add('DÍNÓPARK', { bg: '#2a2016', fg: '#ffb21e', border: '#ffb21e', icon: '🦖', font: '900 52px system-ui' });
    for (const sd of [1, -1]) { const pl = this.atlas.plane(slot, 1.7); pl.position.set(x + sd * 0.83, gy + 11.6, G.z); pl.rotation.y = sd > 0 ? Math.PI / 2 : -Math.PI / 2; this.group.add(pl); }
    // a kerítés vége a tornyokhoz
    this.gate = { x, z: G.z, y: gy };
  }

  // pálmák, páfrányok és sziklák szétszórva a parkban (az út, a kerítés és a dínók tisztásai mellett)
  buildPlants() {
    const W = this.world, P = DINOPARK, rnd = mulberry32(1914);
    const palms = [], ferns = [], rocks = [];
    const trees = (W.treeSpots || []).filter((t) => t.x > P.x0 - 10 && t.x < P.x1 + 10 && t.z > P.z0 - 10 && t.z < P.z1 + 10), free = (x, z, r) => trees.every((t) => Math.abs(t.x - x) > r || Math.abs(t.z - z) > r);
    const ok = (x, z, road, fence, zone) => W.roadDist(x, z) > RW + road && W.fenceDist(x, z) > fence && W.heightAt(x, z) > WATER + 0.5 && W.slopeAt(x, z) < 0.5 && DINO_ZONES.every((Z) => Math.hypot(x - Z.x, z - Z.z) > Z.r * zone);
    for (let t = 0; t < 4000 && palms.length < 150; t++) { const x = P.x0 + rnd() * (P.x1 - P.x0), z = P.z0 + rnd() * (P.z1 - P.z0); if (ok(x, z, 3, 5, 0.85) && free(x, z, 3.5) && palms.every((p) => Math.hypot(p.x - x, p.z - z) > 7)) palms.push({ x, z }); }
    for (let t = 0; t < 6000 && ferns.length < 520; t++) { const x = P.x0 + rnd() * (P.x1 - P.x0), z = P.z0 + rnd() * (P.z1 - P.z0); if (ok(x, z, 1.5, 2, 0.6)) ferns.push({ x, z }); }
    for (let t = 0; t < 3000 && rocks.length < 40; t++) { const x = P.x0 + rnd() * (P.x1 - P.x0), z = P.z0 + rnd() * (P.z1 - P.z0); if (ok(x, z, 4, 6, 1.0) && free(x, z, 5) && rocks.every((p) => Math.hypot(p.x - x, p.z - z) > 18)) rocks.push({ x, z }); }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    // a növények 75 méteres mezőkben: csak a látható és elég közeli mezők rajzolódnak ki
    const inst = (geo, list, scale, far) => {
      const cells = new Map(), all = [];
      for (const o of list) { const s = scale(); q.setFromAxisAngle(up, rnd() * Math.PI * 2); sc.set(s, s * (0.9 + rnd() * 0.25), s); p.set(o.x, W.heightAt(o.x, o.z) - 0.1, o.z); o.s = s; o.m = m.compose(p, q, sc).clone(); all.push(o.m);
        const k = Math.floor(o.x / 75) * 4096 + Math.floor(o.z / 75); let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(o); }
      for (const a of cells.values()) {
        const im = new THREE.InstancedMesh(geo, this.plantMat, a.length); a.forEach((o, i) => im.setMatrixAt(i, o.m)); im.computeBoundingSphere(); im.receiveShadow = true; this.group.add(im);
        const c = im.boundingSphere.center; W.chunks.push({ mesh: im, x: c.x, z: c.z, far });
      }
      return all;
    };
    const pg = palmGeo(); W.allTrees.palm = inst(pg, palms, () => 0.8 + rnd() * 0.45, 400); W.addShadowProxy('palm', pg, this.plantMat);
    for (const o of palms) W.addCircle(o.x, o.z, 0.35 * o.s + 0.1, 50).tree = true;
    inst(fernGeo(), ferns, () => 0.7 + rnd() * 0.8, 190);
    // sziklák (a nagyobbak megállítják a járműveket)
    const rg = tint(new THREE.DodecahedronGeometry(1, 0), '#8d8a82');
    const ri = new THREE.InstancedMesh(rg, this.VC, rocks.length);
    rocks.forEach((o, i) => { const s = 1.2 + rnd() * 2.2; q.setFromEuler(new THREE.Euler(rnd(), rnd() * 6, rnd())); sc.set(s * (1 + rnd() * 0.5), s * 0.75, s); p.set(o.x, W.heightAt(o.x, o.z) + s * 0.25, o.z); ri.setMatrixAt(i, m.compose(p, q, sc)); W.addCircle(o.x, o.z, s * 0.9, s * 1.0); });
    ri.castShadow = true; ri.receiveShadow = true; this.group.add(ri);
    this.palms = palms;
  }

  update(time, night) {
    for (const t of this.torches) {
      const f = 1 + Math.sin(time * 11 + t.ph) * 0.08 + Math.sin(time * 17.3 + t.ph * 2) * 0.06;
      t.f1.scale.set(1, f, 1); t.f2.scale.set(1, 2 - f, 1);
    }
    this.fireMat.color.setRGB(1, 0.72 + night * 0.1, 0.3).multiplyScalar(1 + night * 1.8);
    this.fireMat2.color.setRGB(1, 0.42, 0.1).multiplyScalar(1 + night * 1.8);
  }
}
