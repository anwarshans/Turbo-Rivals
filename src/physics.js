import * as THREE from 'three';
import { PHYSICS_PARAMS, RACE_CONFIG } from './config.js';

export class CarPhysics {
  constructor(playerIndex, spec, track) {
    this.index = playerIndex;
    this.spec = spec;
    this.track = track;
    this.reset();
  }

  reset() {
    // Staggered side-by-side motorsport starting grid just behind the start/finish gantry
    const stStart = this.track.stations[this.track.samples - (this.index === 0 ? 3 : 4)];
    const latOffset = this.index === 0 ? -3.1 : 3.1;
    const startPos = stStart.pos.clone().addScaledVector(stStart.right, latOffset);

    this.x = startPos.x;
    this.y = startPos.y;
    this.z = startPos.z;
    this.yaw = Math.atan2(stStart.tangent.x, stStart.tangent.z);
    this.vx = 0;
    this.vz = 0;
    this.angularVel = 0;
    this.speed = 0;
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.pitch = 0;
    this.roll = 0;
    this.targetPitch = 0;
    this.targetRoll = 0;
    this.trackNormal = stStart.normal.clone();
    this.surface = 'asphalt';
    this.trackIdx = this.track.samples - (this.index === 0 ? 3 : 4);
    this.trackT = stStart.t;

    // Telemetry & FX signals
    this.gear = 1;
    this.manualGear = 1;
    this.transmission = this.transmission || 'auto';
    this.steerSensitivity = this.steerSensitivity || 1.0;
    this.reversing = false;
    this.driftAngleDeg = 0;
    this.distanceMeters = 0;
    this.topSpeedKmh = 0;
    this.rpmNormalized = 0.14;
    this.tireSlipIntensity = 0;
    this.isDrifting = false;
    this.inputThrottle = 0;
    this.prevThrottle = 0;
    this.prevGear = 1;
    this.backfireTimer = 0;
    this.inputBrake = 0;
    this.inputHandbrake = false;
    this.turboCharge = 1.0; // Start race with a full Turbo tank!
    this.turboActive = false;
    this.slipstream = 0; // 0..1 aerodynamic drafting behind another car
    this.oilSlipTimer = 0;
    this.padBoostTimer = 0;
    this.mudIntensity = 0;
    this.damage = 0.0; // 0 = pristine 100%, 1 = heavily damaged (persistent until repaired!)
    this.crashFlashTimer = 0;
    this.repairFlashTimer = 0;
    this.lastDamageSmokeTime = 0;
    this.showFrontView = false;
    this.wrongWay = false;
    this.impactShake = 0;
    this.lastSkidTime = 0;
    this.lastSmokeTime = 0;

    // Race progression (4 checkpoints prevent cheating)
    this.lap = 1;
    this.maxSector = 0;
    this.prevTrackT = stStart.t;
    this.totalProgress = -0.008 - this.index * 0.002;
    this.lapStartTime = 0;
    this.lastLapTime = 0;
    this.bestLapTime = Infinity;
    this.finished = false;
    this.finishTime = 0;
    this.dnf = false;
    this._notifiedFinish = false;
    this.place = this.index + 1;
  }

  applyDamage(amount, crashFX = null, audio = null) {
    if (typeof window !== 'undefined' && window.__noCarDamage) return;
    if (amount <= 0.01) return;
    this.damage = Math.min(1.0, this.damage + amount);
    this.crashFlashTimer = Math.max(this.crashFlashTimer, Math.min(0.85, 0.25 + amount * 1.6));
    this.impactShake = Math.max(this.impactShake, Math.min(1.0, 0.35 + amount * 1.8));
    if (crashFX) {
      crashFX.emitSparks(this.x, this.y, this.z, Math.min(1.0, amount * 2.8));
    }
    if (audio) {
      audio.playImpact(Math.min(1.0, 0.25 + amount * 2.2), this.index);
    }
  }

  repairCar(crashFX = null, audio = null) {
    const wasDamaged = this.damage > 0.02;
    this.damage = 0.0;
    this.crashFlashTimer = 0.0;
    this.repairFlashTimer = 1.25;
    this.padBoostTimer = Math.max(this.padBoostTimer, 1.15); // Snap right back up to racing speed!
    this.turboCharge = Math.min(1.0, this.turboCharge + 0.35);
    if (crashFX) crashFX.emitRepairBurst(this.x, this.y, this.z);
    if (audio && wasDamaged) {
      audio.playBeep(523.25, 0.12, 0.24);
      setTimeout(() => audio.playBeep(783.99, 0.16, 0.24), 80);
      setTimeout(() => audio.playBeep(1046.5, 0.26, 0.26), 160);
    } else if (audio) {
      audio.playBeep(880, 0.16, 0.2);
    }
  }

  shiftUp() {
    if (this.manualGear < 6) this.manualGear += 1;
  }

  shiftDown() {
    if (this.manualGear > 1) this.manualGear -= 1;
  }

  setTuning(tuning) {
    if (!tuning) return;
    this.spec = { ...this.spec, tuning: { ...tuning } };
  }

  /**
   * Computes aerodynamic drafting (slipstream) when tucked closely behind another car.
   */
  updateSlipstream(allCars, dt) {
    const speedAbs = Math.abs(this.forwardSpeed || 0);
    if (speedAbs < 32 || !Array.isArray(allCars) || allCars.length < 2) {
      this.slipstream = Math.max(0, this.slipstream - dt * 2.2);
      return;
    }
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    let found = false;
    for (let i = 0; i < allCars.length; i++) {
      const other = allCars[i];
      if (!other || other === this) continue;
      const dx = other.x - this.x;
      const dz = other.z - this.z;
      const fwdDist = dx * sinY + dz * cosY;
      if (fwdDist > 4.0 && fwdDist < 19.0) {
        const latDist = Math.abs(dx * cosY - dz * sinY);
        if (latDist < 2.6) {
          found = true;
          break;
        }
      }
    }
    if (found) {
      this.slipstream = Math.min(1.0, this.slipstream + dt * 1.15);
      this.turboCharge = Math.min(1.0, this.turboCharge + dt * 0.095 * this.slipstream);
    } else {
      this.slipstream = Math.max(0, this.slipstream - dt * 1.6);
    }
  }

  /**
   * Quick Reset-to-Track helper (T key / HUD button): centers car upright on track spline.
   */
  resetToTrack() {
    const st = this.track.stations[this.trackIdx] || this.track.stations[0];
    if (!st) return;
    this.x = st.pos.x;
    this.y = st.pos.y;
    this.z = st.pos.z;
    this.yaw = Math.atan2(st.tangent.x, st.tangent.z);
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.angularVel = 0;
    this.steerAngle = 0;
    this.pitch = 0;
    this.roll = 0;
    this.slipstream = 0;
    this.oilSlipTimer = 0;
    this.wrongWay = false;
  }

  update(dt, input, raceTime, {
    smokeSystem = null, crashFX = null, audio = null, weather = null,
    canMove = true, totalLaps = RACE_CONFIG.totalLaps, infiniteLaps = false,
  } = {}) {
    const P = PHYSICS_PARAMS;
    const cp = this.spec.physics || {};
    const tune = this.spec.tuning || {};
    const engLvl = tune.engine || 0;
    const tireLvl = tune.tires || 0;
    const brakeLvl = tune.brakes || 0;
    const nosLvl = tune.nitrous || 0;
    const carMass = cp.mass || P.mass;
    const carEnginePower = (cp.enginePower || P.enginePower) * (1.0 + engLvl * 0.08);
    // Safely cap tuned top speed at ~98 m/s (~352 km/h) so cars never tunnel barriers
    const carMaxSpeed = Math.min(98, (cp.maxSpeed || P.maxSpeed) * (1.0 + engLvl * 0.05));
    const carLatGrip = (cp.lateralGrip || P.lateralGrip) * (1.0 + tireLvl * 0.07);
    const carBrakeForce = P.brakeForce * (1.0 + brakeLvl * 0.10);
    const carOffroadDrag = cp.offroadDrag !== undefined ? cp.offroadDrag : P.offroadDrag;
    const nosDrainRate = 0.34 * Math.max(0.55, 1.0 - nosLvl * 0.12);
    const nosRefillMult = 1.0 + nosLvl * 0.14;
    const weatherGripMult = weather ? weather.gripMult : 1.0;
    const windForce = weather ? weather.windForce : 0.0;
    const throttle = canMove ? input.throttle : 0;
    const brake = canMove ? input.brake : 0;
    const steerInput = canMove ? (input.left - input.right) : 0; // +1 left (+yaw), -1 right (-yaw)
    const handbrake = canMove ? input.handbrake : false;
    const wantTurbo = canMove ? !!input.turbo : false;

    this.inputThrottle = throttle;
    this.inputBrake = brake;
    this.inputHandbrake = handbrake;
    this.impactShake = Math.max(0, this.impactShake - dt * 4.5);
    this.oilSlipTimer = Math.max(0, this.oilSlipTimer - dt);
    this.padBoostTimer = Math.max(0, this.padBoostTimer - dt);
    this.crashFlashTimer = Math.max(0, this.crashFlashTimer - dt);
    this.repairFlashTimer = Math.max(0, this.repairFlashTimer - dt);
    this.backfireTimer = Math.max(0, this.backfireTimer - dt);

    // Turbo consumption & recharge (drifting refills turbo faster!)
    if (wantTurbo && this.turboCharge > 0.04 && !handbrake) {
      this.turboActive = true;
      this.turboCharge = Math.max(0, this.turboCharge - dt * nosDrainRate);
    } else {
      this.turboActive = false;
      const refillRate = (this.isDrifting ? 0.22 : 0.075) * nosRefillMult;
      this.turboCharge = Math.min(1.0, this.turboCharge + dt * refillRate);
    }
    const isBoosted = this.turboActive || this.padBoostTimer > 0;

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    // Forward = (sinY, cosY), Right = (-cosY, sinY) matching Three.js +Z forward Y-rotation
    const fwdX = sinY;
    const fwdZ = cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    let fwdSpeed = this.vx * fwdX + this.vz * fwdZ;
    let latSpeed = this.vx * rightX + this.vz * rightZ;

    // Look up track surface
    const surf = this.track.getTrackSurface(this.x, this.z, this.trackIdx);
    this.trackIdx = surf.idx;
    this.surface = surf.surface;

    // Check wrong way against spline tangent
    const headingDot = fwdX * surf.tangent.x + fwdZ * surf.tangent.z;
    this.wrongWay = canMove && fwdSpeed > 3.0 && headingDot < -0.35;

    // Speed-sensitive steering response (crisp at apex, stable at 250 km/h)
    const speedAbs = Math.abs(fwdSpeed);
    const speedRatio = Math.min(1, speedAbs / P.maxSpeed);
    const sens = THREE.MathUtils.clamp(this.steerSensitivity || 1.0, 0.5, 1.6);
    const steerRate = THREE.MathUtils.lerp(P.steerSpeedLow, P.steerSpeedHigh, speedRatio) * sens;
    const maxAngle = THREE.MathUtils.lerp(P.steerMaxAngle, 0.24, speedRatio * 0.85);
    const targetSteer = Math.max(-1, Math.min(1, steerInput * sens)) * maxAngle;
    if (Math.abs(steerInput) > 0.01) {
      this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, targetSteer, Math.min(1, dt * steerRate * 3.8));
    } else {
      this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, 0, Math.min(1, dt * P.steerReturnRate));
    }

    // Longitudinal forces (drive, braking, reverse, aero drag, rolling resistance)
    let longAccel = 0;
    const onOffroad = surf.surface === 'offroad';
    const powerScale = onOffroad ? 0.68 : 1.0;

    // Damage permanently slows top speed & acceleration until hitting a Recovery Booster!
    const dmgSpeedMult = 1.0 - this.damage * 0.48; // 100% -> 52% top speed at max damage
    const dmgPowerMult = 1.0 - this.damage * 0.44;
    const effBaseMax = carMaxSpeed * dmgSpeedMult;

    if (throttle > 0.01 || isBoosted) {
      if (fwdSpeed < -1.0 && !isBoosted) {
        longAccel += (carBrakeForce / carMass) * throttle;
      } else {
        const effMax = isBoosted ? Math.min(98, Math.max(effBaseMax, carMaxSpeed * (this.repairFlashTimer > 0 ? 1.15 : 1.3 * dmgSpeedMult))) : effBaseMax;
        const sr = Math.min(1, speedAbs / Math.max(12, effMax));
        const torqueMult = Math.max(0.24, 1.0 - Math.pow(sr, 1.65) * 0.78);
        const drivePower = carEnginePower * (isBoosted ? 1.85 : dmgPowerMult);
        const driveIn = isBoosted ? 1.0 : throttle;
        longAccel += (drivePower / carMass) * torqueMult * driveIn * powerScale;
      }
    }

    if (brake > 0.01) {
      if (fwdSpeed > 1.2) {
        longAccel -= (carBrakeForce / carMass) * brake;
      } else {
        longAccel -= (carEnginePower * 0.52 / carMass) * brake;
      }
    }

    if (handbrake) {
      const sign = fwdSpeed >= 0 ? -1 : 1;
      longAccel += sign * (P.handbrakeForce / carMass) * Math.min(1, speedAbs / 3.0);
    }

    // Aerodynamic drag (+ slipstream drafting reduction up to -28%) + rolling resistance
    const slipDragMult = 1.0 - this.slipstream * 0.28;
    const drag = (P.dragCoeff * slipDragMult * fwdSpeed * Math.abs(fwdSpeed) + P.rollingResist * Math.sign(fwdSpeed)) / carMass;
    const extraDrag = onOffroad ? carOffroadDrag * fwdSpeed : 0;
    const slopeGravity = -surf.tangent.y * P.gravity * 0.38;

    const slipCapBoost = 1.0 + this.slipstream * 0.045;
    const topCap = Math.min(98, isBoosted
      ? Math.max(effBaseMax, carMaxSpeed * (this.repairFlashTimer > 0 ? 1.15 : 1.3 * dmgSpeedMult))
      : effBaseMax * slipCapBoost);
    fwdSpeed += (longAccel - drag - extraDrag + slopeGravity) * dt;
    fwdSpeed = THREE.MathUtils.clamp(fwdSpeed, -P.maxReverseSpeed, topCap);

    // Lateral grip affected by car class, handbrake, oil slick, AND weather (Rain/Snow/Wind)!
    let latGrip = carLatGrip * weatherGripMult;
    if (this.oilSlipTimer > 0) latGrip = 1.65;
    else if (onOffroad) latGrip = Math.max(4.5, P.lateralGripOffroad * weatherGripMult);
    else if (handbrake && speedAbs > 6.5) latGrip = P.lateralGripHandbrake * weatherGripMult;
    else if (surf.surface === 'kerb') latGrip *= 0.92;

    // Subtle lateral crosswind push during Wind weather
    if (windForce > 0.1 && speedAbs > 8.0) {
      latSpeed += Math.sin(performance.now() * 0.0011 + this.index) * windForce * (speedAbs / 55) * dt;
    }

    // Only flip to front-of-car view when the car is actually moving backward (not on brake tap!)
    this.showFrontView = canMove && fwdSpeed < -0.6;

    // Slight aero downforce increases high-speed cornering stability
    latGrip += speedRatio * speedRatio * P.downforceCoeff;

    // Turn angular velocity derived from steering angle + speed + handbrake kick
    const turnDir = fwdSpeed >= -0.2 ? 1 : -1;
    const turnSpeedFactor = Math.min(1.0, speedAbs / 5.5);
    const driftOversteer = handbrake && speedAbs > 7.5 && Math.abs(steerInput) > 0.05 ? 1.52 : 1.0;
    const desiredYawRate = this.steerAngle * 4.55 * turnSpeedFactor * driftOversteer * turnDir * (1.0 - speedRatio * 0.22);

    this.angularVel = THREE.MathUtils.lerp(
      this.angularVel,
      desiredYawRate,
      Math.min(1, dt * (handbrake ? 5.2 : 9.5))
    );
    this.yaw += this.angularVel * dt;

    // Lateral velocity decays according to tire grip (lower grip on handbrake creates silky controllable drift!)
    const dampedLat = latSpeed * Math.exp(-latGrip * dt);
    latSpeed = dampedLat;

    // Recompose world velocity using new heading (keeps forward momentum feeling weighty!)
    const nSin = Math.sin(this.yaw);
    const nCos = Math.cos(this.yaw);
    this.vx = nSin * fwdSpeed + nCos * latSpeed;
    this.vz = nCos * fwdSpeed - nSin * latSpeed;

    // Integrate position
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // Re-query surface after move & snap Y tightly to asphalt (zero floating on banked turns!)
    const postSurf = this.track.getTrackSurface(this.x, this.z, this.trackIdx);
    this.trackIdx = postSurf.idx;
    this.surface = postSurf.surface;
    this.mudIntensity = postSurf.surface === 'offroad'
      ? Math.min(1.0, Math.abs(fwdSpeed) / 22.0)
      : Math.max(0, this.mudIntensity - dt * 3.0);
    this.y = postSurf.y;
    this.trackNormal.lerp(postSurf.normal, Math.min(1, dt * 16)).normalize();

    // Subtle kerb rumble vibration for tactile weight
    let kerbBump = 0;
    if (postSurf.surface === 'kerb' && speedAbs > 8) {
      kerbBump = Math.sin(performance.now() * 0.055) * 0.025;
      this.impactShake = Math.max(this.impactShake, 0.12);
    }

    // Smooth barrier sliding collision (never gets stuck!)
    if (postSurf.absLat > postSurf.barrierLimit) {
      const sign = postSurf.lat >= 0 ? 1 : -1;
      const pen = postSurf.absLat - postSurf.barrierLimit;
      this.x -= postSurf.right.x * sign * pen;
      this.z -= postSurf.right.z * sign * pen;

      const velIntoWall = (this.vx * postSurf.right.x + this.vz * postSurf.right.z) * sign;
      if (velIntoWall > 0) {
        this.vx -= postSurf.right.x * sign * velIntoWall * 1.24;
        this.vz -= postSurf.right.z * sign * velIntoWall * 1.24;
        // Slight sliding friction along retaining wall
        this.vx *= 0.9;
        this.vz *= 0.9;
        const hitStrength = Math.min(1, velIntoWall / 22);
        if (hitStrength > 0.12) {
          this.applyDamage(hitStrength * 0.34, crashFX, audio);
        }
      }
    }

    // Update scalar speeds & telemetry
    this.forwardSpeed = fwdSpeed;
    this.lateralSpeed = latSpeed;
    this.speed = Math.hypot(this.vx, this.vz) * (fwdSpeed >= -0.2 ? 1 : -1);
    this.reversing = fwdSpeed < -0.5;
    this.distanceMeters += Math.abs(this.speed) * dt;
    const spdKmh = Math.abs(this.speed) * 3.6;
    if (spdKmh > this.topSpeedKmh) this.topSpeedKmh = spdKmh;
    this.driftAngleDeg = speedAbs > 4.0 ? Math.abs(Math.atan2(latSpeed, Math.max(1.0, speedAbs)) * 57.2958) : 0;
    this.wheelSpin = fwdSpeed / 0.37;

    // Automatic or Manual 6-speed gearbox & RPM calculation
    const ratios = P.gearRatios;
    let g = 1;
    if (this.transmission === 'manual') {
      g = Math.max(1, Math.min(6, this.manualGear));
      // Subtle rev-limit speed cap if staying in too low a manual gear
      const gCap = ratios[g] ? ratios[g] * 1.12 : carMaxSpeed;
      if (fwdSpeed > gCap && !isBoosted) fwdSpeed = THREE.MathUtils.lerp(fwdSpeed, gCap, Math.min(1, dt * 6));
    } else {
      for (let i = 1; i < ratios.length - 1; i++) {
        if (speedAbs > ratios[i]) g = i + 1;
      }
    }
    this.gear = this.reversing ? 'R' : g;
    // Detect gear upshift, downshift OR high-RPM throttle lift-off -> mechanical shift clunk + exhaust blast!
    const upshift = typeof this.gear === 'number' && typeof this.prevGear === 'number' && this.gear > this.prevGear && speedAbs > 5;
    const downshift = typeof this.gear === 'number' && typeof this.prevGear === 'number' && this.gear < this.prevGear && speedAbs > 6;
    const liftOff = this.prevThrottle > 0.65 && throttle < 0.22 && this.rpmNormalized > 0.64 && speedAbs > 16;
    if ((upshift || downshift) && audio && audio.playGearShift) {
      audio.playGearShift(this.index, upshift);
    }
    if ((upshift || liftOff) && this.backfireTimer <= 0) {
      this.backfireTimer = upshift ? 0.14 : 0.11;
      if (audio) {
        const cid = this.spec ? this.spec.id : '';
        audio.playBackfire(this.index, upshift ? 0.96 : 0.72, cid);
        if (upshift) audio.playTurboBlowOff(this.index, 0.92, cid);
      }
      if (smokeSystem) {
        smokeSystem.emit({
          x: this.x - nSin * 2.52,
          y: postSurf.y + 0.52,
          z: this.z - nCos * 2.52,
          vx: -nSin * 5.0,
          vy: 0.45,
          vz: -nCos * 5.0,
          size: 0.42,
          life: 0.28,
          opacity: 0.26,
          kind: 1,
        });
      }
    }
    this.prevGear = this.gear;
    this.prevThrottle = throttle;
    const gMin = ratios[Math.max(0, g - 1)] || 0;
    const gMax = ratios[g] || 76;
    const gearNorm = THREE.MathUtils.clamp((speedAbs - gMin) / Math.max(6, gMax - gMin), 0, 1);
    this.rpmNormalized = THREE.MathUtils.lerp(
      this.rpmNormalized,
      Math.max(0.14, 0.24 + gearNorm * 0.74 + (throttle > 0.1 && speedAbs < 2 ? 0.32 : 0)),
      Math.min(1, dt * 10)
    );

    // Weight transfer chassis pitch & roll
    this.targetPitch = THREE.MathUtils.clamp(-longAccel * 0.0042 + kerbBump, -0.07, 0.065);
    this.targetRoll = THREE.MathUtils.clamp(latSpeed * 0.0065 + this.angularVel * speedRatio * 0.068, -0.1, 0.1);
    this.pitch = THREE.MathUtils.lerp(this.pitch, this.targetPitch, Math.min(1, dt * 8.5));
    this.roll = THREE.MathUtils.lerp(this.roll, this.targetRoll, Math.min(1, dt * 8.5));

    // Tire slip / drift intensity -> Volumetric Tire Smoke + Skid Marks
    const slipRatio = Math.abs(latSpeed) / Math.max(5.5, speedAbs * 0.45);
    const brakingSkid = (brake > 0.7 && speedAbs > 16) ? 0.55 : 0;
    const handbrakeSkid = (handbrake && speedAbs > 5.0) ? 0.85 : 0;
    this.tireSlipIntensity = THREE.MathUtils.clamp(Math.max(slipRatio * 0.85, brakingSkid, handbrakeSkid), 0, 1);
    this.isDrifting = this.tireSlipIntensity > 0.34 && speedAbs > 7.5;

    const now = performance.now() * 0.001;
    if (this.tireSlipIntensity > 0.24 && speedAbs > 4.0) {
      // Lay rubber skid marks under rear tires
      if (now - this.lastSkidTime > 0.032) {
        this.lastSkidTime = now;
        for (const side of [-0.94, 0.94]) {
          const rx = this.x - nSin * 1.32 + nCos * side;
          const rz = this.z - nCos * 1.32 - nSin * side;
          this.track.addSkidMark(rx, postSurf.y, rz, this.yaw, postSurf.normal);
        }
      }
      // Emit thick volumetric tire smoke!
      if (smokeSystem && now - this.lastSmokeTime > 0.024) {
        this.lastSmokeTime = now;
        for (const side of [-0.96, 0.96]) {
          const rx = this.x - nSin * 1.4 + nCos * side;
          const rz = this.z - nCos * 1.4 - nSin * side;
          smokeSystem.emit({
            x: rx,
            y: postSurf.y + 0.24,
            z: rz,
            vx: -this.vx * 0.14,
            vy: 0.7 + this.tireSlipIntensity * 1.35,
            vz: -this.vz * 0.14,
            size: 0.75 + this.tireSlipIntensity * 0.78,
            life: 0.95 + this.tireSlipIntensity * 0.65,
            opacity: 0.28 + this.tireSlipIntensity * 0.32,
            kind: onOffroad ? 2 : 0,
          });
        }
      }
    } else if (smokeSystem && onOffroad && speedAbs > 8.0 && now - this.lastSmokeTime > 0.05) {
      this.lastSmokeTime = now;
      smokeSystem.emit({
        x: this.x - nSin * 1.8,
        y: postSurf.y + 0.22,
        z: this.z - nCos * 1.8,
        vx: -this.vx * 0.1,
        vy: 0.9,
        vz: -this.vz * 0.1,
        size: 1.0,
        life: 0.85,
        opacity: 0.28,
        kind: 2,
      });
    }

    // Subtle wispy dark engine smoke from hood when damaged (never blocks windshield view!)
    if (smokeSystem && this.damage > 0.30 && now - this.lastDamageSmokeTime > (0.18 - this.damage * 0.08)) {
      this.lastDamageSmokeTime = now;
      smokeSystem.emit({
        x: this.x + nSin * 1.65 + (Math.random() - 0.5) * 0.35,
        y: postSurf.y + 0.92,
        z: this.z + nCos * 1.65 + (Math.random() - 0.5) * 0.35,
        vx: -this.vx * 0.25 + nCos * 0.65,
        vy: 1.85 + this.damage * 1.4,
        vz: -this.vz * 0.25 - nSin * 0.65,
        size: 0.28 + this.damage * 0.36,
        life: 0.58 + this.damage * 0.28,
        opacity: 0.14 + this.damage * 0.16,
        kind: 2,
      });
    }

    // Exhaust wisps (extra bright boost plume during Turbo!)
    if (smokeSystem && (isBoosted || (throttle > 0.8 && speedAbs > 10)) && Math.random() < dt * (isBoosted ? 26 : 10)) {
      smokeSystem.emit({
        x: this.x - nSin * 2.55,
        y: postSurf.y + 0.50,
        z: this.z - nCos * 2.55,
        vx: -nSin * (isBoosted ? 8.0 : 4.0),
        vy: 0.35,
        vz: -nCos * (isBoosted ? 8.0 : 4.0),
        size: isBoosted ? 0.58 : 0.38,
        life: isBoosted ? 0.36 : 0.42,
        opacity: isBoosted ? 0.38 : 0.2,
        kind: 1,
      });
    }

    // --- LAP & CHECKPOINT PROGRESSION ---
    if (canMove && !this.finished && !this.dnf) {
      const currT = postSurf.t;
      // Advance sectors monotonically (0 -> 0.25 -> 0.5 -> 0.75)
      if (currT > 0.15 && currT < 0.4 && this.maxSector === 0) this.maxSector = 1;
      if (currT > 0.4 && currT < 0.65 && this.maxSector === 1) this.maxSector = 2;
      if (currT > 0.65 && currT < 0.92 && this.maxSector === 2) this.maxSector = 3;

      // Start/finish line crossing detection (wrap from > 0.88 to < 0.12)
      if (this.prevTrackT > 0.85 && currT < 0.15 && this.maxSector >= 3) {
        const lapTime = raceTime - this.lapStartTime;
        if (lapTime > 4.0) {
          this.lastLapTime = lapTime;
          if (lapTime < this.bestLapTime) this.bestLapTime = lapTime;
        }
        this.lapStartTime = raceTime;
        this.maxSector = 0;

        if (!infiniteLaps && this.lap >= totalLaps) {
          this.finished = true;
          this.finishTime = raceTime;
          if (audio) audio.playLapChime(true);
        } else {
          this.lap += 1;
          if (audio) audio.playLapChime(false);
        }
      }
      this.prevTrackT = currT;
      this.trackT = currT;

      // Smooth continuous total race progress for accurate 1ST / 2ND & gap calculation
      const adjustedT = currT > 0.85 && this.maxSector === 0 ? currT - 1.0 : currT;
      this.totalProgress = (this.lap - 1) + adjustedT;
    }
  }

  /**
   * Resolves car-to-car elastic + friction collision between Player 1 and Player 2.
   */
  static resolveCarCollision(a, b, audio = null, crashFX = null) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dz);
    const minDist = PHYSICS_PARAMS.carRadius * 2.02;
    if (dist < 0.001 || dist >= minDist) return;

    const nx = dx / dist;
    const nz = dz / dist;
    const overlap = minDist - dist;

    // Separate cars cleanly
    a.x -= nx * overlap * 0.5;
    a.z -= nz * overlap * 0.5;
    b.x += nx * overlap * 0.5;
    b.z += nz * overlap * 0.5;

    // Relative velocity along collision normal
    const rvx = b.vx - a.vx;
    const rvz = b.vz - a.vz;
    const velAlongNormal = rvx * nx + rvz * nz;
    if (velAlongNormal > 0) return;

    const restitution = 0.38;
    const impulse = -(1 + restitution) * velAlongNormal * 0.5;

    a.vx -= nx * impulse;
    a.vz -= nz * impulse;
    b.vx += nx * impulse;
    b.vz += nz * impulse;

    // Subtle angular knock from glancing blow + real damage + metallic crash sparks!
    const knock = Math.min(1.0, Math.abs(impulse) / 14.0);
    a.angularVel += (Math.random() - 0.5) * knock * 0.9;
    b.angularVel += (Math.random() - 0.5) * knock * 0.9;

    if (knock > 0.08) {
      const dmg = knock * 0.28;
      a.applyDamage(dmg, crashFX, audio);
      b.applyDamage(dmg, crashFX, null);
    }
  }
}
