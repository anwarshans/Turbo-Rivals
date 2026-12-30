import * as THREE from 'three';

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Adds three high-quality motorsport world features around the Vale del Lago circuit:
 * 1. Architectural City Districts (reflective glass towers, European balcony façades, glowing storefronts)
 * 2. Hundreds of animated cheering 3D spectators waving arms & jumping as cars roar past
 * 3. Interactive road distractions (knockable orange cones, tire/chicane barriers, oil slicks, turbo boost pads)
 */
export function buildWorldExtras(scene, track, textures, { csm = null } = {}) {
  const group = new THREE.Group();
  group.name = 'WorldExtras';
  const rand = mulberry32(2027);
  const halfW = 8.25;
  const barrierHalfW = halfW + 5.5;
  const dummy = new THREE.Object3D();

  // --- 1. HIGH-QUALITY CITY DISTRICTS ---
  const towerMatA = new THREE.MeshPhysicalMaterial({
    map: textures.glassTowerA,
    roughness: 0.14,
    metalness: 0.65,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const towerMatB = new THREE.MeshPhysicalMaterial({
    map: textures.glassTowerB,
    roughness: 0.16,
    metalness: 0.62,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const cityMats = [
    new THREE.MeshStandardMaterial({ map: textures.cityLimestone, roughness: 0.82, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ map: textures.cityTerracotta, roughness: 0.82, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ map: textures.citySlate, roughness: 0.72, metalness: 0.14 }),
  ];
  const roofDarkMat = new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.78, metalness: 0.25 });
  const plazaMat = new THREE.MeshStandardMaterial({
    map: textures.concrete.map,
    normalMap: textures.concrete.normalMap,
    roughnessMap: textures.concrete.roughnessMap,
    color: 0xc8c2b8,
    roughness: 0.88,
    metalness: 0.03,
  });
  const neonSigns = [0xff4b3e, 0x00d9ff, 0xffc83b, 0xffffff];

  if (csm) {
    csm.setupMaterial(roofDarkMat);
    cityMats.forEach((m) => csm.setupMaterial(m));
  }

  function addBuilding(x, y, z, w, h, d, yaw, isTower, variantIdx) {
    const bGroup = new THREE.Group();
    bGroup.position.set(x, y, z);
    bGroup.rotation.y = yaw;

    const mat = isTower
      ? (variantIdx % 2 === 0 ? towerMatA : towerMatB)
      : cityMats[variantIdx % cityMats.length];

    // Main architectural block sunk gently into hillside so no floating corners
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h + 10, d), mat);
    body.position.y = (h - 10) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    bGroup.add(body);

    // Rooftop architectural crown / parapet
    const crown = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.9, d + 0.6), roofDarkMat);
    crown.position.y = h + 0.3;
    bGroup.add(crown);

    if (isTower) {
      // Stepped skyscraper setback tier + glowing rooftop beacon / mechanical penthouse
      const topH = 4 + rand() * 8;
      const setback = new THREE.Mesh(new THREE.BoxGeometry(w * 0.68, topH, d * 0.68), mat);
      setback.position.y = h + topH * 0.5;
      bGroup.add(setback);

      const accentMat = new THREE.MeshBasicMaterial({ color: neonSigns[variantIdx % neonSigns.length] });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.55, d * 0.72), accentMat);
      strip.position.y = h + topH - 0.5;
      bGroup.add(strip);

      // Spire antenna
      if (rand() > 0.45) {
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.35, 11, 6), roofDarkMat);
        spire.position.y = h + topH + 5.5;
        bGroup.add(spire);
      }
    } else {
      // Rooftop HVAC box + café awning band
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(w * 0.32, 1.8, d * 0.28), roofDarkMat);
      hvac.position.set(w * 0.14, h + 1.1, -d * 0.1);
      bGroup.add(hvac);

      const awningMat = new THREE.MeshStandardMaterial({
        color: variantIdx % 2 === 0 ? 0xc2352c : 0x1d4f8a,
        roughness: 0.75,
      });
      const awning = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.35, 1.9), awningMat);
      awning.position.set(0, 4.2, d * 0.5 + 0.7);
      awning.rotation.x = 0.22;
      bGroup.add(awning);
    }

    group.add(bGroup);
  }

  // City Zone 1: Eastern Boulevard City District (outer & inner high-quality urban avenues!)
  const cityRanges = [
    { start: 48, end: 132, side: 1, step: 11, plaza: true },
    { start: 64, end: 118, side: -1, step: 15, plaza: false },
    // City Zone 2: Western Harbourfront Skyline behind the fast esses!
    { start: 292, end: 360, side: 1, step: 12, plaza: true },
    // Paddock skyline behind start grandstands
    { start: 392, end: 416, side: 1, step: 14, plaza: false },
  ];

  let bIdx = 0;
  for (const zr of cityRanges) {
    for (let i = zr.start; i <= zr.end; i += zr.step) {
      const st = track.stations[i % track.samples];
      const yaw = Math.atan2(st.tangent.x, st.tangent.z);
      const isFrontRow = true;
      const distOut = barrierHalfW + (zr.plaza ? 14.5 : 22) + rand() * 5;
      const p = st.pos.clone().addScaledVector(st.right, zr.side * distOut);

      // Paved urban sidewalk plaza fronting the trackside buildings
      if (zr.plaza) {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(11.5, 1.2, 22), plazaMat);
        slab.position.set(
          st.pos.x + st.right.x * zr.side * (barrierHalfW + 6.5),
          st.pos.y - 0.5,
          st.pos.z + st.right.z * zr.side * (barrierHalfW + 6.5)
        );
        slab.rotation.y = yaw;
        slab.receiveShadow = true;
        group.add(slab);
      }

      const isTower = rand() < 0.34;
      const w = isTower ? 13 + rand() * 6 : 11 + rand() * 5;
      const d = isTower ? 13 + rand() * 6 : 10 + rand() * 4;
      const h = isTower ? 36 + rand() * 34 : 13 + rand() * 14;
      addBuilding(p.x, st.pos.y, p.z, w, h, d, yaw + Math.PI * 0.5 * zr.side, isTower, bIdx++);

      // Second skyline row for genuine layered city depth!
      if (isFrontRow && rand() < 0.72) {
        const p2 = st.pos.clone().addScaledVector(st.right, zr.side * (distOut + 22 + rand() * 12));
        const h2 = 34 + rand() * 42;
        addBuilding(p2.x, st.pos.y - 1.0, p2.z, 15 + rand() * 8, h2, 15 + rand() * 8, yaw, true, bIdx++);
      }
    }
  }

  // --- 2. LOTS OF ANIMATED CHEERING 3D SPECTATORS ---
  const fanPositions = [];
  // Realistic grounded clothing tones (jackets, polos, team jerseys — no neon LEGO look!)
  const shirtPalette = [
    new THREE.Color(0x9e2a25), new THREE.Color(0x285680), new THREE.Color(0xc49538),
    new THREE.Color(0xdad4c8), new THREE.Color(0x3a6144), new THREE.Color(0x343a44),
    new THREE.Color(0x7c4f3a), new THREE.Color(0x4c566a),
  ];

  // Start/finish grandstands packed with jumping fans (both sides!)
  const st0 = track.stations[0];
  for (let s = -1; s <= 1; s++) {
    for (let tier = 0; tier < 6; tier++) {
      for (let k = -13; k <= 13; k += 2.2) {
        if (rand() < 0.14) continue;
        const localX = tier * 2.1 + 0.0;
        const localY = 1.65 + tier * 1.15;
        const localZ = s * 34 + k + (rand() - 0.5) * 0.7;
        // Match standGroup transform (st0 + right*(halfW+17.5), rotY = stRotY + PI)
        const base = st0.pos.clone().addScaledVector(st0.right, halfW + 17.5);
        const rotY = Math.atan2(st0.tangent.x, st0.tangent.z) + Math.PI;
        const cosR = Math.cos(rotY);
        const sinR = Math.sin(rotY);
        const wx = base.x + localX * cosR + localZ * sinR;
        const wz = base.z - localX * sinR + localZ * cosR;
        fanPositions.push({
          x: wx, y: base.y + localY, z: wz,
          yaw: rotY - Math.PI / 2,
          phase: rand() * Math.PI * 2,
          speed: 3.8 + rand() * 3.2,
          color: shirtPalette[Math.floor(rand() * shirtPalette.length)],
        });
      }
    }
  }

  // Trackside cheering fans along the City Boulevard, Start Straight fence, & Hairpin!
  const crowdZones = [
    { start: 398, end: 419, side: -1, step: 2 },
    { start: 0, end: 36, side: 1, step: 2 },
    { start: 48, end: 132, side: 1, step: 2 },
    { start: 185, end: 225, side: -1, step: 2 },
    { start: 292, end: 356, side: 1, step: 2 },
  ];
  for (const cz of crowdZones) {
    for (let i = cz.start; i <= cz.end; i += cz.step) {
      const st = track.stations[i % track.samples];
      const count = 2 + Math.floor(rand() * 2);
      for (let c = 0; c < count; c++) {
        const lat = cz.side * (barrierHalfW + 1.8 + c * 1.45 + rand() * 0.45);
        const p = st.pos.clone().addScaledVector(st.right, lat);
        const lookAng = Math.atan2(-st.right.x * cz.side, -st.right.z * cz.side);
        fanPositions.push({
          x: p.x + (rand() - 0.5) * 1.2,
          y: st.pos.y + 0.05,
          z: p.z + (rand() - 0.5) * 1.2,
          yaw: lookAng,
          phase: rand() * Math.PI * 2,
          speed: 4.2 + rand() * 3.5,
          color: shirtPalette[Math.floor(rand() * shirtPalette.length)],
        });
      }
    }
  }

  const nFans = fanPositions.length;
  // Natural rounded shoulders/capsule silhouettes instead of blocky cubes
  const torsoGeo = new THREE.CapsuleGeometry(0.20, 0.36, 4, 8);
  const headGeo = new THREE.SphereGeometry(0.165, 10, 8);
  const armGeo = new THREE.CapsuleGeometry(0.055, 0.38, 3, 6);

  const fanMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6be9e, roughness: 0.8 });

  const fanTorsos = new THREE.InstancedMesh(torsoGeo, fanMat, nFans);
  const fanHeads = new THREE.InstancedMesh(headGeo, skinMat, nFans);
  const fanArmsL = new THREE.InstancedMesh(armGeo, fanMat, nFans);
  const fanArmsR = new THREE.InstancedMesh(armGeo, fanMat, nFans);

  for (let i = 0; i < nFans; i++) {
    const f = fanPositions[i];
    fanTorsos.setColorAt(i, f.color);
    fanArmsL.setColorAt(i, f.color);
    fanArmsR.setColorAt(i, f.color);
  }
  fanTorsos.instanceColor.needsUpdate = true;
  fanArmsL.instanceColor.needsUpdate = true;
  fanArmsR.instanceColor.needsUpdate = true;
  fanTorsos.frustumCulled = false;
  fanHeads.frustumCulled = false;
  fanArmsL.frustumCulled = false;
  fanArmsR.frustumCulled = false;
  group.add(fanTorsos, fanHeads, fanArmsL, fanArmsR);

  // --- 3. INTERACTIVE ROAD DISTRACTIONS & HAZARDS ---
  const hazards = [];

  // Materials
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xff5a12, roughness: 0.45 });
  const coneStripeMat = new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.4 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0xff7b14, roughness: 0.5 });
  const oilMat = new THREE.MeshBasicMaterial({
    map: textures.oilSlick,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const boostMat = new THREE.MeshBasicMaterial({
    map: textures.boostPad,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const repairPadMat = new THREE.MeshBasicMaterial({
    map: textures.repairPad,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const repairHolMat = new THREE.MeshBasicMaterial({
    color: 0x38ff94,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  function spawnCone(idx, lat) {
    const st = track.stations[idx % track.samples];
    const p = st.pos.clone().addScaledVector(st.right, lat);
    const cg = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.10, 0.62), new THREE.MeshStandardMaterial({ color: 0x1b1f26 }));
    base.position.y = 0.05;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.92, 12), coneMat);
    cone.position.y = 0.50;
    cone.castShadow = true;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.18, 12), coneStripeMat);
    band.position.y = 0.56;
    cg.add(base, cone, band);
    cg.position.set(p.x, p.y, p.z);
    group.add(cg);

    hazards.push({
      type: 'cone',
      mesh: cg,
      origPos: p.clone(),
      x: p.x, y: p.y, z: p.z,
      vx: 0, vy: 0, vz: 0,
      rx: 0, rz: 0, vr: 0,
      knocked: false,
      radius: 0.9,
      groundY: p.y,
    });
  }

  function spawnBarrier(idx, lat) {
    const st = track.stations[idx % track.samples];
    const p = st.pos.clone().addScaledVector(st.right, lat);
    const bg = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.85, 0.72), barrelMat);
    body.position.y = 0.42;
    body.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.24, 0.74), coneStripeMat);
    stripe.position.y = 0.56;
    bg.add(body, stripe);
    bg.position.set(p.x, p.y, p.z);
    const yaw = Math.atan2(st.tangent.x, st.tangent.z);
    bg.rotation.y = yaw;
    group.add(bg);

    hazards.push({
      type: 'barrier',
      mesh: bg,
      origPos: p.clone(),
      origYaw: yaw,
      x: p.x, y: p.y, z: p.z,
      vx: 0, vy: 0, vz: 0,
      rx: 0, rz: 0, vr: 0,
      knocked: false,
      radius: 1.45,
      groundY: p.y,
    });
  }

  function spawnOilSlick(idx, lat) {
    const st = track.stations[idx % track.samples];
    const p = st.pos.clone().addScaledVector(st.right, lat);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 4.4), oilMat);
    mesh.position.set(p.x, p.y + 0.04, p.z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = Math.atan2(st.tangent.x, st.tangent.z) + rand() * 0.6;
    mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);

    hazards.push({ type: 'oil', mesh, x: p.x, y: p.y, z: p.z, radius: 2.55 });
  }

  function spawnBoostPad(idx, lat) {
    const st = track.stations[idx % track.samples];
    const p = st.pos.clone().addScaledVector(st.right, lat);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 6.4), boostMat);
    mesh.position.set(p.x, p.y + 0.05, p.z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = Math.atan2(st.tangent.x, st.tangent.z);
    mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);

    hazards.push({ type: 'boost', mesh, x: p.x, y: p.y, z: p.z, radius: 2.85, cooldown: [0, 0] });
  }

  function spawnRepairPad(idx, lat) {
    const st = track.stations[idx % track.samples];
    const p = st.pos.clone().addScaledVector(st.right, lat);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), repairPadMat.clone());
    mesh.position.set(p.x, p.y + 0.06, p.z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = Math.atan2(st.tangent.x, st.tangent.z);
    mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);

    // Floating holographic emerald repair diamond beacon hovering visibly above pad!
    const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), repairHolMat.clone());
    beacon.position.set(p.x, p.y + 1.85, p.z);
    group.add(beacon);

    hazards.push({
      type: 'repair',
      mesh,
      beacon,
      x: p.x, y: p.y, z: p.z,
      baseY: p.y + 1.85,
      radius: 3.15,
      rechargeTimer: 0,
    });
  }

  // Place engaging, clearly readable, dodgeable road distractions around the entire circuit!
  // Traffic cone clusters
  for (const [idx, lat] of [
    [22, -4.5], [23, -2.5], [24, -0.5],
    [76, 4.2], [77, 2.2],
    [152, -4.8], [153, -2.4], [154, -4.0],
    [248, 3.8], [249, 1.5],
    [342, -3.6], [343, -1.6],
  ]) {
    spawnCone(idx, lat);
  }

  // Knockable orange/white chicane barriers on wider sections (always leaving >10m clear lane!)
  for (const [idx, lat] of [
    [54, -5.2], [108, 5.0], [198, 4.6], [282, -4.9], [372, 4.8],
  ]) {
    spawnBarrier(idx, lat);
  }

  // Glossy oil slick puddles
  for (const [idx, lat] of [
    [36, 3.2], [96, -2.8], [176, 2.4], [232, -3.5], [312, 2.8], [386, -2.2],
  ]) {
    spawnOilSlick(idx, lat);
  }

  // Glowing electric-cyan Turbo Speed-Boost Pads on strategic risk/reward lines!
  for (const [idx, lat] of [
    [14, 0.0], [66, -1.5], [138, 2.5], [218, -2.0], [302, 0.5], [362, -2.4],
  ]) {
    spawnBoostPad(idx, lat);
  }

  // Glowing emerald Recovery Booster / Repair Pads (full instant repair + back up to racing speed!)
  for (const [idx, lat] of [
    [42, -3.5], [102, 0.0], [164, 3.2], [226, 2.2], [274, -2.8], [328, 1.8], [392, 0.0],
  ]) {
    spawnRepairPad(idx, lat);
  }

  scene.add(group);

  function resetHazards() {
    for (const h of hazards) {
      if (h.type === 'cone' || h.type === 'barrier') {
        h.x = h.origPos.x;
        h.y = h.origPos.y;
        h.z = h.origPos.z;
        h.vx = 0; h.vy = 0; h.vz = 0;
        h.rx = 0; h.rz = 0; h.vr = 0;
        h.knocked = false;
        h.mesh.position.copy(h.origPos);
        h.mesh.rotation.set(0, h.origYaw || 0, 0);
      } else if (h.type === 'boost') {
        h.cooldown = [0, 0];
      } else if (h.type === 'repair') {
        h.rechargeTimer = 0;
        h.mesh.material.opacity = 0.95;
        h.beacon.visible = true;
      }
    }
  }

  let crowdCheerLevel = 0;
  function update(dt, time, cars, audio = null, crashFX = null) {
    // 1. Animate cheering fans (jump + wave raised arms excitedly, faster when a car zooms nearby!)
    let maxNear = 0;
    for (let i = 0; i < nFans; i++) {
      const f = fanPositions[i];
      let excitement = 0.55;
      for (let c = 0; c < cars.length; c++) {
        const d2 = (cars[c].x - f.x) ** 2 + (cars[c].z - f.z) ** 2;
        if (d2 < 3800) {
          const near = 1.0 - Math.sqrt(d2) / 62;
          excitement = Math.max(excitement, 0.7 + near * 1.45);
          if (near > maxNear && Math.abs(cars[c].speed) > 12) maxNear = near;
        }
      }

      const bounce = Math.abs(Math.sin(time * f.speed + f.phase)) * 0.28 * excitement;
      const armWave = Math.sin(time * f.speed * 1.8 + f.phase) * 0.52 * excitement;

      dummy.position.set(f.x, f.y + 0.56 + bounce, f.z);
      dummy.rotation.set(0, f.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      fanTorsos.setMatrixAt(i, dummy.matrix);

      dummy.position.set(f.x, f.y + 1.12 + bounce, f.z);
      dummy.updateMatrix();
      fanHeads.setMatrixAt(i, dummy.matrix);

      // Raised cheering left & right arms
      const cosY = Math.cos(f.yaw);
      const sinY = Math.sin(f.yaw);
      dummy.position.set(f.x + cosY * 0.30, f.y + 0.96 + bounce, f.z - sinY * 0.30);
      dummy.rotation.set(0, f.yaw, Math.PI - 0.32 - armWave);
      dummy.updateMatrix();
      fanArmsL.setMatrixAt(i, dummy.matrix);

      dummy.position.set(f.x - cosY * 0.30, f.y + 0.96 + bounce, f.z + sinY * 0.30);
      dummy.rotation.set(0, f.yaw, -Math.PI + 0.32 + armWave);
      dummy.updateMatrix();
      fanArmsR.setMatrixAt(i, dummy.matrix);
    }
    fanTorsos.instanceMatrix.needsUpdate = true;
    fanHeads.instanceMatrix.needsUpdate = true;
    fanArmsL.instanceMatrix.needsUpdate = true;
    fanArmsR.instanceMatrix.needsUpdate = true;

    crowdCheerLevel = THREE.MathUtils.lerp(crowdCheerLevel, maxNear, Math.min(1, dt * 3.5));

    // 2. Interactive Road Hazards & Turbo Pads
    for (const h of hazards) {
      if (h.type === 'cone' || h.type === 'barrier') {
        if (h.knocked) {
          h.vy -= 22.0 * dt;
          h.x += h.vx * dt;
          h.y += h.vy * dt;
          h.z += h.vz * dt;
          if (h.y < h.groundY + 0.1) {
            h.y = h.groundY + 0.1;
            h.vy *= -0.35;
            h.vx *= 0.84;
            h.vz *= 0.84;
            h.vr *= 0.8;
          }
          h.rx += h.vr * dt;
          h.rz += h.vr * 0.7 * dt;
          h.mesh.position.set(h.x, h.y, h.z);
          h.mesh.rotation.set(h.rx, h.origYaw || 0, h.rz);
        } else {
          for (const car of cars) {
            const dx = h.x - car.x;
            const dz = h.z - car.z;
            const dist = Math.hypot(dx, dz);
            if (dist < h.radius + 1.15) {
              h.knocked = true;
              const spd = Math.max(12, Math.abs(car.speed));
              const nx = dx / Math.max(0.1, dist);
              const nz = dz / Math.max(0.1, dist);
              h.vx = car.vx * 1.1 + nx * spd * 0.45;
              h.vz = car.vz * 1.1 + nz * spd * 0.45;
              h.vy = h.type === 'cone' ? 6.5 + spd * 0.14 : 4.2 + spd * 0.08;
              h.vr = (Math.random() > 0.5 ? 1 : -1) * (5 + spd * 0.18);

              // Tactile bump slowing barrier + REAL damage & metallic sparks on barrier crash!
              const drag = h.type === 'barrier' ? 0.80 : 0.95;
              car.vx *= drag;
              car.vz *= drag;
              if (h.type === 'barrier') {
                car.applyDamage(0.24, crashFX, audio);
              } else {
                car.impactShake = Math.max(car.impactShake, 0.22);
                if (audio) audio.playImpact(0.22, car.index);
              }
              break;
            }
          }
        }
      } else if (h.type === 'oil') {
        for (const car of cars) {
          const dist = Math.hypot(car.x - h.x, car.z - h.z);
          if (dist < h.radius && Math.abs(car.speed) > 6) {
            car.oilSlipTimer = Math.max(car.oilSlipTimer || 0, 1.05);
            car.mudIntensity = Math.max(car.mudIntensity || 0, 0.9);
            car.angularVel += (car.index === 0 ? 1 : -1) * 1.2 * dt;
          }
        }
      } else if (h.type === 'boost') {
        // Subtle pulsing glow animation on speed pads
        boostMat.opacity = 0.78 + Math.sin(time * 7.5) * 0.16;
        for (let ci = 0; ci < cars.length; ci++) {
          h.cooldown[ci] = Math.max(0, h.cooldown[ci] - dt);
          const car = cars[ci];
          const dist = Math.hypot(car.x - h.x, car.z - h.z);
          if (dist < h.radius && h.cooldown[ci] <= 0) {
            h.cooldown[ci] = 1.6;
            car.turboCharge = Math.min(1.0, (car.turboCharge || 0) + 0.30);
            car.padBoostTimer = 0.85;
            if (audio) audio.playBeep(760, 0.14, 0.18);
          }
        }
      } else if (h.type === 'repair') {
        if (h.rechargeTimer > 0) {
          h.rechargeTimer -= dt;
          h.beacon.visible = false;
          h.mesh.material.opacity = 0.22;
        } else {
          h.beacon.visible = true;
          h.beacon.rotation.y = time * 2.4;
          h.beacon.position.y = h.baseY + Math.sin(time * 3.8) * 0.25;
          h.mesh.material.opacity = 0.78 + Math.sin(time * 6.0) * 0.18;

          for (const car of cars) {
            const dist = Math.hypot(car.x - h.x, car.z - h.z);
            if (dist < h.radius) {
              h.rechargeTimer = 5.0;
              car.repairCar(crashFX, audio);
              break;
            }
          }
        }
      }
    }

    return crowdCheerLevel;
  }

  function setDynamicEnvMap(cubeTex) {
    towerMatA.envMap = cubeTex;
    towerMatB.envMap = cubeTex;
    towerMatA.needsUpdate = true;
    towerMatB.needsUpdate = true;
  }

  return { group, resetHazards, setDynamicEnvMap, update };
}
