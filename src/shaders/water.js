import * as THREE from 'three';

/**
 * Alpine Lake with a true GPU ping-pong 2D wave-equation ripple simulation
 * (height + velocity stored in RG channels, fallback to analytic ripples on Low quality).
 * Renders crisp golden-hour sky/sun Fresnel reflections, depth tinting, and shoreline foam.
 */
export class WaterRippleSystem {
  constructor(renderer, {
    center = new THREE.Vector3(10, -1.6, 5),
    radius = 128,
    simSize = 256,
    sunDirection = [-0.62, 0.29, -0.73],
    envMap = null,
  } = {}) {
    this.renderer = renderer;
    this.center = center.clone();
    this.radius = radius;
    this.simSize = simSize;
    this.simEnabled = true;
    this.time = 0;
    this.dropTimer = 0;

    // Select float/half-float render targets gracefully
    const canHalfFloat = renderer.capabilities.isWebGL2;
    const rtOpts = {
      type: canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
    };
    this.rtA = new THREE.WebGLRenderTarget(simSize, simSize, rtOpts);
    this.rtB = new THREE.WebGLRenderTarget(simSize, simSize, rtOpts);
    this.currentRT = this.rtA;
    this.nextRT = this.rtB;

    this.simScene = new THREE.Scene();
    this.simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.simMat = new THREE.ShaderMaterial({
      uniforms: {
        uPrev: { value: null },
        uTexel: { value: new THREE.Vector2(1 / simSize, 1 / simSize) },
        uDropPos: { value: new THREE.Vector2(0.5, 0.5) },
        uDropStrength: { value: 0.0 },
        uDropRadius: { value: 0.032 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPrev;
        uniform vec2 uTexel;
        uniform vec2 uDropPos;
        uniform float uDropStrength;
        uniform float uDropRadius;
        varying vec2 vUv;

        void main() {
          // R = height, G = velocity
          vec4 state = texture2D(uPrev, vUv);
          float h = state.r;
          float v = state.g;

          float hL = texture2D(uPrev, vUv + vec2(-uTexel.x, 0.0)).r;
          float hR = texture2D(uPrev, vUv + vec2(uTexel.x, 0.0)).r;
          float hD = texture2D(uPrev, vUv + vec2(0.0, -uTexel.y)).r;
          float hU = texture2D(uPrev, vUv + vec2(0.0, uTexel.y)).r;

          float avg = (hL + hR + hD + hU) * 0.25;
          v += (avg - h) * 1.45;
          v *= 0.986; // smooth alpine damping
          h += v;
          h *= 0.996;

          // Edge absorption so ripples don't hard-bounce on texture border
          float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
          h *= smoothstep(0.0, 0.06, edgeDist);

          // Inject circular ripple impulse
          if (abs(uDropStrength) > 0.0001) {
            float d = distance(vUv, uDropPos);
            float drop = exp(-(d * d) / max(0.00008, uDropRadius * uDropRadius));
            h += drop * uDropStrength;
          }

          gl_FragColor = vec4(clamp(h, -1.0, 1.0), clamp(v, -1.0, 1.0), 0.0, 1.0);
        }
      `,
    });

    this.simQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.simMat);
    this.simScene.add(this.simQuad);

    const sunDir = new THREE.Vector3(...sunDirection).normalize();
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: {
        uHeightSim: { value: this.rtA.texture },
        uTexel: { value: new THREE.Vector2(1 / simSize, 1 / simSize) },
        uTime: { value: 0 },
        uSunDir: { value: sunDir },
        uSimEnabled: { value: 1.0 },
        uEnvMap: { value: envMap },
        uHasEnv: { value: envMap ? 1.0 : 0.0 },
      },
      transparent: true,
      depthWrite: true,
      vertexShader: /* glsl */ `
        uniform sampler2D uHeightSim;
        uniform float uTime;
        uniform float uSimEnabled;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying float vEdge;

        void main() {
          vUv = uv;
          vec3 pos = position;
          float simH = uSimEnabled > 0.5 ? texture2D(uHeightSim, uv).r : 0.0;
          float wave = sin(pos.x * 0.16 + uTime * 1.1) * cos(pos.y * 0.19 - uTime * 0.85) * 0.08;
          pos.z += wave + simH * 0.45;
          vEdge = length((uv - 0.5) * 2.0);
          vec4 wp = modelMatrix * vec4(pos, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uHeightSim;
        uniform vec2 uTexel;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform float uSimEnabled;
        uniform samplerCube uEnvMap;
        uniform float uHasEnv;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying float vEdge;

        // Analytic multi-directional wave height for crisp micro-detail
        float waveNoise(vec2 p, float t) {
          float w = 0.0;
          w += sin(dot(p, vec2(0.8, 0.6)) * 0.65 + t * 1.45) * 0.028;
          w += sin(dot(p, vec2(-0.45, 0.89)) * 1.25 - t * 1.85) * 0.018;
          w += sin(dot(p, vec2(0.25, -0.96)) * 2.4 + t * 2.35) * 0.010;
          w += sin(dot(p, vec2(0.95, 0.22)) * 3.7 - t * 2.9) * 0.005;
          return w;
        }

        void main() {
          vec2 wp = vWorldPos.xz;
          float eps = 0.42;
          float h0 = waveNoise(wp, uTime);
          float hx = waveNoise(wp + vec2(eps, 0.0), uTime);
          float hz = waveNoise(wp + vec2(0.0, eps), uTime);
          vec3 N = normalize(vec3((h0 - hx) * 1.9, 1.0, (h0 - hz) * 1.9));

          // Combine live ping-pong ripple simulation gradient
          if (uSimEnabled > 0.5) {
            float sL = texture2D(uHeightSim, vUv + vec2(-uTexel.x, 0.0)).r;
            float sR = texture2D(uHeightSim, vUv + vec2(uTexel.x, 0.0)).r;
            float sD = texture2D(uHeightSim, vUv + vec2(0.0, -uTexel.y)).r;
            float sU = texture2D(uHeightSim, vUv + vec2(0.0, uTexel.y)).r;
            N = normalize(N + vec3((sL - sR) * 4.2, 0.0, (sD - sU) * 4.2));
          }

          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 R = reflect(-V, N);
          vec3 L = normalize(uSunDir);

          // Sky reflection fallback / live cubemap blend
          float rh = clamp(R.y, 0.0, 1.0);
          vec3 skyRefl = mix(vec3(0.93, 0.72, 0.54), vec3(0.16, 0.36, 0.62), pow(rh, 0.52));
          float rSun = max(dot(R, L), 0.0);
          skyRefl += vec3(1.0, 0.78, 0.52) * pow(rSun, 12.0) * 0.45;
          if (uHasEnv > 0.5) {
            vec3 envSample = textureCube(uEnvMap, R).rgb;
            skyRefl = mix(skyRefl, envSample, 0.45);
          }

          // Deep emerald-sapphire alpine water absorption
          vec3 deepCol = vec3(0.04, 0.16, 0.22);
          vec3 shallowCol = vec3(0.12, 0.36, 0.38);
          vec3 waterBody = mix(deepCol, shallowCol, smoothstep(0.35, 0.92, vEdge));

          // Schlick Fresnel
          float ndotv = clamp(dot(N, V), 0.0, 1.0);
          float fresnel = 0.03 + 0.97 * pow(1.0 - ndotv, 4.2);

          vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.92 + 0.12, 0.0, 1.0));

          // Crisp golden-hour specular glitter path on ripples
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 260.0) * 2.8 + pow(max(dot(N, H), 0.0), 42.0) * 0.22;
          col += vec3(1.0, 0.86, 0.64) * spec;

          // Subtle animated shoreline foam ring
          float shoreWave = sin(vEdge * 22.0 - uTime * 2.4) * 0.5 + 0.5;
          float foam = smoothstep(0.84, 0.98, vEdge) * shoreWave * 0.38;
          col = mix(col, vec3(0.92, 0.94, 0.95), foam);

          // Soft aerial perspective blend toward golden horizon fog
          float dist = length(cameraPosition - vWorldPos);
          float fogAmt = 1.0 - exp(-pow(dist * 0.00145, 2.0));
          col = mix(col, vec3(0.85, 0.72, 0.60), clamp(fogAmt, 0.0, 1.0));

          float alpha = smoothstep(1.02, 0.88, vEdge);
          gl_FragColor = vec4(col, clamp(alpha * 0.96, 0.0, 1.0));
        }
      `,
    });

    const geom = new THREE.PlaneGeometry(radius * 2, radius * 2, 72, 72);
    this.mesh = new THREE.Mesh(geom, this.waterMat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.copy(center);
    this.mesh.name = 'AlpineLake';
    this.mesh.receiveShadow = false;
  }

  setEnvMap(cubeTex) {
    this.waterMat.uniforms.uEnvMap.value = cubeTex;
    this.waterMat.uniforms.uHasEnv.value = cubeTex ? 1.0 : 0.0;
  }

  setSimEnabled(enabled) {
    this.simEnabled = enabled;
    this.waterMat.uniforms.uSimEnabled.value = enabled ? 1.0 : 0.0;
  }

  /**
   * Injects a localized ripple ring in world XZ coordinates (e.g., wind gusts, splashes, passing car shockwaves).
   */
  addWorldRipple(wx, wz, strength = 0.28, radius = 0.032) {
    if (!this.simEnabled) return;
    const u = (wx - this.center.x) / (this.radius * 2) + 0.5;
    const v = 0.5 - (wz - this.center.z) / (this.radius * 2);
    if (u < 0.04 || u > 0.96 || v < 0.04 || v > 0.96) return;
    this._stepSim(u, v, strength, radius);
  }

  _stepSim(u = 0.5, v = 0.5, strength = 0.0, radius = 0.032) {
    const renderer = this.renderer;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    this.simMat.uniforms.uPrev.value = this.currentRT.texture;
    this.simMat.uniforms.uDropPos.value.set(u, v);
    this.simMat.uniforms.uDropStrength.value = strength;
    this.simMat.uniforms.uDropRadius.value = radius;
    this.simMat.uniforms.uTime.value = this.time;

    renderer.setRenderTarget(this.nextRT);
    renderer.render(this.simScene, this.simCamera);

    // Swap ping-pong buffers
    const tmp = this.currentRT;
    this.currentRT = this.nextRT;
    this.nextRT = tmp;
    this.waterMat.uniforms.uHeightSim.value = this.currentRT.texture;

    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
  }

  update(dt, cars = []) {
    this.time += dt;
    this.waterMat.uniforms.uTime.value = this.time;
    if (!this.simEnabled) return;

    this.dropTimer += dt;
    let dropU = 0.5, dropV = 0.5, dropStr = 0.0, dropRad = 0.028;

    // Gentle ambient lake ripple rings so water simulation is always visibly alive
    if (this.dropTimer > 0.28) {
      this.dropTimer = 0;
      dropU = 0.16 + Math.random() * 0.68;
      dropV = 0.16 + Math.random() * 0.68;
      dropStr = (Math.random() > 0.3 ? 1 : -0.7) * (0.14 + Math.random() * 0.18);
      dropRad = 0.02 + Math.random() * 0.018;
    }

    // Wake disturbance when cars speed close to the lake rim
    for (const car of cars) {
      const dx = car.x - this.center.x;
      const dz = car.z - this.center.z;
      const dist = Math.hypot(dx, dz);
      if (dist < this.radius * 1.12 && Math.abs(car.speed) > 12) {
        const edgeRatio = Math.min(0.92, (dist / this.radius) * 0.5);
        const ang = Math.atan2(dz, dx);
        dropU = 0.5 + Math.cos(ang) * Math.min(0.45, edgeRatio);
        dropV = 0.5 - Math.sin(ang) * Math.min(0.45, edgeRatio);
        dropStr = 0.24;
        dropRad = 0.036;
      }
    }

    this._stepSim(dropU, dropV, dropStr, dropRad);
  }

  dispose() {
    this.rtA.dispose();
    this.rtB.dispose();
    this.simMat.dispose();
    this.waterMat.dispose();
    this.mesh.geometry.dispose();
  }
}
