import * as THREE from 'three';
import { buildCarModel } from './car.js?v=54';
import { loadVehicleGLB } from './modelLoader.js?v=54';

const CAMERA_PRESETS = {
  hero:  { yaw: 0.64, pitch: 0.15, dist: 5.45, yOff: 0.56, label: 'HERO' },
  front: { yaw: 0.10, pitch: 0.11, dist: 5.20, yOff: 0.48, label: 'FRONT' },
  side:  { yaw: Math.PI * 0.5, pitch: 0.08, dist: 5.85, yOff: 0.54, label: 'SIDE' },
  rear:  { yaw: Math.PI - 0.36, pitch: 0.15, dist: 5.45, yOff: 0.56, label: 'REAR' },
  top:   { yaw: 0.48, pitch: 0.90, dist: 7.1, yOff: 0.35, label: 'TOP' },
};
const PRESET_ORDER = ['hero', 'front', 'side', 'rear', 'top'];

const MOOD_CONFIGS = {
  studio: {
    bg: 0x0a0d13,
    fog: 0x0b0f17,
    fogDensity: 0.017,
    exposure: 1.24,
    keyColor: 0xfff5e4,
    keyIntensity: 3.15,
    rimColor: 0x8cc8ff,
    rimIntensity: 2.35,
    hemiTop: 0xdce8fa,
    hemiBot: 0x1c202a,
    hemiIntensity: 0.86,
    barColor: 0xf4f8ff,
    barOpacity: 0.96,
    autoLights: false,
    floorTint: 0x222732,
    ribColor: 0xc8dcff,
    ribOpacity: 0.44,
    accentHex: 0xe8b85a,
    wallTint: 0x111722,
    wallTop: 0x06080d,
    wallHorizon: 0x1f283a,
  },
  sunset: {
    bg: 0x1f1512,
    fog: 0x2b1b15,
    fogDensity: 0.017,
    exposure: 1.24,
    keyColor: 0xffb36c,
    keyIntensity: 3.4,
    rimColor: 0x7ab8ff,
    rimIntensity: 1.55,
    hemiTop: 0xffd2a8,
    hemiBot: 0x3b2822,
    hemiIntensity: 1.04,
    barColor: 0xffd5a6,
    barOpacity: 0.62,
    autoLights: true,
    floorTint: 0x332824,
    ribColor: 0xffa860,
    ribOpacity: 0.36,
    accentHex: 0xff9b42,
    wallTint: 0x1c1414,
  },
  night: {
    bg: 0x070a11,
    fog: 0x080c15,
    fogDensity: 0.022,
    exposure: 1.34,
    keyColor: 0xd4e8ff,
    keyIntensity: 2.1,
    rimColor: 0x38bdf8,
    rimIntensity: 2.45,
    hemiTop: 0x5c78a8,
    hemiBot: 0x151a26,
    hemiIntensity: 0.68,
    barColor: 0xdcf0ff,
    barOpacity: 0.90,
    autoLights: true,
    floorTint: 0x1b202e,
    ribColor: 0x38bdf8,
    ribOpacity: 0.40,
    accentHex: 0x38bdf8,
    wallTint: 0x090d16,
  },
  neon: {
    bg: 0x060614,
    fog: 0x0c0824,
    fogDensity: 0.022,
    exposure: 1.38,
    keyColor: 0x00e5ff,
    keyIntensity: 2.25,
    rimColor: 0xff2ec4,
    rimIntensity: 3.05,
    hemiTop: 0x3a2085,
    hemiBot: 0x0b1730,
    hemiIntensity: 0.78,
    barColor: 0x00f0ff,
    barOpacity: 0.96,
    autoLights: true,
    floorTint: 0x15162b,
    ribColor: 0xff2ec4,
    ribOpacity: 0.56,
    accentHex: 0x00f0ff,
    wallTint: 0x0a081b,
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

    // Camera orbit & target smoothing state (cinematic intro glide on boot!)
    this.presetIdx = 0;
    this.yaw = CAMERA_PRESETS.hero.yaw + 0.58;
    this.pitch = 0.27;
    this.dist = 8.4;
    this.targetYaw = CAMERA_PRESETS.hero.yaw;
    this.targetPitch = CAMERA_PRESETS.hero.pitch;
    this.targetDist = CAMERA_PRESETS.hero.dist;
    this.lookTarget = new THREE.Vector3(0, 0.56, 0);
    this.desiredLookTarget = new THREE.Vector3(0, 0.56, 0);
    this.idleTimer = 2.8;
    this.pulseTimer = 0;
    this.activeAccentColor = new THREE.Color(0xe8b85a);
    this.targetAccentColor = new THREE.Color(0xe8b85a);
    this.autoSpin = true;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.activePointers = new Map();
    this.pinchStartDist = 0;

    // Staging state (supports up to 4 cars in PS5 Show-Off V-formation!)
    this.mood = 'studio';
    this.mode = 'multi';
    this.focus = 'both';
    this.showoffAngle = 'front';
    this.showoffSwayTime = 0;
    this.podiumLayout = 'split';
    this.podiumSlotHeights = [0.28, 0.14, 0.08, 0.02];
    this.lastSlotCount = 0;
    this.lightsOn = false;
    this.slotLightsOn = [false, false, false, false];
    this.slotRevTimers = [0, 0, 0, 0];
    this.slots = [null, null, null, null]; // [{ specId, carModel }]

    // Bake procedural HDR PMREM environments for all 4 lighting moods
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.envMaps = {
      studio: this._bakeStudioEnv('studio'),
      sunset: this._bakeStudioEnv('sunset'),
      night: this._bakeStudioEnv('night'),
      neon: this._bakeStudioEnv('neon'),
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
    } else if (mood === 'neon') {
      envScene.background = new THREE.Color(0.015, 0.012, 0.045);
      // Cyan overhead + left softbox
      const cyanTop = new THREE.Mesh(
        new THREE.PlaneGeometry(13, 1.8),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 4.2, 5.2), side: THREE.DoubleSide })
      );
      cyanTop.position.set(-2.5, 7.2, 0);
      cyanTop.rotation.x = Math.PI / 2;
      envScene.add(cyanTop);

      const cyanSide = new THREE.Mesh(
        new THREE.PlaneGeometry(12, 1.4),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 3.6, 5.0), side: THREE.DoubleSide })
      );
      cyanSide.position.set(-10.5, 2.3, 0.4);
      cyanSide.lookAt(0, 0.8, 0);
      envScene.add(cyanSide);

      // Magenta / violet opposite rim tube for signature cyberpunk paint highlights
      const magSide = new THREE.Mesh(
        new THREE.PlaneGeometry(12, 1.6),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(4.8, 0.4, 3.6), side: THREE.DoubleSide })
      );
      magSide.position.set(10.5, 2.4, -0.5);
      magSide.lookAt(0, 0.8, 0);
      envScene.add(magSide);

      const magTop = new THREE.Mesh(
        new THREE.PlaneGeometry(13, 1.2),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 0.35, 3.0), side: THREE.DoubleSide })
      );
      magTop.position.set(2.5, 6.8, -1.0);
      magTop.rotation.x = Math.PI / 2;
      envScene.add(magTop);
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

      // Dual-tone specular horizon reflection strips (cool ice left + warm champagne-gold right!)
      const horizonCool = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 1.3),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.1, 3.0), side: THREE.DoubleSide })
      );
      horizonCool.position.set(-10, 0.9, 9);
      horizonCool.lookAt(0, 0.6, 0);
      envScene.add(horizonCool);

      const horizonWarm = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 1.1),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.95, 1.1), side: THREE.DoubleSide })
      );
      horizonWarm.position.set(10, 0.85, 8);
      horizonWarm.lookAt(0, 0.6, 0);
      envScene.add(horizonWarm);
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
    const shadowSize = this.isMobile ? 512 : 1024;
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
    this.fillLight = new THREE.DirectionalLight(0xeef4ff, 0.85);
    this.fillLight.position.set(0, 2.6, 8.8);
    this.scene.add(this.fillLight);

    // Interactive sweeping overhead showroom spotlights (dynamic paintwork highlights)
    this.sweepSpotL = new THREE.SpotLight(0x8cc8ff, 18.0, 28, Math.PI * 0.16, 0.72, 1.4);
    this.sweepSpotL.position.set(-5.5, 6.2, 3.2);
    this.sweepTargetL = new THREE.Object3D();
    this.sweepTargetL.position.set(-1.5, 0.6, 0);
    this.scene.add(this.sweepTargetL);
    this.sweepSpotL.target = this.sweepTargetL;
    this.scene.add(this.sweepSpotL);

    this.sweepSpotR = new THREE.SpotLight(0xffb86c, 16.0, 28, Math.PI * 0.16, 0.72, 1.4);
    this.sweepSpotR.position.set(5.5, 6.2, 3.2);
    this.sweepTargetR = new THREE.Object3D();
    this.sweepTargetR.position.set(1.5, 0.6, 0);
    this.scene.add(this.sweepTargetR);
    this.sweepSpotR.target = this.sweepTargetR;
    this.scene.add(this.sweepSpotR);

    // Glowing architectural floor ring around the showroom stage
    this.heroRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const heroRing = new THREE.Mesh(new THREE.RingGeometry(4.95, 5.18, 72), this.heroRingMat);
    heroRing.rotation.x = -Math.PI / 2;
    heroRing.position.y = 0.018;
    this.scene.add(heroRing);
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(7.6, 7.72, 84), this.heroRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.016;
    this.scene.add(outerRing);

    // Polished dark architectural concrete floor (fast standard shader on mobile GPUs!)
    const floorGeo = new THREE.CircleGeometry(38, this.isMobile ? 40 : 64);
    floorGeo.rotateX(-Math.PI / 2);
    this.floorMat = this.isMobile
      ? new THREE.MeshStandardMaterial({
          map: this.textures.studioFloor?.map || null,
          roughnessMap: this.textures.studioFloor?.roughnessMap || null,
          color: MOOD_CONFIGS.studio.floorTint,
          roughness: 0.28,
          metalness: 0.24,
          envMapIntensity: 0.85,
        })
      : new THREE.MeshPhysicalMaterial({
          map: this.textures.studioFloor?.map || null,
          roughnessMap: this.textures.studioFloor?.roughnessMap || null,
          color: MOOD_CONFIGS.studio.floorTint,
          roughness: 0.24,
          metalness: 0.22,
          clearcoat: 0.78,
          clearcoatRoughness: 0.18,
          envMapIntensity: 0.85,
        });
    const floor = new THREE.Mesh(floorGeo, this.floorMat);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Gradient Supercar Atrium cyclorama dome wall (rich architectural depth, mood-reactive!)
    const wallGeo = new THREE.CylinderGeometry(23, 23, 18, 56, 1, true);
    this.wallMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTopCol: { value: new THREE.Color(0x06080d) },
        uMidCol: { value: new THREE.Color(0x1f283a) },
        uBotCol: { value: new THREE.Color(0x0a0d14) },
        uAccent: { value: new THREE.Color(0xe8b85a) },
      },
      vertexShader: `varying vec2 vUv; varying vec3 vWp; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vWp = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `
        uniform vec3 uTopCol;
        uniform vec3 uMidCol;
        uniform vec3 uBotCol;
        uniform vec3 uAccent;
        varying vec2 vUv;
        varying vec3 vWp;
        void main(){
          float h = clamp(vUv.y, 0.0, 1.0);
          vec3 col = mix(uBotCol, uMidCol, smoothstep(0.0, 0.16, h));
          col = mix(col, uTopCol, smoothstep(0.18, 0.78, h));
          float band = exp(-pow((h - 0.11) * 14.0, 2.0));
          col += mix(uMidCol, uAccent, 0.28) * band * 0.42;
          float ang = atan(vWp.z, vWp.x);
          float flute = 0.90 + 0.10 * cos(ang * 48.0);
          gl_FragColor = vec4(col * flute, 1.0);
        }
      `,
    });
    const wall = new THREE.Mesh(wallGeo, this.wallMat);
    wall.position.y = 8.4;
    this.scene.add(wall);

    // 16 architectural gallery wall pilasters + recessed glowing vertical accent strips
    this.ribMat = new THREE.MeshBasicMaterial({
      color: 0xd8e8ff,
      transparent: true,
      opacity: 0.44,
    });
    this.ribMatsAlt = new THREE.MeshBasicMaterial({
      color: 0xe8b85a,
      transparent: true,
      opacity: 0.36,
    });
    const pilasterMat = new THREE.MeshStandardMaterial({
      color: 0x161c28,
      roughness: 0.55,
      metalness: 0.42,
    });
    const ribGeo = new THREE.BoxGeometry(0.12, 8.2, 0.08);
    const pilasterGeo = new THREE.BoxGeometry(1.15, 11.5, 0.48);
    const ribCount = 16;
    for (let i = 0; i < ribCount; i++) {
      const ang = (i / ribCount) * Math.PI * 2;
      const rad = 16.8;
      const pil = new THREE.Mesh(pilasterGeo, pilasterMat);
      pil.position.set(Math.sin(ang) * (rad + 0.35), 5.6, Math.cos(ang) * (rad + 0.35));
      pil.lookAt(0, 5.6, 0);
      this.scene.add(pil);

      const col = new THREE.Mesh(ribGeo, i % 4 === 0 ? this.ribMatsAlt : this.ribMat);
      col.position.set(Math.sin(ang) * rad, 4.1, Math.cos(ang) * rad);
      col.lookAt(0, 4.1, 0);
      this.scene.add(col);
    }

    // Concentric architectural ceiling skylight diffuser rings
    const skylightOuter = new THREE.Mesh(
      new THREE.TorusGeometry(8.8, 0.09, 8, 96).rotateX(Math.PI / 2),
      this.ribMatsAlt
    );
    skylightOuter.position.y = 6.2;
    this.scene.add(skylightOuter);
    const skylightInner = new THREE.Mesh(
      new THREE.TorusGeometry(5.2, 0.06, 8, 96).rotateX(Math.PI / 2),
      this.ribMat
    );
    skylightInner.position.y = 6.35;
    this.scene.add(skylightInner);

    // Subtle soft volumetric overhead spotlight cone (ultra-cheap additive cone, zero light cost!)
    this.heroConeMat = new THREE.MeshBasicMaterial({
      color: 0xe8f2ff,
      transparent: true,
      opacity: 0.042,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.heroCone = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 5.8, 6.4, 32, 1, true), this.heroConeMat);
    this.heroCone.position.y = 3.2;
    this.scene.add(this.heroCone);

    // Architectural glowing double horizon halo rings around the cyclorama perimeter
    const wallRing = new THREE.Mesh(
      new THREE.TorusGeometry(16.2, 0.055, 8, 96).rotateX(Math.PI / 2),
      this.ribMat
    );
    wallRing.position.y = 0.24;
    this.scene.add(wallRing);
    const upperRing = new THREE.Mesh(
      new THREE.TorusGeometry(16.5, 0.032, 8, 96).rotateX(Math.PI / 2),
      this.ribMatsAlt
    );
    upperRing.position.y = 6.8;
    this.scene.add(upperRing);

    // Visible suspended architectural LED light bars overhead
    this.overheadBars = [];
    this.barMat = new THREE.MeshBasicMaterial({
      color: 0xf4f8ff,
      transparent: true,
      opacity: 0.96,
    });
    for (const bx of [-3.2, 0, 3.2]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 8.6), this.barMat);
      bar.position.set(bx, 5.4, 0);
      this.scene.add(bar);
      this.overheadBars.push(bar);
    }

    // Sculpted single-player circular turntable podium (brushed dark metal + chamfered LED ring!)
    this.singleStage = new THREE.Group();
    const podiumMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e232e,
      metalness: 0.58,
      roughness: 0.26,
      clearcoat: 0.72,
      clearcoatRoughness: 0.22,
    });
    const podiumDisc = new THREE.Mesh(new THREE.CylinderGeometry(3.02, 3.22, 0.075, 72), podiumMat);
    podiumDisc.position.y = -0.036;
    podiumDisc.receiveShadow = true;
    this.singleStage.add(podiumDisc);

    this.singleRingMat = new THREE.MeshBasicMaterial({ color: 0xe8b85a, transparent: true, opacity: 0.85 });
    const ringGeoS = new THREE.RingGeometry(2.96, 3.04, 96);
    ringGeoS.rotateX(-Math.PI / 2);
    this.singleRing = new THREE.Mesh(ringGeoS, this.singleRingMat);
    this.singleRing.position.y = 0.005;
    this.singleStage.add(this.singleRing);

    const outerHaloS = new THREE.Mesh(
      new THREE.RingGeometry(3.18, 3.28, 96).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xe8b85a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    outerHaloS.position.y = 0.004;
    this.singleStage.add(outerHaloS);
    this.outerHaloSMat = outerHaloS.material;
    this.scene.add(this.singleStage);

    // 2P Twin-bay sculpted metallic plinths (zero ring overlap — crisp 0.46m gap between P1 crimson & P2 cobalt!)
    this.twinRings = new THREE.Group();
    const twinDiscGeo = new THREE.CylinderGeometry(2.12, 2.26, 0.068, 56);
    const ringGeoT = new THREE.RingGeometry(2.06, 2.14, 80);
    ringGeoT.rotateX(-Math.PI / 2);
    const d1 = new THREE.Mesh(twinDiscGeo, podiumMat);
    d1.position.set(-2.35, -0.034, 0.15);
    d1.receiveShadow = true;
    const r1 = new THREE.Mesh(ringGeoT, new THREE.MeshBasicMaterial({ color: 0xe63946, transparent: true, opacity: 0.78 }));
    r1.position.set(-2.35, 0.005, 0.15);
    const d2 = new THREE.Mesh(twinDiscGeo, podiumMat);
    d2.position.set(2.35, -0.034, 0.15);
    d2.receiveShadow = true;
    const r2 = new THREE.Mesh(ringGeoT, new THREE.MeshBasicMaterial({ color: 0x2ea8ff, transparent: true, opacity: 0.78 }));
    r2.position.set(2.35, 0.005, 0.15);
    this.twinRings.add(d1, r1, d2, r2);
    this.scene.add(this.twinRings);

    // 4-Car PS5 Show-Off Stage V-Formation metallic plinths (P1 crimson, P2 cobalt, P3 emerald, P4 amber)
    this.showoffStage = new THREE.Group();
    const showoffCols = [0xe63946, 0x2ea8ff, 0x22c55e, 0xf59e0b];
    const showoffCoords = [
      [-4.15, 1.15, 0.42],
      [-1.38, -0.35, 0.16],
      [1.38, -0.35, -0.16],
      [4.15, 1.15, -0.42],
    ];
    this.showoffPlinths = [];
    for (let i = 0; i < 4; i++) {
      const grp = new THREE.Group();
      const [px, pz] = showoffCoords[i];
      const disc = new THREE.Mesh(twinDiscGeo, podiumMat);
      disc.position.y = -0.034;
      disc.receiveShadow = true;
      const ring = new THREE.Mesh(ringGeoT, new THREE.MeshBasicMaterial({ color: showoffCols[i], transparent: true, opacity: 0.85 }));
      ring.position.y = 0.005;
      grp.add(disc, ring);
      grp.position.set(px, 0, pz);
      this.showoffStage.add(grp);
      this.showoffPlinths.push(grp);
    }
    this.showoffStage.visible = false;
    this.scene.add(this.showoffStage);

    // 4-Car Post-Race Podium Show-Off Stage (stepped metallic pedestals: 1st Gold, 2nd Silver, 3rd Bronze, 4th Slate)
    this.podiumStage = new THREE.Group();
    const podiumCols = [0xffd978, 0xcbd5e1, 0xe2a77b, 0x64748b];
    const podiumHeights = [0.28, 0.14, 0.08, 0.02];
    this.podiumPlinths = [];
    this.podiumRingMats = [];
    for (let i = 0; i < 4; i++) {
      const grp = new THREE.Group();
      const ph = podiumHeights[i];
      const radTop = i === 0 ? 2.28 : 2.10;
      const radBot = radTop + 0.18;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(radTop, radBot, ph, 64), podiumMat);
      disc.position.y = ph * 0.5;
      disc.receiveShadow = true;
      const rGeo = new THREE.RingGeometry(radTop - 0.08, radTop + 0.02, 80);
      rGeo.rotateX(-Math.PI / 2);
      const rMat = new THREE.MeshBasicMaterial({ color: podiumCols[i], transparent: true, opacity: i === 0 ? 0.96 : 0.84 });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.position.y = ph + 0.005;
      grp.add(disc, ring);

      if (i === 0) {
        const halo = new THREE.Mesh(
          new THREE.RingGeometry(radBot - 0.06, radBot + 0.24, 80).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({
            color: 0xffd978,
            transparent: true,
            opacity: 0.28,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        halo.position.y = 0.008;
        grp.add(halo);
      }

      this.podiumStage.add(grp);
      this.podiumPlinths.push(grp);
      this.podiumRingMats.push(rMat);
    }
    this.podiumStage.visible = false;
    this.scene.add(this.podiumStage);

    // Subtle atmospheric studio dust motes (single additive Points draw call)
    const moteCount = 60;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = 2.4 + ((i * 7) % 100) / 100 * 9.5;
      motePos[i * 3] = Math.sin(ang) * rad;
      motePos[i * 3 + 1] = 0.6 + ((i * 19) % 100) / 100 * 4.4;
      motePos[i * 3 + 2] = Math.cos(ang) * rad;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    this.dustMat = new THREE.PointsMaterial({
      color: 0xe8f0ff,
      size: 0.055,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.dustMotes = new THREE.Points(moteGeo, this.dustMat);
    this.scene.add(this.dustMotes);

    // Soft twin headlight floor glow pools (independent per slot for Show-Off Stage!)
    const poolGeo = new THREE.PlaneGeometry(2.4, 4.4);
    poolGeo.rotateX(-Math.PI / 2);
    this.lightPoolMats = [];
    this.lightPools = [];
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfff0cc,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(poolGeo, mat);
      mesh.position.y = 0.012;
      mesh.visible = false;
      this.scene.add(mesh);
      this.lightPoolMats.push(mat);
      this.lightPools.push(mesh);
    }

    // Fiery rear exhaust floor blast pools (makes silencer fire unmistakable from ANY angle!)
    const revCanvas = document.createElement('canvas');
    revCanvas.width = 128;
    revCanvas.height = 128;
    const rctx = revCanvas.getContext('2d');
    const rg = rctx.createRadialGradient(64, 52, 4, 64, 60, 62);
    rg.addColorStop(0.0, 'rgba(255, 248, 210, 0.98)');
    rg.addColorStop(0.28, 'rgba(255, 138, 36, 0.85)');
    rg.addColorStop(0.62, 'rgba(232, 54, 18, 0.42)');
    rg.addColorStop(1.0, 'rgba(180, 20, 0, 0.0)');
    rctx.fillStyle = rg;
    rctx.fillRect(0, 0, 128, 128);
    const revTex = new THREE.CanvasTexture(revCanvas);
    revTex.colorSpace = THREE.SRGBColorSpace;
    const revPoolGeo = new THREE.PlaneGeometry(2.8, 3.6);
    revPoolGeo.rotateX(-Math.PI / 2);
    this.revFlashMats = [];
    this.revFlashPools = [];
    for (let i = 0; i < 4; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        map: revTex,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const rMesh = new THREE.Mesh(revPoolGeo, rMat);
      rMesh.position.y = 0.015;
      rMesh.visible = false;
      this.scene.add(rMesh);
      this.revFlashMats.push(rMat);
      this.revFlashPools.push(rMesh);
    }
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
          this.targetDist = THREE.MathUtils.clamp(this.targetDist + delta * 0.018, 3.6, 18.5);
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
      this.targetDist = THREE.MathUtils.clamp(this.targetDist + e.deltaY * 0.0045, 3.6, 18.5);
      this.idleTimer = 3.5;
    }, { passive: false });
  }

  setActive(isActive) {
    this.active = isActive;
    this.canvas.style.cursor = isActive ? 'grab' : 'default';
  }

  setQuality(q) {
    if (this.keyLight) this.keyLight.castShadow = !!(q && q.shadows);
    if (this.dustMotes) this.dustMotes.visible = !!(q && q.id !== 'potato');
    if (this.heroCone) this.heroCone.visible = !!(q && q.id !== 'potato');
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
    if (this.wallMat?.uniforms) {
      this.wallMat.uniforms.uTopCol.value.setHex(cfg.wallTop ?? cfg.bg);
      this.wallMat.uniforms.uMidCol.value.setHex(cfg.wallHorizon ?? cfg.wallTint ?? cfg.bg);
      this.wallMat.uniforms.uBotCol.value.setHex(cfg.bg);
      this.wallMat.uniforms.uAccent.value.setHex(cfg.accentHex ?? 0xe8b85a);
    } else if (this.wallMat?.color) {
      this.wallMat.color.setHex(cfg.wallTint ?? cfg.bg);
    }
    if (this.heroConeMat) {
      this.heroConeMat.color.setHex(cfg.ribColor ?? 0xe8f2ff);
      this.heroConeMat.opacity = moodId === 'neon' ? 0.068 : (moodId === 'night' ? 0.056 : 0.04);
    }
    if (this.ribMat) {
      this.ribMat.color.setHex(cfg.ribColor ?? cfg.barColor);
      this.ribMat.opacity = cfg.ribOpacity ?? 0.42;
    }
    if (this.ribMatsAlt) this.ribMatsAlt.color.setHex(cfg.accentHex ?? 0xe8b85a);
    if (this.dustMat) this.dustMat.color.setHex(cfg.ribColor ?? 0xe8f0ff);
    if (this.mood === 'neon') this.targetAccentColor.setHex(0x00f0ff);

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
    for (let i = 0; i < 4; i++) {
      this.slotLightsOn[i] = this.lightsOn;
      this.slots[i]?.carModel?.setHeadlightsOn?.(this.lightsOn);
      if (this.lightPoolMats[i]) {
        this.lightPoolMats[i].opacity = this.lightsOn ? (this.mood === 'night' || this.mood === 'neon' ? 0.36 : 0.16) : 0.0;
      }
    }
  }

  setSlotLights(slotIdx, on) {
    if (slotIdx < 0 || slotIdx >= 4) return;
    const isOn = !!on;
    this.slotLightsOn[slotIdx] = isOn;
    this.slots[slotIdx]?.carModel?.setHeadlightsOn?.(isOn);
    if (this.lightPoolMats[slotIdx]) {
      this.lightPoolMats[slotIdx].opacity = isOn ? (this.mood === 'night' || this.mood === 'neon' ? 0.42 : 0.22) : 0.0;
    }
  }

  toggleLights() {
    this.setLightsOn(!this.lightsOn);
    return this.lightsOn;
  }

  cycleCameraPreset() {
    this.presetIdx = (this.presetIdx + 1) % PRESET_ORDER.length;
    const key = PRESET_ORDER[this.presetIdx];
    return this.setCameraPreset(key);
  }

  setCameraPreset(presetKey) {
    const p = CAMERA_PRESETS[presetKey] || CAMERA_PRESETS.hero;
    this.presetIdx = Math.max(0, PRESET_ORDER.indexOf(presetKey));
    this.targetYaw = p.yaw;
    this.targetPitch = p.pitch;
    this.targetDist = this.mode === 'multi' && this.focus === 'both' ? p.dist + 2.4 : p.dist;
    this.autoSpin = false;
    this.idleTimer = 6.0;
    return p.label;
  }

  toggleAutoSpin() {
    this.autoSpin = !this.autoSpin;
    if (this.autoSpin) this.idleTimer = 0;
    return this.autoSpin;
  }

  triggerRev(slotIdx = 0) {
    const idx = Math.max(0, Math.min(3, Number(slotIdx) || 0));
    const s = this.slots[idx];
    if (s?.carModel?.triggerShowroomRev) s.carModel.triggerShowroomRev();
    this.slotRevTimers[idx] = 1.2;
  }

  setShowoffAngle(angleKey = 'front') {
    this.showoffAngle = ['front', 'rear', 'wide'].includes(angleKey) ? angleKey : 'front';
    this.showoffSwayTime = 0;
    this.setFocus('both');
    return this.showoffAngle;
  }

  setPodiumLayout(layout = 'split') {
    this.podiumLayout = layout === 'stage' ? 'stage' : 'split';
    if (this.mode === 'podium') {
      this.setFocus('both');
    }
  }

  setFocus(focus) {
    this.focus = focus;
    if (this.mode === 'showoff' || this.mode === 'podium') {
      const cnt = Math.max(1, this.slots.filter(Boolean).length);
      const isPodium = this.mode === 'podium';
      const aspect = window.innerWidth / Math.max(1, window.innerHeight);
      const useSplitShift = isPodium && this.podiumLayout === 'split' && aspect > 1.25;
      const shiftSign = this.showoffAngle === 'rear' ? -1 : 1;
      const xShift = useSplitShift ? shiftSign * (cnt <= 1 ? 1.35 : 1.75) : 0;
      const baseDist = isPodium
        ? (cnt <= 1 ? 5.6 : (cnt === 2 ? 8.2 : (cnt === 3 ? 10.6 : 12.6)))
        : (cnt <= 1 ? 5.8 : (cnt === 2 ? 8.8 : (cnt === 3 ? 10.8 : 12.2)));
      const splitDistBoost = useSplitShift ? 1.12 : 1.0;

      if (this.showoffAngle === 'rear') {
        this.desiredLookTarget.set(xShift, isPodium ? 0.80 : 0.68, cnt >= 3 ? 0.12 : 0.08);
        this.targetDist = baseDist * 0.98 * splitDistBoost;
        this.targetYaw = Math.PI;
        this.targetPitch = 0.16;
      } else if (this.showoffAngle === 'wide') {
        this.desiredLookTarget.set(xShift, isPodium ? 0.72 : 0.62, cnt >= 3 ? 0.18 : 0.1);
        this.targetDist = (baseDist + 1.4) * splitDistBoost;
        this.targetYaw = 0.24;
        this.targetPitch = 0.34;
      } else {
        this.desiredLookTarget.set(xShift, isPodium ? 0.82 : 0.72, cnt >= 3 ? 0.12 : 0.08);
        this.targetDist = baseDist * splitDistBoost;
        this.targetYaw = 0.0;
        this.targetPitch = 0.17;
      }
      this.showoffSwayTime = 0;
      this.idleTimer = 1.6;
      return;
    } else if (this.mode === 'single') {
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
      this.targetDist = 7.6;
      this.targetYaw = 0.09;
      this.targetPitch = 0.18;
    }
    this.idleTimer = 4.0;
  }

  /**
   * Synchronizes 1P, 2P, or 1–4P PS5 Show-Off V-formation staged cars.
   */
  syncCars({ mode, specs, paints, customs, focus, count: countOverride = null, slotLights = null, slotBadges = null, slotRingColors = null }) {
    const modeChanged = this.mode !== mode;
    this.mode = mode;

    const isPodium = mode === 'podium';
    const isShowoff = mode === 'showoff' || isPodium;
    const count = isShowoff
      ? Math.max(1, Math.min(4, countOverride || specs.length || 1))
      : (mode === 'single' ? 1 : 2);
    const countChanged = this.lastSlotCount !== count;
    this.lastSlotCount = count;

    if (this.singleStage) this.singleStage.visible = mode === 'single' || (mode === 'showoff' && count === 1);
    this.twinRings.visible = mode === 'multi' || (mode === 'showoff' && count === 2);
    if (this.showoffStage) {
      this.showoffStage.visible = mode === 'showoff' && count >= 3;
      this.showoffPlinths.forEach((p, idx) => { p.visible = idx < count; });
    }
    if (this.podiumStage) {
      this.podiumStage.visible = isPodium;
      this.podiumPlinths.forEach((p, idx) => { p.visible = isPodium && idx < count; });
    }

    // Tint podium LED ring to match active car accent (or cyan in Neon mood!)
    const activeSpec = specs[mode === 'single' ? 0 : (focus === 'p2' ? 1 : 0)];
    if (activeSpec) {
      if (isPodium) this.targetAccentColor.setHex(0xffd978);
      else if (this.mood === 'neon') this.targetAccentColor.setHex(0x00f0ff);
      else this.targetAccentColor.set(activeSpec.accent || '#e8b85a');
    }

    const env = this.envMaps[this.mood] || this.envMaps.studio;
    const formations = {
      1: [[0, 0, -0.06]],
      2: [
        [-2.35, 0.15, 0.30],
        [2.35, 0.15, -0.30],
      ],
      3: [
        [-3.45, 0.48, 0.32],
        [0, -0.32, 0.0],
        [3.45, 0.48, -0.32],
      ],
      4: [
        [-3.85, 0.72, 0.34],
        [-1.28, -0.32, 0.12],
        [1.28, -0.32, -0.12],
        [3.85, 0.72, -0.34],
      ],
    };
    const podiumFormations = {
      1: [[0, 0.28, 0.2, 0.20]],
      2: [
        [-1.65, 0.28, 0.42, 0.28],
        [2.05, 0.14, -0.35, -0.30],
      ],
      3: [
        [0, 0.28, 0.55, 0.14],
        [-3.15, 0.14, -0.35, 0.38],
        [3.15, 0.08, -0.35, -0.36],
      ],
      4: [
        [-1.15, 0.28, 0.62, 0.16],
        [-3.85, 0.14, -0.28, 0.40],
        [1.65, 0.08, 0.04, -0.22],
        [4.25, 0.02, -0.82, -0.44],
      ],
    };
    const activeFormation = formations[count] || formations[4];
    const activePodium = podiumFormations[count] || podiumFormations[4];
    const defaultPodiumCols = [0xffd978, 0xcbd5e1, 0xe2a77b, 0x64748b];

    for (let i = 0; i < 4; i++) {
      if (i >= count) {
        if (this.slots[i]?.carModel) {
          this.scene.remove(this.slots[i].carModel.root);
          this.slots[i] = null;
        }
        if (this.lightPools[i]) this.lightPools[i].visible = false;
        if (this.revFlashPools[i]) this.revFlashPools[i].visible = false;
        continue;
      }

      const spec = specs[i];
      if (!spec) continue;
      const paint = paints[i] || spec;
      const cust = customs && customs[i] ? customs[i] : null;
      const lightsHere = Array.isArray(slotLights) ? !!slotLights[i] : this.lightsOn;

      if (!this.slots[i] || this.slots[i].specId !== spec.id) {
        if (this.slots[i]?.carModel) this.scene.remove(this.slots[i].carModel.root);
        const carModel = buildCarModel(
          { ...spec, paintColor: paint.paintColor, flakeColor: paint.flakeColor },
          this.textures,
          { csm: null }
        );
        carModel.setDynamicEnvMap(env);
        carModel.setDriverVisible(false);
        carModel.setHeadlightsOn(lightsHere);
        this.scene.add(carModel.root);
        this.slots[i] = { specId: spec.id, carModel };
        this.pulseTimer = 0.65;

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
        this.slots[i].carModel.setPaint(paint.paintColor, paint.flakeColor);
        this.slots[i].carModel.setHeadlightsOn(lightsHere);
      }
      this.slotLightsOn[i] = lightsHere;
      if (this.lightPoolMats[i]) {
        this.lightPoolMats[i].opacity = lightsHere ? (this.mood === 'night' || this.mood === 'neon' ? 0.42 : 0.22) : 0.0;
      }

      // Live Garage customization (Finish, Rim Color, Calipers, Spoiler, Underglow)
      const cm = this.slots[i].carModel;
      if (cust) {
        cm.setPaintFinish?.(cust.finishId);
        cm.setRimColor?.(cust.rimHex);
        cm.setCaliperColor?.(cust.caliperHex);
        cm.setSpoilerStyle?.(cust.spoilerId);
        cm.setUnderglow?.(cust.underglowHex);
      }

      // Floating overhead name/ready tag in Show-Off Stage!
      const b = Array.isArray(slotBadges) ? slotBadges[i] : null;
      if (isShowoff && b) {
        cm.setOverheadTag?.(b.name, b.tag, b.accent, true);
        cm.setBadgeLayer?.(0);
      } else {
        cm.setOverheadTag?.('', '', '#e8b85a', false);
      }

      // Position and angle neatly on studio floor or stepped podium pedestals
      const root = cm.root;
      let px, py = 0, pz, rotY;
      if (isPodium) {
        [px, py, pz, rotY] = activePodium[i];
        root.position.set(px, py, pz);
        root.rotation.set(0, rotY, 0);
        if (this.podiumPlinths[i]) {
          this.podiumPlinths[i].position.set(px, 0, pz);
        }
        if (this.podiumRingMats[i]) {
          const ringCol = Array.isArray(slotRingColors) && slotRingColors[i] ? slotRingColors[i] : defaultPodiumCols[i];
          this.podiumRingMats[i].color.set(ringCol);
        }
      } else {
        [px, pz, rotY] = activeFormation[i];
        root.position.set(px, 0, pz);
        root.rotation.set(0, rotY, 0);
        if (isShowoff && count >= 3 && this.showoffPlinths[i]) {
          this.showoffPlinths[i].position.set(px, 0, pz);
        }
      }

      if (this.lightPools[i]) {
        this.lightPools[i].visible = true;
        this.lightPools[i].position.set(px + Math.sin(rotY) * 3.85, py + 0.012, pz + Math.cos(rotY) * 3.85);
        this.lightPools[i].rotation.y = rotY;
      }
      if (this.revFlashPools[i]) {
        this.revFlashPools[i].visible = true;
        this.revFlashPools[i].position.set(px - Math.sin(rotY) * 2.55, py + 0.015, pz - Math.cos(rotY) * 2.55);
        this.revFlashPools[i].rotation.y = rotY;
      }
    }

    if (modeChanged || countChanged || focus) {
      this.setFocus(focus || (mode === 'single' ? 'p1' : 'both'));
    }
  }

  render(dt) {
    if (!this.active) return;

    // Update live showroom exhaust flames, fiery floor blast pools & chassis torque rock FX
    const nowSec = performance.now() * 0.001;
    // Cinematic drive-in entrance animation when entering the lobby!
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot || !slot.root) continue;
      if (slot._driveInProgress === undefined) {
        slot._driveInProgress = -0.22 * i;
        slot._baseZ = slot.root.position.z;
      }
      if (slot._driveInProgress < 1.0) {
        slot._driveInProgress = Math.min(1.0, slot._driveInProgress + dt * 0.72);
        const t = Math.max(0, slot._driveInProgress);
        const ease = 1 - Math.pow(1 - t, 3); // smooth cubic ease-out braking to stop
        slot.root.position.z = slot._baseZ - (1 - ease) * 14.0;
        // Subtle realistic brake nose-dive just before stopping
        const dive = t > 0.55 && t < 0.99 ? Math.sin(((t - 0.55) / 0.44) * Math.PI) * 0.032 : 0;
        slot.root.rotation.x = dive;
      } else {
        slot.root.position.z = slot._baseZ;
        slot.root.rotation.x = 0;
      }
    }
    // Animate sweeping showroom accent spotlights & breathing floor ring
    if (this.sweepTargetL && this.sweepTargetR) {
      this.sweepTargetL.position.set(-1.8 + Math.sin(nowSec * 0.65) * 1.4, 0.65, Math.cos(nowSec * 0.5) * 1.2);
      this.sweepTargetR.position.set(1.8 + Math.cos(nowSec * 0.58) * 1.4, 0.65, Math.sin(nowSec * 0.48) * 1.2);
    }
    if (this.heroRingMat) {
      this.heroRingMat.opacity = 0.30 + 0.16 * (0.5 + 0.5 * Math.sin(nowSec * 1.8));
    }
    for (let i = 0; i < this.slots.length; i++) {
      this.slots[i]?.carModel?.updateShowroomFx?.(dt);
      if (this.slotRevTimers[i] > 0) {
        this.slotRevTimers[i] = Math.max(0, this.slotRevTimers[i] - dt);
        const rem = this.slotRevTimers[i];
        const envFade = Math.min(1, rem / 0.32);
        const flicker = 0.5 + 0.5 * Math.sin(nowSec * 48 + i * 2.1) * Math.cos(nowSec * 29 + i);
        if (this.revFlashMats[i]) {
          this.revFlashMats[i].opacity = rem > 0 ? (0.38 + flicker * 0.5) * envFade : 0.0;
        }
        if (this.revFlashPools[i]) {
          const s = 0.88 + flicker * 0.36;
          this.revFlashPools[i].scale.set(s, 1, s);
        }
      } else if (this.revFlashMats[i] && this.revFlashMats[i].opacity !== 0) {
        this.revFlashMats[i].opacity = 0.0;
      }
    }

    // Subtle dust mote drift & podium LED arrival pulse
    if (this.dustMotes) this.dustMotes.rotation.y += dt * 0.025;
    if (this.singleRingMat && this.outerHaloSMat) {
      this.activeAccentColor.lerp(this.targetAccentColor, Math.min(1, dt * 5.0));
      this.singleRingMat.color.copy(this.activeAccentColor);
      this.outerHaloSMat.color.copy(this.activeAccentColor);
      if (this.pulseTimer > 0) {
        this.pulseTimer = Math.max(0, this.pulseTimer - dt);
        const p = Math.sin((this.pulseTimer / 0.65) * Math.PI);
        this.singleRingMat.opacity = 0.78 + p * 0.22;
        this.outerHaloSMat.opacity = 0.22 + p * 0.42;
      } else {
        this.singleRingMat.opacity = 0.80;
        this.outerHaloSMat.opacity = 0.22;
      }
    }

    if (!this.dragging) {
      if (this.idleTimer > 0) {
        this.idleTimer -= dt;
      } else if (this.mode === 'showoff' || this.mode === 'podium') {
        this.showoffSwayTime += dt;
        const baseYaw = this.showoffAngle === 'rear' ? Math.PI : (this.showoffAngle === 'wide' ? 0.24 : 0.0);
        const amp = this.showoffAngle === 'wide' ? 0.18 : 0.24;
        this.targetYaw = baseYaw + Math.sin(this.showoffSwayTime * 0.42) * amp;
      } else if (this.autoSpin) {
        this.targetYaw += dt * 0.14;
      }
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

    // Auto-pull camera back generously in portrait mobile viewports so the FULL supercar fits cleanly nose-to-wing!
    const portraitBoost = aspect < 1.0 ? Math.min(2.38, (1.0 / Math.max(0.40, aspect)) * 0.96) : 1.0;
    let effDist = this.dist * portraitBoost;
    if (this.mode === 'showoff' || this.mode === 'podium') {
      const cnt = Math.max(1, this.slots.filter(Boolean).length);
      const halfSpan = this.mode === 'podium'
        ? (cnt <= 1 ? 2.5 : (cnt === 2 ? 3.85 : (cnt === 3 ? 5.25 : 6.15)))
        : (cnt <= 1 ? 2.5 : (cnt === 2 ? 4.15 : (cnt === 3 ? 5.15 : 5.55)));
      const vHalfTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
      const minFitDist = (halfSpan / (vHalfTan * Math.max(0.65, aspect))) * 1.06;
      effDist = Math.max(effDist, minFitDist);
    }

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
