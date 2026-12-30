import * as THREE from 'three';
import { chainOnBeforeCompile } from './carPaint.js';

/**
 * Creates a MeshStandardMaterial augmented with screen-derivative tangent-space
 * Parallax Occlusion Mapping (POM) driven by real photoscanned height/displacement maps.
 * Scales smoothly from pomSteps = 0 (fast normal-mapped fallback) up to 16 steps.
 */
export function createPOMMaterial({
  map,
  normalMap = null,
  roughnessMap = null,
  heightMap,
  color = 0xffffff,
  roughness = 0.85,
  metalness = 0.05,
  normalScale = 1.0,
  pomScale = 0.032,
  pomSteps = 10,
  uvScale = [1, 1],
  csm = null,
  side = THREE.FrontSide,
}) {
  const mat = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    roughnessMap,
    color,
    roughness,
    metalness,
    normalScale: new THREE.Vector2(normalScale, normalScale),
    side,
  });

  const pomUniforms = {
    uHeightMap: { value: heightMap },
    uPomScale: { value: pomScale },
    uPomSteps: { value: pomSteps },
    uPomUvScale: { value: new THREE.Vector2(uvScale[0], uvScale[1]) },
  };
  mat.userData.pomUniforms = pomUniforms;

  if (csm) csm.setupMaterial(mat);

  chainOnBeforeCompile(
    mat,
    (shader) => {
      shader.uniforms.uHeightMap = pomUniforms.uHeightMap;
      shader.uniforms.uPomScale = pomUniforms.uPomScale;
      shader.uniforms.uPomSteps = pomUniforms.uPomSteps;
      shader.uniforms.uPomUvScale = pomUniforms.uPomUvScale;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec2 vPomUv;
          varying vec3 vPomViewPos;
          `
        )
        .replace(
          '#include <uv_vertex>',
          /* glsl */ `
          #include <uv_vertex>
          vPomUv = uv;
          `
        )
        .replace(
          '#include <project_vertex>',
          /* glsl */ `
          #include <project_vertex>
          vPomViewPos = -mvPosition.xyz;
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform sampler2D uHeightMap;
          uniform float uPomScale;
          uniform float uPomSteps;
          uniform vec2 uPomUvScale;
          varying vec2 vPomUv;
          varying vec3 vPomViewPos;

          vec2 computePOM(vec2 baseUv, vec3 viewDir, vec3 nrm) {
            if (uPomSteps < 1.0) return baseUv;
            float dist = length(vPomViewPos);
            // Distance fade keeps distant tarmac aliasing-free & fast in split-screen
            float distFade = 1.0 - smoothstep(22.0, 75.0, dist);
            if (distFade <= 0.01) return baseUv;

            // Construct cotangent frame from view-space derivatives
            vec3 q0 = dFdx(-vPomViewPos);
            vec3 q1 = dFdy(-vPomViewPos);
            vec2 st0 = dFdx(baseUv);
            vec2 st1 = dFdy(baseUv);
            float det = st0.x * st1.y - st1.x * st0.y;
            if (abs(det) < 1e-6) return baseUv;

            vec3 T = normalize((q0 * st1.y - q1 * st0.y) * sign(det));
            vec3 B = normalize((-q0 * st1.x + q1 * st0.x) * sign(det));
            vec3 N = normalize(nrm);
            vec3 tView = vec3(dot(viewDir, T), dot(viewDir, B), max(dot(viewDir, N), 0.25));

            float layers = clamp(uPomSteps * (0.45 + 0.55 * distFade), 4.0, 16.0);
            float layerDepth = 1.0 / layers;
            float curLayerDepth = 0.0;
            vec2 deltaUv = (tView.xy / tView.z) * (uPomScale * distFade) / layers;

            vec2 curUv = baseUv;
            float curH = 1.0 - texture2D(uHeightMap, curUv).r;

            for (int i = 0; i < 16; i++) {
              if (float(i) >= layers || curLayerDepth >= curH) break;
              curUv -= deltaUv;
              curH = 1.0 - texture2D(uHeightMap, curUv).r;
              curLayerDepth += layerDepth;
            }

            // Linear interpolation between final two layers (relief polish)
            vec2 prevUv = curUv + deltaUv;
            float afterDepth = curH - curLayerDepth;
            float beforeDepth = (1.0 - texture2D(uHeightMap, prevUv).r) - curLayerDepth + layerDepth;
            float weight = afterDepth / (afterDepth - beforeDepth + 1e-5);
            return mix(curUv, prevUv, clamp(weight, 0.0, 1.0));
          }
          `
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          vec2 pomBaseUv = vPomUv * uPomUvScale;
          vec2 pomUv = computePOM(pomBaseUv, normalize(vPomViewPos), normalize(vNormal));
          #ifdef USE_MAP
            vec4 sampledDiffuseColor = texture2D(map, pomUv);
            diffuseColor *= sampledDiffuseColor;
          #endif
          // Micro cavity self-shadowing + height-gradient soft occlusion from photoscanned height map
          float pomH = texture2D(uHeightMap, pomUv).r;
          float pomHLight = texture2D(uHeightMap, pomUv + vec2(-0.008, 0.005)).r;
          float pomSelfShadow = 1.0 - clamp((pomHLight - pomH) * 2.8, 0.0, 0.36);
          float pomAo = mix(0.68, 1.06, clamp(pomH, 0.0, 1.0));
          diffuseColor.rgb *= mix(1.0, pomAo * pomSelfShadow, step(0.5, uPomSteps) * 0.78);
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          float roughnessFactor = roughness;
          #ifdef USE_ROUGHNESSMAP
            vec4 texelRoughness = texture2D(roughnessMap, pomUv);
            roughnessFactor *= texelRoughness.g;
          #endif
          `
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          #ifdef USE_NORMALMAP_TANGENTSPACE
            vec3 mapN = texture2D(normalMap, pomUv).xyz * 2.0 - 1.0;
            mapN.xy *= normalScale;
            normal = normalize(tbn * mapN);
          #endif
          `
        );
    },
    `pom-mat-v1-${normalMap ? 1 : 0}-${roughnessMap ? 1 : 0}`
  );

  return mat;
}
