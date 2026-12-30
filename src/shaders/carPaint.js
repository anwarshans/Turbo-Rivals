import * as THREE from 'three';

/**
 * Helper to chain custom onBeforeCompile patches without clobbering CSM shader injection.
 */
export function chainOnBeforeCompile(material, patchFn, cacheKeySuffix) {
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(material, shader, renderer);
    patchFn(shader, renderer);
  };
  material.customProgramCacheKey = () => {
    const base = prevKey ? prevKey.call(material) : '';
    return `${base}|${cacheKeySuffix}`;
  };
  material.needsUpdate = true;
}

/**
 * Creates a realistic metallic clearcoat micro-flake automotive paint material.
 * Integrates seamlessly with Three.js PBR lighting, dynamic CubeCamera envMap, and CSM shadows.
 */
export function createClearcoatFlakeMaterial({
  color = 0xa8121e,
  flakeColor = 0xff8866,
  flakeNormalMap,
  metalness = 0.62,
  roughness = 0.24,
  clearcoat = 1.0,
  clearcoatRoughness = 0.045,
  flakeScale = 24.0,
  flakeIntensity = 0.65,
  csm = null,
}) {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    metalness,
    roughness,
    clearcoat,
    clearcoatRoughness,
    reflectivity: 1.0,
    envMapIntensity: 2.05,
  });

  const flakeUniforms = {
    uFlakeMap: { value: flakeNormalMap },
    uFlakeColor: { value: new THREE.Color(flakeColor) },
    uFlakeScale: { value: flakeScale },
    uFlakeIntensity: { value: flakeIntensity },
    uSunDir: { value: new THREE.Vector3(-0.52, 0.44, -0.73).normalize() },
  };
  mat.userData.flakeUniforms = flakeUniforms;

  if (csm) csm.setupMaterial(mat);

  chainOnBeforeCompile(
    mat,
    (shader) => {
      shader.uniforms.uFlakeMap = flakeUniforms.uFlakeMap;
      shader.uniforms.uFlakeColor = flakeUniforms.uFlakeColor;
      shader.uniforms.uFlakeScale = flakeUniforms.uFlakeScale;
      shader.uniforms.uFlakeIntensity = flakeUniforms.uFlakeIntensity;
      shader.uniforms.uSunDir = flakeUniforms.uSunDir;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vFlakeWorldPos;
          varying vec3 vFlakeWorldNorm;
          `
        )
        .replace(
          '#include <worldpos_vertex>',
          /* glsl */ `
          #include <worldpos_vertex>
          vec4 flakeWp = modelMatrix * vec4(transformed, 1.0);
          vFlakeWorldPos = flakeWp.xyz;
          vFlakeWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform sampler2D uFlakeMap;
          uniform vec3 uFlakeColor;
          uniform float uFlakeScale;
          uniform float uFlakeIntensity;
          uniform vec3 uSunDir;
          varying vec3 vFlakeWorldPos;
          varying vec3 vFlakeWorldNorm;
          `
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          // Triplanar metallic flake sparkle & subtle Fresnel flip-flop tint
          vec3 fwN = abs(normalize(vFlakeWorldNorm));
          vec3 triW = pow(fwN, vec3(4.0));
          triW /= max(dot(triW, vec3(1.0)), 0.0001);

          vec4 fX = texture2D(uFlakeMap, vFlakeWorldPos.yz * uFlakeScale);
          vec4 fY = texture2D(uFlakeMap, vFlakeWorldPos.xz * uFlakeScale);
          vec4 fZ = texture2D(uFlakeMap, vFlakeWorldPos.xy * uFlakeScale);
          vec4 flakeSample = fX * triW.x + fY * triW.y + fZ * triW.z;

          vec3 worldV = normalize(cameraPosition - vFlakeWorldPos);
          vec3 worldN = normalize(vFlakeWorldNorm);
          float ndotv = clamp(abs(dot(worldN, worldV)), 0.0, 1.0);
          float fresnelFlip = pow(1.0 - ndotv, 2.4);

          // Beer-Lambert clearcoat depth + metallic flop: richer base tone face-on, vibrant hue at mid/grazing angles
          float beerDepth = mix(0.84, 1.04, pow(ndotv, 0.7));
          diffuseColor.rgb = mix(diffuseColor.rgb * beerDepth, mix(diffuseColor.rgb, uFlakeColor, 0.56), fresnelFlip * 0.74);

          // Physical hemisphere curvature shading: darker rocker/lower-panel bounce vs crisp sunlit fender/hood crests!
          float skyBias = smoothstep(-0.35, 0.65, worldN.y);
          diffuseColor.rgb *= mix(0.68, 1.06, skyBias);

          // Subtle Schlick clearcoat grazing rim reflection for razor-sharp silhouettes on dark & bright finishes
          float rimSheen = pow(1.0 - ndotv, 4.2);
          diffuseColor.rgb += mix(vec3(0.78, 0.86, 1.0), uFlakeColor, 0.35) * rimSheen * 0.20;

          // Dual-lobe metallic flake shimmer: broad pearlescent metallic coat + crisp sunlit diamond glints!
          vec3 flakeN = normalize(flakeSample.rgb * 2.0 - 1.0);
          vec3 halfVec = normalize(worldV + normalize(uSunDir));
          float broadFlake = pow(clamp(dot(flakeN, normalize(vec3(0.28, 0.36, 0.88))), 0.0, 1.0), 10.0);
          float microSparkle = pow(clamp(dot(normalize(worldN + flakeN * 0.28), halfVec), 0.0, 1.0), 58.0);
          float sparkleGate = smoothstep(0.62, 0.96, flakeSample.a);
          diffuseColor.rgb += uFlakeColor * broadFlake * flakeSample.a * uFlakeIntensity * 0.55;
          diffuseColor.rgb += vec3(1.0, 0.96, 0.88) * microSparkle * sparkleGate * uFlakeIntensity * 1.45;
          `
        )
        .replace(
          '#include <clearcoat_normal_fragment_begin>',
          /* glsl */ `
          #include <clearcoat_normal_fragment_begin>
          // Perturb base metallic normal subtly underneath the smooth glossy clearcoat
          vec3 fwN2 = abs(normalize(vFlakeWorldNorm));
          vec3 tw2 = pow(fwN2, vec3(4.0));
          tw2 /= max(dot(tw2, vec3(1.0)), 0.0001);
          vec3 fnX = texture2D(uFlakeMap, vFlakeWorldPos.yz * (uFlakeScale * 1.15)).rgb * 2.0 - 1.0;
          vec3 fnY = texture2D(uFlakeMap, vFlakeWorldPos.xz * (uFlakeScale * 1.15)).rgb * 2.0 - 1.0;
          vec3 fnZ = texture2D(uFlakeMap, vFlakeWorldPos.xy * (uFlakeScale * 1.15)).rgb * 2.0 - 1.0;
          vec3 flakePerturb = (fnX * tw2.x + fnY * tw2.y + fnZ * tw2.z) * (uFlakeIntensity * 0.09);
          normal = normalize(normal + flakePerturb);
          `
        );
    },
    'clearcoat-flake-v1'
  );

  return mat;
}
