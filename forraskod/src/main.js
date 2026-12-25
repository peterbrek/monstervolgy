import * as THREE from 'three';
import { setShadowMap, enableShadowLayer } from './gpu.js'; // elsőként: a shaderek gyorsítása
import { World, HOME, HOUSE, GARAGE, TOWN, XL, ZL, RW, DINOPARK, SPAWN, SIZE, HALF, WATER, WORLD_VERSION, EDGE, STATION, LAKE } from './world.js';
import { Town, buildHome } from './town.js';
import { House } from './house.js';
import { Env, SEASONS, TOD_PRESETS, presetHour } from './env.js';
// alapból az évszak a naptár szerinti, a napszak esti naplemente
const seasonOfDate = (d = new Date()) => { const m = d.getMonth(); return m === 11 || m < 2 ? 'tel' : m < 5 ? 'tavasz' : m < 8 ? 'nyar' : 'osz'; };
const winterKey = (d = new Date()) => (d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1); // egy „tél” júliustól júniusig tart
const TOD_EVE = presetHour('este', 'nyar');
function nearestTod(tod, season) { let best = 'este', bd = 99; for (const t of TOD_PRESETS) if (!t.auto) { const dd = Math.abs(((tod - presetHour(t.k, season) + 36) % 24) - 12); if (dd < bd) { bd = dd; best = t.k; } } return best; }
import { Grass } from './grass.js';
import { Driver, SUITS } from './rider.js';
import { Car, KINDS, MONSTER_COLORS } from './cars.js';
import { Peds } from './peds.js';
import { Props } from './props.js';
import { Xmas, GIFT_N } from './xmas.js';
import { LakeLife } from './lakelife.js';
import { Crocs } from './crocs.js';
import { Shark } from './shark.js';
import { Knockables } from './knock.js';
import { Railway } from './rail.js';
import { Train } from './train.js';
import { Heli, Helipad, HELI } from './heli.js';
import { Whale } from './whale.js';
import { DinoPark } from './dinopark.js';
import { Dinos, SPECIES, PTERO } from './dinos.js';
import { Sound } from './audio.js';
import { canvasTexture } from './geom.js';
import { lowpolyfy } from './lowpoly.js';
import { Post } from './post.js';
import { SignAtlas } from './util.js';
import { RigBatch } from './batch.js';
import { DECO_VC } from './deco.js';
import { clamp, lerp, damp, dampAngle, wrapAngle } from './noise.js';

const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const TAU = Math.PI * 2;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- mentés ----------
const KEY = 'monstervolgy.v1';
const DEFAULT = () => ({
  name: 'Dübörgő', color: 'zold', suit: 'piros', helmet: '#ffffff', hair: 'barna',
  stars: [], best: null, bestJump: { dist: 0, air: 0 }, sound: true, quality: isTouch ? 'normal' : 'szep',
  tod: presetHour('este', seasonOfDate()), todAuto: false, styleV: 1, season: seasonOfDate(), seasonAuto: true, seasonV: 1, gifts: [], giftY: winterKey(), day: 1, cars: {}, worldV: WORLD_VERSION, tut: {}, ctl: 'btn', ctlV: 2,
});
let S = null;
function load() {
  try { const s = localStorage.getItem(KEY); if (!s) return null; const d = DEFAULT(), o = JSON.parse(s); const r = { ...d, ...o, tut: { ...d.tut, ...(o.tut || {}) }, bestJump: { ...d.bestJump, ...(o.bestJump || {}) } }; if (r.worldV !== WORLD_VERSION) { r.stars = []; r.cars = {}; r.worldV = WORLD_VERSION; } if (o.ctlV !== 2 || (r.ctl !== 'joy' && r.ctl !== 'btn')) { r.ctl = 'btn'; r.ctlV = 2; } /* egyszer mindenki a gombos irányításra áll át */ if (o.styleV !== 1) { r.tod = presetHour('este', r.season); r.todAuto = false; r.styleV = 1; } /* a festett stílussal egyszer mindenki az esti naplementével indul */
    if (o.seasonV !== 1) { r.seasonAuto = true; r.seasonV = 1; } /* egyszer mindenki a naptár szerinti évszakra áll át */
    if (r.seasonAuto && r.season !== seasonOfDate()) { const tk = nearestTod(r.tod, r.season); r.season = seasonOfDate(); if (!r.todAuto) r.tod = presetHour(tk, r.season); }
    if (r.giftY !== winterKey()) { r.gifts = []; r.giftY = winterKey(); } /* minden télen újra elbújnak az ajándékok */
    return r; }
  catch (e) { console.error(e); return null; }
}
function save() { if (!S) return; if (cars.length) for (const c of cars) S.cars[c.kind] = c.state(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }

// ---------- állapot ----------
const R = { mode: 'loading', x: SPAWN.monster.x + 3, z: SPAWN.monster.z, yaw: 0, v: 0, vy: 0, air: 0, car: null, pose: null, msgCool: {}, stuck: 0, inter: null, lastStep: 0 };
const input = { jx: 0, jy: 0, m: 0, keys: {}, tapA: false, left: false, right: false, gas: false, back: false, up: false, down: false };
const ctlMode = () => (S && S.ctl) || 'btn';
const cam = { yaw: Math.PI, pitch: 0.3, dist: 9, target: new THREE.Vector3(SPAWN.monster.x, 2, SPAWN.monster.z), user: 9, shake: 0, zoom: 1 };
let post, renderer, scene, camera, world, town, props, knock, railway, train, heli, helipad, whale, dinopark, dinos, xmas, lakeLife, crocs, shark, grass, driver, sound, sun, hemi, mapCanvas, house, env, walker, peds, atlas, arrow, headLight, sirenLight;
const cars = []; let monster = null;
const ICO = { monster: '🛻', police: '🚓', fire: '🚒', ambulance: '🚑', digger: '🚜', train: '🚆', heli: '🚁' };
let parts = {}, time = 0, seasonChk = 20, hudT = 0, saveT = 0, rigs = [], driverRig = null;
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();
const SPOTS = {
  home: { x: SPAWN.monster.x, z: SPAWN.monster.z + 6, yaw: 0 },
  town: { x: 40, z: TOWN.z1 + 8, yaw: Math.PI },
  station: { x: 165, z: -194, yaw: Math.PI },
  lake: { x: 160, z: 84, yaw: 0.2 },
};

// ---------- részecskék ----------
class Particles {
  constructor(scene, tex, cap = 240, additive = false) {
    this.cap = cap; this.i = 0; this.until = 0;
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 3); this.size = new Float32Array(cap); this.alpha = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3); this.life = new Float32Array(cap); this.max = new Float32Array(cap).fill(1); this.grav = new Float32Array(cap); this.s0 = new Float32Array(cap); this.grow = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    this.u = { map: { value: tex }, uScale: { value: 400 } };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute vec3 aColor; attribute float aSize, aAlpha; varying vec3 vC; varying float vA; uniform float uScale; void main(){ vC=aColor; vA=aAlpha; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = aSize*uScale/max(-mv.z,0.1); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform sampler2D map; varying vec3 vC; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); if (t.a*vA < 0.01) discard; gl_FragColor = vec4(vC*t.rgb, t.a*vA);\n#include <colorspace_fragment>\n}',
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5; scene.add(this.points);
  }
  emit(p, vx, vy, vz, life, size, color, grav = -2, grow = 1) {
    const i = this.i = (this.i + 1) % this.cap;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.until = Math.max(this.until, life + 0.1);
    this.life[i] = life; this.max[i] = life; this.s0[i] = size; this.grav[i] = grav; this.grow[i] = grow;
    this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
  }
  update(dt) {
    if (this.until <= 0) { this.points.visible = false; return; } this.until -= dt; this.points.visible = true; // ha egy sem él: nem számol, nem rajzol
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt; const t = 1 - this.life[i] / this.max[i];
      this.vel[i * 3 + 1] += this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = this.life[i] > 0 ? Math.min(1, t * 6) * (1 - t) : 0; this.size[i] = this.s0[i] * (1 + this.grow[i] * t);
    }
    const a = this.points.geometry.attributes; a.position.needsUpdate = a.aAlpha.needsUpdate = a.aSize.needsUpdate = a.aColor.needsUpdate = true;
  }
}
const COL = { dirt: new THREE.Color('#9b7a52'), grass: new THREE.Color('#7f8f55'), sand: new THREE.Color('#d9c99a'), water: new THREE.Color('#e8f4ff'), pave: new THREE.Color('#b9b5ac'), asphalt: new THREE.Color('#8a8c90'), snow: new THREE.Color('#f4f6fa'), smoke: new THREE.Color('#5a5a60'), fire: new THREE.Color('#ff9a2a') };

// ---------- indítás ----------
function init() {
  S = load();
  // élsimítás a jelenet saját pufferében van, a vászonnak nem kell
  renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = !!window.__dev;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; enableShadowLayer(renderer);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 1200);
  const q = (S && S.quality) || (isTouch ? 'normal' : 'szep');
  world = new World(scene, q);
  scene.fog = new THREE.Fog(world.horizon, 90, 460);
  scene.background = world.horizon;
  hemi = new THREE.HemisphereLight('#d9e9ff', '#6f7d48', 1.15); scene.add(hemi);
  sun = new THREE.DirectionalLight('#ffe8c4', 3.1); sun.castShadow = true;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);
  atlas = new SignAtlas(1024, 40);
  knock = new Knockables(scene, world);
  town = new Town(scene, world, atlas, knock);
  buildHome(scene, world, atlas, GARAGE, knock);
  props = new Props(scene, world, atlas, knock);
  knock.build();
  railway = new Railway(scene, world, atlas);
  house = new House(scene, world, HOUSE);
  world.plantTrees(town.treeSpots);
  dinopark = new DinoPark(scene, world, atlas);
  world.chunks.push(...railway.sleepers);
  dinos = new Dinos(scene, world);
  xmas = new Xmas(scene, world, town, props.stars);
  lakeLife = new LakeLife(scene, world);
  crocs = new Crocs(scene, world);
  shark = new Shark(scene, world);
  grass = new Grass(world, scene, 'high'); grass.setQuality(q);
  // járművek
  const mc = MONSTER_COLORS[(S && S.color) || 'zold'][1];
  monster = new Car(scene, world, 'monster', { ...SPAWN.monster, color: mc, name: (S && S.name) || 'Dübörgő' });
  cars.push(monster);
  for (const k of ['police', 'fire', 'ambulance', 'digger']) cars.push(new Car(scene, world, k, SPAWN[k]));
  train = new Train(scene, world, SPAWN.train); train.others = cars; cars.push(train);
  helipad = new Helipad(scene, world); heli = new Heli(scene, world, SPAWN.heli); cars.push(heli);
  whale = new Whale(scene, world);
  walker = new THREE.Group(); scene.add(walker);
  driver = new Driver(walker);
  peds = new Peds(scene, world, town, 42);
  sound = new Sound();
  {
    const pm = new THREE.PMREMGenerator(renderer); const es = new THREE.Scene();
    env = new Env({ renderer, scene, world, sun, hemi, house, grass, snow: [DECO_VC, knock.VC, town.sideMat, town.grassMat, railway.VC, railway.sleeperMat, dinopark.VC, dinopark.plantMat], road: [world.asphaltMat, world.parkAsphalt, world.parkAsphalt2], lamps: [town.lampMat, railway.lampMat, helipad.lampMat], glass: [town.glassMat, town.glassDark, train.win] });
    town.glassMat.userData.glow = 1.0; town.glassDark.userData.glow = 0.18;
    es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), world.sky.material.clone()));
    scene.environment = pm.fromScene(es, 0.04).texture; scene.environmentIntensity = 0.55; pm.dispose();
  }
  if (S) seasonApply();
  post = new Post(renderer, scene, camera);
  // fények: fényszóró és szirénafény (mindig a jelenetben, hogy ne kelljen újrafordítani a shadereket)
  headLight = new THREE.SpotLight('#fff2d0', 0, 60, 0.55, 0.5, 1.2); headLight.castShadow = false; scene.add(headLight); scene.add(headLight.target);
  sirenLight = new THREE.PointLight('#3a6cff', 0, 26, 1.6); scene.add(sirenLight);
  // részecske-textúrák
  const dot = canvasTexture(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
  const star = canvasTexture(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); c.fillStyle = '#fff'; c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 6 : 30; c.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } c.fill(); });
  parts.dust = new Particles(scene, dot, 360);
  parts.star = new Particles(scene, star, 160, true);
  parts.spray = new Particles(scene, dot, 520);
  arrow = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 12), new THREE.MeshStandardMaterial({ color: '#ff8a2a', emissive: '#c24a00', emissiveIntensity: 0.7 }));
  arrow.rotation.x = Math.PI; arrow.visible = false; scene.add(arrow);
  lowpolyfy(scene);
  buildRigs();
  mapCanvas = world.renderMap(400);
  { const ctx = mapCanvas.getContext('2d'), k = mapCanvas.width / SIZE; town.drawMap(ctx, (x, z) => [(x + HALF) * k, (z + HALF) * k], k);
    ctx.fillStyle = '#a5503a'; ctx.fillRect((HOUSE.x - 6 + HALF) * k, (HOUSE.z - 5 + HALF) * k, 12 * k, 10 * k); }
  applyQuality(q);
  if (S) applySave(); else { driver.setLook(DEFAULT()); }
  setupInput();
  setupUI();
  addEventListener('resize', onResize); onResize();
  // ha az iOS a háttérben elveszi, majd visszaadja a grafikát, az árnyéktérképet újra kell építeni
  $('c').addEventListener('webglcontextrestored', () => { enableShadowLayer(renderer); sun.shadow.map = null; setShadowMap(renderer, sun, sun.shadow.mapSize.x); });
  window.__mv = { R, gov, S: () => S, post: () => post, applyQuality, cars, monster: () => monster, world, town, peds, props, knock, house, railway, train, heli: () => heli, helipad: () => helipad, whale: () => whale, dinopark: () => dinopark, dinos: () => dinos, xmas: () => xmas, crocs: () => crocs, shark: () => shark, env: () => env, presetHour, setIndoors, input, cam, camera, enterCar, exitCar, teleport, goFoot, setTod, setSeason, startNew, closeModal, sound, driver, step: (n, d = 1 / 30, r = true) => { for (let i = 0; i < n; i++) update(d); if (r) post.render(); }, render: () => post.render(), renderer: () => renderer, info: () => JSON.stringify(renderer.info.render) + JSON.stringify(renderer.info.memory) };
  update(0.016); post.compile(); post.render();
  $('loading').style.opacity = '0'; setTimeout(() => $('loading').classList.add('hide'), 500);
  showTitle();
  requestAnimationFrame(frame);
}

// a sok apró alkatrészből álló modellek egyetlen rajzhívással
function buildRigs() {
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, ...o });
  const plain = (m) => m.isMeshStandardMaterial && !m.map && !m.transparent && m.metalness < 0.4;
  const off = (m) => m.emissive.getHex() === 0;
  driverRig = new RigBatch(scene, { root: driver.root, accept: plain, material: std({ roughness: 0.7, side: THREE.DoubleSide }), radius: 2.2, lift: 0 }); rigs.push(driverRig);
  for (const c of cars) {
    if (c === train) for (const u of c.units) rigs.push(new RigBatch(scene, { root: u.root, accept: (m) => m === c.VC, material: c.VC, radius: 11, lift: 2 }));
    else rigs.push(new RigBatch(scene, { root: c.root, accept: (m, o) => plain(m) && off(m) && o.castShadow, material: c.VC, radius: c === heli ? 7 : c.D.len * 0.75 + 1 }));
  }
  rigs.push(new RigBatch(scene, { root: railway.cross, accept: (m) => m === railway.VC, material: railway.VC, radius: 1 }));
  { const m = rigs[rigs.length - 1].mesh, X = world.xing; m.boundingSphere.set(new THREE.Vector3(X.x, X.y + 2, X.z), 24); rigs.pop(); } // a sorompó helyben marad
}

function applyQuality(q) {
  const dpr = window.devicePixelRatio || 1;
  if (grass) grass.setQuality(q);
  post.setQuality(q, dpr); gov.reset();
  renderer.setPixelRatio(Math.min(dpr, post.Q.canvas));
  setShadowMap(renderer, sun, q === 'gyors' ? 1024 : 2048);
  const e = q === 'gyors' ? 26 : 34; const c = sun.shadow.camera; c.left = -e; c.right = e; c.top = e; c.bottom = -e; c.near = 10; c.far = 220; c.updateProjectionMatrix();
  onResize();
}
function onResize() {
  if (!renderer) return;
  renderer.setSize(innerWidth, innerHeight, false);
  if (post) post.resize();
  camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 64 : 56; camera.updateProjectionMatrix();
  pointScale();
}
// a részecskék mérete képpontban: a jelenet felbontásától függ
function pointScale() {
  const sc = post.h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  for (const k in parts) parts[k].u.uScale.value = sc;
  if (env) env.pU.uScale.value = sc;
}

// ---------- képsebesség-szabályozó ----------
// Méri a képkockák idejét. Ha a telefon nem bírja, fokozatosan csökkenti a jelenet felbontását; ha van tartalék, élesít rajta.
// Ha a csökkentés nem segít (pl. alacsony fogyasztású mód 30 képkockával), visszaállítja a szép képet, és békén hagyja.
const gov = {
  n: 0, acc: 0, skip: 0, slow: 1 / 52, okT: 0, noUp: 0, fails: 0, trial: null, bad: 0,
  reset() { this.n = this.acc = this.okT = this.bad = 0; this.skip = 30; this.slow = 1 / 52; this.trial = null; this.noUp = this.fails = 0; },
  set(r) { post.setScale(r); pointScale(); this.skip = 8; },
  tick(raw) {
    if (raw > 0.25 || document.hidden) { this.n = this.acc = 0; this.skip = 20; return; }
    if (this.skip > 0) { this.skip--; return; }
    this.acc += raw; this.n++; if (this.n < 50) return;
    const avg = this.acc / this.n; this.n = this.acc = 0; if (this.noUp > 0) this.noUp -= avg * 50;
    if (this.slow > 1 / 50 && avg < 1 / 52) { this.slow = 1 / 52; this.noUp = 5; } // vége az alacsony fogyasztású módnak
    if (avg > this.slow) {
      this.okT = 0;
      if (this.trial && this.trial.up) { this.set(this.trial.from); this.trial = null; this.noUp = 60 * 3 ** Math.min(3, this.fails++); return; } // az élesítés sok volt
      if (!this.trial) this.trial = { from: post.ratio, avg, steps: 0 };
      if (this.trial.steps >= 3 && avg > this.trial.avg * 0.93) { this.set(this.trial.from); this.slow = Math.max(avg * 1.15, 1 / 52); this.trial = null; this.noUp = 1e9; return; } // nem a felbontáson múlik
      if (post.ratio > post.minRatio + 0.01) { this.trial.steps++; this.set(post.ratio * 0.87); this.bad = 0; }
      else if (avg > 1 / 32 && ++this.bad >= 3 && S && S.quality !== 'gyors') { S.quality = S.quality === 'szep' ? 'normal' : 'gyors'; applyQuality(S.quality); save(); toast('A grafikát gyorsabbra állítottam.'); }
      return;
    }
    this.bad = 0; if (this.trial && !this.trial.up) this.trial = null;
    if (this.trial && this.trial.up) { this.trial = null; this.okT = 0; }
    this.okT += avg * 50;
    if (this.okT > 5 && this.noUp <= 0 && avg < 1 / 57 && post.ratio < post.maxRatio - 0.01) { this.trial = { up: true, from: post.ratio }; this.okT = 0; this.set(post.ratio * 1.12); }
  },
};
function applySave() {
  props.stars.forEach((s) => (s.taken = S.stars.includes(s.id)));
  xmas.setTaken(S.gifts); house.setGifts(S.gifts.length);
  monster.setColor((MONSTER_COLORS[S.color] || MONSTER_COLORS.zold)[1]); monster.setName(S.name || 'Dübörgő');
  for (const c of cars) { const st = S.cars[c.kind]; if (st && isFinite(st.x) && isFinite(st.z)) c.reset(st.x, st.z, st.yaw || 0); else c.reset(SPAWN[c.kind].x, SPAWN[c.kind].z, SPAWN[c.kind].yaw); }
  driver.setLook(S);
  applyCtl();
}
function applyCtl() {
  const c = ctlMode();
  document.body.classList.toggle('ctl-btn', c === 'btn');
  input.left = input.right = input.gas = input.back = false; input.jx = input.jy = input.m = 0;
  if (R.mode === 'foot' || R.mode === 'house' || R.mode === 'drive') setButtons();
}

// ---------- bemenet ----------
function setupInput() {
  const zone = $('joyzone'), base = $('joybase'), knob = $('joyknob');
  let joyId = null, cx = 0, cy = 0; const RAD = 58;
  const rest = () => { base.style.left = `calc(100% - 96px - env(safe-area-inset-right,0px))`; base.style.top = `calc(100% - 112px - env(safe-area-inset-bottom,0px))`; knob.style.transform = ''; };
  rest();
  zone.addEventListener('pointerdown', (e) => {
    if (joyId !== null) return; joyId = e.pointerId; zone.setPointerCapture(e.pointerId);
    const r = zone.getBoundingClientRect(); cx = clamp(e.clientX, r.left + 20, r.right - 70); cy = clamp(e.clientY, r.top + 20, r.bottom - 70);
    base.style.left = (cx - r.left) + 'px'; base.style.top = (cy - r.top) + 'px'; zone.classList.remove('idle'); move(e); e.preventDefault();
    sound.init();
  });
  const move = (e) => {
    if (e.pointerId !== joyId) return;
    let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy);
    if (d > RAD) { dx *= RAD / d; dy *= RAD / d; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    input.jx = dx / RAD; input.jy = -dy / RAD; input.m = Math.min(1, d / RAD);
  };
  zone.addEventListener('pointermove', move);
  const up = (e) => { if (e.pointerId !== joyId) return; joyId = null; input.jx = input.jy = input.m = 0; zone.classList.add('idle'); rest(); };
  zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up);
  const hold = (el, key) => {
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('on'); input[key] = true; input['tap' + key.toUpperCase()] = true; sound.init(); });
    const u = () => { el.classList.remove('on'); input[key] = false; };
    el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u); el.addEventListener('lostpointercapture', u);
  };
  hold($('btnA'), 'a');
  hold($('btnL'), 'left'); hold($('btnR'), 'right'); hold($('btnGas'), 'gas'); hold($('btnBack'), 'back');
  hold($('btnUp'), 'up'); hold($('btnDn'), 'down');
  // kamera húzás, csípés: nagyítás
  const cv = renderer.domElement; const ptrs = new Map();
  cv.addEventListener('pointerdown', (e) => { sound.init(); if (e.pointerType === 'mouse') ptrs.clear(); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) { const arr = [...ptrs.values()]; const d = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y); if (p.pd) cam.zoom = clamp(cam.zoom * (p.pd / d), 0.55, 1.7); p.pd = d; return; }
    cam.yaw -= dx * 0.0065; cam.pitch = clamp(cam.pitch + dy * 0.004, -0.05, 1.15); cam.user = 0;
  });
  const end = (e) => { ptrs.delete(e.pointerId); };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end); cv.addEventListener('lostpointercapture', end);
  cv.addEventListener('wheel', (e) => { cam.zoom = clamp(cam.zoom * (1 + Math.sign(e.deltaY) * 0.08), 0.55, 1.7); }, { passive: true });
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    input.keys[e.code] = true;
    if (e.code === 'KeyE') { input.tapA = true; }
    if (e.code === 'KeyF') { const b = $('ctx').querySelector('button'); if (b) b.click(); }
    sound.init();
  });
  addEventListener('keyup', (e) => { input.keys[e.code] = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  addEventListener('pagehide', save);
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
}
function readKeys() {
  const k = input.keys; let x = 0, y = 0;
  if (k.KeyW || k.ArrowUp) y += 1; if (k.KeyS || k.ArrowDown) y -= 1; if (k.KeyA || k.ArrowLeft) x -= 1; if (k.KeyD || k.ArrowRight) x += 1;
  if (x || y) return { x, y };
  return null;
}
const camRel = (jx, jy) => { const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), rx = -Math.cos(cam.yaw), rz = Math.sin(cam.yaw); return Math.atan2(fx * jy + rx * jx, fz * jy + rz * jx); };

// ---------- gyalog ----------
const groundY = (x, z) => (house && house.onFloor(x, z)) ? house.floorY() : world.groundAt(x, z);
// a gyalogos talpának magassága: úszva a vízben (a feje kint), korcsolyán a jég tetején
const ICE_Y = WATER + 0.04;
const footBase = () => R.dive ? R.dy - 0.915 : R.swim ? WATER - 1.0 : R.skate ? ICE_Y + 0.06 : groundY(R.x, R.z);
const lakeDepth = (x, z) => (R.mode === 'house' || (house && house.onFloor(x, z))) ? -9 : WATER - world.heightAt(x, z);
function footWater(dt) {
  // vízben: úszás (mély víz), télen a befagyott tavon korcsolyázás
  const frozen = env.cur.ice > 0.5, d = lakeDepth(R.x, R.z);
  const swim = R.dive || (!frozen && R.mode === 'foot' && d > (R.swim ? 0.85 : 1.0)), skate = frozen && R.mode === 'foot' && d > (R.skate ? -0.05 : 0.04);
  if (swim !== !!R.swim) {
    R.swim = swim; driver.setHelmet(!swim && R.mode !== 'house'); if (!swim) driver.setScuba(false);
    if (swim) { sound.splashIn(); for (let i = 0; i < 16; i++) parts.spray.emit(tmpV.set(R.x, WATER + 0.1, R.z), (Math.random() - 0.5) * 3, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3, 0.9, 0.35, COL.water, -9, 0.6); msgOnce('swim', 'Úszol! 🏊 Az Előre gombbal úszol tovább.', 60); }
  }
  if (skate !== !!R.skate) {
    R.skate = skate; driver.setSkates(skate);
    if (skate) { R.sv = { x: Math.sin(R.yaw) * R.v, z: Math.cos(R.yaw) * R.v }; R.push = 0; msgOnce('skate', 'Korcsolyázol a jégen! ⛸️ Az Előre gombbal lendületet veszel, a Hátra fékez.', 60); }
    else R.v = clamp(R.v, -1.1, 5.6);
  }
}
function skateUpdate(dt, k, jx, jy, m) {
  const sv = R.sv; let thr = 0;
  if (!k && ctlMode() === 'btn') { R.yaw += ((input.left ? 1 : 0) - (input.right ? 1 : 0)) * 2.0 * dt; thr = input.gas ? 1 : input.back ? -1 : 0; R.lean = damp(R.lean || 0, (input.left ? 1 : 0) - (input.right ? 1 : 0), 4, dt); }
  else if (m > 0.12) { const des = camRel(jx, jy), e = wrapAngle(des - R.yaw); R.yaw = dampAngle(R.yaw, des, 3.5, dt); thr = Math.abs(e) > 2.4 ? -1 : clamp((m - 0.12) / 0.6, 0.2, 1); R.lean = damp(R.lean || 0, clamp(e, -1, 1), 4, dt); }
  else R.lean = damp(R.lean || 0, 0, 4, dt);
  const fx = Math.sin(R.yaw), fz = Math.cos(R.yaw);
  let sp = Math.hypot(sv.x, sv.z); const along = sv.x * fx + sv.z * fz;
  R.push = damp(R.push || 0, thr > 0 ? 1 : 0, thr > 0 ? 4 : 2.5, dt);
  if (thr > 0 && along < 7.5) { sv.x += fx * 2.6 * thr * dt; sv.z += fz * 2.6 * thr * dt; }
  if (thr < 0) {
    if (sp > 0.4 && along > 0) { const kk = Math.max(0, sp - 5.5 * dt) / sp; sv.x *= kk; sv.z *= kk; if (Math.random() < dt * 30) parts.dust.emit(tmpV.set(R.x + fx * 0.3, ICE_Y + 0.05, R.z + fz * 0.3), fx * sp * 0.4 + (Math.random() - 0.5), 0.6 + Math.random(), fz * sp * 0.4 + (Math.random() - 0.5), 0.6, 0.18, COL.snow, -4, 0.5); if ((R.stopT = (R.stopT || 0) - dt) < 0) { R.stopT = 0.5; sound.skateStop(clamp(sp / 5, 0.3, 1)); } }
    else { sv.x = damp(sv.x, -fx * 0.9, 2, dt); sv.z = damp(sv.z, -fz * 0.9, 2, dt); }
  }
  sp = Math.hypot(sv.x, sv.z);
  if (sp > 0) { const kk = Math.max(0, sp - 0.22 * dt) / sp; sv.x *= kk; sv.z *= kk; sp *= kk; }
  if (sp > 0.2) { const va = Math.atan2(sv.x, sv.z), na = dampAngle(va, along >= 0 ? R.yaw : R.yaw + Math.PI, 1.7, dt); sv.x = Math.sin(na) * sp; sv.z = Math.cos(na) * sp; }
  let nx = R.x + sv.x * dt, nz = R.z + sv.z * dt;
  if (Math.max(Math.abs(nx), Math.abs(nz)) > EDGE - 0.5) { nx = R.x; nz = R.z; sv.x = sv.z = 0; edgeMsg(); }
  const p = { x: nx, z: nz }; world.resolve(p, 0.3, 0, 'foot');
  if (Math.hypot(p.x - nx, p.z - nz) > 0.01) { sv.x *= 0.4; sv.z *= 0.4; }
  R.x = p.x; R.z = p.z;
  R.v = (along >= 0 ? 1 : -1) * Math.hypot(sv.x, sv.z);
  // hangok: lökéskor serceg, siklás közben halkan sziszeg
  if (sound.ctx) {
    if ((R.glideT = (R.glideT || 0) - dt) < 0) { R.glideT = 0.28; sound.skateGlide(clamp(sp / 7, 0, 1)); }
    const st = Math.floor((driver.skph || 0) * 2); if (R.push > 0.5 && st !== R.lastStep) { R.lastStep = st; sound.skatePush(0.8); }
  }
}
// búvárkodás: a mély vízben a ▼ Le gombbal lemerül (búvárruha, maszk, palack, uszony), a víz alatt szabadon úszik
const DIVE_MIN = 2.2;
function diveUI() { const on = !!(R.mode === 'foot' && (R.dive || (R.swim && lakeDepth(R.x, R.z) > DIVE_MIN))); if (on !== !!R.diveUI) { R.diveUI = on; document.body.classList.toggle('dive', on); if (on && !R.dive) msgOnce('candive', 'Itt már mély a víz: a ▼ Le gombbal lemerülhetsz! 🤿', 120); } }
function diveUpdate(dt, k, jx, jy, m) {
  const K = input.keys, up = input.up || K.Space || K.PageUp, dn = input.down || K.KeyC || K.PageDown;
  let vt = 0;
  if (!k && ctlMode() === 'btn') { R.yaw += ((input.left ? 1 : 0) - (input.right ? 1 : 0)) * 1.7 * dt; vt = input.gas ? 2.2 : input.back ? -0.7 : 0; }
  else if (m > 0.12) { R.yaw = dampAngle(R.yaw, camRel(jx, jy), 3, dt); vt = lerp(0.6, 2.2, clamp((m - 0.12) / 0.6, 0, 1)); }
  R.v = damp(R.v, vt, 2.5, dt);
  R.dvy = damp(R.dvy || 0, (up ? 1.5 : 0) - (dn ? 1.5 : 0), 3, dt);
  let nx = R.x + Math.sin(R.yaw) * R.v * dt, nz = R.z + Math.cos(R.yaw) * R.v * dt, ny = R.dy + R.dvy * dt;
  const bN = world.heightAt(nx, nz) + 0.5;
  if (bN > WATER - 0.25 || Math.max(Math.abs(nx), Math.abs(nz)) > EDGE - 0.5) { nx = R.x; nz = R.z; ny = Math.max(ny, R.dy + 0.6 * dt); } // a part felé emelkedik
  ny = Math.max(ny, world.heightAt(nx, nz) + 0.5); ny = Math.min(ny, WATER - 0.3);
  // a bálna testét nem lehet átúszni
  { const dx = nx - whale.x, dz = nz - whale.z, sy = Math.sin(whale.yaw), cy = Math.cos(whale.yaw), al = dx * sy + dz * cy;
    if (Math.abs(al) < 12.5) { const lat = dx * cy - dz * sy, vy = ny - whale.y, r = 2.1 * Math.sqrt(1 - (al / 12.8) ** 2) + 0.45, dd = Math.hypot(lat, vy);
      if (dd < r) { const kk = r / Math.max(dd, 0.05), nl = lat * kk, nv = (dd < 0.05 ? r : vy * kk); nx = whale.x + al * sy + nl * cy; nz = whale.z + al * cy - nl * sy; ny = Math.min(WATER - 0.3, whale.y + nv); } } }
  // a cápán sem lehet átúszni
  { const dx = nx - shark.x, dz = nz - shark.z, sy = Math.sin(shark.yaw), cy = Math.cos(shark.yaw), al = dx * sy + dz * cy;
    if (Math.abs(al) < 2.1) { const lat = dx * cy - dz * sy, vy = ny - shark.y, r = 0.9, dd = Math.hypot(lat, vy); if (dd < r) { const kk = r / Math.max(dd, 0.05), nl = lat * kk; nx = shark.x + al * sy + nl * cy; nz = shark.z + al * cy - nl * sy; ny = Math.min(WATER - 0.3, shark.y + (dd < 0.05 ? r : vy * kk)); } } }
  R.x = nx; R.z = nz; R.dy = ny;
  // buborékok
  if ((R.bubT = (R.bubT || 0) - dt) < 0) { R.bubT = 2.2 + Math.random(); sound.bubbles(0.8); const h = driver.head.getWorldPosition(tmpV2); for (let i = 0; i < 7; i++) parts.spray.emit(tmpV.set(h.x + (Math.random() - 0.5) * 0.15, h.y + 0.1, h.z + (Math.random() - 0.5) * 0.15), (Math.random() - 0.5) * 0.3, 0.8 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3, Math.min(2.2, (WATER - h.y) / 1.2), 0.07 + Math.random() * 0.06, COL.water, 1.5, 0.2); }
  // feljutott a felszínre
  if (R.dy >= WATER - 0.32 && R.dvy > 0.2) { R.dive = false; R.dvy = 0; sound.splashIn(); for (let i = 0; i < 10; i++) parts.spray.emit(tmpV.set(R.x, WATER + 0.1, R.z), (Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2, 0.8, 0.3, COL.water, -9, 0.6); }
}
function footUpdate(dt) {
  if (R.pose) { R.v = 0; R.pose.t += dt; return; }
  footWater(dt); diveUI();
  const k = readKeys(), WALK = 2.2, RUN = 5.6;
  let jx = input.sx, jy = input.sy, m = input.sm;
  if (k) { const d = Math.hypot(k.x, k.y); jx = k.x / d * 0.75; jy = k.y / d * 0.75; m = 0.75; }
  if (R.skate) { skateUpdate(dt, k, jx, jy, m); footCollect(); return; }
  if (R.swim && !R.dive && (input.down || input.keys.KeyC || input.keys.PageDown) && lakeDepth(R.x, R.z) > DIVE_MIN) {
    R.dive = true; R.dy = WATER - 0.35; R.dvy = -1.2; driver.setScuba(true); sound.splashIn();
    for (let i = 0; i < 12; i++) parts.spray.emit(tmpV.set(R.x, WATER + 0.1, R.z), (Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2, 0.8, 0.3, COL.water, -9, 0.6);
    msgOnce('dive', 'Búvárruhában vagy! 🤿 Előre: úszás, ▲ Fel / ▼ Le: fel és le. Keresd meg a bálnát! 🐋', 120);
  }
  if (R.dive) { diveUpdate(dt, k, jx, jy, m); footCollect(); return; }
  let vt = 0;
  if (!k && ctlMode() === 'btn') {
    R.yaw += ((input.left ? 1 : 0) - (input.right ? 1 : 0)) * (R.swim ? 1.6 : 2.3) * dt;
    vt = input.gas ? WALK : input.back ? -1.1 : 0;
    if (R.mode === 'house') vt = clamp(vt, -1.1, 2.0);
  } else if (m > 0.12) {
    R.yaw = dampAngle(R.yaw, camRel(jx, jy), 7, dt);
    vt = lerp(0.9, WALK, clamp((m - 0.12) / 0.6, 0, 1));
    if (R.mode === 'house') vt = Math.min(vt, 2.0);
  }
  // ha már két másodperce megy előre, futni kezd (a házban nem)
  if (vt >= WALK * 0.9 && R.mode === 'foot' && R.air === 0) R.walkT = (R.walkT || 0) + dt; else if (vt < WALK * 0.5) R.walkT = 0;
  if (R.walkT > 2 && vt >= WALK * 0.9 && R.mode === 'foot') vt = RUN;
  // úszva lassabb, a sekély vízben gázolva sem lehet futni
  const dep = lakeDepth(R.x, R.z);
  if (R.swim) { vt = vt > 0 ? 1.5 * clamp(vt / WALK, 0.4, 1) : Math.max(vt, -0.5); R.walkT = 0; }
  else if (dep > 0.3 && env.cur.ice < 0.5) { vt = clamp(vt, -0.8, 1.3); R.walkT = 0; }
  R.v = damp(R.v, vt, Math.abs(vt) > Math.abs(R.v) ? (R.v > WALK * 0.95 ? 2.2 : 7) : 12, dt);
  const fx = Math.sin(R.yaw), fz = Math.cos(R.yaw);
  let nx = R.x + fx * R.v * dt, nz = R.z + fz * R.v * dt;
  const wl = (x, z) => Math.max(groundY(x, z), lakeDepth(x, z) > 0 ? WATER - 0.9 : -99); // a vízben a meder nem akadály
  const hC = wl(R.x, R.z), hN = wl(nx, nz);
  const atEdge = Math.max(Math.abs(nx), Math.abs(nz)) > EDGE - 0.5;
  if (atEdge || (hN - hC > 0.55 && R.air < hN - hC)) { nx = R.x; nz = R.z; if (atEdge) edgeMsg(); }
  const p = { x: nx, z: nz }; world.resolve(p, 0.3, R.air, 'foot'); if (R.mode === 'foot') knock.resolveFoot(p, 0.3); nx = p.x; nz = p.z;
  R.x = nx; R.z = nz;
  if (R.vy !== 0 || R.air > 0) { R.vy -= 13 * dt; R.air += R.vy * dt; if (R.air <= 0) { R.air = 0; R.vy = 0; sound.step(world.surfaceAt(R.x, R.z), 1.2); } }
  setIndoors(house.contains(R.x, R.z));
  const ph = driver.wph || 0, st = Math.floor(ph * 2);
  if (Math.abs(R.v) > 0.4 && R.air === 0 && !R.swim && st !== R.lastStep) {
    R.lastStep = st;
    if (sound.ctx) { let sf = R.mode === 'house' ? 'wood' : world.surfaceAt(R.x, R.z); if (S.season === 'tel' && (sf === 'grass' || sf === 'dirt' || sf === 'pave')) sf = 'snow'; sound.step(sf, 0.8); }
  }
  // úszás: karcsapásonként csobbanás és vízpermet
  if (R.swim && Math.abs(R.v) > 0.2) { const st = Math.floor((driver.swph || 0) * 2); if (st !== R.lastStroke) { R.lastStroke = st; sound.swimStroke(0.9); const h = driver.handWorld(st % 2, tmpV); for (let i = 0; i < 6; i++) parts.spray.emit(tmpV.set(h.x, WATER + 0.05, h.z), (Math.random() - 0.5) * 1.6, 0.8 + Math.random() * 1.6, (Math.random() - 0.5) * 1.6, 0.6, 0.22, COL.water, -9, 0.5); } }
  else if (!R.swim && dep > 0.15 && Math.abs(R.v) > 0.4 && Math.random() < dt * 10) parts.spray.emit(tmpV.set(R.x, WATER + 0.05, R.z), (Math.random() - 0.5) * 1.2, 0.6 + Math.random(), (Math.random() - 0.5) * 1.2, 0.5, 0.18, COL.water, -9, 0.4);
  footCollect();
}
function footCollect() {
  const y = footBase() + R.air + 0.9;
  for (const s of props.collect(R.x, y, R.z, 1.5, 2.0)) gotStar(s);
  for (const g of xmas.collect(R.x, y, R.z, 1.5, 2.0)) gotGift(g);
}
// ha a sofőr kiszáll egy szirénás autóból, a sziréna lekapcsol
function sirenOff(car) { if (car && car.siren) { car.siren = false; toast('Sziréna kikapcsolva.'); } }
function goFoot(x, z, yaw) {
  sirenOff(R.car);
  driver.attach(walker); driver.root.visible = true;
  R.mode = 'foot'; R.pose = null; R.car = null; R.x = x; R.z = z; R.yaw = yaw; R.v = 0; R.vy = 0; R.air = 0; R.walkT = 0;
  if (R.swim || R.dive || R.skate) { R.swim = R.dive = R.skate = false; driver.setScuba(false); driver.setSkates(false); driver.setHelmet(true); }
  const p = { x, z }; world.resolve(p, 0.32, 0, 'foot'); R.x = p.x; R.z = p.z;
  $('hud').className = 'foot'; $('title').classList.add('hide');
  setButtons(); cam.user = 9;
}

// ---------- vezetés ----------
function driveCtrl(car) {
  if (window.__auto) return window.__auto(car);
  const k = readKeys(), ctrl = { thr: 0, steer: 0 };
  if (k) { ctrl.thr = k.y; ctrl.steer = -k.x; }
  else if (ctlMode() === 'btn') {
    ctrl.thr = input.gas ? 1 : input.back ? -1 : 0; ctrl.steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    if (!input.gas && !input.back && car.air <= 0.05 && car.vf > 0.6) ctrl.thr = -0.15; // gáz nélkül lassan megáll
  }
  else if (input.sm > 0.14) {
    // lágy irányítás: kis kitérés = finom gáz, a kormány csak nagy szögeltérésnél fordul teljesen
    const desired = camRel(input.sx, input.sy), e = wrapAngle(desired - car.yaw), mm = Math.pow(clamp((input.sm - 0.14) / 0.76, 0, 1), 1.6);
    if (car.air > 0.05 && car.kind !== 'heli') { ctrl.thr = Math.abs(e) < 2.0 ? 0.5 : -0.5; ctrl.steer = clamp(e * 0.8, -1, 1); }
    else if (Math.abs(e) < 2.0) { ctrl.thr = lerp(0.18, 1, mm) * (1 - 0.4 * clamp(Math.abs(e) / 1.4, 0, 1)); ctrl.steer = clamp(e * 0.85, -1, 1) * lerp(0.6, 1, mm); }
    else if (car.vf > 1.5) ctrl.thr = -0.8;
    else { const eb = wrapAngle(desired - car.yaw - Math.PI); ctrl.thr = -lerp(0.3, 0.9, mm); ctrl.steer = clamp(-eb * 0.8, -1, 1); }
  }
  // helikopter: ▲ Fel / ▼ Le (gépen: szóköz / C)
  if (car.kind === 'heli') { const K = input.keys; ctrl.lift = (input.up || K.Space || K.PageUp ? 1 : 0) - (input.down || K.KeyC || K.PageDown ? 1 : 0); }
  return ctrl;
}
// Hátra: ha a jármű előre megy, csak fékez; tolatni csak akkor kezd, ha megállt, és a gomb még kb. egy másodpercig nyomva van
function revGate(car, ctrl, dt) {
  if (ctrl.thr < -0.05) {
    if (car.vf > 0.3) R.revWait = 1.0;
    else if (R.revWait > 0) { R.revWait -= dt; if (car.vf <= 0.06) { ctrl.thr = 0; R.thrS = 0; } }
  } else R.revWait = 0;
  return ctrl;
}
// a gáz fokozatosan nő, elengedéskor gyorsabban csökken
function smoothCtrl(ctrl, dt) {
  const t = R.thrS || 0, up = Math.abs(ctrl.thr) > Math.abs(t) && Math.sign(ctrl.thr || 1) === Math.sign(t || ctrl.thr || 1);
  R.thrS = damp(t, ctrl.thr, up ? 2.6 : 7, dt);
  return { ...ctrl, thr: R.thrS };
}
function driveUpdate(dt) {
  const car = R.car; void dt;
  // a markoló kotor egyet
  if (car.kind === 'digger' && input.tapA && car.digT < 0) { car.dig(); sound.hydraulic(); }
  // a városi autókban csak a sziréna kapcsolható
  if (car.D.siren && input.tapA) { car.siren = !car.siren; toast(car.siren ? 'Sziréna bekapcsolva! 🚨' : 'Sziréna kikapcsolva.'); if (car.siren && !S.tut.siren) { S.tut.siren = true; setTimeout(() => toast('Szirénával a piros lámpánál is átmehetsz – de vigyázz a járókelőkre!', 'good'), 1500); } setButtons(); }
}
function carStuck(car) { return Math.abs(car.pitch) > 0.85 || Math.abs(car.roll) > 0.65 || R.stuck > 2.5; }
function enterCar(car) {
  if (R.mode === 'drive') return;
  leaveHouse();
  if (car.board) car.board(R.x, R.z); // vonat: a közelebbi vezetőfülkébe
  if (R.skate) { R.skate = false; driver.setSkates(false); } if (R.swim) { R.swim = false; R.dive = false; driver.setHelmet(true); driver.setScuba(false); } if (R.diveUI) { R.diveUI = false; document.body.classList.remove('dive'); }
  R.mode = 'drive'; R.car = car; R.pose = null; R.v = 0; R.thrS = 0;
  driver.attach(car.seat); driver.root.visible = true;
  cam.yaw = car.yaw + (car.D.camYaw || 0); cam.pitch = car.D.camPitch || 0.32; cam.user = 9; cam.zoom = 1;
  $('hud').className = 'drive'; setButtons();
  sound.door(); setTimeout(() => car === train ? sound.trainStart() : car === heli ? sound.heliStart() : sound.engineStart(car.kind), 250);
  if (car === train) R.stnArr = train.atStation();
  const key = 'drive_' + car.kind;
  if (!S.tut[key]) {
    S.tut[key] = true;
    const sir = car.D.siren ? '<li>A <b>Sziréna</b> gombbal kapcsolod be és ki a szirénát és a villogót.</li>' : car === train || car === heli ? '' : car.kind === 'digger' ? '<li>A <b>Markolás</b> gombra a markoló leengedi a kanalat, merít egy adag földet, felemeli és kiönti.</li><li>A lánctalpakkal helyben is meg tud fordulni.</li>' : '<li>Ha gyorsan mész, a kipufogóból tűz csap ki! 🔥 Az ugratókon a monster nagyokat repül.</li>';
    setTimeout(() => modal(`<h2>${ICO[car.kind]} ${car.D.name}</h2><ul>
      ${car === heli ? (ctlMode() === 'btn' ? '<li>Várd meg, amíg a rotor felpörög, aztán a <b>▲ Fel</b> gombbal felszállsz, a <b>▼ Le</b> gombbal leszállsz. Bárhol leszállhatsz, csak vízre nem.</li><li>A zöld <b>Gáz</b> pedállal előre repülsz, a piros <b>Hátra</b> fékez (megállva hátrafelé repülsz). A <b>◀ ▶</b> nyilakkal fordulsz.</li>' : '<li>Várd meg, amíg a rotor felpörög, aztán a <b>▲ Fel</b> gombbal felszállsz, a <b>▼ Le</b> gombbal leszállsz. Bárhol leszállhatsz, csak vízre nem.</li><li>A jobb oldalon húzd az ujjad arra, amerre repülni szeretnél.</li>') + `<li>Legfeljebb ${HELI.CEIL} méter magasra repülhetsz.</li><li>Leszállás után a <b>Kiszállok</b> gombbal szállhatsz ki.</li>` : car === train ? (ctlMode() === 'btn' ? '<li>A vonatot nem kell kormányozni, a sín viszi. A zöld <b>Gáz</b> pedállal mész, a piros <b>Hátra</b> pedál fékez; ha megállt, és tovább nyomod, lassan tolat.</li>' : '<li>A vonatot nem kell kormányozni, a sín viszi. Húzd az ujjad előre a gázhoz, hátra a fékhez; megállva hátrahúzva lassan tolat.</li>') + '<li>Mindkét végén van vezetőfülke: a másik végén szállj be, és arra mész tovább.</li><li>A sorompónál magától dudál, a sorompó lecsukódik.</li><li>A <b>Kerékfalva</b> megállóban a peron mellett állj meg!</li>' : ctlMode() === 'btn' ? '<li>A <b>◀ ▶</b> nyilakkal kanyarodsz, a zöld <b>Gáz</b> pedállal mész. A piros <b>Hátra</b> pedál fékez; ha megálltál, és tovább nyomod, tolat.</li>' : '<li>Húzd az ujjad a képernyő jobb oldalán <b>arra, amerre menni szeretnél</b>. Minél jobban húzod, annál gyorsabb.</li><li><b>Lefelé</b> húzva <b>tolat</b>.</li>'}${sir}
      ${car === heli ? '' : '<li>Megállva a <b>Kiszállok</b> gombbal szállhatsz ki.</li>'}</ul>
      <button class="big" data-close>Indulás!</button>`), 350);
  }
  save();
}
function exitCar() {
  const car = R.car; if (!car || car.speed > 1.5) return;
  car.vx *= 0.2; car.vz *= 0.2;
  let p = car.doorXZ();
  const t = { ...p }; world.resolve(t, 0.32, 0, 'foot');
  if (Math.hypot(t.x - p.x, t.z - p.z) > 0.6) { const lx = Math.cos(car.yaw), lz = -Math.sin(car.yaw), o = car.D.wid / 2 + 0.85; p = { x: car.x - lx * o, z: car.z - lz * o }; }
  goFoot(p.x, p.z, wrapAngle(car.yaw + Math.PI / 2));
  cam.yaw = car.yaw + 0.6; cam.pitch = 0.28;
  sound.door(); save();
}
function nearCar() {
  let best = null, bd = 99;
  for (const c of cars) {
    const d = c.doorXZ(), dd = Math.hypot(R.x - d.x, R.z - d.z), L = c.localXZ(R.x, R.z);
    const inside = Math.abs(L.l) < c.D.wid / 2 + 1.6 && Math.abs(L.f) < c.D.len / 2 + 1.2;
    const s = inside ? Math.min(dd, 2.0) : dd;
    if ((dd < 3 || inside) && s < bd) { bd = s; best = c; }
  }
  return best;
}
function teleport(where) {
  let sp;
  if (where === 'dino') { const G = world.dinoGate; sp = { x: G.x + 16, z: G.z + 2, yaw: -Math.PI / 2 }; }
  else sp = SPOTS[where];
  leaveHouse();
  let car = R.mode === 'drive' ? R.car : monster;
  // a vonatból máshová utazva a vonat ott marad és magától lefékez, a versenyző a monsterbe ül át
  if (car === train && where !== 'station') { const d = train.doorXZ(); goFoot(d.x, d.z, 0); car = monster; }
  if (car === train) sp = SPAWN.train;
  if (car === heli && where === 'home') sp = SPAWN.heli;
  car.reset(sp.x, sp.z, sp.yaw); knock.resetAll();
  if (car === train) R.stnArr = true;
  if (R.mode !== 'drive') enterCar(car);
  cam.yaw = car === train ? car.yaw : sp.yaw; cam.user = 9; fadeFlash(0.6);
}

// ---------- ház ----------
function setIndoors(on) {
  if (on === (R.mode === 'house')) return;
  R.mode = on ? 'house' : 'foot'; house.setInside(on); driver.setHelmet(!on);
  $('hud').className = on ? 'house' : 'foot'; setButtons();
  if (!on) { standUp(true); house.setTV(false); }
}
function leaveHouse() { if (R.mode === 'house' || house.inside) { standUp(true); house.setInside(false); house.setTV(false); driver.setHelmet(true); } }
function sitOn(key) {
  const sp = house.spots[key]; if (!sp) return;
  const w = house.toWorld(sp.x, sp.z);
  R.pose = { kind: sp.kind, key, x: w.x, z: w.z, yaw: sp.yaw, y: sp.y || 0, t: 0 }; R.v = 0;
  cam.yaw = sp.yaw + (sp.kind === 'lie' ? Math.PI * 0.6 : Math.PI); cam.pitch = sp.kind === 'lie' ? 0.75 : 0.3; cam.user = 0;
  if (key === 'sofa') house.setTV(true);
  if (key === 'fridge') { R.pose = null; fridge(); }
  if (key === 'tub') sound.splash();
}
function standUp(silent) {
  if (!R.pose) return; const k = R.pose.key; R.pose = null; house.setTV(false);
  if (!silent && k) { const sp = house.spots[k]; const w = house.toWorld(sp.x, sp.z); R.x = w.x + Math.sin(sp.yaw) * 0.75; R.z = w.z + Math.cos(sp.yaw) * 0.75; if (k === 'bed') { R.x = w.x + 1.15; R.z = w.z + 0.3; } if (k === 'tub') { R.x = w.x - 0.4; R.z = w.z + 0.95; } }
}
function fridge() {
  const snacks = ['egy szendvicset 🥪', 'egy almát 🍎', 'egy pohár kakaót 🥛', 'egy szelet pizzát 🍕', 'egy banánt 🍌'];
  sound.munch(); toast(`Ettél ${snacks[Math.floor(Math.random() * snacks.length)]}. Finom volt! 😋`, 'good');
}
function sleep() {
  fadeFlash(1.6);
  setTimeout(() => { S.day++; setTod(presetHour('reggel', S.season), S.todAuto); toast('Jó reggelt! ☀️ Indulhat a dübörgés!', 'gold'); save(); }, 700);
}
function fadeFlash(dur = 0.8) { const f = $('fade'); f.style.transition = 'none'; f.style.opacity = '1'; requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transition = `opacity ${dur}s`; f.style.opacity = '0'; })); }
function setTod(h, auto) { S.tod = ((h % 24) + 24) % 24; if (auto !== undefined) S.todAuto = auto; }
function seasonApply() { env.setSeason(S.season); house.setSeasonDeco(S.season); xmas.setWinter(S.season === 'tel'); $('giftsP').style.display = S.season === 'tel' ? 'flex' : 'none'; }
function setSeason(k) { const tk = todKey(); S.season = k; seasonApply(); if (!S.todAuto && tk !== 'auto') setTod(presetHour(tk, k)); grass.reset(); save(); } // a napszak-gomb állása évszakváltáskor is megmarad

// ---------- piros lámpa ----------
function lightCheck(car) {
  if (!world.inTown(car.x, car.z)) { R.inter = null; return; }
  let I = null; for (const q of town.inters) if (Math.abs(car.x - q.x) < RW && Math.abs(car.z - q.z) < RW && q.arms.length >= 3) { I = q; break; }
  if (I && R.inter !== I && car.speed > 3) {
    const axis = Math.abs(car.vx) > Math.abs(car.vz) ? 'x' : 'z';
    if (town.phase(axis, time) === 'r') {
      if (car.siren) msgOnce('sirred', 'Szirénával át lehet hajtani a piroson. 🚨', 20);
      else msgOnce('red', 'Hoppá, piros volt a lámpa! 🚦', 8);
    }
  }
  R.inter = I;
}

// ---------- csillagok ----------
function gotStar(s) {
  if (!S.stars.includes(s.id)) S.stars.push(s.id);
  sound.coin();
  for (let k = 0; k < 14; k++) parts.star.emit(tmpV.set(s.x, s.y, s.z), (Math.random() - 0.5) * 4, Math.random() * 4, (Math.random() - 0.5) * 4, 0.9, 0.5, new THREE.Color('#ffd23a'), -3, 0.5);
  const n = S.stars.length, all = props.stars.length;
  toast(n === all ? `Megvan az összes csillag! ⭐ ${n}/${all} 🎉` : `Aranycsillag! ⭐ ${n}/${all}`, 'gold');
  if (n === all) sound.success();
  save();
}

// ---------- karácsonyi ajándékok (télen) ----------
function gotGift(g) {
  if (!S.gifts.includes(g.id)) S.gifts.push(g.id);
  sound.jingle();
  const cols = ['#e83a3a', '#3a9a4a', '#ffd23a', '#ffffff'];
  for (let k = 0; k < 18; k++) parts.star.emit(tmpV.set(g.x, g.y, g.z), (Math.random() - 0.5) * 4.5, Math.random() * 4.5, (Math.random() - 0.5) * 4.5, 1.0, 0.5, new THREE.Color(cols[k % 4]), -3, 0.5);
  const n = S.gifts.length, all = xmas.gifts.length;
  toast(n === all ? `Megvan az összes ajándék! 🎁 ${n}/${all} 🎄🎉` : n === 1 ? `Ajándék! 🎁 ${n}/${all} – otthon a karácsonyfa alá került` : `Ajándék! 🎁 ${n}/${all}`, 'gold');
  if (n === all) sound.success();
  house.setGifts(n);
  save();
}

// ---------- UI ----------
function setButtons() {
  // egyetlen gomb: a sziréna a rendőr-, tűzoltó- és mentőautóban, a markolóban a markolás
  const A = $('btnA'), sir = R.mode === 'drive' && !!R.car.D.siren, dig = R.mode === 'drive' && R.car.kind === 'digger';
  A.textContent = dig ? 'Markolás' : 'Sziréna'; A.classList.toggle('dig', dig);
  A.classList.toggle('lit', sir && R.car.siren); $('rbtns').classList.toggle('hide', !sir && !dig);
  $('btnGas').textContent = R.mode === 'drive' ? 'Gáz' : 'Előre';
  document.body.classList.toggle('noarrows', R.mode === 'drive' && R.car === train);
  document.body.classList.toggle('heli', R.mode === 'drive' && R.car === heli);
}
function setupUI() {
  $('btnMenu').addEventListener('click', openMenu);
  $('mini').addEventListener('click', openBigMap);
  $('bigmap').addEventListener('click', () => $('bigmap').classList.add('hide'));
  $('modal').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (e.target.id === 'modal') return closeModal();
    if (!b) return; if (b.dataset.close !== undefined) return closeModal();
    if (b.dataset.ctl) { S.ctl = b.dataset.ctl; applyCtl(); save(); closeModal(); toast({ btn: 'Nyilakkal kanyarodsz, a Gáz pedállal mész. ⬅️➡️', joy: 'Jobb oldalt húzd az ujjad arra, amerre menni szeretnél. 🕹️' }[S.ctl], 'good'); return; }
    const a = b.dataset.m;
    if (a === 'ctl') ctlModal();
    if (a === 'home') { closeModal(); if (R.mode === 'drive') { R.car.vx = R.car.vz = 0; } leaveHouse(); const p = house.toWorld(house.doorOut.x, house.doorOut.z + 1.2); goFoot(p.x, p.z, Math.PI); cam.yaw = Math.PI; fadeFlash(0.6); }
    if (a === 'dino' || a === 'town' || a === 'station' || a === 'lake') { closeModal(); teleport(a); if (a === 'dino') toast('Itt a Dínópark kapuja! Hajts be az úton. 🦖'); if (a === 'lake') toast(env.cur.ice > 0.5 ? 'Itt a tó! Szállj ki, és korcsolyázz a jégen. ⛸️' : 'Itt a tó! Szállj ki, és ússz egyet. 🏊'); if (a === 'station' && R.car !== train) toast('Itt a vasútállomás! A vonat a peron mellett vár. 🚆'); }
    if (a === 'monsterhome') { closeModal(); if (R.car !== monster) { monster.reset(SPAWN.monster.x, SPAWN.monster.z, SPAWN.monster.yaw); toast('A monster újra a ház előtt áll. 🛻', 'good'); save(); } }
    if (a === 'cars') { closeModal(); for (const c of cars) if (c !== monster && c !== R.car) { c.reset(SPAWN[c.kind].x, SPAWN[c.kind].z, SPAWN[c.kind].yaw); c.siren = false; } toast('A rendőr-, a tűzoltó-, a mentőautó, a markoló, a vonat és a helikopter visszaállt a helyére.', 'good'); save(); }
    if (a === 'look') lookModal();
    if (a === 'coll') collectionModal();
    if (a === 'map') { closeModal(); openBigMap(); }
    if (a === 'tod') { const i = (TOD_PRESETS.findIndex((t) => t.k === todKey()) + 1) % TOD_PRESETS.length, t = TOD_PRESETS[i]; if (t.auto) S.todAuto = true; else setTod(presetHour(t.k, S.season), false); save(); openMenu(); }
    if (a === 'season') { const L = ['auto', ...Object.keys(SEASONS)], cur = S.seasonAuto ? 'auto' : S.season, nx = L[(L.indexOf(cur) + 1) % L.length]; S.seasonAuto = nx === 'auto'; setSeason(S.seasonAuto ? seasonOfDate() : nx); if (S.seasonAuto) toast(`📅 Évszak a naptár szerint: ${SEASONS[S.season].name}`); openMenu(); }
    if (a === 'sound') { S.sound = !S.sound; sound.setOn(S.sound); save(); openMenu(); }
    if (a === 'q') { const o = ['gyors', 'normal', 'szep']; S.quality = o[(o.indexOf(S.quality) + 1) % 3]; applyQuality(S.quality); save(); openMenu(); }
    if (a === 'help') helpModal();
    if (a === 'title') { closeModal(); save(); showTitle(); }
  });
}
function modal(html) { $('modalBox').innerHTML = html; $('modal').classList.remove('hide'); R.paused = true; }
function closeModal() { $('modal').classList.add('hide'); R.paused = false; }
function todKey() { if (S.todAuto) return 'auto'; let best = TOD_PRESETS[0], bd = 99; for (const t of TOD_PRESETS) if (!t.auto) { const dd = Math.abs(((S.tod - presetHour(t.k, S.season) + 36) % 24) - 12); if (dd < bd) { bd = dd; best = t; } } return best.k; }
function openMenu() {
  const qn = { gyors: 'Gyors', normal: 'Normál', szep: 'Szép' }[S.quality] || 'Normál', tk = TOD_PRESETS.find((t) => t.k === todKey());
  const far = (c, d = 25) => Math.hypot(c.x - SPAWN[c.kind].x, c.z - SPAWN[c.kind].z) > d;
  modal(`<h2>Menü</h2>
    <button class="big" data-close>▶️ Folytatás</button>
    <button class="big alt" data-m="home">🏡 Haza, a házhoz</button>
    <button class="big alt" data-m="dino">🦖 Dínópark</button>
    <button class="big alt" data-m="town">🏙️ Kerékfalva</button>
    <button class="big alt" data-m="station">🚉 Vasútállomás</button>
    <button class="big alt" data-m="lake">${env.cur.ice > 0.5 ? '⛸️' : '🏊'} Tó és strand</button>
    ${R.car !== monster && far(monster) ? '<button class="big alt" data-m="monsterhome">🛻 A monster vissza a házhoz</button>' : ''}
    ${cars.some((c) => c !== monster && c !== R.car && far(c, 12)) ? '<button class="big alt" data-m="cars">🚓 A többi jármű vissza a helyére</button>' : ''}
    <div class="row2"><button class="big ghost" data-m="look">🎨 Kinézet</button><button class="big ghost" data-m="coll">⭐ Gyűjtemény</button></div>
    <button class="big ghost" data-m="map">🗺️ Térkép</button>
    <div class="row2"><button class="big ghost" data-m="tod">${tk.ico} ${tk.name}</button><button class="big ghost" data-m="season">${S.seasonAuto ? '📅 ' : ''}${SEASONS[S.season].ico} ${SEASONS[S.season].name}</button></div>
    <button class="big ghost" data-m="ctl">${CTL_OPTS.find((o) => o[0] === ctlMode())[1]} Irányítás: ${CTL_OPTS.find((o) => o[0] === ctlMode())[2]}</button>
    <div class="row2"><button class="big ghost" data-m="sound">${S.sound ? '🔊 Hang: be' : '🔇 Hang: ki'}</button><button class="big ghost" data-m="q">⚙️ Grafika: ${qn}</button></div>
    <div class="row2"><button class="big ghost" data-m="help">❓ Súgó</button><button class="big ghost" data-m="title">🚪 Címlap</button></div>`);
}
const CTL_OPTS = [
  ['btn', '⬅️', 'Gombos', 'Bal oldalt két nyíl a kanyarodáshoz, jobb oldalt Gáz és Hátra pedál. Elengedve a jármű lassan megáll.'],
  ['joy', '🕹️', 'Joystick', 'A képernyő jobb oldalán húzd az ujjad arra, amerre menni szeretnél.'],
];
function ctlModal() {
  modal(`<h2>🕹️ Irányítás</h2>${CTL_OPTS.map(([k, ic, n, d]) => `<button class="ctlopt${ctlMode() === k ? ' on' : ''}" data-ctl="${k}"><span class="ic">${ic}</span><span><b>${n}</b><small>${d}</small></span></button>`).join('')}
    <button class="big" data-close>Kész</button>`);
}
function chip(label, on, attrs, color) { return `<button class="chip${on ? ' on' : ''}" ${attrs}>${color ? `<span class="dot" style="background:${color}"></span>` : ''}${label}</button>`; }
function lookModal() {
  modal(`<h2>🎨 Kinézet</h2>
    <label class="l">A monster neve</label><input class="namein" id="lName" maxlength="12" value="${esc(S.name)}">
    <label class="l">A monster színe</label><div class="chips" id="lCol">${Object.entries(MONSTER_COLORS).map(([k, [n, c]]) => chip(n, S.color === k, `data-k="${k}"`, c)).join('')}</div>
    <label class="l">A versenyző overálja</label><div class="chips" id="lSuit">${Object.entries(SUITS).map(([k, [n, c]]) => chip(n, S.suit === k, `data-k="${k}"`, c)).join('')}</div>
    <label class="l">Bukósisak</label><div class="chips" id="lHelm">${[['Fehér', '#ffffff'], ['Sárga', '#f5c712'], ['Piros', '#e23a2e'], ['Kék', '#2f7fe0'], ['Fekete', '#26272b']].map(([n, c]) => chip(n, S.helmet === c, `data-k="${c}"`, c)).join('')}</div>
    <button class="big" id="lOk">Kész</button>`);
  const grp = (id, fn) => { $(id).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; document.querySelectorAll(`#${id} .chip`).forEach((c) => c.classList.toggle('on', c === b)); fn(b.dataset.k); }; };
  grp('lCol', (k) => { S.color = k; monster.setColor(MONSTER_COLORS[k][1]); });
  grp('lSuit', (k) => { S.suit = k; driver.setLook(S); });
  grp('lHelm', (k) => { S.helmet = k; driver.setLook(S); });
  $('lOk').onclick = () => { const n = $('lName').value.trim() || 'Dübörgő'; if (n !== S.name) { S.name = n; monster.setName(n); } save(); closeModal(); };
}
function collectionModal() {
  const n = S.stars.length, all = props.stars.length;
  modal(`<h2>⭐ Gyűjtemény</h2>
    <p><b>Aranycsillagok:</b> ${n}/${all}</p>
    <p><b>Karácsonyi ajándékok:</b> ${S.season === 'tel' ? `${S.gifts.length}/${xmas.gifts.length}` : 'télen lehet gyűjteni 🎁'}</p>
    <p style="color:#666;font-size:14px">A csillagok a térképen sárga pöttyök. Némelyik magasan lebeg: azokat csak egy nagy ugratással éred el!</p>
    <p><b>Leghosszabb ugrás:</b> ${S.bestJump.dist ? `${S.bestJump.dist.toFixed(0)} m` : 'még nincs'} &nbsp; <b>Leghosszabb repülés:</b> ${S.bestJump.air ? `${S.bestJump.air.toFixed(1)} mp` : 'még nincs'}</p>
    <button class="big" data-close>Bezárás</button>`);
}
function helpModal() {
  modal(`<h2>Súgó</h2><ul>
    <li><b>Mozgás:</b> ${{ joy: 'a képernyő jobb oldalán húzd az ujjad arra, amerre menni szeretnél. Lefelé húzva a jármű tolat.', btn: 'bal oldalt a ◀ ▶ nyilakkal kanyarodsz, jobb oldalt a <b>Gáz</b> (gyalog: <b>Előre</b>) pedállal mész, a <b>Hátra</b> pedállal fékezel, és ha megálltál, tovább nyomva tolatsz.' }[ctlMode()]} Gyalog két másodperc séta után a versenyző futni kezd. Az irányítás a menüben állítható.</li>
    <li><b>Kamera:</b> a kép többi részén húzással körbenézel, két ujjal nagyítasz.</li>
    <li><b>Monster:</b> ha gyorsan mész, a kipufogóból tűz csap ki. Az ugratókon nagyot repül; a levegőben a gáz az orrát emeli, a fék süllyeszti.</li>
    <li><b>Ki- és beszállás:</b> megállva a <b>Kiszállok</b> gombbal szállsz ki. Egy jármű ajtaja mellé állva <b>Beülök</b>. Kerékfalván a rendőr-, a tűzoltó- és a mentőautót is vezetheted.</li>
    <li><b>Sziréna:</b> a városi autókban a <b>Sziréna</b> gomb kapcsolja a villogót és a szirénát.</li>
    <li><b>Kerékfalva:</b> vannak közlekedési lámpák és zebrák. A járókelők zöldnél kelnek át; ha jármű jön, félreugranak.</li>
    <li><b>Dínópark:</b> a háztól nyugatra, a nagy kapun át. A kerítésen belül körút vezet, amin végig lehet autózni; a dínók békések, sétálnak, legelnek, néha megszólalnak. Ha közel mész, odébb állnak. (Menü: Dínópark.)</li>
    <li><b>Aranycsillagok:</b> ${props.stars.length} darab van elrejtve. Némelyik magasan a levegőben lebeg, azt csak repülve vagy ugratva lehet elkapni.</li>
    <li><b>Cápa:</b> egy barátságos cápa úszik a tóban. Időnként a hátúszója kilátszik a vízből. Ha búvárként lemerülsz, kíváncsian körbeúszik, de nem bánt.</li>
    <li><b>Krokodilok:</b> a tó partján napoznak tátott szájjal, aztán bemásznak a vízbe, és úsznak (csak a szemük és a hátuk látszik ki). Békések: kitérnek előled. Télen nincsenek kint.</li>
    <li><b>Tó:</b> gyalog besétálhatsz a vízbe, ahol mély, ott úszol (Előre gomb). Télen a tó befagy: a jégen korcsolyázol, az Előre gomb lendületet ad, a Hátra fékez; ilyenkor a bálna a jég alatt marad. A menüben a <i>Tó és strand</i> gomb odavisz.</li>
    <li><b>Évszak:</b> alapból a naptár szerinti (📅). A menüben az évszak gombbal másikat is választhatsz, a 📅 állás visszaállít a naptár szerintire.</li>
    <li><b>Karácsony (télen):</b> ${GIFT_N} ajándék van elrejtve a völgyben (a térképen piros pöttyök), egy magasan a tó fölött lebeg. A megtaláltak otthon a karácsonyfa alá kerülnek. A nappaliban kandalló ég, rajta mikulászoknik, Kerékfalva főterén nagy, kivilágított fenyőfa áll.</li>
    <li><b>Bálna:</b> a tóban egy 25 méteres kék bálna úszik. Időnként felbukkan és fúj, farokkal merül le, néha kiugrik a vízből. A térképen 🐋 jelöli.</li>
    <li><b>Helikopter:</b> a ház mellett, a leszállón vár. A <b>▲ Fel</b> és <b>▼ Le</b> gombbal emelkedik és süllyed, a Gáz előre visz, a nyilakkal fordul. Bárhol leszállhatsz (vízre nem), legfeljebb ${HELI.CEIL} méter magasra repülhetsz.</li>
    <li><b>Vonat:</b> a zöld szuperexpressz Kerékfalva megállójában vár (menü: Vasútállomás). Nem kell kormányozni: Gáz és Hátra pedál. Mindkét végén van vezetőfülke: a másik végén beszállva a másik irányba indul. Ha senki sem vezeti, magától megáll. Ahol az út keresztezi a sínt, a sorompó lecsukódik, ha jön a vonat.</li>
    <li><b>Markoló:</b> a ház mellett parkol. Lánctalpas, helyben is megfordul, a <b>Markolás</b> gombra földet merít és kiönti.</li>
    <li><b>Ház:</b> gyalog besétálhatsz a ház ajtaján. Leülhetsz, fürödhetsz, alhatsz reggelig, és ehetsz a hűtőből.</li>
    <li><b>Napszak, évszak:</b> a menüben váltható.</li>
    <li><b>Gépen:</b> W A S D vagy a nyilak, E: sziréna, F: a középső gomb.</li></ul>
    <button class="big" data-close>Értem</button>`);
}
function showTitle() {
  leaveHouse();
  if (R.car) R.car.siren = false;
  R.mode = 'title'; R.pose = null; R.car = null;
  $('hud').className = 'hide'; driver.attach(monster.seat); driver.root.visible = true;
  cam.yaw = monster.yaw + 2.5; cam.pitch = 0.16; cam.zoom = 1;
  const box = $('titleBox'), has = !!S;
  box.innerHTML = `<div class="logo">Monstervölgy</div><p>Monster truck kaland a völgyben és Kerékfalván</p>
    ${has ? `<button class="big" id="tContinue">Folytatás – ${esc(S.name)}</button><button class="big ghost" id="tNew">Új játék</button>` : newForm()}`;
  $('title').classList.remove('hide');
  if (has) {
    $('tContinue').onclick = () => { sound.init(); sound.setOn(S.sound); applySave(); seasonApply(); startPlay(); };
    $('tNew').onclick = () => { box.innerHTML = `<div class="logo">Monstervölgy</div><p style="color:#b5452e">Az új játék törli a mostani mentést (${S.stars.length} csillag).</p>${newForm()}<button class="big ghost" id="tBack">Vissza</button>`; bindNew(); $('tBack').onclick = showTitle; };
  } else bindNew();
}
function newForm() {
  return `<label class="l">Mi legyen a monster neve?</label><input class="namein" id="tName" maxlength="12" value="Dübörgő">
    <label class="l">Milyen színű legyen?</label><div class="chips" id="tCols" style="justify-content:center">${Object.entries(MONSTER_COLORS).map(([k, [n, c]], i) => chip(n, i === 0, `data-k="${k}"`, c)).join('')}</div>
    <button class="big" id="tStart">Indulás! 🛻</button>`;
}
let newCol = 'zold';
function bindNew() {
  newCol = 'zold'; monster.setColor(MONSTER_COLORS.zold[1]);
  $('tCols').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; newCol = b.dataset.k; document.querySelectorAll('#tCols .chip').forEach((c) => c.classList.toggle('on', c === b)); monster.setColor(MONSTER_COLORS[newCol][1]); };
  $('tName').oninput = () => monster.setName($('tName').value.trim() || 'Dübörgő');
  $('tStart').onclick = () => { sound.init(); startNew($('tName').value.trim() || 'Dübörgő', newCol); };
}
function startNew(name, col) {
  const keep = S ? { ctl: S.ctl, sound: S.sound, quality: S.quality } : {};
  S = { ...DEFAULT(), ...keep }; S.name = name; S.color = col;
  props.stars.forEach((s) => (s.taken = false));
  for (const c of cars) { c.reset(SPAWN[c.kind].x, SPAWN[c.kind].z, SPAWN[c.kind].yaw); c.siren = false; }
  seasonApply(); applySave(); save(); startPlay(true);
}
function startPlay(first) {
  $('title').classList.add('hide');
  const d = monster.doorXZ(), f = monster.fwd(); goFoot(d.x + f.x * 2.5, d.z + f.z * 2.5, monster.yaw + Math.PI * 0.8);
  cam.yaw = monster.yaw + Math.PI * 0.75; cam.pitch = 0.22;
  if (first) setTimeout(() => modal(`<h2>Szia, versenyző! 🏁</h2><p>A ház előtt vár a monster truckod, <b>${esc(S.name)}</b>. Sétálj mellé, és nyomd meg a <b>Beülök</b> gombot! A ház mellett egy <b>markoló</b> is parkol, azt is vezetheted.</p>
    <ul><li>Nyugatra, a nagy kapun túl van a <b>Dínópark</b>: autóval végig lehet járni.</li><li>Az országút <b>Kerékfalvára</b> visz, ott áll a rendőr-, a tűzoltó- és a mentőautó is.</li><li>Keresd meg az elrejtett <b>aranycsillagokat</b>! ⭐</li></ul>
    <button class="big" data-close>Mehet!</button>`), 400);
}

// ---------- térkép ----------
function mapMarkers(ctx, toS, big) {
  const W = ctx.canvas.width, k = big ? 1 : 1;
  for (const s of props.stars) if (!s.taken) { const [x, y] = toS(s.x, s.z); ctx.fillStyle = '#ffd23a'; ctx.strokeStyle = '#7a5200'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, big ? 7 : 5, 0, TAU); ctx.fill(); ctx.stroke(); }
  if (xmas.on) for (const g of xmas.gifts) if (!g.taken) { const [x, y] = toS(g.x, g.z), r = big ? 6 : 4.5; ctx.fillStyle = '#e8323a'; ctx.strokeStyle = '#fff3c0'; ctx.lineWidth = 2; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.strokeRect(x - r, y - r, r * 2, r * 2); }
  const ico = ICO;
  { const [x, y] = toS(whale.x, whale.z); ctx.font = `${big ? 26 : 18}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🐋', x, y); }
  ctx.font = `${big ? 15 : 12}px system-ui`; for (const d of dinos.list) { const [x, y] = toS(d.x, d.z); ctx.fillText(d.S.ico, x, y); }
  if (crocs.on) for (const c of crocs.list) { const [x, y] = toS(c.x, c.z); ctx.fillText('🐊', x, y); }
  if (env.cur.ice < 0.5) { const [x, y] = toS(shark.x, shark.z); ctx.fillText('🦈', x, y); }
  ctx.font = `${big ? 34 : 22}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const c of cars) if (c !== R.car) { const [x, y] = toS(c.x, c.z); if (x > -20 && y > -20 && x < W + 20 && y < W + 20) ctx.fillText(ico[c.kind], x, y); }
  ctx.textBaseline = 'alphabetic'; void k;
}
function openBigMap() {
  const c = $('bigc'), ctx = c.getContext('2d'), W = c.width;
  ctx.drawImage(mapCanvas, 0, 0, W, W);
  const k = W / SIZE, toS = (x, z) => [(x + HALF) * k, (z + HALF) * k];
  const label = (txt, x, z) => { const [sx, sy] = toS(x, z); ctx.font = 'bold 25px system-ui'; ctx.textAlign = 'center'; ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.strokeText(txt, sx, sy); ctx.fillStyle = '#2a2733'; ctx.fillText(txt, sx, sy); };
  label('🏙️ Kerékfalva', (TOWN.x0 + TOWN.x1) / 2, TOWN.z1 + 17); label('🚉 Állomás', (STATION.x0 + STATION.x1) / 2, STATION.zc - 14); label('🦖 Dínópark', (DINOPARK.x0 + DINOPARK.x1) / 2, DINOPARK.z1 + 22);
  label('🏡 Otthon', HOME.x, HOME.z + 34); label('🏖️ Strand', 176, 92); label('🔭 Kilátó', world.hillTop.x, world.hillTop.z - 12);
  mapMarkers(ctx, toS, true);
  const [px, py] = toS(R.x, R.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(Math.atan2(Math.cos(R.yaw), Math.sin(R.yaw)));
  ctx.fillStyle = '#e8402a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(-15, 15); ctx.lineTo(-7.5, 0); ctx.lineTo(-15, -15); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  $('bigmap').classList.remove('hide');
}
function drawMini() {
  const c = $('mini'), ctx = c.getContext('2d'), W = c.width;
  ctx.save(); ctx.clearRect(0, 0, W, W); ctx.beginPath(); ctx.arc(W / 2, W / 2, W / 2, 0, TAU); ctx.clip();
  const view = R.mode === 'drive' ? 260 : 170, sc = mapCanvas.width / SIZE, k = W / view;
  // a térkép szélén a forrás-téglalapot magunk vágjuk le (különben az iPhone Safari elcsúsztatva rajzolja)
  { const MW = mapCanvas.width, sw = view * sc, sx = (R.x + HALF) * sc - sw / 2, sy = (R.z + HALF) * sc - sw / 2;
    const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(MW, sx + sw), y1 = Math.min(MW, sy + sw);
    ctx.fillStyle = '#d9dde0'; ctx.fillRect(0, 0, W, W);
    if (x1 > x0 && y1 > y0) ctx.drawImage(mapCanvas, x0, y0, x1 - x0, y1 - y0, (x0 - sx) / sw * W, (y0 - sy) / sw * W, (x1 - x0) / sw * W, (y1 - y0) / sw * W); }
  const toS = (x, z) => [W / 2 + (x - R.x) * k, W / 2 + (z - R.z) * k];
  mapMarkers(ctx, toS, false);
  ctx.translate(W / 2, W / 2); ctx.rotate(Math.atan2(Math.cos(R.yaw), Math.sin(R.yaw)));
  ctx.fillStyle = '#e8402a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(21, 0); ctx.lineTo(-13.5, 13.5); ctx.lineTo(-6, 0); ctx.lineTo(-13.5, -13.5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}
function toast(txt, cls = '', html = false) {
  const t = document.createElement('div'); t.className = 'tst ' + cls; if (html) t.innerHTML = txt; else t.textContent = txt;
  const box = $('toast'); box.appendChild(t); while (box.children.length > 3) box.removeChild(box.firstChild);
  setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 400); }, 2600);
}
// a pálya széle: felirat behajtani tilos táblával
function edgeMsg() { if ((R.msgCool.edge || -99) + 6 < time) { R.msgCool.edge = time; toast('<span class="noentry"></span>Ez a pálya széle!', 'edge', true); } }
function msgOnce(key, txt, cool = 4, cls = '') { if ((R.msgCool[key] ?? -1e9) + cool < time) { R.msgCool[key] = time; toast(txt, cls); } }

function updateHud() {
  const drive = R.mode === 'drive', car = R.car;
  $('vname').textContent = drive ? (car === monster ? `🛻 ${S.name}` : `${ICO[car.kind]} ${car.D.name}`) : R.mode === 'house' ? '🏡 Otthon' : R.dive ? '🤿 Búvárkodik' : R.swim ? '🏊 Úszik' : R.skate ? '⛸️ Korcsolyázik' : '🚶 Gyalog';
  $('speed').innerHTML = `${Math.round(drive ? car.speed * 3.6 : Math.abs(R.v) * 3.6)}<small>km/h</small>${drive && car === heli ? `<small class="alt">↑ ${Math.round(car.air ? car.alt : 0)} m</small>` : R.mode === 'foot' && R.dive ? `<small class="alt">↓ ${Math.max(0, Math.round(WATER - R.dy))} m</small>` : ''}`;
  $('starN').textContent = `${S.stars.length}/${props.stars.length}`;
  if (S.season === 'tel') $('giftN').textContent = `${S.gifts.length}/${xmas.gifts.length}`;
  $('gaitlbl').textContent = drive ? (car === heli ? (car.air ? 'Repül' : car.rpm < 0.92 ? 'Rotor pörög…' : '') : car.air > 0.3 ? 'Repülés! 🚀' : car.vf < -0.5 ? 'Tolat' : '') : R.mode === 'house' ? '' : R.dive ? (Math.abs(R.v) > 0.2 ? 'Víz alatt úszik' : 'Lebeg a víz alatt') : R.swim ? (Math.abs(R.v) > 0.2 ? 'Úszás' : 'Lebeg') : R.skate ? (R.push > 0.5 ? 'Lendületet vesz' : Math.abs(R.v) > 0.5 ? 'Siklik' : '') : R.v > 2.6 ? 'Futás' : R.v > 0.2 ? 'Séta' : R.v < -0.2 ? 'Hátrál' : '';
  // környezeti gombok
  const ctxEl = $('ctx'); let html = '';
  const Bt = (c, label, a = '', cls = '') => `<button class="cbtn ${cls}" data-c="${c}" data-a="${a}">${label}</button>`;
  if (R.mode === 'foot') {
    const c = nearCar();
    if (c) html += Bt('enter', `${ICO[c.kind]} Beülök: ${c === monster ? esc(S.name) : c.D.name}`, cars.indexOf(c));
  } else if (drive) {
    if (car.speed < 1.5 && car.air === 0) html += Bt('exit', '🚪 Kiszállok');
    if (car.speed < 1.0 && carStuck(car)) html += Bt('flip', '🔧 Talpra állítom', '', 'warn');
  } else if (R.mode === 'house') {
    if (R.pose) html += R.pose.kind === 'lie' ? Bt('sleep', '😴 Alszom reggelig') + Bt('stand', '⬆️ Felkelek') : Bt('stand', '⬆️ Felállok');
    else { const sp = house.nearSpot(R.x, R.z); if (sp) html += Bt('spot', sp.key === 'fridge' ? '🥪 Hűtő' : sp.label, sp.key); }
  }
  if (ctxEl.dataset.h !== html) { ctxEl.dataset.h = html; ctxEl.innerHTML = html; ctxEl.querySelectorAll('button').forEach((b) => (b.onclick = () => ctxAction(b.dataset.c, b.dataset.a))); }
}
function ctxAction(c, a) {
  sound.init();
  if (c === 'enter') enterCar(cars[+a]);
  if (c === 'exit') exitCar();
  if (c === 'flip' && R.car) { const car = R.car, f = car.fwd(); const p = { x: car.x, z: car.z }; world.resolve(p, car.D.wid / 2, 0, 'car', car.box); car.reset(p.x - f.x * 0.5, p.z - f.z * 0.5, car.yaw); R.stuck = 0; sound.thud(); }
  if (c === 'spot') sitOn(a);
  if (c === 'stand') standUp();
  if (c === 'sleep') sleep();
  $('ctx').dataset.h = '#'; hudT = 0;
}

// ---------- fő ciklus ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now;
  const dt = Math.min(0.05, raw);
  if (window.__freeze) return;
  if (!document.hidden) { update(R.paused ? 0 : dt); post.render(); }
  if (!window.__noAuto && !R.paused && (R.mode === 'drive' || R.mode === 'foot')) gov.tick(raw);
}

const IDLE = { thr: 0, steer: 0 };
// a vezetett jármű feldönti az útjába eső lámpákat, padokat, gumifalakat…
const knockHit = (p, r, car) => knock.hit(p, r, car.clearance(), car);
function update(dt) {
  time += dt;
  if (S && S.todAuto) S.tod = (S.tod + dt / 60) % 24;
  const onFoot = R.mode === 'foot' || R.mode === 'house', driving = R.mode === 'drive';
  { const rel = input.m < 0.05, k = rel ? 12 : 7; input.sx = damp(input.sx || 0, input.jx, k, dt); input.sy = damp(input.sy || 0, input.jy, k, dt); input.sm = Math.min(1, Math.hypot(input.sx, input.sy)); }
  if (onFoot && dt > 0) footUpdate(dt);
  if (driving && dt > 0) driveUpdate(dt);
  // járművek
  if (dt > 0) for (const c of cars) {
    const mine = driving && c === R.car;
    const far = !mine && c.speed < 0.05 && Math.abs(c.vy) < 0.05 && c.air === 0 && Math.hypot(c.x - camera.position.x, c.z - camera.position.z) > 120;
    if (far) continue;
    const x0 = c.x, z0 = c.z;
    c.update(dt, mine ? smoothCtrl(revGate(c, driveCtrl(c), dt), dt) : IDLE, mine ? knockHit : null);
    if (mine) carEvents(c, x0, z0, dt);
  }
  for (const c of cars) { c.setNight(env.night); c.updateLights(time); }
  train.pref = onFoot ? { x: R.x, z: R.z } : null; train.driven = driving && R.car === train;
  heli.driven = driving && R.car === heli; heli.ice = env.cur.ice > 0.5; helipad.update(time); helipad.setNight(env.night);
  whaleUpdate(dt); dinopark.update(time, env.night); dinoUpdate(dt, driving);
  railUpdate(dt, driving, onFoot);
  if (driving) { const c = R.car; R.x = c.x; R.z = c.z; R.yaw = c.yaw; R.v = c.speed; }
  input.tapA = false;
  // sofőr
  if (driving || R.mode === 'title') { driver.root.position.set(0, 0, 0); driver.root.rotation.set(0, 0, 0); driver.updateFoot(dt, { v: 0, pose: 'drive' }); }
  else {
    const P = R.pose;
    if (P) {
      const fy = house.floorY();
      walker.position.set(P.x, fy + P.y + (P.kind === 'lie' ? 0 : 0.1), P.z); walker.rotation.set(0, P.yaw, 0);
      driver.root.rotation.set(P.kind === 'lie' ? -Math.PI / 2 : 0, 0, 0);
      if (P.kind === 'bath' && Math.random() < dt * 8) parts.dust.emit(tmpV.set(P.x + (Math.random() - 0.5) * 1.2, fy + 0.55, P.z + (Math.random() - 0.5) * 0.5), 0, 0.25, 0, 1.6, 0.09, COL.water, 0, 0.5);
      if (P.kind === 'lie' && Math.random() < dt * 0.6) parts.star.emit(tmpV.set(P.x, fy + P.y + 0.5, P.z - 0.6), 0.1, 0.35, 0, 2.2, 0.12, new THREE.Color('#cfe0ff'), 0, 0.8);
    } else {
      const gy = R.mode === 'house' ? house.floorY() : footBase();
      walker.position.set(R.x, gy + 0.915 + R.air + (R.swim && !R.dive ? Math.sin(time * 2.2) * 0.03 : 0), R.z); walker.rotation.set(0, R.yaw, 0); driver.root.rotation.set(R.dive ? 1.5 - clamp(R.dvy || 0, -1.5, 1.5) * 0.35 : R.swim ? 1.22 : 0, 0, 0);
      if (R.swim && !R.dive && Math.random() < dt * 3) parts.spray.emit(tmpV.set(R.x + Math.sin(R.yaw) * 0.6, WATER + 0.04, R.z + Math.cos(R.yaw) * 0.6), (Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4, 0.8, 0.3, COL.water, -1, 1.2);
    }
    driver.updateFoot(dt, { v: R.air > 0 ? 0 : R.v, pose: P ? P.kind : R.dive ? 'dive' : R.swim ? 'swim' : R.skate ? 'skate' : 'stand', air: clamp(R.air * 1.4, 0, 1), push: R.push, lean: R.lean });
    walker.updateMatrixWorld(true);
  }
  updateCamera(dt);
  const focus = driving ? R.car.root.position : onFoot ? walker.position : cam.target;
  grass.update(focus.x, focus.z, time, driving ? { x: R.car.x, z: R.car.z } : { x: R.x, z: R.z });
  world.updateChunks(camera.position); world.updateShadowProxies(focus.x, focus.z, env.lightDir, env.cur.bare > 0.5);
  world.waterUniforms.uTime.value = time; world.treeUniforms.uTime.value = time;
  world.sky.position.copy(camera.position);
  house.update(time, env.night, camera.position); town.update(time, env.night); props.updateStars(time); xmas.update(time, env.night);
  if ((seasonChk -= dt) < 0) { seasonChk = 20; if (S && S.seasonAuto && S.season !== seasonOfDate()) setSeason(seasonOfDate()); } knock.update(dt, camera.position);
  // járókelők
  const pev = peds.update(dt, time, cars, onFoot ? { x: R.x, z: R.z } : null, camera.position, sound.ctx ? sound : null);
  if (pev && driving) msgOnce('peds', 'Hoppá! A járókelők félreugranak. 😄', 60);
  for (const k in parts) parts[k].update(dt);
  env.update(dt, time, S ? S.tod : TOD_EVE, focus, camera, R.mode === 'house');
  post.setPalette(env.fw, env.sunDir);
  { const under = camera.position.y < WATER - 0.02 && lakeDepth(camera.position.x, camera.position.z) > 0 && env.cur.ice < 0.5;
    post.setUnder(under, time, WATER);
  }
  for (const r of rigs) r.update();
  driverRig.mesh.castShadow = !driving; // járműben ülve a sofőr árnyékát a karosszéria takarja
  lightsUpdate();
  // következő kapu jelzése
  arrow.visible = false;
  // hang
  if (sound.ctx) {
    sound.wind(R.mode === 'foot' ? 1 : 0);
    if (driving) {
      // terhelés: gáz a menetirányba (tolatáskor a hátramenet), a markolónál a kotrás is
      const c = R.car, load = c.digT >= 0 ? 0.8 : c.vf >= -0.3 ? Math.max(c.thr, 0) : Math.max(-c.thr, 0);
      if (c === train) { sound.engine(0); sound.train(1, c.speed, load); } else if (c === heli) { sound.engine(0); sound.train(0); } else { sound.train(0); sound.engine(1, c.speed, load, c.kind, c.air > 0.15); }
    } else { sound.engine(0); sound.train(0); }
    // helikopter: vezetve teljes hangerővel, kiszállás után a rotor leállásáig távolság szerint
    if (driving && R.car === heli) sound.heli(1, heli.rpm, Math.max(Math.abs(heli.thr), heli.lift > 0 ? 1 : 0), 1);
    else sound.heli(heli.rpm > 0.01 ? 1 : 0, heli.rpm, 0, clamp(1 - Math.hypot(camera.position.x - heli.x, camera.position.z - heli.z) / 90, 0, 1));
    for (const c of cars) if (c.D.siren) {
      if (!c.voice && c.siren) c.voice = sound.siren(c.D.siren);
      if (c.voice && !c.siren) { c.voice.stop(); c.voice = null; }
      if (c.voice) { const d = Math.hypot(c.x - camera.position.x, c.z - camera.position.z); c.voice.set(c.siren ? (c === R.car ? 0.05 : 0.075 * Math.pow(clamp(1 - d / 160, 0, 1), 1.6)) : 0); }
    }
  }
  hudT -= dt;
  if (hudT < 0 && S && (driving || onFoot)) { hudT = 0.2; updateHud(); }
  if ((driving || onFoot) && S) drawMiniMaybe(dt);
  saveT += dt; if (saveT > 6 && S && R.mode !== 'title') { saveT = 0; save(); }
}
let miniT = 0;
function drawMiniMaybe(dt) { miniT += dt; if (miniT > 0.066) { miniT = 0; drawMini(); } }

// a vezetett jármű eseményei: landolás, ütközés, por, csillagok, pálya, lámpák
let knT = 0;
function carEvents(car, x0, z0, dt) {
  const D = car.D; knT -= dt;
  for (const e of car.events) {
    if (e.type === 'land') {
      const v = e.v; sound.land(v); cam.shake = Math.min(0.5, 0.08 + v * 0.03);
      for (const c of car.corners) for (let k = 0; k < 4; k++) parts.dust.emit(tmpV.set(c.wx, c.g + 0.2, c.wz), (Math.random() - 0.5) * 4, 0.8 + Math.random() * 1.5, (Math.random() - 0.5) * 4, 1.3, 0.9, surfCol(c.wx, c.wz), -0.4, 2.2);
      if (e.air > 1.0 || e.dist > 18) {
        const rec = S.bestJump, nb = e.dist > rec.dist + 0.5, na = e.air > rec.air + 0.05;
        if (nb) rec.dist = e.dist; if (na) rec.air = e.air;
        toast(`${nb || na ? 'Új rekord! ' : ''}Ugrás: ${e.dist.toFixed(0)} m, ${e.air.toFixed(1)} mp 🚀`, nb || na ? 'gold' : 'good');
        if (nb || na) save();
      }
    }
    if (e.type === 'bump') { sound.thud(); cam.shake = Math.min(0.4, 0.06 + e.v * 0.02); }
    if (e.type === 'deep') msgOnce('deep', 'Ott túl mély a víz!');
    if (e.type === 'ceiling') msgOnce('ceil', `Ennél magasabbra nem lehet repülni (${HELI.CEIL} m)! ☁️`, 5);
    if (e.type === 'water') msgOnce('hwater', 'Vízre nem lehet leszállni! 💧', 5);
    if (e.type === 'spinup') msgOnce('spin', 'A rotor még pörög fel… várj egy kicsit! 🚁', 4);
    if (e.type === 'grounded') msgOnce('hgnd', 'Előbb emelkedj fel a ▲ Fel gombbal! 🚁', 6);
    if (e.type === 'touch') { sound.thud(); cam.shake = Math.min(0.2, 0.03 + e.v * 0.04); }
    if (e.type === 'edge') { edgeMsg(); R.edgeT = time; }
    if (e.type === 'blocked' && time - (R.blkT || -99) > 9) { R.blkT = time; sound.trainHorn(0.7); toast('Egy jármű áll a sínen! Szállj ki, és állj el vele. 🚧'); }
    if (e.type === 'knock') { if (knT <= 0) { sound.knock(e.sound, e.v); knT = 0.08; } cam.shake = Math.max(cam.shake || 0, Math.min(0.25, 0.04 + e.v * 0.01)); if (!S.knocked) { S.knocked = 1; toast('Bumm! Ami feldőlt, később visszakerül a helyére.'); } }
  }
  // elakadás
  // a pálya szélén nem ragadt be, csak meg kell fordulni
  R.stuck = car !== train && car !== heli && Math.abs(car.thr) > 0.4 && car.speed < 0.6 && car.air === 0 && time - (R.edgeT || -99) > 1 ? R.stuck + dt : Math.max(0, R.stuck - dt * 2);
  // por, víz, kipufogó
  const sp = car.speed;
  if (car.air === 0 && sp > 3 && car.corners.length) for (const i of [2, 3]) {
    const c = car.corners[i], sf = world.surfaceAt(c.wx, c.wz);
    const rate = sf === 'water' ? 30 : sf === 'dirt' || sf === 'sand' ? 16 : sf === 'grass' ? 5 : S.season === 'tel' && sf !== 'asphalt' ? 8 : 0;
    if (rate && Math.random() < dt * rate * Math.min(1, sp / 12)) {
      const f = car.fwd(), col = sf === 'water' ? COL.water : S.season === 'tel' ? COL.snow : surfCol(c.wx, c.wz);
      parts.dust.emit(tmpV.set(c.wx - f.x * D.wr * 0.8, c.g + 0.25, c.wz - f.z * D.wr * 0.8), -f.x * sp * 0.12 + (Math.random() - 0.5), 0.6 + Math.random() * (sf === 'water' ? 3 : 1), -f.z * sp * 0.12 + (Math.random() - 0.5), sf === 'water' ? 0.7 : 1.3, sf === 'water' ? 0.35 : 0.7 * (D.wr > 0.8 ? 1.4 : 1), col, sf === 'water' ? -9 : -0.3, sf === 'water' ? 0.6 : 2.4);
    }
  }
  // markoló: por és földhullás a kanálnál, fekete füst a kipufogóból
  if (car.kind === 'digger') {
    for (const e of car.events) if (e.type === 'dig') {
      const p = car.bucketTip(tmpV), gy = world.groundAt(p.x, p.z);
      if (e.at === 'scoop') { sound.scrape(); for (let k = 0; k < 14; k++) parts.dust.emit(tmpV2.set(p.x + (Math.random() - 0.5) * 1.2, Math.max(gy, p.y) + 0.2, p.z + (Math.random() - 0.5) * 1.2), (Math.random() - 0.5) * 2, 0.8 + Math.random() * 1.6, (Math.random() - 0.5) * 2, 1.4, 0.8, COL.dirt, -0.5, 2.2); }
      else { sound.dump(); for (let k = 0; k < 22; k++) parts.dust.emit(tmpV2.set(p.x + (Math.random() - 0.5) * 0.7, p.y - Math.random() * 0.4, p.z + (Math.random() - 0.5) * 0.7), (Math.random() - 0.5) * 0.8, -1 - Math.random() * 2, (Math.random() - 0.5) * 0.8, 1.6, 0.55, COL.dirt, -6, 1.6); }
    }
    if (Math.random() < dt * (car.digT >= 0 ? 7 : Math.abs(car.thr) > 0.3 ? 5 : 1.2)) { car.root.localToWorld(tmpV.set(-0.9, 1.0, -0.45)); parts.dust.emit(tmpV, (Math.random() - 0.5) * 0.3, 1.3, (Math.random() - 0.5) * 0.3, 1.1, 0.3, COL.smoke, 0.25, 2.2); }
  }
  // a monster kipufogójából gyors menetnél tűz csap ki (régen a turbó), gázadáskor füst
  const fire = car === monster && car.speed > 13 && car.thr > 0.2 ? clamp((car.speed - 13) / 8, 0, 1) : -1;
  if (car === monster && Math.random() < dt * (fire >= 0 ? 14 + fire * 30 : car.thr > 0.5 ? 6 : 0)) {
    for (const s of [-1, 1]) { car.root.localToWorld(tmpV.set(s * 0.82, 2.72, -0.9)); if (fire >= 0) parts.star.emit(tmpV, (Math.random() - 0.5) * 0.4, 1.5 + Math.random(), (Math.random() - 0.5) * 0.4, 0.35, 0.55, COL.fire, 0, 0.6); else parts.dust.emit(tmpV, (Math.random() - 0.5) * 0.3, 1.2, (Math.random() - 0.5) * 0.3, 1.0, 0.35, COL.smoke, 0.2, 2); }
  }
  // csillagok
  const got = props.collect(car.x, car.y + 0.5, car.z, D.wid / 2 + 1.6, D.top * 0.6 + 0.8); for (const s of got) gotStar(s);
  for (const g of xmas.collect(car.x, car.y + 0.5, car.z, D.wid / 2 + 1.6, D.top * 0.6 + 0.8)) gotGift(g);
  if (car === heli) { heliDust(dt); return; }
  lightCheck(car);
}
const surfCol = (x, z) => { const s = world.surfaceAt(x, z); return COL[s] || COL.grass; };
// dínók: a játékos és a járművek elől odébb állnak; hangok a távolság szerint; közelben kiírja, melyik faj
const dinoObs = [];
function dinoUpdate(dt, driving) {
  dinoObs.length = 0;
  dinoObs.push({ x: R.x, z: R.z, v: driving ? R.car.speed : Math.abs(R.v) });
  for (const c of cars) if (c !== R.car && !c.fly) dinoObs.push({ x: c.x, z: c.z, v: c.speed || 0 });
  const ev = dinos.update(dt, time, dinoObs, camera.position);
  for (const e of ev) {
    const d = Math.hypot(camera.position.x - e.x, camera.position.z - e.z);
    if (e.type === 'call') sound.dinoCall(e.call, clamp(1 - d / 140, 0, 1));
    if (e.type === 'step') sound.dinoStep(clamp(1 - d / 70, 0, 1) * (e.big > 10 ? 1 : 0.6));
  }
  const n = dinos.nearest(R.x, R.z);
  if (n && n.dist < (n.d.kind === 'brachio' ? 16 : 12)) { const S = n.d.S; msgOnce('dino_' + n.d.kind, `${S.ico} ${S.name}: ${S.fact}.`, 600); }
}
// bálna a tóban: hangok a távolság szerint, első találkozáskor üzenet
function whaleUpdate(dt) {
  if (!whale.emit) whale.emit = (p, vx, vy, vz, life, size, col, grav, grow) => parts.spray.emit(p, vx, vy, vz, life, size, col, grav, grow);
  const near = Math.hypot(R.x - LAKE.x, R.z - LAKE.z) < LAKE.r + 70;
  const diving = R.mode === 'foot' && !!R.dive;
  const ev = whale.update(dt, time, near, env.cur.ice > 0.5, diving);
  // víz alatt hallani a bálna énekét
  if (diving && (R.songT = (R.songT || 4) - dt) < 0) { R.songT = 7 + Math.random() * 5; const dw = Math.hypot(R.x - whale.x, R.z - whale.z); sound.whaleSong(clamp(1 - dw / 70, 0.15, 1)); if (dw < 25) msgOnce('whaleNear', 'Itt úszik melletted a bálna! 🐋 Hallod, ahogy énekel?', 90); }
  const lakeNear = Math.hypot(camera.position.x - LAKE.x, camera.position.z - LAKE.z) < LAKE.r + 90;
  sharkUpdate(dt, lakeNear);
  lakeLife.update(dt, time, diving ? { x: R.x, y: R.dy, z: R.z } : null, lakeNear && env.cur.ice < 0.5, shark);
  crocUpdate(dt);
  if (!ev.length) return;
  const d = Math.hypot(camera.position.x - whale.x, camera.position.z - whale.z), vol = clamp(1 - d / 200, 0, 1);
  for (const e of ev) {
    if (e.type === 'blow') { sound.whaleBlow(vol); if (d < 130) msgOnce('whale', 'Nézd, ott fúj a bálna! 🐋', 90); }
    if (e.type === 'leap') { sound.bigSplash(vol * 0.6); if (d < 160) msgOnce('whaleJump', 'Kiugrott a bálna! 🐋💦', 30); }
    if (e.type === 'splash') sound.bigSplash(vol);
    if (e.type === 'fluke') sound.splash();
  }
}
// cápa a tóban: barátságos, a búvár körül köröz, időnként kilátszik a hátúszója
function sharkUpdate(dt, near) {
  const people = R.mode === 'foot' && R.swim ? [{ x: R.x, y: R.dive ? R.dy : WATER, z: R.z, under: !!R.dive }] : [];
  shark.update(dt, time, people, whale, env.cur.ice > 0.5, near);
  if (shark.fin && near && Math.random() < dt * 14) { const f = Math.sin(shark.yaw), c = Math.cos(shark.yaw); parts.spray.emit(tmpV.set(shark.x - f * 0.2, WATER + 0.05, shark.z - c * 0.2), (Math.random() - 0.5) * 0.6 - f * 0.3, 0.3 + Math.random() * 0.4, (Math.random() - 0.5) * 0.6 - c * 0.3, 0.6, 0.2, COL.water, -6, 0.5); }
  const d = Math.hypot(R.x - shark.x, R.z - shark.z);
  if (R.mode === 'foot' && R.swim && d < 15) msgOnce('shark', '🦈 Itt egy cápa! Barátságos, csak kíváncsi: körbeúszik, de nem bánt senkit.', 300);
  else if (shark.fin && R.mode !== 'house' && d < 45) msgOnce('sharkfin', 'Nézd, egy cápauszony a tóban! 🦈', 300);
}
// krokodilok a tóparton: a gyalogos, a jármű és a búvár elől kitérnek
const crocObs = [];
function crocUpdate(dt) {
  crocObs.length = 0;
  if (R.mode === 'foot') crocObs.push({ x: R.x, z: R.z, water: !!R.swim });
  for (const c of cars) if (!c.fly && !(c === heli && c.air)) crocObs.push({ x: c.x, z: c.z, water: false });
  const ev = crocs.update(dt, time, crocObs, whale, env.cur.ice > 0.5, camera.position);
  for (const e of ev) {
    const dd = Math.hypot(camera.position.x - e.x, camera.position.z - e.z), v = clamp(1 - dd / 90, 0, 1);
    if (e.type === 'hiss' && v > 0.05) sound.crocHiss(v);
    if (e.type === 'splash' && v > 0.05) { sound.splash(); for (let i = 0; i < 10; i++) parts.spray.emit(tmpV.set(e.x, WATER + 0.1, e.z), (Math.random() - 0.5) * 2, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 2, 0.7, 0.3, COL.water, -9, 0.6); }
  }
  const n = crocs.nearest(R.x, R.z);
  if (n && n.dist < 14 && R.mode !== 'house') msgOnce('croc', '🐊 Krokodilok! Békések: napoznak a parton, úsznak a tóban, és kitérnek előled.', 300);
}
// a rotor leszorító szele alacsonyan port (vízen permetet) kavar
function heliDust(dt) {
  const h = heli; if (!h.air || h.rpm < 0.9 || h.alt > 9) return;
  const k = 1 - h.alt / 9, g = h.y - h.alt;
  if (Math.random() < dt * 40 * k) {
    const a = Math.random() * TAU, r = 1.5 + Math.random() * 3, x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r, sf = world.surfaceAt(x, z);
    const col = sf === 'water' ? COL.water : S.season === 'tel' ? COL.snow : sf === 'asphalt' || sf === 'pave' ? COL.smoke : surfCol(x, z);
    parts.dust.emit(tmpV.set(x, g + 0.25, z), Math.cos(a) * 5 * k, 0.5 + Math.random(), Math.sin(a) * 5 * k, 1.2, 0.6, col, -0.2, 1.6);
  }
}

// vasút: sorompó és csengő, a vonat kürtje a kereszteződés előtt, érkezés a megállóba
let bellT = 0;
function railUpdate(dt, driving, onFoot) {
  const me = driving ? R.car : onFoot ? { x: R.x, z: R.z } : null;
  const xs = railway.update(dt, time, train, me && me !== train ? me : null, env.night > 0.5);
  railway.setNight(env.night); railway.updateClock(S ? S.tod : 10);
  if (xs.bell && sound.ctx) { bellT -= dt; if (bellT <= 0) { bellT = 0.42; const d = Math.hypot(camera.position.x - xs.x, camera.position.z - xs.z); sound.xingBell(Math.pow(clamp(1 - d / 170, 0, 1), 1.4)); } }
  if (xs.closed && me && me !== train && Math.hypot(me.x - xs.x, me.z - xs.z) < 16) msgOnce('xing', 'Jön a vonat, várj! 🚦', 6);
  if (!(driving && R.car === train)) return;
  // kürt: ha a vonat a sorompó felé tart, kb. 150 méterrel előtte
  const L = world.rail.len, X = world.xing, sp = train.span(), vs = train.vs();
  const gap = vs > 0.5 ? ((X.s - (sp.lo + sp.len)) % L + L) % L : vs < -0.5 ? ((sp.lo - X.s) % L + L) % L : 1e9;
  const hd = Math.max(170, Math.abs(vs) * 8);
  if (gap < hd && gap > 40 && !R.horned) { R.horned = true; sound.trainHorn(1.2); setTimeout(() => sound.trainHorn(0.6), 1500); }
  if (gap > hd + 90) R.horned = false;
  // érkezés a megállóba
  const at = train.atStation();
  if (at && train.speed < 0.25 && !R.stnArr) { R.stnArr = true; sound.chime(); toast('🚉 Kerékfalva állomás', 'good'); }
  if (!at) R.stnArr = false;
}

function lightsUpdate() {
  const n = env.night, car = R.mode === 'drive' ? R.car : null;
  if (car && n > 0.2) {
    const f = car.fwd(); headLight.intensity = 26 * n; headLight.position.set(car.x + f.x * car.D.len / 2, car.y + (car.kind === 'monster' ? 1.6 : 0.5), car.z + f.z * car.D.len / 2);
    headLight.target.position.set(car.x + f.x * 22, world.groundAt(car.x + f.x * 22, car.z + f.z * 22), car.z + f.z * 22); headLight.target.updateMatrixWorld();
  } else headLight.intensity = 0;
  // szirénafény: a kamerához legközelebbi villogó autón
  let best = null, bd = 90;
  for (const c of cars) if (c.siren) { const d = Math.hypot(c.x - camera.position.x, c.z - camera.position.z); if (d < bd) { bd = d; best = c; } }
  if (best && best.flash) { sirenLight.position.set(best.x, best.y + best.D.top * 0.6, best.z); sirenLight.intensity = (4 + n * 30) * (best.flash ? 1 : 0); } else sirenLight.intensity = 0;
}

function updateCamera(dt) {
  cam.user += dt;
  let tgt, dist;
  const portrait = innerWidth < innerHeight;
  if (R.mode === 'drive') {
    const c = R.car, f = c.fwd(), D = c.D;
    tgt = tmpV3.set(c.x + f.x * 0.5, c.y + D.camH - (D.wr + D.L0) * 0.6, c.z + f.z * 0.5);
    dist = (D.camDist + clamp(c.speed / D.vmax, 0, 1) * 3) * (portrait ? 1.22 : 1) * cam.zoom;
    if (cam.user > 1.3 && (c.speed > 0.8 || ((c.kind === 'digger' || c.kind === 'heli') && Math.abs(c.yawRate || 0) > 0.1))) { cam.yaw = dampAngle(cam.yaw, c.yaw + (D.camYaw || 0), 1.9 * clamp(c.speed / 5, 0.3, 1), dt); cam.pitch = damp(cam.pitch, c.air > 0.3 ? 0.4 : D.camPitch || 0.3, 1.2, dt); }
    cam.target.x = damp(cam.target.x, tgt.x, 12, dt); cam.target.z = damp(cam.target.z, tgt.z, 12, dt); cam.target.y = damp(cam.target.y, tgt.y, c.air > 0 ? 5 : 8, dt);
  } else if (R.mode === 'foot') {
    tgt = tmpV3.set(R.x, R.dive ? R.dy + 0.35 : R.swim ? WATER + 0.7 : footBase() + 1.4 + R.air * 0.5, R.z);
    dist = 4.2 * (portrait ? 1.3 : 1) * cam.zoom;
    if (cam.user > 1.3 && (R.v > 0.5 || ctlMode() === 'btn')) { cam.yaw = dampAngle(cam.yaw, R.yaw, ctlMode() === 'btn' ? 2.4 : 1.6, dt); cam.pitch = damp(cam.pitch, 0.26, 1.2, dt); }
    cam.target.x = damp(cam.target.x, tgt.x, 12, dt); cam.target.z = damp(cam.target.z, tgt.z, 12, dt); cam.target.y = damp(cam.target.y, tgt.y, 7, dt);
  } else if (R.mode === 'house') {
    const P = R.pose, fy = house.floorY();
    tgt = P ? tmpV3.set(P.x, fy + P.y + (P.kind === 'lie' ? 0.35 : 0.55), P.z) : tmpV3.set(R.x, fy + 1.45, R.z);
    dist = (P ? 2.3 : 2.6) * (portrait ? 1.15 : 1) * cam.zoom;
    if (!P && cam.user > 1.3 && (R.v > 0.4 || ctlMode() === 'btn')) { cam.yaw = dampAngle(cam.yaw, R.yaw, 2.2, dt); cam.pitch = damp(cam.pitch, 0.2, 1.5, dt); }
    cam.target.x = damp(cam.target.x, tgt.x, 12, dt); cam.target.z = damp(cam.target.z, tgt.z, 12, dt); cam.target.y = damp(cam.target.y, tgt.y, 8, dt);
  } else {
    cam.yaw += dt * 0.08; const c = monster;
    tgt = tmpV3.set(c.x, c.y + 0.6, c.z); cam.target.lerp(tgt, 1 - Math.exp(-dt * 5));
    dist = 10.5 * (portrait ? 1.45 : 1);
  }
  cam.dist = damp(cam.dist, dist, 3, dt);
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  camera.position.set(cam.target.x - Math.sin(cam.yaw) * cp * cam.dist, cam.target.y + sp * cam.dist, cam.target.z - Math.cos(cam.yaw) * cp * cam.dist);
  if (R.mode === 'foot' || R.mode === 'house' || R.mode === 'drive' || R.mode === 'title') {
    const t = world.segmentHit(cam.target.x, cam.target.z, camera.position.x, camera.position.z, camera.position.y, 0.25, R.mode === 'title' ? monster.box : R.car ? R.car.box : null);
    if (t < 1) { const k = Math.max(0.04, t - 0.03); camera.position.x = lerp(cam.target.x, camera.position.x, k); camera.position.z = lerp(cam.target.z, camera.position.z, k); camera.position.y = lerp(cam.target.y, camera.position.y, Math.max(k, 0.5)); }
    if (R.mode === 'house') camera.position.y = Math.min(camera.position.y, house.ceilingY() - 0.22);
  }
  { const fov = R.mode === 'house' ? (portrait ? 80 : 70) : (portrait ? 64 : 56); if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = damp(camera.fov, fov, 6, dt); camera.updateProjectionMatrix(); } }
  const gyc = world.groundAt(camera.position.x, camera.position.z) + 0.6;
  if (camera.position.y < gyc) camera.position.y = gyc;
  if (R.mode === 'foot' && R.dive && R.dy < WATER - 0.9) camera.position.y = Math.min(camera.position.y, WATER - 0.2); // lemerülve a kamera is a víz alatt marad
  if (cam.shake > 0) { cam.shake -= dt; camera.position.y += (Math.random() - 0.5) * cam.shake * 0.5; camera.position.x += (Math.random() - 0.5) * cam.shake * 0.3; }
  camera.lookAt(cam.target);
  if (R.mode === 'title' && !portrait) camera.setViewOffset(innerWidth, innerHeight, Math.min(230, innerWidth * 0.24), 0, innerWidth, innerHeight);
  else if (R.mode === 'title') camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.24, innerWidth, innerHeight);
  else if (camera.view && camera.view.enabled) camera.clearViewOffset();
}

// ---------- frissítés: ha a háttérből visszatérve újabb kiadás van fent, újratölt ----------
function setupUpdates() {
  if (!window.__BUILD || location.protocol !== 'https:') return;
  let hiddenAt = 0;
  const check = async (force) => {
    try {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
      const j = await r.json(); if (!j.v || j.v === window.__BUILD) return;
      let tried = null; try { tried = sessionStorage.getItem('mvUpdTo'); } catch (e) { }
      if (tried === j.v) return; // már próbáltuk: ne töltsön újra körbe-körbe
      if (!force && R.mode !== 'title') return;
      save(); try { sessionStorage.setItem('mvUpdTo', j.v); } catch (e) { }
      location.reload();
    } catch (e) { }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenAt = Date.now(); else if (hiddenAt && Date.now() - hiddenAt > 60000) check(true); });
  setTimeout(() => check(false), 2500);
  try { if (sessionStorage.getItem('mvUpdTo') === window.__BUILD) { sessionStorage.removeItem('mvUpdTo'); const p = document.querySelector('#titleBox p'); if (p) p.insertAdjacentHTML('afterend', '<p style="color:#2e8a4e">✨ Frissítve a legújabb változatra!</p>'); } } catch (e) { }
}

setTimeout(() => { init(); setupUpdates(); }, 40);
void XL; void ZL;
