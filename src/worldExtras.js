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
export function buildWorldExtras(scene, track, textures, { csm = null, trackId = 'coastal' } = {}) {
  const isBlackpine = trackId === 'blackpine';
  const group = new THREE.Group();
  group.name = 'WorldExtras';
  const rand = mulberry32(2027);
  const halfW = 8.25;
  const barrierHalfW = halfW + 5.5;
  const dummy = new THREE.Object3D();

  // --- 1. PHOTOREALISTIC ARCHITECTURAL CITY DISTRICTS ---
  const towerMatA = new THREE.MeshPhysicalMaterial({
    map: textures.glassTowerA,
    emissive: 0xfff0d4,
    emissiveMap: textures.glassTowerEmissiveA || textures.glassTowerA,
    emissiveIntensity: 0.04,
    roughness: 0.11,
    metalness: 0.78,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.35,
  });
  const towerMatB = new THREE.MeshPhysicalMaterial({
    map: textures.glassTowerB,
    emissive: 0xe6f0ff,
    emissiveMap: textures.glassTowerEmissiveB || textures.glassTowerB,
    emissiveIntensity: 0.04,
    roughness: 0.13,
    metalness: 0.76,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.3,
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

  // INSTANCED architectural city matrix buckets (slashes ~350 draw calls down to ~13!)
  const cityBuckets = {
    towerA: [], towerB: [],
    facade0: [], facade1: [], facade2: [],
    crowns: [],
    neon0: [], neon1: [], neon2: [], neon3: [],
    spires: [], hvacs: [],
    awningsRed: [], awningsBlue: [],
    plazas: [],
  };
  const neonMats = neonSigns.map((col) => new THREE.MeshBasicMaterial({ color: col }));
  const awningRedMat = new THREE.MeshStandardMaterial({ color: 0x3b3f47, roughness: 0.55, metalness: 0.45 });
  const awningBlueMat = new THREE.MeshStandardMaterial({ color: 0x4b4338, roughness: 0.58, metalness: 0.35 });

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _yAxis = new THREE.Vector3(0, 1, 0);
  const _pos = new THREE.Vector3();
  const _scl = new THREE.Vector3();
  const _localMat = new THREE.Matrix4();
  const _parentMat = new THREE.Matrix4();

  function pushBox(bucket, parentX, parentY, parentZ, parentYaw, lx, ly, lz, sx, sy, sz, rx = 0) {
    _q.setFromAxisAngle(_yAxis, parentYaw);
    _pos.set(parentX, parentY, parentZ);
    _scl.set(1, 1, 1);
    _parentMat.compose(_pos, _q, _scl);

    const lq = rx ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rx) : new THREE.Quaternion();
    _localMat.compose(new THREE.Vector3(lx, ly, lz), lq, new THREE.Vector3(sx, sy, sz));
    _m.multiplyMatrices(_parentMat, _localMat);
    bucket.push(_m.clone());
  }

  function addBuilding(x, y, z, w, h, d, yaw, isTower, variantIdx) {
    // Hard safety guard: NEVER allow any building (or its podium/corners) to overlap ANY part of the road!
    const clearance = barrierHalfW + Math.max(w, d) * 0.68 + 6.5;
    const minD2 = clearance * clearance;
    const sts = track.stations;
    for (let si = 0; si < sts.length; si += 2) {
      const sp = sts[si].pos;
      const dx = x - sp.x;
      const dz = z - sp.z;
      if (dx * dx + dz * dz < minD2) return;
    }

    const bodyBucket = isTower
      ? (variantIdx % 2 === 0 ? cityBuckets.towerA : cityBuckets.towerB)
      : cityBuckets[`facade${variantIdx % 3}`];

    if (isTower) {
      // Modern stepped skyscraper: grounded wide podium + sleek shaft + tapered setback + penthouse crown
      const podH = 6.5 + rand() * 3.0;
      pushBox(bodyBucket, x, y, z, yaw, 0, (podH - 12) * 0.5, 0, w * 1.18, podH + 12, d * 1.18);
      pushBox(cityBuckets.crowns, x, y, z, yaw, 0, podH + 0.25, 0, w * 1.21, 0.55, d * 1.21);

      const mainH = h * 0.74;
      pushBox(bodyBucket, x, y, z, yaw, 0, podH + mainH * 0.5, 0, w, mainH, d);
      pushBox(cityBuckets.crowns, x, y, z, yaw, 0, podH + mainH + 0.2, 0, w + 0.5, 0.65, d + 0.5);

      const upperH = h * 0.26;
      const uw = w * (0.72 + (variantIdx % 3) * 0.05);
      const ud = d * (0.72 + ((variantIdx + 1) % 3) * 0.05);
      pushBox(bodyBucket, x, y, z, yaw, 0, podH + mainH + upperH * 0.5, 0, uw, upperH, ud);

      const topY = podH + mainH + upperH;
      pushBox(cityBuckets.crowns, x, y, z, yaw, 0, topY + 0.45, 0, uw + 0.4, 1.0, ud + 0.4);
      // Recessed rooftop mechanical penthouse & subtle parapet accent strip
      pushBox(cityBuckets.hvacs, x, y, z, yaw, 0, topY + 2.1, 0, uw * 0.58, 2.6, ud * 0.58);
      pushBox(cityBuckets[`neon${variantIdx % 4}`], x, y, z, yaw, 0, topY - 0.15, 0, uw + 0.22, 0.34, ud + 0.22);
      if (rand() > 0.52) {
        pushBox(cityBuckets.spires, x, y, z, yaw, 0, topY + 7.2, 0, 0.34, 10.5, 0.34);
      }
    } else {
      pushBox(bodyBucket, x, y, z, yaw, 0, (h - 10) * 0.5, 0, w, h + 10, d);
      pushBox(cityBuckets.crowns, x, y, z, yaw, 0, h + 0.3, 0, w + 0.5, 0.75, d + 0.5);
      pushBox(cityBuckets.hvacs, x, y, z, yaw, w * 0.14, h + 1.0, -d * 0.1, w * 0.32, 1.5, d * 0.28);
      const awnBucket = variantIdx % 2 === 0 ? cityBuckets.awningsRed : cityBuckets.awningsBlue;
      pushBox(awnBucket, x, y, z, yaw, 0, 3.8, d * 0.5 + 0.55, w + 0.2, 0.22, 1.35, 0.08);
    }
  }

  // City Zone 1: Eastern Boulevard City District (outer & inner high-quality urban avenues!)
  const cityRanges = [
    { start: 48, end: 132, side: 1, step: 11, plaza: true },
    { start: 64, end: 118, side: -1, step: 15, plaza: false },
    { start: 292, end: 360, side: 1, step: 12, plaza: true },
    { start: 392, end: 416, side: 1, step: 14, plaza: false },
  ];

  let bIdx = 0;
  for (const zr of (isBlackpine ? [] : cityRanges)) {
    for (let i = zr.start; i <= zr.end; i += zr.step) {
      const st = track.stations[i % track.samples];
      const yaw = Math.atan2(st.tangent.x, st.tangent.z);
      const distOut = barrierHalfW + (zr.plaza ? 14.5 : 22) + rand() * 5;
      const p = st.pos.clone().addScaledVector(st.right, zr.side * distOut);

      if (zr.plaza) {
        pushBox(
          cityBuckets.plazas,
          st.pos.x + st.right.x * zr.side * (barrierHalfW + 6.5),
          st.pos.y - 0.5,
          st.pos.z + st.right.z * zr.side * (barrierHalfW + 6.5),
          yaw, 0, 0, 0, 11.5, 1.2, 22
        );
      }

      const isTower = rand() < 0.34;
      const w = isTower ? 13 + rand() * 6 : 11 + rand() * 5;
      const d = isTower ? 13 + rand() * 6 : 10 + rand() * 4;
      const h = isTower ? 36 + rand() * 34 : 13 + rand() * 14;
      addBuilding(p.x, st.pos.y, p.z, w, h, d, yaw + Math.PI * 0.5 * zr.side, isTower, bIdx++);

      if (rand() < 0.72) {
        const p2 = st.pos.clone().addScaledVector(st.right, zr.side * (distOut + 22 + rand() * 12));
        const h2 = 34 + rand() * 42;
        addBuilding(p2.x, st.pos.y - 1.0, p2.z, 15 + rand() * 8, h2, 15 + rand() * 8, yaw, true, bIdx++);
      }
    }
  }

  // Build instanced city meshes (unit BoxGeometry / CylinderGeometry scaled per instance)
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const spireGeo = new THREE.CylinderGeometry(0.26, 0.75, 1, 6);
  const cityShadowIMs = [];

  function flushBucket(bucket, mat, geo = unitBoxGeo, castSh = false, recvSh = false, glassTints = null) {
    if (!bucket.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, bucket.length);
    const tmpCol = glassTints ? new THREE.Color() : null;
    for (let i = 0; i < bucket.length; i++) {
      im.setMatrixAt(i, bucket[i]);
      if (glassTints) {
        tmpCol.setHex(glassTints[i % glassTints.length]);
        im.setColorAt(i, tmpCol);
      }
    }
    if (glassTints && im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = castSh;
    im.receiveShadow = recvSh;
    im.frustumCulled = false;
    group.add(im);
    if (castSh) cityShadowIMs.push(im);
    return im;
  }

  const towerTintsA = [0xdbe7f2, 0xc8d9ea, 0xe8eff5, 0xbecfd9];
  const towerTintsB = [0xd6d9de, 0xc4cdd6, 0xe0dad0, 0xbfc7cf];
  flushBucket(cityBuckets.towerA, towerMatA, unitBoxGeo, true, true, towerTintsA);
  flushBucket(cityBuckets.towerB, towerMatB, unitBoxGeo, true, true, towerTintsB);
  flushBucket(cityBuckets.facade0, cityMats[0], unitBoxGeo, true, true);
  flushBucket(cityBuckets.facade1, cityMats[1], unitBoxGeo, true, true);
  flushBucket(cityBuckets.facade2, cityMats[2], unitBoxGeo, true, true);
  flushBucket(cityBuckets.crowns, roofDarkMat, unitBoxGeo, false, true);
  flushBucket(cityBuckets.hvacs, roofDarkMat, unitBoxGeo, false, false);
  flushBucket(cityBuckets.spires, roofDarkMat, spireGeo, false, false);
  flushBucket(cityBuckets.awningsRed, awningRedMat, unitBoxGeo, false, false);
  flushBucket(cityBuckets.awningsBlue, awningBlueMat, unitBoxGeo, false, false);
  flushBucket(cityBuckets.plazas, plazaMat, unitBoxGeo, false, true);
  neonMats.forEach((nm, i) => flushBucket(cityBuckets[`neon${i}`], nm, unitBoxGeo, false, false));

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
  if (!isBlackpine) for (let s = -1; s <= 1; s++) {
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
  if (!isBlackpine) for (const cz of crowdZones) {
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

  const fanTorsos = new THREE.InstancedMesh(torsoGeo, fanMat, Math.max(0, nFans));
  const fanHeads = new THREE.InstancedMesh(headGeo, skinMat, Math.max(0, nFans));
  const fanArmsL = new THREE.InstancedMesh(armGeo, fanMat, Math.max(0, nFans));
  const fanArmsR = new THREE.InstancedMesh(armGeo, fanMat, Math.max(0, nFans));

  for (let i = 0; i < nFans; i++) {
    const f = fanPositions[i];
    fanTorsos.setColorAt(i, f.color);
    fanArmsL.setColorAt(i, f.color);
    fanArmsR.setColorAt(i, f.color);
  }
  if (nFans > 0) {
    fanTorsos.instanceColor.needsUpdate = true;
    fanArmsL.instanceColor.needsUpdate = true;
    fanArmsR.instanceColor.needsUpdate = true;
  }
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
    return; // Removed per user request for cleaner, fairer racing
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
    return; // Removed per user request for cleaner, fairer racing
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

  // Glossy oil slick puddles (skip on haunted forest night track so road stays readable)
  if (!isBlackpine) for (const [idx, lat] of [
    [36, 3.2], [96, -2.8], [176, 2.4], [232, -3.5], [312, 2.8], [386, -2.2],
  ]) {
    spawnOilSlick(idx, lat);
  }

  // Glowing electric-cyan Turbo Speed-Boost Pads (disabled on Blackpine Hollow)
  if (!isBlackpine) for (const [idx, lat] of [
    [14, 0.0], [66, -1.5], [138, 2.5], [218, -2.0], [302, 0.5], [362, -2.4],
  ]) {
    spawnBoostPad(idx, lat);
  }

  // Glowing emerald Recovery Booster / Repair Pads (disabled on Blackpine Hollow)
  if (!isBlackpine) for (const [idx, lat] of [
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
  let crowdAccum = 0;
  let crowdUpdateInterval = 0.045;
  let activeFanCount = nFans;

  // Initialize all fan poses once so distant/static fans sit cleanly right on frame 1
  for (let i = 0; i < nFans; i++) {
    const f = fanPositions[i];
    dummy.position.set(f.x, f.y + 0.56, f.z);
    dummy.rotation.set(0, f.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    fanTorsos.setMatrixAt(i, dummy.matrix);
    dummy.position.set(f.x, f.y + 1.12, f.z);
    dummy.updateMatrix();
    fanHeads.setMatrixAt(i, dummy.matrix);
    const cosY = Math.cos(f.yaw), sinY = Math.sin(f.yaw);
    dummy.position.set(f.x + cosY * 0.30, f.y + 0.96, f.z - sinY * 0.30);
    dummy.rotation.set(0, f.yaw, Math.PI - 0.32);
    dummy.updateMatrix();
    fanArmsL.setMatrixAt(i, dummy.matrix);
    dummy.position.set(f.x - cosY * 0.30, f.y + 0.96, f.z + sinY * 0.30);
    dummy.rotation.set(0, f.yaw, -Math.PI + 0.32);
    dummy.updateMatrix();
    fanArmsR.setMatrixAt(i, dummy.matrix);
  }
  if (nFans > 0) {
    fanTorsos.instanceMatrix.needsUpdate = true;
    fanHeads.instanceMatrix.needsUpdate = true;
    fanArmsL.instanceMatrix.needsUpdate = true;
    fanArmsR.instanceMatrix.needsUpdate = true;
  }

  function updateQuality(q) {
    activeFanCount = nFans === 0 ? 0 : Math.max(16, Math.floor(nFans * THREE.MathUtils.clamp(q.crowdDensity ?? 1.0, 0.1, 1.0)));
    fanTorsos.count = activeFanCount;
    fanHeads.count = activeFanCount;
    fanArmsL.count = activeFanCount;
    fanArmsR.count = activeFanCount;
    const castSh = !!q.shadows;
    for (const im of cityShadowIMs) im.castShadow = castSh;
    const dens = q.crowdDensity ?? 1.0;
    crowdUpdateInterval = dens <= 0.4 ? 0.11 : (dens <= 0.75 ? 0.066 : 0.045);
  }

  function setCityGlow(intensity = 0.0) {
    towerMatA.emissiveIntensity = 0.04 + intensity * 0.92;
    towerMatB.emissiveIntensity = 0.04 + intensity * 0.88;
    towerMatA.envMapIntensity = 1.35 + intensity * 0.45;
    towerMatB.envMapIntensity = 1.30 + intensity * 0.45;
  }

  function update(dt, time, cars, audio = null, crashFX = null) {
    // 1. Throttled (adaptive 9–22 Hz) & distance-culled (<125m) cheering fan animation!
    crowdAccum += dt;
    if (cars.length > 0 && crowdAccum >= crowdUpdateInterval) {
      crowdAccum = 0;
      let maxNear = 0;
      let dirty = false;
      for (let i = 0; i < activeFanCount; i++) {
        const f = fanPositions[i];
        let minD2 = Infinity;
        for (let c = 0; c < cars.length; c++) {
          const d2 = (cars[c].x - f.x) ** 2 + (cars[c].z - f.z) ** 2;
          if (d2 < minD2) minD2 = d2;
          if (d2 < 3800 && Math.abs(cars[c].speed) > 12) {
            const near = 1.0 - Math.sqrt(d2) / 62;
            if (near > maxNear) maxNear = near;
          }
        }
        // Skip matrix recompute for distant crowds (>125m)
        if (minD2 > 15625) continue;
        dirty = true;
        const near = minD2 < 3800 ? (1.0 - Math.sqrt(minD2) / 62) : 0;
        const excitement = 0.55 + near * 1.5;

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
      if (dirty) {
        fanTorsos.instanceMatrix.needsUpdate = true;
        fanHeads.instanceMatrix.needsUpdate = true;
        fanArmsL.instanceMatrix.needsUpdate = true;
        fanArmsR.instanceMatrix.needsUpdate = true;
      }
      crowdCheerLevel = THREE.MathUtils.lerp(crowdCheerLevel, maxNear, Math.min(1, dt * 8.0));
    }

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

  return { group, resetHazards, setDynamicEnvMap, updateQuality, setCityGlow, update };
}
