import {
  TireCompound,
  TireThermalState,
  createTireState,
  stepTireAndThermal,
} from './tireAndThermal';
import { TrackSpline, wrapS } from './trackSpline';

export const PHYSICS_FIXED_DT = 1 / 120; // 120Hz internal sub-stepping

export type ErsMode = 'HARVEST' | 'BALANCED' | 'OVERTAKE';
export type TcsLevel = 'OFF' | 'MEDIUM' | 'FULL';

export interface CarSetup {
  aeroDownforce: number;   // 1 (Monza low-drag) .. 10 (Monaco max downforce)
  brakeBias: number;       // 50 .. 64 (% front brake bias)
  suspensionStiff: number; // 1 (soft over curbs) .. 10 (razor sharp turn-in)
}

export interface DrivingAssists {
  abs: boolean;
  tcs: TcsLevel;
  autoGear: boolean;
  racingLine: boolean;
  steeringAssist: number; // 0..1 gentle track centering aid for touch users
}

export interface ControlInput {
  throttle: number;       // 0..1
  brake: number;          // 0..1
  steer: number;          // -1 (left) .. +1 (right)
  drsToggle: boolean;     // edge-triggered
  ersMode: ErsMode;
  shiftUp: boolean;       // edge-triggered
  shiftDown: boolean;     // edge-triggered
}

export interface VehiclePhysicsState {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;        // radians (atan2(x, z))
  yawRate: number;        // rad/s
  speedMs: number;        // forward speed m/s
  speedKmh: number;
  steerAngle: number;     // visual/physical front wheel angle (-0.5..+0.5)
  gear: number;           // 1..8 (0 = Neutral)
  rpm: number;            // 4200..15000
  shiftCutTimer: number;  // seconds remaining for upshift ignition cut
  downshiftBlipTimer: number;
  ersEnergy: number;      // 0..100%
  ersMode: ErsMode;
  drsAvailable: boolean;
  drsActive: boolean;
  slipstreamStrength: number; // 0..1
  fuelKg: number;         // 10..110 kg
  tires: TireThermalState;
  lateralG: number;
  longitudinalG: number;
  slipAngleRad: number;
  wheelSpin: number;      // 0..1
  lockupIntensity: number;// 0..1
  sparksIntensity: number;// 0..1
  onCurb: boolean;
  offTrack: boolean;
  inPitLane: boolean;
  pitLimiterActive: boolean;
  pitStopTimer: number;   // > 0 while stationary in pit box
  pitRequested: boolean;
  nextPitCompound: TireCompound;
  trackS: number;         // distance along spline (meters)
  lateralOffset: number;  // meters from centerline
  wheelRotation: number;  // accumulated rear spin radians
  frontWheelRotation: number; // independent front spin radians (slows on lockup)
  rearWheelRotation: number;  // independent rear spin radians (over-spins on wheelspin)
  chassisPitchRad: number;    // dynamic weight-transfer pitch (+dive on brake, -squat on accel)
  chassisRollRad: number;     // dynamic suspension lateral roll under cornering G
  chassisHeaveM: number;      // aero downforce compression + curb bump + high-speed porpoising
  exhaustFlameIntensity: number; // 0..1 blue-amber backfire flame on upshift/downshift/overrun
  dirtyAirFactor: number;     // 0..1 aero front-downforce wash behind rival in corners
  impactIntensity: number;    // 0..1 transient barrier / wheel-to-wheel impact impulse
  throttleApplied: number;
  brakeApplied: number;
  vscDeltaError: number;  // m/s above VSC limit
}

export const DEFAULT_SETUP: CarSetup = {
  aeroDownforce: 6,
  brakeBias: 56,
  suspensionStiff: 6,
};

export const DEFAULT_ASSISTS: DrivingAssists = {
  abs: true,
  tcs: 'MEDIUM',
  autoGear: true,
  racingLine: true,
  steeringAssist: 0.12,
};

// Gear top speed reference points in m/s (1..8)
const GEAR_MAX_SPEED_MS = [0, 34, 46, 58, 69, 79, 88, 96, 106];
const GEAR_RATIO = [0, 3.4, 2.55, 2.02, 1.65, 1.38, 1.18, 1.03, 0.9];

export function createVehicleState(
  id: string,
  spline: TrackSpline,
  startS: number,
  lateralOffset: number,
  compound: TireCompound = 'SOFT',
  initialWear = 0,
  initialErs = 100,
  fuelKg = 55
): VehiclePhysicsState {
  const sample = spline.sampleAtS(startS);
  const pos = spline.getWorldPosition(startS, lateralOffset, 0);
  const heading = Math.atan2(sample.tangent.x, sample.tangent.z);

  return {
    id,
    x: pos.x,
    y: pos.y,
    z: pos.z,
    vx: 0,
    vz: 0,
    heading,
    yawRate: 0,
    speedMs: 0,
    speedKmh: 0,
    steerAngle: 0,
    gear: 1,
    rpm: 5200,
    shiftCutTimer: 0,
    downshiftBlipTimer: 0,
    ersEnergy: initialErs,
    ersMode: 'BALANCED',
    drsAvailable: false,
    drsActive: false,
    slipstreamStrength: 0,
    fuelKg,
    tires: createTireState(compound, initialWear, true),
    lateralG: 0,
    longitudinalG: 0,
    slipAngleRad: 0,
    wheelSpin: 0,
    lockupIntensity: 0,
    sparksIntensity: 0,
    onCurb: false,
    offTrack: false,
    inPitLane: false,
    pitLimiterActive: false,
    pitStopTimer: 0,
    pitRequested: false,
    nextPitCompound: compound === 'SOFT' ? 'MEDIUM' : 'SOFT',
    trackS: wrapS(startS, spline.totalLength),
    lateralOffset,
    wheelRotation: 0,
    frontWheelRotation: 0,
    rearWheelRotation: 0,
    chassisPitchRad: 0,
    chassisRollRad: 0,
    chassisHeaveM: 0,
    exhaustFlameIntensity: 0,
    dirtyAirFactor: 0,
    impactIntensity: 0,
    throttleApplied: 0,
    brakeApplied: 0,
    vscDeltaError: 0,
  };
}

export interface StepVehicleEnvironment {
  spline: TrackSpline;
  trackWetness: number;      // 0..1
  ambientTempC: number;
  lightsLocked: boolean;     // true during 5-red-light countdown (allows revving!)
  vscActive: boolean;
  drsEnabledGlobal: boolean; // FIA enables DRS from lap 2+ in dry
  drsGapUnder1s: boolean;    // within 1.0s of car ahead or Practice/Quali/TT
  slipstreamStrength: number;// 0..1 from car ahead
  setup: CarSetup;
  assists: DrivingAssists;
}

export function stepVehiclePhysics(
  car: VehiclePhysicsState,
  input: ControlInput,
  env: StepVehicleEnvironment,
  dt: number = PHYSICS_FIXED_DT
): void {
  // Decay shift sound/cut timers & transient impact/flame signals
  if (car.shiftCutTimer > 0) car.shiftCutTimer = Math.max(0, car.shiftCutTimer - dt);
  if (car.downshiftBlipTimer > 0) {
    car.downshiftBlipTimer = Math.max(0, car.downshiftBlipTimer - dt);
  }
  car.impactIntensity = Math.max(0, car.impactIntensity - dt * 4.5);

  // Stationary in Pit Box (crew changing 4 tires)
  if (car.pitStopTimer > 0) {
    car.vx = 0;
    car.vz = 0;
    car.speedMs = 0;
    car.speedKmh = 0;
    car.rpm = 5600 + input.throttle * 4200;
    car.throttleApplied = input.throttle;
    car.brakeApplied = 1;
    car.sparksIntensity = 0;
    car.lockupIntensity = 0;
    car.wheelSpin = 0;
    car.exhaustFlameIntensity = Math.max(0, car.exhaustFlameIntensity - dt * 6);
    // Subtle hydraulic jack lift during tire change
    const targetJackHeave = car.pitStopTimer > 0.35 ? 0.048 : 0;
    car.chassisHeaveM += (targetJackHeave - car.chassisHeaveM) * Math.min(1, dt * 12);
    car.chassisPitchRad += (0 - car.chassisPitchRad) * Math.min(1, dt * 10);
    car.chassisRollRad += (0 - car.chassisRollRad) * Math.min(1, dt * 10);
    return;
  }

  // Pre-start grid launch holding (5 red lights) — allow revving engine smoothly with exhaust pops
  if (env.lightsLocked) {
    const prevRpm = car.rpm;
    car.vx = 0;
    car.vz = 0;
    car.speedMs = 0;
    car.speedKmh = 0;
    car.gear = 1;
    const targetRev = 4600 + input.throttle * 9400;
    car.rpm += (targetRev - car.rpm) * Math.min(1, dt * 12);
    car.throttleApplied = input.throttle;
    car.brakeApplied = input.brake;
    car.steerAngle = input.steer * 0.35;
    // Slight chassis vibration + exhaust pop when lifting off high launch revs
    car.chassisHeaveM = Math.sin(car.rpm * 0.05) * 0.002 * input.throttle;
    car.chassisPitchRad = -input.throttle * 0.005;
    const revDrop = prevRpm - car.rpm;
    if (revDrop > 140 && car.rpm > 8800) {
      car.exhaustFlameIntensity = Math.min(1, car.exhaustFlameIntensity + 0.7);
    } else {
      car.exhaustFlameIntensity = Math.max(0, car.exhaustFlameIntensity - dt * 5.5);
    }
    return;
  }

  // Reuse cached trackS & lateralOffset via O(1) sample lookup; projectWorldPoint runs once post-integration
  const sample = env.spline.sampleAtS(car.trackS);
  const preLat = car.lateralOffset;

  const halfTrack = sample.width * 0.5;
  const absLat = Math.abs(preLat);
  const onCurb =
    (preLat > halfTrack - 1.1 && preLat < halfTrack + 1.35 && sample.curbRight) ||
    (preLat < -halfTrack + 1.1 && preLat > -halfTrack - 1.35 && sample.curbLeft);
  const offTrack = !car.inPitLane && absLat > halfTrack + 0.9;
  car.onCurb = onCurb;
  car.offTrack = offTrack;

  // DRS eligibility & toggle
  const inDrsZone = env.spline.isInDrsZone(sample.t);
  car.drsAvailable =
    env.drsEnabledGlobal &&
    env.trackWetness < 0.35 &&
    inDrsZone &&
    env.drsGapUnder1s &&
    !car.inPitLane;

  if (input.drsToggle && car.drsAvailable) {
    car.drsActive = !car.drsActive;
  }
  if (!car.drsAvailable || input.brake > 0.12 || Math.abs(input.steer) > 0.42) {
    car.drsActive = false;
  }

  // ERS Mode & Battery Balance
  car.ersMode = input.ersMode;
  let ersPowerBoostW = 0;
  if (car.ersMode === 'OVERTAKE' && car.ersEnergy > 0.5 && input.throttle > 0.4) {
    ersPowerBoostW = 122_000; // +163 hp MGU-K deploy
    car.ersEnergy = Math.max(0, car.ersEnergy - 7.8 * dt);
  } else if (car.ersMode === 'BALANCED' && car.ersEnergy > 2 && input.throttle > 0.65 && car.speedMs > 28) {
    ersPowerBoostW = 48_000;
    car.ersEnergy = Math.max(0, car.ersEnergy - 1.8 * dt);
  }
  // MGU-K regenerative harvesting on braking / lift-off
  const regenRate =
    input.brake * (car.speedMs / 75) * (car.ersMode === 'HARVEST' ? 9.5 : 5.6) +
    (car.ersMode === 'HARVEST' && input.throttle < 0.25 && car.speedMs > 20 ? 3.2 : 0);
  car.ersEnergy = Math.min(100, car.ersEnergy + regenRate * dt);

  car.slipstreamStrength = env.slipstreamStrength;

  // Mass & Aerodynamics (F_downforce ∝ v², F_drag ∝ v²)
  const dryMassKg = 798;
  const totalMassKg = dryMassKg + car.fuelKg;
  const fwdX = Math.sin(car.heading);
  const fwdZ = Math.cos(car.heading);
  const rightX = Math.cos(car.heading);
  const rightZ = -Math.sin(car.heading);

  const vForward = car.vx * fwdX + car.vz * fwdZ;
  const vLateral = car.vx * rightX + car.vz * rightZ;
  const vSq = vForward * Math.max(0, vForward);

  const aeroNorm = (env.setup.aeroDownforce - 1) / 9; // 0..1
  // Dirty Air aerodynamic wash when closely following a rival in medium/high-speed corners
  const dirtyAir = env.slipstreamStrength * Math.min(1, car.lateralG / 1.8) * (car.speedMs > 30 ? 1 : 0);
  car.dirtyAirFactor = dirtyAir;
  // Downforce coefficient Cl*A*rho/2: at 83 m/s (300 km/h), ~2.2G–3.1G of downforce
  const downforceCoeff = (1.65 + aeroNorm * 0.95 - (car.drsActive ? 0.34 : 0)) * (1 - dirtyAir * 0.14);
  const downforceN = downforceCoeff * vSq;

  // Drag coefficient Cd*A*rho/2
  const baseDragCoeff = 0.50 + aeroNorm * 0.14;
  const drsDragDrop = car.drsActive ? 0.115 : 0; // +14-18 km/h top speed!
  const slipstreamDrop = env.slipstreamStrength * 0.095;
  const effectiveDragCoeff = Math.max(0.28, baseDragCoeff - drsDragDrop - slipstreamDrop);
  const aeroDragN = effectiveDragCoeff * vSq;

  // Normal load on tires (gravity + v² downforce)
  const normalLoadN = totalMassKg * 9.81 + downforceN;
  const gripCoeff =
    car.tires.effectiveGrip *
    (offTrack ? 0.56 : 1.0) *
    (onCurb ? 0.93 : 1.0);

  const maxTireForceN = normalLoadN * gripCoeff * 1.92;

  // Gearbox shifting (Auto or Manual 8-speed)
  let gear = Math.max(1, Math.min(8, car.gear));
  if (!env.assists.autoGear) {
    if (input.shiftUp && gear < 8) {
      gear += 1;
      car.shiftCutTimer = 0.055;
    } else if (input.shiftDown && gear > 1) {
      gear -= 1;
      car.downshiftBlipTimer = 0.08;
    }
  } else {
    const upshiftSpeed = GEAR_MAX_SPEED_MS[gear] * 0.955;
    const downshiftSpeed = gear > 1 ? GEAR_MAX_SPEED_MS[gear - 1] * 0.78 : -1;
    if (vForward > upshiftSpeed && gear < 8) {
      gear += 1;
      car.shiftCutTimer = 0.05;
    } else if (vForward < downshiftSpeed && gear > 1) {
      gear -= 1;
      car.downshiftBlipTimer = 0.075;
    }
  }
  car.gear = gear;

  // Engine V6 Turbo Hybrid power curve (~755 kW ICE + up to 135 kW MGU-K)
  const gearMaxV = GEAR_MAX_SPEED_MS[gear];
  const speedRatioInGear = Math.max(0, Math.min(1.06, vForward / gearMaxV));
  const targetRpm = Math.max(
    4500,
    Math.min(
      14950,
      4500 + speedRatioInGear * 10100 + (car.downshiftBlipTimer > 0 ? 1100 : 0)
    )
  );
  car.rpm += (targetRpm - car.rpm) * Math.min(1, dt * 22);

  // Traction Control System (TCS) & Launch Wheelspin
  let throttleEff = input.throttle;
  let wheelSpin = 0;
  const enginePowerW = (760_000 + ersPowerBoostW * 1.15) * (car.shiftCutTimer > 0 ? 0.35 : 1.0);
  const rawDriveForceN =
    throttleEff * Math.min(20_500, enginePowerW / Math.max(11.5, vForward)) * (0.78 + GEAR_RATIO[gear] * 0.14);

  const rearTractionLimit = maxTireForceN * 0.86;
  if (rawDriveForceN > rearTractionLimit && throttleEff > 0.25) {
    const excessRatio = (rawDriveForceN - rearTractionLimit) / rearTractionLimit;
    if (env.assists.tcs === 'FULL') {
      throttleEff *= Math.max(0.55, 1 - excessRatio * 0.65);
      wheelSpin = excessRatio * 0.1;
    } else if (env.assists.tcs === 'MEDIUM') {
      throttleEff *= Math.max(0.72, 1 - excessRatio * 0.38);
      wheelSpin = Math.min(1, excessRatio * 0.42);
    } else {
      wheelSpin = Math.min(1, excessRatio * 0.92);
    }
  }
  car.wheelSpin = wheelSpin;
  car.throttleApplied = throttleEff;

  // Braking & ABS (carbon brakes up to ~5.2G peak with downforce)
  let brakeEff = input.brake;
  let lockup = 0;
  const biasBalance = 1 - Math.abs(env.setup.brakeBias - 57) * 0.015;
  const maxBrakeForceN = Math.min(normalLoadN * gripCoeff * 1.48, 46_000) * biasBalance;
  const requestedBrakeN = brakeEff * 44_000;

  if (requestedBrakeN > maxBrakeForceN && vForward > 8) {
    if (env.assists.abs) {
      brakeEff = (maxBrakeForceN / 44_000) * 0.98;
      lockup = 0.08;
    } else {
      lockup = Math.min(1, (requestedBrakeN - maxBrakeForceN) / 14_000);
    }
  }
  car.lockupIntensity = lockup;
  car.brakeApplied = brakeEff;

  // Longitudinal Force
  const driveForceN = Math.min(
    rearTractionLimit * (1.06 - wheelSpin * 0.20),
    throttleEff * Math.min(20_500, enginePowerW / Math.max(11.5, vForward)) * (0.78 + GEAR_RATIO[gear] * 0.14)
  );
  const brakeForceN =
    vForward > 0.3
      ? Math.min(maxBrakeForceN, requestedBrakeN) * (1 - lockup * 0.22)
      : 0;
  const rollingResistN =
    vForward * (offTrack ? 285 : 32) + (vForward > 0.2 ? 320 : 0);
  const slopeForceN = -totalMassKg * 9.81 * sample.slope;

  let netLongForceN = driveForceN - brakeForceN - aeroDragN - rollingResistN + slopeForceN;

  // Pit Lane Speed Limiter (80 km/h = 22.22 m/s)
  if (car.pitLimiterActive && vForward > 22.22) {
    netLongForceN = Math.min(netLongForceN, -(vForward - 22.22) * totalMassKg * 6.0);
  }

  // Fuel consumption (~1.45 kg per full racing minute at full throttle)
  car.fuelKg = Math.max(1.5, car.fuelKg - (0.018 * throttleEff + 0.002) * dt);

  // Steering & Pacejka-inspired Lateral Cornering Model
  // Speed-sensitive steering authority so high-speed sweepers feel surgical & stable
  const speedNorm = Math.min(1, Math.max(0, vForward / 88));
  const maxSteerRad = 0.44 - speedNorm * 0.27; // crisp hairpin lock, stable 300 km/h steering
  const stiffFactor = 0.9 + ((env.setup.suspensionStiff - 1) / 9) * 0.24;

  // Gentle optional steering assist nudges toward track heading when player is near edge
  let effectiveSteerInput = input.steer;
  if (env.assists.steeringAssist > 0 && !car.inPitLane && vForward > 12) {
    const edgePressure = Math.max(0, (absLat - halfTrack * 0.65) / halfTrack);
    const centeringSteer = -Math.sign(preLat) * edgePressure * 0.42;
    effectiveSteerInput = Math.max(
      -1,
      Math.min(1, effectiveSteerInput + centeringSteer * env.assists.steeringAssist)
    );
  }

  const targetSteerAngle = -effectiveSteerInput * maxSteerRad;
  // Note: steer +1 (right) rotates heading clockwise (negative yaw in atan2(x, z))
  car.steerAngle += (targetSteerAngle - car.steerAngle) * Math.min(1, dt * 15 * stiffFactor);

  // Cornering yaw rate from bicycle kinematics + trail-braking front weight transfer + dirty air understeer
  const wheelbase = 3.6; // modern F1 wheelbase ~3.6m
  // Trail braking (light-to-medium brake while turning) loads front axle for crisp apex bite!
  const trailBrakeBoost =
    brakeEff > 0.08 && brakeEff < 0.65 && lockup < 0.25 && vForward > 16
      ? 1 + (0.65 - Math.abs(brakeEff - 0.34)) * 0.12
      : 1.0;
  const dirtyAirUndersteer = 1 - dirtyAir * 0.11;
  const kinematicYaw =
    (vForward / wheelbase) *
    Math.tan(car.steerAngle) *
    (0.94 + aeroNorm * 0.14) *
    trailBrakeBoost *
    dirtyAirUndersteer;

  // Tire lateral capacity caps achievable yaw rate at high speed (understeer/oversteer feel)
  const maxLatAccel = (maxTireForceN / totalMassKg) * (1 - lockup * 0.35);
  const maxYawFromGrip = vForward > 4 ? maxLatAccel / vForward : 3.2;

  // Oversteer snap if heavy wheelspin without TCS while turning
  const oversteerBias = wheelSpin > 0.35 ? 1 + wheelSpin * 0.35 : 1.0;
  const clampedTargetYaw =
    Math.max(-maxYawFromGrip, Math.min(maxYawFromGrip, kinematicYaw * oversteerBias));

  car.yawRate += (clampedTargetYaw - car.yawRate) * Math.min(1, dt * (11.5 * stiffFactor));
  car.heading += car.yawRate * dt;

  // Update forward and lateral velocity with Pacejka lateral damping
  let nextVForward = Math.max(0, vForward + (netLongForceN / totalMassKg) * dt);
  // Reverse gently if braking at standstill (rare recovery)
  if (vForward <= 0.1 && input.brake > 0.7 && input.throttle < 0.1) {
    nextVForward = Math.max(-10, vForward - 8 * dt);
  }

  // Lateral scrub (high lateral stiffness when tires have grip; drifts when wet/overheated/offtrack)
  const lateralGripStiffness = 9.5 * gripCoeff * (1 - wheelSpin * 0.45);
  const inducedSlip = -car.yawRate * 0.48 * (1 / Math.max(0.5, gripCoeff));
  let nextVLateral = vLateral + (inducedSlip - vLateral) * Math.min(1, dt * lateralGripStiffness);

  // Curb vibration micro-bump
  if (onCurb && vForward > 18) {
    nextVLateral += Math.sin(car.trackS * 3.1) * 0.28;
  }

  const newFwdX = Math.sin(car.heading);
  const newFwdZ = Math.cos(car.heading);
  const newRightX = Math.cos(car.heading);
  const newRightZ = -Math.sin(car.heading);

  car.vx = newFwdX * nextVForward + newRightX * nextVLateral;
  car.vz = newFwdZ * nextVForward + newRightZ * nextVLateral;

  car.x += car.vx * dt;
  car.z += car.vz * dt;

  // Re-project onto track spline for elevation, banking, and barrier collision
  const postProj = env.spline.projectWorldPoint(car.x, car.z, car.heading, car.trackS);
  car.trackS = postProj.s;
  car.lateralOffset = postProj.lateralOffset;
  const postSample = postProj.sample;

  // Smooth elevation height from track surface + banking lateral tilt
  const bankHeight = postProj.lateralOffset * Math.sin(postSample.bankingRad);
  car.y = postSample.pos.y + bankHeight;

  // Soft Tecpro barrier containment (keeps car cleanly on circuit corridor)
  const barrierLimit = car.inPitLane
    ? Math.abs(env.spline.pitLane.lateralOffset) + 3.8
    : postSample.width * 0.5 + 4.8;

  if (Math.abs(postProj.lateralOffset) > barrierLimit) {
    const clampedLat = Math.sign(postProj.lateralOffset) * barrierLimit;
    const clampedPos = env.spline.getWorldPosition(postProj.s, clampedLat, 0);
    car.x = clampedPos.x;
    car.z = clampedPos.z;
    car.lateralOffset = clampedLat;

    // Deflect velocity parallel to barrier & scrub speed + trigger barrier scrape impact!
    const preSpeed = Math.hypot(car.vx, car.vz);
    const tangentSpeed = Math.max(
      0,
      car.vx * postSample.tangent.x + car.vz * postSample.tangent.z
    ) * 0.72;
    car.vx = postSample.tangent.x * tangentSpeed;
    car.vz = postSample.tangent.z * tangentSpeed;
    const trackYaw = Math.atan2(postSample.tangent.x, postSample.tangent.z);
    car.heading += (trackYaw - car.heading) * 0.35;
    nextVForward = tangentSpeed;
    if (preSpeed > 8) {
      car.impactIntensity = Math.min(1, Math.max(car.impactIntensity, preSpeed / 42));
    }
  }

  // Telemetry G-forces, slip angle, independent wheel rotation, chassis suspension & titanium sparks
  car.speedMs = Math.hypot(car.vx, car.vz);
  car.speedKmh = car.speedMs * 3.6;
  car.longitudinalG = (netLongForceN / totalMassKg) / 9.81;
  const signedLatG = (car.speedMs * car.yawRate) / 9.81;
  car.lateralG = Math.abs(signedLatG);
  car.slipAngleRad = Math.atan2(Math.abs(nextVLateral), Math.max(4, Math.abs(nextVForward)));

  // Independent front (locks up under heavy braking) & rear (over-spins under heavy torque) wheel kinematics
  const baseWheelOmega = car.speedMs / 0.36; // 18-inch F1 tire radius ~0.36m
  car.wheelRotation += baseWheelOmega * dt;
  car.frontWheelRotation += baseWheelOmega * Math.max(0.08, 1 - lockup * 0.88) * dt;
  car.rearWheelRotation += (baseWheelOmega + wheelSpin * 28) * dt;

  // Dynamic 4-Corner Chassis Weight Transfer (Nose-Dive, Squat, Corner Roll, Aero Heave & Porpoising)
  const compliance = 1.25 - ((env.setup.suspensionStiff - 1) / 9) * 0.55; // softer setup rolls/pitches more
  const shiftKickPitch = car.shiftCutTimer > 0 ? 0.007 : car.downshiftBlipTimer > 0 ? -0.005 : 0;
  const targetPitch =
    Math.max(-0.026, Math.min(0.036, -car.longitudinalG * 0.0068 * compliance + shiftKickPitch));
  const targetRoll = Math.max(-0.034, Math.min(0.034, -signedLatG * 0.0062 * compliance));

  // Ground-effect downforce compresses ride height up to -26mm at 330 km/h + subtle high-speed porpoising + curb hop
  const aeroCompressM = -Math.min(0.026, (downforceN / 22_000) * 0.022 * compliance);
  const porpoiseM =
    car.speedKmh > 275 && !car.drsActive
      ? Math.sin(car.trackS * 0.95) * 0.0045 * Math.min(1, (car.speedKmh - 275) / 60)
      : 0;
  const curbHopM = onCurb && car.speedMs > 12 ? Math.abs(Math.sin(car.trackS * 3.8)) * 0.014 : 0;
  const targetHeave = aeroCompressM + porpoiseM + curbHopM;

  const suspSpring = Math.min(1, dt * (18 + (env.setup.suspensionStiff - 1) * 1.4));
  car.chassisPitchRad += (targetPitch - car.chassisPitchRad) * suspSpring;
  car.chassisRollRad += (targetRoll - car.chassisRollRad) * suspSpring;
  car.chassisHeaveM += (targetHeave - car.chassisHeaveM) * Math.min(1, dt * 24);

  // Exhaust Backfire Plasma Bursts (crisp upshift ignition cut, downshift rev-blip, staccato overrun pops — NEVER stuck permanently on!)
  const overrunWindow = car.rpm > 10400 && throttleEff < 0.14 && brakeEff > 0.18;
  const overrunStaccato = Math.sin(car.trackS * 1.45) > 0.72;
  if (car.shiftCutTimer > 0.012 || car.downshiftBlipTimer > 0.014) {
    car.exhaustFlameIntensity = 1.0;
  } else if (overrunWindow && overrunStaccato) {
    car.exhaustFlameIntensity = Math.max(car.exhaustFlameIntensity, 0.72);
  } else {
    car.exhaustFlameIntensity = Math.max(0, car.exhaustFlameIntensity - dt * 14.5);
  }

  // Titanium skid-block sparks when > 205 km/h on nose-dive braking, compression, slopes, high aero load, or curbs
  const heavyDiveBottoming = car.speedKmh > 205 && car.chassisPitchRad < -0.014;
  const compressionTrigger =
    heavyDiveBottoming ||
    (car.speedKmh > 235 &&
      (Math.abs(postSample.slope) > 0.022 ||
        Math.abs(postSample.curvature) > 0.0035 ||
        onCurb ||
        car.chassisHeaveM < -0.017 ||
        car.speedKmh > 272));
  car.sparksIntensity = compressionTrigger
    ? Math.min(1, ((car.speedKmh - 195) / 95) * (onCurb || heavyDiveBottoming ? 1.25 : 0.95))
    : 0;

  // VSC speed delta check (40% slower than dry race pace ~ 52 m/s cap)
  car.vscDeltaError = env.vscActive ? Math.max(0, car.speedMs - 52) : 0;

  // Update Tire & Carbon Brake Thermal Simulation
  const combinedSlip = Math.min(1, car.slipAngleRad * 2.1 + wheelSpin * 0.65 + lockup * 0.8);
  car.tires = stepTireAndThermal(
    car.tires,
    {
      speedMs: car.speedMs,
      lateralLoadG: car.lateralG,
      longitudinalLoadG: Math.abs(car.longitudinalG),
      slipRatio: combinedSlip,
      brakingInput: brakeEff,
      trackWetness: env.trackWetness,
      ambientTempC: env.ambientTempC,
      onCurb,
    },
    dt
  );
}
