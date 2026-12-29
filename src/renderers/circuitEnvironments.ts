import * as THREE from 'three';
import { CIRCUIT_BLUEPRINTS, CircuitId, WeatherPresetId } from '../core/circuitBlueprints';
import { TrackSample, TrackSpline } from '../core/trackSpline';
import { CircuitTexturePack } from './circuitTextures';
import { ProceduralTexturePack } from './proceduralTextures';

export interface CircuitBuildResult {
  asphaltMat: THREE.MeshStandardMaterial;
  racingLineMesh: THREE.Mesh;
  startLightBulbs: THREE.MeshStandardMaterial[];
  marshalBoardMat: THREE.MeshStandardMaterial;
  floodlightMats: THREE.MeshStandardMaterial[];
  pitCrewGroup: THREE.Group;
  animatedWheels: THREE.Object3D[];
  animatedYachts: { mesh: THREE.Object3D; baseY: number; phase: number }[];
  animatedBeacons: THREE.MeshStandardMaterial[];
  waterMat: THREE.MeshStandardMaterial | null;
}

type TrackDisposable = <T extends { dispose: () => void }>(item: T) => T;

function minDistSqToTrack(x: number, z: number, samples: TrackSample[], stride = 3): number {
  let minSq = Infinity;
  for (let i = 0; i < samples.length; i += stride) {
    const p = samples[i].pos;
    const dx = x - p.x;
    const dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < minSq) minSq = d2;
  }
  return minSq;
}

function nearestTrackY(x: number, z: number, samples: TrackSample[], stride = 4): number {
  let minSq = Infinity;
  let y = 0;
  for (let i = 0; i < samples.length; i += stride) {
    const p = samples[i].pos;
    const dx = x - p.x;
    const dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < minSq) {
      minSq = d2;
      y = p.y;
    }
  }
  return y;
}

function makeSeededRand(seedInit: number): () => number {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Builds an entire flagship 3D Formula 1 circuit venue with FIA trackside safety,
 * multi-story Pit/Paddock Club, spectator grandstands, organic multi-tier foliage,
 * regional terrain/harbor water, and bespoke real-world architectural landmarks.
 */
export function buildFlagshipCircuitVenue(
  circuitId: CircuitId,
  spline: TrackSpline,
  weather: WeatherPresetId,
  baseTextures: ProceduralTexturePack,
  circuitTextures: CircuitTexturePack,
  trackGroup: THREE.Group,
  track: TrackDisposable
): CircuitBuildResult {
  const bp = CIRCUIT_BLUEPRINTS[circuitId];
  const samples = spline.samples;
  const n = samples.length;
  const isNightLike = weather === 'NIGHT' || circuitId === 'singapore';

  const startLightBulbs: THREE.MeshStandardMaterial[] = [];
  const floodlightMats: THREE.MeshStandardMaterial[] = [];
  const animatedWheels: THREE.Object3D[] = [];
  const animatedYachts: { mesh: THREE.Object3D; baseY: number; phase: number }[] = [];
  const animatedBeacons: THREE.MeshStandardMaterial[] = [];
  let waterMat: THREE.MeshStandardMaterial | null = null;

  const instDummy = new THREE.Object3D();

  // =========================================================================
  // 1. EXPANSIVE GROUND TERRAIN / HARBOR SEA / REGIONAL PERIMETER HILLS
  // =========================================================================
  const isHarbor = circuitId === 'monaco' || circuitId === 'singapore';
  const groundGeo = track(new THREE.PlaneGeometry(2800, 2800));
  groundGeo.rotateX(-Math.PI / 2);

  if (isHarbor) {
    // Rich Mediterranean Azure (Monaco) or Deep Reflective Marina Bay Night Harbor (Singapore)
    waterMat = track(
      new THREE.MeshStandardMaterial({
        color: circuitId === 'monaco' ? '#0c5282' : '#081b2e',
        roughness: circuitId === 'monaco' ? 0.24 : 0.18,
        metalness: circuitId === 'monaco' ? 0.35 : 0.42,
        envMapIntensity: circuitId === 'monaco' ? 0.55 : 0.65,
      })
    );
    const seaMesh = new THREE.Mesh(groundGeo, waterMat);
    seaMesh.position.y = -3.8;
    trackGroup.add(seaMesh);

    // Sculpted Concrete Quayside Landmass Deck supporting the circuit above harbor water
    const landDeckGeo = track(new THREE.CylinderGeometry(420, 440, 3.6, 48));
    const landDeckMat = track(
      new THREE.MeshStandardMaterial({
        color: circuitId === 'monaco' ? '#7b7870' : '#212733',
        roughness: 0.88,
        metalness: 0.05,
      })
    );
    const landDeck = new THREE.Mesh(landDeckGeo, landDeckMat);
    if (circuitId === 'monaco') {
      // Shift landmass North-West so Port Hercule harbor water opens wide on South & East!
      landDeck.position.set(85, -3.2, 175);
      landDeck.scale.set(1.05, 1, 0.82);
    } else {
      // Singapore: Landmass sits West of Marina Bay so East bayfront opens wide toward Marina Bay Sands!
      landDeck.position.set(-225, -3.2, 10);
      landDeck.scale.set(0.88, 1, 1.08);
    }
    trackGroup.add(landDeck);
  } else {
    const groundMat = track(
      new THREE.MeshStandardMaterial({
        color: circuitId === 'spa' ? '#cfd8c5' : '#e4eadb',
        map: baseTextures.grassMap,
        roughness: 0.94,
        metalness: 0.02,
      })
    );
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.y = circuitId === 'spa' ? -9.5 : -2.2;
    groundMesh.receiveShadow = true;
    trackGroup.add(groundMesh);
  }

  // Rolling Perimeter Hills / Mountain Amphitheater (Smooth organic ridges — no pointy low-poly cones!)
  if (circuitId !== 'singapore') {
    const hillCount = circuitId === 'spa' ? 44 : circuitId === 'monaco' ? 24 : 30;
    const hillGeo = track(new THREE.IcosahedronGeometry(1, 2));
    const hillMat = track(
      new THREE.MeshStandardMaterial({
        color:
          circuitId === 'spa'
            ? '#233b27'
            : circuitId === 'monaco'
              ? '#787366'
              : circuitId === 'suzuka'
                ? '#2d4b2d'
                : '#334d34',
        roughness: 0.96,
        metalness: 0.02,
      })
    );
    const hillsInst = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
    const tint = new THREE.Color();
    const rand = makeSeededRand(circuitId.charCodeAt(0) * 997 + 13);
    const cx = (spline.bounds.minX + spline.bounds.maxX) * 0.5;
    const cz = (spline.bounds.minZ + spline.bounds.maxZ) * 0.5;

    let placed = 0;
    for (let i = 0; i < hillCount; i++) {
      let angle = (i / hillCount) * Math.PI * 2 + (rand() - 0.5) * 0.25;
      // For Monaco, place Riviera limestone mountain cliffs behind the Northern/Eastern hillside!
      if (circuitId === 'monaco') {
        angle = Math.PI * 0.08 + (i / hillCount) * Math.PI * 0.78;
      }
      const baseRadius = circuitId === 'spa' ? 430 : circuitId === 'monaco' ? 425 : 530;
      const dist = baseRadius + rand() * 230;
      const hx = cx + Math.cos(angle) * dist;
      const hz = cz + Math.sin(angle) * dist;

      // Ensure zero overlap with track (accounts for up to ~200m hill skirt radius)
      if (minDistSqToTrack(hx, hz, samples, 6) < 245 * 245) continue;

      const rad = 145 + rand() * 155;
      const h =
        circuitId === 'spa'
          ? 65 + rand() * 72
          : circuitId === 'monaco'
            ? 82 + rand() * 78
            : 38 + rand() * 48;

      instDummy.position.set(hx, -14, hz);
      instDummy.scale.set(rad, h, rad * (0.72 + rand() * 0.55));
      instDummy.rotation.set(0, rand() * Math.PI * 2, 0);
      instDummy.updateMatrix();
      hillsInst.setMatrixAt(placed, instDummy.matrix);

      if (circuitId === 'monaco') {
        tint.setHSL(0.1 + rand() * 0.04, 0.14, 0.42 + rand() * 0.12);
      } else if (circuitId === 'spa') {
        tint.setHSL(0.33 + (rand() - 0.5) * 0.04, 0.32, 0.16 + rand() * 0.07);
      } else {
        tint.setHSL(0.31 + (rand() - 0.5) * 0.04, 0.26, 0.21 + rand() * 0.07);
      }
      hillsInst.setColorAt(placed, tint);
      placed++;
    }
    hillsInst.count = placed;
    hillsInst.computeBoundingSphere();
    if (hillsInst.instanceColor) hillsInst.instanceColor.needsUpdate = true;
    trackGroup.add(hillsInst);
  }

  // =========================================================================
  // 2. TRACK RIBBONS: RUNOFF SHOULDER, GRAVEL TRAPS, ASPHALT, CURBS & GRID
  // =========================================================================
  const buildRibbon = (
    offsetLeftFn: (i: number) => number,
    offsetRightFn: (i: number) => number,
    yBias: number,
    uvRepeatY: number
  ) => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      const lOff = offsetLeftFn(i % n);
      const rOff = offsetRightFn(i % n);
      positions.push(
        s.pos.x + s.right.x * lOff + s.up.x * yBias,
        s.pos.y + s.right.y * lOff + s.up.y * yBias,
        s.pos.z + s.right.z * lOff + s.up.z * yBias,
        s.pos.x + s.right.x * rOff + s.up.x * yBias,
        s.pos.y + s.right.y * rOff + s.up.y * yBias,
        s.pos.z + s.right.z * rOff + s.up.z * yBias
      );
      const vCoord = (i / n) * uvRepeatY;
      uvs.push(0, vCoord, 1, vCoord);
      if (i < n) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  // Sculpted embankment skirt beneath track so elevated Spa/Monaco roads sit solidly on earth/stone
  {
    const skirtPos: number[] = [];
    const skirtIdx: number[] = [];
    let v = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const s0 = samples[i];
        const s1 = samples[(i + 1) % n];
        const topOff0 = side * (s0.width * 0.5 + 5.6);
        const topOff1 = side * (s1.width * 0.5 + 5.6);
        const botOff0 = side * (s0.width * 0.5 + 14.5);
        const botOff1 = side * (s1.width * 0.5 + 14.5);
        const dropY = circuitId === 'spa' ? -14 : -6.5;

        skirtPos.push(
          s0.pos.x + s0.right.x * topOff0, s0.pos.y - 0.1, s0.pos.z + s0.right.z * topOff0,
          s0.pos.x + s0.right.x * botOff0, s0.pos.y + dropY, s0.pos.z + s0.right.z * botOff0,
          s1.pos.x + s1.right.x * topOff1, s1.pos.y - 0.1, s1.pos.z + s1.right.z * topOff1,
          s1.pos.x + s1.right.x * botOff1, s1.pos.y + dropY, s1.pos.z + s1.right.z * botOff1
        );
        if (side === 1) {
          skirtIdx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        } else {
          skirtIdx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
        }
        v += 4;
      }
    }
    const skirtGeo = track(new THREE.BufferGeometry());
    skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
    skirtGeo.setIndex(skirtIdx);
    skirtGeo.computeVertexNormals();
    const skirtMat = track(
      new THREE.MeshStandardMaterial({
        color: isHarbor ? '#4a4e57' : '#3d4c36',
        roughness: 0.94,
        metalness: 0.02,
      })
    );
    trackGroup.add(new THREE.Mesh(skirtGeo, skirtMat));
  }

  // Runoff Apron (Gravel/Green Turf for permanent circuits, Clean Concrete/Urban Apron for street circuits)
  const shoulderGeo = buildRibbon(
    (i) => -(samples[i].width * 0.5 + 6.0),
    (i) => samples[i].width * 0.5 + 6.0,
    -0.05,
    Math.round(spline.totalLength / 26)
  );
  const shoulderMat = track(
    new THREE.MeshStandardMaterial({
      color: isHarbor ? '#353a45' : '#ffffff',
      map: isHarbor ? null : circuitTextures.gravelMap,
      roughness: 0.92,
      metalness: 0.04,
    })
  );
  const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulderMesh.receiveShadow = true;
  trackGroup.add(shoulderMesh);

  // Main Racing Asphalt Surface
  const asphaltGeo = buildRibbon(
    (i) => -samples[i].width * 0.5,
    (i) => samples[i].width * 0.5,
    0.01,
    Math.round(spline.totalLength / 18)
  );
  const asphaltMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: baseTextures.asphaltMap,
      bumpMap: baseTextures.asphaltBump,
      bumpScale: 0.04,
      roughness: 0.82,
      metalness: 0.06,
    })
  );
  const asphaltMesh = new THREE.Mesh(asphaltGeo, asphaltMat);
  asphaltMesh.receiveShadow = true;
  trackGroup.add(asphaltMesh);

  // 3D Apex Curbs (Iconic Red/Yellow for Spa, Red/White for all other FIA venues!)
  const curbMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: circuitId === 'spa' ? circuitTextures.spaCurbMap : baseTextures.curbMap,
      roughness: 0.62,
      metalness: 0.04,
    })
  );
  const buildCurbSide = (side: -1 | 1) => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vIdx = 0;
    for (let i = 0; i < n; i++) {
      const s0 = samples[i];
      const s1 = samples[(i + 1) % n];
      const active = side === -1 ? s0.curbLeft : s0.curbRight;
      if (!active) continue;
      const inner0 = side * (s0.width * 0.5 - 0.16);
      const outer0 = side * (s0.width * 0.5 + 1.25);
      const inner1 = side * (s1.width * 0.5 - 0.16);
      const outer1 = side * (s1.width * 0.5 + 1.25);

      const pts = [
        [s0, inner0, 0.05],
        [s0, outer0, 0.14],
        [s1, inner1, 0.05],
        [s1, outer1, 0.14],
      ] as const;

      for (const [sp, off, h] of pts) {
        positions.push(
          sp.pos.x + sp.right.x * off + sp.up.x * h,
          sp.pos.y + sp.right.y * off + sp.up.y * h,
          sp.pos.z + sp.right.z * off + sp.up.z * h
        );
      }
      const v0 = (i % 4) * 0.25;
      const v1 = v0 + 0.5;
      uvs.push(0, v0, 1, v0, 0, v1, 1, v1);

      if (side === 1) {
        indices.push(vIdx, vIdx + 1, vIdx + 2, vIdx + 1, vIdx + 3, vIdx + 2);
      } else {
        indices.push(vIdx, vIdx + 2, vIdx + 1, vIdx + 1, vIdx + 2, vIdx + 3);
      }
      vIdx += 4;
    }
    if (vIdx === 0) return;
    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, curbMat);
    mesh.receiveShadow = true;
    trackGroup.add(mesh);
  };
  buildCurbSide(-1);
  buildCurbSide(1);

  // Dynamic Color-Coded 3D Racing Line
  let racingLineMesh: THREE.Mesh;
  {
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const c = new THREE.Color();

    for (let i = 0; i <= n; i++) {
      const s = samples[i % n];
      const nextS = samples[(i + 5) % n];
      const decelNeed = s.recommendedSpeedMs - nextS.recommendedSpeedMs;
      if (decelNeed > 5.5 || s.recommendedSpeedMs < 38) c.set('#ef4444');
      else if (decelNeed > 1.5 || s.recommendedSpeedMs < 62) c.set('#facc15');
      else c.set('#22c55e');

      const lat = s.racingLineOffset;
      for (const w of [-0.55, 0.55]) {
        positions.push(
          s.pos.x + s.right.x * (lat + w) + s.up.x * 0.06,
          s.pos.y + s.right.y * (lat + w) + s.up.y * 0.06,
          s.pos.z + s.right.z * (lat + w) + s.up.z * 0.06
        );
        colors.push(c.r, c.g, c.b);
      }
      if (i < n) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const rlGeo = track(new THREE.BufferGeometry());
    rlGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    rlGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    rlGeo.setIndex(indices);
    const rlMat = track(
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    racingLineMesh = new THREE.Mesh(rlGeo, rlMat);
    trackGroup.add(racingLineMesh);
  }

  // Painted Staggered 20-Car FIA Starting Grid Boxes (InstancedMesh -> 2 draw calls!)
  {
    const gridBarGeo = track(new THREE.PlaneGeometry(2.6, 0.18));
    gridBarGeo.rotateX(-Math.PI / 2);
    const gridSideGeo = track(new THREE.PlaneGeometry(0.18, 2.2));
    gridSideGeo.rotateX(-Math.PI / 2);
    const gridMat = track(
      new THREE.MeshBasicMaterial({
        color: '#e2e8f0',
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    const frontBars = new THREE.InstancedMesh(gridBarGeo, gridMat, 20);
    const sideBars = new THREE.InstancedMesh(gridSideGeo, gridMat, 40);

    for (let p = 0; p < 20; p++) {
      const sDist = spline.totalLength - 10 - p * 8.0;
      const sp = spline.sampleAtS(sDist);
      const lat = p % 2 === 0 ? -2.75 : 2.75;
      const yaw = Math.atan2(sp.tangent.x, sp.tangent.z);
      const bx = sp.pos.x + sp.right.x * lat;
      const by = sp.pos.y + 0.045;
      const bz = sp.pos.z + sp.right.z * lat;

      instDummy.scale.set(1, 1, 1);
      instDummy.rotation.set(0, yaw, 0);
      instDummy.position.set(bx + sp.tangent.x * 1.1, by, bz + sp.tangent.z * 1.1);
      instDummy.updateMatrix();
      frontBars.setMatrixAt(p, instDummy.matrix);

      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const sx = sideIdx === 0 ? -1.25 : 1.25;
        instDummy.position.set(bx + sp.right.x * sx, by, bz + sp.right.z * sx);
        instDummy.updateMatrix();
        sideBars.setMatrixAt(p * 2 + sideIdx, instDummy.matrix);
      }
    }
    frontBars.computeBoundingSphere();
    sideBars.computeBoundingSphere();
    trackGroup.add(frontBars, sideBars);
  }

  // =========================================================================
  // 3. FIA TRACKSIDE SAFETY: SPONSOR BARRIERS, CATCH FENCING & TIRE STACKS
  // =========================================================================
  const barrierMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: circuitTextures.barrierSponsorMap,
      roughness: 0.52,
      metalness: 0.16,
      side: THREE.DoubleSide,
    })
  );
  const catchFenceMat = track(
    new THREE.MeshStandardMaterial({
      color: '#d4dce6',
      map: circuitTextures.catchFenceMap,
      alphaTest: 0.35,
      roughness: 0.42,
      metalness: 0.65,
      side: THREE.DoubleSide,
    })
  );
  const steelPostMat = track(
    new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.72, roughness: 0.36 })
  );

  const fencePostMatrices: THREE.Matrix4[] = [];
  const tireStackTransforms: { x: number; y: number; z: number; yaw: number }[] = [];

  const buildSafetySide = (side: -1 | 1) => {
    const wallPos: number[] = [];
    const wallUv: number[] = [];
    const wallIdx: number[] = [];
    const fencePos: number[] = [];
    const fenceUv: number[] = [];
    const fenceIdx: number[] = [];
    let wv = 0;
    let fv = 0;
    let accumLen = 0;

    for (let i = 0; i < n; i++) {
      const s0 = samples[i];
      const s1 = samples[(i + 1) % n];
      const segLen = Math.hypot(s1.pos.x - s0.pos.x, s1.pos.z - s0.pos.z);

      // Leave clean opening on Pit side during pit window
      if (side === spline.pitLane.side && spline.isInPitWindow(s0.t)) {
        accumLen += segLen;
        continue;
      }

      const off0 = side * (s0.width * 0.5 + 5.2);
      const off1 = side * (s1.width * 0.5 + 5.2);
      const h = 1.32;
      const u0 = accumLen / 34;
      const u1 = (accumLen + segLen) / 34;

      wallPos.push(
        s0.pos.x + s0.right.x * off0, s0.pos.y - 0.05, s0.pos.z + s0.right.z * off0,
        s0.pos.x + s0.right.x * off0, s0.pos.y + h, s0.pos.z + s0.right.z * off0,
        s1.pos.x + s1.right.x * off1, s1.pos.y - 0.05, s1.pos.z + s1.right.z * off1,
        s1.pos.x + s1.right.x * off1, s1.pos.y + h, s1.pos.z + s1.right.z * off1
      );
      wallUv.push(u0, 0, u0, 1, u1, 0, u1, 1);
      wallIdx.push(wv, wv + 1, wv + 2, wv + 1, wv + 3, wv + 2);
      wv += 4;

      // FIA Debris Catch Fence above barriers (continuous on street circuits, straights & corners!)
      const needsFence = !s0.tunnel && (isHarbor || Math.abs(s0.curvature) > 0.0025 || s0.t < 0.14 || s0.t > 0.86);
      if (needsFence) {
        const fBot = h - 0.02;
        const fTop = h + 2.65;
        const fu0 = accumLen / 4.2;
        const fu1 = (accumLen + segLen) / 4.2;
        fencePos.push(
          s0.pos.x + s0.right.x * off0, s0.pos.y + fBot, s0.pos.z + s0.right.z * off0,
          s0.pos.x + s0.right.x * off0, s0.pos.y + fTop, s0.pos.z + s0.right.z * off0,
          s1.pos.x + s1.right.x * off1, s1.pos.y + fBot, s1.pos.z + s1.right.z * off1,
          s1.pos.x + s1.right.x * off1, s1.pos.y + fTop, s1.pos.z + s1.right.z * off1
        );
        fenceUv.push(fu0, 0, fu0, 1, fu1, 0, fu1, 1);
        fenceIdx.push(fv, fv + 1, fv + 2, fv + 1, fv + 3, fv + 2);
        fv += 4;

        if (i % 5 === 0) {
          const yaw = Math.atan2(s0.tangent.x, s0.tangent.z);
          instDummy.scale.set(1, 1, 1);
          instDummy.rotation.set(0, yaw, 0);
          instDummy.position.set(
            s0.pos.x + s0.right.x * (off0 + side * 0.12),
            s0.pos.y + 1.95,
            s0.pos.z + s0.right.z * (off0 + side * 0.12)
          );
          instDummy.updateMatrix();
          fencePostMatrices.push(instDummy.matrix.clone());
        }
      }

      // Stacked Rubber Tire Barriers at heavy corner outsides
      const isOuterCorner =
        !s0.tunnel &&
        ((side === -1 && s0.curvature > 0.0045) || (side === 1 && s0.curvature < -0.0045));
      if (isOuterCorner && i % 3 === 0) {
        const yaw = Math.atan2(s0.tangent.x, s0.tangent.z);
        tireStackTransforms.push({
          x: s0.pos.x + s0.right.x * (off0 - side * 0.72),
          y: s0.pos.y,
          z: s0.pos.z + s0.right.z * (off0 - side * 0.72),
          yaw,
        });
      }

      accumLen += segLen;
    }

    if (wv > 0) {
      const geo = track(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
      geo.setIndex(wallIdx);
      geo.computeVertexNormals();
      trackGroup.add(new THREE.Mesh(geo, barrierMat));
    }
    if (fv > 0) {
      const fGeo = track(new THREE.BufferGeometry());
      fGeo.setAttribute('position', new THREE.Float32BufferAttribute(fencePos, 3));
      fGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fenceUv, 2));
      fGeo.setIndex(fenceIdx);
      fGeo.computeVertexNormals();
      trackGroup.add(new THREE.Mesh(fGeo, catchFenceMat));
    }
  };
  buildSafetySide(-1);
  buildSafetySide(1);

  if (fencePostMatrices.length > 0) {
    const fPostGeo = track(new THREE.BoxGeometry(0.14, 3.9, 0.14));
    const fPostInst = new THREE.InstancedMesh(fPostGeo, steelPostMat, fencePostMatrices.length);
    fencePostMatrices.forEach((m, idx) => fPostInst.setMatrixAt(idx, m));
    fPostInst.computeBoundingSphere();
    trackGroup.add(fPostInst);
  }

  // Stacked Tire Barrier Rows (InstancedMesh -> 2 draw calls for hundreds of tires!)
  if (tireStackTransforms.length > 0) {
    const tireGeo = track(new THREE.CylinderGeometry(0.46, 0.46, 1.12, 10));
    const tireMat = track(new THREE.MeshStandardMaterial({ color: '#181a1f', roughness: 0.9, metalness: 0.04 }));
    const bandGeo = track(new THREE.BoxGeometry(0.16, 0.95, 1.05));
    const bandMat = track(new THREE.MeshStandardMaterial({ color: '#e10600', roughness: 0.45 }));

    const tInst = new THREE.InstancedMesh(tireGeo, tireMat, tireStackTransforms.length);
    const bInst = new THREE.InstancedMesh(bandGeo, bandMat, tireStackTransforms.length);

    tireStackTransforms.forEach((t, idx) => {
      instDummy.scale.set(1, 1, 1);
      instDummy.rotation.set(0, t.yaw, 0);
      instDummy.position.set(t.x, t.y + 0.56, t.z);
      instDummy.updateMatrix();
      tInst.setMatrixAt(idx, instDummy.matrix);

      instDummy.position.set(t.x, t.y + 0.58, t.z);
      instDummy.updateMatrix();
      bInst.setMatrixAt(idx, instDummy.matrix);
    });
    tInst.computeBoundingSphere();
    bInst.computeBoundingSphere();
    trackGroup.add(tInst, bInst);
  }

  // =========================================================================
  // 4. AUTOMATIC 150m / 100m / 50m FIA BRAKING MARKER BOARDS BEFORE CORNERS
  // =========================================================================
  {
    const brakeBoardGeo = track(new THREE.BoxGeometry(1.5, 0.82, 0.12));
    const bPostGeo = track(new THREE.BoxGeometry(0.12, 1.6, 0.12));
    const boardMats: Record<150 | 100 | 50, THREE.MeshStandardMaterial> = {
      150: track(new THREE.MeshStandardMaterial({ color: '#ffffff', map: circuitTextures.brakeBoardMaps[150], roughness: 0.4 })),
      100: track(new THREE.MeshStandardMaterial({ color: '#ffffff', map: circuitTextures.brakeBoardMaps[100], roughness: 0.4 })),
      50: track(new THREE.MeshStandardMaterial({ color: '#ffffff', map: circuitTextures.brakeBoardMaps[50], roughness: 0.4 })),
    };

    const heavyZones: number[] = [];
    for (let i = 10; i < n - 10; i += 4) {
      const sPrev = samples[(i - 4 + n) % n];
      const sCurr = samples[i];
      if (sPrev.recommendedSpeedMs - sCurr.recommendedSpeedMs > 7.5 && !sCurr.tunnel) {
        if (heavyZones.length === 0 || i - heavyZones[heavyZones.length - 1] > 42) {
          heavyZones.push(i);
        }
      }
    }

    const stepMeters = spline.totalLength / n;
    for (const zIdx of heavyZones.slice(0, 6)) {
      const cornerCurv = samples[zIdx].curvature;
      const side = cornerCurv >= 0 ? -1 : 1; // Place on outside of braking zone
      for (const distM of [150, 100, 50] as const) {
        const backSteps = Math.round(distM / stepMeters);
        const sp = samples[(zIdx - backSteps + n) % n];
        if (sp.tunnel || spline.isInPitWindow(sp.t)) continue;
        const off = side * (sp.width * 0.5 + 4.3);
        const yaw = Math.atan2(sp.tangent.x, sp.tangent.z);

        const group = new THREE.Group();
        group.position.set(sp.pos.x + sp.right.x * off, sp.pos.y, sp.pos.z + sp.right.z * off);
        group.rotation.y = yaw;

        const post = new THREE.Mesh(bPostGeo, steelPostMat);
        post.position.y = 0.8;
        const board = new THREE.Mesh(brakeBoardGeo, boardMats[distM]);
        board.position.y = 1.65;
        group.add(post, board);
        trackGroup.add(group);
      }
    }
  }

  // =========================================================================
  // 5. ARCHITECTURAL START/FINISH GANTRY, FIA TIMING TOWER & SPONSOR BRIDGES
  // =========================================================================
  const darkSteelMat = track(new THREE.MeshStandardMaterial({ color: '#181c24', roughness: 0.38, metalness: 0.78 }));
  const silverTrussMat = track(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.35, metalness: 0.82 }));
  const redAccentMat = track(new THREE.MeshStandardMaterial({ color: '#e10600', roughness: 0.32, metalness: 0.28 }));
  const bannerMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: circuitTextures.gantryBannerMap,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: circuitTextures.gantryBannerMap,
      emissiveIntensity: isNightLike ? 0.65 : 0.16,
      roughness: 0.4,
    })
  );

  // Start / Finish Architectural Bridge + 5 Twin-Hooded FIA Start Lights + Timing Tower
  {
    const sf = spline.sampleAtS(4);
    const yaw = Math.atan2(sf.tangent.x, sf.tangent.z);
    const gantry = new THREE.Group();
    gantry.position.set(sf.pos.x, sf.pos.y, sf.pos.z);
    gantry.rotation.y = yaw;

    const span = sf.width + 7.5;
    // Sculpted Twin Lattice Towers on each side
    for (const side of [-1, 1]) {
      const px = side * (span * 0.5);
      const baseFoot = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 1.2, 2.4)), darkSteelMat);
      baseFoot.position.set(px, 0.6, 0);
      const colF = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 9.6, 0.45)), darkSteelMat);
      colF.position.set(px, 4.8, 0.7);
      const colB = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 9.6, 0.45)), darkSteelMat);
      colB.position.set(px, 4.8, -0.7);
      const brace = new THREE.Mesh(track(new THREE.BoxGeometry(0.35, 8.6, 1.5)), silverTrussMat);
      brace.position.set(px, 4.8, 0);
      gantry.add(baseFoot, colF, colB, brace);
    }

    // Upper Skybridge Deck & Illuminated Sponsor Fascia
    const mainBeam = new THREE.Mesh(track(new THREE.BoxGeometry(span + 2.2, 1.9, 2.2)), darkSteelMat);
    mainBeam.position.set(0, 8.8, 0);
    const fasciaFront = new THREE.Mesh(track(new THREE.PlaneGeometry(span + 1.6, 1.65)), bannerMat);
    fasciaFront.position.set(0, 8.8, 1.13);
    const fasciaBack = new THREE.Mesh(track(new THREE.PlaneGeometry(span + 1.6, 1.65)), bannerMat);
    fasciaBack.position.set(0, 8.8, -1.13);
    fasciaBack.rotation.y = Math.PI;
    const crownBar = new THREE.Mesh(track(new THREE.BoxGeometry(span + 2.5, 0.3, 2.35)), redAccentMat);
    crownBar.position.set(0, 9.85, 0);
    gantry.add(mainBeam, fasciaFront, fasciaBack, crownBar);

    // 5 Authentic FIA Twin-Bulb Red Start Light Pods with Glare Hoods
    const bulbGeo = track(new THREE.SphereGeometry(0.24, 12, 10));
    const podGeo = track(new THREE.BoxGeometry(0.78, 1.55, 0.65));
    const hoodGeo = track(new THREE.BoxGeometry(0.84, 0.14, 0.42));
    for (let i = 0; i < 5; i++) {
      const lx = (i - 2) * 1.65;
      const pod = new THREE.Mesh(podGeo, darkSteelMat);
      pod.position.set(lx, 6.85, 0.45);
      const hood = new THREE.Mesh(hoodGeo, darkSteelMat);
      hood.position.set(lx, 7.55, 0.78);
      gantry.add(pod, hood);

      const bulbMat = track(
        new THREE.MeshStandardMaterial({
          color: '#260808',
          emissive: new THREE.Color('#ff1100'),
          emissiveIntensity: 0.05,
          roughness: 0.18,
        })
      );
      startLightBulbs.push(bulbMat);

      for (const dy of [-0.3, 0.3]) {
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.set(lx, 6.85 + dy, 0.78);
        gantry.add(bulb);
      }
    }

    // Iconic Illuminated FIA Position Timing Tower beside Main Straight (faces both sides + oncoming grid!)
    const towerX = -(span * 0.5 + 4.4);
    const towerBase = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 1.8, 2.6)), darkSteelMat);
    towerBase.position.set(towerX, 0.9, -2.5);
    const towerBody = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 18.5, 2.1)), darkSteelMat);
    towerBody.position.set(towerX, 10.6, -2.5);
    const towerScreenMat = track(
      new THREE.MeshStandardMaterial({
        color: '#0f172a',
        emissive: new THREE.Color('#38bdf8'),
        emissiveIntensity: isNightLike ? 1.3 : 0.72,
        roughness: 0.25,
      })
    );
    const towerStripF = new THREE.Mesh(track(new THREE.BoxGeometry(1.55, 16.2, 0.14)), towerScreenMat);
    towerStripF.position.set(towerX, 10.8, -1.42);
    const towerStripB = new THREE.Mesh(track(new THREE.BoxGeometry(1.55, 16.2, 0.14)), towerScreenMat);
    towerStripB.position.set(towerX, 10.8, -3.58);
    const towerCap = new THREE.Mesh(track(new THREE.BoxGeometry(2.5, 1.3, 2.5)), redAccentMat);
    towerCap.position.set(towerX, 20.2, -2.5);
    gantry.add(towerBase, towerBody, towerStripF, towerStripB, towerCap);

    trackGroup.add(gantry);

    // Authentic Checkered Start / Finish Line Decal
    const sfLine = new THREE.Mesh(
      track(new THREE.PlaneGeometry(sf.width, 2.2)),
      track(
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          map: circuitTextures.startFinishMap,
          roughness: 0.72,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })
      )
    );
    sfLine.rotation.x = -Math.PI / 2;
    sfLine.rotation.z = -yaw;
    sfLine.position.set(sf.pos.x, sf.pos.y + 0.04, sf.pos.z);
    trackGroup.add(sfLine);
  }

  // 3 Overhead FIA Sponsor Bridge Arches at Iconic Track Sectors
  {
    const bridgeFracs = [0.24, 0.54, 0.79];
    for (const frac of bridgeFracs) {
      const s = spline.sampleAtS(frac * spline.totalLength);
      if (s.tunnel) continue;
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      const span = s.width + 10.5;

      const bridge = new THREE.Group();
      bridge.position.set(s.pos.x, s.pos.y, s.pos.z);
      bridge.rotation.y = yaw;

      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.85, 8.8, 1.6)), darkSteelMat);
        leg.position.set(side * (span * 0.5), 4.4, 0);
        const cap = new THREE.Mesh(track(new THREE.BoxGeometry(1.25, 0.5, 2.0)), redAccentMat);
        cap.position.set(side * (span * 0.5), 8.7, 0);
        bridge.add(leg, cap);
      }
      const deck = new THREE.Mesh(track(new THREE.BoxGeometry(span + 1.4, 1.75, 2.0)), darkSteelMat);
      deck.position.set(0, 8.6, 0);
      const f1 = new THREE.Mesh(track(new THREE.PlaneGeometry(span + 0.6, 1.5)), bannerMat);
      f1.position.set(0, 8.6, 1.03);
      const f2 = new THREE.Mesh(track(new THREE.PlaneGeometry(span + 0.6, 1.5)), bannerMat);
      f2.position.set(0, 8.6, -1.03);
      f2.rotation.y = Math.PI;

      bridge.add(deck, f1, f2);
      trackGroup.add(bridge);
    }
  }

  // =========================================================================
  // 6. FLAGSHIP 2-STORY F1 PIT BUILDING, PADDOCK CLUB & PIT WALL STANDS
  // =========================================================================
  let pitCrewGroup: THREE.Group;
  {
    const pitBoxSample = spline.sampleAtS(spline.pitLane.boxS * spline.totalLength);
    const yaw = Math.atan2(pitBoxSample.tangent.x, pitBoxSample.tangent.z);
    const pitOff = spline.pitLane.side * spline.pitLane.lateralOffset;
    const garageSideX = -spline.pitLane.side; // Local +X is -right when rotation.y = atan2(tx, tz)

    const pitGroup = new THREE.Group();
    pitGroup.position.set(
      pitBoxSample.pos.x + pitBoxSample.right.x * pitOff,
      pitBoxSample.pos.y,
      pitBoxSample.pos.z + pitBoxSample.right.z * pitOff
    );
    pitGroup.rotation.y = yaw;

    // Pit lane concrete apron
    const pitPad = new THREE.Mesh(
      track(new THREE.BoxGeometry(9.2, 0.08, 128)),
      track(new THREE.MeshStandardMaterial({ color: '#242830', roughness: 0.84 }))
    );
    pitPad.position.set(0, 0.02, 0);
    pitGroup.add(pitPad);

    // 2-Story Architectural Pit Garage & Glass F1 Paddock Club Building
    const pitFacadeMat = track(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: circuitTextures.pitGarageMap,
        emissive: new THREE.Color('#fff7ed'),
        emissiveMap: circuitTextures.pitGarageMap,
        emissiveIntensity: isNightLike ? 0.52 : 0.14,
        roughness: 0.45,
        metalness: 0.25,
      })
    );
    const garageRoofMat = track(new THREE.MeshStandardMaterial({ color: '#d4d8e0', roughness: 0.42, metalness: 0.35 }));
    const glassMat = track(
      new THREE.MeshStandardMaterial({
        color: '#0f2744',
        roughness: 0.12,
        metalness: 0.78,
        emissive: new THREE.Color('#38bdf8'),
        emissiveIntensity: isNightLike ? 0.35 : 0.08,
      })
    );

    const gx = garageSideX * 10.6;
    const garageCore = new THREE.Mesh(track(new THREE.BoxGeometry(11.5, 11.2, 108)), pitFacadeMat);
    garageCore.position.set(gx, 5.6, 0);

    // Cantilevered upper Paddock Club balcony overhang
    const overhang = new THREE.Mesh(track(new THREE.BoxGeometry(15.2, 0.75, 112)), garageRoofMat);
    overhang.position.set(gx - garageSideX * 1.4, 11.4, 0);
    const roofTrim = new THREE.Mesh(track(new THREE.BoxGeometry(15.4, 0.35, 112)), redAccentMat);
    roofTrim.position.set(gx - garageSideX * 1.4, 11.88, 0);

    // Upper Race Control Glass Tower on Pit Building Roof
    const rcBase = new THREE.Mesh(track(new THREE.BoxGeometry(8.5, 4.4, 24)), darkSteelMat);
    rcBase.position.set(gx, 13.8, 12);
    const rcGlass = new THREE.Mesh(track(new THREE.BoxGeometry(9.0, 2.6, 22)), glassMat);
    rcGlass.position.set(gx - garageSideX * 0.2, 14.1, 12);
    const rcRoof = new THREE.Mesh(track(new THREE.BoxGeometry(10.2, 0.45, 25.5)), garageRoofMat);
    rcRoof.position.set(gx, 16.2, 12);

    // Pit Wall Control Stands (between track and pit lane) with glowing telemetry screens
    const wallSideX = -garageSideX * 4.7;
    const pitDivider = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 1.25, 104)), darkSteelMat);
    pitDivider.position.set(wallSideX, 0.62, 0);
    const pitWallCanopy = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.18, 42)), silverTrussMat);
    pitWallCanopy.position.set(wallSideX, 3.1, 0);
    const screenGlowMat = track(
      new THREE.MeshStandardMaterial({
        color: '#0f172a',
        emissive: new THREE.Color('#22d3ee'),
        emissiveIntensity: 1.4,
        roughness: 0.2,
      })
    );
    for (let sIdx = -2; sIdx <= 2; sIdx++) {
      const stand = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 1.35, 4.2)), darkSteelMat);
      stand.position.set(wallSideX, 1.65, sIdx * 8.2);
      const mon = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.48, 3.4)), screenGlowMat);
      mon.position.set(wallSideX + garageSideX * 0.48, 2.1, sIdx * 8.2);
      pitGroup.add(stand, mon);
    }

    pitGroup.add(garageCore, overhang, roofTrim, rcBase, rcGlass, rcRoof, pitDivider, pitWallCanopy);

    // Animated Pit Crew Mechanics waiting around Pit Box
    pitCrewGroup = new THREE.Group();
    const crewMat = track(new THREE.MeshStandardMaterial({ color: '#e10600', roughness: 0.5 }));
    const crewHelmetMat = track(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.2 }));
    const crewPositions = [
      [-1.9, 1.6], [1.9, 1.6], [-1.9, -1.6], [1.9, -1.6], [0, 3.2], [0, -3.1],
    ];
    const torsoGeo = track(new THREE.CylinderGeometry(0.24, 0.28, 1.15, 8));
    const headGeo = track(new THREE.SphereGeometry(0.18, 8, 8));
    for (const [cx, cz] of crewPositions) {
      const mech = new THREE.Group();
      const body = new THREE.Mesh(torsoGeo, crewMat);
      body.position.y = 0.62;
      const head = new THREE.Mesh(headGeo, crewHelmetMat);
      head.position.y = 1.38;
      mech.add(body, head);
      mech.position.set(cx, 0, cz);
      pitCrewGroup.add(mech);
    }
    pitGroup.add(pitCrewGroup);
    trackGroup.add(pitGroup);
  }

  // =========================================================================
  // 7. MULTI-TIERED SPECTATOR GRANDSTANDS WITH CANTILEVERED CANOPY ROOFS
  // =========================================================================
  {
    const crowdMat = track(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: circuitTextures.crowdMap,
        roughness: 0.85,
      })
    );
    const concreteMat = track(new THREE.MeshStandardMaterial({ color: '#333a47', roughness: 0.82 }));
    const canopyMat = track(new THREE.MeshStandardMaterial({ color: '#eef2f6', roughness: 0.42, metalness: 0.18 }));

    const standFracs = [0.015, 0.065, 0.16, 0.34, 0.58, 0.78, 0.90];
    for (const frac of standFracs) {
      const s = spline.sampleAtS(frac * spline.totalLength);
      if (s.tunnel) continue;
      // Place opposite pit lane on main straight, otherwise on outer/visible flank
      const side = frac < 0.12 || frac > 0.86 ? -spline.pitLane.side : s.curvature >= 0 ? -1 : 1;
      const off = side * (s.width * 0.5 + 18.5);
      const gx = s.pos.x + s.right.x * off;
      const gz = s.pos.z + s.right.z * off;

      // Guarantee grandstand never clips another segment of the circuit!
      if (minDistSqToTrack(gx, gz, samples, 4) < 15 * 15) continue;

      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      const stand = new THREE.Group();
      stand.position.set(gx, s.pos.y, gz);
      stand.rotation.y = yaw;
      // Rotate so sloped seating always faces the track!
      // Local +X points to -right; if side === -1 (left of track), track is at +right (-X), so face -X -> flip Y by PI when side === 1
      if (side === -1) stand.rotation.y += Math.PI;

      const lenZ = 48;
      // 1. Concrete podium foundation
      const base = new THREE.Mesh(track(new THREE.BoxGeometry(12.5, 2.2, lenZ)), concreteMat);
      base.position.set(0, 1.1, 0);

      // 2. Angled multi-tier packed spectator seating deck (facing +X toward track)
      const tierDeck = new THREE.Mesh(track(new THREE.PlaneGeometry(lenZ - 1.2, 13.5)), crowdMat);
      tierDeck.rotation.y = Math.PI / 2;
      tierDeck.rotation.order = 'YXZ';
      tierDeck.rotation.x = -0.62; // Sloped stadium seating angle facing track
      tierDeck.position.set(0.4, 5.8, 0);

      // 3. Rear structural wall + VIP glass box
      const backWall = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 11.4, lenZ)), concreteMat);
      backWall.position.set(-5.2, 5.7, 0);
      const frontFascia = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 1.4, lenZ)), redAccentMat);
      frontFascia.position.set(6.1, 1.9, 0);

      // 4. Cantilevered Stadium Tensile Canopy Roof + Steel A-Frame Ribs
      const roof = new THREE.Mesh(track(new THREE.BoxGeometry(15.2, 0.45, lenZ + 2)), canopyMat);
      roof.position.set(0.8, 12.2, 0);
      roof.rotation.z = 0.14;

      const ribGeo = track(new THREE.BoxGeometry(14.5, 0.35, 0.35));
      for (let r = -2; r <= 2; r++) {
        const rib = new THREE.Mesh(ribGeo, silverTrussMat);
        rib.position.set(0.6, 11.85, r * 10.5);
        rib.rotation.z = 0.14;
        stand.add(rib);
      }

      stand.add(base, tierDeck, backWall, frontFascia, roof);
      trackGroup.add(stand);
    }
  }

  // =========================================================================
  // 8. FIA MARSHAL LED BOARDS & ARTICULATED STADIUM FLOODLIGHT TOWERS
  // =========================================================================
  const marshalBoardMat = track(
    new THREE.MeshStandardMaterial({
      color: '#090b10',
      emissive: new THREE.Color('#22c55e'),
      emissiveIntensity: 1.6,
      roughness: 0.3,
    })
  );
  {
    const boardGeo = track(new THREE.BoxGeometry(2.3, 1.4, 0.25));
    const postGeo = track(new THREE.CylinderGeometry(0.12, 0.15, 3.3, 6));
    const marshalIndices: number[] = [];
    for (let i = 20; i < n; i += 44) marshalIndices.push(i);
    if (marshalIndices.length > 0) {
      const mPosts = new THREE.InstancedMesh(postGeo, steelPostMat, marshalIndices.length);
      const mBoards = new THREE.InstancedMesh(boardGeo, marshalBoardMat, marshalIndices.length);
      marshalIndices.forEach((idx, k) => {
        const s = samples[idx];
        const side = idx % 88 === 20 ? -1 : 1;
        const off = side * (s.width * 0.5 + 6.4);
        const yaw = Math.atan2(s.tangent.x, s.tangent.z);
        instDummy.scale.set(1, 1, 1);
        instDummy.rotation.set(0, yaw, 0);
        instDummy.position.set(s.pos.x + s.right.x * off, s.pos.y + 1.65, s.pos.z + s.right.z * off);
        instDummy.updateMatrix();
        mPosts.setMatrixAt(k, instDummy.matrix);

        instDummy.position.set(s.pos.x + s.right.x * off, s.pos.y + 3.25, s.pos.z + s.right.z * off);
        instDummy.updateMatrix();
        mBoards.setMatrixAt(k, instDummy.matrix);
      });
      mPosts.computeBoundingSphere();
      mBoards.computeBoundingSphere();
      trackGroup.add(mPosts, mBoards);
    }
  }

  // Articulated Stadium Floodlight Towers (Dense overhead arms on Singapore, spaced towers elsewhere)
  {
    const floodLightMat = track(
      new THREE.MeshStandardMaterial({
        color: '#f1f5f9',
        emissive: new THREE.Color(circuitId === 'singapore' ? '#e0f2fe' : '#fef3c7'),
        emissiveIntensity: 0.2,
      })
    );
    floodlightMats.push(floodLightMat);

    const stride = circuitId === 'singapore' ? 14 : 32;
    const floodIndices: number[] = [];
    for (let i = 0; i < n; i += stride) {
      if (!samples[i].tunnel) floodIndices.push(i);
    }

    if (floodIndices.length > 0) {
      const poleH = circuitId === 'singapore' ? 15.5 : 19.5;
      const poleGeo = track(new THREE.CylinderGeometry(0.18, 0.36, poleH, 6));
      const armGeo = track(new THREE.BoxGeometry(4.8, 0.28, 0.32));
      const headGeo = track(new THREE.BoxGeometry(3.8, 0.55, 1.05));

      const fPoles = new THREE.InstancedMesh(poleGeo, steelPostMat, floodIndices.length);
      const fArms = new THREE.InstancedMesh(armGeo, silverTrussMat, floodIndices.length);
      const fHeads = new THREE.InstancedMesh(headGeo, floodLightMat, floodIndices.length);

      floodIndices.forEach((idx, k) => {
        const s = samples[idx];
        const side = idx % (stride * 2) === 0 ? -1 : 1;
        const off = side * (s.width * 0.5 + 8.6);
        const yaw = Math.atan2(s.tangent.x, s.tangent.z);

        instDummy.scale.set(1, 1, 1);
        instDummy.rotation.set(0, 0, 0);
        instDummy.position.set(s.pos.x + s.right.x * off, s.pos.y + poleH * 0.5, s.pos.z + s.right.z * off);
        instDummy.updateMatrix();
        fPoles.setMatrixAt(k, instDummy.matrix);

        // Cantilevered horizontal luminaire arm reaching out over the circuit!
        const armOff = off - side * 2.1;
        instDummy.rotation.set(0, yaw, 0);
        instDummy.position.set(s.pos.x + s.right.x * armOff, s.pos.y + poleH - 0.1, s.pos.z + s.right.z * armOff);
        instDummy.updateMatrix();
        fArms.setMatrixAt(k, instDummy.matrix);

        const headOff = off - side * 3.8;
        instDummy.position.set(s.pos.x + s.right.x * headOff, s.pos.y + poleH - 0.45, s.pos.z + s.right.z * headOff);
        instDummy.updateMatrix();
        fHeads.setMatrixAt(k, instDummy.matrix);
      });
      fPoles.computeBoundingSphere();
      fArms.computeBoundingSphere();
      fHeads.computeBoundingSphere();
      trackGroup.add(fPoles, fArms, fHeads);
    }
  }

  // =========================================================================
  // 9. BESPOKE REAL-WORLD 3D CIRCUIT LANDMARKS & ARCHITECTURAL ENVIRONMENTS
  // =========================================================================
  const buildFerrisWheel = (
    wx: number,
    wy: number,
    wz: number,
    radius: number,
    rotY: number,
    rimColorHex: string
  ) => {
    const fwGroup = new THREE.Group();
    fwGroup.position.set(wx, wy, wz);
    fwGroup.rotation.y = rotY;

    const hubY = radius + 14;
    // Tall Steel A-Frame Support Legs
    const legGeo = track(new THREE.CylinderGeometry(0.9, 1.5, hubY * 1.12, 8));
    for (const lz of [-6.5, 6.5]) {
      for (const lx of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, silverTrussMat);
        leg.position.set(lx * radius * 0.24, hubY * 0.5, lz);
        leg.rotation.z = lx * 0.22;
        fwGroup.add(leg);
      }
    }
    const baseDeck = new THREE.Mesh(track(new THREE.BoxGeometry(radius * 0.8, 3.5, 18)), darkSteelMat);
    baseDeck.position.set(0, 1.75, 0);
    fwGroup.add(baseDeck);

    // Rotating Wheel Assembly
    const wheelRotor = new THREE.Group();
    wheelRotor.position.set(0, hubY, 0);

    const rimMat = track(
      new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: new THREE.Color(rimColorHex),
        emissiveIntensity: isNightLike ? 1.8 : 0.45,
        roughness: 0.28,
        metalness: 0.65,
      })
    );
    const outerRim = new THREE.Mesh(track(new THREE.TorusGeometry(radius, 0.85, 10, 48)), rimMat);
    const innerRim = new THREE.Mesh(track(new THREE.TorusGeometry(radius * 0.82, 0.55, 8, 42)), silverTrussMat);
    const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(3.2, 3.2, 13, 14)), darkSteelMat);
    hub.rotation.x = Math.PI / 2;
    wheelRotor.add(outerRim, innerRim, hub);

    // 20 Radial Steel Spokes & Illuminated Passenger Gondola Capsules
    const spokeGeo = track(new THREE.CylinderGeometry(0.22, 0.22, radius * 2, 6));
    const podGeo = track(new THREE.BoxGeometry(3.4, 2.8, 4.4));
    const podColors = ['#e10600', '#facc15', '#38bdf8', '#22c55e', '#f97316', '#f8fafc'];
    const podMats = podColors.map((hex) =>
      track(
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: new THREE.Color(hex),
          emissiveIntensity: isNightLike ? 0.85 : 0.12,
          roughness: 0.3,
          metalness: 0.3,
        })
      )
    );

    const spokeCount = 12;
    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI;
      const spoke = new THREE.Mesh(spokeGeo, silverTrussMat);
      spoke.rotation.z = a;
      wheelRotor.add(spoke);
    }

    const podCount = 24;
    for (let i = 0; i < podCount; i++) {
      const a = (i / podCount) * Math.PI * 2;
      const pod = new THREE.Mesh(podGeo, podMats[i % podMats.length]);
      pod.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
      wheelRotor.add(pod);
    }

    fwGroup.add(wheelRotor);
    trackGroup.add(fwGroup);
    animatedWheels.push(wheelRotor);
  };

  // Multi-Tier Realistic Foliage Helper (3-Part Layered Canopies — NO single-cone placeholders!)
  const addMultiTierForest = (
    count: number,
    style: 'monza_park' | 'spa_pine' | 'suzuka_mie' | 'monaco_palm',
    seed: number
  ) => {
    const rand = makeSeededRand(seed);
    const trunkMat = track(new THREE.MeshStandardMaterial({ color: '#4d3726', roughness: 0.94 }));
    const foliageMat = track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84 }));

    const isPalm = style === 'monaco_palm';
    const isPine = style === 'spa_pine';

    const trunkGeo = track(
      isPalm
        ? new THREE.CylinderGeometry(0.22, 0.42, 7.5, 7)
        : new THREE.CylinderGeometry(0.35, 0.58, 5.0, 6)
    );
    const lowerGeo = track(
      isPine
        ? new THREE.ConeGeometry(4.4, 8.2, 8)
        : isPalm
          ? new THREE.ConeGeometry(4.2, 1.8, 7)
          : new THREE.DodecahedronGeometry(3.8, 1)
    );
    const midGeo = track(
      isPine
        ? new THREE.ConeGeometry(3.4, 7.4, 8)
        : isPalm
          ? new THREE.ConeGeometry(3.3, 1.6, 7)
          : new THREE.DodecahedronGeometry(3.1, 1)
    );
    const topGeo = track(
      isPine
        ? new THREE.ConeGeometry(2.2, 6.0, 8)
        : isPalm
          ? new THREE.SphereGeometry(1.1, 7, 6)
          : new THREE.DodecahedronGeometry(2.2, 1)
    );

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const lowers = new THREE.InstancedMesh(lowerGeo, foliageMat, count);
    const mids = new THREE.InstancedMesh(midGeo, foliageMat, count);
    const tops = new THREE.InstancedMesh(topGeo, foliageMat, count);
    const tint = new THREE.Color();

    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 5) {
      attempts++;
      const s = samples[Math.floor(rand() * n)];
      if (s.tunnel) continue;
      const side = rand() < 0.5 ? -1 : 1;
      const dist = s.width * 0.5 + (isPalm ? 14 + rand() * 14 : 21 + rand() * 95);
      const tx = s.pos.x + s.right.x * side * dist;
      const tz = s.pos.z + s.right.z * side * dist;

      // Never clip track or pit lane!
      if (minDistSqToTrack(tx, tz, samples, 4) < (isPalm ? 13 * 13 : 20 * 20)) continue;

      const ty = nearestTrackY(tx, tz, samples, 6) - 0.8;
      const sc = 0.78 + rand() * 0.65;
      const ry = rand() * Math.PI * 2;

      instDummy.rotation.set(0, ry, 0);
      instDummy.scale.set(sc, sc, sc);
      instDummy.position.set(tx, ty + (isPalm ? 3.7 : 2.5) * sc, tz);
      instDummy.updateMatrix();
      trunks.setMatrixAt(placed, instDummy.matrix);

      if (isPine) {
        instDummy.position.set(tx, ty + 6.4 * sc, tz);
        instDummy.updateMatrix();
        lowers.setMatrixAt(placed, instDummy.matrix);

        instDummy.position.set(tx, ty + 10.6 * sc, tz);
        instDummy.rotation.y = ry + 0.5;
        instDummy.updateMatrix();
        mids.setMatrixAt(placed, instDummy.matrix);

        instDummy.position.set(tx, ty + 14.3 * sc, tz);
        instDummy.rotation.y = ry + 1.1;
        instDummy.updateMatrix();
        tops.setMatrixAt(placed, instDummy.matrix);

        tint.setHSL(0.35 + (rand() - 0.5) * 0.04, 0.42, 0.16 + rand() * 0.08);
      } else if (isPalm) {
        instDummy.position.set(tx, ty + 7.6 * sc, tz);
        instDummy.rotation.set(0.1, ry, 0.08);
        instDummy.updateMatrix();
        lowers.setMatrixAt(placed, instDummy.matrix);

        instDummy.position.set(tx, ty + 8.3 * sc, tz);
        instDummy.rotation.set(-0.08, ry + 1.1, -0.06);
        instDummy.updateMatrix();
        mids.setMatrixAt(placed, instDummy.matrix);

        instDummy.position.set(tx, ty + 7.4 * sc, tz);
        instDummy.rotation.set(0, 0, 0);
        instDummy.updateMatrix();
        tops.setMatrixAt(placed, instDummy.matrix);

        tint.setHSL(0.27 + (rand() - 0.5) * 0.04, 0.46, 0.26 + rand() * 0.08);
      } else {
        // Lush Multi-Cluster Broadleaf Oak / Suzuka Sakura-accented Trees
        instDummy.position.set(tx - 0.9 * sc, ty + 6.5 * sc, tz + 0.7 * sc);
        instDummy.updateMatrix();
        lowers.setMatrixAt(placed, instDummy.matrix);

        instDummy.position.set(tx + 1.1 * sc, ty + 8.2 * sc, tz - 0.8 * sc);
        instDummy.updateMatrix();
        mids.setMatrixAt(placed, instDummy.matrix);

        instDummy.position.set(tx, ty + 10.2 * sc, tz);
        instDummy.updateMatrix();
        tops.setMatrixAt(placed, instDummy.matrix);

        if (style === 'suzuka_mie' && rand() < 0.15) {
          // Subtle iconic Japanese Sakura blossom tree accents!
          tint.setHSL(0.96, 0.46, 0.68 + rand() * 0.08);
        } else if (style === 'monza_park') {
          tint.setHSL(0.30 + (rand() - 0.5) * 0.05, 0.36, 0.17 + rand() * 0.08);
        } else {
          tint.setHSL(0.32 + (rand() - 0.5) * 0.04, 0.36, 0.17 + rand() * 0.08);
        }
      }

      lowers.setColorAt(placed, tint);
      mids.setColorAt(placed, tint.clone().offsetHSL(0, 0, 0.04));
      tops.setColorAt(placed, tint.clone().offsetHSL(0, 0, 0.07));
      placed++;
    }

    trunks.count = placed;
    lowers.count = placed;
    mids.count = placed;
    tops.count = placed;
    [trunks, lowers, mids, tops].forEach((im) => {
      im.computeBoundingSphere();
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    });
    trackGroup.add(trunks, lowers, mids, tops);
  };

  // --- CIRCUIT 1: MONZA SPEED TEMPLE (ITALY) ---
  if (circuitId === 'monza') {
    // 1. Dense Royal Park Oak Forest + Iconic Tall Italian Mediterranean Cypress Columns
    addMultiTierForest(210, 'monza_park', 1922);

    const cyCount = 64;
    const cyTrunk = track(new THREE.CylinderGeometry(0.25, 0.35, 3.2, 6));
    const cyBody = track(new THREE.ConeGeometry(1.45, 16.5, 8));
    const cyMat = track(new THREE.MeshStandardMaterial({ color: '#1f3f26', roughness: 0.88 }));
    const cyTrMat = track(new THREE.MeshStandardMaterial({ color: '#473222', roughness: 0.94 }));
    const cyTrInst = new THREE.InstancedMesh(cyTrunk, cyTrMat, cyCount);
    const cyBoInst = new THREE.InstancedMesh(cyBody, cyMat, cyCount);
    const randC = makeSeededRand(19220);
    let cyPlaced = 0;
    for (let i = 0; i < cyCount; i++) {
      const s = samples[Math.floor((i / cyCount) * n)];
      const side = i % 2 === 0 ? -1 : 1;
      const off = side * (s.width * 0.5 + 16 + randC() * 16);
      const x = s.pos.x + s.right.x * off;
      const z = s.pos.z + s.right.z * off;
      if (minDistSqToTrack(x, z, samples, 4) < 16 * 16) continue;
      const sc = 0.85 + randC() * 0.4;
      instDummy.rotation.set(0, randC() * Math.PI, 0);
      instDummy.scale.set(sc, sc, sc);
      instDummy.position.set(x, s.pos.y + 1.5 * sc, z);
      instDummy.updateMatrix();
      cyTrInst.setMatrixAt(cyPlaced, instDummy.matrix);
      instDummy.position.set(x, s.pos.y + 9.8 * sc, z);
      instDummy.updateMatrix();
      cyBoInst.setMatrixAt(cyPlaced, instDummy.matrix);
      cyPlaced++;
    }
    cyTrInst.count = cyPlaced;
    cyBoInst.count = cyPlaced;
    cyTrInst.computeBoundingSphere();
    cyBoInst.computeBoundingSphere();
    trackGroup.add(cyTrInst, cyBoInst);

    // 2. Iconic Historic Monza Banked Concrete Oval Bridge (Sopraelevata) arching over Serraglio Straight!
    const ovalSample = spline.sampleAtS(spline.totalLength * 0.62);
    const ovalYaw = Math.atan2(ovalSample.tangent.x, ovalSample.tangent.z);
    const ovalBridge = new THREE.Group();
    ovalBridge.position.set(ovalSample.pos.x, ovalSample.pos.y, ovalSample.pos.z);
    ovalBridge.rotation.y = ovalYaw + 0.35; // Angled historic crossing over modern circuit

    const agedConcMat = track(new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.88, metalness: 0.05 }));
    const deck = new THREE.Mesh(track(new THREE.BoxGeometry(68, 1.8, 12.5)), agedConcMat);
    deck.position.set(0, 10.6, 0);
    deck.rotation.x = 0.18; // Subtle historic banking tilt!
    const railF = new THREE.Mesh(track(new THREE.BoxGeometry(68, 1.3, 0.7)), agedConcMat);
    railF.position.set(0, 11.9, 5.8);
    const railB = new THREE.Mesh(track(new THREE.BoxGeometry(68, 1.3, 0.7)), agedConcMat);
    railB.position.set(0, 11.6, -5.8);
    ovalBridge.add(deck, railF, railB);

    // Sculpted Concrete Viaduct Arch Piers flanking the modern straight
    for (const px of [-28, -16, 16, 28]) {
      const pier = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 11.2, 11.5)), agedConcMat);
      pier.position.set(px, 5.2, 0);
      ovalBridge.add(pier);
    }
    // Italian Tricolore Heritage Ribbon on Monza Historic Bridge
    const triG = new THREE.Mesh(track(new THREE.BoxGeometry(10, 0.6, 0.2)), track(new THREE.MeshStandardMaterial({ color: '#16a34a' })));
    triG.position.set(-10, 10.6, 6.4);
    const triW = new THREE.Mesh(track(new THREE.BoxGeometry(10, 0.6, 0.2)), track(new THREE.MeshStandardMaterial({ color: '#f8fafc' })));
    triW.position.set(0, 10.6, 6.4);
    const triR = new THREE.Mesh(track(new THREE.BoxGeometry(10, 0.6, 0.2)), track(new THREE.MeshStandardMaterial({ color: '#dc2626' })));
    triR.position.set(10, 10.6, 6.4);
    ovalBridge.add(triG, triW, triR);
    trackGroup.add(ovalBridge);
  }

  // --- CIRCUIT 2: MONTE CARLO STREET (MONACO) ---
  if (circuitId === 'monaco') {
    // 1. Architectural Louis II Mountain Tunnel with Ribbed Arches, Cliff Mass & Sea-View Colonnade
    const tunnelSamples = samples.filter((s) => s.tunnel);
    if (tunnelSamples.length > 0) {
      const segCount = Math.ceil(tunnelSamples.length / 2);
      const roofGeo = track(new THREE.BoxGeometry(17.5, 1.2, 9.4));
      const ribGeo = track(new THREE.BoxGeometry(17.2, 0.65, 1.1));
      const cliffWallGeo = track(new THREE.BoxGeometry(2.4, 14.5, 9.4));
      const seaPillarGeo = track(new THREE.BoxGeometry(1.1, 6.8, 1.4));
      const cliffTopGeo = track(new THREE.DodecahedronGeometry(12, 1));
      const stripGeo = track(new THREE.BoxGeometry(0.45, 0.22, 8.2));

      const concMat = track(new THREE.MeshStandardMaterial({ color: '#343942', roughness: 0.86 }));
      const ribMat = track(new THREE.MeshStandardMaterial({ color: '#22262e', roughness: 0.8 }));
      const cliffMat = track(new THREE.MeshStandardMaterial({ color: '#6b675c', roughness: 0.94, flatShading: true }));
      const stripMat = track(
        new THREE.MeshStandardMaterial({
          color: '#fef08a',
          emissive: new THREE.Color('#f59e0b'),
          emissiveIntensity: 3.2,
        })
      );

      const roofInst = new THREE.InstancedMesh(roofGeo, concMat, segCount);
      const ribInst = new THREE.InstancedMesh(ribGeo, ribMat, segCount);
      const cliffWallInst = new THREE.InstancedMesh(cliffWallGeo, concMat, segCount);
      const pillarInst = new THREE.InstancedMesh(seaPillarGeo, concMat, segCount);
      const cliffMassInst = new THREE.InstancedMesh(cliffTopGeo, cliffMat, segCount);
      const stripInst = new THREE.InstancedMesh(stripGeo, stripMat, segCount * 2);

      let k = 0;
      for (let i = 0; i < tunnelSamples.length; i += 2) {
        const s = tunnelSamples[i];
        const yaw = Math.atan2(s.tangent.x, s.tangent.z);

        instDummy.scale.set(1, 1, 1);
        instDummy.rotation.set(0, yaw, 0);
        instDummy.position.set(s.pos.x, s.pos.y + 6.5, s.pos.z);
        instDummy.updateMatrix();
        roofInst.setMatrixAt(k, instDummy.matrix);

        instDummy.position.set(s.pos.x, s.pos.y + 5.8, s.pos.z);
        instDummy.updateMatrix();
        ribInst.setMatrixAt(k, instDummy.matrix);

        // Twin overhead warm sodium light strips
        for (let si = 0; si < 2; si++) {
          const lat = si === 0 ? -3.4 : 3.4;
          instDummy.position.set(s.pos.x + s.right.x * lat, s.pos.y + 5.9, s.pos.z + s.right.z * lat);
          instDummy.updateMatrix();
          stripInst.setMatrixAt(k * 2 + si, instDummy.matrix);
        }

        // Solid rockside inner wall (-right) + open sea-view colonnade pillars (+right)
        instDummy.position.set(s.pos.x - s.right.x * 8.4, s.pos.y + 6.2, s.pos.z - s.right.z * 8.4);
        instDummy.updateMatrix();
        cliffWallInst.setMatrixAt(k, instDummy.matrix);

        instDummy.position.set(s.pos.x + s.right.x * 8.0, s.pos.y + 3.4, s.pos.z + s.right.z * 8.0);
        instDummy.updateMatrix();
        pillarInst.setMatrixAt(k, instDummy.matrix);

        // Terraced Monte Carlo cliff & hotel podium resting atop the tunnel!
        instDummy.position.set(s.pos.x - s.right.x * 4.5, s.pos.y + 13.5, s.pos.z - s.right.z * 4.5);
        instDummy.scale.set(1.25, 0.75, 1.15);
        instDummy.updateMatrix();
        cliffMassInst.setMatrixAt(k, instDummy.matrix);
        k++;
      }
      [roofInst, ribInst, cliffWallInst, pillarInst, cliffMassInst, stripInst].forEach((im) =>
        im.computeBoundingSphere()
      );
      trackGroup.add(roofInst, ribInst, cliffWallInst, pillarInst, cliffMassInst, stripInst);
    }

    // 2. Iconic Belle Époque Riviera Terraced Apartment Blocks with Terracotta Roofs
    const rivieraCount = 95;
    const bGeo = track(new THREE.BoxGeometry(15, 26, 15));
    const rRoofGeo = track(new THREE.ConeGeometry(11.2, 5.2, 4));
    const rivieraMat = track(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: circuitTextures.monacoFacadeMap,
        roughness: 0.68,
        metalness: 0.08,
      })
    );
    const terracottaMat = track(new THREE.MeshStandardMaterial({ color: '#b45338', roughness: 0.78 }));
    const bInst = new THREE.InstancedMesh(bGeo, rivieraMat, rivieraCount);
    const rInst = new THREE.InstancedMesh(rRoofGeo, terracottaMat, rivieraCount);
    const tint = new THREE.Color();
    const randM = makeSeededRand(1929);

    let bPlaced = 0;
    for (let i = 0; i < rivieraCount * 3 && bPlaced < rivieraCount; i++) {
      const s = samples[Math.floor(randM() * n)];
      // Keep harbor open on South (z < -230) and East (x > 335); build densely uphill/inland!
      const side = randM() < 0.65 ? -1 : 1;
      const dist = s.width * 0.5 + 24 + randM() * 75;
      const bx = s.pos.x + s.right.x * side * dist;
      const bz = s.pos.z + s.right.z * side * dist;
      if (bz < -225 || bx > 335) continue; // Keep Port Hercule Harbor open for superyachts!
      if (minDistSqToTrack(bx, bz, samples, 4) < 22 * 22) continue;

      const by = nearestTrackY(bx, bz, samples, 6);
      const hScale = 0.65 + randM() * 1.45;
      const wScale = 0.75 + randM() * 0.65;
      const dScale = 0.75 + randM() * 0.65;
      const ry = Math.atan2(s.tangent.x, s.tangent.z);

      instDummy.position.set(bx, by + 13 * hScale - 2, bz);
      instDummy.scale.set(wScale, hScale, dScale);
      instDummy.rotation.set(0, ry, 0);
      instDummy.updateMatrix();
      bInst.setMatrixAt(bPlaced, instDummy.matrix);

      instDummy.position.set(bx, by + 26 * hScale + 0.5, bz);
      instDummy.scale.set(wScale, 0.9, dScale);
      instDummy.rotation.set(0, ry + Math.PI * 0.25, 0);
      instDummy.updateMatrix();
      rInst.setMatrixAt(bPlaced, instDummy.matrix);

      tint.setHSL(0.09 + (randM() - 0.5) * 0.04, 0.22, 0.86 + randM() * 0.12);
      bInst.setColorAt(bPlaced, tint);
      bPlaced++;
    }
    bInst.count = bPlaced;
    rInst.count = bPlaced;
    bInst.computeBoundingSphere();
    rInst.computeBoundingSphere();
    if (bInst.instanceColor) bInst.instanceColor.needsUpdate = true;
    trackGroup.add(bInst, rInst);

    // 3. Grand Beaux-Arts Casino de Monte-Carlo Palace above Casino Square (x=185, y=18, z=355)
    {
      const casino = new THREE.Group();
      casino.position.set(175, 18.5, 405);
      const palaceMat = track(new THREE.MeshStandardMaterial({ color: '#f3ebd8', roughness: 0.62 }));
      const copperMat = track(new THREE.MeshStandardMaterial({ color: '#3d8b7d', roughness: 0.36, metalness: 0.55 }));
      const goldTrim = track(new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.25, metalness: 0.85 }));

      const hall = new THREE.Mesh(track(new THREE.BoxGeometry(46, 18, 22)), palaceMat);
      hall.position.y = 9;
      const dome = new THREE.Mesh(track(new THREE.SphereGeometry(9.5, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.5)), copperMat);
      dome.position.y = 18;
      const finial = new THREE.Mesh(track(new THREE.ConeGeometry(1.1, 5.5, 8)), goldTrim);
      finial.position.y = 29;
      casino.add(hall, dome, finial);

      for (const sx of [-19, 19]) {
        const wing = new THREE.Mesh(track(new THREE.BoxGeometry(10, 22, 16)), palaceMat);
        wing.position.set(sx, 11, 2);
        const spire = new THREE.Mesh(track(new THREE.ConeGeometry(4.8, 10, 8)), copperMat);
        spire.position.set(sx, 27, 2);
        casino.add(wing, spire);
      }
      trackGroup.add(casino);
    }

    // 4. Port Hercule Luxury 3D Superyachts (Composite 6-Part Yachts moored along the harbor!)
    {
      const hullMat = track(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.22, metalness: 0.18 }));
      const navyHullMat = track(new THREE.MeshStandardMaterial({ color: '#162447', roughness: 0.24, metalness: 0.25 }));
      const teakMat = track(new THREE.MeshStandardMaterial({ color: '#a16236', roughness: 0.72 }));
      const yachtGlassMat = track(new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.1, metalness: 0.85 }));
      const deckGlowMat = track(
        new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: new THREE.Color('#fbbf24'), emissiveIntensity: 1.4 })
      );

      const yachtSlots: [number, number, number, number][] = [
        [210, -258, 0.2, 1.25],
        [152, -268, 0.1, 1.05],
        [95, -276, -0.15, 1.35],
        [35, -282, 0.08, 1.1],
        [278, -222, 0.75, 1.2],
        [365, -140, 1.45, 1.3],
        [380, -65, 1.6, 1.15],
        [385, 15, 1.5, 1.4],
        [120, -325, 0.4, 1.5],
        [235, -315, -0.3, 1.25],
      ];

      yachtSlots.forEach(([yx, yz, yaw, sc], idx) => {
        const yGroup = new THREE.Group();
        const baseY = -3.4;
        yGroup.position.set(yx, baseY, yz);
        yGroup.rotation.y = yaw;
        yGroup.scale.setScalar(sc);

        // 1. Sculpted Hull + Pointed Bow
        const hull = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 2.8, 24)), idx % 3 === 0 ? navyHullMat : hullMat);
        hull.position.set(0, 1.4, 0);
        const bow = new THREE.Mesh(track(new THREE.ConeGeometry(4.8, 10.5, 4)), idx % 3 === 0 ? navyHullMat : hullMat);
        bow.rotation.x = Math.PI / 2;
        bow.rotation.z = Math.PI / 4;
        bow.position.set(0, 1.5, 16.5);
        // 2. Teak Aft Deck
        const teak = new THREE.Mesh(track(new THREE.BoxGeometry(6.4, 0.18, 10)), teakMat);
        teak.position.set(0, 2.85, -6.5);
        // 3. Tiered Superstructure Decks
        const deck1 = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 2.4, 15)), hullMat);
        deck1.position.set(0, 4.0, 0.5);
        const glass1 = new THREE.Mesh(track(new THREE.BoxGeometry(5.85, 1.15, 13)), yachtGlassMat);
        glass1.position.set(0, 4.15, 1.2);
        const deck2 = new THREE.Mesh(track(new THREE.BoxGeometry(4.2, 2.0, 9.5)), hullMat);
        deck2.position.set(0, 6.2, 1.2);
        // 4. Radar Arch & Warm Deck Strip
        const mast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.35, 5.2, 6)), hullMat);
        mast.position.set(0, 9.4, 1.5);
        const glow = new THREE.Mesh(track(new THREE.BoxGeometry(6.6, 0.22, 18)), deckGlowMat);
        glow.position.set(0, 2.75, 0);

        yGroup.add(hull, bow, teak, deck1, glass1, deck2, mast, glow);
        trackGroup.add(yGroup);
        animatedYachts.push({ mesh: yGroup, baseY, phase: idx * 0.9 });
      });
    }

    // 5. Mediterranean Harbor Palm Trees
    addMultiTierForest(56, 'monaco_palm', 7771);
  }

  // --- CIRCUIT 3: ARDENNES ELEVATION (SPA-FRANCORCHAMPS, BELGIUM) ---
  if (circuitId === 'spa') {
    // 1. Dense Deep-Green Ardennes Mountain Pine Forest (260 multi-tiered conifers!)
    addMultiTierForest(260, 'spa_pine', 1921);

    // 2. Iconic Raidillon Crest Covered Grandstand & Endurance Chalet overlooking Eau Rouge!
    const raidillonSample = spline.sampleAtS(spline.totalLength * 0.16);
    const ryaw = Math.atan2(raidillonSample.tangent.x, raidillonSample.tangent.z);
    const chalet = new THREE.Group();
    // Perched prominently on the right crest of Raidillon looking down Eau Rouge
    chalet.position.set(
      raidillonSample.pos.x + raidillonSample.right.x * 26,
      raidillonSample.pos.y + 1.0,
      raidillonSample.pos.z + raidillonSample.right.z * 26
    );
    chalet.rotation.y = ryaw;

    const timberMat = track(new THREE.MeshStandardMaterial({ color: '#5c3c24', roughness: 0.85 }));
    const slateMat = track(new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.72 }));
    const chaletWall = new THREE.Mesh(track(new THREE.BoxGeometry(14, 11, 44)), timberMat);
    chaletWall.position.y = 5.5;
    const chaletGlass = new THREE.Mesh(
      track(new THREE.BoxGeometry(14.5, 4.2, 38)),
      track(new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.12, metalness: 0.8 }))
    );
    chaletGlass.position.y = 7.6;
    const pitchedRoof = new THREE.Mesh(track(new THREE.ConeGeometry(14, 5.5, 4)), slateMat);
    pitchedRoof.position.y = 13.7;
    pitchedRoof.scale.set(0.85, 1, 2.4);
    pitchedRoof.rotation.y = Math.PI * 0.25;
    const belgianRed = new THREE.Mesh(track(new THREE.BoxGeometry(14.8, 0.6, 44.4)), redAccentMat);
    belgianRed.position.y = 10.6;
    const belgianYel = new THREE.Mesh(
      track(new THREE.BoxGeometry(14.8, 0.6, 44.4)),
      track(new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.4 }))
    );
    belgianYel.position.y = 10.0;
    chalet.add(chaletWall, chaletGlass, pitchedRoof, belgianRed, belgianYel);
    trackGroup.add(chalet);
  }

  // --- CIRCUIT 4: SUZUKA TECHNICAL S (JAPAN) ---
  if (circuitId === 'suzuka') {
    // 1. Lush Mie Prefecture Forest with Subtle Japanese Sakura Blossom Accents
    addMultiTierForest(195, 'suzuka_mie', 1962);

    // 2. ICONIC GIANT ILLUMINATED SUZUKA FERRIS WHEEL (Hero vista directly visible ahead-left from Start Grid, Turn 1 & Esses!)
    buildFerrisWheel(76, 1.5, 190, 38, Math.PI * 0.18, '#f43f5e');

    // 3. Suzuka Figure-8 Inspired Architectural Overpass Bridge Framing the Esses / 130R Vista
    const overSample = spline.sampleAtS(spline.totalLength * 0.48);
    const oYaw = Math.atan2(overSample.tangent.x, overSample.tangent.z);
    const overpass = new THREE.Group();
    overpass.position.set(overSample.pos.x, overSample.pos.y, overSample.pos.z);
    overpass.rotation.y = oYaw + 0.15;

    const whiteConc = track(new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.62 }));
    const deck = new THREE.Mesh(track(new THREE.BoxGeometry(58, 1.7, 13)), whiteConc);
    deck.position.y = 9.5;
    const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(58.4, 0.55, 13.3)), redAccentMat);
    stripe.position.y = 10.4;
    overpass.add(deck, stripe);
    for (const px of [-24, -15, 15, 24]) {
      const col = new THREE.Mesh(track(new THREE.CylinderGeometry(1.15, 1.35, 9.6, 10)), whiteConc);
      col.position.set(px, 4.7, 0);
      overpass.add(col);
    }
    trackGroup.add(overpass);
  }

  // --- CIRCUIT 5: MARINA NIGHT CIRCUIT (SINGAPORE) ---
  if (circuitId === 'singapore') {
    // 1. ICONIC MARINA BAY SANDS (3 Sloped Illuminated Glass Towers + Cantilevered SkyPark Boat Roof!)
    // Placed directly across Marina Bay ahead-left (+X, +Z) so its 120m silhouette dominates the Start Straight & Turn 1 vista!
    {
      const mbs = new THREE.Group();
      mbs.position.set(105, -3.5, 365);
      mbs.rotation.y = 0.85;

      const mbsTowerMat = track(
        new THREE.MeshStandardMaterial({
          color: '#1e293b',
          map: circuitTextures.singaporeTowerMap,
          emissive: new THREE.Color('#fde68a'),
          emissiveMap: circuitTextures.singaporeTowerEmissive,
          emissiveIntensity: 1.15,
          roughness: 0.25,
          metalness: 0.68,
        })
      );
      const skyParkMat = track(
        new THREE.MeshStandardMaterial({
          color: '#cbd5e1',
          roughness: 0.35,
          metalness: 0.72,
        })
      );
      const skyGlowMat = track(
        new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          emissive: new THREE.Color('#38bdf8'),
          emissiveIntensity: 2.6,
        })
      );

      for (const tz of [-34, 0, 34]) {
        // Each MBS tower has twin splayed legs converging upward
        const legA = new THREE.Mesh(track(new THREE.BoxGeometry(12, 118, 18)), mbsTowerMat);
        legA.position.set(-5.5, 59, tz);
        legA.rotation.z = -0.09;
        const legB = new THREE.Mesh(track(new THREE.BoxGeometry(12, 118, 18)), mbsTowerMat);
        legB.position.set(5.5, 59, tz);
        legB.rotation.z = 0.09;
        mbs.add(legA, legB);
      }

      // Iconic Cantilevered SkyPark Ship Deck crowning all 3 towers!
      const skyDeck = new THREE.Mesh(track(new THREE.BoxGeometry(24, 5.5, 132)), skyParkMat);
      skyDeck.position.set(0, 120, 4);
      const skyBow = new THREE.Mesh(track(new THREE.ConeGeometry(14, 28, 4)), skyParkMat);
      skyBow.rotation.x = Math.PI / 2;
      skyBow.rotation.z = Math.PI / 4;
      skyBow.scale.set(1.0, 1.0, 0.32);
      skyBow.position.set(0, 121.2, 80);
      const skyEdgeGlow = new THREE.Mesh(track(new THREE.BoxGeometry(25.2, 1.3, 134)), skyGlowMat);
      skyEdgeGlow.position.set(0, 118.2, 4);
      mbs.add(skyDeck, skyBow, skyEdgeGlow);

      trackGroup.add(mbs);
    }

    // 2. ICONIC GIANT ILLUMINATED SINGAPORE FLYER FERRIS WHEEL towering right ahead-left of the Start Straight!
    buildFerrisWheel(76, -2.5, 195, 42, Math.PI * 0.14, '#38bdf8');

    // 3. ArtScience Museum Sculpted Lotus Pavilion & Esplanade Twin Geodesic "Durian" Domes
    {
      const lotus = new THREE.Group();
      lotus.position.set(95, -2.5, 275);
      const whiteMetal = track(
        new THREE.MeshStandardMaterial({
          color: '#f8fafc',
          emissive: new THREE.Color('#e0f2fe'),
          emissiveIntensity: 0.32,
          roughness: 0.25,
          metalness: 0.35,
        })
      );
      const petalGeo = track(new THREE.BoxGeometry(4.5, 22, 9));
      for (let p = 0; p < 8; p++) {
        const a = (p / 8) * Math.PI * 2;
        const petal = new THREE.Mesh(petalGeo, whiteMetal);
        petal.position.set(Math.cos(a) * 10, 11, Math.sin(a) * 10);
        petal.rotation.y = -a;
        petal.rotation.z = -0.35;
        lotus.add(petal);
      }
      trackGroup.add(lotus);

      // Esplanade Twin Geodesic Domes along Marina Bay waterfront
      const durianMat = track(
        new THREE.MeshStandardMaterial({
          color: '#cbd5e1',
          emissive: new THREE.Color('#fef08a'),
          emissiveIntensity: 0.42,
          roughness: 0.35,
          metalness: 0.65,
          flatShading: true,
        })
      );
      for (const [ex, ez] of [
        [72, -165],
        [45, -182],
      ]) {
        const dome = new THREE.Mesh(track(new THREE.IcosahedronGeometry(14, 1)), durianMat);
        dome.position.set(ex, -2.5, ez);
        dome.scale.set(1.25, 0.72, 1.0);
        trackGroup.add(dome);
      }
    }

    // 4. Dense Illuminated Singapore CBD Skyscraper Skyline with Emissive Window Grids & Aviation Beacons
    const skyCount = 110;
    const tGeo = track(new THREE.BoxGeometry(16, 62, 16));
    const capGeo = track(new THREE.BoxGeometry(11, 7, 11));
    const spireGeo = track(new THREE.CylinderGeometry(0.18, 0.45, 16, 6));
    const towerMat = track(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: circuitTextures.singaporeTowerMap,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: circuitTextures.singaporeTowerEmissive,
        emissiveIntensity: 0.95,
        roughness: 0.32,
        metalness: 0.58,
      })
    );
    const beaconMat = track(
      new THREE.MeshStandardMaterial({
        color: '#ef4444',
        emissive: new THREE.Color('#ff1e1e'),
        emissiveIntensity: 3.5,
      })
    );
    animatedBeacons.push(beaconMat);

    const tInst = new THREE.InstancedMesh(tGeo, towerMat, skyCount);
    const cInst = new THREE.InstancedMesh(capGeo, darkSteelMat, skyCount);
    const sInst = new THREE.InstancedMesh(spireGeo, silverTrussMat, skyCount);
    const bcnGeo = track(new THREE.SphereGeometry(0.75, 6, 6));
    const bcnInst = new THREE.InstancedMesh(bcnGeo, beaconMat, skyCount);

    const randS = makeSeededRand(2008);
    let sPlaced = 0;
    for (let i = 0; i < skyCount * 3 && sPlaced < skyCount; i++) {
      const s = samples[Math.floor(randS() * n)];
      const side = randS() < 0.5 ? -1 : 1;
      const dist = s.width * 0.5 + 28 + randS() * 120;
      const bx = s.pos.x + s.right.x * side * dist;
      const bz = s.pos.z + s.right.z * side * dist;

      // Keep Marina Bay water vista open on East (x > 65) so MBS & Flyer shine unobstructed!
      if (bx > 60) continue;
      if (minDistSqToTrack(bx, bz, samples, 4) < 24 * 24) continue;

      const hSc = 0.55 + randS() * 1.95;
      const wSc = 0.75 + randS() * 0.85;
      const dSc = 0.75 + randS() * 0.85;
      const ry = (Math.floor(randS() * 4) * Math.PI) / 4;
      const topY = -2 + 62 * hSc;

      instDummy.position.set(bx, -2 + 31 * hSc, bz);
      instDummy.scale.set(wSc, hSc, dSc);
      instDummy.rotation.set(0, ry, 0);
      instDummy.updateMatrix();
      tInst.setMatrixAt(sPlaced, instDummy.matrix);

      instDummy.position.set(bx, topY + 3.2, bz);
      instDummy.scale.set(wSc, 1, dSc);
      instDummy.updateMatrix();
      cInst.setMatrixAt(sPlaced, instDummy.matrix);

      instDummy.position.set(bx, topY + 13.5, bz);
      instDummy.scale.set(1, hSc > 1.15 ? 1 : 0.01, 1);
      instDummy.updateMatrix();
      sInst.setMatrixAt(sPlaced, instDummy.matrix);

      instDummy.position.set(bx, topY + 21.5, bz);
      instDummy.scale.setScalar(hSc > 1.15 ? 1 : 0.01);
      instDummy.updateMatrix();
      bcnInst.setMatrixAt(sPlaced, instDummy.matrix);

      sPlaced++;
    }
    tInst.count = sPlaced;
    cInst.count = sPlaced;
    sInst.count = sPlaced;
    bcnInst.count = sPlaced;
    [tInst, cInst, sInst, bcnInst].forEach((im) => im.computeBoundingSphere());
    trackGroup.add(tInst, cInst, sInst, bcnInst);
  }

  return {
    asphaltMat,
    racingLineMesh,
    startLightBulbs,
    marshalBoardMat,
    floodlightMats,
    pitCrewGroup,
    animatedWheels,
    animatedYachts,
    animatedBeacons,
    waterMat,
  };
}
