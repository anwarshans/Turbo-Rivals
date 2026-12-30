import * as THREE from 'three';

/**
 * Lightweight split-screen-friendly Weather Particle System:
 * - Rain: crisp slanted falling streaks
 * - Snow: soft drifting crystalline flakes
 * - Wind: fast horizontal dust / autumn-leaf wisps
 */
export class WeatherSystem {
  constructor(count = 460) {
    this.count = count;
    this.mode = null; // null | 'rain' | 'snow' | 'wind'
    this.pos = new Float32Array(count * 3);
    this.seed = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      this.pos[i * 3] = (Math.random() - 0.5) * 90;
      this.pos[i * 3 + 1] = Math.random() * 28;
      this.pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
      this.seed[i] = Math.random() * 6.28;
    }

    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3);
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);

    this.mat = new THREE.PointsMaterial({
      color: 0xdceeff,
      size: 0.35,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });

    this.mesh = new THREE.Points(geo, this.mat);
    this.mesh.name = 'WeatherParticles';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 12;
  }

  setMode(mode) {
    this.mode = mode;
    if (!mode) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    if (mode === 'rain') {
      this.mat.color.setHex(0xc8e4ff);
      this.mat.size = 0.28;
      this.mat.opacity = 0.55;
    } else if (mode === 'snow') {
      this.mat.color.setHex(0xffffff);
      this.mat.size = 0.42;
      this.mat.opacity = 0.85;
    } else if (mode === 'wind') {
      this.mat.color.setHex(0xdcc39b);
      this.mat.size = 0.32;
      this.mat.opacity = 0.5;
    }
  }

  update(dt, time, centerX, centerY, centerZ) {
    if (!this.mode) return;
    this.mesh.position.set(centerX, centerY, centerZ);
    const p = this.pos;

    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const s = this.seed[i];

      if (this.mode === 'rain') {
        p[i3 + 1] -= 38 * dt;
        p[i3] += 4.5 * dt;
        if (p[i3 + 1] < -2) p[i3 + 1] = 26;
      } else if (this.mode === 'snow') {
        p[i3 + 1] -= (5.2 + Math.sin(s) * 1.4) * dt;
        p[i3] += Math.sin(time * 1.2 + s) * 2.6 * dt;
        p[i3 + 2] += Math.cos(time * 0.9 + s) * 1.8 * dt;
        if (p[i3 + 1] < -2) p[i3 + 1] = 26;
      } else if (this.mode === 'wind') {
        p[i3] += 26 * dt;
        p[i3 + 1] += Math.sin(time * 2.5 + s) * 1.8 * dt;
        if (p[i3 + 1] < 0) p[i3 + 1] = 14;
        if (p[i3 + 1] > 18) p[i3 + 1] = 2;
      }

      if (p[i3] > 45) p[i3] -= 90;
      if (p[i3] < -45) p[i3] += 90;
      if (p[i3 + 2] > 45) p[i3 + 2] -= 90;
      if (p[i3 + 2] < -45) p[i3 + 2] += 90;
    }
    this.aPos.needsUpdate = true;
  }
}
