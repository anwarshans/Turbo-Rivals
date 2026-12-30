import * as THREE from 'three';

export function createAtmosphericSky(sunDirection) {
  const sunDir = new THREE.Vector3(...sunDirection).normalize();

  const uniforms = {
    uSunDir: { value: sunDir },
    uTime: { value: 0 },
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

        // Rayleigh-inspired zenith-to-horizon gradient (crisp Mediterranean golden-hour sky)
        vec3 zenith = vec3(0.07, 0.24, 0.56);
        vec3 midSky = vec3(0.27, 0.51, 0.78);
        vec3 horizon = vec3(0.98, 0.76, 0.55);
        vec3 sunSideGlow = vec3(1.0, 0.70, 0.38);

        vec3 col = mix(horizon, midSky, pow(h, 0.38));
        col = mix(col, zenith, pow(h, 1.18));

        // Mie forward scattering aureole around sun
        float mieWide = pow(sunDot, 5.0) * (1.0 - h * 0.42);
        float mieTight = pow(sunDot, 38.0);
        col += sunSideGlow * mieWide * 0.55;
        col += vec3(1.0, 0.90, 0.72) * mieTight * 1.15;

        // Layered sunlit golden-hour cumulus/cirrus clouds
        if (d.y > 0.025) {
          vec2 cloudUV = d.xz / (d.y + 0.13) * 1.25 + vec2(uTime * 0.004, -uTime * 0.002);
          float c = fbm(cloudUV * vec2(1.0, 1.55));
          float cDetail = fbm(cloudUV * 2.8 + vec2(3.1, 1.7));
          float density = c * 0.72 + cDetail * 0.28;
          float cloudMask = smoothstep(0.42, 0.78, density) * smoothstep(0.025, 0.18, d.y) * smoothstep(0.96, 0.22, d.y);
          vec3 cloudShadow = vec3(0.68, 0.70, 0.78);
          vec3 cloudLit = mix(vec3(0.95, 0.90, 0.86), vec3(1.0, 0.82, 0.56), pow(sunDot, 1.8) * 0.85 + 0.15);
          vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.35, 0.76, cDetail));
          col = mix(col, cloudCol, cloudMask * 0.56);
        }

        // Crisp solar disc
        float disc = smoothstep(0.9991, 0.99965, sunDot);
        col += vec3(4.2, 3.3, 2.2) * disc;

        // Lower hemisphere bounce so reflections/horizon seam look grounded
        if (d.y < 0.0) {
          vec3 groundBounce = vec3(0.22, 0.20, 0.18);
          col = mix(horizon * 0.72, groundBounce, clamp(-d.y * 4.5, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(950, 32, 20), material);
  mesh.name = 'AtmosphericSky';
  mesh.frustumCulled = false;
  return { mesh, material, uniforms };
}
