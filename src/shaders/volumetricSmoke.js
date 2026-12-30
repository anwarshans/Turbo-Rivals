import * as THREE from 'three';

/**
 * Volumetric-style layered tire smoke & exhaust puff system.
 * Uses instanced camera-facing billboards with soft ground fade, curl-like drift,
 * rotation expansion, and directional golden-hour sun backlighting/forward scattering.
 */
export class VolumetricSmokeSystem {
  constructor(smokeTexture, { maxParticles = 380, sunDirection = [-0.62, 0.29, -0.73] } = {}) {
    this.maxParticles = maxParticles;
    this.activeLimit = maxParticles;
    this.cursor = 0;

    // CPU particle pool
    this.pos = new Float32Array(maxParticles * 3);
    this.vel = new Float32Array(maxParticles * 3);
    this.life = new Float32Array(maxParticles); // 0..1 age
    this.maxLife = new Float32Array(maxParticles);
    this.size = new Float32Array(maxParticles);
    this.rot = new Float32Array(maxParticles);
    this.opacity = new Float32Array(maxParticles);
    this.kind = new Float32Array(maxParticles); // 0 = tire smoke, 1 = exhaust haze, 2 = dust/gravel

    for (let i = 0; i < maxParticles; i++) {
      this.life[i] = 1.0;
      this.maxLife[i] = 1.0;
      this.size[i] = 0.0;
      this.opacity[i] = 0.0;
    }

    const baseGeo = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = baseGeo.index;
    geo.attributes.position = baseGeo.attributes.position;
    geo.attributes.uv = baseGeo.attributes.uv;

    this.aOffset = new THREE.InstancedBufferAttribute(this.pos, 3);
    this.aMeta = new THREE.InstancedBufferAttribute(new Float32Array(maxParticles * 4), 4); // size, rot, age, opacity
    this.aKind = new THREE.InstancedBufferAttribute(this.kind, 1);

    this.aOffset.setUsage(THREE.DynamicDrawUsage);
    this.aMeta.setUsage(THREE.DynamicDrawUsage);
    this.aKind.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('aOffset', this.aOffset);
    geo.setAttribute('aMeta', this.aMeta);
    geo.setAttribute('aKind', this.aKind);
    geo.instanceCount = maxParticles;

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: smokeTexture },
        uSunDir: { value: new THREE.Vector3(...sunDirection).normalize() },
        uDensityScale: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aOffset;
        attribute vec4 aMeta; // x=size, y=rot, z=age, w=opacity
        attribute float aKind;
        varying vec2 vUv;
        varying float vAge;
        varying float vOpacity;
        varying float vKind;
        varying vec3 vWorldPos;

        void main() {
          vUv = uv;
          float sz = aMeta.x;
          float rot = aMeta.y;
          vAge = aMeta.z;
          vOpacity = aMeta.w;
          vKind = aKind;

          if (vOpacity <= 0.002 || sz <= 0.01) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }

          float c = cos(rot);
          float s = sin(rot);
          vec2 local = vec2(
            position.x * c - position.y * s,
            position.x * s + position.y * c
          ) * sz;

          // Billboard aligned to active split-screen camera
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 worldPos = aOffset + right * local.x + up * local.y;
          vWorldPos = worldPos;
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uSunDir;
        uniform float uDensityScale;
        varying vec2 vUv;
        varying float vAge;
        varying float vOpacity;
        varying float vKind;
        varying vec3 vWorldPos;

        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float radial = smoothstep(0.52, 0.14, length(vUv - 0.5));
          float density = tex.a * radial;
          if (density < 0.01) discard;

          // Volumetric pseudo-normal lighting + Beer-Lambert optical thickness absorption
          vec2 centered = (vUv - 0.5) * 2.0;
          float r2 = dot(centered, centered);
          vec3 puffN = normalize(vec3(centered.x, centered.y + 0.36, sqrt(max(0.08, 1.0 - r2))));
          float sunLit = clamp(dot(puffN, normalize(vec3(-0.5, 0.65, 0.55))) * 0.55 + 0.52, 0.22, 1.0);
          float beer = 1.0 - exp(-density * 2.6);

          // Forward Mie sun glow when looking through smoke toward golden sun
          vec3 vDir = normalize(vWorldPos - cameraPosition);
          float forwardScatter = pow(clamp(dot(vDir, normalize(uSunDir)), 0.0, 1.0), 3.6);

          // Distinct palettes: tire smoke (warm bright ivory-grey), exhaust (blue-amber wisps), gravel/engine damage smoke (dark charcoal-ochre)
          vec3 baseCol = vec3(0.86, 0.87, 0.90);
          if (vKind > 1.5) {
            baseCol = vec3(0.38, 0.34, 0.30);
          } else if (vKind > 0.5) {
            baseCol = mix(vec3(0.48, 0.62, 0.82), vec3(0.98, 0.80, 0.56), forwardScatter);
          }

          vec3 col = baseCol * (0.58 + 0.52 * sunLit) + vec3(1.0, 0.84, 0.58) * forwardScatter * 0.42;
          float fade = sin(clamp(vAge, 0.0, 1.0) * 3.14159);
          float camFade = smoothstep(1.2, 4.5, length(vWorldPos - cameraPosition));
          float alpha = beer * vOpacity * fade * camFade * uDensityScale;

          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.72));
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'VolumetricTireSmoke';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }

  setQuality({ maxSmokeParticles, smokeDensity }) {
    this.activeLimit = Math.max(40, Math.min(this.maxParticles, maxSmokeParticles));
    this.material.uniforms.uDensityScale.value = smokeDensity;
  }

  emit({ x, y, z, vx = 0, vy = 0.8, vz = 0, size = 0.85, life = 1.15, opacity = 0.42, kind = 0 }) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.activeLimit;

    const i3 = i * 3;
    this.pos[i3] = x + (Math.random() - 0.5) * 0.25;
    this.pos[i3 + 1] = y + (Math.random() - 0.5) * 0.12;
    this.pos[i3 + 2] = z + (Math.random() - 0.5) * 0.25;

    this.vel[i3] = vx + (Math.random() - 0.5) * 1.4;
    this.vel[i3 + 1] = vy + Math.random() * 0.9;
    this.vel[i3 + 2] = vz + (Math.random() - 0.5) * 1.4;

    this.life[i] = 0.0;
    this.maxLife[i] = life * (0.85 + Math.random() * 0.35);
    this.size[i] = size;
    this.rot[i] = Math.random() * Math.PI * 2;
    this.opacity[i] = opacity;
    this.kind[i] = kind;
  }

  clear() {
    for (let i = 0; i < this.maxParticles; i++) {
      this.life[i] = 1.0;
      this.opacity[i] = 0.0;
      this.size[i] = 0.0;
    }
    this.aMeta.needsUpdate = true;
  }

  update(dt) {
    const meta = this.aMeta.array;
    const t = performance.now() * 0.001;

    for (let i = 0; i < this.maxParticles; i++) {
      const m4 = i * 4;
      if (this.life[i] >= 1.0 || i >= this.activeLimit) {
        meta[m4 + 3] = 0.0;
        continue;
      }

      this.life[i] += dt / this.maxLife[i];
      if (this.life[i] >= 1.0) {
        meta[m4 + 3] = 0.0;
        continue;
      }

      const i3 = i * 3;
      const age = this.life[i];
      // Air drag + gentle crosswind curl drift
      this.vel[i3] *= Math.max(0.0, 1.0 - dt * 1.85);
      this.vel[i3 + 1] = this.vel[i3 + 1] * Math.max(0.0, 1.0 - dt * 1.2) + dt * 0.65;
      this.vel[i3 + 2] *= Math.max(0.0, 1.0 - dt * 1.85);

      this.pos[i3] += (this.vel[i3] + Math.sin(t * 1.2 + i * 0.7) * 0.45) * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += (this.vel[i3 + 2] + Math.cos(t * 1.0 + i * 0.5) * 0.35) * dt;

      const curSize = this.size[i] * (0.85 + age * (this.kind[i] === 1 ? 1.8 : 3.2));
      this.rot[i] += dt * (i % 2 === 0 ? 0.65 : -0.65);

      meta[m4] = curSize;
      meta[m4 + 1] = this.rot[i];
      meta[m4 + 2] = age;
      meta[m4 + 3] = this.opacity[i];
    }

    this.aOffset.needsUpdate = true;
    this.aMeta.needsUpdate = true;
    this.aKind.needsUpdate = true;
  }
}
