import * as THREE from 'three';

/**
 * Lightweight, fair spline-based NPC AI driver controller.
 * Supports difficulty levels (Easy / Medium / Hard / Expert) and distinct driving styles
 * (Cautious / Balanced / Aggressive) with look-ahead curvature braking, lane weaving, and turbo usage.
 */
export class AIDriver {
  constructor(car, track, { difficulty, style, name = 'NPC' }) {
    this.car = car;
    this.track = track;
    this.difficulty = difficulty;
    this.style = style;
    this.name = name;
    this.preferredLat = style.laneBias;
    this.laneTimer = 1.5 + Math.random() * 2.5;
    this.stuckTimer = 0;
  }

  getInput(dt, allCars = []) {
    const car = this.car;
    const track = this.track;
    const diff = this.difficulty;
    const style = this.style;
    const n = track.samples;

    // Periodically shift racing lane slightly for organic overtaking
    this.laneTimer -= dt;
    if (this.laneTimer <= 0) {
      this.laneTimer = 2.0 + Math.random() * 3.0;
      this.preferredLat = THREE.MathUtils.clamp(
        style.laneBias + (Math.random() - 0.5) * 4.5,
        -5.8,
        5.8
      );
    }

    // Look ahead along the track spline proportional to speed
    const lookSteps = Math.max(7, Math.min(20, Math.round(7 + Math.abs(car.speed) * 0.18)));
    const targetIdx = (car.trackIdx + lookSteps) % n;
    const farIdx = (car.trackIdx + lookSteps + 12) % n;
    const stTgt = track.stations[targetIdx];
    const stFar = track.stations[farIdx];

    // Gentle side-avoidance if directly behind another car
    let avoidLat = this.preferredLat;
    for (const other of allCars) {
      if (other === car) continue;
      const dx = other.x - car.x;
      const dz = other.z - car.z;
      const d = Math.hypot(dx, dz);
      if (d < 10.5 && d > 0.5) {
        avoidLat += (other.x < car.x ? 3.2 : -3.2);
      }
    }
    avoidLat = THREE.MathUtils.clamp(avoidLat, -6.2, 6.2);

    const tx = stTgt.pos.x + stTgt.right.x * avoidLat;
    const tz = stTgt.pos.z + stTgt.right.z * avoidLat;

    // Compute signed angle between car forward (+sin(yaw), +cos(yaw)) and target direction
    const desiredYaw = Math.atan2(tx - car.x, tz - car.z);
    let angDiff = desiredYaw - car.yaw;
    while (angDiff > Math.PI) angDiff -= Math.PI * 2;
    while (angDiff < -Math.PI) angDiff += Math.PI * 2;

    const steerMag = Math.min(1.0, Math.abs(angDiff) * diff.steerGain);
    const left = angDiff > 0.03 ? steerMag : 0;
    const right = angDiff < -0.03 ? steerMag : 0;

    // Corner curvature speed target (slow smoothly into sharp bends)
    const curv = Math.max(Math.abs(stTgt.curvature), Math.abs(stFar.curvature));
    const baseMax = (car.spec.physics ? car.spec.physics.maxSpeed : 74) * diff.pace * style.cornerSpeed;
    const curveLimit = curv > 0.055 ? baseMax * Math.max(0.46, 1.0 - curv * 3.4) : baseMax;

    // Subtle human-like pace imperfection on lower difficulties
    const wobble = 1.0 - diff.mistake * Math.abs(Math.sin(performance.now() * 0.0008 + car.index * 1.7));
    const targetSpeed = curveLimit * wobble;

    let throttle = 0;
    let brake = 0;
    let handbrake = false;

    if (car.forwardSpeed < targetSpeed - 1.5) {
      throttle = 1.0;
    } else if (car.forwardSpeed > targetSpeed + 6.5) {
      brake = 0.72;
      if (Math.abs(angDiff) > 0.65 && car.forwardSpeed > 22) handbrake = true;
    } else {
      throttle = 0.45;
    }

    // Use turbo cleanly on straights
    const straight = curv < 0.045 && Math.abs(angDiff) < 0.22 && car.forwardSpeed > 18;
    const turbo = straight && car.turboCharge > style.turboMin && Math.random() < diff.turboChance;

    // Unstick recovery if wedged against a barrier
    if (Math.abs(car.speed) < 1.2) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 1.4) {
        throttle = 0;
        brake = 1.0;
        if (this.stuckTimer > 2.3) this.stuckTimer = 0;
      }
    } else {
      this.stuckTimer = 0;
    }

    return { throttle, brake, left, right, handbrake, turbo };
  }
}
