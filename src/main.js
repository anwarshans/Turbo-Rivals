import * as THREE from 'three';
import { CSM } from '../vendor/addons/csm/CSM.js';
import { QUALITY_PRESETS, RACE_CONFIG, CAR_SPECS, TRACK_PRESETS, WEATHER_PRESETS, NPC_DIFFICULTIES, NPC_STYLES, NPC_NAMES } from './config.js';
import { loadAllTextures } from './textures.js';
import { createAtmosphericSky } from './shaders/sky.js';
import { WaterRippleSystem } from './shaders/water.js';
import { VolumetricSmokeSystem } from './shaders/volumetricSmoke.js';
import { CrashFXSystem } from './shaders/crashFX.js';
import { WeatherSystem } from './shaders/weather.js';
import { SplitScreenPostProcess } from './shaders/postProcess.js';
import { buildTrack } from './track.js';
import { buildWorldExtras } from './worldExtras.js';
import { buildCarModel } from './car.js';
import { ShowroomStage } from './showroom.js';
import { loadVehicleGLB } from './modelLoader.js';
import { CarPhysics } from './physics.js';
import { AIDriver } from './ai.js';
import { RaceCamera } from './camera.js';
import { InputManager, formatKeyCode } from './input.js';
import { AudioEngine } from './audio.js';
import { HudManager, formatTime } from './hud.js';

// --- DOM References ---
const canvas = document.getElementById('game-canvas');
const startScreen = document.getElementById('start-screen');
const pauseScreen = document.getElementById('pause-screen');
const winnerScreen = document.getElementById('winner-screen');
const hudLayer = document.getElementById('hud-layer');
const splitDivider = document.getElementById('split-divider');
const qualityDescEl = document.getElementById('quality-desc');

// --- Mobile & Touch Capability Detection ---
const isTouchDevice =
  (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
  ('ontouchstart' in window) ||
  (navigator.maxTouchPoints > 0);
const isSmallMobile = isTouchDevice && Math.min(window.innerWidth, window.innerHeight) < 760;

let touchMode = 'auto'; // 'auto' | 'on' | 'off'
let steerMode = 'buttons'; // 'buttons' | 'slider'
let rotateBannerDismissed = false;
try {
  touchMode = localStorage.getItem('vale_touch_mode_v1') || 'auto';
  steerMode = localStorage.getItem('vale_steer_mode_v1') || 'buttons';
} catch {}

function shouldShowTouchControls() {
  if (touchMode === 'on') return true;
  if (touchMode === 'off') return false;
  return isTouchDevice;
}

// --- Game State ---
let gameState = 'menu'; // 'menu' | 'countdown' | 'racing' | 'paused' | 'finished'
let gameMode = 'multi'; // 'single' | 'multi'
let npcDifficulty = NPC_DIFFICULTIES.medium;
let npcCount = 3;
let currentQuality = QUALITY_PRESETS.high;
let currentTrackPreset = TRACK_PRESETS.coastal;
let currentWeatherPreset = WEATHER_PRESETS.sunny;
let selectedCarIdx = [0, 1];
let selectedPaintIdx = [0, 0];
let activeSetupPlayer = 0;
let showroomFocus = 'both';
let playerNames = ['PLAYER 1', 'PLAYER 2'];
try {
  const sn = JSON.parse(localStorage.getItem('vale_names_v1') || 'null');
  if (Array.isArray(sn) && sn.length === 2) playerNames = sn;
} catch {}
let splitLayout = 'vertical'; // 'vertical' (side-by-side) | 'horizontal' (top-bottom)
let totalLaps = RACE_CONFIG.totalLaps;
let raceTime = 0;
let countdownTimer = 0;
let lastCountdownStep = -1;
let frameCount = 0;
let fpsAccum = 0;
let fpsFrames = 0;
let displayFps = 60;
let winnerIndex = 0;
let finishGraceTimer = 0;

// --- Renderer ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true, // Crisp MSAA edges in the full-viewport showroom
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, currentQuality.pixelRatioCap));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // Composite shader encodes sRGB once!
renderer.toneMapping = THREE.NoToneMapping; // Composite shader applies ACES Filmic once!
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;

// --- Scene & Lighting ---
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(RACE_CONFIG.fogColor, RACE_CONFIG.fogDensity);

const sunDir = new THREE.Vector3(...RACE_CONFIG.sunDirection).normalize();

// Golden-hour Hemisphere ambient bounce
const hemiLight = new THREE.HemisphereLight(0xbcd8ff, 0x8a7459, 1.48);
scene.add(hemiLight);

// Soft warm fill light from opposite side of sun for clean car silhouette readability
const fillLight = new THREE.DirectionalLight(0xaad0ff, 0.72);
fillLight.position.set(120, 110, 140);
scene.add(fillLight);

// Cameras (two independent split-screen chase cameras + menu hero camera)
const camRigs = [new RaceCamera(16 / 9), new RaceCamera(16 / 9)];
const heroCam = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.35, 1400);

// --- Cascaded Shadow Maps (CSM) ---
// Light points FROM sky TO ground -> direction is negated sunDir
const csm = new CSM({
  maxFar: 220,
  cascades: 3,
  mode: 'practical',
  parent: scene,
  shadowMapSize: currentQuality.shadowMapSize,
  lightDirection: sunDir.clone().negate(),
  camera: camRigs[0].camera,
  lightIntensity: 3.25,
  lightMargin: 85,
});
csm.fade = true;
for (const l of csm.lights) {
  l.color.setHex(RACE_CONFIG.sunColor);
  // Tight shadow bias keeps tire shadows glued to the asphalt (no floating "peter-panning"!)
  l.shadow.bias = -0.00018;
  l.shadow.normalBias = 0.012;
}

// --- Atmospheric Sky Dome ---
const sky = createAtmosphericSky(RACE_CONFIG.sunDirection);
scene.add(sky.mesh);

// --- Load Photoscanned CC0 + Procedural PBR Textures ---
const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const textures = loadAllTextures(maxAniso);

// --- Build Original Track Environment ("VALE DEL LAGO") ---
const track = buildTrack(scene, textures, { csm, quality: currentQuality });

// --- High-Quality City District, Cheering 3D Crowds & Interactive Road Hazards ---
const worldExtras = buildWorldExtras(scene, track, textures, { csm });

// --- Alpine Lake GPU Water Ripple Simulation ---
const water = new WaterRippleSystem(renderer, {
  center: new THREE.Vector3(8, RACE_CONFIG.lakeLevel, 4),
  radius: 132,
  simSize: 256,
  sunDirection: RACE_CONFIG.sunDirection,
});
scene.add(water.mesh);

// --- Volumetric Tire Smoke & Crash Sparks/Repair Burst System ---
const smoke = new VolumetricSmokeSystem(textures.smoke, {
  maxParticles: 380,
  sunDirection: RACE_CONFIG.sunDirection,
});
smoke.setQuality(currentQuality);
scene.add(smoke.mesh);

const crashFX = new CrashFXSystem(320);
scene.add(crashFX.mesh);

const weatherFX = new WeatherSystem(460);
scene.add(weatherFX.mesh);

// --- Dynamic CubeCamera for Real-Time Reflections on Car Paint & Lake ---
const cubeRT = new THREE.WebGLCubeRenderTarget(currentQuality.dynamicEnvSize, {
  generateMipmaps: true,
  minFilter: THREE.LinearMipmapLinearFilter,
  type: THREE.HalfFloatType,
});
const cubeCamera = new THREE.CubeCamera(0.8, 1200, cubeRT);
scene.add(cubeCamera);
water.setEnvMap(cubeRT.texture);
track.setDynamicEnvMap(cubeRT.texture);
worldExtras.setDynamicEnvMap(cubeRT.texture);

// --- Build Both Human & NPC Cars + Physics ---
let carModels = [];
let carPhysics = [];
let aiDrivers = [];
let allVelocityMeshes = [];

function getHumanCount() {
  return gameMode === 'single' ? 1 : 2;
}

function getSelectedPaint(slot) {
  const spec = CAR_SPECS[selectedCarIdx[slot]];
  const opts = spec.paintOptions || [];
  const pIdx = Math.min(selectedPaintIdx[slot] || 0, Math.max(0, opts.length - 1));
  return opts[pIdx] || {
    name: 'Factory Finish',
    paintColor: spec.paintColor,
    flakeColor: spec.flakeColor,
    accent: spec.accent,
    stripeColor: spec.stripeColor,
  };
}

function getEffectiveSpec(slot, label, numberOverride = null) {
  const baseSpec = CAR_SPECS[selectedCarIdx[slot]];
  const paint = getSelectedPaint(slot);
  return {
    ...baseSpec,
    paintColor: paint.paintColor,
    flakeColor: paint.flakeColor,
    accent: paint.accent,
    stripeColor: paint.stripeColor,
    driverLabel: label,
    number: numberOverride !== null ? numberOverride : baseSpec.number,
  };
}

function rebuildCars() {
  for (const cm of carModels) scene.remove(cm.root);
  allVelocityMeshes = [];
  carModels = [];
  carPhysics = [];
  aiDrivers = [];

  const humanCount = getHumanCount();
  const totalCars = gameMode === 'single' ? (1 + npcCount) : 2;

  for (let slot = 0; slot < totalCars; slot++) {
    const isHuman = slot < humanCount;
    const style = NPC_STYLES[slot % NPC_STYLES.length];
    let spec;
    if (isHuman) {
      const label = playerNames[slot] || `PLAYER ${slot + 1}`;
      spec = getEffectiveSpec(slot, label);
    } else {
      const carIdx = (selectedCarIdx[0] + slot) % CAR_SPECS.length;
      const baseSpec = CAR_SPECS[carIdx];
      const aiPaint = baseSpec.paintOptions ? baseSpec.paintOptions[slot % baseSpec.paintOptions.length] : null;
      const label = NPC_NAMES[(slot - 1) % NPC_NAMES.length];
      spec = {
        ...baseSpec,
        ...(aiPaint ? { paintColor: aiPaint.paintColor, flakeColor: aiPaint.flakeColor } : {}),
        driverLabel: label,
        number: String(10 + slot * 7),
      };
    }

    const model = buildCarModel(spec, textures, { csm });
    model.setDriverVisible(true);
    const phys = new CarPhysics(slot, spec, track);
    phys.isHuman = isHuman;

    // Stagger grid cleanly for up to 6 cars
    const row = Math.floor(slot / 2);
    const col = slot % 2;
    const stG = track.stations[(track.samples - 3 - row * 3 + track.samples) % track.samples];
    const latOff = col === 0 ? -3.1 : 3.1;
    const sp = stG.pos.clone().addScaledVector(stG.right, latOff);
    phys.x = sp.x;
    phys.y = sp.y;
    phys.z = sp.z;
    phys.yaw = Math.atan2(stG.tangent.x, stG.tangent.z);
    phys.trackIdx = (track.samples - 3 - row * 3 + track.samples) % track.samples;

    scene.add(model.root);
    model.setDynamicEnvMap(cubeRT.texture);
    allVelocityMeshes.push(...model.velocityMeshes);

    // Automatically swap in licensed GLB/glTF vehicle model when present in assets/models/
    if (spec.modelUrl) {
      loadVehicleGLB(spec.modelUrl, { envMap: cubeRT.texture }).then((glbRoot) => {
        if (!glbRoot || !carModels[slot]) return;
        const m = carModels[slot];
        m.chassis.visible = false;
        m.wheels.forEach((w) => { w.steerPivot.visible = false; });
        m.root.add(glbRoot);
      });
    }

    carModels.push(model);
    carPhysics.push(phys);
    aiDrivers.push(isHuman ? null : new AIDriver(phys, track, { difficulty: npcDifficulty, style, name: spec.driverLabel }));
  }

  syncCarTransforms();
  updateHudDriverTags();
}

function updateHudDriverTags() {
  for (let i = 0; i < 2; i++) {
    const tag = document.getElementById(`p${i + 1}-driver-tag`);
    const spec = CAR_SPECS[selectedCarIdx[i]];
    if (tag) tag.textContent = `${playerNames[i]} · ${spec.shortName}`;
    if (carPhysics[i]) carPhysics[i].spec.driverLabel = playerNames[i];
  }
}

// Pre-allocated scratch math objects for zero-GC 60fps transforms & rendering
const _upWorld = new THREE.Vector3(0, 1, 0);
const _qYaw = new THREE.Quaternion();
const _qTilt = new THREE.Quaternion();
const _drawSize = new THREE.Vector2();
const _orbitTarget = new THREE.Vector3();

// Adaptive FPS Resolution Governor state
let autoFpsEnabled = true;
try {
  const savedAuto = localStorage.getItem('vale_autofps_v1');
  if (savedAuto !== null) autoFpsEnabled = savedAuto === '1';
} catch {}
let dynamicScaleMult = 1.0;
let govAccum = 0;
let govFrames = 0;

// Hardware & GPU auto-profiler (picks smooth defaults on ANY device!)
function detectRecommendedQuality() {
  try {
    const gl = renderer.getContext();
    let gpuName = '';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) gpuName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();

    const isSoftware = /swiftshader|llvmpipe|software|microsoft basic render/.test(gpuName);
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;
    const isWebGL2 = renderer.capabilities.isWebGL2;

    if (isSoftware || !isWebGL2 || cores <= 2 || mem <= 2) return 'potato';
    if (isSmallMobile) return (cores <= 4 || mem <= 3) ? 'low' : 'medium';
    if (/intel.*(hd|uhd)\s*(400|500|510|520|530|600|605|610|620|630)|mali-g5|adreno.*(50|61)/.test(gpuName)) {
      return 'low';
    }
    if (isTouchDevice) return 'medium';
    if (cores <= 4 && mem <= 4) return 'medium';
    return 'high';
  } catch {
    return isSmallMobile ? 'medium' : 'high';
  }
}

// Sync initial car transforms before first CubeCamera capture
function syncCarTransforms() {
  for (let i = 0; i < carPhysics.length; i++) {
    const p = carPhysics[i];
    const m = carModels[i];
    if (!p || !m) continue;
    m.root.position.set(p.x, p.y - 0.02, p.z);
    _qYaw.setFromAxisAngle(_upWorld, p.yaw);
    _qTilt.setFromUnitVectors(_upWorld, p.trackNormal);
    m.root.quaternion.multiplyQuaternions(_qTilt, _qYaw);
  }
}
rebuildCars();

// Lightweight baked sky PMREM fallback so cars & wet tarmac ALWAYS gleam even on Ultra Low!
const worldPMREM = new THREE.PMREMGenerator(renderer);
let bakedWorldEnv = null;
function refreshBakedWorldEnv() {
  const envScene = new THREE.Scene();
  const skyClone = new THREE.Mesh(
    new THREE.SphereGeometry(40, 16, 10),
    sky.material
  );
  envScene.add(skyClone);
  const nextRT = worldPMREM.fromScene(envScene, 0.04);
  if (bakedWorldEnv) bakedWorldEnv.dispose();
  bakedWorldEnv = nextRT;
  if (currentQuality.dynamicEnvSize === 0) {
    water.setEnvMap(bakedWorldEnv.texture);
    track.setDynamicEnvMap(bakedWorldEnv.texture);
    worldExtras.setDynamicEnvMap(bakedWorldEnv.texture);
    carModels.forEach((m) => m.setDynamicEnvMap(bakedWorldEnv.texture));
  }
}

// Capture initial environment cubemap so cars gleam immediately on frame 1!
function updateDynamicReflections(focusIndex = 0) {
  if (currentQuality.dynamicEnvSize === 0) return;
  const target = carPhysics[focusIndex] || carPhysics[0];
  if (!target) return;
  cubeCamera.position.set(target.x, target.y + 2.1, target.z);
  for (const cm of carModels) cm.root.visible = false;
  smoke.mesh.visible = false;
  water.mesh.visible = false;
  track.setWetSurfacesVisible(false);
  worldExtras.group.visible = false;

  const prevRT = renderer.getRenderTarget();
  const prevScissor = renderer.getScissorTest();
  renderer.setScissorTest(false);
  cubeCamera.update(renderer, scene);
  renderer.setRenderTarget(prevRT);
  renderer.setScissorTest(prevScissor);

  water.mesh.visible = true;
  track.setWetSurfacesVisible(true);
  worldExtras.group.visible = true;
  for (const cm of carModels) cm.root.visible = true;
  smoke.mesh.visible = true;
}
refreshBakedWorldEnv();
updateDynamicReflections(0);

// --- Post-Processing Pipeline (God Rays + Heat Haze + Per-Object Motion Blur + ACES) ---
const postFX = new SplitScreenPostProcess(renderer, RACE_CONFIG.sunDirection);

// --- Input, Audio, HUD ---
const input = new InputManager();
const audio = new AudioEngine();
const hud = new HudManager(track);

// --- Quality & Layout Hot-Swap ---
function applyQuality(presetId) {
  const q = QUALITY_PRESETS[presetId] || QUALITY_PRESETS.high;
  currentQuality = q;
  dynamicScaleMult = 1.0;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatioCap));
  renderer.setSize(window.innerWidth, window.innerHeight);

  // Toggle shadows & update CSM shadow map resolution cleanly
  renderer.shadowMap.enabled = !!q.shadows;
  for (const light of csm.lights) {
    light.castShadow = !!q.shadows;
    if (q.shadows && light.shadow.mapSize.x !== q.shadowMapSize) {
      light.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      if (light.shadow.map) {
        light.shadow.map.dispose();
        light.shadow.map = null;
      }
    }
  }

  // Update texture anisotropy for crisp distant asphalt on capable GPUs, fast bandwidth on low-end
  const targetAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), q.anisotropy || 4);
  for (const group of [textures.asphalt, textures.grass, textures.stone, textures.concrete, textures.rock]) {
    if (group?.map && group.map.anisotropy !== targetAniso) {
      group.map.anisotropy = targetAniso;
      group.map.needsUpdate = true;
    }
  }

  // Swap seamlessly between baked PMREM (zero cost) and live CubeCamera reflections
  const envTex = q.dynamicEnvSize === 0 && bakedWorldEnv ? bakedWorldEnv.texture : cubeRT.texture;
  water.setEnvMap(envTex);
  track.setDynamicEnvMap(envTex);
  worldExtras.setDynamicEnvMap(envTex);
  carModels.forEach((m) => m.setDynamicEnvMap(envTex));

  track.updateQuality(q);
  worldExtras.updateQuality(q);
  water.setSimEnabled(q.waterSim);
  smoke.setQuality(q);

  if (qualityDescEl) qualityDescEl.textContent = q.description;
  document.querySelectorAll('[data-q]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.q === presetId);
  });
}

function applySplitLayout(layout) {
  splitLayout = layout === 'horizontal' ? 'horizontal' : 'vertical';
  hudLayer.classList.toggle('vertical', splitLayout === 'vertical');
  hudLayer.classList.toggle('horizontal', splitLayout === 'horizontal');
  splitDivider.classList.toggle('vertical', splitLayout === 'vertical');
  splitDivider.classList.toggle('horizontal', splitLayout === 'horizontal');
  document.querySelectorAll('[data-split]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.split === splitLayout);
  });
}

function applyTrackAndWeather(trackId, weatherId) {
  currentTrackPreset = TRACK_PRESETS[trackId] || TRACK_PRESETS.coastal;
  currentWeatherPreset = WEATHER_PRESETS[weatherId] || WEATHER_PRESETS.sunny;

  const t = currentTrackPreset;
  const w = currentWeatherPreset;
  const newSun = new THREE.Vector3(...t.sunDirection).normalize();
  sky.setAtmosphere(t, w);
  postFX.setSunDirection(newSun);
  csm.lightDirection.copy(newSun).negate();
  for (const l of csm.lights) {
    l.color.setHex(t.sunColor);
    l.intensity = 3.15 * w.sunIntensityMult;
  }
  hemiLight.color.setHex(t.hemiTop);
  hemiLight.groundColor.setHex(t.hemiBottom);
  hemiLight.intensity = 1.45 * (0.7 + 0.3 * w.sunIntensityMult);

  scene.fog.color.setHex(t.fogColor);
  scene.fog.density = t.fogDensity * w.fogMult;

  weatherFX.setMode(w.particles);
  track.applyEnvironment(t, w);
  worldExtras.setCityGlow(t.id === 'city' ? 1.0 : (w.headlightsAuto ? 0.5 : 0.0));

  // Auto-enable bright headlights & taillights in Rain, Snow, Fog, or City twilight!
  const autoLights = !!(t.headlightsAuto || w.headlightsAuto);
  carModels.forEach((m) => m.setHeadlightsOn?.(autoLights));
  refreshBakedWorldEnv();

  document.querySelectorAll('[data-track]').forEach((b) => b.classList.toggle('active', b.dataset.track === currentTrackPreset.id));
  document.querySelectorAll('[data-weather]').forEach((b) => b.classList.toggle('active', b.dataset.weather === currentWeatherPreset.id));
  const trackMeta = document.getElementById('track-meta-label');
  if (trackMeta) trackMeta.textContent = `${t.lengthKm || '4.6 KM'} · ${t.corners || 14} CORNERS`;
  updateSetupSummary();
}

// --- Full-Viewport Interactive 3D Automotive Showroom ---
const showroom = new ShowroomStage(renderer, canvas, textures, { isMobile: isTouchDevice });

function syncShowroom(forceFocus = null) {
  const specs = [CAR_SPECS[selectedCarIdx[0]], CAR_SPECS[selectedCarIdx[1]]];
  const paints = [getSelectedPaint(0), getSelectedPaint(1)];
  showroom.syncCars({
    mode: gameMode,
    specs,
    paints,
    focus: forceFocus,
  });
  updateShowroomSpecs();
  renderCarCarousel();
}

function updateShowroomSpecs() {
  const p = gameMode === 'single' ? 0 : activeSetupPlayer;
  const spec = CAR_SPECS[selectedCarIdx[p]];
  const paint = getSelectedPaint(p);

  // Sync active player name input visibility & accent bar
  const n1 = document.getElementById('p1-name-input');
  const n2 = document.getElementById('p2-name-input');
  const bar = document.getElementById('active-driver-accent');
  if (n1) n1.classList.toggle('hidden', p !== 0);
  if (n2) n2.classList.toggle('hidden', p !== 1);
  if (bar) {
    bar.classList.toggle('p1', p === 0);
    bar.classList.toggle('p2', p === 1);
  }

  const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setText('spec-class-badge', spec.classLabel);
  setText('spec-origin', `${spec.origin || 'EUROPE'} · ${spec.trim || spec.year}`);
  setText('spec-brand', spec.brand || '');
  setText('spec-model', spec.modelTitle || spec.name);
  setText('spec-hp', spec.horsepower || '500 HP');
  setText('spec-engine', spec.engine || 'V8');
  setText('spec-accel-time', spec.zeroToHundred || '3.2 s');
  setText('spec-weight', spec.weightKg || '1,400 kg');
  setText('paint-name-label', paint.name);

  if (spec.stats) {
    const bSpd = document.getElementById('bar-speed');
    const bAcc = document.getElementById('bar-accel');
    const bGrp = document.getElementById('bar-grip');
    if (bSpd) bSpd.style.width = `${spec.stats.speed}%`;
    if (bAcc) bAcc.style.width = `${spec.stats.accel}%`;
    if (bGrp) bGrp.style.width = `${spec.stats.grip}%`;
    setText('val-speed', `${spec.topSpeedKmh || Math.round(spec.stats.speed * 3.5)}`);
    setText('val-accel', `${spec.stats.accel}`);
    setText('val-grip', `${spec.stats.grip}`);
  }

  // Render 6 authentic factory paint swatches
  const swatchBox = document.getElementById('paint-picker');
  if (swatchBox && spec.paintOptions) {
    swatchBox.innerHTML = '';
    const activeIdx = selectedPaintIdx[p] || 0;
    spec.paintOptions.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `paint-swatch${idx === activeIdx ? ' active' : ''}`;
      const mainHex = '#' + opt.paintColor.toString(16).padStart(6, '0');
      const flakeHex = '#' + opt.flakeColor.toString(16).padStart(6, '0');
      btn.style.background = `linear-gradient(135deg, ${flakeHex} 0%, ${mainHex} 45%, #111318 100%)`;
      btn.title = opt.name;
      btn.addEventListener('click', () => {
        selectedPaintIdx[p] = idx;
        syncShowroom();
      });
      swatchBox.appendChild(btn);
    });
  }

  document.querySelectorAll('#player-focus-tabs button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.focus === (gameMode === 'single' ? 'p1' : showroomFocus));
  });

  updateKeyHints();
}

function updateSetupSummary() {
  const el = document.getElementById('setup-summary');
  if (!el) return;
  const modeTxt = gameMode === 'single' ? `1P vs ${npcCount} AI (${npcDifficulty.label})` : '2P Split';
  el.textContent = `${modeTxt} · ${currentTrackPreset.label} · ${currentWeatherPreset.label} · ${totalLaps} Laps`;
}

function renderCarCarousel() {
  const el = document.getElementById('car-carousel');
  if (!el) return;
  el.innerHTML = '';
  const targetP = gameMode === 'single' ? 0 : activeSetupPlayer;

  CAR_SPECS.forEach((spec, idx) => {
    const isP1 = selectedCarIdx[0] === idx;
    const isP2 = gameMode === 'multi' && selectedCarIdx[1] === idx;
    const isActive = selectedCarIdx[targetP] === idx;
    const paintHex = isP1
      ? '#' + getSelectedPaint(0).paintColor.toString(16).padStart(6, '0')
      : isP2
        ? '#' + getSelectedPaint(1).paintColor.toString(16).padStart(6, '0')
        : '#' + spec.paintColor.toString(16).padStart(6, '0');

    const card = document.createElement('button');
    card.type = 'button';
    card.className = `car-card${isActive ? ' active' : ''}`;
    card.style.setProperty('--card-swatch', paintHex);
    card.innerHTML =
      `<div class="car-card-top">` +
        `<span class="car-card-brand">${spec.brand || spec.classLabel}</span>` +
        `<span class="car-assign-tags">` +
          `${isP1 ? '<span class="assign-tag p1">P1</span>' : ''}` +
          `${isP2 ? '<span class="assign-tag p2">P2</span>' : ''}` +
        `</span>` +
      `</div>` +
      `<div class="car-card-title">${spec.modelTitle || spec.shortName}</div>` +
      `<div class="car-card-meta"><span>${spec.classLabel}</span><span>${spec.horsepower || ''}</span></div>`;

    card.addEventListener('click', () => {
      if (selectedCarIdx[targetP] !== idx) {
        selectedCarIdx[targetP] = idx;
        selectedPaintIdx[targetP] = 0;
      }
      syncShowroom();
    });
    el.appendChild(card);
  });
}

function updateKeyHints() {
  const p = gameMode === 'single' ? 0 : activeSetupPlayer;
  const b = input.bindings[p];
  const hint = document.getElementById('active-key-hint');
  if (hint && b) {
    hint.textContent = `${formatKeyCode(b.throttle)}${formatKeyCode(b.left)}${formatKeyCode(b.brake)}${formatKeyCode(b.right)} · ${formatKeyCode(b.handbrake)} Drift · ${formatKeyCode(b.turbo)} Turbo`;
  }
}

function renderRebindGrid() {
  const grid = document.getElementById('rebind-grid');
  if (!grid) return;
  const actions = [
    ['throttle', 'Throttle'],
    ['brake', 'Brake / Reverse'],
    ['left', 'Steer Left'],
    ['right', 'Steer Right'],
    ['handbrake', 'Handbrake'],
    ['turbo', 'Turbo Boost'],
  ];
  grid.innerHTML = '';
  for (let p = 0; p < 2; p++) {
    const col = document.createElement('div');
    col.className = 'rebind-col';
    col.innerHTML = `<h3>${playerNames[p]}</h3>`;
    for (const [act, label] of actions) {
      const row = document.createElement('div');
      row.className = 'rebind-row';
      const span = document.createElement('span');
      span.textContent = label;
      const btn = document.createElement('button');
      btn.className = 'rebind-btn';
      btn.textContent = formatKeyCode(input.bindings[p][act]);
      btn.addEventListener('click', () => {
        btn.classList.add('listening');
        btn.textContent = 'PRESS KEY...';
        input.startRebind((code) => {
          btn.classList.remove('listening');
          if (code) input.setBinding(p, act, code);
          btn.textContent = formatKeyCode(input.bindings[p][act]);
          updateKeyHints();
        });
      });
      row.append(span, btn);
      col.appendChild(row);
    }
    grid.appendChild(col);
  }
}

function applyLaps(n) {
  totalLaps = n;
  document.querySelectorAll('[data-laps]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.laps) === n);
  });
  updateSetupSummary();
}

// --- Game Flow Transitions ---
function resetRaceState() {
  carPhysics.forEach((p) => p.reset());
  rebuildCars();
  track.clearSkidMarks();
  worldExtras.resetHazards();
  smoke.clear();
  crashFX.clear();
  camRigs.forEach((r, i) => r.snapToCar(carPhysics[i]));
  postFX.resetHistory();
  raceTime = 0;
  countdownTimer = 3.6;
  lastCountdownStep = -1;
  finishGraceTimer = 0;
  track.setStartLights(0, false);
  hud.setCountdown('');
}

function applyGameMode(mode) {
  gameMode = mode === 'single' ? 'single' : 'multi';
  const isSingle = gameMode === 'single';
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === gameMode));
  document.querySelectorAll('.ai-only').forEach((el) => el.classList.toggle('hidden', !isSingle));
  document.querySelectorAll('.multi-only').forEach((el) => el.classList.toggle('hidden', isSingle));
  hudLayer.classList.toggle('single', isSingle);
  if (isSingle) {
    activeSetupPlayer = 0;
    showroomFocus = 'p1';
  } else {
    showroomFocus = 'both';
  }
  updateSetupSummary();
  syncShowroom(isSingle ? 'p1' : 'both');
}

function resetTouchVisuals() {
  document.querySelectorAll('#touch-controls .pressed').forEach((el) => el.classList.remove('pressed'));
  const thumb = document.getElementById('tc-slider-thumb');
  if (thumb) thumb.style.left = '50%';
}

function updateTouchVisibility() {
  const touchOn = shouldShowTouchControls();
  document.body.classList.toggle('touch-active', touchOn);
  input.setTouchActive(touchOn);
  const tc = document.getElementById('touch-controls');
  if (tc) {
    const showDuringPlay = touchOn && (gameState === 'racing' || gameState === 'countdown');
    tc.classList.toggle('hidden', !showDuringPlay);
    if (!showDuringPlay) resetTouchVisuals();
  }
  const steerZone = document.getElementById('steer-zone');
  const steerSlider = document.getElementById('touch-steer-slider');
  if (steerZone) steerZone.classList.toggle('hidden', steerMode === 'slider');
  if (steerSlider) steerSlider.classList.toggle('hidden', steerMode !== 'slider');

  const rb = document.getElementById('rotate-banner');
  if (rb) {
    const isPortrait = window.innerHeight > window.innerWidth;
    const showRotate = isTouchDevice && isPortrait && !rotateBannerDismissed && (gameState === 'racing' || gameState === 'countdown');
    rb.classList.toggle('hidden', !showRotate);
  }
}

function startRace() {
  audio.unlock();
  closeMobileDrawers();
  showroom.setActive(false);
  rebuildCars();
  resetRaceState();
  gameState = 'countdown';
  startScreen.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  winnerScreen.classList.add('hidden');
  hudLayer.classList.remove('hidden');
  hudLayer.classList.toggle('single', gameMode === 'single');
  splitDivider.classList.toggle('hidden', gameMode === 'single');
  input.locked = false;
  updateTouchVisibility();
  updateDynamicReflections(0);
}

function togglePause() {
  if (gameState === 'racing' || gameState === 'countdown') {
    gameState = 'paused';
    input.clearTouch();
    pauseScreen.classList.remove('hidden');
    updateTouchVisibility();
    audio.update(carPhysics, false);
  } else if (gameState === 'paused') {
    gameState = countdownTimer > 0 ? 'countdown' : 'racing';
    pauseScreen.classList.add('hidden');
    updateTouchVisibility();
  }
}

function goToMenu() {
  gameState = 'menu';
  input.clearTouch();
  resetRaceState();
  startScreen.classList.remove('hidden');
  pauseScreen.classList.add('hidden');
  winnerScreen.classList.add('hidden');
  hudLayer.classList.add('hidden');
  splitDivider.classList.add('hidden');
  hud.setCountdown('');
  audio.update(carPhysics, false);
  showroom.setActive(true);
  updateTouchVisibility();
  syncShowroom();
}

function showWinnerScreen(winIdx) {
  winnerIndex = winIdx;
  gameState = 'finished';
  input.clearTouch();
  updateTouchVisibility();
  hud.setCountdown('');
  audio.update(carPhysics, false);

  const sorted = [...carPhysics].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });

  const wSpec = sorted[0].spec;
  const wTitle = document.getElementById('winner-title');
  wTitle.textContent = `${wSpec.driverLabel} WINS!`;
  wTitle.style.color = wSpec.hudAccent;
  document.getElementById('winner-car').textContent = `${wSpec.name} · #${wSpec.number}`;

  const table = document.getElementById('results-table');
  if (table) {
    table.innerHTML = `<div class="res-row header"><span>POS</span><span>DRIVER</span><span>FINISH TIME</span><span>BEST LAP</span></div>`;
    const ordinals = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH'];
    sorted.forEach((c, idx) => {
      const row = document.createElement('div');
      row.className = `res-row${idx === 0 ? ' first' : ''}`;
      row.innerHTML = `<span class="r-pos">${ordinals[idx] || `${idx + 1}TH`}</span>` +
        `<span class="r-name">${c.spec.driverLabel} (${c.spec.shortName}${c.isHuman ? '' : ' · AI'})</span>` +
        `<span class="r-time">${c.finished ? formatTime(c.finishTime) : 'RACING'}</span>` +
        `<span class="r-best">${Number.isFinite(c.bestLapTime) ? formatTime(c.bestLapTime) : '--:--.--'}</span>`;
      table.appendChild(row);
    });
  }

  winnerScreen.classList.remove('hidden');
}

// --- Bind UI Controls ---
input.onPause = togglePause;
input.onRestart = () => {
  if (gameState === 'racing' || gameState === 'paused' || gameState === 'countdown' || gameState === 'finished') {
    startRace();
  }
};
input.onAnyStart = () => {
  if (gameState === 'menu') startRace();
};

document.getElementById('btn-start').addEventListener('click', startRace);
document.getElementById('btn-resume').addEventListener('click', togglePause);
document.getElementById('btn-restart').addEventListener('click', startRace);
document.getElementById('btn-menu').addEventListener('click', goToMenu);
document.getElementById('btn-play-again').addEventListener('click', startRace);
document.getElementById('btn-winner-menu').addEventListener('click', goToMenu);
document.getElementById('fps-badge').addEventListener('click', togglePause);

document.querySelectorAll('[data-q]').forEach((btn) => {
  btn.addEventListener('click', () => applyQuality(btn.dataset.q));
});
document.querySelectorAll('[data-split]').forEach((btn) => {
  btn.addEventListener('click', () => applySplitLayout(btn.dataset.split));
});
document.querySelectorAll('[data-laps]').forEach((btn) => {
  btn.addEventListener('click', () => applyLaps(Number(btn.dataset.laps)));
});
document.querySelectorAll('[data-track]').forEach((btn) => {
  btn.addEventListener('click', () => applyTrackAndWeather(btn.dataset.track, currentWeatherPreset.id));
});
document.querySelectorAll('[data-weather]').forEach((btn) => {
  btn.addEventListener('click', () => applyTrackAndWeather(currentTrackPreset.id, btn.dataset.weather));
});
document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => applyGameMode(btn.dataset.mode));
});
document.querySelectorAll('[data-diff]').forEach((btn) => {
  btn.addEventListener('click', () => {
    npcDifficulty = NPC_DIFFICULTIES[btn.dataset.diff] || NPC_DIFFICULTIES.medium;
    document.querySelectorAll('[data-diff]').forEach((b) => b.classList.toggle('active', b.dataset.diff === npcDifficulty.id));
  });
});
document.querySelectorAll('[data-opp]').forEach((btn) => {
  btn.addEventListener('click', () => {
    npcCount = Number(btn.dataset.opp) || 3;
    document.querySelectorAll('[data-opp]').forEach((b) => b.classList.toggle('active', Number(b.dataset.opp) === npcCount));
    updateSetupSummary();
  });
});

// Showroom Top Bar Controls: Lighting Mood, Camera Preset, Headlights, Focus Tabs, Audio
document.querySelectorAll('#showroom-mood-btns button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mood = btn.dataset.mood;
    showroom.setMood(mood);
    document.querySelectorAll('#showroom-mood-btns button').forEach((b) => b.classList.toggle('active', b.dataset.mood === mood));
    const lightsBtn = document.getElementById('btn-lights-toggle');
    if (lightsBtn) lightsBtn.classList.toggle('active', showroom.lightsOn);
  });
});

const camPresetBtn = document.getElementById('btn-cam-preset');
if (camPresetBtn) {
  camPresetBtn.addEventListener('click', () => {
    const label = showroom.cycleCameraPreset();
    const lblEl = document.getElementById('cam-preset-label');
    if (lblEl) lblEl.textContent = label;
  });
}

const lightsToggleBtn = document.getElementById('btn-lights-toggle');
if (lightsToggleBtn) {
  lightsToggleBtn.addEventListener('click', () => {
    const on = showroom.toggleLights();
    lightsToggleBtn.classList.toggle('active', on);
  });
}

document.querySelectorAll('#player-focus-tabs button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const f = btn.dataset.focus;
    showroomFocus = f;
    if (f === 'p1') activeSetupPlayer = 0;
    else if (f === 'p2') activeSetupPlayer = 1;
    showroom.setFocus(f);
    updateShowroomSpecs();
    renderCarCarousel();
  });
});

const srAudioBtn = document.getElementById('btn-sr-audio');
if (srAudioBtn) {
  srAudioBtn.addEventListener('click', () => {
    audio.unlock();
    const next = !audio.enabled;
    audio.setEnabled(next);
    srAudioBtn.classList.toggle('active', next);
    const pToggle = document.getElementById('btn-audio-toggle');
    if (pToggle) {
      pToggle.textContent = next ? 'ON' : 'OFF';
      pToggle.classList.toggle('active', next);
    }
  });
}

// Player name inputs
for (let p = 0; p < 2; p++) {
  const inp = document.getElementById(`p${p + 1}-name-input`);
  if (inp) {
    inp.value = playerNames[p];
    inp.addEventListener('input', () => {
      playerNames[p] = (inp.value.trim() || `PLAYER ${p + 1}`).toUpperCase();
      try { localStorage.setItem('vale_names_v1', JSON.stringify(playerNames)); } catch {}
      updateHudDriverTags();
    });
  }
}

// Controls remapping modal
const controlsScreen = document.getElementById('controls-screen');
document.getElementById('btn-controls').addEventListener('click', () => {
  renderRebindGrid();
  controlsScreen.classList.remove('hidden');
});
document.getElementById('btn-close-controls').addEventListener('click', () => {
  controlsScreen.classList.add('hidden');
});
document.getElementById('btn-reset-keys').addEventListener('click', () => {
  input.resetBindings();
  renderRebindGrid();
  updateKeyHints();
});

const audioBtn = document.getElementById('btn-audio-toggle');
audioBtn.addEventListener('click', () => {
  audio.unlock();
  const next = !audio.enabled;
  audio.setEnabled(next);
  audioBtn.textContent = next ? 'ON' : 'OFF';
  audioBtn.classList.toggle('active', next);
  if (srAudioBtn) srAudioBtn.classList.toggle('active', next);
});

const volSlider = document.getElementById('volume-slider');
if (volSlider) {
  volSlider.addEventListener('input', () => {
    audio.unlock();
    audio.setVolume(Number(volSlider.value) / 100);
  });
}

// --- Mobile Drawer Controls ---
const leftPanel = document.getElementById('sr-panel-left');
const rightPanel = document.getElementById('sr-panel-right');
const btnDrawerSpecs = document.getElementById('btn-drawer-specs');
const btnDrawerSetup = document.getElementById('btn-drawer-setup');

function closeMobileDrawers() {
  leftPanel?.classList.remove('drawer-open');
  rightPanel?.classList.remove('drawer-open');
  btnDrawerSpecs?.classList.remove('active');
  btnDrawerSetup?.classList.remove('active');
}

btnDrawerSpecs?.addEventListener('click', () => {
  const willOpen = !leftPanel?.classList.contains('drawer-open');
  closeMobileDrawers();
  if (willOpen) {
    leftPanel?.classList.add('drawer-open');
    btnDrawerSpecs.classList.add('active');
  }
});
btnDrawerSetup?.addEventListener('click', () => {
  const willOpen = !rightPanel?.classList.contains('drawer-open');
  closeMobileDrawers();
  if (willOpen) {
    rightPanel?.classList.add('drawer-open');
    btnDrawerSetup.classList.add('active');
  }
});
document.getElementById('btn-close-left')?.addEventListener('click', closeMobileDrawers);
document.getElementById('btn-close-right')?.addEventListener('click', closeMobileDrawers);
canvas.addEventListener('pointerdown', () => {
  if (gameState === 'menu') closeMobileDrawers();
});

// --- Fullscreen Toggle & Mobile Pause / Rotate Banner ---
const fsBtn = document.getElementById('btn-fullscreen');
if (fsBtn) {
  if (!document.documentElement.requestFullscreen) {
    fsBtn.classList.add('hidden');
  } else {
    fsBtn.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });
    document.addEventListener('fullscreenchange', () => {
      fsBtn.classList.toggle('active', !!document.fullscreenElement);
    });
  }
}
document.getElementById('btn-mobile-pause')?.addEventListener('click', togglePause);
document.getElementById('rotate-banner')?.addEventListener('click', () => {
  rotateBannerDismissed = true;
  document.getElementById('rotate-banner')?.classList.add('hidden');
});

// --- Pause Menu Mobile Touch Settings ---
document.querySelectorAll('#pause-touch-btns button').forEach((btn) => {
  btn.classList.toggle('active', btn.dataset.touch === touchMode);
  btn.addEventListener('click', () => {
    touchMode = btn.dataset.touch;
    try { localStorage.setItem('vale_touch_mode_v1', touchMode); } catch {}
    document.querySelectorAll('#pause-touch-btns button').forEach((b) => b.classList.toggle('active', b.dataset.touch === touchMode));
    updateTouchVisibility();
  });
});

document.querySelectorAll('#pause-steer-btns button').forEach((btn) => {
  btn.classList.toggle('active', btn.dataset.steer === steerMode);
  btn.addEventListener('click', () => {
    steerMode = btn.dataset.steer;
    try { localStorage.setItem('vale_steer_mode_v1', steerMode); } catch {}
    document.querySelectorAll('#pause-steer-btns button').forEach((b) => b.classList.toggle('active', b.dataset.steer === steerMode));
    input.clearTouch();
    updateTouchVisibility();
  });
});

const autoGasBtn = document.getElementById('btn-autogas-toggle');
if (autoGasBtn) {
  const syncAutoGasUI = () => {
    autoGasBtn.textContent = input.autoGas ? 'ON' : 'OFF';
    autoGasBtn.classList.toggle('active', input.autoGas);
  };
  syncAutoGasUI();
  autoGasBtn.addEventListener('click', () => {
    input.setAutoGas(!input.autoGas);
    syncAutoGasUI();
  });
}

const autoFpsBtn = document.getElementById('btn-auto-fps');
if (autoFpsBtn) {
  const syncAutoFpsUI = () => {
    autoFpsBtn.textContent = autoFpsEnabled ? 'ON' : 'OFF';
    autoFpsBtn.classList.toggle('active', autoFpsEnabled);
  };
  syncAutoFpsUI();
  autoFpsBtn.addEventListener('click', () => {
    autoFpsEnabled = !autoFpsEnabled;
    if (!autoFpsEnabled) dynamicScaleMult = 1.0;
    try { localStorage.setItem('vale_autofps_v1', autoFpsEnabled ? '1' : '0'); } catch {}
    syncAutoFpsUI();
  });
}

// --- Multi-Touch Steering & Pedal Controls Binding ---
function bindTouchControls() {
  const vibrate = (ms = 10) => {
    try { navigator.vibrate?.(ms); } catch {}
  };

  // Unified Left/Right thumb-slide steering zone
  const steerZone = document.getElementById('steer-zone');
  const btnLeft = document.getElementById('btn-touch-left');
  const btnRight = document.getElementById('btn-touch-right');
  let steerPointerId = null;

  const updateSteerFromX = (clientX) => {
    if (!steerZone) return;
    const rect = steerZone.getBoundingClientRect();
    const mid = rect.left + rect.width * 0.5;
    const goLeft = clientX < mid;
    input.setTouchSteer(goLeft ? 1 : -1);
    btnLeft?.classList.toggle('pressed', goLeft);
    btnRight?.classList.toggle('pressed', !goLeft);
  };
  const clearSteer = () => {
    steerPointerId = null;
    input.setTouchSteer(0);
    btnLeft?.classList.remove('pressed');
    btnRight?.classList.remove('pressed');
  };

  if (steerZone) {
    steerZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.unlock();
      steerPointerId = e.pointerId;
      steerZone.setPointerCapture?.(e.pointerId);
      updateSteerFromX(e.clientX);
    });
    steerZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== steerPointerId) return;
      e.preventDefault();
      updateSteerFromX(e.clientX);
    });
    steerZone.addEventListener('pointerup', (e) => {
      if (e.pointerId === steerPointerId) clearSteer();
    });
    steerZone.addEventListener('pointercancel', (e) => {
      if (e.pointerId === steerPointerId) clearSteer();
    });
  }

  // Proportional Analog Steering Slider
  const sliderEl = document.getElementById('touch-steer-slider');
  const thumbEl = document.getElementById('tc-slider-thumb');
  let sliderPointerId = null;

  const updateSliderFromX = (clientX) => {
    if (!sliderEl || !thumbEl) return;
    const rect = sliderEl.getBoundingClientRect();
    const pad = 24;
    const norm = Math.max(-1, Math.min(1, ((clientX - rect.left - rect.width * 0.5) / Math.max(1, rect.width * 0.5 - pad))));
    // norm < 0 is left (+1 steering), norm > 0 is right (-1 steering)
    input.setTouchSteer(-norm);
    thumbEl.style.left = `${50 + norm * 42}%`;
  };
  const resetSlider = () => {
    sliderPointerId = null;
    input.setTouchSteer(0);
    if (thumbEl) thumbEl.style.left = '50%';
  };

  if (sliderEl) {
    sliderEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.unlock();
      sliderPointerId = e.pointerId;
      sliderEl.setPointerCapture?.(e.pointerId);
      updateSliderFromX(e.clientX);
    });
    sliderEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== sliderPointerId) return;
      e.preventDefault();
      updateSliderFromX(e.clientX);
    });
    sliderEl.addEventListener('pointerup', (e) => {
      if (e.pointerId === sliderPointerId) resetSlider();
    });
    sliderEl.addEventListener('pointercancel', (e) => {
      if (e.pointerId === sliderPointerId) resetSlider();
    });
  }

  // Independent multi-touch action buttons & pedals
  const bindHoldButton = (id, action, isBool = false, haptic = false) => {
    const el = document.getElementById(id);
    if (!el) return;
    const activeIds = new Set();
    const sync = () => {
      const pressed = activeIds.size > 0;
      el.classList.toggle('pressed', pressed);
      input.setTouchAction(action, isBool ? pressed : (pressed ? 1 : 0));
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.unlock();
      if (activeIds.size === 0 && haptic) vibrate(12);
      activeIds.add(e.pointerId);
      el.setPointerCapture?.(e.pointerId);
      sync();
    });
    const end = (e) => {
      if (!activeIds.has(e.pointerId)) return;
      activeIds.delete(e.pointerId);
      sync();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') end(e);
    });
  };

  bindHoldButton('btn-touch-gas', 'throttle', false, false);
  bindHoldButton('btn-touch-brake', 'brake', false, false);
  bindHoldButton('btn-touch-drift', 'handbrake', true, true);
  bindHoldButton('btn-touch-turbo', 'turbo', true, true);
}
bindTouchControls();

// First-gesture audio unlock & automatic pause when switching apps/tabs on mobile
const unlockAudioOnce = () => {
  audio.unlock();
  document.removeEventListener('pointerdown', unlockAudioOnce);
  document.removeEventListener('touchstart', unlockAudioOnce);
};
document.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
document.addEventListener('touchstart', unlockAudioOnce, { passive: true });

document.addEventListener('visibilitychange', () => {
  if (document.hidden && (gameState === 'racing' || gameState === 'countdown')) {
    togglePause();
  }
});

const handleViewportResize = () => {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, currentQuality.pixelRatioCap));
  renderer.setSize(window.innerWidth, window.innerHeight);
  updateTouchVisibility();
};
window.addEventListener('resize', handleViewportResize);
window.addEventListener('orientationchange', () => {
  input.clearTouch();
  setTimeout(handleViewportResize, 120);
});

// --- Main Loop ---
let prevNow = performance.now();
const simTimeStart = prevNow;

// Direct zero-overhead render helper (used by Ultra Low / potato preset!)
function renderDirectViewport(cam, rect) {
  const prevCS = renderer.outputColorSpace;
  const prevTM = renderer.toneMapping;
  const prevExp = renderer.toneMappingExposure;

  renderer.setRenderTarget(null);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setScissorTest(true);
  renderer.setScissor(rect.cssX, rect.cssY, rect.cssW, rect.cssH);
  renderer.setViewport(rect.cssX, rect.cssY, rect.cssW, rect.cssH);
  renderer.clear(true, true, false);
  renderer.render(scene, cam);
  renderer.setScissorTest(false);

  renderer.outputColorSpace = prevCS;
  renderer.toneMapping = prevTM;
  renderer.toneMappingExposure = prevExp;
}

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = (now - prevNow) * 0.001;
  prevNow = now;
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  const elapsed = (now - simTimeStart) * 0.001;
  frameCount++;

  // Smooth FPS counter
  fpsAccum += rawDt;
  fpsFrames++;
  if (fpsAccum >= 0.45) {
    displayFps = fpsFrames / fpsAccum;
    fpsAccum = 0;
    fpsFrames = 0;
  }

  // When inside the full-viewport Showroom menu, render straight to screen and skip heavy race sim!
  if (gameState === 'menu') {
    showroom.render(dt);
    return;
  }

  // Update sky, foliage sway, cheering crowds, road hazards & lake water ripple simulation
  sky.uniforms.uTime.value = elapsed;
  track.update(elapsed);
  const crowdCheerLevel = gameState !== 'paused'
    ? worldExtras.update(dt, elapsed, carPhysics, gameState === 'racing' ? audio : null, crashFX)
    : 0;
  if (gameState !== 'paused') {
    water.update(dt, carPhysics);
    smoke.update(dt);
    crashFX.update(dt);
    const mx = (carPhysics[0].x + (carPhysics[1]?.x ?? carPhysics[0].x)) * 0.5;
    const my = (carPhysics[0].y + (carPhysics[1]?.y ?? carPhysics[0].y)) * 0.5;
    const mz = (carPhysics[0].z + (carPhysics[1]?.z ?? carPhysics[0].z)) * 0.5;
    weatherFX.update(dt, elapsed, mx, my, mz);
  }

  // --- Gameplay State Simulation ---
  if (gameState === 'countdown') {
    countdownTimer -= dt;
    const step = Math.ceil(countdownTimer);
    if (step !== lastCountdownStep) {
      lastCountdownStep = step;
      if (step >= 1 && step <= 3) {
        const redCount = 5 - Math.max(0, (step - 1) * 2);
        const clamped = Math.min(5, redCount);
        track.setStartLights(clamped, false);
        hud.setCountdown(String(step), '', clamped, false);
        audio.playBeep(440, 0.16, 0.24);
      } else if (step <= 0) {
        track.setStartLights(5, true);
        hud.setCountdown('GO!', 'go', 5, true);
        audio.playBeep(880, 0.38, 0.28);
        gameState = 'racing';
        setTimeout(() => {
          if (gameState === 'racing') hud.setCountdown('');
        }, 700);
      }
    }
    // Let human players rev slightly in place with exhaust wisps!
    for (let i = 0; i < getHumanCount(); i++) {
      const inp = input.getPlayerInput(i);
      carPhysics[i].rpmNormalized = THREE.MathUtils.lerp(
        carPhysics[i].rpmNormalized,
        inp.throttle > 0.1 ? 0.72 : 0.18,
        dt * 8
      );
      carPhysics[i].inputThrottle = inp.throttle;
    }
    audio.update(carPhysics, true);
  } else if (gameState === 'racing') {
    raceTime += dt;
    const humanCount = getHumanCount();
    for (let i = 0; i < carPhysics.length; i++) {
      const inp = i < humanCount ? input.getPlayerInput(i) : aiDrivers[i].getInput(dt, carPhysics);
      carPhysics[i].update(dt, inp, raceTime, {
        smokeSystem: smoke,
        crashFX,
        audio: i < humanCount ? audio : null,
        weather: currentWeatherPreset,
        canMove: !carPhysics[i].finished,
      });
    }
    for (let i = 0; i < carPhysics.length; i++) {
      for (let j = i + 1; j < carPhysics.length; j++) {
        CarPhysics.resolveCarCollision(carPhysics[i], carPhysics[j], (i < humanCount || j < humanCount) ? audio : null, crashFX);
      }
    }

    const humans = carPhysics.slice(0, humanCount);
    const anyHumanFin = humans.some((c) => c.finished);
    const allHumansFin = humans.every((c) => c.finished);
    if (allHumansFin) {
      const sortedAll = [...carPhysics].sort((a, b) => (a.finished ? a.finishTime : 9e9) - (b.finished ? b.finishTime : 9e9));
      showWinnerScreen(sortedAll[0].index);
    } else if (anyHumanFin) {
      finishGraceTimer += dt;
      if (finishGraceTimer > 4.5) {
        const sortedAll = [...carPhysics].sort((a, b) => (a.finished ? a.finishTime : 9e9) - (b.finished ? b.finishTime : 9e9));
        showWinnerScreen(sortedAll[0].index);
      }
    }
    audio.update(carPhysics, true, crowdCheerLevel);
  }

  // Sync car mesh transforms & visual wheel spin/steering/pitch/roll/brake lights/turbo flames
  syncCarTransforms();
  for (let i = 0; i < carPhysics.length; i++) {
    const p = carPhysics[i];
    carModels[i].updateVisuals({
      wheelSpin: p.wheelSpin,
      steerAngle: p.steerAngle,
      pitch: p.pitch,
      roll: p.roll,
      braking: p.inputBrake > 0.1 && p.forwardSpeed > 0.5,
      handbrake: p.inputHandbrake,
      throttle: p.inputThrottle,
      speed: p.speed,
      turboActive: p.turboActive || p.padBoostTimer > 0,
      backfireActive: p.backfireTimer > 0,
      damage: p.damage,
      repairGlow: Math.min(1.0, p.repairFlashTimer),
      wipersOn: !!currentWeatherPreset.wipers,
      dt: gameState === 'paused' ? 0 : dt,
    });
  }

  // Adaptive FPS dynamic resolution scaling (keeps gameplay buttery smooth on ANY GPU!)
  if (autoFpsEnabled && gameState === 'racing' && currentQuality.postProcess) {
    govAccum += rawDt;
    govFrames++;
    if (govAccum >= 2.5) {
      const avgFps = govFrames / govAccum;
      govAccum = 0;
      govFrames = 0;
      if (avgFps < 38 && dynamicScaleMult > 0.68) {
        dynamicScaleMult = Math.max(0.68, +(dynamicScaleMult - 0.08).toFixed(2));
      } else if (avgFps > 54 && dynamicScaleMult < 1.0) {
        dynamicScaleMult = Math.min(1.0, +(dynamicScaleMult + 0.05).toFixed(2));
      }
    }
  }

  // Throttled Dynamic CubeCamera Reflections (skipped cleanly on Ultra Low!)
  if (currentQuality.dynamicEnvSize > 0) {
    const envInterval = currentQuality.dynamicEnvInterval * (isSmallMobile ? 2 : 1);
    if (frameCount % envInterval === 0 && gameState !== 'paused') {
      const focusIdx = Math.floor(frameCount / envInterval) % 2;
      updateDynamicReflections(focusIdx);
    }
  }

  // Collect hot exhaust world positions for Heat Haze Distortion (skip when off!)
  const exhaustInfos = (currentQuality.postProcess && currentQuality.heatHaze)
    ? [0, 1].map((i) => ({
        pos: carModels[i].getExhaustWorldCenter(),
        intensity: 0.42 + carPhysics[i].rpmNormalized * 0.58,
      }))
    : null;

  // Compute BOTH CSS logical dimensions (for setViewport/setScissor) and physical buffer dimensions (for RT scaling)
  const cssW = window.innerWidth;
  const cssH = window.innerHeight;
  renderer.getDrawingBufferSize(_drawSize);
  const fullW = Math.floor(_drawSize.x);
  const fullH = Math.floor(_drawSize.y);
  const effQuality = (dynamicScaleMult < 0.999)
    ? { ...currentQuality, renderScale: currentQuality.renderScale * dynamicScaleMult }
    : currentQuality;

  // --- Render Path ---
  if (gameMode === 'single') {
    const aspect = cssW / Math.max(1, cssH);
    const rig = camRigs[0];
    if (gameState === 'finished') {
      _orbitTarget.set(carPhysics[0].x, carPhysics[0].y, carPhysics[0].z);
      rig.updateOrbit(_orbitTarget, elapsed, 9.5, 2.9, 0.42, aspect, 0);
    } else {
      rig.updateFollow(carPhysics[0], gameState === 'paused' ? 0 : dt, aspect);
    }
    sky.mesh.position.copy(rig.camera.position);
    csm.camera = rig.camera;
    if (currentQuality.shadows) csm.update();

    const fullRect = { x: 0, y: 0, w: fullW, h: fullH, cssX: 0, cssY: 0, cssW, cssH };
    if (!currentQuality.postProcess) {
      renderDirectViewport(rig.camera, fullRect);
    } else {
      postFX.renderViewport({
        vpIndex: 0,
        scene,
        camera: rig.camera,
        dynamicMeshes: allVelocityMeshes,
        exhaustWorldPositions: exhaustInfos,
        screenRect: fullRect,
        quality: effQuality,
        time: elapsed,
        cameraSpeedNorm: Math.min(1, Math.abs(carPhysics[0].speed) / 72),
        turboIntensity: (carPhysics[0].turboActive || carPhysics[0].padBoostTimer > 0) ? 1.0 : 0.0,
      });
    }

    hud.update(carPhysics, raceTime, displayFps, currentQuality.label, totalLaps, 1);
  } else {
    // SPLIT-SCREEN TWO-CAMERA RENDER (exact 50/50 split on ANY Windows DPI scaling!)
    let rects;
    if (splitLayout === 'vertical') {
      const halfCssW = cssW * 0.5;
      const halfBufW = Math.floor(fullW * 0.5);
      rects = [
        { x: 0, y: 0, w: halfBufW, h: fullH, cssX: 0, cssY: 0, cssW: halfCssW, cssH },
        { x: halfBufW, y: 0, w: fullW - halfBufW, h: fullH, cssX: halfCssW, cssY: 0, cssW: cssW - halfCssW, cssH },
      ];
    } else {
      const halfCssH = cssH * 0.5;
      const halfBufH = Math.floor(fullH * 0.5);
      rects = [
        { x: 0, y: halfBufH, w: fullW, h: fullH - halfBufH, cssX: 0, cssY: halfCssH, cssW, cssH: cssH - halfCssH },
        { x: 0, y: 0, w: fullW, h: halfBufH, cssX: 0, cssY: 0, cssW, cssH: halfCssH },
      ];
    }

    for (let i = 0; i < 2; i++) {
      const r = rects[i];
      const aspect = r.w / Math.max(1, r.h);
      const rig = camRigs[i];

      if (gameState === 'finished' && i === winnerIndex) {
        _orbitTarget.set(carPhysics[i].x, carPhysics[i].y, carPhysics[i].z);
        rig.updateOrbit(_orbitTarget, elapsed, 9.5, 2.9, 0.42, aspect, 0);
      } else {
        rig.updateFollow(carPhysics[i], gameState === 'paused' ? 0 : dt, aspect);
      }

      sky.mesh.position.copy(rig.camera.position);

      csm.camera = rig.camera;
      if (currentQuality.shadows && (i === 0 || currentQuality.shadowUpdateEveryFrame)) {
        csm.update();
      }

      if (!currentQuality.postProcess) {
        renderDirectViewport(rig.camera, r);
      } else {
        postFX.renderViewport({
          vpIndex: i,
          scene,
          camera: rig.camera,
          dynamicMeshes: allVelocityMeshes,
          exhaustWorldPositions: exhaustInfos,
          screenRect: r,
          quality: effQuality,
          time: elapsed,
          cameraSpeedNorm: Math.min(1, Math.abs(carPhysics[i].speed) / 72),
          turboIntensity: (carPhysics[i].turboActive || carPhysics[i].padBoostTimer > 0) ? 1.0 : 0.0,
        });
      }
    }

    hud.update(carPhysics, raceTime, displayFps, currentQuality.label, totalLaps, 2);
  }
}

// Auto-detect optimal graphics tier for THIS hardware (old PC, phone, tablet, or gaming rig!)
const defaultQuality = detectRecommendedQuality();
applyQuality(defaultQuality);
applySplitLayout('vertical');
applyLaps(totalLaps);
applyTrackAndWeather('coastal', 'sunny');
showroom.setActive(true);
if (isSmallMobile) {
  applyGameMode('single');
} else {
  syncShowroom('both');
}
updateTouchVisibility();
updateKeyHints();
requestAnimationFrame(animate);
