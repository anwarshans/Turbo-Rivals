// Procedural Web Audio API Motorsport Engine & Effects Synthesizer
export const CAR_SOUND_PROFILES = {
  f40:         { pitch: 1.18, harm: 1.500, sub: 0.50, filterMax: 2100, q: 3.1, gain: 1.05, revSpeed: 2.35, fallSpeed: 1.15, turbo: 0.16 }, // Twin-turbo flat-plane V8
  huracan:     { pitch: 1.36, harm: 1.250, sub: 0.50, filterMax: 2450, q: 3.4, gain: 1.08, revSpeed: 2.75, fallSpeed: 1.35, turbo: 0.04 }, // High-revving NA V10 scream
  aventador:   { pitch: 1.42, harm: 1.250, sub: 0.50, filterMax: 2550, q: 3.5, gain: 1.10, revSpeed: 2.65, fallSpeed: 1.30, turbo: 0.04 }, // NA V12 shriek
  porsche911:  { pitch: 1.10, harm: 1.335, sub: 0.50, filterMax: 1780, q: 2.8, gain: 1.00, revSpeed: 2.15, fallSpeed: 1.10, turbo: 0.11 }, // Boxer flat-6 rasp
  gtr35:       { pitch: 0.94, harm: 1.498, sub: 0.50, filterMax: 1480, q: 2.4, gain: 1.04, revSpeed: 1.95, fallSpeed: 1.00, turbo: 0.18 }, // Twin-turbo V6 growl
  bmw_m5:      { pitch: 0.84, harm: 1.252, sub: 0.48, filterMax: 1320, q: 2.2, gain: 1.06, revSpeed: 1.75, fallSpeed: 0.92, turbo: 0.12 }, // Deep twin-turbo V8 rumble
  chiron:      { pitch: 0.78, harm: 1.500, sub: 0.42, filterMax: 1620, q: 2.0, gain: 1.12, revSpeed: 1.65, fallSpeed: 0.85, turbo: 0.22 }, // Massive quad-turbo W16
  bugatti:     { pitch: 0.78, harm: 1.500, sub: 0.42, filterMax: 1620, q: 2.0, gain: 1.12, revSpeed: 1.65, fallSpeed: 0.85, turbo: 0.22 },
  amg_gt:      { pitch: 0.88, harm: 1.414, sub: 0.50, filterMax: 1850, q: 2.9, gain: 1.08, revSpeed: 2.05, fallSpeed: 1.05, turbo: 0.10 }, // Aggressive flat-plane AMG V8
  mercedes:    { pitch: 0.88, harm: 1.414, sub: 0.50, filterMax: 1850, q: 2.9, gain: 1.08, revSpeed: 2.05, fallSpeed: 1.05, turbo: 0.10 },
  audi_r8:     { pitch: 1.34, harm: 1.250, sub: 0.50, filterMax: 2420, q: 3.3, gain: 1.08, revSpeed: 2.70, fallSpeed: 1.32, turbo: 0.04 }, // 5.2L NA V10
  r8:          { pitch: 1.34, harm: 1.250, sub: 0.50, filterMax: 2420, q: 3.3, gain: 1.08, revSpeed: 2.70, fallSpeed: 1.32, turbo: 0.04 },
  mclaren_p1:  { pitch: 1.22, harm: 1.498, sub: 0.48, filterMax: 2280, q: 3.2, gain: 1.08, revSpeed: 2.50, fallSpeed: 1.22, turbo: 0.20 }, // Twin-turbo V8 hybrid
  p1_gtr:      { pitch: 1.22, harm: 1.498, sub: 0.48, filterMax: 2280, q: 3.2, gain: 1.08, revSpeed: 2.50, fallSpeed: 1.22, turbo: 0.20 },
  p1:          { pitch: 1.22, harm: 1.498, sub: 0.48, filterMax: 2280, q: 3.2, gain: 1.08, revSpeed: 2.50, fallSpeed: 1.22, turbo: 0.20 },
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.initialized = false;
    this.carNodes = [];
    this.noiseBuffer = null;
    this.lobbyRev = [
      { held: false, rpm: 0, carId: '', lastPopTime: 0 },
      { held: false, rpm: 0, carId: '', lastPopTime: 0 },
      { held: false, rpm: 0, carId: '', lastPopTime: 0 },
      { held: false, rpm: 0, carId: '', lastPopTime: 0 },
    ];
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.volume = 0.72;
    try {
      const sv = parseFloat(localStorage.getItem('vale_volume_v1'));
      if (Number.isFinite(sv)) this.volume = Math.max(0.25, Math.min(1, sv)) * 0.92;
    } catch {}
    this.master.gain.value = this.enabled ? this.volume : 0.0;

    // Soft compressor -> destination
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 6;
    comp.attack.value = 0.005;
    comp.release.value = 0.14;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);

    // 4 Independent Mixer Buses (Engine, SFX, Environment, Music)
    this.channels = { engine: 1.0, sfx: 0.92, env: 0.72, music: 0.42 };
    this.engineBus = this.ctx.createGain();
    this.sfxBus = this.ctx.createGain();
    this.envBus = this.ctx.createGain();
    this.musicBus = this.ctx.createGain();
    this.engineBus.gain.value = this.channels.engine;
    this.sfxBus.gain.value = this.channels.sfx;
    this.envBus.gain.value = this.channels.env;
    this.musicBus.gain.value = this.channels.music;
    this.engineBus.connect(this.master);
    this.sfxBus.connect(this.master);
    this.envBus.connect(this.master);
    this.musicBus.connect(this.master);

    // Precompute white noise buffer for tire screech / wind / impact / mud
    const bufLen = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Per-player cooldowns so continuous scraping never clips (up to 4 players)
    this.lastImpactTime = [0, 0, 0, 0];
    this.lastMudPopTime = [0, 0, 0, 0];

    // Create 4 distinct engine rigs (stereo-panned across the split/quad grid)
    this.carNodes = [
      this._createCarRig(-0.55, 0.92),
      this._createCarRig(0.55, 1.12),
      this._createCarRig(-0.25, 1.02),
      this._createCarRig(0.25, 0.86),
    ];

    // Ambient stadium crowd cheer roar modulated by proximity to cheering fans!
    const cheerSrc = this.ctx.createBufferSource();
    cheerSrc.buffer = this.noiseBuffer;
    cheerSrc.loop = true;
    const cheerFilter = this.ctx.createBiquadFilter();
    cheerFilter.type = 'bandpass';
    cheerFilter.frequency.value = 680;
    cheerFilter.Q.value = 0.7;
    this.cheerGain = this.ctx.createGain();
    this.cheerGain.gain.value = 0.0;
    cheerSrc.connect(cheerFilter);
    cheerFilter.connect(this.cheerGain);
    this.cheerGain.connect(this.envBus);
    cheerSrc.start();

    // Rain ambience generator on envBus
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1450;
    rainFilter.Q.value = 0.45;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.envBus);
    rainSrc.start();

    this._musicStep = 0;
    this._musicTimer = 0;

    this.initialized = true;
  }

  _createCarRig(panValue, pitchScale) {
    const ctx = this.ctx;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = panValue;
      pan.connect(this.engineBus);
    }
    const out = pan || this.engineBus;

    // Engine oscillators
    const engGain = ctx.createGain();
    engGain.gain.value = 0.0;
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 500;
    engFilter.Q.value = 2.6;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 60 * pitchScale;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 120 * pitchScale;

    const oscSub = ctx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.value = 30 * pitchScale;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.35;

    osc1.connect(engFilter);
    osc2.connect(engFilter);
    oscSub.connect(subGain);
    subGain.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(out);

    osc1.start();
    osc2.start();
    oscSub.start();

    // Tire screech bandpass noise
    const screechSrc = ctx.createBufferSource();
    screechSrc.buffer = this.noiseBuffer;
    screechSrc.loop = true;
    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1450;
    screechFilter.Q.value = 5.5;
    const screechGain = ctx.createGain();
    screechGain.gain.value = 0.0;
    screechSrc.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechGain.connect(out);
    screechSrc.start();

    // Wind rush lowpass noise
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 0.8;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.0;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(out);
    windSrc.start();

    // Turbo spool jet whoosh
    const turboSrc = ctx.createBufferSource();
    turboSrc.buffer = this.noiseBuffer;
    turboSrc.loop = true;
    const turboFilter = ctx.createBiquadFilter();
    turboFilter.type = 'bandpass';
    turboFilter.frequency.value = 1850;
    turboFilter.Q.value = 2.2;
    const turboGain = ctx.createGain();
    turboGain.gain.value = 0.0;
    turboSrc.connect(turboFilter);
    turboFilter.connect(turboGain);
    turboGain.connect(out);
    turboSrc.start();

    // Realistic wet mud / dirt tire-churn & squelch rig
    const mudSrc = ctx.createBufferSource();
    mudSrc.buffer = this.noiseBuffer;
    mudSrc.loop = true;
    const mudLowFilter = ctx.createBiquadFilter();
    mudLowFilter.type = 'lowpass';
    mudLowFilter.frequency.value = 220;
    mudLowFilter.Q.value = 1.6;
    const mudSquelchFilter = ctx.createBiquadFilter();
    mudSquelchFilter.type = 'bandpass';
    mudSquelchFilter.frequency.value = 590;
    mudSquelchFilter.Q.value = 3.4;
    const mudLfo = ctx.createOscillator();
    mudLfo.type = 'triangle';
    mudLfo.frequency.value = 7.5;
    const mudLfoGain = ctx.createGain();
    mudLfoGain.gain.value = 280;
    mudLfo.connect(mudLfoGain);
    mudLfoGain.connect(mudSquelchFilter.frequency);
    mudLfo.start();

    const mudGain = ctx.createGain();
    mudGain.gain.value = 0.0;
    const mudSquelchGain = ctx.createGain();
    mudSquelchGain.gain.value = 0.0;

    mudSrc.connect(mudLowFilter);
    mudLowFilter.connect(mudGain);
    mudGain.connect(out);

    mudSrc.connect(mudSquelchFilter);
    mudSquelchFilter.connect(mudSquelchGain);
    mudSquelchGain.connect(out);
    mudSrc.start();

    return {
      pitchScale,
      engGain,
      engFilter,
      osc1,
      osc2,
      oscSub,
      screechGain,
      screechFilter,
      windGain,
      windFilter,
      turboGain,
      turboFilter,
      mudGain,
      mudSquelchGain,
      mudLfo,
      mudLowFilter,
      out,
    };
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(enabled ? (this.volume || 0.34) : 0.0, this.ctx.currentTime, 0.04);
    }
  }

  setVolume(norm) {
    const v = Math.max(0, Math.min(1, norm));
    this.volume = v * 0.92;
    try { localStorage.setItem('vale_volume_v1', String(v)); } catch {}
    if (this.master && this.ctx && this.enabled) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  /**
   * Crisp dual-clutch / sequential gearbox shift clunk + brief ignition cut sound.
   */
  playGearShift(playerIndex = 0, isUpshift = true) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const out = (playerIndex >= 0 && this.carNodes[playerIndex]) ? this.carNodes[playerIndex].out : this.master;

    // 1. Short metallic gearbox mechanical clunk
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isUpshift ? 260 : 195, t);
    osc.frequency.exponentialRampToValueAtTime(isUpshift ? 68 : 54, t + 0.065);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.085);

    // 2. Crisp DSG / paddle-shift pneumatic click
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(isUpshift ? 1850 : 1320, t);
    f.Q.value = 3.0;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.32, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    src.connect(f);
    f.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.05);
  }

  /**
   * Realistic turbo blow-off valve hiss & flutter ("stu-tu-tu") on gear upshifts & throttle lift-off.
   */
  playTurboBlowOff(playerIndex = 0, intensity = 0.75, carId = '') {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const out = (playerIndex >= 0 && this.carNodes[playerIndex]) ? this.carNodes[playerIndex].out : this.master;
    const s = Math.max(0.25, Math.min(1.0, intensity));

    // Car-specific turbo spool pitch (W16/F40/GT-R/P1 louder flutter, NA V10 subtler intake rush)
    const turboPitchMap = {
      f40: 2600, gtr35: 2350, chiron: 3100, bugatti: 3100,
      porsche911: 2150, bmw_m5: 1950, amg_gt: 2050,
      huracan: 1800, aventador: 1900,
      audi_r8: 1850, r8: 1850,
      mclaren_p1: 2850, p1_gtr: 2850, p1: 2850,
    };
    const baseFreq = turboPitchMap[carId] || 2250;

    // 3 quick fluttering blow-off pulses on high-boost turbo cars
    const pulses = (carId === 'f40' || carId === 'gtr35' || carId === 'chiron' || carId === 'bugatti' || carId === 'mclaren_p1' || carId === 'p1_gtr' || carId === 'p1') ? 3 : 2;
    for (let i = 0; i < pulses; i++) {
      const pt = t + i * 0.058;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(baseFreq - i * 240, pt);
      f.frequency.exponentialRampToValueAtTime(baseFreq * 0.55, pt + 0.075);
      f.Q.value = 3.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime((0.26 - i * 0.065) * s, pt);
      g.gain.exponentialRampToValueAtTime(0.001, pt + 0.085);
      src.connect(f);
      f.connect(g);
      g.connect(out);
      src.start(pt);
      src.stop(pt + 0.095);
    }
  }

  /**
   * Rich car-specific exhaust backfire rev-blast, pop & crackle synced to gear upshifts, lift-off & show-off blasts.
   */
  playBackfire(playerIndex = 0, intensity = 0.8, carId = '') {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const out = (playerIndex >= 0 && this.carNodes[playerIndex]) ? this.carNodes[playerIndex].out : this.master;
    const s = Math.max(0.25, Math.min(1.0, intensity));

    // Per-car exhaust backfire frequency signature
    const bfMap = {
      f40: 680, huracan: 940, aventador: 1020, porsche911: 620,
      gtr35: 540, bmw_m5: 440, chiron: 480, bugatti: 480,
      amg_gt: 500, mercedes: 500,
      audi_r8: 920, r8: 920,
      mclaren_p1: 760, p1_gtr: 760, p1: 760,
    };
    const popFreq = (bfMap[carId] || 580) * (0.9 + Math.random() * 0.22);

    // 0. Deep physical sub-bass exhaust blast thump (feels like real-life gear-shift bang!)
    const subPop = ctx.createOscillator();
    subPop.type = 'triangle';
    subPop.frequency.setValueAtTime(128, t);
    subPop.frequency.exponentialRampToValueAtTime(34, t + 0.14);
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.88 * s, t);
    subG.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    subPop.connect(subG);
    subG.connect(out);
    subPop.start(t);
    subPop.stop(t + 0.17);

    // 1. Primary sharp exhaust bang
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(popFreq, t);
    f.frequency.exponentialRampToValueAtTime(130, t + 0.13);
    f.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.88 * s, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + 0.16);

    // 2. Multi-pop overrun crackle tail (3-4 rapid gunshot crackles!)
    const crackles = s > 0.55 ? 4 : 2;
    for (let i = 1; i <= crackles; i++) {
      const tc = t + i * (0.044 + Math.random() * 0.028);
      const src2 = ctx.createBufferSource();
      src2.buffer = this.noiseBuffer;
      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(popFreq * (0.85 + Math.random() * 0.45), tc);
      f2.frequency.exponentialRampToValueAtTime(150, tc + 0.07);
      f2.Q.value = 1.9;
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime((0.58 / i) * s, tc);
      g2.gain.exponentialRampToValueAtTime(0.001, tc + 0.08);
      src2.connect(f2);
      f2.connect(g2);
      g2.connect(out);
      src2.start(tc);
      src2.stop(tc + 0.09);
    }

    // 3. Pair gear-shift / show-off blast with turbo blow-off hiss!
    if (s >= 0.72) {
      this.playTurboBlowOff(playerIndex, s * 0.85, carId);
    }
  }

  /**
   * Hold / release a player's live lobby preview engine rev.
   * Each player slot (0..3) runs independently with its selected car's sound profile.
   */
  setLobbyRev(playerIndex, held, carId = '') {
    const idx = Math.max(0, Math.min(3, playerIndex | 0));
    if (held) this.unlock();
    const state = this.lobbyRev[idx];
    const wasHeld = state.held;
    state.held = Boolean(held);
    if (carId) state.carId = carId;
    // Natural lift-off crackle & turbo blow-off when releasing from high RPM
    if (wasHeld && !state.held && state.rpm > 0.42 && this.initialized && this.ctx && this.enabled) {
      const t = this.ctx.currentTime;
      if (t - state.lastPopTime > 0.18) {
        state.lastPopTime = t;
        this.playBackfire(idx, Math.min(0.95, 0.45 + state.rpm * 0.5), state.carId);
      }
    }
  }

  /**
   * Immediately switch a player's lobby rev sound profile when they change cars.
   */
  setLobbyCarId(playerIndex, carId = '') {
    const idx = Math.max(0, Math.min(3, playerIndex | 0));
    this.lobbyRev[idx].carId = carId || '';
  }

  releaseAllLobbyRevs() {
    for (let i = 0; i < 4; i++) {
      this.lobbyRev[i].held = false;
    }
  }

  /**
   * Smoothly drive each player's dedicated stereo-panned engine rig in the lobby.
   */
  updateLobbyRev(dt = 0.016) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const safeDt = Math.max(0.001, Math.min(0.08, dt));

    let activeCount = 0;
    for (let i = 0; i < 4; i++) {
      if (this.lobbyRev[i].held || this.lobbyRev[i].rpm > 0.02) activeCount++;
    }
    const mixScale = 1.0 / Math.sqrt(Math.max(1, activeCount));

    for (let i = 0; i < 4; i++) {
      const rig = this.carNodes[i];
      if (!rig) continue;
      const st = this.lobbyRev[i];
      const prof = CAR_SOUND_PROFILES[st.carId] || {
        pitch: rig.pitchScale, harm: 1.498, sub: 0.50, filterMax: 1550, q: 2.6, gain: 1.0,
        revSpeed: 2.0, fallSpeed: 1.0, turbo: 0.08,
      };

      if (st.held) {
        st.rpm = Math.min(1.0, st.rpm + safeDt * prof.revSpeed * (0.65 + (1.0 - st.rpm) * 0.65));
      } else {
        st.rpm = Math.max(0.0, st.rpm - safeDt * prof.fallSpeed * (0.45 + st.rpm * 0.85));
      }

      if (st.rpm > 0.015) {
        const rpm = st.rpm;
        // Subtle rev-limiter bounce near redline while held
        const bounce = (st.held && rpm > 0.94) ? Math.sin(t * 58 + i * 2.1) * 0.032 : 0;
        const effRpm = Math.max(0.02, Math.min(1.0, rpm + bounce));
        const baseFreq = (52 + effRpm * 188) * prof.pitch;
        const throttleAmt = st.held ? 1.0 : 0.52;

        rig.osc1.frequency.setTargetAtTime(baseFreq, t, 0.022);
        rig.osc2.frequency.setTargetAtTime(baseFreq * prof.harm, t, 0.022);
        rig.oscSub.frequency.setTargetAtTime(baseFreq * prof.sub, t, 0.022);
        rig.engFilter.Q.setTargetAtTime(prof.q, t, 0.04);
        rig.engFilter.frequency.setTargetAtTime(280 + effRpm * prof.filterMax * throttleAmt, t, 0.03);
        rig.engGain.gain.setTargetAtTime((0.18 + effRpm * 0.38 * throttleAmt) * prof.gain * mixScale, t, 0.03);

        const turboAmt = (prof.turbo || 0.06) * effRpm * effRpm * (st.held ? 1.55 : 0.6);
        rig.turboGain.gain.setTargetAtTime(turboAmt * mixScale, t, 0.04);
        rig.turboFilter.frequency.setTargetAtTime(1250 + effRpm * 2100, t, 0.05);
      } else {
        rig.engGain.gain.setTargetAtTime(0.0, t, 0.06);
        rig.turboGain.gain.setTargetAtTime(0.0, t, 0.05);
      }
      rig.screechGain.gain.setTargetAtTime(0.0, t, 0.05);
      rig.windGain.gain.setTargetAtTime(0.0, t, 0.06);
      rig.mudGain.gain.setTargetAtTime(0.0, t, 0.06);
      rig.mudSquelchGain.gain.setTargetAtTime(0.0, t, 0.06);
    }
  }

  update(cars, isPlaying, cheerLevel = 0) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    if (!isPlaying) return;
    const t = this.ctx.currentTime;
    if (this.cheerGain) {
      this.cheerGain.gain.setTargetAtTime(isPlaying ? cheerLevel * 0.22 : 0.0, t, 0.14);
    }
    let activeHumans = 0;
    for (let i = 0; i < 4; i++) {
      if (cars[i] && cars[i].isHuman !== false) activeHumans++;
    }
    const mixScale = 1.0 / Math.sqrt(Math.max(1, activeHumans));

    for (let i = 0; i < 4; i++) {
      const car = cars[i];
      const rig = this.carNodes[i];
      if (!rig) continue;

      if (!car || car.isHuman === false) {
        rig.engGain.gain.setTargetAtTime(0.0, t, 0.08);
        rig.screechGain.gain.setTargetAtTime(0.0, t, 0.06);
        rig.windGain.gain.setTargetAtTime(0.0, t, 0.08);
        rig.turboGain.gain.setTargetAtTime(0.0, t, 0.06);
        rig.mudGain.gain.setTargetAtTime(0.0, t, 0.08);
        rig.mudSquelchGain.gain.setTargetAtTime(0.0, t, 0.08);
        continue;
      }

      const id = (car.spec && car.spec.id) || '';
      const prof = CAR_SOUND_PROFILES[id] || { pitch: rig.pitchScale, harm: 1.498, sub: 0.50, filterMax: 1550, q: 2.6, gain: 1.0 };
      const boostOn = car.turboActive || car.padBoostTimer > 0;
      const rpmNorm = Math.max(0.08, Math.min(1.0, car.rpmNormalized + (boostOn ? 0.15 : 0)));
      const baseFreq = (48 + rpmNorm * 168) * prof.pitch;
      const throttleBoost = (car.inputThrottle > 0.1 || boostOn) ? 1.0 : 0.6;

      rig.osc1.frequency.setTargetAtTime(baseFreq, t, 0.03);
      rig.osc2.frequency.setTargetAtTime(baseFreq * prof.harm, t, 0.03);
      rig.oscSub.frequency.setTargetAtTime(baseFreq * prof.sub, t, 0.03);
      rig.engFilter.Q.setTargetAtTime(prof.q, t, 0.05);
      rig.engFilter.frequency.setTargetAtTime(260 + rpmNorm * prof.filterMax * throttleBoost, t, 0.04);
      rig.engGain.gain.setTargetAtTime((0.16 + rpmNorm * 0.24 * throttleBoost) * prof.gain * mixScale, t, 0.04);

      rig.turboGain.gain.setTargetAtTime((boostOn ? 0.32 : 0.0) * mixScale, t, 0.04);
      rig.turboFilter.frequency.setTargetAtTime(boostOn ? 1400 + rpmNorm * 1900 : 900, t, 0.06);

      const slip = Math.max(0, Math.min(1, car.tireSlipIntensity));
      const screechAmt = slip > 0.22 ? (slip - 0.22) * 0.28 : 0.0;
      rig.screechGain.gain.setTargetAtTime(screechAmt * mixScale, t, 0.035);
      rig.screechFilter.frequency.setTargetAtTime(1180 + slip * 620, t, 0.05);

      const speedNorm = Math.min(1, Math.abs(car.speed) / 72);
      rig.windGain.gain.setTargetAtTime(speedNorm * speedNorm * 0.08 * mixScale, t, 0.08);
      rig.windFilter.frequency.setTargetAtTime(280 + speedNorm * 950, t, 0.08);

      // Realistic wet mud/dirt tire-churn & squelch sound when offroad or driving through mud!
      const inMud = (car.surface === 'offroad' || (car.mudIntensity || 0) > 0.1) && Math.abs(car.speed) > 1.8;
      const mudAmt = inMud ? Math.min(1, Math.max(car.mudIntensity || 0, Math.abs(car.speed) / 26)) : 0.0;
      rig.mudGain.gain.setTargetAtTime(mudAmt * 0.36 * mixScale, t, 0.05);
      rig.mudSquelchGain.gain.setTargetAtTime(mudAmt * 0.28 * mixScale, t, 0.055);
      rig.mudLowFilter.frequency.setTargetAtTime(150 + mudAmt * 290, t, 0.06);
      rig.mudLfo.frequency.setTargetAtTime(4.5 + speedNorm * 14.5, t, 0.08);

      // Random wet splatter pop ticks mimicking thick mud flicking into wheel arches
      if (inMud && t - this.lastMudPopTime[i] > (0.14 - speedNorm * 0.09)) {
        this.lastMudPopTime[i] = t;
        if (Math.random() < 0.78) {
          this._playMudSplatter(rig.out, mudAmt);
        }
      }
    }
  }

  _playMudSplatter(dest, amt) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(310 + Math.random() * 620, t);
    f.frequency.exponentialRampToValueAtTime(135 + Math.random() * 110, t + 0.06);
    f.Q.value = 3.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.07 + amt * 0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    src.start(t);
    src.stop(t + 0.075);
  }

  /**
   * Realistic multi-layered crash sound:
   * - Sub-bass chassis thud
   * - Crumpling sheet-metal noise crunch
   * - Inharmonic metal body clang
   * - High-frequency shattering glass / debris scatter
   */
  playImpact(strength = 0.5, playerIndex = -1) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const slot = (playerIndex >= 0 && playerIndex < 4) ? playerIndex : 0;
    if (t - this.lastImpactTime[slot] < 0.095) return;
    this.lastImpactTime[slot] = t;

    const s = Math.max(0.15, Math.min(1.0, strength));
    const vol = Math.min(0.88, 0.24 + s * 0.6);
    const out = (playerIndex >= 0 && this.carNodes[playerIndex]) ? this.carNodes[playerIndex].out : this.master;

    // 1. Deep chassis impact thud
    const thud = ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(122 + s * 32, t);
    thud.frequency.exponentialRampToValueAtTime(24, t + 0.22);
    const thudG = ctx.createGain();
    thudG.gain.setValueAtTime(vol * 0.95, t);
    thudG.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    thud.connect(thudG);
    thudG.connect(out);
    thud.start(t);
    thud.stop(t + 0.28);

    // 2. Crumpling sheet-metal noise crunch
    const crunch = ctx.createBufferSource();
    crunch.buffer = this.noiseBuffer;
    const cf = ctx.createBiquadFilter();
    cf.type = 'bandpass';
    cf.frequency.setValueAtTime(780 + s * 420, t);
    cf.frequency.exponentialRampToValueAtTime(235, t + 0.28);
    cf.Q.value = 1.4;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(vol * 0.92, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
    crunch.connect(cf);
    cf.connect(cg);
    cg.connect(out);
    crunch.start(t);
    crunch.stop(t + 0.32);

    // 3. Inharmonic metallic body clang
    for (const freq of [395, 682, 1140]) {
      const mOsc = ctx.createOscillator();
      mOsc.type = 'square';
      mOsc.frequency.setValueAtTime(freq * (0.94 + Math.random() * 0.12), t);
      mOsc.frequency.exponentialRampToValueAtTime(freq * 0.42, t + 0.14);
      const mf = ctx.createBiquadFilter();
      mf.type = 'bandpass';
      mf.frequency.value = freq;
      mf.Q.value = 4.5;
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(vol * 0.16, t);
      mg.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      mOsc.connect(mf);
      mf.connect(mg);
      mg.connect(out);
      mOsc.start(t);
      mOsc.stop(t + 0.16);
    }

    // 4. Glass / debris high-frequency crackle scatter on hard crashes
    if (s > 0.3) {
      const glass = ctx.createBufferSource();
      glass.buffer = this.noiseBuffer;
      const gf = ctx.createBiquadFilter();
      gf.type = 'highpass';
      gf.frequency.value = 2850;
      const gg = ctx.createGain();
      gg.gain.setValueAtTime(vol * 0.44, t + 0.02);
      gg.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      glass.connect(gf);
      gf.connect(gg);
      gg.connect(out);
      glass.start(t + 0.02);
      glass.stop(t + 0.26);
    }
  }

  setChannelVolume(channel, norm) {
    const v = Math.max(0, Math.min(1, Number(norm) || 0));
    if (!this.channels) this.channels = { engine: 0.78, sfx: 0.75, env: 0.65, music: 0.38 };
    this.channels[channel] = v;
    if (!this.initialized || !this.ctx) return;
    const bus = this[`${channel}Bus`];
    if (bus) bus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.04);
  }

  setRainAmbience(intensity = 0.0) {
    if (!this.initialized || !this.ctx || !this.rainGain) return;
    this.rainGain.gain.setTargetAtTime(Math.max(0, Math.min(1, intensity)) * 0.14, this.ctx.currentTime, 0.25);
  }

  /**
   * Layered haunted forest soundscape for Blackpine Hollow:
   * - Continuous wind rushing & swelling through tall pines
   * - Subtle nighttime crickets / insect chorus bed
   * - Reactive dry-leaf brushing sound when driving over forest road
   * - Positional stereo wildlife & horror events (owl double-hoot, creaking branch, distant animal howl, leaf gust)
   */
  setForestAmbience(active = false) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    this._forestActive = !!active;

    if (!this._forestWindGain) {
      // Layer 1: Continuous hollow pine wind with slow LFO gust sweep
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = this.noiseBuffer;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 310;
      windFilter.Q.value = 1.6;
      const windLfo = ctx.createOscillator();
      windLfo.type = 'sine';
      windLfo.frequency.value = 0.085;
      const windLfoGain = ctx.createGain();
      windLfoGain.gain.value = 160;
      windLfo.connect(windLfoGain);
      windLfoGain.connect(windFilter.frequency);
      this._forestWindGain = ctx.createGain();
      this._forestWindGain.gain.value = 0.0;
      windSrc.connect(windFilter);
      windFilter.connect(this._forestWindGain);
      this._forestWindGain.connect(this.envBus || this.master);
      windSrc.start();
      windLfo.start();

      // Layer 2: Subtle nighttime insect / cricket chorus (soft high-band pulse)
      const cricSrc = ctx.createBufferSource();
      cricSrc.buffer = this.noiseBuffer;
      cricSrc.loop = true;
      const cricFilter = ctx.createBiquadFilter();
      cricFilter.type = 'bandpass';
      cricFilter.frequency.value = 3850;
      cricFilter.Q.value = 6.5;
      const cricLfo = ctx.createOscillator();
      cricLfo.type = 'sine';
      cricLfo.frequency.value = 4.2;
      const cricLfoGain = ctx.createGain();
      cricLfoGain.gain.value = 0.018;
      this._forestCricketGain = ctx.createGain();
      this._forestCricketGain.gain.value = 0.0;
      const cricMod = ctx.createGain();
      cricMod.gain.value = 0.022;
      cricLfo.connect(cricLfoGain);
      cricLfoGain.connect(cricMod.gain);
      cricSrc.connect(cricFilter);
      cricFilter.connect(cricMod);
      cricMod.connect(this._forestCricketGain);
      this._forestCricketGain.connect(this.envBus || this.master);
      cricSrc.start();
      cricLfo.start();

      // Layer 3: Reactive dry-leaves brushing/rustling across the road as car drives
      const leafSrc = ctx.createBufferSource();
      leafSrc.buffer = this.noiseBuffer;
      leafSrc.loop = true;
      const leafFilter = ctx.createBiquadFilter();
      leafFilter.type = 'highpass';
      leafFilter.frequency.value = 2100;
      this._forestLeafGain = ctx.createGain();
      this._forestLeafGain.gain.value = 0.0;
      leafSrc.connect(leafFilter);
      leafFilter.connect(this._forestLeafGain);
      this._forestLeafGain.connect(this.envBus || this.master);
      leafSrc.start();
    }

    this._forestWindGain.gain.setTargetAtTime(active ? 0.44 : 0.0, t, 0.6);
    this._forestCricketGain.gain.setTargetAtTime(active ? 0.65 : 0.0, t, 0.8);
    if (!active) {
      this._forestLeafGain.gain.setTargetAtTime(0.0, t, 0.3);
      if (this._forestInterval) {
        clearTimeout(this._forestInterval);
        this._forestInterval = null;
      }
      return;
    }

    if (!this._forestInterval) {
      const scheduleNextForestEvent = () => {
        if (!this._forestActive) { this._forestInterval = null; return; }
        this._forestInterval = setTimeout(() => {
          scheduleNextForestEvent();
          if (!this._forestActive || !this.enabled || !this.ctx || this.ctx.state !== 'running') return;
          const c = this.ctx;
          const now = c.currentTime;
          const panVal = (Math.random() - 0.5) * 1.5; // believable left/right woodland distance!
          const pan = c.createStereoPanner ? c.createStereoPanner() : null;
          if (pan) {
            pan.pan.value = panVal;
            pan.connect(this.envBus || this.master);
          }
          const dest = pan || this.envBus || this.master;

          const pick = Math.random();
          if (pick < 0.36) {
            // Clear, eerie distant double-hoot owl ("hoo... hoo-ooo")
            const base = 365 + Math.random() * 55;
            for (const [offset, dur, mult, peak] of [[0, 0.36, 0.90, 0.22], [0.46, 0.62, 0.76, 0.24]]) {
              const osc = c.createOscillator();
              osc.type = 'sine';
              osc.frequency.setValueAtTime(base, now + offset);
              osc.frequency.exponentialRampToValueAtTime(base * mult, now + offset + dur);
              const g = c.createGain();
              g.gain.setValueAtTime(0.001, now + offset);
              g.gain.linearRampToValueAtTime(peak, now + offset + 0.07);
              g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur + 0.06);
              osc.connect(g);
              g.connect(dest);
              osc.start(now + offset);
              osc.stop(now + offset + dur + 0.08);
            }
          } else if (pick < 0.62) {
            // Chilling nighttime red fox scream / eerie bark-yell
            const osc = c.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(640 + Math.random() * 110, now);
            osc.frequency.exponentialRampToValueAtTime(1420 + Math.random() * 180, now + 0.18);
            osc.frequency.exponentialRampToValueAtTime(580, now + 0.68);
            const flt = c.createBiquadFilter();
            flt.type = 'bandpass';
            flt.frequency.setValueAtTime(1280, now);
            flt.Q.value = 3.2;
            const g = c.createGain();
            g.gain.setValueAtTime(0.001, now);
            g.gain.linearRampToValueAtTime(0.20, now + 0.06);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
            osc.connect(flt);
            flt.connect(g);
            g.connect(dest);
            osc.start(now);
            osc.stop(now + 0.76);
          } else if (pick < 0.78) {
            // Distant creaking tree branch / wood groan
            const osc = c.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(92 + Math.random() * 35, now);
            osc.frequency.exponentialRampToValueAtTime(54 + Math.random() * 18, now + 0.95);
            const flt = c.createBiquadFilter();
            flt.type = 'bandpass';
            flt.frequency.setValueAtTime(280 + Math.random() * 140, now);
            flt.Q.value = 5.5;
            const g = c.createGain();
            g.gain.setValueAtTime(0.001, now);
            g.gain.linearRampToValueAtTime(0.085, now + 0.25);
            g.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
            osc.connect(flt);
            flt.connect(g);
            g.connect(dest);
            osc.start(now);
            osc.stop(now + 1.1);
          } else {
            // Gust of dry leaves swirling past
            const src = c.createBufferSource();
            src.buffer = this.noiseBuffer;
            const flt = c.createBiquadFilter();
            flt.type = 'bandpass';
            flt.frequency.setValueAtTime(900 + Math.random() * 500, now);
            flt.frequency.exponentialRampToValueAtTime(2600, now + 0.65);
            flt.frequency.exponentialRampToValueAtTime(1100, now + 1.5);
            flt.Q.value = 1.8;
            const g = c.createGain();
            g.gain.setValueAtTime(0.001, now);
            g.gain.linearRampToValueAtTime(0.11, now + 0.5);
            g.gain.exponentialRampToValueAtTime(0.001, now + 1.55);
            src.connect(flt);
            flt.connect(g);
            g.connect(dest);
            src.start(now);
            src.stop(now + 1.6);
          }
        }, 2200 + Math.random() * 3300);
      };
      scheduleNextForestEvent();
    }
  }

  /**
   * Horrific lightning crack + massive rolling deep thunder rumble synced to lightning flashes on Blackpine Hollow!
   */
  playForestThunder() {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dest = this.envBus || this.master;

    // 1. Sharp electric lightning crack / snap
    const crack = ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const cFlt = ctx.createBiquadFilter();
    cFlt.type = 'highpass';
    cFlt.frequency.setValueAtTime(1600, now);
    cFlt.frequency.exponentialRampToValueAtTime(320, now + 0.28);
    const cG = ctx.createGain();
    cG.gain.setValueAtTime(0.001, now);
    cG.gain.linearRampToValueAtTime(0.88, now + 0.015);
    cG.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    crack.connect(cFlt);
    cFlt.connect(cG);
    cG.connect(dest);
    crack.start(now);
    crack.stop(now + 0.4);

    // 2. Massive echoing deep sub-bass thunder roll
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(480, now + 0.05);
    flt.frequency.exponentialRampToValueAtTime(58, now + 4.0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now + 0.05);
    g.gain.linearRampToValueAtTime(0.85, now + 0.16);
    g.gain.exponentialRampToValueAtTime(0.24, now + 1.4);
    g.gain.exponentialRampToValueAtTime(0.001, now + 4.2);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
    src.start(now + 0.05);
    src.stop(now + 4.3);
  }

  updateForestMotion(speedNorm = 0.0) {
    if (!this._forestActive || !this._forestLeafGain || !this.ctx || !this.enabled) return;
    const s = Math.max(0, Math.min(1, speedNorm));
    this._forestLeafGain.gain.setTargetAtTime(0.012 + s * 0.058, this.ctx.currentTime, 0.14);
  }

  playStartup() {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(52, t);
    osc.frequency.exponentialRampToValueAtTime(195, t + 0.26);
    osc.frequency.exponentialRampToValueAtTime(92, t + 0.68);
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(420, t);
    flt.frequency.exponentialRampToValueAtTime(1600, t + 0.24);
    flt.frequency.exponentialRampToValueAtTime(520, t + 0.68);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
    osc.connect(flt);
    flt.connect(g);
    g.connect(this.engineBus || this.master);
    osc.start(t);
    osc.stop(t + 0.75);
  }

  playUiClick() {
    this.playBeep(720, 0.045, 0.08);
  }

  playAchievementChime() {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    this.playBeep(659.25, 0.12, 0.18);
    setTimeout(() => this.playBeep(880, 0.14, 0.18), 90);
    setTimeout(() => this.playBeep(1174.66, 0.26, 0.20), 180);
  }

  tickMusic(dt, active) {
    if (!this.initialized || !this.ctx || !this.enabled || !active || (this.channels?.music || 0) < 0.01) return;
    this._musicTimer -= dt;
    if (this._musicTimer > 0) return;
    this._musicTimer = 0.24;
    const bassNotes = [55, 55, 65.41, 55, 49, 49, 61.74, 55];
    const freq = bassNotes[this._musicStep % bassNotes.length];
    const isAccent = this._musicStep % 4 === 0;
    this._musicStep++;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = isAccent ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(isAccent ? 460 : 280, t);
    flt.frequency.exponentialRampToValueAtTime(110, t + 0.19);
    const g = ctx.createGain();
    g.gain.setValueAtTime(isAccent ? 0.14 : 0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.20);
    osc.connect(flt);
    flt.connect(g);
    g.connect(this.musicBus || this.master);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  playBeep(freq = 520, duration = 0.14, gainVal = 0.22) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  playLapChime(isFinal = false) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    if (isFinal) {
      this.playBeep(523.25, 0.18, 0.24);
      setTimeout(() => this.playBeep(659.25, 0.18, 0.24), 110);
      setTimeout(() => this.playBeep(783.99, 0.26, 0.28), 220);
      setTimeout(() => this.playBeep(1046.5, 0.42, 0.3), 340);
    } else {
      this.playBeep(659.25, 0.14, 0.2);
      setTimeout(() => this.playBeep(880.0, 0.24, 0.24), 100);
    }
  }
}
