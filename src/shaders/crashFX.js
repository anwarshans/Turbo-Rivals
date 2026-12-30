import * as THREE from 'three';

/**
 * High-impact metallic crash sparks & glowing repair burst particle system.
 * Uses instanced additive-blended streaks flying with gravity & asphalt bounce.
 */
export class CrashFXSystem {
  constructor(maxParticles = 320) {
    this.maxParticles = maxParticles;
    this.cursor = 0;

    this.pos = new Float32Array(maxParticles * 3);
    this.vel = new Float32Array(maxParticles * 3);
    this.life = new Float32Array(maxParticles);
    this.maxLife = new Float32Array(maxParticles);
    this.colorArr = new Float32Array(maxParticles * 3);
    this.sizeArr = new Float32Array(maxParticles);
    this.groundY = new Float32Array(maxParticles);

    for (let i = 0; i < maxParticles; i++) {
      this.life[i] = 1.0;
      this.maxLife[i] = 1.0;
    }

    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3);
    this.aColor = new THREE.BufferAttribute(this.colorArr, 3);
    this.aSize = new THREE.BufferAttribute(this.sizeArr, 1);
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aColor.setUsage(THREE.DynamicDrawUsage);
    this.aSize.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aColor);
    geo.setAttribute('aSize', this.aSize);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        varying vec3 vColor;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (320.0 / max(1.0, -mv.z)), 1.0, 28.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float glow = pow(1.0 - d * 2.0, 1.6);
          gl_FragColor = vec4(vColor * glow * 1.4, glow);
        }
      `,
    });

    this.mesh = new THREE.Points(geo, this.material);
    this.mesh.name = 'CrashSparksFX';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  emitSparks(x, y, z, strength = 0.6) {
    const count = Math.floor(14 + strength * 28);
    for (let k = 0; k < count; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.maxParticles;
      const i3 = i * 3;
      this.pos[i3] = x + (Math.random() - 0.5) * 0.6;
      this.pos[i3 + 1] = y + 0.35 + Math.random() * 0.5;
      this.pos[i3 + 2] = z + (Math.random() - 0.5) * 0.6;

      const ang = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * (12.0 + strength * 14.0);
      this.vel[i3] = Math.cos(ang) * spd;
      this.vel[i3 + 1] = 2.5 + Math.random() * (6.5 + strength * 5.0);
      this.vel[i3 + 2] = Math.sin(ang) * spd;

      this.life[i] = 0.0;
      this.maxLife[i] = 0.32 + Math.random() * 0.45;
      this.groundY[i] = y;
      this.sizeArr[i] = 0.35 + Math.random() * 0.45;

      // White-hot -> amber-orange metallic sparks
      const hot = Math.random();
      this.colorArr[i3] = 1.0;
      this.colorArr[i3 + 1] = 0.45 + hot * 0.52;
      this.colorArr[i3 + 2] = 0.08 + hot * 0.35;
    }
  }

  emitRepairBurst(x, y, z) {
    const count = 34;
    for (let k = 0; k < count; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.maxParticles;
      const i3 = i * 3;
      const ang = (k / count) * Math.PI * 2;
      this.pos[i3] = x + Math.cos(ang) * 1.4;
      this.pos[i3 + 1] = y + 0.25 + Math.random() * 0.8;
      this.pos[i3 + 2] = z + Math.sin(ang) * 1.4;

      this.vel[i3] = Math.cos(ang) * (2.5 + Math.random() * 3.5);
      this.vel[i3 + 1] = 3.5 + Math.random() * 5.5;
      this.vel[i3 + 2] = Math.sin(ang) * (2.5 + Math.random() * 3.5);

      this.life[i] = 0.0;
      this.maxLife[i] = 0.55 + Math.random() * 0.35;
      this.groundY[i] = y;
      this.sizeArr[i] = 0.55 + Math.random() * 0.45;

      // Bright emerald-mint restoration sparkles
      this.colorArr[i3] = 0.18;
      this.colorArr[i3 + 1] = 1.0;
      this.colorArr[i3 + 2] = 0.58;
    }
  }

  clear() {
    for (let i = 0; i < this.maxParticles; i++) {
      this.life[i] = 1.0;
      this.sizeArr[i] = 0.0;
    }
    this.aSize.needsUpdate = true;
  }

  update(dt) {
    for (let i = 0; i < this.maxParticles; i++) {
      if (this.life[i] >= 1.0) {
        this.sizeArr[i] = 0.0;
        continue;
      }
      this.life[i] += dt / this.maxLife[i];
      if (this.life[i] >= 1.0) {
        this.sizeArr[i] = 0.0;
        continue;
      }
      const i3 = i * 3;
      this.vel[i3 + 1] -= 22.0 * dt;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;

      if (this.pos[i3 + 1] < this.groundY[i] + 0.06) {
        this.pos[i3 + 1] = this.groundY[i] + 0.06;
        this.vel[i3 + 1] *= -0.45;
        this.vel[i3] *= 0.82;
        this.vel[i3 + 2] *= 0.82;
      }

      const fade = 1.0 - this.life[i];
      this.sizeArr[i] *= (0.985 - dt * 0.2);
      if (fade < 0.25) {
        this.colorArr[i3] *= 0.92;
        this.colorArr[i3 + 1] *= 0.92;
        this.colorArr[i3 + 2] *= 0.92;
      }
    }
    this.aPos.needsUpdate = true;
    this.aColor.needsUpdate = true;
    this.aSize.needsUpdate = true;
  }
}
