import React, { useState } from 'react';
import { Activity, Award, Film, Play, RotateCcw, Trophy } from 'lucide-react';
import { CIRCUIT_BLUEPRINTS } from '../core/circuitBlueprints';
import { ChampionshipState, formatLapTime } from '../core/raceDirector';
import { RecordedLap } from '../core/telemetryRecorder';
import { TIRE_COMPOUNDS } from '../core/tireAndThermal';
import { HudSnapshot } from '../engine/raceEngine';

interface TelemetryLabModalProps {
  hud: HudSnapshot;
  championship: ChampionshipState;
  onNextStage: () => void;
  onRestart: () => void;
  onToggleReplay: () => void;
  onReturnTitle: () => void;
}

function buildSvgPolyline(
  lap: RecordedLap | null,
  maxS: number,
  getY: (pt: RecordedLap['points'][number]) => number,
  width: number,
  height: number
): string {
  if (!lap || lap.points.length < 2) return '';
  return lap.points
    .map((pt) => {
      const x = (pt.s / Math.max(1, maxS)) * width;
      const y = height - getY(pt) * height;
      return `${x.toFixed(1)},${Math.max(2, Math.min(height - 2, y)).toFixed(1)}`;
    })
    .join(' ');
}

export const TelemetryLabModal: React.FC<TelemetryLabModalProps> = ({
  hud,
  championship,
  onNextStage,
  onRestart,
  onToggleReplay,
  onReturnTitle,
}) => {
  const [tab, setTab] = useState<'RESULTS' | 'TELEMETRY' | 'STANDINGS'>(
    hud.stage === 'TIME_TRIAL' ? 'TELEMETRY' : 'RESULTS'
  );

  if (hud.replayMode) {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
        <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-white/20 bg-[#0b0d12]/92 px-5 py-3 shadow-2xl">
          <span className="font-display text-xs font-bold tracking-widest text-red-500">
            TV BROADCAST REPLAY
          </span>
          <button
            type="button"
            onClick={onToggleReplay}
            className="rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
          >
            Quay lại Bảng Kết Quả
          </button>
        </div>
      </div>
    );
  }

  const circuit = CIRCUIT_BLUEPRINTS[hud.circuitId];
  const hasNextWeekendStage =
    (hud.format === 'GRAND_PRIX' && hud.stage !== 'FEATURE_RACE') ||
    (hud.format === 'SPRINT' && hud.stage === 'SPRINT_SHOOTOUT') ||
    hud.format === 'CHAMPIONSHIP';

  const nextStageLabel =
    hud.stage === 'PRACTICE'
      ? 'Tiếp tục Vòng Phân Hạng Q1'
      : hud.stage === 'Q1'
        ? 'Tiếp tục Vòng Phân Hạng Q2'
        : hud.stage === 'Q2'
          ? 'Tiếp tục Tranh Pole Q3'
          : hud.stage === 'Q3'
            ? 'Vào Chặng Đua Chính (Feature Race)'
            : hud.stage === 'SPRINT_SHOOTOUT'
              ? 'Vào Chặng Đua Nước Rút (Sprint)'
              : 'Chặng Tiếp Theo Mùa Giải';

  const maxS = Math.max(
    1,
    hud.telemetryBestLap?.points.reduce((m, p) => Math.max(m, p.s), 0) ?? 1000,
    hud.telemetryLastLap?.points.reduce((m, p) => Math.max(m, p.s), 0) ?? 1000
  );

  const driverRanking = Object.entries(championship.driverPoints).sort((a, b) => b[1] - a[1]);
  const teamRanking = Object.entries(championship.constructorPoints).sort((a, b) => b[1] - a[1]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/78 p-3 sm:p-6 pointer-events-auto">
      <div className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0d1017] shadow-2xl">
        {/* Header Summary */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-red-500">
              <span>{hud.stage.replace('_', ' ')}</span>
              <span aria-hidden="true">·</span>
              <span className="text-zinc-400">{circuit.name}</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-white mt-0.5">
              {hud.position === 1
                ? 'CHIẾN THẮNG P1 — CHỨC VÔ ĐỊCH CHẶNG!'
                : hud.position <= 3
                  ? `PODIUM P${hud.position} XUẤT SẮC`
                  : `HOÀN THÀNH CHẶNG — HẠNG P${hud.position}`}
            </h2>
            {hud.scenarioOutcome && (
              <p
                className={`mt-1 text-xs font-semibold ${
                  hud.scenarioOutcome.passed ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {hud.scenarioOutcome.summary}
              </p>
            )}
          </div>

          <div className="flex items-center gap-4 text-right">
            <div>
              <div className="text-[10px] text-zinc-400">VÒNG NHANH NHẤT</div>
              <div className="font-telemetry text-base font-bold text-purple-400">
                {formatLapTime(hud.bestLapTimeSec)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-400">PHẠT FIA</div>
              <div className="font-telemetry text-base font-bold text-zinc-100">
                +{hud.penaltySeconds}s
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 border-b border-white/10 bg-zinc-950/60 px-4 py-2">
          {[
            { id: 'RESULTS' as const, label: 'Bảng Xếp Hạng FIA', icon: Trophy },
            { id: 'TELEMETRY' as const, label: 'Biểu Đồ Telemetry Lab', icon: Activity },
            { id: 'STANDINGS' as const, label: 'Mùa Giải Championship', icon: Award },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  tab === t.id
                    ? 'bg-red-600 text-white'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 f1-scroll">
          {tab === 'RESULTS' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-[11px] text-zinc-400">
                  <tr>
                    <th className="py-2 pr-2">POS</th>
                    <th className="py-2 pr-2">TAY ĐUA</th>
                    <th className="py-2 pr-2 hidden sm:table-cell">ĐỘI ĐUA</th>
                    <th className="py-2 pr-2 text-center">LỐP</th>
                    <th className="py-2 pr-2 text-right">BEST LAP</th>
                    <th className="py-2 text-right">KHOẢNG CÁCH</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-telemetry">
                  {hud.standings.map((row) => {
                    const spec = TIRE_COMPOUNDS[row.compound];
                    return (
                      <tr
                        key={row.driverId}
                        className={row.isPlayer ? 'bg-red-600/20 text-white font-bold' : 'text-zinc-200'}
                      >
                        <td className="py-2 pr-2">{row.position}</td>
                        <td className="py-2 pr-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-3 w-1 rounded-xs"
                              style={{ backgroundColor: row.teamColor }}
                            />
                            <span className="font-display font-bold">{row.code}</span>
                            <span className="font-sans text-zinc-400">{row.name}</span>
                            {row.hasFastestLap && (
                              <span className="text-[10px] font-bold text-purple-400">FL</span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 pr-2 hidden sm:table-cell font-sans text-zinc-400">
                          {row.team}
                        </td>
                        <td className="py-2 pr-2 text-center">
                          <span
                            className="inline-flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold"
                            style={{ borderColor: spec.colorHex, color: spec.colorHex }}
                          >
                            {spec.shortCode}
                          </span>
                        </td>
                        <td className="py-2 pr-2 text-right">{formatLapTime(row.bestLapTime)}</td>
                        <td className="py-2 text-right">
                          {row.position === 1 ? 'WINNER' : `+${row.gapToLeaderSec.toFixed(2)}s`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'TELEMETRY' && (
            <div className="space-y-4">
              {!hud.telemetryBestLap ? (
                <div className="rounded-lg border border-white/10 bg-zinc-950/60 p-8 text-center text-sm text-zinc-400">
                  Hoàn thành ít nhất 1 vòng đua trọn vẹn để xem biểu đồ phân tích Vận tốc / Chân Ga / Phanh theo từng mét đường đua.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-4">
                      <span className="flex items-center gap-1.5 text-cyan-400 font-semibold">
                        <span className="h-2 w-4 rounded-xs bg-cyan-400" />
                        Vòng Nhanh Nhất ({formatLapTime(hud.telemetryBestLap.lapTime)})
                      </span>
                      {hud.telemetryLastLap && (
                        <span className="flex items-center gap-1.5 text-amber-400 font-semibold">
                          <span className="h-2 w-4 rounded-xs bg-amber-400" />
                          Vòng Gần Nhất ({formatLapTime(hud.telemetryLastLap.lapTime)})
                        </span>
                      )}
                    </div>
                    <span className="font-telemetry text-zinc-400">
                      Trục ngang: 0m → {Math.round(maxS)}m
                    </span>
                  </div>

                  {/* Speed Trace Chart */}
                  <div className="rounded-lg border border-white/10 bg-zinc-950/80 p-3">
                    <div className="text-[11px] font-semibold text-zinc-300 mb-1.5">
                      Vận Tốc (0 – 360 km/h)
                    </div>
                    <svg viewBox="0 0 640 130" className="w-full h-32">
                      {[0.25, 0.5, 0.75].map((g) => (
                        <line
                          key={g}
                          x1={0}
                          x2={640}
                          y1={130 * g}
                          y2={130 * g}
                          stroke="rgba(255,255,255,0.08)"
                        />
                      ))}
                      {hud.telemetryLastLap && (
                        <polyline
                          fill="none"
                          stroke="#fbbf24"
                          strokeWidth="1.8"
                          strokeOpacity="0.8"
                          points={buildSvgPolyline(
                            hud.telemetryLastLap,
                            maxS,
                            (p) => p.speedKmh / 360,
                            640,
                            130
                          )}
                        />
                      )}
                      <polyline
                        fill="none"
                        stroke="#22d3ee"
                        strokeWidth="2.2"
                        points={buildSvgPolyline(
                          hud.telemetryBestLap,
                          maxS,
                          (p) => p.speedKmh / 360,
                          640,
                          130
                        )}
                      />
                    </svg>
                  </div>

                  {/* Throttle & Brake Trace */}
                  <div className="rounded-lg border border-white/10 bg-zinc-950/80 p-3">
                    <div className="text-[11px] font-semibold text-zinc-300 mb-1.5">
                      Chân Ga (Xanh lá) & Phanh (Đỏ) — 0% đến 100%
                    </div>
                    <svg viewBox="0 0 640 100" className="w-full h-24">
                      <line x1={0} x2={640} y1={50} y2={50} stroke="rgba(255,255,255,0.08)" />
                      <polyline
                        fill="none"
                        stroke="#22c55e"
                        strokeWidth="2"
                        points={buildSvgPolyline(
                          hud.telemetryBestLap,
                          maxS,
                          (p) => p.throttle,
                          640,
                          100
                        )}
                      />
                      <polyline
                        fill="none"
                        stroke="#ef4444"
                        strokeWidth="2"
                        points={buildSvgPolyline(
                          hud.telemetryBestLap,
                          maxS,
                          (p) => p.brake,
                          640,
                          100
                        )}
                      />
                    </svg>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'STANDINGS' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-lg border border-white/10 bg-zinc-950/70 p-3.5">
                <h3 className="font-display text-sm font-bold text-white mb-2">
                  Bảng Xếp Hạng Tay Đua (Drivers)
                </h3>
                {driverRanking.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    Chưa có điểm mùa giải. Hãy đua chế độ World Championship để tích điểm chuẩn FIA (25-18-15...).
                  </p>
                ) : (
                  <div className="space-y-1.5 font-telemetry text-xs">
                    {driverRanking.slice(0, 10).map(([id, pts], i) => (
                      <div key={id} className="flex justify-between border-b border-white/5 pb-1">
                        <span className={id === 'player' ? 'text-red-400 font-bold' : 'text-zinc-200'}>
                          {i + 1}. {id.toUpperCase()}
                        </span>
                        <span className="font-bold text-white">{pts} PTS</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-white/10 bg-zinc-950/70 p-3.5">
                <h3 className="font-display text-sm font-bold text-white mb-2">
                  Bảng Xếp Hạng Đội Đua (Constructors)
                </h3>
                {teamRanking.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    Điểm đội đua sẽ được tổng hợp sau mỗi chặng Championship.
                  </p>
                ) : (
                  <div className="space-y-1.5 font-telemetry text-xs">
                    {teamRanking.slice(0, 8).map(([team, pts], i) => (
                      <div key={team} className="flex justify-between border-b border-white/5 pb-1">
                        <span className="font-sans text-zinc-200">
                          {i + 1}. {team}
                        </span>
                        <span className="font-bold text-white">{pts} PTS</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-zinc-950/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReturnTitle}
              className="rounded-md border border-white/15 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
            >
              Về Paddock
            </button>
            <button
              type="button"
              onClick={onToggleReplay}
              className="flex items-center gap-1.5 rounded-md border border-white/15 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:border-sky-400 hover:text-sky-300 cursor-pointer"
            >
              <Film className="h-3.5 w-3.5" />
              TV Replay
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRestart}
              className="flex items-center gap-1.5 rounded-md border border-white/15 bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Đua Lại
            </button>
            {hasNextWeekendStage && (
              <button
                type="button"
                data-start="true"
                onClick={onNextStage}
                className="flex items-center gap-1.5 rounded-md bg-red-600 px-5 py-2 font-display text-xs font-bold tracking-wider text-white hover:bg-red-500 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                {nextStageLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
