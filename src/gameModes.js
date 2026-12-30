/**
 * Modular Game Mode Controller supporting:
 *   - race:       Standard lap race (1P vs AI or 2P split-screen)
 *   - timetrial:  Hotlap session with Gold / Silver / Bronze targets
 *   - drift:      90s Drift Challenge with continuous angle/speed combo scoring
 *   - checkpoint: Checkpoint Rush with glowing gates & time extensions
 *   - traffic:    90s Traffic Dodge with near-miss streak multipliers
 *   - freedrive:  Relaxed open driving with distance-based credits
 */
export class GameModeController {
  constructor(track) {
    this.track = track;
    this.mode = 'race';
    this.reset('race');
  }

  setTrack(newTrack) {
    if (!newTrack) return;
    this.track = newTrack;
  }

  reset(mode = 'race') {
    this.mode = mode;
    this.timeLeft = mode === 'checkpoint' ? 26 : (mode === 'drift' || mode === 'traffic' ? 90 : 0);
    this.finished = false;
    this.finishReason = '';
    this.driftTotal = 0;
    this.driftPending = 0;
    this.driftCombo = 1;
    this.driftIdleTimer = 0;
    this.prevDamage = 0;
    this.checkpointsCleared = 0;
    this.checkpointIdx = 46;
    this.nearMisses = 0;
    this.nearMissStreak = 0;
    this.nearMissTimer = 0;
    this.badgeText = '';
    this.badgeSub = '';
  }

  update(dt, car, trafficSystem, { onCheckpoint = null, onNearMiss = null, onFinish = null } = {}) {
    if (!car || this.finished) return;

    const speedKmh = Math.abs(car.speed) * 3.6;

    if (this.mode === 'drift') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      const crashing = car.damage > this.prevDamage + 0.05;
      this.prevDamage = car.damage;
      if (crashing && this.driftPending > 0) {
        this.driftPending = 0;
        this.driftCombo = 1;
        this.driftIdleTimer = 0;
      } else if (car.isDrifting && speedKmh > 38 && car.driftAngleDeg > 8) {
        const gain = (speedKmh * 0.45 + car.driftAngleDeg * 2.1) * dt * 2.2;
        this.driftPending += gain;
        this.driftIdleTimer = 1.65;
        this.driftCombo = Math.min(5, 1 + Math.floor(this.driftPending / 650));
      } else if (this.driftPending > 0) {
        this.driftIdleTimer -= dt;
        if (this.driftIdleTimer <= 0) {
          this.driftTotal += Math.round(this.driftPending * this.driftCombo);
          this.driftPending = 0;
          this.driftCombo = 1;
        }
      }
      const liveTotal = Math.round(this.driftTotal + this.driftPending * this.driftCombo);
      this.badgeText = `${liveTotal.toLocaleString()} PTS`;
      this.badgeSub = this.driftPending > 20
        ? `BANKING +${Math.round(this.driftPending)} ×${this.driftCombo} · ${Math.ceil(this.timeLeft)}s`
        : `TIME ${Math.ceil(this.timeLeft)}s`;

      if (this.timeLeft <= 0) {
        this.driftTotal += Math.round(this.driftPending * this.driftCombo);
        this.driftPending = 0;
        this.finished = true;
        this.finishReason = 'DRIFT COMPLETE';
        if (onFinish) onFinish(this.buildSummary(car));
      }
    } else if (this.mode === 'checkpoint') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      const st = this.track.stations[this.checkpointIdx];
      if (st) {
        const dist = Math.hypot(car.x - st.pos.x, car.z - st.pos.z);
        if (dist < 11.5) {
          this.checkpointsCleared += 1;
          this.timeLeft = Math.min(45, this.timeLeft + 11.0);
          this.checkpointIdx = (this.checkpointIdx + 52) % this.track.samples;
          if (onCheckpoint) onCheckpoint(this.checkpointIdx, this.checkpointsCleared);
        }
      }
      this.badgeText = `${this.timeLeft.toFixed(1)}s`;
      this.badgeSub = `GATES ${this.checkpointsCleared}`;

      if (this.timeLeft <= 0) {
        this.finished = true;
        this.finishReason = 'TIME UP';
        if (onFinish) onFinish(this.buildSummary(car));
      }
    } else if (this.mode === 'traffic') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      this.nearMissTimer = Math.max(0, this.nearMissTimer - dt);
      if (this.nearMissTimer <= 0) this.nearMissStreak = 0;

      if (trafficSystem) {
        const hitNearMiss = trafficSystem.checkPlayerNearMiss(car);
        if (hitNearMiss) {
          this.nearMisses += 1;
          this.nearMissStreak += 1;
          this.nearMissTimer = 4.0;
          if (onNearMiss) onNearMiss(this.nearMisses, this.nearMissStreak);
        }
      }
      this.badgeText = `${this.nearMisses} NEAR-MISS`;
      this.badgeSub = this.nearMissStreak > 1
        ? `STREAK ×${this.nearMissStreak} · ${Math.ceil(this.timeLeft)}s`
        : `TIME ${Math.ceil(this.timeLeft)}s`;

      if (this.timeLeft <= 0) {
        this.finished = true;
        this.finishReason = 'TRAFFIC COMPLETE';
        if (onFinish) onFinish(this.buildSummary(car));
      }
    } else if (this.mode === 'timetrial') {
      const best = car.bestLapTime;
      let medal = 'TARGET 1:35';
      if (Number.isFinite(best)) {
        if (best <= 66) medal = 'GOLD MEDAL';
        else if (best <= 78) medal = 'SILVER MEDAL';
        else if (best <= 95) medal = 'BRONZE MEDAL';
        else medal = 'KEEP PUSHING';
      }
      this.badgeText = medal;
      this.badgeSub = Number.isFinite(best) ? `BEST ${best.toFixed(2)}s` : 'HOTLAP ACTIVE';
    } else if (this.mode === 'freedrive') {
      this.badgeText = 'FREE DRIVE';
      this.badgeSub = `${(car.distanceMeters / 1000).toFixed(2)} KM`;
    } else {
      this.badgeText = '';
      this.badgeSub = '';
    }
  }

  buildSummary(car, won = false) {
    const distKm = (car?.distanceMeters || 0) / 1000;
    let creditsEarned = Math.round(distKm * 60);
    if (this.mode === 'race') {
      const place = car?.place || 2;
      creditsEarned += place === 1 ? 1000 : (place === 2 ? 600 : 350);
    } else if (this.mode === 'timetrial') {
      const best = car?.bestLapTime ?? Infinity;
      creditsEarned += best <= 66 ? 1200 : (best <= 78 ? 800 : (best <= 95 ? 450 : 200));
    } else if (this.mode === 'drift') {
      creditsEarned += Math.min(1800, Math.round(this.driftTotal * 0.16));
    } else if (this.mode === 'checkpoint') {
      creditsEarned += this.checkpointsCleared * 150;
    } else if (this.mode === 'traffic') {
      creditsEarned += this.nearMisses * 140;
    } else {
      creditsEarned += 150;
    }

    return {
      mode: this.mode,
      won,
      distanceKm: distKm,
      topSpeedKmh: car?.topSpeedKmh || 0,
      bestLapSec: car?.bestLapTime ?? Infinity,
      driftScore: Math.round(this.driftTotal),
      nearMisses: this.nearMisses,
      checkpoints: this.checkpointsCleared,
      creditsEarned,
    };
  }
}
