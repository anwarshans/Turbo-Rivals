import * as THREE from 'three';

/**
 * Lightweight split-screen post-processing pipeline per viewport:
 * - Main scene color + DepthTexture target
 * - Per-object velocity buffer target (dynamic cars + wheels emit exact screen-space motion vectors)
 * - Combined composite pass:
 *   1. Per-object motion blur (from velocityRT) + subtle camera speed blur (from prevVP * invCurrVP + depth)
 *   2. Heat haze distortion (exhaust screen positions + distant sun-baked asphalt horizon)
 *   3. God rays (depth-occluded crepuscular sun shafts projected to camera UV)
 *   4. ACES filmic tone mapping, crisp micro-sharpening, subtle vignette
 */
export class SplitScreenPostProcess {
  constructor(renderer, sunDirection = [-0.62, 0.29, -0.73]) {
    this.renderer = renderer;
    this.sunDir = new THREE.Vector3(...sunDirection).normalize();
    this.useHalfFloat = !!renderer.capabilities.isWebGL2;

    // Pre-allocated scratch objects to eliminate per-frame GC allocations
    this._currVP = new THREE.Matrix4();
    this._currMVP = new THREE.Matrix4();
    this._sunWorld = new THREE.Vector3();
    this._sunNDC = new THREE.Vector3();
    this._camFwd = new THREE.Vector3();
    this._exProj = new THREE.Vector3();
    this._oldClear = new THREE.Color();

    this.quadScene = new THREE.Scene();
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.viewports = [this._createTargetSet(640, 720), this._createTargetSet(640, 720)];

    // Per-object velocity shader used ONLY on dynamic meshes (cars, wheels, wings)
    this.velocityMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPrevMVP: { value: new THREE.Matrix4() },
      },
      depthWrite: true,
      depthTest: true,
      vertexShader: /* glsl */ `
        uniform mat4 uPrevMVP;
        varying vec4 vCurrClip;
        varying vec4 vPrevClip;
        void main() {
          vec4 p = vec4(position, 1.0);
          vCurrClip = projectionMatrix * modelViewMatrix * p;
          vPrevClip = uPrevMVP * p;
          gl_Position = vCurrClip;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec4 vCurrClip;
        varying vec4 vPrevClip;
        void main() {
          vec2 currNDC = vCurrClip.xy / max(0.0001, vCurrClip.w);
          vec2 prevNDC = vPrevClip.xy / max(0.0001, vPrevClip.w);
          vec2 vel = (currNDC - prevNDC) * 0.5;
          // Encode into RG16F / RGBA8 fallback-safe [-1..1] mapped to [0..1], B=1 marks dynamic object
          vec2 enc = clamp(vel * 4.0 + 0.5, 0.0, 1.0);
          gl_FragColor = vec4(enc.x, enc.y, 1.0, 1.0);
        }
      `,
    });

    // Separate tiny scene containing velocity proxy meshes synced per frame?
    // Even cleaner: render the actual dynamic car groups with temporary overrideMaterial!
    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: null },
        uDepth: { value: null },
        uVelocity: { value: null },
        uResolution: { value: new THREE.Vector2(640, 720) },
        uTime: { value: 0 },
        uSunUV: { value: new THREE.Vector2(0.5, 0.5) },
        uSunVisibility: { value: 0.0 },
        uGodRaysEnabled: { value: 1.0 },
        uGodRaySamples: { value: 22.0 },
        uHeatHazeEnabled: { value: 1.0 },
        uMotionBlurEnabled: { value: 1.0 },
        uMotionBlurSamples: { value: 8.0 },
        uCameraSpeed: { value: 0.0 },
        uExhaustA: { value: new THREE.Vector3(-10, -10, 0) }, // xy = uv, z = intensity
        uExhaustB: { value: new THREE.Vector3(-10, -10, 0) },
        uInvCurrVP: { value: new THREE.Matrix4() },
        uPrevVP: { value: new THREE.Matrix4() },
        uCameraNear: { value: 0.35 },
        uCameraFar: { value: 1400.0 },
        uTurboIntensity: { value: 0.0 },
        uSharpenStrength: { value: 0.22 },
        uBloomRadius: { value: 0.0042 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uColor;
        uniform sampler2D uDepth;
        uniform sampler2D uVelocity;
        uniform vec2 uResolution;
        uniform float uTime;
        uniform vec2 uSunUV;
        uniform float uSunVisibility;
        uniform float uGodRaysEnabled;
        uniform float uGodRaySamples;
        uniform float uHeatHazeEnabled;
        uniform float uMotionBlurEnabled;
        uniform float uMotionBlurSamples;
        uniform float uCameraSpeed;
        uniform vec3 uExhaustA;
        uniform vec3 uExhaustB;
        uniform mat4 uInvCurrVP;
        uniform mat4 uPrevVP;
        uniform float uCameraNear;
        uniform float uCameraFar;
        uniform float uTurboIntensity;
        uniform float uSharpenStrength;
        uniform float uBloomRadius;
        varying vec2 vUv;

        float linearizeDepth(float d) {
          float z = d * 2.0 - 1.0;
          return (2.0 * uCameraNear * uCameraFar) / (uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear));
        }

        float hash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        vec3 acesFilm(vec3 x) {
          const float a = 2.51;
          const float b = 0.03;
          const float c = 2.43;
          const float d = 0.59;
          const float e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }

        void main() {
          vec2 uv = vUv;
          float rawDepth = texture2D(uDepth, uv).r;
          float linD = linearizeDepth(rawDepth);

          // 1. HEAT HAZE DISTORTION (subtle silky exhaust plumes + sun-baked distant asphalt mirage)
          if (uHeatHazeEnabled > 0.5) {
            float hazeStrength = 0.0;
            for (int e = 0; e < 2; e++) {
              vec3 ex = (e == 0) ? uExhaustA : uExhaustB;
              if (ex.z > 0.01) {
                vec2 diff = uv - ex.xy;
                diff.y -= 0.008;
                float d = length(diff * vec2(uResolution.x / max(1.0, uResolution.y), 0.95));
                hazeStrength += smoothstep(0.052, 0.0, d) * ex.z * 0.0028;
              }
            }
            // Distant tarmac mirage shimmer near the horizon band
            float horizonBand = smoothstep(0.42, 0.56, uv.y) * smoothstep(0.74, 0.56, uv.y);
            float distMask = smoothstep(65.0, 240.0, linD) * (1.0 - step(0.9992, rawDepth));
            hazeStrength += horizonBand * distMask * 0.0009;

            if (hazeStrength > 0.00004) {
              vec2 nUv = uv * vec2(52.0, 32.0) + vec2(0.0, -uTime * 6.5);
              float n1 = noise(nUv) - 0.5;
              float n2 = noise(nUv * 1.85 + vec2(4.2, -uTime * 3.4)) - 0.5;
              uv += vec2(n1, n2 * 1.15) * hazeStrength;
              uv = clamp(uv, vec2(0.001), vec2(0.999));
            }
          }

          // 2. PER-OBJECT + CAMERA MOTION BLUR
          vec3 col = texture2D(uColor, uv).rgb;
          if (uMotionBlurEnabled > 0.5 && uMotionBlurSamples >= 2.0) {
            vec4 velSample = texture2D(uVelocity, uv);
            vec2 vel = vec2(0.0);

            if (velSample.b > 0.75) {
              // Exact per-object screen-space velocity from dynamic car/wheel pass
              vel = (velSample.rg - 0.5) * 0.14;
            } else if (rawDepth < 0.9994 && uCameraSpeed > 0.18) {
              // Reconstruct world position from depth to compute camera motion vector
              vec4 ndc = vec4(uv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
              vec4 worldP = uInvCurrVP * ndc;
              worldP /= max(0.0001, worldP.w);
              vec4 prevClip = uPrevVP * worldP;
              vec2 prevUv = (prevClip.xy / max(0.0001, prevClip.w)) * 0.5 + 0.5;
              vel = (uv - prevUv) * 0.34 * clamp(uCameraSpeed, 0.0, 1.0);
              float centerProtect = smoothstep(0.12, 0.50, length(uv - vec2(0.5, 0.46)));
              vel *= (0.14 + 0.86 * centerProtect);
            }

            float speedLen = length(vel);
            if (speedLen > 0.0018) {
              // Clamp blur length tightly for silky crisp motorsport motion blur with zero ghosting!
              vec2 stepVel = vel * min(1.0, 0.011 / speedLen);
              vec3 accum = col;
              float totalW = 1.0;
              float nS = clamp(uMotionBlurSamples, 2.0, 12.0);
              for (int i = 1; i < 12; i++) {
                if (float(i) >= nS) break;
                float t = (float(i) / nS - 0.5) * 2.0;
                vec2 sUv = clamp(uv + stepVel * t, vec2(0.001), vec2(0.999));
                accum += texture2D(uColor, sUv).rgb * 0.85;
                totalW += 0.85;
              }
              col = accum / totalW;
            }
          }

          // 3. CLAMPED CONTRAST-ADAPTIVE MICRO-SHARPEN (keeps split-screen & quad tarmac, apexes & cars razor crisp)
          vec2 px = 1.0 / max(vec2(1.0), uResolution);
          vec3 blurN = (
            texture2D(uColor, uv + vec2(px.x, 0.0)).rgb +
            texture2D(uColor, uv + vec2(-px.x, 0.0)).rgb +
            texture2D(uColor, uv + vec2(0.0, px.y)).rgb +
            texture2D(uColor, uv + vec2(0.0, -px.y)).rgb
          ) * 0.25;
          vec3 detail = clamp(col - blurN, vec3(-0.14), vec3(0.14));
          col = max(vec3(0.0), col + detail * uSharpenStrength);

          // 4. GOD RAYS (depth-occluded crepuscular sun shafts)
          if (uGodRaysEnabled > 0.5 && uSunVisibility > 0.01 && uGodRaySamples >= 4.0) {
            vec2 delta = (uSunUV - uv);
            float distToSun = length(delta);
            vec2 rayStep = delta * (0.92 / uGodRaySamples);
            vec2 sampleUv = uv;
            float illum = 0.0;
            float decay = 1.0;
            float dither = hash2(uv * uResolution + uTime) * 0.6;
            sampleUv += rayStep * dither;

            for (int i = 0; i < 32; i++) {
              if (float(i) >= uGodRaySamples) break;
              sampleUv += rayStep;
              if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) break;
              float sd = texture2D(uDepth, sampleUv).r;
              float skyMask = smoothstep(0.9965, 0.9997, sd);
              illum += skyMask * decay;
              decay *= 0.945;
            }
            illum /= uGodRaySamples;
            float radialFalloff = smoothstep(1.35, 0.05, distToSun);
            vec3 shaftColor = vec3(1.0, 0.78, 0.48);
            col += shaftColor * illum * radialFalloff * uSunVisibility * 0.42;
          }

          // 4.5. Fast 4-tap optical HDR bloom (halves GPU texture reads with same soft glow!)
          vec3 bloom = vec3(0.0);
          vec2 bOffsets[4];
          bOffsets[0] = vec2(uBloomRadius, uBloomRadius);
          bOffsets[1] = vec2(-uBloomRadius, uBloomRadius);
          bOffsets[2] = vec2(uBloomRadius, -uBloomRadius);
          bOffsets[3] = vec2(-uBloomRadius, -uBloomRadius);
          for (int k = 0; k < 4; k++) {
            vec3 s = texture2D(uColor, clamp(uv + bOffsets[k], vec2(0.001), vec2(0.999))).rgb;
            float l1 = dot(s, vec3(0.2126, 0.7152, 0.0722));
            bloom += s * smoothstep(0.95, 2.2, l1);
          }
          col += (bloom * 0.25) * 0.36;

          // 5. Tone mapping & crisp motorsport filmic S-curve color grade
          col = acesFilm(col * 1.48);
          col = mix(col, smoothstep(vec3(0.0), vec3(1.0), col), 0.14);
          // Subtle warm-highlight / cool-shadow split tone
          float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(col, col * vec3(0.96, 0.99, 1.04), (1.0 - luma) * 0.10);
          col = mix(col, col * vec3(1.05, 1.01, 0.96), luma * 0.10);

          // Cinema-grade edge turbo sheen when boost is firing
          vec2 vigUv = (vUv - 0.5) * vec2(1.0, 1.06);
          float radDist = length(vigUv);
          if (uTurboIntensity > 0.01) {
            float edge = smoothstep(0.32, 0.78, radDist);
            col += vec3(0.08, 0.42, 0.55) * edge * uTurboIntensity * 0.22;
          }

          // Gentle edge vignette so split-screen divider frames cleanly
          float vig = smoothstep(0.92, 0.38, radDist);
          col *= mix(0.88, 1.0, vig);

          // Linear -> sRGB encoding
          col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compositeMat);
    this.quadScene.add(this.quadMesh);
  }

  _createTargetSet(w, h) {
    const colorRT = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: this.useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    colorRT.depthTexture = new THREE.DepthTexture(w, h);
    colorRT.depthTexture.type = THREE.UnsignedIntType;

    const velocityRT = new THREE.WebGLRenderTarget(Math.max(16, Math.floor(w * 0.5)), Math.max(16, Math.floor(h * 0.5)), {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });

    return {
      colorRT,
      velocityRT,
      width: w,
      height: h,
      prevVP: new THREE.Matrix4(),
      hasPrevVP: false,
      prevCarMatrices: new Map(),
    };
  }

  _getViewport(vpIndex) {
    while (this.viewports.length <= vpIndex) {
      this.viewports.push(this._createTargetSet(640, 360));
    }
    return this.viewports[vpIndex];
  }

  ensureSize(vpIndex, w, h) {
    const set = this._getViewport(vpIndex);
    const tw = Math.max(64, Math.floor(w));
    const th = Math.max(64, Math.floor(h));
    if (set.width !== tw || set.height !== th) {
      set.width = tw;
      set.height = th;
      set.colorRT.setSize(tw, th);
      set.velocityRT.setSize(Math.max(32, Math.floor(tw * 0.5)), Math.max(32, Math.floor(th * 0.5)));
    }
  }

  setSunDirection(dirVec) {
    if (dirVec && dirVec.isVector3) this.sunDir.copy(dirVec).normalize();
    else if (Array.isArray(dirVec)) this.sunDir.set(...dirVec).normalize();
  }

  /**
   * Renders one split-screen viewport with color, depth, per-object velocity, and full composite pass.
   */
  renderViewport({
    vpIndex,
    scene,
    camera,
    dynamicMeshes,
    exhaustWorldPositions,
    screenRect, // { x, y, w, h } in drawing-buffer pixels
    quality,
    time,
    cameraSpeedNorm,
    turboIntensity = 0.0,
    sharpenStrength = 0.22,
    bloomRadius = 0.0042,
  }) {
    const renderer = this.renderer;
    const set = this._getViewport(vpIndex);
    const scaledW = Math.max(64, Math.floor(screenRect.w * quality.renderScale));
    const scaledH = Math.max(64, Math.floor(screenRect.h * quality.renderScale));
    this.ensureSize(vpIndex, scaledW, scaledH);

    // 1. Main PBR scene render into offscreen HDR target + DepthTexture
    renderer.setScissorTest(false);
    renderer.setRenderTarget(set.colorRT);
    renderer.setViewport(0, 0, set.width, set.height);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);

    // 2. Per-object velocity buffer pass (ONLY dynamic cars & spinning wheels for ultra-fast split-screen!)
    // Ensure camera matrixWorldInverse is fresh BEFORE computing currVP (fixes 1-frame ghost smear!)
    camera.updateMatrixWorld(true);
    const currVP = this._currVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!set.hasPrevVP) {
      set.prevVP.copy(currVP);
      set.hasPrevVP = true;
    }

    if (quality.motionBlur && cameraSpeedNorm > 0.04 && dynamicMeshes && dynamicMeshes.length > 0) {
      renderer.setRenderTarget(set.velocityRT);
      renderer.setViewport(0, 0, set.velocityRT.width, set.velocityRT.height);
      const oldClear = renderer.getClearColor(this._oldClear);
      const oldAlpha = renderer.getClearAlpha();
      renderer.setClearColor(0x808000, 1.0); // (0.5, 0.5, 0) = zero velocity, background flag
      renderer.clear(true, true, false);

      // Hide static world objects & non-velocity car children (e.g. shadow blob) during velocity pass
      const dynamicSet = new Set(dynamicMeshes);
      const prevSceneBg = scene.background;
      const hiddenObjs = [];
      for (const ch of scene.children) {
        if (!ch.userData.isVelocityRoot && ch.visible) {
          ch.visible = false;
          hiddenObjs.push(ch);
        } else if (ch.userData.isVelocityRoot) {
          ch.traverse((obj) => {
            if (obj.isMesh && obj.visible && !dynamicSet.has(obj)) {
              obj.visible = false;
              hiddenObjs.push(obj);
            }
          });
        }
      }
      scene.background = null;

      // Swap each dynamic mesh to its own cached velocity material clone (shares WebGL program!)
      const savedMats = [];
      for (const m of dynamicMeshes) {
        if (!m.visible) continue;
        this._currMVP.multiplyMatrices(currVP, m.matrixWorld);
        let prevMat = set.prevCarMatrices.get(m.uuid);
        if (!prevMat) {
          prevMat = this._currMVP.clone();
          set.prevCarMatrices.set(m.uuid, prevMat);
        }

        let vMat = m.userData.__velocityMat;
        if (!vMat) {
          vMat = this.velocityMaterial.clone();
          vMat.uniforms = { uPrevMVP: { value: new THREE.Matrix4() } };
          m.userData.__velocityMat = vMat;
        }
        vMat.uniforms.uPrevMVP.value.copy(prevMat);
        prevMat.copy(this._currMVP);
        savedMats.push([m, m.material]);
        m.material = vMat;
      }

      renderer.render(scene, camera);

      // Restore materials and visibility
      for (let i = 0; i < savedMats.length; i++) {
        savedMats[i][0].material = savedMats[i][1];
      }
      for (const obj of hiddenObjs) obj.visible = true;
      scene.background = prevSceneBg;

      renderer.setClearColor(oldClear, oldAlpha);
    }

    // 3. Project sun direction to viewport UV for God Rays (zero allocation)
    const sunWorld = this._sunWorld.copy(camera.position).addScaledVector(this.sunDir, 500);
    const sunNDC = this._sunNDC.copy(sunWorld).project(camera);
    const sunUVx = sunNDC.x * 0.5 + 0.5;
    const sunUVy = sunNDC.y * 0.5 + 0.5;
    const camFwd = this._camFwd;
    camera.getWorldDirection(camFwd);
    const facingSun = Math.max(0, camFwd.dot(this.sunDir));
    const edgeFade = Math.max(
      0,
      1.0 - Math.max(Math.abs(sunNDC.x) - 1.05, Math.abs(sunNDC.y) - 1.05, 0) * 0.9
    );
    const sunVis = sunNDC.z < 1.0 ? Math.pow(facingSun, 1.15) * edgeFade * 1.18 : 0.0;

    // 4. Project hot exhaust pipe positions to viewport UV for Heat Haze
    const uEx = [this.compositeMat.uniforms.uExhaustA, this.compositeMat.uniforms.uExhaustB];
    for (let i = 0; i < 2; i++) {
      if (exhaustWorldPositions && exhaustWorldPositions[i]) {
        const ex = exhaustWorldPositions[i];
        const p = this._exProj.copy(ex.pos).project(camera);
        if (p.z > 0 && p.z < 1 && Math.abs(p.x) < 1.15 && Math.abs(p.y) < 1.15) {
          const distFade = Math.max(0, 1.0 - camera.position.distanceTo(ex.pos) / 48.0);
          uEx[i].value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, ex.intensity * distFade);
        } else {
          uEx[i].value.set(-10, -10, 0);
        }
      } else {
        uEx[i].value.set(-10, -10, 0);
      }
    }

    // 5. Composite pass to screen viewport rectangle
    // IMPORTANT: Three.js setViewport/setScissor multiply by renderer.getPixelRatio() internally!
    // Pass CSS logical coordinates (screenRect.cssX/cssY/cssW/cssH) so HiDPI Windows displays split EXACTLY 50/50!
    const u = this.compositeMat.uniforms;
    u.uColor.value = set.colorRT.texture;
    u.uDepth.value = set.colorRT.depthTexture;
    u.uVelocity.value = set.velocityRT.texture;
    // Use actual colorRT texel dimensions so micro-sharpen samples exact 1-texel offsets!
    u.uResolution.value.set(set.width, set.height);
    u.uSharpenStrength.value = sharpenStrength;
    u.uBloomRadius.value = bloomRadius;
    u.uTime.value = time;
    u.uSunUV.value.set(sunUVx, sunUVy);
    u.uSunVisibility.value = sunVis;
    u.uGodRaysEnabled.value = quality.godRays ? 1.0 : 0.0;
    u.uGodRaySamples.value = quality.godRaySamples || 14;
    u.uHeatHazeEnabled.value = quality.heatHaze ? 1.0 : 0.0;
    u.uMotionBlurEnabled.value = (quality.motionBlur && cameraSpeedNorm > 0.04) ? 1.0 : 0.0;
    u.uMotionBlurSamples.value = quality.motionBlurSamples || 6;
    u.uCameraSpeed.value = cameraSpeedNorm;
    u.uInvCurrVP.value.copy(currVP).invert();
    u.uPrevVP.value.copy(set.prevVP);
    u.uCameraNear.value = camera.near;
    u.uCameraFar.value = camera.far;
    u.uTurboIntensity.value = turboIntensity;

    renderer.setRenderTarget(null);
    renderer.setScissorTest(true);
    const sx = screenRect.cssX !== undefined ? screenRect.cssX : screenRect.x;
    const sy = screenRect.cssY !== undefined ? screenRect.cssY : screenRect.y;
    const sw = screenRect.cssW !== undefined ? screenRect.cssW : screenRect.w;
    const sh = screenRect.cssH !== undefined ? screenRect.cssH : screenRect.h;
    renderer.setScissor(sx, sy, sw, sh);
    renderer.setViewport(sx, sy, sw, sh);
    renderer.render(this.quadScene, this.quadCamera);
    renderer.setScissorTest(false);

    // Save camera matrix for next frame
    set.prevVP.copy(currVP);
  }

  resetHistory() {
    for (const set of this.viewports) {
      set.hasPrevVP = false;
      set.prevCarMatrices.clear();
    }
  }

  dispose() {
    for (const set of this.viewports) {
      set.colorRT.dispose();
      set.velocityRT.dispose();
    }
    this.velocityMaterial.dispose();
    this.compositeMat.dispose();
  }
}
