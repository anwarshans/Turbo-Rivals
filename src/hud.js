import { RACE_CONFIG } from './config.js';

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
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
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
      h.speed.textContent = dispSpeed;
      if (h.speedUnit) h.speedUnit.textContent = this.units === 'mph' ? 'MPH' : 'KM/H';
      if (i === 0 && this.distEl) {
        const dKm = (car.distanceMeters || 0) / 1000;
        this.distEl.textContent = this.units === 'mph'
          ? `${(dKm * 0.621371).toFixed(2)} MI`
          : `${dKm.toFixed(2)} KM`;
      }
      h.gear.textContent = car.gear;
      h.pos.textContent = ordinals[car.place - 1] || `${car.place}TH`;
      h.pos.classList.toggle('first', car.place === 1);
      h.lap.textContent = `${Math.min(car.lap, totalLaps)}/${totalLaps}`;
      h.timer.textContent = formatTime(car.finished ? car.finishTime : raceTime);
      h.best.textContent = Number.isFinite(car.bestLapTime) ? formatTime(car.bestLapTime) : '--:--.--';

      if (car.place === 1) {
        h.gap.textContent = 'LEAD';
        h.gap.classList.add('lead');
      } else {
        h.gap.textContent = `+${estGapSec.toFixed(2)}s`;
        h.gap.classList.remove('lead');
      }

      // Drive SVG arc tachometer & 5 shift-light LEDs
      const rpm = Math.max(0, Math.min(1, car.rpmNormalized));
      if (h.rpmArc) {
        h.rpmArc.setAttribute('stroke-dashoffset', String((1 - rpm) * TACHO_ARC_LEN));
        h.rpmArc.classList.toggle('redline', rpm > 0.87);
      }
      if (h.shiftLeds.length) {
        const thresholds = [0.58, 0.67, 0.76, 0.84, 0.91];
        const clsList = ['on-green', 'on-green', 'on-amber', 'on-amber', 'on-red'];
        for (let k = 0; k < h.shiftLeds.length; k++) {
          h.shiftLeds[k].className = rpm >= thresholds[k] ? clsList[k] : '';
        }
      }

      if (h.turbo) {
        h.turbo.style.width = `${Math.round(car.turboCharge * 100)}%`;
        h.turbo.classList.toggle('firing', car.turboActive);
      }
      if (h.hp) {
        const hpPct = Math.round(Math.max(0, 1.0 - car.damage) * 100);
        h.hp.style.width = `${hpPct}%`;
        h.hp.classList.toggle('warn', hpPct <= 60 && hpPct > 30);
        h.hp.classList.toggle('crit', hpPct <= 30);
      }
      if (h.flash) {
        if (car.crashFlashTimer > 0.02) {
          h.flash.className = 'damage-flash crash';
          h.flash.style.opacity = Math.min(1, car.crashFlashTimer * 1.8).toFixed(2);
        } else if (car.repairFlashTimer > 0.02) {
          h.flash.className = 'damage-flash repair';
          h.flash.style.opacity = Math.min(1, car.repairFlashTimer * 1.1).toFixed(2);
        } else {
          h.flash.className = 'damage-flash';
          h.flash.style.opacity = '0';
        }
      }

      if (car.turboActive) {
        h.drift.classList.add('active');
        h.drift.classList.remove('slipstream');
        h.drift.textContent = 'TURBO';
      } else if ((car.slipstream || 0) > 0.25) {
        h.drift.classList.add('active', 'slipstream');
        h.drift.textContent = 'SLIPSTREAM';
      } else {
        h.drift.classList.remove('slipstream');
        h.drift.classList.toggle('active', car.isDrifting || car.inputHandbrake);
        h.drift.textContent = car.inputHandbrake ? 'HANDBRAKE' : 'DRIFT';
      }

      if (h.hazard) {
        if (car.repairFlashTimer > 0.1) {
          h.hazard.textContent = 'REPAIRED';
          h.hazard.classList.remove('boost');
          h.hazard.classList.add('repair', 'active');
        } else if (car.oilSlipTimer > 0) {
          h.hazard.textContent = 'OIL SLICK';
          h.hazard.classList.remove('boost', 'repair');
          h.hazard.classList.add('active');
        } else if (car.padBoostTimer > 0) {
          h.hazard.textContent = 'BOOST PAD';
          h.hazard.classList.remove('repair');
          h.hazard.classList.add('boost', 'active');
        } else if (car.damage >= 0.45) {
          h.hazard.textContent = 'DAMAGED';
          h.hazard.classList.remove('boost', 'repair');
          h.hazard.classList.add('active');
        } else {
          h.hazard.classList.remove('active', 'boost', 'repair');
        }
      }
      h.wrong.classList.toggle('active', car.wrongWay);
      h.finish.classList.toggle('active', car.finished);
    }

    if (this.fpsEl) {
      this.fpsEl.textContent = `${Math.round(fps)} FPS · ${qualityLabel.toUpperCase()}`;
    }

    this._drawMinimap(cars);
  }

  _drawMinimap(cars) {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.beginPath();
    const sts = this.track.stations;
    for (let i = 0; i < sts.length; i += 3) {
      const pt = this._mapPt(sts[i].pos.x, sts[i].pos.z);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.78)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const s0 = this._mapPt(sts[0].pos.x, sts[0].pos.z);
    ctx.fillStyle = '#e8b85a';
    ctx.fillRect(s0.x - 4, s0.y - 2, 8, 4);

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
