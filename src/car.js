import * as THREE from 'three';
import { RoundedBoxGeometry } from '../vendor/addons/geometries/RoundedBoxGeometry.js';
import { createClearcoatFlakeMaterial } from './shaders/carPaint.js';
import { PAINT_FINISHES } from './config.js';
import {
  createLoftedBody,
  createGreenhouse,
  createWheelWellLiners,
  createRealisticWheel,
} from './carGeometry.js';

/**
 * Shared automotive interior cockpit (dashboard cowl, twin racing buckets,
 * rotating steering wheel, and toggleable helmeted driver).
 */
function buildCockpitInterior(spec, mats, cfg) {
  const group = new THREE.Group();
  const seatZ = cfg.seatZ ?? -0.18;
  const floorY = cfg.floorY ?? 0.36;
  const dashZ = cfg.dashZ ?? 0.56;
  const dashY = cfg.dashY ?? 0.80;

  const tub = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.08, 1.35), mats.interiorMat);
  tub.position.set(0, floorY, seatZ + 0.25);
  group.add(tub);

  const consoleTunnel = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.26, 1.15, 2, 0.04), mats.interiorMat);
  consoleTunnel.position.set(0, floorY + 0.14, seatZ + 0.25);
  group.add(consoleTunnel);

  const dash = new THREE.Mesh(new RoundedBoxGeometry(1.28, 0.20, 0.38, 2, 0.05), mats.interiorMat);
  dash.position.set(0, dashY, dashZ);
  group.add(dash);

  const binnacle = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.10, 0.22, 2, 0.03), mats.trimMat);
  binnacle.position.set(0.32, dashY + 0.12, dashZ - 0.04);
  group.add(binnacle);

  const screenMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.065), screenMat);
  screen.position.set(0.32, dashY + 0.11, dashZ - 0.155);
  screen.rotation.y = Math.PI;
  group.add(screen);

  for (const sx of [-0.32, 0.32]) {
    const cushion = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.09, 0.42, 2, 0.03), mats.interiorMat);
    cushion.position.set(sx, floorY + 0.08, seatZ + 0.06);
    group.add(cushion);

    const backrest = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.54, 0.09, 2, 0.035), mats.interiorMat);
    backrest.position.set(sx, floorY + 0.36, seatZ - 0.15);
    backrest.rotation.x = -0.24;
    group.add(backrest);

    const headrest = new THREE.Mesh(new RoundedBoxGeometry(0.20, 0.18, 0.08, 2, 0.03), mats.trimMat);
    headrest.position.set(sx, floorY + 0.67, seatZ - 0.22);
    headrest.rotation.x = -0.18;
    group.add(headrest);
  }

  const wheelRim = new THREE.Group();
  wheelRim.position.set(0.32, dashY + 0.02, dashZ - 0.28);
  wheelRim.rotation.x = -0.32;
  const rimTorus = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.017, 8, 20), mats.trimMat);
  wheelRim.add(rimTorus);
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.105, 0.014), mats.chromeMat);
    const a = (i / 3) * Math.PI * 2 + Math.PI;
    sp.position.set(Math.sin(a) * 0.052, Math.cos(a) * 0.052, 0);
    sp.rotation.z = -a;
    wheelRim.add(sp);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.035, 12).rotateX(Math.PI / 2), mats.trimMat);
  wheelRim.add(hub);
  group.add(wheelRim);

  const driverGroup = new THREE.Group();
  driverGroup.position.set(0.32, floorY + 0.16, seatZ + 0.02);

  const suitMat = new THREE.MeshStandardMaterial({ color: spec.suitColor || 0x22262f, roughness: 0.78 });
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: spec.helmetColor || 0xf4f0e4,
    roughness: 0.12,
    metalness: 0.25,
    clearcoat: 1.0,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a111a,
    roughness: 0.04,
    metalness: 0.92,
    clearcoat: 1.0,
  });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.22, 4, 8), suitMat);
  torso.position.set(0, 0.16, -0.06);
  torso.rotation.x = -0.18;
  driverGroup.add(torso);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.122, 16, 12), helmetMat);
  helmet.position.set(0, 0.39, -0.03);
  driverGroup.add(helmet);

  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.116, 12, 8, 0, Math.PI, 0.35, 0.72), visorMat);
  visor.position.set(0, 0.39, 0.0);
  driverGroup.add(visor);

  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.26, 3, 6), suitMat);
    arm.position.set(s * 0.135, 0.22, 0.14);
    arm.rotation.x = Math.PI * 0.42;
    arm.rotation.z = s * -0.16;
    driverGroup.add(arm);
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), mats.trimMat);
    glove.position.set(s * 0.11, 0.25, 0.28);
    driverGroup.add(glove);
  }
  group.add(driverGroup);

  return { group, wheelRim, driverGroup };
}

function addCommonTrim(chassis, mats, { mirrorX = 0.92, mirrorY = 0.89, mirrorZ = 0.56, handleY = 0.72, handleZ = -0.18, wiperY = 0.87, wiperZ = 0.86, wiperAngle = -0.82 }) {
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 0.055), mats.trimMat);
    stalk.position.set(side * (mirrorX - 0.04), mirrorY - 0.025, mirrorZ + 0.01);
    stalk.rotation.z = side * 0.24;
    chassis.add(stalk);

    const shell = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.088, 0.14, 3, 0.04), mats.paintMat);
    shell.position.set(side * (mirrorX + 0.08), mirrorY + 0.015, mirrorZ - 0.02);
    shell.rotation.y = side * -0.18;
    shell.castShadow = true;
    chassis.add(shell);

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.062), mats.chromeMat);
    glass.position.set(side * (mirrorX + 0.08), mirrorY + 0.015, mirrorZ - 0.094);
    glass.rotation.y = Math.PI + side * -0.18;
    chassis.add(glass);

    const handle = new THREE.Mesh(new RoundedBoxGeometry(0.024, 0.032, 0.17, 2, 0.01), mats.trimMat);
    handle.position.set(side * (mirrorX + 0.025), handleY, handleZ);
    chassis.add(handle);
  }

  const wipers = [];
  for (const wx of [-0.25, 0.25]) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wiperY, wiperZ);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.42, 0.02), mats.trimMat);
    blade.position.set(0, 0.19, 0.015);
    blade.rotation.x = wiperAngle;
    pivot.add(blade);
    chassis.add(pivot);
    wipers.push(pivot);
  }
  return wipers;
}

function addPlate(chassis, plateTex, y, z, tiltX = 0) {
  if (!plateTex) return;
  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughness: 0.35,
    metalness: 0.15,
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.115), plateMat);
  plate.position.set(0, y, z);
  plate.rotation.y = Math.PI;
  plate.rotation.x = tiltX;
  chassis.add(plate);
}

// =========================================================================
// 1. PORSCHE 911 (992 CARRERA S)
// =========================================================================
function buildPorsche911(chassis, mats, textures, registerMesh) {
  const wheelCoords = [
    { name: 'FL', x: 0.87, y: 0.355, z: 1.24, radius: 0.355, width: 0.26, front: true, side: 1 },
    { name: 'FR', x: -0.87, y: 0.355, z: 1.24, radius: 0.355, width: 0.26, front: true, side: -1 },
    { name: 'RL', x: 0.90, y: 0.375, z: -1.21, radius: 0.375, width: 0.32, front: false, side: 1 },
    { name: 'RR', x: -0.90, y: 0.375, z: -1.21, radius: 0.375, width: 0.32, front: false, side: -1 },
  ];

  const stations = [
    { z: -2.26, profile: [[0, 0.30], [0.68, 0.32], [0.84, 0.56], [0.82, 0.78], [0.56, 0.86], [0, 0.84]] },
    { z: -1.92, profile: [[0, 0.24], [0.86, 0.26], [0.96, 0.58], [0.93, 0.86], [0.68, 0.95], [0, 0.92]] },
    { z: -1.22, profile: [[0, 0.19], [0.90, 0.22], [1.00, 0.58], [0.96, 0.92], [0.74, 0.98], [0, 0.96]] },
    { z: -0.52, profile: [[0, 0.18], [0.84, 0.20], [0.93, 0.55], [0.90, 0.88], [0.68, 0.90], [0, 0.88]] },
    { z:  0.48, profile: [[0, 0.18], [0.84, 0.20], [0.91, 0.54], [0.88, 0.85], [0.64, 0.84], [0, 0.81]] },
    { z:  1.24, profile: [[0, 0.19], [0.86, 0.21], [0.94, 0.52], [0.90, 0.83], [0.58, 0.76], [0, 0.69]] },
    { z:  1.88, profile: [[0, 0.20], [0.82, 0.22], [0.88, 0.44], [0.80, 0.67], [0.52, 0.61], [0, 0.57]] },
    { z:  2.24, profile: [[0, 0.23], [0.66, 0.26], [0.74, 0.39], [0.62, 0.50], [0.36, 0.49], [0, 0.47]] },
  ];

  const bodyGeo = createLoftedBody(stations, {
    subdivisions: 3,
    wheelArches: [
      { zCenter: 1.24, yCenter: 0.355, radius: 0.405, tuck: 0.22, flare: 0.032 },
      { zCenter: -1.21, yCenter: 0.375, radius: 0.425, tuck: 0.22, flare: 0.048 },
    ],
    archLiftIndices: [1, 2],
  });
  chassis.add(registerMesh(new THREE.Mesh(bodyGeo, mats.paintMat)));
  chassis.add(createWheelWellLiners(wheelCoords));

  const canopy = createGreenhouse([
    { z: -1.42, wBot: 0.70, yBot: 0.90, wTop: 0.52, yTop: 0.97, crown: 0.025 },
    { z: -0.78, wBot: 0.75, yBot: 0.88, wTop: 0.56, yTop: 1.19, crown: 0.05 },
    { z: -0.10, wBot: 0.76, yBot: 0.86, wTop: 0.57, yTop: 1.27, crown: 0.055 },
    { z:  0.42, wBot: 0.75, yBot: 0.84, wTop: 0.58, yTop: 1.24, crown: 0.05 },
    { z:  1.00, wBot: 0.72, yBot: 0.79, wTop: 0.62, yTop: 0.82, crown: 0.025 },
  ], {
    glassMat: mats.glassMat,
    pillarMat: mats.trimMat,
    roofMat: mats.paintMat,
    registerMesh,
  });
  chassis.add(canopy);

  for (const side of [-1, 1]) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 1.62), mats.trimMat);
    sill.position.set(side * 0.85, 0.20, 0.01);
    chassis.add(sill);
  }

  for (const side of [-1, 1]) {
    const podGroup = new THREE.Group();
    podGroup.position.set(side * 0.68, 0.685, 1.88);
    podGroup.rotation.set(0.46, side * 0.14, side * -0.16);

    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.155, 0.09, 20), mats.darkChromeMat);
    bezel.scale.set(0.88, 1.0, 1.22);
    podGroup.add(bezel);

    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.142, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), mats.clearLensMat);
    lens.scale.set(0.88, 0.55, 1.22);
    lens.position.y = 0.035;
    podGroup.add(lens);

    for (const [px, pz] of [[-0.048, -0.055], [0.048, -0.055], [-0.048, 0.055], [0.048, 0.055]]) {
      const pip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), mats.headlightMat);
      pip.position.set(px, 0.055, pz);
      podGroup.add(pip);
    }
    const coreProj = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), mats.headlightMat);
    coreProj.position.set(0, 0.045, 0);
    podGroup.add(coreProj);

    chassis.add(podGroup);
  }

  const fCenterInt = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.10), mats.grilleMat);
  fCenterInt.position.set(0, 0.30, 2.21);
  chassis.add(fCenterInt);
  for (const side of [-1, 1]) {
    const fSideInt = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.17, 0.10), mats.grilleMat);
    fSideInt.position.set(side * 0.60, 0.31, 2.15);
    fSideInt.rotation.y = side * 0.24;
    chassis.add(fSideInt);

    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.022, 0.04), mats.trimMat);
    slat.position.set(side * 0.60, 0.31, 2.20);
    slat.rotation.y = side * 0.24;
    chassis.add(slat);

    const drlBar = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.024, 0.03), mats.headlightMat);
    drlBar.position.set(side * 0.59, 0.42, 2.17);
    drlBar.rotation.y = side * 0.24;
    chassis.add(drlBar);
  }

  const fLip = new THREE.Mesh(new RoundedBoxGeometry(1.52, 0.036, 0.32, 2, 0.015), mats.trimMat);
  fLip.position.set(0, 0.215, 2.14);
  chassis.add(fLip);

  // Raised prominent Porsche 911 front fender crests framing the hood!
  for (const side of [-1, 1]) {
    const crest = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.13, 0.86, 3, 0.05), mats.paintMat);
    crest.position.set(side * 0.67, 0.725, 1.44);
    crest.rotation.x = 0.24;
    chassis.add(registerMesh(crest));
  }

  for (let i = -5; i <= 5; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.44), mats.trimMat);
    slat.position.set(i * 0.068, 0.925, -1.62);
    slat.rotation.x = 0.08;
    chassis.add(slat);
  }
  // Signature Porsche 992 vertical twin high-mount decklid brake lights
  for (const bx of [-0.032, 0.032]) {
    const vBrake = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.018, 0.34), mats.haloMat);
    vBrake.position.set(bx, 0.94, -1.60);
    vBrake.rotation.x = 0.08;
    chassis.add(vBrake);
  }

  const lipSpoiler = new THREE.Mesh(new RoundedBoxGeometry(1.36, 0.04, 0.19, 2, 0.018), mats.paintMat);
  lipSpoiler.position.set(0, 0.905, -2.06);
  lipSpoiler.rotation.x = -0.14;
  chassis.add(lipSpoiler);

  const tailBarRecess = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.11, 0.08), mats.trimMat);
  tailBarRecess.position.set(0, 0.695, -2.23);
  chassis.add(tailBarRecess);

  const lightbar = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.036, 0.04), mats.haloMat);
  lightbar.position.set(0, 0.70, -2.275);
  chassis.add(lightbar);

  const rDiff = new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.18, 0.18, 2, 0.03), mats.trimMat);
  rDiff.position.set(0, 0.36, -2.20);
  chassis.add(rDiff);
  addPlate(chassis, textures.licensePlates?.porsche911, 0.49, -2.285);

  const exhaustAnchors = [];
  const turboFlames = [];
  const pipeGeo = new THREE.CylinderGeometry(0.062, 0.068, 0.22, 18);
  pipeGeo.rotateX(Math.PI / 2);
  for (const exX of [-0.42, 0.42]) {
    const pipe = new THREE.Mesh(pipeGeo, mats.chromeMat);
    pipe.scale.set(1.38, 0.88, 1.0);
    pipe.position.set(exX, 0.35, -2.25);
    chassis.add(pipe);

    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.052, 14), mats.exhaustGlowMat);
    glow.scale.set(1.35, 0.85, 1.0);
    glow.position.set(exX, 0.35, -2.362);
    glow.rotation.y = Math.PI;
    chassis.add(glow);

    const fl = new THREE.Mesh(mats.flameConeGeo, mats.flameOuterMat);
    fl.position.set(exX, 0.35, -2.80);
    fl.visible = false;
    chassis.add(fl);
    turboFlames.push(fl);

    const anc = new THREE.Object3D();
    anc.position.set(exX, 0.35, -2.42);
    chassis.add(anc);
    exhaustAnchors.push(anc);
  }

  const cockpit = buildCockpitInterior(mats.spec, mats, { seatZ: -0.14, floorY: 0.34, dashZ: 0.54, dashY: 0.78 });
  chassis.add(cockpit.group);
  const wipers = addCommonTrim(chassis, mats, { mirrorX: 0.89, mirrorY: 0.88, mirrorZ: 0.54, handleY: 0.72, handleZ: -0.16, wiperY: 0.84, wiperZ: 0.90 });

  return { wheelCoords, exhaustAnchors, turboFlames, cockpit, wipers, wheelStyle: 'porsche911' };
}

// =========================================================================
// 2. NISSAN GT-R R35 (2024)
// =========================================================================
function buildNissanGTR(chassis, mats, textures, registerMesh) {
  const wheelCoords = [
    { name: 'FL', x: 0.89, y: 0.365, z: 1.38, radius: 0.365, width: 0.285, front: true, side: 1 },
    { name: 'FR', x: -0.89, y: 0.365, z: 1.38, radius: 0.365, width: 0.285, front: true, side: -1 },
    { name: 'RL', x: 0.90, y: 0.375, z: -1.34, radius: 0.375, width: 0.31, front: false, side: 1 },
    { name: 'RR', x: -0.90, y: 0.375, z: -1.34, radius: 0.375, width: 0.31, front: false, side: -1 },
  ];

  const stations = [
    { z: -2.32, profile: [[0, 0.31], [0.76, 0.33], [0.90, 0.62], [0.88, 0.88], [0.64, 0.96], [0, 0.96]] },
    { z: -1.86, profile: [[0, 0.24], [0.89, 0.26], [0.98, 0.64], [0.95, 0.94], [0.72, 0.98], [0, 0.97]] },
    { z: -1.34, profile: [[0, 0.20], [0.91, 0.22], [1.01, 0.64], [0.96, 0.96], [0.74, 0.98], [0, 0.96]] },
    { z: -0.45, profile: [[0, 0.19], [0.89, 0.21], [0.95, 0.60], [0.92, 0.92], [0.72, 0.93], [0, 0.91]] },
    { z:  0.55, profile: [[0, 0.19], [0.89, 0.21], [0.95, 0.59], [0.92, 0.91], [0.70, 0.92], [0, 0.90]] },
    { z:  1.38, profile: [[0, 0.20], [0.90, 0.22], [0.97, 0.56], [0.93, 0.89], [0.64, 0.88], [0, 0.86]] },
    { z:  2.02, profile: [[0, 0.20], [0.86, 0.22], [0.92, 0.50], [0.86, 0.75], [0.58, 0.76], [0, 0.74]] },
    { z:  2.34, profile: [[0, 0.22], [0.74, 0.24], [0.82, 0.44], [0.74, 0.62], [0.46, 0.64], [0, 0.63]] },
  ];

  const bodyGeo = createLoftedBody(stations, {
    subdivisions: 2,
    wheelArches: [
      { zCenter: 1.38, yCenter: 0.365, radius: 0.415, tuck: 0.22, flare: 0.036 },
      { zCenter: -1.34, yCenter: 0.375, radius: 0.425, tuck: 0.22, flare: 0.038 },
    ],
    archLiftIndices: [1, 2],
  });
  chassis.add(registerMesh(new THREE.Mesh(bodyGeo, mats.paintMat)));
  chassis.add(createWheelWellLiners(wheelCoords));

  const canopy = createGreenhouse([
    { z: -1.48, wBot: 0.74, yBot: 0.94, wTop: 0.58, yTop: 0.98, crown: 0.02 },
    { z: -0.92, wBot: 0.78, yBot: 0.92, wTop: 0.60, yTop: 1.31, crown: 0.038 },
    { z: -0.15, wBot: 0.79, yBot: 0.91, wTop: 0.61, yTop: 1.34, crown: 0.04 },
    { z:  0.40, wBot: 0.78, yBot: 0.90, wTop: 0.61, yTop: 1.32, crown: 0.038 },
    { z:  0.96, wBot: 0.75, yBot: 0.87, wTop: 0.66, yTop: 0.91, crown: 0.02 },
  ], {
    glassMat: mats.glassMat,
    pillarMat: mats.trimMat,
    roofMat: mats.paintMat,
    registerMesh,
  });
  chassis.add(canopy);

  for (const side of [-1, 1]) {
    const duct = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.34), mats.grilleMat);
    duct.position.set(side * 0.34, 0.84, 1.56);
    duct.rotation.x = 0.14;
    duct.rotation.y = side * -0.12;
    chassis.add(duct);

    const fVent = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.10), mats.trimMat);
    fVent.position.set(side * 0.965, 0.64, 0.84);
    chassis.add(fVent);

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.065, 1.88), mats.carbonMat);
    skirt.position.set(side * 0.90, 0.20, 0.02);
    chassis.add(skirt);
  }

  const upperGrille = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.16, 0.08), mats.grilleMat);
  upperGrille.position.set(0, 0.52, 2.31);
  chassis.add(upperGrille);

  const lowerGrille = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.20, 0.09), mats.grilleMat);
  lowerGrille.position.set(0, 0.32, 2.31);
  chassis.add(lowerGrille);

  const vCrossbar = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.048, 0.06), mats.carbonMat);
  vCrossbar.position.set(0, 0.42, 2.345);
  chassis.add(vCrossbar);

  const splitter = new THREE.Mesh(new RoundedBoxGeometry(1.76, 0.042, 0.42, 2, 0.015), mats.carbonMat);
  splitter.position.set(0, 0.205, 2.22);
  chassis.add(splitter);

  // Red NISMO aero pinstripe accents along front chin, side skirts & rear diffuser
  const nismoRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32, metalness: 0.25 });
  const frontPin = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.018, 0.035), nismoRedMat);
  frontPin.position.set(0, 0.205, 2.42);
  chassis.add(frontPin);
  for (const side of [-1, 1]) {
    const sidePin = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.018, 1.84), nismoRedMat);
    sidePin.position.set(side * 0.945, 0.195, 0.02);
    chassis.add(sidePin);
  }
  const rearPin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.018, 0.035), nismoRedMat);
  rearPin.position.set(0, 0.235, -2.365);
  chassis.add(rearPin);

  for (const side of [-1, 1]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(side * 0.66, 0.695, 2.10);
    hlGroup.rotation.set(0.28, side * 0.22, 0);

    const housing = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.12, 0.26, 2, 0.03), mats.darkChromeMat);
    hlGroup.add(housing);

    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.025, 0.04), mats.headlightMat);
    drl.position.set(0, -0.02, 0.125);
    hlGroup.add(drl);
    const drlSide = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.08, 0.04), mats.headlightMat);
    drlSide.position.set(side * 0.15, 0.01, 0.12);
    hlGroup.add(drlSide);

    for (const px of [-0.07, 0.07]) {
      const proj = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), mats.headlightMat);
      proj.position.set(px, 0.015, 0.11);
      hlGroup.add(proj);
    }

    const lens = new THREE.Mesh(new RoundedBoxGeometry(0.39, 0.125, 0.27, 2, 0.035), mats.clearLensMat);
    lens.position.y = 0.01;
    hlGroup.add(lens);

    chassis.add(hlGroup);

    const fogStrip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.04), mats.headlightMat);
    fogStrip.position.set(side * 0.69, 0.34, 2.24);
    fogStrip.rotation.y = side * 0.25;
    chassis.add(fogStrip);
  }

  for (const side of [-0.52, 0.52]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.22), mats.paintMat);
    pylon.position.set(side, 1.05, -2.14);
    pylon.rotation.x = -0.22;
    chassis.add(registerMesh(pylon));
  }
  const wing = new THREE.Mesh(new RoundedBoxGeometry(1.74, 0.048, 0.29, 2, 0.018), mats.paintMat);
  wing.position.set(0, 1.155, -2.20);
  wing.rotation.x = 0.1;
  chassis.add(registerMesh(wing));

  const tailPanel = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.30, 0.08), mats.trimMat);
  tailPanel.position.set(0, 0.72, -2.29);
  chassis.add(tailPanel);

  for (const side of [-1, 1]) {
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.022, 10, 26), mats.haloMat);
    outerRing.position.set(side * 0.66, 0.72, -2.338);
    chassis.add(outerRing);

    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.019, 10, 24), mats.haloMat);
    innerRing.position.set(side * 0.41, 0.72, -2.338);
    chassis.add(innerRing);
  }

  const diff = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.22, 0.26), mats.carbonMat);
  diff.position.set(0, 0.34, -2.24);
  chassis.add(diff);
  for (let f = -2; f <= 2; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.20, 0.30), mats.carbonMat);
    fin.position.set(f * 0.18, 0.33, -2.27);
    chassis.add(fin);
  }
  addPlate(chassis, textures.licensePlates?.gtr35, 0.56, -2.335);

  const exhaustAnchors = [];
  const turboFlames = [];
  const pipeGeo = new THREE.CylinderGeometry(0.062, 0.068, 0.24, 18);
  pipeGeo.rotateX(Math.PI / 2);
  for (const exX of [-0.62, -0.46, 0.46, 0.62]) {
    const pipe = new THREE.Mesh(pipeGeo, mats.titaniumMat);
    pipe.position.set(exX, 0.34, -2.28);
    chassis.add(pipe);

    const blueLip = new THREE.Mesh(new THREE.TorusGeometry(0.061, 0.008, 8, 18), mats.exhaustBlueMat);
    blueLip.position.set(exX, 0.34, -2.398);
    chassis.add(blueLip);

    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.052, 12), mats.exhaustGlowMat);
    glow.position.set(exX, 0.34, -2.392);
    glow.rotation.y = Math.PI;
    chassis.add(glow);

    const fl = new THREE.Mesh(mats.flameConeGeo, mats.flameOuterMat);
    fl.position.set(exX, 0.34, -2.85);
    fl.visible = false;
    chassis.add(fl);
    turboFlames.push(fl);

    if (Math.abs(exX) < 0.5) {
      const anc = new THREE.Object3D();
      anc.position.set(exX, 0.34, -2.44);
      chassis.add(anc);
      exhaustAnchors.push(anc);
    }
  }

  const cockpit = buildCockpitInterior(mats.spec, mats, { seatZ: -0.18, floorY: 0.36, dashZ: 0.58, dashY: 0.82 });
  chassis.add(cockpit.group);
  const wipers = addCommonTrim(chassis, mats, { mirrorX: 0.91, mirrorY: 0.93, mirrorZ: 0.56, handleY: 0.78, handleZ: -0.18, wiperY: 0.90, wiperZ: 0.91 });

  return { wheelCoords, exhaustAnchors, turboFlames, cockpit, wipers, wheelStyle: 'gtr35' };
}

// =========================================================================
// 3. LAMBORGHINI HURACÁN EVO (LP 640-4) — Compact 4.52m V10 wedge
// =========================================================================
function buildLamborghiniHuracan(chassis, mats, textures, registerMesh) {
  const wheelCoords = [
    { name: 'FL', x: 0.89, y: 0.35, z: 1.31, radius: 0.35, width: 0.265, front: true, side: 1 },
    { name: 'FR', x: -0.89, y: 0.35, z: 1.31, radius: 0.35, width: 0.265, front: true, side: -1 },
    { name: 'RL', x: 0.91, y: 0.365, z: -1.31, radius: 0.365, width: 0.33, front: false, side: 1 },
    { name: 'RR', x: -0.91, y: 0.365, z: -1.31, radius: 0.365, width: 0.33, front: false, side: -1 },
  ];

  // Compact 4.52m mid-engine Huracán wedge (-2.26 to +2.26)
  const stations = [
    { z: -2.26, profile: [[0, 0.32], [0.76, 0.34], [0.92, 0.60], [0.89, 0.84], [0.64, 0.88], [0, 0.85]] },
    { z: -1.80, profile: [[0, 0.22], [0.89, 0.24], [0.97, 0.58], [0.94, 0.90], [0.68, 0.93], [0, 0.88]] },
    { z: -1.31, profile: [[0, 0.17], [0.91, 0.19], [1.00, 0.56], [0.96, 0.92], [0.70, 0.95], [0, 0.88]] },
    { z: -0.45, profile: [[0, 0.15], [0.90, 0.17], [0.97, 0.54], [0.92, 0.86], [0.68, 0.88], [0, 0.84]] },
    { z:  0.55, profile: [[0, 0.15], [0.89, 0.17], [0.94, 0.51], [0.89, 0.80], [0.64, 0.80], [0, 0.77]] },
    { z:  1.31, profile: [[0, 0.16], [0.89, 0.18], [0.95, 0.49], [0.89, 0.75], [0.60, 0.70], [0, 0.66]] },
    { z:  1.92, profile: [[0, 0.17], [0.82, 0.19], [0.88, 0.39], [0.78, 0.57], [0.52, 0.54], [0, 0.50]] },
    { z:  2.26, profile: [[0, 0.19], [0.64, 0.21], [0.72, 0.31], [0.60, 0.40], [0.36, 0.38], [0, 0.36]] },
  ];

  const bodyGeo = createLoftedBody(stations, {
    subdivisions: 2,
    wheelArches: [
      { zCenter: 1.31, yCenter: 0.35, radius: 0.395, tuck: 0.23, flare: 0.028 },
      { zCenter: -1.31, yCenter: 0.365, radius: 0.415, tuck: 0.23, flare: 0.036 },
    ],
    archLiftIndices: [1, 2],
  });
  chassis.add(registerMesh(new THREE.Mesh(bodyGeo, mats.paintMat)));
  chassis.add(createWheelWellLiners(wheelCoords));

  // Low cab-forward single-line wedge greenhouse
  const canopy = createGreenhouse([
    { z: -0.92, wBot: 0.73, yBot: 0.86, wTop: 0.56, yTop: 0.92, crown: 0.016 },
    { z: -0.32, wBot: 0.76, yBot: 0.84, wTop: 0.57, yTop: 1.155, crown: 0.024 },
    { z:  0.26, wBot: 0.75, yBot: 0.80, wTop: 0.57, yTop: 1.14, crown: 0.024 },
    { z:  0.96, wBot: 0.72, yBot: 0.74, wTop: 0.63, yTop: 0.77, crown: 0.012 },
  ], {
    glassMat: mats.glassMat,
    pillarMat: mats.trimMat,
    roofMat: mats.paintMat,
    registerMesh,
  });
  chassis.add(canopy);

  // Dual-tier angular Huracán side intakes & crisp lower skirts
  for (const side of [-1, 1]) {
    // Upper rear-shoulder intake duct
    const upperInt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.46), mats.grilleMat);
    upperInt.position.set(side * 0.88, 0.83, -0.78);
    upperInt.rotation.y = side * -0.14;
    chassis.add(upperInt);

    // Lower hexagonal flank intake
    const lowerInt = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.28, 0.64), mats.grilleMat);
    lowerInt.position.set(side * 0.93, 0.46, -0.58);
    chassis.add(lowerInt);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.045), mats.carbonMat);
    blade.position.set(side * 0.98, 0.46, -0.44);
    blade.rotation.y = side * 0.34;
    chassis.add(blade);

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 1.82), mats.carbonMat);
    skirt.position.set(side * 0.92, 0.165, 0.0);
    chassis.add(skirt);

    // Iconic EVO Y-blade front bumper intakes
    const fInt = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.17, 0.12), mats.grilleMat);
    fInt.position.set(side * 0.50, 0.28, 2.16);
    fInt.rotation.y = side * 0.26;
    chassis.add(fInt);

    const yBlade = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.18, 0.16), mats.paintMat);
    yBlade.position.set(side * 0.38, 0.29, 2.18);
    yBlade.rotation.z = side * -0.48;
    chassis.add(yBlade);

    // Sleek flush twin-chevron Y-LED DRL headlights (bright DRL blades cleanly visible!)
    const hlGroup = new THREE.Group();
    hlGroup.position.set(side * 0.60, 0.514, 1.98);
    hlGroup.rotation.set(0.46, side * 0.24, side * -0.06);
    hlGroup.add(new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.052, 0.22, 2, 0.015), mats.darkChromeMat));
    for (const cx of [-0.068, 0.068]) {
      for (const ang of [0.52, -0.52]) {
        const chev = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.018, 0.032), mats.headlightMat);
        chev.position.set(cx, Math.sin(ang) * 0.016, 0.114);
        chev.rotation.z = ang;
        hlGroup.add(chev);
      }
    }
    hlGroup.add(new THREE.Mesh(new RoundedBoxGeometry(0.35, 0.056, 0.23, 2, 0.018), mats.clearLensMat));
    chassis.add(hlGroup);
  }

  // Aggressive Y-blade front carbon splitter
  const splitter = new THREE.Mesh(new RoundedBoxGeometry(1.70, 0.036, 0.42, 2, 0.012), mats.carbonMat);
  splitter.position.set(0, 0.175, 2.14);
  chassis.add(splitter);

  // Stepped matte-black louvered rear engine cover over NA V10 manifold!
  const bayBase = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.04, 0.96), mats.trimMat);
  bayBase.position.set(0, 0.84, -1.28);
  chassis.add(bayBase);
  for (const side of [-1, 1]) {
    const bank = new THREE.Mesh(new RoundedBoxGeometry(0.21, 0.10, 0.68, 2, 0.02), mats.v12ValveMat);
    bank.position.set(side * 0.21, 0.88, -1.28);
    bank.rotation.z = side * -0.22;
    chassis.add(bank);
  }
  // 5 stepped black horizontal cooling louvers
  for (let i = 0; i < 5; i++) {
    const louver = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.022, 0.10), mats.trimMat);
    louver.position.set(0, 0.985 - i * 0.018, -0.92 - i * 0.17);
    louver.rotation.x = 0.22;
    chassis.add(louver);
  }
  for (const side of [-0.52, 0.52]) {
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.94), mats.paintMat);
    spine.position.set(side, 0.945, -1.26);
    spine.rotation.x = -0.09;
    chassis.add(registerMesh(spine));
  }

  // EVO integrated rear ducktail spoiler
  const evoDuck = new THREE.Mesh(new RoundedBoxGeometry(1.48, 0.055, 0.18, 2, 0.018), mats.paintMat);
  evoDuck.position.set(0, 0.935, -2.14);
  evoDuck.rotation.x = -0.26;
  chassis.add(registerMesh(evoDuck));

  // Rear grille fascia + signature horizontal Y-LED taillights
  const rFascia = new THREE.Mesh(new THREE.BoxGeometry(1.80, 0.34, 0.08), mats.grilleMat);
  rFascia.position.set(0, 0.67, -2.23);
  chassis.add(rFascia);

  const centerBar = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.026, 0.03), mats.haloMat);
  centerBar.position.set(0, 0.72, -2.278);
  chassis.add(centerBar);
  for (const side of [-1, 1]) {
    const yStem = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.028, 0.035), mats.haloMat);
    yStem.position.set(side * 0.60, 0.72, -2.28);
    chassis.add(yStem);
    for (const a of [0.58, -0.58]) {
      const yArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.026, 0.035), mats.haloMat);
      yArm.position.set(side * 0.75, 0.72 + Math.sin(a) * 0.042, -2.28);
      yArm.rotation.z = side * a;
      chassis.add(yArm);
    }
  }

  // Multi-fin aggressive Huracán EVO rear diffuser
  const diff = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.24, 0.26), mats.carbonMat);
  diff.position.set(0, 0.28, -2.18);
  chassis.add(diff);
  for (let f = -3; f <= 3; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.24, 0.32), mats.carbonMat);
    fin.position.set(f * 0.22, 0.27, -2.22);
    chassis.add(fin);
  }
  addPlate(chassis, textures.licensePlates?.huracan, 0.43, -2.28);

  // EVO signature high-mounted twin wide round exhausts above diffuser!
  const exhaustAnchors = [];
  const turboFlames = [];
  const pipeGeo = new THREE.CylinderGeometry(0.072, 0.076, 0.24, 20);
  pipeGeo.rotateX(Math.PI / 2);
  for (const exX of [-0.46, 0.46]) {
    const pipe = new THREE.Mesh(pipeGeo, mats.titaniumMat);
    pipe.position.set(exX, 0.56, -2.24);
    chassis.add(pipe);

    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), mats.exhaustGlowMat);
    glow.position.set(exX, 0.56, -2.362);
    glow.rotation.y = Math.PI;
    chassis.add(glow);

    const fl = new THREE.Mesh(mats.flameConeGeo, mats.flameOuterMat);
    fl.position.set(exX, 0.56, -2.82);
    fl.visible = false;
    chassis.add(fl);
    turboFlames.push(fl);

    const anc = new THREE.Object3D();
    anc.position.set(exX, 0.56, -2.40);
    chassis.add(anc);
    exhaustAnchors.push(anc);
  }

  const cockpit = buildCockpitInterior(mats.spec, mats, { seatZ: -0.10, floorY: 0.30, dashZ: 0.54, dashY: 0.70 });
  chassis.add(cockpit.group);
  const wipers = addCommonTrim(chassis, mats, { mirrorX: 0.89, mirrorY: 0.82, mirrorZ: 0.60, handleY: 0.68, handleZ: -0.14, wiperY: 0.80, wiperZ: 0.94, wiperAngle: -0.94 });

  return { wheelCoords, exhaustAnchors, turboFlames, cockpit, wipers, wheelStyle: 'huracan' };
}

// =========================================================================
// 4. FERRARI F40 (1989)
// =========================================================================
function buildFerrariF40(chassis, mats, textures, registerMesh) {
  const wheelCoords = [
    { name: 'FL', x: 0.87, y: 0.34, z: 1.24, radius: 0.34, width: 0.24, front: true, side: 1 },
    { name: 'FR', x: -0.87, y: 0.34, z: 1.24, radius: 0.34, width: 0.24, front: true, side: -1 },
    { name: 'RL', x: 0.90, y: 0.365, z: -1.21, radius: 0.365, width: 0.33, front: false, side: 1 },
    { name: 'RR', x: -0.90, y: 0.365, z: -1.21, radius: 0.365, width: 0.33, front: false, side: -1 },
  ];

  const stations = [
    { z: -2.20, profile: [[0, 0.34], [0.78, 0.36], [0.94, 0.60], [0.93, 0.84], [0.72, 0.86], [0, 0.85]] },
    { z: -1.78, profile: [[0, 0.24], [0.89, 0.26], [0.99, 0.58], [0.97, 0.86], [0.74, 0.88], [0, 0.86]] },
    { z: -1.21, profile: [[0, 0.17], [0.90, 0.19], [1.00, 0.56], [0.98, 0.88], [0.75, 0.89], [0, 0.84]] },
    { z: -0.35, profile: [[0, 0.16], [0.88, 0.18], [0.96, 0.54], [0.93, 0.83], [0.72, 0.84], [0, 0.82]] },
    { z:  0.55, profile: [[0, 0.16], [0.88, 0.18], [0.94, 0.50], [0.90, 0.78], [0.68, 0.79], [0, 0.76]] },
    { z:  1.24, profile: [[0, 0.17], [0.88, 0.19], [0.94, 0.46], [0.89, 0.72], [0.64, 0.70], [0, 0.66]] },
    { z:  1.88, profile: [[0, 0.19], [0.84, 0.21], [0.88, 0.40], [0.80, 0.56], [0.56, 0.54], [0, 0.52]] },
    { z:  2.22, profile: [[0, 0.22], [0.70, 0.24], [0.76, 0.34], [0.66, 0.42], [0.42, 0.41], [0, 0.40]] },
  ];

  const bodyGeo = createLoftedBody(stations, {
    subdivisions: 2,
    wheelArches: [
      { zCenter: 1.24, yCenter: 0.34, radius: 0.385, tuck: 0.22, flare: 0.025 },
      { zCenter: -1.21, yCenter: 0.365, radius: 0.41, tuck: 0.22, flare: 0.036 },
    ],
    archLiftIndices: [1, 2],
  });
  chassis.add(registerMesh(new THREE.Mesh(bodyGeo, mats.paintMat)));
  chassis.add(createWheelWellLiners(wheelCoords));

  const canopy = createGreenhouse([
    { z: -0.92, wBot: 0.72, yBot: 0.84, wTop: 0.56, yTop: 0.90, crown: 0.02 },
    { z: -0.35, wBot: 0.76, yBot: 0.82, wTop: 0.58, yTop: 1.13, crown: 0.03 },
    { z:  0.22, wBot: 0.76, yBot: 0.79, wTop: 0.58, yTop: 1.12, crown: 0.03 },
    { z:  0.90, wBot: 0.73, yBot: 0.75, wTop: 0.64, yTop: 0.78, crown: 0.015 },
  ], {
    glassMat: mats.glassMat,
    pillarMat: mats.paintMat,
    roofMat: mats.paintMat,
    registerMesh,
  });
  chassis.add(canopy);

  for (const side of [-1, 1]) {
    const beltStrip = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.030, 3.30), mats.trimMat);
    beltStrip.position.set(side * 0.935, 0.54, -0.05);
    chassis.add(beltStrip);

    // Recessed side NACA duct flush against flank curve
    const nacaSide = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.12, 0.44), mats.grilleMat);
    nacaSide.position.set(side * 0.935, 0.67, -0.44);
    nacaSide.rotation.x = -0.06;
    chassis.add(nacaSide);

    // Flush hood NACA ducts lying directly on the sloped nose (crisp recessed reveal!)
    const nacaHood = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.018, 0.30), mats.grilleMat);
    nacaHood.position.set(side * 0.34, 0.614, 1.50);
    nacaHood.rotation.x = 0.215;
    chassis.add(nacaHood);

    // Flush pop-up headlight panel lids seated right onto front fenders
    const popup = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.018, 0.24), mats.trimMat);
    popup.position.set(side * 0.56, 0.578, 1.72);
    popup.rotation.x = 0.215;
    chassis.add(popup);

    const auxBezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.092, 0.09), mats.darkChromeMat);
    auxBezel.position.set(side * 0.54, 0.44, 2.15);
    chassis.add(auxBezel);
    const auxLight = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.054, 0.04), mats.headlightMat);
    auxLight.position.set(side * 0.54, 0.44, 2.19);
    chassis.add(auxLight);
    const auxLens = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.092, 0.025), mats.clearLensMat);
    auxLens.position.set(side * 0.54, 0.44, 2.21);
    chassis.add(auxLens);

    const ind = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.024, 0.025), new THREE.MeshBasicMaterial({ color: 0xffaa22 }));
    ind.position.set(side * 0.55, 0.32, 2.21);
    chassis.add(ind);
  }

  // Signature F40 center hood radiator extraction vent (seated flush on nose slope!)
  const centerHoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.018, 0.24), mats.grilleMat);
  centerHoodVent.position.set(0, 0.601, 1.56);
  centerHoodVent.rotation.x = 0.215;
  chassis.add(centerHoodVent);

  const fGrille = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.14, 0.08), mats.grilleMat);
  fGrille.position.set(0, 0.29, 2.20);
  chassis.add(fGrille);

  for (const side of [-0.90, 0.90]) {
    const endWall = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.52, 0.48, 2, 0.03), mats.paintMat);
    endWall.position.set(side, 1.04, -1.96);
    chassis.add(registerMesh(endWall));
  }
  const f40Wing = new THREE.Mesh(new RoundedBoxGeometry(1.90, 0.075, 0.34, 2, 0.025), mats.paintMat);
  f40Wing.position.set(0, 1.29, -2.02);
  f40Wing.rotation.x = 0.06;
  chassis.add(registerMesh(f40Wing));

  const bayFloor = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.04, 0.96), mats.trimMat);
  bayFloor.position.set(0, 0.72, -1.32);
  chassis.add(bayFloor);

  for (const side of [-1, 1]) {
    const plenum = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.12, 0.70, 2, 0.03), mats.f40RedEngineMat);
    plenum.position.set(side * 0.24, 0.80, -1.32);
    chassis.add(plenum);
    const intercooler = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.42), mats.chromeMat);
    intercooler.position.set(side * 0.44, 0.80, -1.36);
    chassis.add(intercooler);
  }
  const lexanDeck = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.96), mats.clearLensMat);
  lexanDeck.rotation.x = -Math.PI / 2 - 0.04;
  lexanDeck.position.set(0, 0.895, -1.32);
  chassis.add(lexanDeck);
  for (let i = 0; i < 6; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.015, 0.045), mats.trimMat);
    slat.position.set(0, 0.905 - i * 0.005, -0.96 - i * 0.14);
    slat.rotation.x = 0.22;
    chassis.add(slat);
  }

  const rMesh = new THREE.Mesh(new THREE.BoxGeometry(1.80, 0.30, 0.07), mats.grilleMat);
  rMesh.position.set(0, 0.68, -2.18);
  chassis.add(rMesh);

  for (const side of [-1, 1]) {
    for (const [rx, inner] of [[side * 0.72, false], [side * 0.49, true]]) {
      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.04, 18).rotateX(Math.PI / 2), mats.trimMat);
      bezel.position.set(rx, 0.68, -2.215);
      chassis.add(bezel);
      const lensMat = inner ? new THREE.MeshStandardMaterial({ color: 0xff9911, emissive: 0xff7700, emissiveIntensity: 0.9 }) : mats.haloMat;
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.08, 18), lensMat);
      lamp.position.set(rx, 0.68, -2.238);
      lamp.rotation.y = Math.PI;
      chassis.add(lamp);
    }
  }
  addPlate(chassis, textures.licensePlates?.f40, 0.68, -2.225);

  const rDiff = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.18, 0.18), mats.trimMat);
  rDiff.position.set(0, 0.35, -2.16);
  chassis.add(rDiff);

  const exhaustAnchors = [];
  const turboFlames = [];
  const pipeGeo = new THREE.CylinderGeometry(0.048, 0.052, 0.22, 16);
  pipeGeo.rotateX(Math.PI / 2);
  for (const exX of [-0.13, 0.0, 0.13]) {
    const isCenter = exX === 0;
    const pipe = new THREE.Mesh(pipeGeo, mats.chromeMat);
    if (isCenter) pipe.scale.set(0.84, 0.84, 1.0);
    pipe.position.set(exX, 0.35, -2.20);
    chassis.add(pipe);

    const glow = new THREE.Mesh(new THREE.CircleGeometry(isCenter ? 0.036 : 0.042, 12), mats.exhaustGlowMat);
    glow.position.set(exX, 0.35, -2.312);
    glow.rotation.y = Math.PI;
    chassis.add(glow);

    const fl = new THREE.Mesh(mats.flameConeGeo, mats.flameOuterMat);
    fl.position.set(exX, 0.35, -2.74);
    fl.visible = false;
    chassis.add(fl);
    turboFlames.push(fl);

    if (exX !== 0) {
      const anc = new THREE.Object3D();
      anc.position.set(exX, 0.35, -2.35);
      chassis.add(anc);
      exhaustAnchors.push(anc);
    }
  }

  const cockpit = buildCockpitInterior(mats.spec, mats, { seatZ: -0.14, floorY: 0.30, dashZ: 0.52, dashY: 0.72 });
  chassis.add(cockpit.group);
  const wipers = addCommonTrim(chassis, mats, { mirrorX: 0.90, mirrorY: 0.82, mirrorZ: 0.54, handleY: 0.70, handleZ: -0.22, wiperY: 0.79, wiperZ: 0.88 });

  return { wheelCoords, exhaustAnchors, turboFlames, cockpit, wipers, wheelStyle: 'f40' };
}

// =========================================================================
// 5. BMW M5 CS (F90) — Authentic 4.97m 4-door executive super-sedan
// =========================================================================
function buildBmwM5(chassis, mats, textures, registerMesh) {
  const wheelCoords = [
    { name: 'FL', x: 0.91, y: 0.365, z: 1.49, radius: 0.365, width: 0.275, front: true, side: 1 },
    { name: 'FR', x: -0.91, y: 0.365, z: 1.49, radius: 0.365, width: 0.275, front: true, side: -1 },
    { name: 'RL', x: 0.92, y: 0.375, z: -1.49, radius: 0.375, width: 0.295, front: false, side: 1 },
    { name: 'RR', x: -0.92, y: 0.375, z: -1.49, radius: 0.375, width: 0.295, front: false, side: -1 },
  ];

  // Authentic longer 4.97m executive super-sedan body (-2.48 to +2.49)
  const stations = [
    { z: -2.48, profile: [[0, 0.32], [0.76, 0.34], [0.90, 0.62], [0.87, 0.90], [0.66, 0.97], [0, 0.96]] },
    { z: -2.02, profile: [[0, 0.25], [0.89, 0.27], [0.97, 0.64], [0.94, 0.95], [0.72, 1.00], [0, 0.99]] },
    { z: -1.49, profile: [[0, 0.21], [0.92, 0.23], [1.01, 0.64], [0.97, 0.97], [0.74, 1.00], [0, 0.98]] },
    { z: -0.50, profile: [[0, 0.20], [0.90, 0.22], [0.96, 0.61], [0.93, 0.94], [0.72, 0.96], [0, 0.94]] },
    { z:  0.60, profile: [[0, 0.20], [0.90, 0.22], [0.96, 0.60], [0.93, 0.93], [0.71, 0.95], [0, 0.93]] },
    { z:  1.49, profile: [[0, 0.21], [0.91, 0.23], [0.98, 0.58], [0.93, 0.91], [0.66, 0.90], [0, 0.89]] },
    { z:  2.14, profile: [[0, 0.22], [0.87, 0.24], [0.92, 0.50], [0.84, 0.76], [0.58, 0.76], [0, 0.75]] },
    { z:  2.49, profile: [[0, 0.24], [0.74, 0.26], [0.82, 0.44], [0.74, 0.64], [0.48, 0.66], [0, 0.65]] },
  ];

  const bodyGeo = createLoftedBody(stations, {
    subdivisions: 2,
    wheelArches: [
      { zCenter: 1.49, yCenter: 0.365, radius: 0.415, tuck: 0.22, flare: 0.032 },
      { zCenter: -1.49, yCenter: 0.375, radius: 0.425, tuck: 0.22, flare: 0.036 },
    ],
    archLiftIndices: [1, 2],
  });
  chassis.add(registerMesh(new THREE.Mesh(bodyGeo, mats.paintMat)));
  chassis.add(createWheelWellLiners(wheelCoords));

  // Elongated 4-door executive sedan greenhouse with exposed weave CARBON roof!
  const canopy = createGreenhouse([
    { z: -1.58, wBot: 0.75, yBot: 0.96, wTop: 0.58, yTop: 1.00, crown: 0.022 },
    { z: -0.96, wBot: 0.80, yBot: 0.95, wTop: 0.62, yTop: 1.37, crown: 0.045 },
    { z: -0.15, wBot: 0.81, yBot: 0.94, wTop: 0.63, yTop: 1.41, crown: 0.048 },
    { z:  0.48, wBot: 0.80, yBot: 0.92, wTop: 0.62, yTop: 1.38, crown: 0.045 },
    { z:  1.06, wBot: 0.76, yBot: 0.89, wTop: 0.66, yTop: 0.93, crown: 0.022 },
  ], {
    glassMat: mats.glassMat,
    pillarMat: mats.trimMat,
    roofMat: mats.carbonMat,
    registerMesh,
  });
  chassis.add(canopy);

  const goldBronzeMat = new THREE.MeshStandardMaterial({ color: 0xb89146, metalness: 0.88, roughness: 0.24 });
  const iconicGlowMat = new THREE.MeshBasicMaterial({ color: 0xeaf4ff, transparent: true, opacity: 0.72 });

  // Signature wide horizontal double-slat twin kidney grilles (authentic F90 M5!)
  for (const side of [-1, 1]) {
    const kFrame = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.26, 0.08, 2, 0.045), goldBronzeMat);
    kFrame.position.set(side * 0.24, 0.54, 2.46);
    chassis.add(kFrame);

    // Subtle illuminated Iconic Glow perimeter strip
    const kGlow = new THREE.Mesh(new RoundedBoxGeometry(0.435, 0.275, 0.02, 2, 0.045), iconicGlowMat);
    kGlow.position.set(side * 0.24, 0.54, 2.495);
    chassis.add(kGlow);

    const kMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.20, 0.05), mats.grilleMat);
    kMesh.position.set(side * 0.24, 0.54, 2.482);
    chassis.add(kMesh);

    // Vertical twin double-slats inside each kidney
    for (let s = -2; s <= 2; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.20, 0.03), mats.darkChromeMat);
      slat.position.set(side * 0.24 + s * 0.068, 0.54, 2.505);
      chassis.add(slat);
    }

    // Wide lower M5 bumper cooling intakes
    const fInt = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.19, 0.10), mats.grilleMat);
    fInt.position.set(side * 0.58, 0.34, 2.38);
    fInt.rotation.y = side * 0.22;
    chassis.add(fInt);

    // Signature dual-L angel-eye laser headlights (yellow CS DRL tint!)
    const hlGroup = new THREE.Group();
    hlGroup.position.set(side * 0.65, 0.66, 2.28);
    hlGroup.rotation.set(0.18, side * 0.22, 0);
    hlGroup.add(new THREE.Mesh(new RoundedBoxGeometry(0.40, 0.105, 0.24, 2, 0.025), mats.darkChromeMat));
    for (const lx of [-0.085, 0.085]) {
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.022, 0.03), mats.headlightMat);
      drl.position.set(lx, -0.022, 0.118);
      hlGroup.add(drl);
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.062, 0.03), mats.headlightMat);
      tick.position.set(lx + side * 0.042, 0.004, 0.118);
      hlGroup.add(tick);
    }
    hlGroup.add(new THREE.Mesh(new RoundedBoxGeometry(0.41, 0.11, 0.25, 2, 0.03), mats.clearLensMat));
    chassis.add(hlGroup);

    // Front fender M5 gill side breather vent
    const mGill = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.10, 0.26), mats.trimMat);
    mGill.position.set(side * 0.965, 0.72, 0.92);
    chassis.add(mGill);
    const mAccent = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.022, 0.14), goldBronzeMat);
    mAccent.position.set(side * 0.968, 0.72, 0.92);
    chassis.add(mAccent);

    // Side carbon skirt
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 2.08), mats.carbonMat);
    skirt.position.set(side * 0.92, 0.21, 0.0);
    chassis.add(skirt);

    // 4-Door Executive Sedan Cue: Signature BMW Hofmeister kink C-pillar accent
    const kink = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.24, 0.14), mats.trimMat);
    kink.position.set(side * 0.76, 1.09, -1.06);
    kink.rotation.x = 0.56;
    chassis.add(kink);

    // 4-Door Executive Sedan Cue: Front AND Rear flush door handles (total 4 handles!)
    const rearHandle = new THREE.Mesh(new RoundedBoxGeometry(0.024, 0.032, 0.16, 2, 0.01), mats.trimMat);
    rearHandle.position.set(side * 0.955, 0.80, -0.78);
    chassis.add(rearHandle);

    // Sculpted 3D L-blade OLED taillights
    const tRecess = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.13, 0.07), mats.trimMat);
    tRecess.position.set(side * 0.56, 0.76, -2.46);
    chassis.add(tRecess);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.034, 0.035), mats.haloMat);
    bar.position.set(side * 0.56, 0.745, -2.50);
    chassis.add(bar);
    const lTip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, 0.035), mats.haloMat);
    lTip.position.set(side * 0.79, 0.775, -2.50);
    chassis.add(lTip);
  }

  // Front center radar grille & carbon splitter
  const cGrille = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.17, 0.09), mats.grilleMat);
  cGrille.position.set(0, 0.31, 2.45);
  chassis.add(cGrille);
  const splitter = new THREE.Mesh(new RoundedBoxGeometry(1.78, 0.04, 0.38, 2, 0.015), mats.carbonMat);
  splitter.position.set(0, 0.22, 2.38);
  chassis.add(splitter);

  // Subtle M5 CS carbon trunk ducktail lip
  const trunkLip = new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.042, 0.16, 2, 0.015), mats.carbonMat);
  trunkLip.position.set(0, 0.985, -2.38);
  trunkLip.rotation.x = -0.22;
  chassis.add(trunkLip);

  const diff = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.22, 0.24), mats.carbonMat);
  diff.position.set(0, 0.35, -2.42);
  chassis.add(diff);
  addPlate(chassis, textures.licensePlates?.bmw_m5, 0.58, -2.505);

  // Quad black-chrome M5 exhaust tips (twin pairs outer-left & outer-right)
  const exhaustAnchors = [];
  const turboFlames = [];
  const pipeGeo = new THREE.CylinderGeometry(0.056, 0.06, 0.24, 16);
  pipeGeo.rotateX(Math.PI / 2);
  for (const exX of [-0.62, -0.47, 0.47, 0.62]) {
    const pipe = new THREE.Mesh(pipeGeo, mats.darkChromeMat);
    pipe.position.set(exX, 0.34, -2.47);
    chassis.add(pipe);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.045, 12), mats.exhaustGlowMat);
    glow.position.set(exX, 0.34, -2.592);
    glow.rotation.y = Math.PI;
    chassis.add(glow);
    const fl = new THREE.Mesh(mats.flameConeGeo, mats.flameOuterMat);
    fl.position.set(exX, 0.34, -3.02);
    fl.visible = false;
    chassis.add(fl);
    turboFlames.push(fl);
    if (Math.abs(exX) < 0.52) {
      const anc = new THREE.Object3D();
      anc.position.set(exX, 0.34, -2.62);
      chassis.add(anc);
      exhaustAnchors.push(anc);
    }
  }

  const cockpit = buildCockpitInterior(mats.spec, mats, { seatZ: -0.06, floorY: 0.38, dashZ: 0.68, dashY: 0.85 });
  chassis.add(cockpit.group);
  // Front door handles placed via addCommonTrim (rear door handles added above)
  const wipers = addCommonTrim(chassis, mats, { mirrorX: 0.91, mirrorY: 0.95, mirrorZ: 0.66, handleY: 0.80, handleZ: 0.14, wiperY: 0.93, wiperZ: 1.02 });

  return { wheelCoords, exhaustAnchors, turboFlames, cockpit, wipers, wheelStyle: 'bmw_m5' };
}

// =========================================================================
// 6. BUGATTI CHIRON SUPER SPORT (W16 Hypercar)
// =========================================================================
function buildBugattiChiron(chassis, mats, textures, registerMesh) {
  const wheelCoords = [
    { name: 'FL', x: 0.96, y: 0.355, z: 1.34, radius: 0.355, width: 0.285, front: true, side: 1 },
    { name: 'FR', x: -0.96, y: 0.355, z: 1.34, radius: 0.355, width: 0.285, front: true, side: -1 },
    { name: 'RL', x: 0.99, y: 0.38, z: -1.36, radius: 0.38, width: 0.355, front: false, side: 1 },
    { name: 'RR', x: -0.99, y: 0.38, z: -1.36, radius: 0.38, width: 0.355, front: false, side: -1 },
  ];

  const stations = [
    { z: -2.30, profile: [[0, 0.28], [0.84, 0.30], [1.02, 0.58], [0.99, 0.88], [0.72, 0.92], [0, 0.90]] },
    { z: -1.82, profile: [[0, 0.21], [0.96, 0.23], [1.07, 0.58], [1.03, 0.92], [0.76, 0.96], [0, 0.92]] },
    { z: -1.36, profile: [[0, 0.16], [0.99, 0.18], [1.09, 0.57], [1.05, 0.94], [0.78, 0.97], [0, 0.92]] },
    { z: -0.35, profile: [[0, 0.15], [0.96, 0.17], [1.05, 0.55], [0.99, 0.88], [0.74, 0.91], [0, 0.88]] },
    { z:  0.60, profile: [[0, 0.15], [0.95, 0.17], [1.02, 0.52], [0.95, 0.83], [0.70, 0.84], [0, 0.81]] },
    { z:  1.34, profile: [[0, 0.16], [0.96, 0.18], [1.02, 0.50], [0.94, 0.78], [0.64, 0.72], [0, 0.68]] },
    { z:  1.96, profile: [[0, 0.18], [0.88, 0.20], [0.94, 0.41], [0.84, 0.60], [0.54, 0.57], [0, 0.55]] },
    { z:  2.30, profile: [[0, 0.20], [0.70, 0.22], [0.78, 0.34], [0.66, 0.46], [0.38, 0.44], [0, 0.42]] },
  ];

  const bodyGeo = createLoftedBody(stations, {
    subdivisions: 2,
    wheelArches: [
      { zCenter: 1.34, yCenter: 0.355, radius: 0.405, tuck: 0.24, flare: 0.032 },
      { zCenter: -1.36, yCenter: 0.38, radius: 0.43, tuck: 0.24, flare: 0.042 },
    ],
    archLiftIndices: [1, 2],
  });
  chassis.add(registerMesh(new THREE.Mesh(bodyGeo, mats.paintMat)));
  chassis.add(createWheelWellLiners(wheelCoords));

  const canopy = createGreenhouse([
    { z: -0.96, wBot: 0.78, yBot: 0.90, wTop: 0.60, yTop: 0.97, crown: 0.022 },
    { z: -0.28, wBot: 0.82, yBot: 0.88, wTop: 0.62, yTop: 1.18, crown: 0.032 },
    { z:  0.32, wBot: 0.81, yBot: 0.83, wTop: 0.61, yTop: 1.16, crown: 0.03 },
    { z:  1.02, wBot: 0.76, yBot: 0.76, wTop: 0.66, yTop: 0.80, crown: 0.014 },
  ], {
    glassMat: mats.glassMat,
    pillarMat: mats.darkChromeMat,
    roofMat: mats.paintMat,
    registerMesh,
  });
  chassis.add(canopy);

  // Iconic Bugatti horseshoe front radiator grille
  const hsFrame = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.028, 10, 22, Math.PI * 1.18), mats.chromeMat);
  hsFrame.position.set(0, 0.36, 2.26);
  hsFrame.rotation.z = -0.28;
  chassis.add(hsFrame);
  const hsMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.08), mats.grilleMat);
  hsMesh.position.set(0, 0.34, 2.23);
  chassis.add(hsMesh);

  for (const side of [-1, 1]) {
    // Wide flanking front splitter intakes
    const fInt = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.17, 0.10), mats.grilleMat);
    fInt.position.set(side * 0.54, 0.28, 2.18);
    fInt.rotation.y = side * 0.22;
    chassis.add(fInt);

    // Signature quad-dot 4-LED Chiron headlight cluster (seated flush into nose slope)
    const hlBox = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.056, 0.18, 2, 0.016), mats.darkChromeMat);
    hlBox.position.set(side * 0.62, 0.525, 2.02);
    hlBox.rotation.set(0.38, side * 0.24, 0);
    chassis.add(hlBox);
    for (let k = 0; k < 4; k++) {
      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.030, 0.026), mats.headlightMat);
      dot.position.set(side * (0.49 + k * 0.082), 0.532 - k * 0.004, 2.11 - k * 0.024);
      chassis.add(dot);
    }

    // Sweeping aluminum/chrome Bugatti C-line arc along the flanks
    const cArc = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.026, 8, 20, Math.PI * 1.1), mats.chromeMat);
    cArc.position.set(side * 1.005, 0.58, -0.34);
    cArc.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    cArc.rotation.z = side > 0 ? Math.PI * 0.45 : -Math.PI * 0.45;
    chassis.add(cArc);

    const sideVent = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.58), mats.grilleMat);
    sideVent.position.set(side * 0.96, 0.58, -0.58);
    chassis.add(sideVent);
  }

  // Full-width iconic razor-thin red Chiron LED rear lightbar
  const rearBarBack = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.16, 0.08), mats.trimMat);
  rearBarBack.position.set(0, 0.72, -2.26);
  chassis.add(rearBarBack);
  const rearLed = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.032, 0.04), mats.haloMat);
  rearLed.position.set(0, 0.73, -2.305);
  chassis.add(rearLed);
  addPlate(chassis, textures.licensePlates?.chiron, 0.54, -2.30);

  // Quad stacked rear exhausts + aggressive diffuser
  const rDiff = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.20, 0.16), mats.carbonMat);
  rDiff.position.set(0, 0.32, -2.24);
  chassis.add(rDiff);

  const exhaustAnchors = [];
  const turboFlames = [];
  const pipeGeo = new THREE.CylinderGeometry(0.048, 0.052, 0.22, 14).rotateX(Math.PI / 2);
  for (const exX of [-0.56, 0.56]) {
    for (const exY of [0.32, 0.40]) {
      const pipe = new THREE.Mesh(pipeGeo, mats.titaniumMat);
      pipe.position.set(exX, exY, -2.27);
      chassis.add(pipe);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.04, 12), mats.exhaustGlowMat);
      glow.position.set(exX, exY, -2.382);
      glow.rotation.y = Math.PI;
      chassis.add(glow);
      const fl = new THREE.Mesh(mats.flameConeGeo, mats.flameOuterMat);
      fl.position.set(exX, exY, -2.82);
      fl.visible = false;
      chassis.add(fl);
      turboFlames.push(fl);
    }
    const anc = new THREE.Object3D();
    anc.position.set(exX, 0.36, -2.42);
    chassis.add(anc);
    exhaustAnchors.push(anc);
  }

  const cockpit = buildCockpitInterior(mats.spec, mats, { seatZ: -0.10, floorY: 0.32, dashZ: 0.58, dashY: 0.78 });
  chassis.add(cockpit.group);
  const wipers = addCommonTrim(chassis, mats, { mirrorX: 0.94, mirrorY: 0.87, mirrorZ: 0.58, handleY: 0.74, handleZ: -0.18, wiperY: 0.84, wiperZ: 0.98 });

  return { wheelCoords, exhaustAnchors, turboFlames, cockpit, wipers, wheelStyle: 'chiron' };
}

// =========================================================================
// 7. MERCEDES-AMG GT BLACK SERIES (Long-hood GT3 Track Coupe)
// =========================================================================
function buildAmgGtBlack(chassis, mats, textures, registerMesh) {
  const wheelCoords = [
    { name: 'FL', x: 0.93, y: 0.35, z: 1.38, radius: 0.35, width: 0.285, front: true, side: 1 },
    { name: 'FR', x: -0.93, y: 0.35, z: 1.38, radius: 0.35, width: 0.285, front: true, side: -1 },
    { name: 'RL', x: 0.96, y: 0.37, z: -1.32, radius: 0.37, width: 0.335, front: false, side: 1 },
    { name: 'RR', x: -0.96, y: 0.37, z: -1.32, radius: 0.37, width: 0.335, front: false, side: -1 },
  ];

  const stations = [
    { z: -2.24, profile: [[0, 0.30], [0.82, 0.32], [0.99, 0.60], [0.95, 0.87], [0.70, 0.91], [0, 0.89]] },
    { z: -1.78, profile: [[0, 0.22], [0.93, 0.24], [1.04, 0.59], [1.00, 0.91], [0.74, 0.95], [0, 0.91]] },
    { z: -1.32, profile: [[0, 0.17], [0.96, 0.19], [1.06, 0.58], [1.02, 0.93], [0.76, 0.96], [0, 0.91]] },
    { z: -0.25, profile: [[0, 0.15], [0.93, 0.17], [1.01, 0.54], [0.96, 0.86], [0.73, 0.89], [0, 0.86]] },
    { z:  0.70, profile: [[0, 0.15], [0.92, 0.17], [0.99, 0.52], [0.94, 0.82], [0.72, 0.84], [0, 0.81]] },
    { z:  1.38, profile: [[0, 0.16], [0.93, 0.18], [0.99, 0.49], [0.92, 0.77], [0.64, 0.75], [0, 0.72]] },
    { z:  1.96, profile: [[0, 0.18], [0.86, 0.20], [0.92, 0.42], [0.82, 0.63], [0.54, 0.60], [0, 0.58]] },
    { z:  2.30, profile: [[0, 0.20], [0.70, 0.22], [0.78, 0.34], [0.68, 0.47], [0.42, 0.46], [0, 0.44]] },
  ];

  const bodyGeo = createLoftedBody(stations, {
    subdivisions: 2,
    wheelArches: [
      { zCenter: 1.38, yCenter: 0.35, radius: 0.40, tuck: 0.23, flare: 0.032 },
      { zCenter: -1.32, yCenter: 0.37, radius: 0.42, tuck: 0.23, flare: 0.04 },
    ],
    archLiftIndices: [1, 2],
  });
  chassis.add(registerMesh(new THREE.Mesh(bodyGeo, mats.paintMat)));
  chassis.add(createWheelWellLiners(wheelCoords));

  // Long-hood cab-rearward AMG GT fastback greenhouse
  const canopy = createGreenhouse([
    { z: -1.38, wBot: 0.76, yBot: 0.90, wTop: 0.58, yTop: 0.96, crown: 0.02 },
    { z: -0.62, wBot: 0.79, yBot: 0.87, wTop: 0.60, yTop: 1.21, crown: 0.032 },
    { z: -0.02, wBot: 0.78, yBot: 0.85, wTop: 0.60, yTop: 1.19, crown: 0.03 },
    { z:  0.66, wBot: 0.76, yBot: 0.82, wTop: 0.66, yTop: 0.84, crown: 0.015 },
  ], {
    glassMat: mats.glassMat,
    pillarMat: mats.trimMat,
    roofMat: mats.carbonMat,
    registerMesh,
  });
  chassis.add(canopy);

  // Iconic wide Panamericana vertical-slat front grille
  const panBox = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 0.08), mats.grilleMat);
  panBox.position.set(0, 0.36, 2.26);
  chassis.add(panBox);
  for (let i = -5; i <= 5; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.25, 0.04), mats.chromeMat);
    slat.position.set(i * 0.095, 0.36, 2.30);
    chassis.add(slat);
  }
  const fSplit = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.045, 0.22), mats.carbonMat);
  fSplit.position.set(0, 0.19, 2.26);
  chassis.add(fSplit);

  for (const side of [-1, 1]) {
    // Hood carbon extraction vents
    const hVent = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.015, 0.38), mats.carbonMat);
    hVent.position.set(side * 0.36, 0.725, 1.38);
    hVent.rotation.x = 0.21;
    chassis.add(hVent);

    // Swept AMG LED headlights (seated flush into nose slope)
    const hl = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.056, 0.20, 2, 0.016), mats.darkChromeMat);
    hl.position.set(side * 0.63, 0.555, 2.02);
    hl.rotation.set(0.42, side * 0.26, 0);
    chassis.add(hl);
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.022, 0.035), mats.headlightMat);
    drl.position.set(side * 0.64, 0.562, 2.12);
    drl.rotation.y = side * 0.24;
    chassis.add(drl);

    // Carbon side skirts & fender gills
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 1.92), mats.carbonMat);
    skirt.position.set(side * 0.96, 0.165, 0.02);
    chassis.add(skirt);
    const gill = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.20, 0.22), mats.carbonMat);
    gill.position.set(side * 0.97, 0.60, 0.76);
    chassis.add(gill);
  }

  // Huge dual-plane Black Series carbon GT3 rear wing
  for (const side of [-0.52, 0.52]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.42, 0.24), mats.carbonMat);
    pylon.position.set(side, 1.09, -2.06);
    pylon.rotation.x = -0.18;
    chassis.add(registerMesh(pylon));
  }
  const wingMain = new THREE.Mesh(new RoundedBoxGeometry(2.04, 0.05, 0.34, 2, 0.02), mats.carbonMat);
  wingMain.position.set(0, 1.32, -2.14);
  wingMain.rotation.x = 0.09;
  chassis.add(registerMesh(wingMain));
  for (const side of [-1.02, 1.02]) {
    const ep = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.32, 0.46), mats.paintMat);
    ep.position.set(side, 1.29, -2.14);
    chassis.add(registerMesh(ep));
  }

  // Slim smoked horizontal AMG tail lamps + plate + quad exhausts
  for (const side of [-1, 1]) {
    const tlBack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.09, 0.05), mats.trimMat);
    tlBack.position.set(side * 0.58, 0.74, -2.23);
    chassis.add(tlBack);
    const tlGlow = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.032, 0.03), mats.haloMat);
    tlGlow.position.set(side * 0.58, 0.74, -2.26);
    chassis.add(tlGlow);
  }
  addPlate(chassis, textures.licensePlates?.amg_gt, 0.54, -2.25);

  const exhaustAnchors = [];
  const turboFlames = [];
  const pipeGeo = new THREE.CylinderGeometry(0.05, 0.054, 0.20, 14).rotateX(Math.PI / 2);
  for (const exX of [-0.66, -0.52, 0.52, 0.66]) {
    const pipe = new THREE.Mesh(pipeGeo, mats.chromeMat);
    pipe.position.set(exX, 0.31, -2.21);
    chassis.add(pipe);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.042, 12), mats.exhaustGlowMat);
    glow.position.set(exX, 0.31, -2.312);
    glow.rotation.y = Math.PI;
    chassis.add(glow);
    const fl = new THREE.Mesh(mats.flameConeGeo, mats.flameOuterMat);
    fl.position.set(exX, 0.31, -2.74);
    fl.visible = false;
    chassis.add(fl);
    turboFlames.push(fl);
    if (Math.abs(exX) > 0.6) {
      const anc = new THREE.Object3D();
      anc.position.set(exX, 0.31, -2.36);
      chassis.add(anc);
      exhaustAnchors.push(anc);
    }
  }

  const cockpit = buildCockpitInterior(mats.spec, mats, { seatZ: -0.34, floorY: 0.34, dashZ: 0.36, dashY: 0.80 });
  chassis.add(cockpit.group);
  const wipers = addCommonTrim(chassis, mats, { mirrorX: 0.92, mirrorY: 0.90, mirrorZ: 0.34, handleY: 0.74, handleZ: -0.32, wiperY: 0.85, wiperZ: 0.64 });

  return { wheelCoords, exhaustAnchors, turboFlames, cockpit, wipers, wheelStyle: 'amg_gt' };
}

// =========================================================================
// 8. AUDI R8 V10 PERFORMANCE (Mid-Engine Wedge + Carbon Sideblade)
// =========================================================================
function buildAudiR8(chassis, mats, textures, registerMesh) {
  const wheelCoords = [
    { name: 'FL', x: 0.91, y: 0.345, z: 1.32, radius: 0.345, width: 0.26, front: true, side: 1 },
    { name: 'FR', x: -0.91, y: 0.345, z: 1.32, radius: 0.345, width: 0.26, front: true, side: -1 },
    { name: 'RL', x: 0.93, y: 0.365, z: -1.32, radius: 0.365, width: 0.32, front: false, side: 1 },
    { name: 'RR', x: -0.93, y: 0.365, z: -1.32, radius: 0.365, width: 0.32, front: false, side: -1 },
  ];

  const stations = [
    { z: -2.22, profile: [[0, 0.30], [0.78, 0.32], [0.96, 0.59], [0.93, 0.85], [0.68, 0.89], [0, 0.86]] },
    { z: -1.78, profile: [[0, 0.22], [0.90, 0.24], [1.01, 0.58], [0.97, 0.89], [0.71, 0.93], [0, 0.89]] },
    { z: -1.32, profile: [[0, 0.17], [0.93, 0.19], [1.02, 0.56], [0.98, 0.91], [0.73, 0.94], [0, 0.89]] },
    { z: -0.40, profile: [[0, 0.15], [0.91, 0.17], [0.98, 0.54], [0.94, 0.86], [0.70, 0.89], [0, 0.85]] },
    { z:  0.55, profile: [[0, 0.15], [0.90, 0.17], [0.96, 0.51], [0.91, 0.81], [0.66, 0.82], [0, 0.78]] },
    { z:  1.32, profile: [[0, 0.16], [0.91, 0.18], [0.96, 0.49], [0.90, 0.75], [0.62, 0.71], [0, 0.67]] },
    { z:  1.92, profile: [[0, 0.18], [0.83, 0.20], [0.89, 0.40], [0.80, 0.58], [0.52, 0.55], [0, 0.52]] },
    { z:  2.24, profile: [[0, 0.20], [0.66, 0.22], [0.74, 0.32], [0.62, 0.42], [0.38, 0.40], [0, 0.38]] },
  ];

  const bodyGeo = createLoftedBody(stations, {
    subdivisions: 2,
    wheelArches: [
      { zCenter: 1.32, yCenter: 0.345, radius: 0.395, tuck: 0.23, flare: 0.028 },
      { zCenter: -1.32, yCenter: 0.365, radius: 0.415, tuck: 0.23, flare: 0.036 },
    ],
    archLiftIndices: [1, 2],
  });
  chassis.add(registerMesh(new THREE.Mesh(bodyGeo, mats.paintMat)));
  chassis.add(createWheelWellLiners(wheelCoords));

  const canopy = createGreenhouse([
    { z: -0.96, wBot: 0.74, yBot: 0.88, wTop: 0.57, yTop: 0.94, crown: 0.018 },
    { z: -0.32, wBot: 0.78, yBot: 0.85, wTop: 0.59, yTop: 1.18, crown: 0.028 },
    { z:  0.28, wBot: 0.77, yBot: 0.81, wTop: 0.59, yTop: 1.16, crown: 0.026 },
    { z:  0.96, wBot: 0.73, yBot: 0.75, wTop: 0.64, yTop: 0.79, crown: 0.014 },
  ], {
    glassMat: mats.glassMat,
    pillarMat: mats.trimMat,
    roofMat: mats.paintMat,
    registerMesh,
  });
  chassis.add(canopy);

  // Wide Singleframe hexagonal honeycomb front grille
  const singleFrame = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.26, 0.08), mats.grilleMat);
  singleFrame.position.set(0, 0.32, 2.21);
  chassis.add(singleFrame);

  for (const side of [-1, 1]) {
    // Signature Audi R8 carbon sideblade behind doors!
    const sideblade = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.50, 0.52), mats.carbonMat);
    sideblade.position.set(side * 0.965, 0.62, -0.58);
    sideblade.rotation.x = -0.14;
    chassis.add(registerMesh(sideblade));

    // Sharp Audi Laser LED headlight strips (seated flush into nose slope)
    const hl = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.052, 0.19, 2, 0.016), mats.darkChromeMat);
    hl.position.set(side * 0.61, 0.505, 1.98);
    hl.rotation.set(0.44, side * 0.24, 0);
    chassis.add(hl);
    const bladeLed = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.019, 0.028), mats.headlightMat);
    bladeLed.position.set(side * 0.62, 0.508, 2.08);
    bladeLed.rotation.y = side * 0.24;
    chassis.add(bladeLed);

    // Tall rear side vents + LED strip
    const rearVent = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.20, 0.07), mats.grilleMat);
    rearVent.position.set(side * 0.56, 0.54, -2.19);
    chassis.add(rearVent);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.035, 0.04), mats.haloMat);
    tl.position.set(side * 0.58, 0.72, -2.23);
    chassis.add(tl);
  }

  // Rear glass deck showing V10 intake plenums
  for (const side of [-0.18, 0.18]) {
    const v10 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.62), mats.v12ValveMat);
    v10.position.set(side, 0.84, -1.36);
    chassis.add(v10);
  }
  const deckGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.74), mats.clearLensMat);
  deckGlass.rotation.x = -Math.PI / 2 - 0.04;
  deckGlass.position.set(0, 0.905, -1.36);
  chassis.add(deckGlass);

  addPlate(chassis, textures.licensePlates?.audi_r8, 0.54, -2.24);

  const exhaustAnchors = [];
  const turboFlames = [];
  const pipeGeo = new THREE.CylinderGeometry(0.065, 0.072, 0.20, 14).rotateX(Math.PI / 2);
  for (const exX of [-0.54, 0.54]) {
    const pipe = new THREE.Mesh(pipeGeo, mats.chromeMat);
    pipe.scale.set(1.32, 0.84, 1.0);
    pipe.position.set(exX, 0.34, -2.19);
    chassis.add(pipe);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.052, 12), mats.exhaustGlowMat);
    glow.position.set(exX, 0.34, -2.292);
    glow.rotation.y = Math.PI;
    chassis.add(glow);
    const fl = new THREE.Mesh(mats.flameConeGeo, mats.flameOuterMat);
    fl.position.set(exX, 0.34, -2.72);
    fl.visible = false;
    chassis.add(fl);
    turboFlames.push(fl);
    const anc = new THREE.Object3D();
    anc.position.set(exX, 0.34, -2.35);
    chassis.add(anc);
    exhaustAnchors.push(anc);
  }

  const cockpit = buildCockpitInterior(mats.spec, mats, { seatZ: -0.14, floorY: 0.31, dashZ: 0.56, dashY: 0.76 });
  chassis.add(cockpit.group);
  const wipers = addCommonTrim(chassis, mats, { mirrorX: 0.91, mirrorY: 0.86, mirrorZ: 0.56, handleY: 0.72, handleZ: -0.18, wiperY: 0.82, wiperZ: 0.94 });

  return { wheelCoords, exhaustAnchors, turboFlames, cockpit, wipers, wheelStyle: 'audi_r8' };
}

// =========================================================================
// 9. McLAREN P1 GTR (Hybrid Hypercar with Teardrop Canopy & Roof Snorkel)
// =========================================================================
function buildMcLarenP1(chassis, mats, textures, registerMesh) {
  const wheelCoords = [
    { name: 'FL', x: 0.91, y: 0.345, z: 1.32, radius: 0.345, width: 0.265, front: true, side: 1 },
    { name: 'FR', x: -0.91, y: 0.345, z: 1.32, radius: 0.345, width: 0.265, front: true, side: -1 },
    { name: 'RL', x: 0.94, y: 0.37, z: -1.34, radius: 0.37, width: 0.335, front: false, side: 1 },
    { name: 'RR', x: -0.94, y: 0.37, z: -1.34, radius: 0.37, width: 0.335, front: false, side: -1 },
  ];

  const stations = [
    { z: -2.28, profile: [[0, 0.30], [0.80, 0.32], [0.96, 0.58], [0.92, 0.84], [0.66, 0.87], [0, 0.84]] },
    { z: -1.80, profile: [[0, 0.20], [0.92, 0.22], [1.01, 0.57], [0.97, 0.88], [0.70, 0.91], [0, 0.87]] },
    { z: -1.34, profile: [[0, 0.16], [0.94, 0.18], [1.02, 0.56], [0.98, 0.90], [0.72, 0.93], [0, 0.88]] },
    { z: -0.35, profile: [[0, 0.14], [0.88, 0.16], [0.95, 0.52], [0.90, 0.84], [0.66, 0.87], [0, 0.83]] },
    { z:  0.58, profile: [[0, 0.14], [0.90, 0.16], [0.96, 0.49], [0.90, 0.79], [0.64, 0.80], [0, 0.76]] },
    { z:  1.32, profile: [[0, 0.15], [0.91, 0.17], [0.96, 0.48], [0.89, 0.74], [0.60, 0.69], [0, 0.64]] },
    { z:  1.94, profile: [[0, 0.17], [0.83, 0.19], [0.89, 0.39], [0.79, 0.56], [0.51, 0.53], [0, 0.49]] },
    { z:  2.28, profile: [[0, 0.19], [0.66, 0.21], [0.74, 0.31], [0.62, 0.40], [0.36, 0.38], [0, 0.35]] },
  ];

  const bodyGeo = createLoftedBody(stations, {
    subdivisions: 2,
    wheelArches: [
      { zCenter: 1.32, yCenter: 0.345, radius: 0.395, tuck: 0.24, flare: 0.032 },
      { zCenter: -1.34, yCenter: 0.37, radius: 0.42, tuck: 0.24, flare: 0.04 },
    ],
    archLiftIndices: [1, 2],
  });
  chassis.add(registerMesh(new THREE.Mesh(bodyGeo, mats.paintMat)));
  chassis.add(createWheelWellLiners(wheelCoords));

  // Signature teardrop P1 cockpit bubble
  const canopy = createGreenhouse([
    { z: -0.92, wBot: 0.70, yBot: 0.86, wTop: 0.48, yTop: 0.94, crown: 0.024 },
    { z: -0.28, wBot: 0.76, yBot: 0.84, wTop: 0.54, yTop: 1.15, crown: 0.034 },
    { z:  0.30, wBot: 0.75, yBot: 0.79, wTop: 0.54, yTop: 1.13, crown: 0.032 },
    { z:  0.98, wBot: 0.70, yBot: 0.73, wTop: 0.60, yTop: 0.76, crown: 0.014 },
  ], {
    glassMat: mats.glassMat,
    pillarMat: mats.carbonMat,
    roofMat: mats.carbonMat,
    registerMesh,
  });
  chassis.add(canopy);

  // Signature carbon roof snorkel air scoop!
  const snorkel = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.11, 0.62, 2, 0.03), mats.carbonMat);
  snorkel.position.set(0, 1.20, -0.34);
  chassis.add(registerMesh(snorkel));

  // High swan-neck P1 GTR hypercar rear wing
  for (const side of [-0.46, 0.46]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.48, 0.24), mats.carbonMat);
    pylon.position.set(side, 1.11, -2.06);
    pylon.rotation.x = -0.22;
    chassis.add(registerMesh(pylon));
  }
  const p1Wing = new THREE.Mesh(new RoundedBoxGeometry(2.02, 0.052, 0.36, 2, 0.02), mats.paintMat);
  p1Wing.position.set(0, 1.35, -2.14);
  p1Wing.rotation.x = 0.08;
  chassis.add(registerMesh(p1Wing));

  for (const side of [-1, 1]) {
    // Deep door carbon air channels
    const doorChan = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.92), mats.carbonMat);
    doorChan.position.set(side * 0.90, 0.56, -0.35);
    chassis.add(doorChan);

    // Boomerang / crescent McLaren LED headlights (seated flush into fender slope)
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.032, 0.065), mats.headlightMat);
    hl.position.set(side * 0.60, 0.485, 2.04);
    hl.rotation.set(0.42, side * 0.34, side * -0.22);
    chassis.add(hl);

    // Sweeping rear LED light blade around giant rear mesh
    const tlBlade = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.026, 0.04), mats.haloMat);
    tlBlade.position.set(side * 0.54, 0.72, -2.26);
    tlBlade.rotation.z = side * 0.14;
    chassis.add(tlBlade);
  }

  const rMesh = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.36, 0.07), mats.grilleMat);
  rMesh.position.set(0, 0.58, -2.22);
  chassis.add(rMesh);
  addPlate(chassis, textures.licensePlates?.mclaren_p1, 0.44, -2.26);

  // Giant iconic central hexagonal P1 Inconel exhaust!
  const centerPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.24, 6).rotateX(Math.PI / 2), mats.titaniumMat);
  centerPipe.position.set(0, 0.66, -2.24);
  chassis.add(centerPipe);
  const centerGlow = new THREE.Mesh(new THREE.CircleGeometry(0.092, 6), mats.exhaustGlowMat);
  centerGlow.position.set(0, 0.66, -2.362);
  centerGlow.rotation.y = Math.PI;
  chassis.add(centerGlow);
  const fl = new THREE.Mesh(mats.flameConeGeo, mats.flameOuterMat);
  fl.scale.set(1.35, 1.35, 1.25);
  fl.position.set(0, 0.66, -2.86);
  fl.visible = false;
  chassis.add(fl);
  const anc = new THREE.Object3D();
  anc.position.set(0, 0.66, -2.40);
  chassis.add(anc);

  const cockpit = buildCockpitInterior(mats.spec, mats, { seatZ: -0.14, floorY: 0.30, dashZ: 0.54, dashY: 0.74 });
  chassis.add(cockpit.group);
  const wipers = addCommonTrim(chassis, mats, { mirrorX: 0.91, mirrorY: 0.85, mirrorZ: 0.56, handleY: 0.72, handleZ: -0.16, wiperY: 0.81, wiperZ: 0.94 });

  return { wheelCoords, exhaustAnchors: [anc], turboFlames: [fl], cockpit, wipers, wheelStyle: 'mclaren_p1' };
}

// =========================================================================
// MAIN EXPORT
// =========================================================================
export function buildCarModel(spec, textures, { csm = null } = {}) {
  const root = new THREE.Group();
  root.name = `Car_${spec.id}`;
  root.userData.isVelocityRoot = true;

  const chassis = new THREE.Group();
  root.add(chassis);

  const velocityMeshes = [];

  const paintMat = createClearcoatFlakeMaterial({
    color: spec.paintColor,
    flakeColor: spec.flakeColor,
    flakeNormalMap: textures.flakeNormal,
    metalness: 0.68,
    roughness: 0.20,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    flakeScale: 28.0,
    flakeIntensity: 0.82,
    csm,
  });

  const mats = {
    spec,
    paintMat,
    carbonMat: new THREE.MeshStandardMaterial({
      map: textures.carbon,
      color: 0xffffff,
      metalness: 0.42,
      roughness: 0.30,
    }),
    grilleMat: new THREE.MeshStandardMaterial({
      map: textures.grilleMesh || null,
      color: textures.grilleMesh ? 0xffffff : 0x101216,
      roughness: 0.68,
      metalness: 0.45,
    }),
    trimMat: new THREE.MeshStandardMaterial({
      color: 0x14161b,
      roughness: 0.52,
      metalness: 0.18,
    }),
    interiorMat: new THREE.MeshStandardMaterial({
      color: 0x1c1e24,
      roughness: 0.90,
      metalness: 0.04,
    }),
    glassMat: new THREE.MeshPhysicalMaterial({
      color: 0x07101c,
      metalness: 0.12,
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.015,
      reflectivity: 1.0,
      transparent: true,
      opacity: 0.82,
      envMapIntensity: 2.5,
    }),
    clearLensMat: new THREE.MeshPhysicalMaterial({
      color: 0xeef4ff,
      metalness: 0.05,
      roughness: 0.04,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.34,
      envMapIntensity: 2.0,
    }),
    darkChromeMat: new THREE.MeshStandardMaterial({
      color: 0x1b2029,
      metalness: 0.88,
      roughness: 0.22,
    }),
    chromeMat: new THREE.MeshStandardMaterial({
      color: 0xd8dee6,
      metalness: 0.96,
      roughness: 0.14,
    }),
    titaniumMat: new THREE.MeshStandardMaterial({
      color: 0xbac4d4,
      metalness: 0.94,
      roughness: 0.18,
    }),
    exhaustBlueMat: new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.22,
      metalness: 0.92,
      roughness: 0.20,
    }),
    v12ValveMat: new THREE.MeshStandardMaterial({
      color: 0xc21e1e,
      metalness: 0.55,
      roughness: 0.36,
    }),
    f40RedEngineMat: new THREE.MeshStandardMaterial({
      color: 0xb81a1f,
      metalness: 0.25,
      roughness: 0.65,
    }),
    rimMat: new THREE.MeshStandardMaterial({
      color: spec.rimColor,
      metalness: 0.92,
      roughness: 0.20,
    }),
    lipMat: new THREE.MeshStandardMaterial({
      color: spec.id === 'f40' ? 0xd8dde5 : 0xb8c0cc,
      metalness: 0.96,
      roughness: 0.14,
    }),
    rotorMat: new THREE.MeshStandardMaterial({
      map: textures.brakeRotor,
      metalness: 0.78,
      roughness: 0.36,
      emissive: 0x000000,
      emissiveIntensity: 0.0,
    }),
    caliperMat: new THREE.MeshStandardMaterial({
      color: spec.caliperColor,
      metalness: 0.42,
      roughness: 0.26,
    }),
    tireMat: new THREE.MeshStandardMaterial({
      map: textures.tireTread,
      color: 0x1e2026,
      roughness: 0.90,
      metalness: 0.04,
    }),
    sidewallMat: new THREE.MeshStandardMaterial({
      map: textures.tireSidewall || null,
      color: textures.tireSidewall ? 0xffffff : 0x1c1e22,
      roughness: 0.82,
      metalness: 0.04,
      transparent: false,
    }),
    accentMat: new THREE.MeshStandardMaterial({
      color: spec.caliperColor,
      metalness: 0.65,
      roughness: 0.25,
    }),
    headlightMat: new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      emissive: 0xfff2d6,
      emissiveIntensity: 0.85,
      metalness: 0.25,
      roughness: 0.08,
      envMapIntensity: 1.5,
    }),
    haloMat: new THREE.MeshStandardMaterial({
      color: 0xff2218,
      emissive: 0xff1a12,
      emissiveIntensity: 1.55,
      roughness: 0.15,
    }),
    exhaustGlowMat: new THREE.MeshBasicMaterial({ color: 0x1b1512 }),
    flameOuterMat: new THREE.MeshBasicMaterial({
      color: 0x00d9ff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    flameConeGeo: new THREE.ConeGeometry(0.072, 0.92, 10).rotateX(-Math.PI / 2),
  };

  if (csm) {
    csm.setupMaterial(mats.carbonMat);
    csm.setupMaterial(mats.trimMat);
    csm.setupMaterial(mats.rimMat);
    csm.setupMaterial(mats.tireMat);
  }

  function registerMesh(mesh, cast = true, vel = true) {
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    if (vel) velocityMeshes.push(mesh);
    return mesh;
  }

  let built;
  if (spec.id === 'gtr35') built = buildNissanGTR(chassis, mats, textures, registerMesh);
  else if (spec.id === 'huracan') built = buildLamborghiniHuracan(chassis, mats, textures, registerMesh);
  else if (spec.id === 'f40') built = buildFerrariF40(chassis, mats, textures, registerMesh);
  else if (spec.id === 'bmw_m5') built = buildBmwM5(chassis, mats, textures, registerMesh);
  else if (spec.id === 'chiron') built = buildBugattiChiron(chassis, mats, textures, registerMesh);
  else if (spec.id === 'amg_gt') built = buildAmgGtBlack(chassis, mats, textures, registerMesh);
  else if (spec.id === 'audi_r8') built = buildAudiR8(chassis, mats, textures, registerMesh);
  else if (spec.id === 'mclaren_p1') built = buildMcLarenP1(chassis, mats, textures, registerMesh);
  else built = buildPorsche911(chassis, mats, textures, registerMesh);

  // Single lightweight additive radial Underglow Neon plane under chassis (zero extra lights!)
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 256;
  const gCtx = glowCanvas.getContext('2d');
  const ug = gCtx.createRadialGradient(64, 128, 12, 64, 128, 120);
  ug.addColorStop(0, 'rgba(255,255,255,0.92)');
  ug.addColorStop(0.55, 'rgba(255,255,255,0.48)');
  ug.addColorStop(1, 'rgba(255,255,255,0.0)');
  gCtx.fillStyle = ug;
  gCtx.fillRect(0, 0, 128, 256);
  const underglowTex = new THREE.CanvasTexture(glowCanvas);
  const underglowMat = new THREE.MeshBasicMaterial({
    map: underglowTex,
    color: 0x00e5ff,
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const ugW = (spec.id === 'bmw_m5' || spec.id === 'chiron' || spec.id === 'amg_gt') ? 3.10 : 2.9;
  const ugL = (spec.id === 'bmw_m5' || spec.id === 'chiron') ? 5.65 : 5.30;
  const underglowGeo = new THREE.PlaneGeometry(ugW, ugL);
  underglowGeo.rotateX(-Math.PI / 2);
  const underglowMesh = new THREE.Mesh(underglowGeo, underglowMat);
  underglowMesh.position.y = 0.022;
  underglowMesh.visible = false;
  root.add(underglowMesh);

  // Functional white reverse lights on rear bumper of all 6 vehicles
  const revMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.15 });
  for (const side of [-0.48, 0.48]) {
    const revLamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.03), revMat);
    revLamp.position.set(side, 0.52, -2.29);
    chassis.add(revLamp);
  }

  // Soft Feathered Headlight Road Pool + Volumetric Xenon Beams (ZERO hard polygonal cone edges!)
  const beamGroup = new THREE.Group();
  const beamLen = 11.5;
  const beamShaderMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(0xfff4dc) },
      uIntensity: { value: 0.048 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        // vUv.y = 1.0 at headlight apex -> 0.0 far ahead on road
        float along = 1.0 - vUv.y;
        float entryFade = smoothstep(0.0, 0.12, along);
        float distFade = pow(max(0.0, 1.0 - along), 2.35);
        float edgeFade = pow(max(0.0, abs(dot(normalize(vNormalView), normalize(vViewDir)))), 2.2);
        float alpha = uIntensity * entryFade * distFade * edgeFade;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
  // Rotate -PI/2 so ConeGeometry apex (+y) sits flush at the headlight (z = +2.25) and widens forward!
  // Slight downward pitch aims volumetric cones toward the road to match the real low-beam cutoff.
  const beamGeo = new THREE.ConeGeometry(1.75, beamLen, 16, 1, true);
  beamGeo.rotateX(-Math.PI / 2);
  for (const side of [-0.62, 0.62]) {
    const beam = new THREE.Mesh(beamGeo, beamShaderMat);
    beam.position.set(side, 0.56, 2.25 + beamLen * 0.5);
    beam.rotation.x = 0.048;
    beamGroup.add(beam);
  }

  // Real forward-facing low-beam SpotLights that illuminate the road, kerbs, walls & cars ahead at night
  // Merged twin-beam spread with high penumbra eliminates any hard rectangle or dark center seam.
  const headSpotLights = [];
  for (const side of [-0.62, 0.62]) {
    const spot = new THREE.SpotLight(0xfff4dc, 0.0, 68, Math.PI * 0.22, 0.72, 1.35);
    spot.position.set(side, 0.62, 2.22);
    const target = new THREE.Object3D();
    target.position.set(side * 0.25, 0.0, 26.0);
    chassis.add(target);
    spot.target = target;
    chassis.add(spot);
    headSpotLights.push(spot);
  }

  // Subtle radial xenon lens glint sprites (realistic soft glow at the headlight lens, zero boxy edges)
  const glintCv = document.createElement('canvas');
  glintCv.width = 64; glintCv.height = 64;
  const glintCtx = glintCv.getContext('2d');
  const glintGrad = glintCtx.createRadialGradient(32, 32, 1, 32, 32, 31);
  glintGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
  glintGrad.addColorStop(0.22, 'rgba(255, 244, 214, 0.62)');
  glintGrad.addColorStop(0.55, 'rgba(255, 236, 190, 0.16)');
  glintGrad.addColorStop(1.0, 'rgba(255, 236, 190, 0.0)');
  glintCtx.fillStyle = glintGrad;
  glintCtx.fillRect(0, 0, 64, 64);
  const glintTex = new THREE.CanvasTexture(glintCv);
  glintTex.colorSpace = THREE.SRGBColorSpace;
  const glintMat = new THREE.SpriteMaterial({
    map: glintTex,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const side of [-0.62, 0.62]) {
    const sp = new THREE.Sprite(glintMat);
    sp.position.set(side, 0.57, 2.26);
    sp.scale.set(0.58, 0.42, 1);
    beamGroup.add(sp);
  }
  // Soft feathered twin-projector ground light pool decal on the asphalt ahead of the bumper
  const poolCv = document.createElement('canvas');
  poolCv.width = 128; poolCv.height = 256;
  const pCtx = poolCv.getContext('2d');
  pCtx.clearRect(0, 0, 128, 256);
  for (const cx of [42, 86]) {
    const pg = pCtx.createRadialGradient(cx, 224, 4, cx, 118, 120);
    pg.addColorStop(0.0, 'rgba(255, 246, 224, 0.62)');
    pg.addColorStop(0.28, 'rgba(255, 242, 212, 0.30)');
    pg.addColorStop(0.68, 'rgba(240, 238, 230, 0.08)');
    pg.addColorStop(1.0, 'rgba(240, 238, 230, 0.0)');
    pCtx.fillStyle = pg;
    pCtx.fillRect(0, 0, 128, 256);
  }
  const poolTex = new THREE.CanvasTexture(poolCv);
  poolTex.colorSpace = THREE.SRGBColorSpace;
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const poolMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 15.5), poolMat);
  poolMesh.rotation.x = -Math.PI / 2;
  poolMesh.position.set(0, 0.055, 9.8);
  poolMesh.visible = false;
  beamGroup.add(poolMesh);

  beamGroup.visible = false;
  chassis.add(beamGroup);

  // Optional aftermarket spoilers (toggleable in Garage!)
  const optLipSpoiler = new THREE.Mesh(new RoundedBoxGeometry(1.52, 0.045, 0.24, 2, 0.018), mats.carbonMat);
  optLipSpoiler.position.set(0, 0.96, -2.14);
  optLipSpoiler.rotation.x = -0.18;
  optLipSpoiler.visible = false;
  chassis.add(optLipSpoiler);

  const optGtWing = new THREE.Group();
  for (const side of [-0.44, 0.44]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.46, 0.22), mats.carbonMat);
    pylon.position.set(side, 1.12, -2.08);
    pylon.rotation.x = -0.22;
    optGtWing.add(pylon);
  }
  const gtBlade = new THREE.Mesh(new RoundedBoxGeometry(2.04, 0.055, 0.36, 2, 0.02), mats.carbonMat);
  gtBlade.position.set(0, 1.36, -2.18);
  gtBlade.rotation.x = 0.12;
  optGtWing.add(gtBlade);
  for (const side of [-1.02, 1.02]) {
    const ep = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.30, 0.46), mats.paintMat);
    ep.position.set(side, 1.32, -2.18);
    optGtWing.add(ep);
  }
  optGtWing.visible = false;
  chassis.add(optGtWing);

  const wheels = [];
  for (const wc of built.wheelCoords) {
    const wObj = createRealisticWheel({
      style: built.wheelStyle,
      radius: wc.radius,
      width: wc.width,
      side: wc.side,
      materials: mats,
      registerMesh,
    });
    wObj.steerPivot.position.set(wc.x, wc.y - 0.02, wc.z);
    wObj.front = wc.front;
    root.add(wObj.steerPivot);
    wheels.push(wObj);
  }

  const blobGeo = new THREE.PlaneGeometry(2.34, 4.92);
  blobGeo.rotateX(-Math.PI / 2);
  const blobCanvas = document.createElement('canvas');
  blobCanvas.width = 128;
  blobCanvas.height = 256;
  const bCtx = blobCanvas.getContext('2d');
  // Two-stage heavy chassis-core AO contact shadow + soft feathered penumbra
  const g = bCtx.createRadialGradient(64, 128, 16, 64, 128, 122);
  g.addColorStop(0, 'rgba(0,0,0,0.98)');
  g.addColorStop(0.46, 'rgba(0,0,0,0.82)');
  g.addColorStop(0.76, 'rgba(0,0,0,0.34)');
  g.addColorStop(1, 'rgba(0,0,0,0.0)');
  bCtx.fillStyle = g;
  bCtx.fillRect(0, 0, 128, 256);
  const blobTex = new THREE.CanvasTexture(blobCanvas);
  const blob = new THREE.Mesh(
    blobGeo,
    new THREE.MeshBasicMaterial({
      map: blobTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.94,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  blob.position.y = 0.015;
  root.add(blob);

  const tireShadowGeo = new THREE.CircleGeometry(0.42, 16);
  tireShadowGeo.rotateX(-Math.PI / 2);
  tireShadowGeo.scale(0.78, 1.0, 1.42);
  const tireShadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  for (const wc of built.wheelCoords) {
    const ts = new THREE.Mesh(tireShadowGeo, tireShadowMat);
    ts.position.set(wc.x, 0.018, wc.z);
    root.add(ts);
  }

  function setDynamicEnvMap(envTex) {
    const reflectiveMats = [
      paintMat, mats.glassMat, mats.clearLensMat, mats.rimMat,
      mats.lipMat, mats.chromeMat, mats.darkChromeMat, mats.titaniumMat,
    ];
    for (const m of reflectiveMats) {
      m.envMap = envTex;
      m.needsUpdate = true;
    }
  }

  const basePaintColor = new THREE.Color(spec.paintColor);
  const scorchedPaintColor = new THREE.Color(0x2b2623);
  const _workPaintColor = new THREE.Color();
  let headlightsBoost = false;

  function setPaint(paintHex, flakeHex) {
    basePaintColor.set(paintHex);
    paintMat.color.copy(basePaintColor);
    if (flakeHex !== undefined && paintMat.userData.flakeUniforms) {
      paintMat.userData.flakeUniforms.uFlakeColor.value.set(flakeHex);
    }
  }

  const baseRimColor = new THREE.Color(spec.rimColor);
  const baseCaliperColor = new THREE.Color(spec.caliperColor);
  let showroomRevTimer = 0;

  function setPaintFinish(finishId = 'metallic') {
    const f = PAINT_FINISHES[finishId] || PAINT_FINISHES.metallic;
    paintMat.metalness = f.metalness;
    paintMat.roughness = f.roughness;
    paintMat.clearcoat = f.clearcoat;
    paintMat.clearcoatRoughness = f.clearcoatRoughness;
    if (paintMat.userData.flakeUniforms) {
      paintMat.userData.flakeUniforms.uFlakeIntensity.value = f.flakeIntensity;
    }
    paintMat.needsUpdate = true;
  }

  function setRimColor(hex) {
    if (hex === null || hex === undefined) mats.rimMat.color.copy(baseRimColor);
    else mats.rimMat.color.set(hex);
  }

  function setCaliperColor(hex) {
    if (hex === null || hex === undefined) mats.caliperMat.color.copy(baseCaliperColor);
    else mats.caliperMat.color.set(hex);
  }

  function setUnderglow(hex) {
    if (hex === null || hex === undefined) {
      underglowMesh.visible = false;
    } else {
      underglowMat.color.set(hex);
      underglowMesh.visible = true;
    }
  }

  function triggerShowroomRev() {
    showroomRevTimer = 1.15;
  }

  function updateShowroomFx(dt) {
    if (showroomRevTimer > 0) {
      showroomRevTimer = Math.max(0, showroomRevTimer - dt);
      const t = showroomRevTimer / 1.15;
      // Dramatic V8/V10 engine torque rock + vivid orange-to-cyan exhaust backfire flames!
      const rock = Math.sin(t * Math.PI * 7.0) * 0.028 * t;
      chassis.rotation.z = rock;
      chassis.rotation.x = -0.016 * t;
      const flash = showroomRevTimer > 0.12 && Math.sin(showroomRevTimer * 52) > 0.05;
      const cyanPop = Math.sin(showroomRevTimer * 36) > 0.58;
      mats.flameOuterMat.color.setHex(cyanPop ? 0x00d9ff : 0xff7b1a);
      mats.exhaustGlowMat.color.setHex(flash ? (cyanPop ? 0x66f2ff : 0xffcc44) : 0xff6212);
      const fScale = flash ? (0.72 + Math.random() * 0.65) : 0;
      for (const fl of built.turboFlames) {
        fl.visible = flash;
        if (flash) fl.scale.set(1.0 + Math.random() * 0.25, 1.0 + Math.random() * 0.25, fScale);
      }
      if (showroomRevTimer === 0) {
        chassis.rotation.set(0, 0, 0);
        mats.exhaustGlowMat.color.setHex(0x1b1512);
        for (const fl of built.turboFlames) fl.visible = false;
      }
    }
  }

  // Floating Overhead Driver Name + Live Position Badge (THREE.Sprite stays upright!)
  const badgeCanvas = document.createElement('canvas');
  badgeCanvas.width = 320;
  badgeCanvas.height = 84;
  const badgeCtx = badgeCanvas.getContext('2d');
  const badgeTex = new THREE.CanvasTexture(badgeCanvas);
  badgeTex.colorSpace = THREE.SRGBColorSpace;
  const badgeMat = new THREE.SpriteMaterial({
    map: badgeTex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const badgeSprite = new THREE.Sprite(badgeMat);
  badgeSprite.position.set(0, 2.28, 0);
  badgeSprite.scale.set(2.55, 0.67, 1);
  badgeSprite.visible = false;
  badgeSprite.renderOrder = 20;
  root.add(badgeSprite);
  let lastBadgeKey = '';

  function setOverheadTag(name, place, accentHex = '#e8b85a', visible = true) {
    badgeSprite.visible = !!visible;
    if (!visible) return;
    const rankStr = String(place || '').toUpperCase();
    const nm = String(name || 'DRIVER').toUpperCase().slice(0, 14);
    const key = `${rankStr}|${nm}|${accentHex}`;
    if (key === lastBadgeKey) return;
    lastBadgeKey = key;

    const ctx = badgeCtx;
    ctx.clearRect(0, 0, 320, 84);
    const isFirst = rankStr === '1ST' || rankStr.includes('READY');
    const pillBg = 'rgba(10, 14, 22, 0.88)';
    const strokeCol = isFirst ? '#ffd980' : accentHex;

    // Rounded backdrop pill
    ctx.fillStyle = pillBg;
    ctx.beginPath();
    ctx.roundRect(14, 10, 292, 54, 27);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = strokeCol;
    ctx.stroke();

    // Small downward pointer triangle
    ctx.fillStyle = strokeCol;
    ctx.beginPath();
    ctx.moveTo(150, 64);
    ctx.lineTo(170, 64);
    ctx.lineTo(160, 79);
    ctx.closePath();
    ctx.fill();

    // Rank/Status badge box on left
    const hasRank = rankStr.length > 0;
    if (hasRank) {
      ctx.fillStyle = strokeCol;
      ctx.beginPath();
      ctx.roundRect(22, 18, 76, 38, 19);
      ctx.fill();
      ctx.fillStyle = '#0c0f14';
      ctx.font = '900 22px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rankStr.slice(0, 6), 60, 38);
    }

    // Driver name text
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 24px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = hasRank ? 'left' : 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(nm, hasRank ? 112 : 160, 38, hasRank ? 182 : 264);

    badgeTex.needsUpdate = true;
  }

  function setBadgeLayer(layerNum) {
    badgeSprite.layers.set(layerNum);
  }

  function setSpoilerStyle(style = 'stock') {
    optLipSpoiler.visible = style === 'lip';
    optGtWing.visible = style === 'gt3';
  }

  function setHeadlightsOn(on) {
    headlightsBoost = !!on;
    mats.headlightMat.emissiveIntensity = on ? 3.2 : 0.85;
    mats.haloMat.emissiveIntensity = on ? 3.1 : 1.55;
    beamGroup.visible = !!on;
    for (const spot of headSpotLights) {
      spot.intensity = on ? 125.0 : 0.0;
    }
  }

  function setDriverVisible(visible) {
    built.cockpit.driverGroup.visible = !!visible;
  }

  function setHelmetVisible(visible) {
    built.cockpit.driverGroup.visible = !!visible;
  }

  function setLOD(lowDetail) {
    built.wipers.forEach((w) => { w.visible = !lowDetail; });
  }

  function updateVisuals({
    wheelSpin, steerAngle, pitch, roll, braking, reversing = false, handbrake, throttle,
    speed, turboActive = false, backfireActive = false, damage = 0,
    repairGlow = 0, wipersOn = false, dt,
  }) {
    revMat.opacity = reversing ? 0.96 : 0.14;
    const dmgTilt = damage > 0.25 ? damage * 0.045 : 0.0;
    const engineShake = damage > 0.55 ? Math.sin(performance.now() * 0.06) * damage * 0.015 : 0.0;
    chassis.rotation.x = pitch + dmgTilt * 0.6;
    chassis.rotation.z = roll + dmgTilt + engineShake;
    chassis.position.y = -Math.min(0.055, Math.abs(speed) * 0.00075);

    _workPaintColor.copy(basePaintColor).lerp(scorchedPaintColor, damage * 0.55);
    if (repairGlow > 0.01) {
      _workPaintColor.lerp(new THREE.Color(0x38ff94), repairGlow * 0.45);
    }
    paintMat.color.copy(_workPaintColor);

    const flick = damage > 0.65 && Math.sin(performance.now() * 0.03) > 0.6;
    mats.headlightMat.emissiveIntensity = flick ? 0.15 : (headlightsBoost ? 3.2 : 0.85);

    for (const w of wheels) {
      if (w.front) w.steerPivot.rotation.y = steerAngle;
      w.spinPivot.rotation.x += wheelSpin * dt;
    }

    built.cockpit.wheelRim.rotation.z = -steerAngle * 2.4;
    if (wipersOn) {
      const sweep = Math.sin(performance.now() * 0.008) * 0.72;
      built.wipers[0].rotation.z = sweep;
      built.wipers[1].rotation.z = sweep;
    } else {
      built.wipers[0].rotation.z = -0.68;
      built.wipers[1].rotation.z = -0.68;
    }

    mats.haloMat.emissiveIntensity = braking || handbrake ? 4.8 : (headlightsBoost ? 2.6 : 1.35);
    const brakeGlow = braking && Math.abs(speed) > 12;
    mats.rotorMat.emissive.setHex(brakeGlow ? 0xff4512 : 0x000000);
    mats.rotorMat.emissiveIntensity = brakeGlow ? 1.35 : 0.0;

    const hot = turboActive || backfireActive || (throttle > 0.65 && Math.abs(speed) > 8);
    mats.exhaustGlowMat.color.setHex(
      turboActive ? 0x55f0ff : (backfireActive ? 0xffbb33 : (hot ? 0xff8c32 : 0x1b1512))
    );

    const showFlame = turboActive || backfireActive;
    mats.flameOuterMat.color.setHex(turboActive ? 0x00d9ff : 0xff8c1a);
    const fScale = turboActive ? (0.85 + Math.random() * 0.65) : (backfireActive ? (0.45 + Math.random() * 0.45) : 0);
    for (const fl of built.turboFlames) {
      fl.visible = showFlame;
      if (showFlame) {
        fl.scale.set(0.85 + Math.random() * 0.35, 0.85 + Math.random() * 0.35, fScale);
      }
    }
  }

  const _worldExhaust = new THREE.Vector3();
  function getExhaustWorldCenter() {
    if (built.exhaustAnchors.length === 0) return root.position.clone();
    built.exhaustAnchors[0].getWorldPosition(_worldExhaust);
    if (built.exhaustAnchors.length > 1) {
      const tmp = new THREE.Vector3();
      built.exhaustAnchors[1].getWorldPosition(tmp);
      return _worldExhaust.add(tmp).multiplyScalar(0.5).clone();
    }
    return _worldExhaust.clone();
  }

  return {
    root,
    chassis,
    wheels,
    velocityMeshes,
    paintMat,
    setDynamicEnvMap,
    updateVisuals,
    getExhaustWorldCenter,
    setPaint,
    setPaintFinish,
    setRimColor,
    setCaliperColor,
    setUnderglow,
    triggerShowroomRev,
    updateShowroomFx,
    setOverheadTag,
    setBadgeLayer,
    setSpoilerStyle,
    setHeadlightsOn,
    setDriverVisible,
    setHelmetVisible,
    setLOD,
  };
}
