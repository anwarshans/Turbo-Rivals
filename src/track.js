import * as THREE from 'three';
import { RACE_CONFIG } from './config.js';
import { createPOMMaterial } from './shaders/pomMaterial.js';
import { createTranslucentFoliageMaterial } from './shaders/foliage.js';
import { buildBlackpineForest } from './blackpineForest.js?v=17';

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds the original coastal-alpine motorsport circuit: "VALE DEL LAGO".
 * Closed spline with elevation changes, subtle banking, POM asphalt/kerbs/stone walls,
 * sunken reflection lake bowl, grandstands, pit complex, gantry lights, bridges & translucent trees.
 */
export function buildTrack(scene, textures, { csm = null, quality, layout = 'circuit', trackId = 'coastal', elevationScale = 1.0 } = {}) {
  const isStraight = layout === 'straight';
  const isBlackpine = trackId === 'blackpine';
  const halfW = RACE_CONFIG.trackWidth * 0.5;
  const kerbW = RACE_CONFIG.kerbWidth;
  const barrierHalfW = halfW + RACE_CONFIG.shoulderWidth;
  const samples = isStraight ? 460 : 420;
  const pomMaterials = [];
  const foliageMaterials = [];

  // Control points: classic lakeside circuit OR elongated Hyper-Straight Autobahn corridor (only 2 wide sweeping end turns!)
  const controlPoints = isStraight
    ? [
        new THREE.Vector3(-360, 2.6, -112),
        new THREE.Vector3(-180, 2.6, -112),
        new THREE.Vector3(0, 2.6, -112),
        new THREE.Vector3(180, 2.8, -112),
        new THREE.Vector3(360, 3.0, -112),
        new THREE.Vector3(445, 3.8, -62),
        new THREE.Vector3(468, 4.2, 0),
        new THREE.Vector3(445, 3.8, 62),
        new THREE.Vector3(360, 3.0, 112),
        new THREE.Vector3(180, 2.8, 112),
        new THREE.Vector3(0, 2.6, 112),
        new THREE.Vector3(-180, 2.6, 112),
        new THREE.Vector3(-360, 3.0, 112),
        new THREE.Vector3(-445, 3.8, 62),
        new THREE.Vector3(-468, 4.2, 0),
        new THREE.Vector3(-445, 3.8, -62),
      ]
    : trackId === 'mountain'
    ? [
        new THREE.Vector3(-90, 4.0, -148),
        new THREE.Vector3(0, 4.0, -150),
        new THREE.Vector3(110, 6.0, -148),
        new THREE.Vector3(210, 13.0, -110),
        new THREE.Vector3(245, 22.0, -20),
        new THREE.Vector3(165, 27.0, 30),
        new THREE.Vector3(225, 25.0, 125),
        new THREE.Vector3(115, 19.0, 195),
        new THREE.Vector3(10, 12.0, 145),
        new THREE.Vector3(-95, 15.0, 185),
        new THREE.Vector3(-210, 11.0, 115),
        new THREE.Vector3(-235, 8.0, 15),
        new THREE.Vector3(-165, 6.0, -65),
        new THREE.Vector3(-200, 4.8, -128),
      ]
    : trackId === 'blackpine'
      ? [
          new THREE.Vector3(0, 3.0, -268),
          new THREE.Vector3(152, 4.5, -258),
          new THREE.Vector3(260, 8.2, -168),
          new THREE.Vector3(218, 12.8, -42),
          new THREE.Vector3(294, 10.6, 86),
          new THREE.Vector3(238, 6.8, 214),
          new THREE.Vector3(98, 4.6, 270),
          new THREE.Vector3(-68, 7.6, 248),
          new THREE.Vector3(-210, 10.4, 182),
          new THREE.Vector3(-272, 7.8, 44),
          new THREE.Vector3(-204, 5.0, -84),
          new THREE.Vector3(-242, 3.6, -204),
          new THREE.Vector3(-126, 3.0, -270),
        ]
    : trackId === 'forest'
    ? [
        new THREE.Vector3(-90, 2.8, -148),
        new THREE.Vector3(0, 2.6, -150),
        new THREE.Vector3(96, 3.2, -148),
        new THREE.Vector3(172, 6.5, -100),
        new THREE.Vector3(135, 9.0, -25),
        new THREE.Vector3(205, 11.0, 55),
        new THREE.Vector3(150, 7.5, 150),
        new THREE.Vector3(45, 5.0, 185),
        new THREE.Vector3(-45, 4.0, 115),
        new THREE.Vector3(-135, 6.0, 165),
        new THREE.Vector3(-215, 7.0, 90),
        new THREE.Vector3(-180, 4.5, -10),
        new THREE.Vector3(-220, 3.5, -90),
        new THREE.Vector3(-155, 2.9, -138),
      ]
    : (trackId === 'city' || trackId === 'nightcity')
    ? [
        new THREE.Vector3(-100, 2.6, -148),
        new THREE.Vector3(0, 2.6, -150),
        new THREE.Vector3(145, 2.6, -150),
        new THREE.Vector3(188, 2.6, -110),
        new THREE.Vector3(188, 2.6, -15),
        new THREE.Vector3(135, 2.6, 20),
        new THREE.Vector3(190, 2.6, 75),
        new THREE.Vector3(180, 2.6, 155),
        new THREE.Vector3(35, 2.6, 162),
        new THREE.Vector3(-20, 2.6, 108),
        new THREE.Vector3(-155, 2.6, 128),
        new THREE.Vector3(-195, 2.6, 40),
        new THREE.Vector3(-148, 2.6, -32),
        new THREE.Vector3(-195, 2.6, -98),
        new THREE.Vector3(-155, 2.6, -142),
      ]
    : [
        new THREE.Vector3(-90, 2.8, -148),   // Start/Finish straight entry
        new THREE.Vector3(0, 2.6, -150),     // Start/Finish line (s ≈ 0)
        new THREE.Vector3(98, 2.8, -148),    // Fast straight toward T1
        new THREE.Vector3(178, 4.4, -126),   // T1 wide sweeper entry
        new THREE.Vector3(212, 8.2, -62),    // Climbing eastern bank
        new THREE.Vector3(198, 13.0, 12),    // Upper cliff overlook
        new THREE.Vector3(156, 15.2, 68),    // High chicane left
        new THREE.Vector3(188, 14.5, 132),   // High chicane right exit
        new THREE.Vector3(122, 11.4, 178),   // Downhill plunge entry
        new THREE.Vector3(34, 6.2, 172),     // Fast lower sweeper
        new THREE.Vector3(-42, 3.0, 134),    // Lakeside approach
        new THREE.Vector3(-118, 2.4, 158),   // Lakeside hairpin exit
        new THREE.Vector3(-194, 3.4, 114),   // West esses entry
        new THREE.Vector3(-214, 5.2, 36),    // West bend
        new THREE.Vector3(-164, 4.2, -26),   // Lakeside close chicane!
        new THREE.Vector3(-196, 3.4, -92),   // Final sweeper entry
        new THREE.Vector3(-162, 2.9, -138),  // Back onto main straight
      ];

  // Shift points so index 0 is right at start/finish straight midpoint
  const rotated = isStraight ? [...controlPoints.slice(2), ...controlPoints.slice(0, 2)] : [...controlPoints.slice(1), controlPoints[0]];
  const curve = new THREE.CatmullRomCurve3(rotated, true, 'catmullrom', isStraight ? 0.35 : 0.45);
  const totalLength = curve.getLength();

  // Precompute frame data at each station
  const stations = [];
  const upWorld = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < samples; i++) {
    const t = i / samples;
    const pos = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const flatRight = new THREE.Vector3().crossVectors(tangent, upWorld).normalize();
    stations.push({ t, pos, tangent, flatRight, curvature: 0, bank: 0, right: flatRight.clone(), normal: upWorld.clone() });
  }

  // Smooth signed curvature -> subtle natural racing banking (max ~4.5°)
  for (let i = 0; i < samples; i++) {
    const prev = stations[(i - 3 + samples) % samples];
    const next = stations[(i + 3) % samples];
    const dTan = new THREE.Vector3().subVectors(next.tangent, prev.tangent);
    const signed = dTan.dot(stations[i].flatRight);
    stations[i].curvature = signed;
  }
  for (let i = 0; i < samples; i++) {
    let avg = 0;
    for (let k = -4; k <= 4; k++) {
      avg += stations[(i + k + samples) % samples].curvature;
    }
    avg /= 9;
    const bank = THREE.MathUtils.clamp(avg * 0.42, -0.075, 0.075);
    const st = stations[i];
    st.bank = bank;
    // Rotate flatRight and up around tangent by bank angle
    const q = new THREE.Quaternion().setFromAxisAngle(st.tangent, bank);
    st.right.copy(st.flatRight).applyQuaternion(q).normalize();
    st.normal.crossVectors(st.right, st.tangent).normalize();
  }

  // Helper to build extruded ribbon geometry along stations
  function buildRibbon(uOffsetA, uOffsetB, yLiftA, yLiftB, uvLenScale, uvAcross = 1, closed = true, startIdx = 0, endIdx = samples) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const count = closed ? samples + 1 : (endIdx - startIdx + 1);
    let dist = 0;

    for (let k = 0; k < count; k++) {
      const idx = (startIdx + k) % samples;
      const st = stations[idx];
      if (k > 0) {
        const prev = stations[(startIdx + k - 1) % samples];
        dist += st.pos.distanceTo(prev.pos);
      }
      const pA = st.pos.clone().addScaledVector(st.right, uOffsetA).addScaledVector(st.normal, yLiftA);
      const pB = st.pos.clone().addScaledVector(st.right, uOffsetB).addScaledVector(st.normal, yLiftB);
      positions.push(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z);
      normals.push(st.normal.x, st.normal.y, st.normal.z, st.normal.x, st.normal.y, st.normal.z);
      const v = dist * uvLenScale;
      uvs.push(0, v, uvAcross, v);
      if (k < count - 1) {
        const b = k * 2;
        // Front-face CCW winding pointing UP along +normal: (tangent x right = -up, so right x tangent = +up!)
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  const group = new THREE.Group();
  group.name = 'TrackEnvironment';

  // --- 1. PHOTOSCANNED POM ASPHALT ROAD SURFACE ---
  const asphaltMat = createPOMMaterial({
    map: textures.asphalt.map,
    normalMap: textures.asphalt.normalMap,
    roughnessMap: textures.asphalt.roughnessMap,
    heightMap: textures.asphalt.heightMap,
    color: 0xc2c8d0,
    roughness: 0.68,
    metalness: 0.07,
    normalScale: 1.35,
    pomScale: 0.024,
    pomSteps: quality.pomSteps,
    uvScale: [2.4, 1.0],
    csm,
  });
  pomMaterials.push(asphaltMat);
  const roadGeo = buildRibbon(-halfW, halfW, 0.0, 0.0, 0.09, 1.0, true);
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.receiveShadow = true;
  roadMesh.name = 'RoadAsphalt';
  group.add(roadMesh);

  // Subtle darkened rubber racing groove following the spline driving line
  const grooveMat = new THREE.MeshStandardMaterial({
    map: textures.rubberGroove,
    transparent: true,
    opacity: 0.65,
    roughness: 0.42, // slightly glossier rubber catches golden sun!
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const grooveGeo = buildRibbon(-4.8, 4.8, 0.015, 0.015, 0.06, 1.0, true);
  const grooveMesh = new THREE.Mesh(grooveGeo, grooveMat);
  grooveMesh.receiveShadow = true;
  grooveMesh.visible = !isBlackpine;
  group.add(grooveMesh);

  // Subtle painted racing edge lines (crisp readability at high speed!)
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.65, metalness: 0.02 });
  if (csm) csm.setupMaterial(lineMat);
  for (const side of [-1, 1]) {
    const off = side * (halfW - 0.36);
    const lGeo = buildRibbon(off - 0.14, off + 0.14, 0.025, 0.025, 0.1, 1.0, true);
    const lMesh = new THREE.Mesh(lGeo, lineMat);
    lMesh.receiveShadow = true;
    if (!isBlackpine) group.add(lMesh);
  }

  // --- 2. PHOTOSCANNED/PROCEDURAL POM SAWTOOTH KERBS ---
  const kerbMat = createPOMMaterial({
    map: textures.kerb.map,
    heightMap: textures.kerb.heightMap,
    roughness: 0.64,
    metalness: 0.04,
    pomScale: 0.06,
    pomSteps: quality.pomSteps,
    uvScale: [1.0, 1.0],
    csm,
  });
  pomMaterials.push(kerbMat);

  for (const side of [-1, 1]) {
    if (side > 0) {
      const kGeoR = buildRibbon(halfW, halfW + kerbW, 0.035, 0.095, 0.085, 1.0, true);
      const km = new THREE.Mesh(kGeoR, kerbMat);
      km.receiveShadow = true;
      km.castShadow = true;
      if (!isBlackpine) group.add(km);
    } else {
      const kGeoL = buildRibbon(-halfW - kerbW, -halfW, 0.095, 0.035, 0.085, 1.0, true);
      const km = new THREE.Mesh(kGeoL, kerbMat);
      km.receiveShadow = true;
      km.castShadow = true;
      if (!isBlackpine) group.add(km);
    }
  }

  // --- 3. CONCRETE & GRAVEL RUNOFF SHOULDERS ---
  const shoulderMat = createPOMMaterial({
    map: textures.concrete.map,
    normalMap: textures.concrete.normalMap,
    roughnessMap: textures.concrete.roughnessMap,
    heightMap: textures.concrete.heightMap,
    color: 0xc2b6a2,
    roughness: 0.92,
    metalness: 0.02,
    normalScale: 0.95,
    pomScale: 0.03,
    pomSteps: quality.pomSteps,
    uvScale: [1.0, 1.0],
    csm,
  });
  pomMaterials.push(shoulderMat);

  const leftSh = new THREE.Mesh(buildRibbon(-barrierHalfW - 0.8, -halfW - kerbW, -0.05, 0.03, 0.08, 1.0, true), shoulderMat);
  const rightSh = new THREE.Mesh(buildRibbon(halfW + kerbW, barrierHalfW + 0.8, 0.03, -0.05, 0.08, 1.0, true), shoulderMat);
  leftSh.receiveShadow = true;
  rightSh.receiveShadow = true;
  group.add(leftSh, rightSh);

  // --- 4. TRACKSIDE STONE RETAINING WALLS & CONCRETE SAFETY BARRIERS (POM) ---
  const stoneWallMat = createPOMMaterial({
    map: textures.stone.map,
    normalMap: textures.stone.normalMap,
    roughnessMap: textures.stone.roughnessMap,
    heightMap: textures.stone.heightMap,
    color: 0xd0c6b5,
    roughness: 0.88,
    metalness: 0.04,
    normalScale: 1.35,
    pomScale: 0.058,
    pomSteps: quality.pomSteps,
    uvScale: [1.0, 1.0],
    csm,
  });
  pomMaterials.push(stoneWallMat);

  const railTopMat = new THREE.MeshStandardMaterial({ color: 0xdce0e5, roughness: 0.42, metalness: 0.65 });
  if (csm) csm.setupMaterial(railTopMat);

  function isNearOtherRoad(pt, stationIdx) {
    const minDistSq = (halfW + 2.2) * (halfW + 2.2);
    const guard = Math.max(12, Math.floor(samples * 0.06));
    for (let j = 0; j < samples; j += 2) {
      let diff = Math.abs(j - stationIdx);
      if (diff > samples * 0.5) diff = samples - diff;
      if (diff < guard) continue;
      const dx = pt.x - stations[j].pos.x;
      const dz = pt.z - stations[j].pos.z;
      if (dx * dx + dz * dz < minDistSq) return true;
    }
    return false;
  }

  function buildBarrierWall(side) {
    const pos = [];
    const uvs = [];
    const idx = [];
    const blocked = [];
    const wallH = 1.25;
    const thick = 0.65;
    let dist = 0;

    for (let i = 0; i <= samples; i++) {
      const sIdx = i % samples;
      const st = stations[sIdx];
      if (i > 0) dist += st.pos.distanceTo(stations[(i - 1) % samples].pos);
      const baseOff = side * barrierHalfW;
      const outOff = side * (barrierHalfW + thick);

      const p0 = st.pos.clone().addScaledVector(st.right, baseOff).add(new THREE.Vector3(0, -0.6, 0));
      const p1 = st.pos.clone().addScaledVector(st.right, baseOff).add(new THREE.Vector3(0, wallH, 0));
      const p2 = st.pos.clone().addScaledVector(st.right, outOff).add(new THREE.Vector3(0, wallH, 0));
      const p3 = st.pos.clone().addScaledVector(st.right, outOff).add(new THREE.Vector3(0, -0.8, 0));

      blocked.push(isNearOtherRoad(p0, sIdx) || isNearOtherRoad(p3, sIdx));
      pos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
      const u = dist * 0.18;
      uvs.push(u, 0, u, 0.55, u, 0.72, u, 1.25);

      if (i < samples && !blocked[i] && (i === 0 || !blocked[i - 1])) {
        const b = i * 4;
        for (let f = 0; f < 3; f++) {
          const a0 = b + f;
          const a1 = b + f + 1;
          const c0 = b + 4 + f;
          const c1 = b + 4 + f + 1;
          if (side > 0) {
            idx.push(a0, a1, c0, a1, c1, c0);
          } else {
            idx.push(a0, c0, a1, a1, c0, c1);
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, stoneWallMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  group.add(buildBarrierWall(-1), buildBarrierWall(1));

  // Sleek steel top rail / catch-fence posts along outer barrier
  const postGeo = new THREE.BoxGeometry(0.14, 2.2, 0.14);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x626b75, roughness: 0.45, metalness: 0.72 });
  if (csm) csm.setupMaterial(postMat);
  const postMatrices = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < samples; i += 4) {
    const st = stations[i];
    for (const side of [-1, 1]) {
      const p = st.pos.clone().addScaledVector(st.right, side * (barrierHalfW + 0.32));
      dummy.position.set(p.x, p.y + 1.15, p.z);
      dummy.rotation.set(0, Math.atan2(st.tangent.x, st.tangent.z), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postMatrices.push(dummy.matrix.clone());
    }
  }
  const postsIM = new THREE.InstancedMesh(postGeo, postMat, postMatrices.length);
  postMatrices.forEach((m, i) => postsIM.setMatrixAt(i, m));
  postsIM.castShadow = true;
  group.add(postsIM);

  // Corner sightline chevron boards — INSTANCED (2 draw calls instead of 50+!)
  const chevronMatR = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.5 });
  const chevronMatW = new THREE.MeshStandardMaterial({ color: 0xf4f0e4, roughness: 0.5 });
  if (csm) {
    csm.setupMaterial(chevronMatR);
    csm.setupMaterial(chevronMatW);
  }
  const chevGeo = new THREE.BoxGeometry(2.4, 0.72, 0.22);
  const chevRedMats = [];
  const chevWhiteMats = [];
  for (let i = 0; i < samples; i += 3) {
    const st = stations[i];
    if (Math.abs(st.curvature) > 0.085) {
      const outside = st.curvature > 0 ? -1 : 1;
      const p = st.pos.clone().addScaledVector(st.right, outside * (barrierHalfW + 0.12));
      dummy.position.set(p.x, p.y + 1.62, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.lookAt(p.x + st.right.x * (-outside * 10), p.y + 1.62, p.z + st.right.z * (-outside * 10));
      dummy.updateMatrix();
      if (i % 6 === 0) chevRedMats.push(dummy.matrix.clone());
      else chevWhiteMats.push(dummy.matrix.clone());
    }
  }
  if (chevRedMats.length) {
    const imR = new THREE.InstancedMesh(chevGeo, chevronMatR, chevRedMats.length);
    chevRedMats.forEach((m, i) => imR.setMatrixAt(i, m));
    imR.frustumCulled = false;
    group.add(imR);
  }
  if (chevWhiteMats.length) {
    const imW = new THREE.InstancedMesh(chevGeo, chevronMatW, chevWhiteMats.length);
    chevWhiteMats.forEach((m, i) => imW.setMatrixAt(i, m));
    imW.frustumCulled = false;
    group.add(imW);
  }

  // --- 5. SCULPTED TERRAIN, LAKE BASIN & DISTANT MOUNTAINS ---
  const grassMat = createPOMMaterial({
    map: textures.grass.map,
    normalMap: textures.grass.normalMap,
    roughnessMap: textures.grass.roughnessMap,
    heightMap: textures.grass.heightMap,
    color: 0x9aa378,
    roughness: 0.94,
    metalness: 0.0,
    normalScale: 0.9,
    pomScale: 0.025,
    pomSteps: Math.min(6, quality.pomSteps),
    uvScale: [24, 24],
    csm,
  });
  pomMaterials.push(grassMat);

  const terrainSize = isStraight ? 1360 : 980;
  const terrainSegs = 128;
  const tGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs);
  tGeo.rotateX(-Math.PI / 2);
  const tPos = tGeo.attributes.position;

  // Build coarse spatial lookup array for fast terrain conformity
  function nearestStationDist(x, z) {
    let bestD2 = Infinity;
    let bestSt = stations[0];
    for (let i = 0; i < samples; i++) {
      const st = stations[i];
      const dx = x - st.pos.x;
      const dz = z - st.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestSt = st;
      }
    }
    return { dist: Math.sqrt(bestD2), st: bestSt };
  }

  function computeTerrainHeight(x, z, dist, st) {
    const hill =
      Math.sin(x * 0.014) * Math.cos(z * 0.016) * 10.5 +
      Math.sin(x * 0.031 + z * 0.022) * 3.8 +
      Math.cos(x * 0.008 - z * 0.012) * 12.0;
    const radFromCenter = Math.hypot(x - 10, z - 5);
    let baseY;
    if (isStraight) {
      // Gentle rolling foothills capped low so they NEVER peek behind the mountain range!
      const outerRise = Math.min(20, Math.pow(Math.max(0, (radFromCenter - 490) / 280), 1.35) * 18);
      baseY = 1.05 + hill * 0.16 + outerRise;
    } else {
      const outerRise = Math.min(22, Math.pow(Math.max(0, (radFromCenter - 210) / 220), 1.35) * 20);
      const lakeFactor = THREE.MathUtils.smoothstep(radFromCenter, 78, 148);
      baseY = THREE.MathUtils.lerp(-5.2, 1.85 + hill * 0.42 + outerRise, lakeFactor);
    }
    if (dist < barrierHalfW + 22) {
      const roadBlend = 1.0 - THREE.MathUtils.smoothstep(dist, barrierHalfW + 7.5, barrierHalfW + 22);
      const targetRoadY = st.pos.y - 1.35;
      baseY = THREE.MathUtils.lerp(baseY, targetRoadY, roadBlend);
    }
    if (dist < barrierHalfW + 7.5) {
      baseY = Math.min(baseY, st.pos.y - 1.15);
    }
    return baseY;
  }

  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const { dist, st } = nearestStationDist(x, z);
    tPos.setY(i, computeTerrainHeight(x, z, dist, st));
  }
  tGeo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(tGeo, grassMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = 'Terrain';
  group.add(terrainMesh);

  // Photoscanned rock/cliff POM boulders & distant mountain ridges
  const rockPomMat = createPOMMaterial({
    map: textures.rock.map,
    normalMap: textures.rock.normalMap,
    roughnessMap: textures.rock.roughnessMap,
    heightMap: textures.rock.heightMap,
    color: 0xb6b0a6,
    roughness: 0.92,
    metalness: 0.04,
    normalScale: 1.4,
    pomScale: 0.048,
    pomSteps: Math.min(8, quality.pomSteps),
    uvScale: [2.0, 2.0],
    csm,
  });
  pomMaterials.push(rockPomMat);

  // Helper: ridged multifractal-style geological noise (sharp eroded crests instead of smooth sine cones!)
  function ridgedNoise(a, freq, phase) {
    const s = Math.sin(a * freq + phase);
    return 1.0 - Math.abs(s);
  }

  function buildMountainRing({
    name, innerRad, depth, segsA, segsR, heightBase, heightAmp, phase,
    baseColorHex, rockColorHex, peakColorHex, snowStart, snowEnd, withNormalMap, roughnessVal,
  }) {
    const pos = [];
    const uv = [];
    const col = [];
    const idx = [];
    const cBase = new THREE.Color(baseColorHex);
    const cRock = new THREE.Color(rockColorHex);
    const cPeak = new THREE.Color(peakColorHex);
    const cTmp = new THREE.Color();

    for (let r = 0; r <= segsR; r++) {
      const rt = r / segsR; // 0 = inner base -> ~0.46 = jagged crest -> 1 = outer base
      const profile = Math.sin(Math.pow(rt, 0.88) * Math.PI);
      const ridgeSharp = Math.pow(profile, 1.08);
      for (let a = 0; a <= segsA; a++) {
        const at = a / segsA;
        const ang = at * Math.PI * 2;
        const n1 = Math.pow(ridgedNoise(ang, 5.0, phase), 1.45);
        const n2 = Math.pow(ridgedNoise(ang, 11.0, phase * 1.7 + 0.9), 1.65);
        const n3 = Math.pow(ridgedNoise(ang, 23.0, phase * 2.3 - 0.6), 1.5);
        const n4 = Math.sin(ang * 39.0 + rt * 11.0 + phase) * 0.5 + 0.5;
        const gully = Math.sin(ang * 29.0 + rt * 6.5 - phase) * 0.5;

        // Asymmetric natural valley + jagged Dolomite/Alpine peak silhouette
        const peakEnv = 0.52 + n1 * 0.42 + n2 * 0.28 + n3 * 0.14;
        const spurPush = (n2 * 0.5 + gully * 0.5) * 32 * Math.sin(rt * Math.PI);
        const rad = innerRad + rt * depth + spurPush;
        const rawH = heightBase + peakEnv * heightAmp;
        const y = -18 + ridgeSharp * rawH + (n4 - 0.5) * 14 * profile + gully * 9 * profile * (1.0 - Math.abs(rt - 0.46) * 2.0);

        pos.push(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
        uv.push(at * 28.0, rt * 4.5);

        // Geological elevation + crevice shading (deep pine base -> weathered granite -> subtle dusted ridges)
        const hNorm = THREE.MathUtils.clamp((y + 4) / (heightBase + heightAmp * 1.12), 0, 1);
        const crevice = THREE.MathUtils.clamp(0.76 + (n4 * 0.24) + (gully * 0.14), 0.66, 1.08);
        if (hNorm < 0.34) {
          cTmp.copy(cBase).lerp(cRock, THREE.MathUtils.smoothstep(hNorm, 0.08, 0.34));
        } else {
          const snowAmt = THREE.MathUtils.smoothstep(hNorm + gully * 0.08, snowStart, snowEnd);
          cTmp.copy(cRock).lerp(cPeak, snowAmt * 0.82);
        }
        // Subtle darker inner shadow on valley floors + cool depth tint
        cTmp.multiplyScalar(crevice);
        col.push(cTmp.r, cTmp.g, cTmp.b);
      }
    }

    const stride = segsA + 1;
    for (let r = 0; r < segsR; r++) {
      for (let a = 0; a < segsA; a++) {
        const i0 = r * stride + a;
        const i1 = i0 + 1;
        const i2 = i0 + stride;
        const i3 = i2 + 1;
        idx.push(i0, i2, i1, i1, i2, i3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    const rockDiff = textures.rock.map.clone();
    rockDiff.wrapS = rockDiff.wrapT = THREE.RepeatWrapping;
    rockDiff.needsUpdate = true;

    const matOpts = {
      map: rockDiff,
      vertexColors: true,
      roughness: roughnessVal,
      metalness: 0.03,
      fog: true,
      side: THREE.DoubleSide,
    };
    if (withNormalMap && textures.rock.normalMap) {
      const rockNor = textures.rock.normalMap.clone();
      rockNor.wrapS = rockNor.wrapT = THREE.RepeatWrapping;
      rockNor.needsUpdate = true;
      matOpts.normalMap = rockNor;
      matOpts.normalScale = new THREE.Vector2(1.45, 1.45);
    }
    if (withNormalMap && textures.rock.roughnessMap) {
      const rockRgh = textures.rock.roughnessMap.clone();
      rockRgh.wrapS = rockRgh.wrapT = THREE.RepeatWrapping;
      rockRgh.needsUpdate = true;
      matOpts.roughnessMap = rockRgh;
    }

    const mat = new THREE.MeshStandardMaterial(matOpts);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    group.add(mesh);
    return { mesh, mat, baseColor: cBase, rockColor: cRock, peakColor: cPeak };
  }

  // Layer 1: Detailed craggy granite & forested foothill range (normal-mapped rock!)
  const midMountains = buildMountainRing({
    name: 'AlpineMidRange',
    innerRad: isStraight ? 500 : 340,
    depth: 225,
    segsA: 192,
    segsR: 12,
    heightBase: 58,
    heightAmp: 78,
    phase: 0.45,
    baseColorHex: 0x3f4e3d,   // Muted alpine pine lower slopes
    rockColorHex: 0x6f747b,   // Natural weathered granite slate
    peakColorHex: 0xc8d2de,   // Subtle dusted stone (NOT stark cartoon snow cones!)
    snowStart: 0.68,
    snowEnd: 0.94,
    withNormalMap: true,
    roughnessVal: 0.93,
  });

  // Layer 2: Distant misty atmospheric peak skyline for genuine aerial perspective parallax!
  const farMountains = buildMountainRing({
    name: 'AlpineFarRange',
    innerRad: isStraight ? 660 : 495,
    depth: 245,
    segsA: 180,
    segsR: 10,
    heightBase: 105,
    heightAmp: 125,
    phase: 2.15,
    baseColorHex: 0x647a90,   // Cool aerial-perspective valley haze
    rockColorHex: 0x8298ae,   // Misty blue-slate distance granite
    peakColorHex: 0xcad8e6,   // Soft sunlit high alpine ridges
    snowStart: 0.62,
    snowEnd: 0.92,
    withNormalMap: false,
    roughnessVal: 0.96,
  });

  // Sculpted photoscanned coastal rock boulders ringing the alpine lake shore & cliffside bends
  const boulderGeo = new THREE.DodecahedronGeometry(2.6, 1);
  const bPos = boulderGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const vx = bPos.getX(i), vy = bPos.getY(i), vz = bPos.getZ(i);
    const n = 0.78 + Math.sin(vx * 1.4 + vy * 1.9) * 0.16 + Math.cos(vz * 1.7) * 0.14;
    bPos.setXYZ(i, vx * n, vy * n * 0.72, vz * n);
  }
  boulderGeo.computeVertexNormals();
  const boulderRand = mulberry32(5193);
  const boulderIM = new THREE.InstancedMesh(boulderGeo, rockPomMat, 48);
  const dummyB = new THREE.Object3D();
  for (let i = 0; i < 48; i++) {
    const ang = (i / 48) * Math.PI * 2 + (boulderRand() - 0.5) * 0.12;
    const rad = 118 + (boulderRand() - 0.5) * 18;
    const bx = 8 + Math.cos(ang) * rad;
    const bz = 4 + Math.sin(ang) * rad;
    const sc = 0.7 + boulderRand() * 1.85;
    dummyB.position.set(bx, RACE_CONFIG.lakeLevel + 0.15 + sc * 0.35, bz);
    dummyB.rotation.set(boulderRand() * 0.5, boulderRand() * Math.PI * 2, boulderRand() * 0.5);
    dummyB.scale.set(sc * (1.0 + boulderRand() * 0.4), sc * 0.75, sc);
    dummyB.updateMatrix();
    boulderIM.setMatrixAt(i, dummyB.matrix);
  }
  boulderIM.castShadow = true;
  boulderIM.receiveShadow = true;
  boulderIM.visible = !isBlackpine;
  group.add(boulderIM);

  // --- 6. START/FINISH LINE, GANTRY ARCH, STARTING LIGHTS & GRANDSTANDS ---
  const st0 = stations[0];
  const stRotY = Math.atan2(st0.tangent.x, st0.tangent.z);

  const startLineMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(RACE_CONFIG.trackWidth - 0.8, 4.6),
    new THREE.MeshStandardMaterial({
      map: textures.startLine,
      transparent: true,
      roughness: 0.72,
      depthWrite: false,
    })
  );
  startLineMesh.position.set(st0.pos.x, st0.pos.y + 0.04, st0.pos.z);
  startLineMesh.rotation.order = 'YXZ';
  startLineMesh.rotation.y = stRotY;
  startLineMesh.rotation.x = -Math.PI / 2;
  startLineMesh.receiveShadow = true;
  group.add(startLineMesh);

  // Painted starting grid U-boxes right beneath P1 & P2 starting positions!
  const gridBoxMat = new THREE.MeshBasicMaterial({
    map: textures.gridBox,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  for (const [sIdx, latOff] of [[samples - 3, -3.1], [samples - 4, 3.1]]) {
    const stG = stations[sIdx];
    const gp = stG.pos.clone().addScaledVector(stG.right, latOff);
    const box = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 6.2), gridBoxMat);
    box.position.set(gp.x, gp.y + 0.035, gp.z);
    box.rotation.order = 'YXZ';
    box.rotation.y = Math.atan2(stG.tangent.x, stG.tangent.z);
    box.rotation.x = -Math.PI / 2;
    group.add(box);
  }

  // Braking distance marker boards (150, 100, 50) approaching Turn 1 & hairpin
  const brakeSpecs = [
    { idx: 20, tex: textures.brake150, side: 1 },
    { idx: 28, tex: textures.brake100, side: 1 },
    { idx: 36, tex: textures.brake50, side: 1 },
    { idx: 185, tex: textures.brake150, side: -1 },
    { idx: 193, tex: textures.brake100, side: -1 },
    { idx: 201, tex: textures.brake50, side: -1 },
  ];
  for (const bs of brakeSpecs) {
    const st = stations[bs.idx % samples];
    const p = st.pos.clone().addScaledVector(st.right, bs.side * (barrierHalfW + 0.7));
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 1.25, 0.14),
      new THREE.MeshStandardMaterial({ map: bs.tex, roughness: 0.45 })
    );
    board.position.set(p.x, p.y + 2.05, p.z);
    board.lookAt(st.pos.x - st.tangent.x * 40, p.y + 2.05, st.pos.z - st.tangent.z * 40);
    board.castShadow = true;
    group.add(board);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 0.14), postMat);
    leg.position.set(p.x, p.y + 0.8, p.z);
    group.add(leg);
  }

  // Trackside motorsport light poles — INSTANCED (3 draw calls instead of 54!)
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff0cc });
  const mastGeo = new THREE.CylinderGeometry(0.11, 0.18, 9.5, 6);
  const armGeo = new THREE.BoxGeometry(2.6, 0.18, 0.22);
  const lampGeo = new THREE.BoxGeometry(1.1, 0.12, 0.42);
  const poleIndices = [];
  for (let i = 0; i < samples; i += 24) poleIndices.push(i);
  const poleMastIM = new THREE.InstancedMesh(mastGeo, postMat, poleIndices.length);
  const poleArmIM = new THREE.InstancedMesh(armGeo, postMat, poleIndices.length);
  const poleLampIM = new THREE.InstancedMesh(lampGeo, lampGlowMat, poleIndices.length);
  poleIndices.forEach((stIdx, k) => {
    const st = stations[stIdx];
    const side = stIdx % 48 === 0 ? 1 : -1;
    const rotY = Math.atan2(st.tangent.x, st.tangent.z);
    const p = st.pos.clone().addScaledVector(st.right, side * (barrierHalfW + 2.0));
    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(1, 1, 1);

    dummy.position.set(p.x, p.y + 4.6, p.z);
    dummy.updateMatrix();
    poleMastIM.setMatrixAt(k, dummy.matrix);

    dummy.position.set(p.x + cosY * (side * -1.2), p.y + 9.2, p.z - sinY * (side * -1.2));
    dummy.updateMatrix();
    poleArmIM.setMatrixAt(k, dummy.matrix);

    dummy.position.set(p.x + cosY * (side * -2.2), p.y + 9.08, p.z - sinY * (side * -2.2));
    dummy.updateMatrix();
    poleLampIM.setMatrixAt(k, dummy.matrix);
  });
  poleMastIM.castShadow = true;
  poleMastIM.frustumCulled = false;
  poleArmIM.frustumCulled = false;
  poleLampIM.frustumCulled = false;
  if (!isBlackpine) group.add(poleMastIM, poleArmIM, poleLampIM);

  // Start/Finish Gantry Arch + 5 glowing start lights
  const gantry = new THREE.Group();
  gantry.position.copy(st0.pos);
  gantry.rotation.y = stRotY;
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x20252d, roughness: 0.4, metalness: 0.78 });
  if (csm) csm.setupMaterial(steelDark);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 10.6, 1.4), steelDark);
    leg.position.set(side * (halfW + 3.2), 5.1, 0);
    leg.castShadow = true;
    leg.receiveShadow = true;
    gantry.add(leg);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry((halfW + 3.8) * 2, 2.55, 1.85), steelDark);
  beam.position.set(0, 9.6, 0);
  beam.castShadow = true;
  gantry.add(beam);

  const mainBannerMat = new THREE.MeshStandardMaterial({
    map: textures.bannerMain,
    color: isBlackpine ? 0x4b4640 : 0xffffff,
    roughness: isBlackpine ? 0.92 : 0.5,
    metalness: 0.1,
  });
  const bannerF = new THREE.Mesh(new THREE.PlaneGeometry(21, 2.25), mainBannerMat);
  bannerF.position.set(0, 9.6, -0.95);
  bannerF.rotation.y = Math.PI;
  const bannerB = new THREE.Mesh(new THREE.PlaneGeometry(21, 2.25), mainBannerMat);
  bannerB.position.set(0, 9.6, 0.95);
  gantry.add(bannerF, bannerB);

  // 5-light F1/GT starting pod hanging below gantry
  const startLightMeshes = [];
  const pod = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.05, 0.55), steelDark);
  pod.position.set(0, 7.65, -0.35);
  gantry.add(pod);
  for (let i = 0; i < 5; i++) {
    const lm = new THREE.Mesh(
      new THREE.CircleGeometry(0.32, 16),
      new THREE.MeshBasicMaterial({ color: 0x220808 })
    );
    lm.position.set(-2.0 + i * 1.0, 7.65, -0.64);
    lm.rotation.y = Math.PI;
    gantry.add(lm);
    startLightMeshes.push(lm);
  }
  group.add(gantry);

  // Sponsor bridges at 3 scenic spots along the circuit (cast awesome CSM shadows & occlude god rays!)
  const bridgeSpecs = [
    { idx: 78, tex: textures.bannerSponsor1 },
    { idx: 205, tex: textures.bannerSponsor2 },
    { idx: 330, tex: textures.bannerSponsor3 },
  ];
  for (const b of bridgeSpecs) {
    const st = stations[b.idx % samples];
    const br = new THREE.Group();
    br.position.copy(st.pos);
    br.rotation.y = Math.atan2(st.tangent.x, st.tangent.z);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.95, 9.4, 1.2), steelDark);
      leg.position.set(side * (halfW + 3.4), 4.6, 0);
      leg.castShadow = true;
      br.add(leg);
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry((halfW + 3.8) * 2, 2.2, 1.45), steelDark);
    cross.position.set(0, 8.6, 0);
    cross.castShadow = true;
    br.add(cross);
    const bm = new THREE.MeshStandardMaterial({ map: b.tex, roughness: 0.48 });
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(20, 1.95), bm);
    p1.position.set(0, 8.6, -0.75);
    p1.rotation.y = Math.PI;
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(20, 1.95), bm);
    p2.position.set(0, 8.6, 0.75);
    br.add(p1, p2);
    if (!isBlackpine) group.add(br);
  }

  // Terraced Grandstands (right/outer side of start straight, facing inward toward the track!)
  const standGroup = new THREE.Group();
  standGroup.position.copy(st0.pos).addScaledVector(st0.right, halfW + 17.5);
  standGroup.rotation.y = stRotY + Math.PI;
  const concretePlain = new THREE.MeshStandardMaterial({ map: textures.concrete.map, color: 0xbcb6ac, roughness: 0.88 });
  const crowdMat = new THREE.MeshStandardMaterial({ map: textures.crowd, roughness: 0.88 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xe6e1d7, roughness: 0.45, metalness: 0.25 });
  const seatRed = new THREE.MeshStandardMaterial({ color: 0xb82c26, roughness: 0.7 });
  const seatBlue = new THREE.MeshStandardMaterial({ color: 0x1d4e89, roughness: 0.7 });
  if (csm) {
    csm.setupMaterial(concretePlain);
    csm.setupMaterial(roofMat);
  }
  for (let s = -1; s <= 1; s++) {
    const zOff = s * 34;
    for (let step = 0; step < 6; step++) {
      const tier = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.0, 29), step % 2 === 0 ? seatRed : seatBlue);
      tier.position.set(step * 2.1, 0.9 + step * 1.15, zOff);
      tier.castShadow = true;
      tier.receiveShadow = true;
      standGroup.add(tier);
      // Lively race-day spectator strip along each tier
      const crowdStrip = new THREE.Mesh(new THREE.PlaneGeometry(28, 1.25), crowdMat);
      crowdStrip.position.set(step * 2.1 - 1.22, 1.48 + step * 1.15, zOff);
      crowdStrip.rotation.y = -Math.PI / 2;
      standGroup.add(crowdStrip);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(16, 0.45, 31), roofMat);
    roof.position.set(5.8, 12.2, zOff);
    roof.rotation.z = 0.08;
    roof.castShadow = true;
    standGroup.add(roof);
    // Steel roof truss support columns
    for (const cz of [-13, 0, 13]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.8, 0.45), steelDark);
      col.position.set(10.8, 9.2, zOff + cz);
      standGroup.add(col);
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.8, 12.6, 30), concretePlain);
    back.position.set(12.2, 6.2, zOff);
    back.castShadow = true;
    standGroup.add(back);
  }
  // Tall race-day flagpoles flying crimson/blue/gold banners above grandstand
  const flagColors = [0xd93829, 0x0082d9, 0xffbe0b, 0xf4f0e4];
  for (let f = 0; f < 4; f++) {
    const fp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6.0, 6), steelDark);
    fp.position.set(4.5, 15.2, -40 + f * 26);
    standGroup.add(fp);
    const fl = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 1.7),
      new THREE.MeshStandardMaterial({ color: flagColors[f], side: THREE.DoubleSide, roughness: 0.7 })
    );
    fl.position.set(4.5, 17.2, -40 + f * 26 + 1.7);
    standGroup.add(fl);
  }
  standGroup.visible = !isBlackpine;
  group.add(standGroup);

  // Pit Building & Glowing Garage Bays (photoscanned POM architectural plaster + reflective glass control tower!)
  const pitWallMat = createPOMMaterial({
    map: textures.plaster.map,
    normalMap: textures.plaster.normalMap,
    roughnessMap: textures.plaster.roughnessMap,
    heightMap: textures.plaster.heightMap,
    color: 0xd0cbc0,
    roughness: 0.86,
    metalness: 0.04,
    normalScale: 1.15,
    pomScale: 0.028,
    pomSteps: Math.min(8, quality.pomSteps),
    uvScale: [4, 2],
    csm,
  });
  pomMaterials.push(pitWallMat);

  const pitGroup = new THREE.Group();
  pitGroup.position.copy(st0.pos).addScaledVector(st0.right, -(halfW + 14.5));
  pitGroup.rotation.y = stRotY + Math.PI;
  const pitBody = new THREE.Mesh(new THREE.BoxGeometry(11.5, 7.8, 76), pitWallMat);
  pitBody.position.set(-2.5, 3.6, 0);
  pitBody.castShadow = true;
  pitBody.receiveShadow = true;
  pitGroup.add(pitBody);
  const pitOverhang = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.65, 79), steelDark);
  pitOverhang.position.set(-1.0, 7.6, 0);
  pitOverhang.castShadow = true;
  pitGroup.add(pitOverhang);
  // Modern motorsport pit garage bay roller-door canvas texture
  const bayCanvas = document.createElement('canvas');
  bayCanvas.width = 256; bayCanvas.height = 128;
  const bCtx = bayCanvas.getContext('2d');
  const bGrad = bCtx.createLinearGradient(0, 0, 0, 128);
  bGrad.addColorStop(0, '#171c24');
  bGrad.addColorStop(0.55, '#252c36');
  bGrad.addColorStop(1, '#141820');
  bCtx.fillStyle = bGrad;
  bCtx.fillRect(0, 0, 256, 128);
  // Subtle recessed ribbed roller shutter slats
  for (let sy = 8; sy < 120; sy += 7) {
    bCtx.fillStyle = sy % 14 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.32)';
    bCtx.fillRect(10, sy, 236, 2);
  }
  // Crisp overhead pit LED header strip + side steel frame posts
  bCtx.fillStyle = '#0e1218';
  bCtx.fillRect(0, 0, 10, 128);
  bCtx.fillRect(246, 0, 10, 128);
  bCtx.fillStyle = '#dce8f5';
  bCtx.fillRect(14, 4, 228, 5);
  const bayTex = new THREE.CanvasTexture(bayCanvas);
  bayTex.colorSpace = THREE.SRGBColorSpace;
  const bayMat = new THREE.MeshStandardMaterial({
    map: bayTex,
    roughness: 0.42,
    metalness: 0.52,
    emissive: 0xffe4be,
    emissiveIntensity: 0.08,
  });
  for (let b = -3; b <= 3; b++) {
    const bay = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 3.6), bayMat);
    bay.position.set(3.29, 1.9, b * 10);
    bay.rotation.y = Math.PI / 2;
    pitGroup.add(bay);
  }
  // Control tower perched above pit building
  const tower = new THREE.Mesh(new THREE.BoxGeometry(8.5, 11.5, 10), pitWallMat);
  tower.position.set(-3.5, 13.0, -16);
  tower.castShadow = true;
  pitGroup.add(tower);
  const towerGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x162433,
    roughness: 0.05,
    metalness: 0.82,
    clearcoat: 1.0,
    envMapIntensity: 1.9,
  });
  const towerGlass = new THREE.Mesh(new THREE.BoxGeometry(9.0, 3.6, 10.5), towerGlassMat);
  towerGlass.position.set(-3.5, 16.0, -16);
  pitGroup.add(towerGlass);
  group.add(pitGroup);

  // Dynamic Reflective Wet Asphalt Puddles on select track straights & lakeside corners
  const wetPuddlesGroup = new THREE.Group();
  const wetMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1118,
    roughness: 0.04,
    metalness: 0.85,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    envMapIntensity: 2.1,
  });
  const puddleSpots = [
    [10, -4.6, 6.2, 10.5],
    [122, 2.2, 5.4, 9.2],
    [252, -1.8, 6.8, 11.0],
    [318, -3.5, 5.8, 9.5],
    [378, 3.8, 5.2, 8.8],
  ];
  for (const [idx, lat, pw, pl] of puddleSpots) {
    const st = stations[idx % samples];
    const pp = st.pos.clone().addScaledVector(st.right, lat);
    const pg = new THREE.CircleGeometry(1, 24);
    pg.scale(pw * 0.5, pl * 0.5, 1);
    const pm = new THREE.Mesh(pg, wetMat);
    pm.position.set(pp.x, pp.y + 0.022, pp.z);
    pm.rotation.order = 'YXZ';
    pm.rotation.y = Math.atan2(st.tangent.x, st.tangent.z);
    pm.rotation.x = -Math.PI / 2;
    wetPuddlesGroup.add(pm);
  }
  group.add(wetPuddlesGroup);

  // Wooden Lakeside Viewing Pier jutting into the alpine lake!
  const pierGroup = new THREE.Group();
  pierGroup.position.set(-88, RACE_CONFIG.lakeLevel + 0.55, -24);
  pierGroup.rotation.y = 0.42;
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f4f37, roughness: 0.9 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(28, 0.35, 5.2), woodMat);
  deck.receiveShadow = true;
  deck.castShadow = true;
  pierGroup.add(deck);
  for (let p = -12; p <= 12; p += 6) {
    for (const z of [-2.2, 2.2]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 3.4, 8), woodMat);
      piling.position.set(p, -1.3, z);
      pierGroup.add(piling);
    }
  }
  pitGroup.visible = !isBlackpine;
  pierGroup.visible = !isBlackpine;
  group.add(pierGroup);

  // --- 7. REALISTIC BOTANICAL MEDITERRANEAN TREES (Sunlit Pine/Cypress, Branching Oaks & Shrubs — zero black triple-multiply!) ---
  const leafMat = createTranslucentFoliageMaterial({
    map: textures.leaf,
    color: 0xffffff,
    translucencyColor: 0x9ab062,
    sunDirection: RACE_CONFIG.sunDirection,
    alphaTest: 0.36,
    csm,
  });
  const cypressMat = createTranslucentFoliageMaterial({
    map: textures.leaf,
    color: 0xffffff,
    translucencyColor: 0x7c9656,
    sunDirection: RACE_CONFIG.sunDirection,
    alphaTest: 0.32,
    csm,
  });
  const bushMat = createTranslucentFoliageMaterial({
    map: textures.leaf,
    color: 0x8ea46e,
    translucencyColor: 0x8da45c,
    sunDirection: RACE_CONFIG.sunDirection,
    alphaTest: 0.34,
    csm,
  });
  foliageMaterials.push(leafMat, cypressMat, bushMat);

  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures.bark.map,
    normalMap: textures.bark.normalMap,
    roughnessMap: textures.bark.roughnessMap,
    roughness: 0.94,
    metalness: 0.0,
  });
  if (csm) csm.setupMaterial(trunkMat);

  const treeRand = mulberry32(2026);
  const cypressData = [];
  const oakData = [];
  const bushData = [];

  for (let i = 0; i < 580; i++) {
    const ang = treeRand() * Math.PI * 2;
    const rad = isStraight ? (140 + treeRand() * 340) : (110 + treeRand() * 220);
    const tx = 10 + Math.cos(ang) * rad;
    const tz = 5 + Math.sin(ang) * rad;
    const { dist, st } = nearestStationDist(tx, tz);
    if (dist < barrierHalfW + 10.5) continue;
    if (Math.hypot(tx - st0.pos.x, tz - st0.pos.z) < 62 && Math.abs(tx - st0.pos.x) < 65) continue;
    const ty = computeTerrainHeight(tx, tz, dist, st) - 0.18;
    if (!isStraight && ty < RACE_CONFIG.lakeLevel + 0.5) continue;

    const scale = 0.85 + treeRand() * 0.72;
    const rChoice = treeRand();
    if (rChoice < 0.38) {
      cypressData.push({ x: tx, y: ty, z: tz, s: scale, r: treeRand() * Math.PI * 2 });
    } else if (rChoice < 0.78) {
      oakData.push({ x: tx, y: ty, z: tz, s: scale, r: treeRand() * Math.PI * 2 });
    } else {
      bushData.push({ x: tx, y: ty, z: tz, s: 0.75 + treeRand() * 0.75, r: treeRand() * Math.PI * 2 });
    }
  }

  // Also tuck lush Mediterranean bushes right behind the outer stone retaining walls!
  for (let i = 0; i < samples; i += 6) {
    const st = stations[i];
    for (const side of [-1, 1]) {
      if (treeRand() < 0.48) continue;
      const bp = st.pos.clone().addScaledVector(st.right, side * (barrierHalfW + 2.6 + treeRand() * 3.0));
      if (Math.hypot(bp.x - st0.pos.x, bp.z - st0.pos.z) < 48) continue;
      bushData.push({ x: bp.x, y: st.pos.y - 0.35, z: bp.z, s: 0.65 + treeRand() * 0.65, r: treeRand() * Math.PI * 2 });
    }
  }

  // Realistic organic layered Tuscan Cypress (tapered bark trunk + stacked alpha-tested vertical foliage sprays — NO plain cone!)
  const cTrunkGeo = new THREE.CylinderGeometry(0.14, 0.28, 3.6, 8);
  const cCardGeo = new THREE.PlaneGeometry(3.2, 4.4);
  const cTrunks = new THREE.InstancedMesh(cTrunkGeo, trunkMat, cypressData.length);
  const cCards = new THREE.InstancedMesh(cCardGeo, cypressMat, cypressData.length * 9);
  const cColor = new THREE.Color();
  const cPalette = [0x6f8b5a, 0x7c9866, 0x617a4d, 0x889c6c];
  cypressData.forEach((d, i) => {
    dummy.position.set(d.x, d.y + 1.5 * d.s, d.z);
    dummy.rotation.set(0, d.r, 0);
    dummy.scale.set(d.s, d.s, d.s);
    dummy.updateMatrix();
    cTrunks.setMatrixAt(i, dummy.matrix);

    const tint = cPalette[i % cPalette.length];
    for (let tier = 0; tier < 3; tier++) {
      const tierY = (2.8 + tier * 2.75) * d.s;
      const tierScale = (1.15 - tier * 0.28) * d.s;
      for (let a = 0; a < 3; a++) {
        const idx = i * 9 + tier * 3 + a;
        dummy.position.set(d.x, d.y + tierY, d.z);
        dummy.rotation.set(0.08 * (a - 1), d.r + a * 1.047 + tier * 0.52, 0.05 * (tier - 1));
        dummy.scale.set(tierScale * 0.92, tierScale * 1.18, tierScale);
        dummy.updateMatrix();
        cCards.setMatrixAt(idx, dummy.matrix);
        cColor.setHex(tint).offsetHSL(0, 0, tier * 0.025);
        cCards.setColorAt(idx, cColor);
      }
    }
  });
  cCards.instanceColor.needsUpdate = true;
  cCards.castShadow = true;
  cCards.receiveShadow = true;
  cTrunks.castShadow = true;
  if (!isBlackpine) group.add(cTrunks, cCards);

  // Realistic branching Broadleaf Olive/Oak trees (trunk + 3 angled limbs + rich 8-card sunlit leaf crown!)
  const oTrunkGeo = new THREE.CylinderGeometry(0.24, 0.44, 4.2, 8);
  const oBranchGeo = new THREE.CylinderGeometry(0.09, 0.18, 3.2, 6);
  const cardGeo = new THREE.PlaneGeometry(4.8, 4.6);
  const oTrunks = new THREE.InstancedMesh(oTrunkGeo, trunkMat, oakData.length);
  const oBranches = new THREE.InstancedMesh(oBranchGeo, trunkMat, oakData.length * 3);
  const oLeaves = new THREE.InstancedMesh(cardGeo, leafMat, oakData.length * 8);
  const oakPalette = [0x829b64, 0x90a870, 0x738c58, 0x99a66c, 0x7a9660];
  const oColor = new THREE.Color();

  oakData.forEach((d, i) => {
    dummy.position.set(d.x, d.y + 1.9 * d.s, d.z);
    dummy.rotation.set(0, d.r, 0);
    dummy.scale.set(d.s, d.s, d.s);
    dummy.updateMatrix();
    oTrunks.setMatrixAt(i, dummy.matrix);

    // 3 spreading organic limbs
    for (let b = 0; b < 3; b++) {
      const ba = d.r + b * 2.094;
      dummy.position.set(
        d.x + Math.cos(ba) * 0.85 * d.s,
        d.y + 3.85 * d.s,
        d.z + Math.sin(ba) * 0.85 * d.s
      );
      dummy.rotation.set(Math.sin(ba) * 0.62, ba, -Math.cos(ba) * 0.62);
      dummy.scale.set(d.s, d.s, d.s);
      dummy.updateMatrix();
      oBranches.setMatrixAt(i * 3 + b, dummy.matrix);
    }

    // Lush 8-cluster multi-angle leaf canopy catching backlit sun translucency
    const tint = oakPalette[i % oakPalette.length];
    for (let c = 0; c < 8; c++) {
      const ca = d.r + c * 0.785;
      const radOut = (c < 2 ? 0.45 : 1.55) * d.s;
      const cy = (c < 2 ? 6.1 : 4.75 + (c % 3) * 0.55) * d.s;
      dummy.position.set(d.x + Math.cos(ca) * radOut, d.y + cy, d.z + Math.sin(ca) * radOut);
      dummy.rotation.set(c < 2 ? -1.15 : 0.25 + (c % 2) * 0.3, ca + 0.4, (c % 2 - 0.5) * 0.3);
      const cs = d.s * (0.78 + (c % 3) * 0.16);
      dummy.scale.set(cs, cs, cs);
      dummy.updateMatrix();
      oLeaves.setMatrixAt(i * 8 + c, dummy.matrix);
      oColor.setHex(tint).offsetHSL(0, 0, c < 2 ? 0.05 : -0.02);
      oLeaves.setColorAt(i * 8 + c, oColor);
    }
  });
  oLeaves.instanceColor.needsUpdate = true;
  oLeaves.castShadow = true;
  oLeaves.receiveShadow = true;
  oTrunks.castShadow = true;
  if (!isBlackpine) group.add(oTrunks, oBranches, oLeaves);

  // Low organic Mediterranean shrubs / bushes
  const bCardGeo = new THREE.PlaneGeometry(2.6, 1.9);
  const bushIM = new THREE.InstancedMesh(bCardGeo, bushMat, bushData.length * 3);
  bushData.forEach((d, i) => {
    for (let k = 0; k < 3; k++) {
      dummy.position.set(d.x, d.y + 0.65 * d.s, d.z);
      dummy.rotation.set(0.22 * (k - 1), d.r + k * 1.047, 0);
      dummy.scale.set(d.s * (0.95 + k * 0.1), d.s, d.s);
      dummy.updateMatrix();
      bushIM.setMatrixAt(i * 3 + k, dummy.matrix);
    }
  });
  bushIM.castShadow = false;
  bushIM.receiveShadow = true;
  if (!isBlackpine) group.add(bushIM);

  const blackpineCtrl = isBlackpine
    ? buildBlackpineForest(group, {
        stations,
        samples,
        halfW,
        barrierHalfW,
        textures,
        nearestStationDist,
        computeTerrainHeight,
        trunkMat,
        foliageMaterials,
        csm,
        quality,
      })
    : null;

  // Subtle tire skid mark decal pool
  const maxSkids = 420;
  const skidGeo = new THREE.PlaneGeometry(0.42, 1.35);
  skidGeo.rotateX(-Math.PI / 2);
  const skidMat = new THREE.MeshBasicMaterial({
    color: 0x0b0c0e,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, maxSkids);
  skidMesh.frustumCulled = false;
  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < maxSkids; i++) skidMesh.setMatrixAt(i, zeroMat);
  skidMesh.instanceMatrix.needsUpdate = true;
  group.add(skidMesh);
  let skidCursor = 0;

  // Glowing 3D Checkpoint Gate Arch (visible during Checkpoint Rush mode)
  const chkGroup = new THREE.Group();
  const chkMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 9.2, 0.65), chkMat);
    pillar.position.set(side * (halfW + 0.6), 4.6, 0);
    chkGroup.add(pillar);
  }
  const chkTop = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 1.8, 0.75, 0.65), chkMat);
  chkTop.position.set(0, 9.1, 0);
  chkGroup.add(chkTop);
  chkGroup.visible = false;
  group.add(chkGroup);

  function setCheckpointStation(idx, visible) {
    chkGroup.visible = !!visible;
    if (!visible) return;
    const st = stations[(idx + samples) % samples];
    chkGroup.position.copy(st.pos);
    chkGroup.rotation.y = Math.atan2(st.tangent.x, st.tangent.z);
  }

  scene.add(group);

  // Fast exact interpolated track lookup (smooth across banked curves & elevation changes!)
  const _tmpV = new THREE.Vector3();
  const _interpPos = new THREE.Vector3();
  const _interpRight = new THREE.Vector3();
  const _interpNormal = new THREE.Vector3();
  const _interpTan = new THREE.Vector3();

  function getTrackSurface(x, z, hintIndex = -1) {
    let bestIdx = 0;
    let bestD2 = Infinity;

    if (hintIndex >= 0) {
      const range = 26;
      for (let k = -range; k <= range; k++) {
        const idx = (hintIndex + k + samples) % samples;
        const st = stations[idx];
        const dx = x - st.pos.x;
        const dz = z - st.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = idx;
        }
      }
      if (bestD2 > 1200) {
        bestD2 = Infinity;
        for (let i = 0; i < samples; i++) {
          const st = stations[i];
          const dx = x - st.pos.x;
          const dz = z - st.pos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = i;
          }
        }
      }
    } else {
      for (let i = 0; i < samples; i++) {
        const st = stations[i];
        const dx = x - st.pos.x;
        const dz = z - st.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
      }
    }

    // Interpolate smoothly between bestIdx and neighbor along spline tangent
    const stA = stations[bestIdx];
    const relX = x - stA.pos.x;
    const relZ = z - stA.pos.z;
    const along = relX * stA.tangent.x + relZ * stA.tangent.z;
    const nbIdx = along >= 0 ? (bestIdx + 1) % samples : (bestIdx - 1 + samples) % samples;
    const stB = stations[nbIdx];
    const segLen = Math.max(0.01, stA.pos.distanceTo(stB.pos));
    const frac = THREE.MathUtils.clamp(Math.abs(along) / segLen, 0, 1);

    _interpPos.lerpVectors(stA.pos, stB.pos, frac);
    _interpRight.lerpVectors(stA.right, stB.right, frac).normalize();
    _interpNormal.lerpVectors(stA.normal, stB.normal, frac).normalize();
    _interpTan.lerpVectors(stA.tangent, stB.tangent, frac).normalize();

    _tmpV.set(x - _interpPos.x, 0, z - _interpPos.z);
    const lat = _tmpV.dot(_interpRight);
    const absLat = Math.abs(lat);

    // Exact height matching the rendered ribbon vertex coordinates!
    const roadY = _interpPos.y + _interpRight.y * lat;

    let surface = 'asphalt';
    if (absLat > halfW + kerbW) surface = 'offroad';
    else if (absLat > halfW - 0.15) surface = 'kerb';

    const tInterp = stA.t;
    return {
      idx: bestIdx,
      t: tInterp,
      y: roadY,
      lat,
      absLat,
      barrierLimit: barrierHalfW - 0.9,
      tangent: _interpTan.clone(),
      right: _interpRight.clone(),
      normal: _interpNormal.clone(),
      surface,
      pos: _interpPos.clone(),
    };
  }

  function addSkidMark(x, y, z, yaw, normal) {
    dummy.position.set(x, y + 0.045, z);
    dummy.rotation.set(0, yaw, 0);
    if (normal) {
      const q = new THREE.Quaternion().setFromUnitVectors(upWorld, normal);
      dummy.quaternion.premultiply(q);
    }
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    skidMesh.setMatrixAt(skidCursor, dummy.matrix);
    skidMesh.instanceMatrix.needsUpdate = true;
    skidCursor = (skidCursor + 1) % maxSkids;
  }

  function clearSkidMarks() {
    for (let i = 0; i < maxSkids; i++) skidMesh.setMatrixAt(i, zeroMat);
    skidMesh.instanceMatrix.needsUpdate = true;
    skidCursor = 0;
  }

  function setStartLights(countRed, isGreen) {
    for (let i = 0; i < startLightMeshes.length; i++) {
      if (isGreen) {
        startLightMeshes[i].material.color.setHex(0x28ff6a);
      } else if (i < countRed) {
        startLightMeshes[i].material.color.setHex(0xff2a20);
      } else {
        startLightMeshes[i].material.color.setHex(0x220808);
      }
    }
  }

  function updateQuality(q) {
    for (const mat of pomMaterials) {
      if (mat.userData.pomUniforms) {
        mat.userData.pomUniforms.uPomSteps.value = q.pomSteps;
      }
    }
    for (const fm of foliageMaterials) {
      if (fm.userData.foliageUniforms) {
        fm.userData.foliageUniforms.uTransStrength.value = q.leafTranslucency ? 1.18 : 0.0;
      }
    }
    // Dynamic foliage density scaling & shadow toggling across all hardware tiers
    const tDens = THREE.MathUtils.clamp(q.treeDensity ?? 1.0, 0.2, 1.0);
    const cCount = Math.max(8, Math.floor(cypressData.length * tDens));
    const oCount = Math.max(8, Math.floor(oakData.length * tDens));
    const bCount = Math.max(12, Math.floor(bushData.length * tDens));
    cTrunks.count = cCount;
    cCards.count = cCount * 9;
    oTrunks.count = oCount;
    oBranches.count = oCount * 3;
    oLeaves.count = oCount * 8;
    bushIM.count = bCount * 3;

    const leafCast = !!(q.shadows && q.leafShadows);
    cCards.castShadow = leafCast;
    oLeaves.castShadow = leafCast;
    cTrunks.castShadow = !!q.shadows;
    oTrunks.castShadow = !!q.shadows;
    boulderIM.castShadow = !!q.shadows;
    postsIM.castShadow = !!q.shadows;
    poleMastIM.castShadow = !!q.shadows;
    roadMesh.receiveShadow = !!q.shadows;
    terrainMesh.receiveShadow = !!q.shadows;
  }

  function setDynamicEnvMap(cubeTex) {
    towerGlassMat.envMap = cubeTex;
    wetMat.envMap = cubeTex;
    asphaltMat.envMap = cubeTex;
    towerGlassMat.needsUpdate = true;
    wetMat.needsUpdate = true;
    asphaltMat.needsUpdate = true;
  }

  function setWetSurfacesVisible(vis) {
    wetPuddlesGroup.visible = vis;
    towerGlass.visible = vis;
  }

  function applyEnvironment(trackPreset, weatherPreset) {
    const snow = weatherPreset.snowTint || 0;
    const wet = (trackPreset.roadWetness || 0.45) * (weatherPreset.wetMult !== undefined ? weatherPreset.wetMult : 0.5);
    // Tint terrain toward crisp track biome or fresh alpine snow!
    const tCol = new THREE.Color(trackPreset.terrainTint || 0x6f7f56);
    if (snow > 0.01) tCol.lerp(new THREE.Color(0xeef4fa), snow);
    grassMat.color.copy(tCol);

    // Biome-adapt the textured mountain ranges for completely authentic regional color palettes
    const tid = trackPreset.id || 'coastal';
    let midTint = 0xffffff;
    let farTint = 0xdce7f2;
    if (tid === 'desert') { midTint = 0xd49d72; farTint = 0xdfb996; }
    else if (tid === 'mountain') { midTint = 0xdbe6f2; farTint = 0xe6eff8; }
    else if (tid === 'forest') { midTint = 0xbfd0bf; farTint = 0xcad8cf; }
    else if (tid === 'blackpine') { midTint = 0x162426; farTint = 0x0e181c; }
    else if (tid === 'nightcity') { midTint = 0x3e4963; farTint = 0x2c3652; }
    else if (tid === 'city') { midTint = 0xcfc7c8; farTint = 0xd8ccd4; }
    midMountains.mat.color.setHex(midTint);
    farMountains.mat.color.setHex(farTint);
    if (snow > 0.01) {
      midMountains.mat.color.lerp(new THREE.Color(0xf0f5fa), snow * 0.65);
      farMountains.mat.color.lerp(new THREE.Color(0xf0f5fa), snow * 0.72);
    }

    const aCol = new THREE.Color(0xc2c8d0);
    if (snow > 0.01) aCol.lerp(new THREE.Color(0xdce6f0), snow * 0.48);
    if (tid === 'blackpine') {
      asphaltMat.color.setHex(0x4a3525);
      asphaltMat.roughness = 0.90;
      asphaltMat.envMapIntensity = 0.14;
    } else {
      asphaltMat.color.copy(aCol);
      asphaltMat.roughness = THREE.MathUtils.clamp(0.72 - wet * 0.46, 0.22, 0.78);
      asphaltMat.envMapIntensity = 0.28 + wet * 0.95;
    }

    wetMat.opacity = THREE.MathUtils.clamp(wet * 0.85, 0.08, 0.78);
    wetPuddlesGroup.visible = wet > 0.14;
  }

  function update(time, cars = [], onLightning = null) {
    for (const fm of foliageMaterials) {
      if (fm.userData.foliageUniforms) {
        fm.userData.foliageUniforms.uTime.value = time;
      }
    }
    if (blackpineCtrl) blackpineCtrl.updateBlackpine(time, cars, onLightning);
  }

  return {
    group,
    layout: isStraight ? 'straight' : 'circuit',
    stations,
    samples,
    totalLength,
    getTrackSurface,
    addSkidMark,
    clearSkidMarks,
    setStartLights,
    setDynamicEnvMap,
    setWetSurfacesVisible,
    setCheckpointStation,
    applyEnvironment,
    updateQuality,
    update,
  };
}
