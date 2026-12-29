export type TireCompound = 'SOFT' | 'MEDIUM' | 'HARD' | 'INTER' | 'WET';

export type ThermalStatus = 'COLD' | 'OPTIMAL' | 'HOT';

export interface CompoundSpec {
  id: TireCompound;
  shortCode: 'S' | 'M' | 'H' | 'I' | 'W';
  name: string;
  nameVi: string;
  colorHex: string;
  baseGrip: number;         // Peak dry grip coefficient
  wetGrip: number;          // Grip on wet surface (wetness = 1.0)
  optimalMinC: number;      // Lower bound of peak thermal window (°C)
  optimalMaxC: number;      // Upper bound of peak thermal window (°C)
  wearRatePerKm: number;    // % wear per km at moderate load
  heatGainFactor: number;   // How quickly surface warms up
  coolingFactor: number;    // Convective cooling rate
  isWetCompound: boolean;
}

export const TIRE_COMPOUNDS: Record<TireCompound, CompoundSpec> = {
  SOFT: {
    id: 'SOFT',
    shortCode: 'S',
    name: 'P Zero Soft',
    nameVi: 'Lốp Mềm (Soft)',
    colorHex: '#ef4444',
    baseGrip: 1.16,
    wetGrip: 0.42,
    optimalMinC: 88,
    optimalMaxC: 108,
    wearRatePerKm: 4.8,
    heatGainFactor: 1.28,
    coolingFactor: 0.85,
    isWetCompound: false,
  },
  MEDIUM: {
    id: 'MEDIUM',
    shortCode: 'M',
    name: 'P Zero Medium',
    nameVi: 'Lốp Trung Bình (Medium)',
    colorHex: '#eab308',
    baseGrip: 1.08,
    wetGrip: 0.44,
    optimalMinC: 92,
    optimalMaxC: 112,
    wearRatePerKm: 2.8,
    heatGainFactor: 1.0,
    coolingFactor: 0.92,
    isWetCompound: false,
  },
  HARD: {
    id: 'HARD',
    shortCode: 'H',
    name: 'P Zero Hard',
    nameVi: 'Lốp Cứng (Hard)',
    colorHex: '#f4f4f5',
    baseGrip: 1.01,
    wetGrip: 0.45,
    optimalMinC: 98,
    optimalMaxC: 118,
    wearRatePerKm: 1.65,
    heatGainFactor: 0.78,
    coolingFactor: 1.02,
    isWetCompound: false,
  },
  INTER: {
    id: 'INTER',
    shortCode: 'I',
    name: 'Cinturato Inter',
    nameVi: 'Lốp Mưa Nhẹ (Inter)',
    colorHex: '#22c55e',
    baseGrip: 0.91,
    wetGrip: 0.94,
    optimalMinC: 65,
    optimalMaxC: 92,
    wearRatePerKm: 2.9,
    heatGainFactor: 1.12,
    coolingFactor: 1.1,
    isWetCompound: true,
  },
  WET: {
    id: 'WET',
    shortCode: 'W',
    name: 'Cinturato Full Wet',
    nameVi: 'Lốp Mưa Lớn (Wet)',
    colorHex: '#3b82f6',
    baseGrip: 0.82,
    wetGrip: 1.02,
    optimalMinC: 55,
    optimalMaxC: 85,
    wearRatePerKm: 2.4,
    heatGainFactor: 1.2,
    coolingFactor: 1.22,
    isWetCompound: true,
  },
};

export interface TireThermalState {
  compound: TireCompound;
  wear: number;           // 0 (brand new) to 100 (punctured/dead)
  surfaceTemp: number;    // °C
  coreTemp: number;       // °C
  brakeTemp: number;      // °C (200 - 1100°C, glows > 580°C)
  thermalStatus: ThermalStatus;
  effectiveGrip: number;  // Computed combined grip multiplier
  aquaplaningRisk: number;// 0..1
  usedDryCompounds: TireCompound[];
}

export interface TireStepInputs {
  speedMs: number;
  lateralLoadG: number;    // |ay| in Gs
  longitudinalLoadG: number; // |ax| in Gs
  slipRatio: number;       // 0..1 combined slip
  brakingInput: number;    // 0..1
  trackWetness: number;    // 0 (dry) to 1 (heavy rain)
  ambientTempC: number;
  onCurb: boolean;
}

export function createTireState(
  compound: TireCompound,
  initialWear = 0,
  preWarmed = true
): TireThermalState {
  const spec = TIRE_COMPOUNDS[compound];
  const initTemp = preWarmed
    ? (spec.optimalMinC + spec.optimalMaxC) * 0.5 - 6
    : 55;
  return {
    compound,
    wear: Math.max(0, Math.min(100, initialWear)),
    surfaceTemp: initTemp,
    coreTemp: initTemp - 3,
    brakeTemp: 310,
    thermalStatus: preWarmed ? 'OPTIMAL' : 'COLD',
    effectiveGrip: spec.baseGrip,
    aquaplaningRisk: 0,
    usedDryCompounds: spec.isWetCompound ? [] : [compound],
  };
}

export function fitNewTires(
  prev: TireThermalState,
  newCompound: TireCompound
): TireThermalState {
  const fresh = createTireState(newCompound, 0, true);
  const spec = TIRE_COMPOUNDS[newCompound];
  const used = [...prev.usedDryCompounds];
  if (!spec.isWetCompound && !used.includes(newCompound)) {
    used.push(newCompound);
  }
  fresh.usedDryCompounds = used;
  fresh.brakeTemp = Math.max(280, prev.brakeTemp * 0.72);
  return fresh;
}

export function stepTireAndThermal(
  state: TireThermalState,
  inputs: TireStepInputs,
  dt: number
): TireThermalState {
  const spec = TIRE_COMPOUNDS[state.compound];
  const speedKmh = inputs.speedMs * 3.6;

  // 1. Heat generation from cornering, traction, slip, and rolling deflection
  const loadEnergy =
    inputs.lateralLoadG * 4.4 +
    inputs.longitudinalLoadG * 2.1 +
    inputs.slipRatio * 24.0 +
    (inputs.onCurb ? 3.5 : 0);

  // Wet compounds overheat rapidly on a dry track
  const dryOverheatPenalty =
    spec.isWetCompound && inputs.trackWetness < 0.25 ? 1.55 : 1.0;

  const heatIn =
    loadEnergy * spec.heatGainFactor * dryOverheatPenalty * (speedKmh > 12 ? 1 : 0.1);

  // Airflow cooling increases with speed & track water spray
  const airflow = 0.045 + Math.min(1.6, inputs.speedMs / 55) * 0.14;
  const wetCoolingBoost = 1 + inputs.trackWetness * (spec.isWetCompound ? 0.55 : 0.9);
  const targetAmbient = inputs.ambientTempC + (spec.isWetCompound ? 8 : 16);
  const coolOut =
    (state.surfaceTemp - targetAmbient) * airflow * spec.coolingFactor * wetCoolingBoost;

  // Core-surface thermal exchange
  const coreExchange = (state.surfaceTemp - state.coreTemp) * 0.32;

  const nextSurface = Math.max(
    inputs.ambientTempC,
    Math.min(145, state.surfaceTemp + (heatIn - coolOut - coreExchange * 0.45) * dt)
  );
  const nextCore = Math.max(
    inputs.ambientTempC,
    Math.min(138, state.coreTemp + coreExchange * dt)
  );

  // 2. Thermal status & window multiplier
  const avgTemp = nextSurface * 0.65 + nextCore * 0.35;
  let thermalStatus: ThermalStatus = 'OPTIMAL';
  let tempGripFactor = 1.0;

  if (avgTemp < spec.optimalMinC) {
    thermalStatus = 'COLD';
    const deficit = Math.min(45, spec.optimalMinC - avgTemp);
    tempGripFactor = 1.0 - (deficit / 45) * 0.19;
  } else if (avgTemp > spec.optimalMaxC) {
    thermalStatus = 'HOT';
    const excess = Math.min(35, avgTemp - spec.optimalMaxC);
    tempGripFactor = 1.0 - (excess / 35) * 0.24;
  }

  // 3. Wear accumulation (distance-based + thermal/slip multiplier)
  const distKm = (inputs.speedMs * dt) / 1000;
  const stressMult =
    1.0 +
    inputs.lateralLoadG * 0.26 +
    inputs.slipRatio * 2.2 +
    (thermalStatus === 'HOT' ? 0.75 : 0) +
    (spec.isWetCompound && inputs.trackWetness < 0.2 ? 1.4 : 0);

  const nextWear = Math.min(
    100,
    state.wear + distKm * spec.wearRatePerKm * stressMult
  );

  // Wear grip curve with authentic F1 tire cliff above 70% wear
  let wearGripFactor = 1.0 - (nextWear / 100) * 0.16;
  if (nextWear > 70) {
    const cliff = (nextWear - 70) / 30;
    wearGripFactor -= cliff * cliff * 0.26;
  }

  // 4. Wet / Dry grip blending & Aquaplaning risk
  let surfaceGrip: number;
  let aquaplaningRisk = 0;

  if (!spec.isWetCompound) {
    // Slicks drop off steeply above wetness 0.25
    const w = inputs.trackWetness;
    surfaceGrip = spec.baseGrip * (1 - w * 0.62) + spec.wetGrip * (w * 0.25);
    if (w > 0.35 && speedKmh > 140) {
      aquaplaningRisk = Math.min(1, ((w - 0.35) / 0.65) * ((speedKmh - 140) / 160));
      surfaceGrip *= 1 - aquaplaningRisk * 0.38;
    }
  } else if (state.compound === 'INTER') {
    // Inter peaks around wetness 0.35..0.72
    const w = inputs.trackWetness;
    const distFromPeak = Math.abs(w - 0.52);
    surfaceGrip = spec.wetGrip + 0.04 - distFromPeak * 0.18;
    if (w > 0.8 && speedKmh > 180) {
      aquaplaningRisk = Math.min(0.6, ((w - 0.8) / 0.2) * ((speedKmh - 180) / 140));
      surfaceGrip *= 1 - aquaplaningRisk * 0.22;
    }
  } else {
    // Full Wet shines in heavy rain (> 0.65)
    const w = inputs.trackWetness;
    surfaceGrip = spec.baseGrip + (spec.wetGrip - spec.baseGrip) * Math.min(1, w * 1.15);
    aquaplaningRisk = 0;
  }

  const effectiveGrip = Math.max(
    0.34,
    surfaceGrip * tempGripFactor * wearGripFactor
  );

  // 5. Carbon brake disc thermal simulation (200°C ambient -> 1080°C glow under heavy braking)
  const brakeEnergy = inputs.brakingInput * (inputs.speedMs * 11.2);
  const brakeCool =
    (state.brakeTemp - 180) * (0.28 + (inputs.speedMs / 90) * 0.55);
  const nextBrakeTemp = Math.max(
    180,
    Math.min(1120, state.brakeTemp + (brakeEnergy - brakeCool) * dt)
  );

  return {
    compound: state.compound,
    wear: nextWear,
    surfaceTemp: nextSurface,
    coreTemp: nextCore,
    brakeTemp: nextBrakeTemp,
    thermalStatus,
    effectiveGrip,
    aquaplaningRisk,
    usedDryCompounds: state.usedDryCompounds,
  };
}
