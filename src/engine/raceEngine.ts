import { V6HybridAudioEngine } from '../audio/v6HybridAudio';
import {
  AI_ASSISTS,
  AI_CAR_SETUP,
  AI_DRIVER_ROSTER,
  AiBrainState,
  DriverProfile,
  createAiBrain,
  computeAiControl,
} from '../core/aiDrivers';
import {
  CIRCUIT_BLUEPRINTS,
  CircuitId,
  RaceScenario,
  WeatherPresetId,
  buildTrackSpline,
} from '../core/circuitBlueprints';
import {
  FiaFlag,
  GameFormat,
  RaceDirector,
  RadioMessage,
  SectorStatus,
  SessionStage,
  StandingEntry,
  awardFiaPoints,
} from '../core/raceDirector';
import { RecordedLap, TelemetryRecorder } from '../core/telemetryRecorder';
import { TireCompound } from '../core/tireAndThermal';
import { TrackSpline, shortestDeltaS } from '../core/trackSpline';
import {
  CarSetup,
  ControlInput,
  DrivingAssists,
  ErsMode,
  PHYSICS_FIXED_DT,
  VehiclePhysicsState,
  createVehicleState,
  stepVehiclePhysics,
} from '../core/vehiclePhysics';
import { CAMERA_LABELS, CameraDirector, CameraMode } from '../renderers/cameraDirector';
import { F1SceneRenderer } from '../renderers/f1Scene';
import {
  PlayerLivery,
  WEATHER_ATMOSPHERES,
  hslToHex,
} from '../themes/liveryAndWeather';
import {
  MobileControlSettings,
  PersistedProfile,
  savePersistedProfile,
} from './storage';

export type AppScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export interface MinimapCarDot {
  id: string;
  nx: number; // 0..1 normalized within circuit bounds
  ny: number; // 0..1
  color: string;
  isPlayer: boolean;
}

export interface HudSnapshot {
  screen: AppScreenState;
  format: GameFormat;
  stage: SessionStage;
  circuitId: CircuitId;
  weather: WeatherPresetId;
  startPhase: 'COUNTDOWN' | 'RACING' | 'FINISHED';
  redLightsCount: number;
  flag: FiaFlag;
  speedKmh: number;
  gear: number;
  rpm: number;
  throttle: number;
  brake: number;
  ersEnergy: number;
  ersMode: ErsMode;
  drsAvailable: boolean;
  drsActive: boolean;
  slipstream: number;
  fuelKg: number;
  tireCompound: TireCompound;
  tireWear: number;
  tireTempC: number;
  tireThermalStatus: 'COLD' | 'OPTIMAL' | 'HOT';
  brakeTempC: number;
  trackWetness: number;
  position: number;
  totalDrivers: number;
  lap: number;
  totalLaps: number;
  currentLapTimeSec: number;
  bestLapTimeSec: number | null;
  lastLapTimeSec: number | null;
  liveDeltaSec: number;
  sectorStatuses: [SectorStatus, SectorStatus, SectorStatus];
  penaltySeconds: number;
  trackLimitWarnings: number;
  inPitLane: boolean;
  pitRequested: boolean;
  pitStopTimer: number;
  nextPitCompound: TireCompound;
  usedDryCompounds: TireCompound[];
  mandatoryTwoDry: boolean;
  cameraMode: CameraMode;
  cameraLabel: string;
  muted: boolean;
  replayMode: boolean;
  flashbackSecondsAvailable: number;
  standings: StandingEntry[];
  radioMessages: RadioMessage[];
  minimapPoints: [number, number][];
  minimapCars: MinimapCarDot[];
  telemetryBestLap: RecordedLap | null;
  telemetryLastLap: RecordedLap | null;
  scenarioOutcome: { passed: boolean; summary: string } | null;
}

export interface SessionLaunchConfig {
  format: GameFormat;
  stage: SessionStage;
  circuitId: CircuitId;
  weather: WeatherPresetId;
  startingCompound: TireCompound;
  scenario?: RaceScenario | null;
  gridOrderIds?: string[]; // Carried from Qualifying Q1->Q2->Q3->Race
}

export class RaceEngine {
  private sceneRenderer: F1SceneRenderer;
  private cameraDirector = new CameraDirector();
  private audio = new V6HybridAudioEngine();
  private telemetry = new TelemetryRecorder(12);

  private profile: PersistedProfile;
  private onProfileChange: (p: PersistedProfile) => void;
  private onHudUpdate: (snap: HudSnapshot) => void;

  private screen: AppScreenState = 'title';
  private activeConfig: SessionLaunchConfig;
  private spline: TrackSpline;
  private drivers: DriverProfile[] = [];
  private cars: VehiclePhysicsState[] = [];
  private aiBrains: Map<string, AiBrainState> = new Map();
  private director!: RaceDirector;

  private minimapPath: [number, number][] = [];
  private replayMode = false;
  private prevRedLights = 0;

  // Input state
  private keys = new Set<string>();
  private touchSteer = 0;
  private touchThrottle: number | null = null;
  private touchBrake = 0;
  private gyroSteer = 0;
  private pendingDrsToggle = false;
  private pendingShiftUp = false;
  private pendingShiftDown = false;
  private playerErsMode: ErsMode = 'BALANCED';

  // Loop management & zero-GC per-frame caches
  private frameId = 0;
  private destroyed = false;
  private lastTimeMs = 0;
  private physicsAccumulator = 0;
  private lastHudEmitMs = 0;
  public onImpact?: (ms:number) => void;
  private background = false;
  private contextLost = false;
  private drsWasActive = false;
  private lastHapticMs = 0;
  private cachedSlipstream = new Float32Array(24);
  private cachedAiInputs: ControlInput[] = [];
  private aiStepParity = 0;

  constructor(
    container: HTMLElement,
    initialProfile: PersistedProfile,
    onProfileChange: (p: PersistedProfile) => void,
    onHudUpdate: (snap: HudSnapshot) => void
  ) {
    this.profile = initialProfile;
    this.audio.setMuted(initialProfile.mobile.muted);
    this.onProfileChange = onProfileChange;
    this.onHudUpdate = onHudUpdate;

    this.sceneRenderer = new F1SceneRenderer(container);
    this.activeConfig = {
      format: 'GRAND_PRIX',
      stage: 'FEATURE_RACE',
      circuitId: 'monza',
      weather: 'SUNNY',
      startingCompound: 'SOFT',
    };

    this.spline = buildTrackSpline(this.activeConfig.circuitId);
    this.setupSession(this.activeConfig, false);

    // Render initial 3D Title Showcase frame synchronously so canvas is live on first paint
    if (this.cars[0]) {
      this.cameraDirector.updateTitleShowcase(
        this.sceneRenderer.camera,
        this.cars[0],
        0.016,
        window.innerWidth < 768
      );
      this.sceneRenderer.renderFrame();
    }

    this.bindEvents();
    const canvas = this.sceneRenderer.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.lose);
    canvas.addEventListener('webglcontextrestored', this.restore);
    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();

    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__apexDevStep = (
        frames: number,
        stepDt = 0.033
      ) => {
        for (let i = 0; i < frames; i++) {
          const tNow = performance.now() + i * stepDt * 1000;
          if (this.screen === 'playing') {
            this.stepSimulation(stepDt, tNow);
            this.syncVisuals(tNow, stepDt);
            this.cameraDirector.updateGameplay(
              this.sceneRenderer.camera,
              this.cars[0],
              this.spline,
              stepDt,
              this.replayMode
            );
          }
        }
        this.emitHud(true);
        this.sceneRenderer.renderFrame();
      };
    }
  }

  public getProfile(): PersistedProfile {
    return this.profile;
  }

  public getActiveConfig(): SessionLaunchConfig {
    return this.activeConfig;
  }

  public updateLivery(livery: PlayerLivery): void {
    this.profile = { ...this.profile, livery };
    savePersistedProfile(this.profile);
    this.onProfileChange(this.profile);

    const playerRig = this.sceneRenderer.carRigs.get('player');
    const playerCar = this.cars[0];
    if (playerRig && playerCar) {
      playerRig.applyAppearance(
        {
          primaryColor: hslToHex(livery.primary),
          secondaryColor: hslToHex(livery.secondary),
          accentColor: hslToHex(livery.accent),
          rimColor: hslToHex(livery.rim),
          helmetColor: hslToHex(livery.helmet),
          finish: livery.finish,
          compound: playerCar.tires.compound,
          driverNumber: livery.driverNumber,
          teamName: livery.teamName,
          isPlayer: true,
        },
        this.sceneRenderer.textures
      );
    }
    const playerTiming = this.director?.getPlayerTiming();
    if (playerTiming) {
      playerTiming.code = livery.driverCode.toUpperCase().slice(0, 3);
      playerTiming.name = livery.driverName;
      playerTiming.team = livery.teamName;
      playerTiming.teamColor = hslToHex(livery.primary);
      playerTiming.number = livery.driverNumber;
    }
    this.emitHud(true);
  }

  public updateSetup(setup: CarSetup): void {
    this.profile = { ...this.profile, setup };
    savePersistedProfile(this.profile);
    this.onProfileChange(this.profile);
  }

  public updateAssists(assists: DrivingAssists): void {
    this.profile = { ...this.profile, assists };
    savePersistedProfile(this.profile);
    this.onProfileChange(this.profile);
    const forceOff = Boolean(this.activeConfig.scenario?.forceNoRacingLine);
    this.sceneRenderer.setRacingLineVisible(assists.racingLine && !forceOff);
  }

  public updateMobileSettings(mobile: MobileControlSettings): void {
    this.profile = { ...this.profile, mobile };
    savePersistedProfile(this.profile);
    this.onProfileChange(this.profile);
  }

  public previewCircuitAndWeather(circuitId: CircuitId, weather: WeatherPresetId): void {
    if (this.screen !== 'title') return;
    this.activeConfig = {
      ...this.activeConfig,
      circuitId,
      weather,
    };
    this.setupSession(this.activeConfig, false);
    this.emitHud(true);
  }

  public startSession(config: SessionLaunchConfig): void {
    this.audio.unlockAndStart();
    this.audio.setPaused(false);
    this.handleBlur();
    this.drsWasActive = false;
    this.activeConfig = { ...config };
    this.replayMode = false;
    this.keys.clear();
    this.touchBrake = 0;
    this.touchThrottle = null;
    this.touchSteer = 0;
    this.setupSession(config, true);
    this.setScreen('playing');
    if (this.cars[0]) {
      this.cameraDirector.snapToCar(this.sceneRenderer.camera, this.cars[0]);
    }
    this.emitHud(true);
  }

  public restartSession(): void {
    this.startSession(this.activeConfig);
  }

  public advanceWeekendStage(): void {
    const stage = this.activeConfig.stage;
    const gridOrder = this.director.standings.map((s) => s.driverId);

    if (this.activeConfig.format === 'GRAND_PRIX') {
      if (stage === 'PRACTICE') {
        this.startSession({ ...this.activeConfig, stage: 'Q1' });
        return;
      }
      if (stage === 'Q1') {
        this.startSession({ ...this.activeConfig, stage: 'Q2', gridOrderIds: gridOrder.slice(0, 15) });
        return;
      }
      if (stage === 'Q2') {
        this.startSession({ ...this.activeConfig, stage: 'Q3', gridOrderIds: gridOrder.slice(0, 10) });
        return;
      }
      if (stage === 'Q3') {
        this.startSession({ ...this.activeConfig, stage: 'FEATURE_RACE', gridOrderIds: gridOrder });
        return;
      }
    } else if (this.activeConfig.format === 'SPRINT') {
      if (stage === 'SPRINT_SHOOTOUT') {
        this.startSession({ ...this.activeConfig, stage: 'SPRINT_RACE', gridOrderIds: gridOrder });
        return;
      }
    } else if (this.activeConfig.format === 'CHAMPIONSHIP') {
      // Advance to next round circuit in season
      const nextCircuit =
        (['monza', 'monaco', 'spa', 'suzuka', 'singapore'] as CircuitId[])[
          this.profile.championship.seasonRoundIndex % 5
        ];
      this.startSession({
        ...this.activeConfig,
        circuitId: nextCircuit,
        weather: CIRCUIT_BLUEPRINTS[nextCircuit].defaultWeather,
        stage: 'FEATURE_RACE',
      });
      return;
    }
    this.returnToTitle();
  }

  private syncLoop() {
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (this.background || this.contextLost) {
      this.handleBlur();
      this.pause();
      this.audio.setPaused(true);
      return;
    }
    this.lastTimeMs = performance.now();
    this.sceneRenderer.resize();
    this.scheduleNextFrame();
  }
  public setBackground(value:boolean) {
    if (this.background === value || this.destroyed) return;
    this.background = value;
    this.syncLoop();
  }
  private lose = (e:Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.syncLoop();
    window.dispatchEvent(new Event('gp-lost'));
  };
  private restore = () => {
    if (this.destroyed || !this.contextLost) return;
    this.sceneRenderer.restoreEnvironment();
    this.contextLost = false;
    this.syncLoop();
    window.dispatchEvent(new Event('gp-ready'));
  };

  public pause(): void {
    if (this.screen !== 'playing') return;
    this.handleBlur();
    this.audio.setPaused(true);
    this.setScreen('paused');
    this.emitHud(true);
  }

  public resume(): void {
    if (this.screen !== 'paused' || this.background || this.contextLost) return;
    this.keys.clear();
    this.audio.setPaused(false);
    this.setScreen('playing');
    this.emitHud(true);
  }

  public returnToTitle(): void {
    this.keys.clear();
    this.replayMode = false;
    this.audio.setPaused(true);
    this.setScreen('title');
    this.setupSession(this.activeConfig, false);
    this.emitHud(true);
  }

  public cycleCamera(): void {
    this.cameraDirector.cycleMode();
    this.emitHud(true);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraDirector.setMode(mode);
    this.emitHud(true);
  }

  public toggleMute(): void {
    this.audio.unlockAndStart();
    this.audio.setMuted(!this.audio.isMuted());
    this.updateMobileSettings({...this.profile.mobile, muted:this.audio.isMuted()});
    this.emitHud(true);
  }

  public toggleDrs(): void {
    this.pendingDrsToggle = true;
  }

  public cycleErsMode(): void {
    const order: ErsMode[] = ['HARVEST', 'BALANCED', 'OVERTAKE'];
    const idx = order.indexOf(this.playerErsMode);
    this.playerErsMode = order[(idx + 1) % order.length];
    this.emitHud(true);
  }

  public setErsMode(mode: ErsMode): void {
    this.playerErsMode = mode;
    this.emitHud(true);
  }

  public requestPitStop(compound?: TireCompound): void {
    const player = this.cars[0];
    if (!player) return;
    if (compound) {
      player.nextPitCompound = compound;
      player.pitRequested = true;
    } else {
      player.pitRequested = !player.pitRequested;
    }
    this.director.pushRadio(
      'PIT WALL',
      player.pitRequested
        ? `BOX THIS LAP xác nhận — chuẩn bị bộ lốp ${player.nextPitCompound}.`
        : 'Hủy lệnh vào Pit — tiếp tục ở lại đường đua.',
      'INFO'
    );
    this.audio.playRadioBeep();
    this.emitHud(true);
  }

  public selectNextPitCompound(compound: TireCompound): void {
    const player = this.cars[0];
    if (!player) return;
    player.nextPitCompound = compound;
    this.emitHud(true);
  }

  public triggerFlashback(): void {
    if (this.screen !== 'playing' && this.screen !== 'paused') return;
    const snap = this.telemetry.popFlashback(5);
    if (!snap) return;

    Object.assign(this.cars[0], snap.player);
    this.cars[0].tires = {
      ...snap.player.tires,
      usedDryCompounds: [...snap.player.tires.usedDryCompounds],
    };

    for (const savedAi of snap.aiStates) {
      const target = this.cars.find((c) => c.id === savedAi.id);
      if (target) {
        Object.assign(target, savedAi);
      }
    }

    this.director.pushRadio('FLASHBACK', 'Đã tua ngược thời gian 5 giây — Sẵn sàng vào cua lại!', 'INFO');
    if (this.screen === 'paused') {
      this.resume();
    } else {
      this.emitHud(true);
    }
  }

  public toggleReplayMode(): void {
    this.replayMode = !this.replayMode;
    this.emitHud(true);
  }

  public setTouchControls(steer: number, throttle: number | null, brake: number): void {
    this.touchSteer = Math.max(-1, Math.min(1, steer));
    this.touchThrottle = throttle;
    this.touchBrake = Math.max(0, Math.min(1, brake));
  }

  public setGyroSteer(steer: number): void {
    this.gyroSteer = Math.max(-1, Math.min(1, steer));
  }

  public shiftGearManual(dir: 1 | -1): void {
    if (dir === 1) this.pendingShiftUp = true;
    else this.pendingShiftDown = true;
  }

  public finishSessionEarly(): void {
    if (this.screen !== 'playing' && this.screen !== 'paused') return;
    this.handleSessionFinished();
  }

  private setScreen(next: AppScreenState): void {
    this.screen = next;
    document.body.dataset.state = next;
  }

  private setupSession(config: SessionLaunchConfig, activeRacing: boolean): void {
    this.spline = buildTrackSpline(config.circuitId);
    this.computeMinimapPoints();
    this.telemetry.resetAll();
    this.sceneRenderer.fx.clearPersistentMarks();
    this.sceneRenderer.buildCircuit(config.circuitId, this.spline, config.weather);

    const forceNoLine = Boolean(config.scenario?.forceNoRacingLine);
    this.sceneRenderer.setRacingLineVisible(this.profile.assists.racingLine && !forceNoLine);

    const livery = this.profile.livery;
    const playerProfile: DriverProfile = {
      id: 'player',
      code: livery.driverCode.toUpperCase().slice(0, 3) || 'APX',
      name: livery.driverName || 'Apex Driver',
      team: livery.teamName || 'APEX WORKS F1',
      number: livery.driverNumber,
      primaryColor: hslToHex(livery.primary),
      secondaryColor: hslToHex(livery.secondary),
      accentColor: hslToHex(livery.accent),
      helmetColor: hslToHex(livery.helmet),
      skill: 1,
      aggression: 0.85,
      isPlayer: true,
    };

    const isSolo = config.stage === 'TIME_TRIAL';
    let roster: DriverProfile[];

    if (isSolo) {
      roster = [playerProfile];
    } else if (config.gridOrderIds && config.gridOrderIds.length > 0) {
      const pool = new Map<string, DriverProfile>();
      pool.set('player', playerProfile);
      for (const ai of AI_DRIVER_ROSTER) pool.set(ai.id, ai);
      roster = config.gridOrderIds
        .map((id) => pool.get(id))
        .filter((d): d is DriverProfile => Boolean(d));
      if (!roster.some((d) => d.isPlayer)) {
        roster.unshift(playerProfile);
      }
    } else if (config.scenario) {
      const targetIdx = Math.max(0, Math.min(19, config.scenario.startGridPos - 1));
      const ais = [...AI_DRIVER_ROSTER];
      roster = [...ais.slice(0, targetIdx), playerProfile, ...ais.slice(targetIdx)];
    } else if (!activeRacing) {
      // Hero Pole Position framing for Live 3D Title Showcase right in front of the Start Gantry
      roster = [playerProfile, ...AI_DRIVER_ROSTER];
    } else {
      // Standard P6 grid start for quick exciting overtaking in Feature/Sprint Race
      roster = [...AI_DRIVER_ROSTER.slice(0, 5), playerProfile, ...AI_DRIVER_ROSTER.slice(5)];
    }

    if (this.profile.mobile.aiPace !== 1) {
      roster = roster.map(d => d.isPlayer ? d : {...d, skill:d.skill * this.profile.mobile.aiPace});
    }
    this.drivers = roster;
    this.cars = [];
    this.aiBrains.clear();

    const isWetStart = config.weather === 'STORM';
    const defaultAiCompound: TireCompound = isWetStart ? 'WET' : 'MEDIUM';

    const totalLapsEstimate = config.scenario?.laps ?? CIRCUIT_BLUEPRINTS[config.circuitId].lapsRace;

    // Build grid positions behind Start/Finish line (facing clear open straight!)
    const appearanceList: { id: string; appearance: import('../renderers/f1CarBuilder').CarAppearanceConfig }[] = [];

    roster.forEach((drv, gridIdx) => {
      const startS = activeRacing
        ? this.spline.totalLength - 18 - gridIdx * 8.5
        : this.spline.totalLength - 22 - gridIdx * 9.5;
      const lateral = gridIdx === 0 && isSolo ? 0 : gridIdx % 2 === 0 ? -2.3 : 2.3;

      const tireCompound: TireCompound = drv.isPlayer
        ? config.scenario?.startingTire ?? (isWetStart ? 'WET' : config.startingCompound)
        : gridIdx % 3 === 0 && !isWetStart
          ? 'SOFT'
          : defaultAiCompound;
      const startWear = drv.isPlayer ? config.scenario?.startingWear ?? 0 : 0;
      const startErs = drv.isPlayer ? config.scenario?.startingErs ?? 100 : 95;

      const car = createVehicleState(
        drv.id,
        this.spline,
        startS,
        lateral,
        tireCompound,
        startWear,
        startErs,
        config.stage === 'FEATURE_RACE' ? 68 : 28
      );
      this.cars.push(car);

      if (!drv.isPlayer) {
        this.aiBrains.set(drv.id, createAiBrain(drv, totalLapsEstimate, gridIdx));
      }

      appearanceList.push({
        id: drv.id,
        appearance: drv.isPlayer
          ? {
              primaryColor: hslToHex(livery.primary),
              secondaryColor: hslToHex(livery.secondary),
              accentColor: hslToHex(livery.accent),
              rimColor: hslToHex(livery.rim),
              helmetColor: hslToHex(livery.helmet),
              finish: livery.finish,
              compound: tireCompound,
              driverNumber: livery.driverNumber,
              teamName: livery.teamName,
              isPlayer: true,
            }
          : {
              primaryColor: drv.primaryColor,
              secondaryColor: drv.secondaryColor,
              accentColor: drv.accentColor,
              rimColor: '#27272a',
              helmetColor: drv.helmetColor,
              finish: gridIdx % 2 === 0 ? 'METALLIC' : 'MATTE',
              compound: tireCompound,
              isPlayer: false,
            },
      });
    });

    // Keep player car at index 0 in internal lookup convenience via helper, while preserving grid positions
    const playerIdx = this.cars.findIndex((c) => c.id === 'player');
    if (playerIdx > 0) {
      const [pCar] = this.cars.splice(playerIdx, 1);
      this.cars.unshift(pCar);
      const [pDrv] = this.drivers.splice(playerIdx, 1);
      this.drivers.unshift(pDrv);
    }

    this.sceneRenderer.syncCars(appearanceList, config.stage === 'TIME_TRIAL');
    this.director = new RaceDirector(
      config.format,
      config.stage,
      config.circuitId,
      config.weather,
      this.drivers,
      this.cars,
      config.scenario
    );
    this.prevRedLights = 0;
    this.playerErsMode = 'BALANCED';

    // Sync initial visual positions immediately so Title Showcase renders car on grid
    this.syncVisuals(performance.now(), 0.016);
  }

  private computeMinimapPoints(): void {
    const b = this.spline.bounds;
    const spanX = Math.max(1, b.maxX - b.minX);
    const spanZ = Math.max(1, b.maxZ - b.minZ);
    const span = Math.max(spanX, spanZ) * 1.14;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;

    const pts: [number, number][] = [];
    for (let i = 0; i < this.spline.sampleCount; i += 6) {
      const p = this.spline.samples[i].pos;
      pts.push([(p.x - cx) / span + 0.5, (p.z - cz) / span + 0.5]);
    }
    this.minimapPath = pts;
  }

  private readPlayerInput(): ControlInput {
    // 1. Keyboard
    let throttle = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    let brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    let steer = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer += 1;

    // 2. Gamepad API (Xbox / PlayStation controllers)
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads[0];
    if (gp) {
      if (Math.abs(gp.axes[0]) > 0.08) steer = gp.axes[0];
      if (gp.buttons[7]?.value > 0.05) throttle = Math.max(throttle, gp.buttons[7].value);
      if (gp.buttons[6]?.value > 0.05) brake = Math.max(brake, gp.buttons[6].value);
    }

    // 3. Mobile Touch / Gyroscope / Auto-Accel
    const isTouchDevice =
      this.profile.mobile.showTouchControls === 'ALWAYS' ||
      (this.profile.mobile.showTouchControls === 'AUTO' &&
        (document.documentElement.classList.contains('native') || window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 820));

    if (Math.abs(this.touchSteer) > 0.01) {
      steer = this.touchSteer * this.profile.mobile.sensitivity;
    } else if (this.profile.mobile.steerMode === 'GYRO' && Math.abs(this.gyroSteer) > 0.02) {
      steer = this.gyroSteer * this.profile.mobile.sensitivity;
    }

    if (this.touchBrake > 0.01) {
      brake = Math.max(brake, this.touchBrake);
    }
    if (this.touchThrottle !== null) {
      throttle = Math.max(throttle, this.touchThrottle);
    } else if (
      isTouchDevice &&
      this.profile.mobile.autoAccel &&
      this.director.startPhase === 'RACING' &&
      brake < 0.08
    ) {
      throttle = 1;
    }

    // Shift key boosts ERS Overtake while held
    const ersMode: ErsMode =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
        ? 'OVERTAKE'
        : this.playerErsMode;

    const input: ControlInput = {
      throttle,
      brake,
      steer: Math.max(-1, Math.min(1, steer)),
      drsToggle: this.pendingDrsToggle,
      ersMode,
      shiftUp: this.pendingShiftUp,
      shiftDown: this.pendingShiftDown,
    };
    this.pendingDrsToggle = false;
    this.pendingShiftUp = false;
    this.pendingShiftDown = false;
    return input;
  }

  private computeSlipstreamFor(car: VehiclePhysicsState): number {
    let bestTow = 0;
    for (const other of this.cars) {
      if (other.id === car.id || other.inPitLane) continue;
      const ds = shortestDeltaS(car.trackS, other.trackS, this.spline.totalLength);
      if (ds > 4 && ds < 42 && Math.abs(other.lateralOffset - car.lateralOffset) < 2.6) {
        const tow = (1 - (ds - 4) / 38) * (1 - Math.abs(other.lateralOffset - car.lateralOffset) / 2.6);
        if (tow > bestTow) bestTow = tow;
      }
    }
    return bestTow;
  }

  private handleSessionFinished(): void {
    this.triggerHaptic(55, performance.now());
    this.setScreen('gameover');
    this.audio.setPaused(true);

    // Save best lap record
    const playerTiming = this.director.getPlayerTiming();
    const updated = { ...this.profile };
    let changed = false;
    if (this.director.startPhase === 'FINISHED') {
      updated.results = {...updated.results, [this.activeConfig.circuitId]: {
        stage:this.activeConfig.stage, position:this.director.getPlayerStanding()?.position ?? 1,
        date:new Date().toISOString()
      }};
      changed = true;
    }

    if (playerTiming?.bestLapTime) {
      const prevBest = updated.trackRecords[this.activeConfig.circuitId];
      if (!prevBest || playerTiming.bestLapTime < prevBest) {
        updated.trackRecords = {
          ...updated.trackRecords,
          [this.activeConfig.circuitId]: playerTiming.bestLapTime,
        };
        changed = true;
      }
    }

    // Update Championship points if in Championship or Sprint/Feature race
    if (
      this.activeConfig.format === 'CHAMPIONSHIP' &&
      (this.activeConfig.stage === 'FEATURE_RACE' || this.activeConfig.stage === 'SPRINT_RACE')
    ) {
      updated.championship = awardFiaPoints(
        updated.championship,
        this.director.standings,
        this.activeConfig.stage === 'SPRINT_RACE'
      );
      changed = true;
    }

    // Mark scenario complete if target met
    if (this.activeConfig.scenario) {
      const res = this.director.checkScenarioSuccess();
      if (res?.passed && !updated.completedScenarios.includes(this.activeConfig.scenario.id)) {
        updated.completedScenarios = [...updated.completedScenarios, this.activeConfig.scenario.id];
        changed = true;
      }
    }

    if (changed) {
      this.profile = updated;
      savePersistedProfile(this.profile);
      this.onProfileChange(this.profile);
    }

    this.emitHud(true);
  }

  private tick = (): void => {
    if (this.destroyed || this.background || this.contextLost) return;
    const nowMs = performance.now();
    const rawDt = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (this.screen === 'playing') {
      this.stepSimulation(dt, nowMs);
      this.syncVisuals(nowMs, dt);
      this.cameraDirector.updateGameplay(
        this.sceneRenderer.camera,
        this.cars[0],
        this.spline,
        dt,
        this.replayMode
      );
      this.emitHud(false, nowMs);
    } else if (this.screen === 'title') {
      // Live 3D showcase orbit around player F1 car on grid!
      this.cameraDirector.updateTitleShowcase(
        this.sceneRenderer.camera,
        this.cars[0],
        dt,
        window.innerWidth < 768
      );
      this.sceneRenderer.fx.update(
        dt,
        this.sceneRenderer.camera.position,
        this.director.rainIntensity,
        0
      );
    } else if (this.screen === 'gameover' && this.replayMode) {
      this.cameraDirector.updateGameplay(
        this.sceneRenderer.camera,
        this.cars[0],
        this.spline,
        dt,
        true
      );
    }

    this.sceneRenderer.updateEnvironment(dt, nowMs);
    this.sceneRenderer.renderFrame();
    this.scheduleNextFrame();
  };

  private stepSimulation(dt: number, nowMs: number): void {
    const playerInput = this.readPlayerInput();
    const atmo = WEATHER_ATMOSPHERES[this.director.currentWeather];
    const lightsLocked = this.director.startPhase === 'COUNTDOWN';
    const vscActive = this.director.flag === 'VSC';
    const playerDrsGap = this.director.isPlayerWithin1sOfCarAhead();

    // Compute slipstream & AI control intentions ONCE per render frame (instead of 2-8x inside 120Hz loop!)
    const carCount = this.cars.length;
    for (let i = 0; i < carCount; i++) {
      this.cachedSlipstream[i] = this.computeSlipstreamFor(this.cars[i]);
    }
    if (this.cachedAiInputs.length !== carCount) {
      this.cachedAiInputs = new Array(carCount);
    }
    for (let i = 1; i < carCount; i++) {
      const aiCar = this.cars[i];
      const brain = this.aiBrains.get(aiCar.id);
      if (!brain) continue;
      const timing = this.director.timings.get(aiCar.id);
      this.cachedAiInputs[i] = computeAiControl(
        aiCar,
        brain,
        this.cars,
        this.spline,
        this.director.trackWetness,
        timing?.lap ?? 1,
        this.director.totalLaps,
        this.director.mandatoryTwoDryCompounds,
        vscActive,
        dt
      );
    }

    this.physicsAccumulator += dt;
    let subSteps = 0;
    const maxSubSteps = 4; // Prevents spiral-of-death stutter on frame drops

    while (this.physicsAccumulator >= PHYSICS_FIXED_DT && subSteps < maxSubSteps) {
      this.physicsAccumulator -= PHYSICS_FIXED_DT;
      subSteps++;
      this.aiStepParity++;

      // Player car runs at full surgical 120Hz physics
      const player = this.cars[0];
      stepVehiclePhysics(
        player,
        playerInput,
        {
          spline: this.spline,
          trackWetness: this.director.trackWetness,
          ambientTempC: atmo.ambientTempC,
          lightsLocked,
          vscActive,
          drsEnabledGlobal: this.director.drsEnabledGlobal,
          drsGapUnder1s: playerDrsGap,
          slipstreamStrength: this.cachedSlipstream[0],
          setup: this.profile.setup,
          assists: this.profile.assists,
        },
        PHYSICS_FIXED_DT
      );

      // 19 AI cars run at crisp 60Hz (every 2nd 120Hz substep) -> cuts AI CPU cost in HALF!
      if ((this.aiStepParity & 1) === 0) {
        const aiDt = PHYSICS_FIXED_DT * 2;
        for (let i = 1; i < carCount; i++) {
          const aiCar = this.cars[i];
          const aiInput = this.cachedAiInputs[i];
          if (!aiInput) continue;
          stepVehiclePhysics(
            aiCar,
            aiInput,
            {
              spline: this.spline,
              trackWetness: this.director.trackWetness,
              ambientTempC: atmo.ambientTempC,
              lightsLocked,
              vscActive,
              drsEnabledGlobal: this.director.drsEnabledGlobal,
              drsGapUnder1s: true,
              slipstreamStrength: this.cachedSlipstream[i],
              setup: AI_CAR_SETUP,
              assists: AI_ASSISTS,
            },
            aiDt
          );
        }

        // Soft car-to-car wheel-to-wheel separation (at 60Hz)
        for (let i = 0; i < carCount; i++) {
          const a = this.cars[i];
          if (a.inPitLane) continue;
          for (let j = i + 1; j < carCount; j++) {
            const b = this.cars[j];
            if (b.inPitLane) continue;
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const distSq = dx * dx + dz * dz;
            const minDist = 2.35;
            if (distSq > 0.001 && distSq < minDist * minDist) {
              const dist = Math.sqrt(distSq);
              const push = (minDist - dist) * 0.5;
              const nx = dx / dist;
              const nz = dz / dist;
              a.x -= nx * push;
              a.z -= nz * push;
              b.x += nx * push;
              b.z += nz * push;
              a.impactIntensity = Math.min(1, Math.max(a.impactIntensity, 0.65));
              b.impactIntensity = Math.min(1, Math.max(b.impactIntensity, 0.65));
              this.sceneRenderer.fx.emitImpactSparks((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5, 6);
              if (i === 0) {
                this.cameraDirector.addTrauma(0.32);
                this.audio.playImpactThud(0.75);
                this.triggerHaptic(35, nowMs);
              }
            }
          }
        }
      }
    }
    if (this.physicsAccumulator > PHYSICS_FIXED_DT * 2) {
      this.physicsAccumulator = 0;
    }

    // FIA Race Director Step
    const dirRes = this.director.step(this.cars, playerInput.throttle, this.spline, dt);

    // Start lights audio pips & Lights Out horn
    if (this.director.redLightsCount > this.prevRedLights) {
      this.audio.playStartLightTone(false);
    }
    this.prevRedLights = this.director.redLightsCount;
    if (dirRes.lightsOutJustHappened) {
      this.audio.playStartLightTone(true);
    }
    if (dirRes.radioBeep) {
      this.audio.playRadioBeep();
    }

    // Dynamic weather transition sync
    if (this.director.rainTriggered && this.director.currentWeather === 'STORM') {
      this.sceneRenderer.updateTrackWetness(this.director.trackWetness);
    }

    // Telemetry & Ghost & 10s Flashback recording
    const pTiming = this.director.getPlayerTiming();
    const lapElapsed = Math.max(0, this.director.sessionTime - (pTiming?.currentLapStartTime ?? 0));
    if (this.director.startPhase === 'RACING') {
      this.telemetry.recordStep(
        this.cars[0],
        this.cars.slice(1),
        lapElapsed,
        this.director.sessionTime,
        dt
      );
      if (dirRes.playerCompletedLap && pTiming?.lastLapTime) {
        this.telemetry.finalizeLap(pTiming.lap - 1, pTiming.lastLapTime);
      this.triggerHaptic(35, nowMs);
      const id = this.activeConfig.circuitId;
      if (pTiming.bestLapTime && pTiming.bestLapTime < (this.profile.trackRecords[id] ?? Infinity)) {
        this.profile = {...this.profile, trackRecords:{...this.profile.trackRecords,[id]:pTiming.bestLapTime}};
        savePersistedProfile(this.profile);
        this.onProfileChange(this.profile);
      }
      }
    }

    // Update Web Audio V6 Turbo Hybrid synth
    const p = this.cars[0];
    if (p.impactIntensity > 0.35) {
      this.audio.playImpactThud(p.impactIntensity);
      this.triggerHaptic(40, nowMs);
    }
    this.audio.update({
      rpm: p.rpm,
      throttle: p.throttleApplied,
      speedKmh: p.speedKmh,
      ersDeploying: p.ersMode === 'OVERTAKE' && p.ersEnergy > 1,
      ersHarvesting: p.ersMode === 'HARVEST' || p.brakeApplied > 0.3,
      slipIntensity: Math.min(1, p.lockupIntensity + p.wheelSpin * 0.6 + Math.max(0, p.slipAngleRad - 0.14) * 3),
      onCurb: p.onCurb,
      offTrack: p.offTrack,
      sparksIntensity: p.sparksIntensity,
      exhaustFlame: p.exhaustFlameIntensity,
      drsActive: p.drsActive,
      shiftCutActive: p.shiftCutTimer > 0,
      downshiftBlipActive: p.downshiftBlipTimer > 0,
      pitCrewActive: dirRes.pitCrewActive,
    });

    if (p.drsActive && !this.drsWasActive) this.triggerHaptic(22, nowMs);
    this.drsWasActive = p.drsActive;
    if (p.onCurb && p.speedKmh > 70) {
      this.triggerHaptic(18, nowMs);
    }

    if (this.director.startPhase === 'FINISHED') {
      this.handleSessionFinished();
    }
  }

  private syncVisuals(nowMs: number, dt: number): void {
    const rainBlink =
      (this.director.trackWetness > 0.22 || this.cars[0].ersMode === 'HARVEST') &&
      Math.floor(nowMs / 160) % 2 === 0;

    this.sceneRenderer.updateStartLights(this.director.redLightsCount);
    this.sceneRenderer.updateMarshalFlag(this.director.flag, nowMs);
    this.sceneRenderer.setPitCrewVisible(this.cars[0].pitRequested || this.cars[0].inPitLane);

    for (const car of this.cars) {
      const rig = this.sceneRenderer.carRigs.get(car.id);
      if (!rig) continue;
      const sample = this.spline.sampleAtS(car.trackS);
      rig.updateVisuals({
        x: car.x,
        y: car.y,
        z: car.z,
        heading: car.heading,
        bankingRad: sample.bankingRad,
        pitchRad: Math.asin(Math.max(-0.5, Math.min(0.5, sample.slope))),
        steerAngle: car.steerAngle,
        wheelRotation: car.wheelRotation,
        frontWheelRotation: car.frontWheelRotation,
        rearWheelRotation: car.rearWheelRotation,
        chassisPitchRad: car.chassisPitchRad,
        chassisRollRad: car.chassisRollRad,
        chassisHeaveM: car.chassisHeaveM,
        exhaustFlameIntensity: car.exhaustFlameIntensity,
        lateralG: car.lateralG,
        longitudinalG: car.longitudinalG,
        drsActive: car.drsActive,
        brakeTempC: car.tires.brakeTemp,
        rainLightBlink: rainBlink,
        compound: car.tires.compound,
        gear: car.gear,
        speedKmh: car.speedKmh,
        rpm: car.rpm,
        ersPct: car.ersEnergy,
        deltaSec: this.telemetry.liveDeltaSeconds,
        nowMs,
        cockpitPov:
          car.id === 'player' &&
          this.screen === 'playing' &&
          !this.replayMode &&
          this.cameraDirector.mode === 'COCKPIT',
        textures: this.sceneRenderer.textures,
      });

      // Emit AAA shader-driven multi-layered vehicle FX
      const fwdX = Math.sin(car.heading);
      const fwdZ = Math.cos(car.heading);
      const isPlayerCar = car.id === 'player';

      // 1. Incandescent Titanium Skid-Block Spark Showers + Barrier Scrape + 5G Carbon Brake Dust Micro-Sparks
      if (car.sparksIntensity > 0.14 && Math.random() < Math.min(1, car.sparksIntensity * 1.15)) {
        const sparkCount = isPlayerCar
          ? Math.max(4, Math.round(4 + car.sparksIntensity * 8))
          : Math.max(2, Math.round(1 + car.sparksIntensity * 3));
        this.sceneRenderer.fx.emitSparks(
          car.x,
          car.y,
          car.z,
          fwdX,
          fwdZ,
          car.speedMs,
          sparkCount,
          car.sparksIntensity
        );
      }
      if (car.impactIntensity > 0.42 && Math.random() < 0.78) {
        this.sceneRenderer.fx.emitImpactSparks(car.x, car.y, car.z, isPlayerCar ? 10 : 4);
      }
      if (
        isPlayerCar &&
        car.brakeApplied > 0.72 &&
        car.tires.brakeTemp > 760 &&
        car.speedKmh > 120 &&
        Math.random() < 0.65
      ) {
        this.sceneRenderer.fx.emitBrakeDustSparks(car.x, car.y, car.z, fwdX, fwdZ, car.speedMs);
      }

      // 2. Volumetric Front-Wheel Brake Lockup Smoke + Persistent Front Rubber Skidmarks
      if (car.lockupIntensity > 0.24 && car.speedKmh > 28) {
        if (Math.random() < 0.86) {
          this.sceneRenderer.fx.emitWheelSmoke(
            car.x,
            car.y,
            car.z,
            fwdX,
            fwdZ,
            true,
            car.lockupIntensity,
            car.speedMs
          );
        }
        if (!car.offTrack) {
          this.sceneRenderer.fx.emitSkidMarks(car.x, car.y, car.z, car.heading, fwdX, fwdZ, true, car.speedMs);
        }
      }

      // 3. Volumetric Rear-Wheel Launch/Exit Wheelspin Smoke & High-Slip Drift + Persistent Rear Skidmarks
      const rearSlip = Math.max(
        car.wheelSpin,
        car.slipAngleRad > 0.15 && car.speedKmh > 52 ? car.slipAngleRad * 2.6 : 0
      );
      if (rearSlip > 0.30) {
        if (Math.random() < 0.80) {
          this.sceneRenderer.fx.emitWheelSmoke(
            car.x,
            car.y,
            car.z,
            fwdX,
            fwdZ,
            false,
            rearSlip,
            car.speedMs
          );
        }
        if (!car.offTrack && car.speedMs > 4) {
          this.sceneRenderer.fx.emitSkidMarks(car.x, car.y, car.z, car.heading, fwdX, fwdZ, false, car.speedMs);
        }
      }

      // 4. Continuous World-Space Curved 3D Rear Wingtip Condensation Vortex Ribbons (DRS closed + high aero load!)
      const humidBonus =
        this.director.trackWetness > 0.15
          ? 0.42
          : this.director.currentWeather === 'NIGHT'
            ? 0.28
            : this.director.currentWeather === 'SUNSET'
              ? 0.14
              : 0.0;
      const vortexStrength =
        !car.drsActive && car.speedKmh > 195
          ? Math.min(1, ((car.speedKmh - 190) / 115) * 0.68 + humidBonus + car.lateralG * 0.14)
          : 0;
      if (isPlayerCar || vortexStrength > 0.25) {
        this.sceneRenderer.fx.updateWingtipVortexRibbon(
          car.id,
          isPlayerCar,
          car.x,
          car.y,
          car.z,
          fwdX,
          fwdZ,
          vortexStrength,
          dt
        );
      }

      // 5. Volumetric Off-Track Gravel / Grass Dust Plumes
      if (car.offTrack && car.speedKmh > 22 && Math.random() < 0.78) {
        this.sceneRenderer.fx.emitOffTrackDust(car.x, car.y, car.z, fwdX, fwdZ, car.speedMs);
      }

      // 6. Dramatic Multi-Layered Volumetric Wet Rooster-Tail Spray Curtains
      if (this.director.trackWetness > 0.22 && car.speedKmh > 48) {
        const sprayChance = isPlayerCar
          ? Math.min(1, 0.72 + this.director.trackWetness * 0.4)
          : Math.min(0.85, this.director.trackWetness * 0.85);
        if (Math.random() < sprayChance) {
          this.sceneRenderer.fx.emitWetSpray(
            car.x,
            car.y,
            car.z,
            fwdX,
            fwdZ,
            car.speedMs,
            this.director.trackWetness,
            isPlayerCar
          );
        }
      }

      // 7. Dynamic Player Under-Car / Rear Diffuser Bounce PointLight (sparks + exhaust flash + FIA rain LED reflection!)
      if (isPlayerCar) {
        const isDarkOrStorm =
          this.director.currentWeather === 'NIGHT' ||
          this.director.currentWeather === 'STORM' ||
          this.director.currentWeather === 'SUNSET';
        this.sceneRenderer.fx.updateDynamicUnderCarLight(
          car.x,
          car.y,
          car.z,
          fwdX,
          fwdZ,
          car.sparksIntensity,
          car.exhaustFlameIntensity,
          rainBlink,
          this.director.trackWetness,
          isDarkOrStorm,
          dt
        );
      }
    }

    // Ghost Car pose in Time Trial
    if (this.sceneRenderer.ghostRig) {
      const pTiming = this.director.getPlayerTiming();
      const lapElapsed = Math.max(0, this.director.sessionTime - (pTiming?.currentLapStartTime ?? 0));
      const ghostPose = this.telemetry.getGhostPoseAtTime(lapElapsed);
      this.sceneRenderer.ghostRig.root.visible = ghostPose.valid && this.screen === 'playing';
      if (ghostPose.valid) {
        this.sceneRenderer.ghostRig.updateVisuals({
          x: ghostPose.x,
          y: ghostPose.y,
          z: ghostPose.z,
          heading: ghostPose.heading,
          bankingRad: 0,
          pitchRad: 0,
          steerAngle: 0,
          wheelRotation: nowMs * 0.02,
          drsActive: false,
          brakeTempC: 200,
          rainLightBlink: false,
          compound: 'SOFT',
          textures: this.sceneRenderer.textures,
        });
      }
    }

    this.sceneRenderer.updateSunShadowAnchor(this.cars[0]);
    this.sceneRenderer.fx.update(
      dt,
      this.sceneRenderer.camera.position,
      this.director.rainIntensity,
      this.cars[0].speedMs
    );
  }

  private emitHud(force: boolean, nowMs = performance.now()): void {
    if (!force && nowMs - this.lastHudEmitMs < 66) return; // Smooth ~15Hz HUD throttle
    this.lastHudEmitMs = nowMs;

    const player = this.cars[0];
    const pTiming = this.director.getPlayerTiming();
    const pStanding = this.director.getPlayerStanding();
    const b = this.spline.bounds;
    const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ, 1) * 1.14;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;

    const minimapCars: MinimapCarDot[] = this.cars.map((c) => {
      const drv = this.drivers.find((d) => d.id === c.id);
      return {
        id: c.id,
        nx: (c.x - cx) / span + 0.5,
        ny: (c.z - cz) / span + 0.5,
        color: drv?.primaryColor ?? '#ffffff',
        isPlayer: c.id === 'player',
      };
    });

    this.onHudUpdate({
      screen: this.screen,
      format: this.director.format,
      stage: this.director.stage,
      circuitId: this.director.circuitId,
      weather: this.director.currentWeather,
      startPhase: this.director.startPhase,
      redLightsCount: this.director.redLightsCount,
      flag: this.director.flag,
      speedKmh: Math.round(player.speedKmh),
      gear: player.gear,
      rpm: Math.round(player.rpm),
      throttle: player.throttleApplied,
      brake: player.brakeApplied,
      ersEnergy: Math.round(player.ersEnergy),
      ersMode: player.ersMode,
      drsAvailable: player.drsAvailable,
      drsActive: player.drsActive,
      slipstream: player.slipstreamStrength,
      fuelKg: Number(player.fuelKg.toFixed(1)),
      tireCompound: player.tires.compound,
      tireWear: Math.round(player.tires.wear),
      tireTempC: Math.round(player.tires.surfaceTemp),
      tireThermalStatus: player.tires.thermalStatus,
      brakeTempC: Math.round(player.tires.brakeTemp),
      trackWetness: this.director.trackWetness,
      position: pStanding?.position ?? 1,
      totalDrivers: this.drivers.length,
      lap: Math.min(this.director.totalLaps, pTiming?.lap ?? 1),
      totalLaps: this.director.totalLaps,
      currentLapTimeSec:
        this.director.startPhase === 'COUNTDOWN'
          ? 0
          : Math.max(0, this.director.sessionTime - (pTiming?.currentLapStartTime ?? 0)),
      bestLapTimeSec: pTiming?.bestLapTime ?? null,
      lastLapTimeSec: pTiming?.lastLapTime ?? null,
      liveDeltaSec: this.telemetry.liveDeltaSeconds,
      sectorStatuses: pTiming ? [...pTiming.sectorStatuses] : ['NONE', 'NONE', 'NONE'],
      penaltySeconds: pTiming?.penaltySeconds ?? 0,
      trackLimitWarnings: pTiming?.trackLimitWarnings ?? 0,
      inPitLane: player.inPitLane,
      pitRequested: player.pitRequested,
      pitStopTimer: player.pitStopTimer,
      nextPitCompound: player.nextPitCompound,
      usedDryCompounds: [...player.tires.usedDryCompounds],
      mandatoryTwoDry: this.director.mandatoryTwoDryCompounds,
      cameraMode: this.cameraDirector.mode,
      cameraLabel: CAMERA_LABELS[this.cameraDirector.mode],
      muted: this.audio.isMuted(),
      replayMode: this.replayMode,
      flashbackSecondsAvailable: this.telemetry.getAvailableFlashbackSeconds(),
      standings: this.director.standings,
      radioMessages: [...this.director.radioMessages],
      minimapPoints: this.minimapPath,
      minimapCars,
      telemetryBestLap: this.telemetry.bestLap,
      telemetryLastLap: this.telemetry.lastCompletedLap,
      scenarioOutcome: this.director.checkScenarioSuccess(),
    });
  }

  private triggerHaptic(ms: number, nowMs: number): void {
    if (!this.profile.mobile.hapticsEnabled) return;
    if (nowMs - this.lastHapticMs < 180) return;
    this.lastHapticMs = nowMs;
    if (this.onImpact) { this.onImpact(ms); return; }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore on unsupported browsers
      }
    }
  }

  private scheduleNextFrame(): void {
    if (this.destroyed || this.background || this.contextLost) return;
    if (this.sceneRenderer.isSoftwareGl) {
      this.sceneRenderer.afterDraw(this.tick, (id) => {
        this.frameId = id;
      });
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) &&
      this.screen === 'playing'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;
    this.keys.add(e.code);

    if (this.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      const activeTag = document.activeElement?.tagName;
      if (activeTag !== 'INPUT' && activeTag !== 'TEXTAREA' && activeTag !== 'SELECT') {
        e.preventDefault();
        this.startSession(this.activeConfig);
      }
      return;
    }

    if (this.screen === 'playing') {
      if (e.code === 'Space') this.pendingDrsToggle = true;
      else if (e.code === 'KeyE') this.pendingShiftUp = true;
      else if (e.code === 'KeyQ') this.pendingShiftDown = true;
      else if (e.code === 'KeyC') this.cycleCamera();
      else if (e.code === 'KeyB') this.requestPitStop();
      else if (e.code === 'KeyR') this.triggerFlashback();
      else if (e.code === 'KeyM') this.toggleMute();
      else if (e.code === 'KeyP' || e.code === 'Escape') this.pause();
    } else if (this.screen === 'paused') {
      if (e.code === 'KeyP' || e.code === 'Escape') this.resume();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.pendingDrsToggle = this.pendingShiftDown = this.pendingShiftUp = false;
    this.gyroSteer = 0;
    this.keys.clear();
    this.touchSteer = 0;
    this.touchBrake = 0;
    this.touchThrottle = null;
  };

  private handleResize = (): void => {
    this.sceneRenderer.resize();
  };

  private handleOrientation = (e: DeviceOrientationEvent): void => {
    if (this.profile.mobile.steerMode !== 'GYRO') return;
    const isLandscape = window.innerWidth > window.innerHeight;
    const tiltDeg = isLandscape ? (e.beta ?? 0) : (e.gamma ?? 0);
    const normalized = Math.max(-1, Math.min(1, tiltDeg / 28));
    this.gyroSteer = Math.abs(normalized) < 0.06 ? 0 : normalized;
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('deviceorientation', this.handleOrientation);
  }

  public dispose(): void {
    this.destroyed = true;
    const canvas = this.sceneRenderer.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.lose);
    canvas.removeEventListener('webglcontextrestored', this.restore);
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('deviceorientation', this.handleOrientation);
    this.audio.dispose();
    this.sceneRenderer.dispose();
  }
}
