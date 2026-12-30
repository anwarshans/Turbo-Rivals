import * as THREE from 'three';

export const CAMERA_MODES = ['chase', 'far', 'hood', 'bumper', 'cockpit', 'cinematic'];
export const CAMERA_MODE_LABELS = {
  chase: 'CHASE',
  far: 'WIDE',
  hood: 'HOOD',
  bumper: 'BUMPER',
  cockpit: 'COCKPIT',
  cinematic: 'CINEMATIC',
};

/**
 * Multi-Mode Motorsport Camera Rig:
 * Supports Chase, Wide Chase, Hood, Front Bumper, First-Person Cockpit, Cinematic Broadcast,
 * and smooth Rear-View Look-Back with adjustable sensitivity and anti-sickness damping.
 */
export class RaceCamera {
  constructor(aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.25, 1400);
    this.mode = 'chase';
    this.sensitivity = 1.0;
    this.lookBack = false;
    this.currentPos = new THREE.Vector3(0, 6, -160);
    this.currentLook = new THREE.Vector3(0, 3, -150);
    this.currentFov = 62;
    this.camYaw = Math.PI / 2;
    this.cinematicTime = 0;
    this.initialized = false;
  }

  setMode(mode) {
    if (CAMERA_MODES.includes(mode)) this.mode = mode;
    return this.mode;
  }

  cycleMode() {
    const idx = CAMERA_MODES.indexOf(this.mode);
    this.mode = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    return this.mode;
  }

  getModeLabel() {
    return CAMERA_MODE_LABELS[this.mode] || 'CHASE';
  }

  setSensitivity(s) {
    this.sensitivity = THREE.MathUtils.clamp(Number(s) || 1.0, 0.3, 1.5);
  }

  snapToCar(car) {
    const sinY = Math.sin(car.yaw);
    const cosY = Math.cos(car.yaw);
    this.camYaw = car.yaw;
    this.currentPos.set(car.x - sinY * 8.6, car.y + 3.45, car.z - cosY * 8.6);
    this.currentLook.set(car.x + sinY * 8.5, car.y + 1.35, car.z + cosY * 8.5);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
    this.initialized = true;
  }

  updateFollow(car, dt, aspect) {
    if (Math.abs(this.camera.aspect - aspect) > 0.002) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
    if (!this.initialized) {
      this.snapToCar(car);
      return;
    }

    this.cinematicTime += dt;
    const speedNorm = Math.min(1.25, Math.abs(car.speed) / 72);
    const boostKick = (car.turboActive || car.padBoostTimer > 0) ? 1.0 : 0.0;
    const fSin = Math.sin(car.yaw);
    const fCos = Math.cos(car.yaw);
    const rSin = Math.cos(car.yaw);
    const rCos = -Math.sin(car.yaw);

    // Smooth angle wrap lerp so drifting swings tail cleanly in view
    let diff = car.yaw - this.camYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const yawDamp = (car.isDrifting ? 4.4 : 7.8) * (0.7 + 0.3 * this.sensitivity);
    this.camYaw += diff * Math.min(1, dt * yawDamp);

    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const baseFov = aspect < 1.05 ? 70 : 60;
    let targetFov = baseFov + speedNorm * 13.0 + boostKick * 8.5;
    let desiredPos;
    let desiredLook;
    let lerpPosRate = 11.5 * (0.7 + 0.3 * this.sensitivity);
    let lerpLookRate = 14.5;
    let shakeScale = 0.28 * this.sensitivity;

    if (this.lookBack || car.showFrontView) {
      desiredPos = new THREE.Vector3(car.x + fSin * 7.6, car.y + 2.55, car.z + fCos * 7.6);
      desiredLook = new THREE.Vector3(car.x - fSin * 5.0, car.y + 0.95, car.z - fCos * 5.0);
      lerpPosRate = 18;
      lerpLookRate = 20;
    } else if (this.mode === 'hood') {
      desiredPos = new THREE.Vector3(car.x + fSin * 0.85, car.y + 1.18, car.z + fCos * 0.85);
      desiredLook = new THREE.Vector3(car.x + fSin * 18.0, car.y + 0.88, car.z + fCos * 18.0);
      targetFov = baseFov + 4 + speedNorm * 12 + boostKick * 7;
      lerpPosRate = 36;
      lerpLookRate = 38;
      shakeScale = 0.14 * this.sensitivity;
    } else if (this.mode === 'bumper') {
      desiredPos = new THREE.Vector3(car.x + fSin * 2.38, car.y + 0.56, car.z + fCos * 2.38);
      desiredLook = new THREE.Vector3(car.x + fSin * 22.0, car.y + 0.52, car.z + fCos * 22.0);
      targetFov = baseFov + 10 + speedNorm * 15 + boostKick * 9;
      lerpPosRate = 40;
      lerpLookRate = 42;
      shakeScale = 0.16 * this.sensitivity;
    } else if (this.mode === 'cockpit') {
      // Driver eye position (LHD offset +0.32m left of centerline looking past rotating wheel!)
      desiredPos = new THREE.Vector3(
        car.x + fSin * 0.08 + rSin * 0.30,
        car.y + 1.07,
        car.z + fCos * 0.08 + rCos * 0.30
      );
      desiredLook = new THREE.Vector3(
        car.x + fSin * 18.0 + rSin * 0.24,
        car.y + 0.94,
        car.z + fCos * 18.0 + rCos * 0.24
      );
      targetFov = baseFov + 6 + speedNorm * 9 + boostKick * 5;
      lerpPosRate = 42;
      lerpLookRate = 42;
      shakeScale = 0.08 * this.sensitivity;
    } else if (this.mode === 'far') {
      const dist = 11.4 + speedNorm * 2.4 + boostKick * 1.1;
      const height = 4.35 + speedNorm * 0.55;
      desiredPos = new THREE.Vector3(car.x - sinY * dist, car.y + height, car.z - cosY * dist);
      desiredLook = new THREE.Vector3(car.x + fSin * 12.0, car.y + 1.35, car.z + fCos * 12.0);
    } else if (this.mode === 'cinematic') {
      const swayAng = Math.sin(this.cinematicTime * 0.42) * 0.55;
      const cYaw = this.camYaw + swayAng;
      const dist = 9.2 + Math.sin(this.cinematicTime * 0.27) * 1.8;
      const height = 1.9 + Math.cos(this.cinematicTime * 0.34) * 0.8 + 0.6;
      desiredPos = new THREE.Vector3(car.x - Math.sin(cYaw) * dist, car.y + height, car.z - Math.cos(cYaw) * dist);
      desiredLook = new THREE.Vector3(car.x + fSin * 5.0, car.y + 0.95, car.z + fCos * 5.0);
      lerpPosRate = 4.5;
      lerpLookRate = 6.5;
      shakeScale = 0.06 * this.sensitivity;
      targetFov = 50 + speedNorm * 10;
    } else {
      // Classic dynamic Chase Camera
      const dist = 8.4 + speedNorm * 1.9 + boostKick * 0.9;
      const height = 3.25 + speedNorm * 0.42;
      desiredPos = new THREE.Vector3(car.x - sinY * dist, car.y + height, car.z - cosY * dist);
      desiredLook = new THREE.Vector3(car.x + fSin * 10.5, car.y + 1.25, car.z + fCos * 10.5);
    }

    if (this.mode === 'hood' || this.mode === 'bumper' || this.mode === 'cockpit') {
      this.currentPos.copy(desiredPos);
      this.currentLook.copy(desiredLook);
    } else {
      this.currentPos.lerp(desiredPos, Math.min(1, dt * lerpPosRate));
      this.currentLook.lerp(desiredLook, Math.min(1, dt * lerpLookRate));
    }

    this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, Math.min(1, dt * 6.0));
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    const shakeAmt = Math.max(car.impactShake * shakeScale, boostKick * 0.045 * this.sensitivity);
    const sx = shakeAmt > 0.005 ? (Math.random() - 0.5) * shakeAmt : 0;
    const sy = shakeAmt > 0.005 ? (Math.random() - 0.5) * shakeAmt : 0;

    this.camera.position.set(this.currentPos.x + sx, this.currentPos.y + sy, this.currentPos.z);
    this.camera.lookAt(this.currentLook);
  }

  updateOrbit(targetPos, time, radius, height, speed, aspect, phaseOffset = 0) {
    if (Math.abs(this.camera.aspect - aspect) > 0.002) {
      this.camera.aspect = aspect;
    }
    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();

    const ang = time * speed + phaseOffset;
    const cx = targetPos.x + Math.cos(ang) * radius;
    const cz = targetPos.z + Math.sin(ang) * radius;
    const cy = targetPos.y + height + Math.sin(time * 0.6 + phaseOffset) * 0.7;

    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(targetPos.x, targetPos.y + 1.15, targetPos.z);
  }
}
