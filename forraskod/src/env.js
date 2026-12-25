import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './noise.js';
import { ROOF_MATS } from './deco.js';
import { Atmosphere, SKY_GLSL } from './atmos.js';

// Napszakok (nap, hold, csillagok, esti fények) és évszakok (fű, lomb, hó, jég).
export const SEASONS = {
  tavasz: { name: 'Tavasz', ico: '🌸' }, nyar: { name: 'Nyár', ico: '☀️' }, osz: { name: 'Ősz', ico: '🍂' }, tel: { name: 'Tél', ico: '❄️' },
};
export const TOD_PRESETS = [
  { k: 'reggel', name: 'Reggel', ico: '🌅', h: 7.5, e: 0.2, am: true }, { k: 'nappal', name: 'Nappal', ico: '☀️', h: 12.5 },
  { k: 'este', name: 'Este', ico: '🌇', h: 18.45, e: 0.19 }, { k: 'ejjel', name: 'Éjszaka', ico: '🌙', h: 23.2 },
  { k: 'auto', name: 'Telik az idő', ico: '⏳', auto: true },
];
const SEASON_P = {
  tavasz: { A: 0.7, B: 0.0, tint: [0.94, 1.14, 0.86], aut: 0, spring: 1, bare: 0, snow: 0, ice: 0 },
  nyar: { A: 0.78, B: 0.08, tint: [1, 1, 1], aut: 0, spring: 0, bare: 0, snow: 0, ice: 0 },
  osz: { A: 0.68, B: -0.02, tint: [1.28, 0.98, 0.74], aut: 1, spring: 0, bare: 0, snow: 0, ice: 0 },
  tel: { A: 0.55, B: -0.06, tint: [1.05, 1.0, 0.9], aut: 0, spring: 0, bare: 1, snow: 1, ice: 1 },
};
// a napszak-gomb órája évszakonként: reggel és este mindig akkor, amikor a nap a naplementés magasságban jár
export function presetHour(k, season) {
  const t = TOD_PRESETS.find((x) => x.k === k); if (!t || t.auto) return 12.5; if (t.e === undefined) return t.h;
  const P = SEASON_P[season] || SEASON_P.nyar, th = Math.acos(clamp((t.e - P.B) / P.A, -1, 1)) * 24 / (Math.PI * 2);
  return t.am ? 13 - th : 13 + th;
}
const BASE_AZ = Math.atan2(0.55, 0.42);

// Valósághű fények: a napfény, az ég és a pára színét az atmos.js számolja a nap magasságából; itt csak az erősségük van beállítva.
const lum = (a) => a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
const WB = [1.0, 1, 1.06];       // fehéregyensúly: a déli fényben a fehér fehér
const SUN_I = 4.2, SKY_GAIN = 1.7, FILL = 1.7; // napfény ereje; az ég fényessége; a szórt fény ereje árnyékban
// a hegyek mögött lenyugvó nap fénye már alacsonyabban járó napé: így este tényleg meleg, aranyló a fény
const LOWSUN = [[-1, -1], [-0.15, -0.15], [0, -0.025], [0.1, 0.025], [0.19, 0.07], [0.3, 0.19], [0.45, 0.42], [1, 1]];
const BRIGHT = [[-1, 0], [-0.145, 0], [-0.125, 0.02], [-0.09, 0.11], [-0.04, 0.25], [0.02, 0.4], [0.1, 0.62], [0.19, 0.84], [0.35, 0.96], [0.5, 1], [1, 1]]; // a kép világossága a nap magassága szerint
function curve(P, x) { for (let i = 1; i < P.length; i++) if (x <= P[i][0]) { const [a, b] = P[i - 1], [c, d] = P[i]; return b + (d - b) * (x - a) / (c - a); } return P[P.length - 1][1]; }

export class Env {
  // o: { renderer, scene, world, sun, hemi, house, grass, snow: [anyagok], road: [anyagok], lamps: [anyagok], glass: [anyagok] }
  constructor(o) {
    Object.assign(this, o);
    const { world } = o;
    this.U = { uSnow: { value: 0 }, uAut: { value: 0 }, uSpring: { value: 0 }, uBare: { value: 0 }, uGrassTint: { value: new THREE.Color(1, 1, 1) } };
    this.sunDir = new THREE.Vector3().copy(new THREE.Vector3(0.55, 0.64, 0.42)).normalize(); this.moonDir = new THREE.Vector3(0, 1, 0); this.lightDir = new THREE.Vector3();
    this.night = 0; this.day = 1; this.season = 'nyar'; this.cur = { snow: 0, aut: 0, spring: 0, bare: 0, ice: 0, tint: new THREE.Color(1, 1, 1) };
    this.tmpC = new THREE.Color(); this.tmpC2 = new THREE.Color();
    this.atmos = new Atmosphere(this.renderer); this.gain = new THREE.Vector3(); this.nightHor = new THREE.Color(); this.beta = new THREE.Vector3(); this._ax = new THREE.Vector3(); this._ay = new THREE.Vector3(); this._t = new THREE.Vector3();
    this.buildSky();
    for (const m of [world.lakeMat, world.puddleMat]) if (m) { const L = m.uniforms; L.tSky = this.atmos.u.tSky; L.uSunD = this.atmos.u.uSunD; L.uGain = { value: this.gain }; L.uNHor = { value: this.nightHor }; } // a víz a valódi eget tükrözi
    this.seasonize(world.terrain.material, 'ground'); this.seasonize(world.outerMat, 'ground');
    const TA = world.treeAssets;
    this.seasonize(TA.decMat, 'dec'); this.seasonize(TA.birchMat, 'birch'); this.seasonize(TA.conMat, 'needle'); this.seasonize(TA.bushMat, 'needle');
    for (const m of [world.rockMat, world.rampMat, world.rimMat, ...(o.house ? [o.house.M.roof] : []), ...ROOF_MATS, ...(o.snow || [])]) if (m) this.seasonize(m, 'snow');
    for (const m of o.road || []) this.seasonize(m, 'road');
    this.buildPrecip();
  }

  // ---------- ég: színátmenet, nap, hold, csillagok ----------
  buildSky() {
    const u = this.skyU = {
      ...this.atmos.u, uGain: { value: this.gain }, nTop: { value: new THREE.Color('#0b1428') }, nHor: { value: this.nightHor }, uGnd: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() },
      sunDir: { value: this.sunDir }, moonDir: { value: this.moonDir }, uNight: { value: 0 }, uSunVis: { value: 1 }, uTime: { value: 0 },
    };
    const mk = (disc) => new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: `varying vec3 vDir; uniform vec3 uGain, nTop, nHor, uGnd, uSunC, sunDir, moonDir; uniform float uNight, uSunVis, uTime;
        ${SKY_GLSL}
        float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
        void main(){ vec3 d = normalize(vDir); float h = d.y;
          vec3 col = skyAt(d) * uGain + mix(nHor, nTop * uNight, smoothstep(0.0, 0.6, h));
          col = mix(col, uGnd, smoothstep(0.0, -0.05, h));
          ${disc ? `float s = dot(d, sunDir);
          col += uSunC * (smoothstep(0.99988, 0.99993, s) * 22.0 + pow(max(s, 0.0), 900.0) * 0.6 + pow(max(s, 0.0), 60.0) * 0.12) * uSunVis; // a napkorong és a fénye
          if (uNight > 0.01 && h > 0.0) {
            vec3 q = d*230.0; vec3 c = floor(q); float r = h3(c);
            float st = step(0.9955, r) * smoothstep(0.42, 0.0, length(fract(q)-0.5));
            col += vec3(0.9,0.94,1.0) * st * uNight * (0.6 + 0.4*sin(uTime*2.3 + r*80.0)) * (0.35 + 1.1*fract(r*977.0)) * smoothstep(0.0, 0.25, h);
          }
          float m = dot(d, moonDir);
          col += vec3(1.0,0.97,0.9)*smoothstep(0.99945, 0.9997, m)*1.3*uNight + vec3(0.6,0.66,0.8)*pow(max(m,0.0), 180.0)*0.09*uNight;` : ''}
          gl_FragColor = vec4(col,1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.world.sky.material = mk(true);
    // a fényes felületek (autók) ezt az eget tükrözik
    this.envScene = new THREE.Scene(); this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mk(false))); this.pmrem = new THREE.PMREMGenerator(this.renderer); this.envE = 9;
  }
  // a tükröződő égbolt újraszámolása (csak nagyobb fényváltozáskor)
  reflect(e, now) {
    if (Math.abs(e - this.envE) < (now ? 0.01 : 0.06)) return; this.envE = e;
    const old = this.envRT; this.envRT = this.pmrem.fromScene(this.envScene, 0.03); this.scene.environment = this.envRT.texture; if (old) old.dispose();
  }
  // a grafika újraindulása után mindent újraszámol
  refresh() { this.atmos.e = 9; this.envE = 9; }

  // ---------- hó / falevél ----------
  buildPrecip() {
    const N = 1600, pos = new Float32Array(N * 3), rnd = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = Math.random() * 56; pos[i * 3 + 1] = Math.random() * 22; pos[i * 3 + 2] = Math.random() * 56; rnd[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aR', new THREE.BufferAttribute(rnd, 1));
    this.pU = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uFall: { value: 1.2 }, uSway: { value: 0.6 }, uSize: { value: 0.05 }, uScale: { value: 600 }, uLeaf: { value: 0 }, uBright: { value: 1 } };
    this.precip = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.pU, transparent: true, depthWrite: false,
      vertexShader: `attribute float aR; uniform float uTime, uFall, uSway, uSize, uScale, uLeaf; uniform vec3 uCam; varying float vR;
        void main(){ vR = aR; vec3 p = position;
          float y = mod(p.y - uTime*uFall*(0.7 + 0.6*aR), 22.0);
          float sx = sin(uTime*(0.6+aR) + y*0.45 + aR*20.0)*uSway, sz = cos(uTime*(0.5+aR*0.7) + y*0.37 + aR*9.0)*uSway;
          vec3 w = vec3(uCam.x + mod(p.x + sx - uCam.x, 56.0) - 28.0, uCam.y - 7.0 + y, uCam.z + mod(p.z + sz - uCam.z, 56.0) - 28.0);
          vec4 mv = viewMatrix*vec4(w,1.0); gl_PointSize = uSize*(1.0 + uLeaf*aR*1.5)*uScale/max(-mv.z, 0.3)*smoothstep(0.8, 2.2, -mv.z); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform float uLeaf, uBright; varying float vR;
        void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c*vec2(1.0, 1.0 + uLeaf*0.8)); if (d > 0.5) discard;
          vec3 col = uLeaf > 0.5 ? (vR < 0.4 ? vec3(0.4,0.16,0.045) : vR < 0.75 ? vec3(0.28,0.075,0.03) : vec3(0.5,0.32,0.07)) : vec3(1.0);
          gl_FragColor = vec4(col*uBright, (1.0 - smoothstep(0.25, 0.5, d))*(uLeaf > 0.5 ? 1.0 : 0.85));
          #include <colorspace_fragment>
        }`,
    }));
    this.precip.frustumCulled = false; this.precip.renderOrder = 6; this.precip.visible = false; this.scene.add(this.precip);
  }

  // anyag kiegészítése évszak-kóddal (meglévő onBeforeCompile megtartásával)
  seasonize(mat, kind) {
    if (!mat || mat.userData.season) return; mat.userData.season = kind;
    const prev = mat.onBeforeCompile, U = this.U;
    const prevKey = prev && prev !== THREE.Material.prototype.onBeforeCompile ? 'p' : 'n';
    let frag;
    if (kind === 'ground') frag = `{ vec3 c = diffuseColor.rgb; float gr = clamp((c.g - max(c.r, c.b)) * 26.0, 0.0, 1.0);
        c = mix(c, c * uGrassTint, gr);
        float n = sin(vSWP.x * 0.37 + sin(vSWP.z * 0.21) * 2.0) * sin(vSWP.z * 0.41 + vSWP.x * 0.13);
        c = mix(c, vec3(0.86, 0.89, 0.94), uSnow * smoothstep(0.72, 0.9, vSNy) * (0.9 + 0.1 * n));
        diffuseColor.rgb = c; }`;
    else if (kind === 'snow') frag = `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.91, 0.95), uSnow * smoothstep(0.5, 0.82, vSNy));`;
    else if (kind === 'road') frag = `{ float n = sin(vSWP.x * 0.31 + sin(vSWP.z * 0.23) * 2.0) * sin(vSWP.z * 0.27 + vSWP.x * 0.11); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.83, 0.88), uSnow * smoothstep(0.82, 0.95, vSNy) * (0.25 + 0.3 * smoothstep(0.0, 0.8, n))); }`;
    else if (kind === 'needle') frag = `if (vLeaf > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.95), uSnow * smoothstep(0.2, 0.55, vSNy));`;
    else {
      const AU = kind === 'birch' ? 'vec3(0.56, 0.39, 0.075)' : kind === 'apple' ? 'vec3(0.44, 0.27, 0.07)' : '(pk < 0.4 ? vec3(0.45, 0.2, 0.05) : pk < 0.72 ? vec3(0.33, 0.085, 0.035) : vec3(0.52, 0.34, 0.075))';
      frag = `if (vLeaf > 0.5) {
        if (uBare > 0.5) discard;
        float fruit = step(1.9, vLeaf);
        if (fruit > 0.5 && uSpring > 0.5) discard;
        vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.3, 0.59, 0.11));
        float fh = clamp((vLeaf - 1.0) / 0.45, 0.0, 1.0);
        float pk = fract(vSTH * 3.7 + fh * 0.55);
        vec3 au = ${AU} * clamp(l / 0.13, 0.7, 1.3);
        ${kind === 'aut' ? 'c = au;' : 'c = mix(c, au, uAut * (1.0 - fruit));'}
        ${kind !== 'aut' ? 'c = mix(c, c * vec3(1.12, 1.22, 0.85) + vec3(0.008, 0.014, 0.0), uSpring * (1.0 - fruit));' : ''}
        ${kind === 'apple' ? 'c = mix(c, vec3(0.97, 0.82, 0.88), uSpring * step(0.55, fh) * (1.0 - fruit));' : ''}
        diffuseColor.rgb = c; }`;
    }
    mat.onBeforeCompile = (sh, r) => {
      if (prev) prev.call(mat, sh, r);
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'varying float vSNy; varying vec3 vSWP; varying float vSTH;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 sN = objectNormal; vec4 sP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        sN = mat3(instanceMatrix) * sN; sP = instanceMatrix * sP; vSTH = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        #else
        vSTH = 0.5;
        #endif
        vSNy = normalize(mat3(modelMatrix) * sN).y; vSWP = (modelMatrix * sP).xyz;`);
      sh.fragmentShader = 'uniform float uSnow, uAut, uSpring, uBare; uniform vec3 uGrassTint; varying float vSNy; varying vec3 vSWP; varying float vSTH;\n' +
        sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + frag);
    };
    mat.customProgramCacheKey = () => 'season-' + kind + '-' + prevKey;
    mat.needsUpdate = true;
  }

  setSeason(k) { this.season = SEASON_P[k] ? k : 'nyar'; this.target = SEASON_P[this.season]; this.applySeason(true); }
  applySeason(now) {
    const T = this.target || SEASON_P.nyar, c = this.cur, U = this.U;
    for (const key of ['snow', 'aut', 'spring', 'bare', 'ice']) c[key] = T[key];
    c.tint.setRGB(...T.tint);
    U.uSnow.value = c.snow; U.uAut.value = c.aut; U.uSpring.value = c.spring; U.uBare.value = c.bare; U.uGrassTint.value.copy(c.tint);
    this.grass.uniforms.uSnow.value = c.snow; this.grass.uniforms.uGrassTint.value.copy(c.tint);
    this.grass.flowers.visible = this.season === 'tavasz' || this.season === 'nyar';
    if (this.world.lakeMat) this.world.lakeMat.uniforms.uIce.value = c.ice;
    if (this.world.puddleMat) this.world.puddleMat.uniforms.uIce.value = c.ice;
    this.precip.visible = this.season === 'tel' || this.season === 'osz';
    const leaf = this.season === 'osz';
    this.pU.uLeaf.value = leaf ? 1 : 0; this.pU.uFall.value = leaf ? 0.9 : 1.25; this.pU.uSway.value = leaf ? 1.6 : 0.7; this.pU.uSize.value = leaf ? 0.07 : 0.045;
    this.precip.geometry.setDrawRange(0, leaf ? 260 : 1600);
  }

  // napállás: sinE (emelkedés szinusza)
  sunAt(tod) {
    const P = this.target || SEASON_P.nyar, th = (tod - 13) / 24 * Math.PI * 2;
    const sinE = clamp(P.A * Math.cos(th) + P.B, -1, 1), cosE = Math.sqrt(1 - sinE * sinE), az = BASE_AZ + th * 0.95;
    return { sinE, dir: this.sunDir.set(cosE * Math.sin(az), sinE, cosE * Math.cos(az)), az };
  }

  update(dt, time, tod, focus, camera, inside) {
    const { sinE, az } = this.sunAt(tod);
    const maz = az + Math.PI, me = 0.62; this.moonDir.set(Math.cos(me) * Math.sin(maz), Math.sin(me), Math.cos(me) * Math.cos(maz));
    const D = smoothstep(-0.12, 0.2, sinE), N = this.night = 1 - smoothstep(-0.1, 0.1, sinE); this.day = D;
    const tw = smoothstep(-0.16, 0.0, sinE) * (1 - smoothstep(0.02, 0.3, sinE)); // alkony
    const A = this.atmos, eA = curve(LOWSUN, sinE), W = this.world, winter = this.season === 'tel', low = 1 - smoothstep(0.05, 0.45, eA);
    A.set(eA, this.sunDir);
    // a szem (kamera) alkalmazkodik: napközben állandó a kép világossága, alkonyat után fokozatosan sötétedik
    const vis = smoothstep(-0.02, 0.12, sinE), S = A.sun, I = A.irr, bright = curve(BRIGHT, sinE);
    const E = lum(S) * vis * (0.3 + 0.7 * Math.max(eA, 0)) + lum(I) * 1.6, pre = SUN_I * bright * Math.min(0.72 / Math.max(E, 1e-7), 5000) * (winter ? 0.84 : 1);
    this.gain.set(WB[0], WB[1], WB[2]).multiplyScalar(pre * SKY_GAIN * lerp(1, 0.78, low));
    this.nightHor.setRGB(0.009, 0.0135, 0.026).multiplyScalar(N);
    const u = this.skyU; u.uNight.value = N; u.uSunVis.value = smoothstep(-0.06, 0.02, sinE); u.uTime.value = time;
    const sm = Math.max(S[0], S[1], S[2], 1e-4); u.uSunC.value.setRGB(S[0] / sm, S[1] / sm, S[2] / sm);
    // fények: nap (vagy hold), az ég szórt fénye fölülről, a talajról visszaverődő fény alulról
    const sun = this.sun, moonI = 1.0 * (1 - smoothstep(-0.12, 0.03, sinE)), sl = lum(S) * pre * vis, useSun = sl >= moonI * 0.8;
    this.lightDir.copy(useSun ? this.sunDir : this.moonDir);
    if (useSun) { sun.intensity = sm * pre * vis; sun.color.setRGB(S[0] * WB[0] / sm, S[1] * WB[1] / sm, S[2] * WB[2] / sm); }
    else { sun.intensity = moonI; sun.color.setRGB(0.62, 0.75, 1); }
    const f = pre * FILL, hc = this.hemi.color.setRGB(I[0] * WB[0] * f, I[1] * WB[1] * f, I[2] * WB[2] * f);
    // a kék égi fény egy részét a felhők és a környezet semlegesíti
    { const l = lum([hc.r, hc.g, hc.b]); hc.lerp(this.tmpC.setRGB(l, l, l), 0.35); } hc.r += 0.15 * N; hc.g += 0.195 * N; hc.b += 0.31 * N;
    const up = Math.max(this.lightDir.y, 0.05) * sun.intensity, al = lerp(0, 1, this.cur.snow), gr = lerp(0.13, 0.6, al), gg = lerp(0.125, 0.63, al), gb = lerp(0.075, 0.67, al), sc = sun.color;
    this.hemi.intensity = 1; this.hemi.groundColor.setRGB(gr * (sc.r * up + hc.r), gg * (sc.g * up + hc.g), gb * (sc.b * up + hc.b));
    // egy vízszintes, fehér felület fényessége: ehhez igazodik a víz, a jég, a talaj tükörképe
    const w = this.white || (this.white = new THREE.Color()); w.setRGB(sc.r * up + hc.r, sc.g * up + hc.g, sc.b * up + hc.b).multiplyScalar(1 / Math.PI);
    u.uGnd.value.setRGB(w.r * gr, w.g * gg, w.b * gb);
    // pára: a távolság kékesen halványít (a kék fény jobban szóródik); alacsony napállásnál és télen párásabb a levegő
    this.beta.set(0.62, 0.85, 1.3).multiplyScalar(lerp(1 / 1500, 1 / 1100, low) * (winter ? 1.25 : 1) * lerp(1, 1.3, N));
    const hor = W.horizon, H = A.hor; hor.setRGB(H[0], H[1], H[2]); hor.r = hor.r * this.gain.x + this.nightHor.r; hor.g = hor.g * this.gain.y + this.nightHor.g; hor.b = hor.b * this.gain.z + this.nightHor.b;
    const fog = this.scene.fog; if (fog) { fog.color.copy(hor); fog.near = 4000; fog.far = 8000; } // a párát a záró menet teszi rá, irány szerinti égszínnel
    this.reflect(eA, !this.autoTime);
    // az árnyéktérkép egész képpontonként lép a fény síkjában, így mozgás közben nem remeg az árnyékok széle
    { const X = this._ax.set(this.lightDir.z, 0, -this.lightDir.x).normalize(), Y = this._ay.crossVectors(this.lightDir, X), T = this._t.set(focus.x, W.heightAt(focus.x, focus.z), focus.z), sc = sun.shadow.camera, px = (sc.right - sc.left) / sun.shadow.mapSize.x;
      const a = T.dot(X), b = T.dot(Y); T.addScaledVector(X, Math.round(a / px) * px - a).addScaledVector(Y, Math.round(b / px) * px - b); sun.target.position.copy(T); }
    sun.position.copy(sun.target.position).addScaledVector(this.lightDir, 90);
    this.renderer.toneMappingExposure = lerp(1.0, 1.2, N);
    this.scene.environmentIntensity = 0.75;
    // víz és felhők
    W.waterLight.value.copy(w); if (W.lakeMat) { const L = W.lakeMat.uniforms; L.uSun.value = this.lightDir; L.uSunC.value.copy(sc).multiplyScalar(sun.intensity); L.uFar.value.setRGB(0.1 * w.r, 0.11 * w.g, 0.085 * w.b).lerp(hor, 0.3); }
    W.cloudMat.color.setScalar(lerp(1, 0.45, N)); W.cloudMat.emissive.copy(hor); W.cloudMat.emissiveIntensity = lerp(0.42, 0.25, N);
    // esti fények
    const lit = this.lit = smoothstep(0.25, 0.75, N + tw * 0.4);
    for (const m of this.lamps || []) m.emissiveIntensity = 0.08 + lit * 3.0;
    for (const m of this.glass || []) m.emissiveIntensity = lit * (m.userData.glow ?? 0.9);
    if (this.house) {
      this.house.lampMat.emissiveIntensity = 0.15 + lit * 2.6; this.house.glassMat.emissiveIntensity = lit * 1.3;
      this.house.ceilMat.emissiveIntensity = 0.12 + D * 0.75 + lit * 0.25;
      this.house.glassInMat.emissiveIntensity = D * 0.95; this.house.glassInMat.emissive.set('#dbe8f5').lerp(this.tmpC.set('#ffdcb8'), tw);
      this.house.light.intensity = inside ? 4 + lit * 16 : lit * 6;
    }
    // csapadék
    if (this.precip.visible) {
      this.pU.uTime.value = time; this.pU.uCam.value.copy(camera.position);
      this.pU.uBright.value = lerp(0.35, 1, D);
      this.precip.material.visible = !inside;
    }
  }
}
