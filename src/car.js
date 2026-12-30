import * as THREE from 'three';
import { RoundedBoxGeometry } from '../vendor/addons/geometries/RoundedBoxGeometry.js';
import { createClearcoatFlakeMaterial } from './shaders/carPaint.js';

/**
 * High-detail sculpted GT3/Hypercar prototype model:
 * - Smooth ExtrudeGeometry wedge side-profile with fastback slope & muscular haunches
 * - Real twill carbon-fiber aero package (splitter, side blades, rear diffuser + strakes, swan-neck wing)
 * - Dual glowing ring LED halo taillights + central GT3 rain light + quad heat-blued titanium exhausts
 * - Deep-dish 10-spoke racing alloys + cross-drilled carbon-ceramic brake discs + painted calipers
 * - Racing livery stripes + number roundel plates (#07 / #24)
 * - Clearcoat metallic micro-flake paint receiving live CubeCamera dynamic reflections & CSM shadows
 */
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
    metalness: 0.72,
    roughness: 0.19,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    flakeScale: 28.0,
    flakeIntensity: 0.85,
    csm,
  });

  const stripeMat = new THREE.MeshPhysicalMaterial({
    color: spec.stripeColor,
    metalness: 0.18,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    map: textures.carbon,
    color: 0xffffff,
    metalness: 0.42,
    roughness: 0.32,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a1420,
    metalness: 0.15,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    reflectivity: 1.0,
    transparent: true,
    opacity: 0.9,
    envMapIntensity: 1.9,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: spec.rimColor,
    metalness: 0.92,
    roughness: 0.18,
  });
  const rotorMat = new THREE.MeshStandardMaterial({
    map: textures.brakeRotor,
    metalness: 0.75,
    roughness: 0.38,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: spec.caliperColor,
    metalness: 0.45,
    roughness: 0.28,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    map: textures.tireTread,
    roughness: 0.84,
    metalness: 0.06,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0xbac4d4,
    metalness: 0.94,
    roughness: 0.18,
  });
  const haloMat = new THREE.MeshStandardMaterial({
    color: 0xff2218,
    emissive: 0xff1a12,
    emissiveIntensity: 1.85,
    roughness: 0.15,
  });
  const rainLightMat = new THREE.MeshBasicMaterial({ color: 0xff1810 });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff8e8 });
  const exhaustGlowMat = new THREE.MeshBasicMaterial({ color: 0x261c18 });
  const plateTex = spec.number === '07' ? textures.plate07 : textures.plate24;
  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughness: 0.22,
    metalness: 0.1,
    transparent: true,
  });

  if (csm) {
    csm.setupMaterial(stripeMat);
    csm.setupMaterial(carbonMat);
    csm.setupMaterial(rimMat);
    csm.setupMaterial(tireMat);
  }

  function registerMesh(mesh, cast = true, vel = true) {
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    if (vel) velocityMeshes.push(mesh);
    return mesh;
  }

  // --- 1. SCULPTED GT3 LOWER BODY PROFILE (Extruded smooth wedge!) ---
  // Note: shape X = car Z (length), shape Y = car Y (height); extrude along width
  const sideShape = new THREE.Shape();
  sideShape.moveTo(-2.22, 0.34);            // rear bottom diffuser edge
  sideShape.lineTo(1.92, 0.28);             // flat underfloor
  sideShape.quadraticCurveTo(2.26, 0.30, 2.28, 0.48); // low aero nose tip
  sideShape.quadraticCurveTo(2.24, 0.68, 1.86, 0.78); // sculpted nose drop
  sideShape.quadraticCurveTo(1.32, 0.90, 0.82, 0.92); // front deck & fender peak
  sideShape.lineTo(-0.55, 0.94);            // beltline
  sideShape.quadraticCurveTo(-1.35, 0.98, -1.92, 0.92); // muscular rear haunch
  sideShape.quadraticCurveTo(-2.24, 0.88, -2.26, 0.68); // crisp Kammback tail
  sideShape.lineTo(-2.22, 0.34);

  const coreBodyGeo = new THREE.ExtrudeGeometry(sideShape, {
    depth: 1.78,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.08,
    bevelSegments: 4,
    curveSegments: 16,
  });
  coreBodyGeo.translate(0, 0, -0.89);
  coreBodyGeo.rotateY(-Math.PI / 2); // Align profile +X -> car +Z forward!
  coreBodyGeo.computeVertexNormals();
  const coreBody = registerMesh(new THREE.Mesh(coreBodyGeo, paintMat));
  chassis.add(coreBody);

  // --- 2. MUSCULAR WIDEBODY FRONT & REAR ARCHES + SIDE AERO ---
  for (const side of [-1, 1]) {
    const fArch = registerMesh(
      new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.44, 1.44, 4, 0.18), paintMat)
    );
    fArch.position.set(side * 0.89, 0.66, 1.32);
    fArch.rotation.x = 0.06;
    chassis.add(fArch);

    const rArch = registerMesh(
      new THREE.Mesh(new RoundedBoxGeometry(0.50, 0.50, 1.68, 4, 0.21), paintMat)
    );
    rArch.position.set(side * 0.92, 0.72, -1.26);
    chassis.add(rArch);

    // Side carbon aero skirt + flick fin
    const skirt = registerMesh(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 2.28), carbonMat));
    skirt.position.set(side * 1.03, 0.26, 0.04);
    chassis.add(skirt);

    const sideFin = registerMesh(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.44), carbonMat));
    sideFin.position.set(side * 1.09, 0.34, -0.68);
    sideFin.rotation.y = side * -0.14;
    chassis.add(sideFin);

    // Deep sculpted side intake scoop
    const intake = registerMesh(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.68), carbonMat), false);
    intake.position.set(side * 0.98, 0.60, -0.36);
    chassis.add(intake);

    // Aero wing mirror stalk + shell
    const mirror = registerMesh(
      new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.09, 0.19, 3, 0.04), carbonMat),
      false
    );
    mirror.position.set(side * 0.94, 0.98, 0.54);
    chassis.add(mirror);

    // Door racing number roundel (#07 / #24)
    const doorPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), plateMat);
    doorPlate.position.set(side * 1.015, 0.63, 0.22);
    doorPlate.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    chassis.add(doorPlate);
  }

  // --- 3. FASTBACK TEARDROP COCKPIT CANOPY ---
  const canopyShape = new THREE.Shape();
  canopyShape.moveTo(-1.42, 0.88);
  canopyShape.quadraticCurveTo(-0.85, 1.24, -0.18, 1.32); // swooping fastback roofline
  canopyShape.lineTo(0.26, 1.31);
  canopyShape.quadraticCurveTo(0.68, 1.24, 1.12, 0.88);   // raked windshield
  canopyShape.closePath();

  const canopyGeo = new THREE.ExtrudeGeometry(canopyShape, {
    depth: 1.18,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.08,
    bevelSegments: 4,
    curveSegments: 16,
  });
  canopyGeo.translate(0, 0, -0.59);
  canopyGeo.rotateY(-Math.PI / 2);
  const canopy = registerMesh(new THREE.Mesh(canopyGeo, glassMat));
  chassis.add(canopy);

  // Roof painted halo strip + carbon roof air-scoop snorkel!
  const roofShell = registerMesh(new THREE.Mesh(new RoundedBoxGeometry(1.12, 0.09, 1.02, 3, 0.045), paintMat));
  roofShell.position.set(0, 1.34, -0.14);
  chassis.add(roofShell);

  const roofScoop = registerMesh(new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.16, 0.62, 2, 0.04), carbonMat));
  roofScoop.position.set(0, 1.41, -0.28);
  chassis.add(roofScoop);

  // Motorsport twin-edge racing stripes (hood -> roof -> rear deck)
  const stripeHood = registerMesh(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 1.38), stripeMat), false);
  stripeHood.position.set(0, 0.935, 1.40);
  stripeHood.rotation.x = 0.12;
  const stripeRoof = registerMesh(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.94), stripeMat), false);
  stripeRoof.position.set(0, 1.392, -0.02);
  const stripeRear = registerMesh(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 1.02), stripeMat), false);
  stripeRear.position.set(0, 1.005, -1.62);
  stripeRear.rotation.x = -0.04;
  chassis.add(stripeHood, stripeRoof, stripeRear);

  // --- 3B. REALISTIC SEATED DRIVER, STEERING WHEEL & ANIMATED WIPERS ---
  const driverGroup = new THREE.Group();
  driverGroup.position.set(0.26, 0.72, -0.06); // slightly left-hand-drive cockpit seat
  const suitMat = new THREE.MeshStandardMaterial({ color: spec.suitColor || 0x2a2e38, roughness: 0.78 });
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: spec.helmetColor || 0xf4f0e4,
    roughness: 0.14,
    metalness: 0.25,
    clearcoat: 1.0,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b121c,
    roughness: 0.05,
    metalness: 0.9,
    clearcoat: 1.0,
  });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x16181e, roughness: 0.85 });

  // Torso + shoulders + racing harness straps
  const dTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.22, 4, 8), suitMat);
  dTorso.position.set(0, 0.16, -0.08);
  dTorso.rotation.x = -0.18;
  driverGroup.add(dTorso);

  // Helmet + dark reflective visor
  const dHelmet = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), helmetMat);
  dHelmet.position.set(0, 0.39, -0.04);
  driverGroup.add(dHelmet);
  const dVisor = new THREE.Mesh(
    new THREE.SphereGeometry(0.118, 12, 8, 0, Math.PI, 0.35, 0.75),
    visorMat
  );
  dVisor.position.set(0, 0.39, -0.01);
  driverGroup.add(dVisor);

  // Articulated arms reaching forward to grip steering wheel
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.28, 3, 6), suitMat);
    arm.position.set(s * 0.14, 0.22, 0.16);
    arm.rotation.x = Math.PI * 0.44;
    arm.rotation.z = s * -0.18;
    driverGroup.add(arm);
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), gloveMat);
    glove.position.set(s * 0.11, 0.25, 0.30);
    driverGroup.add(glove);
  }

  // Rotating steering wheel synced to player steering input!
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.018, 8, 16), gloveMat);
  wheelRim.position.set(0, 0.25, 0.30);
  wheelRim.rotation.x = -0.35;
  driverGroup.add(wheelRim);
  chassis.add(driverGroup);

  // Animated windshield wipers (activated in Rain / Snow!)
  const wipers = [];
  const wiperMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.45 });
  for (const wx of [-0.26, 0.26]) {
    const wPivot = new THREE.Group();
    wPivot.position.set(wx, 0.94, 0.88);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.44, 0.025), wiperMat);
    blade.position.set(0, 0.2, 0.02);
    blade.rotation.x = -0.78;
    wPivot.add(blade);
    chassis.add(wPivot);
    wipers.push(wPivot);
  }

  // Model-specific recognizable silhouette details:
  if (spec.id === 'porsche911') {
    // Classic rounded 911 nose frog-eye round headlight rings & subtle lip spoiler
    const roundHL = new THREE.MeshStandardMaterial({ color: 0xfff8e6, emissive: 0xfff0c8, emissiveIntensity: 0.65 });
    for (const side of [-0.68, 0.68]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.18, 16), paintMat);
      pod.rotation.x = Math.PI * 0.42;
      pod.position.set(side, 0.76, 1.98);
      chassis.add(pod);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.125, 16), roundHL);
      lens.position.set(side, 0.78, 2.08);
      lens.rotation.x = -0.22;
      chassis.add(lens);
    }
  } else if (spec.id === 'f40') {
    // Iconic 1989 Ferrari F40 tall boxy integrated rear wing & triple center exhaust look!
    const f40Wing = registerMesh(new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.12, 0.34), paintMat));
    f40Wing.position.set(0, 1.38, -2.06);
    chassis.add(f40Wing);
    for (const side of [-0.98, 0.98]) {
      const strut = registerMesh(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, 0.46), paintMat));
      strut.position.set(side, 1.12, -2.06);
      chassis.add(strut);
    }
    // Pop-up headlight cover seams on wedge nose
    for (const side of [-0.66, 0.66]) {
      const cover = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.34), paintMat);
      cover.position.set(side, 0.74, 1.94);
      cover.rotation.x = 0.22;
      chassis.add(cover);
    }
  } else if (spec.id === 'aventador') {
    // Low sharp Lamborghini angular side air-intake fins
    for (const side of [-1, 1]) {
      const intakeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.92), carbonMat);
      intakeBlade.position.set(side * 1.03, 0.68, -0.45);
      intakeBlade.rotation.y = side * 0.14;
      chassis.add(intakeBlade);
    }
  } else if (spec.id === 'gtr35') {
    // Pronounced Nissan GT-R muscular hood vents & deep front grille surround
    const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.24, 0.14), carbonMat);
    grilleBar.position.set(0, 0.42, 2.26);
    chassis.add(grilleBar);
  }

  // Subtle rear engine bay louver slats visible behind cockpit
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.03, 0.12), carbonMat);
    slat.position.set(0, 1.02 - i * 0.015, -1.16 - i * 0.22);
    slat.rotation.x = 0.25;
    chassis.add(slat);
  }

  // --- 4. CARBON FRONT SPLITTER, CANARDS & REAR DIFFUSER ---
  const splitter = registerMesh(new THREE.Mesh(new RoundedBoxGeometry(2.14, 0.065, 0.72, 3, 0.025), carbonMat));
  splitter.position.set(0, 0.24, 2.18);
  chassis.add(splitter);

  for (const side of [-1, 1]) {
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.035, 0.28), carbonMat);
    canard.position.set(side * 1.02, 0.44, 2.02);
    canard.rotation.set(0.18, 0, side * -0.22);
    chassis.add(canard);
  }

  // Aggressive wide carbon rear diffuser + vertical titanium aero strakes
  const diffuser = registerMesh(new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.26, 0.40), carbonMat));
  diffuser.position.set(0, 0.34, -2.18);
  chassis.add(diffuser);
  for (let f = -3; f <= 3; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 0.48), f === 0 ? titaniumMat : carbonMat);
    fin.position.set(f * 0.26, 0.33, -2.23);
    chassis.add(fin);
  }

  // --- 5. SWAN-NECK GT3 CARBON REAR WING ---
  for (const side of [-0.44, 0.44]) {
    const pylon = registerMesh(new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.56, 0.28), carbonMat));
    pylon.position.set(side, 1.16, -2.02);
    pylon.rotation.x = -0.26;
    chassis.add(pylon);
  }
  const wingBlade = registerMesh(new THREE.Mesh(new RoundedBoxGeometry(2.16, 0.065, 0.46, 3, 0.022), carbonMat));
  wingBlade.position.set(0, 1.40, -2.16);
  wingBlade.rotation.x = 0.14;
  chassis.add(wingBlade);
  // Paint accent strip on wing edge
  const wingEdge = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.025, 0.08), stripeMat);
  wingEdge.position.set(0, 1.445, -2.35);
  chassis.add(wingEdge);

  for (const side of [-1.08, 1.08]) {
    const endplate = registerMesh(new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.38, 0.58, 2, 0.015), paintMat));
    endplate.position.set(side, 1.35, -2.15);
    chassis.add(endplate);
  }

  // --- 6. SIGNATURE LIGHTING (Recessed Projector Housings + Glass Lenses) & QUAD EXHAUSTS ---
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x101319, roughness: 0.25, metalness: 0.7 });
  for (const side of [-0.72, 0.72]) {
    const housing = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.14, 0.22, 2, 0.03), housingMat);
    housing.position.set(side, 0.67, 2.15);
    housing.rotation.y = side > 0 ? -0.22 : 0.22;
    chassis.add(housing);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.042, 0.08), headlightMat);
    hl.position.set(side, 0.66, 2.25);
    hl.rotation.y = side > 0 ? -0.22 : 0.22;
    chassis.add(hl);
    // Twin round projector beam dots inside housing
    for (const pOff of [-0.08, 0.08]) {
      const proj = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), headlightMat);
      proj.position.set(side + pOff, 0.68, 2.23);
      chassis.add(proj);
    }
  }

  // Rear fascia carbon recess panel
  const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.32, 0.10), carbonMat);
  rearFascia.position.set(0, 0.74, -2.26);
  chassis.add(rearFascia);

  // Dual glowing Ring LED Halo Taillights (iconic hypercar look!) + center strip
  const ringGeo = new THREE.TorusGeometry(0.11, 0.022, 10, 24);
  for (const rx of [-0.72, -0.44, 0.44, 0.72]) {
    const ring = new THREE.Mesh(ringGeo, haloMat);
    ring.position.set(rx, 0.76, -2.32);
    chassis.add(ring);
  }
  const tailConnect = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.035, 0.04), haloMat);
  tailConnect.position.set(0, 0.76, -2.32);
  chassis.add(tailConnect);

  // Central GT3 vertical rain light in diffuser
  const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.05), rainLightMat);
  rainLight.position.set(0, 0.38, -2.41);
  chassis.add(rainLight);

  // Quad brushed-titanium exhaust tips + Turbo Flame Cones + heat-haze anchors
  const exhaustAnchors = [];
  const turboFlames = [];
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0x00d9ff,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flameConeGeo = new THREE.ConeGeometry(0.075, 0.95, 10);
  flameConeGeo.rotateX(-Math.PI / 2); // Point flame backward (-Z)
  const pipeGeo = new THREE.CylinderGeometry(0.062, 0.072, 0.24, 16);
  pipeGeo.rotateX(Math.PI / 2);
  for (const exX of [-0.34, -0.18, 0.18, 0.34]) {
    const pipe = new THREE.Mesh(pipeGeo, titaniumMat);
    pipe.position.set(exX, 0.53, -2.29);
    chassis.add(pipe);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.05, 12), exhaustGlowMat);
    glow.position.set(exX, 0.53, -2.415);
    glow.rotation.y = Math.PI;
    chassis.add(glow);

    const flame = new THREE.Mesh(flameConeGeo, flameOuterMat);
    flame.position.set(exX, 0.53, -2.85);
    flame.visible = false;
    chassis.add(flame);
    turboFlames.push(flame);

    if (Math.abs(exX) < 0.22) {
      const anchor = new THREE.Object3D();
      anchor.position.set(exX, 0.53, -2.48);
      chassis.add(anchor);
      exhaustAnchors.push(anchor);
    }
  }

  // --- 7. 4 CONCAVE 10-SPOKE WHEELS + CROSS-DRILLED CARBON-CERAMIC ROTORS ---
  const wheelCoords = [
    { name: 'FL', x: 0.96, y: 0.37, z: 1.32, front: true, side: 1 },
    { name: 'FR', x: -0.96, y: 0.37, z: 1.32, front: true, side: -1 },
    { name: 'RL', x: 0.99, y: 0.39, z: -1.28, front: false, side: 1 },
    { name: 'RR', x: -0.99, y: 0.39, z: -1.28, front: false, side: -1 },
  ];

  const wheels = [];
  for (const wc of wheelCoords) {
    const radius = wc.front ? 0.36 : 0.385;
    const width = wc.front ? 0.31 : 0.37;

    // Wheel radius slightly embedded into asphalt contact patch so car looks genuinely weighted & planted!
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wc.x, wc.y - 0.025, wc.z);
    root.add(steerPivot);

    // Non-spinning painted brake caliper
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.22, 0.15), caliperMat);
    caliper.position.set(wc.side * -0.04, 0.04, wc.front ? -0.18 : 0.18);
    steerPivot.add(caliper);

    const spinPivot = new THREE.Group();
    steerPivot.add(spinPivot);

    const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 28);
    tireGeo.rotateZ(Math.PI / 2);
    const tire = registerMesh(new THREE.Mesh(tireGeo, tireMat));
    spinPivot.add(tire);

    // Cross-drilled brake rotor visible behind open spokes
    const rotorGeo = new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, 0.06, 20);
    rotorGeo.rotateZ(Math.PI / 2);
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.x = wc.side * -0.04;
    spinPivot.add(rotor);

    // Outer lip barrel + 10 sleek Y-spokes + center-lock nut
    const lipGeo = new THREE.TorusGeometry(radius * 0.67, 0.025, 10, 28);
    lipGeo.rotateY(Math.PI / 2);
    const lip = registerMesh(new THREE.Mesh(lipGeo, rimMat), false);
    lip.position.x = wc.side * (width * 0.44);
    spinPivot.add(lip);

    const spokeGeo = new THREE.BoxGeometry(0.055, radius * 1.24, 0.042);
    for (let s = 0; s < 5; s++) {
      const spoke = registerMesh(new THREE.Mesh(spokeGeo, rimMat), false);
      spoke.position.x = wc.side * (width * 0.36);
      spoke.rotation.x = (s / 5) * Math.PI;
      spinPivot.add(spoke);
    }

    const lockNut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.075, 0.09, 6).rotateZ(Math.PI / 2),
      caliperMat
    );
    lockNut.position.x = wc.side * (width * 0.44);
    spinPivot.add(lockNut);

    wheels.push({ steerPivot, spinPivot, radius, front: wc.front, side: wc.side });
  }

  // Ground-hugging dark contact shadow directly under chassis + 4 individual tire contact patches!
  const blobGeo = new THREE.PlaneGeometry(2.38, 4.92);
  blobGeo.rotateX(-Math.PI / 2);
  const blobCanvas = document.createElement('canvas');
  blobCanvas.width = 128;
  blobCanvas.height = 256;
  const bCtx = blobCanvas.getContext('2d');
  const g = bCtx.createRadialGradient(64, 128, 24, 64, 128, 122);
  g.addColorStop(0, 'rgba(0,0,0,0.92)');
  g.addColorStop(0.62, 'rgba(0,0,0,0.58)');
  g.addColorStop(1, 'rgba(0,0,0,0.0)');
  bCtx.fillStyle = g;
  bCtx.fillRect(0, 0, 128, 256);
  const blobTex = new THREE.CanvasTexture(blobCanvas);
  const blob = new THREE.Mesh(
    blobGeo,
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.94, polygonOffset: true, polygonOffsetFactor: -2 })
  );
  blob.position.y = 0.025;
  root.add(blob);

  // Dark tire-to-asphalt contact AO discs anchored right underneath all 4 wheels!
  const tireShadowGeo = new THREE.CircleGeometry(0.46, 16);
  tireShadowGeo.rotateX(-Math.PI / 2);
  tireShadowGeo.scale(0.85, 1.0, 1.45);
  const tireShadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  for (const wc of wheelCoords) {
    const ts = new THREE.Mesh(tireShadowGeo, tireShadowMat);
    ts.position.set(wc.x, 0.028, wc.z);
    root.add(ts);
  }

  function setDynamicEnvMap(cubeTex) {
    paintMat.envMap = cubeTex;
    glassMat.envMap = cubeTex;
    rimMat.envMap = cubeTex;
    titaniumMat.envMap = cubeTex;
    paintMat.needsUpdate = true;
    glassMat.needsUpdate = true;
  }

  const basePaintColor = new THREE.Color(spec.paintColor);
  const scorchedPaintColor = new THREE.Color(0x2d2825);
  const _workPaintColor = new THREE.Color();

  function updateVisuals({ wheelSpin, steerAngle, pitch, roll, braking, handbrake, throttle, speed, turboActive = false, backfireActive = false, damage = 0, repairGlow = 0, wipersOn = false, dt }) {
    // Subtle crooked body tilt & crunch vibration as damage accumulates!
    const dmgTilt = damage > 0.25 ? damage * 0.045 : 0.0;
    const engineShake = damage > 0.55 ? Math.sin(performance.now() * 0.06) * damage * 0.015 : 0.0;
    chassis.rotation.x = pitch + dmgTilt * 0.6;
    chassis.rotation.z = roll + dmgTilt + engineShake;
    chassis.position.y = -Math.min(0.06, Math.abs(speed) * 0.0008);

    // Progressive scorch/scuff paint darkening (auto-restores gleaming clean when repaired!)
    _workPaintColor.copy(basePaintColor).lerp(scorchedPaintColor, damage * 0.55);
    if (repairGlow > 0.01) {
      _workPaintColor.lerp(new THREE.Color(0x38ff94), repairGlow * 0.45);
    }
    paintMat.color.copy(_workPaintColor);

    // Subtle damaged headlight flicker at heavy damage
    const flick = damage > 0.65 && Math.sin(performance.now() * 0.03) > 0.6;
    headlightMat.color.setHex(flick ? 0x555248 : 0xfff8e8);

    for (const w of wheels) {
      if (w.front) w.steerPivot.rotation.y = steerAngle;
      w.spinPivot.rotation.x += wheelSpin * dt;
    }

    // Rotate steering wheel & animate windshield wipers in rain/snow
    wheelRim.rotation.z = -steerAngle * 2.4;
    if (wipersOn) {
      const sweep = Math.sin(performance.now() * 0.008) * 0.72;
      wipers[0].rotation.z = sweep;
      wipers[1].rotation.z = sweep;
    } else {
      wipers[0].rotation.z = -0.68;
      wipers[1].rotation.z = -0.68;
    }

    // Crisp LED brake halo intensity + glowing carbon-ceramic discs under heavy braking!
    haloMat.emissiveIntensity = braking || handbrake ? 4.8 : 1.4;
    const brakeGlow = braking && Math.abs(speed) > 12;
    rotorMat.emissive.setHex(brakeGlow ? 0xff4512 : 0x000000);
    rotorMat.emissiveIntensity = brakeGlow ? 1.35 : 0.0;

    // Rain light subtly flashes when braking
    rainLightMat.color.setHex(
      braking && Math.floor(performance.now() * 0.015) % 2 === 0 ? 0xff3b20 : 0x99100c
    );

    const hot = turboActive || backfireActive || (throttle > 0.65 && Math.abs(speed) > 8);
    exhaustGlowMat.color.setHex(turboActive ? 0x55f0ff : (backfireActive ? 0xffbb33 : (hot ? 0xff8c32 : 0x261c18)));

    // Flickering cyan Turbo flames OR sharp amber-orange gear-shift / lift-off backfire bursts!
    const showFlame = turboActive || backfireActive;
    flameOuterMat.color.setHex(turboActive ? 0x00d9ff : 0xff8c1a);
    const fScale = turboActive ? (0.85 + Math.random() * 0.65) : (backfireActive ? (0.45 + Math.random() * 0.45) : 0);
    for (const fl of turboFlames) {
      fl.visible = showFlame;
      if (showFlame) {
        fl.scale.set(0.85 + Math.random() * 0.35, 0.85 + Math.random() * 0.35, fScale);
      }
    }
  }

  const _worldExhaust = new THREE.Vector3();
  function getExhaustWorldCenter() {
    exhaustAnchors[0].getWorldPosition(_worldExhaust);
    const tmp = new THREE.Vector3();
    exhaustAnchors[1].getWorldPosition(tmp);
    return _worldExhaust.add(tmp).multiplyScalar(0.5).clone();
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
  };
}
