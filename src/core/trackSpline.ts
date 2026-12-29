export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackControlPoint {
  x: number;
  y: number;
  z: number;
  width?: number;
  bankingDeg?: number;
  curbLeft?: boolean;
  curbRight?: boolean;
  tunnel?: boolean;
}

export interface DrsZone {
  id: number;
  detectionS: number; // fraction 0..1
  startS: number;     // fraction 0..1
  endS: number;       // fraction 0..1
}

export interface PitLaneConfig {
  entryS: number;     // fraction 0..1
  boxS: number;       // fraction 0..1
  exitS: number;      // fraction 0..1
  side: -1 | 1;       // -1 left, +1 right of track centerline
  lateralOffset: number;
}

export interface TrackSample {
  s: number;             // distance along track in meters [0, totalLength)
  t: number;             // normalized [0, 1)
  pos: Vec3;
  tangent: Vec3;         // unit forward vector
  right: Vec3;           // unit right vector (with banking)
  up: Vec3;              // unit surface normal (with banking)
  width: number;         // track asphalt width in meters
  bankingRad: number;
  curvature: number;     // signed curvature 1/R (positive = right turn, negative = left turn)
  slope: number;         // dy/ds
  curbLeft: boolean;
  curbRight: boolean;
  tunnel: boolean;
  racingLineOffset: number; // ideal lateral offset in meters (-width/2 .. +width/2)
  recommendedSpeedMs: number;
  sector: 0 | 1 | 2;
}

export interface TrackProjection {
  s: number;
  t: number;
  lateralOffset: number; // meters from centerline (+right, -left)
  headingError: number;  // radians difference vs track tangent
  sample: TrackSample;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function wrapS(s: number, totalLength: number): number {
  const m = s % totalLength;
  return m < 0 ? m + totalLength : m;
}

export function shortestDeltaS(fromS: number, toS: number, totalLength: number): number {
  let d = toS - fromS;
  if (d > totalLength * 0.5) d -= totalLength;
  if (d < -totalLength * 0.5) d += totalLength;
  return d;
}

export class TrackSpline {
  public readonly samples: TrackSample[];
  public readonly totalLength: number;
  public readonly sampleCount: number;
  public readonly drsZones: DrsZone[];
  public readonly pitLane: PitLaneConfig;
  public readonly sectorSplits: [number, number];
  public readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };

  constructor(
    controlPoints: TrackControlPoint[],
    defaultWidth: number,
    drsZones: DrsZone[],
    pitLane: PitLaneConfig,
    sectorSplits: [number, number] = [0.33, 0.67],
    resolution = 640
  ) {
    this.drsZones = drsZones;
    this.pitLane = pitLane;
    this.sectorSplits = sectorSplits;

    const n = controlPoints.length;
    const rawPts: {
      pos: Vec3;
      width: number;
      bankingRad: number;
      curbLeft: boolean;
      curbRight: boolean;
      tunnel: boolean;
    }[] = [];

    // Oversample Catmull-Rom to compute accurate arc length
    const rawCount = resolution * 2;
    for (let i = 0; i < rawCount; i++) {
      const u = (i / rawCount) * n;
      const idx = Math.floor(u) % n;
      const f = u - Math.floor(u);

      const p0 = controlPoints[(idx - 1 + n) % n];
      const p1 = controlPoints[idx];
      const p2 = controlPoints[(idx + 1) % n];
      const p3 = controlPoints[(idx + 2) % n];

      const x = catmullRom(p0.x, p1.x, p2.x, p3.x, f);
      const y = catmullRom(p0.y, p1.y, p2.y, p3.y, f);
      const z = catmullRom(p0.z, p1.z, p2.z, p3.z, f);
      const w1 = p1.width ?? defaultWidth;
      const w2 = p2.width ?? defaultWidth;
      const b1 = ((p1.bankingDeg ?? 0) * Math.PI) / 180;
      const b2 = ((p2.bankingDeg ?? 0) * Math.PI) / 180;

      rawPts.push({
        pos: { x, y, z },
        width: w1 + (w2 - w1) * f,
        bankingRad: b1 + (b2 - b1) * f,
        curbLeft: Boolean(f < 0.5 ? p1.curbLeft : p2.curbLeft),
        curbRight: Boolean(f < 0.5 ? p1.curbRight : p2.curbRight),
        tunnel: Boolean(f < 0.5 ? p1.tunnel : p2.tunnel),
      });
    }

    // Arc length table
    const cumLen = new Float64Array(rawCount + 1);
    for (let i = 0; i < rawCount; i++) {
      const a = rawPts[i].pos;
      const b = rawPts[(i + 1) % rawCount].pos;
      cumLen[i + 1] =
        cumLen[i] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    }
    this.totalLength = cumLen[rawCount];
    this.sampleCount = resolution;

    // Resample uniformly by arc length
    const uniformPts: typeof rawPts = [];
    let rawIdx = 0;
    for (let i = 0; i < resolution; i++) {
      const targetS = (i / resolution) * this.totalLength;
      while (rawIdx < rawCount - 1 && cumLen[rawIdx + 1] < targetS) {
        rawIdx++;
      }
      const segLen = Math.max(1e-6, cumLen[rawIdx + 1] - cumLen[rawIdx]);
      const alpha = (targetS - cumLen[rawIdx]) / segLen;
      const a = rawPts[rawIdx];
      const b = rawPts[(rawIdx + 1) % rawCount];
      uniformPts.push({
        pos: {
          x: a.pos.x + (b.pos.x - a.pos.x) * alpha,
          y: a.pos.y + (b.pos.y - a.pos.y) * alpha,
          z: a.pos.z + (b.pos.z - a.pos.z) * alpha,
        },
        width: a.width + (b.width - a.width) * alpha,
        bankingRad: a.bankingRad + (b.bankingRad - a.bankingRad) * alpha,
        curbLeft: alpha < 0.5 ? a.curbLeft : b.curbLeft,
        curbRight: alpha < 0.5 ? a.curbRight : b.curbRight,
        tunnel: alpha < 0.5 ? a.tunnel : b.tunnel,
      });
    }

    // Compute Frenet frames, curvature, curbs, racing line, and target speeds
    const ds = this.totalLength / resolution;
    const samples: TrackSample[] = [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;

    for (let i = 0; i < resolution; i++) {
      const prev = uniformPts[(i - 1 + resolution) % resolution];
      const curr = uniformPts[i];
      const next = uniformPts[(i + 1) % resolution];

      if (curr.pos.x < minX) minX = curr.pos.x;
      if (curr.pos.x > maxX) maxX = curr.pos.x;
      if (curr.pos.z < minZ) minZ = curr.pos.z;
      if (curr.pos.z > maxZ) maxZ = curr.pos.z;

      const tangent = normalize3({
        x: next.pos.x - prev.pos.x,
        y: next.pos.y - prev.pos.y,
        z: next.pos.z - prev.pos.z,
      });

      const worldUp: Vec3 = { x: 0, y: 1, z: 0 };
      const flatRight = normalize3(cross3(tangent, worldUp));
      const flatUp = normalize3(cross3(flatRight, tangent));

      // Apply banking rotation around tangent
      const cosB = Math.cos(curr.bankingRad);
      const sinB = Math.sin(curr.bankingRad);
      const right = normalize3({
        x: flatRight.x * cosB + flatUp.x * sinB,
        y: flatRight.y * cosB + flatUp.y * sinB,
        z: flatRight.z * cosB + flatUp.z * sinB,
      });
      const up = normalize3(cross3(right, tangent));

      // Horizontal signed curvature (positive = turning right)
      const hPrev = normalize3({
        x: curr.pos.x - prev.pos.x,
        y: 0,
        z: curr.pos.z - prev.pos.z,
      });
      const hNext = normalize3({
        x: next.pos.x - curr.pos.x,
        y: 0,
        z: next.pos.z - curr.pos.z,
      });
      const crossY = hPrev.z * hNext.x - hPrev.x * hNext.z;
      const dotH = Math.max(-1, Math.min(1, hPrev.x * hNext.x + hPrev.z * hNext.z));
      const dTheta = Math.atan2(crossY, dotH);
      // Note: crossY > 0 means right turn in XZ (+X right, +Z forward/down)
      const curvature = -dTheta / ds;

      const s = i * ds;
      const t = i / resolution;
      const sector: 0 | 1 | 2 =
        t < sectorSplits[0] ? 0 : t < sectorSplits[1] ? 1 : 2;

      // Auto-add apex curbs on significant corners in addition to blueprint curbs
      const autoCurbRight = curvature > 0.0085;
      const autoCurbLeft = curvature < -0.0085;

      samples.push({
        s,
        t,
        pos: curr.pos,
        tangent,
        right,
        up,
        width: curr.width,
        bankingRad: curr.bankingRad,
        curvature,
        slope: tangent.y,
        curbLeft: curr.curbLeft || autoCurbLeft,
        curbRight: curr.curbRight || autoCurbRight,
        tunnel: curr.tunnel,
        racingLineOffset: 0,
        recommendedSpeedMs: 92,
        sector,
      });
    }

    // Smooth curvature for racing line & cornering speed profile
    const smoothCurv = new Float64Array(resolution);
    for (let i = 0; i < resolution; i++) {
      let sum = 0;
      for (let k = -4; k <= 4; k++) {
        sum += samples[(i + k + resolution) % resolution].curvature;
      }
      smoothCurv[i] = sum / 9;
    }

    // Ideal racing line swings wide before turn, kisses inside apex
    for (let i = 0; i < resolution; i++) {
      const lookAhead = smoothCurv[(i + 10) % resolution];
      const current = smoothCurv[i];
      const maxOffset = samples[i].width * 0.34;
      // If turning right (current > 0), apex is right (+), approach is left (-)
      const apexPull = Math.max(-1, Math.min(1, current * 52));
      const entrySwing = Math.max(-1, Math.min(1, -lookAhead * 26));
      samples[i].racingLineOffset =
        Math.max(-maxOffset, Math.min(maxOffset, (apexPull * 0.78 + entrySwing * 0.28) * maxOffset));

      // Corner physical speed limit based on lateral acceleration (high-speed aero adds G)
      const absK = Math.max(0.0005, Math.abs(smoothCurv[i]));
      // F1 cornering grip ~ 2.4G slow -> 4.5G fast
      const baseLatG = 28.5; // m/s² effective cornering acceleration
      const vCorner = Math.sqrt(baseLatG / absK);
      samples[i].recommendedSpeedMs = Math.min(96, Math.max(22, vCorner));
    }

    // Backward braking propagation pass so recommendedSpeedMs accounts for braking zones!
    const maxBrakeDecel = 33.0; // m/s² (~3.4G braking for readable Racing Line)
    for (let pass = 0; pass < 2; pass++) {
      for (let i = resolution - 1; i >= 0; i--) {
        const nextIdx = (i + 1) % resolution;
        const vNext = samples[nextIdx].recommendedSpeedMs;
        const vMaxBraking = Math.sqrt(vNext * vNext + 2 * maxBrakeDecel * ds);
        if (samples[i].recommendedSpeedMs > vMaxBraking) {
          samples[i].recommendedSpeedMs = vMaxBraking;
        }
      }
    }

    this.samples = samples;
    this.bounds = { minX, maxX, minZ, maxZ };
  }

  public sampleAtS(rawS: number): TrackSample {
    const s = wrapS(rawS, this.totalLength);
    const fIdx = (s / this.totalLength) * this.sampleCount;
    const i0 = Math.floor(fIdx) % this.sampleCount;
    const i1 = (i0 + 1) % this.sampleCount;
    const alpha = fIdx - Math.floor(fIdx);
    const a = this.samples[i0];
    const b = this.samples[i1];

    return {
      s,
      t: s / this.totalLength,
      pos: {
        x: a.pos.x + (b.pos.x - a.pos.x) * alpha,
        y: a.pos.y + (b.pos.y - a.pos.y) * alpha,
        z: a.pos.z + (b.pos.z - a.pos.z) * alpha,
      },
      tangent: normalize3({
        x: a.tangent.x + (b.tangent.x - a.tangent.x) * alpha,
        y: a.tangent.y + (b.tangent.y - a.tangent.y) * alpha,
        z: a.tangent.z + (b.tangent.z - a.tangent.z) * alpha,
      }),
      right: normalize3({
        x: a.right.x + (b.right.x - a.right.x) * alpha,
        y: a.right.y + (b.right.y - a.right.y) * alpha,
        z: a.right.z + (b.right.z - a.right.z) * alpha,
      }),
      up: normalize3({
        x: a.up.x + (b.up.x - a.up.x) * alpha,
        y: a.up.y + (b.up.y - a.up.y) * alpha,
        z: a.up.z + (b.up.z - a.up.z) * alpha,
      }),
      width: a.width + (b.width - a.width) * alpha,
      bankingRad: a.bankingRad + (b.bankingRad - a.bankingRad) * alpha,
      curvature: a.curvature + (b.curvature - a.curvature) * alpha,
      slope: a.slope + (b.slope - a.slope) * alpha,
      curbLeft: alpha < 0.5 ? a.curbLeft : b.curbLeft,
      curbRight: alpha < 0.5 ? a.curbRight : b.curbRight,
      tunnel: alpha < 0.5 ? a.tunnel : b.tunnel,
      racingLineOffset:
        a.racingLineOffset + (b.racingLineOffset - a.racingLineOffset) * alpha,
      recommendedSpeedMs:
        a.recommendedSpeedMs + (b.recommendedSpeedMs - a.recommendedSpeedMs) * alpha,
      sector: a.sector,
    };
  }

  public getWorldPosition(s: number, lateralOffset: number, heightOffset = 0): Vec3 {
    const sample = this.sampleAtS(s);
    return {
      x: sample.pos.x + sample.right.x * lateralOffset + sample.up.x * heightOffset,
      y: sample.pos.y + sample.right.y * lateralOffset + sample.up.y * heightOffset,
      z: sample.pos.z + sample.right.z * lateralOffset + sample.up.z * heightOffset,
    };
  }

  public projectWorldPoint(
    x: number,
    z: number,
    headingRad: number,
    hintS?: number
  ): TrackProjection {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintS !== undefined) {
      const centerIdx =
        Math.floor((wrapS(hintS, this.totalLength) / this.totalLength) * this.sampleCount) %
        this.sampleCount;
      const window = 36;
      for (let k = -window; k <= window; k++) {
        const idx = (centerIdx + k + this.sampleCount) % this.sampleCount;
        const p = this.samples[idx].pos;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    // Fallback global search if hint was too far
    if (bestDistSq > 900 || hintS === undefined) {
      for (let i = 0; i < this.sampleCount; i++) {
        const p = this.samples[i].pos;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const baseSample = this.samples[bestIdx];
    const dx = x - baseSample.pos.x;
    const dz = z - baseSample.pos.z;
    const along = dx * baseSample.tangent.x + dz * baseSample.tangent.z;
    const exactS = wrapS(baseSample.s + along, this.totalLength);
    const sample = this.sampleAtS(exactS);

    const ex = x - sample.pos.x;
    const ez = z - sample.pos.z;
    const lateralOffset = ex * sample.right.x + ez * sample.right.z;

    const trackYaw = Math.atan2(sample.tangent.x, sample.tangent.z);
    let headingError = headingRad - trackYaw;
    while (headingError > Math.PI) headingError -= Math.PI * 2;
    while (headingError < -Math.PI) headingError += Math.PI * 2;

    return {
      s: exactS,
      t: exactS / this.totalLength,
      lateralOffset,
      headingError,
      sample,
    };
  }

  public isInDrsZone(t: number): boolean {
    for (const zone of this.drsZones) {
      if (zone.startS <= zone.endS) {
        if (t >= zone.startS && t <= zone.endS) return true;
      } else {
        if (t >= zone.startS || t <= zone.endS) return true;
      }
    }
    return false;
  }

  public isInPitWindow(t: number): boolean {
    const { entryS, exitS } = this.pitLane;
    if (entryS <= exitS) {
      return t >= entryS && t <= exitS;
    }
    return t >= entryS || t <= exitS;
  }
}
