import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TireCompound } from '../core/tireAndThermal';
import { PaintFinish } from '../themes/liveryAndWeather';
import {
  OledSteeringWheelDisplay,
  ProceduralTexturePack,
  createCarDecalAtlas,
  createHelmetLiveryTexture,
} from './proceduralTextures';
import {
  createCarbonBrakeDiscShaderMaterial,
  createExhaustPlasmaShaderMaterial,
} from './vfxShaders';

/**
 * APEX-25 FLAGSHIP SPEC — Museum-Grade 1:1 FIA Formula 1 (2024-2025) 3D Car Builder
 * Strict compliance with docs/design/cars/:
 *   - Overall Length:  5.600 m (Z: +2.86m front wing to -2.76m rear wing)
 *   - Wheelbase:       3.600 m (Front axle Z = +1.840m, Rear axle Z = -1.760m)
 *   - Overall Width:   2.000 m (Front & Rear outer tire edges & Front Wing = ±1.000m)
 *   - Roll Hoop Height: 0.950 m (T-Cam top = 1.055m)
 *   - Rear Wing Width: 0.950 m (±0.475m)
 *   - Tires (18-inch): 720mm outer diameter (r = 0.360m), Front 305mm, Rear 405mm
 *   - Static body parts merged into 5 GPU draw buffers (primary, secondary, accent, carbon, titanium)
 *     + conformal livery decal atlas & multi-tone helmet livery for flagship realism at 60-120 FPS.
 */

export interface CarAppearanceConfig {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  rimColor: string;
  helmetColor: string;
  finish: PaintFinish;
  compound: TireCompound;
  driverNumber?: number;
  teamName?: string;
  isPlayer?: boolean;
  isGhost?: boolean;
}

export interface F1CarRig {
  root: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  secondaryMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  helmetMat: THREE.MeshStandardMaterial;
  brakeDiscMat: THREE.ShaderMaterial;
  rainLightMat: THREE.MeshStandardMaterial;
  tireSidewallMats: THREE.MeshStandardMaterial[];
  drsFlapPivot: THREE.Group;
  frontWheelPivots: [THREE.Group, THREE.Group];
  wheelSpinGroups: THREE.Group[];
  steeringWheelPivot: THREE.Group | null;
  oledDisplay: OledSteeringWheelDisplay | null;
  currentCompound: TireCompound;
  applyAppearance: (cfg: CarAppearanceConfig, textures: ProceduralTexturePack) => void;
  updateVisuals: (params: {
    x: number;
    y: number;
    z: number;
    heading: number;
    bankingRad: number;
    pitchRad: number;
    steerAngle: number;
    wheelRotation: number;
    frontWheelRotation?: number;
    rearWheelRotation?: number;
    chassisPitchRad?: number;
    chassisRollRad?: number;
    chassisHeaveM?: number;
    exhaustFlameIntensity?: number;
    lateralG?: number;
    longitudinalG?: number;
    drsActive: boolean;
    brakeTempC: number;
    rainLightBlink: boolean;
    compound: TireCompound;
    gear?: number;
    speedKmh?: number;
    rpm?: number;
    ersPct?: number;
    deltaSec?: number;
    nowMs?: number;
    cockpitPov?: boolean;
    textures: ProceduralTexturePack;
  }) => void;
  dispose: () => void;
}

function prepGeo(geo: THREE.BufferGeometry, keepColor = false): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const posAttr = g.getAttribute('position');
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && !(keepColor && key === 'color')) {
      g.deleteAttribute(key);
    }
  }
  geo.dispose();
  return g;
}

function mergeSafe(geos: THREE.BufferGeometry[], keepColor = false): THREE.BufferGeometry {
  const prepped = geos.map((g) => prepGeo(g, keepColor));
  const merged = mergeGeometries(prepped, false);
  for (const g of prepped) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge F1 car geometries');
  }
  merged.computeBoundingSphere();
  return merged;
}

function paintGeoVertexColor(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const count = g.getAttribute('position').count;
  const col = new THREE.Color(hex);
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/**
 * Builds an oriented quad decal from exact 3D corners (TL, TR, BL, BR) mapped to UV sub-rect [u0..u1, v0..v1].
 * Outward normal = (BR - BL) x (TL - BL), ensuring upright readable typography and zero Euler guesswork.
 */
function buildQuadDecal(
  pTL: [number, number, number],
  pTR: [number, number, number],
  pBL: [number, number, number],
  pBR: [number, number, number],
  u0: number,
  v0: number,
  u1: number,
  v1: number
): THREE.BufferGeometry {
  const positions = new Float32Array([
    pBL[0], pBL[1], pBL[2],
    pBR[0], pBR[1], pBR[2],
    pTR[0], pTR[1], pTR[2],
    pTL[0], pTL[1], pTL[2],
  ]);
  const uvs = new Float32Array([
    u0, v0,
    u1, v0,
    u1, v1,
    u0, v1,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeVertexNormals();
  return geo;
}

interface LoftStation {
  z: number;
  cx?: number;
  cy: number;
  rx: number;
  ryTop: number;
  ryBot: number;
  topPower?: number;
  botPower?: number;
}

function sampleLoftedPoint(
  stations: LoftStation[],
  z: number,
  theta: number,
  radialOffset = 0.008
): [number, number, number] {
  let i0 = 0;
  let i1 = stations.length - 1;
  for (let i = 0; i < stations.length - 1; i++) {
    if ((z <= stations[i].z && z >= stations[i + 1].z) || (z >= stations[i].z && z <= stations[i + 1].z)) {
      i0 = i;
      i1 = i + 1;
      break;
    }
  }
  const s0 = stations[i0];
  const s1 = stations[i1];
  const denom = s1.z - s0.z;
  const t = Math.abs(denom) > 1e-5 ? Math.max(0, Math.min(1, (z - s0.z) / denom)) : 0;

  const cx = (s0.cx ?? 0) + ((s1.cx ?? 0) - (s0.cx ?? 0)) * t;
  const cy = s0.cy + (s1.cy - s0.cy) * t;
  const rx = s0.rx + (s1.rx - s0.rx) * t;
  const ryTop = s0.ryTop + (s1.ryTop - s0.ryTop) * t;
  const ryBot = s0.ryBot + (s1.ryBot - s0.ryBot) * t;
  const pTop = (s0.topPower ?? 2.2) + ((s1.topPower ?? 2.2) - (s0.topPower ?? 2.2)) * t;
  const pBot = (s0.botPower ?? 2.8) + ((s1.botPower ?? 2.8) - (s0.botPower ?? 2.8)) * t;

  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const isTop = sinT >= 0;
  const p = isTop ? pTop : pBot;
  const ry = isTop ? ryTop : ryBot;
  const sx = Math.sign(cosT) * Math.pow(Math.abs(cosT), 2 / p);
  const sy = Math.sign(sinT) * Math.pow(Math.abs(sinT), 2 / p);

  return [
    cx + sx * (rx + radialOffset),
    cy + sy * (ry + radialOffset),
    z,
  ];
}

function buildConformalGridDecal(
  cols: number,
  rows: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  evalPoint: (uFrac: number, vFrac: number) => [number, number, number]
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const vf = r / rows;
    const v = v0 + (v1 - v0) * vf;
    for (let c = 0; c <= cols; c++) {
      const uf = c / cols;
      const u = u0 + (u1 - u0) * uf;
      const [x, y, z] = evalPoint(uf, vf);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const bl = r * stride + c;
      const br = bl + 1;
      const tl = (r + 1) * stride + c;
      const tr = tl + 1;
      indices.push(bl, br, tr, bl, tr, tl);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildLoftedShell(stations: LoftStation[], radialSegs = 22): THREE.BufferGeometry {
  const ringVerts = radialSegs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const zMin = stations[stations.length - 1].z;
  const zMax = stations[0].z;
  const zSpan = Math.max(0.001, zMax - zMin);

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const cx = st.cx ?? 0;
    const pTop = st.topPower ?? 2.2;
    const pBot = st.botPower ?? 2.8;
    const vCoord = (st.z - zMin) / zSpan;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const isTop = sinT >= 0;
      const p = isTop ? pTop : pBot;
      const ry = isTop ? st.ryTop : st.ryBot;
      const sx = Math.sign(cosT) * Math.pow(Math.abs(cosT), 2 / p);
      const sy = Math.sign(sinT) * Math.pow(Math.abs(sinT), 2 / p);

      positions.push(cx + sx * st.rx, st.cy + sy * ry, st.z);
      uvs.push(u, vCoord);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + j + 1;
      const d = i * ringVerts + j + 1;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const first = stations[0];
  const frontCenterIdx = positions.length / 3;
  positions.push(first.cx ?? 0, first.cy, first.z + 0.012);
  uvs.push(0.5, 1);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(frontCenterIdx, j, j + 1);
  }

  const last = stations[stations.length - 1];
  const lastRingStart = (stations.length - 1) * ringVerts;
  const backCenterIdx = positions.length / 3;
  positions.push(last.cx ?? 0, last.cy, last.z - 0.012);
  uvs.push(0.5, 0);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(backCenterIdx, lastRingStart + j + 1, lastRingStart + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildSweptWingElement(params: {
  halfSpan: number;
  chordCenter: number;
  chordTip: number;
  thickness: number;
  zCenter: number;
  sweepBack: number;
  yCenter: number;
  archDip: number;
  angleOfAttackRad: number;
  spanSegs?: number;
}): THREE.BufferGeometry {
  const {
    halfSpan,
    chordCenter,
    chordTip,
    thickness,
    zCenter,
    sweepBack,
    yCenter,
    archDip,
    angleOfAttackRad,
    spanSegs = 16,
  } = params;

  const profile: [number, number][] = [
    [0.5, 0.0],
    [0.24, 0.56],
    [-0.12, 0.44],
    [-0.5, 0.06],
    [-0.5, -0.06],
    [-0.12, -0.22],
    [0.24, -0.26],
    [0.5, -0.05],
  ];
  const pLen = profile.length;
  const ringVerts = pLen + 1;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const cosA = Math.cos(angleOfAttackRad);
  const sinA = Math.sin(angleOfAttackRad);

  for (let i = 0; i <= spanSegs; i++) {
    const s = -1 + (i / spanSegs) * 2;
    const absS = Math.abs(s);
    const x = s * halfSpan;
    const chord = chordCenter + (chordTip - chordCenter) * absS;
    const zOff = zCenter - sweepBack * Math.pow(absS, 1.25);
    const yOff = yCenter + archDip * Math.pow(absS, 1.55);

    for (let j = 0; j <= pLen; j++) {
      const [pz, py] = profile[j % pLen];
      const lz = pz * chord;
      const ly = py * thickness;
      const rz = lz * cosA + ly * sinA;
      const ry = -lz * sinA + ly * cosA;
      positions.push(x, yOff + ry, zOff + rz);
      uvs.push(i / spanSegs, j / pLen);
    }
  }

  for (let i = 0; i < spanSegs; i++) {
    for (let j = 0; j < pLen; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + j + 1;
      const d = i * ringVerts + j + 1;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const leftCenterIdx = positions.length / 3;
  positions.push(-halfSpan, yCenter + archDip, zCenter - sweepBack);
  uvs.push(0, 0.5);
  for (let j = 0; j < pLen; j++) {
    indices.push(leftCenterIdx, j + 1, j);
  }

  const rightRingStart = spanSegs * ringVerts;
  const rightCenterIdx = positions.length / 3;
  positions.push(halfSpan, yCenter + archDip, zCenter - sweepBack);
  uvs.push(1, 0.5);
  for (let j = 0; j < pLen; j++) {
    indices.push(rightCenterIdx, rightRingStart + j, rightRingStart + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildAeroStrut(
  a: [number, number, number],
  b: [number, number, number],
  radiusX = 0.018,
  radiusY = 0.008
): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = new THREE.Vector3().subVectors(vb, va);
  const len = dir.length();
  const mid = new THREE.Vector3().addVectors(va, vb).multiplyScalar(0.5);

  const geo = new THREE.CylinderGeometry(radiusX, radiusX, len, 6, 1);
  geo.scale(1, 1, radiusY / radiusX);

  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize()
  );
  const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(mat);
  return geo;
}

function buildRoundedF1Tire(radius: number, width: number, radialSegs = 28): THREE.BufferGeometry {
  const hw = width * 0.5;
  const rInner = radius * 0.625;
  const pts = [
    new THREE.Vector2(rInner, -hw * 0.92),
    new THREE.Vector2(radius * 0.86, -hw * 0.99),
    new THREE.Vector2(radius * 0.972, -hw * 0.90),
    new THREE.Vector2(radius, -hw * 0.68),
    new THREE.Vector2(radius * 1.004, 0),
    new THREE.Vector2(radius, hw * 0.68),
    new THREE.Vector2(radius * 0.972, hw * 0.90),
    new THREE.Vector2(radius * 0.86, hw * 0.99),
    new THREE.Vector2(rInner, hw * 0.92),
  ];
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.rotateZ(Math.PI / 2);
  return geo;
}

function buildF1ButterflySteeringWheel(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Central contoured carbon faceplate around 512x256 OLED display
  const centerPlate = new THREE.BoxGeometry(0.242, 0.138, 0.026);
  parts.push(centerPlate);

  // Upper sculpted shift-light brow & steering column boss behind wheel
  const topBrow = new THREE.BoxGeometry(0.21, 0.018, 0.032);
  topBrow.translate(0, 0.072, -0.005);
  parts.push(topBrow);

  const columnHub = new THREE.CylinderGeometry(0.034, 0.038, 0.09, 12);
  columnHub.rotateX(Math.PI / 2);
  columnHub.translate(0, 0, 0.052);
  parts.push(columnHub);

  // Sculpted Left & Right ergonomic Alcantara grip handles + carbon dual shift/clutch paddles
  for (const side of [-1, 1]) {
    const gripCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.110, 0.068, 0.0),
      new THREE.Vector3(side * 0.148, 0.042, -0.013),
      new THREE.Vector3(side * 0.153, -0.005, -0.017),
      new THREE.Vector3(side * 0.144, -0.056, -0.010),
      new THREE.Vector3(side * 0.106, -0.072, 0.0),
    ]);
    parts.push(new THREE.TubeGeometry(gripCurve, 14, 0.018, 8, false));

    const brow = new THREE.BoxGeometry(0.056, 0.024, 0.024);
    brow.rotateZ(side * -0.22);
    brow.translate(side * 0.115, 0.066, -0.002);
    parts.push(brow);

    // Upper magnetic gear shift paddle + lower clutch paddle
    const shiftPaddle = new THREE.BoxGeometry(0.056, 0.028, 0.007);
    shiftPaddle.translate(side * 0.115, 0.022, 0.024);
    parts.push(shiftPaddle);

    const clutchPaddle = new THREE.BoxGeometry(0.048, 0.022, 0.007);
    clutchPaddle.translate(side * 0.108, -0.028, 0.024);
    parts.push(clutchPaddle);
  }

  // Lower rotary strategy switch bar
  const chinBar = new THREE.BoxGeometry(0.184, 0.030, 0.028);
  chinBar.translate(0, -0.072, -0.002);
  parts.push(chinBar);

  return mergeSafe(parts);
}

/**
 * Multi-color FIA steering wheel rotary strategy dials & pushbuttons (vertex-colored single draw call!).
 */
function buildColorCodedSteeringButtons(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const controls: [number, number, number, string][] = [
    // Bottom 3 Strategy Rotary Encoders (DIFF Red, BBAL Yellow, STRAT Cyan)
    [-0.062, -0.070, 0.0115, '#ef4444'],
    [0.0, -0.070, 0.0125, '#facc15'],
    [0.062, -0.070, 0.0115, '#22d3ee'],
    // Left flank FIA pushbuttons (PIT Green, RADIO White, OVT Orange)
    [-0.106, 0.045, 0.0085, '#22c55e'],
    [-0.106, 0.012, 0.0085, '#f8fafc'],
    [-0.106, -0.022, 0.0085, '#f97316'],
    // Right flank FIA pushbuttons (DRS Cyan, N Yellow, ACK Crimson)
    [0.106, 0.045, 0.0085, '#38bdf8'],
    [0.106, 0.012, 0.0085, '#facc15'],
    [0.106, -0.022, 0.0085, '#ef4444'],
  ];

  for (const [dx, dy, r, hex] of controls) {
    const knob = new THREE.CylinderGeometry(r, r, 0.016, 10);
    knob.rotateX(Math.PI / 2);
    knob.translate(dx, dy, -0.016);
    parts.push(paintGeoVertexColor(knob, hex));
  }

  return mergeSafe(parts, true);
}

interface SharedCarGeometries {
  primaryBodyMerged: THREE.BufferGeometry;
  secondaryTrimMerged: THREE.BufferGeometry;
  accentAeroMerged: THREE.BufferGeometry;
  carbonAeroMerged: THREE.BufferGeometry;
  titaniumAeroMerged: THREE.BufferGeometry;
  caliperGeo: THREE.BufferGeometry;
  staticDecalsMerged: THREE.BufferGeometry;
  drsWingDecalGeo: THREE.BufferGeometry;
  drsFlapGeo: THREE.BufferGeometry;
  rainLightGeo: THREE.BufferGeometry;
  windDeflectorGeo: THREE.BufferGeometry;
  helmetGeo: THREE.BufferGeometry;
  helmetSpoilerGeo: THREE.BufferGeometry;
  visorGeo: THREE.BufferGeometry;
  driverTorsoGeo: THREE.BufferGeometry;
  wheelFrontTireGeo: THREE.BufferGeometry;
  wheelRearTireGeo: THREE.BufferGeometry;
  frontWheelCoverGeo: THREE.BufferGeometry;
  rearWheelCoverGeo: THREE.BufferGeometry;
  sidewallDiscGeo: THREE.BufferGeometry;
  brakeDiscGeo: THREE.BufferGeometry;
  contactShadowGeo: THREE.BufferGeometry;
  steeringBodyGeo: THREE.BufferGeometry;
  steeringDialsGeo: THREE.BufferGeometry;
  steeringScreenGeo: THREE.BufferGeometry;
  exhaustFlameOuterGeo: THREE.BufferGeometry;
  exhaustFlameInnerGeo: THREE.BufferGeometry;
  dispose: () => void;
}

let sharedGeos: SharedCarGeometries | null = null;
let sharedRefCount = 0;

function acquireSharedGeometries(): SharedCarGeometries {
  sharedRefCount++;
  if (sharedGeos) return sharedGeos;

  const primaryParts: THREE.BufferGeometry[] = [];
  const secondaryParts: THREE.BufferGeometry[] = [];
  const accentParts: THREE.BufferGeometry[] = [];
  const carbonParts: THREE.BufferGeometry[] = [];
  const titaniumParts: THREE.BufferGeometry[] = [];

  // =========================================================================
  // 1. FIA 1:1 MONOCOQUE SURVIVAL CELL, SPATULA NOSE & COKE-BOTTLE SPINE
  //    Wheelbase 3.600m (Front +1.840m, Rear -1.760m), Length 5.600m
  // =========================================================================
  const monocoqueStations: LoftStation[] = [
    { z: 2.74, cy: 0.155, rx: 0.115, ryTop: 0.026, ryBot: 0.018, topPower: 3.0, botPower: 3.6 },
    { z: 2.42, cy: 0.215, rx: 0.168, ryTop: 0.052, ryBot: 0.036, topPower: 2.9, botPower: 3.5 },
    { z: 1.96, cy: 0.315, rx: 0.215, ryTop: 0.095, ryBot: 0.072, topPower: 3.0, botPower: 3.5 },
    { z: 1.46, cy: 0.395, rx: 0.258, ryTop: 0.132, ryBot: 0.115, topPower: 3.2, botPower: 3.5 },
    { z: 0.98, cy: 0.425, rx: 0.300, ryTop: 0.160, ryBot: 0.165, topPower: 3.3, botPower: 3.6 },
    { z: 0.48, cy: 0.415, rx: 0.335, ryTop: 0.175, ryBot: 0.210, topPower: 3.3, botPower: 3.6 },
    { z: -0.12, cy: 0.410, rx: 0.345, ryTop: 0.180, ryBot: 0.225, topPower: 3.1, botPower: 3.6 },
    { z: -0.60, cy: 0.425, rx: 0.320, ryTop: 0.225, ryBot: 0.240, topPower: 2.4, botPower: 3.4 },
    { z: -1.16, cy: 0.395, rx: 0.255, ryTop: 0.200, ryBot: 0.225, topPower: 2.2, botPower: 3.2 },
    { z: -1.70, cy: 0.345, rx: 0.175, ryTop: 0.155, ryBot: 0.175, topPower: 2.1, botPower: 3.0 },
    { z: -2.18, cy: 0.315, rx: 0.115, ryTop: 0.110, ryBot: 0.120, topPower: 2.3, botPower: 2.8 },
    { z: -2.54, cy: 0.300, rx: 0.082, ryTop: 0.080, ryBot: 0.085, topPower: 2.5, botPower: 2.8 },
  ];
  primaryParts.push(buildLoftedShell(monocoqueStations, 24));

  // Tall Sculpted Triangular FIA Roll-Hoop Airbox Fairing (Exact FIA 950mm Height!)
  primaryParts.push(
    buildLoftedShell(
      [
        { z: -0.28, cy: 0.835, rx: 0.122, ryTop: 0.095, ryBot: 0.055, topPower: 1.75, botPower: 2.5 },
        { z: -0.46, cy: 0.835, rx: 0.148, ryTop: 0.115, ryBot: 0.165, topPower: 1.65, botPower: 2.3 },
        { z: -0.92, cy: 0.745, rx: 0.136, ryTop: 0.115, ryBot: 0.190, topPower: 1.6, botPower: 2.3 },
        { z: -1.48, cy: 0.610, rx: 0.105, ryTop: 0.095, ryBot: 0.165, topPower: 1.65, botPower: 2.3 },
        { z: -2.04, cy: 0.465, rx: 0.068, ryTop: 0.065, ryBot: 0.115, topPower: 1.8, botPower: 2.3 },
      ],
      18
    )
  );

  // Main Roll-Hoop Airbox Intake Scoop + Twin Ferrari SF-24 / RB20 "Ear" Side Cooling Scoops
  const airboxIntake = new THREE.CylinderGeometry(0.094, 0.112, 0.13, 14);
  airboxIntake.scale(0.92, 1.0, 0.78);
  airboxIntake.rotateX(Math.PI / 2 - 0.12);
  airboxIntake.translate(0, 0.845, -0.275);
  carbonParts.push(airboxIntake);

  for (const side of [-1, 1]) {
    const earScoop = buildLoftedShell(
      [
        { z: -0.34, cx: side * 0.145, cy: 0.785, rx: 0.032, ryTop: 0.044, ryBot: 0.034 },
        { z: -0.62, cx: side * 0.142, cy: 0.755, rx: 0.028, ryTop: 0.038, ryBot: 0.030 },
        { z: -0.92, cx: side * 0.115, cy: 0.705, rx: 0.018, ryTop: 0.024, ryBot: 0.020 },
      ],
      10
    );
    primaryParts.push(earScoop);

    const earInlet = new THREE.BoxGeometry(0.044, 0.056, 0.04);
    earInlet.translate(side * 0.148, 0.785, -0.335);
    carbonParts.push(earInlet);
  }

  // Iconic FIA Overhead T-Cam Broadcast Mast, Carbon Winglet & Twin Lens Housings (Y = 1.055m)
  const tCamStem = new THREE.BoxGeometry(0.024, 0.125, 0.065);
  tCamStem.translate(0, 0.995, -0.44);
  carbonParts.push(tCamStem);

  const tCamPod = new THREE.BoxGeometry(0.38, 0.030, 0.060);
  tCamPod.translate(0, 1.055, -0.44);
  accentParts.push(tCamPod);

  for (const side of [-1, 1]) {
    const lens = new THREE.CylinderGeometry(0.011, 0.011, 0.02, 8);
    lens.rotateX(Math.PI / 2);
    lens.translate(side * 0.155, 1.055, -0.405);
    titaniumParts.push(lens);
  }

  // Sleek Dorsal Shark Fin
  const sharkShape = new THREE.Shape();
  sharkShape.moveTo(0, 0);
  sharkShape.lineTo(1.48, -0.17);
  sharkShape.lineTo(1.40, 0.12);
  sharkShape.lineTo(0.36, 0.22);
  sharkShape.lineTo(0, 0.18);
  sharkShape.closePath();
  const sharkFin = new THREE.ExtrudeGeometry(sharkShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    bevelSegments: 1,
  });
  sharkFin.rotateY(Math.PI / 2);
  sharkFin.translate(-0.009, 0.695, -0.58);
  secondaryParts.push(sharkFin);

  // =========================================================================
  // 2. SEAMLESS OVERBITE SIDEPODS, CONTOURED RADIATORS, STEPPED LOUVER FINS & CANNON GULLIES
  // =========================================================================
  const getSidepodStations = (side: number): LoftStation[] => [
    { z: 0.60, cx: side * 0.40, cy: 0.505, rx: 0.31, ryTop: 0.048, ryBot: 0.024, topPower: 3.6, botPower: 3.6 },
    { z: 0.36, cx: side * 0.41, cy: 0.400, rx: 0.34, ryTop: 0.158, ryBot: 0.145, topPower: 3.4, botPower: 2.7 },
    { z: -0.10, cx: side * 0.40, cy: 0.370, rx: 0.35, ryTop: 0.175, ryBot: 0.215, topPower: 3.3, botPower: 2.9 },
    { z: -0.74, cx: side * 0.35, cy: 0.315, rx: 0.30, ryTop: 0.145, ryBot: 0.195, topPower: 2.9, botPower: 3.1 },
    { z: -1.36, cx: side * 0.25, cy: 0.245, rx: 0.20, ryTop: 0.105, ryBot: 0.135, topPower: 2.5, botPower: 3.0 },
    { z: -1.86, cx: side * 0.15, cy: 0.205, rx: 0.10, ryTop: 0.065, ryBot: 0.085, topPower: 2.3, botPower: 2.8 },
  ];

  for (const side of [-1, 1]) {
    // Main Seamless Sidepod Body (inner edge penetrates deeply inside monocoque -> zero seam!)
    primaryParts.push(buildLoftedShell(getSidepodStations(side), 20));

    // Signature RB20 / SF-24 "Bazooka / Cannon" Upper Engine Cover Gullies
    primaryParts.push(
      buildLoftedShell(
        [
          { z: -0.48, cx: side * 0.20, cy: 0.625, rx: 0.095, ryTop: 0.055, ryBot: 0.060, topPower: 2.4, botPower: 2.6 },
          { z: -1.04, cx: side * 0.21, cy: 0.565, rx: 0.092, ryTop: 0.052, ryBot: 0.060, topPower: 2.4, botPower: 2.6 },
          { z: -1.62, cx: side * 0.17, cy: 0.485, rx: 0.072, ryTop: 0.044, ryBot: 0.052, topPower: 2.4, botPower: 2.6 },
          { z: -2.04, cx: side * 0.12, cy: 0.415, rx: 0.048, ryTop: 0.032, ryBot: 0.038, topPower: 2.4, botPower: 2.6 },
        ],
        14
      )
    );

    // Deep Sculpted Carbon Radiator Intake Cavity + Horizontal Flow Splitter Vanes
    const radiatorShroud = buildLoftedShell(
      [
        { z: 0.48, cx: side * 0.485, cy: 0.445, rx: 0.175, ryTop: 0.040, ryBot: 0.046, topPower: 3.2, botPower: 2.6 },
        { z: 0.40, cx: side * 0.485, cy: 0.440, rx: 0.168, ryTop: 0.038, ryBot: 0.044, topPower: 3.2, botPower: 2.6 },
      ],
      14
    );
    carbonParts.push(radiatorShroud);

    const intakeSplitter = new THREE.BoxGeometry(0.28, 0.009, 0.06);
    intakeSplitter.rotateY(side * -0.12);
    intakeSplitter.translate(side * 0.49, 0.448, 0.485);
    carbonParts.push(intakeSplitter);

    // True 3D Stepped Carbon Cooling Louver Gill Slats recessed along Cannon Engine Shoulder (6 slats/side!)
    for (let g = 0; g < 6; g++) {
      const gz = -0.44 - g * 0.125;
      const gy = 0.565 - g * 0.015;
      const gx = side * (0.375 - g * 0.008);
      const slat = new THREE.BoxGeometry(0.115, 0.010, 0.046);
      slat.rotateZ(side * -0.18);
      slat.rotateX(0.22);
      slat.translate(gx, gy, gz);
      carbonParts.push(slat);
    }

    // Flush Sculpted Livery Accent Racing Blade along sidepod lower shoulder
    const sideStripe = buildLoftedShell(
      [
        { z: 0.35, cx: side * 0.745, cy: 0.365, rx: 0.014, ryTop: 0.020, ryBot: 0.016 },
        { z: -0.12, cx: side * 0.746, cy: 0.335, rx: 0.014, ryTop: 0.022, ryBot: 0.016 },
        { z: -0.76, cx: side * 0.646, cy: 0.285, rx: 0.013, ryTop: 0.018, ryBot: 0.014 },
        { z: -1.34, cx: side * 0.448, cy: 0.230, rx: 0.011, ryTop: 0.015, ryBot: 0.012 },
      ],
      8
    );
    accentParts.push(sideStripe);

    // Sleek Twin-Stay Aerodynamic Wing Mirror + Reflective Mirror Glass Inset
    carbonParts.push(
      buildAeroStrut([side * 0.33, 0.575, 0.36], [side * 0.56, 0.645, 0.36], 0.008, 0.005),
      buildAeroStrut([side * 0.58, 0.545, 0.36], [side * 0.61, 0.635, 0.36], 0.007, 0.005)
    );
    const mirrorHousing = buildLoftedShell(
      [
        { z: 0.42, cx: side * 0.60, cy: 0.648, rx: 0.062, ryTop: 0.018, ryBot: 0.015, topPower: 2.6, botPower: 2.8 },
        { z: 0.35, cx: side * 0.61, cy: 0.648, rx: 0.074, ryTop: 0.023, ryBot: 0.019, topPower: 2.8, botPower: 2.8 },
        { z: 0.30, cx: side * 0.61, cy: 0.648, rx: 0.064, ryTop: 0.020, ryBot: 0.016, topPower: 2.8, botPower: 2.8 },
      ],
      10
    );
    carbonParts.push(mirrorHousing);
    const mirrorCap = new THREE.BoxGeometry(0.125, 0.010, 0.075);
    mirrorCap.translate(side * 0.61, 0.668, 0.36);
    primaryParts.push(mirrorCap);

    const mirrorGlass = new THREE.BoxGeometry(0.10, 0.028, 0.008);
    mirrorGlass.translate(side * 0.61, 0.648, 0.292);
    titaniumParts.push(mirrorGlass);

    // Authentic FIA Front Nose Broadcast Camera Pods (mounted symmetrically on nose flanks at Z = +1.52m)
    const noseCamMount = new THREE.BoxGeometry(0.085, 0.024, 0.095);
    noseCamMount.translate(side * 0.275, 0.415, 1.52);
    carbonParts.push(noseCamMount);

    const noseCamLens = new THREE.CylinderGeometry(0.009, 0.009, 0.016, 8);
    noseCamLens.rotateX(Math.PI / 2);
    noseCamLens.translate(side * 0.30, 0.415, 1.572);
    titaniumParts.push(noseCamLens);

    // Sculpted HANS Cockpit Side Headrest Surround
    const headrest = new THREE.BoxGeometry(0.055, 0.12, 0.54);
    headrest.translate(side * 0.245, 0.59, -0.04);
    carbonParts.push(headrest);

    // Metallic Titanium Floor Edge Support Stay Rod (signature 2024-2025 F1 anti-porpoising stay!)
    titaniumParts.push(
      buildAeroStrut([side * 0.48, 0.28, -1.16], [side * 0.76, 0.115, -1.12], 0.0055, 0.0055)
    );
  }

  // Twin Carbon Nose-to-Mainplane Pylons + Multi-Prong Titanium Nose Pitot Airspeed Sensor
  for (const side of [-1, 1]) {
    const nosePylon = new THREE.BoxGeometry(0.016, 0.075, 0.18);
    nosePylon.translate(side * 0.072, 0.125, 2.62);
    carbonParts.push(nosePylon);
  }

  carbonParts.push(buildAeroStrut([0, 0.53, 1.36], [0, 0.625, 1.39], 0.0055, 0.0035));
  titaniumParts.push(
    buildAeroStrut([0, 0.622, 1.37], [0, 0.622, 1.49], 0.0038, 0.0038),
    buildAeroStrut([-0.032, 0.618, 1.40], [0.032, 0.618, 1.40], 0.003, 0.003),
    buildAeroStrut([-0.032, 0.618, 1.40], [-0.032, 0.618, 1.46], 0.0028, 0.0028),
    buildAeroStrut([0.032, 0.618, 1.40], [0.032, 0.618, 1.46], 0.0028, 0.0028)
  );

  // Recessed Dark Cockpit Tub Well + Upper Instrument Coaming
  const cockpitWell = new THREE.BoxGeometry(0.42, 0.15, 0.84);
  cockpitWell.translate(0, 0.515, 0.04);
  carbonParts.push(cockpitWell);

  const coaming = new THREE.BoxGeometry(0.40, 0.036, 0.14);
  coaming.translate(0, 0.61, 0.52);
  carbonParts.push(coaming);

  // =========================================================================
  // 3. FIA 2000mm 4-ELEMENT SWEPT FRONT WING + TITANIUM FLAP ADJUSTERS + CURVED ENDPLATES
  // =========================================================================
  secondaryParts.push(
    buildSweptWingElement({
      halfSpan: 0.985,
      chordCenter: 0.24,
      chordTip: 0.18,
      thickness: 0.032,
      zCenter: 2.74,
      sweepBack: 0.12,
      yCenter: 0.082,
      archDip: 0.028,
      angleOfAttackRad: 0.07,
      spanSegs: 16,
    })
  );
  primaryParts.push(
    buildSweptWingElement({
      halfSpan: 0.980,
      chordCenter: 0.19,
      chordTip: 0.15,
      thickness: 0.026,
      zCenter: 2.59,
      sweepBack: 0.11,
      yCenter: 0.124,
      archDip: 0.036,
      angleOfAttackRad: 0.16,
      spanSegs: 16,
    })
  );
  primaryParts.push(
    buildSweptWingElement({
      halfSpan: 0.975,
      chordCenter: 0.16,
      chordTip: 0.13,
      thickness: 0.022,
      zCenter: 2.46,
      sweepBack: 0.10,
      yCenter: 0.172,
      archDip: 0.042,
      angleOfAttackRad: 0.25,
      spanSegs: 16,
    })
  );
  accentParts.push(
    buildSweptWingElement({
      halfSpan: 0.965,
      chordCenter: 0.11,
      chordTip: 0.10,
      thickness: 0.018,
      zCenter: 2.36,
      sweepBack: 0.08,
      yCenter: 0.216,
      archDip: 0.046,
      angleOfAttackRad: 0.33,
      spanSegs: 16,
    })
  );

  // Machined Metallic Titanium Front Wing Slot-Gap Separators & Flap Adjuster Brackets
  for (const side of [-1, 1]) {
    for (const fx of [0.34, 0.64]) {
      const adjuster = new THREE.BoxGeometry(0.010, 0.030, 0.21);
      adjuster.rotateX(0.30);
      adjuster.translate(side * fx, 0.162 + fx * 0.018, 2.48 - fx * 0.08);
      titaniumParts.push(adjuster);
    }
  }

  // Curved FIA 2024-2025 Front Wing Endplates + Carbon Diveplanes
  const fwEpShape = new THREE.Shape();
  fwEpShape.moveTo(-0.25, 0.0);
  fwEpShape.lineTo(0.26, 0.0);
  fwEpShape.quadraticCurveTo(0.28, 0.17, 0.12, 0.26);
  fwEpShape.lineTo(-0.22, 0.295);
  fwEpShape.quadraticCurveTo(-0.27, 0.16, -0.25, 0.0);
  const fwEpBase = new THREE.ExtrudeGeometry(fwEpShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    bevelSegments: 2,
  });
  fwEpBase.translate(0, 0, -0.012);
  fwEpBase.rotateY(-Math.PI / 2);

  for (const side of [-1, 1]) {
    const ep = fwEpBase.clone();
    ep.rotateZ(side * -0.09);
    ep.translate(side * 0.988, 0.085, 2.48);
    primaryParts.push(ep);

    const dive = new THREE.BoxGeometry(0.052, 0.014, 0.26);
    dive.rotateX(-0.18);
    dive.translate(side * 1.018, 0.195, 2.46);
    carbonParts.push(dive);
  }
  fwEpBase.dispose();

  // =========================================================================
  // 4. VENTURI GROUND-EFFECT CARBON FLOOR, T-TRAY BIB, DIFFUSER & TITANIUM EXHAUST
  // =========================================================================
  const floorShape = new THREE.Shape();
  floorShape.moveTo(-0.74, 0.88);
  floorShape.lineTo(0.74, 0.88);
  floorShape.lineTo(0.80, 0.34);
  floorShape.lineTo(0.80, -1.24);
  floorShape.lineTo(0.55, -1.46);
  floorShape.lineTo(0.54, -2.06);
  floorShape.lineTo(-0.54, -2.06);
  floorShape.lineTo(-0.55, -1.46);
  floorShape.lineTo(-0.80, -1.24);
  floorShape.lineTo(-0.80, 0.34);
  floorShape.closePath();

  const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelSize: 0.007,
    bevelThickness: 0.005,
    bevelSegments: 1,
  });
  floorGeo.rotateX(Math.PI / 2);
  floorGeo.translate(0, 0.088, 0);
  carbonParts.push(floorGeo);

  const tTrayBib = new THREE.BoxGeometry(0.28, 0.026, 0.42);
  tTrayBib.translate(0, 0.072, 1.02);
  carbonParts.push(tTrayBib);

  for (const side of [-1, 1]) {
    const edgeWing = new THREE.BoxGeometry(0.068, 0.042, 1.56);
    edgeWing.rotateZ(side * 0.24);
    edgeWing.translate(side * 0.818, 0.105, -0.44);
    carbonParts.push(edgeWing);

    const edgeStrip = new THREE.BoxGeometry(0.016, 0.018, 1.44);
    edgeStrip.translate(side * 0.848, 0.118, -0.44);
    accentParts.push(edgeStrip);

    for (let f = 0; f < 3; f++) {
      const fence = new THREE.BoxGeometry(0.014, 0.12, 0.36);
      fence.rotateY(side * -0.14);
      fence.translate(side * (0.42 + f * 0.125), 0.135, 0.72 - f * 0.05);
      carbonParts.push(fence);
    }
  }

  // Aggressive Stepped Rear Venturi Diffuser + 4 Strakes + Gurney Trim
  const diffuserRoof = new THREE.BoxGeometry(1.04, 0.034, 0.64);
  diffuserRoof.rotateX(0.32);
  diffuserRoof.translate(0, 0.185, -2.28);
  carbonParts.push(diffuserRoof);

  const diffuserGurney = new THREE.BoxGeometry(1.06, 0.020, 0.018);
  diffuserGurney.translate(0, 0.285, -2.56);
  accentParts.push(diffuserGurney);

  for (const sx of [-0.48, -0.19, 0.19, 0.48]) {
    const strake = new THREE.BoxGeometry(0.020, 0.20, 0.58);
    strake.translate(sx, 0.155, -2.28);
    carbonParts.push(strake);
  }

  // Rear Crash Structure + Brushed Titanium Central Exhaust + Twin Wastegates
  const crashBox = new THREE.BoxGeometry(0.155, 0.155, 0.44);
  crashBox.translate(0, 0.275, -2.50);
  carbonParts.push(crashBox);

  const exhaustOuter = new THREE.CylinderGeometry(0.044, 0.047, 0.32, 14);
  exhaustOuter.rotateX(Math.PI / 2);
  exhaustOuter.translate(0, 0.405, -2.56);
  titaniumParts.push(exhaustOuter);

  const exhaustBore = new THREE.CylinderGeometry(0.034, 0.034, 0.04, 12);
  exhaustBore.rotateX(Math.PI / 2);
  exhaustBore.translate(0, 0.405, -2.71);
  carbonParts.push(exhaustBore);

  for (const side of [-1, 1]) {
    const wastegate = new THREE.CylinderGeometry(0.014, 0.016, 0.26, 8);
    wastegate.rotateX(Math.PI / 2);
    wastegate.translate(side * 0.066, 0.395, -2.55);
    titaniumParts.push(wastegate);
  }

  // =========================================================================
  // 5. FIA 950mm SWAN-NECK REAR WING, BEAM WING, DRS ACTUATOR & VORTEX LOUVER ENDPLATES
  // =========================================================================
  carbonParts.push(
    buildSweptWingElement({
      halfSpan: 0.460,
      chordCenter: 0.22,
      chordTip: 0.19,
      thickness: 0.028,
      zCenter: -2.52,
      sweepBack: 0.02,
      yCenter: 0.415,
      archDip: 0.026,
      angleOfAttackRad: 0.24,
      spanSegs: 10,
    })
  );

  secondaryParts.push(
    buildSweptWingElement({
      halfSpan: 0.468,
      chordCenter: 0.27,
      chordTip: 0.23,
      thickness: 0.040,
      zCenter: -2.52,
      sweepBack: 0.02,
      yCenter: 0.805,
      archDip: 0.044,
      angleOfAttackRad: 0.22,
      spanSegs: 14,
    })
  );

  for (const side of [-1, 1]) {
    const pylonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.056, 0.36, -2.42),
      new THREE.Vector3(side * 0.062, 0.68, -2.38),
      new THREE.Vector3(side * 0.062, 0.885, -2.42),
      new THREE.Vector3(side * 0.062, 0.865, -2.53),
    ]);
    carbonParts.push(new THREE.TubeGeometry(pylonCurve, 10, 0.015, 6, false));
  }

  const drsPod = new THREE.BoxGeometry(0.064, 0.076, 0.21);
  drsPod.translate(0, 0.89, -2.48);
  carbonParts.push(drsPod);

  // Titanium DRS Actuator Push-Link Rod
  titaniumParts.push(buildAeroStrut([0, 0.90, -2.57], [0, 0.945, -2.65], 0.007, 0.007));

  const rwEpShape = new THREE.Shape();
  rwEpShape.moveTo(-0.18, 0.0);
  rwEpShape.lineTo(0.16, 0.0);
  rwEpShape.quadraticCurveTo(0.22, 0.28, 0.20, 0.56);
  rwEpShape.quadraticCurveTo(0.16, 0.64, -0.02, 0.64);
  rwEpShape.lineTo(-0.20, 0.60);
  rwEpShape.quadraticCurveTo(-0.23, 0.32, -0.18, 0.0);
  const rwEpBase = new THREE.ExtrudeGeometry(rwEpShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    bevelSegments: 2,
  });
  rwEpBase.translate(0, 0, -0.011);
  rwEpBase.rotateY(-Math.PI / 2);

  for (const side of [-1, 1]) {
    const rep = rwEpBase.clone();
    rep.translate(side * 0.475, 0.34, -2.54);
    carbonParts.push(rep);

    // Flush Team-Color Livery Panel on outer rear wing endplate face
    const repFlash = new THREE.BoxGeometry(0.009, 0.18, 0.28);
    repFlash.translate(side * 0.491, 0.78, -2.54);
    primaryParts.push(repFlash);

    // 3 Sculpted Trailing-Edge Vortex Cutout Louver Strakes on Rear Endplates
    for (let l = 0; l < 3; l++) {
      const louver = new THREE.BoxGeometry(0.026, 0.012, 0.075);
      louver.rotateY(side * 0.26);
      louver.translate(side * 0.486, 0.46 + l * 0.055, -2.69);
      titaniumParts.push(louver);
    }
  }
  rwEpBase.dispose();

  const drsFlapGeo = buildSweptWingElement({
    halfSpan: 0.460,
    chordCenter: 0.20,
    chordTip: 0.18,
    thickness: 0.026,
    zCenter: 0.045,
    sweepBack: 0.015,
    yCenter: 0.012,
    archDip: 0.032,
    angleOfAttackRad: 0.78,
    spanSegs: 12,
  });

  // =========================================================================
  // 6. EXPOSED DOUBLE-WISHBONE SUSPENSION, MULTI-PART BRAKE DUCTS & WHEEL WINGLETS
  // =========================================================================
  for (const side of [-1, 1]) {
    carbonParts.push(
      buildAeroStrut([side * 0.21, 0.435, 1.98], [side * 0.675, 0.415, 1.85], 0.016, 0.007),
      buildAeroStrut([side * 0.25, 0.420, 1.54], [side * 0.675, 0.415, 1.83], 0.016, 0.007),
      buildAeroStrut([side * 0.20, 0.255, 1.94], [side * 0.675, 0.245, 1.85], 0.017, 0.008),
      buildAeroStrut([side * 0.24, 0.245, 1.50], [side * 0.675, 0.245, 1.81], 0.017, 0.008),
      buildAeroStrut([side * 0.23, 0.335, 1.78], [side * 0.670, 0.335, 1.79], 0.011, 0.006),
      buildAeroStrut([side * 0.24, 0.255, 1.72], [side * 0.665, 0.410, 1.84], 0.011, 0.011)
    );

    // Multi-Part Sculpted Front Carbon Brake Duct Cake-Tin + Upper Cooling Scoop
    const frontCakeTin = new THREE.CylinderGeometry(0.185, 0.185, 0.048, 16);
    frontCakeTin.rotateZ(Math.PI / 2);
    frontCakeTin.translate(side * 0.678, 0.360, 1.840);
    carbonParts.push(frontCakeTin);

    const frontBrakeScoop = new THREE.BoxGeometry(0.056, 0.125, 0.13);
    frontBrakeScoop.translate(side * 0.642, 0.405, 1.89);
    carbonParts.push(frontBrakeScoop);

    // Iconic FIA Curved Carbon Over-Wheel Wake Deflector Winglet
    const deflectorCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.665, 0.36, 2.18),
      new THREE.Vector3(side * 0.675, 0.64, 2.02),
      new THREE.Vector3(side * 0.680, 0.735, 1.78),
      new THREE.Vector3(side * 0.672, 0.635, 1.52),
    ]);
    carbonParts.push(new THREE.TubeGeometry(deflectorCurve, 12, 0.020, 6, false));

    // Rear Double Wishbones + Driveshaft + Pushrod + Titanium Toe-Link
    carbonParts.push(
      buildAeroStrut([side * 0.16, 0.395, -1.54], [side * 0.575, 0.415, -1.75], 0.017, 0.008),
      buildAeroStrut([side * 0.11, 0.370, -2.04], [side * 0.575, 0.415, -1.77], 0.017, 0.008),
      buildAeroStrut([side * 0.17, 0.215, -1.52], [side * 0.575, 0.245, -1.75], 0.018, 0.009),
      buildAeroStrut([side * 0.11, 0.205, -2.04], [side * 0.575, 0.245, -1.77], 0.018, 0.009),
      buildAeroStrut([side * 0.14, 0.415, -1.80], [side * 0.560, 0.275, -1.76], 0.012, 0.012)
    );
    titaniumParts.push(
      buildAeroStrut([side * 0.14, 0.310, -1.76], [side * 0.570, 0.320, -1.76], 0.011, 0.011)
    );

    // Multi-Part Rear Brake Duct Cake-Tin + Aero Cascade Winglets
    const rearCakeTin = new THREE.CylinderGeometry(0.185, 0.185, 0.052, 16);
    rearCakeTin.rotateZ(Math.PI / 2);
    rearCakeTin.translate(side * 0.575, 0.360, -1.760);
    carbonParts.push(rearCakeTin);

    const rearWinglet = new THREE.BoxGeometry(0.062, 0.014, 0.22);
    rearWinglet.rotateX(0.18);
    rearWinglet.translate(side * 0.542, 0.255, -1.80);
    carbonParts.push(rearWinglet);
  }

  // =========================================================================
  // 7. GRADE-5 TITANIUM CARBON-CLAD HALO + CENTRAL AERO PYLON
  // =========================================================================
  const haloCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.30, 0.655, -0.34),
    new THREE.Vector3(-0.295, 0.815, 0.10),
    new THREE.Vector3(-0.165, 0.875, 0.49),
    new THREE.Vector3(0, 0.888, 0.60),
    new THREE.Vector3(0.165, 0.875, 0.49),
    new THREE.Vector3(0.295, 0.815, 0.10),
    new THREE.Vector3(0.30, 0.655, -0.34),
  ]);
  carbonParts.push(new THREE.TubeGeometry(haloCurve, 24, 0.030, 8, false));

  const haloPylon = buildAeroStrut([0, 0.58, 0.67], [0, 0.878, 0.59], 0.020, 0.015);
  carbonParts.push(haloPylon);

  // Merge all 5 static material groups into ultra-lean GPU draw buffers!
  const primaryBodyMerged = mergeSafe(primaryParts);
  const secondaryTrimMerged = mergeSafe(secondaryParts);
  const accentAeroMerged = mergeSafe(accentParts);
  const carbonAeroMerged = mergeSafe(carbonParts);
  const titaniumAeroMerged = mergeSafe(titaniumParts);

  // =========================================================================
  // 8. CONFORMAL CURVED UV DECAL PANELS (NOSE #77 + SIDEPOD WORDMARK + SHARK FIN + DRS BANNER)
  // =========================================================================
  const leftSidepodSt = getSidepodStations(1);
  const rightSidepodSt = getSidepodStations(-1);

  const staticDecalParts: THREE.BufferGeometry[] = [
    // Q0: Conformal Curved Nose Cone Racing Number & Shield Crest (6x6 wrap matching exact monocoque crown!)
    buildConformalGridDecal(6, 6, 0.0, 0.5, 0.5, 1.0, (uf, vf) => {
      const z = 2.34 - vf * 0.76; // 2.34 (bottom/front) -> 1.58 (top/rear)
      const theta = Math.PI * (0.74 - uf * 0.48); // -X shoulder -> +X shoulder
      const pt = sampleLoftedPoint(monocoqueStations, z, theta, 0.008);
      return [pt[0], pt[1] + 0.003, pt[2]];
    }),
    // Q1: Left Sidepod (+X flank) Conformal Curved Constructor Wordmark (8x4 wrap hugging convex bulge & taper!)
    buildConformalGridDecal(8, 4, 0.5, 0.5, 1.0, 1.0, (uf, vf) => {
      const z = 0.28 - uf * 1.12; // +0.28 (front/left) -> -0.84 (rear/right)
      const theta = -0.02 + vf * 0.66; // just above accent blade -> upper shoulder
      return sampleLoftedPoint(leftSidepodSt, z, theta, 0.010);
    }),
    // Q1: Right Sidepod (-X flank) Conformal Curved Constructor Wordmark
    buildConformalGridDecal(8, 4, 0.5, 0.5, 1.0, 1.0, (uf, vf) => {
      const z = -0.84 + uf * 1.12; // -0.84 (rear/left) -> +0.28 (front/right)
      const theta = Math.PI + 0.02 - vf * 0.66;
      return sampleLoftedPoint(rightSidepodSt, z, theta, 0.010);
    }),
    // Q3: Dorsal Shark Fin (+X flank) Racing Number & Flag Stripes
    buildQuadDecal(
      [0.016, 0.895, -0.82],
      [0.016, 0.835, -1.62],
      [0.016, 0.695, -0.82],
      [0.016, 0.625, -1.62],
      0.5,
      0.0,
      1.0,
      0.5
    ),
    // Q3: Dorsal Shark Fin (-X flank) Racing Number & Flag Stripes
    buildQuadDecal(
      [-0.016, 0.835, -1.62],
      [-0.016, 0.895, -0.82],
      [-0.016, 0.625, -1.62],
      [-0.016, 0.695, -0.82],
      0.5,
      0.0,
      1.0,
      0.5
    ),
  ];
  const staticDecalsMerged = mergeSafe(staticDecalParts);

  // Q2: Conformal Curved Rear Wing DRS Flap Banner (hugs exact 45-degree rear face + archDip!)
  const drsWingDecalGeo = buildConformalGridDecal(10, 2, 0.0, 0.0, 0.5, 0.5, (uf, vf) => {
    const s = 1 - uf * 2; // +1 (+X, viewer left from chase) -> -1 (-X, viewer right from chase)
    const absS = Math.abs(s);
    const x = s * 0.435;
    const chord = 0.20 + (0.18 - 0.20) * absS;
    const zOff = 0.045 - 0.015 * Math.pow(absS, 1.25);
    const yOff = 0.012 + 0.032 * Math.pow(absS, 1.55);
    const lz = (0.44 - vf * 0.88) * chord; // bottom-front (+lz) -> top-rear (-lz)
    const ly = -0.018; // rear-facing underside + 5mm clearance
    const cosA = Math.cos(0.78);
    const sinA = Math.sin(0.78);
    const rz = lz * cosA + ly * sinA;
    const ry = -lz * sinA + ly * cosA;
    return [x, yOff + ry, zOff + rz - 0.008];
  });

  // =========================================================================
  // 9. WHEELS, 6-PISTON BRAKE CALIPER, HELMET, DRIVER TORSO & BUTTERFLY STEERING WHEEL
  // =========================================================================
  const wheelFrontTireGeo = buildRoundedF1Tire(0.360, 0.305, 28);
  const wheelRearTireGeo = buildRoundedF1Tire(0.360, 0.405, 28);

  const frontWheelCoverGeo = new THREE.CylinderGeometry(0.228, 0.228, 0.275, 18);
  frontWheelCoverGeo.rotateZ(Math.PI / 2);

  const rearWheelCoverGeo = new THREE.CylinderGeometry(0.228, 0.228, 0.375, 18);
  rearWheelCoverGeo.rotateZ(Math.PI / 2);

  const brakeDiscGeo = new THREE.CylinderGeometry(0.178, 0.178, 0.048, 24);
  brakeDiscGeo.rotateZ(Math.PI / 2);

  // Anodized 6-Piston Brembo-Style Brake Caliper hugging the bottom-front quadrant of the brake disc
  const caliperGeo = new THREE.BoxGeometry(0.072, 0.135, 0.095);

  const contactShadowGeo = new THREE.PlaneGeometry(2.38, 6.15);
  contactShadowGeo.rotateX(-Math.PI / 2);

  // Curved Translucent Polycarbonate Cockpit Wind-Deflector Strip ahead of Halo pylon
  const windDeflectorGeo = new THREE.CylinderGeometry(0.21, 0.22, 0.052, 12, 1, true, -Math.PI * 0.32, Math.PI * 0.64);

  // Sculpted aerodynamic F1 driver helmet + rear aero spoiler + racing suit shoulders
  const helmetGeo = new THREE.SphereGeometry(0.156, 20, 14);
  helmetGeo.scale(0.94, 0.98, 1.15);

  const helmetSpoilerGeo = new THREE.BoxGeometry(0.172, 0.042, 0.085);
  helmetSpoilerGeo.rotateX(-0.22);

  const visorGeo = new THREE.CylinderGeometry(0.158, 0.158, 0.062, 16, 1, true, -Math.PI * 0.37, Math.PI * 0.74);

  const driverTorsoGeo = new THREE.CylinderGeometry(0.18, 0.21, 0.22, 12);
  driverTorsoGeo.scale(1.15, 1.0, 0.72);

  const steeringBodyGeo = buildF1ButterflySteeringWheel();
  const steeringDialsGeo = buildColorCodedSteeringButtons();

  // Volumetric Mach-Diamond Exhaust Plasma Plumes (multi-ring tapered open cylinders, uv.y=1 at bore Z=0 -> uv.y=0 at rear tip)
  const exhaustFlameOuterGeo = new THREE.CylinderGeometry(0.056, 0.018, 0.68, 16, 10, true);
  exhaustFlameOuterGeo.rotateX(Math.PI / 2);
  exhaustFlameOuterGeo.translate(0, 0, -0.34);

  const exhaustFlameInnerGeo = new THREE.CylinderGeometry(0.032, 0.010, 0.44, 12, 8, true);
  exhaustFlameInnerGeo.rotateX(Math.PI / 2);
  exhaustFlameInnerGeo.translate(0, 0, -0.22);

  sharedGeos = {
    primaryBodyMerged,
    secondaryTrimMerged,
    accentAeroMerged,
    carbonAeroMerged,
    titaniumAeroMerged,
    caliperGeo,
    staticDecalsMerged,
    drsWingDecalGeo,
    drsFlapGeo,
    rainLightGeo: new THREE.BoxGeometry(0.060, 0.130, 0.036),
    windDeflectorGeo,
    helmetGeo,
    helmetSpoilerGeo,
    visorGeo,
    driverTorsoGeo,
    wheelFrontTireGeo,
    wheelRearTireGeo,
    frontWheelCoverGeo,
    rearWheelCoverGeo,
    sidewallDiscGeo: new THREE.CircleGeometry(0.340, 24),
    brakeDiscGeo,
    contactShadowGeo,
    steeringBodyGeo,
    steeringDialsGeo,
    steeringScreenGeo: new THREE.PlaneGeometry(0.178, 0.090),
    exhaustFlameOuterGeo,
    exhaustFlameInnerGeo,
    dispose: () => {
      primaryBodyMerged.dispose();
      secondaryTrimMerged.dispose();
      accentAeroMerged.dispose();
      carbonAeroMerged.dispose();
      titaniumAeroMerged.dispose();
      caliperGeo.dispose();
      staticDecalsMerged.dispose();
      drsWingDecalGeo.dispose();
      drsFlapGeo.dispose();
      sharedGeos!.rainLightGeo.dispose();
      windDeflectorGeo.dispose();
      helmetGeo.dispose();
      helmetSpoilerGeo.dispose();
      visorGeo.dispose();
      driverTorsoGeo.dispose();
      wheelFrontTireGeo.dispose();
      wheelRearTireGeo.dispose();
      frontWheelCoverGeo.dispose();
      rearWheelCoverGeo.dispose();
      sharedGeos!.sidewallDiscGeo.dispose();
      brakeDiscGeo.dispose();
      contactShadowGeo.dispose();
      steeringBodyGeo.dispose();
      steeringDialsGeo.dispose();
      sharedGeos!.steeringScreenGeo.dispose();
      exhaustFlameOuterGeo.dispose();
      exhaustFlameInnerGeo.dispose();
    },
  };

  return sharedGeos;
}

function releaseSharedGeometries(): void {
  sharedRefCount = Math.max(0, sharedRefCount - 1);
  if (sharedRefCount === 0 && sharedGeos) {
    sharedGeos.dispose();
    sharedGeos = null;
  }
}

export function buildF1CarRig(
  config: CarAppearanceConfig,
  textures: ProceduralTexturePack,
  castShadow: boolean
): F1CarRig {
  const geos = acquireSharedGeometries();
  const root = new THREE.Group();
  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);
  // Sprung monocoque/aero chassis group: pitches on braking/accel, rolls in corners, compresses under aero downforce
  const sprungBodyGroup = new THREE.Group();
  bodyTiltGroup.add(sprungBodyGroup);

  const isGhost = Boolean(config.isGhost);
  const useClearcoat = Boolean(config.isPlayer) && !isGhost;
  const driverNum = config.driverNumber ?? 77;
  const teamLabel = config.teamName ?? 'APEX WORKS';

  // 1. Flagship Automotive PBR Materials
  const bodyMat: THREE.MeshStandardMaterial = useClearcoat
    ? new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(config.primaryColor),
        metalness: config.finish === 'METALLIC' ? 0.58 : config.finish === 'CARBON' ? 0.34 : 0.16,
        roughness: config.finish === 'METALLIC' ? 0.16 : config.finish === 'CARBON' ? 0.38 : 0.56,
        clearcoat: config.finish === 'METALLIC' ? 1.0 : 0.22,
        clearcoatRoughness: 0.07,
        envMapIntensity: 1.32,
        map: config.finish === 'CARBON' ? textures.carbonMap : null,
        bumpMap: config.finish === 'CARBON' ? textures.carbonBump : null,
        bumpScale: 0.008,
      })
    : new THREE.MeshStandardMaterial({
        color: new THREE.Color(isGhost ? '#22d3ee' : config.primaryColor),
        metalness: isGhost ? 0.2 : config.finish === 'METALLIC' ? 0.54 : 0.20,
        roughness: isGhost ? 0.25 : config.finish === 'METALLIC' ? 0.22 : 0.54,
        envMapIntensity: 1.15,
        map: config.finish === 'CARBON' && !isGhost ? textures.carbonMap : null,
        transparent: isGhost,
        opacity: isGhost ? 0.36 : 1.0,
        depthWrite: !isGhost,
      });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(isGhost ? '#0891b2' : config.secondaryColor),
    roughness: 0.36,
    metalness: 0.38,
    transparent: isGhost,
    opacity: isGhost ? 0.32 : 1.0,
    depthWrite: !isGhost,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(isGhost ? '#67e8f9' : config.accentColor),
    roughness: 0.22,
    metalness: 0.58,
    emissive: isGhost ? new THREE.Color('#06b6d4') : new THREE.Color('#000000'),
    emissiveIntensity: isGhost ? 0.7 : 0,
    transparent: isGhost,
    opacity: isGhost ? 0.45 : 1.0,
    depthWrite: !isGhost,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: isGhost ? '#0e7490' : '#ffffff',
    map: isGhost ? null : textures.carbonMap,
    bumpMap: isGhost ? null : textures.carbonBump,
    bumpScale: 0.011,
    roughness: 0.44,
    metalness: 0.28,
    transparent: isGhost,
    opacity: isGhost ? 0.28 : 1.0,
    depthWrite: !isGhost,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: isGhost ? '#67e8f9' : '#cfd6e2',
    metalness: 0.94,
    roughness: 0.18,
    envMapIntensity: 1.4,
    transparent: isGhost,
    opacity: isGhost ? 0.35 : 1.0,
    depthWrite: !isGhost,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: '#d97706',
    metalness: 0.85,
    roughness: 0.22,
  });

  const rubberMat = new THREE.MeshStandardMaterial({
    color: isGhost ? '#155e75' : '#ffffff',
    map: isGhost ? null : textures.tireTreadMap,
    bumpMap: isGhost ? null : textures.tireTreadBump,
    bumpScale: 0.008,
    roughness: 0.84,
    metalness: 0.05,
    transparent: isGhost,
    opacity: isGhost ? 0.3 : 1.0,
    depthWrite: !isGhost,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(isGhost ? '#38bdf8' : config.rimColor),
    metalness: 0.82,
    roughness: 0.22,
    transparent: isGhost,
    opacity: isGhost ? 0.35 : 1.0,
    depthWrite: !isGhost,
  });

  // Procedural Multi-Tone F1 Racing Helmet Livery (Hero car gets custom crisp livery map!)
  let helmetTex: THREE.CanvasTexture | null = null;
  if (useClearcoat) {
    helmetTex = createHelmetLiveryTexture(config.helmetColor, config.accentColor, driverNum, textures.maxAniso);
  }

  const helmetMat: THREE.MeshStandardMaterial = useClearcoat
    ? new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: helmetTex,
        metalness: 0.32,
        roughness: 0.10,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
      })
    : new THREE.MeshStandardMaterial({
        color: new THREE.Color(isGhost ? '#a5f3fc' : config.helmetColor),
        metalness: 0.40,
        roughness: 0.20,
        transparent: isGhost,
        opacity: isGhost ? 0.4 : 1.0,
        depthWrite: !isGhost,
      });

  const visorMat: THREE.MeshStandardMaterial = useClearcoat
    ? new THREE.MeshPhysicalMaterial({
        color: '#081224',
        metalness: 0.94,
        roughness: 0.05,
        iridescence: 0.88,
        iridescenceIOR: 1.45,
        side: THREE.DoubleSide,
      })
    : new THREE.MeshStandardMaterial({
        color: '#060912',
        metalness: 0.96,
        roughness: 0.05,
        transparent: isGhost,
        opacity: isGhost ? 0.4 : 1.0,
        side: THREE.DoubleSide,
      });

  const brakeDiscMat = createCarbonBrakeDiscShaderMaterial();

  const rainLightMat = new THREE.MeshStandardMaterial({
    color: '#3a0606',
    emissive: new THREE.Color('#ff1500'),
    emissiveIntensity: 0,
    roughness: 0.2,
  });

  const windDeflectorMat = new THREE.MeshStandardMaterial({
    color: '#d8e4f5',
    transparent: true,
    opacity: 0.34,
    roughness: 0.08,
    metalness: 0.2,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const setShadows = (mesh: THREE.Mesh) => {
    mesh.castShadow = castShadow && !isGhost;
    mesh.receiveShadow = !isGhost;
  };

  // 2. ONLY 5 MERGED STATIC AERO MESHES PER CAR (mounted on sprung chassis!)
  const primaryMesh = new THREE.Mesh(geos.primaryBodyMerged, bodyMat);
  setShadows(primaryMesh);
  sprungBodyGroup.add(primaryMesh);

  const secondaryMesh = new THREE.Mesh(geos.secondaryTrimMerged, secondaryMat);
  setShadows(secondaryMesh);
  sprungBodyGroup.add(secondaryMesh);

  const accentMesh = new THREE.Mesh(geos.accentAeroMerged, accentMat);
  sprungBodyGroup.add(accentMesh);

  const carbonMesh = new THREE.Mesh(geos.carbonAeroMerged, carbonMat);
  setShadows(carbonMesh);
  sprungBodyGroup.add(carbonMesh);

  const titaniumMesh = new THREE.Mesh(geos.titaniumAeroMerged, titaniumMat);
  sprungBodyGroup.add(titaniumMesh);

  // 3. Conformal Livery Decals (Nose #77, Sidepods, Shark Fin, Rear Wing — Player Hero Car!)
  let decalTex: THREE.CanvasTexture | null = null;
  let decalMat: THREE.MeshStandardMaterial | null = null;
  if (useClearcoat) {
    decalTex = createCarDecalAtlas(teamLabel, driverNum, config.accentColor, textures.maxAniso);
    decalMat = new THREE.MeshStandardMaterial({
      map: decalTex,
      transparent: true,
      alphaTest: 0.06,
      roughness: 0.24,
      metalness: 0.22,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const staticDecalsMesh = new THREE.Mesh(geos.staticDecalsMerged, decalMat);
    sprungBodyGroup.add(staticDecalsMesh);
  }

  // 4. Hinged Animated DRS Top Flap (+ Rear Wing Branding Decal!)
  const drsFlapPivot = new THREE.Group();
  drsFlapPivot.position.set(0, 0.925, -2.66);
  const drsFlapMesh = new THREE.Mesh(geos.drsFlapGeo, accentMat);
  drsFlapPivot.add(drsFlapMesh);
  if (decalMat) {
    const drsDecalMesh = new THREE.Mesh(geos.drsWingDecalGeo, decalMat);
    drsFlapPivot.add(drsDecalMesh);
  }
  sprungBodyGroup.add(drsFlapPivot);

  // 5. FIA Rear Rain / ERS Strobe LED, Dual-Cone Additive Exhaust Backfire Flame & Wind Deflector
  const rainLight = new THREE.Mesh(geos.rainLightGeo, rainLightMat);
  rainLight.position.set(0, 0.28, -2.725);
  sprungBodyGroup.add(rainLight);

  let exhaustFlameGroup: THREE.Group | null = null;
  let exhaustFlameOuterMat: THREE.ShaderMaterial | null = null;
  let exhaustFlameInnerMat: THREE.ShaderMaterial | null = null;
  if (!isGhost) {
    exhaustFlameGroup = new THREE.Group();
    exhaustFlameGroup.position.set(0, 0.405, -2.71);
    exhaustFlameGroup.visible = false;

    exhaustFlameOuterMat = createExhaustPlasmaShaderMaterial();
    exhaustFlameInnerMat = createExhaustPlasmaShaderMaterial();
    exhaustFlameGroup.add(new THREE.Mesh(geos.exhaustFlameOuterGeo, exhaustFlameOuterMat));
    exhaustFlameGroup.add(new THREE.Mesh(geos.exhaustFlameInnerGeo, exhaustFlameInnerMat));
    sprungBodyGroup.add(exhaustFlameGroup);

    const windDeflector = new THREE.Mesh(geos.windDeflectorGeo, windDeflectorMat);
    windDeflector.position.set(0, 0.625, 0.48);
    sprungBodyGroup.add(windDeflector);
  }

  // 6. Driver Helmet (with G-Force Pivot!), Rear Aero Spoiler, Iridium Visor & Racing Suit Shoulders
  const driverHeadGroup = new THREE.Group();
  const helmetPivot = new THREE.Group();
  helmetPivot.position.set(0, 0.725, -0.10);

  const helmet = new THREE.Mesh(geos.helmetGeo, helmetMat);
  helmet.rotation.y = -Math.PI / 2; // Align helmet texture centerline forward (+Z)
  helmetPivot.add(helmet);

  const helmetSpoiler = new THREE.Mesh(geos.helmetSpoilerGeo, accentMat);
  helmetSpoiler.position.set(0, 0.030, -0.145);
  helmetPivot.add(helmetSpoiler);

  const visor = new THREE.Mesh(geos.visorGeo, visorMat);
  visor.position.set(0, 0.017, 0.022);
  helmetPivot.add(visor);

  driverHeadGroup.add(helmetPivot);

  const driverTorso = new THREE.Mesh(geos.driverTorsoGeo, secondaryMat);
  driverTorso.position.set(0, 0.54, -0.10);
  driverHeadGroup.add(driverTorso);
  sprungBodyGroup.add(driverHeadGroup);

  // 7. Sculpted Carbon Butterfly OLED Steering Wheel with Color-Coded FIA Encoders (Player Cockpit POV only)
  let steeringWheelPivot: THREE.Group | null = null;
  let oledDisplay: OledSteeringWheelDisplay | null = null;
  let steeringDialsMat: THREE.MeshStandardMaterial | null = null;
  if (config.isPlayer && !isGhost) {
    steeringWheelPivot = new THREE.Group();
    steeringWheelPivot.position.set(0, 0.715, 0.54);
    steeringWheelPivot.rotation.x = 0.34;

    const wheelBody = new THREE.Mesh(geos.steeringBodyGeo, carbonMat);
    steeringWheelPivot.add(wheelBody);

    steeringDialsMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.45,
    });
    const wheelDials = new THREE.Mesh(geos.steeringDialsGeo, steeringDialsMat);
    steeringWheelPivot.add(wheelDials);

    oledDisplay = new OledSteeringWheelDisplay();
    const screenMat = new THREE.MeshBasicMaterial({ map: oledDisplay.texture });
    const screenMesh = new THREE.Mesh(geos.steeringScreenGeo, screenMat);
    screenMesh.position.set(0, 0.012, -0.016);
    screenMesh.rotation.y = Math.PI;
    steeringWheelPivot.add(screenMesh);

    sprungBodyGroup.add(steeringWheelPivot);
  }

  // 8. 4 Exact FIA 18-Inch Pirelli Wheels + Glowing Brake Discs + 6-Piston Gold Brembo Brake Calipers
  const sharedSidewallMat = new THREE.MeshStandardMaterial({
    map: isGhost ? null : textures.tireSidewallMaps[config.compound],
    color: isGhost ? '#38bdf8' : '#ffffff',
    roughness: 0.52,
    metalness: 0.18,
    transparent: isGhost,
    opacity: isGhost ? 0.35 : 1.0,
  });
  const tireSidewallMats: THREE.MeshStandardMaterial[] = [sharedSidewallMat];
  const wheelSpinGroups: THREE.Group[] = [];
  const frontWheelPivots: THREE.Group[] = [];

  const wheelDefs = [
    { x: -0.8475, y: 0.360, z: 1.840, isFront: true, side: -1 },
    { x: 0.8475, y: 0.360, z: 1.840, isFront: true, side: 1 },
    { x: -0.7975, y: 0.360, z: -1.760, isFront: false, side: -1 },
    { x: 0.7975, y: 0.360, z: -1.760, isFront: false, side: 1 },
  ];

  for (const wd of wheelDefs) {
    const pivot = new THREE.Group();
    pivot.position.set(wd.x, wd.y, wd.z);
    bodyTiltGroup.add(pivot);
    if (wd.isFront) frontWheelPivots.push(pivot);

    if (config.isPlayer && !isGhost) {
      const innerOffset = -wd.side * (wd.isFront ? 0.135 : 0.185);
      const brakeDisc = new THREE.Mesh(geos.brakeDiscGeo, brakeDiscMat);
      brakeDisc.position.set(innerOffset, 0, 0);
      pivot.add(brakeDisc);

      // Anodized 6-Piston Brake Caliper gripping front-lower rim of disc
      const caliper = new THREE.Mesh(geos.caliperGeo, caliperMat);
      caliper.position.set(innerOffset, -0.085, 0.105);
      caliper.rotation.x = 0.42;
      pivot.add(caliper);
    }

    const spinGroup = new THREE.Group();
    pivot.add(spinGroup);
    wheelSpinGroups.push(spinGroup);

    const tireMesh = new THREE.Mesh(
      wd.isFront ? geos.wheelFrontTireGeo : geos.wheelRearTireGeo,
      rubberMat
    );
    setShadows(tireMesh);
    spinGroup.add(tireMesh);

    const coverMesh = new THREE.Mesh(
      wd.isFront ? geos.frontWheelCoverGeo : geos.rearWheelCoverGeo,
      rimMat
    );
    spinGroup.add(coverMesh);

    const outerX = wd.side * (wd.isFront ? 0.151 : 0.201);
    const swDisc = new THREE.Mesh(geos.sidewallDiscGeo, sharedSidewallMat);
    swDisc.position.set(outerX, 0, 0);
    swDisc.rotation.y = wd.side > 0 ? Math.PI / 2 : -Math.PI / 2;
    spinGroup.add(swDisc);
  }

  // 9. Grounded Soft Elliptical Contact Shadow Plane
  let contactShadowMat: THREE.MeshBasicMaterial | null = null;
  if (!isGhost) {
    contactShadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(geos.contactShadowGeo, contactShadowMat);
    shadowPlane.position.set(0, 0.022, 0.06);
    root.add(shadowPlane);
  }

  const rig: F1CarRig = {
    root,
    bodyMat,
    secondaryMat,
    accentMat,
    rimMat,
    helmetMat,
    brakeDiscMat,
    rainLightMat,
    tireSidewallMats,
    drsFlapPivot,
    frontWheelPivots: [frontWheelPivots[0], frontWheelPivots[1]],
    wheelSpinGroups,
    steeringWheelPivot,
    oledDisplay,
    currentCompound: config.compound,

    applyAppearance: (cfg, texPack) => {
      if (isGhost) return;
      bodyMat.color.set(cfg.primaryColor);
      bodyMat.metalness = cfg.finish === 'METALLIC' ? 0.58 : cfg.finish === 'CARBON' ? 0.34 : 0.16;
      bodyMat.roughness = cfg.finish === 'METALLIC' ? 0.16 : cfg.finish === 'CARBON' ? 0.38 : 0.56;
      if (bodyMat instanceof THREE.MeshPhysicalMaterial) {
        bodyMat.clearcoat = cfg.finish === 'METALLIC' ? 1.0 : 0.22;
      }
      bodyMat.map = cfg.finish === 'CARBON' ? texPack.carbonMap : null;
      bodyMat.bumpMap = cfg.finish === 'CARBON' ? texPack.carbonBump : null;
      bodyMat.needsUpdate = true;

      secondaryMat.color.set(cfg.secondaryColor);
      accentMat.color.set(cfg.accentColor);
      rimMat.color.set(cfg.rimColor);

      const newNum = cfg.driverNumber ?? driverNum;
      const newTeam = cfg.teamName ?? teamLabel;

      if (useClearcoat) {
        helmetTex?.dispose();
        helmetTex = createHelmetLiveryTexture(cfg.helmetColor, cfg.accentColor, newNum, texPack.maxAniso);
        helmetMat.map = helmetTex;
        helmetMat.needsUpdate = true;

        if (decalMat) {
          decalTex?.dispose();
          decalTex = createCarDecalAtlas(newTeam, newNum, cfg.accentColor, texPack.maxAniso);
          decalMat.map = decalTex;
          decalMat.needsUpdate = true;
        }
      } else {
        helmetMat.color.set(cfg.helmetColor);
      }

      rig.currentCompound = cfg.compound;
      sharedSidewallMat.map = texPack.tireSidewallMaps[cfg.compound];
      sharedSidewallMat.needsUpdate = true;
    },

    updateVisuals: (p) => {
      root.position.set(p.x, p.y, p.z);
      root.rotation.set(0, p.heading, 0);
      bodyTiltGroup.rotation.set(-p.pitchRad, 0, p.bankingRad);

      // Active 4-corner suspension dive, squat, roll & ground-effect aero heave (wheels stay planted!)
      sprungBodyGroup.position.y = p.chassisHeaveM ?? 0;
      sprungBodyGroup.rotation.x = p.chassisPitchRad ?? 0;
      sprungBodyGroup.rotation.z = p.chassisRollRad ?? 0;

      driverHeadGroup.visible = !p.cockpitPov;
      if (!p.cockpitPov) {
        // Authentic F1 driver helmet apex-look & G-force lateral/braking neck tilt
        const targetHeadYaw = p.steerAngle * 0.42;
        const targetHeadRoll = Math.max(-0.20, Math.min(0.20, -(p.chassisRollRad ?? 0) * 4.5));
        const targetHeadPitch = Math.max(-0.08, Math.min(0.14, -(p.longitudinalG ?? 0) * 0.022));
        helmetPivot.rotation.y += (targetHeadYaw - helmetPivot.rotation.y) * 0.22;
        helmetPivot.rotation.z += (targetHeadRoll - helmetPivot.rotation.z) * 0.22;
        helmetPivot.rotation.x += (targetHeadPitch - helmetPivot.rotation.x) * 0.22;
      }

      frontWheelPivots[0].rotation.y = p.steerAngle;
      frontWheelPivots[1].rotation.y = p.steerAngle;
      if (steeringWheelPivot) {
        steeringWheelPivot.rotation.z = -p.steerAngle * 2.4;
      }

      // Independent front (visibly slows on lockup!) and rear (visibly over-spins on wheelspin!) rotation
      const frontRot = p.frontWheelRotation ?? p.wheelRotation;
      const rearRot = p.rearWheelRotation ?? p.wheelRotation;
      wheelSpinGroups[0].rotation.x = frontRot;
      wheelSpinGroups[1].rotation.x = frontRot;
      wheelSpinGroups[2].rotation.x = rearRot;
      wheelSpinGroups[3].rotation.x = rearRot;

      const targetDrsRot = p.drsActive ? -0.58 : 0;
      drsFlapPivot.rotation.x += (targetDrsRot - drsFlapPivot.rotation.x) * 0.28;

      // Volumetric Mach-Diamond Exhaust Backfire Plasma Plume (crisp transient bursts only!)
      if (exhaustFlameGroup && exhaustFlameOuterMat && exhaustFlameInnerMat) {
        const flame = p.exhaustFlameIntensity ?? 0;
        if (flame > 0.04) {
          const tSec = (p.nowMs ?? 0) * 0.001;
          const jitter = 0.84 + Math.sin(tSec * 92.0 + p.x * 3.1) * 0.22;
          const sLen = (0.58 + flame * 0.82) * jitter;
          const sRad = 0.78 + flame * 0.42;
          exhaustFlameGroup.visible = true;
          exhaustFlameGroup.scale.set(sRad, sRad, sLen);
          exhaustFlameOuterMat.uniforms.uTime.value = tSec;
          exhaustFlameOuterMat.uniforms.uIntensity.value = Math.min(1.0, flame * 0.92);
          exhaustFlameInnerMat.uniforms.uTime.value = tSec * 1.18 + 1.3;
          exhaustFlameInnerMat.uniforms.uIntensity.value = Math.min(1.0, flame * 1.15);
        } else {
          exhaustFlameGroup.visible = false;
          exhaustFlameOuterMat.uniforms.uIntensity.value = 0;
          exhaustFlameInnerMat.uniforms.uIntensity.value = 0;
        }
      }

      // Physically Calibrated Blackbody Carbon-Carbon Brake Rotor Shader (380°C -> 1020°C)
      if (config.isPlayer) {
        const heatGlow = Math.max(0, Math.min(1, (p.brakeTempC - 380) / 620));
        brakeDiscMat.uniforms.uTempNorm.value = heatGlow;
        brakeDiscMat.uniforms.uSpinAngle.value = frontRot;
      }

      rainLightMat.emissiveIntensity = p.rainLightBlink ? 4.2 : 0.15;

      if (!isGhost && p.compound !== rig.currentCompound) {
        rig.currentCompound = p.compound;
        sharedSidewallMat.map = p.textures.tireSidewallMaps[p.compound];
        sharedSidewallMat.needsUpdate = true;
      }

      if (oledDisplay && p.cockpitPov && p.nowMs !== undefined) {
        oledDisplay.update(
          p.gear ?? 1,
          p.speedKmh ?? 0,
          p.rpm ?? 4800,
          p.ersPct ?? 100,
          p.drsActive,
          p.deltaSec ?? 0,
          p.nowMs
        );
      }
    },

    dispose: () => {
      bodyMat.dispose();
      secondaryMat.dispose();
      accentMat.dispose();
      carbonMat.dispose();
      titaniumMat.dispose();
      caliperMat.dispose();
      rubberMat.dispose();
      rimMat.dispose();
      helmetMat.dispose();
      helmetTex?.dispose();
      visorMat.dispose();
      brakeDiscMat.dispose();
      rainLightMat.dispose();
      windDeflectorMat.dispose();
      exhaustFlameOuterMat?.dispose();
      exhaustFlameInnerMat?.dispose();
      decalMat?.dispose();
      decalTex?.dispose();
      steeringDialsMat?.dispose();
      sharedSidewallMat.dispose();
      contactShadowMat?.dispose();
      oledDisplay?.dispose();
      releaseSharedGeometries();
    },
  };

  return rig;
}
