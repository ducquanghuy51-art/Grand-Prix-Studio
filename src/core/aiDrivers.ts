import { TireCompound } from './tireAndThermal';
import { TrackSpline, shortestDeltaS } from './trackSpline';
import {
  CarSetup,
  ControlInput,
  DEFAULT_ASSISTS,
  DEFAULT_SETUP,
  ErsMode,
  VehiclePhysicsState,
} from './vehiclePhysics';

export interface DriverProfile {
  id: string;
  code: string;
  name: string;
  team: string;
  number: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  helmetColor: string;
  skill: number;      // 0.88 .. 1.00 pace multiplier
  aggression: number; // 0.3 .. 0.95 overtaking boldness
  isPlayer?: boolean;
}

export const AI_DRIVER_ROSTER: DriverProfile[] = [
  { id: 'ver', code: 'VER', name: 'M. Verstappen', team: 'Oracle Red Bull', number: 1, primaryColor: '#1b274b', secondaryColor: '#e10600', accentColor: '#facc15', helmetColor: '#f8fafc', skill: 0.995, aggression: 0.92 },
  { id: 'nor', code: 'NOR', name: 'L. Norris', team: 'McLaren Papaya', number: 4, primaryColor: '#ff7b00', secondaryColor: '#141619', accentColor: '#38bdf8', helmetColor: '#d9f99d', skill: 0.988, aggression: 0.84 },
  { id: 'lec', code: 'LEC', name: 'C. Leclerc', team: 'Scuderia Corsa', number: 16, primaryColor: '#dc0000', secondaryColor: '#171717', accentColor: '#facc15', helmetColor: '#ef4444', skill: 0.986, aggression: 0.86 },
  { id: 'pia', code: 'PIA', name: 'O. Piastri', team: 'McLaren Papaya', number: 81, primaryColor: '#ff7b00', secondaryColor: '#141619', accentColor: '#38bdf8', helmetColor: '#fb923c', skill: 0.978, aggression: 0.78 },
  { id: 'ham', code: 'HAM', name: 'L. Hamilton', team: 'Scuderia Corsa', number: 44, primaryColor: '#dc0000', secondaryColor: '#171717', accentColor: '#facc15', helmetColor: '#eab308', skill: 0.984, aggression: 0.82 },
  { id: 'rus', code: 'RUS', name: 'G. Russell', team: 'Silver Arrows', number: 63, primaryColor: '#1c2128', secondaryColor: '#00d2be', accentColor: '#e5e7eb', helmetColor: '#38bdf8', skill: 0.976, aggression: 0.8 },
  { id: 'sai', code: 'SAI', name: 'C. Sainz', team: 'Grove Racing', number: 55, primaryColor: '#005aff', secondaryColor: '#0a1638', accentColor: '#38bdf8', helmetColor: '#facc15', skill: 0.968, aggression: 0.76 },
  { id: 'ant', code: 'ANT', name: 'K. Antonelli', team: 'Silver Arrows', number: 12, primaryColor: '#1c2128', secondaryColor: '#00d2be', accentColor: '#e5e7eb', helmetColor: '#60a5fa', skill: 0.962, aggression: 0.78 },
  { id: 'alo', code: 'ALO', name: 'F. Alonso', team: 'British Racing Green', number: 14, primaryColor: '#00594f', secondaryColor: '#0d1f1d', accentColor: '#bef264', helmetColor: '#38bdf8', skill: 0.964, aggression: 0.88 },
  { id: 'law', code: 'LAW', name: 'L. Lawson', team: 'Oracle Red Bull', number: 30, primaryColor: '#1b274b', secondaryColor: '#e10600', accentColor: '#facc15', helmetColor: '#f43f5e', skill: 0.956, aggression: 0.82 },
  { id: 'gas', code: 'GAS', name: 'P. Gasly', team: 'Enstone Alpine', number: 10, primaryColor: '#0090ff', secondaryColor: '#ff5eb8', accentColor: '#111827', helmetColor: '#3b82f6', skill: 0.948, aggression: 0.72 },
  { id: 'tsu', code: 'TSU', name: 'Y. Tsunoda', team: 'Faenza Bulls', number: 22, primaryColor: '#1d4ed8', secondaryColor: '#f8fafc', accentColor: '#ef4444', helmetColor: '#f8fafc', skill: 0.946, aggression: 0.84 },
  { id: 'alb', code: 'ALB', name: 'A. Albon', team: 'Grove Racing', number: 23, primaryColor: '#005aff', secondaryColor: '#0a1638', accentColor: '#38bdf8', helmetColor: '#f4f4f5', skill: 0.942, aggression: 0.68 },
  { id: 'str', code: 'STR', name: 'L. Stroll', team: 'British Racing Green', number: 18, primaryColor: '#00594f', secondaryColor: '#0d1f1d', accentColor: '#bef264', helmetColor: '#22c55e', skill: 0.934, aggression: 0.64 },
  { id: 'hul', code: 'HUL', name: 'N. Hulkenberg', team: 'Hinwil Kick', number: 27, primaryColor: '#111317', secondaryColor: '#22c55e', accentColor: '#4ade80', helmetColor: '#f97316', skill: 0.936, aggression: 0.7 },
  { id: 'oco', code: 'OCO', name: 'E. Ocon', team: 'Kannapolis Haas', number: 31, primaryColor: '#f4f4f5', secondaryColor: '#18181b', accentColor: '#e10600', helmetColor: '#ef4444', skill: 0.932, aggression: 0.8 },
  { id: 'bea', code: 'BEA', name: 'O. Bearman', team: 'Kannapolis Haas', number: 87, primaryColor: '#f4f4f5', secondaryColor: '#18181b', accentColor: '#e10600', helmetColor: '#60a5fa', skill: 0.925, aggression: 0.74 },
  { id: 'doo', code: 'DOO', name: 'J. Doohan', team: 'Enstone Alpine', number: 7, primaryColor: '#0090ff', secondaryColor: '#ff5eb8', accentColor: '#111827', helmetColor: '#f472b6', skill: 0.918, aggression: 0.66 },
  { id: 'bor', code: 'BOR', name: 'G. Bortoleto', team: 'Hinwil Kick', number: 5, primaryColor: '#111317', secondaryColor: '#22c55e', accentColor: '#4ade80', helmetColor: '#facc15', skill: 0.914, aggression: 0.65 },
];

export interface AiBrainState {
  profile: DriverProfile;
  laneBias: number;        // temporary overtaking offset (-4..+4m)
  overtakeTimer: number;
  hasPittedDry: boolean;
  plannedPitLap: number;
}

export function createAiBrain(profile: DriverProfile, totalLaps: number, idx: number): AiBrainState {
  return {
    profile,
    laneBias: ((idx % 3) - 1) * 0.55,
    overtakeTimer: 0,
    hasPittedDry: false,
    plannedPitLap: Math.max(2, Math.min(totalLaps - 1, Math.round(totalLaps * (0.42 + (idx % 4) * 0.08)))),
  };
}

export const AI_CAR_SETUP: CarSetup = { ...DEFAULT_SETUP, aeroDownforce: 6, suspensionStiff: 7 };
export const AI_ASSISTS = { ...DEFAULT_ASSISTS, tcs: 'FULL' as const, abs: true, autoGear: true, steeringAssist: 0 };

export function computeAiControl(
  car: VehiclePhysicsState,
  brain: AiBrainState,
  allCars: VehiclePhysicsState[],
  spline: TrackSpline,
  trackWetness: number,
  currentLap: number,
  totalLaps: number,
  mandatoryPit: boolean,
  vscActive: boolean,
  dt: number
): ControlInput {
  // 1. Strategic Pit Call Logic (weather mismatch, tire cliff, or FIA mandatory dry rule)
  if (!car.inPitLane && !car.pitRequested && currentLap < totalLaps) {
    const needWet = trackWetness > 0.72 && car.tires.compound !== 'WET';
    const needInter = trackWetness >= 0.34 && trackWetness <= 0.72 && car.tires.compound !== 'INTER';
    const needDry = trackWetness < 0.22 && (car.tires.compound === 'INTER' || car.tires.compound === 'WET');
    const wearPit = car.tires.wear > 72;
    const mandatoryDue = mandatoryPit && !brain.hasPittedDry && currentLap >= brain.plannedPitLap && trackWetness < 0.3;

    if (needWet) {
      car.pitRequested = true;
      car.nextPitCompound = 'WET';
    } else if (needInter) {
      car.pitRequested = true;
      car.nextPitCompound = 'INTER';
    } else if (needDry) {
      car.pitRequested = true;
      car.nextPitCompound = 'SOFT';
    } else if (wearPit || mandatoryDue) {
      car.pitRequested = true;
      car.nextPitCompound = car.tires.compound === 'SOFT' ? 'MEDIUM' : 'SOFT';
      brain.hasPittedDry = true;
    }
  }

  // 2. Authentic Wheel-to-Wheel Racecraft: Slipstream Attack, Defensive Cover & Side-by-Side Awareness
  if (brain.overtakeTimer > 0) {
    brain.overtakeTimer = Math.max(0, brain.overtakeTimer - dt);
  } else {
    brain.laneBias *= Math.max(0, 1 - dt * 1.45);
  }

  let closestAheadDist = 999;
  let aheadCar: VehiclePhysicsState | null = null;
  let sideBySideNudge = 0;
  let attackerBehind: VehiclePhysicsState | null = null;

  for (const other of allCars) {
    if (other.id === car.id || other.inPitLane) continue;
    const ds = shortestDeltaS(car.trackS, other.trackS, spline.totalLength);
    const dLat = other.lateralOffset - car.lateralOffset;

    // Side-by-side spatial awareness (leave a full car's width cleanly!)
    if (Math.abs(ds) < 6.2 && Math.abs(dLat) < 3.1) {
      sideBySideNudge += (dLat >= 0 ? -1 : 1) * (3.1 - Math.abs(dLat)) * 0.75;
    }

    // Car directly ahead for slipstream / overtaking pull-out
    if (ds > 2.5 && ds < 32 && Math.abs(dLat) < 3.5) {
      if (ds < closestAheadDist) {
        closestAheadDist = ds;
        aheadCar = other;
      }
    }

    // Fast rival attacking closely from behind -> defensive inside cover!
    if (ds < -3.5 && ds > -18 && other.speedMs > car.speedMs + 2.0 && Math.abs(dLat) < 4.0) {
      attackerBehind = other;
    }
  }

  const curSample = spline.sampleAtS(car.trackS);
  const maxRoom = curSample.width * 0.39;

  if (aheadCar && !car.inPitLane) {
    const closing = car.speedMs > aheadCar.speedMs + 0.8 || closestAheadDist < 15;
    if (closing && brain.overtakeTimer <= 0) {
      // Tow in slipstream until close, then commit decisively to the open side
      const pullOutDist = 13 + brain.profile.aggression * 10;
      if (closestAheadDist < pullOutDist) {
        const preferRight = aheadCar.lateralOffset <= 0;
        const passWidth = 3.2 + brain.profile.aggression * 0.4;
        brain.laneBias = preferRight
          ? Math.min(maxRoom, aheadCar.lateralOffset + passWidth)
          : Math.max(-maxRoom, aheadCar.lateralOffset - passWidth);
        brain.overtakeTimer = 1.9;
      }
    }
  } else if (attackerBehind && !car.inPitLane && brain.overtakeTimer <= 0 && brain.profile.aggression > 0.74) {
    // One defensive inside move when rival is closing fast before a braking zone
    const aheadCorner = spline.sampleAtS(car.trackS + 65);
    if (Math.abs(aheadCorner.curvature) > 0.004) {
      const insideSign = Math.sign(aheadCorner.curvature);
      brain.laneBias = Math.max(-maxRoom, Math.min(maxRoom, insideSign * curSample.width * 0.24));
      brain.overtakeTimer = 1.3;
    }
  }

  // 3. Lookahead Target Point on Racing Line (with wet-weather off-rubber line & Pit Lane offset)
  const lookAheadM = Math.max(18, Math.min(54, car.speedMs * 0.62));
  const targetSample = spline.sampleAtS(car.trackS + lookAheadM);

  // In wet weather, F1 drivers shift slightly wider off the slippery dry rubbered-in apex line
  const wetLineShift =
    trackWetness > 0.4 && Math.abs(targetSample.curvature) > 0.004
      ? -Math.sign(targetSample.curvature) * 1.15 * trackWetness
      : 0;

  let targetLat = targetSample.racingLineOffset + wetLineShift + brain.laneBias + sideBySideNudge;
  if (car.inPitLane) {
    targetLat = spline.pitLane.side * spline.pitLane.lateralOffset;
  } else {
    const clampLat = targetSample.width * 0.42;
    targetLat = Math.max(-clampLat, Math.min(clampLat, targetLat));
  }

  const targetPos = spline.getWorldPosition(car.trackS + lookAheadM, targetLat, 0);
  const dx = targetPos.x - car.x;
  const dz = targetPos.z - car.z;
  const desiredHeading = Math.atan2(dx, dz);

  let headingDiff = desiredHeading - car.heading;
  while (headingDiff > Math.PI) headingDiff -= Math.PI * 2;
  while (headingDiff < -Math.PI) headingDiff += Math.PI * 2;

  // Steering: note steer +1 turns right (negative yaw in atan2(x,z))
  const steer = Math.max(-1, Math.min(1, -headingDiff * 2.55));

  // 4. Target Speed from Spline Braking Profile + Skill + Weather + VSC
  const nearSample = spline.sampleAtS(car.trackS + Math.max(12, car.speedMs * 0.35));
  const farSample = spline.sampleAtS(car.trackS + Math.max(30, car.speedMs * 0.95));
  const minRecSpeed = Math.min(nearSample.recommendedSpeedMs, farSample.recommendedSpeedMs);

  const gripScale = Math.min(1.06, Math.max(0.68, car.tires.effectiveGrip * 0.93));
  let targetSpeed = minRecSpeed * brain.profile.skill * gripScale;

  if (car.inPitLane) {
    targetSpeed = Math.min(targetSpeed, 21.8); // Pit speed limiter 80 km/h
  } else if (vscActive) {
    targetSpeed = Math.min(targetSpeed, 50.5);
  } else if (aheadCar && closestAheadDist < 9 && Math.abs(aheadCar.lateralOffset - car.lateralOffset) < 2.2) {
    // Avoid rear-ending car directly ahead
    targetSpeed = Math.min(targetSpeed, Math.max(15, aheadCar.speedMs - 2));
  }

  const speedError = targetSpeed - car.speedMs;
  let throttle = 0;
  let brake = 0;

  if (speedError > 1.5) {
    throttle = Math.min(1, 0.55 + speedError * 0.08);
  } else if (speedError < -2.2) {
    brake = Math.min(1, (-speedError - 1.5) * 0.085);
  } else {
    throttle = Math.max(0.15, 0.5 + speedError * 0.15);
  }

  // 5. ERS & DRS deployment
  let ersMode: ErsMode = 'BALANCED';
  if (!vscActive && !car.inPitLane && car.ersEnergy > 22 && (aheadCar && closestAheadDist < 22 || car.drsAvailable)) {
    ersMode = 'OVERTAKE';
  } else if (car.ersEnergy < 18) {
    ersMode = 'HARVEST';
  }

  const drsToggle = car.drsAvailable && !car.drsActive && throttle > 0.7;

  return {
    throttle,
    brake,
    steer,
    drsToggle,
    ersMode,
    shiftUp: false,
    shiftDown: false,
  };
}
