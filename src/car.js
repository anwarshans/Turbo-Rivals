import * as THREE from 'three';
import { RoundedBoxGeometry } from '../vendor/addons/geometries/RoundedBoxGeometry.js';
import { createClearcoatFlakeMaterial } from './shaders/carPaint.js';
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

  for (let i = -5; i <= 5; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.44), mats.trimMat);
    slat.position.set(i * 0.068, 0.925, -1.62);
    slat.rotation.x = 0.08;
    chassis.add(slat);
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
// 3. LAMBORGHINI AVENTADOR (LP 780-4)
// =========================================================================
function buildLamborghiniAventador(chassis, mats, textures, registerMesh) {
  const wheelCoords = [
    { name: 'FL', x: 0.92, y: 0.355, z: 1.36, radius: 0.355, width: 0.275, front: true, side: 1 },
    { name: 'FR', x: -0.92, y: 0.355, z: 1.36, radius: 0.355, width: 0.275, front: true, side: -1 },
    { name: 'RL', x: 0.95, y: 0.38, z: -1.34, radius: 0.38, width: 0.35, front: false, side: 1 },
    { name: 'RR', x: -0.95, y: 0.38, z: -1.34, radius: 0.38, width: 0.35, front: false, side: -1 },
  ];

  const stations = [
    { z: -2.30, profile: [[0, 0.34], [0.80, 0.36], [0.98, 0.62], [0.95, 0.84], [0.68, 0.88], [0, 0.84]] },
    { z: -1.86, profile: [[0, 0.22], [0.94, 0.24], [1.03, 0.56], [1.00, 0.89], [0.72, 0.92], [0, 0.86]] },
    { z: -1.34, profile: [[0, 0.16], [0.95, 0.18], [1.05, 0.56], [1.02, 0.92], [0.74, 0.94], [0, 0.86]] },
    { z: -0.45, profile: [[0, 0.14], [0.94, 0.16], [1.04, 0.54], [0.98, 0.84], [0.72, 0.86], [0, 0.82]] },
    { z:  0.55, profile: [[0, 0.14], [0.92, 0.16], [0.98, 0.50], [0.92, 0.78], [0.66, 0.78], [0, 0.75]] },
    { z:  1.36, profile: [[0, 0.15], [0.92, 0.17], [0.99, 0.48], [0.92, 0.74], [0.62, 0.68], [0, 0.64]] },
    { z:  1.98, profile: [[0, 0.16], [0.86, 0.18], [0.92, 0.38], [0.82, 0.56], [0.54, 0.52], [0, 0.48]] },
    { z:  2.36, profile: [[0, 0.18], [0.68, 0.20], [0.76, 0.30], [0.64, 0.38], [0.38, 0.36], [0, 0.34]] },
  ];

  const bodyGeo = createLoftedBody(stations, {
    subdivisions: 1,
    wheelArches: [
      { zCenter: 1.36, yCenter: 0.355, radius: 0.40, tuck: 0.24, flare: 0.025 },
      { zCenter: -1.34, yCenter: 0.38, radius: 0.425, tuck: 0.24, flare: 0.035 },
    ],
    archLiftIndices: [1, 2],
  });
  chassis.add(registerMesh(new THREE.Mesh(bodyGeo, mats.paintMat)));
  chassis.add(createWheelWellLiners(wheelCoords));

  const canopy = createGreenhouse([
    { z: -0.95, wBot: 0.76, yBot: 0.84, wTop: 0.58, yTop: 0.90, crown: 0.015 },
    { z: -0.35, wBot: 0.79, yBot: 0.82, wTop: 0.60, yTop: 1.12, crown: 0.022 },
    { z:  0.22, wBot: 0.78, yBot: 0.78, wTop: 0.60, yTop: 1.11, crown: 0.022 },
    { z:  0.98, wBot: 0.74, yBot: 0.72, wTop: 0.66, yTop: 0.74, crown: 0.012 },
  ], {
    glassMat: mats.glassMat,
    pillarMat: mats.trimMat,
    roofMat: mats.paintMat,
    registerMesh,
  });
  chassis.add(canopy);

  for (const side of [-1, 1]) {
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.05), mats.paintMat);
    buttress.position.set(side * 0.64, 0.98, -1.24);
    buttress.rotation.set(-0.18, side * 0.08, 0);
    chassis.add(registerMesh(buttress));

    const intakeHole = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.68), mats.grilleMat);
    intakeHole.position.set(side * 0.96, 0.62, -0.58);
    intakeHole.rotation.y = side * -0.10;
    chassis.add(intakeHole);

    const intakeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.32, 0.045), mats.carbonMat);
    intakeBlade.position.set(side * 1.04, 0.62, -0.44);
    intakeBlade.rotation.y = side * 0.32;
    chassis.add(intakeBlade);

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.06, 1.84), mats.carbonMat);
    skirt.position.set(side * 0.98, 0.155, 0.02);
    chassis.add(skirt);

    const fInt = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.17, 0.14), mats.grilleMat);
    fInt.position.set(side * 0.54, 0.27, 2.22);
    fInt.rotation.y = side * 0.26;
    chassis.add(fInt);
  }

  const splitter = new THREE.Mesh(new RoundedBoxGeometry(1.76, 0.036, 0.44, 2, 0.012), mats.carbonMat);
  splitter.position.set(0, 0.165, 2.22);
  chassis.add(splitter);

  const bayFloor = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.04, 0.92), mats.trimMat);
  bayFloor.position.set(0, 0.78, -1.36);
  chassis.add(bayFloor);
  for (const side of [-1, 1]) {
    const bank = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.11, 0.72, 2, 0.02), mats.v12ValveMat);
    bank.position.set(side * 0.24, 0.85, -1.35);
    bank.rotation.z = side * -0.28;
    chassis.add(bank);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.66), mats.chromeMat);
    intake.position.set(side * 0.11, 0.90, -1.35);
    chassis.add(intake);
  }
  for (const rot of [0.58, -0.58]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.025, 0.92), mats.carbonMat);
    bar.position.set(0, 0.935, -1.35);
    bar.rotation.y = rot;
    chassis.add(bar);
  }
  const glassBay = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.88), mats.clearLensMat);
  glassBay.rotation.x = -Math.PI / 2 - 0.06;
  glassBay.position.set(0, 0.955, -1.35);
  chassis.add(glassBay);

  for (const side of [-1, 1]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(side * 0.66, 0.56, 2.04);
    hlGroup.rotation.set(0.35, side * 0.26, 0);

    const pod = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.095, 0.30, 2, 0.02), mats.darkChromeMat);
    hlGroup.add(pod);

    const yStem = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 0.03), mats.headlightMat);
    yStem.position.set(side * -0.05, 0.015, 0.145);
    hlGroup.add(yStem);
    for (const yAng of [0.55, -0.55]) {
      const branch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.018, 0.03), mats.headlightMat);
      branch.position.set(side * 0.10, 0.015 + Math.sin(yAng) * 0.032, 0.145);
      branch.rotation.z = side * yAng;
      hlGroup.add(branch);
    }

    const lens = new THREE.Mesh(new RoundedBoxGeometry(0.43, 0.10, 0.31, 2, 0.025), mats.clearLensMat);
    hlGroup.add(lens);
    chassis.add(hlGroup);
  }

  const rFascia = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.34, 0.08), mats.grilleMat);
  rFascia.position.set(0, 0.68, -2.27);
  chassis.add(rFascia);

  for (const side of [-1, 1]) {
    for (let c = 0; c < 3; c++) {
      const cx = side * (0.44 + c * 0.19);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.03), mats.haloMat);
      topBar.position.set(cx, 0.725, -2.318);
      topBar.rotation.z = side * -0.52;
      chassis.add(topBar);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.03), mats.haloMat);
      botBar.position.set(cx, 0.645, -2.318);
      botBar.rotation.z = side * 0.52;
      chassis.add(botBar);
    }
  }

  const diff = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.24, 0.28), mats.carbonMat);
  diff.position.set(0, 0.28, -2.22);
  chassis.add(diff);
  for (let f = -3; f <= 3; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.34), mats.carbonMat);
    fin.position.set(f * 0.24, 0.27, -2.26);
    chassis.add(fin);
  }
  addPlate(chassis, textures.licensePlates?.aventador, 0.44, -2.32);

  const exhaustAnchors = [];
  const turboFlames = [];
  const hexGeo = new THREE.CylinderGeometry(0.082, 0.086, 0.24, 6);
  hexGeo.rotateX(Math.PI / 2);
  for (const exX of [-0.15, 0.15]) {
    const pipe = new THREE.Mesh(hexGeo, mats.titaniumMat);
    pipe.position.set(exX, 0.62, -2.28);
    chassis.add(pipe);

    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.068, 6), mats.exhaustGlowMat);
    glow.position.set(exX, 0.62, -2.402);
    glow.rotation.y = Math.PI;
    chassis.add(glow);

    const fl = new THREE.Mesh(mats.flameConeGeo, mats.flameOuterMat);
    fl.position.set(exX, 0.62, -2.84);
    fl.visible = false;
    chassis.add(fl);
    turboFlames.push(fl);

    const anc = new THREE.Object3D();
    anc.position.set(exX, 0.62, -2.44);
    chassis.add(anc);
    exhaustAnchors.push(anc);
  }

  const cockpit = buildCockpitInterior(mats.spec, mats, { seatZ: -0.10, floorY: 0.28, dashZ: 0.54, dashY: 0.68 });
  chassis.add(cockpit.group);
  const wipers = addCommonTrim(chassis, mats, { mirrorX: 0.92, mirrorY: 0.80, mirrorZ: 0.62, handleY: 0.66, handleZ: -0.12, wiperY: 0.78, wiperZ: 0.96, wiperAngle: -0.96 });

  return { wheelCoords, exhaustAnchors, turboFlames, cockpit, wipers, wheelStyle: 'aventador' };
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
    const beltStrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.038, 3.65), mats.trimMat);
    beltStrip.position.set(side * 0.945, 0.56, -0.02);
    chassis.add(beltStrip);

    const nacaSide = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.52), mats.grilleMat);
    nacaSide.position.set(side * 0.945, 0.69, -0.42);
    nacaSide.rotation.x = -0.08;
    chassis.add(nacaSide);

    const nacaHood = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.34), mats.grilleMat);
    nacaHood.position.set(side * 0.34, 0.66, 1.48);
    nacaHood.rotation.x = 0.22;
    chassis.add(nacaHood);

    const popup = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.28), mats.trimMat);
    popup.position.set(side * 0.59, 0.64, 1.72);
    popup.rotation.x = 0.22;
    chassis.add(popup);

    const auxBezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.095, 0.10), mats.darkChromeMat);
    auxBezel.position.set(side * 0.55, 0.45, 2.15);
    chassis.add(auxBezel);
    const auxLight = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.058, 0.04), mats.headlightMat);
    auxLight.position.set(side * 0.55, 0.45, 2.19);
    chassis.add(auxLight);
    const auxLens = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.095, 0.03), mats.clearLensMat);
    auxLens.position.set(side * 0.55, 0.45, 2.21);
    chassis.add(auxLens);

    const ind = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.026, 0.03), new THREE.MeshBasicMaterial({ color: 0xffaa22 }));
    ind.position.set(side * 0.56, 0.33, 2.21);
    chassis.add(ind);
  }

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
      color: 0x0b1522,
      metalness: 0.08,
      roughness: 0.035,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      reflectivity: 1.0,
      transparent: true,
      opacity: 0.78,
      envMapIntensity: 2.2,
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
      color: 0x26282e,
      roughness: 0.86,
      metalness: 0.05,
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
      roughness: 0.12,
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
  else if (spec.id === 'aventador') built = buildLamborghiniAventador(chassis, mats, textures, registerMesh);
  else if (spec.id === 'f40') built = buildFerrariF40(chassis, mats, textures, registerMesh);
  else built = buildPorsche911(chassis, mats, textures, registerMesh);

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
  const g = bCtx.createRadialGradient(64, 128, 22, 64, 128, 122);
  g.addColorStop(0, 'rgba(0,0,0,0.94)');
  g.addColorStop(0.60, 'rgba(0,0,0,0.56)');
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
      opacity: 0.90,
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
    opacity: 0.78,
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

  function setHeadlightsOn(on) {
    headlightsBoost = !!on;
    mats.headlightMat.emissiveIntensity = on ? 3.2 : 0.85;
    mats.haloMat.emissiveIntensity = on ? 3.1 : 1.55;
  }

  function setDriverVisible(visible) {
    built.cockpit.driverGroup.visible = !!visible;
  }

  function updateVisuals({
    wheelSpin, steerAngle, pitch, roll, braking, handbrake, throttle,
    speed, turboActive = false, backfireActive = false, damage = 0,
    repairGlow = 0, wipersOn = false, dt,
  }) {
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
    setHeadlightsOn,
    setDriverVisible,
  };
}
