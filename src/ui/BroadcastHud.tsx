import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { CIRCUIT_BLUEPRINTS } from '../core/circuitBlueprints';
import { formatLapTime } from '../core/raceDirector';
import { TIRE_COMPOUNDS, TireCompound } from '../core/tireAndThermal';
import { HudSnapshot, RaceEngine } from '../engine/raceEngine';
import { MobileControlSettings } from '../engine/storage';
import { MobileControls } from './MobileControls';

interface BroadcastHudProps {
  hud: HudSnapshot;
  engine: RaceEngine | null;
  mobile: MobileControlSettings;
  isTouchLayout: boolean;
}

const PIT_COMPOUNDS: TireCompound[] = ['SOFT', 'MEDIUM', 'HARD', 'INTER', 'WET'];

export const BroadcastHud: React.FC<BroadcastHudProps> = ({
  hud,
  engine,
  mobile,
  isTouchLayout,
}) => {
  const [towerCollapsed, setTowerCollapsed] = useState(isTouchLayout);
  const [showPitPicker, setShowPitPicker] = useState(false);

  useEffect(() => {
    setTowerCollapsed(isTouchLayout);
  }, [isTouchLayout]);

  const circuitName = CIRCUIT_BLUEPRINTS[hud.circuitId].name;
  const compoundSpec = TIRE_COMPOUNDS[hud.tireCompound];
  const rpmRatio = Math.max(0, Math.min(1, (hud.rpm - 4500) / 10500));
  const litLeds = Math.round(rpmRatio * 15);
  const activeRadio = hud.radioMessages[0] ?? null;

  const thermalColor =
    hud.tireThermalStatus === 'COLD'
      ? 'text-sky-400'
      : hud.tireThermalStatus === 'HOT'
        ? 'text-red-400'
        : 'text-emerald-400';

  const thermalLabel =
    hud.tireThermalStatus === 'COLD'
      ? 'LẠNH'
      : hud.tireThermalStatus === 'HOT'
        ? 'QUÁ NHIỆT'
        : 'TỐI ƯU';

  const minimapPolyline = hud.minimapPoints
    .map(([x, y]) => `${(x * 110 + 5).toFixed(1)},${(y * 110 + 5).toFixed(1)}`)
    .join(' ');

  return (
    <div className="gp-hud pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-4 safe-area-hud">
      {/* TOP BAR: Session Info & FIA Flag (Left/Center) + Utility Icon Controls (Right) */}
      <div className="flex items-start justify-between gap-2">
        {/* Left: Broadcast Timing Tower */}
        <div className="pointer-events-auto flex flex-col gap-1.5">
          <div className="flex items-center gap-2 rounded-md border border-white/15 bg-[#0b0d12]/88 px-2.5 py-1.5 shadow-lg">
            <span className="font-display text-xs font-bold tracking-wider text-red-500">
              {hud.stage.replace('_', ' ')}
            </span>
            <span className="text-zinc-600">·</span>
            <span className="font-telemetry text-xs font-bold text-white">
              {hud.totalLaps < 50 ? `LAP ${hud.lap}/${hud.totalLaps}` : `LAP ${hud.lap}`}
            </span>
            <span className="hidden sm:inline text-zinc-600">·</span>
            <span className="hidden sm:inline text-[11px] text-zinc-400 truncate max-w-[140px]">
              {circuitName}
            </span>
            <button
              type="button"
              tabIndex={-1}
              aria-label={towerCollapsed ? 'Mở bảng xếp hạng' : 'Thu gọn bảng xếp hạng'}
              onClick={(e) => {
                e.currentTarget.blur();
                setTowerCollapsed((v) => !v);
              }}
              className="ml-1 rounded p-0.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              {towerCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
            </button>
          </div>

          {!towerCollapsed && (
            <div className="w-[186px] sm:w-[214px] overflow-hidden rounded-md border border-white/12 bg-[#0b0d12]/86 shadow-xl">
              <div className="max-h-[46vh] overflow-y-auto f1-scroll divide-y divide-white/5">
                {hud.standings.slice(0, isTouchLayout ? 8 : 14).map((row) => {
                  const tire = TIRE_COMPOUNDS[row.compound];
                  return (
                    <div
                      key={row.driverId}
                      className={`flex items-center justify-between px-2 py-1 text-[11px] font-telemetry ${
                        row.isPlayer
                          ? 'bg-red-600/28 text-white font-bold'
                          : row.eliminated
                            ? 'text-zinc-500 opacity-70'
                            : 'text-zinc-200'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="w-4 text-right text-[10px] text-zinc-400">{row.position}</span>
                        <span
                          className="h-3 w-1 shrink-0 rounded-xs"
                          style={{ backgroundColor: row.teamColor }}
                        />
                        <span className="font-display font-bold tracking-wide">{row.code}</span>
                        {row.hasFastestLap && (
                          <span className="text-[9px] font-bold text-purple-400">FL</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {row.inPit ? (
                          <span className="text-[10px] font-bold text-amber-400">PIT</span>
                        ) : (
                          <span className="text-[10px] text-zinc-300">
                            {row.position === 1
                              ? 'LEAD'
                              : `+${row.intervalSec.toFixed(1)}s`}
                          </span>
                        )}
                        <span
                          className="inline-flex h-4 w-4 items-center justify-center rounded-full border text-[9px] font-bold"
                          style={{ borderColor: tire.colorHex, color: tire.colorHex }}
                        >
                          {tire.shortCode}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Center: FIA Flags & Pit Radio (5 Red Lights rendered in centered overlay below) */}
        <div className="hidden sm:flex flex-col items-center gap-2 max-w-[380px]">
          {hud.flag !== 'GREEN' && hud.startPhase === 'RACING' && (
            <div
              className={`rounded-md border px-4 py-1 font-display text-xs font-bold tracking-widest shadow-lg ${
                hud.flag === 'YELLOW' || hud.flag === 'VSC'
                  ? 'border-amber-400 bg-amber-500 text-zinc-950'
                  : hud.flag === 'BLUE'
                    ? 'border-blue-300 bg-blue-600 text-white'
                    : 'border-white bg-zinc-100 text-zinc-950'
              }`}
            >
              {hud.flag === 'VSC'
                ? 'VIRTUAL SAFETY CAR — GIỮ TỐC ĐỘ DELTA'
                : hud.flag === 'YELLOW'
                  ? 'CỜ VÀNG — GIẢM TỐC, KHÔNG VƯỢT'
                  : hud.flag === 'BLUE'
                    ? 'CỜ XANH — NHƯỜNG ĐƯỜNG XE BẮT VÒNG'
                    : 'CỜ CA-RÔ — VỀ ĐÍCH'}
            </div>
          )}

          <AnimatePresence mode="wait">
            {activeRadio && hud.startPhase !== 'COUNTDOWN' && (
              <motion.div
                key={activeRadio.id}
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className={`rounded-md border px-3 py-1.5 text-center shadow-lg ${
                  activeRadio.tone === 'PURPLE'
                    ? 'border-purple-400/70 bg-[#1a0f2e]/92 text-purple-100'
                    : activeRadio.tone === 'ALERT'
                      ? 'border-red-500/80 bg-[#2a0c0e]/92 text-red-100'
                      : activeRadio.tone === 'WARNING'
                        ? 'border-amber-400/70 bg-[#261b08]/92 text-amber-100'
                        : 'border-white/15 bg-[#0b0d12]/88 text-zinc-100'
                }`}
              >
                <div className="font-display text-[10px] font-bold tracking-widest text-zinc-400">
                  TEAM RADIO · {activeRadio.sender}
                </div>
                <div className="text-xs font-medium">{activeRadio.text}</div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Top-Right: Position / Lap Timing / Sector Blocks & Compact Icon Controls */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Đổi góc máy (${hud.cameraLabel})`}
              title={`Góc máy [C]: ${hud.cameraLabel}`}
              onClick={(e) => {
                e.currentTarget.blur();
                engine?.cycleCamera();
              }}
              className="flex h-9 items-center gap-1.5 rounded-md border border-white/15 bg-[#0b0d12]/88 px-2.5 text-xs font-semibold text-zinc-200 hover:border-red-500 hover:text-white cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5 text-red-500" />
              <span className="hidden md:inline">{hud.cameraLabel}</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Flashback tua ngược 5 giây"
              title="Flashback [R]"
              disabled={hud.flashbackSecondsAvailable < 1}
              onClick={(e) => {
                e.currentTarget.blur();
                engine?.triggerFlashback();
              }}
              className="flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-[#0b0d12]/88 text-zinc-200 hover:border-amber-400 hover:text-amber-300 disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
              title="Âm thanh [M]"
              onClick={(e) => {
                e.currentTarget.blur();
                engine?.toggleMute();
              }}
              className="flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-[#0b0d12]/88 text-zinc-200 hover:border-white/40 cursor-pointer"
            >
              {hud.muted ? <VolumeX className="h-4 w-4 text-zinc-500" /> : <Volume2 className="h-4 w-4 text-emerald-400" />}
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Tạm dừng"
              title="Tạm dừng [P / Esc]"
              onClick={(e) => {
                e.currentTarget.blur();
                engine?.pause();
              }}
              className="flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-[#0b0d12]/88 text-zinc-200 hover:border-red-500 cursor-pointer"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>

          {/* Position & Live Lap Timer + Sectors + Delta */}
          <div className="flex flex-col items-end rounded-md border border-white/12 bg-[#0b0d12]/86 px-3 py-2 text-right shadow-lg">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-xs font-bold text-zinc-400">POS</span>
              <span className="font-display text-2xl font-bold leading-none text-white tabular-nums">
                P{hud.position}
              </span>
              <span className="text-xs text-zinc-500">/{hud.totalDrivers}</span>
            </div>

            <div className="mt-1 font-telemetry text-sm font-bold text-zinc-100">
              {formatLapTime(hud.currentLapTimeSec)}
            </div>

            {hud.bestLapTimeSec !== null && (
              <div
                className={`font-telemetry text-xs font-bold ${
                  hud.liveDeltaSec <= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {hud.liveDeltaSec <= 0 ? '' : '+'}
                {hud.liveDeltaSec.toFixed(3)}s
              </div>
            )}

            {/* Sector 1-2-3 Color Bars */}
            <div className="mt-1.5 flex items-center gap-1">
              {hud.sectorStatuses.map((st, idx) => (
                <div
                  key={idx}
                  className={`h-1.5 w-7 rounded-xs ${
                    st === 'PURPLE'
                      ? 'bg-purple-500'
                      : st === 'GREEN'
                        ? 'bg-emerald-500'
                        : st === 'YELLOW'
                          ? 'bg-amber-400'
                          : 'bg-zinc-700'
                  }`}
                  title={`Sector ${idx + 1}: ${st}`}
                />
              ))}
            </div>

            {hud.penaltySeconds > 0 && (
              <div className="mt-1 text-[10px] font-bold text-red-400">
                PHẠT +{hud.penaltySeconds}s
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Centered 5 Red Lights Start Gantry Overlay (zero edge clipping on 390px mobile or 1440px desktop) */}
      {hud.startPhase === 'COUNTDOWN' && (
        <div className="gp-lights pointer-events-none fixed inset-x-0 top-24 sm:top-5 z-25 flex justify-center px-3">
          <div className="flex flex-col items-center rounded-lg border border-white/20 bg-[#090b10]/94 px-3.5 sm:px-5 py-2.5 sm:py-3 shadow-2xl max-w-full">
            <div className="flex items-center gap-2 sm:gap-3">
              {[0, 1, 2, 3, 4].map((idx) => {
                const lit = idx < hud.redLightsCount;
                return (
                  <div
                    key={idx}
                    className="flex flex-col gap-1 sm:gap-1.5 rounded bg-zinc-900 p-1 sm:p-1.5 border border-zinc-700"
                  >
                    <div
                      className={`h-4 w-4 sm:h-6 sm:w-6 rounded-full border ${
                        lit
                          ? 'border-red-300 bg-red-600 shadow-[0_0_16px_#ef4444]'
                          : 'border-zinc-700 bg-zinc-800'
                      }`}
                    />
                    <div
                      className={`h-4 w-4 sm:h-6 sm:w-6 rounded-full border ${
                        lit
                          ? 'border-red-300 bg-red-600 shadow-[0_0_16px_#ef4444]'
                          : 'border-zinc-700 bg-zinc-800'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 sm:mt-2 font-display text-[10px] sm:text-xs font-bold tracking-wider text-zinc-300 text-center">
              NHẤP GA GIỮ RPM — CHỜ 5 ĐÈN ĐỎ TẮT
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM ROW: Minimap (Bottom-Left) + Carbon Halo Telemetry Cluster (Bottom-Center) + Pit Strategy (Bottom-Right) */}
      <div
        className={`gp-cluster flex items-end justify-between gap-3 ${
          isTouchLayout && mobile.showTouchControls !== 'OFF' ? 'mb-36 sm:mb-24' : ''
        }`}
      >
        {/* Bottom-Left: 2D Circuit Minimap */}
        <div className="hidden sm:flex flex-col items-center rounded-md border border-white/12 bg-[#0b0d12]/84 p-2 shadow-lg">
          <svg viewBox="0 0 120 120" className="h-24 w-24">
            <polyline
              points={minimapPolyline}
              fill="none"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="4.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {hud.minimapCars.map((dot) => (
              <circle
                key={dot.id}
                cx={dot.nx * 110 + 5}
                cy={dot.ny * 110 + 5}
                r={dot.isPlayer ? 4.2 : 2.3}
                fill={dot.isPlayer ? '#ef4444' : dot.color}
                stroke={dot.isPlayer ? '#ffffff' : 'none'}
                strokeWidth={dot.isPlayer ? 1.2 : 0}
              />
            ))}
          </svg>
        </div>

        {/* Bottom-Center: Broadcast Halo Speed / Gear / RPM / ERS / DRS Gauge */}
        <div className="mx-auto flex flex-col items-center rounded-xl border border-white/15 bg-[#0b0d12]/90 px-4 py-2.5 shadow-2xl min-w-[270px] sm:min-w-[340px]">
          {/* 15 Shift LEDs Strip */}
          <div className="mb-2 flex items-center gap-1">
            {Array.from({ length: 15 }, (_, i) => {
              const isLit = i < litLeds;
              const bg = !isLit
                ? 'bg-zinc-800'
                : i < 5
                  ? 'bg-emerald-500'
                  : i < 10
                    ? 'bg-red-500'
                    : 'bg-sky-400';
              return <span key={i} className={`h-1.5 w-3 sm:w-4 rounded-xs ${bg}`} />;
            })}
          </div>

          <div className="flex w-full items-center justify-between gap-4">
            {/* Left: Throttle / Brake Vertical Micro-Bars + Tire Info */}
            <div className="flex items-center gap-2.5">
              <div className="flex h-12 items-end gap-1">
                <div className="flex h-full w-2 flex-col justify-end overflow-hidden rounded-xs bg-zinc-800">
                  <div
                    className="w-full bg-red-500"
                    style={{ height: `${Math.round(hud.brake * 100)}%` }}
                  />
                </div>
                <div className="flex h-full w-2 flex-col justify-end overflow-hidden rounded-xs bg-zinc-800">
                  <div
                    className="w-full bg-emerald-500"
                    style={{ height: `${Math.round(hud.throttle * 100)}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-col text-left">
                <div className="flex items-center gap-1.5">
                  <span
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2 font-display text-[10px] font-bold"
                    style={{ borderColor: compoundSpec.colorHex, color: compoundSpec.colorHex }}
                  >
                    {compoundSpec.shortCode}
                  </span>
                  <span className="font-telemetry text-xs font-bold text-zinc-200">
                    {100 - hud.tireWear}%
                  </span>
                </div>
                <div className={`font-telemetry text-[10px] font-bold ${thermalColor}`}>
                  {hud.tireTempC}°C · {thermalLabel}
                </div>
                <div className="font-telemetry text-[10px] text-zinc-400">
                  XĂNG {hud.fuelKg}kg
                </div>
              </div>
            </div>

            {/* Center: Speed km/h & Big Gear Digit */}
            <div className="flex items-center gap-3">
              <div className="text-right">
                <div className="font-telemetry text-3xl sm:text-4xl font-bold leading-none text-white">
                  {hud.speedKmh}
                </div>
                <div className="font-display text-[10px] font-semibold tracking-widest text-zinc-400">
                  KM/H
                </div>
              </div>
              <div className="flex h-12 w-11 items-center justify-center rounded-md border border-white/20 bg-zinc-900 font-display text-3xl font-bold text-red-500">
                {hud.gear}
              </div>
            </div>

            {/* Right: DRS Status & ERS Battery */}
            <div className="flex flex-col items-end gap-1.5 min-w-[78px]">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  engine?.toggleDrs();
                }}
                className={`pointer-events-auto w-full rounded px-2 py-0.5 text-center font-display text-[11px] font-bold tracking-wider border cursor-pointer ${
                  hud.drsActive
                    ? 'border-emerald-400 bg-emerald-500 text-zinc-950'
                    : hud.drsAvailable
                      ? 'border-emerald-500 bg-emerald-950/80 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-500'
                }`}
              >
                {hud.drsActive ? 'DRS OPEN' : hud.drsAvailable ? 'DRS READY' : 'DRS'}
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  engine?.cycleErsMode();
                }}
                className="pointer-events-auto w-full text-right cursor-pointer"
              >
                <div className="flex items-center justify-between text-[10px] font-telemetry">
                  <span
                    className={
                      hud.ersMode === 'OVERTAKE'
                        ? 'text-amber-400 font-bold'
                        : hud.ersMode === 'HARVEST'
                          ? 'text-sky-400 font-bold'
                          : 'text-zinc-300'
                    }
                  >
                    {hud.ersMode === 'OVERTAKE' ? 'OVT' : hud.ersMode === 'HARVEST' ? 'CHG' : 'ERS'}
                  </span>
                  <span className="text-zinc-200 font-bold">{hud.ersEnergy}%</span>
                </div>
                <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full ${
                      hud.ersMode === 'OVERTAKE'
                        ? 'bg-amber-400'
                        : hud.ersMode === 'HARVEST'
                          ? 'bg-sky-400'
                          : 'bg-yellow-400'
                    }`}
                    style={{ width: `${hud.ersEnergy}%` }}
                  />
                </div>
              </button>
            </div>
          </div>

          {hud.pitStopTimer > 0 && (
            <div className="mt-2 w-full rounded bg-red-600/90 py-1 text-center font-display text-xs font-bold tracking-wider text-white">
              PIT STOP ĐANG THAY 4 BÁNH — {hud.pitStopTimer.toFixed(1)}s
            </div>
          )}
        </div>

        {/* Bottom-Right: Pit Wall Box Strategy Button & Compound Selector */}
        <div className="gp-pit pointer-events-auto hidden sm:flex flex-col items-end gap-1.5">
          {showPitPicker && (
            <div className="flex items-center gap-1 rounded-md border border-white/15 bg-[#0b0d12]/94 p-1.5 shadow-xl">
              {PIT_COMPOUNDS.map((comp) => {
                const spec = TIRE_COMPOUNDS[comp];
                const selected = hud.nextPitCompound === comp;
                return (
                  <button
                    key={comp}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      engine?.requestPitStop(comp);
                      setShowPitPicker(false);
                    }}
                    className={`flex h-8 w-8 items-center justify-center rounded-full border-2 font-display text-xs font-bold cursor-pointer ${
                      selected ? 'bg-white/15 scale-105' : 'bg-zinc-900 hover:bg-zinc-800'
                    }`}
                    style={{ borderColor: spec.colorHex, color: spec.colorHex }}
                    title={spec.nameVi}
                  >
                    {spec.shortCode}
                  </button>
                );
              })}
            </div>
          )}

          <div className="gp-strategy flex items-center gap-1.5">
            {hud.mandatoryTwoDry && (
              <div className="rounded-md border border-white/10 bg-[#0b0d12]/84 px-2 py-1.5 text-[10px] text-zinc-300">
                Luật FIA: {hud.usedDryCompounds.length}/2 lốp khô
              </div>
            )}
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                setShowPitPicker((v) => !v);
              }}
              className={`flex items-center gap-1.5 rounded-md border px-3 py-2 font-display text-xs font-bold tracking-wider cursor-pointer ${
                hud.pitRequested
                  ? 'border-red-400 bg-red-600 text-white'
                  : 'border-white/15 bg-[#0b0d12]/88 text-zinc-200 hover:border-red-500'
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              {hud.pitRequested ? `BOX (${TIRE_COMPOUNDS[hud.nextPitCompound].shortCode})` : 'BOX THIS LAP [B]'}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Touch Steering & Pedals */}
      {isTouchLayout && (
        <MobileControls onPit={()=>setShowPitPicker(v=>!v)} engine={engine} hud={hud} mobile={mobile} />
      )}
    </div>
  );
};
