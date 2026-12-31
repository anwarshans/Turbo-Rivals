import * as THREE from 'three';

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeDryLeafTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);

  // Tapered organic autumn/dry leaf silhouette (pointed tip, curved lobes, tiny stem)
  ctx.beginPath();
  ctx.moveTo(32, 5);
  ctx.bezierCurveTo(49, 14, 56, 30, 44, 46);
  ctx.quadraticCurveTo(36, 54, 32, 54);
  ctx.quadraticCurveTo(28, 54, 20, 46);
  ctx.bezierCurveTo(8, 30, 15, 14, 32, 5);
  ctx.closePath();

  const grad = ctx.createLinearGradient(20, 6, 46, 54);
  grad.addColorStop(0.0, '#c89b5a');
  grad.addColorStop(0.45, '#9d6834');
  grad.addColorStop(0.82, '#694022');
  grad.addColorStop(1.0, '#4a2b18');
  ctx.fillStyle = grad;
  ctx.fill();

  // Subtle center midrib + side veins
  ctx.strokeStyle = 'rgba(42, 22, 10, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(32, 60);
  ctx.lineTo(32, 10);
  ctx.stroke();
  ctx.lineWidth = 1.0;
  for (const [y0, dx, y1] of [[44, 12, 34], [34, 15, 23], [24, 10, 15]]) {
    ctx.beginPath();
    ctx.moveTo(32, y0);
    ctx.lineTo(32 - dx, y1);
    ctx.moveTo(32, y0);
    ctx.lineTo(32 + dx, y1);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFogPatchTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  const g1 = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g1.addColorStop(0.0, 'rgba(150, 178, 186, 0.52)');
  g1.addColorStop(0.42, 'rgba(110, 140, 148, 0.24)');
  g1.addColorStop(0.75, 'rgba(72, 98, 106, 0.08)');
  g1.addColorStop(1.0, 'rgba(50, 72, 80, 0.0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBrokenSignTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#3d3428';
  ctx.fillRect(0, 0, 256, 128);
  // Wood grain streaks & weathering
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(20,14,10,0.28)' : 'rgba(92,76,52,0.18)';
    ctx.fillRect(0, i * 7, 256, 3);
  }
  // Faded hazard border
  ctx.strokeStyle = 'rgba(186, 128, 44, 0.55)';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 112);
  // Eerie worn stencil text
  ctx.fillStyle = 'rgba(222, 204, 168, 0.85)';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('BLACKPINE', 128, 56);
  ctx.fillStyle = 'rgba(196, 86, 48, 0.88)';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('NO TURN BACK', 128, 96);
  // Dirt/moss blotches
  ctx.fillStyle = 'rgba(24, 34, 20, 0.45)';
  ctx.beginPath();
  ctx.arc(38, 108, 28, 0, Math.PI * 2);
  ctx.arc(218, 18, 22, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the dense haunted forest environment, flickering lamps, abandoned cabins,
 * fallen logs, old fences, low ground fog ribbons, and 3D swirling dry leaves
 * exclusively for Blackpine Hollow.
 */
export function buildBlackpineForest(group, {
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
}) {
  const rand = mulberry32(9097);
  const dummy = new THREE.Object3D();
  const st0 = stations[0];

  // Clear-road safety helper so zero forest props ever block or clip the asphalt!
  function isClearOfAllRoads(x, z, minClearance) {
    const minD2 = minClearance * minClearance;
    for (let j = 0; j < samples; j += 2) {
      const sp = stations[j].pos;
      const dx = x - sp.x;
      const dz = z - sp.z;
      if (dx * dx + dz * dz < minD2) return false;
    }
    return true;
  }

  // Materials — readable moonlit forest bark, mossy wood, dark iron, flickering warm amber glass
  const darkBarkMat = trunkMat.clone();
  darkBarkMat.color.setHex(0x7d6856);
  darkBarkMat.roughness = 0.92;
  if (csm) csm.setupMaterial(darkBarkMat);

  const deadWoodMat = new THREE.MeshStandardMaterial({
    map: textures.bark.map,
    normalMap: textures.bark.normalMap,
    color: 0x6b5f52,
    roughness: 0.94,
    metalness: 0.0,
  });
  if (csm) csm.setupMaterial(deadWoodMat);

  function makeLushPineBoughTexture() {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    // Woody central twig
    ctx.strokeStyle = '#3b2d22';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(128, 248);
    ctx.lineTo(128, 18);
    ctx.stroke();
    // Dense layered feathery pine boughs & leaf clusters filling ~65% of the card
    const shades = ['#2c4a32', '#3a6140', '#48754c', '#233d28', '#538252'];
    for (let i = 0; i < 64; i++) {
      const t = i / 64;
      const y = 232 - t * 204;
      const span = (1 - t * 0.72) * 108;
      const side = (i % 2 === 0 ? 1 : -1);
      const x = 128 + side * (10 + Math.random() * span * 0.72);
      const rx = 18 + (1 - t * 0.5) * 28;
      const ry = 10 + Math.random() * 14;
      ctx.fillStyle = shades[i % shades.length];
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, side * (-0.32 + Math.random() * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const lushBoughTex = makeLushPineBoughTexture();
  const pineFoliageMat = new THREE.MeshStandardMaterial({
    map: lushBoughTex,
    color: 0xffffff,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
    emissive: 0x0b1710,
    emissiveIntensity: 0.55,
  });
  if (csm) csm.setupMaterial(pineFoliageMat);

  const undergrowthMat = new THREE.MeshStandardMaterial({
    map: lushBoughTex,
    color: 0x8fb588,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    roughness: 0.88,
    emissive: 0x0a150c,
    emissiveIntensity: 0.45,
  });

  const mossRockMat = new THREE.MeshStandardMaterial({
    map: textures.rock.map,
    normalMap: textures.rock.normalMap,
    color: 0x6a7866,
    roughness: 0.92,
    metalness: 0.02,
  });
  if (csm) csm.setupMaterial(mossRockMat);

  const cabinWoodMat = new THREE.MeshStandardMaterial({
    map: textures.bark.map,
    color: 0x3e2d20,
    roughness: 0.94,
  });
  const cabinRoofMat = new THREE.MeshStandardMaterial({
    color: 0x212426,
    roughness: 0.92,
  });
  const ironDarkMat = new THREE.MeshStandardMaterial({
    color: 0x222628,
    roughness: 0.65,
    metalness: 0.72,
  });

  // --- 1. DENSE CORRIDOR OF TOWERING PINES (flared roots + bare limbs + layered bough cards — NO plain cones!) ---
  const pineList = [];
  const deadTreeList = [];
  const shrubList = [];
  const logList = [];
  const rockList = [];

  // Ring A: Close-in eerie tunnel framing BOTH sides of the winding road!
  for (let i = 0; i < samples; i += 2) {
    const st = stations[i];
    for (const side of [-1, 1]) {
      // Layer 1: very close towering sentinel pines forming a tight narrow horror tunnel!
      if (rand() < 0.68) {
        const off = side * (barrierHalfW + 0.6 + rand() * 2.4);
        const px = st.pos.x + st.right.x * off;
        const pz = st.pos.z + st.right.z * off;
        if (isClearOfAllRoads(px, pz, halfW + 6.2)) {
          const nearStart = Math.hypot(px - st0.pos.x, pz - st0.pos.z) < 26;
          if (!nearStart) {
            const py = st.pos.y - 0.35;
            const s = 0.95 + rand() * 0.95;
            if (rand() < 0.19) {
              deadTreeList.push({ x: px, y: py, z: pz, s: s * 0.92, r: rand() * Math.PI * 2, lean: (rand() - 0.5) * 0.16 });
            } else {
              pineList.push({ x: px, y: py, z: pz, s, r: rand() * Math.PI * 2, lean: (rand() - 0.5) * 0.08 });
            }
          }
        }
      }

      // Layer 2: second deeper row so forest looks impenetrable
      if (rand() < 0.45) {
        const off = side * (barrierHalfW + 10.5 + rand() * 14.0);
        const px = st.pos.x + st.right.x * off;
        const pz = st.pos.z + st.right.z * off;
        if (isClearOfAllRoads(px, pz, halfW + 9.0)) {
          const { dist, st: nst } = nearestStationDist(px, pz);
          const py = computeTerrainHeight(px, pz, dist, nst) - 0.45;
          const s = 1.05 + rand() * 1.15;
          pineList.push({ x: px, y: py, z: pz, s, r: rand() * Math.PI * 2, lean: (rand() - 0.5) * 0.09 });
        }
      }

      // Thick mossy ferns & undergrowth tucked behind the barrier edges
      if (rand() < 0.82) {
        const off = side * (barrierHalfW + 1.5 + rand() * 4.4);
        const px = st.pos.x + st.right.x * off;
        const pz = st.pos.z + st.right.z * off;
        if (isClearOfAllRoads(px, pz, halfW + 4.8)) {
          shrubList.push({ x: px, y: st.pos.y - 0.35, z: pz, s: 0.85 + rand() * 0.9, r: rand() * Math.PI * 2 });
        }
      }

      // Occasional mossy boulder beside the road shoulder
      if (rand() < 0.18) {
        const off = side * (barrierHalfW + 2.4 + rand() * 6.5);
        const px = st.pos.x + st.right.x * off;
        const pz = st.pos.z + st.right.z * off;
        if (isClearOfAllRoads(px, pz, halfW + 6.2)) {
          rockList.push({ x: px, y: st.pos.y - 0.25, z: pz, s: 0.65 + rand() * 1.35, r: rand() * Math.PI * 2 });
        }
      }

      // Occasional fallen mossy log resting beside the forest floor
      if (rand() < 0.09) {
        const off = side * (barrierHalfW + 3.2 + rand() * 6.0);
        const px = st.pos.x + st.right.x * off;
        const pz = st.pos.z + st.right.z * off;
        if (isClearOfAllRoads(px, pz, halfW + 7.2)) {
          logList.push({ x: px, y: st.pos.y + 0.08, z: pz, s: 0.9 + rand() * 0.7, r: rand() * Math.PI });
        }
      }
    }
  }

  // Ring B: Deep background woodland filling the hills & center hollow (optimized for smooth split-screen FPS)
  for (let i = 0; i < 140; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 28 + rand() * 240;
    const px = 8 + Math.cos(ang) * rad;
    const pz = 4 + Math.sin(ang) * rad;
    if (!isClearOfAllRoads(px, pz, barrierHalfW + 6.5)) continue;
    const { dist, st: nst } = nearestStationDist(px, pz);
    const py = computeTerrainHeight(px, pz, dist, nst) - 0.5;
    pineList.push({ x: px, y: py, z: pz, s: 1.0 + rand() * 1.3, r: rand() * Math.PI * 2, lean: (rand() - 0.5) * 0.08 });
  }

  // Build Instanced Towering Pines: tapered bark trunk + flared root buttresses + bare lower limbs + 12 layered alpha bough sprays
  const pTrunkGeo = new THREE.CylinderGeometry(0.16, 0.44, 14.5, 7);
  const pRootGeo = new THREE.BoxGeometry(0.24, 1.35, 1.15);
  const pLimbGeo = new THREE.CylinderGeometry(0.05, 0.14, 6.8, 5);
  const pBoughGeo = new THREE.PlaneGeometry(7.6, 4.9);

  const pTrunks = new THREE.InstancedMesh(pTrunkGeo, darkBarkMat, pineList.length);
  const pRoots = new THREE.InstancedMesh(pRootGeo, darkBarkMat, pineList.length * 3);
  const pLimbs = new THREE.InstancedMesh(pLimbGeo, darkBarkMat, pineList.length * 2);
  const pBoughs = new THREE.InstancedMesh(pBoughGeo, pineFoliageMat, pineList.length * 9);
  const pCol = new THREE.Color();
  const pinePalette = [0x6f9975, 0x7ea882, 0x5c8566, 0x8ab084, 0x678f6d];

  pineList.forEach((d, i) => {
    dummy.position.set(d.x, d.y + 7.1 * d.s, d.z);
    dummy.rotation.set(d.lean, d.r, d.lean * 0.6);
    dummy.scale.set(d.s, d.s, d.s);
    dummy.updateMatrix();
    pTrunks.setMatrixAt(i, dummy.matrix);

    // 3 flared exposed root buttresses gripping the forest soil
    for (let r = 0; r < 3; r++) {
      const ra = d.r + r * 2.094;
      dummy.position.set(d.x + Math.cos(ra) * 0.42 * d.s, d.y + 0.42 * d.s, d.z + Math.sin(ra) * 0.42 * d.s);
      dummy.rotation.set(0.45 * Math.sin(ra), ra, -0.45 * Math.cos(ra));
      dummy.scale.set(d.s, d.s, d.s);
      dummy.updateMatrix();
      pRoots.setMatrixAt(i * 3 + r, dummy.matrix);
    }

    // 2 bare dark lower branches jutting out eerily beneath the canopy
    for (let l = 0; l < 2; l++) {
      const la = d.r + l * Math.PI + 0.65;
      dummy.position.set(d.x + Math.cos(la) * 1.1 * d.s, d.y + (3.6 + l * 1.2) * d.s, d.z + Math.sin(la) * 1.1 * d.s);
      dummy.rotation.set(0.0, la, Math.PI * 0.42);
      dummy.scale.set(d.s, d.s, d.s);
      dummy.updateMatrix();
      pLimbs.setMatrixAt(i * 2 + l, dummy.matrix);
    }

    // 3 full staggered tiers × 3 crossed lush bough sprays starting LOW at eye/headlight level (zero bare sticks!)
    const baseTint = pinePalette[i % pinePalette.length];
    for (let tier = 0; tier < 3; tier++) {
      const ty = (3.4 + tier * 3.1) * d.s;
      const ts = (1.35 - tier * 0.24) * d.s;
      for (let a = 0; a < 3; a++) {
        const idx = i * 9 + tier * 3 + a;
        dummy.position.set(d.x, d.y + ty, d.z);
        dummy.rotation.set(0.22 * (tier % 2 === 0 ? 1 : -1), d.r + a * 1.047 + tier * 0.58, (a - 1) * 0.14);
        dummy.scale.set(ts, ts * 1.15, ts);
        dummy.updateMatrix();
        pBoughs.setMatrixAt(idx, dummy.matrix);
        pCol.setHex(baseTint).offsetHSL(0, 0, tier * 0.025);
        pBoughs.setColorAt(idx, pCol);
      }
    }
  });
  pBoughs.instanceColor.needsUpdate = true;
  pTrunks.castShadow = false;
  pTrunks.receiveShadow = false;
  pBoughs.receiveShadow = false;
  pRoots.receiveShadow = false;
  group.add(pTrunks, pRoots, pLimbs, pBoughs);

  // Build Gnarled Bare Deadwood Trees (crooked dark trunks + skeletal twisted branches!)
  if (deadTreeList.length) {
    const dTrunkGeo = new THREE.CylinderGeometry(0.14, 0.38, 10.2, 6);
    const dArmGeo = new THREE.CylinderGeometry(0.04, 0.13, 4.4, 5);
    const dTrunks = new THREE.InstancedMesh(dTrunkGeo, deadWoodMat, deadTreeList.length);
    const dArms = new THREE.InstancedMesh(dArmGeo, deadWoodMat, deadTreeList.length * 4);
    deadTreeList.forEach((d, i) => {
      dummy.position.set(d.x, d.y + 4.9 * d.s, d.z);
      dummy.rotation.set(d.lean, d.r, d.lean * 1.2);
      dummy.scale.set(d.s, d.s, d.s);
      dummy.updateMatrix();
      dTrunks.setMatrixAt(i, dummy.matrix);
      for (let b = 0; b < 4; b++) {
        const ba = d.r + b * 1.57 + 0.3;
        dummy.position.set(
          d.x + Math.cos(ba) * 1.3 * d.s,
          d.y + (5.2 + b * 1.05) * d.s,
          d.z + Math.sin(ba) * 1.3 * d.s
        );
        dummy.rotation.set(Math.sin(ba) * 0.85, ba, -Math.cos(ba) * 0.85);
        dummy.scale.set(d.s * 0.9, d.s * (0.75 + (b % 2) * 0.32), d.s * 0.9);
        dummy.updateMatrix();
        dArms.setMatrixAt(i * 4 + b, dummy.matrix);
      }
    });
    dTrunks.castShadow = true;
    dArms.castShadow = true;
    group.add(dTrunks, dArms);
  }

  // Thick forest undergrowth ferns & dark brambles
  const sCardGeo = new THREE.PlaneGeometry(3.1, 2.2);
  const shrubIM = new THREE.InstancedMesh(sCardGeo, undergrowthMat, shrubList.length * 3);
  shrubList.forEach((d, i) => {
    for (let k = 0; k < 3; k++) {
      dummy.position.set(d.x, d.y + 0.72 * d.s, d.z);
      dummy.rotation.set(0.24 * (k - 1), d.r + k * 1.047, 0);
      dummy.scale.set(d.s * (0.95 + k * 0.12), d.s, d.s);
      dummy.updateMatrix();
      shrubIM.setMatrixAt(i * 3 + k, dummy.matrix);
    }
  });
  shrubIM.receiveShadow = true;
  group.add(shrubIM);

  // Mossy rocks & fallen logs along the roadside
  if (rockList.length) {
    const rockGeo = new THREE.DodecahedronGeometry(1.15, 1);
    const rp = rockGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const vx = rp.getX(i), vy = rp.getY(i), vz = rp.getZ(i);
      const jitter = 0.82 + 0.28 * Math.sin(vx * 3.1 + vz * 2.4) * Math.cos(vy * 2.7);
      rp.setXYZ(i, vx * jitter, vy * jitter * 0.72, vz * jitter);
    }
    rockGeo.computeVertexNormals();
    const rockIM = new THREE.InstancedMesh(rockGeo, mossRockMat, rockList.length);
    rockList.forEach((d, i) => {
      dummy.position.set(d.x, d.y + d.s * 0.28, d.z);
      dummy.rotation.set(0.2 * Math.sin(i), d.r, 0.2 * Math.cos(i));
      dummy.scale.set(d.s * 1.15, d.s * 0.78, d.s);
      dummy.updateMatrix();
      rockIM.setMatrixAt(i, dummy.matrix);
    });
    rockIM.receiveShadow = true;
    rockIM.castShadow = true;
    group.add(rockIM);
  }
  if (logList.length) {
    const logGeo = new THREE.CylinderGeometry(0.28, 0.36, 4.8, 7);
    logGeo.rotateZ(Math.PI / 2);
    const logIM = new THREE.InstancedMesh(logGeo, deadWoodMat, logList.length);
    logList.forEach((d, i) => {
      dummy.position.set(d.x, d.y + 0.16, d.z);
      dummy.rotation.set(0.05 * Math.sin(i), d.r, 0.04 * Math.cos(i));
      dummy.scale.set(d.s, d.s, d.s);
      dummy.updateMatrix();
      logIM.setMatrixAt(i, dummy.matrix);
    });
    logIM.receiveShadow = true;
    logIM.castShadow = true;
    group.add(logIM);
  }

  // --- 2. OLD SPLIT-RAIL WOODEN FENCES & BROKEN WARNING SIGNS ---
  const fencePosts = [];
  const fenceRails = [];
  for (let i = 10; i < samples; i += 3) {
    // Only on select eerie stretches
    if ((Math.floor(i / 28) % 2) !== 0) continue;
    const st = stations[i];
    const side = (Math.floor(i / 56) % 2 === 0) ? 1 : -1;
    const p = st.pos.clone().addScaledVector(st.right, side * (barrierHalfW + 1.15));
    if (!isClearOfAllRoads(p.x, p.z, halfW + 4.8)) continue;
    const yaw = Math.atan2(st.tangent.x, st.tangent.z);
    const tilt = (rand() - 0.5) * 0.18; // slightly crooked & aged!
    dummy.position.set(p.x, p.y + 0.62, p.z);
    dummy.rotation.set(tilt, yaw, tilt * 0.7);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    fencePosts.push(dummy.matrix.clone());

    if (rand() > 0.15) {
      dummy.position.set(p.x, p.y + 0.96, p.z);
      dummy.rotation.set(0, yaw, (rand() - 0.5) * 0.09);
      dummy.updateMatrix();
      fenceRails.push(dummy.matrix.clone());
    }
  }
  if (fencePosts.length) {
    const fpGeo = new THREE.BoxGeometry(0.16, 1.4, 0.16);
    const fpIM = new THREE.InstancedMesh(fpGeo, deadWoodMat, fencePosts.length);
    fencePosts.forEach((m, i) => fpIM.setMatrixAt(i, m));
    group.add(fpIM);
  }
  if (fenceRails.length) {
    const frGeo = new THREE.BoxGeometry(0.1, 0.12, 5.2);
    const frIM = new THREE.InstancedMesh(frGeo, deadWoodMat, fenceRails.length);
    fenceRails.forEach((m, i) => frIM.setMatrixAt(i, m));
    group.add(frIM);
  }

  // Crooked weathered horrific roadside danger signboards (catches headlights right out of the dark fog!)
  function makeHorrorDangerSign(line1, line2, accent = '#dc2626') {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 128;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#241b16';
    ctx.fillRect(0, 0, 256, 128);
    // Rusted grime streaks
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(12,8,6,0.38)' : 'rgba(84,48,30,0.22)';
      ctx.fillRect(0, i * 8, 256, 3);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    // Top warning header bar
    ctx.fillStyle = accent;
    ctx.fillRect(10, 10, 236, 32);
    ctx.fillStyle = '#140c0a';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(line1, 128, 34);
    ctx.fillStyle = '#f5e6c8';
    ctx.font = 'bold 25px sans-serif';
    ctx.fillText(line2, 128, 86);
    // Subtle dark blood/moss drip splatters
    ctx.fillStyle = 'rgba(130, 18, 18, 0.55)';
    ctx.beginPath();
    ctx.arc(32, 108, 14, 0, Math.PI * 2);
    ctx.arc(224, 100, 18, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const dangerSignSpecs = [
    [28,  '⚠ DANGER',  'DO NOT STOP',      '#dc2626'],
    [94,  '⚠ WARNING', 'DEAD END AHEAD',   '#f59e0b'],
    [148, '⚠ BEWARE',  'HAUNTED WOODS',    '#dc2626'],
    [212, '⚠ KEEP OUT','TURN BACK NOW',    '#b91c1c'],
    [255, 'BLACKPINE',  'NO TURN BACK',    '#d97706'],
    [345, '⚠ DANGER',  'STAY ON THE ROAD', '#dc2626'],
  ];
  for (const [sIdx, l1, l2, acc] of dangerSignSpecs) {
    const st = stations[sIdx % samples];
    const side = sIdx % 2 === 0 ? 1 : -1;
    const p = st.pos.clone().addScaledVector(st.right, side * (barrierHalfW + 1.35));
    if (!isClearOfAllRoads(p.x, p.z, halfW + 5.0)) continue;
    const smat = new THREE.MeshStandardMaterial({
      map: makeHorrorDangerSign(l1, l2, acc),
      roughness: 0.72,
      emissive: new THREE.Color(acc),
      emissiveIntensity: 0.14, // faint eerie visibility in night fog
    });
    const sg = new THREE.Group();
    sg.position.set(p.x, p.y, p.z);
    sg.lookAt(st.pos.x - st.tangent.x * 30, p.y, st.pos.z - st.tangent.z * 30);
    sg.rotation.z += (side * 0.12); // eerily tilted!
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.6, 0.14), deadWoodMat);
    post.position.y = 1.3;
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.18, 0.09), smat);
    board.position.y = 2.25;
    sg.add(post, board);
    group.add(sg);
  }

  // Authentic Reference Road Signs (Chevron Curve Arrows, Skull DANGER, No U-Turn, Yellow Turn Diamonds, Red STOP)
  function makeChevronTex(dir = 1) {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 192;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#facc15'; ctx.fillRect(0, 0, 128, 192);
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    if (dir > 0) {
      ctx.moveTo(22, 16); ctx.lineTo(66, 16); ctx.lineTo(108, 96);
      ctx.lineTo(66, 176); ctx.lineTo(22, 176); ctx.lineTo(64, 96);
    } else {
      ctx.moveTo(106, 16); ctx.lineTo(62, 16); ctx.lineTo(20, 96);
      ctx.lineTo(62, 176); ctx.lineTo(106, 176); ctx.lineTo(64, 96);
    }
    ctx.closePath(); ctx.fill();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  function makeSkullDangerTex() {
    const cv = document.createElement('canvas'); cv.width = 160; cv.height = 200;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#dc2626'; ctx.fillRect(0, 0, 160, 200);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 152, 192);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('DANGER', 80, 42);
    // Skull circle & jaw
    ctx.beginPath(); ctx.arc(80, 96, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(62, 114, 36, 22);
    // Crossbones
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(36, 146); ctx.lineTo(124, 180); ctx.moveTo(124, 146); ctx.lineTo(36, 180); ctx.stroke();
    // Dark eye sockets & nose
    ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.arc(68, 94, 8, 0, Math.PI * 2); ctx.arc(92, 94, 8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(80, 102); ctx.lineTo(74, 114); ctx.lineTo(86, 114); ctx.closePath(); ctx.fill();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  function makeNoUTurnTex() {
    const cv = document.createElement('canvas'); cv.width = 160; cv.height = 160;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, 160, 160);
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 14; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(106, 118); ctx.lineTo(106, 62); ctx.arc(80, 62, 26, 0, Math.PI, true); ctx.lineTo(54, 104); ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath(); ctx.moveTo(54, 122); ctx.lineTo(34, 94); ctx.lineTo(74, 94); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 15;
    ctx.beginPath(); ctx.arc(80, 80, 64, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(35, 35); ctx.lineTo(125, 125); ctx.stroke();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  const chevMatR = new THREE.MeshStandardMaterial({ map: makeChevronTex(1), roughness: 0.4, emissive: 0xfacc15, emissiveIntensity: 0.42 });
  const chevMatL = new THREE.MeshStandardMaterial({ map: makeChevronTex(-1), roughness: 0.4, emissive: 0xfacc15, emissiveIntensity: 0.42 });
  const skullMat = new THREE.MeshStandardMaterial({ map: makeSkullDangerTex(), roughness: 0.45, emissive: 0xef4444, emissiveIntensity: 0.35 });
  const noUTurnMat = new THREE.MeshStandardMaterial({ map: makeNoUTurnTex(), roughness: 0.45, emissive: 0xffffff, emissiveIntensity: 0.25 });

  // Place iconic yellow/black chevron plates hugging the outside of curves
  for (let i = 4; i < samples; i += 6) {
    const st = stations[i];
    if (Math.abs(st.curvature || 0) < 0.032) continue;
    const outside = st.curvature > 0 ? -1 : 1;
    const p = st.pos.clone().addScaledVector(st.right, outside * (halfW + 1.8));
    const sg = new THREE.Group();
    sg.position.set(p.x, p.y, p.z);
    sg.lookAt(st.pos.x - st.tangent.x * 20, p.y, st.pos.z - st.tangent.z * 20);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.0, 0.1), ironDarkMat); post.position.y = 1.0;
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.4, 0.06), st.curvature > 0 ? chevMatL : chevMatR);
    board.position.y = 1.85;
    sg.add(post, board);
    group.add(sg);
  }

  // Place iconic Skull & Crossbones DANGER and NO U-TURN signs along key straight/curve approaches
  for (const [sIdx, side, mat, bw, bh] of [
    [18, 1, skullMat, 1.45, 1.85],
    [82, -1, noUTurnMat, 1.45, 1.45],
    [136, 1, skullMat, 1.45, 1.85],
    [206, -1, noUTurnMat, 1.45, 1.45],
    [272, 1, skullMat, 1.45, 1.85],
    [358, -1, noUTurnMat, 1.45, 1.45],
  ]) {
    const st = stations[sIdx % samples];
    const p = st.pos.clone().addScaledVector(st.right, side * (halfW + 2.3));
    const sg = new THREE.Group();
    sg.position.set(p.x, p.y, p.z);
    sg.lookAt(st.pos.x - st.tangent.x * 26, p.y, st.pos.z - st.tangent.z * 26);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.5, 0.12), ironDarkMat); post.position.y = 1.25;
    const board = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.08), mat); board.position.y = 2.4;
    sg.add(post, board);
    group.add(sg);
  }

  // Auto-placed Bright Reflective Turning Signs ("↰ TURN LEFT" / "↱ TURN RIGHT") & "⚠ DANGEROUS CURVE" so road stays readable in dark fog!
  const turnSignLeftMat = new THREE.MeshBasicMaterial({
    map: makeHorrorDangerSign('↰ TURN LEFT', 'SLOW DOWN', '#facc15'),
  });
  const turnSignRightMat = new THREE.MeshBasicMaterial({
    map: makeHorrorDangerSign('↱ TURN RIGHT', 'SLOW DOWN', '#facc15'),
  });
  const dangerAheadMat = new THREE.MeshBasicMaterial({
    map: makeHorrorDangerSign('⚠ DANGER', 'DANGEROUS CURVE', '#ef4444'),
  });
  for (let i = 6; i < samples; i += 10) {
    const stAhead = stations[(i + 10) % samples];
    const curv = stAhead.curvature || 0;
    if (Math.abs(curv) < 0.028) continue;
    const st = stations[i % samples];
    // Place LEFT turn sign on LEFT side (-1), RIGHT turn sign on RIGHT side (+1)!
    const isLeftTurn = curv > 0;
    const side = isLeftTurn ? -1 : 1;
    const p = st.pos.clone().addScaledVector(st.right, side * (halfW + 2.2));
    if (!isClearOfAllRoads(p.x, p.z, halfW + 1.5)) continue;
    const sg = new THREE.Group();
    sg.position.set(p.x, p.y, p.z);
    sg.lookAt(st.pos.x - st.tangent.x * 26, p.y, st.pos.z - st.tangent.z * 26);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.5, 0.14), ironDarkMat);
    post.position.set(0, 1.25, -0.09);
    const matPick = (i % 44 === 8) ? dangerAheadMat : (isLeftTurn ? turnSignLeftMat : turnSignRightMat);
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.15, 0.08), matPick);
    board.position.set(0, 2.25, 0.02);
    sg.add(post, board);
    group.add(sg);
  }

  // --- 3. DESERTED ABANDONED FOREST CABINS (dark timber, porch, dim flickering amber window!) ---
  const cabinWindowMats = [];
  function buildAbandonedCabin(stIdx, side) {
    const st = stations[stIdx % samples];
    const off = side * (barrierHalfW + 11.5);
    const p = st.pos.clone().addScaledVector(st.right, off);
    if (!isClearOfAllRoads(p.x, p.z, barrierHalfW + 6.0)) return;
    const cg = new THREE.Group();
    cg.position.set(p.x, p.y - 0.15, p.z);
    cg.lookAt(st.pos.x, p.y - 0.15, st.pos.z);

    const walls = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 5.4), cabinWoodMat);
    walls.position.y = 1.8;
    walls.castShadow = true;
    walls.receiveShadow = true;
    cg.add(walls);

    // Pitched roof slopes
    for (const rs of [-1, 1]) {
      const slope = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.24, 3.75), cabinRoofMat);
      slope.position.set(0, 4.35, rs * 1.48);
      slope.rotation.x = rs * 0.56;
      slope.castShadow = true;
      cg.add(slope);
    }

    // Porch awning & tilted posts
    const porchDeck = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.28, 2.1), deadWoodMat);
    porchDeck.position.set(0, 0.14, 3.55);
    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.16, 2.2), cabinRoofMat);
    porchRoof.position.set(0, 2.7, 3.65);
    porchRoof.rotation.x = 0.16;
    cg.add(porchDeck, porchRoof);
    for (const px of [-2.8, 2.8]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.6, 0.22), deadWoodMat);
      col.position.set(px, 1.35, 4.45);
      col.rotation.z = px > 0 ? 0.05 : -0.04;
      cg.add(col);
    }

    // Dark doorway & faintly flickering warm candle/lantern window
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.25, 0.12), new THREE.MeshStandardMaterial({ color: 0x120d09, roughness: 0.95 }));
    door.position.set(0, 1.25, 2.72);
    cg.add(door);

    const winMat = new THREE.MeshBasicMaterial({ color: 0xff9b38 });
    winMat.userData.phase = rand() * Math.PI * 2;
    cabinWindowMats.push(winMat);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.95), winMat);
    win.position.set(2.0, 2.05, 2.74);
    cg.add(win);

    // Subtle wooden chimney
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.2, 0.95), mossRockMat);
    chimney.position.set(-2.5, 4.9, -1.0);
    cg.add(chimney);

    group.add(cg);
  }
  buildAbandonedCabin(72, 1);
  buildAbandonedCabin(235, -1);

  // --- 4. FLICKERING AMBER ROADSIDE LANTERNS + POOLED REAL POINT LIGHTS ---
  const lanternPosts = [];
  const lanternBulbMats = [];
  for (let i = 16; i < samples; i += 28) {
    const st = stations[i];
    const side = (Math.floor(i / 28) % 2 === 0) ? 1 : -1;
    const p = st.pos.clone().addScaledVector(st.right, side * (barrierHalfW + 1.05));
    const lg = new THREE.Group();
    lg.position.set(p.x, p.y, p.z);
    const yaw = Math.atan2(st.tangent.x, st.tangent.z);
    lg.rotation.y = yaw;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.8, 6), ironDarkMat);
    pole.position.y = 2.4;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.09, 0.11), ironDarkMat);
    arm.position.set(-side * 0.62, 4.65, 0);
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.2, 6), ironDarkMat);
    hood.position.set(-side * 1.2, 4.5, 0);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffb35a });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), bulbMat);
    bulb.position.set(-side * 1.2, 4.35, 0);
    lg.add(pole, arm, hood, bulb);
    group.add(lg);

    const wp = new THREE.Vector3(p.x, p.y + 4.2, p.z);
    lanternPosts.push({ pos: wp, phase: rand() * Math.PI * 2, flickerRate: 5.5 + rand() * 8.0, mat: bulbMat });
    lanternBulbMats.push(bulbMat);
  }

  // Only 2 real dynamic PointLights (one closest to P1, one closest to P2) for blazing fast split-screen FPS!
  const pooledLanternLights = [];
  for (let i = 0; i < 2; i++) {
    const pl = new THREE.PointLight(0xff9e44, 0.0, 32, 1.6);
    pl.visible = false;
    group.add(pl);
    pooledLanternLights.push(pl);
  }

  // Soft volumetric radial glow sprites on every roadside lantern so they slice through the night fog!
  const haloCv = document.createElement('canvas');
  haloCv.width = 64; haloCv.height = 64;
  const hCtx = haloCv.getContext('2d');
  const hGrad = hCtx.createRadialGradient(32, 32, 2, 32, 32, 31);
  hGrad.addColorStop(0.0, 'rgba(255, 224, 160, 0.92)');
  hGrad.addColorStop(0.28, 'rgba(255, 162, 68, 0.42)');
  hGrad.addColorStop(0.68, 'rgba(255, 118, 28, 0.12)');
  hGrad.addColorStop(1.0, 'rgba(255, 100, 20, 0.0)');
  hCtx.fillStyle = hGrad;
  hCtx.fillRect(0, 0, 64, 64);
  const lanternHaloTex = new THREE.CanvasTexture(haloCv);
  lanternHaloTex.colorSpace = THREE.SRGBColorSpace;
  lanternPosts.forEach((lp) => {
    const sm = new THREE.SpriteMaterial({
      map: lanternHaloTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(sm);
    sp.position.copy(lp.pos);
    sp.scale.set(4.8, 4.8, 1);
    group.add(sp);
    lp.haloMat = sm;
  });

  // --- 4B. EERIE FULL HARVEST MOON & DISTANT LIGHTNING FLASH ---
  const moonGroup = new THREE.Group();
  const moonDisk = new THREE.Mesh(
    new THREE.CircleGeometry(34, 32),
    new THREE.MeshBasicMaterial({ color: 0xe8f0ff, fog: false })
  );
  moonGroup.add(moonDisk);
  const moonHaloCv = document.createElement('canvas');
  moonHaloCv.width = 128; moonHaloCv.height = 128;
  const mhCtx = moonHaloCv.getContext('2d');
  const mhGrad = mhCtx.createRadialGradient(64, 64, 14, 64, 64, 62);
  mhGrad.addColorStop(0.0, 'rgba(210, 232, 255, 0.65)');
  mhGrad.addColorStop(0.45, 'rgba(130, 175, 215, 0.20)');
  mhGrad.addColorStop(1.0, 'rgba(60, 95, 130, 0.0)');
  mhCtx.fillStyle = mhGrad;
  mhCtx.fillRect(0, 0, 128, 128);
  const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(moonHaloCv),
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  }));
  moonHalo.scale.set(170, 170, 1);
  moonGroup.add(moonHalo);
  moonGroup.position.set(-140, 158, -420);
  moonGroup.lookAt(0, 10, 0);
  moonGroup.visible = false; // Hide bright moon flare so screen stays pure dark horror!
  group.add(moonGroup);

  // Sheet lightning flash light (dramatic triple-pulse flash silhouettes all pine branches!)
  const lightningLight = new THREE.DirectionalLight(0xd8ecff, 0.0);
  lightningLight.position.set(-160, 180, -240);
  group.add(lightningLight);

  // Visible jagged 3D lightning bolt tearing down behind the dark forest ridges!
  const boltMat = new THREE.LineBasicMaterial({ color: 0xeef6ff, transparent: true, opacity: 0.0, fog: false });
  const boltGeo = new THREE.BufferGeometry();
  const boltPts = new Float32Array(12 * 3);
  boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPts, 3));
  const lightningBolt = new THREE.Line(boltGeo, boltMat);
  lightningBolt.frustumCulled = false;
  group.add(lightningBolt);

  function randomizeLightningBolt() {
    const baseX = (Math.random() - 0.5) * 320;
    const baseZ = -260 - Math.random() * 140;
    let cx = baseX;
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      boltPts[i * 3] = cx;
      boltPts[i * 3 + 1] = 240 - t * 225;
      boltPts[i * 3 + 2] = baseZ + (Math.random() - 0.5) * 18;
      cx += (Math.random() - 0.5) * 38;
    }
    boltGeo.attributes.position.needsUpdate = true;
  }

  let nextLightningTime = 4.0 + rand() * 4.5;
  let lightningTimer = 0.0;

  // --- 4C. HAUNTED ROADSIDE GRAVEYARDS (tilted stone headstones + wooden crosses + flickering vigil candles!) ---
  const stoneGravMat = new THREE.MeshStandardMaterial({ color: 0x3f4745, roughness: 0.96, metalness: 0.02 });
  const candleMats = [];
  for (const [gIdx, gSide] of [[66, 1], [229, -1]]) {
    const st = stations[gIdx % samples];
    const center = st.pos.clone().addScaledVector(st.right, gSide * (barrierHalfW + 8.5));
    if (!isClearOfAllRoads(center.x, center.z, halfW + 7.5)) continue;
    const gg = new THREE.Group();
    gg.position.set(center.x, st.pos.y - 0.1, center.z);
    for (let k = 0; k < 8; k++) {
      const gx = (rand() - 0.5) * 11.0;
      const gz = (rand() - 0.5) * 13.0;
      if (k % 3 === 0) {
        // Crooked wooden cross
        const cross = new THREE.Group();
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.9, 0.12), deadWoodMat);
        post.position.y = 0.9;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.15, 0.12), deadWoodMat);
        bar.position.y = 1.38;
        cross.add(post, bar);
        cross.position.set(gx, 0, gz);
        cross.rotation.set((rand() - 0.5) * 0.22, rand() * Math.PI, (rand() - 0.5) * 0.24);
        gg.add(cross);
      } else {
        // Weathered tombstone slab
        const slab = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.05 + rand() * 0.45, 0.18), stoneGravMat);
        slab.position.set(gx, 0.52, gz);
        slab.rotation.set((rand() - 0.5) * 0.2, rand() * 0.8, (rand() - 0.5) * 0.2);
        slab.castShadow = true;
        gg.add(slab);
      }
      if (k < 2) {
        const cm = new THREE.MeshBasicMaterial({ color: 0xffa638 });
        cm.userData.phase = rand() * Math.PI * 2;
        const candle = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), cm);
        candle.position.set(gx, 0.22, gz + 0.35);
        gg.add(candle);
        candleMats.push(cm);
      }
    }
    group.add(gg);
  }

  // --- 4D. GLOWING PEERING FOREST EYES (blink organically & hide when headlights sweep close!) ---
  const eyePairs = [];
  const eyeGeo = new THREE.SphereGeometry(0.075, 6, 6);
  const eyeColors = [0xffae2b, 0x7cff7c, 0xff3b30];
  for (let i = 14; i < samples; i += 13) {
    const st = stations[i];
    const side = (i % 2 === 0) ? 1 : -1;
    const p = st.pos.clone().addScaledVector(st.right, side * (barrierHalfW + 3.6 + rand() * 4.5));
    if (!isClearOfAllRoads(p.x, p.z, halfW + 5.6)) continue;
    const eMat = new THREE.MeshBasicMaterial({
      color: eyeColors[i % eyeColors.length],
      transparent: true,
      opacity: 0.92,
    });
    const eg = new THREE.Group();
    const ey = st.pos.y + 0.95 + rand() * 1.45;
    eg.position.set(p.x, ey, p.z);
    eg.lookAt(st.pos.x, ey, st.pos.z);
    const eL = new THREE.Mesh(eyeGeo, eMat); eL.position.x = -0.14;
    const eR = new THREE.Mesh(eyeGeo, eMat); eR.position.x = 0.14;
    eg.add(eL, eR);
    group.add(eg);
    eyePairs.push({ group: eg, mat: eMat, x: p.x, z: p.z, phase: rand() * Math.PI * 2, blinkRate: 0.42 + rand() * 0.55 });
  }

  // --- 4E. TALL DARK SHADOW FIGURES (peripheral scare! vanish into mist as you get close!) ---
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x050809, transparent: true, opacity: 0.88 });
  const shadowFigures = [];
  for (const [fIdx, fSide] of [[86, -1], [192, 1], [312, -1]]) {
    const st = stations[fIdx % samples];
    const p = st.pos.clone().addScaledVector(st.right, fSide * (barrierHalfW + 4.8));
    if (!isClearOfAllRoads(p.x, p.z, halfW + 6.2)) continue;
    const fg = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 2.25, 7), shadowMat.clone());
    body.position.y = 1.15;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), body.material);
    head.position.y = 2.45;
    // Faint glowing pale eye dots
    const seMat = new THREE.MeshBasicMaterial({ color: 0xd9f5ff, transparent: true, opacity: 0.75 });
    const se1 = new THREE.Mesh(new THREE.SphereGeometry(0.03, 5, 5), seMat); se1.position.set(-0.07, 2.48, 0.19);
    const se2 = new THREE.Mesh(new THREE.SphereGeometry(0.03, 5, 5), seMat); se2.position.set(0.07, 2.48, 0.19);
    fg.add(body, head, se1, se2);
    fg.position.set(p.x, st.pos.y - 0.1, p.z);
    fg.lookAt(st.pos.x, st.pos.y - 0.1, st.pos.z);
    group.add(fg);
    shadowFigures.push({ group: fg, mat: body.material, eyeMat: seMat, x: p.x, baseY: st.pos.y - 0.1, z: p.z, fade: 1.0 });
  }

  // --- 4F. CIRCLING MURDER OF CROWS / BATS SILHOUETTES ---
  const crowGeo = new THREE.PlaneGeometry(0.9, 0.32);
  const crowMat = new THREE.MeshBasicMaterial({ color: 0x070a0d, side: THREE.DoubleSide });
  const crows = [];
  for (let i = 0; i < 24; i++) {
    const wingL = new THREE.Mesh(crowGeo, crowMat); wingL.position.x = -0.38;
    const wingR = new THREE.Mesh(crowGeo, crowMat); wingR.position.x = 0.38;
    const cg = new THREE.Group();
    cg.add(wingL, wingR);
    group.add(cg);
    crows.push({
      group: cg, wingL, wingR,
      angle: rand() * Math.PI * 2,
      rad: 26 + rand() * 145,
      h: 22 + rand() * 34,
      speed: (0.14 + rand() * 0.16) * (rand() > 0.5 ? 1 : -1),
      flapSpeed: 6.5 + rand() * 4.5,
      phase: rand() * Math.PI * 2,
    });
  }

  // --- 4G. GHOSTLY WILL-O'-THE-WISPS & DRIFTING FOREST FIREFLIES ---
  const wispCv = document.createElement('canvas');
  wispCv.width = 48; wispCv.height = 48;
  const wCtx = wispCv.getContext('2d');
  const wGrad = wCtx.createRadialGradient(24, 24, 1, 24, 24, 23);
  wGrad.addColorStop(0.0, 'rgba(220, 255, 245, 0.95)');
  wGrad.addColorStop(0.35, 'rgba(94, 234, 212, 0.45)');
  wGrad.addColorStop(1.0, 'rgba(20, 184, 166, 0.0)');
  wCtx.fillStyle = wGrad;
  wCtx.fillRect(0, 0, 48, 48);
  const wispTex = new THREE.CanvasTexture(wispCv);
  const wisps = [];
  for (let i = 6; i < samples; i += 22) {
    const st = stations[i];
    const side = (i % 44 === 6) ? -1 : 1;
    const bx = st.pos.x + st.right.x * side * (barrierHalfW + 5.2 + rand() * 8.0);
    const bz = st.pos.z + st.right.z * side * (barrierHalfW + 5.2 + rand() * 8.0);
    const mat = new THREE.SpriteMaterial({ map: wispTex, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    const by = st.pos.y + 1.8 + rand() * 2.2;
    sp.position.set(bx, by, bz);
    sp.scale.set(1.6, 1.6, 1);
    group.add(sp);
    wisps.push({ sp, mat, bx, by, bz, phase: rand() * Math.PI * 2 });
  }

  // Soft pulsing firefly / ember cloud across the dark forest road shoulders
  const ffCount = 120;
  const ffPos = new Float32Array(ffCount * 3);
  const ffSeeds = [];
  for (let i = 0; i < ffCount; i++) {
    const st = stations[Math.floor(rand() * samples)];
    const side = (rand() > 0.5 ? 1 : -1) * (halfW + 1.5 + rand() * 14);
    ffPos[i * 3] = st.pos.x + st.right.x * side;
    ffPos[i * 3 + 1] = st.pos.y + 0.8 + rand() * 3.8;
    ffPos[i * 3 + 2] = st.pos.z + st.right.z * side;
    ffSeeds.push({ baseY: ffPos[i * 3 + 1], phase: rand() * Math.PI * 2 });
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const ffMat = new THREE.PointsMaterial({
    color: 0xffd275,
    size: 0.38,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  group.add(fireflies);

  // --- 4H. SWAYING TORN CAUTION CLOTH STRIPS ON OLD FENCES ---
  const clothMat = new THREE.MeshStandardMaterial({ color: 0x8f7e62, roughness: 0.95, side: THREE.DoubleSide });
  const clothStrips = [];
  for (let i = 20; i < samples; i += 24) {
    const st = stations[i];
    const side = (i % 48 === 20) ? 1 : -1;
    const p = st.pos.clone().addScaledVector(st.right, side * (barrierHalfW + 1.2));
    if (!isClearOfAllRoads(p.x, p.z, halfW + 4.8)) continue;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.95), clothMat);
    strip.position.set(p.x, p.y + 1.1, p.z);
    strip.rotation.y = Math.atan2(st.tangent.x, st.tangent.z);
    group.add(strip);
    clothStrips.push({ mesh: strip, phase: rand() * Math.PI * 2 });
  }

  // --- 5. SUBTLE REFLECTIVE CAT'S-EYE CURVE MARKERS (keeps narrow dark turns readable!) ---
  const refGeo = new THREE.BoxGeometry(0.14, 0.32, 0.06);
  const refAmberMat = new THREE.MeshBasicMaterial({ color: 0xffaa33 });
  const refRedMat = new THREE.MeshBasicMaterial({ color: 0xe6392e });
  const refAmberMats = [];
  const refRedMats = [];
  for (let i = 0; i < samples; i += 4) {
    const st = stations[i];
    const sharp = Math.abs(st.curvature) > 0.06;
    for (const side of [-1, 1]) {
      const p = st.pos.clone().addScaledVector(st.right, side * (halfW + 0.85));
      dummy.position.set(p.x, p.y + 0.62, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.lookAt(st.pos.x - st.tangent.x * 16, p.y + 0.62, st.pos.z - st.tangent.z * 16);
      dummy.updateMatrix();
      if (sharp && ((side > 0) === (st.curvature < 0))) {
        refRedMats.push(dummy.matrix.clone());
      } else if (i % 8 === 0) {
        refAmberMats.push(dummy.matrix.clone());
      }
    }
  }
  if (refAmberMats.length) {
    const im = new THREE.InstancedMesh(refGeo, refAmberMat, refAmberMats.length);
    refAmberMats.forEach((m, i) => im.setMatrixAt(i, m));
    group.add(im);
  }
  if (refRedMats.length) {
    const im = new THREE.InstancedMesh(refGeo, refRedMat, refRedMats.length);
    refRedMats.forEach((m, i) => im.setMatrixAt(i, m));
    group.add(im);
  }

  // --- 6. LOW PATCHES OF DRIFTING FOREST GROUND FOG ---
  const fogTex = makeFogPatchTexture();
  const fogPatchMat = new THREE.MeshBasicMaterial({
    map: fogTex,
    transparent: true,
    opacity: 0.20,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const fogGeo = new THREE.PlaneGeometry(24, 24);
  fogGeo.rotateX(-Math.PI / 2);
  const fogPatches = [];
  for (let i = 0; i < samples; i += 9) {
    const st = stations[i];
    const side = (rand() > 0.5 ? 1 : -1) * (halfW * 0.55 + rand() * 8.5);
    const mesh = new THREE.Mesh(fogGeo, fogPatchMat);
    const bx = st.pos.x + st.right.x * side;
    const bz = st.pos.z + st.right.z * side;
    mesh.position.set(bx, st.pos.y + 0.55 + rand() * 0.7, bz);
    mesh.rotation.y = rand() * Math.PI * 2;
    const sc = 0.85 + rand() * 1.15;
    mesh.scale.set(sc, 1, sc * 0.8);
    group.add(mesh);
    fogPatches.push({ mesh, bx, bz, driftPhase: rand() * Math.PI * 2, driftAmp: 2.2 + rand() * 2.8, driftSpeed: 0.16 + rand() * 0.14 });
  }

  // --- 7. REAL 3D SWIRLING DRY LEAVES (kariyila!) — optimized for smooth split-screen FPS ---
  const leafCount = Math.min(140, Math.floor((quality?.treeDensity ?? 1.0) * 110) + 40);
  const leafTex = makeDryLeafTexture();
  const dryLeafGeo = new THREE.PlaneGeometry(0.30, 0.30);
  const dryLeafMat = new THREE.MeshStandardMaterial({
    map: leafTex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0.0,
    emissive: 0x26180a,
    emissiveIntensity: 0.25, // faint moonlit edge readability in headlights
  });
  const dryLeafIM = new THREE.InstancedMesh(dryLeafGeo, dryLeafMat, leafCount);
  dryLeafIM.frustumCulled = false;

  const leafColors = [0xa8753e, 0x825128, 0x613c20, 0xba8b4a, 0x735c32, 0x994a24];
  const leaves = [];
  const lCol = new THREE.Color();
  for (let i = 0; i < leafCount; i++) {
    const st = stations[Math.floor(rand() * samples)];
    const lat = (rand() - 0.5) * (halfW * 2.8);
    const x = st.pos.x + st.right.x * lat;
    const z = st.pos.z + st.right.z * lat;
    const groundY = st.pos.y + 0.08;
    const y = groundY + rand() * 3.6;
    const s = 0.50 + Math.random() * 0.48;
    leaves.push({
      x, y, z, groundY,
      vx: (rand() - 0.5) * 1.4,
      vy: -(0.18 + rand() * 0.45),
      vz: (rand() - 0.5) * 1.4,
      rx: rand() * Math.PI * 2,
      ry: rand() * Math.PI * 2,
      rz: rand() * Math.PI * 2,
      spinX: (rand() - 0.5) * 3.8,
      spinY: (rand() - 0.5) * 3.2,
      spinZ: (rand() - 0.5) * 2.8,
      scale: s,
      phase: rand() * Math.PI * 2,
    });
    lCol.setHex(leafColors[i % leafColors.length]);
    dryLeafIM.setColorAt(i, lCol);
  }
  dryLeafIM.instanceColor.needsUpdate = true;
  group.add(dryLeafIM);

  let lastTime = 0;
  function updateBlackpine(time, cars = [], onLightning = null) {
    const dt = Math.min(0.05, Math.max(0.001, lastTime === 0 ? 0.016 : time - lastTime));
    lastTime = time;

    // 0. Horrific jagged 3D lightning bolt + triple-pulse sky flash + instant thunder crack!
    if (time >= nextLightningTime) {
      lightningTimer = 0.62;
      nextLightningTime = time + 7.5 + Math.random() * 7.5;
      randomizeLightningBolt();
      if (onLightning) onLightning();
    }
    if (lightningTimer > 0) {
      lightningTimer = Math.max(0, lightningTimer - dt);
      const p = lightningTimer / 0.62;
      const triplePulse = (p > 0.78 || (p > 0.44 && p < 0.60) || (p > 0.14 && p < 0.24)) ? 1.0 : 0.08;
      lightningLight.intensity = triplePulse * p * 2.6;
      boltMat.opacity = triplePulse * p;
    } else {
      lightningLight.intensity = 0.0;
      boltMat.opacity = 0.0;
    }

    // 0B. Graveyard vigil candles
    for (const cm of candleMats) {
      const flk = 0.55 + 0.45 * Math.sin(time * 13.0 + cm.userData.phase);
      cm.color.setRGB(1.0 * flk, 0.62 * flk, 0.20 * flk);
    }

    // 1. Flickering eerie cabin windows
    for (const wm of cabinWindowMats) {
      const flk = 0.55 + 0.45 * Math.sin(time * 9.0 + wm.userData.phase) * Math.sin(time * 23.0 + wm.userData.phase * 1.7);
      wm.color.setRGB(1.0 * flk, 0.58 * flk, 0.20 * flk);
    }

    // 2. Flickering roadside lanterns + jump 4 pooled PointLights to closest lanterns near players
    const p0 = cars[0] || { x: st0.pos.x, z: st0.pos.z };
    const p1 = cars[1] || p0;
    const ranked = lanternPosts
      .map((lp, idx) => {
        const d0 = (lp.pos.x - p0.x) ** 2 + (lp.pos.z - p0.z) ** 2;
        const d1 = (lp.pos.x - p1.x) ** 2 + (lp.pos.z - p1.z) ** 2;
        return { lp, d2: Math.min(d0, d1), idx };
      })
      .sort((a, b) => a.d2 - b.d2);

    for (let i = 0; i < lanternPosts.length; i++) {
      const lp = lanternPosts[i];
      const dip = Math.sin(time * lp.flickerRate + lp.phase) * Math.sin(time * lp.flickerRate * 2.3 + lp.phase);
      const on = dip > -0.78 ? (0.78 + dip * 0.22) : 0.14;
      lp.mat.color.setRGB(1.0 * on, 0.68 * on, 0.30 * on);
      if (lp.haloMat) lp.haloMat.opacity = on * 0.72;
    }

    // 2B. Peering glowing forest eyes (blink & hide when headlights sweep close!)
    for (const ep of eyePairs) {
      const d0 = (ep.x - p0.x) ** 2 + (ep.z - p0.z) ** 2;
      const d1 = (ep.x - p1.x) ** 2 + (ep.z - p1.z) ** 2;
      const minD = Math.sqrt(Math.min(d0, d1));
      const blink = Math.sin(time * ep.blinkRate + ep.phase) > -0.86 ? 1.0 : 0.0;
      const vis = minD < 14 ? 0.0 : (minD < 26 ? (minD - 14) / 12 : 1.0);
      ep.mat.opacity = 0.92 * blink * vis;
    }

    // 2C. Tall dark shadow figures (eerily vanish into the mist when you approach within 20m!)
    for (const sf of shadowFigures) {
      const d0 = (sf.x - p0.x) ** 2 + (sf.z - p0.z) ** 2;
      const d1 = (sf.x - p1.x) ** 2 + (sf.z - p1.z) ** 2;
      const minD = Math.sqrt(Math.min(d0, d1));
      const targetFade = minD < 20 ? 0.0 : 0.9;
      sf.fade += (targetFade - sf.fade) * Math.min(1, dt * 4.5);
      sf.mat.opacity = sf.fade;
      sf.eyeMat.opacity = sf.fade * 0.85;
      sf.group.position.y = sf.baseY - (1.0 - sf.fade) * 1.4;
      sf.group.visible = sf.fade > 0.03;
    }

    // 2D. Circling flapping murder of crows / bats overhead
    for (const cw of crows) {
      cw.angle += cw.speed * dt;
      const x = Math.cos(cw.angle) * cw.rad;
      const z = Math.sin(cw.angle) * cw.rad;
      const y = cw.h + Math.sin(time * 0.7 + cw.phase) * 3.5;
      cw.group.position.set(x, y, z);
      cw.group.rotation.y = -cw.angle + (cw.speed > 0 ? Math.PI : 0);
      const flap = Math.sin(time * cw.flapSpeed + cw.phase) * 0.62;
      cw.wingL.rotation.z = flap;
      cw.wingR.rotation.z = -flap;
    }

    // 2E. Ghostly Will-o'-the-Wisps & forest fireflies
    for (const wp of wisps) {
      wp.sp.position.y = wp.by + Math.sin(time * 1.15 + wp.phase) * 0.85;
      wp.sp.position.x = wp.bx + Math.cos(time * 0.6 + wp.phase) * 1.25;
      wp.mat.opacity = 0.42 + 0.35 * (0.5 + 0.5 * Math.sin(time * 2.1 + wp.phase));
    }
    const fArr = fireflies.geometry.attributes.position.array;
    for (let i = 0; i < ffCount; i++) {
      const s = ffSeeds[i];
      fArr[i * 3 + 1] = s.baseY + Math.sin(time * 1.6 + s.phase) * 0.55;
    }
    fireflies.geometry.attributes.position.needsUpdate = true;
    ffMat.opacity = 0.48 + 0.34 * (0.5 + 0.5 * Math.sin(time * 2.6));

    // 2F. Swaying torn cloth ribbons along old fences
    for (const cs of clothStrips) {
      cs.mesh.rotation.z = Math.sin(time * 3.2 + cs.phase) * 0.28 + 0.14;
      cs.mesh.rotation.x = Math.cos(time * 2.1 + cs.phase) * 0.16;
    }

    for (let k = 0; k < pooledLanternLights.length; k++) {
      const pl = pooledLanternLights[k];
      const pick = ranked[k];
      if (!pick || pick.d2 > 5600) {
        pl.visible = false;
        continue;
      }
      const lp = pick.lp;
      const dip = Math.sin(time * lp.flickerRate + lp.phase) * Math.sin(time * lp.flickerRate * 2.3 + lp.phase);
      pl.visible = true;
      pl.position.copy(lp.pos);
      pl.intensity = dip > -0.78 ? (22 + dip * 6) : 3.0;
    }

    // 3. Fierce wind swaying tree canopies & overhanging branches (zero-cost group sway!)
    const swayZ = Math.sin(time * 1.65) * 0.018 + Math.sin(time * 3.1) * 0.007;
    const swayX = Math.cos(time * 1.35) * 0.012;
    pBoughs.rotation.z = swayZ;
    pBoughs.rotation.x = swayX;
    pLimbs.rotation.z = swayZ * 0.8;

    // 3B. Slowly drifting thick ground fog ribbons rolling across the road
    for (const fp of fogPatches) {
      fp.mesh.position.x = fp.bx + Math.sin(time * fp.driftSpeed + fp.driftPhase) * fp.driftAmp;
      fp.mesh.position.z = fp.bz + Math.cos(time * fp.driftSpeed * 0.8 + fp.driftPhase) * fp.driftAmp * 0.7;
    }

    // 4. Swirling 3D dry leaves (kariyila) — wind gusts + slipstream vortex kick when cars pass!
    const gustX = 1.65 + Math.sin(time * 0.62) * 1.45;
    const gustZ = 0.85 + Math.cos(time * 0.48) * 1.35;

    for (let i = 0; i < leafCount; i++) {
      const lf = leaves[i];
      // Check car slipstream kick within 11m
      for (let c = 0; c < cars.length; c++) {
        const car = cars[c];
        if (!car || Math.abs(car.speed || 0) < 3) continue;
        const dx = lf.x - car.x;
        const dz = lf.z - car.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 121) {
          const dist = Math.sqrt(d2) + 0.5;
          const force = (1.0 - dist / 11.0) * Math.min(1.8, Math.abs(car.speed) / 28) * 18.0 * dt;
          lf.vx += ((dx / dist) * 0.8 + (car.vx || 0) * 0.04) * force;
          lf.vz += ((dz / dist) * 0.8 + (car.vz || 0) * 0.04) * force;
          lf.vy += (0.95 + Math.random() * 0.65) * force;
          lf.spinX += force * 1.8;
          lf.spinZ += force * 1.5;
        }
      }

      // Apply wind gust & fluttering oscillation
      const flutter = Math.sin(time * 2.8 + lf.phase);
      lf.vx += (gustX + flutter * 0.9 - lf.vx) * dt * 1.4;
      lf.vz += (gustZ + Math.cos(time * 2.1 + lf.phase) * 0.9 - lf.vz) * dt * 1.4;
      lf.vy += (-0.42 + Math.abs(flutter) * 0.25 - lf.vy) * dt * 1.8;

      lf.x += lf.vx * dt;
      lf.y += lf.vy * dt;
      lf.z += lf.vz * dt;
      lf.rx += lf.spinX * dt;
      lf.ry += lf.spinY * dt;
      lf.rz += lf.spinZ * dt;

      // Gently reset leaves that sink below ground or blow too far away from player cars
      if (lf.y < lf.groundY) {
        lf.y = lf.groundY + 0.06;
        lf.vy = 0.08 + Math.random() * 0.22;
      }
      if (lf.y > lf.groundY + 6.5) {
        lf.vy *= -0.35;
      }
      const nearP0 = (lf.x - p0.x) ** 2 + (lf.z - p0.z) ** 2;
      const nearP1 = (lf.x - p1.x) ** 2 + (lf.z - p1.z) ** 2;
      if (Math.min(nearP0, nearP1) > 12500) {
        const anchor = (cars.length > 1 && i % 2 === 1) ? p1 : p0;
        const a = Math.random() * Math.PI * 2;
        const r = 6 + Math.random() * 52;
        lf.x = anchor.x + Math.cos(a) * r;
        lf.z = anchor.z + Math.sin(a) * r;
        lf.groundY = (anchor.y || st0.pos.y) + 0.08;
        lf.y = lf.groundY + 0.4 + Math.random() * 3.8;
      }

      dummy.position.set(lf.x, lf.y, lf.z);
      dummy.rotation.set(lf.rx, lf.ry, lf.rz);
      dummy.scale.set(lf.scale, lf.scale, lf.scale);
      dummy.updateMatrix();
      dryLeafIM.setMatrixAt(i, dummy.matrix);
    }
    dryLeafIM.instanceMatrix.needsUpdate = true;
  }

  return { updateBlackpine };
}
