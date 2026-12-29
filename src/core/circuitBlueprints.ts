import { DrsZone, PitLaneConfig, TrackControlPoint, TrackSpline } from './trackSpline';
import { TireCompound } from './tireAndThermal';

export type WeatherPresetId = 'SUNNY' | 'SUNSET' | 'NIGHT' | 'STORM';

export type CircuitId = 'monaco' | 'monza' | 'spa' | 'suzuka' | 'singapore';

export interface CircuitBlueprint {
  id: CircuitId;
  name: string;
  subtitle: string;
  country: string;
  lengthLabel: string;
  cornersCount: number;
  lapsRace: number;
  lapsSprint: number;
  defaultWeather: WeatherPresetId;
  dynamicRainChance: number; // 0..1 chance weather shifts mid-race
  trackWidth: number;
  environmentType: 'harbor' | 'parkland' | 'forest_hills' | 'technical' | 'night_city';
  drsZones: DrsZone[];
  pitLane: PitLaneConfig;
  sectorSplits: [number, number];
  controlPoints: TrackControlPoint[];
  recordLapSeconds: number;
}

export interface RaceScenario {
  id: string;
  title: string;
  description: string;
  circuitId: CircuitId;
  weather: WeatherPresetId;
  dynamicRain?: boolean;
  laps: number;
  startGridPos: number; // 1..20
  startingTire: TireCompound;
  startingWear: number;
  startingErs: number; // 0..100
  forceNoRacingLine?: boolean;
  targetPosition: number;
  difficultyLabel: 'Trung bình' | 'Khó' | 'Huyền thoại';
}

export const CIRCUIT_BLUEPRINTS: Record<CircuitId, CircuitBlueprint> = {
  monaco: {
    id: 'monaco',
    name: 'Monte Carlo Street',
    subtitle: 'Đường phố hẹp & Hầm xuyên núi ven biển',
    country: 'Monaco',
    lengthLabel: '3.337 km',
    cornersCount: 19,
    lapsRace: 5,
    lapsSprint: 3,
    defaultWeather: 'SUNNY',
    dynamicRainChance: 0.25,
    trackWidth: 11.5,
    environmentType: 'harbor',
    drsZones: [{ id: 1, detectionS: 0.88, startS: 0.94, endS: 0.08 }],
    pitLane: { entryS: 0.91, boxS: 0.98, exitS: 0.05, side: 1, lateralOffset: 9.5 },
    sectorSplits: [0.32, 0.66],
    recordLapSeconds: 71.8,
    controlPoints: [
      { x: 0, y: 0, z: 0, width: 12 },
      { x: 0, y: 0.5, z: 150, width: 12 },
      { x: 18, y: 4.5, z: 265, width: 11, curbRight: true }, // Sainte Devote
      { x: 90, y: 14.0, z: 330, width: 11 }, // Beau Rivage climb
      { x: 185, y: 18.0, z: 355, width: 11.5, curbLeft: true }, // Massenet / Casino
      { x: 255, y: 14.0, z: 300, width: 11, curbRight: true }, // Mirabeau
      { x: 225, y: 9.0, z: 235, width: 10.5, curbLeft: true }, // Fairmont Hairpin
      { x: 295, y: 5.0, z: 185, width: 11, curbRight: true }, // Portier
      { x: 325, y: 2.5, z: 60, width: 12, tunnel: true }, // Iconic Tunnel
      { x: 310, y: 1.5, z: -85, width: 12, tunnel: true }, // Tunnel Exit
      { x: 245, y: 0.5, z: -155, width: 11.5, curbLeft: true, curbRight: true }, // Nouvelle Chicane
      { x: 165, y: 0.5, z: -175, width: 11.5, curbLeft: true }, // Tabac
      { x: 115, y: 0.5, z: -225, width: 11, curbLeft: true, curbRight: true }, // Swimming Pool
      { x: 45, y: 0.2, z: -235, width: 11, curbRight: true }, // La Rascasse
      { x: -12, y: 0, z: -155, width: 11.5, curbRight: true }, // Anthony Noghes
      { x: -4, y: 0, z: -75, width: 12 },
    ],
  },

  monza: {
    id: 'monza',
    name: 'Monza Speed Temple',
    subtitle: 'Thánh địa tốc độ 345 km/h & 2 vùng DRS dài',
    country: 'Italy',
    lengthLabel: '5.793 km',
    cornersCount: 11,
    lapsRace: 5,
    lapsSprint: 3,
    defaultWeather: 'SUNNY',
    dynamicRainChance: 0.2,
    trackWidth: 14.5,
    environmentType: 'parkland',
    drsZones: [
      { id: 1, detectionS: 0.88, startS: 0.94, endS: 0.14 },
      { id: 2, detectionS: 0.54, startS: 0.61, endS: 0.77 },
    ],
    pitLane: { entryS: 0.92, boxS: 0.99, exitS: 0.06, side: 1, lateralOffset: 11.5 },
    sectorSplits: [0.34, 0.68],
    recordLapSeconds: 80.4,
    controlPoints: [
      { x: 0, y: 0, z: 0, width: 15 },
      { x: 0, y: 0, z: 260, width: 15 },
      { x: 16, y: 0, z: 365, width: 13.5, curbRight: true, curbLeft: true }, // Prima Variante
      { x: 95, y: 1.5, z: 425, width: 14.5, bankingDeg: 3 }, // Curva Grande
      { x: 225, y: 2.5, z: 430, width: 14 },
      { x: 315, y: 2.5, z: 375, width: 13.5, curbLeft: true, curbRight: true }, // Della Roggia
      { x: 380, y: 2.0, z: 280, width: 14, curbRight: true }, // Lesmo 1
      { x: 395, y: 1.5, z: 165, width: 14, curbRight: true }, // Lesmo 2
      { x: 350, y: 0.5, z: 20, width: 14.5 }, // Serraglio
      { x: 295, y: 0, z: -135, width: 13.5, curbLeft: true, curbRight: true }, // Ascari Chicane
      { x: 245, y: 0, z: -295, width: 15 }, // Back Straight
      { x: 135, y: 0, z: -385, width: 15.5, bankingDeg: 4, curbLeft: true }, // Parabolica entry
      { x: 25, y: 0, z: -345, width: 15, bankingDeg: 4, curbLeft: true }, // Parabolica exit
      { x: 0, y: 0, z: -190, width: 15 },
    ],
  },

  spa: {
    id: 'spa',
    name: 'Ardennes Elevation',
    subtitle: 'Dốc Eau Rouge ngoạn mục & Mưa rừng bất chợt',
    country: 'Belgium',
    lengthLabel: '7.004 km',
    cornersCount: 19,
    lapsRace: 4,
    lapsSprint: 2,
    defaultWeather: 'SUNSET',
    dynamicRainChance: 0.72,
    trackWidth: 14.0,
    environmentType: 'forest_hills',
    drsZones: [
      { id: 1, detectionS: 0.12, startS: 0.19, endS: 0.34 },
      { id: 2, detectionS: 0.89, startS: 0.95, endS: 0.06 },
    ],
    pitLane: { entryS: 0.92, boxS: 0.985, exitS: 0.055, side: 1, lateralOffset: 11.2 },
    sectorSplits: [0.35, 0.70],
    recordLapSeconds: 104.2,
    controlPoints: [
      { x: 0, y: 0, z: 0, width: 14.5 },
      { x: 0, y: -1.5, z: 160, width: 14.5 },
      { x: 42, y: -4.5, z: 245, width: 13, curbRight: true }, // La Source hairpin
      { x: 115, y: -7.0, z: 165, width: 13.5 }, // Downhill to Eau Rouge
      { x: 155, y: 4.0, z: 70, width: 14, curbLeft: true, bankingDeg: 3 }, // Eau Rouge
      { x: 205, y: 24.0, z: -45, width: 14, curbRight: true }, // Raidillon crest!
      { x: 250, y: 27.0, z: -245, width: 14.5 }, // Kemmel Straight
      { x: 280, y: 25.0, z: -395, width: 13.5, curbRight: true, curbLeft: true }, // Les Combes
      { x: 370, y: 18.0, z: -365, width: 13.5, curbRight: true }, // Bruxelles
      { x: 365, y: 9.0, z: -225, width: 14, curbLeft: true, bankingDeg: 3 }, // Pouhon double-left
      { x: 295, y: 4.0, z: -120, width: 13.5, curbRight: true }, // Campus
      { x: 225, y: 2.0, z: -185, width: 13.5, curbLeft: true }, // Stavelot
      { x: 120, y: 1.5, z: -275, width: 14.5 }, // Blanchimont fast left
      { x: 32, y: 1.0, z: -220, width: 13.5, curbLeft: true, curbRight: true }, // Bus Stop Chicane
      { x: 0, y: 0.5, z: -115, width: 14.5 },
    ],
  },

  suzuka: {
    id: 'suzuka',
    name: 'Suzuka Technical S',
    subtitle: 'Chuỗi cua chữ S huyền thoại & 130R tốc độ cao',
    country: 'Japan',
    lengthLabel: '5.807 km',
    cornersCount: 18,
    lapsRace: 5,
    lapsSprint: 3,
    defaultWeather: 'SUNSET',
    dynamicRainChance: 0.35,
    trackWidth: 13.5,
    environmentType: 'technical',
    drsZones: [{ id: 1, detectionS: 0.88, startS: 0.94, endS: 0.11 }],
    pitLane: { entryS: 0.91, boxS: 0.985, exitS: 0.05, side: 1, lateralOffset: 10.8 },
    sectorSplits: [0.33, 0.67],
    recordLapSeconds: 89.5,
    controlPoints: [
      { x: 0, y: 0, z: 0, width: 14 },
      { x: 0, y: 0, z: 215, width: 14 },
      { x: 58, y: 1.5, z: 295, width: 13.5, curbRight: true }, // Turn 1-2
      { x: 118, y: 3.5, z: 255, width: 13, curbLeft: true }, // Esses 1
      { x: 162, y: 5.5, z: 290, width: 13, curbRight: true }, // Esses 2
      { x: 215, y: 7.5, z: 245, width: 13, curbLeft: true }, // Esses 3
      { x: 278, y: 9.0, z: 255, width: 13.5, curbLeft: true }, // Dunlop Curve
      { x: 345, y: 6.0, z: 180, width: 13, curbRight: true }, // Degner 1
      { x: 325, y: 3.5, z: 95, width: 13, curbRight: true }, // Degner 2
      { x: 385, y: 2.0, z: 5, width: 12.5, curbLeft: true }, // Hairpin
      { x: 320, y: 3.5, z: -110, width: 13.5 }, // 200R sweep
      { x: 275, y: 5.0, z: -260, width: 13.5, curbLeft: true }, // Spoon Curve
      { x: 165, y: 3.5, z: -315, width: 14 }, // Back straight
      { x: 65, y: 1.5, z: -265, width: 14, bankingDeg: 3, curbLeft: true }, // 130R
      { x: 18, y: 0.5, z: -185, width: 13, curbRight: true, curbLeft: true }, // Casio Triangle
      { x: 0, y: 0, z: -95, width: 14 },
    ],
  },

  singapore: {
    id: 'singapore',
    name: 'Marina Night Circuit',
    subtitle: 'Đua đêm dưới hàng trăm đèn pha cao áp rực rỡ',
    country: 'Singapore',
    lengthLabel: '4.940 km',
    cornersCount: 19,
    lapsRace: 5,
    lapsSprint: 3,
    defaultWeather: 'NIGHT',
    dynamicRainChance: 0.35,
    trackWidth: 12.8,
    environmentType: 'night_city',
    drsZones: [
      { id: 1, detectionS: 0.87, startS: 0.94, endS: 0.09 },
      { id: 2, detectionS: 0.32, startS: 0.38, endS: 0.54 },
    ],
    pitLane: { entryS: 0.91, boxS: 0.985, exitS: 0.055, side: 1, lateralOffset: 10.5 },
    sectorSplits: [0.33, 0.66],
    recordLapSeconds: 94.0,
    controlPoints: [
      { x: 0, y: 0, z: 0, width: 13.5 },
      { x: 0, y: 0, z: 185, width: 13.5 },
      { x: -35, y: 0, z: 255, width: 12.5, curbLeft: true, curbRight: true }, // Sheares T1-3
      { x: -120, y: 0.5, z: 285, width: 12.5, curbRight: true },
      { x: -205, y: 0.5, z: 225, width: 13 }, // Raffles Blvd
      { x: -275, y: 0.5, z: 105, width: 13, curbLeft: true }, // Memorial T7
      { x: -265, y: 0.5, z: -35, width: 12.5, curbRight: true }, // Padang
      { x: -210, y: 1.0, z: -145, width: 12.5, curbLeft: true }, // Anderson Bridge
      { x: -135, y: 0.5, z: -225, width: 13, curbRight: true }, // Esplanade
      { x: -30, y: 0.2, z: -260, width: 13.5 }, // Marina Straight
      { x: 55, y: 0, z: -215, width: 12.5, curbLeft: true }, // Bay Chicane
      { x: 40, y: 0, z: -120, width: 13, curbRight: true }, // Final sweeping bend
      { x: 0, y: 0, z: -70, width: 13.5 },
    ],
  },
};

export const CIRCUIT_ORDER: CircuitId[] = [
  'monza',
  'monaco',
  'spa',
  'suzuka',
  'singapore',
];

export const RACE_SCENARIOS: RaceScenario[] = [
  {
    id: 'last_to_first_monza',
    title: 'Cuộc Lội Ngược Dòng Monza',
    description: 'Xuất phát từ vị trí cuối cùng P20 và vươn lên hạng 1 trong 3 vòng tốc độ cao tại Thánh địa Monza.',
    circuitId: 'monza',
    weather: 'SUNNY',
    laps: 3,
    startGridPos: 20,
    startingTire: 'SOFT',
    startingWear: 0,
    startingErs: 100,
    targetPosition: 1,
    difficultyLabel: 'Khó',
  },
  {
    id: 'spa_rain_worn_softs',
    title: 'Sống Sót Qua Cơn Mưa Ardennes',
    description: 'Giữ vững vị trí Top 3 trên bộ lốp Soft đã mòn 75% khi cơn mưa rừng Spa bất chợt trút xuống — quyết định trụ lại hay vào Pit đổi Inter!',
    circuitId: 'spa',
    weather: 'STORM',
    dynamicRain: true,
    laps: 3,
    startGridPos: 3,
    startingTire: 'SOFT',
    startingWear: 75,
    startingErs: 65,
    targetPosition: 3,
    difficultyLabel: 'Huyền thoại',
  },
  {
    id: 'last_lap_ers_duel',
    title: 'Đấu Tay Đôi Vòng Cuối — 15% ERS',
    description: 'Chỉ còn 1 vòng cuối tại Suzuka với đúng 15% pin ERS. Tận dụng núp gió Slipstream và điểm xả Overtake chuẩn xác để giành chiến thắng!',
    circuitId: 'suzuka',
    weather: 'SUNSET',
    laps: 1,
    startGridPos: 4,
    startingTire: 'MEDIUM',
    startingWear: 42,
    startingErs: 15,
    targetPosition: 1,
    difficultyLabel: 'Khó',
  },
  {
    id: 'singapore_blind_night',
    title: 'Bóng Đêm Marina — Không Racing Line',
    description: 'Chinh phục chặng đua đêm Singapore rực rỡ ánh đèn mà hoàn toàn không có đường dẫn Racing Line 3D. Đọc bảng cự ly phanh như tay đua thật.',
    circuitId: 'singapore',
    weather: 'NIGHT',
    laps: 3,
    startGridPos: 6,
    startingTire: 'SOFT',
    startingWear: 10,
    startingErs: 85,
    forceNoRacingLine: true,
    targetPosition: 2,
    difficultyLabel: 'Khó',
  },
  {
    id: 'monaco_pole_defense',
    title: 'Bảo Vệ Ngôi Vương Monte Carlo',
    description: 'Xuất phát từ Pole Position tại đường phố chật hẹp Monaco trong 3 vòng nghẹt thở dưới áp lực bám đuổi sát sao.',
    circuitId: 'monaco',
    weather: 'SUNNY',
    laps: 3,
    startGridPos: 1,
    startingTire: 'MEDIUM',
    startingWear: 20,
    startingErs: 80,
    targetPosition: 1,
    difficultyLabel: 'Trung bình',
  },
  {
    id: 'monsoon_master_suzuka',
    title: 'Vũ Công Dưới Mưa Bão Suzuka',
    description: 'Đường đua ngập nước với lốp Full Wet. Kiểm soát trượt nước qua chuỗi chữ S và 130R để lọt vào Podium từ vị trí P10.',
    circuitId: 'suzuka',
    weather: 'STORM',
    laps: 3,
    startGridPos: 10,
    startingTire: 'WET',
    startingWear: 5,
    startingErs: 90,
    targetPosition: 3,
    difficultyLabel: 'Huyền thoại',
  },
];

export function buildTrackSpline(circuitId: CircuitId): TrackSpline {
  const bp = CIRCUIT_BLUEPRINTS[circuitId];
  return new TrackSpline(
    bp.controlPoints,
    bp.trackWidth,
    bp.drsZones,
    bp.pitLane,
    bp.sectorSplits,
    640
  );
}
