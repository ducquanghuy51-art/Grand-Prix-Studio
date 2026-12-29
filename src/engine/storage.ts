import { CircuitId } from '../core/circuitBlueprints';
import { ChampionshipState, createInitialChampionship } from '../core/raceDirector';
import {
  CarSetup,
  DEFAULT_ASSISTS,
  DEFAULT_SETUP,
  DrivingAssists,
} from '../core/vehiclePhysics';
import { DEFAULT_PLAYER_LIVERY, PlayerLivery } from '../themes/liveryAndWeather';

export type MobileSteerMode = 'BUTTONS' | 'SLIDER' | 'GYRO';

export interface MobileControlSettings {
  sensitivity: number;
  aiPace: number;
  muted: boolean;
  steerMode: MobileSteerMode;
  autoAccel: boolean;
  hapticsEnabled: boolean;
  showTouchControls: 'AUTO' | 'ALWAYS' | 'OFF';
}

export interface PersistedProfile {
  livery: PlayerLivery;
  setup: CarSetup;
  assists: DrivingAssists;
  mobile: MobileControlSettings;
  championship: ChampionshipState;
  trackRecords: Partial<Record<CircuitId, number>>;
  results?: Partial<Record<CircuitId, {stage:string;position:number;date:string}>>;
  completedScenarios: string[];
}

const STORAGE_KEY = 'apex_grand_prix_3d_profile_v1';

export const DEFAULT_MOBILE_SETTINGS: MobileControlSettings = {
  sensitivity: 1,
  aiPace: 1,
  muted: false,
  steerMode: 'BUTTONS',
  autoAccel: false,
  hapticsEnabled: true,
  showTouchControls: 'AUTO',
};

export function loadPersistedProfile(): PersistedProfile {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<PersistedProfile>;
    return {
      livery: { ...DEFAULT_PLAYER_LIVERY, ...(parsed.livery ?? {}) },
      setup: { ...DEFAULT_SETUP, ...(parsed.setup ?? {}) },
      assists: { ...DEFAULT_ASSISTS, ...(parsed.assists ?? {}) },
      mobile: { ...DEFAULT_MOBILE_SETTINGS, ...(parsed.mobile ?? {}) },
      championship: parsed.championship ?? createInitialChampionship(),
      results: parsed.results ?? {},
      trackRecords: parsed.trackRecords ?? {},
      completedScenarios: Array.isArray(parsed.completedScenarios)
        ? parsed.completedScenarios
        : [],
    };
  } catch {
    return createDefaultProfile();
  }
}

export function createDefaultProfile(): PersistedProfile {
  return {
    livery: { ...DEFAULT_PLAYER_LIVERY },
    setup: { ...DEFAULT_SETUP },
    assists: { ...DEFAULT_ASSISTS },
    mobile: { ...DEFAULT_MOBILE_SETTINGS },
    championship: createInitialChampionship(),
    trackRecords: {},
    completedScenarios: [],
  };
}

export function savePersistedProfile(profile: PersistedProfile): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}
