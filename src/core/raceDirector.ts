import {
  CIRCUIT_BLUEPRINTS,
  CIRCUIT_ORDER,
  CircuitId,
  RACE_SCENARIOS,
  RaceScenario,
  WeatherPresetId,
} from './circuitBlueprints';
import { DriverProfile } from './aiDrivers';
import { TIRE_COMPOUNDS, TireCompound, fitNewTires } from './tireAndThermal';
import { TrackSpline, shortestDeltaS } from './trackSpline';
import { VehiclePhysicsState } from './vehiclePhysics';

export type GameFormat =
  | 'GRAND_PRIX'
  | 'SPRINT'
  | 'CHAMPIONSHIP'
  | 'TIME_TRIAL'
  | 'SCENARIO';

export type SessionStage =
  | 'PRACTICE'
  | 'Q1'
  | 'Q2'
  | 'Q3'
  | 'SPRINT_SHOOTOUT'
  | 'SPRINT_RACE'
  | 'FEATURE_RACE'
  | 'TIME_TRIAL'
  | 'SCENARIO_RACE';

export type FiaFlag = 'GREEN' | 'YELLOW' | 'BLUE' | 'VSC' | 'CHEQUERED';
export type SectorStatus = 'NONE' | 'YELLOW' | 'GREEN' | 'PURPLE';

export interface DriverTimingState {
  id: string;
  code: string;
  name: string;
  team: string;
  teamColor: string;
  number: number;
  isPlayer: boolean;
  lap: number;
  totalProgressM: number;
  lastS: number;
  currentLapStartTime: number;
  sectorStartTime: number;
  lastSector: 0 | 1 | 2;
  sectorTimes: [number | null, number | null, number | null];
  bestSectorTimes: [number | null, number | null, number | null];
  sectorStatuses: [SectorStatus, SectorStatus, SectorStatus];
  lastLapTime: number | null;
  bestLapTime: number | null;
  penaltySeconds: number;
  trackLimitWarnings: number;
  offTrackCooldown: number;
  pitStopsCount: number;
  finished: boolean;
  finishTime: number | null;
  eliminatedInQuali: boolean;
  compound: TireCompound;
  inPit: boolean;
}

export interface StandingEntry {
  position: number;
  driverId: string;
  code: string;
  name: string;
  team: string;
  teamColor: string;
  number: number;
  isPlayer: boolean;
  lap: number;
  gapToLeaderSec: number;
  intervalSec: number;
  bestLapTime: number | null;
  lastLapTime: number | null;
  compound: TireCompound;
  pitStops: number;
  penaltySeconds: number;
  inPit: boolean;
  hasFastestLap: boolean;
  eliminated: boolean;
  finished: boolean;
}

export interface RadioMessage {
  id: number;
  sender: string;
  text: string;
  tone: 'INFO' | 'WARNING' | 'ALERT' | 'PURPLE';
  expiresAt: number;
}

export interface ChampionshipState {
  seasonRoundIndex: number; // 0..4 across CIRCUIT_ORDER
  completedRounds: number;
  driverPoints: Record<string, number>;
  constructorPoints: Record<string, number>;
}

export const FIA_RACE_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const FIA_SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1];

export function createInitialChampionship(): ChampionshipState {
  return {
    seasonRoundIndex: 0,
    completedRounds: 0,
    driverPoints: {},
    constructorPoints: {},
  };
}

export function awardFiaPoints(
  champ: ChampionshipState,
  standings: StandingEntry[],
  isSprint: boolean
): ChampionshipState {
  const table = isSprint ? FIA_SPRINT_POINTS : FIA_RACE_POINTS;
  const driverPoints = { ...champ.driverPoints };
  const constructorPoints = { ...champ.constructorPoints };

  for (const row of standings) {
    let pts = table[row.position - 1] ?? 0;
    // +1 Fastest Lap point in Feature Race when finishing inside Top 10
    if (!isSprint && row.hasFastestLap && row.position <= 10) {
      pts += 1;
    }
    driverPoints[row.driverId] = (driverPoints[row.driverId] ?? 0) + pts;
    constructorPoints[row.team] = (constructorPoints[row.team] ?? 0) + pts;
  }

  const nextRound = isSprint
    ? champ.seasonRoundIndex
    : (champ.seasonRoundIndex + 1) % CIRCUIT_ORDER.length;

  return {
    seasonRoundIndex: nextRound,
    completedRounds: isSprint ? champ.completedRounds : champ.completedRounds + 1,
    driverPoints,
    constructorPoints,
  };
}

export function getQualifyingEliminationCutoff(stage: SessionStage): number {
  if (stage === 'Q1') return 15; // Bottom 5 eliminated (P16-P20)
  if (stage === 'Q2') return 10; // Bottom 5 eliminated (P11-P15)
  if (stage === 'SPRINT_SHOOTOUT') return 10;
  return 20;
}

export class RaceDirector {
  public format: GameFormat;
  public stage: SessionStage;
  public circuitId: CircuitId;
  public totalLaps: number;
  public sessionTime: number = 0;
  public sessionTimeLimit: number | null = null; // For Practice/Quali
  public startPhase: 'COUNTDOWN' | 'RACING' | 'FINISHED' = 'COUNTDOWN';
  public redLightsCount: number = 0; // 0..5
  public lightsTimer: number = 0;
  public lightsHoldDuration: number = 1.1;
  public jumpStartChecked: boolean = false;
  public flag: FiaFlag = 'GREEN';
  public vscTimer: number = 0;
  public yellowTimer: number = 0;
  public drsEnabledGlobal: boolean = false;
  public mandatoryTwoDryCompounds: boolean = false;
  public dynamicWeatherEnabled: boolean = false;
  public currentWeather: WeatherPresetId = 'SUNNY';
  public targetWetness: number = 0;
  public trackWetness: number = 0;
  public rainIntensity: number = 0;
  public rainTriggered: boolean = false;

  public overallBestSectors: [number | null, number | null, number | null] = [null, null, null];
  public overallFastestLap: { driverId: string; time: number } | null = null;
  public timings: Map<string, DriverTimingState> = new Map();
  public standings: StandingEntry[] = [];
  public radioMessages: RadioMessage[] = [];
  private radioCounter = 1;
  public scenario: RaceScenario | null = null;

  constructor(
    format: GameFormat,
    stage: SessionStage,
    circuitId: CircuitId,
    weather: WeatherPresetId,
    drivers: DriverProfile[],
    cars: VehiclePhysicsState[],
    scenario?: RaceScenario | null
  ) {
    this.format = format;
    this.stage = stage;
    this.circuitId = circuitId;
    this.scenario = scenario ?? null;
    const bp = CIRCUIT_BLUEPRINTS[circuitId];

    if (scenario) {
      this.totalLaps = scenario.laps;
    } else if (stage === 'FEATURE_RACE') {
      this.totalLaps = bp.lapsRace;
    } else if (stage === 'SPRINT_RACE') {
      this.totalLaps = bp.lapsSprint;
    } else if (stage === 'Q1' || stage === 'Q2' || stage === 'Q3' || stage === 'SPRINT_SHOOTOUT') {
      this.totalLaps = 2; // Out/flying hotlap format (2 timed laps max for crisp pacing)
      this.sessionTimeLimit = 180;
    } else if (stage === 'PRACTICE') {
      this.totalLaps = 99;
      this.sessionTimeLimit = 300;
    } else {
      this.totalLaps = 99; // Time Trial unlimited laps
    }

    const isStandingStart =
      stage === 'FEATURE_RACE' || stage === 'SPRINT_RACE' || stage === 'SCENARIO_RACE';
    this.startPhase = isStandingStart ? 'COUNTDOWN' : 'RACING';
    this.lightsHoldDuration = 0.75 + ((circuitId.charCodeAt(0) % 7) * 0.12);
    this.mandatoryTwoDryCompounds = stage === 'FEATURE_RACE';
    this.drsEnabledGlobal = !isStandingStart;

    this.currentWeather = weather;
    this.targetWetness = weather === 'STORM' ? 0.88 : 0;
    this.trackWetness = this.targetWetness;
    this.rainIntensity = weather === 'STORM' ? 0.85 : 0;
    this.dynamicWeatherEnabled =
      stage === 'FEATURE_RACE' && bp.dynamicRainChance >= 0.35 ||
      Boolean(scenario?.dynamicRain);

    for (let i = 0; i < drivers.length; i++) {
      const drv = drivers[i];
      const car = cars[i];
      this.timings.set(drv.id, {
        id: drv.id,
        code: drv.code,
        name: drv.name,
        team: drv.team,
        teamColor: drv.primaryColor,
        number: drv.number,
        isPlayer: Boolean(drv.isPlayer),
        lap: 1,
        totalProgressM: -i * 8,
        lastS: car.trackS,
        currentLapStartTime: 0,
        sectorStartTime: 0,
        lastSector: 0,
        sectorTimes: [null, null, null],
        bestSectorTimes: [null, null, null],
        sectorStatuses: ['NONE', 'NONE', 'NONE'],
        lastLapTime: null,
        bestLapTime: null,
        penaltySeconds: 0,
        trackLimitWarnings: 0,
        offTrackCooldown: 0,
        pitStopsCount: 0,
        finished: false,
        finishTime: null,
        eliminatedInQuali: false,
        compound: car.tires.compound,
        inPit: false,
      });
    }

    this.recomputeStandings(cars);
    this.pushRadio(
      'RACE ENGINEER',
      isStandingStart
        ? 'Giữ vòng tua ở vùng xanh, chờ 5 đèn đỏ tắt!'
        : stage === 'TIME_TRIAL'
          ? 'Time Trial sẵn sàng — bám sát Ghost Car để cải thiện Delta.'
          : `${stage} bắt đầu — đẩy tối đa để lập vòng chạy nhanh nhất.`,
      'INFO'
    );
  }

  public pushRadio(sender: string, text: string, tone: RadioMessage['tone']): void {
    this.radioMessages.unshift({
      id: this.radioCounter++,
      sender,
      text,
      tone,
      expiresAt: this.sessionTime + 5.5,
    });
    if (this.radioMessages.length > 4) {
      this.radioMessages.pop();
    }
  }

  public isQualifyingOrPractice(): boolean {
    return (
      this.stage === 'PRACTICE' ||
      this.stage === 'Q1' ||
      this.stage === 'Q2' ||
      this.stage === 'Q3' ||
      this.stage === 'SPRINT_SHOOTOUT' ||
      this.stage === 'TIME_TRIAL'
    );
  }

  public step(
    cars: VehiclePhysicsState[],
    playerInputThrottle: number,
    spline: TrackSpline,
    dt: number
  ): {
    lightsOutJustHappened: boolean;
    playerCompletedLap: boolean;
    pitCrewActive: boolean;
    radioBeep: boolean;
  } {
    const prevRadioId = this.radioMessages[0]?.id ?? 0;
    let lightsOutJustHappened = false;
    let playerCompletedLap = false;
    let pitCrewActive = false;

    this.sessionTime += dt;

    // Expire old radio messages
    while (
      this.radioMessages.length > 0 &&
      this.radioMessages[this.radioMessages.length - 1].expiresAt < this.sessionTime
    ) {
      this.radioMessages.pop();
    }

    // 1. 5 Red Lights Start Sequence
    if (this.startPhase === 'COUNTDOWN') {
      this.lightsTimer += dt;
      const lit = Math.min(5, Math.floor(this.lightsTimer / 0.85));
      this.redLightsCount = lit;

      // Jump-start check: revving 100% max throttle right before lights out risks jump start warning,
      // or we check clean launch reaction
      if (this.lightsTimer >= 5 * 0.85 + this.lightsHoldDuration) {
        this.redLightsCount = 0;
        this.startPhase = 'RACING';
        lightsOutJustHappened = true;
        // Launch quality feedback
        if (playerInputThrottle > 0.96) {
          this.pushRadio('RACE ENGINEER', 'Xuất phát quá gắt — cẩn thận trượt bánh Wheelspin!', 'WARNING');
        } else if (playerInputThrottle >= 0.45) {
          this.pushRadio('RACE ENGINEER', 'LIGHTS OUT! Pha đề-pa tuyệt vời!', 'INFO');
        } else {
          this.pushRadio('RACE ENGINEER', 'LIGHTS OUT AND AWAY WE GO!', 'INFO');
        }
        // Reset lap start timers cleanly to Lights Out
        for (const t of this.timings.values()) {
          t.currentLapStartTime = this.sessionTime;
          t.sectorStartTime = this.sessionTime;
        }
      }
      return {
        lightsOutJustHappened,
        playerCompletedLap,
        pitCrewActive,
        radioBeep: (this.radioMessages[0]?.id ?? 0) !== prevRadioId,
      };
    }

    // 2. Dynamic Weather Evolution (mid-race rain shower on dynamic circuits)
    if (this.dynamicWeatherEnabled && !this.rainTriggered) {
      const playerTiming = this.getPlayerTiming();
      if (playerTiming && playerTiming.lap >= Math.max(2, Math.floor(this.totalLaps * 0.5))) {
        this.rainTriggered = true;
        this.currentWeather = 'STORM';
        this.targetWetness = 0.72;
        this.pushRadio(
          'WEATHER RADAR',
          'Mưa đang đổ xuống khu vực Sector 2! Cân nhắc BOX THIS LAP để đổi lốp Inter.',
          'ALERT'
        );
      }
    }
    this.trackWetness += (this.targetWetness - this.trackWetness) * Math.min(1, dt * 0.08);
    this.rainIntensity = Math.max(0, Math.min(1, (this.trackWetness - 0.15) * 1.2));

    // 3. Flags & VSC decay
    if (this.vscTimer > 0) {
      this.vscTimer = Math.max(0, this.vscTimer - dt);
      if (this.vscTimer === 0) {
        this.flag = 'GREEN';
        this.pushRadio('FIA RACE CONTROL', 'VSC ENDING — Cờ Xanh, tiếp tục đua hết tốc lực!', 'INFO');
      }
    } else if (this.yellowTimer > 0) {
      this.yellowTimer = Math.max(0, this.yellowTimer - dt);
      if (this.yellowTimer === 0 && this.flag === 'YELLOW') {
        this.flag = 'GREEN';
      }
    }

    // 4. Per-car Progress, Sectors, Laps, Track Limits, Pit Stops
    for (const car of cars) {
      const timing = this.timings.get(car.id);
      if (!timing) continue;

      timing.compound = car.tires.compound;
      timing.inPit = car.inPitLane;

      if (timing.offTrackCooldown > 0) {
        timing.offTrackCooldown = Math.max(0, timing.offTrackCooldown - dt);
      }

      // Track Limits enforcement for Player (3 warnings -> +5s penalty)
      if (timing.isPlayer && car.offTrack && car.speedKmh > 90 && timing.offTrackCooldown <= 0) {
        timing.trackLimitWarnings += 1;
        timing.offTrackCooldown = 3.5;
        if (timing.trackLimitWarnings <= 3) {
          this.pushRadio(
            'FIA STEWARDS',
            `Cảnh báo cắt cua Track Limits (${timing.trackLimitWarnings}/3).`,
            'WARNING'
          );
        } else {
          timing.penaltySeconds += 5;
          this.pushRadio(
            'FIA STEWARDS',
            `PHẠT +5 GIÂY — Vi phạm giới hạn đường đua (Tổng phạt: +${timing.penaltySeconds}s).`,
            'ALERT'
          );
        }
      }

      // VSC Delta Speeding Warning
      if (timing.isPlayer && this.flag === 'VSC' && car.vscDeltaError > 6 && timing.offTrackCooldown <= 0) {
        timing.offTrackCooldown = 3.0;
        timing.penaltySeconds += 5;
        this.pushRadio('FIA STEWARDS', 'Vượt tốc độ VSC Delta — Phạt +5 giây!', 'ALERT');
      }

      // Pit Lane Entry / Box Stop / Exit Logic
      const tNorm = car.trackS / spline.totalLength;
      const inPitZone = spline.isInPitWindow(tNorm);

      if (car.pitRequested && !car.inPitLane && inPitZone) {
        // Trigger smooth entry into Pit Lane
        car.inPitLane = true;
        car.pitLimiterActive = true;
        if (timing.isPlayer) {
          this.pushRadio('PIT WALL', 'Đã vào làn Pit — Giới hạn tốc độ 80 km/h kích hoạt.', 'INFO');
        }
      }

      if (car.inPitLane) {
        if (car.pitStopTimer > 0) {
          car.pitStopTimer = Math.max(0, car.pitStopTimer - dt);
          if (timing.isPlayer) pitCrewActive = true;
          if (car.pitStopTimer === 0) {
            car.tires = fitNewTires(car.tires, car.nextPitCompound);
            timing.compound = car.tires.compound;
            timing.pitStopsCount += 1;
            car.pitRequested = false;
            if (timing.isPlayer) {
              this.pushRadio(
                'PIT CREW',
                `Thay lốp ${TIRE_COMPOUNDS[car.tires.compound].name} hoàn tất! GO GO GO!`,
                'INFO'
              );
            }
          }
        } else if (car.pitRequested) {
          // Check arrival at Pit Box coordinate
          const boxS = spline.pitLane.boxS * spline.totalLength;
          const distToBox = Math.abs(shortestDeltaS(car.trackS, boxS, spline.totalLength));
          if (distToBox < 14) {
            car.pitStopTimer = 2.2 + ((timing.number % 7) * 0.08); // 2.2s - 2.7s authentic F1 pit stop
            if (timing.isPlayer) {
              pitCrewActive = true;
              this.pushRadio('PIT CREW', `Dừng ô Pit — Đang thay 4 bánh (${car.pitStopTimer.toFixed(1)}s)...`, 'INFO');
            }
          }
        }

        if (!inPitZone && !car.pitRequested && car.pitStopTimer <= 0) {
          car.inPitLane = false;
          car.pitLimiterActive = false;
        }
      }

      // Advance S & detect Sector / Lap crossings
      const deltaS = shortestDeltaS(timing.lastS, car.trackS, spline.totalLength);
      if (deltaS > -50) {
        timing.totalProgressM += Math.max(0, deltaS);
      }

      const sample = spline.sampleAtS(car.trackS);
      const currentSector = sample.sector;

      // Sector transition (0 -> 1 or 1 -> 2)
      if (currentSector !== timing.lastSector) {
        if (
          (timing.lastSector === 0 && currentSector === 1) ||
          (timing.lastSector === 1 && currentSector === 2)
        ) {
          const completedSectorIdx = timing.lastSector;
          const secTime = this.sessionTime - timing.sectorStartTime;
          if (secTime > 3) {
            this.recordSectorTime(timing, completedSectorIdx, secTime);
          }
          timing.sectorStartTime = this.sessionTime;
        }
        timing.lastSector = currentSector;
      }

      // Start/Finish Line Crossing (from end of track > 85% to start < 15%)
      const prevNorm = timing.lastS / spline.totalLength;
      if (prevNorm > 0.85 && tNorm < 0.15 && deltaS > 0) {
        const sec3Time = this.sessionTime - timing.sectorStartTime;
        if (sec3Time > 3) {
          this.recordSectorTime(timing, 2, sec3Time);
        }
        timing.sectorStartTime = this.sessionTime;

        const lapTime = this.sessionTime - timing.currentLapStartTime;
        if (lapTime > 12) {
          timing.lastLapTime = lapTime;
          if (timing.bestLapTime === null || lapTime < timing.bestLapTime) {
            timing.bestLapTime = lapTime;
          }
          if (
            this.overallFastestLap === null ||
            lapTime < this.overallFastestLap.time
          ) {
            this.overallFastestLap = { driverId: timing.id, time: lapTime };
            if (timing.isPlayer) {
              this.pushRadio(
                'RACE ENGINEER',
                `FASTEST LAP! ${formatLapTime(lapTime)} — Vòng chạy nhanh nhất toàn chặng!`,
                'PURPLE'
              );
            }
          }
          if (timing.isPlayer) {
            playerCompletedLap = true;
          }
        }

        timing.currentLapStartTime = this.sessionTime;
        timing.lap += 1;

        // Enable DRS globally from Lap 2 in dry conditions
        if (timing.lap >= 2 && !this.drsEnabledGlobal && this.trackWetness < 0.35) {
          this.drsEnabledGlobal = true;
          if (timing.isPlayer) {
            this.pushRadio('FIA RACE CONTROL', 'DRS ENABLED — Có thể mở cánh gió sau khi cách xe trước < 1.0s.', 'INFO');
          }
        }

        // Check Finish condition
        if (
          !timing.finished &&
          this.stage !== 'PRACTICE' &&
          this.stage !== 'TIME_TRIAL' &&
          timing.lap > this.totalLaps
        ) {
          timing.finished = true;
          timing.finishTime = this.sessionTime + timing.penaltySeconds;

          // FIA Mandatory 2-Compound Dry Rule penalty if Feature Race stayed dry and player never used 2 dry compounds
          if (
            timing.isPlayer &&
            this.mandatoryTwoDryCompounds &&
            this.trackWetness < 0.25 &&
            car.tires.usedDryCompounds.length < 2
          ) {
            timing.penaltySeconds += 20;
            timing.finishTime += 20;
            this.pushRadio(
              'FIA STEWARDS',
              'Phạt +20 giây: Chưa sử dụng đủ 2 hợp chất lốp khô khác nhau theo luật FIA.',
              'ALERT'
            );
          }

          if (timing.isPlayer) {
            this.flag = 'CHEQUERED';
            this.startPhase = 'FINISHED';
          }
        }
      }

      timing.lastS = car.trackS;
    }

    // Trigger occasional Yellow / VSC realism on Feature Race lap 2 if off-track AI incident occurs
    if (
      this.stage === 'FEATURE_RACE' &&
      this.flag === 'GREEN' &&
      this.sessionTime > 48 &&
      this.sessionTime < 50 &&
      this.vscTimer === 0 &&
      Math.floor(this.sessionTime) === 49
    ) {
      // Brief yellow flag sector warning for atmosphere without unfairly disrupting short races
      this.flag = 'YELLOW';
      this.yellowTimer = 5.5;
      this.pushRadio('FIA RACE CONTROL', 'Cờ Vàng Sector 2 — Cẩn thận xe chạy chậm phía trước.', 'WARNING');
    }

    // Session time limit for Qualifying / Practice
    if (
      this.sessionTimeLimit !== null &&
      this.sessionTime >= this.sessionTimeLimit &&
      this.startPhase === 'RACING'
    ) {
      this.flag = 'CHEQUERED';
      this.startPhase = 'FINISHED';
    }

    this.recomputeStandings(cars);

    return {
      lightsOutJustHappened,
      playerCompletedLap,
      pitCrewActive,
      radioBeep: (this.radioMessages[0]?.id ?? 0) !== prevRadioId,
    };
  }

  private recordSectorTime(
    timing: DriverTimingState,
    sectorIdx: 0 | 1 | 2,
    secTime: number
  ): void {
    timing.sectorTimes[sectorIdx] = secTime;
    const prevOverall = this.overallBestSectors[sectorIdx];
    const prevPersonal = timing.bestSectorTimes[sectorIdx];

    if (prevOverall === null || secTime < prevOverall) {
      this.overallBestSectors[sectorIdx] = secTime;
      timing.bestSectorTimes[sectorIdx] = secTime;
      timing.sectorStatuses[sectorIdx] = 'PURPLE';
      if (timing.isPlayer) {
        this.pushRadio(
          'RACE ENGINEER',
          `PURPLE SECTOR ${sectorIdx + 1}! (${secTime.toFixed(3)}s)`,
          'PURPLE'
        );
      }
    } else if (prevPersonal === null || secTime < prevPersonal) {
      timing.bestSectorTimes[sectorIdx] = secTime;
      timing.sectorStatuses[sectorIdx] = 'GREEN';
    } else {
      timing.sectorStatuses[sectorIdx] = 'YELLOW';
    }
  }

  public recomputeStandings(cars: VehiclePhysicsState[]): void {
    const isBestLapMode = this.isQualifyingOrPractice();
    const entries = Array.from(this.timings.values());

    entries.sort((a, b) => {
      if (isBestLapMode) {
        const ta = a.bestLapTime ?? Infinity;
        const tb = b.bestLapTime ?? Infinity;
        if (ta !== tb) return ta - tb;
        return b.totalProgressM - a.totalProgressM;
      }
      if (a.finished && b.finished) {
        return (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity);
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgressM - a.totalProgressM;
    });

    const carSpeedMap = new Map<string, number>();
    for (const c of cars) carSpeedMap.set(c.id, Math.max(35, c.speedMs));

    const leader = entries[0];
    const cutoff = getQualifyingEliminationCutoff(this.stage);

    this.standings = entries.map((t, idx) => {
      const pos = idx + 1;
      const prev = idx > 0 ? entries[idx - 1] : t;
      const speedRef = carSpeedMap.get(t.id) ?? 55;

      let gapToLeaderSec = 0;
      let intervalSec = 0;

      if (isBestLapMode) {
        if (leader.bestLapTime !== null && t.bestLapTime !== null) {
          gapToLeaderSec = Math.max(0, t.bestLapTime - leader.bestLapTime);
          intervalSec =
            prev.bestLapTime !== null ? Math.max(0, t.bestLapTime - prev.bestLapTime) : 0;
        }
      } else {
        gapToLeaderSec = Math.max(
          0,
          (leader.totalProgressM - t.totalProgressM) / speedRef +
            (t.penaltySeconds - leader.penaltySeconds)
        );
        intervalSec = Math.max(0, (prev.totalProgressM - t.totalProgressM) / speedRef);
      }

      return {
        position: pos,
        driverId: t.id,
        code: t.code,
        name: t.name,
        team: t.team,
        teamColor: t.teamColor,
        number: t.number,
        isPlayer: t.isPlayer,
        lap: Math.min(this.totalLaps, t.lap),
        gapToLeaderSec,
        intervalSec,
        bestLapTime: t.bestLapTime,
        lastLapTime: t.lastLapTime,
        compound: t.compound,
        pitStops: t.pitStopsCount,
        penaltySeconds: t.penaltySeconds,
        inPit: t.inPit,
        hasFastestLap: this.overallFastestLap?.driverId === t.id,
        eliminated: isBestLapMode && pos > cutoff,
        finished: t.finished,
      };
    });
  }

  public getPlayerTiming(): DriverTimingState | undefined {
    for (const t of this.timings.values()) {
      if (t.isPlayer) return t;
    }
    return undefined;
  }

  public getPlayerStanding(): StandingEntry | undefined {
    return this.standings.find((s) => s.isPlayer);
  }

  public isPlayerWithin1sOfCarAhead(): boolean {
    if (this.isQualifyingOrPractice()) return true;
    const st = this.getPlayerStanding();
    if (!st || st.position === 1) return false;
    return st.intervalSec <= 1.05;
  }

  public checkScenarioSuccess(): { passed: boolean; summary: string } | null {
    if (!this.scenario) return null;
    const st = this.getPlayerStanding();
    if (!st) return null;
    const passed = st.position <= this.scenario.targetPosition;
    return {
      passed,
      summary: passed
        ? `Hoàn thành xuất sắc! Về đích P${st.position} (Mục tiêu Top ${this.scenario.targetPosition}).`
        : `Về đích P${st.position} — Cần lọt Top ${this.scenario.targetPosition} để vượt thử thách.`,
    };
  }
}

export function formatLapTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '--:--.---';
  const mins = Math.floor(seconds / 60);
  const rem = seconds - mins * 60;
  const secs = Math.floor(rem);
  const ms = Math.floor((rem - secs) * 1000);
  return `${mins}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

export function getScenarioById(id: string): RaceScenario | undefined {
  return RACE_SCENARIOS.find((s) => s.id === id);
}
