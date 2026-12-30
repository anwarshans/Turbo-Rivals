import * as THREE from 'three';

/**
 * Dynamic split-screen chase camera rig:
 * - Smooth spring-damped follow behind the car with subtle drift swing lag
 * - Speed-proportional FOV boost for exhilarating sense of pace
 * - Impact/kerb micro-shake
 * - Cinematic orbiting mode for Start Screen & Winner Screen
 */
export class RaceCamera {
  constructor(aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.35, 1400);
    this.currentPos = new THREE.Vector3(0, 6, -160);
    this.currentLook = new THREE.Vector3(0, 3, -150);
    this.currentFov = 62;
    this.camYaw = Math.PI / 2;
    this.initialized = false;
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

    // Smooth angle wrap lerp so drifting swings the tail visibly in frame!
    let diff = car.yaw - this.camYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.camYaw += diff * Math.min(1, dt * (car.isDrifting ? 4.4 : 7.8));

    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const speedNorm = Math.min(1.25, Math.abs(car.speed) / 72);
    const boostKick = (car.turboActive || car.padBoostTimer > 0) ? 1.0 : 0.0;

    // Flip smoothly to front-facing camera looking straight back at the car's nose when pressing Back/Reverse!
    let desiredPos, desiredLook;
    if (car.showFrontView) {
      const fSin = Math.sin(car.yaw);
      const fCos = Math.cos(car.yaw);
      desiredPos = new THREE.Vector3(car.x + fSin * 7.6, car.y + 2.55, car.z + fCos * 7.6);
      desiredLook = new THREE.Vector3(car.x - fSin * 4.0, car.y + 0.95, car.z - fCos * 4.0);
    } else {
      const dist = 8.4 + speedNorm * 1.9 + boostKick * 0.9;
      const height = 3.25 + speedNorm * 0.42;
      desiredPos = new THREE.Vector3(car.x - sinY * dist, car.y + height, car.z - cosY * dist);
      desiredLook = new THREE.Vector3(car.x + Math.sin(car.yaw) * 10.5, car.y + 1.25, car.z + Math.cos(car.yaw) * 10.5);
    }

    this.currentPos.lerp(desiredPos, Math.min(1, dt * (car.showFrontView ? 9.0 : 11.5)));
    this.currentLook.lerp(desiredLook, Math.min(1, dt * 14.0));

    // Dynamic FOV rush (extra exhilarating surge during Turbo!)
    const baseFov = aspect < 1.05 ? 70 : 60;
    const targetFov = baseFov + speedNorm * 13.5 + boostKick * 9.5;
    this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, Math.min(1, dt * 5.8));
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    // Tactile shake on kerb rumble, turbo surge, or collision
    const shakeAmt = Math.max(car.impactShake * 0.34, boostKick * 0.055);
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
