import { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Sliders, Flag, LogOut } from 'lucide-react';
import { CircuitId, WeatherPresetId } from './core/circuitBlueprints';
import { HudSnapshot, RaceEngine, SessionLaunchConfig } from './engine/raceEngine';
import { PersistedProfile, loadPersistedProfile } from './engine/storage';
import { BroadcastHud } from './ui/BroadcastHud';
import { LiveryAndSetupModal } from './ui/LiveryAndSetupModal';
import { PaddockMenu } from './ui/PaddockMenu';
import { TelemetryLabModal } from './ui/TelemetryLabModal';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RaceEngine | null>(null);

  const [profile, setProfile] = useState<PersistedProfile>(() => loadPersistedProfile());
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [selectedCircuit, setSelectedCircuit] = useState<CircuitId>('monza');
  const [selectedWeather, setSelectedWeather] = useState<WeatherPresetId>('SUNNY');
  const [studioModal, setStudioModal] = useState<{
    open: boolean;
    tab: 'LIVERY' | 'SETUP' | 'ASSISTS';
  }>({ open: false, tab: 'LIVERY' });

  const [isTouchLayout, setIsTouchLayout] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 820;
  });

  useEffect(() => {
    const checkViewport = () => {
      const coarse = window.matchMedia('(pointer: coarse)').matches;
      setIsTouchLayout(coarse || window.innerWidth < 820);
    };
    window.addEventListener('resize', checkViewport);
    return () => window.removeEventListener('resize', checkViewport);
  }, []);

  // Mount Three.js WebGLRenderer & 120Hz Physics Engine ONCE (never recreated on HUD re-renders)
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const initialProfile = loadPersistedProfile();
    const engine = new RaceEngine(
      mount,
      initialProfile,
      (nextProfile) => setProfile(nextProfile),
      (snap) => setHud(snap)
    );
    engineRef.current = engine;

    // Support ?autostart=1 for automated testing / quick launch
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startSession({
        format: 'GRAND_PRIX',
        stage: 'FEATURE_RACE',
        circuitId: 'monza',
        weather: 'SUNNY',
        startingCompound: 'SOFT',
      });
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handlePreviewTrack = (circuitId: CircuitId, weather: WeatherPresetId) => {
    setSelectedCircuit(circuitId);
    setSelectedWeather(weather);
    engineRef.current?.previewCircuitAndWeather(circuitId, weather);
  };

  const handleStart = (cfg: SessionLaunchConfig) => {
    setSelectedCircuit(cfg.circuitId);
    setSelectedWeather(cfg.weather);
    setStudioModal((s) => ({ ...s, open: false }));
    engineRef.current?.startSession(cfg);
  };

  const screen = hud?.screen ?? 'title';
  const showMobileHud =
    profile.mobile.showTouchControls === 'ALWAYS' ||
    (profile.mobile.showTouchControls === 'AUTO' && isTouchLayout);

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#0b0d12]">
      {/* Isolated WebGL2 Three.js Canvas Mount */}
      <div
        ref={canvasMountRef}
        data-testid="f1-webgl-canvas"
        className="fixed inset-0 h-full w-full"
      />

      {/* Title Screen / Live 3D Paddock Showcase */}
      {screen === 'title' && (
        <PaddockMenu
          profile={profile}
          selectedCircuit={selectedCircuit}
          selectedWeather={selectedWeather}
          onPreviewTrack={handlePreviewTrack}
          onStart={handleStart}
          onOpenStudio={(tab) => setStudioModal({ open: true, tab })}
        />
      )}

      {/* Active Racing Broadcast HUD */}
      {screen === 'playing' && hud && (
        <BroadcastHud
          hud={hud}
          engine={engineRef.current}
          mobile={profile.mobile}
          isTouchLayout={showMobileHud}
        />
      )}

      {/* Pause Modal */}
      {screen === 'paused' && hud && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-4 pointer-events-auto">
          <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#0e1118] p-6 shadow-2xl">
            <div className="text-xs font-semibold text-red-500">
              {hud.stage.replace('_', ' ')} · LAP {hud.lap}/{hud.totalLaps < 50 ? hud.totalLaps : '∞'}
            </div>
            <h2 className="font-display text-2xl font-bold text-white mt-0.5">TẠM DỪNG</h2>

            <div className="mt-4 grid grid-cols-2 gap-2 text-center font-telemetry">
              <div className="rounded-md border border-white/10 bg-zinc-950 p-2.5">
                <div className="text-[10px] text-zinc-400">VỊ TRÍ</div>
                <div className="text-lg font-bold text-white">P{hud.position}</div>
              </div>
              <div className="rounded-md border border-white/10 bg-zinc-950 p-2.5">
                <div className="text-[10px] text-zinc-400">TỐC ĐỘ</div>
                <div className="text-lg font-bold text-white">{hud.speedKmh} km/h</div>
              </div>
            </div>

            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={() => engineRef.current?.resume()}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-red-600 py-2.5 font-display text-sm font-bold tracking-wider text-white hover:bg-red-500 cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                TIẾP TỤC ĐUA
              </button>

              <button
                type="button"
                disabled={hud.flashbackSecondsAvailable < 1}
                onClick={() => engineRef.current?.triggerFlashback()}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-amber-500/40 bg-amber-950/40 py-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-950/70 disabled:opacity-40 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                Flashback Tua Ngược 5s ({hud.flashbackSecondsAvailable}s sẵn sàng)
              </button>

              <button
                type="button"
                onClick={() => setStudioModal({ open: true, tab: 'SETUP' })}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-white/12 bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                <Sliders className="h-4 w-4" />
                Tinh Chỉnh Setup & Hỗ Trợ Lái
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.finishSessionEarly()}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-white/12 bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                <Flag className="h-4 w-4" />
                Kết Thúc Phiên & Xem Telemetry
              </button>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => engineRef.current?.restartSession()}
                  className="rounded-md border border-white/12 bg-zinc-900 py-2 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
                >
                  Đua Lại
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.returnToTitle()}
                  className="flex items-center justify-center gap-1 rounded-md border border-white/12 bg-zinc-900 py-2 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Về Paddock
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Results, Qualifying Progression, Championship Standings & Telemetry Lab */}
      {screen === 'gameover' && hud && (
        <TelemetryLabModal
          hud={hud}
          championship={profile.championship}
          onNextStage={() => engineRef.current?.advanceWeekendStage()}
          onRestart={() => engineRef.current?.restartSession()}
          onToggleReplay={() => engineRef.current?.toggleReplayMode()}
          onReturnTitle={() => engineRef.current?.returnToTitle()}
        />
      )}

      {/* Full HSL Livery Studio, Car Setup & Assists Modal */}
      <LiveryAndSetupModal
        open={studioModal.open}
        initialTab={studioModal.tab}
        livery={profile.livery}
        setup={profile.setup}
        assists={profile.assists}
        mobile={profile.mobile}
        onUpdateLivery={(l) => engineRef.current?.updateLivery(l)}
        onUpdateSetup={(s) => engineRef.current?.updateSetup(s)}
        onUpdateAssists={(a) => engineRef.current?.updateAssists(a)}
        onUpdateMobile={(m) => engineRef.current?.updateMobileSettings(m)}
        onClose={() => setStudioModal((s) => ({ ...s, open: false }))}
      />
    </div>
  );
}
