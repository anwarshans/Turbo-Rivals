import * as THREE from 'three';
import { buildCarModel } from './car.js';
import { loadVehicleGLB } from './modelLoader.js';

const CAMERA_PRESETS = {
  hero:  { yaw: 0.62, pitch: 0.19, dist: 5.95, yOff: 0.56, label: 'HERO' },
  front: { yaw: 0.12, pitch: 0.12, dist: 5.45, yOff: 0.48, label: 'FRONT' },
  side:  { yaw: Math.PI * 0.5, pitch: 0.08, dist: 6.1, yOff: 0.54, label: 'SIDE' },
  rear:  { yaw: Math.PI - 0.35, pitch: 0.17, dist: 5.7, yOff: 0.56, label: 'REAR' },
  top:   { yaw: 0.48, pitch: 0.92, dist: 7.4, yOff: 0.35, label: 'TOP' },
};
const PRESET_ORDER = ['hero', 'front', 'side', 'rear', 'top'];

const MOOD_CONFIGS = {
  studio: {
    bg: 0x0e1116,
    fog: 0x0e1116,
    fogDensity: 0.022,
    exposure: 1.18,
    keyColor: 0xfff5e8,
    keyIntensity: 2.3,
    rimColor: 0x9ac8ff,
    rimIntensity: 1.45,
    hemiTop: 0xd8e4f4,
    hemiBot: 0x242832,
    hemiIntensity: 0.85,
    barColor: 0xeef4ff,
    barOpacity: 0.92,
    autoLights: false,
    floorTint: 0x262b34,
  },
  sunset: {
    bg: 0x1b1514,
    fog: 0x261a16,
    fogDensity: 0.018,
    exposure: 1.16,
    keyColor: 0xffb36c,
    keyIntensity: 3.0,
    rimColor: 0x7ab4ff,
    rimIntensity: 1.25,
    hemiTop: 0xffcfa0,
    hemiBot: 0x352522,
    hemiIntensity: 0.92,
    barColor: 0xffd2a0,
    barOpacity: 0.55,
    autoLights: true,
    floorTint: 0x2d2422,
  },
  night: {
    bg: 0x07090e,
    fog: 0x07090e,
    fogDensity: 0.025,
    exposure: 1.26,
    keyColor: 0xcbe2ff,
    keyIntensity: 1.65,
    rimColor: 0x38bdf8,
    rimIntensity: 2.05,
    hemiTop: 0x526b96,
    hemiBot: 0x11141c,
    hemiIntensity: 0.52,
    barColor: 0xd8ecff,
    barOpacity: 0.85,
    autoLights: true,
    floorTint: 0x161a24,
  },
};

/**
 * Full-Viewport Interactive 3D Automotive Showroom Stage.
 * Renders directly to the main WebGL canvas with procedural HDR PMREM studio reflections,
 * polished concrete floor, architectural overhead LED light bars, and 1P / 2P car staging.
 */
export class ShowroomStage {
  constructor(renderer, canvas, textures, { isMobile = false } = {}) {
    this.renderer = renderer;
    this.canvas = canvas;
    this.textures = textures;
    this.isMobile = !!isMobile;
    this.active = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(MOOD_CONFIGS.studio.bg);
    this.scene.fog = new THREE.FogExp2(MOOD_CONFIGS.studio.fog, MOOD_CONFIGS.studio.fogDensity);

    this.camera = new THREE.PerspectiveCamera(34, window.innerWidth / Math.max(1, window.innerHeight), 0.25, 90);

    // Camera orbit & target smoothing state
    this.presetIdx = 0;
    this.yaw = CAMERA_PRESETS.hero.yaw;
    this.pitch = CAMERA_PRESETS.hero.pitch;
    this.dist = CAMERA_PRESETS.hero.dist;
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
    this.targetDist = this.dist;
    this.lookTarget = new THREE.Vector3(0, 0.56, 0);
    this.desiredLookTarget = new THREE.Vector3(0, 0.56, 0);
    this.idleTimer = 0;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.activePointers = new Map();
    this.pinchStartDist = 0;

    // Staging state
    this.mood = 'studio';
    this.mode = 'multi';
    this.focus = 'both';
    this.lightsOn = false;
    this.slots = [null, null]; // [{ specId, carModel }]

    // Bake procedural HDR PMREM environments for all 3 lighting moods
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.envMaps = {
      studio: this._bakeStudioEnv('studio'),
      sunset: this._bakeStudioEnv('sunset'),
      night: this._bakeStudioEnv('night'),
    };
    this.scene.environment = this.envMaps.studio;

    this._buildArchitecture();
    this._bindInteraction();
    this.setMood('studio');
  }

  _bakeStudioEnv(mood) {
    const envScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(20, 24, 16);

    if (mood === 'sunset') {
      const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: {},
        vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          varying vec3 vP;
          void main(){
            float h = clamp(vP.y, -0.2, 1.0);
            vec3 sky = mix(vec3(0.45, 0.18, 0.08), vec3(0.08, 0.14, 0.34), smoothstep(0.0, 0.72, h));
            float sunBand = exp(-abs(h - 0.05) * 9.0) * smoothstep(-0.3, 0.8, vP.z);
            sky += vec3(3.6, 1.5, 0.55) * sunBand;
            if (h < 0.0) sky = mix(vec3(0.18, 0.10, 0.08), vec3(0.03, 0.03, 0.04), clamp(-h * 4.0, 0.0, 1.0));
            gl_FragColor = vec4(sky, 1.0);
          }
        `,
      });
      envScene.add(new THREE.Mesh(domeGeo, mat));
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 2.2),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 2.1, 0.9), side: THREE.DoubleSide })
      );
      strip.position.set(0, 1.8, 12);
      strip.lookAt(0, 0, 0);
      envScene.add(strip);
    } else if (mood === 'night') {
      envScene.background = new THREE.Color(0.02, 0.03, 0.055);
      // Crisp pit-garage ceiling fluorescent strips
      for (const z of [-4.5, 0, 4.5]) {
        const bar = new THREE.Mesh(
          new THREE.PlaneGeometry(12, 0.9),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 4.2, 5.2), side: THREE.DoubleSide })
        );
        bar.position.set(0, 7.2, z);
        bar.rotation.x = Math.PI / 2;
        envScene.add(bar);
      }
      // Cyan & warm side accent tubes for dramatic dark paint curves
      const cyan = new THREE.Mesh(
        new THREE.PlaneGeometry(12, 1.1),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.6, 4.4), side: THREE.DoubleSide })
      );
      cyan.position.set(-10, 2.5, 0);
      cyan.lookAt(0, 0.8, 0);
      envScene.add(cyan);

      const amber = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 0.9),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.4, 0.4), side: THREE.DoubleSide })
      );
      amber.position.set(10, 2.1, -1.5);
      amber.lookAt(0, 0.8, 0);
      envScene.add(amber);
    } else {
      // 'studio': Iconic high-contrast automotive photography softbox lightroom!
      envScene.background = new THREE.Color(0.04, 0.048, 0.062);

      // Large bright overhead main softbox diffuser (creates signature liquid hood/roof stripe!)
      const mainBox = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 3.2),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(3.8, 3.9, 4.2), side: THREE.DoubleSide })
      );
      mainBox.position.set(0, 7.5, 0.5);
      mainBox.rotation.x = Math.PI / 2;
      envScene.add(mainBox);

      // Secondary parallel rear LED strip
      const backStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 1.2),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.6, 3.0), side: THREE.DoubleSide })
      );
      backStrip.position.set(0, 6.2, -5.5);
      backStrip.rotation.x = Math.PI / 2.6;
      envScene.add(backStrip);

      // Cool side grazing softbox (defines sculpted side doors & wheel arches!)
      const leftRim = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 2.0),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 2.4, 3.4), side: THREE.DoubleSide })
      );
      leftRim.position.set(-11, 2.6, 0.5);
      leftRim.lookAt(0, 0.7, 0);
      envScene.add(leftRim);

      // Warm opposite fill strip for rich contrast
      const rightRim = new THREE.Mesh(
        new THREE.PlaneGeometry(12, 1.8),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 2.3, 1.9), side: THREE.DoubleSide })
      );
      rightRim.position.set(11, 2.8, 1.5);
      rightRim.lookAt(0, 0.7, 0);
      envScene.add(rightRim);

      // Subtle low horizon bounce strip
      const lowStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 1.0),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.2, 1.4), side: THREE.DoubleSide })
      );
      lowStrip.position.set(0, 0.8, 11);
      lowStrip.lookAt(0, 0.6, 0);
      envScene.add(lowStrip);
    }

    const rt = this.pmrem.fromScene(envScene, 0.035);
    return rt.texture;
  }

  _buildArchitecture() {
    // 3-point + hemisphere studio rig
    this.hemi = new THREE.HemisphereLight(0xd8e4f4, 0x242832, 0.85);
    this.scene.add(this.hemi);

    this.keyLight = new THREE.DirectionalLight(0xfff5e8, 2.3);
    this.keyLight.position.set(5.5, 9.5, 6.2);
    this.keyLight.castShadow = true;
    const shadowSize = this.isMobile ? 1024 : 2048;
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 26;
    const d = 7.2;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.00025;
    this.keyLight.shadow.normalBias = 0.015;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x9ac8ff, 1.45);
    this.rimLight.position.set(-7.5, 4.8, -6.5);
    this.scene.add(this.rimLight);

    // Subtle front fill for grille & interior readability
    this.fillLight = new THREE.DirectionalLight(0xeef2f8, 0.58);
    this.fillLight.position.set(0, 2.4, 8.5);
    this.scene.add(this.fillLight);

    // Polished dark architectural concrete floor
    const floorGeo = new THREE.CircleGeometry(38, 64);
    floorGeo.rotateX(-Math.PI / 2);
    this.floorMat = new THREE.MeshPhysicalMaterial({
      map: this.textures.studioFloor?.map || null,
      roughnessMap: this.textures.studioFloor?.roughnessMap || null,
      color: MOOD_CONFIGS.studio.floorTint,
      roughness: 0.30,
      metalness: 0.16,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.72,
    });
    const floor = new THREE.Mesh(floorGeo, this.floorMat);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Seamless dark studio cyclorama backdrop cylinder (soft radial horizon falloff)
    const wallGeo = new THREE.CylinderGeometry(24, 24, 16, 48, 1, true);
    const wallMat = new THREE.MeshBasicMaterial({
      color: 0x0f131a,
      side: THREE.BackSide,
      fog: true,
    });
    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.y = 7.9;
    this.scene.add(wall);

    // Visible suspended architectural LED light bars overhead
    this.overheadBars = [];
    this.barMat = new THREE.MeshBasicMaterial({
      color: 0xeef4ff,
      transparent: true,
      opacity: 0.92,
    });
    for (const bx of [-3.2, 0, 3.2]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 7.6), this.barMat);
      bar.position.set(bx, 5.4, 0);
      this.scene.add(bar);
      this.overheadBars.push(bar);
    }

    // Single-player centered glowing hairline plinth ring
    const ringMatSingle = new THREE.MeshBasicMaterial({ color: 0xe8b85a, transparent: true, opacity: 0.52 });
    const ringGeoS = new THREE.RingGeometry(2.95, 2.985, 96);
    ringGeoS.rotateX(-Math.PI / 2);
    this.singleRing = new THREE.Mesh(ringGeoS, ringMatSingle);
    this.singleRing.position.y = 0.006;
    this.scene.add(this.singleRing);

    // 2P Twin-bay hairline rings (P1 crimson, P2 cobalt)
    this.twinRings = new THREE.Group();
    const ringGeoT = new THREE.RingGeometry(2.68, 2.715, 80);
    ringGeoT.rotateX(-Math.PI / 2);
    const r1 = new THREE.Mesh(ringGeoT, new THREE.MeshBasicMaterial({ color: 0xe63946, transparent: true, opacity: 0.60 }));
    r1.position.set(-2.35, 0.006, 0.15);
    const r2 = new THREE.Mesh(ringGeoT, new THREE.MeshBasicMaterial({ color: 0x2ea8ff, transparent: true, opacity: 0.60 }));
    r2.position.set(2.35, 0.006, 0.15);
    this.twinRings.add(r1, r2);
    this.scene.add(this.twinRings);

    // Soft twin headlight floor glow pools (shown when headlights are toggled ON!)
    this.headlightPoolMat = new THREE.MeshBasicMaterial({
      color: 0xfff0cc,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const poolGeo = new THREE.PlaneGeometry(2.4, 4.4);
    poolGeo.rotateX(-Math.PI / 2);
    this.lightPools = [
      new THREE.Mesh(poolGeo, this.headlightPoolMat),
      new THREE.Mesh(poolGeo, this.headlightPoolMat),
    ];
    this.lightPools.forEach((p) => { p.position.y = 0.012; this.scene.add(p); });
  }

  _getPinchDist() {
    const pts = Array.from(this.activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  _bindInteraction() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      c.setPointerCapture?.(e.pointerId);

      if (this.activePointers.size === 1) {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        c.style.cursor = 'grabbing';
      } else if (this.activePointers.size === 2) {
        this.dragging = false;
        this.pinchStartDist = this._getPinchDist();
      }
      this.idleTimer = 4.0;
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.active || !this.activePointers.has(e.pointerId)) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activePointers.size === 2) {
        const curDist = this._getPinchDist();
        if (this.pinchStartDist > 10 && curDist > 10) {
          const delta = this.pinchStartDist - curDist;
          this.targetDist = THREE.MathUtils.clamp(this.targetDist + delta * 0.018, 3.6, 12.8);
          this.pinchStartDist = curDist;
          this.idleTimer = 4.0;
        }
        return;
      }

      if (this.activePointers.size === 1 && this.dragging) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.targetYaw -= dx * 0.0068;
        this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.0048, 0.04, 1.05);
        this.idleTimer = 4.0;
      }
    });
    const endDrag = (e) => {
      if (e && e.pointerId !== undefined) {
        this.activePointers.delete(e.pointerId);
      } else {
        this.activePointers.clear();
      }
      if (this.activePointers.size === 1) {
        const rem = this.activePointers.values().next().value;
        this.lastX = rem.x;
        this.lastY = rem.y;
        this.dragging = true;
        this.pinchStartDist = 0;
      } else if (this.activePointers.size === 0) {
        this.dragging = false;
        this.pinchStartDist = 0;
        if (this.active) c.style.cursor = 'grab';
      }
    };
    c.addEventListener('pointerup', endDrag);
    c.addEventListener('pointercancel', endDrag);
    c.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && this.activePointers.has(e.pointerId)) endDrag(e);
    });
    c.addEventListener('wheel', (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.targetDist = THREE.MathUtils.clamp(this.targetDist + e.deltaY * 0.0045, 3.6, 12.8);
      this.idleTimer = 3.5;
    }, { passive: false });
  }

  setActive(isActive) {
    this.active = isActive;
    this.canvas.style.cursor = isActive ? 'grab' : 'default';
  }

  setMood(moodId) {
    const cfg = MOOD_CONFIGS[moodId] || MOOD_CONFIGS.studio;
    this.mood = moodId;
    this.scene.background.setHex(cfg.bg);
    this.scene.fog.color.setHex(cfg.fog);
    this.scene.fog.density = cfg.fogDensity;
    this.scene.environment = this.envMaps[moodId] || this.envMaps.studio;

    this.keyLight.color.setHex(cfg.keyColor);
    this.keyLight.intensity = cfg.keyIntensity;
    this.rimLight.color.setHex(cfg.rimColor);
    this.rimLight.intensity = cfg.rimIntensity;
    this.hemi.color.setHex(cfg.hemiTop);
    this.hemi.groundColor.setHex(cfg.hemiBot);
    this.hemi.intensity = cfg.hemiIntensity;
    this.floorMat.color.setHex(cfg.floorTint);
    this.barMat.color.setHex(cfg.barColor);
    this.barMat.opacity = cfg.barOpacity;

    const env = this.envMaps[moodId] || this.envMaps.studio;
    this.slots.forEach((slot) => {
      if (slot && slot.carModel && slot.carModel.setDynamicEnvMap) {
        slot.carModel.setDynamicEnvMap(env);
      }
    });

    this.setLightsOn(cfg.autoLights);
  }

  setLightsOn(on) {
    this.lightsOn = !!on;
    this.slots.forEach((slot) => {
      if (slot?.carModel?.setHeadlightsOn) slot.carModel.setHeadlightsOn(this.lightsOn);
    });
    this.headlightPoolMat.opacity = this.lightsOn ? (this.mood === 'night' ? 0.34 : 0.16) : 0.0;
  }

  toggleLights() {
    this.setLightsOn(!this.lightsOn);
    return this.lightsOn;
  }

  cycleCameraPreset() {
    this.presetIdx = (this.presetIdx + 1) % PRESET_ORDER.length;
    const key = PRESET_ORDER[this.presetIdx];
    const p = CAMERA_PRESETS[key];
    this.targetYaw = p.yaw;
    this.targetPitch = p.pitch;
    this.targetDist = this.mode === 'multi' && this.focus === 'both' ? p.dist + 2.4 : p.dist;
    this.idleTimer = 5.0;
    return p.label;
  }

  setFocus(focus) {
    this.focus = focus;
    if (this.mode === 'single') {
      this.desiredLookTarget.set(0, 0.56, 0);
      this.targetDist = Math.min(this.targetDist, 6.2);
    } else if (focus === 'p1') {
      this.desiredLookTarget.set(-2.35, 0.56, 0.15);
      this.targetDist = 5.6;
      this.targetYaw = 0.52;
    } else if (focus === 'p2') {
      this.desiredLookTarget.set(2.35, 0.56, 0.15);
      this.targetDist = 5.6;
      this.targetYaw = -0.52;
    } else {
      this.desiredLookTarget.set(0, 0.56, 0.15);
      this.targetDist = 8.4;
      this.targetYaw = 0.08;
      this.targetPitch = 0.21;
    }
    this.idleTimer = 4.0;
  }

  /**
   * Synchronizes the 1P or 2P staged cars. Rebuilds geometry only when car spec ID changes;
   * updates paint instantaneously with zero stutter!
   */
  syncCars({ mode, specs, paints, focus }) {
    const modeChanged = this.mode !== mode;
    this.mode = mode;

    this.singleRing.visible = mode === 'single';
    this.twinRings.visible = mode === 'multi';

    const count = mode === 'single' ? 1 : 2;
    const env = this.envMaps[this.mood] || this.envMaps.studio;

    for (let i = 0; i < 2; i++) {
      if (i >= count) {
        if (this.slots[i]?.carModel) {
          this.scene.remove(this.slots[i].carModel.root);
          this.slots[i] = null;
        }
        this.lightPools[i].visible = false;
        continue;
      }

      const spec = specs[i];
      const paint = paints[i] || spec;

      if (!this.slots[i] || this.slots[i].specId !== spec.id) {
        if (this.slots[i]?.carModel) this.scene.remove(this.slots[i].carModel.root);
        const carModel = buildCarModel(
          { ...spec, paintColor: paint.paintColor, flakeColor: paint.flakeColor },
          this.textures,
          { csm: null }
        );
        carModel.setDynamicEnvMap(env);
        carModel.setDriverVisible(false);
        carModel.setHeadlightsOn(this.lightsOn);
        this.scene.add(carModel.root);
        this.slots[i] = { specId: spec.id, carModel };

        // Auto-swap in licensed GLB if placed in assets/models/
        const requestId = spec.id;
        if (spec.modelUrl) {
          loadVehicleGLB(spec.modelUrl, { envMap: env }).then((glbRoot) => {
            if (!glbRoot || !this.slots[i] || this.slots[i].specId !== requestId) return;
            const m = this.slots[i].carModel;
            m.chassis.visible = false;
            m.wheels.forEach((w) => { w.steerPivot.visible = false; });
            m.root.add(glbRoot);
          });
        }
      } else {
        // Instant paint update — zero rebuild!
        this.slots[i].carModel.setPaint(paint.paintColor, paint.flakeColor);
        this.slots[i].carModel.setHeadlightsOn(this.lightsOn);
      }

      // Position and angle neatly on studio floor
      const root = this.slots[i].carModel.root;
      if (mode === 'single') {
        root.position.set(0, 0, 0);
        root.rotation.set(0, -0.04, 0);
        this.lightPools[i].visible = true;
        this.lightPools[i].position.set(0, 0.012, 3.85);
        this.lightPools[i].rotation.y = -0.04;
      } else {
        const px = i === 0 ? -2.35 : 2.35;
        const rotY = i === 0 ? 0.32 : -0.32;
        root.position.set(px, 0, 0.15);
        root.rotation.set(0, rotY, 0);
        this.lightPools[i].visible = true;
        this.lightPools[i].position.set(px + Math.sin(rotY) * 3.85, 0.012, 0.15 + Math.cos(rotY) * 3.85);
        this.lightPools[i].rotation.y = rotY;
      }
    }

    if (modeChanged || focus) {
      this.setFocus(focus || (mode === 'single' ? 'p1' : 'both'));
    }
  }

  render(dt) {
    if (!this.active) return;

    if (!this.dragging) {
      if (this.idleTimer > 0) this.idleTimer -= dt;
      else this.targetYaw += dt * 0.14;
    }

    const damp = Math.min(1, dt * 6.5);
    this.yaw = THREE.MathUtils.lerp(this.yaw, this.targetYaw, damp);
    this.pitch = THREE.MathUtils.lerp(this.pitch, this.targetPitch, damp);
    this.dist = THREE.MathUtils.lerp(this.dist, this.targetDist, damp);
    this.lookTarget.lerp(this.desiredLookTarget, damp);

    const cssW = window.innerWidth;
    const cssH = window.innerHeight;
    const aspect = cssW / Math.max(1, cssH);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // Auto-pull camera back slightly in portrait mobile viewports so entire car fits cleanly
    const portraitBoost = aspect < 1.0 ? Math.min(1.62, (1.0 / Math.max(0.50, aspect)) * 0.86) : 1.0;
    const effDist = this.dist * portraitBoost;

    const cx = this.lookTarget.x + Math.sin(this.yaw) * Math.cos(this.pitch) * effDist;
    const cy = this.lookTarget.y + Math.sin(this.pitch) * effDist + 0.18;
    const cz = this.lookTarget.z + Math.cos(this.yaw) * Math.cos(this.pitch) * effDist;
    this.camera.position.set(cx, Math.max(0.45, cy), cz);
    this.camera.lookAt(this.lookTarget);

    // Save race pipeline colorSpace/toneMapping and render showroom with crisp ACES Filmic sRGB!
    const r = this.renderer;
    const prevCS = r.outputColorSpace;
    const prevTM = r.toneMapping;
    const prevExp = r.toneMappingExposure;

    r.setRenderTarget(null);
    r.setScissorTest(false);
    r.setViewport(0, 0, cssW, cssH);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = (MOOD_CONFIGS[this.mood] || MOOD_CONFIGS.studio).exposure;
    r.clear(true, true, false);
    r.render(this.scene, this.camera);

    // Restore race post-processing pipeline settings immediately
    r.outputColorSpace = prevCS;
    r.toneMapping = prevTM;
    r.toneMappingExposure = prevExp;
  }
}
