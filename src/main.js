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
import { CarPreview } from './carPreview.js';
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

// --- Game State ---
let gameState = 'menu'; // 'menu' | 'countdown' | 'racing' | 'paused' | 'finished'
let gameMode = 'multi'; // 'single' | 'multi'
let npcDifficulty = NPC_DIFFICULTIES.medium;
let npcCount = 3;
let currentQuality = QUALITY_PRESETS.high;
let currentTrackPreset = TRACK_PRESETS.coastal;
let currentWeatherPreset = WEATHER_PRESETS.sunny;
let selectedCarIdx = [0, 1];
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
  antialias: false, // Post-process sharpens cleanly in HDR pipeline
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
    const carIdx = isHuman ? selectedCarIdx[slot] : ((selectedCarIdx[0] + slot) % CAR_SPECS.length);
    const style = NPC_STYLES[slot % NPC_STYLES.length];
    const baseSpec = CAR_SPECS[carIdx];
    const label = isHuman ? (playerNames[slot] || `PLAYER ${slot + 1}`) : NPC_NAMES[(slot - 1) % NPC_NAMES.length];
    const spec = { ...baseSpec, driverLabel: label, number: isHuman ? baseSpec.number : String(10 + slot * 7) };

    const model = buildCarModel(spec, textures, { csm });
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
        m.root.add(glbRoot);
      });
    }

    carModels.push(model);
    carPhysics.push(phys);
    aiDrivers.push(isHuman ? null : new AIDriver(phys, track, { difficulty: npcDifficulty, style, name: label }));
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

// Sync initial car transforms before first CubeCamera capture
function syncCarTransforms() {
  const upWorld = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < carPhysics.length; i++) {
    const p = carPhysics[i];
    const m = carModels[i];
    if (!p || !m) continue;
    m.root.position.set(p.x, p.y - 0.02, p.z);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(upWorld, p.yaw);
    const qTilt = new THREE.Quaternion().setFromUnitVectors(upWorld, p.trackNormal);
    m.root.quaternion.multiplyQuaternions(qTilt, qYaw);
  }
}
rebuildCars();

// Capture initial environment cubemap so cars gleam immediately on frame 1!
function updateDynamicReflections(focusIndex = 0) {
  const target = carPhysics[focusIndex];
  cubeCamera.position.set(target.x, target.y + 2.1, target.z);
  carModels[0].root.visible = false;
  carModels[1].root.visible = false;
  smoke.mesh.visible = false;
  // Hide all objects sampling cubeRT.texture during CubeCamera pass so there is ZERO WebGL feedback loop!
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
  carModels[0].root.visible = true;
  carModels[1].root.visible = true;
  smoke.mesh.visible = true;
}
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

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatioCap));
  renderer.setSize(window.innerWidth, window.innerHeight);

  // Update CSM shadow map resolution gracefully
  for (const light of csm.lights) {
    if (light.shadow.mapSize.x !== q.shadowMapSize) {
      light.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      if (light.shadow.map) {
        light.shadow.map.dispose();
        light.shadow.map = null;
      }
    }
  }

  track.updateQuality(q);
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
  sky.uniforms.uSunDir.value.copy(newSun);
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

  document.querySelectorAll('[data-track]').forEach((b) => b.classList.toggle('active', b.dataset.track === currentTrackPreset.id));
  document.querySelectorAll('[data-weather]').forEach((b) => b.classList.toggle('active', b.dataset.weather === currentWeatherPreset.id));
  updateSetupSummary();
}

// --- Live Interactive 3D Car Selection Previews ---
const carPreviews = [
  new CarPreview(document.getElementById('p1-preview-canvas'), textures, cubeRT.texture),
  new CarPreview(document.getElementById('p2-preview-canvas'), textures, cubeRT.texture),
];
carPreviews[0].setAccentColor('#ff3b30');
carPreviews[1].setAccentColor('#00a2ff');

function updatePreviewMeta(p, spec) {
  const badge = document.getElementById(`p${p + 1}-car-badge`);
  const full = document.getElementById(`p${p + 1}-car-fullname`);
  const stats = document.getElementById(`p${p + 1}-car-stats`);
  if (badge) badge.textContent = spec.classLabel;
  if (full) full.textContent = `${spec.name} · #${spec.number}`;
  if (stats && spec.stats) {
    const kmh = Math.round(((spec.physics && spec.physics.maxSpeed) || 76) * 4.0);
    stats.innerHTML =
      `<div class="pstat-row"><span>TOP SPEED</span><div class="pstat-bar"><div class="pstat-fill" style="width:${spec.stats.speed}%"></div></div><span class="pstat-val">${kmh} km/h</span></div>` +
      `<div class="pstat-row"><span>ACCEL</span><div class="pstat-bar"><div class="pstat-fill" style="width:${spec.stats.accel}%"></div></div><span class="pstat-val">${spec.stats.accel}</span></div>` +
      `<div class="pstat-row"><span>GRIP</span><div class="pstat-bar"><div class="pstat-fill" style="width:${spec.stats.grip}%"></div></div><span class="pstat-val">${spec.stats.grip}</span></div>`;
  }
  carPreviews[p].setCar(spec);
}

function updateSetupSummary() {
  const el = document.getElementById('setup-summary');
  if (!el) return;
  const modeTxt = gameMode === 'single' ? `1P vs ${npcCount} AI (${npcDifficulty.label})` : '2P Split';
  el.textContent = `${modeTxt} · ${currentTrackPreset.label} · ${currentWeatherPreset.label} · ${totalLaps} Laps`;
}

function renderCarPickers() {
  for (let p = 0; p < 2; p++) {
    const el = document.getElementById(`p${p + 1}-car-picker`);
    if (!el) continue;
    el.innerHTML = '';
    CAR_SPECS.forEach((spec, idx) => {
      const btn = document.createElement('button');
      btn.className = `car-btn${selectedCarIdx[p] === idx ? ' active' : ''}`;
      const sw = '#' + spec.paintColor.toString(16).padStart(6, '0');
      btn.innerHTML = `<span class="car-swatch" style="background:linear-gradient(135deg,${sw},${spec.accent});"></span><span class="c-cls">${spec.classLabel}</span>${spec.shortName}`;
      btn.addEventListener('click', () => {
        selectedCarIdx[p] = idx;
        renderCarPickers();
        rebuildCars();
      });
      el.appendChild(btn);
    });
    updatePreviewMeta(p, CAR_SPECS[selectedCarIdx[p]]);
  }
}

function updateKeyHints() {
  for (let p = 0; p < 2; p++) {
    const b = input.bindings[p];
    const hint = document.getElementById(`p${p + 1}-key-hint`);
    if (hint) {
      hint.textContent = `${formatKeyCode(b.throttle)}${formatKeyCode(b.left)}${formatKeyCode(b.brake)}${formatKeyCode(b.right)} · ${formatKeyCode(b.handbrake)} Drift · ${formatKeyCode(b.turbo)} Turbo`;
    }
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
  const p2Card = document.getElementById('p2-setup-card');
  const grid = document.getElementById('players-setup-grid');
  if (p2Card) p2Card.classList.toggle('hidden', isSingle);
  if (grid) grid.classList.toggle('single-grid', isSingle);
  hudLayer.classList.toggle('single', isSingle);
  updateSetupSummary();
  rebuildCars();
}

function startRace() {
  audio.unlock();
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
  updateDynamicReflections(0);
}

function togglePause() {
  if (gameState === 'racing' || gameState === 'countdown') {
    gameState = 'paused';
    pauseScreen.classList.remove('hidden');
    audio.update(carPhysics, false);
  } else if (gameState === 'paused') {
    gameState = countdownTimer > 0 ? 'countdown' : 'racing';
    pauseScreen.classList.add('hidden');
  }
}

function goToMenu() {
  gameState = 'menu';
  resetRaceState();
  startScreen.classList.remove('hidden');
  pauseScreen.classList.add('hidden');
  winnerScreen.classList.add('hidden');
  hudLayer.classList.add('hidden');
  splitDivider.classList.add('hidden');
  hud.setCountdown('');
  audio.update(carPhysics, false);
}

function showWinnerScreen(winIdx) {
  winnerIndex = winIdx;
  gameState = 'finished';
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
    if (gameMode === 'single') rebuildCars();
  });
});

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
});

const volSlider = document.getElementById('volume-slider');
if (volSlider) {
  volSlider.addEventListener('input', () => {
    audio.unlock();
    audio.setVolume(Number(volSlider.value) / 100);
  });
}

window.addEventListener('resize', () => {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, currentQuality.pixelRatioCap));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Main Loop ---
let prevNow = performance.now();
const simTimeStart = prevNow;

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
    const mx = (carPhysics[0].x + carPhysics[1].x) * 0.5;
    const my = (carPhysics[0].y + carPhysics[1].y) * 0.5;
    const mz = (carPhysics[0].z + carPhysics[1].z) * 0.5;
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
        track.setStartLights(Math.min(5, redCount), false);
        hud.setCountdown(String(step));
        audio.playBeep(440, 0.16, 0.24);
      } else if (step <= 0) {
        track.setStartLights(5, true);
        hud.setCountdown('GO!', 'go');
        audio.playBeep(880, 0.38, 0.28);
        gameState = 'racing';
        setTimeout(() => {
          if (gameState === 'racing') hud.setCountdown('');
        }, 700);
      }
    }
    // Let players rev slightly in place with exhaust wisps!
    for (let i = 0; i < 2; i++) {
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

  // Throttled Dynamic CubeCamera Reflections (alternates near P1 and P2!)
  if (frameCount % currentQuality.dynamicEnvInterval === 0 && gameState !== 'paused') {
    const focusIdx = Math.floor(frameCount / currentQuality.dynamicEnvInterval) % 2;
    updateDynamicReflections(focusIdx);
  }

  // Collect hot exhaust world positions for Heat Haze Distortion
  const exhaustInfos = [0, 1].map((i) => ({
    pos: carModels[i].getExhaustWorldCenter(),
    intensity: 0.42 + carPhysics[i].rpmNormalized * 0.58,
  }));

  // Compute BOTH CSS logical dimensions (for setViewport/setScissor) and physical buffer dimensions (for RT scaling)
  const cssW = window.innerWidth;
  const cssH = window.innerHeight;
  const drawSize = new THREE.Vector2();
  renderer.getDrawingBufferSize(drawSize);
  const fullW = Math.floor(drawSize.x);
  const fullH = Math.floor(drawSize.y);

  // --- Render Path ---
  if (gameState === 'menu') {
    carPreviews[0].active = true;
    carPreviews[1].active = (gameMode === 'multi');
    carPreviews[0].update(dt);
    if (gameMode === 'multi') carPreviews[1].update(dt);
    // Frame both gleaming supercars & VALE DEL LAGO gantry right in the open upper 58% above the bottom start bar
    const midX = (carPhysics[0].x + carPhysics[1].x) * 0.5;
    const midY = (carPhysics[0].y + carPhysics[1].y) * 0.5;
    const midZ = (carPhysics[0].z + carPhysics[1].z) * 0.5;
    const aspect = cssW / Math.max(1, cssH);
    heroCam.aspect = aspect;
    heroCam.updateProjectionMatrix();
    const sway = Math.sin(elapsed * 0.25) * 1.4;
    heroCam.position.set(midX - 10.6, midY + 2.95 + Math.sin(elapsed * 0.4) * 0.22, midZ + 4.4 + sway);
    heroCam.lookAt(midX + 4.2, midY - 1.55, midZ - 0.3);

    sky.mesh.position.copy(heroCam.position);
    csm.camera = heroCam;
    csm.update();

    postFX.renderViewport({
      vpIndex: 0,
      scene,
      camera: heroCam,
      dynamicMeshes: allVelocityMeshes,
      exhaustWorldPositions: exhaustInfos,
      screenRect: { x: 0, y: 0, w: fullW, h: fullH, cssX: 0, cssY: 0, cssW, cssH },
      quality: currentQuality,
      time: elapsed,
      cameraSpeedNorm: 0,
    });
  } else if (gameMode === 'single') {
    // SINGLE-PLAYER FULL-SCREEN VIEW!
    const aspect = cssW / Math.max(1, cssH);
    const rig = camRigs[0];
    if (gameState === 'finished') {
      rig.updateOrbit(
        new THREE.Vector3(carPhysics[0].x, carPhysics[0].y, carPhysics[0].z),
        elapsed, 9.5, 2.9, 0.42, aspect, 0
      );
    } else {
      rig.updateFollow(carPhysics[0], gameState === 'paused' ? 0 : dt, aspect);
    }
    sky.mesh.position.copy(rig.camera.position);
    csm.camera = rig.camera;
    csm.update();

    postFX.renderViewport({
      vpIndex: 0,
      scene,
      camera: rig.camera,
      dynamicMeshes: allVelocityMeshes,
      exhaustWorldPositions: exhaustInfos,
      screenRect: { x: 0, y: 0, w: fullW, h: fullH, cssX: 0, cssY: 0, cssW, cssH },
      quality: currentQuality,
      time: elapsed,
      cameraSpeedNorm: Math.min(1, Math.abs(carPhysics[0].speed) / 72),
    });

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
      // Player 1 on top, Player 2 on bottom (WebGL Y=0 is bottom!)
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
        rig.updateOrbit(
          new THREE.Vector3(carPhysics[i].x, carPhysics[i].y, carPhysics[i].z),
          elapsed,
          9.5,
          2.9,
          0.42,
          aspect,
          0
        );
      } else {
        rig.updateFollow(carPhysics[i], gameState === 'paused' ? 0 : dt, aspect);
      }

      sky.mesh.position.copy(rig.camera.position);

      // Update CSM per viewport on High/Ultra, or once on frame for Low/Medium!
      csm.camera = rig.camera;
      if (i === 0 || currentQuality.shadowUpdateEveryFrame) {
        csm.update();
      }

      postFX.renderViewport({
        vpIndex: i,
        scene,
        camera: rig.camera,
        dynamicMeshes: allVelocityMeshes,
        exhaustWorldPositions: exhaustInfos,
        screenRect: r,
        quality: currentQuality,
        time: elapsed,
        cameraSpeedNorm: Math.min(1, Math.abs(carPhysics[i].speed) / 72),
      });
    }

    // Update live HUD
    hud.update(carPhysics, raceTime, displayFps, currentQuality.label, totalLaps, 2);
  }
}

// Start with balanced high quality and side-by-side split-screen
applyQuality('high');
applySplitLayout('vertical');
applyLaps(totalLaps);
applyTrackAndWeather('coastal', 'sunny');
renderCarPickers();
updateKeyHints();
requestAnimationFrame(animate);
