import * as THREE from 'three';
import { CSM } from '../vendor/addons/csm/CSM.js';
import {
  QUALITY_PRESETS, RACE_CONFIG, CAR_SPECS, TRACK_PRESETS, WEATHER_PRESETS,
  NPC_DIFFICULTIES, NPC_STYLES, NPC_NAMES,
  RIM_COLORS, CALIPER_COLORS, UNDERGLOW_COLORS, TUNING_UPGRADES,
  TIME_OF_DAY_PRESETS, GAME_MODES,
} from './config.js?v=79';
import { ProgressionManager, ACHIEVEMENTS } from './progression.js?v=54';
import { GameModeController } from './gameModes.js?v=54';
import { loadAllTextures } from './textures.js?v=54';
import { createAtmosphericSky } from './shaders/sky.js?v=54';
import { WaterRippleSystem } from './shaders/water.js?v=54';
import { VolumetricSmokeSystem } from './shaders/volumetricSmoke.js?v=54';
import { CrashFXSystem } from './shaders/crashFX.js?v=54';
import { WeatherSystem } from './shaders/weather.js?v=54';
import { SplitScreenPostProcess } from './shaders/postProcess.js?v=54';
import { buildTrack } from './track.js?v=81';
import { buildWorldExtras } from './worldExtras.js?v=71';
import { buildCarModel } from './car.js?v=68';
import { getCar3DThumbUrl } from './carThumb3D.js?v=55';
import { WeatherOverlay } from './weatherOverlay.js?v=2';
const weatherOverlay = new WeatherOverlay();
import { initAdminShowroomLights, SHOWROOM_LIGHT_PRESETS } from './showroomLights.js?v=56';
import { ShowroomStage } from './showroom.js?v=57';
import { loadVehicleGLB } from './modelLoader.js?v=54';
import { CarPhysics } from './physics.js?v=71';
import { AIDriver, TrafficSystem } from './ai.js?v=54';
import { RaceCamera } from './camera.js?v=54';
import { InputManager, formatKeyCode } from './input.js?v=54';
import { AudioEngine } from './audio.js?v=73';
import { HudManager, formatTime } from './hud.js?v=54';
import { PS5Host } from './ps5Network.js?v=54';
import { renderQrToSvg } from './qrCode.js?v=54';
import { PS5ControllerUI } from './ps5Controller.js?v=54';
import { renderCarPreviewSvg } from './carPreviewSvg.js?v=54';

// --- DOM References ---
const canvas = document.getElementById('game-canvas');
const startScreen = document.getElementById('start-screen');
const pauseScreen = document.getElementById('pause-screen');
const winnerScreen = document.getElementById('winner-screen');
const hudLayer = document.getElementById('hud-layer');
const splitDivider = document.getElementById('split-divider');
const splitDividerH = document.getElementById('split-divider-h');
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
  if (ps5Host && ps5Host.active) return false;
  if (touchMode === 'on') return true;
  if (touchMode === 'off') return false;
  return isTouchDevice;
}

// --- Progression, Economy, Stats & Achievements ---
const progression = new ProgressionManager();

// --- Game State ---
let gameState = 'menu'; // 'menu' | 'countdown' | 'racing' | 'paused' | 'finished'
let humanPlayers = 2;   // 1 | 2 | 3 | 4
let gameMode = 'multi'; // 'single' | 'multi' (kept synced with humanPlayers === 1)
let activeRaceMode = 'race'; // 'race' | 'timetrial' | 'drift' | 'checkpoint' | 'traffic' | 'freedrive'
let currentTod = 'auto';   // 'auto' | 'day' | 'sunset' | 'night'
let npcDifficulty = NPC_DIFFICULTIES.medium;
let npcCount = 3;
let currentQuality = QUALITY_PRESETS.high;
let currentTrackPreset = TRACK_PRESETS.coastal;
let selectedWeatherMode = 'auto'; // 'auto' | 'sunny' | 'rain' | 'snow' | 'wind' | 'fog'
let currentWeatherPreset = WEATHER_PRESETS.sunny; // always a concrete physical weather preset
// Dynamic in-game weather & time-of-day cycle state
let dynTodPhase = 0.0; // 0.0=Day, 0.32=Sunset, 0.62=Night, 0.85=Dawn, 1.0=Day
let dynWeatherIdx = 0;
let dynWeatherTimer = 0;
let dynEnvRefreshTimer = 0;
let lastTodAnnounced = 'DAY';
const _dynColorA = new THREE.Color();
const _dynColorB = new THREE.Color();
const _dynSunDir = new THREE.Vector3();
const _dynSunB = new THREE.Vector3();

function getTrackWeatherCycle(trackId) {
  if (trackId === 'blackpine') return ['fog', 'wind', 'rain', 'fog', 'wind'];
  if (trackId === 'mountain' || trackId === 'forest') return ['sunny', 'wind', 'rain', 'fog', 'snow', 'sunny'];
  if (trackId === 'desert') return ['sunny', 'wind', 'fog', 'sunny', 'wind'];
  return ['sunny', 'wind', 'rain', 'fog', 'sunny', 'rain'];
}

function getInitialTodPhase(trackId) {
  if (trackId === 'nightcity' || trackId === 'blackpine') return 0.60;
  if (trackId === 'city') return 0.30;
  return 0.04;
}

function getBlendedTodPreset(phase) {
  const p = ((phase % 1) + 1) % 1;
  const d = TIME_OF_DAY_PRESETS.day;
  const s = TIME_OF_DAY_PRESETS.sunset;
  const n = TIME_OF_DAY_PRESETS.night;
  let a = d, b = s, t = 0;
  if (p < 0.32) { a = d; b = s; t = p / 0.32; }
  else if (p < 0.62) { a = s; b = n; t = (p - 0.32) / 0.30; }
  else if (p < 0.85) { a = n; b = s; t = (p - 0.62) / 0.23; }
  else { a = s; b = d; t = (p - 0.85) / 0.15; }
  const mixHex = (h1, h2, k) => _dynColorA.setHex(h1).lerp(_dynColorB.setHex(h2), k).getHex();
  const mixNum = (x, y, k) => x + (y - x) * k;
  const sDir = _dynSunDir.set(...a.sunDir).lerp(_dynSunB.set(...b.sunDir), t).normalize();
  return {
    sunDir: [sDir.x, sDir.y, sDir.z],
    sunColor: mixHex(a.sunColor, b.sunColor, t),
    sunMult: mixNum(a.sunMult, b.sunMult, t),
    hemiTop: mixHex(a.hemiTop, b.hemiTop, t),
    hemiBot: mixHex(a.hemiBot, b.hemiBot, t),
    hemiMult: mixNum(a.hemiMult, b.hemiMult, t),
    skyZenith: mixHex(a.skyZenith, b.skyZenith, t),
    skyMid: mixHex(a.skyMid, b.skyMid, t),
    skyHorizon: mixHex(a.skyHorizon, b.skyHorizon, t),
    cloudTint: mixHex(a.cloudTint, b.cloudTint, t),
    nightFactor: mixNum(a.nightFactor, b.nightFactor, t),
    headlightsAuto: mixNum(a.nightFactor, b.nightFactor, t) >= 0.30,
    phaseLabel: (p >= 0.45 && p < 0.78) ? 'NIGHT' : ((p >= 0.20 && p < 0.45) ? 'SUNSET' : ((p >= 0.78 && p < 0.94) ? 'DAWN' : 'DAY')),
  };
}
let selectedCarIdx = [0, 1, 2, 3];
let selectedPaintIdx = [0, 0, 0, 0];
let activeSetupPlayer = 0;
let showroomFocus = 'both';
let playerNames = ['PLAYER 1', 'PLAYER 2', 'PLAYER 3', 'PLAYER 4'];
try {
  const sn = JSON.parse(localStorage.getItem('vale_names_v1') || 'null');
  if (Array.isArray(sn)) {
    for (let i = 0; i < Math.min(4, sn.length); i++) {
      if (sn[i]) playerNames[i] = sn[i];
    }
  }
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
let dnfCountdownActive = false;
let dnfTimeRemaining = 0;
let dnfLastBeepSec = -1;
let firstFinisherName = '';
let lastRaceResults = [];
let postRacePodiumCars = [];
let postRacePodiumMap = [-1, -1, -1, -1];
let postRaceRevTimers = [0, 0, 0, 0];
let postRaceStageOnly = false;
let ps5FinishRetryTimers = [];
let slowMoTimer = 0;
let slowMoWinnerIdx = -1;
let sessionStyleCredits = 0;
let prevHumanPlace = 1;
let prevSector = 0;
let hit300ThisRace = false;
let slipstreamBonusCooldown = 0;

// --- PS5 Console Host & Wireless Controller State ---
let ps5Host = null;
let ps5ControllerUI = null;
let ps5ControllerActive = false;
let ps5TelTimer = 0;
let ps5PrevConnCount = 0;
const escapeHtml = (s) => String(s || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const ps5PrevFlags = [
  { crash: false, turbo: false, repair: false, boost: false },
  { crash: false, turbo: false, repair: false, boost: false },
  { crash: false, turbo: false, repair: false, boost: false },
  { crash: false, turbo: false, repair: false, boost: false },
];
const ps5SlotLights = [false, false, false, false];
const ps5SlotReady = [false, false, false, false];
const ps5SlotRevTimer = [0, 0, 0, 0];
const PLAYER_BADGE_COLORS = ['#e63946', '#2ea8ff', '#22c55e', '#f59e0b'];

// --- Renderer ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !isSmallMobile, // Disable main-buffer MSAA on high-DPI phones to cut GPU bandwidth in half!
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, currentQuality.pixelRatioCap));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // Composite shader encodes sRGB once!
renderer.toneMapping = THREE.NoToneMapping; // Composite shader applies ACES Filmic once!
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = isSmallMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.autoClear = false;

// --- Scene & Lighting ---
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(RACE_CONFIG.fogColor, RACE_CONFIG.fogDensity);

const sunDir = new THREE.Vector3(...RACE_CONFIG.sunDirection).normalize();

// Golden-hour Hemisphere ambient bounce (richer sky-vs-ground contrast!)
const hemiLight = new THREE.HemisphereLight(0xbcd8ff, 0x5a4c3e, 1.32);
scene.add(hemiLight);

// Soft warm fill light from opposite side of sun for clean car silhouette readability
const fillLight = new THREE.DirectionalLight(0xaad0ff, 0.72);
fillLight.position.set(120, 110, 140);
scene.add(fillLight);

// Cameras (4 independent split/quad chase cameras + menu hero camera)
const camRigs = [
  new RaceCamera(16 / 9),
  new RaceCamera(16 / 9),
  new RaceCamera(16 / 9),
  new RaceCamera(16 / 9),
];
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

// --- Load Photoscanned CC0 + Procedural PBR Textures (capped for phone VRAM!) ---
const maxAniso = Math.min(isSmallMobile ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
const texOpts = isSmallMobile
  ? { maxTexSize: 512, skipDisplacement: true }
  : (isTouchDevice ? { maxTexSize: 1024, skipDisplacement: false } : { maxTexSize: 2048, skipDisplacement: false });
const textures = loadAllTextures(maxAniso, texOpts);

// --- Build Original Track Environment ("VALE DEL LAGO" / "HYPER STRAIGHT") ---
let track = buildTrack(scene, textures, { csm, quality: currentQuality, layout: 'circuit' });

// --- High-Quality City District, Cheering 3D Crowds & Interactive Road Hazards ---
let worldExtras = buildWorldExtras(scene, track, textures, { csm });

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

// Lightweight pooled AI commuter traffic for Traffic Dodge & Free Drive modes
const traffic = new TrafficSystem(scene, track, 12);
const modeController = new GameModeController(track);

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
  return humanPlayers;
}

function getSelectedPaint(slot) {
  const spec = CAR_SPECS[selectedCarIdx[slot]];
  const cust = progression.getCustomization(spec.id);
  const opts = spec.paintOptions || [];
  const pIdx = Math.min(cust.paintIdx ?? selectedPaintIdx[slot] ?? 0, Math.max(0, opts.length - 1));
  return opts[pIdx] || {
    name: 'Factory Finish',
    paintColor: spec.paintColor,
    flakeColor: spec.flakeColor,
    accent: spec.accent,
    stripeColor: spec.stripeColor,
  };
}

function getSlotCustomization(slot) {
  const spec = CAR_SPECS[selectedCarIdx[slot]];
  const cust = progression.getCustomization(spec.id);
  const rimDef = RIM_COLORS[cust.rimColorId] || RIM_COLORS.stock;
  const calDef = CALIPER_COLORS[cust.caliperColorId] || CALIPER_COLORS.stock;
  const glowDef = UNDERGLOW_COLORS[cust.underglowId] || UNDERGLOW_COLORS.off;
  return {
    ...cust,
    rimHex: rimDef.hex,
    caliperHex: calDef.hex,
    underglowHex: glowDef.hex,
  };
}

function getEffectiveSpec(slot, label, numberOverride = null) {
  const baseSpec = CAR_SPECS[selectedCarIdx[slot]];
  const paint = getSelectedPaint(slot);
  const cust = progression.getCustomization(baseSpec.id);
  return {
    ...baseSpec,
    paintColor: paint.paintColor,
    flakeColor: paint.flakeColor,
    accent: paint.accent,
    stripeColor: paint.stripeColor,
    tuning: cust.tuning,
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
  const isSoloChallenge = activeRaceMode !== 'race';
  const totalCars = isSoloChallenge ? 1 : (humanPlayers === 1 ? (1 + npcCount) : humanPlayers);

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
    model.setBadgeLayer?.(10 + slot);
    if (isHuman) {
      const cust = getSlotCustomization(slot);
      model.setPaintFinish?.(cust.finishId);
      model.setRimColor?.(cust.rimHex);
      model.setCaliperColor?.(cust.caliperHex);
      model.setSpoilerStyle?.(cust.spoilerId);
      model.setUnderglow?.(cust.underglowHex);
    } else {
      model.setLOD?.(true); // Lighten distant AI meshes
    }
    model.setDriverVisible(true);
    const phys = new CarPhysics(slot, spec, track);
    phys.isHuman = isHuman;
    if (isHuman) {
      phys.transmission = progression.settings.transmission || 'auto';
      phys.steerSensitivity = progression.settings.steerSensitivity || 1.0;
    }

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
  for (let i = 0; i < 4; i++) {
    const tag = document.getElementById(`p${i + 1}-driver-tag`);
    const spec = CAR_SPECS[selectedCarIdx[i] % CAR_SPECS.length];
    if (tag && spec) tag.textContent = `${playerNames[i]} · ${spec.shortName}`;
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
let directPixelRatioMult = 1.0;
let lowFpsStreak = 0;
let govAccum = 0;
let govFrames = 0;
const QUALITY_ORDER = ['ultra', 'high', 'medium', 'low', 'potato'];

// Hardware & GPU auto-profiler (picks smooth 60 FPS defaults on ANY phone or laptop!)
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
    if (isSmallMobile) {
      // Mobile GPUs choke on high DPR + heavy shaders — default to ultra-smooth Low/Potato
      if (/mali-g5|mali-t|adreno.*(50|51|61|62)|powervr|sgx|apple a(9|10|11)/.test(gpuName) || cores <= 6 || mem <= 4) {
        return 'potato';
      }
      return 'low';
    }
    if (isTouchDevice) return 'low';
    if (/intel.*(hd|uhd)\s*(400|500|510|520|530|600|605|610|620|630)|radeon.*vega\s*3|geforce\s*mx(110|130)/.test(gpuName)) {
      return 'low';
    }
    if (cores <= 4 && mem <= 4) return 'medium';
    return 'high';
  } catch {
    return isSmallMobile ? 'low' : 'high';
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
function applyQuality(presetId, { preserveGov = false } = {}) {
  const q = QUALITY_PRESETS[presetId] || QUALITY_PRESETS.high;
  currentQuality = q;
  if (!preserveGov) {
    dynamicScaleMult = 1.0;
    directPixelRatioMult = 1.0;
    lowFpsStreak = 0;
  }

  const effPR = Math.max(0.70, Math.min(window.devicePixelRatio || 1, q.pixelRatioCap) * directPixelRatioMult);
  renderer.setPixelRatio(effPR);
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
  if (typeof showroom !== 'undefined') showroom.setQuality(q);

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

function getEffectiveAtmosphere() {
  const t = currentTrackPreset;
  const w = currentWeatherPreset;
  // Blackpine Hollow is ALWAYS locked to haunted moonlit Night Mode!
  if (t.lockNight) {
    return { t, w, isNight: true, autoLights: true };
  }
  const tod = currentTod !== 'auto' ? TIME_OF_DAY_PRESETS[currentTod] : null;
  if (!tod) return { t, w, isNight: (t.nightFactor || 0) >= 0.6, autoLights: !!(t.headlightsAuto || w.headlightsAuto) };
  return {
    t: {
      ...t,
      sunDirection: tod.sunDir,
      sunColor: tod.sunColor,
      hemiTop: tod.hemiTop,
      hemiBottom: tod.hemiBot,
      skyZenith: tod.skyZenith,
      skyMid: tod.skyMid,
      skyHorizon: tod.skyHorizon,
      cloudTint: tod.cloudTint,
      nightFactor: tod.nightFactor,
      headlightsAuto: tod.headlightsAuto,
    },
    w: { ...w, sunIntensityMult: w.sunIntensityMult * tod.sunMult },
    isNight: tod.nightFactor >= 0.6,
    autoLights: !!(tod.headlightsAuto || w.headlightsAuto),
  };
}

function ensureTrackLayout(preset) {
  const desired = preset?.layout === 'straight' ? 'straight' : 'circuit';
  const presetId = preset?.id || 'coastal';
  if (track.layout === desired && track._presetId === presetId) {
    water.mesh.visible = presetId === 'coastal' || presetId === 'forest';
    return;
  }
  if (track.group) scene.remove(track.group);
  if (worldExtras.group) scene.remove(worldExtras.group);
  track = buildTrack(scene, textures, { csm, quality: currentQuality, layout: desired, trackId: presetId, elevationScale: preset?.elevationScale || 1.0 });
  track._presetId = presetId;
  worldExtras = buildWorldExtras(scene, track, textures, { csm, trackId: presetId });
  const envTex = currentQuality.dynamicEnvSize === 0 && bakedWorldEnv ? bakedWorldEnv.texture : cubeRT.texture;
  track.setDynamicEnvMap(envTex);
  worldExtras.setDynamicEnvMap(envTex);
  track.updateQuality(currentQuality);
  worldExtras.updateQuality(currentQuality);
  hud.setTrack(track);
  traffic.setTrack(track);
  modeController.setTrack(track);
  water.mesh.visible = presetId === 'coastal' || presetId === 'forest';
  rebuildCars();
}

function applyTrackAndWeather(trackId, weatherId, { isCycleStep = false } = {}) {
  currentTrackPreset = TRACK_PRESETS[trackId] || TRACK_PRESETS.coastal;
  if (!isCycleStep) {
    if (weatherId === 'auto' || !weatherId) {
      selectedWeatherMode = 'auto';
      const seq = getTrackWeatherCycle(currentTrackPreset.id);
      dynWeatherIdx = 0;
      dynWeatherTimer = 0;
      currentWeatherPreset = WEATHER_PRESETS[seq[0]] || WEATHER_PRESETS.sunny;
      if (currentTrackPreset.id === 'nightcity') {
        dynWeatherIdx = 2;
        currentWeatherPreset = WEATHER_PRESETS.rain;
      }
    } else {
      selectedWeatherMode = weatherId;
      currentWeatherPreset = WEATHER_PRESETS[weatherId] || WEATHER_PRESETS.sunny;
    }
    dynTodPhase = getInitialTodPhase(currentTrackPreset.id);
    dynEnvRefreshTimer = 0;
  } else {
    currentWeatherPreset = WEATHER_PRESETS[weatherId] || WEATHER_PRESETS.sunny;
  }
  ensureTrackLayout(currentTrackPreset);

  const { t, w, isNight, autoLights } = getEffectiveAtmosphere();
  window.__noCarDamage = currentTrackPreset.id === 'blackpine';
  const newSun = new THREE.Vector3(...t.sunDirection).normalize();
  if (sky.mesh) sky.mesh.visible = !currentTrackPreset.lockNight;
  scene.background = currentTrackPreset.lockNight ? new THREE.Color(0x020508) : null;
  if (postFX.compositeMat?.uniforms?.uGodRaysEnabled) {
    postFX.compositeMat.uniforms.uGodRaysEnabled.value = currentTrackPreset.lockNight ? 0.0 : (currentQuality.godRays ? 1.0 : 0.0);
  }
  sky.setAtmosphere(t, w);
  postFX.setSunDirection(newSun);
  csm.lightDirection.copy(newSun).negate();
  for (const l of csm.lights) {
    l.color.setHex(t.sunColor);
    l.intensity = 3.15 * w.sunIntensityMult;
  }
  hemiLight.color.setHex(t.hemiTop);
  hemiLight.groundColor.setHex(t.hemiBottom);
  hemiLight.intensity = (currentTod !== 'auto' ? TIME_OF_DAY_PRESETS[currentTod].hemiMult : 1.32) * (0.7 + 0.3 * w.sunIntensityMult);

  scene.fog.color.setHex(isNight ? 0x0f1426 : t.fogColor);
  scene.fog.density = t.fogDensity * w.fogMult;

  weatherFX.setMode(w.particles);
  if (typeof weatherOverlay !== 'undefined') weatherOverlay.setMode(currentTrackPreset.id === 'blackpine' && (w.id === 'sunny' || !w.id) ? 'wind' : (w.id || w.particles || 'sunny'));
  audio.setRainAmbience(w.particles === 'rain' ? 1.0 : 0.0);
  if (audio.setForestAmbience) audio.setForestAmbience(currentTrackPreset.id === 'blackpine');
  track.applyEnvironment(t, w);
  worldExtras.setCityGlow(isNight ? 1.65 : (t.id === 'city' ? 1.0 : (w.headlightsAuto ? 0.5 : 0.0)));

  carModels.forEach((m) => m.setHeadlightsOn?.(autoLights));
  refreshBakedWorldEnv();

  document.querySelectorAll('[data-track]').forEach((b) => b.classList.toggle('active', b.dataset.track === currentTrackPreset.id));
  document.querySelectorAll('[data-weather]').forEach((b) => b.classList.toggle('active', b.dataset.weather === selectedWeatherMode));
  document.querySelectorAll('[data-tod]').forEach((b) => b.classList.toggle('active', b.dataset.tod === currentTod));
  const trackMeta = document.getElementById('track-meta-label');
  if (trackMeta) trackMeta.textContent = `${t.lengthKm || '4.6 KM'} · ${t.corners || 14} CORNERS`;
  updateSetupSummary();
}

// Smooth real-time Day -> Sunset -> Night -> Dawn + Auto Weather progression during racing!
let bpRainActive = false;
let bpRainTimer = 8.0;
function updateDynamicAtmosphere(dt) {
  if (currentTrackPreset.lockNight) {
    if (postFX.compositeMat?.uniforms?.uGodRaysEnabled) postFX.compositeMat.uniforms.uGodRaysEnabled.value = 0.0;
    if (postFX.compositeMat?.uniforms?.uSunVisibility) postFX.compositeMat.uniforms.uSunVisibility.value = 0.0;
    // Respect Blackpine Hollow's special headlight toggle (default ON)
    carModels.forEach((m) => m.setHeadlightsOn?.(bpHeadlightsOn));
    // Random dynamic rainstorms rolling in & out during the haunted forest race!
    bpRainTimer -= dt;
    if (bpRainTimer <= 0) {
      bpRainActive = !bpRainActive;
      bpRainTimer = bpRainActive ? (10 + Math.random() * 14) : (12 + Math.random() * 14);
      weatherFX.setMode(bpRainActive ? 'rain' : 'none');
      if (typeof weatherOverlay !== 'undefined') weatherOverlay.setMode(bpRainActive ? 'rain' : 'wind');
      audio.setRainAmbience(bpRainActive ? 0.85 : 0.0);
    }
    return;
  }
  if (currentTod === 'auto') {
    // Full cinematic Day/Sunset/Night/Dawn cycle every ~120 seconds of driving!
    dynTodPhase = (dynTodPhase + dt / 120) % 1.0;
    const tod = getBlendedTodPreset(dynTodPhase);
    const w = currentWeatherPreset;
    const blendedTrack = {
      ...currentTrackPreset,
      sunDirection: tod.sunDir,
      sunColor: tod.sunColor,
      hemiTop: tod.hemiTop,
      hemiBot: tod.hemiBot,
      skyZenith: tod.skyZenith,
      skyMid: tod.skyMid,
      skyHorizon: tod.skyHorizon,
      cloudTint: tod.cloudTint,
      nightFactor: tod.nightFactor,
    };
    const blendedWeather = { ...w, sunIntensityMult: w.sunIntensityMult * tod.sunMult };
    sky.setAtmosphere(blendedTrack, blendedWeather);
    const sVec = _dynSunDir.set(...tod.sunDir).normalize();
    postFX.setSunDirection(sVec);
    csm.lightDirection.copy(sVec).negate();
    for (const l of csm.lights) {
      l.color.setHex(tod.sunColor);
      l.intensity = 3.15 * blendedWeather.sunIntensityMult;
    }
    hemiLight.color.setHex(tod.hemiTop);
    hemiLight.groundColor.setHex(tod.hemiBot);
    hemiLight.intensity = tod.hemiMult * (0.7 + 0.3 * w.sunIntensityMult);
    _dynColorA.setHex(currentTrackPreset.fogColor || 0xc8d4e0).lerp(_dynColorB.setHex(0x0f1426), tod.nightFactor);
    scene.fog.color.copy(_dynColorA);
    worldExtras.setCityGlow(tod.nightFactor * 1.65 + (w.headlightsAuto ? 0.35 : 0));
    const lightsAuto = !!(tod.headlightsAuto || w.headlightsAuto);
    carModels.forEach((m) => m.setHeadlightsOn?.(lightsAuto));

    if (tod.phaseLabel !== lastTodAnnounced && raceTime > 4) {
      lastTodAnnounced = tod.phaseLabel;
      hud.pushStyleEvent(`TIME: ${tod.phaseLabel}`);
    }
    // Periodically rebake lightweight sky PMREM (every 4.5s — zero stutter on phones!)
    dynEnvRefreshTimer += dt;
    if (dynEnvRefreshTimer >= 4.5) {
      dynEnvRefreshTimer = 0;
      refreshBakedWorldEnv();
    }
  }

  if (selectedWeatherMode === 'auto') {
    dynWeatherTimer += dt;
    // Shift weather every ~28 seconds during a race so conditions constantly evolve!
    if (dynWeatherTimer >= 28) {
      dynWeatherTimer = 0;
      const seq = getTrackWeatherCycle(currentTrackPreset.id);
      dynWeatherIdx = (dynWeatherIdx + 1) % seq.length;
      const nextWeatherId = seq[dynWeatherIdx];
      if (nextWeatherId !== currentWeatherPreset.id) {
        applyTrackAndWeather(currentTrackPreset.id, nextWeatherId, { isCycleStep: true });
        hud.showToast('WEATHER SHIFT', `Now: ${currentWeatherPreset.label.toUpperCase()}`);
      }
    }
  }
}

// --- Full-Viewport Interactive 3D Automotive Showroom ---
const showroom = new ShowroomStage(renderer, canvas, textures, { isMobile: isTouchDevice });

function renderShowoffCards() {
  const box = document.getElementById('so-driver-cards');
  const titleEl = document.getElementById('so-title');
  const trkEl = document.getElementById('so-track-pill');
  if (titleEl) titleEl.textContent = `SHOW-OFF STAGE · ${ps5Host?.code || 'LOCAL'}`;
  if (trkEl) trkEl.textContent = currentTrackPreset.label.toUpperCase();
  if (!box) return;
  const showCount = Math.max(1, Math.min(4, humanPlayers));
  const hosting = !!(ps5Host && ps5Host.active);
  const html = [];
  for (let i = 0; i < showCount; i++) {
    const spec = CAR_SPECS[selectedCarIdx[i] % CAR_SPECS.length];
    const paint = getSelectedPaint(i);
    const cust = getSlotCustomization(i);
    const isRev = ps5SlotRevTimer[i] > 0;
    const isReady = ps5SlotReady[i];
    const isConn = hosting && !!ps5Host.slots[i];
    const lightsOn = ps5SlotLights[i];
    const statusLbl = isReady ? 'READY ✓' : (hosting ? (isConn ? 'CONNECTED' : 'WAITING') : 'SHOWING');
    html.push(
      `<div class="so-card p${i + 1}${isRev ? ' revving' : ''}${isReady ? ' ready' : ''}">` +
      `<div class="so-card-head"><span class="so-card-name">P${i + 1} · ${escapeHtml(playerNames[i] || `PLAYER ${i + 1}`)}</span>` +
      `<span class="so-badge${isReady ? ' ok' : (isConn ? ' on' : '')}">${statusLbl}</span></div>` +
      `<div class="so-card-car">${spec.brand} ${spec.modelTitle} · ${paint.name}</div>` +
      `<div class="so-card-badges">` +
      `<span class="so-badge${lightsOn ? ' on' : ''}">${lightsOn ? '💡 LIGHTS ON' : 'LIGHTS OFF'}</span>` +
      `<span class="so-badge${isRev ? ' fire' : ''}">${isRev ? '🔥 FLAME REV' : 'SILENCER'}</span>` +
      `<span class="so-badge${cust.underglowHex ? ' on' : ''}">${cust.underglowHex ? '⚡ NEON' : 'NO NEON'}</span>` +
      `</div></div>`
    );
  }
  box.innerHTML = html.join('');
}

function syncShowoffAngleButtons(angleKey) {
  document.querySelectorAll('[data-so-angle]').forEach((b) => {
    b.classList.toggle('active', b.dataset.soAngle === angleKey);
  });
}

function syncShowoffStage(forceFocus = false) {
  const count = Math.max(1, Math.min(4, humanPlayers));
  const specs = [];
  const paints = [];
  const customs = [];
  const slotBadges = [];
  for (let i = 0; i < count; i++) {
    specs.push(CAR_SPECS[selectedCarIdx[i] % CAR_SPECS.length]);
    paints.push(getSelectedPaint(i));
    customs.push(getSlotCustomization(i));
    const tag = ps5SlotRevTimer[i] > 0 ? '🔥 REV' : (ps5SlotReady[i] ? 'READY' : `P${i + 1}`);
    slotBadges.push({
      name: playerNames[i] || `PLAYER ${i + 1}`,
      tag,
      accent: PLAYER_BADGE_COLORS[i] || '#e8b85a',
    });
  }
  showroom.syncCars({
    mode: 'showoff',
    count,
    specs,
    paints,
    customs,
    slotLights: ps5SlotLights,
    slotBadges,
    focus: forceFocus ? 'both' : null,
  });
  renderShowoffCards();
}

function enterShowoffStage() {
  audio.unlock();
  gameState = 'showoff';
  startScreen.classList.add('hidden');
  ps5Modal?.classList.add('hidden');
  document.getElementById('ps5-showoff-hud')?.classList.remove('hidden');
  showroom.setActive(true);
  if (showroom.mood === 'studio') showroom.setMood('night');
  syncShowoffStage(true);
  const angle = showroom.setShowoffAngle('front');
  syncShowoffAngleButtons(angle);
  updateStartButtonsUI();
  broadcastPS5State();
}

function exitShowoffStage() {
  document.getElementById('ps5-showoff-hud')?.classList.add('hidden');
  gameState = 'menu';
  startScreen.classList.remove('hidden');
  showroom.setActive(true);
  syncShowroom();
  broadcastPS5State();
}

function syncShowroom(forceFocus = null) {
  if (gameState === 'showoff') {
    syncShowoffStage(!!forceFocus);
    updateCreditsUI();
    return;
  }
  if (humanPlayers >= 3) {
    // Stage the active player's car centered on the turntable for crisp 3P/4P customization
    const p = Math.min(activeSetupPlayer, humanPlayers - 1);
    showroom.syncCars({
      mode: 'single',
      specs: [CAR_SPECS[selectedCarIdx[p]], CAR_SPECS[selectedCarIdx[(p + 1) % 4]]],
      paints: [getSelectedPaint(p), getSelectedPaint((p + 1) % 4)],
      customs: [getSlotCustomization(p), getSlotCustomization((p + 1) % 4)],
      focus: 'p1',
    });
  } else {
    const specs = [CAR_SPECS[selectedCarIdx[0]], CAR_SPECS[selectedCarIdx[1]]];
    const paints = [getSelectedPaint(0), getSelectedPaint(1)];
    const customs = [getSlotCustomization(0), getSlotCustomization(1)];
    showroom.syncCars({
      mode: gameMode,
      specs,
      paints,
      customs,
      focus: forceFocus,
    });
  }
  updateCreditsUI();
  updateShowroomSpecs();
  renderCarCarousel();
  // Immediately sync each player's lobby rev audio profile to their selected car
  for (let i = 0; i < 4; i++) {
    const _spec = CAR_SPECS[selectedCarIdx[i] % CAR_SPECS.length];
    if (_spec) audio.setLobbyCarId(i, _spec.id);
  }
}

function updateCreditsUI() {
  const el = document.getElementById('credits-display');
  if (el) el.textContent = `${progression.credits.toLocaleString()} CR`;
}

function updateShowroomSpecs() {
  const p = gameMode === 'single' ? 0 : activeSetupPlayer;
  const spec = CAR_SPECS[selectedCarIdx[p]];
  const paint = getSelectedPaint(p);
  const cust = progression.getCustomization(spec.id);
  const unlocked = progression.isUnlocked(spec.id);

  // Sync active player name input visibility & accent bar (P1–P4)
  const bar = document.getElementById('active-driver-accent');
  for (let i = 0; i < 4; i++) {
    const inp = document.getElementById(`p${i + 1}-name-input`);
    if (inp) inp.classList.toggle('hidden', p !== i);
  }
  if (bar) {
    bar.classList.remove('p1', 'p2', 'p3', 'p4');
    bar.classList.add(`p${p + 1}`);
  }

  const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setText('spec-class-badge', unlocked ? spec.classLabel : 'LOCKED');
  setText('spec-origin', `${spec.origin || 'EUROPE'} · ${spec.trim || spec.year}`);
  setText('spec-brand', spec.brand || '');
  setText('spec-model', spec.modelTitle || spec.name);
  setText('spec-hp', spec.horsepower || '500 HP');
  setText('spec-engine', spec.engine || 'V8');
  setText('spec-accel-time', spec.zeroToHundred || '3.2 s');
  setText('spec-weight', spec.weightKg || '1,400 kg');
  setText('paint-name-label', paint.name);

  if (spec.stats) {
    const isMph = progression.settings.units === 'mph';
    const tune = cust.tuning || {};
    const spdBonus = (tune.engine || 0) * (TUNING_UPGRADES.engine.statBonusPerStage || 3);
    const accBonus = (tune.engine || 0) * 2 + (tune.nitrous || 0) * 2;
    const brkBonus = (tune.brakes || 0) * (TUNING_UPGRADES.brakes.statBonusPerStage || 3);
    const grpBonus = (tune.tires || 0) * (TUNING_UPGRADES.tires.statBonusPerStage || 3);

    const setDual = (baseId, tunedId, baseVal, bonus) => {
      const bEl = document.getElementById(baseId);
      const tEl = document.getElementById(tunedId);
      const cappedBase = Math.min(100, baseVal);
      const cappedBonus = Math.max(0, Math.min(100 - cappedBase, bonus));
      if (bEl) bEl.style.width = `${cappedBase}%`;
      if (tEl) tEl.style.width = `${cappedBonus}%`;
    };
    setDual('bar-speed', 'bar-speed-tuned', spec.stats.speed, spdBonus);
    setDual('bar-accel', 'bar-accel-tuned', spec.stats.accel, accBonus);
    setDual('bar-braking', 'bar-braking-tuned', spec.stats.braking || 90, brkBonus);
    setDual('bar-grip', 'bar-grip-tuned', spec.stats.grip, grpBonus);

    const tunedKmh = Math.min(352, Math.round((spec.topSpeedKmh || 308) * (1 + (tune.engine || 0) * 0.05)));
    const topDisp = isMph ? Math.round(tunedKmh * 0.621371) : tunedKmh;
    setText('val-speed', `${topDisp}`);
    setText('val-accel', `${Math.min(100, spec.stats.accel + accBonus)}`);
    setText('val-braking', `${Math.min(100, (spec.stats.braking || 90) + brkBonus)}`);
    setText('val-grip', `${Math.min(100, spec.stats.grip + grpBonus)}`);

    // Show quick comparison delta against Ferrari F40 baseline
    const ref = CAR_SPECS[0];
    const cmp = document.getElementById('spec-compare-note');
    if (cmp) {
      if (spec.id === ref.id) cmp.textContent = 'Baseline icon reference';
      else {
        const dSpd = spec.topSpeedKmh - ref.topSpeedKmh;
        const dGrip = spec.stats.grip - ref.stats.grip;
        cmp.textContent = `vs F40: ${dSpd >= 0 ? '+' : ''}${dSpd} km/h · ${dGrip >= 0 ? '+' : ''}${dGrip} grip`;
      }
    }
  }

  // Unlock button / launch button guard
  const unlockBtn = document.getElementById('btn-unlock-car');
  const startBtn = document.getElementById('btn-start');
  if (unlockBtn) {
    unlockBtn.classList.toggle('hidden', unlocked);
    if (!unlocked) unlockBtn.textContent = `UNLOCK FOR ${(spec.price || 0).toLocaleString()} CR`;
  }
  if (startBtn) {
    const anyLocked = !progression.isUnlocked(CAR_SPECS[selectedCarIdx[0]].id) ||
      (gameMode === 'multi' && activeRaceMode === 'race' && !progression.isUnlocked(CAR_SPECS[selectedCarIdx[1]].id));
    const span = startBtn.querySelector('span');
    if (span) span.textContent = anyLocked ? 'CAR LOCKED' : 'START RACE';
    startBtn.style.opacity = anyLocked ? '0.62' : '1';
  }

  // Paint swatches
  const swatchBox = document.getElementById('paint-picker');
  if (swatchBox && spec.paintOptions) {
    swatchBox.innerHTML = '';
    const activeIdx = cust.paintIdx || 0;
    spec.paintOptions.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `paint-swatch${idx === activeIdx ? ' active' : ''}`;
      const mainHex = '#' + opt.paintColor.toString(16).padStart(6, '0');
      const flakeHex = '#' + opt.flakeColor.toString(16).padStart(6, '0');
      btn.style.background = `linear-gradient(135deg, ${flakeHex} 0%, ${mainHex} 45%, #111318 100%)`;
      btn.title = opt.name;
      btn.addEventListener('click', () => {
        audio.playUiClick();
        selectedPaintIdx[p] = idx;
        progression.setCustomization(spec.id, { paintIdx: idx });
        syncShowroom();
      });
      swatchBox.appendChild(btn);
    });
  }

  document.querySelectorAll('#finish-picker button').forEach((b) => b.classList.toggle('active', b.dataset.finish === cust.finishId));
  document.querySelectorAll('#rim-picker button').forEach((b) => b.classList.toggle('active', b.dataset.rim === cust.rimColorId));
  document.querySelectorAll('#spoiler-picker button').forEach((b) => b.classList.toggle('active', b.dataset.spoiler === cust.spoilerId));

  // Render Brake Caliper Color swatches
  const calBox = document.getElementById('caliper-picker');
  if (calBox) {
    calBox.innerHTML = '';
    Object.values(CALIPER_COLORS).forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mini-swatch${opt.id === cust.caliperColorId ? ' active' : ''}`;
      btn.style.setProperty('--sw-col', opt.swatch);
      btn.title = `Calipers: ${opt.label}`;
      btn.addEventListener('click', () => {
        audio.playUiClick();
        progression.setCustomization(spec.id, { caliperColorId: opt.id });
        syncShowroom();
      });
      calBox.appendChild(btn);
    });
  }

  // Render Underbody Neon Underglow swatches
  const glowBox = document.getElementById('underglow-picker');
  if (glowBox) {
    glowBox.innerHTML = '';
    Object.values(UNDERGLOW_COLORS).forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mini-swatch${opt.id === cust.underglowId ? ' active' : ''}`;
      btn.style.setProperty('--sw-col', opt.swatch);
      btn.title = `Underglow: ${opt.label}`;
      btn.addEventListener('click', () => {
        audio.playUiClick();
        progression.setCustomization(spec.id, { underglowId: opt.id });
        syncShowroom();
      });
      glowBox.appendChild(btn);
    });
  }

  // Render Stage 1-3 Tuning Shop
  const tuneList = document.getElementById('tuning-shop-list');
  if (tuneList) {
    tuneList.innerHTML = '';
    Object.values(TUNING_UPGRADES).forEach((part) => {
      const lvl = (cust.tuning && cust.tuning[part.id]) || 0;
      const maxed = lvl >= part.maxStage;
      const cost = maxed ? 0 : (part.costs[lvl] || 1500);
      const row = document.createElement('div');
      row.className = 'tune-row';
      const pips = Array.from({ length: part.maxStage }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('');
      row.innerHTML =
        `<div class="tune-head"><strong>${part.label}</strong><div class="tune-pips">${pips}</div></div>` +
        `<div class="tune-foot"><span class="tune-desc">${part.desc}</span>` +
        `<button type="button" class="tune-buy-btn"${maxed ? ' disabled' : ''}>${maxed ? 'MAXED' : `STAGE ${lvl + 1} · ${cost.toLocaleString()} CR`}</button></div>`;
      const buyBtn = row.querySelector('.tune-buy-btn');
      if (buyBtn && !maxed) {
        buyBtn.addEventListener('click', () => {
          const res = progression.upgradeTuning(spec.id, part.id, part.maxStage, cost);
          if (res.ok) {
            audio.playAchievementChime();
            hud.showToast(`${part.short} STAGE ${res.stage}`, spec.modelTitle);
            if (res.unlockedAch?.length) {
              setTimeout(() => hud.showToast(res.unlockedAch[0].title, `+${res.unlockedAch[0].reward} CR`), 1400);
            }
            syncShowroom();
          } else {
            audio.playBeep(220, 0.14, 0.18);
            hud.showToast('NOT ENOUGH CREDITS', `Need ${cost.toLocaleString()} CR`);
          }
        });
      }
      tuneList.appendChild(row);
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
  const gm = GAME_MODES[activeRaceMode] || GAME_MODES.race;
  const layoutLbl = humanPlayers === 2
    ? `2P ${splitLayout === 'horizontal' ? 'Top-Bottom' : 'Side-Side'}`
    : (humanPlayers === 3 ? '3P Split' : (humanPlayers === 4 ? '4P Quad' : `1P vs ${npcCount} AI`));
  const modeTxt = activeRaceMode === 'race' ? layoutLbl : `${gm.label} (1P)`;
  const wTxt = selectedWeatherMode === 'auto' ? 'Auto Weather' : currentWeatherPreset.label;
  el.textContent = `${modeTxt} · ${currentTrackPreset.label} · ${wTxt} · ${totalLaps} Laps`;
}

function renderCarCarousel() {
  const el = document.getElementById('car-carousel');
  if (!el) return;
  el.innerHTML = '';
  const targetP = humanPlayers === 1 ? 0 : activeSetupPlayer;

  CAR_SPECS.forEach((spec, idx) => {
    const assigned = [];
    let paintHex = '#' + spec.paintColor.toString(16).padStart(6, '0');
    for (let s = 0; s < humanPlayers; s++) {
      if (selectedCarIdx[s] === idx) {
        assigned.push(s);
        if (assigned.length === 1) {
          paintHex = '#' + getSelectedPaint(s).paintColor.toString(16).padStart(6, '0');
        }
      }
    }
    const isActive = selectedCarIdx[targetP] === idx;
    const unlocked = progression.isUnlocked(spec.id);
    const thumb3D = getCar3DThumbUrl(spec, paintHex, textures);
    const thumbHtml = thumb3D
      ? `<img src="${thumb3D}" alt="${spec.modelTitle || spec.shortName}" style="width:100%;height:100%;object-fit:contain;display:block;pointer-events:none;" />`
      : renderCarPreviewSvg({ carId: spec.id, paintHex, lightsOn: isActive, underglowHex: null, flaming: false });

    const card = document.createElement('button');
    card.type = 'button';
    card.className = `car-card${isActive ? ' active' : ''}${unlocked ? '' : ' locked'}`;
    card.style.setProperty('--card-swatch', paintHex);
    card.innerHTML =
      `<div class="car-card-top">` +
        `<span class="car-card-brand">${spec.brand || spec.classLabel}</span>` +
        `<span class="car-assign-tags">` +
          `${!unlocked ? `<span class="car-lock-tag">${spec.price} CR</span>` : ''}` +
          `${assigned.map((s) => `<span class="assign-tag p${s + 1}">P${s + 1}</span>`).join('')}` +
        `</span>` +
      `</div>` +
      `<div class="car-card-thumb">${thumbHtml}</div>` +
      `<div class="car-card-title">${spec.modelTitle || spec.shortName}</div>` +
      `<div class="car-card-meta"><span>${spec.classLabel}</span><span>${spec.horsepower || ''}</span></div>`;

    card.addEventListener('click', () => {
      audio.playUiClick();
      selectedCarIdx[targetP] = idx;
      syncShowroom();
      broadcastPS5State();
    });
    el.appendChild(card);
  });
}

function updateKeyHints() {
  const p = gameMode === 'single' ? 0 : activeSetupPlayer;
  const hint = document.getElementById('active-key-hint');
  if (!hint) return;
  if (p >= 2) {
    hint.textContent = `P${p + 1} · GAMEPAD OR PS5 PHONE`;
    return;
  }
  const b = input.bindings[p];
  if (p === 0 && humanPlayers === 1 && input.singlePreset === 'both') {
    hint.textContent = 'WASD + ARROWS · C Cam · V Rear · E / / Turbo';
  } else if (b) {
    hint.textContent = `${formatKeyCode(b.throttle)}${formatKeyCode(b.left)}${formatKeyCode(b.brake)}${formatKeyCode(b.right)} · C Cam · V Rear · ${formatKeyCode(b.turbo)} Turbo`;
  }
}

function syncSinglePresetUI() {
  document.querySelectorAll('[data-sp-preset]').forEach((b) => {
    b.classList.toggle('active', b.dataset.spPreset === input.singlePreset);
  });
}

function renderRebindGrid() {
  const grid = document.getElementById('rebind-grid');
  if (!grid) return;
  syncSinglePresetUI();
  const actions = [
    ['throttle', 'Throttle'],
    ['brake', 'Brake / Reverse'],
    ['left', 'Steer Left'],
    ['right', 'Steer Right'],
    ['handbrake', 'Handbrake'],
    ['turbo', 'Turbo Boost'],
  ];
  grid.innerHTML = '';
  const colCount = humanPlayers === 1 ? 1 : 2;
  grid.style.gridTemplateColumns = colCount === 1 ? '1fr' : '';
  for (let p = 0; p < colCount; p++) {
    const col = document.createElement('div');
    col.className = 'rebind-col';
    col.innerHTML = `<h3>${humanPlayers === 1 ? `${playerNames[0]} (${input.singlePreset.toUpperCase()})` : playerNames[p]}</h3>`;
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
  // Only the Host / Desktop can change lap count (phone controllers cannot override laps)
  if (typeof isTouchDevice !== 'undefined' && isTouchDevice && !(ps5Host && ps5Host.active)) return;
  totalLaps = n;
  document.querySelectorAll('[data-laps]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.laps) === n);
  });
  updateSetupSummary();
}

// --- Game Flow Transitions ---
function compareRacers(a, b) {
  const aFin = a.finished && !a.dnf;
  const bFin = b.finished && !b.dnf;
  if (aFin && bFin) return a.finishTime - b.finishTime;
  if (aFin) return -1;
  if (bFin) return 1;
  return b.totalProgress - a.totalProgress;
}

function clearPs5FinishRetries() {
  for (const t of ps5FinishRetryTimers) clearTimeout(t);
  ps5FinishRetryTimers = [];
}

function resetRaceState() {
  clearPs5FinishRetries();
  carPhysics.forEach((p) => p.reset());
  rebuildCars();
  track.clearSkidMarks();
  worldExtras.resetHazards();
  smoke.clear();
  crashFX.clear();
  camRigs.forEach((r, i) => {
    if (carPhysics[i]) r.snapToCar(carPhysics[i]);
  });
  postFX.resetHistory();
  raceTime = 0;
  countdownTimer = 3.6;
  lastCountdownStep = -1;
  finishGraceTimer = 0;
  dnfCountdownActive = false;
  dnfTimeRemaining = 0;
  dnfLastBeepSec = -1;
  firstFinisherName = '';
  lastRaceResults = [];
  postRacePodiumCars = [];
  postRacePodiumMap = [-1, -1, -1, -1];
  postRaceRevTimers = [0, 0, 0, 0];
  postRaceStageOnly = false;
  slowMoTimer = 0;
  slowMoWinnerIdx = -1;
  sessionStyleCredits = 0;
  prevHumanPlace = carPhysics[0]?.place || 1;
  prevSector = 0;
  hit300ThisRace = false;
  slipstreamBonusCooldown = 0;
  track.setStartLights(0, false);
  hud.setCountdown('');
  hud.setDnfCountdown(null);
}

function applyPlayerCount(count) {
  const prevPlayers = humanPlayers;
  humanPlayers = Math.max(1, Math.min(4, Math.floor(Number(count) || 1)));
  gameMode = humanPlayers === 1 ? 'single' : 'multi';
  if (ps5Host) {
    ps5Host.setMaxSlots(humanPlayers);
    for (let i = humanPlayers; i < 4; i++) ps5SlotReady[i] = false;
  }
  const isSingle = humanPlayers === 1;
  input.setSingleMode(isSingle);

  // Dynamically adapt Game Mode: solo-only modes automatically switch to Circuit Race in 2P/3P/4P!
  if (!isSingle && GAME_MODES[activeRaceMode] && !GAME_MODES[activeRaceMode].multiAllowed) {
    activeRaceMode = 'race';
    if (prevPlayers === 1) {
      hud.showToast(`${humanPlayers}P MODE`, 'Switched to Circuit Race');
    }
  }
  document.querySelectorAll('#start-gamemode-btns button').forEach((b) => {
    const gm = GAME_MODES[b.dataset.gamemode];
    const locked = !isSingle && gm && !gm.multiAllowed;
    b.classList.toggle('solo-locked', !!locked);
    b.classList.toggle('active', b.dataset.gamemode === activeRaceMode);
    b.title = locked ? `${gm.label} is 1P only` : (gm?.desc || '');
  });
  const descEl = document.getElementById('mode-desc-label');
  if (descEl && GAME_MODES[activeRaceMode]) descEl.textContent = GAME_MODES[activeRaceMode].label;

  // Update ALL player-dependent setting groups cleanly
  document.querySelectorAll('[data-players]').forEach((b) => b.classList.toggle('active', Number(b.dataset.players) === humanPlayers));
  document.querySelectorAll('[data-ps5-players]').forEach((b) => b.classList.toggle('active', Number(b.dataset.ps5Players) === humanPlayers));
  document.querySelectorAll('.ai-only').forEach((el) => el.classList.toggle('hidden', !isSingle || activeRaceMode !== 'race'));
  document.querySelectorAll('.multi-only').forEach((el) => el.classList.toggle('hidden', isSingle));
  document.querySelectorAll('.split-2p-only').forEach((el) => el.classList.toggle('hidden', humanPlayers !== 2));
  document.querySelectorAll('.quad-only').forEach((el) => el.classList.toggle('hidden', humanPlayers < 3));
  document.querySelector('.p3-tab')?.classList.toggle('hidden', humanPlayers < 3);
  document.querySelector('.p4-tab')?.classList.toggle('hidden', humanPlayers < 4);

  const layoutPill = document.getElementById('layout-mode-pill');
  if (layoutPill) layoutPill.textContent = humanPlayers === 3 ? '2 TOP + 1 WIDE' : '2×2 QUAD';
  const noteEl = document.getElementById('setup-player-note');
  if (noteEl) {
    noteEl.textContent = isSingle
      ? (activeRaceMode === 'race' ? `SOLO VS ${npcCount} AI` : `${(GAME_MODES[activeRaceMode]?.short || 'SOLO')} CHALLENGE`)
      : (humanPlayers === 2 ? '2P SPLIT / PS5' : `${humanPlayers}P QUAD / PS5`);
  }

  if (activeSetupPlayer >= humanPlayers) activeSetupPlayer = 0;
  if (isSingle) {
    activeSetupPlayer = 0;
    showroomFocus = 'p1';
  } else if (humanPlayers === 2) {
    showroomFocus = 'both';
  } else {
    showroomFocus = `p${activeSetupPlayer + 1}`;
  }
  updateSetupSummary();
  updateKeyHints();
  if (ps5Host) updatePS5HostSlotsUI(ps5Host.slots);
  updateStartButtonsUI();
  if (gameState === 'showoff') {
    syncShowoffStage(true);
  } else {
    syncShowroom(isSingle ? 'p1' : (humanPlayers === 2 ? 'both' : 'p1'));
  }
}

function applyGameMode(mode) {
  applyPlayerCount(mode === 'single' ? 1 : 2);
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
  if (steerZone) steerZone.classList.toggle('hidden', steerMode !== 'buttons');
  if (steerSlider) steerSlider.classList.toggle('hidden', steerMode !== 'slider');
  input.setTiltEnabled(touchOn && steerMode === 'tilt' && (gameState === 'racing' || gameState === 'countdown'));

  const isManualTouch = touchOn && progression.settings.transmission === 'manual';
  document.getElementById('btn-shift-down')?.classList.toggle('hidden', !isManualTouch);
  document.getElementById('btn-shift-up')?.classList.toggle('hidden', !isManualTouch);

  const rb = document.getElementById('rotate-banner');
  if (rb) {
    const isPortrait = window.innerHeight > window.innerWidth;
    const showRotate = isTouchDevice && isPortrait && !rotateBannerDismissed && (gameState === 'racing' || gameState === 'countdown');
    rb.classList.toggle('hidden', !showRotate);
  }
}

function requestStartFromLobby() {
  const effectiveHumans = activeRaceMode !== 'race' ? 1 : humanPlayers;
  if (gameState === 'menu') {
    for (let s = 0; s < effectiveHumans; s++) {
      if (!progression.isUnlocked(CAR_SPECS[selectedCarIdx[s]].id)) {
        hud.showToast(`P${s + 1} CAR LOCKED`, `Unlock or pick another car for P${s + 1}`);
        return;
      }
    }
    enterShowoffStage();
    const gate = getPS5ReadyGate();
    if (gate.active && !gate.allReady) {
      hud.showToast('SHOW-OFF STAGE', 'Tap READY on all controllers, then START RACE');
    } else {
      hud.showToast('SHOW-OFF STAGE', 'Flex your cars — press START RACE to launch!');
    }
    return;
  }
  if (gameState === 'showoff') {
    startRace();
  }
}

function startRace() {
  clearWinnerCountdown();
  // Enter true fullscreen on mobile touch devices for edge-to-edge gameplay
  if (isTouchDevice && !document.fullscreenElement && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  const effectiveHumans = activeRaceMode !== 'race' ? 1 : humanPlayers;
  // Enforce All-Ready gate when hosting PS5 wireless controllers
  if (ps5Host && ps5Host.active && (gameState === 'menu' || gameState === 'showoff')) {
    const gate = getPS5ReadyGate();
    if (!gate.allReady) {
      const msg = gate.connectedCount < gate.requiredCount
        ? `Waiting for players (${gate.connectedCount}/${gate.requiredCount})`
        : `Waiting for Ready (${gate.readyCount}/${gate.requiredCount})`;
      audio.playBeep(240, 0.14, 0.16);
      hud.showToast('NOT EVERYONE READY', msg);
      updateStartButtonsUI();
      return;
    }
  }
  for (let s = 0; s < effectiveHumans; s++) {
    if (!progression.isUnlocked(CAR_SPECS[selectedCarIdx[s]].id)) {
      hud.showToast(`P${s + 1} CAR LOCKED`, `Unlock or pick another car for P${s + 1}`);
      return;
    }
  }
  document.getElementById('ps5-showoff-hud')?.classList.add('hidden');
  ps5Modal?.classList.add('hidden');
  for (let i = 0; i < 4; i++) ps5SlotReady[i] = false;
  audio.unlock();
  audio.playStartup();
  closeMobileDrawers();
  audio.releaseAllLobbyRevs();
  showroom.setActive(false);
  bpHeadlightsOn = true;
  syncBpHeadlightBtn();
  modeController.reset(activeRaceMode);
  rebuildCars();
  resetRaceState();
  applyTrackAndWeather(currentTrackPreset.id, selectedWeatherMode);
  traffic.setActive(activeRaceMode === 'traffic' || activeRaceMode === 'freedrive');
  track.setCheckpointStation(modeController.checkpointIdx, activeRaceMode === 'checkpoint');

  // Apply saved camera mode & sensitivity
  camRigs.forEach((rig) => {
    rig.setMode(progression.settings.cameraMode || 'chase');
    rig.setSensitivity(progression.settings.cameraSensitivity || 1.0);
  });
  const camLbl = document.getElementById('hud-cam-label');
  if (camLbl) camLbl.textContent = camRigs[0].getModeLabel();

  gameState = activeRaceMode === 'freedrive' ? 'racing' : 'countdown';
  if (gameState === 'racing') countdownTimer = 0;
  startScreen.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  winnerScreen.classList.add('hidden');
  stopWinnerFX();
  hudLayer.classList.remove('hidden', 'single', 'vertical', 'horizontal', 'quad', 'quad-3', 'quad-4');
  document.body.classList.toggle('quad-active', effectiveHumans >= 3);

  splitDivider.classList.remove('top-half', 'vertical', 'horizontal');
  if (effectiveHumans === 1) {
    hudLayer.classList.add('single');
    splitDivider.classList.add('hidden');
    splitDividerH?.classList.add('hidden');
  } else if (effectiveHumans === 2) {
    hudLayer.classList.add(splitLayout);
    splitDivider.classList.add(splitLayout);
    splitDivider.classList.remove('hidden');
    splitDividerH?.classList.add('hidden');
  } else if (effectiveHumans === 3) {
    hudLayer.classList.add('quad', 'quad-3');
    splitDivider.classList.add('vertical', 'top-half');
    splitDivider.classList.remove('hidden');
    splitDividerH?.classList.remove('hidden');
  } else {
    hudLayer.classList.add('quad', 'quad-4');
    splitDivider.classList.add('vertical');
    splitDivider.classList.remove('hidden');
    splitDividerH?.classList.remove('hidden');
  }

  input.locked = false;
  updateTouchVisibility();
  updateDynamicReflections(0);
  broadcastPS5State();
}

function togglePause() {
  if (gameState === 'racing' || gameState === 'countdown') {
    gameState = 'paused';
    input.clearTouch();
    pauseScreen.classList.remove('hidden');
    updateTouchVisibility();
    audio.update(carPhysics, false);
    broadcastPS5State();
  } else if (gameState === 'paused') {
    gameState = countdownTimer > 0 ? 'countdown' : 'racing';
    pauseScreen.classList.add('hidden');
    updateTouchVisibility();
    broadcastPS5State();
  }
}

let winnerCountdownInterval = null;
function clearWinnerCountdown() {
  if (winnerCountdownInterval) {
    clearInterval(winnerCountdownInterval);
    winnerCountdownInterval = null;
  }
}

function goToMenu() {
  clearWinnerCountdown();
  clearPs5FinishRetries();
  stopWinnerFX();
  gameState = 'menu';
  for (let i = 0; i < 4; i++) {
    ps5SlotReady[i] = false;
    ps5SlotRevTimer[i] = 0;
  }
  dnfCountdownActive = false;
  dnfTimeRemaining = 0;
  dnfLastBeepSec = -1;
  firstFinisherName = '';
  lastRaceResults = [];
  postRacePodiumCars = [];
  postRacePodiumMap = [-1, -1, -1, -1];
  postRaceRevTimers = [0, 0, 0, 0];
  postRaceStageOnly = false;
  input.clearTouch();
  resetRaceState();
  startScreen.classList.remove('hidden');
  pauseScreen.classList.add('hidden');
  winnerScreen.classList.add('hidden');
  winnerScreen.classList.remove('stage-only');
  hudLayer.classList.add('hidden');
  splitDivider.classList.add('hidden');
  splitDividerH?.classList.add('hidden');
  document.body.classList.remove('quad-active');
  hud.setCountdown('');
  hud.setDnfCountdown(null);
  hud.setModeBanner('');
  traffic.setActive(false);
  syncBpHeadlightBtn(true);
  if (audio.setForestAmbience) audio.setForestAmbience(false);
  if (typeof weatherOverlay !== 'undefined') weatherOverlay.setActive(false);
  track.setCheckpointStation(0, false);
  audio.update(carPhysics, false);
  showroom.setActive(true);
  updateTouchVisibility();
  syncShowroom();
  broadcastPS5State();
}

function finalizeSession(summary) {
  const { isNight } = getEffectiveAtmosphere();
  const newlyUnlocked = progression.recordSession({
    ...summary,
    trackId: currentTrackPreset.id,
    isNight,
  });
  updateCreditsUI();
  if (newlyUnlocked.length > 0) {
    audio.playAchievementChime();
    hud.showToast(newlyUnlocked[0].title, `+${newlyUnlocked[0].reward} CR`);
  } else if (summary.creditsEarned > 0) {
    hud.showToast('SESSION COMPLETE', `+${summary.creditsEarned} CR EARNED`);
  }
  return newlyUnlocked;
}

// Lightweight celebratory confetti & champion ember particle loop (runs ONLY while winner screen is visible)
let winnerFxRaf = 0;
function stopWinnerFX() {
  if (winnerFxRaf) {
    cancelAnimationFrame(winnerFxRaf);
    winnerFxRaf = 0;
  }
  const cv = document.getElementById('winner-fx-canvas');
  if (cv) {
    const ctx = cv.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, cv.width, cv.height);
  }
}

function startWinnerFX(accentHex = '#e8b85a') {
  stopWinnerFX();
  const cv = document.getElementById('winner-fx-canvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = window.innerWidth;
  let h = window.innerHeight;
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const palette = ['#ffd978', '#f5c242', '#ffffff', accentHex, '#60a5fa'];
  const count = w < 640 ? 48 : 88;
  const parts = Array.from({ length: count }, (_, i) => ({
    x: Math.random() * w,
    y: -20 - Math.random() * h * 0.85,
    vx: (Math.random() - 0.5) * 42,
    vy: 56 + Math.random() * 92,
    sz: 4 + Math.random() * 6,
    rot: Math.random() * Math.PI * 2,
    vr: (Math.random() - 0.5) * 5.2,
    tilt: Math.random() * Math.PI * 2,
    col: palette[i % palette.length],
    ribbon: i % 3 !== 0,
  }));

  let lastT = performance.now();
  function tick(now) {
    if (gameState !== 'finished') { stopWinnerFX(); return; }
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    if (w !== window.innerWidth || h !== window.innerHeight) {
      w = window.innerWidth; h = window.innerHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.x += (p.vx + Math.sin(now * 0.0016 + i) * 18) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.tilt += dt * 3.4;
      if (p.y > h + 24) {
        p.y = -18;
        p.x = Math.random() * w;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.col;
      ctx.globalAlpha = 0.72 + Math.sin(p.tilt) * 0.2;
      if (p.ribbon) {
        ctx.fillRect(-p.sz * 0.9, -p.sz * 0.28, p.sz * 1.8, p.sz * 0.56);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.sz * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    winnerFxRaf = requestAnimationFrame(tick);
  }
  winnerFxRaf = requestAnimationFrame(tick);
}

function syncWinnerAngleButtons(angleKey) {
  document.querySelectorAll('[data-win-angle]').forEach((b) => {
    b.classList.toggle('active', b.dataset.winAngle === angleKey);
  });
}

function setPostRaceStageOnly(stageOnly) {
  postRaceStageOnly = !!stageOnly;
  winnerScreen?.classList.toggle('stage-only', postRaceStageOnly);
  const toggleBtn = document.getElementById('btn-winner-toggle-stage');
  if (toggleBtn) {
    toggleBtn.textContent = postRaceStageOnly ? '🏆 LEADERBOARD' : '🔥 SHOW-OFF STAGE';
  }
  if (gameState === 'finished') {
    showroom.setPodiumLayout(postRaceStageOnly ? 'stage' : 'split');
  }
}

function revPostRacePodiumSlot(pIdx) {
  if (pIdx < 0 || pIdx >= postRacePodiumCars.length) return;
  audio.unlock();
  audio.playStartup();
  const _revCid = (CAR_SPECS[selectedCarIdx[pIdx] % CAR_SPECS.length] || {}).id || '';
  setTimeout(() => audio.playBackfire(pIdx, 0.92, _revCid), 200);
  postRaceRevTimers[pIdx] = 1.15;
  const car = postRacePodiumCars[pIdx];
  if (car && car.isHuman && car.index < 4) ps5SlotRevTimer[car.index] = 1.15;
  showroom.triggerRev(pIdx);
  renderPostRaceStageCards();
}

function renderPostRaceStageCards() {
  const box = document.getElementById('winner-stage-cards');
  if (!box) return;
  const ordinals = ['1ST', '2ND', '3RD', '4TH'];
  const ringColors = ['#ffd978', '#cbd5e1', '#e2a77b', '#64748b'];
  const count = Math.min(4, postRacePodiumCars.length);
  const html = [];
  for (let i = 0; i < count; i++) {
    const c = postRacePodiumCars[i];
    const isHuman = !!c.isHuman && c.index < 4;
    const isRev = postRaceRevTimers[i] > 0;
    const lightsOn = isHuman ? !!ps5SlotLights[c.index] : (i === 0);
    const hasNeon = isHuman ? !!getSlotCustomization(c.index).underglowHex : (i === 0);
    const rankLbl = c.dnf ? 'DNF' : (ordinals[i] || `${i + 1}TH`);
    const badgeCls = c.dnf ? 'dnf' : (i === 0 ? 'gold' : 'ok');
    const timeLbl = c.dnf ? 'DNF' : (c.finished ? formatTime(c.finishTime) : 'FINISH');
    const borderCol = c.dnf ? '#ef4444' : (ringColors[i] || '#64748b');
    html.push(
      `<button type="button" class="so-card win-stage-card p${Math.min(4, i + 1)}${isRev ? ' revving' : ''}${c.dnf ? ' dnf' : ''}" data-win-rev-slot="${i}" style="border-left-color:${borderCol}">` +
      `<div class="so-card-head"><span class="so-card-name">${rankLbl} · ${escapeHtml(c.spec.driverLabel)}${c.isHuman ? '' : ' · AI'}</span>` +
      `<span class="so-badge ${badgeCls}">${timeLbl}</span></div>` +
      `<div class="so-card-car">${escapeHtml(c.spec.brand || '')} ${escapeHtml(c.spec.modelTitle || c.spec.shortName || '')}</div>` +
      `<div class="so-card-badges">` +
      `<span class="so-badge${lightsOn ? ' on' : ''}">${lightsOn ? '💡 LIGHTS' : 'LIGHTS OFF'}</span>` +
      `<span class="so-badge${isRev ? ' fire' : ''}">${isRev ? '🔥 FLAME REV' : 'TAP TO REV'}</span>` +
      `${hasNeon ? '<span class="so-badge on">⚡ NEON</span>' : ''}` +
      `</div></button>`
    );
  }
  box.innerHTML = html.join('');
  box.querySelectorAll('[data-win-rev-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      revPostRacePodiumSlot(Number(btn.dataset.winRevSlot));
    });
  });
}

function syncPostRaceStage(forceFocus = false) {
  const count = Math.max(1, Math.min(4, postRacePodiumCars.length));
  const ordinals = ['1ST', '2ND', '3RD', '4TH'];
  const defaultRingCols = ['#ffd978', '#cbd5e1', '#e2a77b', '#64748b'];
  const specs = [];
  const paints = [];
  const customs = [];
  const slotLights = [];
  const slotBadges = [];
  const slotRingColors = [];

  for (let i = 0; i < count; i++) {
    const c = postRacePodiumCars[i];
    const isHuman = !!c.isHuman && c.index < 4;
    if (isHuman) {
      specs.push(CAR_SPECS[selectedCarIdx[c.index] % CAR_SPECS.length]);
      paints.push(getSelectedPaint(c.index));
      customs.push(getSlotCustomization(c.index));
      slotLights.push(!!ps5SlotLights[c.index]);
    } else {
      specs.push(c.spec);
      paints.push({
        name: 'Factory',
        paintColor: c.spec.paintColor ?? 0xe8b85a,
        flakeColor: c.spec.flakeColor ?? 0xffffff,
      });
      customs.push(null);
      slotLights.push(i === 0);
    }
    const rankLbl = c.dnf ? 'DNF' : (ordinals[i] || `${i + 1}TH`);
    const tag = postRaceRevTimers[i] > 0 ? '🔥 REV' : (i === 0 ? `🏆 ${rankLbl}` : rankLbl);
    slotBadges.push({
      name: c.spec.driverLabel || `P${i + 1}`,
      tag,
      accent: c.dnf ? '#ef4444' : defaultRingCols[i],
    });
    slotRingColors.push(c.dnf ? '#ef4444' : defaultRingCols[i]);
  }

  showroom.setPodiumLayout(postRaceStageOnly ? 'stage' : 'split');
  showroom.syncCars({
    mode: 'podium',
    count,
    specs,
    paints,
    customs,
    slotLights,
    slotBadges,
    slotRingColors,
    focus: forceFocus ? 'both' : null,
  });
  renderPostRaceStageCards();
}

function showWinnerScreen(winIdx) {
  winnerIndex = winIdx;
  gameState = 'finished';
  dnfCountdownActive = false;
  clearWinnerCountdown();
  clearPs5FinishRetries();
  input.clearTouch();
  updateTouchVisibility();
  hud.setCountdown('');
  hud.setDnfCountdown(null);
  hud.setModeBanner('');
  hudLayer.classList.add('hidden');
  splitDivider.classList.add('hidden');
  splitDividerH?.classList.add('hidden');
  document.body.classList.remove('quad-active');
  audio.update(carPhysics, false);

  const sorted = [...carPhysics].sort(compareRacers);

  const wCar = sorted[0];
  const wSpec = wCar.spec;
  const winAccent = wSpec.hudAccent || '#e8b85a';
  if (winnerScreen) winnerScreen.style.setProperty('--win-accent', winAccent);

  const p0Summary = modeController.buildSummary(carPhysics[0], sorted[0] === carPhysics[0]);
  p0Summary.creditsEarned = (p0Summary.creditsEarned || 0) + sessionStyleCredits;
  let newlyUnlocked = [];
  try {
    newlyUnlocked = finalizeSession(p0Summary) || [];
  } catch (err) {
    console.warn('[Winner] finalizeSession failed:', err);
  }

  // Header metadata
  const trPill = document.getElementById('winner-track-pill');
  if (trPill) trPill.textContent = (currentTrackPreset.label || 'CIRCUIT').toUpperCase();
  const mdPill = document.getElementById('winner-mode-pill');
  const modeLabel = (GAME_MODES[activeRaceMode]?.label || activeRaceMode || 'LAP RACE').toUpperCase();
  if (mdPill) mdPill.textContent = activeRaceMode === 'race' ? `${modeLabel} · ${totalLaps} LAPS` : modeLabel;

  const wTitle = document.getElementById('winner-title');
  if (wTitle) {
    wTitle.textContent = activeRaceMode === 'race'
      ? `${wSpec.driverLabel} WINS!`
      : (modeController.finishReason || `${wSpec.driverLabel}`);
    wTitle.style.color = winAccent;
  }
  const wCarEl = document.getElementById('winner-car');
  if (wCarEl) {
    wCarEl.textContent = `${wSpec.brand || ''} ${wSpec.modelTitle || wSpec.name} · ${wCar.finished && !wCar.dnf ? formatTime(wCar.finishTime) : 'FINISH'}`.trim();
  }

  // Fastest lap calculation across the field
  let fastestLap = Infinity;
  let fastestCarIdx = -1;
  sorted.forEach((c, idx) => {
    if (Number.isFinite(c.bestLapTime) && c.bestLapTime < fastestLap) {
      fastestLap = c.bestLapTime;
      fastestCarIdx = idx;
    }
  });
  const flBadge = document.getElementById('winner-fastest-badge');
  if (flBadge) {
    if (fastestCarIdx >= 0) {
      flBadge.classList.remove('hidden');
      flBadge.textContent = `FASTEST ${formatTime(fastestLap)}`;
    } else {
      flBadge.classList.add('hidden');
    }
  }

  // Build shared raceResults payload + human slot -> podium index map
  const ordinals = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH'];
  const leadTime = (wCar.finished && !wCar.dnf) ? wCar.finishTime : null;
  postRacePodiumMap = [-1, -1, -1, -1];
  postRacePodiumCars = sorted.slice(0, 4);
  postRaceRevTimers = [0, 0, 0, 0];
  lastRaceResults = sorted.map((c, idx) => {
    if (c.isHuman && c.index < 4 && idx < 4) {
      postRacePodiumMap[c.index] = idx;
    }
    const finOk = !!(c.finished && !c.dnf);
    const lapProg = `LAP ${Math.min(c.lap || 1, totalLaps)}/${totalLaps}`;
    let gapStr = '';
    if (c.dnf) gapStr = lapProg;
    else if (idx === 0) gapStr = 'WINNER';
    else if (finOk && leadTime !== null) gapStr = `+${(c.finishTime - leadTime).toFixed(2)}s`;
    else gapStr = lapProg;
    return {
      slot: c.index,
      isHuman: !!c.isHuman,
      place: idx + 1,
      rankLabel: c.dnf ? 'DNF' : (ordinals[idx] || `${idx + 1}TH`),
      name: c.spec.driverLabel || `P${c.index + 1}`,
      car: c.spec.shortName || c.spec.modelTitle || c.spec.name,
      carId: c.spec.id,
      timeStr: c.dnf ? 'DNF' : (finOk ? formatTime(c.finishTime) : 'RACING'),
      gapStr,
      bestLapStr: Number.isFinite(c.bestLapTime) ? formatTime(c.bestLapTime) : '--:--.--',
      finished: finOk,
      dnf: !!c.dnf,
      fastestLap: idx === fastestCarIdx,
      accent: c.spec.hudAccent || '#94a3b8',
      lapProgress: lapProg,
    };
  });

  // Telemetry tiles for Player 1
  const telEl = document.getElementById('winner-telemetry');
  if (telEl && carPhysics[0]) {
    const p0 = carPhysics[0];
    const isMph = progression.settings.units === 'mph';
    const spdVal = Math.round((p0.topSpeedKmh || 0) * (isMph ? 0.621371 : 1));
    const spdUnit = isMph ? 'MPH' : 'KM/H';
    const distKm = ((p0.distanceMeters || 0) / 1000).toFixed(2);
    const condPct = Math.round(Math.max(0, 1 - (p0.damage || 0)) * 100);
    const condCls = condPct >= 80 ? 'good' : (condPct >= 45 ? 'warn' : 'bad');
    const bestStr = Number.isFinite(p0.bestLapTime) ? formatTime(p0.bestLapTime) : '--:--.--';
    telEl.innerHTML = `
      <div class="w-stat-tile"><span>TOP SPEED</span><strong>${spdVal} ${spdUnit}</strong></div>
      <div class="w-stat-tile"><span>BEST LAP</span><strong>${bestStr}</strong></div>
      <div class="w-stat-tile"><span>DISTANCE</span><strong>${distKm} KM</strong></div>
      <div class="w-stat-tile"><span>CAR HEALTH</span><strong class="${condCls}">${condPct}%</strong></div>
    `;
  }

  // Official Leaderboard Table with gaps, DNF badge & fastest lap tag
  const table = document.getElementById('results-table');
  if (table) {
    table.innerHTML = `<div class="res-row header"><span>POS</span><span>DRIVER</span><span style="text-align:right">TIME / GAP</span><span style="text-align:right">BEST LAP</span></div>`;
    lastRaceResults.forEach((r, idx) => {
      const row = document.createElement('div');
      row.className = `res-row${idx === 0 ? ' first' : ''}${r.dnf ? ' dnf' : ''}`;
      row.style.setProperty('--row-accent', r.dnf ? '#ef4444' : r.accent);
      row.style.animationDelay = `${0.05 + idx * 0.055}s`;
      let timeHtml = r.dnf
        ? `<span class="r-dnf-pill">DNF</span><span class="r-gap">${escapeHtml(r.lapProgress)}</span>`
        : r.timeStr;
      if (!r.dnf && idx > 0 && r.finished && leadTime !== null) {
        timeHtml = `${r.timeStr}<span class="r-gap">${r.gapStr}</span>`;
      }
      row.innerHTML =
        `<span class="r-pos">${r.rankLabel}</span>` +
        `<span class="r-name-wrap"><span class="r-name">${escapeHtml(r.name)}${r.isHuman ? '' : ' · AI'}</span><span class="r-sub">${escapeHtml(r.car)}</span></span>` +
        `<span class="r-time">${timeHtml}</span>` +
        `<span class="r-best${r.fastestLap ? ' fastest' : ''}">${r.bestLapStr}${r.fastestLap ? '<span class="r-fl-tag">FL</span>' : ''}</span>`;
      table.appendChild(row);
    });
  }

  // Unlocked Achievement Banner
  const achBox = document.getElementById('winner-ach-box');
  if (achBox) {
    if (newlyUnlocked.length > 0) {
      achBox.classList.remove('hidden');
      achBox.innerHTML = `<span class="winner-ach-badge">ACHIEVEMENT</span><span>${escapeHtml(newlyUnlocked[0].title)} (+${newlyUnlocked[0].reward} CR)</span>`;
    } else {
      achBox.classList.add('hidden');
    }
  }

  // Animated Credits Reward Counter + Breakdown
  const totalEarned = Math.max(0, p0Summary.creditsEarned || 0);
  const totalCrEl = document.getElementById('winner-total-cr');
  if (totalCrEl) {
    const t0 = performance.now();
    const dur = 680;
    const stepCr = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      totalCrEl.textContent = `+${Math.round(totalEarned * eased).toLocaleString()} CR`;
      if (k < 1 && gameState === 'finished') requestAnimationFrame(stepCr);
    };
    requestAnimationFrame(stepCr);
  }
  const rewBox = document.getElementById('winner-reward-box');
  if (rewBox) {
    const baseCr = Math.max(0, totalEarned - sessionStyleCredits);
    const chips = [`<span class="reward-chip">FINISH +${baseCr} CR</span>`];
    if (sessionStyleCredits > 0) chips.push(`<span class="reward-chip">STYLE +${sessionStyleCredits} CR</span>`);
    const bank = progression.credits || 0;
    chips.push(`<span class="reward-chip">BANK ${Number(bank).toLocaleString()} CR</span>`);
    rewBox.innerHTML = chips.join('');
  }

  // Activate Live 3D Post-Race Podium Show-Off Stage (no forced 12s auto-kick!)
  postRaceStageOnly = false;
  winnerScreen?.classList.remove('stage-only');
  setPostRaceStageOnly(false);
  showroom.setActive(true);
  if (showroom.mood === 'studio') showroom.setMood('night');
  // Turn lights ON for the Champion by default
  if (wCar.isHuman && wCar.index < 4) ps5SlotLights[wCar.index] = true;
  syncPostRaceStage(true);
  const angle = showroom.setShowoffAngle('front');
  syncWinnerAngleButtons(angle);
  // Celebratory exhaust flame rev for the Champion!
  revPostRacePodiumSlot(0);

  winnerScreen.classList.remove('hidden');
  startWinnerFX(winAccent);

  if (ps5Host && ps5Host.active) {
    for (let i = 0; i < 4; i++) {
      if (ps5Host.slots[i]) ps5Host.sendHaptic(i, 'finish');
    }
    broadcastPS5State();
    // Guarantee phone controllers switch even if a relay packet drops right at finish
    ps5FinishRetryTimers.push(setTimeout(() => {
      if (gameState === 'finished') broadcastPS5State();
    }, 350));
    ps5FinishRetryTimers.push(setTimeout(() => {
      if (gameState === 'finished') broadcastPS5State();
    }, 1000));
  }
}

// --- Per-Slot Helpers (shared between Keyboard/Touch & PS5 Controllers) ---
function cycleCameraForSlot(slot = 0) {
  const idx = (slot >= 0 && slot < camRigs.length) ? slot : 0;
  const mode = camRigs[idx].cycleMode();
  if (idx === 0) {
    progression.updateSettings({ cameraMode: mode });
    const lbl = document.getElementById('hud-cam-label');
    if (lbl) lbl.textContent = camRigs[0].getModeLabel();
  }
  audio.playUiClick();
}

function shiftUpForSlot(slot = 0) {
  const car = carPhysics[slot];
  if (car && car.transmission === 'manual') {
    car.shiftUp();
    audio.playUiClick();
  }
}

function shiftDownForSlot(slot = 0) {
  const car = carPhysics[slot];
  if (car && car.transmission === 'manual') {
    car.shiftDown();
    audio.playUiClick();
  }
}

// --- Bind UI Controls ---
input.onPause = togglePause;
input.onRestart = () => {
  if (gameState === 'racing' || gameState === 'paused' || gameState === 'countdown' || gameState === 'finished') {
    startRace();
  }
};
input.onAnyStart = () => {
  if (gameState === 'menu' || gameState === 'showoff') requestStartFromLobby();
};
input.onCameraCycle = (gpIdx) => cycleCameraForSlot(Number.isInteger(gpIdx) ? gpIdx : 0);
input.onShiftUp = (gpIdx) => shiftUpForSlot(Number.isInteger(gpIdx) ? gpIdx : 0);
input.onShiftDown = (gpIdx) => shiftDownForSlot(Number.isInteger(gpIdx) ? gpIdx : 0);
input.onResetTrack = () => {
  if (gameState === 'racing' && carPhysics[0]) {
    carPhysics[0].resetToTrack();
    camRigs[0].snapToCar(carPhysics[0]);
    hud.pushStyleEvent('RESET TO TRACK');
    audio.playUiClick();
  }
};

document.getElementById('btn-hud-back')?.addEventListener('click', () => {
  if (gameState === 'finished') {
    goToMenu();
  } else {
    togglePause();
  }
});
document.getElementById('btn-hud-cam')?.addEventListener('click', () => input.onCameraCycle());
document.getElementById('btn-hud-reset')?.addEventListener('click', () => input.onResetTrack());
document.getElementById('btn-shift-up')?.addEventListener('pointerdown', (e) => { e.preventDefault(); input.onShiftUp(); });
document.getElementById('btn-shift-down')?.addEventListener('pointerdown', (e) => { e.preventDefault(); input.onShiftDown(); });

// Garage Specs / Tuning / Style tabs & customization pickers
document.querySelectorAll('#garage-tabs button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.gtab;
    document.querySelectorAll('#garage-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.gtab === tab));
    document.getElementById('garage-pane-specs')?.classList.toggle('hidden', tab !== 'specs');
    document.getElementById('garage-pane-tuning')?.classList.toggle('hidden', tab !== 'tuning');
    document.getElementById('garage-pane-style')?.classList.toggle('hidden', tab !== 'style');
    audio.playUiClick();
  });
});

// Holdable Lobby REV System:
//   - Player 1: hold W key OR hold "REV P1 [W]" button
//   - Player 2: hold ArrowUp key OR hold "REV P2 [↑]" button
//   - Each player independently revs their currently selected car's own engine sound profile.
function setLobbyRevState(slot, held) {
  const s = Math.max(0, Math.min(3, slot | 0));
  const spec = CAR_SPECS[selectedCarIdx[s] % CAR_SPECS.length];
  const carId = spec ? spec.id : '';
  audio.setLobbyRev(s, held, carId);
  if (held) showroom.triggerRev(s);
  const btnId = s === 0 ? 'btn-rev-p1' : (s === 1 ? 'btn-rev-p2' : null);
  if (btnId) document.getElementById(btnId)?.classList.toggle('revving', held);
}

function bindHoldRevButton(btnId, getSlot) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  let holding = false;
  const start = (e) => {
    e.preventDefault();
    holding = true;
    btn.classList.add('revving');
    setLobbyRevState(getSlot(), true);
  };
  const stop = () => {
    if (!holding) return;
    holding = false;
    btn.classList.remove('revving');
    setLobbyRevState(getSlot(), false);
  };
  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointerleave', stop);
  btn.addEventListener('pointercancel', stop);
}

bindHoldRevButton('btn-rev-p1', () => 0);
bindHoldRevButton('btn-rev-p2', () => 1);
bindHoldRevButton('btn-win-rev-p1', () => 0);
bindHoldRevButton('btn-win-rev-p2', () => 1);
bindHoldRevButton('btn-rev-engine', () => (gameMode === 'single' ? 0 : activeSetupPlayer));

window.addEventListener('keydown', (e) => {
  if (gameState !== 'menu') return;
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.code === 'KeyW') {
    e.preventDefault();
    if (!e.repeat) setLobbyRevState(0, true);
  } else if (e.code === 'ArrowUp' && gameMode !== 'single') {
    e.preventDefault();
    if (!e.repeat) setLobbyRevState(1, true);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW') {
    setLobbyRevState(0, false);
  } else if (e.code === 'ArrowUp') {
    setLobbyRevState(1, false);
  }
});

window.addEventListener('blur', () => {
  audio.releaseAllLobbyRevs();
  document.getElementById('btn-rev-p1')?.classList.remove('revving');
  document.getElementById('btn-rev-p2')?.classList.remove('revving');
  document.getElementById('btn-rev-engine')?.classList.remove('revving');
});

// Showroom Camera Angle Strip + Auto-Spin toggle
document.querySelectorAll('#sr-cam-strip button[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.cam;
    const lbl = showroom.setCameraPreset(key);
    const lblEl = document.getElementById('cam-preset-label');
    if (lblEl) lblEl.textContent = lbl;
    document.querySelectorAll('#sr-cam-strip button[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === key));
    document.getElementById('btn-cam-spin')?.classList.toggle('active', showroom.autoSpin);
    audio.playUiClick();
  });
});
document.getElementById('btn-cam-spin')?.addEventListener('click', (e) => {
  const spinning = showroom.toggleAutoSpin();
  e.currentTarget.classList.toggle('active', spinning);
  audio.playUiClick();
});

// Side-by-Side Car Compare Modal
const compareScreen = document.getElementById('compare-screen');
const cmpSelA = document.getElementById('compare-select-a');
const cmpSelB = document.getElementById('compare-select-b');
function renderCompareModal() {
  if (!cmpSelA || !cmpSelB) return;
  if (cmpSelA.options.length !== CAR_SPECS.length) {
    const opts = CAR_SPECS.map((c, idx) => `<option value="${idx}">${c.brand} ${c.modelTitle}</option>`).join('');
    cmpSelA.innerHTML = opts;
    cmpSelB.innerHTML = opts;
  }
  const a = CAR_SPECS[Number(cmpSelA.value) || 0];
  const b = CAR_SPECS[Number(cmpSelB.value) || 1];
  const hpNum = (s) => parseInt(String(s || '0').replace(/[^\d]/g, ''), 10) || 0;
  const wtNum = (s) => parseInt(String(s || '0').replace(/[^\d]/g, ''), 10) || 0;
  const accNum = (s) => parseFloat(String(s || '9')) || 9;
  const rows = [
    ['HORSEPOWER', a.horsepower, b.horsepower, hpNum(a.horsepower), hpNum(b.horsepower), true],
    ['TOP SPEED', `${a.topSpeedKmh} km/h`, `${b.topSpeedKmh} km/h`, a.topSpeedKmh, b.topSpeedKmh, true],
    ['0–100 KM/H', a.zeroToHundred, b.zeroToHundred, accNum(a.zeroToHundred), accNum(b.zeroToHundred), false],
    ['WEIGHT', a.weightKg, b.weightKg, wtNum(a.weightKg), wtNum(b.weightKg), false],
    ['HANDLING', `${a.stats.grip}`, `${b.stats.grip}`, a.stats.grip, b.stats.grip, true],
    ['BRAKING', `${a.stats.braking}`, `${b.stats.braking}`, a.stats.braking, b.stats.braking, true],
    ['ENGINE', a.engine, b.engine, 0, 0, true],
  ];
  const grid = document.getElementById('compare-grid');
  if (!grid) return;
  grid.innerHTML = rows.map(([lbl, va, vb, na, nb, higherWins]) => {
    const aWin = na !== nb && (higherWins ? na > nb : na < nb);
    const bWin = na !== nb && (higherWins ? nb > na : nb < na);
    return `<div class="cmp-row"><span class="cmp-val a${aWin ? ' win' : ''}">${va}</span><span class="cmp-lbl">${lbl}</span><span class="cmp-val b${bWin ? ' win' : ''}">${vb}</span></div>`;
  }).join('');
}
document.getElementById('btn-open-compare')?.addEventListener('click', () => {
  if (cmpSelA && cmpSelB && cmpSelA.options.length === 0) {
    renderCompareModal();
    cmpSelA.value = String(selectedCarIdx[0]);
    cmpSelB.value = String(selectedCarIdx[1] !== selectedCarIdx[0] ? selectedCarIdx[1] : (selectedCarIdx[0] + 1) % CAR_SPECS.length);
  }
  renderCompareModal();
  compareScreen?.classList.remove('hidden');
  audio.playUiClick();
});
cmpSelA?.addEventListener('change', renderCompareModal);
cmpSelB?.addEventListener('change', renderCompareModal);
document.getElementById('btn-close-compare')?.addEventListener('click', () => {
  compareScreen?.classList.add('hidden');
  audio.playUiClick();
});

document.querySelectorAll('#finish-picker button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = gameMode === 'single' ? 0 : activeSetupPlayer;
    progression.setCustomization(CAR_SPECS[selectedCarIdx[p]].id, { finishId: btn.dataset.finish });
    audio.playUiClick();
    syncShowroom();
  });
});
document.querySelectorAll('#rim-picker button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = gameMode === 'single' ? 0 : activeSetupPlayer;
    progression.setCustomization(CAR_SPECS[selectedCarIdx[p]].id, { rimColorId: btn.dataset.rim });
    audio.playUiClick();
    syncShowroom();
  });
});
document.querySelectorAll('#spoiler-picker button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = gameMode === 'single' ? 0 : activeSetupPlayer;
    progression.setCustomization(CAR_SPECS[selectedCarIdx[p]].id, { spoilerId: btn.dataset.spoiler });
    audio.playUiClick();
    syncShowroom();
  });
});

document.getElementById('btn-unlock-car')?.addEventListener('click', () => {
  const p = gameMode === 'single' ? 0 : activeSetupPlayer;
  const spec = CAR_SPECS[selectedCarIdx[p]];
  const res = progression.unlockCar(spec.id, spec.price);
  if (res.ok) {
    audio.playAchievementChime();
    hud.showToast(`UNLOCKED ${spec.modelTitle}`, res.unlockedAch?.length ? `+${res.unlockedAch[0].reward} CR BONUS` : 'Added to Garage');
    syncShowroom();
  } else {
    audio.playBeep(220, 0.14, 0.18);
    hud.showToast('NOT ENOUGH CREDITS', `Need ${spec.price.toLocaleString()} CR`);
  }
});

// Game Mode & Time-of-Day selectors (respects active player count!)
document.querySelectorAll('#start-gamemode-btns button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const req = btn.dataset.gamemode;
    const gm = GAME_MODES[req];
    if (humanPlayers > 1 && gm && !gm.multiAllowed) {
      audio.playUiClick();
      hud.showToast(`${gm.label.toUpperCase()} · 1P ONLY`, 'Switching to Single Player');
      activeRaceMode = req;
      applyPlayerCount(1);
      return;
    }
    activeRaceMode = req;
    document.querySelectorAll('#start-gamemode-btns button').forEach((b) => b.classList.toggle('active', b.dataset.gamemode === activeRaceMode));
    const descEl = document.getElementById('mode-desc-label');
    if (descEl && gm) descEl.textContent = gm.label;
    document.querySelectorAll('.ai-only').forEach((el) => el.classList.toggle('hidden', humanPlayers !== 1 || activeRaceMode !== 'race'));
    const noteEl = document.getElementById('setup-player-note');
    if (noteEl && humanPlayers === 1) {
      noteEl.textContent = activeRaceMode === 'race' ? `SOLO VS ${npcCount} AI` : `${(gm?.short || 'SOLO')} CHALLENGE`;
    }
    audio.playUiClick();
    updateSetupSummary();
    updateShowroomSpecs();
  });
});

// Showroom Gallery Carousel Left / Right scroll buttons
document.getElementById('btn-gallery-prev')?.addEventListener('click', () => {
  const box = document.getElementById('car-carousel');
  if (box) box.scrollBy({ left: -340, behavior: 'smooth' });
  audio.playUiClick();
});
document.getElementById('btn-gallery-next')?.addEventListener('click', () => {
  const box = document.getElementById('car-carousel');
  if (box) box.scrollBy({ left: 340, behavior: 'smooth' });
  audio.playUiClick();
});

document.querySelectorAll('#start-tod-btns button').forEach((btn) => {
  btn.addEventListener('click', () => {
    currentTod = btn.dataset.tod;
    audio.playUiClick();
    applyTrackAndWeather(currentTrackPreset.id, selectedWeatherMode);
  });
});

// Showroom Settings shortcut & Driver Profile / Achievements Modal
document.getElementById('btn-sr-settings')?.addEventListener('click', () => {
  pauseScreen.classList.remove('hidden');
  audio.playUiClick();
});

const profileScreen = document.getElementById('profile-screen');
function renderProfileModal() {
  const s = progression.stats;
  const isMph = progression.settings.units === 'mph';
  const distDisp = isMph ? `${(s.totalDistanceKm * 0.621371).toFixed(1)} mi` : `${s.totalDistanceKm.toFixed(1)} km`;
  const spdDisp = isMph ? `${Math.round(s.topSpeedKmh * 0.621371)} mph` : `${s.topSpeedKmh} km/h`;
  const grid = document.getElementById('profile-stats-grid');
  if (grid) {
    grid.innerHTML =
      `<div class="pstat-box"><span>CREDITS</span><strong>${progression.credits.toLocaleString()} CR</strong></div>` +
      `<div class="pstat-box"><span>WINS / SESSIONS</span><strong>${s.racesWon} / ${s.racesCompleted}</strong></div>` +
      `<div class="pstat-box"><span>DISTANCE</span><strong>${distDisp}</strong></div>` +
      `<div class="pstat-box"><span>TOP SPEED</span><strong>${spdDisp}</strong></div>` +
      `<div class="pstat-box"><span>BEST DRIFT</span><strong>${s.bestDriftScore.toLocaleString()}</strong></div>` +
      `<div class="pstat-box"><span>NEAR-MISSES</span><strong>${s.totalNearMisses}</strong></div>`;
  }
  const dailyList = document.getElementById('daily-challenges-list');
  const dailyCountLbl = document.getElementById('daily-count-label');
  if (dailyList) {
    const dailies = progression.getDailyChallengeStatus();
    const doneCnt = dailies.filter((d) => d.completed).length;
    if (dailyCountLbl) dailyCountLbl.textContent = `${doneCnt} / ${dailies.length}`;
    dailyList.innerHTML = dailies.map((d) =>
      `<div class="daily-item${d.completed ? ' done' : ''}">` +
      `<div><strong>${d.title}</strong><span>${d.desc}</span></div>` +
      `<div class="daily-reward">${d.completed ? 'DONE ✓' : `+${d.reward} CR`}</div></div>`
    ).join('');
  }
  const list = document.getElementById('achievements-list');
  const unlockedSet = new Set(progression.data.achievements);
  const countLbl = document.getElementById('ach-count-label');
  if (countLbl) countLbl.textContent = `${unlockedSet.size} / ${ACHIEVEMENTS.length}`;
  if (list) {
    list.innerHTML = ACHIEVEMENTS.map((a) =>
      `<div class="ach-item${unlockedSet.has(a.id) ? ' unlocked' : ''}">` +
      `<strong>${a.title}</strong><span>${a.desc} · +${a.reward} CR</span></div>`
    ).join('');
  }
}
document.getElementById('btn-profile')?.addEventListener('click', () => {
  renderProfileModal();
  profileScreen?.classList.remove('hidden');
  audio.playUiClick();
});
document.getElementById('btn-close-profile')?.addEventListener('click', () => {
  profileScreen?.classList.add('hidden');
  audio.playUiClick();
});

document.getElementById('btn-start').addEventListener('click', requestStartFromLobby);
document.getElementById('btn-resume').addEventListener('click', togglePause);
document.getElementById('btn-restart').addEventListener('click', startRace);
document.getElementById('btn-menu').addEventListener('click', () => {
  if (gameState === 'paused' || gameState === 'racing' || gameState === 'countdown') {
    const ok = window.confirm('Quit the active race and return to the lobby? Your race progress will be lost.');
    if (!ok) return;
  }
  goToMenu();
});

// Consistent Top-Left BACK Button + Escape Navigation across all overlay screens
const GLOBAL_BACK_OVERLAY_IDS = [
  'controls-screen',
  'compare-screen',
  'profile-screen',
  'ps5-modal',
  'pause-screen',
  'winner-screen',
];
const _globalBackBtn = document.getElementById('btn-global-back');

function getTopOpenOverlayId() {
  for (const id of GLOBAL_BACK_OVERLAY_IDS) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden')) return id;
  }
  return null;
}

function syncGlobalBackVisibility() {
  if (!_globalBackBtn) return;
  const topId = getTopOpenOverlayId();
  _globalBackBtn.classList.toggle('hidden', !topId);
}

function handleGlobalBack() {
  const topId = getTopOpenOverlayId();
  if (!topId) return false;
  audio.playUiClick();
  if (topId === 'controls-screen') {
    document.getElementById('controls-screen')?.classList.add('hidden');
  } else if (topId === 'compare-screen') {
    document.getElementById('compare-screen')?.classList.add('hidden');
  } else if (topId === 'profile-screen') {
    document.getElementById('profile-screen')?.classList.add('hidden');
  } else if (topId === 'ps5-modal') {
    document.getElementById('ps5-modal')?.classList.add('hidden');
  } else if (topId === 'pause-screen') {
    // From Pause/Settings: resume the race (or return to lobby if opened from menu)
    if (gameState === 'paused') {
      togglePause();
    } else {
      document.getElementById('pause-screen')?.classList.add('hidden');
    }
  } else if (topId === 'winner-screen') {
    goToMenu();
  }
  syncGlobalBackVisibility();
  return true;
}

_globalBackBtn?.addEventListener('click', handleGlobalBack);

const _overlayObserver = new MutationObserver(syncGlobalBackVisibility);
GLOBAL_BACK_OVERLAY_IDS.forEach((id) => {
  const el = document.getElementById(id);
  if (el) _overlayObserver.observe(el, { attributes: true, attributeFilter: ['class'] });
});
syncGlobalBackVisibility();

window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  const topId = getTopOpenOverlayId();
  if (topId && topId !== 'pause-screen') {
    e.preventDefault();
    e.stopPropagation();
    handleGlobalBack();
  }
}, true);
document.getElementById('btn-play-again').addEventListener('click', () => { stopWinnerFX(); startRace(); });
document.getElementById('btn-winner-next-track')?.addEventListener('click', () => {
  stopWinnerFX();
  const keys = Object.keys(TRACK_PRESETS);
  const idx = keys.indexOf(currentTrackPreset.id);
  const nextKey = keys[(idx + 1) % keys.length];
  applyTrackAndWeather(nextKey, selectedWeatherMode);
  startRace();
});
document.getElementById('btn-winner-menu')?.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  audio.unlock();
  audio.playUiClick();
  try {
    goToMenu();
  } catch (err) {
    console.error('goToMenu failed:', err);
    gameState = 'menu';
    winnerScreen?.classList.add('hidden');
    winnerScreen?.classList.remove('stage-only');
    startScreen?.classList.remove('hidden');
    hudLayer?.classList.add('hidden');
    showroom?.setActive?.(true);
    syncShowroom?.();
  }
});

// Post-Race 3D Podium Show-Off Stage controls
document.querySelectorAll('[data-win-angle]').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick();
    const angle = showroom.setShowoffAngle(btn.dataset.winAngle);
    syncWinnerAngleButtons(angle);
  });
});
document.getElementById('btn-win-neon')?.addEventListener('click', () => {
  audio.playUiClick();
  showroom.setMood(showroom.mood === 'neon' ? 'night' : 'neon');
});
document.getElementById('btn-win-lights')?.addEventListener('click', () => {
  audio.playUiClick();
  const anyOff = postRacePodiumCars.some((c, i) => (c.isHuman && c.index < 4 ? !ps5SlotLights[c.index] : false)) || !ps5SlotLights.some(Boolean);
  for (let i = 0; i < 4; i++) {
    ps5SlotLights[i] = anyOff;
    if (i < postRacePodiumCars.length) showroom.setSlotLights(i, anyOff);
  }
  renderPostRaceStageCards();
  broadcastPS5State();
});
document.getElementById('btn-win-rev-all')?.addEventListener('click', () => {
  audio.unlock();
  audio.playStartup();
  const cnt = Math.min(4, postRacePodiumCars.length);
  for (let i = 0; i < cnt; i++) {
    postRaceRevTimers[i] = 1.15;
    const c = postRacePodiumCars[i];
    if (c && c.isHuman && c.index < 4) ps5SlotRevTimer[c.index] = 1.15;
    showroom.triggerRev(i);
    const _cid = (CAR_SPECS[selectedCarIdx[i] % CAR_SPECS.length] || {}).id || '';
    setTimeout(() => audio.playBackfire(i, 0.88, _cid), 140 + i * 95);
  }
  renderPostRaceStageCards();
});
document.getElementById('btn-winner-toggle-stage')?.addEventListener('click', () => {
  audio.playUiClick();
  setPostRaceStageOnly(!postRaceStageOnly);
  broadcastPS5State();
});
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
let blackpineUnlocked = false;
document.querySelectorAll('[data-track]').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    audio.playUiClick();
    if (btn.dataset.track === 'blackpine') {
      if (!blackpineUnlocked) {
        const pin = window.prompt('Enter PIN to unlock Blackpine Hollow:');
        if (pin !== '1234') {
          audio.playBeep(220, 0.16, 0.18);
          hud.showToast('LOCKED MAP', 'Wrong PIN! Blackpine Hollow is locked.');
          return;
        }
        blackpineUnlocked = true;
      }
      currentTod = 'night';
      document.querySelectorAll('[data-tod]').forEach((b) => b.classList.toggle('active', b.dataset.tod === 'night'));
    }
    applyTrackAndWeather(btn.dataset.track, selectedWeatherMode);
  });
});
document.querySelectorAll('[data-weather]').forEach((btn) => {
  btn.addEventListener('click', () => applyTrackAndWeather(currentTrackPreset.id, btn.dataset.weather));
});
document.querySelectorAll('[data-players]').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyPlayerCount(Number(btn.dataset.players));
    broadcastPS5State();
  });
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
    else if (f === 'p3') activeSetupPlayer = 2;
    else if (f === 'p4') activeSetupPlayer = 3;
    if (humanPlayers >= 3) {
      syncShowroom('p1');
    } else {
      showroom.setFocus(f);
      updateShowroomSpecs();
      renderCarCarousel();
    }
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

// Player name inputs (P1–P4)
for (let p = 0; p < 4; p++) {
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
document.querySelectorAll('[data-sp-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    input.setSinglePreset(btn.dataset.spPreset);
    audio.playUiClick();
    syncSinglePresetUI();
    renderRebindGrid();
    updateKeyHints();
  });
});
document.getElementById('btn-pause-edit-keys')?.addEventListener('click', () => {
  renderRebindGrid();
  controlsScreen.classList.remove('hidden');
  audio.playUiClick();
});
syncSinglePresetUI();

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

// --- Settings Controls: Units, Transmission, Sensitivity, 4 Audio Buses, Reset ---
function syncSettingsUI() {
  const st = progression.settings;
  hud.setUnits(st.units);
  document.querySelectorAll('#pause-units-btns button').forEach((b) => b.classList.toggle('active', b.dataset.units === st.units));
  document.querySelectorAll('#pause-gear-btns button').forEach((b) => b.classList.toggle('active', b.dataset.gear === st.transmission));

  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = String(v); };
  setVal('steer-sens-slider', Math.round((st.steerSensitivity || 1) * 100));
  setVal('cam-sens-slider', Math.round((st.cameraSensitivity || 1) * 100));
  setVal('vol-engine-slider', Math.round((st.volEngine ?? 0.78) * 100));
  setVal('vol-sfx-slider', Math.round((st.volSfx ?? 0.75) * 100));
  setVal('vol-env-slider', Math.round((st.volEnv ?? 0.65) * 100));
  setVal('vol-music-slider', Math.round((st.volMusic ?? 0.38) * 100));

  audio.setChannelVolume('engine', st.volEngine ?? 0.78);
  audio.setChannelVolume('sfx', st.volSfx ?? 0.75);
  audio.setChannelVolume('env', st.volEnv ?? 0.65);
  audio.setChannelVolume('music', st.volMusic ?? 0.38);
  camRigs.forEach((r) => r.setSensitivity(st.cameraSensitivity || 1));
  if (carPhysics[0]) {
    carPhysics[0].transmission = st.transmission || 'auto';
    carPhysics[0].steerSensitivity = st.steerSensitivity || 1;
  }
  input.steerSensitivity = st.steerSensitivity || 1;
  updateTouchVisibility();
}

document.querySelectorAll('#pause-units-btns button').forEach((btn) => {
  btn.addEventListener('click', () => {
    progression.updateSettings({ units: btn.dataset.units });
    syncSettingsUI();
    updateShowroomSpecs();
  });
});
document.querySelectorAll('#pause-gear-btns button').forEach((btn) => {
  btn.addEventListener('click', () => {
    progression.updateSettings({ transmission: btn.dataset.gear });
    syncSettingsUI();
  });
});
document.getElementById('steer-sens-slider')?.addEventListener('input', (e) => {
  progression.updateSettings({ steerSensitivity: Number(e.target.value) / 100 });
  syncSettingsUI();
});
document.getElementById('cam-sens-slider')?.addEventListener('input', (e) => {
  progression.updateSettings({ cameraSensitivity: Number(e.target.value) / 100 });
  syncSettingsUI();
});
for (const [id, ch, key] of [
  ['vol-engine-slider', 'engine', 'volEngine'],
  ['vol-sfx-slider', 'sfx', 'volSfx'],
  ['vol-env-slider', 'env', 'volEnv'],
  ['vol-music-slider', 'music', 'volMusic'],
]) {
  document.getElementById(id)?.addEventListener('input', (e) => {
    audio.unlock();
    const v = Number(e.target.value) / 100;
    progression.updateSettings({ [key]: v });
    audio.setChannelVolume(ch, v);
  });
}
document.getElementById('btn-reset-settings')?.addEventListener('click', () => {
  progression.resetSettings();
  input.resetBindings();
  syncSettingsUI();
  hud.showToast('SETTINGS RESET', 'Default preferences restored');
});

// Safe iOS 13+ permission check when selecting Tilt steering
document.querySelectorAll('#pause-steer-btns button[data-steer="tilt"]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().catch(() => {});
    }
  });
});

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
  const effPR = Math.max(0.70, Math.min(window.devicePixelRatio || 1, currentQuality.pixelRatioCap) * directPixelRatioMult);
  renderer.setPixelRatio(effPR);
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
  renderer.toneMappingExposure = 1.12;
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
  if (ps5ControllerActive) return;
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

  // When inside the full-viewport Showroom menu, PS5 Car-Meet Show-Off Stage, OR Post-Race 3D Podium, render straight to screen!
  if (gameState === 'menu' || gameState === 'showoff' || gameState === 'finished') {
    if (gameState === 'showoff') {
      let dirty = false;
      for (let i = 0; i < 4; i++) {
        if (ps5SlotRevTimer[i] > 0) {
          ps5SlotRevTimer[i] = Math.max(0, ps5SlotRevTimer[i] - dt);
          if (ps5SlotRevTimer[i] === 0) dirty = true;
        }
      }
      if (dirty) syncShowoffStage(false);
    } else if (gameState === 'finished') {
      let dirty = false;
      for (let i = 0; i < 4; i++) {
        if (ps5SlotRevTimer[i] > 0) ps5SlotRevTimer[i] = Math.max(0, ps5SlotRevTimer[i] - dt);
        if (postRaceRevTimers[i] > 0) {
          postRaceRevTimers[i] = Math.max(0, postRaceRevTimers[i] - dt);
          if (postRaceRevTimers[i] === 0) dirty = true;
        }
      }
      if (dirty) renderPostRaceStageCards();
    }
    audio.updateLobbyRev(dt);
    if (typeof weatherOverlay !== 'undefined') weatherOverlay.setActive(false);
    showroom.render(dt);
    return;
  }

  // Update sky, foliage sway, cheering crowds, road hazards & lake water ripple simulation
  sky.uniforms.uTime.value = elapsed;
  track.update(elapsed, carPhysics, () => {
    if (gameState === 'racing' && audio.playForestThunder) {
      audio.playForestThunder();
    }
  });
  if (currentTrackPreset.id === 'blackpine' && audio.updateForestMotion) {
    const maxSpd = Math.max(Math.abs(carPhysics[0]?.speed || 0), Math.abs(carPhysics[1]?.speed || 0));
    audio.updateForestMotion(Math.min(1, maxSpd / 65));
  }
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
    if (typeof weatherOverlay !== 'undefined') {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const nHumans = getHumanCount();
      const vps = [];
      if (nHumans <= 1) {
        vps.push({ x: 0, y: 0, w: vw, h: vh, speed: carPhysics[0]?.speed || 0 });
      } else if (nHumans === 2) {
        if (splitLayout === 'horizontal') {
          vps.push({ x: 0, y: 0, w: vw, h: vh * 0.5, speed: carPhysics[0]?.speed || 0 });
          vps.push({ x: 0, y: vh * 0.5, w: vw, h: vh * 0.5, speed: carPhysics[1]?.speed || 0 });
        } else {
          vps.push({ x: 0, y: 0, w: vw * 0.5, h: vh, speed: carPhysics[0]?.speed || 0 });
          vps.push({ x: vw * 0.5, y: 0, w: vw * 0.5, h: vh, speed: carPhysics[1]?.speed || 0 });
        }
      } else {
        for (let q = 0; q < nHumans; q++) {
          const col = q % 2;
          const row = Math.floor(q / 2);
          vps.push({ x: col * vw * 0.5, y: row * vh * 0.5, w: vw * 0.5, h: vh * 0.5, speed: carPhysics[q]?.speed || 0 });
        }
      }
      const wOverlayMode = currentTrackPreset.lockNight
        ? (bpRainActive ? 'rain' : 'wind')
        : (currentWeatherPreset.id || currentWeatherPreset.particles || 'sunny');
      weatherOverlay.setMode(wOverlayMode);
      weatherOverlay.setActive(true);
      weatherOverlay.update(dt, vps);
    }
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
        if (ps5Host && ps5Host.active) {
          for (let i = 0; i < 4; i++) if (ps5Host.slots[i]) ps5Host.sendHaptic(i, 'beep');
        }
      } else if (step <= 0) {
        track.setStartLights(5, true);
        hud.setCountdown('GO!', 'go', 5, true);
        audio.playBeep(880, 0.38, 0.28);
        gameState = 'racing';
        broadcastPS5State();
        if (ps5Host && ps5Host.active) {
          for (let i = 0; i < 4; i++) if (ps5Host.slots[i]) ps5Host.sendHaptic(i, 'go');
        }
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
  } else if (gameState === 'menu') {
    audio.updateLobbyRev(dt);
  } else if (gameState === 'racing') {
    const simDt = slowMoTimer > 0 ? dt * 0.34 : dt;
    raceTime += simDt;
    updateDynamicAtmosphere(simDt);
    const isSoloChallenge = activeRaceMode !== 'race';
    const humanCount = isSoloChallenge ? 1 : getHumanCount();
    const humanInputs = [];
    for (let h = 0; h < humanCount; h++) {
      const inp = input.getPlayerInput(h);
      humanInputs.push(inp);
      if (camRigs[h]) camRigs[h].lookBack = !!inp.lookBack;
    }

    for (let i = 0; i < carPhysics.length; i++) {
      carPhysics[i].updateSlipstream(carPhysics, simDt);
      const inp = i < humanCount ? humanInputs[i] : aiDrivers[i].getInput(simDt, carPhysics);
      carPhysics[i].update(simDt, inp, raceTime, {
        smokeSystem: smoke,
        crashFX,
        audio: i < humanCount ? audio : null,
        weather: currentWeatherPreset,
        canMove: !carPhysics[i].finished && !carPhysics[i].dnf,
        totalLaps,
        infiniteLaps: isSoloChallenge,
      });
    }
    for (let i = 0; i < carPhysics.length; i++) {
      for (let j = i + 1; j < carPhysics.length; j++) {
        CarPhysics.resolveCarCollision(carPhysics[i], carPhysics[j], (i < humanCount || j < humanCount) ? audio : null, crashFX);
      }
    }

    // Live Driving Style Callout Feed & bonus credits for P1!
    const p0 = carPhysics[0];
    if (p0 && slowMoTimer <= 0) {
      slipstreamBonusCooldown = Math.max(0, slipstreamBonusCooldown - dt);
      if (p0.slipstream > 0.72 && slipstreamBonusCooldown <= 0) {
        slipstreamBonusCooldown = 5.0;
        hud.pushStyleEvent('SLIPSTREAM!');
      }
      if (!hit300ThisRace && Math.abs(p0.speed) * 3.6 >= 300) {
        hit300ThisRace = true;
        sessionStyleCredits += 150;
        hud.pushStyleEvent('300+ KM/H', '+150 CR');
        audio.playBeep(880, 0.08, 0.14);
      }
      if (!isSoloChallenge && p0.place < prevHumanPlace && raceTime > 2.5) {
        sessionStyleCredits += 200;
        hud.pushStyleEvent('OVERTAKE', '+200 CR');
        audio.playBeep(740, 0.08, 0.14);
      }
      prevHumanPlace = p0.place;
      if (p0.maxSector > prevSector && p0.damage < 0.08 && raceTime > 4.0) {
        sessionStyleCredits += 150;
        hud.pushStyleEvent('CLEAN SECTOR', '+150 CR');
      }
      prevSector = p0.maxSector;
    }

    // Update live pooled AI traffic & modular game mode rules
    traffic.update(simDt, elapsed, carPhysics[0], crashFX, audio);
    modeController.update(simDt, carPhysics[0], traffic, {
      onCheckpoint: (nextIdx) => {
        track.setCheckpointStation(nextIdx, true);
        audio.playBeep(920, 0.16, 0.24);
      },
      onNearMiss: (_total, streak) => {
        audio.playBeep(660 + streak * 45, 0.08, 0.16);
      },
      onFinish: () => {
        if (slowMoTimer <= 0) {
          slowMoTimer = 1.5;
          slowMoWinnerIdx = 0;
          hud.pushStyleEvent('CHECKERED FLAG!');
        }
      },
    });
    hud.setModeBanner(modeController.badgeText, modeController.badgeSub);
    audio.tickMusic(simDt, true);

    if (slowMoTimer > 0) {
      slowMoTimer -= Math.max(dt, 0.016);
      if (slowMoTimer <= 0) {
        const wIdx = slowMoWinnerIdx >= 0 ? slowMoWinnerIdx : 0;
        slowMoWinnerIdx = -1;
        slowMoTimer = 0;
        showWinnerScreen(wIdx);
      }
    } else if (!isSoloChallenge) {
      // Notify each human player the moment they cross the finish line
      for (let i = 0; i < humanCount; i++) {
        const hc = carPhysics[i];
        if (hc && hc.finished && !hc.dnf && !hc._notifiedFinish) {
          hc._notifiedFinish = true;
          if (ps5Host && ps5Host.active && ps5Host.slots[i]) ps5Host.sendHaptic(i, 'finish');
          hud.pushStyleEvent(`${hc.spec.driverLabel} FINISHED!`);
        }
      }

      const humans = carPhysics.slice(0, humanCount);
      const allHumansFin = humans.every((c) => c.finished || c.dnf);
      const anyCarFin = carPhysics.some((c) => c.finished && !c.dnf);

      if (allHumansFin) {
        dnfCountdownActive = false;
        hud.setDnfCountdown(null);
        const sortedAll = [...carPhysics].sort(compareRacers);
        slowMoTimer = 1.4;
        slowMoWinnerIdx = sortedAll[0].index;
        hud.pushStyleEvent('CHECKERED FLAG!');
      } else if (anyCarFin) {
        if (!dnfCountdownActive) {
          dnfCountdownActive = true;
          dnfTimeRemaining = RACE_CONFIG.dnfTimeLimit || 15;
          dnfLastBeepSec = -1;
          const leader = [...carPhysics].sort(compareRacers)[0];
          firstFinisherName = leader?.spec?.driverLabel || 'LEADER';
          hud.showToast(`${firstFinisherName} FINISHED!`, `Finish within ${Math.ceil(dnfTimeRemaining)}s or DNF!`);
          broadcastPS5State();
        }
        dnfTimeRemaining = Math.max(0, dnfTimeRemaining - dt);
        hud.setDnfCountdown(dnfTimeRemaining, firstFinisherName);

        const secCeil = Math.ceil(dnfTimeRemaining);
        if (secCeil <= 5 && secCeil >= 1 && secCeil !== dnfLastBeepSec) {
          dnfLastBeepSec = secCeil;
          audio.playBeep(660, 0.09, 0.18);
          if (ps5Host && ps5Host.active) {
            for (let i = 0; i < humanCount; i++) {
              if (ps5Host.slots[i] && carPhysics[i] && !carPhysics[i].finished) {
                ps5Host.sendHaptic(i, 'beep');
              }
            }
          }
        }

        if (dnfTimeRemaining <= 0) {
          for (let i = 0; i < carPhysics.length; i++) {
            const c = carPhysics[i];
            if (!c.finished) {
              c.dnf = true;
              if (i < humanCount && ps5Host && ps5Host.active && ps5Host.slots[i]) {
                ps5Host.sendHaptic(i, 'crash');
              }
            }
          }
          dnfCountdownActive = false;
          hud.setDnfCountdown(null);
          hud.update(carPhysics, raceTime, displayFps, currentQuality.label, totalLaps, humanCount);
          const sortedAll = [...carPhysics].sort(compareRacers);
          slowMoTimer = 1.2;
          slowMoWinnerIdx = sortedAll[0].index;
          hud.pushStyleEvent('TIME UP — DNF!');
        }
      }
    }
    audio.update(carPhysics, true, crowdCheerLevel);
  }

  // Sync car mesh transforms, floating opponent rank/name badges & visual FX
  syncCarTransforms();
  const badgeOrds = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH'];
  for (let i = 0; i < carPhysics.length; i++) {
    const p = carPhysics[i];
    if (i < camRigs.length && carModels[i]?.setHelmetVisible) {
      carModels[i].setHelmetVisible(camRigs[i].mode !== 'cockpit');
    }
    carModels[i].setOverheadTag?.(
      p.spec?.driverLabel || `P${i + 1}`,
      badgeOrds[(p.place || i + 1) - 1] || `${p.place || i + 1}TH`,
      PLAYER_BADGE_COLORS[i] || '#e8b85a',
      true
    );
    carModels[i].updateVisuals({
      wheelSpin: p.wheelSpin,
      steerAngle: p.steerAngle,
      pitch: p.pitch,
      roll: p.roll,
      braking: p.inputBrake > 0.1 && p.forwardSpeed > 0.5,
      reversing: !!p.reversing,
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

  // Universal Adaptive FPS Governor (works on BOTH postProcess & direct phone tiers!)
  if (autoFpsEnabled && gameState === 'racing') {
    govAccum += rawDt;
    govFrames++;
    if (govAccum >= 2.5) {
      const avgFps = govFrames / govAccum;
      govAccum = 0;
      govFrames = 0;

      if (currentQuality.postProcess) {
        if (avgFps < 38 && dynamicScaleMult > 0.82) {
          dynamicScaleMult = Math.max(0.82, +(dynamicScaleMult - 0.06).toFixed(2));
        } else if (avgFps > 54 && dynamicScaleMult < 1.0) {
          dynamicScaleMult = Math.min(1.0, +(dynamicScaleMult + 0.05).toFixed(2));
        }
        if (avgFps < 28) {
          lowFpsStreak++;
          if (lowFpsStreak >= 2) {
            const curIdx = QUALITY_ORDER.indexOf(currentQuality.id);
            if (curIdx >= 0 && curIdx < QUALITY_ORDER.length - 1) {
              const nextId = QUALITY_ORDER[curIdx + 1];
              applyQuality(nextId);
              hud.showToast('AUTO-OPTIMIZED', `${currentQuality.label} for smoother FPS`);
            }
          }
        } else {
          lowFpsStreak = 0;
        }
      } else {
        // Direct render mode (Low / Ultra Low phones)
        if (avgFps < 30 && directPixelRatioMult > 0.72) {
          directPixelRatioMult = Math.max(0.72, +(directPixelRatioMult - 0.08).toFixed(2));
          const effPR = Math.max(0.70, Math.min(window.devicePixelRatio || 1, currentQuality.pixelRatioCap) * directPixelRatioMult);
          renderer.setPixelRatio(effPR);
          renderer.setSize(window.innerWidth, window.innerHeight);
        } else if (avgFps > 52 && directPixelRatioMult < 1.0) {
          directPixelRatioMult = Math.min(1.0, +(directPixelRatioMult + 0.08).toFixed(2));
          const effPR = Math.max(0.70, Math.min(window.devicePixelRatio || 1, currentQuality.pixelRatioCap) * directPixelRatioMult);
          renderer.setPixelRatio(effPR);
          renderer.setSize(window.innerWidth, window.innerHeight);
        }
        if (avgFps < 24 && currentQuality.id === 'low') {
          lowFpsStreak++;
          if (lowFpsStreak >= 2) {
            applyQuality('potato');
            hud.showToast('AUTO-OPTIMIZED', 'Ultra Low for smoother FPS');
          }
        } else {
          lowFpsStreak = 0;
        }
      }
    }
  }

  const renderHumans = activeRaceMode !== 'race' ? 1 : humanPlayers;
  const isQuad = renderHumans >= 3;
  const isDual = renderHumans === 2;

  // Throttled Dynamic CubeCamera Reflections (skipped on Ultra Low, Low, phones, quad & low-FPS 2P!)
  if (currentQuality.dynamicEnvSize > 0 && !isSmallMobile && !isQuad && !(isDual && displayFps < 48)) {
    const envInterval = currentQuality.dynamicEnvInterval * (isTouchDevice ? 2 : 1);
    if (frameCount % envInterval === 0 && gameState !== 'paused') {
      const focusIdx = Math.floor(frameCount / envInterval) % Math.max(1, Math.min(2, renderHumans));
      updateDynamicReflections(focusIdx);
    }
  }

  // Collect hot exhaust world positions for Heat Haze Distortion (1P fullscreen only for crisp split-screen!)
  const exhaustInfos = (currentQuality.postProcess && currentQuality.heatHaze && renderHumans === 1)
    ? [0].filter((i) => carModels[i] && carPhysics[i]).map((i) => ({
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

  // --- Render Path (1P / 2P / 3P / 4P Quad Split-Screen) ---
  // Keep 2P/3P/4P host viewports razor sharp & skip smearing/raymarch passes!
  const vpQuality = isQuad
    ? {
        ...effQuality,
        renderScale: Math.max(effQuality.id === 'low' ? 0.88 : 0.98, effQuality.renderScale),
        motionBlur: false,
        heatHaze: false,
        godRays: false,
      }
    : (isDual ? { ...effQuality, heatHaze: false } : effQuality);

  let rects;
  if (renderHumans === 1) {
    rects = [{ x: 0, y: 0, w: fullW, h: fullH, cssX: 0, cssY: 0, cssW, cssH }];
  } else if (renderHumans === 2) {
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
  } else if (renderHumans === 3) {
    const halfCssW = cssW * 0.5;
    const halfCssH = cssH * 0.5;
    const halfBufW = Math.floor(fullW * 0.5);
    const halfBufH = Math.floor(fullH * 0.5);
    rects = [
      { x: 0, y: halfBufH, w: halfBufW, h: fullH - halfBufH, cssX: 0, cssY: halfCssH, cssW: halfCssW, cssH: cssH - halfCssH },
      { x: halfBufW, y: halfBufH, w: fullW - halfBufW, h: fullH - halfBufH, cssX: halfCssW, cssY: halfCssH, cssW: cssW - halfCssW, cssH: cssH - halfCssH },
      { x: 0, y: 0, w: fullW, h: halfBufH, cssX: 0, cssY: 0, cssW, cssH: halfCssH },
    ];
  } else {
    const halfCssW = cssW * 0.5;
    const halfCssH = cssH * 0.5;
    const halfBufW = Math.floor(fullW * 0.5);
    const halfBufH = Math.floor(fullH * 0.5);
    rects = [
      { x: 0, y: halfBufH, w: halfBufW, h: fullH - halfBufH, cssX: 0, cssY: halfCssH, cssW: halfCssW, cssH: cssH - halfCssH },
      { x: halfBufW, y: halfBufH, w: fullW - halfBufW, h: fullH - halfBufH, cssX: halfCssW, cssY: halfCssH, cssW: cssW - halfCssW, cssH: cssH - halfCssH },
      { x: 0, y: 0, w: halfBufW, h: halfBufH, cssX: 0, cssY: 0, cssW: halfCssW, cssH: halfCssH },
      { x: halfBufW, y: 0, w: fullW - halfBufW, h: halfBufH, cssX: halfCssW, cssY: 0, cssW: cssW - halfCssW, cssH: halfCssH },
    ];
  }

  for (let i = 0; i < renderHumans; i++) {
    const r = rects[i];
    const aspect = r.w / Math.max(1, r.h);
    const rig = camRigs[i];
    const car = carPhysics[i] || carPhysics[0];
    if (!rig || !car) continue;

    if (gameState === 'finished' && (renderHumans === 1 || i === winnerIndex)) {
      _orbitTarget.set(car.x, car.y, car.z);
      rig.updateOrbit(_orbitTarget, elapsed, 9.5, 2.9, 0.42, aspect, 0);
    } else {
      rig.updateFollow(car, gameState === 'paused' ? 0 : dt, aspect);
    }

    sky.mesh.position.copy(rig.camera.position);
    // Show floating overhead rank+name badges above ALL OPPONENTS (hide self badge in own viewport!)
    for (let j = 0; j < carPhysics.length; j++) {
      if (j === i) rig.camera.layers.disable(10 + j);
      else rig.camera.layers.enable(10 + j);
    }
    csm.camera = rig.camera;
    if (
      currentQuality.shadows &&
      (i === 0 || (isQuad && currentQuality.shadowMapSize >= 1024 && displayFps >= 44) || (renderHumans <= 2 && currentQuality.shadowUpdateEveryFrame))
    ) {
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
        quality: vpQuality,
        time: elapsed,
        cameraSpeedNorm: Math.min(1, Math.abs(car.speed) / 72),
        turboIntensity: (car.turboActive || car.padBoostTimer > 0) ? 1.0 : 0.0,
        sharpenStrength: isQuad ? 0.36 : (isDual ? 0.28 : 0.22),
        bloomRadius: isQuad ? 0.0020 : (isDual ? 0.0028 : 0.0042),
      });
    }
  }

  if (!(isTouchDevice || isQuad) || frameCount % 2 === 0) {
    hud.update(carPhysics, raceTime, displayFps, currentQuality.label, totalLaps, renderHumans);
  }

  // Stream live telemetry & haptic events to connected PS5 phone controllers
  if (ps5Host && ps5Host.active && (gameState === 'racing' || gameState === 'countdown')) {
    updatePS5TelemetryAndHaptics(dt);
  }
}

// =========================================================================
// PLAY IT AS PS5 — Host Screen Lobby & Wireless DualSense Integration
// =========================================================================
const ps5Modal = document.getElementById('ps5-modal');
const ps5RoleView = document.getElementById('ps5-role-view');
const ps5HostView = document.getElementById('ps5-host-view');
const ps5HostPill = document.getElementById('ps5-host-pill');
const ps5HostPillText = document.getElementById('ps5-host-pill-text');
const ps5QrBox = document.getElementById('ps5-qr-box');
const ps5RoomCodeEl = document.getElementById('ps5-room-code');
const ps5HostStatusEl = document.getElementById('ps5-host-status');
const ps5CopyBtn = document.getElementById('btn-ps5-copy-link');

function getPS5ReadyGate() {
  const requiredCount = Math.max(1, Math.min(4, humanPlayers));
  if (!ps5Host || !ps5Host.active) {
    return { active: false, requiredCount, connectedCount: requiredCount, readyCount: requiredCount, allReady: true };
  }
  let connectedCount = 0;
  let readyCount = 0;
  for (let i = 0; i < requiredCount; i++) {
    if (ps5Host.slots[i]) {
      connectedCount++;
      if (ps5SlotReady[i]) readyCount++;
    }
  }
  return {
    active: true,
    requiredCount,
    connectedCount,
    readyCount,
    allReady: connectedCount === requiredCount && readyCount === requiredCount,
  };
}

function updateStartButtonsUI() {
  const gate = getPS5ReadyGate();
  const hostBtn = document.getElementById('btn-ps5-host-start');
  const soBtn = document.getElementById('btn-so-start');
  const mainBtn = document.getElementById('btn-start');

  if (!gate.active) {
    if (hostBtn) { hostBtn.disabled = false; hostBtn.textContent = gameState === 'showoff' ? 'START RACE →' : 'SHOW-OFF STAGE →'; }
    if (soBtn) { soBtn.disabled = false; soBtn.textContent = 'START RACE →'; }
    if (mainBtn) {
      mainBtn.disabled = false;
      const sp = mainBtn.querySelector('span');
      if (sp) sp.textContent = 'START RACE';
    }
    return;
  }

  let soLabel = 'START RACE ✓';
  if (gate.connectedCount < gate.requiredCount) {
    soLabel = `WAITING PLAYERS ${gate.connectedCount}/${gate.requiredCount}`;
  } else if (!gate.allReady) {
    soLabel = `WAITING READY ${gate.readyCount}/${gate.requiredCount}`;
  }

  // Main menu & QR modal launch directly into Show-Off Stage first; Show-Off Stage enforces All-Ready gate!
  if (mainBtn) {
    mainBtn.disabled = false;
    const sp = mainBtn.querySelector('span');
    if (sp) sp.textContent = 'SHOW-OFF STAGE →';
  }
  if (hostBtn) {
    if (gameState === 'showoff') {
      hostBtn.disabled = !gate.allReady;
      hostBtn.textContent = soLabel;
    } else {
      hostBtn.disabled = false;
      hostBtn.textContent = 'SHOW-OFF STAGE →';
    }
  }
  if (soBtn) {
    soBtn.disabled = !gate.allReady;
    soBtn.textContent = soLabel;
  }
}

function buildHostStatePayload() {
  const slotCars = [0, 1, 2, 3].map((i) => {
    const c = CAR_SPECS[selectedCarIdx[i] % CAR_SPECS.length];
    const p = getSelectedPaint(i);
    const cust = getSlotCustomization(i);
    return {
      id: c.id,
      brand: c.brand || '',
      modelTitle: c.modelTitle || c.shortName,
      hp: c.horsepower || '',
      topSpeedKmh: c.topSpeedKmh || 300,
      zeroToHundred: c.zeroToHundred || '',
      paintName: p.name || 'Factory',
      paintHex: '#' + p.paintColor.toString(16).padStart(6, '0'),
      underglowHex: cust.underglowHex !== null && cust.underglowHex !== undefined
        ? '#' + cust.underglowHex.toString(16).padStart(6, '0')
        : null,
      lightsOn: !!ps5SlotLights[i],
      ready: !!ps5SlotReady[i],
    };
  });
  const cars = slotCars.map((sc) => `${sc.brand ? sc.brand + ' ' : ''}${sc.modelTitle}`.toUpperCase());
  const gate = getPS5ReadyGate();
  return {
    state: gameState,
    mode: gameMode,
    players: humanPlayers,
    cars,
    slotCars,
    readySummary: {
      requiredCount: gate.requiredCount,
      connectedCount: gate.connectedCount,
      readyCount: gate.readyCount,
      allReady: gate.allReady,
    },
    carName: cars[0],
    trackName: currentTrackPreset.label.toUpperCase(),
    raceResults: gameState === 'finished' ? lastRaceResults : null,
    postRaceStageOnly: gameState === 'finished' ? postRaceStageOnly : false,
    dnfTimeLimit: RACE_CONFIG.dnfTimeLimit || 15,
  };
}

function broadcastPS5State() {
  if (ps5Host && ps5Host.active) {
    ps5Host.broadcastState(buildHostStatePayload());
  }
}

function updatePS5TelemetryAndHaptics(dt) {
  const ordinals = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH'];
  const isMph = progression.settings.units === 'mph';
  for (let i = 0; i < Math.min(4, humanPlayers); i++) {
    if (!ps5Host.slots[i]) continue;
    const car = carPhysics[i];
    if (!car) continue;
    const prev = ps5PrevFlags[i];
    const isCrash = car.crashFlashTimer > 0.35;
    const isTurbo = !!car.turboActive;
    const isBoost = car.padBoostTimer > 0.05;
    const isRepair = car.repairFlashTimer > 0.35;
    if (isCrash && !prev.crash) ps5Host.sendHaptic(i, 'crash');
    else if (isBoost && !prev.boost) ps5Host.sendHaptic(i, 'boost');
    else if (isTurbo && !prev.turbo) ps5Host.sendHaptic(i, 'turbo');
    else if (isRepair && !prev.repair) ps5Host.sendHaptic(i, 'repair');
    prev.crash = isCrash;
    prev.turbo = isTurbo;
    prev.boost = isBoost;
    prev.repair = isRepair;
  }

  ps5TelTimer += dt;
  if (ps5TelTimer < 0.08) return; // ~12.5 Hz telemetry stream
  ps5TelTimer = 0;

  for (let i = 0; i < Math.min(4, humanPlayers); i++) {
    if (!ps5Host.slots[i]) continue;
    const car = carPhysics[i];
    if (!car) continue;
    const kmh = Math.abs(car.speed) * 3.6;
    ps5Host.sendTelemetry(i, {
      spd: isMph ? Math.round(kmh * 0.621371) : Math.round(kmh),
      unit: isMph ? 'MPH' : 'KM/H',
      gear: car.gear,
      rpm: +car.rpmNormalized.toFixed(2),
      pos: ordinals[(car.place || 1) - 1] || `${car.place || 1}TH`,
      lap: Math.min(car.lap || 1, totalLaps),
      totalLaps,
      turbo: +car.turboCharge.toFixed(2),
      turboOn: !!car.turboActive,
      hp: +Math.max(0, 1 - car.damage).toFixed(2),
      drift: !!car.isDrifting,
      state: gameState,
      manual: car.transmission === 'manual',
      fin: !!(car.finished && !car.dnf),
      dnf: !!car.dnf,
      finTime: (car.finished && !car.dnf) ? formatTime(car.finishTime) : null,
      dnfLeft: dnfCountdownActive ? Math.ceil(dnfTimeRemaining) : null,
      leaderName: firstFinisherName,
    });
  }
}

function updatePS5HostSlotsUI(slots) {
  let count = 0;
  for (let i = 0; i < 4; i++) {
    const info = slots[i];
    const card = document.getElementById(`ps5-slot-${i}`);
    if (!card) continue;
    // Only show slots within selected player count (e.g. 2P ONLY shows P1 & P2!)
    card.classList.toggle('hidden', i >= humanPlayers);
    if (i >= humanPlayers) {
      ps5SlotReady[i] = false;
      continue;
    }
    const nameEl = card.querySelector('.ps5-slot-name');
    const metaEl = card.querySelector('.ps5-slot-meta');
    const kickBtn = card.querySelector('.ps5-kick-btn');
    if (info) {
      count++;
      card.classList.add('connected');
      const readyTag = ps5SlotReady[i]
        ? `<span class="ps5-slot-ready-tag ready">✓ READY</span>`
        : `<span class="ps5-slot-ready-tag">NOT READY</span>`;
      if (nameEl) nameEl.innerHTML = `${escapeHtml(info.name)}${readyTag}`;
      const tr = info.transport === 'p2p' ? 'P2P Direct' : 'Cloud Relay';
      const rtt = info.rtt ? ` · ${info.rtt}ms` : '';
      if (metaEl) metaEl.textContent = `${tr}${rtt}`;
      kickBtn?.classList.remove('hidden');
      if (playerNames[i] !== info.name) {
        playerNames[i] = info.name;
        const inp = document.getElementById(`p${i + 1}-name-input`);
        if (inp) inp.value = info.name;
        updateHudDriverTags();
      }
    } else {
      ps5SlotReady[i] = false;
      card.classList.remove('connected');
      if (nameEl) nameEl.textContent = 'Waiting...';
      if (metaEl) metaEl.textContent = i === 0 ? 'Scan QR or code' : `Waiting for P${i + 1}`;
      kickBtn?.classList.add('hidden');
    }
  }
  if (ps5HostPillText && ps5Host) {
    ps5HostPillText.textContent = `PS5 HOST · ${ps5Host.code || '----'} · ${count}/${humanPlayers}`;
  }
  updateStartButtonsUI();
}

function handlePS5Action(slot, action) {
  const sIdx = Math.max(0, Math.min(3, Number(slot) || 0));
  const autoShowoffActions = ['rev', 'lights', 'neon', 'paint', 'carPrev', 'carNext', 'ready'];
  if (gameState === 'menu' && autoShowoffActions.includes(action)) {
    enterShowoffStage();
  }
  if (action === 'start') {
    // Phones cannot start the race from menu/showoff — only the Host laptop/TV starts once ALL are Ready!
    if (gameState === 'menu' || gameState === 'showoff') {
      hud.showToast('HOST STARTS RACE', 'Tap READY on phone first');
      return;
    }
    if (gameState === 'finished' || gameState === 'paused') {
      document.getElementById('ps5-showoff-hud')?.classList.add('hidden');
      ps5Modal?.classList.add('hidden');
      startRace();
    }
  } else if (action === 'showoff') {
    if (gameState === 'showoff') exitShowoffStage();
    else if (gameState === 'menu') enterShowoffStage();
  } else if (action === 'rev') {
    if (gameState === 'finished') {
      const pIdx = postRacePodiumMap[sIdx];
      if (pIdx >= 0) revPostRacePodiumSlot(pIdx);
    } else {
      audio.unlock();
      audio.playStartup();
      const _cidS = (CAR_SPECS[selectedCarIdx[sIdx] % CAR_SPECS.length] || {}).id || '';
      setTimeout(() => audio.playBackfire(sIdx, 0.95, _cidS), 220);
      ps5SlotRevTimer[sIdx] = 1.15;
      showroom.triggerRev(gameState === 'showoff' ? sIdx : (gameMode === 'single' ? 0 : sIdx));
      if (gameState === 'showoff') syncShowoffStage(false);
    }
  } else if (action === 'lights') {
    ps5SlotLights[sIdx] = !ps5SlotLights[sIdx];
    audio.playUiClick();
    if (gameState === 'showoff') {
      showroom.setSlotLights(sIdx, ps5SlotLights[sIdx]);
      renderShowoffCards();
    } else if (gameState === 'finished') {
      const pIdx = postRacePodiumMap[sIdx];
      if (pIdx >= 0) showroom.setSlotLights(pIdx, ps5SlotLights[sIdx]);
      renderPostRaceStageCards();
    } else {
      showroom.setLightsOn(ps5SlotLights[sIdx]);
    }
    broadcastPS5State();
  } else if (action === 'neon') {
    const spec = CAR_SPECS[selectedCarIdx[sIdx] % CAR_SPECS.length];
    const keys = Object.keys(UNDERGLOW_COLORS);
    const cur = progression.getCustomization(spec.id).underglowId || 'off';
    const next = keys[(keys.indexOf(cur) + 1) % keys.length];
    progression.setCustomization(spec.id, { underglowId: next });
    audio.playUiClick();
    if (gameState === 'finished') syncPostRaceStage(false);
    else syncShowroom();
    broadcastPS5State();
  } else if (action === 'toggleBoard') {
    if (gameState === 'finished') {
      audio.playUiClick();
      setPostRaceStageOnly(!postRaceStageOnly);
      broadcastPS5State();
    }
  } else if (action === 'paint') {
    const spec = CAR_SPECS[selectedCarIdx[sIdx] % CAR_SPECS.length];
    const opts = spec.paintOptions || [];
    if (opts.length) {
      const curIdx = progression.getCustomization(spec.id).paintIdx || 0;
      const nextIdx = (curIdx + 1) % opts.length;
      selectedPaintIdx[sIdx] = nextIdx;
      progression.setCustomization(spec.id, { paintIdx: nextIdx });
      audio.playUiClick();
      syncShowroom();
      broadcastPS5State();
    }
  } else if (action === 'ready') {
    ps5SlotReady[sIdx] = !ps5SlotReady[sIdx];
    if (ps5SlotReady[sIdx]) audio.playAchievementChime();
    else audio.playUiClick();
    if (ps5Host) updatePS5HostSlotsUI(ps5Host.slots);
    if (gameState === 'showoff') syncShowoffStage(false);
    updateStartButtonsUI();
    broadcastPS5State();
    const gate = getPS5ReadyGate();
    if (gate.active && gate.allReady) {
      hud.showToast(`ALL ${gate.requiredCount}/${gate.requiredCount} READY!`, 'Host can now press START RACE');
    }
  } else if (action === 'pause') {
    if (gameState === 'racing' || gameState === 'countdown' || gameState === 'paused') {
      togglePause();
    }
  } else if (action === 'menu') {
    document.getElementById('ps5-showoff-hud')?.classList.add('hidden');
    ps5Modal?.classList.add('hidden');
    goToMenu();
  } else if (action === 'cam') {
    if (gameState === 'showoff' || gameState === 'finished') {
      const order = ['front', 'rear', 'wide'];
      const labels = { front: 'FRONT LINEUP', rear: 'REAR EXHAUST FLAMES', wide: 'WIDE OVERVIEW' };
      const nextAngle = order[(order.indexOf(showroom.showoffAngle || 'front') + 1) % order.length];
      showroom.setShowoffAngle(nextAngle);
      if (gameState === 'finished') syncWinnerAngleButtons(nextAngle);
      else syncShowoffAngleButtons(nextAngle);
      audio.playUiClick();
      hud.showToast('SHOW-OFF CAMERA', labels[nextAngle]);
    } else {
      cycleCameraForSlot(sIdx);
    }
  } else if (action === 'shiftUp') {
    shiftUpForSlot(sIdx);
  } else if (action === 'shiftDown') {
    shiftDownForSlot(sIdx);
  } else if (action === 'carPrev' || action === 'carNext') {
    const dir = action === 'carNext' ? 1 : -1;
    const len = CAR_SPECS.length;
    selectedCarIdx[sIdx] = (selectedCarIdx[sIdx] + dir + len) % len;
    audio.playUiClick();
    syncShowroom();
    broadcastPS5State();
  } else if (action === 'trackPrev' || action === 'trackNext') {
    const keys = Object.keys(TRACK_PRESETS);
    const cur = keys.indexOf(currentTrackPreset.id);
    const next = keys[(cur + (action === 'trackNext' ? 1 : -1) + keys.length) % keys.length];
    audio.playUiClick();
    applyTrackAndWeather(next, currentWeatherPreset.id);
    if (gameState === 'showoff') renderShowoffCards();
    broadcastPS5State();
  } else if (action === 'modeToggle') {
    const next = (humanPlayers % 4) + 1;
    applyPlayerCount(next);
    broadcastPS5State();
  }
}

function initPS5HostUI() {
  const btnOpen = document.getElementById('btn-play-ps5');
  const recHost = document.getElementById('ps5-rec-host');
  const recCtrl = document.getElementById('ps5-rec-ctrl');
  const badge = document.getElementById('ps5-btn-badge');

  // Show smart role suggestion without blocking either choice on any device
  if (isSmallMobile) {
    recHost?.classList.add('hidden');
    recCtrl?.classList.remove('hidden');
    if (badge) badge.textContent = 'CONTROLLER OR HOST';
  } else {
    recHost?.classList.remove('hidden');
    recCtrl?.classList.add('hidden');
  }

  const openModal = (showHostDirectly = false) => {
    ps5Modal?.classList.remove('hidden');
    ps5RoleView?.classList.toggle('hidden', showHostDirectly);
    ps5HostView?.classList.toggle('hidden', !showHostDirectly);
  };

  btnOpen?.addEventListener('click', () => {
    audio.unlock();
    audio.playUiClick();
    openModal(!!(ps5Host && ps5Host.active));
  });
  ps5HostPill?.addEventListener('click', () => {
    audio.playUiClick();
    openModal(true);
  });
  document.getElementById('btn-ps5-modal-close')?.addEventListener('click', () => {
    ps5Modal?.classList.add('hidden');
  });

  // Start Host Screen Mode
  document.getElementById('btn-ps5-choose-host')?.addEventListener('click', async () => {
    audio.unlock();
    audio.playUiClick();
    ps5RoleView?.classList.add('hidden');
    ps5HostView?.classList.remove('hidden');

    if (!ps5Host) {
      ps5Host = new PS5Host();
      ps5Host.setMaxSlots(humanPlayers);
      ps5PrevConnCount = 0;
      ps5Host.onInput = (slot, st) => input.setRemoteInput(slot, st);
      ps5Host.onAction = (slot, act, p) => handlePS5Action(slot, act, p);
      ps5Host.onStatusChange = (st) => {
        if (!ps5HostStatusEl) return;
        if (st === 'online') {
          ps5HostStatusEl.textContent = 'ONLINE · READY';
          ps5HostStatusEl.classList.add('online');
        } else if (st === 'local-only') {
          ps5HostStatusEl.textContent = 'SAME-DEVICE ONLY';
          ps5HostStatusEl.classList.remove('online');
        } else if (st === 'connecting') {
          ps5HostStatusEl.textContent = 'CONNECTING...';
          ps5HostStatusEl.classList.remove('online');
        } else {
          ps5HostStatusEl.textContent = 'OFFLINE';
          ps5HostStatusEl.classList.remove('online');
        }
      };
      ps5Host.onSlotsChange = (slots) => {
        updatePS5HostSlotsUI(slots);
        const cnt = slots.slice(0, humanPlayers).filter(Boolean).length;
        if (cnt > ps5PrevConnCount) {
          audio.playAchievementChime();
          const newest = [...slots.slice(0, humanPlayers)].filter(Boolean).pop();
          if (cnt === humanPlayers && gameState === 'menu') {
            enterShowoffStage();
            hud.showToast(`ALL ${humanPlayers} CONNECTED`, 'SHOW-OFF STAGE LIVE!');
          } else {
            hud.showToast('CONTROLLER CONNECTED', newest ? `${newest.name} (${cnt}/${humanPlayers})` : `${cnt}/${humanPlayers} Connected`);
          }
          broadcastPS5State();
        } else if (cnt < ps5PrevConnCount) {
          hud.showToast('CONTROLLER LEFT', `${cnt}/${humanPlayers} Connected`);
          if (gameState === 'showoff') renderShowoffCards();
          broadcastPS5State();
        }
        ps5PrevConnCount = cnt;
      };
    } else {
      ps5Host.setMaxSlots(humanPlayers);
    }

    if (ps5RoomCodeEl) ps5RoomCodeEl.textContent = '....';
    if (ps5QrBox) ps5QrBox.innerHTML = '';
    const info = await ps5Host.start();
    if (!info) return;
    if (ps5RoomCodeEl) ps5RoomCodeEl.textContent = info.code;
    if (ps5QrBox) {
      try {
        ps5QrBox.innerHTML = renderQrToSvg(info.joinUrl, { size: 188, margin: 3 });
      } catch {}
    }
    ps5HostPill?.classList.remove('hidden');
    updatePS5HostSlotsUI(ps5Host.slots);
    updateTouchVisibility();
    broadcastPS5State();
  });

  // Switch this device into Phone Controller Mode
  document.getElementById('btn-ps5-choose-controller')?.addEventListener('click', () => {
    audio.unlock();
    audio.playUiClick();
    ps5Modal?.classList.add('hidden');
    ps5ControllerActive = true;
    audio.releaseAllLobbyRevs();
  showroom.setActive(false);
  bpHeadlightsOn = true;
  syncBpHeadlightBtn();
    startScreen.classList.add('hidden');
    if (!ps5ControllerUI) {
      ps5ControllerUI = new PS5ControllerUI({
        standalone: false,
        onExit: () => {
          ps5ControllerActive = false;
          startScreen.classList.remove('hidden');
          showroom.setActive(true);
          syncShowroom();
        },
      });
    }
    ps5ControllerUI.open({ autoConnect: false });
  });

  // Copy Join Link
  ps5CopyBtn?.addEventListener('click', async () => {
    if (!ps5Host || !ps5Host.joinUrl) return;
    try {
      await navigator.clipboard.writeText(ps5Host.joinUrl);
      ps5CopyBtn.textContent = 'COPIED!';
      setTimeout(() => { if (ps5CopyBtn) ps5CopyBtn.textContent = 'COPY JOIN LINK'; }, 1600);
    } catch {
      hud.showToast('JOIN LINK', ps5Host.joinUrl);
    }
  });

  document.getElementById('btn-ps5-host-fs')?.addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  });

  document.querySelectorAll('[data-ps5-players]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyPlayerCount(Number(btn.dataset.ps5Players));
      broadcastPS5State();
    });
  });

  document.querySelectorAll('.ps5-kick-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slot = Number(btn.dataset.kick);
      if (ps5Host) ps5Host.kickSlot(slot);
    });
  });

  document.getElementById('btn-ps5-host-showoff')?.addEventListener('click', () => {
    audio.playUiClick();
    enterShowoffStage();
  });
  document.getElementById('btn-so-back')?.addEventListener('click', () => {
    audio.playUiClick();
    exitShowoffStage();
  });
  document.getElementById('btn-so-start')?.addEventListener('click', () => {
    startRace();
  });
  document.querySelectorAll('[data-so-angle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.playUiClick();
      const angle = showroom.setShowoffAngle(btn.dataset.soAngle);
      syncShowoffAngleButtons(angle);
    });
  });
  document.getElementById('btn-so-qr')?.addEventListener('click', () => {
    audio.playUiClick();
    openModal(true);
  });
  document.getElementById('btn-so-neon')?.addEventListener('click', () => {
    audio.playUiClick();
    showroom.setMood(showroom.mood === 'neon' ? 'studio' : 'neon');
  });
  document.getElementById('btn-so-lights-all')?.addEventListener('click', () => {
    audio.playUiClick();
    const anyOff = ps5SlotLights.some((v) => !v);
    for (let i = 0; i < 4; i++) {
      ps5SlotLights[i] = anyOff;
      showroom.setSlotLights(i, anyOff);
    }
    renderShowoffCards();
    broadcastPS5State();
  });
  document.getElementById('btn-so-rev-all')?.addEventListener('click', () => {
    audio.unlock();
    audio.playStartup();
    for (let i = 0; i < 4; i++) {
      ps5SlotRevTimer[i] = 1.15;
      showroom.triggerRev(i);
      const _soCid = (CAR_SPECS[selectedCarIdx[i] % CAR_SPECS.length] || {}).id || '';
      setTimeout(() => audio.playBackfire(i, 0.85, _soCid), 140 + i * 95);
    }
    syncShowoffStage(false);
  });

  document.getElementById('btn-ps5-host-garage')?.addEventListener('click', () => {
    ps5Modal?.classList.add('hidden');
  });
  document.getElementById('btn-ps5-host-start')?.addEventListener('click', () => {
    if (gameState === 'menu') {
      audio.playUiClick();
      enterShowoffStage();
    } else {
      startRace();
    }
  });
  document.getElementById('btn-ps5-host-stop')?.addEventListener('click', () => {
    if (ps5Host) ps5Host.stop();
    ps5PrevConnCount = 0;
    for (let i = 0; i < 4; i++) {
      ps5SlotReady[i] = false;
      ps5SlotRevTimer[i] = 0;
    }
    input.clearRemote();
    ps5HostPill?.classList.add('hidden');
    ps5Modal?.classList.add('hidden');
    if (gameState === 'showoff') exitShowoffStage();
    updateStartButtonsUI();
    updateTouchVisibility();
  });
}

// Auto-detect optimal graphics tier for THIS hardware (old PC, phone, tablet, or gaming rig!)
const defaultQuality = detectRecommendedQuality();
applyQuality(defaultQuality);
applySplitLayout('vertical');
applyLaps(totalLaps);
applyTrackAndWeather('coastal', 'auto');
syncSettingsUI();
initPS5HostUI();
showroom.setActive(true);
if (isSmallMobile) {
  applyPlayerCount(1);
} else {
  applyPlayerCount(humanPlayers);
}
updateTouchVisibility();
updateKeyHints();
showroom.render(0.016);
window.__hideBootLoader?.();
requestAnimationFrame(animate);

// Admin-only Custom Showroom Interior & Ambient Lighting
// Special in-race Headlight Switch (ONLY visible on Blackpine Hollow, default ON, hotkey H)
let bpHeadlightsOn = true;
const bpLightBtn = document.createElement('button');
bpLightBtn.id = 'btn-bp-headlights';
bpLightBtn.type = 'button';
bpLightBtn.textContent = '💡 LIGHTS ON [H]';
Object.assign(bpLightBtn.style, {
  position: 'fixed',
  top: '16px',
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: '60',
  padding: '8px 16px',
  borderRadius: '999px',
  border: '1px solid rgba(251, 191, 36, 0.72)',
  background: 'rgba(18, 22, 28, 0.88)',
  color: '#fde68a',
  fontSize: '12px',
  fontWeight: '800',
  letterSpacing: '0.08em',
  cursor: 'pointer',
  display: 'none',
  boxShadow: '0 0 18px rgba(245, 158, 11, 0.42)',
});
document.body.appendChild(bpLightBtn);

function syncBpHeadlightBtn(forceHide = false) {
  const show = !forceHide && currentTrackPreset?.id === 'blackpine' && (gameState === 'racing' || gameState === 'countdown');
  bpLightBtn.style.display = show ? 'inline-flex' : 'none';
  bpLightBtn.textContent = bpHeadlightsOn ? '💡 LIGHTS ON [H]' : '🌑 LIGHTS OFF [H]';
  bpLightBtn.style.borderColor = bpHeadlightsOn ? 'rgba(251, 191, 36, 0.78)' : 'rgba(148, 163, 184, 0.4)';
  bpLightBtn.style.color = bpHeadlightsOn ? '#fde68a' : '#94a3b8';
  bpLightBtn.style.boxShadow = bpHeadlightsOn ? '0 0 18px rgba(245, 158, 11, 0.45)' : 'none';
}

function toggleBpHeadlights() {
  if (currentTrackPreset?.id !== 'blackpine') return;
  bpHeadlightsOn = !bpHeadlightsOn;
  audio.playUiClick();
  carModels.forEach((m) => m.setHeadlightsOn?.(bpHeadlightsOn));
  syncBpHeadlightBtn();
}

bpLightBtn.addEventListener('click', toggleBpHeadlights);
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyH' && !e.repeat && currentTrackPreset?.id === 'blackpine' && (gameState === 'racing' || gameState === 'countdown')) {
    toggleBpHeadlights();
  }
});

initAdminShowroomLights(({ presetId, color, brightness }) => {
  const pr = SHOWROOM_LIGHT_PRESETS.find((x) => x.id === presetId);
  const keyHex = pr ? pr.key : color;
  const hemiHex = pr ? pr.hemi : color;
  const accentHex = pr ? pr.accent : color;

  // Update race scene lights
  hemiLight.color.set(hemiHex);
  hemiLight.intensity = brightness * 0.95;
  fillLight.color.set(keyHex);
  fillLight.intensity = brightness * 0.65;

  // Update the actual LOBBY SHOWROOM stage lights!
  if (showroom && showroom.scene) {
    let idx = 0;
    showroom.scene.traverse((obj) => {
      if (!obj.isLight) return;
      if (obj.isHemisphereLight || obj.isAmbientLight) {
        obj.color.set(hemiHex);
        obj.intensity = Math.max(0.25, brightness * 0.9);
      } else {
        obj.color.set(idx % 2 === 0 ? keyHex : accentHex);
        obj.intensity = Math.max(0.35, brightness * (obj.isSpotLight || obj.isPointLight ? 3.2 : 1.65));
        idx++;
      }
    });
    if (showroom.heroRingMat) {
      showroom.heroRingMat.color.set(accentHex);
    }
    if (showroom.sweepSpotL && showroom.sweepSpotR) {
      showroom.sweepSpotL.color.set(accentHex);
      showroom.sweepSpotR.color.set(keyHex);
      showroom.sweepSpotL.intensity = Math.max(8, brightness * 18.0);
      showroom.sweepSpotR.intensity = Math.max(8, brightness * 16.0);
    }
    // Also tint showroom fog & background slightly so neon/crimson/blue presets glow dramatically
    if (showroom.scene.fog) showroom.scene.fog.color.set(keyHex).multiplyScalar(0.14);
    if (showroom.scene.background && showroom.scene.background.isColor) {
      showroom.scene.background.set(keyHex).multiplyScalar(0.08);
    }
  }
});
