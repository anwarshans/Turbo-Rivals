import * as THREE from 'three';

/**
 * Interpolates a single scalar/point curve across stations using Catmull-Rom splines
 * for silky-smooth automotive bodywork reflections (no faceted polygonal kinks).
 */
function sampleStations(stations, subdivisions = 2) {
  if (subdivisions <= 1 || stations.length < 3) return stations;
  const pCount = stations[0].profile.length;
  const curves = [];

  for (let p = 0; p < pCount; p++) {
    const pts = stations.map((st) => new THREE.Vector3(st.profile[p][0], st.profile[p][1], st.z));
    curves.push(new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5));
  }

  const totalSamples = (stations.length - 1) * subdivisions + 1;
  const out = [];
  for (let i = 0; i < totalSamples; i++) {
    const u = i / (totalSamples - 1);
    const prof = [];
    let zSum = 0;
    for (let p = 0; p < pCount; p++) {
      const v = curves[p].getPoint(u);
      prof.push([Math.max(0, v.x), v.y]);
      zSum += v.z;
    }
    // Preserve exact symmetry at center keel (0) and crown (last)
    prof[0][0] = 0;
    prof[pCount - 1][0] = 0;
    out.push({ z: zSum / pCount, profile: prof });
  }
  return out;
}

/**
 * Creates a smooth, closed, outward-winding symmetric automotive lofted body mesh
 * with seamless centerline normals and optional recessed 3D wheel-arch cutouts.
 *
 * Coordinate convention (matches Turbo Rivals physics):
 *   +Z = front, -Z = rear, +Y = up, +X = left, -X = right
 * Stations must be ordered from rear (-Z) to front (+Z).
 * Each station profile runs bottom-center (x=0) -> outer sill -> side -> shoulder -> top-center (x=0).
 */
export function createLoftedBody(rawStations, options = {}) {
  const {
    subdivisions = 2,
    wheelArches = [], // [{ zCenter, yCenter, radius, tuck = 0.24, lipHeight = 0.055 }]
    archLiftIndices = [1, 2], // profile indices lifted over wheel arches (lower sill/flank)
    uvScale = 0.45,
    closeEnds = true,
  } = options;

  // Ensure monotonic rear -> front ordering
  const sorted = [...rawStations].sort((a, b) => a.z - b.z);
  const stations = sampleStations(sorted, subdivisions);
  const S = stations.length;
  const P = stations[0].profile.length;

  // Apply smooth 3D wheel-arch cutouts along lower sill & tuck inner edge for real depth
  for (let s = 0; s < S; s++) {
    const z = stations[s].z;
    const prof = stations[s].profile;
    for (const arch of wheelArches) {
      const dz = z - arch.zCenter;
      const r = arch.radius;
      const blendR = r + 0.09;
      if (Math.abs(dz) < blendR) {
        const yArch = Math.abs(dz) < r
          ? arch.yCenter + Math.sqrt(Math.max(0, r * r - dz * dz))
          : arch.yCenter;
        const flareT = Math.abs(dz) < r
          ? Math.sqrt(Math.max(0, 1 - (dz / r) * (dz / r)))
          : 0;
        const softT = Math.max(0, 1 - Math.abs(dz) / blendR);

        // Lift lower sill vertices cleanly above the tire
        const lipH = arch.lipHeight || 0.055;
        for (let k = 0; k < archLiftIndices.length; k++) {
          const idx = archLiftIndices[k];
          if (idx >= prof.length - 1) continue;
          const targetY = yArch + k * lipH;
          if (k === 0 && Math.abs(dz) < r) {
            prof[idx][1] = Math.max(prof[idx][1], targetY);
            // Tuck the very bottom lip slightly inward to frame the arch recess
            if (arch.tuck) prof[idx][0] = Math.max(0.1, prof[idx][0] - arch.tuck * 0.25 * flareT);
          } else if (prof[idx][1] < targetY) {
            prof[idx][1] = THREE.MathUtils.lerp(prof[idx][1], targetY, Math.min(1, softT * 1.45));
          }
        }
        // Subtle muscular haunch flare right above the wheel arch
        if (arch.flare && prof.length > 3) {
          const fIdx = Math.min(prof.length - 2, archLiftIndices[archLiftIndices.length - 1] + 1);
          prof[fIdx][0] += arch.flare * flareT;
        }
      }
    }
  }

  // Build closed ring per station: [0, 1..P-2 (+X), P-1 (top), P-2..1 (-X)]
  // Ring size R = 2 * P - 2 -> seamless normals across centerline x=0!
  const R = 2 * P - 2;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let s = 0; s < S; s++) {
    const z = stations[s].z;
    const prof = stations[s].profile;
    // +X side (0 .. P-1)
    for (let p = 0; p < P; p++) {
      const [x, y] = prof[p];
      positions.push(x, y, z);
      uvs.push(z * uvScale, (p / (P - 1)) * 1.8);
    }
    // -X mirrored side (P-2 .. 1)
    for (let p = P - 2; p >= 1; p--) {
      const [x, y] = prof[p];
      positions.push(-x, y, z);
      uvs.push(z * uvScale, ((2 * (P - 1) - p) / (P - 1)) * 1.8);
    }
  }

  // Connect adjacent rings with outward winding:
  // As p advances 0->P-1 (+X), dP x dS points OUTWARD -> quad (a, b, c), (a, c, d).
  // Continuing p from P->R-1 (-X) goes top -> bottom, so dP is negated, keeping dP x dS OUTWARD!
  for (let s = 0; s < S - 1; s++) {
    const row0 = s * R;
    const row1 = (s + 1) * R;
    for (let i = 0; i < R; i++) {
      const iNext = (i + 1) % R;
      const a = row0 + i;
      const b = row0 + iNext;
      const c = row1 + iNext;
      const d = row1 + i;
      indices.push(a, b, c, a, c, d);
    }
  }

  if (closeEnds) {
    // Rear cap (s = 0, outward normal -Z)
    const stRear = stations[0];
    let rearY = 0;
    for (let p = 0; p < P; p++) rearY += stRear.profile[p][1];
    rearY /= P;
    const rearCenterIdx = positions.length / 3;
    positions.push(0, rearY, stRear.z);
    uvs.push(0.5, 0.5);
    for (let i = 0; i < R; i++) {
      const iNext = (i + 1) % R;
      indices.push(rearCenterIdx, iNext, i);
    }

    // Front cap (s = S-1, outward normal +Z)
    const stFront = stations[S - 1];
    let frontY = 0;
    for (let p = 0; p < P; p++) frontY += stFront.profile[p][1];
    frontY /= P;
    const frontBase = (S - 1) * R;
    const frontCenterIdx = positions.length / 3;
    positions.push(0, frontY, stFront.z);
    uvs.push(0.5, 0.5);
    for (let i = 0; i < R; i++) {
      const iNext = (i + 1) % R;
      indices.push(frontCenterIdx, frontBase + i, frontBase + iNext);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek lofted greenhouse canopy (glass shell) with thin sculpted A/B/C pillars.
 * Each station: { z, wBot, yBot, wTop, yTop, crown = 0.04 }
 */
export function createGreenhouse(stations, { glassMat, pillarMat, roofMat, registerMesh }) {
  const group = new THREE.Group();

  const glassStations = stations.map((st) => ({
    z: st.z,
    profile: [
      [0, st.yBot],
      [st.wBot * 0.92, st.yBot],
      [st.wBot, st.yBot + (st.yTop - st.yBot) * 0.12],
      [st.wTop + (st.wBot - st.wTop) * 0.25, st.yTop - (st.yTop - st.yBot) * 0.14],
      [st.wTop, st.yTop],
      [0, st.yTop + (st.crown ?? 0.045)],
    ],
  }));

  const glassGeo = createLoftedBody(glassStations, {
    subdivisions: 3,
    closeEnds: true,
  });
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  if (registerMesh) registerMesh(glassMesh, true, true);
  group.add(glassMesh);

  // Subtle painted roof skin cap hugging top of cabin
  if (roofMat && stations.length >= 4) {
    const rSt = stations.slice(1, stations.length - 1).map((st) => ({
      z: st.z,
      profile: [
        [0, st.yTop - 0.015],
        [st.wTop * 0.92, st.yTop - 0.01],
        [st.wTop * 0.98, st.yTop + 0.008],
        [st.wTop * 0.72, st.yTop + (st.crown ?? 0.045) + 0.014],
        [0, st.yTop + (st.crown ?? 0.045) + 0.022],
      ],
    }));
    const roofGeo = createLoftedBody(rSt, { subdivisions: 2, closeEnds: true });
    const roofMesh = new THREE.Mesh(roofGeo, roofMat);
    if (registerMesh) registerMesh(roofMesh, true, true);
    group.add(roofMesh);
  }

  // Slim structural A-pillars and B-pillars for realistic automotive framing
  const front = stations[stations.length - 1];
  const fRoof = stations[stations.length - 2];
  const mid = stations[Math.floor(stations.length / 2)];
  const pMat = pillarMat || glassMat;

  for (const side of [-1, 1]) {
    // A-pillar along windshield rake
    const aStart = new THREE.Vector3(side * front.wBot * 0.94, front.yBot + 0.02, front.z - 0.02);
    const aEnd = new THREE.Vector3(side * fRoof.wTop * 0.96, fRoof.yTop + 0.01, fRoof.z);
    const aCurve = new THREE.LineCurve3(aStart, aEnd);
    const aPillar = new THREE.Mesh(new THREE.TubeGeometry(aCurve, 4, 0.032, 6, false), pMat);
    group.add(aPillar);

    // B-pillar slim vertical divider
    if (mid) {
      const bStart = new THREE.Vector3(side * mid.wBot * 0.96, mid.yBot + 0.02, mid.z);
      const bEnd = new THREE.Vector3(side * mid.wTop * 0.96, mid.yTop + 0.01, mid.z);
      const bCurve = new THREE.LineCurve3(bStart, bEnd);
      const bPillar = new THREE.Mesh(new THREE.TubeGeometry(bCurve, 2, 0.024, 6, false), pMat);
      group.add(bPillar);
    }
  }

  return group;
}

/**
 * Dark matte inner wheel-well liners tucked behind each tire so zero light leaks through chassis.
 */
export function createWheelWellLiners(wheelCoords) {
  const group = new THREE.Group();
  const linerMat = new THREE.MeshStandardMaterial({
    color: 0x090a0d,
    roughness: 0.96,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  for (const wc of wheelCoords) {
    const r = wc.radius + 0.045;
    const w = wc.width + 0.14;
    const archGeo = new THREE.CylinderGeometry(r, r, w, 18, 1, true, 0, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    archGeo.rotateX(-Math.PI / 2); // Open downward over tire
    const arch = new THREE.Mesh(archGeo, linerMat);
    arch.position.set(wc.x - wc.side * 0.04, wc.y + 0.02, wc.z);
    group.add(arch);

    // Inner back wall disc preventing see-through to opposite wheel
    const backDisc = new THREE.Mesh(new THREE.CircleGeometry(r, 16), linerMat);
    backDisc.rotation.y = wc.side > 0 ? Math.PI / 2 : -Math.PI / 2;
    backDisc.position.set(wc.x - wc.side * (w * 0.52), wc.y + 0.02, wc.z);
    group.add(backDisc);
  }
  return group;
}

/**
 * Builds an ultra-realistic curved tire + concave forged alloy wheel with model-specific spokes,
 * cross-drilled carbon-ceramic brake rotor, and stationary multi-piston brake caliper.
 */
export function createRealisticWheel({ style, radius, width, side, materials, registerMesh }) {
  const { tireMat, sidewallMat, rimMat, lipMat, rotorMat, caliperMat, accentMat } = materials;

  const steerPivot = new THREE.Group();

  // Stationary painted multi-piston brake caliper tucked cleanly inside barrel
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.11, radius * 0.56, radius * 0.36), caliperMat);
  caliper.position.set(side * -0.025, 0.05, style === 'porsche911' ? -radius * 0.48 : radius * 0.48);
  steerPivot.add(caliper);

  // Subtle rounded cap on caliper
  const calTop = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, radius * 0.52, 10), caliperMat);
  calTop.rotation.x = Math.PI / 2;
  calTop.position.set(side * 0.02, 0.05, caliper.position.z);
  steerPivot.add(calTop);

  const spinPivot = new THREE.Group();
  steerPivot.add(spinPivot);

  // --- 1. Curved toroidal racing tire via LatheGeometry ---
  const rimR = radius * 0.69;
  const hw = width * 0.5;
  const shoulderR = radius * 0.96;
  const profile = [
    new THREE.Vector2(rimR - 0.01, -hw * 0.96),
    new THREE.Vector2(rimR + 0.02, -hw * 1.02), // subtle rim protector bulge
    new THREE.Vector2(radius * 0.85, -hw * 1.04), // rounded sidewall bulge
    new THREE.Vector2(shoulderR, -hw * 0.92),
    new THREE.Vector2(radius, -hw * 0.72),
    new THREE.Vector2(radius, hw * 0.72),
    new THREE.Vector2(shoulderR, hw * 0.92),
    new THREE.Vector2(radius * 0.85, hw * 1.04),
    new THREE.Vector2(rimR + 0.02, hw * 1.02),
    new THREE.Vector2(rimR - 0.01, hw * 0.96),
  ];
  const tireGeo = new THREE.LatheGeometry(profile, 34);
  tireGeo.rotateZ(side > 0 ? -Math.PI / 2 : Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  if (registerMesh) registerMesh(tire, true, true);
  spinPivot.add(tire);

  // Subtle tire sidewall dress ring (adds crisp radial rubber shading)
  const swRingGeo = new THREE.RingGeometry(rimR + 0.01, radius * 0.955, 32);
  swRingGeo.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
  const swRing = new THREE.Mesh(swRingGeo, sidewallMat || tireMat);
  swRing.position.x = side * (hw * 0.995);
  spinPivot.add(swRing);

  // --- 2. Deep concave forged alloy rim barrel + machined outer lip ---
  const barrelProfile = [
    new THREE.Vector2(rimR * 0.84, -hw * 0.78),
    new THREE.Vector2(rimR * 0.89, hw * 0.45),
    new THREE.Vector2(rimR * 0.96, hw * 0.86),
    new THREE.Vector2(rimR + 0.012, hw * 0.94), // outer lip flange
    new THREE.Vector2(rimR + 0.012, hw * 0.88),
    new THREE.Vector2(rimR * 0.92, hw * 0.72),
    new THREE.Vector2(rimR * 0.80, -hw * 0.78),
  ];
  const barrelGeo = new THREE.LatheGeometry(barrelProfile, 32);
  barrelGeo.rotateZ(side > 0 ? -Math.PI / 2 : Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, style === 'f40' ? lipMat : rimMat);
  if (registerMesh) registerMesh(barrel, false, true);
  spinPivot.add(barrel);

  // Crisp machined outer edge accent ring
  const lipRingGeo = new THREE.TorusGeometry(rimR * 0.97, 0.011, 8, 34);
  lipRingGeo.rotateY(Math.PI / 2);
  const lipRing = new THREE.Mesh(lipRingGeo, lipMat);
  lipRing.position.x = side * (hw * 0.91);
  spinPivot.add(lipRing);

  // --- 3. Cross-drilled carbon-ceramic brake disc ---
  const rotorGeo = new THREE.CylinderGeometry(rimR * 0.84, rimR * 0.84, 0.048, 26);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  rotor.position.x = side * 0.01;
  spinPivot.add(rotor);

  // Rotor aluminum hat center
  const hatGeo = new THREE.CylinderGeometry(rimR * 0.36, rimR * 0.38, 0.09, 16);
  hatGeo.rotateZ(Math.PI / 2);
  const hat = new THREE.Mesh(hatGeo, rimMat);
  hat.position.x = side * 0.035;
  spinPivot.add(hat);

  // --- 4. Model-specific sculpted alloy spokes ---
  const spokeGroup = new THREE.Group();
  spinPivot.add(spokeGroup);
  const spokeX = side * (hw * 0.56);

  if (style === 'f40') {
    // Classic 1989 Speedline 5-spoke star modular wheel + perimeter bolts + red center lock!
    const starSpokeGeo = new THREE.BoxGeometry(0.055, rimR * 0.88, 0.068);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(starSpokeGeo, rimMat);
      spoke.position.set(
        side * (hw * 0.48),
        Math.cos(ang) * rimR * 0.44,
        Math.sin(ang) * rimR * 0.44
      );
      spoke.rotation.x = ang;
      spokeGroup.add(spoke);
    }
    // Modular outer split-rim bolt ring
    const boltGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.035, 6);
    boltGeo.rotateZ(Math.PI / 2);
    for (let b = 0; b < 20; b++) {
      const ba = (b / 20) * Math.PI * 2;
      const bolt = new THREE.Mesh(boltGeo, lipMat);
      bolt.position.set(side * (hw * 0.66), Math.cos(ba) * rimR * 0.87, Math.sin(ba) * rimR * 0.87);
      spokeGroup.add(bolt);
    }
  } else if (style === 'huracan') {
    // Lamborghini Huracán Giano 10-spoke twin-blade forged angular wheel
    const bladeGeo = new THREE.BoxGeometry(0.044, rimR * 0.92, 0.024);
    for (let i = 0; i < 5; i++) {
      const baseAng = (i / 5) * Math.PI * 2;
      for (const fork of [-0.15, 0.15]) {
        const ang = baseAng + fork * 0.62;
        const spoke = new THREE.Mesh(bladeGeo, rimMat);
        spoke.position.set(spokeX, Math.cos(ang) * rimR * 0.45, Math.sin(ang) * rimR * 0.45);
        spoke.rotation.x = baseAng + fork * 1.25;
        spoke.rotation.z = side * -0.20;
        spokeGroup.add(spoke);
      }
    }
  } else if (style === 'bmw_m5') {
    // BMW M5 CS F90 Y-spoke forged bronze/gold motorsport wheel (7 twin Y-spokes = 14 blades)
    const spGeo = new THREE.BoxGeometry(0.042, rimR * 0.92, 0.021);
    for (let i = 0; i < 7; i++) {
      const baseAng = (i / 7) * Math.PI * 2;
      for (const off of [-0.11, 0.11]) {
        const ang = baseAng + off * 0.65;
        const spoke = new THREE.Mesh(spGeo, rimMat);
        spoke.position.set(spokeX, Math.cos(ang) * rimR * 0.45, Math.sin(ang) * rimR * 0.45);
        spoke.rotation.x = baseAng + off * 1.35;
        spoke.rotation.z = side * -0.14;
        spokeGroup.add(spoke);
      }
    }
  } else if (style === 'gtr35') {
    // RAYS forged 10-spoke twin-blade concave GT-R wheel
    const spGeo = new THREE.BoxGeometry(0.048, rimR * 0.90, 0.032);
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 + (i % 2 === 0 ? -0.055 : 0.055);
      const spoke = new THREE.Mesh(spGeo, rimMat);
      spoke.position.set(spokeX, Math.cos(ang) * rimR * 0.44, Math.sin(ang) * rimR * 0.44);
      spoke.rotation.x = ang;
      spoke.rotation.z = side * -0.22; // Deep concave dish angle
      spokeGroup.add(spoke);
    }
  } else if (style === 'chiron') {
    // Bugatti Chiron 10-blade directional sculpted turbine spokes
    const bladeGeo = new THREE.BoxGeometry(0.046, rimR * 0.92, 0.036);
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const spoke = new THREE.Mesh(bladeGeo, rimMat);
      spoke.position.set(spokeX, Math.cos(ang) * rimR * 0.45, Math.sin(ang) * rimR * 0.45);
      spoke.rotation.x = ang + side * 0.14;
      spoke.rotation.z = side * -0.18;
      spokeGroup.add(spoke);
    }
  } else if (style === 'amg_gt') {
    // Mercedes-AMG GT Black Series cross-spoke Y-mesh (8 twin-spokes = 16 blades)
    const spGeo = new THREE.BoxGeometry(0.04, rimR * 0.92, 0.018);
    for (let i = 0; i < 8; i++) {
      const baseAng = (i / 8) * Math.PI * 2;
      for (const off of [-0.11, 0.11]) {
        const ang = baseAng + off * 0.58;
        const spoke = new THREE.Mesh(spGeo, rimMat);
        spoke.position.set(spokeX, Math.cos(ang) * rimR * 0.45, Math.sin(ang) * rimR * 0.45);
        spoke.rotation.x = baseAng + off * 1.45;
        spoke.rotation.z = side * -0.16;
        spokeGroup.add(spoke);
      }
    }
  } else if (style === 'audi_r8') {
    // Audi R8 V10 Performance 5-double-spoke Y-milled angular forged alloy
    const spGeo = new THREE.BoxGeometry(0.044, rimR * 0.92, 0.028);
    for (let i = 0; i < 5; i++) {
      const baseAng = (i / 5) * Math.PI * 2;
      for (const off of [-0.14, 0.14]) {
        const ang = baseAng + off * 0.65;
        const spoke = new THREE.Mesh(spGeo, rimMat);
        spoke.position.set(spokeX, Math.cos(ang) * rimR * 0.45, Math.sin(ang) * rimR * 0.45);
        spoke.rotation.x = baseAng + off * 1.3;
        spoke.rotation.z = side * -0.18;
        spokeGroup.add(spoke);
      }
    }
  } else if (style === 'mclaren_p1') {
    // McLaren P1 GTR ultra-lightweight 5-twin-spoke hollow race wheel
    const spGeo = new THREE.BoxGeometry(0.04, rimR * 0.92, 0.022);
    for (let i = 0; i < 5; i++) {
      const baseAng = (i / 5) * Math.PI * 2;
      for (const off of [-0.085, 0.085]) {
        const ang = baseAng + off;
        const spoke = new THREE.Mesh(spGeo, rimMat);
        spoke.position.set(spokeX, Math.cos(ang) * rimR * 0.45, Math.sin(ang) * rimR * 0.45);
        spoke.rotation.x = ang;
        spoke.rotation.z = side * -0.20;
        spokeGroup.add(spoke);
      }
    }
  } else {
    // Porsche 992 Carrera S split 10-spoke machined wheel
    const spGeo = new THREE.BoxGeometry(0.042, rimR * 0.91, 0.025);
    for (let i = 0; i < 5; i++) {
      const baseAng = (i / 5) * Math.PI * 2;
      for (const off of [-0.11, 0.11]) {
        const ang = baseAng + off;
        const spoke = new THREE.Mesh(spGeo, rimMat);
        spoke.position.set(spokeX, Math.cos(ang) * rimR * 0.45, Math.sin(ang) * rimR * 0.45);
        spoke.rotation.x = baseAng + off * 1.2;
        spoke.rotation.z = side * -0.12;
        spokeGroup.add(spoke);
      }
    }
  }

  // Center hub cap + center-lock nut (or 5-lug Porsche/GT-R hub)
  const hubGeo = new THREE.CylinderGeometry(rimR * 0.22, rimR * 0.25, 0.08, 16);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  hub.position.x = side * (hw * 0.48);
  spinPivot.add(hub);

  const nutGeo = new THREE.CylinderGeometry(rimR * 0.11, rimR * 0.12, 0.08, style === 'f40' || style === 'huracan' ? 6 : 16);
  nutGeo.rotateZ(Math.PI / 2);
  const nutMat = style === 'f40' || style === 'huracan' ? accentMat : lipMat;
  const nut = new THREE.Mesh(nutGeo, nutMat);
  nut.position.x = side * (hw * 0.59);
  spinPivot.add(nut);

  return { steerPivot, spinPivot, radius, front: true, side };
}
