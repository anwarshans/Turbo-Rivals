import * as THREE from 'three';

function createSoftCircleTexture(size = 64) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const r = size * 0.5;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.68)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.16)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Photorealistic split-screen-friendly Weather Particle System (ZERO untextured square blocks!):
 * - Rain: crisp slanted falling raindrop streaks with alpha-faded tails
 * - Snow: soft feathered circular crystalline flakes
 * - Wind: sleek translucent horizontal wind-gust ribbons + fine drifting dust motes
 */
export class WeatherSystem {
  constructor(count = 460) {
    this.count = count;
    this.streakCount = Math.min(260, Math.round(count * 0.6));
    this.mode = null; // null | 'rain' | 'snow' | 'wind'

    // Base particle anchors & organic phase seeds
    this.pos = new Float32Array(count * 3);
    this.seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.pos[i * 3] = (Math.random() - 0.5) * 90;
      this.pos[i * 3 + 1] = Math.random() * 26;
      this.pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
      this.seed[i] = Math.random() * 6.28318;
    }

    // 1. Soft radial-gradient Points (snowflakes & fine wind dust/pollen motes — NEVER sharp squares!)
    const ptGeo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3);
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    ptGeo.setAttribute('position', this.aPos);
    this.softTex = createSoftCircleTexture(64);
    this.ptMat = new THREE.PointsMaterial({
      map: this.softTex,
      color: 0xffffff,
      size: 0.42,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.pointMesh = new THREE.Points(ptGeo, this.ptMat);
    this.pointMesh.frustumCulled = false;
    this.pointMesh.renderOrder = 12;

    // 2. Silky alpha-faded Streak LineSegments (crisp rain streaks & wispy wind-gust ribbons!)
    this.sPos = new Float32Array(this.streakCount * 3);
    this.sSeed = new Float32Array(this.streakCount);
    this.sLen = new Float32Array(this.streakCount);
    for (let i = 0; i < this.streakCount; i++) {
      this.sPos[i * 3] = (Math.random() - 0.5) * 86;
      this.sPos[i * 3 + 1] = 0.8 + Math.random() * 20;
      this.sPos[i * 3 + 2] = (Math.random() - 0.5) * 86;
      this.sSeed[i] = Math.random() * 6.28318;
      this.sLen[i] = 0.65 + Math.random() * 0.7;
    }

    this.lineVerts = new Float32Array(this.streakCount * 2 * 3);
    this.lineAlphas = new Float32Array(this.streakCount * 2);
    for (let i = 0; i < this.streakCount; i++) {
      this.lineAlphas[i * 2] = 0.0;      // Tail fades smoothly to transparent
      this.lineAlphas[i * 2 + 1] = 1.0;  // Leading edge bright & crisp
    }
    const lineGeo = new THREE.BufferGeometry();
    this.aLinePos = new THREE.BufferAttribute(this.lineVerts, 3);
    this.aLinePos.setUsage(THREE.DynamicDrawUsage);
    this.aLineAlpha = new THREE.BufferAttribute(this.lineAlphas, 1);
    lineGeo.setAttribute('position', this.aLinePos);
    lineGeo.setAttribute('aAlpha', this.aLineAlpha);

    this.streakMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color(0xcfe6ff) },
        uOpacity: { value: 0.48 },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          float a = vAlpha * uOpacity;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    this.streakMesh = new THREE.LineSegments(lineGeo, this.streakMat);
    this.streakMesh.frustumCulled = false;
    this.streakMesh.renderOrder = 13;

    // Container group so main.js scene.add(weatherFX.mesh) keeps working seamlessly
    this.mesh = new THREE.Group();
    this.mesh.name = 'WeatherParticles';
    this.mesh.add(this.pointMesh, this.streakMesh);
    this.mesh.visible = false;
  }

  setMode(mode) {
    this.mode = mode;
    if (!mode) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    if (mode === 'rain') {
      this.pointMesh.visible = false;
      this.streakMesh.visible = true;
      this.streakMat.uniforms.uColor.value.setHex(0xd2e8ff);
      this.streakMat.uniforms.uOpacity.value = 0.46;
      for (let i = 0; i < this.streakCount; i++) {
        this.lineAlphas[i * 2] = 0.0;
        this.lineAlphas[i * 2 + 1] = 1.0;
      }
      this.aLineAlpha.needsUpdate = true;
    } else if (mode === 'snow') {
      this.pointMesh.visible = true;
      this.streakMesh.visible = false;
      this.ptMat.color.setHex(0xffffff);
      this.ptMat.size = 0.56;
      this.ptMat.opacity = 0.88;
    } else if (mode === 'wind') {
      // Sleek wispy horizontal wind streams + delicate tiny floating dust motes (ZERO squares!)
      this.pointMesh.visible = true;
      this.streakMesh.visible = true;
      this.ptMat.color.setHex(0xe8dec9);
      this.ptMat.size = 0.24;
      this.ptMat.opacity = 0.34;
      this.streakMat.uniforms.uColor.value.setHex(0xf2efe6);
      this.streakMat.uniforms.uOpacity.value = 0.36;
      for (let i = 0; i < this.streakCount; i++) {
        this.lineAlphas[i * 2] = 0.0;
        this.lineAlphas[i * 2 + 1] = 0.85;
      }
      this.aLineAlpha.needsUpdate = true;
    }
  }

  update(dt, time, centerX, centerY, centerZ) {
    if (!this.mode) return;
    this.mesh.position.set(centerX, centerY, centerZ);

    // Update soft circular points (snow & fine wind dust motes)
    if (this.pointMesh.visible) {
      const p = this.pos;
      const isSnow = this.mode === 'snow';
      for (let i = 0; i < this.count; i++) {
        const i3 = i * 3;
        const s = this.seed[i];
        if (isSnow) {
          p[i3 + 1] -= (5.2 + Math.sin(s) * 1.4) * dt;
          p[i3] += Math.sin(time * 1.2 + s) * 2.6 * dt;
          p[i3 + 2] += Math.cos(time * 0.9 + s) * 1.8 * dt;
          if (p[i3 + 1] < -2) p[i3 + 1] = 26;
        } else {
          // Delicate swirling wind dust motes
          const gust = 1.0 + Math.sin(time * 0.9 + s * 0.4) * 0.35;
          p[i3] += 28 * gust * dt;
          p[i3 + 1] += Math.sin(time * 2.4 + s) * 1.5 * dt;
          p[i3 + 2] += Math.cos(time * 1.1 + s) * 3.2 * dt;
          if (p[i3 + 1] < 0.2) p[i3 + 1] = 11;
          if (p[i3 + 1] > 15) p[i3 + 1] = 1.5;
        }
        if (p[i3] > 45) p[i3] -= 90;
        if (p[i3] < -45) p[i3] += 90;
        if (p[i3 + 2] > 45) p[i3 + 2] -= 90;
        if (p[i3 + 2] < -45) p[i3 + 2] += 90;
      }
      this.aPos.needsUpdate = true;
    }

    // Update sleek alpha-faded wind ribbons & raindrop streaks
    if (this.streakMesh.visible) {
      const sp = this.sPos;
      const lv = this.lineVerts;
      const isRain = this.mode === 'rain';
      const gustWave = 1.0 + Math.sin(time * 0.85) * 0.28;

      for (let i = 0; i < this.streakCount; i++) {
        const i3 = i * 3;
        const l6 = i * 6;
        const s = this.sSeed[i];
        const len = this.sLen[i];

        if (isRain) {
          const vy = 42 + len * 14;
          const vx = 5.5;
          sp[i3] += vx * dt;
          sp[i3 + 1] -= vy * dt;
          if (sp[i3 + 1] < -2) {
            sp[i3 + 1] = 24 + (s % 4);
            sp[i3] = (Math.random() - 0.5) * 86;
          }
          if (sp[i3] > 43) sp[i3] -= 86;
          if (sp[i3] < -43) sp[i3] += 86;

          const x = sp[i3], y = sp[i3 + 1], z = sp[i3 + 2];
          // Tail (upper back) -> Head (lower front)
          lv[l6] = x - vx * 0.045 * len;
          lv[l6 + 1] = y + vy * 0.045 * len;
          lv[l6 + 2] = z;
          lv[l6 + 3] = x;
          lv[l6 + 4] = y;
          lv[l6 + 5] = z;
        } else {
          // Graceful sweeping wind gust ribbons racing horizontally!
          const speed = (30 + len * 20) * gustWave;
          const waveY = Math.sin(time * 2.2 + s) * 1.6;
          const vz = Math.cos(time * 1.3 + s) * 4.5;
          sp[i3] += speed * dt;
          sp[i3 + 1] += waveY * dt;
          sp[i3 + 2] += vz * dt;
          if (sp[i3] > 44) sp[i3] -= 88;
          if (sp[i3 + 1] < 0.5) sp[i3 + 1] = 12;
          if (sp[i3 + 1] > 16) sp[i3 + 1] = 1.5;
          if (sp[i3 + 2] > 44) sp[i3 + 2] -= 88;
          if (sp[i3 + 2] < -44) sp[i3 + 2] += 88;

          const x = sp[i3], y = sp[i3 + 1], z = sp[i3 + 2];
          const ribbonLen = 3.8 + len * 6.4 * gustWave;
          // Tail fades cleanly to transparent behind the sweeping air streak
          lv[l6] = x - ribbonLen;
          lv[l6 + 1] = y - waveY * 0.06;
          lv[l6 + 2] = z - vz * 0.08;
          lv[l6 + 3] = x;
          lv[l6 + 4] = y;
          lv[l6 + 5] = z;
        }
      }
      this.aLinePos.needsUpdate = true;
    }
  }
}
