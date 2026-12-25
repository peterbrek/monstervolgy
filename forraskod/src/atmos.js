import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// Valósághű légkör: a napfény szóródása a levegőben (Rayleigh: a kék ég és a vörös naplemente), a párán (Mie) és elnyelődése az ózonban.
// Az ég színeit egy 64×64-es textúrába számolja (csak akkor, ha a nap elmozdult), ebből színez az ég, a távoli pára és a tó tükröződése.
// Ugyanez a számítás adja (itt, JS-ben) a napfény és a szórt égi fény színét. Hosszegység: km.
const RG = 6360, RT = 6460, H0 = 0.4;
const BR = [5.802e-3, 13.558e-3, 33.1e-3], BM = 6.5e-3, AM = 0.9e-3, BO = [0.65e-3, 1.881e-3, 0.085e-3], G = 0.76, MS = 0.075;

const LUT_FS = `
  uniform vec3 uS; varying vec2 vUv;
  const float RG = ${RG}.0, RT = ${RT}.0; const vec3 BR = vec3(${BR}), BO = vec3(${BO}); const float BM = ${BM}, AM = ${AM};
  float exitT(float r, float mu, float R) { return -r * mu + sqrt(max(r * r * (mu * mu - 1.0) + R * R, 0.0)); }
  vec3 ext(float h) { return BR * exp(-h / 8.0) + (BM + AM) * exp(-h / 1.2) + BO * max(0.0, 1.0 - abs(h - 25.0) / 15.0); }
  vec3 sunT(float r, float mu) {
    float L = exitT(r, mu, RT); vec3 od = vec3(0.0);
    for (int i = 0; i < 10; i++) { float x = (float(i) + 0.5) / 10.0, t = L * x * x; od += ext(max(sqrt(r * r + t * t + 2.0 * r * mu * t) - RG, 0.0)) * (L * 2.0 * x / 10.0); }
    float hz = -sqrt(max(1.0 - (RG / r) * (RG / r), 0.0)); // a föld árnyéka
    return exp(-od) * smoothstep(hz - 0.012, hz + 0.012, mu);
  }
  void main() {
    float s2 = vUv.x * vUv.x, ca = 1.0 - 2.0 * s2, h = max(vUv.y * vUv.y, 0.002), ch = sqrt(1.0 - h * h), sh = sqrt(max(1.0 - uS.y * uS.y, 0.0));
    float cs = h * uS.y + ch * sh * ca; // a nézési irány és a nap szöge
    float r0 = RG + ${H0}, L = exitT(r0, h, RT);
    float pR = 0.0596831 * (1.0 + cs * cs), g = ${G}, pM = 0.0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cs, 1.5);
    vec3 T = vec3(1.0), sum = vec3(0.0);
    for (int i = 0; i < 28; i++) {
      float x = (float(i) + 0.5) / 28.0, t = L * x * x, dt = L * 2.0 * x / 28.0;
      float r = sqrt(r0 * r0 + t * t + 2.0 * r0 * h * t), alt = r - RG, mu = (r0 * uS.y + t * cs) / r;
      vec3 sR = BR * exp(-alt / 8.0), e = ext(alt), st = exp(-e * dt); float sM = BM * exp(-alt / 1.2);
      vec3 tau = (BR * 8.0 * exp(-alt / 8.0) + vec3(0.004)) / (max(mu, -0.08) + 0.2);
      vec3 S = (sR * pR + sM * pM) * sunT(r, mu) + (sR + sM) * ${MS} * exp(-tau) * smoothstep(-0.16, 0.12, mu);
      sum += T * S * (1.0 - st) / max(e, vec3(1e-7)); T *= st;
    }
    // többszörös szóródás alacsony napnál: a nap felől aranyló, vele szemben halvány rózsás-kék az ég alja (az egyszerű számítás itt zöldes lenne)
    float low = 1.0 - smoothstep(0.03, 0.4, uS.y);
    vec3 tint = mix(vec3(1.0, 0.94, 1.18), mix(vec3(1.05, 0.9, 1.2), vec3(1.36, 0.9, 0.6), pow(0.5 + 0.5 * ca, 2.5)), exp(-h * 6.0));
    tint *= mix(vec3(1.0), vec3(1.06, 0.86, 1.2), exp(-h * 4.0) * (1.0 - smoothstep(-0.03, 0.05, uS.y))); // napnyugta után
    gl_FragColor = vec4(sum * mix(vec3(1.0), tint, low), 1.0);
  }`;

// az ég színe egy irányban, a textúrából (u: vízszintes szög a naptól, v: magasság)
export const SKY_GLSL = `
  uniform sampler2D tSky; uniform vec3 uSunD;
  vec3 skyAt(vec3 d) { float h = clamp(d.y, 0.0, 1.0); vec2 a = d.xz / max(length(d.xz), 1e-4), b = uSunD.xz / max(length(uSunD.xz), 1e-4);
    return texture2D(tSky, vec2(sqrt(clamp(0.5 - 0.5 * dot(a, b), 0.0, 1.0)), sqrt(h)) * 0.984375 + 0.0078125).rgb; }`;

// ---- ugyanez JS-ben, a fényforrások színéhez ----
const exitT = (r, mu, R) => -r * mu + Math.sqrt(Math.max(r * r * (mu * mu - 1) + R * R, 0));
const ext = (h, c) => BR[c] * Math.exp(-h / 8) + (BM + AM) * Math.exp(-h / 1.2) + BO[c] * Math.max(0, 1 - Math.abs(h - 25) / 15);
function sunT(r, mu, out) {
  const L = exitT(r, mu, RT), od = [0, 0, 0], hz = -Math.sqrt(Math.max(1 - (RG / r) ** 2, 0));
  let k = (mu - hz + 0.012) / 0.024; k = Math.min(1, Math.max(0, k)); k = k * k * (3 - 2 * k);
  for (let i = 0; i < 10; i++) { const x = (i + 0.5) / 10, t = L * x * x, h = Math.max(Math.sqrt(r * r + t * t + 2 * r * mu * t) - RG, 0); for (let c = 0; c < 3; c++) od[c] += ext(h, c) * L * 2 * x / 10; }
  for (let c = 0; c < 3; c++) out[c] = Math.exp(-od[c]) * k; return out;
}
function skyL(h, ca, sy) {
  const ch = Math.sqrt(1 - h * h), cs = h * sy + ch * Math.sqrt(Math.max(1 - sy * sy, 0)) * ca, r0 = RG + H0, L = exitT(r0, h, RT), N = 14;
  const pR = 0.0596831 * (1 + cs * cs), pM = 0.0795775 * (1 - G * G) / (1 + G * G - 2 * G * cs) ** 1.5, T = [1, 1, 1], sum = [0, 0, 0], sT = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N, t = L * x * x, dt = L * 2 * x / N, r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * h * t), alt = r - RG, mu = (r0 * sy + t * cs) / r;
    sunT(r, mu, sT); let m = Math.min(1, Math.max(0, (mu + 0.16) / 0.28)); m = m * m * (3 - 2 * m); const sM = BM * Math.exp(-alt / 1.2);
    for (let c = 0; c < 3; c++) {
      const sR = BR[c] * Math.exp(-alt / 8), e = ext(alt, c), st = Math.exp(-e * dt), tau = (BR[c] * 8 * Math.exp(-alt / 8) + 0.004) / (Math.max(mu, -0.08) + 0.2);
      sum[c] += T[c] * ((sR * pR + sM * pM) * sT[c] + (sR + sM) * MS * Math.exp(-tau) * m) * (1 - st) / Math.max(e, 1e-7); T[c] *= st;
    }
  }
  let low = Math.min(1, Math.max(0, (sy - 0.03) / 0.37)); low = 1 - low * low * (3 - 2 * low); const hz = Math.exp(-h * 6), sn = (0.5 + 0.5 * ca) ** 2.5, A = [1, 0.94, 1.18], B = [1.05, 0.9, 1.2], D = [1.36, 0.9, 0.6], K = [1.06, 0.86, 1.2];
  let dk = Math.min(1, Math.max(0, (sy + 0.03) / 0.08)); dk = (1 - dk * dk * (3 - 2 * dk)) * Math.exp(-h * 4);
  for (let c = 0; c < 3; c++) { const t = (A[c] + (B[c] + (D[c] - B[c]) * sn - A[c]) * hz) * (1 + (K[c] - 1) * dk); sum[c] *= 1 + (t - 1) * low; }
  return sum;
}

export class Atmosphere {
  constructor(renderer) {
    this.r = renderer; this.e = 9; this.sun = [1, 1, 1]; this.irr = [0, 0, 0]; this.hor = [0, 0, 0];
    this.rt = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
    this.u = { tSky: { value: this.rt.texture }, uSunD: { value: new THREE.Vector3(0, 1, 0) } }; // ezt a két uniformot kapja minden, ami az eget mutatja
    this.mat = new THREE.ShaderMaterial({ uniforms: { uS: { value: new THREE.Vector3() } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = (uv - 0.0078125) / 0.984375; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: LUT_FS, depthTest: false, depthWrite: false, toneMapped: false });
    this.quad = new FullScreenQuad(this.mat);
  }
  // sinE: a nap magasságának szinusza; igazat ad vissza, ha újra kellett számolni
  set(sinE, sunDir) {
    this.u.uSunD.value.copy(sunDir);
    if (Math.abs(sinE - this.e) < 0.0012) return false;
    this.e = sinE; sunT(RG + H0, sinE, this.sun);
    // szórt fény: a felső félgömb koszinusszal súlyozott átlaga × π; hor: az ég alja körben
    const I = this.irr, H = this.hor; I.fill(0); H.fill(0);
    for (const h of [0.25, 0.6, 0.9]) for (const ca of [0.92, 0.38, -0.38, -0.92]) { const l = skyL(h, ca, sinE), w = Math.PI / 12 * (h < 0.3 ? 0.6 : h < 0.7 ? 1.25 : 1.15); for (let c = 0; c < 3; c++) I[c] += l[c] * w; }
    for (const ca of [0.7, -0.7]) { const l = skyL(0.06, ca, sinE); for (let c = 0; c < 3; c++) H[c] += l[c] / 2; }
    const r = this.r, t = r.getRenderTarget(), ac = r.autoClear; this.mat.uniforms.uS.value.set(0, sinE, 0);
    r.setRenderTarget(this.rt); r.autoClear = false; this.quad.render(r); r.autoClear = ac; r.setRenderTarget(t);
    return true;
  }
}
