import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// Képalkotás: a jelenet egyetlen élsimított pufferbe készül, ebből kicsi felbontású ragyogás, majd EGY záró menet teszi rá
// a festett stílus rétegzett páráját (vagy a víz alatti nézetet), a színkorrekciót, a tónusleképezést és a szemcsézést.
// (Korábban ez négy külön, teljes felbontású, élsimított menet volt.) A jelenet felbontása menet közben állítható (setScale), a vászoné nem változik.
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const quadMat = (uniforms, fragmentShader, o = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o });

// canvas: a vászon képpontsűrűsége; scene: a jelenet kezdő sűrűsége, [min, max]: ezek között szabályoz a játék; ms: élsimítás; bloom: ragyogás ereje
export const QUALITY = {
  gyors: { canvas: 1.5, scene: 1.0, min: 0.8, max: 1.5, ms: 2, bloom: 0.25 },
  normal: { canvas: 2, scene: 1.6, min: 1.0, max: 2, ms: 4, bloom: 0.25 },
  szep: { canvas: 2.5, scene: 2.2, min: 1.4, max: 2.5, ms: 4, bloom: 0.32 },
};
const LEVELS = 6; // ragyogás: 1/4 … 1/128 felbontás

const FINAL = `
  uniform sampler2D tScene, tDepth, tBloom; uniform mat4 projInv, camWorld; uniform vec3 camPos, sunDir, fNear, fMid, fFar, sunCol, shTint, hiTint, uwNear, uwFar, uWarm;
  uniform float fDist, hBase, hFall, fMax, fStart, uSat, uUnder, uTime, uWater, uBloom, uGSat, uVig, uCon; varying vec2 vUv;
  float caustic(vec2 p, float t) { p *= 0.42; float a = sin(p.x * 2.9 + t * 1.2 + sin(p.y * 2.1 + t * 0.8) * 1.6); float b = sin(p.y * 2.6 - t * 1.0 + sin(p.x * 1.7 - t * 0.6) * 1.6); return pow(clamp(1.0 - abs(a + b) * 0.5, 0.0, 1.0), 6.0); }
  const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
  void main(){
    vec3 col = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * uBloom;
    float d = texture2D(tDepth, vUv).x;
    bool sky = d >= 0.99999;
    if (uUnder > 0.5 || !sky) {
      vec4 vp = projInv * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vec3 wp = (camWorld * vec4(vp.xyz / vp.w, 1.0)).xyz, ray = wp - camPos; float dist = length(ray); vec3 rd = ray / max(dist, 1e-4);
      if (uUnder > 0.5) {
        // víz alatt: kékeszöld pára, a vörös elnyelődik, fénymintázat a fenéken, fölfelé a világos vízfelszín
        float up = clamp(rd.y, 0.0, 1.0);
        vec3 surf = mix(uwNear * 1.4, vec3(0.75, 0.95, 0.95), pow(up, 5.0)) + vec3(0.25, 0.3, 0.25) * caustic(camPos.xz + rd.xz * 6.0, uTime) * up;
        if (sky) col = surf;
        else {
          col *= vec3(0.6, 0.88, 0.96);
          col *= 1.0 + caustic(wp.xz, uTime) * 0.5 * smoothstep(uWater - 14.0, uWater - 0.5, wp.y) * step(wp.y, uWater);
          vec3 fc = mix(uwNear, uwFar, smoothstep(uWater - 1.0, uWater - 10.0, min(wp.y, camPos.y)));
          col = mix(col, fc, clamp(1.0 - exp(-dist / 17.0), 0.0, 0.97));
          if (wp.y > uWater + 0.05) col = mix(col, surf, 0.85);
        }
      } else {
        // festett stílus: meleg fény, hűvös árnyék, távolság és magasság szerint rétegzett színes pára
        float s = max(dot(rd, sunDir), 0.0), l = dot(col, LUM);
        col = max(mix(vec3(l), col, uSat), 0.0) * mix(shTint, hiTint, smoothstep(0.02, 0.45, l));
        float fd = 1.0 - exp(-max(dist - fStart, 0.0) / fDist), hf = exp(-max(wp.y - hBase, 0.0) / hFall);
        float f = clamp(pow(fd, 1.25) * mix(0.6, 1.0, hf), 0.0, 1.0);
        vec3 fc = mix(mix(fNear, fMid, smoothstep(0.0, 0.55, f)), fFar, smoothstep(0.55, 1.0, f)) + sunCol * pow(s, 6.0) * 0.55 * f;
        col = mix(col, fc, f * fMax);
      }
    }
    // színkorrekció: telítettség, enyhén meleg tónus, kontraszt, finom vignetta
    col = pow(max(mix(vec3(dot(col, LUM)), col, uGSat), 0.0) * uWarm, vec3(uCon)) * 1.04;
    vec2 q = vUv - 0.5; col *= 1.0 - uVig * dot(q, q) * 1.8;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // szemcse: a sima ég-átmenetek nem csíkozódnak a 8 bites kijelzőn
    gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  }`;

export class Post {
  constructor(renderer, scene, camera) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.q = null; this.rt = null; this.b = []; this.ratio = 1; this.h = 1;
    this.quad = new FullScreenQuad();
    const C = (c) => ({ value: new THREE.Color(c) }), N = (v) => ({ value: v }), t = () => ({ value: null });
    this.u = {
      tScene: t(), tDepth: t(), tBloom: t(), projInv: { value: camera.projectionMatrixInverse }, camWorld: { value: camera.matrixWorld }, camPos: { value: new THREE.Vector3() }, sunDir: { value: new THREE.Vector3(0, 0.2, 1) },
      fNear: C('#e0905a'), fMid: C('#f2a868'), fFar: C('#f7cf9a'), sunCol: C('#ffd9a0'), fDist: N(230), hBase: N(2), hFall: N(22), fMax: N(0.93), fStart: N(32),
      shTint: { value: new THREE.Vector3(0.8, 0.86, 1.12) }, hiTint: { value: new THREE.Vector3(1.1, 1.0, 0.86) }, uSat: N(1.1),
      uUnder: N(0), uTime: N(0), uWater: N(-1.1), uwNear: C('#2f8794'), uwFar: C('#0c4252'),
      uBloom: N(0.25), uGSat: N(1.17), uVig: N(0.34), uCon: N(1.06), uWarm: { value: new THREE.Vector3(1.035, 1.0, 0.955) },
    };
    this.mFinal = quadMat(this.u, FINAL, { toneMapped: true });
    // ragyogás: csak a fények (lámpa, sziréna, láng, napkorong) – a napsütötte fehér autó nem
    this.uPre = { t: t(), px: { value: new THREE.Vector2() } };
    this.mPre = quadMat(this.uPre, `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
      vec3 S(vec2 o){ vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(24.0)); return c * smoothstep(1.2, 1.21, dot(c, vec3(0.299, 0.587, 0.114))); }
      void main(){ gl_FragColor = vec4((S(vec2(-1.0, -1.0)) + S(vec2(1.0, -1.0)) + S(vec2(-1.0, 1.0)) + S(vec2(1.0, 1.0))) * 0.25, 1.0); }`);
    this.uDown = { t: t(), px: { value: new THREE.Vector2() } };
    this.mDown = quadMat(this.uDown, `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
      void main(){ gl_FragColor = vec4((texture2D(t, vUv).rgb * 4.0 + texture2D(t, vUv + px * vec2(-1.0, -1.0)).rgb + texture2D(t, vUv + px * vec2(1.0, -1.0)).rgb + texture2D(t, vUv + px * vec2(-1.0, 1.0)).rgb + texture2D(t, vUv + px).rgb) * 0.125, 1.0); }`);
    this.uUp = { t: t(), px: { value: new THREE.Vector2() } };
    this.mUp = quadMat(this.uUp, `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
      void main(){ vec3 c = texture2D(t, vUv + px * vec2(-1.0, 0.0)).rgb + texture2D(t, vUv + px * vec2(1.0, 0.0)).rgb + texture2D(t, vUv + px * vec2(0.0, 1.0)).rgb + texture2D(t, vUv + px * vec2(0.0, -1.0)).rgb;
        c += 2.0 * (texture2D(t, vUv + px * vec2(-0.5, 0.5)).rgb + texture2D(t, vUv + px * 0.5).rgb + texture2D(t, vUv + px * vec2(0.5, -0.5)).rgb + texture2D(t, vUv - px * 0.5).rgb); gl_FragColor = vec4(c / 12.0, 1.0); }`,
      { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  }
  // napszak szerinti paletta az Env-ből
  setPalette(F, sunDir) {
    const u = this.u;
    u.fNear.value.copy(F.fNear); u.fMid.value.copy(F.fMid); u.fFar.value.copy(F.fFar); u.sunCol.value.copy(F.sc); u.sunDir.value.copy(sunDir);
    u.fDist.value = F.fd; u.shTint.value.set(...F.sh); u.hiTint.value.set(...F.hi);
  }
  setUnder(on, time, water) { const u = this.u; u.uUnder.value = on ? 1 : 0; u.uTime.value = time; u.uWater.value = water; }

  setQuality(q, dpr) {
    this.q = q; this.Q = QUALITY[q]; this.dpr = dpr;
    this.ratio = Math.min(dpr, this.Q.scene); this.u.uBloom.value = this.Q.bloom * 0.42;
  }
  get minRatio() { return Math.min(this.dpr, this.Q.min); }
  get maxRatio() { return Math.min(this.dpr, this.Q.max); }
  // a jelenet felbontása (képpontsűrűség); a vászon mérete nem változik
  setScale(ratio) { this.ratio = Math.max(this.minRatio, Math.min(this.maxRatio, ratio)); this.resize(); }
  resize() {
    if (!this.Q) return;
    const w = Math.max(2, Math.round(innerWidth * this.ratio)), h = Math.max(2, Math.round(innerHeight * this.ratio)), ms = this.Q.ms; this.h = h;
    if (this.rt && this.rt.samples !== ms) { this.rt.depthTexture.dispose(); this.rt.dispose(); this.rt = null; }
    if (!this.rt) {
      this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: ms, generateMipmaps: false });
      this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    } else if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    for (let i = 0; i < LEVELS; i++) {
      const bw = Math.max(2, Math.round(w / (4 << i))), bh = Math.max(2, Math.round(h / (4 << i)));
      if (!this.b[i]) this.b[i] = new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }); else this.b[i].setSize(bw, bh);
    }
  }
  pass(mat, target, clear = true) { this.r.autoClear = clear; this.r.setRenderTarget(target); this.quad.material = mat; this.quad.render(this.r); }

  // az összes anyag shaderének előre lefordítása (párhuzamosan), hogy játék közben ne akadjon meg
  compile() { this.r.setRenderTarget(this.rt); this.r.compile(this.scene, this.camera); this.r.setRenderTarget(null); }

  render() {
    const r = this.r, u = this.u, b = this.b, ac = r.autoClear;
    r.setRenderTarget(this.rt); r.render(this.scene, this.camera);
    this.uPre.t.value = this.rt.texture; this.uPre.px.value.set(1 / this.rt.width, 1 / this.rt.height); this.pass(this.mPre, b[0]);
    for (let i = 1; i < LEVELS; i++) { this.uDown.t.value = b[i - 1].texture; this.uDown.px.value.set(1 / b[i - 1].width, 1 / b[i - 1].height); this.pass(this.mDown, b[i]); }
    for (let i = LEVELS - 1; i > 0; i--) { this.uUp.t.value = b[i].texture; this.uUp.px.value.set(1 / b[i].width, 1 / b[i].height); this.pass(this.mUp, b[i - 1], false); }
    u.tScene.value = this.rt.texture; u.tDepth.value = this.rt.depthTexture; u.tBloom.value = b[0].texture; u.camPos.value.setFromMatrixPosition(this.camera.matrixWorld);
    this.pass(this.mFinal, null);
    r.autoClear = ac;
  }
}
