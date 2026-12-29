import { WeatherPresetId } from '../core/circuitBlueprints';

export type PaintFinish = 'METALLIC' | 'MATTE' | 'CARBON';

export interface HslColor {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

export interface PlayerLivery {
  teamName: string;
  driverCode: string; // 3 chars
  driverName: string;
  driverNumber: number; // 1..99
  primary: HslColor;
  secondary: HslColor;
  accent: HslColor;
  rim: HslColor;
  helmet: HslColor;
  finish: PaintFinish;
}

export const DEFAULT_PLAYER_LIVERY: PlayerLivery = {
  teamName: 'APEX WORKS F1',
  driverCode: 'APX',
  driverName: 'Apex Driver',
  driverNumber: 77,
  primary: { h: 2, s: 94, l: 45 },      // Racing Scarlet
  secondary: { h: 222, s: 18, l: 10 },  // Obsidian Carbon
  accent: { h: 43, s: 96, l: 56 },      // Championship Gold
  rim: { h: 220, s: 10, l: 22 },        // Titanium Rim
  helmet: { h: 195, s: 92, l: 55 },     // Visor Cyan Helmet
  finish: 'METALLIC',
};

export interface LiveryPreset {
  id: string;
  label: string;
  primary: HslColor;
  secondary: HslColor;
  accent: HslColor;
  rim: HslColor;
  helmet: HslColor;
  finish: PaintFinish;
}

export const LIVERY_PRESETS: LiveryPreset[] = [
  {
    id: 'apex_rosso',
    label: 'Scuderia Rosso',
    primary: { h: 2, s: 94, l: 45 },
    secondary: { h: 220, s: 16, l: 9 },
    accent: { h: 45, s: 96, l: 55 },
    rim: { h: 220, s: 10, l: 22 },
    helmet: { h: 0, s: 0, l: 94 },
    finish: 'METALLIC',
  },
  {
    id: 'papaya_aero',
    label: 'Papaya Aero',
    primary: { h: 27, s: 98, l: 52 },
    secondary: { h: 215, s: 18, l: 11 },
    accent: { h: 198, s: 92, l: 58 },
    rim: { h: 220, s: 12, l: 16 },
    helmet: { h: 78, s: 88, l: 58 },
    finish: 'MATTE',
  },
  {
    id: 'silver_petronas',
    label: 'Silver Carbon',
    primary: { h: 210, s: 12, l: 64 },
    secondary: { h: 220, s: 18, l: 9 },
    accent: { h: 173, s: 94, l: 44 },
    rim: { h: 210, s: 8, l: 26 },
    helmet: { h: 48, s: 95, l: 55 },
    finish: 'CARBON',
  },
  {
    id: 'cobalt_bull',
    label: 'Midnight Navy',
    primary: { h: 226, s: 58, l: 22 },
    secondary: { h: 228, s: 44, l: 11 },
    accent: { h: 4, s: 92, l: 50 },
    rim: { h: 44, s: 92, l: 54 },
    helmet: { h: 210, s: 16, l: 94 },
    finish: 'MATTE',
  },
  {
    id: 'emerald_gt',
    label: 'Racing Emerald',
    primary: { h: 171, s: 82, l: 22 },
    secondary: { h: 174, s: 40, l: 9 },
    accent: { h: 82, s: 86, l: 56 },
    rim: { h: 170, s: 12, l: 20 },
    helmet: { h: 198, s: 90, l: 54 },
    finish: 'METALLIC',
  },
];

export function hslToHex(hsl: HslColor): string {
  const h = ((hsl.h % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, hsl.s)) / 100;
  const l = Math.max(0, Math.min(100, hsl.l)) / 100;

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export interface WeatherAtmosphere {
  id: WeatherPresetId;
  nameVi: string;
  skyTopHex: string;
  skyHorizonHex: string;
  fogHex: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  exposure: number;
  ambientTempC: number;
  floodlightsOn: boolean;
  defaultWetness: number;
}

export const WEATHER_ATMOSPHERES: Record<WeatherPresetId, WeatherAtmosphere> = {
  SUNNY: {
    id: 'SUNNY',
    nameVi: 'Nắng Đẹp',
    skyTopHex: '#1f5fb8',
    skyHorizonHex: '#9ac6ec',
    fogHex: '#9ac6ec',
    fogDensity: 0.0011,
    sunColor: '#fff4df',
    sunIntensity: 2.35,
    sunPosition: [180, 260, 140],
    hemiSkyColor: '#98caff',
    hemiGroundColor: '#3a4236',
    hemiIntensity: 0.95,
    exposure: 1.08,
    ambientTempC: 29,
    floodlightsOn: false,
    defaultWetness: 0,
  },
  SUNSET: {
    id: 'SUNSET',
    nameVi: 'Hoàng Hôn',
    skyTopHex: '#1e2752',
    skyHorizonHex: '#e67c4a',
    fogHex: '#c67352',
    fogDensity: 0.00145,
    sunColor: '#ff9f58',
    sunIntensity: 2.1,
    sunPosition: [-220, 75, -160],
    hemiSkyColor: '#f5a97c',
    hemiGroundColor: '#2c2536',
    hemiIntensity: 0.8,
    exposure: 1.04,
    ambientTempC: 23,
    floodlightsOn: true,
    defaultWetness: 0,
  },
  NIGHT: {
    id: 'NIGHT',
    nameVi: 'Đêm Đèn Pha',
    skyTopHex: '#040712',
    skyHorizonHex: '#131d36',
    fogHex: '#0c1324',
    fogDensity: 0.0018,
    sunColor: '#b7d4ff',
    sunIntensity: 0.95,
    sunPosition: [90, 210, 60],
    hemiSkyColor: '#3a558c',
    hemiGroundColor: '#121622',
    hemiIntensity: 0.72,
    exposure: 1.18,
    ambientTempC: 25,
    floodlightsOn: true,
    defaultWetness: 0,
  },
  STORM: {
    id: 'STORM',
    nameVi: 'Mưa Bão',
    skyTopHex: '#1b222c',
    skyHorizonHex: '#4f5d6b',
    fogHex: '#4b5866',
    fogDensity: 0.0024,
    sunColor: '#cbd5e1',
    sunIntensity: 1.15,
    sunPosition: [100, 190, 90],
    hemiSkyColor: '#7b8c9e',
    hemiGroundColor: '#1f252c',
    hemiIntensity: 0.85,
    exposure: 1.0,
    ambientTempC: 16,
    floodlightsOn: true,
    defaultWetness: 0.88,
  },
};
