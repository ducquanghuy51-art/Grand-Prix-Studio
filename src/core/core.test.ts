import test from 'node:test';
import assert from 'node:assert/strict';
import { CIRCUIT_ORDER, buildTrackSpline } from './circuitBlueprints';
import { createTireState, fitNewTires, stepTireAndThermal } from './tireAndThermal';
import {
  DEFAULT_ASSISTS,
  DEFAULT_SETUP,
  PHYSICS_FIXED_DT,
  createVehicleState,
  stepVehiclePhysics,
} from './vehiclePhysics';
import { AI_DRIVER_ROSTER } from './aiDrivers';
import {
  RaceDirector,
  awardFiaPoints,
  createInitialChampionship,
  formatLapTime,
  getQualifyingEliminationCutoff,
} from './raceDirector';
import { TelemetryRecorder } from './telemetryRecorder';

test('all 5 circuit splines build with valid closed geometry, DRS zones, and pit lanes', () => {
  for (const id of CIRCUIT_ORDER) {
    const spline = buildTrackSpline(id);
    assert.ok(spline.totalLength > 800, `${id} should have meaningful track length`);
    assert.equal(spline.sampleCount, 640);
    assert.ok(spline.drsZones.length >= 1, `${id} should define at least 1 DRS zone`);

    const s0 = spline.sampleAtS(0);
    const sEnd = spline.sampleAtS(spline.totalLength - 0.01);
    const gap = Math.hypot(s0.pos.x - sEnd.pos.x, s0.pos.z - sEnd.pos.z);
    assert.ok(gap < 5, `${id} spline should close cleanly`);

    const proj = spline.projectWorldPoint(s0.pos.x, s0.pos.z, 0, 0);
    assert.ok(Math.abs(proj.lateralOffset) < 0.25);
  }
});

test('tire thermal model heats under cornering, degrades faster on Soft, and penalizes slicks in heavy rain', () => {
  let soft = createTireState('SOFT', 0, false);
  let hard = createTireState('HARD', 0, false);

  for (let i = 0; i < 600; i++) {
    soft = stepTireAndThermal(
      soft,
      {
        speedMs: 65,
        lateralLoadG: 3.2,
        longitudinalLoadG: 1.5,
        slipRatio: 0.15,
        brakingInput: 0.5,
        trackWetness: 0,
        ambientTempC: 28,
        onCurb: false,
      },
      1 / 60
    );
    hard = stepTireAndThermal(
      hard,
      {
        speedMs: 65,
        lateralLoadG: 3.2,
        longitudinalLoadG: 1.5,
        slipRatio: 0.15,
        brakingInput: 0.5,
        trackWetness: 0,
        ambientTempC: 28,
        onCurb: false,
      },
      1 / 60
    );
  }

  assert.ok(soft.surfaceTemp > 75, 'Soft tire should heat up under cornering load');
  assert.ok(soft.wear > hard.wear, 'Soft tire should wear faster than Hard tire');
  assert.ok(soft.brakeTemp > 580, 'Carbon brakes should heat into glowing range under heavy braking');

  // Wet track comparison: Full Wet must outperform Soft slick in heavy rain
  const drySlickInRain = stepTireAndThermal(
    createTireState('SOFT', 0, true),
    {
      speedMs: 60,
      lateralLoadG: 1.0,
      longitudinalLoadG: 0.5,
      slipRatio: 0.05,
      brakingInput: 0,
      trackWetness: 0.9,
      ambientTempC: 16,
      onCurb: false,
    },
    0.1
  );
  const fullWetInRain = stepTireAndThermal(
    createTireState('WET', 0, true),
    {
      speedMs: 60,
      lateralLoadG: 1.0,
      longitudinalLoadG: 0.5,
      slipRatio: 0.05,
      brakingInput: 0,
      trackWetness: 0.9,
      ambientTempC: 16,
      onCurb: false,
    },
    0.1
  );
  assert.ok(
    fullWetInRain.effectiveGrip > drySlickInRain.effectiveGrip,
    'Full Wet tire must have higher grip than Soft slick in heavy rain'
  );

  // Fitting a second dry compound tracks FIA mandatory rule
  const pitted = fitNewTires(soft, 'MEDIUM');
  assert.equal(pitted.wear, 0);
  assert.deepEqual(pitted.usedDryCompounds, ['SOFT', 'MEDIUM']);
});

test('120Hz vehicle physics accelerates cleanly and DRS + ERS boost top speed', () => {
  const spline = buildTrackSpline('monza');
  const carBase = createVehicleState('base', spline, 10, 0, 'SOFT', 0, 100, 40);
  const carBoost = createVehicleState('boost', spline, 10, 0, 'SOFT', 0, 100, 40);

  // Simulate 5 seconds of straight-line acceleration at 120Hz
  for (let i = 0; i < 600; i++) {
    stepVehiclePhysics(
      carBase,
      {
        throttle: 1,
        brake: 0,
        steer: 0,
        drsToggle: false,
        ersMode: 'HARVEST',
        shiftUp: false,
        shiftDown: false,
      },
      {
        spline,
        trackWetness: 0,
        ambientTempC: 28,
        lightsLocked: false,
        vscActive: false,
        drsEnabledGlobal: true,
        drsGapUnder1s: false,
        slipstreamStrength: 0,
        setup: DEFAULT_SETUP,
        assists: DEFAULT_ASSISTS,
      },
      PHYSICS_FIXED_DT
    );

    stepVehiclePhysics(
      carBoost,
      {
        throttle: 1,
        brake: 0,
        steer: 0,
        drsToggle: i === 20,
        ersMode: 'OVERTAKE',
        shiftUp: false,
        shiftDown: false,
      },
      {
        spline,
        trackWetness: 0,
        ambientTempC: 28,
        lightsLocked: false,
        vscActive: false,
        drsEnabledGlobal: true,
        drsGapUnder1s: true,
        slipstreamStrength: 0.85,
        setup: DEFAULT_SETUP,
        assists: DEFAULT_ASSISTS,
      },
      PHYSICS_FIXED_DT
    );
  }

  assert.ok(carBase.speedKmh > 220, `Base F1 car should exceed 220 km/h in 5s, got ${carBase.speedKmh.toFixed(1)}`);
  assert.ok(
    carBoost.speedKmh > carBase.speedKmh + 8,
    `DRS + ERS + Slipstream car (${carBoost.speedKmh.toFixed(1)}) should outpace Harvest car (${carBase.speedKmh.toFixed(1)})`
  );
  assert.ok(carBoost.ersEnergy < 100, 'Overtake ERS mode should consume battery');
  assert.ok(carBoost.gear >= 5, 'Auto gearbox should upshift smoothly through gears');
});

test('FIA RaceDirector handles 5-red-lights, qualifying cutoffs, and FIA championship points', () => {
  const spline = buildTrackSpline('monza');
  const drivers = [
    {
      id: 'player',
      code: 'APX',
      name: 'Apex Driver',
      team: 'Apex Works',
      number: 77,
      primaryColor: '#e10600',
      secondaryColor: '#111111',
      accentColor: '#facc15',
      helmetColor: '#38bdf8',
      skill: 1,
      aggression: 0.8,
      isPlayer: true,
    },
    ...AI_DRIVER_ROSTER.slice(0, 19),
  ];
  const cars = drivers.map((d, i) =>
    createVehicleState(d.id, spline, spline.totalLength - 20 - i * 8, i % 2 === 0 ? -2.2 : 2.2)
  );

  const director = new RaceDirector('GRAND_PRIX', 'FEATURE_RACE', 'monza', 'SUNNY', drivers, cars);
  assert.equal(director.startPhase, 'COUNTDOWN');

  // Step through 5 red lights countdown
  let lightsWentOut = false;
  for (let i = 0; i < 80; i++) {
    const res = director.step(cars, 0.7, spline, 0.1);
    if (res.lightsOutJustHappened) lightsWentOut = true;
  }
  assert.equal(lightsWentOut, true, '5 Red Lights must extinguish into RACING phase');
  assert.equal(director.startPhase, 'RACING');

  // Qualifying elimination cutoffs
  assert.equal(getQualifyingEliminationCutoff('Q1'), 15);
  assert.equal(getQualifyingEliminationCutoff('Q2'), 10);

  // FIA Points table + Fastest Lap bonus
  let champ = createInitialChampionship();
  const mockStandings = director.standings.map((s, idx) => ({
    ...s,
    position: idx + 1,
    hasFastestLap: idx === 0,
  }));
  champ = awardFiaPoints(champ, mockStandings, false);
  assert.equal(champ.driverPoints[mockStandings[0].driverId], 26, 'P1 + Fastest Lap should award 26 pts');
  assert.equal(champ.driverPoints[mockStandings[1].driverId], 18, 'P2 should award 18 pts');
  assert.equal(champ.driverPoints[mockStandings[9].driverId], 1, 'P10 should award 1 pt');
  assert.equal(champ.driverPoints[mockStandings[10].driverId], 0, 'P11 should award 0 pts');
  assert.equal(formatLapTime(82.456), '1:22.456');
});

test('TelemetryRecorder records laps, calculates live delta, Ghost pose, and 10s Flashback', () => {
  const spline = buildTrackSpline('monaco');
  const player = createVehicleState('player', spline, 0, 0);
  const recorder = new TelemetryRecorder(10);

  // Simulate a fast lap 1 (15s synthetic)
  for (let i = 0; i < 150; i++) {
    player.trackS = i * 12;
    player.speedKmh = 240;
    player.x = i * 5;
    player.z = i * 2;
    recorder.recordStep(player, [], i * 0.1, i * 0.1, 0.1);
  }
  recorder.finalizeLap(1, 15.0);
  assert.ok(recorder.bestLap !== null);
  assert.equal(recorder.bestLap?.lapTime, 15.0);

  // Ghost car pose should be valid
  const ghost = recorder.getGhostPoseAtTime(5.0);
  assert.equal(ghost.valid, true);
  assert.ok(ghost.x > 100);

  // Flashback buffer should rewind cleanly
  assert.ok(recorder.getAvailableFlashbackSeconds() >= 5);
  const rewound = recorder.popFlashback(4);
  assert.ok(rewound !== null);
  assert.ok(rewound!.player.trackS < player.trackS);
});

test('flagship chassis suspension, exhaust backfire, lockup wheel freeze, and dirty-air wash respond realistically', () => {
  const spline = buildTrackSpline('monza');
  const car = createVehicleState('player', spline, 10, 0, 'SOFT', 0, 100, 40);
  const noAbsAssists = { ...DEFAULT_ASSISTS, abs: false, tcs: 'OFF' as const };

  // 1. Accelerate hard at 120Hz -> chassis squats (-pitch), aero heave compresses (-y), exhaust flames fire on shifts
  let maxFlame = 0;
  for (let i = 0; i < 420; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, drsToggle: false, ersMode: 'OVERTAKE', shiftUp: false, shiftDown: false },
      {
        spline,
        trackWetness: 0,
        ambientTempC: 26,
        lightsLocked: false,
        vscActive: false,
        drsEnabledGlobal: false,
        drsGapUnder1s: false,
        slipstreamStrength: 0,
        setup: DEFAULT_SETUP,
        assists: noAbsAssists,
      },
      PHYSICS_FIXED_DT
    );
    if (car.exhaustFlameIntensity > maxFlame) maxFlame = car.exhaustFlameIntensity;
  }

  assert.ok(car.chassisHeaveM < -0.004, `High-speed aero downforce should compress ride height, got ${car.chassisHeaveM}`);
  assert.ok(maxFlame >= 0.9, `Upshift ignition cut should trigger exhaust backfire flame, got ${maxFlame}`);

  // 2. Slam carbon brakes without ABS while steering -> chassis nose-dives (+pitch), rolls laterally, front wheels lock/slow relative to rear
  const frontBefore = car.frontWheelRotation;
  const rearBefore = car.rearWheelRotation;
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 0, brake: 1, steer: 0.45, drsToggle: false, ersMode: 'HARVEST', shiftUp: false, shiftDown: false },
      {
        spline,
        trackWetness: 0,
        ambientTempC: 26,
        lightsLocked: false,
        vscActive: false,
        drsEnabledGlobal: false,
        drsGapUnder1s: false,
        slipstreamStrength: 0.9,
        setup: DEFAULT_SETUP,
        assists: noAbsAssists,
      },
      PHYSICS_FIXED_DT
    );
  }

  const frontDelta = car.frontWheelRotation - frontBefore;
  const rearDelta = car.rearWheelRotation - rearBefore;
  assert.ok(car.chassisPitchRad > 0.008, `Heavy 5G braking should induce positive nose-dive pitch, got ${car.chassisPitchRad}`);
  assert.ok(Math.abs(car.chassisRollRad) > 0.002, `Cornering load should induce dynamic chassis roll, got ${car.chassisRollRad}`);
  assert.ok(frontDelta < rearDelta, `Front brake lockup should slow front wheels (${frontDelta.toFixed(2)}) relative to rear (${rearDelta.toFixed(2)})`);
  assert.ok(car.dirtyAirFactor > 0.1, `Following closely in corner should induce dirty-air wash, got ${car.dirtyAirFactor}`);
});

