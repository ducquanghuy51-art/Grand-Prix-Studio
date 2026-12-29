import { VehiclePhysicsState } from './vehiclePhysics';

export interface TelemetryPoint {
  s: number;          // track distance meters
  time: number;       // seconds elapsed in lap
  speedKmh: number;
  throttle: number;   // 0..1
  brake: number;      // 0..1
  gear: number;       // 1..8
  rpm: number;
  drs: boolean;
  ers: number;
  x: number;
  y: number;
  z: number;
  heading: number;
}

export interface RecordedLap {
  lapNumber: number;
  lapTime: number;
  points: TelemetryPoint[];
}

export interface GhostPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  speedKmh: number;
  valid: boolean;
}

export interface FlashbackSnapshot {
  timestamp: number;
  player: VehiclePhysicsState;
  aiStates: {
    id: string;
    x: number;
    y: number;
    z: number;
    vx: number;
    vz: number;
    heading: number;
    speedMs: number;
    trackS: number;
    lateralOffset: number;
  }[];
}

export class TelemetryRecorder {
  public currentLapPoints: TelemetryPoint[] = [];
  public lastCompletedLap: RecordedLap | null = null;
  public bestLap: RecordedLap | null = null;
  public liveDeltaSeconds: number = 0;

  private lastRecordedBin = -1;
  private binSizeMeters: number;
  private flashbackBuffer: FlashbackSnapshot[] = [];
  private flashbackSampleTimer = 0;
  private readonly maxFlashbackFrames = 100; // 10 seconds at 10Hz

  constructor(binSizeMeters = 12) {
    this.binSizeMeters = binSizeMeters;
  }

  public resetAll(): void {
    this.currentLapPoints = [];
    this.lastCompletedLap = null;
    this.bestLap = null;
    this.liveDeltaSeconds = 0;
    this.lastRecordedBin = -1;
    this.flashbackBuffer = [];
    this.flashbackSampleTimer = 0;
  }

  public recordStep(
    player: VehiclePhysicsState,
    aiCars: VehiclePhysicsState[],
    lapElapsedSec: number,
    sessionTime: number,
    dt: number
  ): void {
    // 1. Distance-indexed lap telemetry point
    const bin = Math.floor(player.trackS / this.binSizeMeters);
    if (bin !== this.lastRecordedBin) {
      this.lastRecordedBin = bin;
      this.currentLapPoints.push({
        s: player.trackS,
        time: lapElapsedSec,
        speedKmh: player.speedKmh,
        throttle: player.throttleApplied,
        brake: player.brakeApplied,
        gear: player.gear,
        rpm: player.rpm,
        drs: player.drsActive,
        ers: player.ersEnergy,
        x: player.x,
        y: player.y,
        z: player.z,
        heading: player.heading,
      });
    }

    // 2. Live Delta vs Best Lap at current distance s
    if (this.bestLap && this.bestLap.points.length >= 2) {
      const refTime = this.sampleLapTimeAtS(this.bestLap, player.trackS);
      if (refTime !== null) {
        this.liveDeltaSeconds = lapElapsedSec - refTime;
      }
    } else {
      this.liveDeltaSeconds = 0;
    }

    // 3. 10-second Flashback ring buffer (10Hz)
    this.flashbackSampleTimer += dt;
    if (this.flashbackSampleTimer >= 0.1) {
      this.flashbackSampleTimer -= 0.1;
      this.flashbackBuffer.push({
        timestamp: sessionTime,
        player: {
          ...player,
          tires: { ...player.tires, usedDryCompounds: [...player.tires.usedDryCompounds] },
        },
        aiStates: aiCars.map((c) => ({
          id: c.id,
          x: c.x,
          y: c.y,
          z: c.z,
          vx: c.vx,
          vz: c.vz,
          heading: c.heading,
          speedMs: c.speedMs,
          trackS: c.trackS,
          lateralOffset: c.lateralOffset,
        })),
      });
      if (this.flashbackBuffer.length > this.maxFlashbackFrames) {
        this.flashbackBuffer.shift();
      }
    }
  }

  public finalizeLap(lapNumber: number, lapTime: number): void {
    if (this.currentLapPoints.length >= 8 && lapTime > 10) {
      const recorded: RecordedLap = {
        lapNumber,
        lapTime,
        points: [...this.currentLapPoints],
      };
      this.lastCompletedLap = recorded;
      if (!this.bestLap || lapTime < this.bestLap.lapTime) {
        this.bestLap = recorded;
      }
    }
    this.currentLapPoints = [];
    this.lastRecordedBin = -1;
  }

  public sampleLapTimeAtS(lap: RecordedLap, s: number): number | null {
    const pts = lap.points;
    if (pts.length < 2) return null;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (s >= a.s && s <= b.s && b.s > a.s) {
        const alpha = (s - a.s) / (b.s - a.s);
        return a.time + (b.time - a.time) * alpha;
      }
    }
    return null;
  }

  public getGhostPoseAtTime(lapElapsedSec: number): GhostPose {
    if (!this.bestLap || this.bestLap.points.length < 2) {
      return { x: 0, y: 0, z: 0, heading: 0, speedKmh: 0, valid: false };
    }
    const pts = this.bestLap.points;
    const t = lapElapsedSec % Math.max(1, this.bestLap.lapTime);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (t >= a.time && t <= b.time && b.time > a.time) {
        const alpha = (t - a.time) / (b.time - a.time);
        let dh = b.heading - a.heading;
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        return {
          x: a.x + (b.x - a.x) * alpha,
          y: a.y + (b.y - a.y) * alpha,
          z: a.z + (b.z - a.z) * alpha,
          heading: a.heading + dh * alpha,
          speedKmh: a.speedKmh + (b.speedKmh - a.speedKmh) * alpha,
          valid: true,
        };
      }
    }
    const last = pts[pts.length - 1];
    return {
      x: last.x,
      y: last.y,
      z: last.z,
      heading: last.heading,
      speedKmh: last.speedKmh,
      valid: true,
    };
  }

  public popFlashback(secondsBack = 5): FlashbackSnapshot | null {
    if (this.flashbackBuffer.length < 2) return null;
    const framesBack = Math.min(
      this.flashbackBuffer.length - 1,
      Math.max(1, Math.round(secondsBack * 10))
    );
    const targetIdx = this.flashbackBuffer.length - 1 - framesBack;
    const snap = this.flashbackBuffer[targetIdx];
    this.flashbackBuffer.length = targetIdx + 1;
    return snap;
  }

  public getAvailableFlashbackSeconds(): number {
    return Math.min(10, Math.floor(this.flashbackBuffer.length / 10));
  }
}
