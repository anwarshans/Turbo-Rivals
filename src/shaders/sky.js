import * as THREE from 'three';

export function createAtmosphericSky(sunDirection) {
  const sunDir = new THREE.Vector3(...sunDirection).normalize();

  const uniforms = {
    uSunDir: { value: sunDir },
    uTime: { value: 0 },
    uZenithColor: { value: new THREE.Color(0x123d8f) },
    uMidColor: { value: new THREE.Color(0x4582c7) },
    uHorizonColor: { value: new THREE.Color(0xfac28c) },
    uCloudTint: { value: new THREE.Color(0xfff0db) },
    uCloudCover: { value: 0.44 },
    uCloudDarkness: { value: 0.0 },
    uSunIntensity: { value: 1.0 },
    uNightFactor: { value: 0.0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uCloudTint;
      uniform float uCloudCover;
      uniform float uCloudDarkness;
      uniform float uSunIntensity;
      uniform float uNightFactor;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = m * p * 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);

        // Dynamic biome & weather sky gradient
        vec3 stormTint = vec3(0.28, 0.31, 0.36);
        vec3 zenith = mix(uZenithColor, stormTint * 0.72, uCloudDarkness);
        vec3 midSky = mix(uMidColor, stormTint * 1.05, uCloudDarkness);
        vec3 horizon = mix(uHorizonColor, stormTint * 1.38, uCloudDarkness * 0.85);
        vec3 sunSideGlow = mix(uHorizonColor, vec3(1.0, 0.68, 0.36), 0.55);

        vec3 col = mix(horizon, midSky, pow(h, 0.38));
        col = mix(col, zenith, pow(h, 1.18));

        // Soft aerial-perspective horizon haze band blending far mountain silhouettes naturally into sky
        float hazeBand = exp(-h * 14.0) * 0.22;
        col = mix(col, horizon, hazeBand);

        // Mie forward scattering aureole around sun
        float mieWide = pow(sunDot, 5.0) * (1.0 - h * 0.42);
        float mieTight = pow(sunDot, 38.0);
        col += sunSideGlow * mieWide * 0.55 * uSunIntensity;
        col += vec3(1.0, 0.90, 0.72) * mieTight * 1.15 * uSunIntensity;

        // Layered sunlit / stormy cumulus clouds
        if (d.y > 0.025) {
          vec2 cloudUV = d.xz / (d.y + 0.13) * 1.25 + vec2(uTime * 0.0045, -uTime * 0.0022);
          float c = fbm(cloudUV * vec2(1.0, 1.55));
          float cDetail = fbm(cloudUV * 2.8 + vec2(3.1, 1.7));
          float density = c * 0.72 + cDetail * 0.28;
          float threshLow = mix(0.46, 0.18, clamp(uCloudCover, 0.0, 1.0));
          float threshHi = mix(0.80, 0.58, clamp(uCloudCover, 0.0, 1.0));
          float cloudMask = smoothstep(threshLow, threshHi, density) * smoothstep(0.025, 0.18, d.y) * smoothstep(0.98, 0.18, d.y);
          vec3 cloudShadow = mix(vec3(0.62, 0.66, 0.75), vec3(0.22, 0.25, 0.30), uCloudDarkness);
          vec3 cloudLit = mix(uCloudTint, vec3(0.46, 0.50, 0.56), uCloudDarkness * 0.85);
          cloudLit = mix(cloudLit, vec3(1.0, 0.84, 0.58), pow(sunDot, 2.0) * 0.55 * uSunIntensity);
          vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.32, 0.76, cDetail));
          float cOpacity = mix(0.56, 0.90, uCloudCover);
          col = mix(col, cloudCol, cloudMask * cOpacity);
        }

        // Crisp solar disc
        float disc = smoothstep(0.9991, 0.99965, sunDot);
        col += vec3(4.2, 3.3, 2.2) * disc * uSunIntensity;

        // Subtle crisp starfield visible during night / neon-night runs
        if (uNightFactor > 0.1 && d.y > 0.08) {
          vec2 starGrid = floor(d.xz / (d.y + 0.25) * 160.0);
          float sRand = hash(starGrid);
          float star = smoothstep(0.996, 0.9995, sRand) * smoothstep(0.08, 0.45, d.y) * (1.0 - uCloudDarkness * 0.85);
          col += vec3(0.85, 0.92, 1.0) * star * uNightFactor * 1.4;
        }

        // Lower hemisphere bounce so reflections/horizon seam look grounded
        if (d.y < 0.0) {
          vec3 groundBounce = mix(vec3(0.22, 0.20, 0.18), vec3(0.14, 0.16, 0.19), uCloudDarkness);
          col = mix(horizon * 0.72, groundBounce, clamp(-d.y * 4.5, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(950, 32, 20), material);
  mesh.name = 'AtmosphericSky';
  mesh.frustumCulled = false;

  function setAtmosphere(trackPreset, weatherPreset) {
    if (trackPreset.skyZenith !== undefined) uniforms.uZenithColor.value.setHex(trackPreset.skyZenith);
    if (trackPreset.skyMid !== undefined) uniforms.uMidColor.value.setHex(trackPreset.skyMid);
    if (trackPreset.skyHorizon !== undefined) uniforms.uHorizonColor.value.setHex(trackPreset.skyHorizon);
    if (trackPreset.cloudTint !== undefined) uniforms.uCloudTint.value.setHex(trackPreset.cloudTint);
    if (trackPreset.sunDirection) uniforms.uSunDir.value.set(...trackPreset.sunDirection).normalize();
    uniforms.uCloudCover.value = weatherPreset.cloudCover ?? 0.44;
    uniforms.uCloudDarkness.value = weatherPreset.cloudDarkness ?? 0.0;
    uniforms.uSunIntensity.value = weatherPreset.sunDiscMult ?? 1.0;
    uniforms.uNightFactor.value = trackPreset.nightFactor ?? 0.0;
  }

  return { mesh, material, uniforms, setAtmosphere };
}
