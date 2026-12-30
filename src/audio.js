// Procedural Web Audio API Motorsport Engine & Effects Synthesizer
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.initialized = false;
    this.carNodes = [];
    this.noiseBuffer = null;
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
    this.volume = 0.34;
    try {
      const sv = parseFloat(localStorage.getItem('vale_volume_v1'));
      if (Number.isFinite(sv)) this.volume = Math.max(0, Math.min(1, sv)) * 0.5;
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
    this.channels = { engine: 0.78, sfx: 0.75, env: 0.65, music: 0.38 };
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
    this.volume = v * 0.5;
    try { localStorage.setItem('vale_volume_v1', String(v)); } catch {}
    if (this.master && this.ctx && this.enabled) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  /**
   * Sharp exhaust backfire pop / crackle synced to gear upshifts and high-RPM throttle lift-off.
   */
  playBackfire(playerIndex = 0, intensity = 0.8) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const out = (playerIndex >= 0 && this.carNodes[playerIndex]) ? this.carNodes[playerIndex].out : this.master;
    const s = Math.max(0.25, Math.min(1.0, intensity));

    // Brief sharp exhaust pop burst
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(520 + Math.random() * 480, t);
    f.frequency.exponentialRampToValueAtTime(160, t + 0.075);
    f.Q.value = 1.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.45 * s, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + 0.095);

    // Subtle secondary crackle pop on high intensity
    if (s > 0.6 && Math.random() > 0.3) {
      const t2 = t + 0.045 + Math.random() * 0.04;
      const src2 = ctx.createBufferSource();
      src2.buffer = this.noiseBuffer;
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.28 * s, t2);
      g2.gain.exponentialRampToValueAtTime(0.001, t2 + 0.05);
      src2.connect(f);
      src2.start(t2);
      src2.stop(t2 + 0.06);
    }
  }

  update(cars, isPlaying, cheerLevel = 0) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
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

      if (!isPlaying || !car || car.isHuman === false) {
        rig.engGain.gain.setTargetAtTime(0.0, t, 0.08);
        rig.screechGain.gain.setTargetAtTime(0.0, t, 0.06);
        rig.windGain.gain.setTargetAtTime(0.0, t, 0.08);
        rig.turboGain.gain.setTargetAtTime(0.0, t, 0.06);
        rig.mudGain.gain.setTargetAtTime(0.0, t, 0.08);
        rig.mudSquelchGain.gain.setTargetAtTime(0.0, t, 0.08);
        continue;
      }

      const classPitchMap = { f40: 1.18, huracan: 1.32, porsche911: 1.08, gtr35: 0.95, bmw_m5: 0.90 };
      const classPitch = (car.spec && classPitchMap[car.spec.id]) || rig.pitchScale;
      const boostOn = car.turboActive || car.padBoostTimer > 0;
      const rpmNorm = Math.max(0.08, Math.min(1.0, car.rpmNormalized + (boostOn ? 0.15 : 0)));
      const baseFreq = (48 + rpmNorm * 168) * classPitch;
      const throttleBoost = (car.inputThrottle > 0.1 || boostOn) ? 1.0 : 0.6;

      rig.osc1.frequency.setTargetAtTime(baseFreq, t, 0.03);
      rig.osc2.frequency.setTargetAtTime(baseFreq * 1.498, t, 0.03);
      rig.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.03);
      rig.engFilter.frequency.setTargetAtTime(280 + rpmNorm * 1550 * throttleBoost, t, 0.04);
      rig.engGain.gain.setTargetAtTime((0.08 + rpmNorm * 0.11 * throttleBoost) * mixScale, t, 0.04);

      rig.turboGain.gain.setTargetAtTime((boostOn ? 0.2 : 0.0) * mixScale, t, 0.04);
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
