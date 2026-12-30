import { RACE_CONFIG } from './config.js';

export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '--:--.--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec - Math.floor(sec)) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export class HudManager {
  constructor(track) {
    this.track = track;
    this.players = [
      this._bindPlayer(0),
      this._bindPlayer(1),
    ];
    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;
    this.fpsEl = document.getElementById('fps-badge');
    this.countdownEl = document.getElementById('countdown-banner');
    this._precomputeMinimap();
  }

  _bindPlayer(i) {
    const p = `p${i + 1}`;
    return {
      pos: document.getElementById(`${p}-pos`),
      lap: document.getElementById(`${p}-lap`),
      gap: document.getElementById(`${p}-gap`),
      timer: document.getElementById(`${p}-timer`),
      best: document.getElementById(`${p}-best`),
      speed: document.getElementById(`${p}-speed`),
      gear: document.getElementById(`${p}-gear`),
      rpm: document.getElementById(`${p}-rpm`),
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
    const w = this.minimapCanvas ? this.minimapCanvas.width : 150;
    const h = this.minimapCanvas ? this.minimapCanvas.height : 120;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    this.mmScale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    this.mmOffX = (w - spanX * this.mmScale) * 0.5;
    this.mmOffY = (h - spanZ * this.mmScale) * 0.5;
  }

  _mapPt(x, z) {
    return {
      x: (x - this.mmBounds.minX) * this.mmScale + this.mmOffX,
      y: (z - this.mmBounds.minZ) * this.mmScale + this.mmOffY,
    };
  }

  update(cars, raceTime, fps, qualityLabel, totalLaps = RACE_CONFIG.totalLaps, humanCount = 2) {
    // Rank ALL cars (players + NPCs) cleanly by total race progress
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

      const kmh = Math.round(Math.abs(car.speed) * 3.6);
      h.speed.textContent = kmh;
      h.gear.textContent = car.gear;
      h.pos.textContent = ordinals[car.place - 1] || `${car.place}TH`;
      h.pos.classList.toggle('first', car.place === 1);
      h.lap.textContent = `${Math.min(car.lap, totalLaps)}/${totalLaps}`;
      h.timer.textContent = formatTime(car.finished ? car.finishTime : raceTime);
      h.best.textContent = Number.isFinite(car.bestLapTime) ? formatTime(car.bestLapTime) : '--:--.--';

      if (car.place === 1) {
        h.gap.textContent = estGapSec < 0.05 ? 'LEAD' : 'LEAD';
        h.gap.classList.add('lead');
      } else {
        h.gap.textContent = `+${estGapSec.toFixed(2)}s`;
        h.gap.classList.remove('lead');
      }

      if (h.rpm) {
        h.rpm.style.width = `${Math.round(Math.min(1, car.rpmNormalized) * 100)}%`;
        h.rpm.classList.toggle('redline', car.rpmNormalized > 0.86);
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
        h.drift.textContent = 'TURBO!';
      } else {
        h.drift.classList.toggle('active', car.isDrifting || car.inputHandbrake);
        h.drift.textContent = car.inputHandbrake ? 'HANDBRAKE' : 'DRIFT';
      }

      if (h.hazard) {
        if (car.repairFlashTimer > 0.1) {
          h.hazard.textContent = 'REPAIRED! FULL SPEED';
          h.hazard.classList.remove('boost');
          h.hazard.classList.add('repair', 'active');
        } else if (car.oilSlipTimer > 0) {
          h.hazard.textContent = 'OIL SLICK!';
          h.hazard.classList.remove('boost', 'repair');
          h.hazard.classList.add('active');
        } else if (car.padBoostTimer > 0) {
          h.hazard.textContent = 'SPEED BOOST!';
          h.hazard.classList.remove('repair');
          h.hazard.classList.add('boost', 'active');
        } else if (car.damage >= 0.45) {
          h.hazard.textContent = 'DAMAGED! FIND REPAIR +';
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

    // Subtle track silhouette
    ctx.beginPath();
    const sts = this.track.stations;
    for (let i = 0; i < sts.length; i += 3) {
      const pt = this._mapPt(sts[i].pos.x, sts[i].pos.z);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Start line marker
    const s0 = this._mapPt(sts[0].pos.x, sts[0].pos.z);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(s0.x - 4, s0.y - 2, 8, 4);

    // Draw all cars (NPCs first, then human players on top for instant readability)
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      const pt = this._mapPt(c.x, c.z);
      const isHuman = i < 2 && c.isHuman !== false;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isHuman ? 5.2 : 3.8, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? '#ff3b30' : (isHuman ? '#00a2ff' : '#ffd23f');
      ctx.fill();
      ctx.lineWidth = isHuman ? 1.6 : 1.0;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
  }

  setCountdown(text, cls = '') {
    if (!this.countdownEl) return;
    if (!text) {
      this.countdownEl.classList.remove('active', 'go');
      return;
    }
    this.countdownEl.textContent = text;
    this.countdownEl.className = `countdown-banner active ${cls}`;
  }
}
