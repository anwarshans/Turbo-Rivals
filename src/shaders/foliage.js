import * as THREE from 'three';
import { chainOnBeforeCompile } from './carPaint.js';

/**
 * Leaf canopy material with subsurface backlit translucency (golden-hour sunlight
 * glowing through leaves) plus gentle wind sway. Works cleanly with InstancedMesh and CSM.
 */
export function createTranslucentFoliageMaterial({
  map = null,
  color = 0x5c803b,
  translucencyColor = 0xc5e858,
  sunDirection = [-0.62, 0.29, -0.73],
  alphaTest = 0.42,
  csm = null,
}) {
  const mat = new THREE.MeshStandardMaterial({
    map,
    color,
    roughness: 0.78,
    metalness: 0.0,
    alphaTest: map ? alphaTest : 0.0,
    side: map ? THREE.DoubleSide : THREE.FrontSide,
  });

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(...sunDirection).normalize() },
    uTransColor: { value: new THREE.Color(translucencyColor) },
    uTransStrength: { value: 1.18 },
  };
  mat.userData.foliageUniforms = uniforms;

  if (csm) csm.setupMaterial(mat);

  chainOnBeforeCompile(
    mat,
    (shader) => {
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uSunDir = uniforms.uSunDir;
      shader.uniforms.uTransColor = uniforms.uTransColor;
      shader.uniforms.uTransStrength = uniforms.uTransStrength;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uTime;
          varying vec3 vLeafWorldPos;
          varying vec3 vLeafWorldNorm;
          `
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          float phase = position.x * 0.65 + position.z * 0.55;
          #ifdef USE_INSTANCING
            phase += instanceMatrix[3][0] * 0.17 + instanceMatrix[3][2] * 0.19;
          #endif
          float sway = sin(uTime * 1.45 + phase) * 0.12 * smoothstep(-0.3, 1.4, position.y);
          transformed.x += sway;
          transformed.z += sway * 0.65;
          `
        )
        .replace(
          '#include <worldpos_vertex>',
          /* glsl */ `
          #include <worldpos_vertex>
          vec4 lwp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            lwp = instanceMatrix * lwp;
          #endif
          lwp = modelMatrix * lwp;
          vLeafWorldPos = lwp.xyz;
          vec3 ln = objectNormal;
          #ifdef USE_INSTANCING
            ln = mat3(instanceMatrix) * ln;
          #endif
          vLeafWorldNorm = normalize(mat3(modelMatrix) * ln);
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform vec3 uSunDir;
          uniform vec3 uTransColor;
          uniform float uTransStrength;
          varying vec3 vLeafWorldPos;
          varying vec3 vLeafWorldNorm;
          `
        )
        .replace(
          '#include <dithering_fragment>',
          /* glsl */ `
          // Subsurface leaf translucency: forward light transmission through backlit foliage
          vec3 lViewDir = normalize(cameraPosition - vLeafWorldPos);
          vec3 lSunDir = normalize(uSunDir);
          float backLight = pow(clamp(dot(-lViewDir, lSunDir + normalize(vLeafWorldNorm) * 0.45), 0.0, 1.0), 2.8);
          float wrap = clamp((dot(normalize(vLeafWorldNorm), lSunDir) + 0.55) / 1.55, 0.0, 1.0);
          gl_FragColor.rgb += uTransColor * (backLight * 0.58 + wrap * 0.10) * uTransStrength;
          #include <dithering_fragment>
          `
        );
    },
    `foliage-sss-v1-${map ? 'alpha' : 'solid'}`
  );

  return mat;
}
