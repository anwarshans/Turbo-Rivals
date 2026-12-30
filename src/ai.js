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

/**
 * Lightweight pooled AI commuter traffic system for Traffic Dodge & Free Drive modes.
 * Uses minimal shared geometries & materials for rock-solid FPS across desktop and mobile.
 */
export class TrafficSystem {
  constructor(scene, track, count = 12) {
    this.track = track;
    this.group = new THREE.Group();
    this.group.name = 'TrafficSystem';
    this.group.visible = false;
    this.vehicles = [];
    this._nearMissCooldown = 0;

    const colors = [0xd8dde5, 0x2f3b4c, 0x8c2424, 0x3b6048, 0xc7a354, 0x525866];
    const bodyGeo = new THREE.BoxGeometry(1.88, 0.72, 4.15);
    const cabinGeo = new THREE.BoxGeometry(1.62, 0.54, 2.15);
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x101824, roughness: 0.14, metalness: 0.7 });
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.88 });
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff2cc });
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xff2218 });

    for (let i = 0; i < count; i++) {
      const root = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({
        color: colors[i % colors.length],
        roughness: 0.38,
        metalness: 0.52,
      });
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 0.62;
      root.add(body);
      const cabin = new THREE.Mesh(cabinGeo, glassMat);
      cabin.position.set(0, 1.22, -0.18);
      root.add(cabin);

      for (const [wx, wz] of [[-0.88, 1.28], [0.88, 1.28], [-0.88, -1.28], [0.88, -1.28]]) {
        const wh = new THREE.Mesh(wheelGeo, wheelMat);
        wh.position.set(wx, 0.32, wz);
        root.add(wh);
      }
      for (const side of [-0.62, 0.62]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.10, 0.04), hlMat);
        hl.position.set(side, 0.66, 2.09);
        root.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.10, 0.04), tlMat);
        tl.position.set(side, 0.70, -2.09);
        root.add(tl);
      }

      const stIdx = Math.floor(((i + 0.5) / count) * track.samples);
      const lane = (i % 2 === 0) ? -4.2 : 4.2;
      const speed = 15 + (i % 4) * 3.8; // ~54 - 95 km/h commuter pace
      const v = { root, t: stIdx / track.samples, lane, speed, x: 0, y: 0, z: 0, nearMissedAt: -10 };
      this._placeVehicle(v);
      this.group.add(root);
      this.vehicles.push(v);
    }

    scene.add(this.group);
  }

  _placeVehicle(v) {
    const n = this.track.samples;
    const fIdx = v.t * n;
    const i0 = Math.floor(fIdx) % n;
    const st = this.track.stations[i0];
    v.x = st.pos.x + st.right.x * v.lane;
    v.y = st.pos.y;
    v.z = st.pos.z + st.right.z * v.lane;
    v.root.position.set(v.x, v.y, v.z);
    v.root.rotation.y = Math.atan2(st.tangent.x, st.tangent.z);
  }

  setActive(active) {
    this.group.visible = !!active;
  }

  setTrack(newTrack) {
    if (!newTrack) return;
    this.track = newTrack;
    for (const v of this.vehicles) {
      this._placeVehicle(v);
    }
  }

  update(dt, time, playerCar, crashFX = null, audio = null) {
    if (!this.group.visible) return;
    this._nearMissCooldown = Math.max(0, this._nearMissCooldown - dt);
    const invLen = 1 / Math.max(100, this.track.totalLength);

    for (const v of this.vehicles) {
      v.t = (v.t + v.speed * dt * invLen) % 1.0;
      this._placeVehicle(v);

      if (!playerCar) continue;
      const dx = playerCar.x - v.x;
      const dz = playerCar.z - v.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 3.05 && dist > 0.01) {
        // Elastic knock-away collision so player never gets stuck inside traffic
        const nx = dx / dist;
        const nz = dz / dist;
        const push = 3.05 - dist;
        playerCar.x += nx * push;
        playerCar.z += nz * push;
        playerCar.vx = playerCar.vx * 0.65 + nx * 10;
        playerCar.vz = playerCar.vz * 0.65 + nz * 10;
        playerCar.applyDamage(0.18, crashFX, audio);
      } else if (
        dist < 5.0 &&
        Math.abs(playerCar.speed) * 3.6 > 105 &&
        time - v.nearMissedAt > 4.0
      ) {
        v.nearMissedAt = time;
        this._pendingNearMiss = true;
      }
    }
  }

  checkPlayerNearMiss() {
    if (this._pendingNearMiss) {
      this._pendingNearMiss = false;
      return true;
    }
    return false;
  }
}
