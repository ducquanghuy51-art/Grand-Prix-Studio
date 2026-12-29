import React, { useState } from 'react';
import {
  CloudRain,
  Flag,
  Flame,
  Moon,
  Palette,
  Play,
  Sliders,
  Sun,
  Sunrise,
  Timer,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  CIRCUIT_BLUEPRINTS,
  CIRCUIT_ORDER,
  CircuitId,
  RACE_SCENARIOS,
  RaceScenario,
  WeatherPresetId,
} from '../core/circuitBlueprints';
import { GameFormat, SessionStage, formatLapTime } from '../core/raceDirector';
import { TIRE_COMPOUNDS, TireCompound } from '../core/tireAndThermal';
import { SessionLaunchConfig } from '../engine/raceEngine';
import { PersistedProfile } from '../engine/storage';
import { PWAInstallButton } from './PWAInstallButton';

interface PaddockMenuProps {
  profile: PersistedProfile;
  selectedCircuit: CircuitId;
  selectedWeather: WeatherPresetId;
  onPreviewTrack: (circuitId: CircuitId, weather: WeatherPresetId) => void;
  onStart: (cfg: SessionLaunchConfig) => void;
  onOpenStudio: (tab: 'LIVERY' | 'SETUP' | 'ASSISTS') => void;
}

const FORMAT_TABS: { id: GameFormat; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'GRAND_PRIX', label: 'Grand Prix', icon: Flag },
  { id: 'SPRINT', label: 'Sprint', icon: Zap },
  { id: 'CHAMPIONSHIP', label: 'Mùa Giải', icon: Trophy },
  { id: 'TIME_TRIAL', label: 'Time Trial', icon: Timer },
  { id: 'SCENARIO', label: 'Thử Thách', icon: Flame },
];

const WEATHER_BTNS: { id: WeatherPresetId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'SUNNY', label: 'Nắng', icon: Sun },
  { id: 'SUNSET', label: 'Hoàng hôn', icon: Sunrise },
  { id: 'NIGHT', label: 'Đêm', icon: Moon },
  { id: 'STORM', label: 'Mưa bão', icon: CloudRain },
];

export const PaddockMenu: React.FC<PaddockMenuProps> = ({
  profile,
  selectedCircuit,
  selectedWeather,
  onPreviewTrack,
  onStart,
  onOpenStudio,
}) => {
  const [format, setFormat] = useState<GameFormat>('GRAND_PRIX');
  const [gpStage, setGpStage] = useState<SessionStage>('FEATURE_RACE');
  const [sprintStage, setSprintStage] = useState<SessionStage>('SPRINT_RACE');
  const [startingTire, setStartingTire] = useState<TireCompound>('SOFT');
  const [selectedScenario, setSelectedScenario] = useState<RaceScenario>(RACE_SCENARIOS[0]);

  const currentCircuit =
    format === 'CHAMPIONSHIP'
      ? CIRCUIT_ORDER[profile.championship.seasonRoundIndex % CIRCUIT_ORDER.length]
      : format === 'SCENARIO'
        ? selectedScenario.circuitId
        : selectedCircuit;

  const circuitInfo = CIRCUIT_BLUEPRINTS[currentCircuit];

  const handleLaunch = () => {
    if (format === 'SCENARIO') {
      onStart({
        format: 'SCENARIO',
        stage: 'SCENARIO_RACE',
        circuitId: selectedScenario.circuitId,
        weather: selectedScenario.weather,
        startingCompound: selectedScenario.startingTire,
        scenario: selectedScenario,
      });
      return;
    }

    if (format === 'TIME_TRIAL') {
      onStart({
        format: 'TIME_TRIAL',
        stage: 'TIME_TRIAL',
        circuitId: selectedCircuit,
        weather: selectedWeather,
        startingCompound: selectedWeather === 'STORM' ? 'WET' : 'SOFT',
      });
      return;
    }

    if (format === 'CHAMPIONSHIP') {
      onStart({
        format: 'CHAMPIONSHIP',
        stage: 'FEATURE_RACE',
        circuitId: currentCircuit,
        weather: circuitInfo.defaultWeather,
        startingCompound: circuitInfo.defaultWeather === 'STORM' ? 'WET' : startingTire,
      });
      return;
    }

    if (format === 'SPRINT') {
      onStart({
        format: 'SPRINT',
        stage: sprintStage,
        circuitId: selectedCircuit,
        weather: selectedWeather,
        startingCompound: selectedWeather === 'STORM' ? 'WET' : startingTire,
      });
      return;
    }

    onStart({
      format: 'GRAND_PRIX',
      stage: gpStage,
      circuitId: selectedCircuit,
      weather: selectedWeather,
      startingCompound: selectedWeather === 'STORM' ? 'WET' : startingTire,
    });
  };

  return (
    <div className="gp-menu pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-4 sm:p-7 safe-area-hud">
      {/* Subtle Left-Side Scrim to keep typography razor sharp while leaving 3D F1 car clear on the right */}
      <div
        className="pointer-events-none fixed inset-y-0 left-0 w-full md:w-[540px] -z-10"
        style={{
          background:
            'linear-gradient(90deg, rgba(9,11,16,0.92) 0%, rgba(9,11,16,0.78) 68%, rgba(9,11,16,0) 100%)',
        }}
      />

      {/* Top Row: Bespoke SVG Motorsport Title Lockup + Quick Studio / PWA Actions */}
      <div className="flex items-start justify-between gap-4">
        <div className="pointer-events-auto">
          <svg
            viewBox="0 0 432 66"
            className="h-11 sm:h-14 w-auto"
            role="img"
            aria-label="APEX GRAND PRIX 3D"
          >
            <path d="M4 54 L26 10 L54 10 L42 32 L28 32 L18 54 Z" fill="#e10600" />
            <path d="M38 54 L60 10 L76 10 L54 54 Z" fill="#f4f4f5" />
            <text
              x="86"
              y="34"
              fill="#ffffff"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="28"
              letterSpacing="1.5"
            >
              APEX GRAND PRIX 3D
            </text>
            <text
              x="88"
              y="53"
              fill="#a1a1aa"
              fontFamily="Plus Jakarta Sans, sans-serif"
              fontWeight="600"
              fontSize="11.5"
              letterSpacing="2.4"
            >
              FORMULA 1 CHAMPIONSHIP STUDIO
            </text>
          </svg>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {!document.documentElement.classList.contains('native') && <PWAInstallButton />}
          <button
            type="button"
            onClick={() => onOpenStudio('LIVERY')}
            className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0d1017]/90 px-3 py-2 text-xs font-semibold text-zinc-100 hover:border-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Palette className="h-3.5 w-3.5 text-red-500" />
            Sơn Xe HSL
          </button>
          <button
            type="button"
            onClick={() => onOpenStudio('SETUP')}
            className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0d1017]/90 px-3 py-2 text-xs font-semibold text-zinc-100 hover:border-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sliders className="h-3.5 w-3.5 text-zinc-300" />
            Setup & Hỗ Trợ
          </button>
        </div>
      </div>

      {/* Main Left Paddock Configuration Panel (keeps right 60% clear for Live 3D F1 Car Showcase) */}
      <div className="pointer-events-auto my-auto w-full max-w-[460px] max-h-[72dvh] overflow-y-auto f1-scroll pr-1 space-y-4">
        {/* 5 FIA Formats Segmented Tabs */}
        <div className="grid grid-cols-5 gap-1 rounded-lg border border-white/12 bg-[#0d1017]/90 p-1">
          {FORMAT_TABS.map((item) => {
            const Icon = item.icon;
            const active = format === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setFormat(item.id);
                  if (item.id === 'SCENARIO') {
                    onPreviewTrack(selectedScenario.circuitId, selectedScenario.weather);
                  } else if (item.id === 'CHAMPIONSHIP') {
                    const nextC = CIRCUIT_ORDER[profile.championship.seasonRoundIndex % 5];
                    onPreviewTrack(nextC, CIRCUIT_BLUEPRINTS[nextC].defaultWeather);
                  }
                }}
                className={`flex flex-col items-center justify-center gap-1 rounded-md py-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-red-600 text-white'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Sub-stage selector for Grand Prix or Sprint */}
        {format === 'GRAND_PRIX' && (
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'PRACTICE', label: 'Practice (FP)' },
                { id: 'Q1', label: 'Quali Q1-Q3' },
                { id: 'FEATURE_RACE', label: 'Đua Chính' },
              ] as { id: SessionStage; label: string }[]
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setGpStage(st.id)}
                className={`flex-1 rounded-md border py-2 text-xs font-semibold cursor-pointer ${
                  gpStage === st.id
                    ? 'border-red-500 bg-red-600/20 text-white'
                    : 'border-white/12 bg-[#0d1017]/85 text-zinc-400 hover:text-white'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        )}

        {format === 'SPRINT' && (
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'SPRINT_SHOOTOUT', label: 'Sprint Shootout' },
                { id: 'SPRINT_RACE', label: 'Sprint Race' },
              ] as { id: SessionStage; label: string }[]
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setSprintStage(st.id)}
                className={`flex-1 rounded-md border py-2 text-xs font-semibold cursor-pointer ${
                  sprintStage === st.id
                    ? 'border-red-500 bg-red-600/20 text-white'
                    : 'border-white/12 bg-[#0d1017]/85 text-zinc-400 hover:text-white'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        )}

        {/* Format-Specific Content: Circuits OR Scenarios OR Championship Season */}
        {format === 'SCENARIO' ? (
          <div className="space-y-2">
            {RACE_SCENARIOS.map((sc) => {
              const active = selectedScenario.id === sc.id;
              const done = profile.completedScenarios.includes(sc.id);
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setSelectedScenario(sc);
                    onPreviewTrack(sc.circuitId, sc.weather);
                  }}
                  className={`w-full rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-red-500 bg-[#171219]/92'
                      : 'border-white/10 bg-[#0d1017]/84 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-white">{sc.title}</span>
                    <span className="text-[11px] font-semibold text-zinc-400">
                      {done ? 'Đã vượt qua · ' : ''}
                      {sc.difficultyLabel}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400 leading-relaxed">{sc.description}</p>
                </button>
              );
            })}
          </div>
        ) : format === 'CHAMPIONSHIP' ? (
          <div className="rounded-lg border border-white/12 bg-[#0d1017]/90 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-display text-sm font-bold text-white">
                Chặng {(profile.championship.seasonRoundIndex % 5) + 1} / 5 · {circuitInfo.name}
              </span>
              <span className="font-telemetry text-xs font-bold text-red-400">
                {profile.championship.driverPoints.player ?? 0} PTS
              </span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Mùa giải Vô Địch 5 chặng tính điểm chuẩn FIA (25-18-15-12-10-8-6-4-2-1 + 1 điểm Fastest Lap Top 10). Tiến trình lưu tự động.
            </p>
            <div className="flex items-center justify-between text-xs text-zinc-300 border-t border-white/10 pt-2.5">
              <span>{circuitInfo.country} · {circuitInfo.lengthLabel}</span>
              <span>{circuitInfo.lapsRace} vòng đua chính</span>
            </div>
          </div>
        ) : (
          <>
            {/* 5 Legendary Circuits */}
            <div className="grid grid-cols-1 gap-1.5">
              {CIRCUIT_ORDER.map((cid) => {
                const bp = CIRCUIT_BLUEPRINTS[cid];
                const active = selectedCircuit === cid;
                const best = profile.trackRecords[cid];
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => onPreviewTrack(cid, bp.defaultWeather)}
                    className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-red-500 bg-[#181217]/92'
                        : 'border-white/10 bg-[#0d1017]/82 hover:border-white/25'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold text-white whitespace-nowrap">
                        {bp.name}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {bp.country} · {bp.lengthLabel} · {bp.cornersCount} cua
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-2 max-w-[148px]">
                      <div className="font-telemetry text-[11px] font-bold text-zinc-200 truncate">
                        {best ? formatLapTime(best) : bp.subtitle.split('&')[0].trim()}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Weather & Starting Tire Compound Row */}
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-7 flex items-center gap-1 rounded-lg border border-white/10 bg-[#0d1017]/86 p-1">
                {WEATHER_BTNS.map((w) => {
                  const Icon = w.icon;
                  const active = selectedWeather === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onPreviewTrack(selectedCircuit, w.id)}
                      className={`flex flex-1 flex-col items-center rounded py-1.5 text-[10px] font-semibold cursor-pointer ${
                        active ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 mb-0.5" />
                      {w.label}
                    </button>
                  );
                })}
              </div>

              <div className="col-span-5 flex items-center justify-around rounded-lg border border-white/10 bg-[#0d1017]/86 p-1">
                {(['SOFT', 'MEDIUM', 'HARD'] as TireCompound[]).map((c) => {
                  const spec = TIRE_COMPOUNDS[c];
                  const active = startingTire === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setStartingTire(c)}
                      title={spec.nameVi}
                      className={`flex h-9 w-9 items-center justify-center rounded-full border-2 font-display text-xs font-bold cursor-pointer ${
                        active ? 'bg-white/15 scale-105' : 'opacity-65 hover:opacity-100'
                      }`}
                      style={{ borderColor: spec.colorHex, color: spec.colorHex }}
                    >
                      {spec.shortCode}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {profile.results?.[circuitInfo.id] && <p className="text-xs text-zinc-300">
          Gần nhất · P{profile.results[circuitInfo.id]?.position} · {profile.results[circuitInfo.id]?.stage.replaceAll('_',' ')}
        </p>}
      </div>
      <div className="gp-launch pointer-events-auto w-full max-w-[460px] pt-2">
        {/* Primary Launch CTA */}
        <button
          type="button"
          data-start="true"
          onClick={handleLaunch}
          className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-red-600 py-3.5 font-display text-base font-bold tracking-wider text-white shadow-xl hover:bg-red-500 active:scale-[0.99] transition-all cursor-pointer"
        >
          <Play className="h-5 w-5 fill-current" />
          BẮT ĐẦU ĐUA · {circuitInfo.name.toUpperCase()}
        </button>
      </div>

      {/* Bottom Safe-Margin Single Flat Control Hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span>
          WASD / Mũi tên Lái · Space DRS · Shift ERS Overtake · B Pit Stop · C Đổi Camera · R Flashback · P Tạm dừng
        </span>
        <span className="font-telemetry text-zinc-500">
          #{profile.livery.driverNumber} {profile.livery.driverCode} · {profile.livery.teamName}
        </span>
      </div>
    </div>
  );
};
