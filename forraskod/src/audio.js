// Szintetizált hangok: motor, sziréna, duda, landolás, lépések, szél, víz, madarak, járókelők.

// motorprofilok: alapjárat/max fordulat, hengerszám, váltó (fordulat per m/s fokozatonként), fel-/visszaváltás,
// égési hang erőssége (fir), lüktetés mélysége, szűrő alsó határa, zaj (dízel: kattogás), hangerő alapjáraton/teljes gázon.
// Mély hang: az alaphang a főtengely-fordulat × hengerszám/4 (fél égési frekvencia), sok felharmonikussal,
// így a kis telefonhangszórón is hallatszik, de nem lesz magas. A váltó korán vált, a fordulat lassan nő.
const ENGINES = {
  monster: { idle: 650, max: 3800, cyl: 8, gears: [300, 190, 135, 100], up: 2900, down: 1300, fir: 0.45, am: 0.32, lp0: 520, nz: 0.8, v0: 0.075, v1: 0.045, pops: true },
  police: { idle: 750, max: 4500, cyl: 6, gears: [330, 215, 155, 118, 95], up: 3100, down: 1400, fir: 0.5, am: 0.2, lp0: 600, nz: 0.55, v0: 0.06, v1: 0.04 },
  ambulance: { idle: 650, max: 4000, cyl: 8, gears: [300, 190, 135, 105], up: 2900, down: 1300, fir: 0.45, am: 0.25, lp0: 560, nz: 0.55, v0: 0.065, v1: 0.04 },
  fire: { idle: 550, max: 2300, cyl: 6, gears: [240, 150, 105, 80, 68], up: 1900, down: 950, fir: 0.5, am: 0.38, diesel: true, clat: 1100, lp0: 480, nz: 1.1, v0: 0.075, v1: 0.045 },
  digger: { idle: 750, max: 1800, work: 1500, cyl: 6, fir: 0.5, am: 0.38, diesel: true, clat: 1000, lp0: 470, nz: 1.0, v0: 0.07, v1: 0.04, track: true },
};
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
      this.windF = c.createBiquadFilter(); this.windF.type = 'lowpass'; this.windF.frequency.value = 320;
      this.windG = c.createGain(); this.windG.gain.value = 0;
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
  // halk háttérszél csak gyalog, a szabadban (a járművekben nincs szélzúgás)
  wind(v) { if (this.windG) this.set(this.windG.gain, 0.012 * Math.max(0, v), 0.4, 0.06); }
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
  // úszás: karcsapás csobbanása, beugrás a vízbe
  swimStroke(vol = 1) { if (!this.ctx) return; const R = Math.random; this.burst({ f: 900 + R() * 500, q: 0.6, dur: 0.22, vol: 0.09 * vol }); this.burst({ f: 2600 + R() * 800, q: 0.9, dur: 0.12, vol: 0.04 * vol, at: 0.05 }); }
  splashIn() { if (!this.ctx) return; this.burst({ f: 700, q: 0.5, dur: 0.45, vol: 0.22 }); this.burst({ f: 2200, q: 0.7, dur: 0.3, vol: 0.1, at: 0.05 }); this.tone({ f: 180, f2: 90, dur: 0.25, vol: 0.08 }); }
  // krokodil: hosszú, mély sziszegés
  crocHiss(vol = 1) { if (!this.ctx) return; this.burst({ f: 3200, q: 0.5, type: 'bandpass', dur: 0.9, vol: 0.12 * vol }); this.tone({ f: 70, f2: 55, dur: 0.8, vol: 0.06 * vol, type: 'sawtooth' }); }
  // búvár: kilélegzett buborékok, a bálna éneke a víz alatt
  bubbles(vol = 1) { if (!this.ctx) return; for (let i = 0; i < 7; i++) { const f = 300 + Math.random() * 500; this.tone({ f, f2: f * 1.8, dur: 0.07, vol: 0.05 * vol, at: i * 0.07 + Math.random() * 0.04 }); } this.burst({ f: 500, q: 0.6, type: 'lowpass', dur: 0.5, vol: 0.07 * vol }); }
  whaleSong(vol = 1) {
    if (!this.ctx) return; const v = vol, R = Math.random, b = 140 + R() * 60;
    this.tone({ f: b, f2: b * (1.5 + R() * 0.4), dur: 1.6, vol: 0.13 * v, type: 'triangle' });
    this.tone({ f: b * 1.6, f2: b * 0.9, dur: 1.8, vol: 0.09 * v, type: 'sine', at: 1.4 });
    this.tone({ f: b * 0.7, f2: b * 0.5, dur: 2.0, vol: 0.1 * v, type: 'triangle', at: 3.0 });
  }
  // korcsolya: siklás sercegése, lökés, fékezés
  skateGlide(vol = 1) { if (!this.ctx || vol < 0.03) return; this.burst({ f: 5200 + Math.random() * 1500, q: 1.4, type: 'bandpass', dur: 0.32, vol: 0.035 * vol }); }
  skatePush(vol = 1) { if (!this.ctx) return; this.burst({ f: 3800, q: 1.1, type: 'bandpass', dur: 0.4, vol: 0.07 * vol }); this.burst({ f: 7000, q: 2, type: 'bandpass', dur: 0.25, vol: 0.03 * vol, at: 0.05 }); }
  skateStop(vol = 1) { if (!this.ctx) return; for (let i = 0; i < 5; i++) this.burst({ f: 2500 + Math.random() * 2500, q: 0.8, dur: 0.12, vol: 0.06 * vol, at: i * 0.06 }); }
  // csengettyűs szán-hang és vidám dallam (ajándék)
  jingle() {
    for (let i = 0; i < 10; i++) { const at = i * 0.045 + Math.random() * 0.02; this.tone({ f: 2600 + Math.random() * 1400, dur: 0.12, vol: 0.045, type: 'triangle', at }); this.burst({ f: 6500, q: 3, type: 'bandpass', dur: 0.05, vol: 0.05, at }); }
    [784, 988, 1175, 1568].forEach((f, i) => this.tone({ f, dur: 0.22, vol: 0.13, type: 'triangle', at: 0.12 + i * 0.09 }));
  }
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
  // ---------- motor ----------
  // Fordulatszám-modell automata váltóval: a fordulat a sebességgel nő, váltáskor visszaesik.
  // Hang: égési frekvencia (fordulat/60 × hengerszám/2) felharmonikusokkal, V8-nál fél frekvenciás „döcögés”,
  // a hengerek ütemére lüktető égési/szívási zaj (dízelnél kattogás), a terheléstől függő fényesség és hangerő.
  engine(level, speed = 0, load = 0, kind = 'police', air = false) {
    if (!this.ctx) return;
    if (level <= 0) { this.engineStop(); return; }
    const E = ENGINES[kind] || ENGINES.police;
    if (!this.eng || this.eng.kind !== kind) { this.engineStop(); this.eng = this.engineVoice(kind, E); }
    const V = this.eng, now = performance.now(), dt = Math.min(0.1, (now - (V.t || now)) / 1000); V.t = now;
    const vs = Math.abs(speed);
    let tgt;
    if (!E.gears) tgt = E.idle + (E.work - E.idle) * Math.min(1, Math.max(load, vs / 2));
    else {
      const G = E.gears; let g = V.gear;
      if (vs * G[g] > E.up && g < G.length - 1) { g++; V.shift = 0.25; }
      else if (g > 0 && vs * G[g] < E.down) g--;
      V.gear = g;
      // álló helyzetben / csúszó kuplunggal a gáz felpörgeti; a levegőben szabadon pörög
      const free = E.idle + load * (air ? 0.6 : g === 0 ? 0.22 : 0.08) * (E.max - E.idle);
      tgt = Math.max(E.idle, vs * G[g], free);
    }
    if (V.flare > 0) { tgt = Math.max(tgt, E.idle * (1 + 0.7 * V.flare)); V.flare = Math.max(0, V.flare - dt * 1.4); }
    tgt = Math.min(tgt, E.max);
    V.rpm += (tgt - V.rpm) * (1 - Math.exp(-dt * (tgt > V.rpm ? 3.2 : 3.5)));
    if (V.shift > 0) V.shift -= dt;
    const ld = V.shift > 0 ? 0.05 : load;
    V.load += (ld - V.load) * (1 - Math.exp(-dt * 9));
    // gázelvételkor a monster kipufogója pukkan
    if (E.pops && V.lastLoad > 0.55 && load < 0.1 && V.rpm > E.max * 0.5 && now - (V.popT || 0) > 1500) {
      V.popT = now; const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) { const at = 0.06 + i * (0.07 + Math.random() * 0.06); this.burst({ f: 160 + Math.random() * 260, q: 0.9, dur: 0.06, vol: 0.2, at }); this.tone({ f: 70, f2: 45, dur: 0.07, vol: 0.12, at }); }
    }
    V.lastLoad = load;
    // markoló: a lánctalp csörög a sebesség ütemére
    if (E.track && vs > 0.25) { V.ph = (V.ph || 0) + dt * vs * 2.4; if (V.ph > 1) { V.ph -= 1; this.burst({ f: 1900 + Math.random() * 700, q: 3, dur: 0.035, vol: 0.035 }); this.burst({ f: 420, q: 1.2, dur: 0.05, vol: 0.04 }); } }
    const b = V.rpm / 60 * E.cyl / 4, L = V.load, r = V.rpm / E.max;
    this.set(V.o.frequency, b, 0.05, 0.01); this.set(V.sub.frequency, b * 2, 0.05, 0.01); this.set(V.pulse.frequency, b, 0.05, 0.01);
    this.set(V.lp.frequency, Math.min(1600, E.lp0 + b * (3 + 4 * L)), 0.06, 0.03);
    if (!E.diesel) this.set(V.bp.frequency, Math.min(1600, Math.max(250, b * 9)), 0.06, 0.03);
    this.set(V.nG.gain, E.nz * (0.3 + 0.7 * L), 0.06, 0.04);
    this.set(V.g.gain, level * (E.v0 + E.v1 * L) * (0.8 + 0.3 * r), 0.06, 0.03);
  }
  engineVoice(kind, E) {
    const c = this.ctx;
    if (!this.engWave2) {
      // mély alaphang sok, lassan halkuló felharmonikussal (kipufogó-rezonancia a 4–9. körül)
      const N = 30, re = new Float32Array(N), im = new Float32Array(N);
      for (let k = 1; k < N; k++) { const a = (k === 1 ? 0.8 : 1 / Math.pow(k, 0.62)) * (k >= 4 && k <= 9 ? 1.35 : 1), ph = Math.PI * k * k / (N - 1); re[k] = a * Math.cos(ph); im[k] = a * Math.sin(ph); }
      this.engWave2 = c.createPeriodicWave(re, im, { disableNormalization: false }); this.engWave = this.engWave2;
    }
    const osc = (type, fr) => { const o = c.createOscillator(); if (type === 'wave') o.setPeriodicWave(this.engWave); else o.type = type; o.frequency.value = fr; return o; };
    const gain = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
    const f0 = E.idle / 60 * E.cyl / 4;
    // o: mély alaphang, sub: az égési frekvencia (kétszerese), a kettő keveréke adja a motor „hangját”
    const o = osc('wave', f0), sub = osc('wave', f0 * 2), subG = gain(E.fir);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; lp.Q.value = 0.7;
    // a hengerek ütemére lüktető hangerő (tónus és zaj)
    const pulse = osc('sine', f0), amT = gain(1 - E.am), pdT = gain(E.am), amN = gain(0), pdN = gain(E.diesel ? 0.95 : 0.6);
    pulse.connect(pdT); pdT.connect(amT.gain); pulse.connect(pdN); pdN.connect(amN.gain);
    // apró fordulat-ingadozás, hogy ne legyen gépies
    const jit = osc('sine', 5.3), jg = gain(9); jit.connect(jg); jg.connect(o.detune); jg.connect(sub.detune);
    const ns = c.createBufferSource(); ns.buffer = this.noise; ns.loop = true; ns.playbackRate.value = 0.9;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = E.diesel ? E.clat : 400; bp.Q.value = E.diesel ? 1.3 : 0.8;
    const nG = gain(0), g = gain(0);
    o.connect(lp); sub.connect(subG); subG.connect(lp); lp.connect(amT); amT.connect(g);
    ns.connect(bp); bp.connect(amN); amN.connect(nG); nG.connect(g);
    g.connect(this.master);
    const t = c.currentTime + 0.01; for (const x of [o, sub, pulse, jit, ns]) x.start(t);
    return { kind, o, sub, pulse, jit, ns, lp, bp, nG, g, rpm: E.idle, gear: 0, load: 0, shift: 0, flare: this.pendingFlare ? 1 : 0, lastLoad: 0 };
  }
  engineStop() {
    const V = this.eng; if (!V) return; this.eng = null;
    V.g.gain.setTargetAtTime(0, this.t(), 0.06);
    setTimeout(() => { try { for (const x of [V.o, V.sub, V.pulse, V.jit, V.ns]) x.stop(); V.g.disconnect(); } catch (e) { } }, 500);
  }
  // indítás: az önindító néhányat forgat, aztán a motor felbőg és visszaáll alapjáratra
  engineStart(kind) {
    if (!this.ctx) return;
    const big = kind === 'monster' || kind === 'fire' || kind === 'digger';
    for (let i = 0; i < 3; i++) { this.burst({ f: big ? 170 : 240, q: 0.8, type: 'lowpass', dur: 0.1, vol: 0.22, at: i * 0.13 }); this.tone({ f: big ? 48 : 62, f2: big ? 40 : 52, dur: 0.1, vol: 0.12, type: 'triangle', at: i * 0.13 }); }
    if (this.eng) this.eng.flare = 1; else { this.pendingFlare = true; setTimeout(() => { this.pendingFlare = false; }, 800); }
  }
  // ---------- vonat ----------
  // villamos motorvonat: vontatómotor-zúgás és inverter-sípolás (a sebességgel emelkedik), gördülési zaj, sínillesztés „ta-tamm”
  train(on, speed = 0, load = 0) {
    if (!this.ctx) return;
    if (!on) { const V = this.trn; if (V) { this.trn = null; V.g.gain.setTargetAtTime(0, this.t(), 0.08); setTimeout(() => { try { for (const x of V.src) x.stop(); V.g.disconnect(); } catch (e) { } }, 600); } return; }
    const c = this.ctx;
    if (!this.trn) {
      const osc = (type, fr) => { const o = c.createOscillator(); o.type = type; o.frequency.value = fr; return o; }, gain = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
      const hum = osc('sawtooth', 40), hl = c.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.value = 220; hl.Q.value = 0.8;
      const hg = gain(0), wh = osc('sine', 300), wh2 = osc('triangle', 600), wg = gain(0), w2g = gain(0);
      const ns = c.createBufferSource(); ns.buffer = this.noise; ns.loop = true; ns.playbackRate.value = 0.6;
      const nl = c.createBiquadFilter(); nl.type = 'lowpass'; nl.frequency.value = 300; const ng = gain(0), g = gain(0);
      hum.connect(hl); hl.connect(hg); hg.connect(g); wh.connect(wg); wg.connect(g); wh2.connect(w2g); w2g.connect(g); ns.connect(nl); nl.connect(ng); ng.connect(g); g.connect(this.master);
      const t = c.currentTime + 0.01; for (const x of [hum, wh, wh2, ns]) x.start(t);
      g.gain.setTargetAtTime(1, t, 0.2);
      this.trn = { hum, hl, hg, wh, wh2, wg, w2g, nl, ng, g, src: [hum, wh, wh2, ns], d: 0, t: performance.now() };
    }
    const V = this.trn, now = performance.now(), dt = Math.min(0.1, (now - V.t) / 1000); V.t = now;
    const v = Math.abs(speed), L = Math.min(1, load);
    this.set(V.hum.frequency, 38 + v * 3.4, 0.08); this.set(V.hl.frequency, 160 + v * 14 + L * 120, 0.1);
    this.set(V.hg.gain, 0.03 + 0.05 * Math.min(1, v / 10) + 0.04 * L, 0.1);
    this.set(V.wh.frequency, 260 + v * 30, 0.08); this.set(V.wh2.frequency, 520 + v * 60, 0.08);
    this.set(V.wg.gain, 0.006 + 0.016 * L * Math.min(1, v / 4 + 0.3), 0.1); this.set(V.w2g.gain, 0.004 * L, 0.1);
    this.set(V.nl.frequency, 180 + v * 22, 0.1); this.set(V.ng.gain, 0.06 * Math.min(1, v / 14), 0.1);
    // sínillesztés 25 méterenként: minden forgóváz két tengelye kattan
    V.d += v * dt;
    if (V.d > 25 && v > 0.8) {
      V.d -= 25; const vol = 0.05 + Math.min(0.09, v * 0.004);
      for (const off of [0, 2.5, 11.2, 13.7]) { const at = off / v; if (at > 1.2) continue; this.burst({ f: 1700 + Math.random() * 500, q: 1.3, dur: 0.035, vol: vol * 0.8, at }); this.tone({ f: 130, f2: 85, dur: 0.06, vol, at }); }
    }
  }
  // kétszólamú kürt
  trainHorn(dur = 1.1) {
    if (!this.ctx) return;
    const t = this.t(), f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1300;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.11, t + 0.06); g.gain.setValueAtTime(0.11, t + dur - 0.12); g.gain.linearRampToValueAtTime(0, t + dur);
    f.connect(g); g.connect(this.master);
    for (const q of [311, 370]) { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = q; o.connect(f); o.start(t); o.stop(t + dur + 0.05); }
  }
  // fénysorompó csengője
  xingBell(vol = 1) { if (!this.ctx || vol < 0.01) return; this.tone({ f: 1480, dur: 0.22, vol: 0.06 * vol, type: 'triangle' }); this.tone({ f: 2960, dur: 0.12, vol: 0.015 * vol }); }
  // megállói „ding-dong”
  chime() { if (!this.ctx) return; this.tone({ f: 784, dur: 0.9, vol: 0.09 }); this.tone({ f: 622, dur: 1.1, vol: 0.09, at: 0.45 }); }
  // beszálláskor: a kompresszor és a vezérlés felébred
  trainStart() { if (!this.ctx) return; this.burst({ f: 2500, q: 0.6, type: 'highpass', dur: 0.5, vol: 0.06 }); this.tone({ f: 120, f2: 240, dur: 0.6, vol: 0.05, type: 'triangle', at: 0.1 }); this.tone({ f: 880, dur: 0.12, vol: 0.04, at: 0.6 }); }
  // ---------- helikopter ----------
  // rotorcsapkodás (zaj, a lapátok ütemére lüktetve), turbina-sípolás és mély dübörgés; rpm: 0..1, vol: távolság szerinti hangerő
  heli(on, rpm = 0, load = 0, vol = 1) {
    if (!this.ctx) return;
    if (!on || rpm < 0.01 || vol < 0.01) { const V = this.hel; if (V) { this.hel = null; V.g.gain.setTargetAtTime(0, this.t(), 0.1); setTimeout(() => { try { for (const x of V.src) x.stop(); V.g.disconnect(); } catch (e) { } }, 700); } return; }
    const c = this.ctx;
    if (!this.hel) {
      const gain = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
      const ns = c.createBufferSource(); ns.buffer = this.noise; ns.loop = true; ns.playbackRate.value = 0.7;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 200; bp.Q.value = 0.9;
      const chop = gain(0.02), lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 4;
      const sh = c.createWaveShaper(), curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; curve[i] = Math.pow(Math.max(0, x), 5); } sh.curve = curve;
      const depth = gain(0); lfo.connect(sh); sh.connect(depth); depth.connect(chop.gain);
      const tur = c.createOscillator(); tur.type = 'sine'; tur.frequency.value = 900; const tg = gain(0);
      const low = c.createOscillator(); low.type = 'sawtooth'; low.frequency.value = 40; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160; const lg = gain(0);
      const g = gain(0);
      ns.connect(bp); bp.connect(chop); chop.connect(g); tur.connect(tg); tg.connect(g); low.connect(lp); lp.connect(lg); lg.connect(g); g.connect(this.master);
      const t = c.currentTime + 0.01; for (const x of [ns, lfo, tur, low]) x.start(t);
      this.hel = { bp, chop, lfo, depth, tur, tg, low, lp, lg, g, src: [ns, lfo, tur, low] };
    }
    const V = this.hel, L = Math.min(1, Math.max(0, load));
    this.set(V.lfo.frequency, 1.5 + rpm * 10.5, 0.15);
    this.set(V.depth.gain, 0.4 * rpm + 0.2 * L * rpm, 0.1);
    this.set(V.bp.frequency, 150 + rpm * 120 + L * 90, 0.15);
    this.set(V.tur.frequency, 700 + rpm * 1100, 0.2); this.set(V.tg.gain, 0.012 * rpm, 0.2);
    this.set(V.low.frequency, 28 + rpm * 22, 0.2); this.set(V.lg.gain, 0.05 * rpm + 0.02 * L, 0.2);
    this.set(V.g.gain, vol, 0.1);
  }
  // dínók: barátságos hangok fajonként (vol: távolság szerinti hangerő)
  dinoCall(kind, vol = 1) {
    if (!this.ctx || vol < 0.03) return;
    const v = vol;
    if (kind === 'trex') { this.tone({ f: 70, f2: 48, dur: 1.6, vol: 0.2 * v, type: 'sawtooth' }); this.tone({ f: 140, f2: 96, dur: 1.4, vol: 0.06 * v, type: 'triangle' }); this.burst({ f: 260, q: 0.7, type: 'lowpass', dur: 1.5, vol: 0.16 * v }); }
    else if (kind === 'brachio') { this.tone({ f: 82, f2: 64, dur: 2.0, vol: 0.18 * v }); this.tone({ f: 164, f2: 128, dur: 1.8, vol: 0.05 * v, type: 'triangle' }); }
    else if (kind === 'para') { for (const [at, f] of [[0, 196], [0.75, 175]]) { this.tone({ f, f2: f * 0.97, dur: 0.7, vol: 0.09 * v, type: 'sawtooth', at }); this.tone({ f: f * 2, f2: f * 1.94, dur: 0.6, vol: 0.03 * v, type: 'triangle', at }); } }
    else if (kind === 'trike') { for (const at of [0, 0.3]) { this.tone({ f: 120, f2: 85, dur: 0.24, vol: 0.14 * v, type: 'sawtooth', at }); this.burst({ f: 400, q: 0.8, type: 'lowpass', dur: 0.25, vol: 0.08 * v, at }); } }
    else if (kind === 'snort') { this.burst({ f: 700, q: 0.6, type: 'lowpass', dur: 0.4, vol: 0.18 * v }); this.burst({ f: 500, q: 0.6, type: 'lowpass', dur: 0.3, vol: 0.12 * v, at: 0.45 }); }
    else if (kind === 'raptor') { for (let i = 0; i < 3; i++) this.tone({ f: 1100 + i * 180, f2: 1700 + i * 120, dur: 0.09, vol: 0.05 * v, type: 'triangle', at: i * 0.13 }); }
    else if (kind === 'ptero') { this.tone({ f: 1500, f2: 900, dur: 0.45, vol: 0.05 * v, type: 'triangle' }); }
  }
  dinoStep(vol = 1) { if (!this.ctx || vol < 0.03) return; this.tone({ f: 58, f2: 36, dur: 0.22, vol: 0.2 * vol }); this.burst({ f: 180, q: 0.7, type: 'lowpass', dur: 0.2, vol: 0.12 * vol }); }
  // bálna: fújás (hosszú „pffff”) és nagy csobbanás
  whaleBlow(vol = 1) { if (!this.ctx || vol < 0.02) return; this.burst({ f: 700, q: 0.4, type: 'lowpass', dur: 1.4, vol: 0.26 * vol }); this.burst({ f: 2600, q: 0.5, dur: 0.9, vol: 0.08 * vol, at: 0.05 }); }
  bigSplash(vol = 1) { if (!this.ctx || vol < 0.02) return; this.burst({ f: 380, q: 0.6, type: 'lowpass', dur: 1.4, vol: 0.42 * vol }); this.burst({ f: 1500, q: 0.4, dur: 1.0, vol: 0.18 * vol, at: 0.04 }); this.tone({ f: 90, f2: 45, dur: 0.5, vol: 0.18 * vol }); }
  // beszálláskor: az indítómotor felbúg
  heliStart() { if (!this.ctx) return; this.tone({ f: 260, f2: 820, dur: 2.4, vol: 0.025, type: 'triangle' }); this.burst({ f: 2200, q: 0.6, type: 'highpass', dur: 0.4, vol: 0.03 }); }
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
  // emberi lépés: talajonként más (fű: puha suhogás, föld/homok: ropogás, hó: csikorgás, aszfalt/járda: sarok-orr koppanás, padló: fa)
  step(surface, vol = 1) {
    if (!this.ctx) return;
    const v = vol * (0.85 + Math.random() * 0.3), R = Math.random;
    if (surface === 'water') { this.burst({ f: 1300 + R() * 400, q: 0.7, dur: 0.14, vol: 0.1 * v }); this.burst({ f: 450, q: 1, dur: 0.1, vol: 0.06 * v, at: 0.02 }); }
    else if (surface === 'grass') { this.burst({ f: 2400 + R() * 900, q: 0.6, dur: 0.08, vol: 0.03 * v }); this.burst({ f: 240, q: 0.7, type: 'lowpass', dur: 0.06, vol: 0.08 * v }); }
    else if (surface === 'snow') { for (let i = 0; i < 4; i++) this.burst({ f: 900 + R() * 700, q: 1.5, dur: 0.03, vol: 0.05 * v, at: i * 0.018 + R() * 0.01 }); this.burst({ f: 220, q: 0.7, type: 'lowpass', dur: 0.07, vol: 0.06 * v }); }
    else if (surface === 'dirt' || surface === 'sand') { for (let i = 0; i < 3; i++) this.burst({ f: 1700 + R() * 1600, q: 2, dur: 0.02, vol: 0.035 * v, at: i * 0.013 + R() * 0.01 }); this.burst({ f: 230, q: 0.7, type: 'lowpass', dur: 0.06, vol: 0.08 * v }); }
    else if (surface === 'wood') { this.burst({ f: 700 + R() * 150, q: 2.2, dur: 0.045, vol: 0.09 * v }); this.burst({ f: 180, q: 0.8, type: 'lowpass', dur: 0.06, vol: 0.08 * v }); }
    else { this.burst({ f: 1500 + R() * 400, q: 3, dur: 0.025, vol: 0.07 * v }); this.burst({ f: 300, q: 1, type: 'lowpass', dur: 0.05, vol: 0.07 * v }); this.burst({ f: 2300 + R() * 300, q: 3, dur: 0.02, vol: 0.03 * v, at: 0.05 }); }
  }
  beep(hi) { this.tone({ f: hi ? 1175 : 880, dur: 0.16, vol: 0.16, type: 'triangle' }); }
  door() { this.burst({ f: 220, q: 0.8, type: 'lowpass', dur: 0.16, vol: 0.45 }); this.tone({ f: 95, f2: 50, dur: 0.12, vol: 0.25 }); }
  ramp() { this.tone({ f: 130, f2: 60, dur: 0.28, vol: 0.28 }); this.burst({ f: 420, q: 0.8, dur: 0.2, vol: 0.28, at: 0.04 }); }
  bird() { const b = 2400 + Math.random() * 1500; for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) this.tone({ f: b, f2: b * 1.35, dur: 0.07, vol: 0.035, at: i * 0.12 }); }
}
