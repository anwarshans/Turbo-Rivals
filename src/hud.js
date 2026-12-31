import { RACE_CONFIG } from './config.js?v=54';

export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '--:--.--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec - Math.floor(sec)) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

const TACHO_ARC_LEN = 260;

export class HudManager {
  constructor(track) {
    this.track = track;
    this.players = [
      this._bindPlayer(0),
      this._bindPlayer(1),
      this._bindPlayer(2),
      this._bindPlayer(3),
    ];
    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;
    this.fpsEl = document.getElementById('fps-badge');
    this.countdownWrap = document.getElementById('countdown-wrap');
    this.countdownEl = document.getElementById('countdown-banner');
    this.modeBannerEl = document.getElementById('mode-banner');
    this.modeMainEl = document.getElementById('mode-banner-main');
    this.modeSubEl = document.getElementById('mode-banner-sub');
    this.dnfBannerEl = document.getElementById('dnf-countdown-banner');
    this.dnfKickerEl = document.getElementById('dnf-cd-kicker');
    this.dnfTimeEl = document.getElementById('dnf-cd-time');
    this.toastEl = document.getElementById('ach-toast');
    this.toastTitleEl = document.getElementById('ach-toast-title');
    this.toastSubEl = document.getElementById('ach-toast-sub');
    this.styleFeedEl = document.getElementById('style-feed');
    this.distEl = document.getElementById('hud-distance');
    this.gantryPods = Array.from(document.querySelectorAll('#start-gantry-lights .g-pod'));
    this.units = 'kmh';
    this._precomputeMinimap();
  }

  setUnits(u) {
    this.units = u === 'mph' ? 'mph' : 'kmh';
  }

  setModeBanner(main, sub = '') {
    if (!this.modeBannerEl) return;
    if (!main) {
      this.modeBannerEl.classList.add('hidden');
      return;
    }
    this.modeBannerEl.classList.remove('hidden');
    if (this.modeMainEl) this.modeMainEl.textContent = main;
    if (this.modeSubEl) this.modeSubEl.textContent = sub;
  }

  setDnfCountdown(secondsLeft, leaderName = '') {
    if (!this.dnfBannerEl) return;
    if (secondsLeft === null || secondsLeft === undefined || !Number.isFinite(secondsLeft)) {
      this.dnfBannerEl.classList.add('hidden');
      this.dnfBannerEl.classList.remove('urgent');
      return;
    }
    this.dnfBannerEl.classList.remove('hidden');
    this.dnfBannerEl.classList.toggle('urgent', secondsLeft <= 5.05);
    if (this.dnfKickerEl) {
      this.dnfKickerEl.textContent = `${(leaderName || 'LEADER').toUpperCase()} FINISHED · FINISH OR DNF`;
    }
    if (this.dnfTimeEl) {
      this.dnfTimeEl.textContent = `${Math.max(0, Math.ceil(secondsLeft))}s`;
    }
  }

  showToast(title, sub = '') {
    if (!this.toastEl) return;
    if (this.toastTitleEl) this.toastTitleEl.textContent = title;
    if (this.toastSubEl) this.toastSubEl.textContent = sub;
    this.toastEl.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.toastEl?.classList.remove('show');
    }, 3400);
  }

  pushStyleEvent(label, bonusText = '') {
    if (!this.styleFeedEl) return;
    const item = document.createElement('div');
    item.className = 'style-callout';
    item.innerHTML = `<strong>${label}</strong>${bonusText ? ` <span>${bonusText}</span>` : ''}`;
    this.styleFeedEl.prepend(item);
    // Keep feed compact (max 3 live callouts)
    while (this.styleFeedEl.children.length > 3) {
      this.styleFeedEl.lastElementChild?.remove();
    }
    requestAnimationFrame(() => item.classList.add('show'));
    setTimeout(() => {
      item.classList.remove('show');
      setTimeout(() => item.remove(), 260);
    }, 2100);
  }

  _bindPlayer(i) {
    const p = `p${i + 1}`;
    const ledContainer = document.getElementById(`${p}-shift-leds`);
    return {
      pos: document.getElementById(`${p}-pos`),
      lap: document.getElementById(`${p}-lap`),
      gap: document.getElementById(`${p}-gap`),
      timer: document.getElementById(`${p}-timer`),
      best: document.getElementById(`${p}-best`),
      speed: document.getElementById(`${p}-speed`),
      speedUnit: document.getElementById(`${p}-speed-unit`),
      gear: document.getElementById(`${p}-gear`),
      rpmArc: document.getElementById(`${p}-rpm-arc`),
      shiftLeds: ledContainer ? Array.from(ledContainer.querySelectorAll('span')) : [],
      turbo: document.getElementById(`${p}-turbo`),
      hp: document.getElementById(`${p}-hp`),
      flash: document.getElementById(`${p}-flash`),
      drift: document.getElementById(`${p}-drift`),
      hazard: document.getElementById(`${p}-hazard`),
      wrong: document.getElementById(`${p}-wrong`),
      finish: document.getElementById(`${p}-finish`),
      _cache: {},
    };
  }

  _precomputeMinimap() {
    const sts = this.track.stations;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const st of sts) {
      if (st.pos.x < minX) minX = st.pos.x;
      if (st.pos.x > maxX) maxX = st.pos.x;
      if (st.pos.z < minZ) minZ = st.pos.z;
      if (st.pos.z > maxZ) maxZ = st.pos.z;
    }
    this.mmBounds = { minX, maxX, minZ, maxZ };
    const pad = 16;
    const w = this.minimapCanvas ? this.minimapCanvas.width : 156;
    const h = this.minimapCanvas ? this.minimapCanvas.height : 118;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    this.mmScale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    this.mmOffX = (w - spanX * this.mmScale) * 0.5;
    this.mmOffY = (h - spanZ * this.mmScale) * 0.5;

    // Pre-render static track spline once onto an offscreen canvas (saves ~90% minimap CPU per frame!)
    const cache = document.createElement('canvas');
    cache.width = w;
    cache.height = h;
    const cctx = cache.getContext('2d');
    if (cctx && sts.length > 3) {
      cctx.beginPath();
      for (let i = 0; i < sts.length; i += 3) {
        const pt = this._mapPt(sts[i].pos.x, sts[i].pos.z);
        if (i === 0) cctx.moveTo(pt.x, pt.y);
        else cctx.lineTo(pt.x, pt.y);
      }
      cctx.closePath();
      cctx.strokeStyle = 'rgba(0,0,0,0.45)';
      cctx.lineWidth = 9;
      cctx.stroke();
      cctx.strokeStyle = 'rgba(255,255,255,0.22)';
      cctx.lineWidth = 6;
      cctx.stroke();
      cctx.strokeStyle = 'rgba(255,255,255,0.78)';
      cctx.lineWidth = 2;
      cctx.stroke();

      const s0 = this._mapPt(sts[0].pos.x, sts[0].pos.z);
      cctx.fillStyle = '#e8b85a';
      cctx.fillRect(s0.x - 4, s0.y - 2, 8, 4);
    }
    this.mmTrackCache = cache;
  }

  setTrack(newTrack) {
    if (!newTrack) return;
    this.track = newTrack;
    this._precomputeMinimap();
  }

  _mapPt(x, z) {
    return {
      x: (x - this.mmBounds.minX) * this.mmScale + this.mmOffX,
      y: (z - this.mmBounds.minZ) * this.mmScale + this.mmOffY,
    };
  }

  update(cars, raceTime, fps, qualityLabel, totalLaps = RACE_CONFIG.totalLaps, humanCount = 2) {
    const ranked = [...cars].sort((a, b) => {
      const aFin = a.finished && !a.dnf;
      const bFin = b.finished && !b.dnf;
      if (aFin && bFin) return a.finishTime - b.finishTime;
      if (aFin) return -1;
      if (bFin) return 1;
      return b.totalProgress - a.totalProgress;
    });
    ranked.forEach((c, idx) => { c.place = idx + 1; });

    const leader = ranked[0];
    const ordinals = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH'];

    for (let i = 0; i < humanCount; i++) {
      const car = cars[i];
      const h = this.players[i];
      if (!car || !h || !h.speed) continue;

      const progGap = Math.max(0, leader.totalProgress - car.totalProgress);
      const metersGap = progGap * this.track.totalLength;
      const avgSpd = Math.max(24, (Math.abs(leader.speed) + Math.abs(car.speed)) * 0.5);
      const estGapSec = Math.min(99.9, metersGap / avgSpd);

      const kmh = Math.abs(car.speed) * 3.6;
      const dispSpeed = this.units === 'mph' ? Math.round(kmh * 0.621371) : Math.round(kmh);
      const c = h._cache;
      if (c.spd !== dispSpeed) { c.spd = dispSpeed; h.speed.textContent = dispSpeed; }
      const unitStr = this.units === 'mph' ? 'MPH' : 'KM/H';
      if (h.speedUnit && c.unit !== unitStr) { c.unit = unitStr; h.speedUnit.textContent = unitStr; }
      if (i === 0 && this.distEl) {
        const dKm = (car.distanceMeters || 0) / 1000;
        const dStr = this.units === 'mph'
          ? `${(dKm * 0.621371).toFixed(2)} MI`
          : `${dKm.toFixed(2)} KM`;
        if (c.dist !== dStr) { c.dist = dStr; this.distEl.textContent = dStr; }
      }
      if (c.gear !== car.gear) { c.gear = car.gear; h.gear.textContent = car.gear; }
      const posStr = ordinals[car.place - 1] || `${car.place}TH`;
      if (c.pos !== posStr) {
        c.pos = posStr;
        h.pos.textContent = posStr;
        h.pos.classList.toggle('first', car.place === 1);
      }
      const lapStr = `${Math.min(car.lap, totalLaps)}/${totalLaps}`;
      if (c.lap !== lapStr) { c.lap = lapStr; h.lap.textContent = lapStr; }
      const tStr = car.dnf ? 'DNF' : formatTime(car.finished ? car.finishTime : raceTime);
      if (c.timer !== tStr) { c.timer = tStr; h.timer.textContent = tStr; }
      const bStr = Number.isFinite(car.bestLapTime) ? formatTime(car.bestLapTime) : '--:--.--';
      if (c.best !== bStr) { c.best = bStr; h.best.textContent = bStr; }

      const gapStr = car.place === 1 ? 'LEAD' : `+${estGapSec.toFixed(2)}s`;
      if (c.gap !== gapStr) {
        c.gap = gapStr;
        h.gap.textContent = gapStr;
        h.gap.classList.toggle('lead', car.place === 1);
      }

      // Drive SVG arc tachometer & 5 shift-light LEDs (diff-cached!)
      const rpm = Math.max(0, Math.min(1, car.rpmNormalized));
      if (h.rpmArc) {
        const dashOff = Math.round((1 - rpm) * TACHO_ARC_LEN * 10) / 10;
        if (c.dashOff !== dashOff) {
          c.dashOff = dashOff;
          h.rpmArc.setAttribute('stroke-dashoffset', String(dashOff));
        }
        const isRed = rpm > 0.87;
        if (c.isRed !== isRed) {
          c.isRed = isRed;
          h.rpmArc.classList.toggle('redline', isRed);
        }
      }
      if (h.shiftLeds.length) {
        const thresholds = [0.58, 0.67, 0.76, 0.84, 0.91];
        const clsList = ['on-green', 'on-green', 'on-amber', 'on-amber', 'on-red'];
        for (let k = 0; k < h.shiftLeds.length; k++) {
          const nc = rpm >= thresholds[k] ? clsList[k] : '';
          const ck = `led${k}`;
          if (c[ck] !== nc) { c[ck] = nc; h.shiftLeds[k].className = nc; }
        }
      }

      if (h.turbo) {
        const tPct = Math.round(car.turboCharge * 100);
        if (c.turboPct !== tPct) { c.turboPct = tPct; h.turbo.style.width = `${tPct}%`; }
        const tFire = !!car.turboActive;
        if (c.turboFire !== tFire) { c.turboFire = tFire; h.turbo.classList.toggle('firing', tFire); }
      }
      if (h.hp) {
        const hpPct = Math.round(Math.max(0, 1.0 - car.damage) * 100);
        if (c.hpPct !== hpPct) {
          c.hpPct = hpPct;
          h.hp.style.width = `${hpPct}%`;
          h.hp.classList.toggle('warn', hpPct <= 60 && hpPct > 30);
          h.hp.classList.toggle('crit', hpPct <= 30);
        }
      }
      if (h.flash) {
        let fCls = 'damage-flash';
        let fOp = '0';
        if (car.crashFlashTimer > 0.02) {
          fCls = 'damage-flash crash';
          fOp = Math.min(1, car.crashFlashTimer * 1.8).toFixed(2);
        } else if (car.repairFlashTimer > 0.02) {
          fCls = 'damage-flash repair';
          fOp = Math.min(1, car.repairFlashTimer * 1.1).toFixed(2);
        }
        if (c.fCls !== fCls) { c.fCls = fCls; h.flash.className = fCls; }
        if (c.fOp !== fOp) { c.fOp = fOp; h.flash.style.opacity = fOp; }
      }

      const dMode = car.turboActive ? 'TURBO' : ((car.slipstream || 0) > 0.25 ? 'SLIPSTREAM' : (car.inputHandbrake ? 'HANDBRAKE' : (car.isDrifting ? 'DRIFT' : '')));
      if (c.dMode !== dMode) {
        c.dMode = dMode;
        if (dMode === 'TURBO') {
          h.drift.classList.add('active');
          h.drift.classList.remove('slipstream');
          h.drift.textContent = 'TURBO';
        } else if (dMode === 'SLIPSTREAM') {
          h.drift.classList.add('active', 'slipstream');
          h.drift.textContent = 'SLIPSTREAM';
        } else {
          h.drift.classList.remove('slipstream');
          h.drift.classList.toggle('active', dMode.length > 0);
          h.drift.textContent = dMode || 'DRIFT';
        }
      }

      if (h.hazard) {
        const hzKey = car.repairFlashTimer > 0.1 ? 'REPAIRED' : (car.oilSlipTimer > 0 ? 'OIL SLICK' : (car.padBoostTimer > 0 ? 'BOOST PAD' : (car.damage >= 0.45 ? 'DAMAGED' : '')));
        if (c.hzKey !== hzKey) {
          c.hzKey = hzKey;
          if (!hzKey) {
            h.hazard.classList.remove('active', 'boost', 'repair');
          } else {
            h.hazard.textContent = hzKey;
            h.hazard.classList.toggle('repair', hzKey === 'REPAIRED');
            h.hazard.classList.toggle('boost', hzKey === 'BOOST PAD');
            h.hazard.classList.add('active');
          }
        }
      }
      const ww = !!car.wrongWay;
      if (c.ww !== ww) { c.ww = ww; h.wrong.classList.toggle('active', ww); }
      const finState = car.dnf ? 'dnf' : (car.finished ? `fin:${posStr}` : '');
      if (c.finState !== finState) {
        c.finState = finState;
        if (car.dnf) {
          h.finish.textContent = 'DNF';
          h.finish.classList.add('active', 'dnf');
        } else if (car.finished) {
          h.finish.textContent = `FINISHED · ${posStr}`;
          h.finish.classList.add('active');
          h.finish.classList.remove('dnf');
        } else {
          h.finish.textContent = 'FINISHED';
          h.finish.classList.remove('active', 'dnf');
        }
      }
    }

    if (this.fpsEl) {
      const fpsStr = `${Math.round(fps)} FPS · ${qualityLabel.toUpperCase()}`;
      if (this._lastFpsStr !== fpsStr) {
        this._lastFpsStr = fpsStr;
        this.fpsEl.textContent = fpsStr;
      }
    }

    this._drawMinimap(cars);
  }

  _drawMinimap(cars) {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    if (this.mmTrackCache) {
      ctx.drawImage(this.mmTrackCache, 0, 0);
    }

    const playerColors = ['#e63946', '#2ea8ff', '#22c55e', '#f59e0b'];
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      const pt = this._mapPt(c.x, c.z);
      const isHuman = i < 4 && c.isHuman !== false;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(-c.yaw);
      ctx.beginPath();
      ctx.moveTo(0, isHuman ? 6.5 : 4.6);
      ctx.lineTo(isHuman ? 4.4 : 3.2, isHuman ? -4.5 : -3.2);
      ctx.lineTo(- (isHuman ? 4.4 : 3.2), isHuman ? -4.5 : -3.2);
      ctx.closePath();
      ctx.fillStyle = isHuman ? (playerColors[i] || '#ffffff') : '#ffd23f';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
    }
  }

  setCountdown(text, cls = '', redLights = 0, greenGo = false) {
    if (!this.countdownEl) return;
    if (!text) {
      this.countdownWrap?.classList.remove('active');
      this.countdownEl.classList.remove('active', 'go');
      this.gantryPods.forEach((p) => p.classList.remove('red', 'green'));
      return;
    }
    this.countdownWrap?.classList.add('active');
    this.countdownEl.textContent = text;
    this.countdownEl.className = `countdown-banner active ${cls}`;
    this.gantryPods.forEach((pod, idx) => {
      pod.classList.toggle('green', !!greenGo);
      pod.classList.toggle('red', !greenGo && idx < redLights);
    });
  }
}
