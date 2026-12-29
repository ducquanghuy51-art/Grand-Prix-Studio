import React, { useState } from 'react';
import { Palette, Sliders, Smartphone, X } from 'lucide-react';
import { CarSetup, DrivingAssists, TcsLevel } from '../core/vehiclePhysics';
import { MobileControlSettings, MobileSteerMode } from '../engine/storage';
import {
  HslColor,
  LIVERY_PRESETS,
  PaintFinish,
  PlayerLivery,
  hslToHex,
} from '../themes/liveryAndWeather';

interface LiveryAndSetupModalProps {
  open: boolean;
  initialTab?: 'LIVERY' | 'SETUP' | 'ASSISTS';
  livery: PlayerLivery;
  setup: CarSetup;
  assists: DrivingAssists;
  mobile: MobileControlSettings;
  onUpdateLivery: (l: PlayerLivery) => void;
  onUpdateSetup: (s: CarSetup) => void;
  onUpdateAssists: (a: DrivingAssists) => void;
  onUpdateMobile: (m: MobileControlSettings) => void;
  onClose: () => void;
}

type ColorSlot = 'primary' | 'secondary' | 'accent' | 'rim' | 'helmet';

const SLOT_LABELS: { key: ColorSlot; label: string }[] = [
  { key: 'primary', label: 'Màu Chính' },
  { key: 'secondary', label: 'Màu Phụ' },
  { key: 'accent', label: 'Đường Viền' },
  { key: 'rim', label: 'Mâm Xe' },
  { key: 'helmet', label: 'Mũ Bảo Hiểm' },
];

export const LiveryAndSetupModal: React.FC<LiveryAndSetupModalProps> = ({
  open,
  initialTab = 'LIVERY',
  livery,
  setup,
  assists,
  mobile,
  onUpdateLivery,
  onUpdateSetup,
  onUpdateAssists,
  onUpdateMobile,
  onClose,
}) => {
  const [tab, setTab] = useState<'LIVERY' | 'SETUP' | 'ASSISTS'>(initialTab);
  const [colorSlot, setColorSlot] = useState<ColorSlot>('primary');

  if (!open) return null;

  const currentHsl: HslColor = livery[colorSlot];

  const updateHsl = (partial: Partial<HslColor>) => {
    onUpdateLivery({
      ...livery,
      [colorSlot]: { ...currentHsl, ...partial },
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/55 p-3 sm:p-5 pointer-events-auto">
      <div className="flex h-full max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0e1118]/96 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h2 className="font-display text-lg font-bold tracking-wide text-white">
              XƯỞNG KỸ THUẬT & SƠN XE
            </h2>
            <p className="text-xs text-zinc-400">
              Thay đổi hiển thị trực tiếp trên xe F1 3D
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng xưởng kỹ thuật"
            onClick={onClose}
            className="rounded-md p-2 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1 border-b border-white/10 bg-zinc-950/60 p-1.5">
          {[
            { id: 'LIVERY' as const, label: 'Sơn Xe HSL', icon: Palette },
            { id: 'SETUP' as const, label: 'Car Setup', icon: Sliders },
            { id: 'ASSISTS' as const, label: 'Hỗ Trợ & Touch', icon: Smartphone },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-red-600 text-white'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 f1-scroll">
          {tab === 'LIVERY' && (
            <>
              {/* Team Identity */}
              <div className="grid grid-cols-12 gap-2.5">
                <div className="col-span-6">
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Tên Đội Đua
                  </label>
                  <input
                    type="text"
                    maxLength={22}
                    value={livery.teamName}
                    onChange={(e) => onUpdateLivery({ ...livery, teamName: e.target.value })}
                    className="w-full rounded-md border border-white/15 bg-zinc-900 px-2.5 py-2 text-xs text-white focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Mã 3 Chữ
                  </label>
                  <input
                    type="text"
                    maxLength={3}
                    value={livery.driverCode}
                    onChange={(e) =>
                      onUpdateLivery({ ...livery, driverCode: e.target.value.toUpperCase() })
                    }
                    className="w-full rounded-md border border-white/15 bg-zinc-900 px-2.5 py-2 font-telemetry text-xs font-bold uppercase text-white focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Số Xe (1-99)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={livery.driverNumber}
                    onChange={(e) =>
                      onUpdateLivery({
                        ...livery,
                        driverNumber: Math.max(1, Math.min(99, Number(e.target.value) || 1)),
                      })
                    }
                    className="w-full rounded-md border border-white/15 bg-zinc-900 px-2.5 py-2 font-telemetry text-xs font-bold text-white focus:border-red-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Preset Liveries */}
              <div>
                <div className="text-xs font-semibold text-zinc-300 mb-2">Bộ Sơn Mẫu</div>
                <div className="flex flex-wrap gap-1.5">
                  {LIVERY_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onUpdateLivery({
                          ...livery,
                          primary: preset.primary,
                          secondary: preset.secondary,
                          accent: preset.accent,
                          rim: preset.rim,
                          helmet: preset.helmet,
                          finish: preset.finish,
                        })
                      }
                      className="flex items-center gap-1.5 rounded-md border border-white/12 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:border-white/35 cursor-pointer"
                    >
                      <span
                        className="h-3 w-3 rounded-full border border-white/30"
                        style={{ backgroundColor: hslToHex(preset.primary) }}
                      />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Paint Finish */}
              <div>
                <div className="text-xs font-semibold text-zinc-300 mb-2">Chất Liệu Sơn PBR</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'METALLIC', label: 'Bóng Metallic' },
                      { id: 'MATTE', label: 'Nhám Matte' },
                      { id: 'CARBON', label: 'Carbon Lộ Thiên' },
                    ] as { id: PaintFinish; label: string }[]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onUpdateLivery({ ...livery, finish: f.id })}
                      className={`rounded-md border py-2 text-xs font-semibold cursor-pointer ${
                        livery.finish === f.id
                          ? 'border-red-500 bg-red-600/20 text-white'
                          : 'border-white/12 bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* HSL Slot Selector */}
              <div>
                <div className="text-xs font-semibold text-zinc-300 mb-2">Chọn Vùng Sơn</div>
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {SLOT_LABELS.map((slot) => (
                    <button
                      key={slot.key}
                      type="button"
                      onClick={() => setColorSlot(slot.key)}
                      className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                        colorSlot === slot.key
                          ? 'border-red-500 bg-red-600/20 text-white'
                          : 'border-white/12 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-full border border-white/40"
                        style={{ backgroundColor: hslToHex(livery[slot.key]) }}
                      />
                      {slot.label}
                    </button>
                  ))}
                </div>

                {/* Full Spectrum HSL Sliders */}
                <div className="space-y-3 rounded-lg border border-white/10 bg-zinc-950/70 p-3.5">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-zinc-400">Sắc độ (Hue)</span>
                      <span className="font-telemetry text-zinc-200">{currentHsl.h}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      value={currentHsl.h}
                      onChange={(e) => updateHsl({ h: Number(e.target.value) })}
                      className="w-full accent-red-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-zinc-400">Độ bão hòa (Saturation)</span>
                      <span className="font-telemetry text-zinc-200">{currentHsl.s}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={currentHsl.s}
                      onChange={(e) => updateHsl({ s: Number(e.target.value) })}
                      className="w-full accent-red-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-zinc-400">Độ sáng (Lightness)</span>
                      <span className="font-telemetry text-zinc-200">{currentHsl.l}%</span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={94}
                      value={currentHsl.l}
                      onChange={(e) => updateHsl({ l: Number(e.target.value) })}
                      className="w-full accent-red-500"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'SETUP' && (
            <div className="space-y-5">
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-zinc-200">Góc Cánh Gió (Aero Downforce)</span>
                  <span className="font-telemetry text-red-400">{setup.aeroDownforce} / 10</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={setup.aeroDownforce}
                  onChange={(e) => onUpdateSetup({ ...setup, aeroDownforce: Number(e.target.value) })}
                  className="w-full accent-red-500"
                />
                <div className="flex justify-between text-[11px] text-zinc-500 mt-1">
                  <span>1 · Tốc độ tối đa (Monza)</span>
                  <span>10 · Bám cua tối đa (Monaco)</span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-zinc-200">Cân Bằng Phanh (Brake Bias Front)</span>
                  <span className="font-telemetry text-red-400">{setup.brakeBias}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={64}
                  value={setup.brakeBias}
                  onChange={(e) => onUpdateSetup({ ...setup, brakeBias: Number(e.target.value) })}
                  className="w-full accent-red-500"
                />
                <div className="flex justify-between text-[11px] text-zinc-500 mt-1">
                  <span>50% · Thiên sau</span>
                  <span>57% · Chuẩn FIA</span>
                  <span>64% · Thiên trước</span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-zinc-200">Độ Cứng Hệ Thống Treo</span>
                  <span className="font-telemetry text-red-400">{setup.suspensionStiff} / 10</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={setup.suspensionStiff}
                  onChange={(e) =>
                    onUpdateSetup({ ...setup, suspensionStiff: Number(e.target.value) })
                  }
                  className="w-full accent-red-500"
                />
                <div className="flex justify-between text-[11px] text-zinc-500 mt-1">
                  <span>1 · Êm khi leo gờ Curb</span>
                  <span>10 · Phản xạ đánh lái tức thì</span>
                </div>
              </div>
            </div>
          )}

          {tab === 'ASSISTS' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between py-1">
                <div>
                  <div className="text-xs font-semibold text-zinc-100">Đường Dẫn Racing Line 3D</div>
                  <div className="text-[11px] text-zinc-400">Đổi màu Xanh-Vàng-Đỏ theo điểm phanh</div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateAssists({ ...assists, racingLine: !assists.racingLine })}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                    assists.racingLine ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {assists.racingLine ? 'BẬT' : 'TẮT'}
                </button>
              </div>

              <div className="flex items-center justify-between py-1">
                <div>
                  <div className="text-xs font-semibold text-zinc-100">Chống Bó Cứng Phanh (ABS)</div>
                  <div className="text-[11px] text-zinc-400">Ngăn khóa bánh & bốc khói khi phanh gấp</div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateAssists({ ...assists, abs: !assists.abs })}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                    assists.abs ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {assists.abs ? 'BẬT' : 'TẮT'}
                </button>
              </div>

              <div>
                <div className="text-xs font-semibold text-zinc-100 mb-1.5">Kiểm Soát Lực Kéo (TCS)</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['OFF', 'MEDIUM', 'FULL'] as TcsLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => onUpdateAssists({ ...assists, tcs: lvl })}
                      className={`rounded-md border py-2 text-xs font-bold cursor-pointer ${
                        assists.tcs === lvl
                          ? 'border-red-500 bg-red-600/20 text-white'
                          : 'border-white/12 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      {lvl === 'OFF' ? 'Tắt' : lvl === 'MEDIUM' ? 'Trung bình' : 'Đầy đủ'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between py-1">
                <div>
                  <div className="text-xs font-semibold text-zinc-100">Hộp Số 8 Cấp</div>
                  <div className="text-[11px] text-zinc-400">Số tay dùng phím Q (Về) / E (Lên)</div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateAssists({ ...assists, autoGear: !assists.autoGear })}
                  className="rounded-md border border-white/15 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  {assists.autoGear ? 'TỰ ĐỘNG' : 'SỐ TAY'}
                </button>
              </div>

              <div className="border-t border-white/10 pt-4 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Điều Khiển Di Động & Cảm Ứng
                </div>
                <label className="flex gap-3 items-center text-sm">Độ nhạy lái · {Math.round(mobile.sensitivity*100)}%
                  <input className="h-10 flex-1 min-w-0 accent-red-500" type="range" min=".4" max="1.6" step=".05"
                    value={mobile.sensitivity} onChange={e=>onUpdateMobile({...mobile,sensitivity:Number(e.target.value)})}/>
                </label>
                <label className="flex justify-between items-center text-sm">Tốc độ AI từ chặng sau
                  <select className="bg-zinc-800 rounded p-2" value={mobile.aiPace} onChange={e=>onUpdateMobile({...mobile,aiPace:Number(e.target.value)})}>
                    <option value="0.9">Dễ</option><option value="1">Gốc</option><option value="1.04">Khó</option>
                  </select>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'BUTTONS', label: 'Nút Trái/Phải' },
                      { id: 'SLIDER', label: 'Thanh Trượt' },
                      { id: 'GYRO', label: 'Nghiêng Gyro' },
                    ] as { id: MobileSteerMode; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onUpdateMobile({ ...mobile, steerMode: m.id })}
                      className={`rounded-md border py-2 text-xs font-semibold cursor-pointer ${
                        mobile.steerMode === m.id
                          ? 'border-red-500 bg-red-600/20 text-white'
                          : 'border-white/12 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-200">Ga Tự Động (Auto-Accel trên di động)</span>
                  <button
                    type="button"
                    onClick={() => onUpdateMobile({ ...mobile, autoAccel: !mobile.autoAccel })}
                    className={`rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      mobile.autoAccel ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {mobile.autoAccel ? 'BẬT' : 'THỦ CÔNG'}
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-200">Rung Phản Hồi Haptic</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateMobile({ ...mobile, hapticsEnabled: !mobile.hapticsEnabled })
                    }
                    className={`rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      mobile.hapticsEnabled ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {mobile.hapticsEnabled ? 'BẬT' : 'TẮT'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-white/10 p-4">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-md bg-red-600 py-2.5 font-display text-sm font-bold tracking-wider text-white hover:bg-red-500 cursor-pointer"
          >
            LƯU & QUAY LẠI
          </button>
        </div>
      </div>
    </div>
  );
};
