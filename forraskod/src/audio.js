// Szintetizált hangok: motor, sziréna, duda, landolás, lépések, szél, víz, madarak, járókelők.
export class Sound {
  constructor() { this.ctx = null; this.on = true; }
  init(testCtx) {
    if (this.ctx) { if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      // nagyobb puffer: régebbi iPaden nem recseg, ha a grafika lefoglalja a gépet
      if (testCtx) this.ctx = testCtx;
      else try { this.ctx = new AC({ latencyHint: 'playback' }); } catch (e) { this.ctx = new AC(); }
      const c = this.ctx;
      // kimenet: mélyvágó (a kis hangszóró nem bírja a nagyon mély hangot), majd határoló (nincs túlvezérlés)
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 95; hp.Q.value = 0.6;
      const lim = c.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 10; lim.ratio.value = 6; lim.attack.value = 0.03; lim.release.value = 0.35;
      this.master = c.createGain(); this.master.gain.value = this.on ? 0.75 : 0;
      this.master.connect(hp); hp.connect(lim); lim.connect(c.destination);
      const len = c.sampleRate * 2; this.noise = c.createBuffer(1, len, c.sampleRate);
      const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // szél
      const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
      this.windF = c.createBiquadFilter(); this.windF.type = 'lowpass'; this.windF.frequency.value = 400;
      this.windG = c.createGain(); this.windG.gain.value = 0.02;
      src.connect(this.windF); this.windF.connect(this.windG); this.windG.connect(this.master); src.start();
      this.last = new WeakMap();
      document.addEventListener('visibilitychange', () => { if (!this.ctx) return; if (document.hidden) this.ctx.suspend(); else this.ctx.resume(); });
    } catch (e) { this.ctx = null; }
  }
  // paraméter lassú követése; csak érezhető változásnál ütemez (kevesebb munka a hangszálnak)
  set(param, v, tc, rel = 0.03) {
    const p = this.last.get(param);
    if (p !== undefined && Math.abs(p - v) <= Math.abs(v) * rel + 1e-4) return;
    this.last.set(param, v); param.setTargetAtTime(v, this.ctx.currentTime, tc);
  }
  setOn(v) { this.on = v; if (this.master) this.master.gain.value = v ? 0.75 : 0; }
  t() { return this.ctx.currentTime; }
  burst({ f = 1000, q = 1, type = 'bandpass', dur = 0.08, vol = 0.3, at = 0 }) {
    if (!this.ctx) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const fl = this.ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = this.ctx.createGain(); const t = this.t() + at;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone({ f = 440, f2 = null, dur = 0.2, vol = 0.2, type = 'sine', at = 0 }) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(); o.type = type; const g = this.ctx.createGain(); const t = this.t() + at;
    o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  hoof(surface, speed, vol = 1) {
    if (!this.ctx) return;
    const v = Math.min(1, 0.25 + speed / 10) * vol;
    if (surface === 'hard') { this.burst({ f: 1500 + Math.random() * 500, q: 2.5, dur: 0.05, vol: 0.32 * v }); this.burst({ f: 700, q: 1.5, dur: 0.07, vol: 0.2 * v }); }
    else if (surface === 'sand') { this.burst({ f: 900, q: 0.8, type: 'lowpass', dur: 0.09, vol: 0.28 * v }); }
    else if (surface === 'water') { this.burst({ f: 1800, q: 0.6, dur: 0.18, vol: 0.25 * v }); this.burst({ f: 500, q: 1, dur: 0.12, vol: 0.2 * v }); }
    else { this.burst({ f: 380, q: 1.2, dur: 0.07, vol: 0.32 * v }); this.burst({ f: 1100, q: 1.5, dur: 0.03, vol: 0.06 * v }); }
    this.tone({ f: 95 + Math.random() * 20, f2: 55, dur: 0.07, vol: 0.18 * v });
  }
  wind(speed) { if (this.windG) { this.set(this.windG.gain, 0.015 + Math.min(Math.max(speed, 0) / 13, 1) * 0.1, 0.3, 0.06); this.set(this.windF.frequency, 300 + Math.max(speed, 0) * 70, 0.3, 0.06); } }
  snort() { this.burst({ f: 700, q: 0.8, dur: 0.18, vol: 0.25 }); this.burst({ f: 500, q: 0.8, dur: 0.22, vol: 0.22, at: 0.2 }); }
  nicker() {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; const lf = this.ctx.createOscillator(); lf.frequency.value = 14;
    const lg = this.ctx.createGain(); lg.gain.value = 0.5; const g = this.ctx.createGain(); g.gain.value = 0;
    const fl = this.ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 600;
    const t = this.t(); o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(110, t + 0.7);
    const am = this.ctx.createGain(); am.gain.value = 0.5; lf.connect(lg); lg.connect(am.gain);
    o.connect(fl); fl.connect(am); am.connect(g); g.connect(this.master);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22, t + 0.08); g.gain.linearRampToValueAtTime(0.15, t + 0.5); g.gain.linearRampToValueAtTime(0, t + 0.8);
    o.start(t); lf.start(t); o.stop(t + 0.85); lf.stop(t + 0.85);
  }
  neigh(vol = 1) {
    if (!this.ctx || vol < 0.03) return;
    const t = this.t(); const o = this.ctx.createOscillator(); o.type = 'sawtooth';
    const vib = this.ctx.createOscillator(); vib.frequency.value = 9; const vg = this.ctx.createGain(); vg.gain.value = 40; vib.connect(vg); vg.connect(o.frequency);
    o.frequency.setValueAtTime(500, t); o.frequency.linearRampToValueAtTime(950, t + 0.25); o.frequency.linearRampToValueAtTime(620, t + 0.9); o.frequency.linearRampToValueAtTime(300, t + 1.3);
    const f1 = this.ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 1100; f1.Q.value = 2;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.1); g.gain.setValueAtTime(0.14 * vol, t + 0.9); g.gain.linearRampToValueAtTime(0, t + 1.35);
    o.connect(f1); f1.connect(g); g.connect(this.master); o.start(t); vib.start(t); o.stop(t + 1.4); vib.stop(t + 1.4);
  }
  bleat(vol = 1) {
    if (!this.ctx || vol < 0.03) return;
    const t = this.t(), o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(330, t); o.frequency.linearRampToValueAtTime(300, t + 0.6);
    const lf = this.ctx.createOscillator(); lf.frequency.value = 22; const lg = this.ctx.createGain(); lg.gain.value = 0.45; const am = this.ctx.createGain(); am.gain.value = 0.55; lf.connect(lg); lg.connect(am.gain);
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 1.5; const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12 * vol, t + 0.05); g.gain.linearRampToValueAtTime(0, t + 0.65);
    o.connect(f); f.connect(am); am.connect(g); g.connect(this.master); o.start(t); lf.start(t); o.stop(t + 0.7); lf.stop(t + 0.7);
  }
  quack(vol = 1) {
    if (!this.ctx || vol < 0.03) return;
    for (let i = 0; i < 2; i++) { const t = this.t() + i * 0.18, o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(260, t + 0.12);
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 3; const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.1 * vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      o.connect(f); f.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.16); }
  }
  coin() { this.tone({ f: 988, dur: 0.12, vol: 0.18, type: 'triangle' }); this.tone({ f: 1319, dur: 0.3, vol: 0.18, type: 'triangle', at: 0.09 }); }
  success() { [523, 659, 784, 1047].forEach((f, i) => this.tone({ f, dur: 0.25, vol: 0.15, type: 'triangle', at: i * 0.1 })); }
  fail() { this.tone({ f: 300, f2: 180, dur: 0.35, vol: 0.15, type: 'square' }); }
  thud() { this.tone({ f: 130, f2: 70, dur: 0.18, vol: 0.24 }); this.burst({ f: 300, q: 0.7, dur: 0.15, vol: 0.25 }); }
  pole() { this.tone({ f: 420, f2: 300, dur: 0.12, vol: 0.2, type: 'triangle' }); this.tone({ f: 380, f2: 260, dur: 0.15, vol: 0.18, type: 'triangle', at: 0.18 }); }
  // elütött tárgy: fém (lámpa), fa (pad), gumi, puha (bála, ernyő)
  knock(kind, v = 8) {
    if (!this.ctx) return; const k = Math.min(1, v / 16);
    if (kind === 'clang') { this.tone({ f: 620, f2: 540, dur: 0.35, vol: 0.09 + k * 0.06, type: 'triangle' }); this.tone({ f: 1480, f2: 1400, dur: 0.22, vol: 0.05, type: 'sine', at: 0.01 }); this.burst({ f: 2400, q: 1.5, dur: 0.06, vol: 0.12 }); this.burst({ f: 260, q: 0.7, type: 'lowpass', dur: 0.16, vol: 0.2 + k * 0.1 }); }
    else if (kind === 'wood') { this.burst({ f: 900, q: 1.6, dur: 0.07, vol: 0.22 }); this.burst({ f: 600, q: 1.4, dur: 0.08, vol: 0.16, at: 0.09 }); this.tone({ f: 180, f2: 110, dur: 0.12, vol: 0.14 }); }
    else if (kind === 'rubber') { this.tone({ f: 150, f2: 90, dur: 0.2, vol: 0.22 }); this.burst({ f: 400, q: 0.7, type: 'lowpass', dur: 0.18, vol: 0.22 }); }
    else { this.burst({ f: 700, q: 0.6, dur: 0.22, vol: 0.18 }); this.tone({ f: 110, f2: 70, dur: 0.15, vol: 0.12 }); }
  }
  // markoló: hidraulika-zúgás, kaparás, kiöntött föld
  hydraulic() { if (!this.ctx) return; this.tone({ f: 210, f2: 260, dur: 0.9, vol: 0.05, type: 'triangle' }); this.burst({ f: 900, q: 2.5, dur: 0.5, vol: 0.05 }); }
  scrape() { if (!this.ctx) return; this.burst({ f: 500, q: 0.8, dur: 0.45, vol: 0.2 }); this.burst({ f: 1500, q: 1.2, dur: 0.25, vol: 0.06, at: 0.05 }); this.tone({ f: 90, f2: 70, dur: 0.3, vol: 0.1 }); }
  dump() { if (!this.ctx) return; this.burst({ f: 350, q: 0.6, type: 'lowpass', dur: 0.6, vol: 0.28 }); this.burst({ f: 1100, q: 0.9, dur: 0.4, vol: 0.06, at: 0.08 }); }
  brush() { this.burst({ f: 3500, q: 0.7, dur: 0.12, vol: 0.06 }); }
  munch() { for (let i = 0; i < 3; i++) this.burst({ f: 2000, q: 1, dur: 0.05, vol: 0.12, at: i * 0.16 }); }
  splash() { this.burst({ f: 1200, q: 0.5, dur: 0.35, vol: 0.2 }); }
  // motor: fűrészfog + négyszög alhang, aluláteresztő szűrővel; a fordulat a sebességgel nő
  engine(level, speed = 0, thr = 0, kind = 'police') {
    if (!this.ctx) return;
    if (level <= 0) {
      // nem vezetünk: az oszcillátorok leállnak
      if (this.engO) { const o = this.engO, o2 = this.engO2, l = this.engL, g = this.engG; g.gain.setTargetAtTime(0, this.t(), 0.06); setTimeout(() => { try { o.stop(); o2.stop(); l.stop(); g.disconnect(); } catch (e) { } }, 500); this.engO = null; }
      return;
    }
    if (!this.engO) {
      // sima, sávkorlátos motorhang: néhány felharmonikus szétszórt fázissal (nincs kattogó fűrészfog-él),
      // és lágy "pöfögés" (szinuszos amplitúdó-moduláció a hengerek ütemére)
      const c = this.ctx;
      if (!this.engWave) {
        const amp = [0, 0.55, 1, 0.8, 0.6, 0.42, 0.28, 0.18, 0.1, 0.06], N = amp.length, re = new Float32Array(N), im = new Float32Array(N);
        for (let k = 1; k < N; k++) { const ph = Math.PI * k * k / (N - 1); re[k] = amp[k] * Math.cos(ph); im[k] = amp[k] * Math.sin(ph); }
        this.engWave = c.createPeriodicWave(re, im, { disableNormalization: false });
      }
      const o = c.createOscillator(); o.setPeriodicWave(this.engWave); o.frequency.value = 60;
      const o2 = c.createOscillator(); o2.setPeriodicWave(this.engWave); o2.frequency.value = 60.6;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; f.Q.value = 0.5;
      const g2 = c.createGain(); g2.gain.value = 0.45;
      const am = c.createGain(); am.gain.value = 0.8; const lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 14; const lg = c.createGain(); lg.gain.value = 0.18; lfo.connect(lg); lg.connect(am.gain);
      const g = c.createGain(); g.gain.value = 0;
      o.connect(f); o2.connect(g2); g2.connect(f); f.connect(am); am.connect(g); g.connect(this.master); o.start(); o2.start(); lfo.start();
      this.engO = o; this.engO2 = o2; this.engF = f; this.engG = g; this.engL = lfo;
    }
    // alapfrekvencia 45 Hz fölött: a kis hangszóró sem torzít
    const P = { digger: [45, 5.5, 0.06, 0.045, 190], monster: [46, 2.6, 0.06, 0.04, 210], fire: [48, 3.0, 0.05, 0.03, 230], ambulance: [54, 3.6, 0.042, 0.028, 250], police: [58, 4.2, 0.042, 0.028, 260] }[kind] || [58, 4.2, 0.042, 0.028, 260];
    const rpm = P[0] + Math.min(speed, 35) * P[1] + thr * 10;
    this.set(this.engO.frequency, rpm, 0.12); this.set(this.engO2.frequency, rpm * 1.012, 0.12); this.set(this.engL.frequency, rpm * 0.25, 0.12);
    this.set(this.engF.frequency, P[4] + Math.min(speed, 35) * 22 + thr * 110, 0.18);
    this.set(this.engG.gain, level * (P[2] + thr * P[3]), 0.12);
  }
  engineStart(kind) { this.burst({ f: kind === 'monster' ? 180 : 260, q: 0.7, type: 'lowpass', dur: 0.6, vol: 0.34 }); this.tone({ f: kind === 'monster' ? 28 : 40, f2: kind === 'monster' ? 55 : 70, dur: 0.55, vol: 0.14, type: 'sawtooth' }); }
  horn(kind = 'police') {
    if (!this.ctx) return;
    const t = this.t(), f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'monster' || kind === 'fire' ? 1100 : 1600;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.15, t + 0.02); g.gain.setValueAtTime(0.15, t + 0.5); g.gain.linearRampToValueAtTime(0, t + 0.6);
    f.connect(g); g.connect(this.master);
    const fr = kind === 'monster' ? [165, 208, 247] : kind === 'fire' ? [196, 247] : [392, 494];
    for (const q of fr) { const o = this.ctx.createOscillator(); o.type = kind === 'monster' || kind === 'fire' ? 'sawtooth' : 'square'; o.frequency.value = q; o.connect(f); o.start(t); o.stop(t + 0.62); }
  }
  // sziréna: járművenként egy hang, a hangerőt a távolság adja
  siren(kind) {
    if (!this.ctx) return null;
    const c = this.ctx, o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), f = c.createBiquadFilter(), g = c.createGain();
    const P = { police: ['sawtooth', 'triangle', 900, 340, 0.32], fire: ['square', 'square', 514, 74, 0.62], amb: ['square', 'square', 770, 110, 1.15] }[kind];
    o.type = P[0]; lfo.type = P[1]; o.frequency.value = P[2]; lg.gain.value = P[3]; lfo.frequency.value = P[4];
    f.type = 'lowpass'; f.frequency.value = 1800; g.gain.value = 0;
    lfo.connect(lg); lg.connect(o.frequency); o.connect(f); f.connect(g); g.connect(this.master); o.start(); lfo.start();
    return {
      set: (v) => this.set(g.gain, v, 0.1, 0.08),
      stop: () => { g.gain.setTargetAtTime(0, c.currentTime, 0.05); setTimeout(() => { try { o.stop(); lfo.stop(); g.disconnect(); } catch (e) { } }, 450); },
    };
  }
  land(v) { const k = Math.min(1, v / 12); this.tone({ f: 120, f2: 60, dur: 0.3, vol: 0.2 + k * 0.18 }); this.burst({ f: 260, q: 0.6, type: 'lowpass', dur: 0.3, vol: 0.2 + k * 0.3 }); if (k > 0.5) this.burst({ f: 1800, q: 2, dur: 0.12, vol: 0.12, at: 0.03 }); }
  whoosh() { if (!this.ctx) return; const s = this.ctx.createBufferSource(); s.buffer = this.noise; const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; const g = this.ctx.createGain(); const t = this.t();
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.5); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.12); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + 0.65); }
  yelp(kid) { if (!this.ctx) return; const m = kid ? 1.5 : 1;
    for (const [f0, f1, at, d] of [[300, 460, 0, 0.11], [470, 300, 0.13, 0.17]]) {
      const t = this.t() + at, o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * m, t); o.frequency.exponentialRampToValueAtTime(f1 * m, t + d);
      const fl = this.ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 1000 * m; fl.Q.value = 2.5; const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.1, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(fl); fl.connect(g); g.connect(this.master); o.start(t); o.stop(t + d + 0.03);
    } }
  step(surface, vol = 1) { if (surface === 'water') this.burst({ f: 1400, q: 0.6, dur: 0.12, vol: 0.15 * vol }); else this.burst({ f: surface === 'grass' ? 500 : 900, q: 1.2, type: surface === 'grass' ? 'lowpass' : 'bandpass', dur: 0.05, vol: 0.16 * vol }); }
  beep(hi) { this.tone({ f: hi ? 1175 : 880, dur: 0.16, vol: 0.16, type: 'triangle' }); }
  door() { this.burst({ f: 220, q: 0.8, type: 'lowpass', dur: 0.16, vol: 0.45 }); this.tone({ f: 95, f2: 50, dur: 0.12, vol: 0.25 }); }
  ramp() { this.tone({ f: 130, f2: 60, dur: 0.28, vol: 0.28 }); this.burst({ f: 420, q: 0.8, dur: 0.2, vol: 0.28, at: 0.04 }); }
  bird() { const b = 2400 + Math.random() * 1500; for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) this.tone({ f: b, f2: b * 1.35, dur: 0.07, vol: 0.035, at: i * 0.12 }); }
}
