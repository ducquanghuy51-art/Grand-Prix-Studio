import * as THREE from 'three';
import { VehiclePhysicsState } from '../core/vehiclePhysics';
import { TrackSpline } from '../core/trackSpline';

export type CameraMode = 'T_CAM' | 'COCKPIT' | 'CHASE' | 'NOSE' | 'TV_HELI';

export const CAMERA_ORDER: CameraMode[] = [
  'T_CAM',
  'COCKPIT',
  'CHASE',
  'NOSE',
  'TV_HELI',
];

export const CAMERA_LABELS: Record<CameraMode, string> = {
  T_CAM: 'T-Cam Onboard',
  COCKPIT: 'Cockpit Halo POV',
  CHASE: 'Chase Cam',
  NOSE: 'Nose / Front Wing',
  TV_HELI: 'TV Broadcast',
};

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();

export class CameraDirector {
  public mode: CameraMode = 'T_CAM';
  private currentPos = new THREE.Vector3();
  private currentLook = new THREE.Vector3();
  private initialized = false;
  private showcaseAngle = 0.45;
  private trauma = 0;
  private smoothedChaseLat = 0;
  private smoothedChaseDist = 6.2;

  public cycleMode(): CameraMode {
    const idx = CAMERA_ORDER.indexOf(this.mode);
    this.mode = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
    this.initialized = false;
    return this.mode;
  }

  public setMode(mode: CameraMode): void {
    if (this.mode !== mode) {
      this.mode = mode;
      this.initialized = false;
    }
  }

  public addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  public snapToCar(camera: THREE.PerspectiveCamera, car: VehiclePhysicsState): void {
    this.initialized = false;
    this.updateGameplay(camera, car, null, 0.016, false);
  }

  public updateTitleShowcase(
    camera: THREE.PerspectiveCamera,
    car: VehiclePhysicsState,
    dt: number,
    isMobile: boolean
  ): void {
    this.showcaseAngle += dt * 0.22;
    const radius = isMobile ? 7.2 : 6.2;
    const height = isMobile ? 1.95 : 1.56;
    const angle = car.heading + Math.sin(this.showcaseAngle) * 0.55 + 0.54;

    // Frame the hero F1 car slightly right-of-center on desktop so left-side title lockup has open space
    _targetPos.set(
      car.x + Math.sin(angle) * radius,
      car.y + height,
      car.z + Math.cos(angle) * radius
    );

    const lookOffsetRight = isMobile ? 0 : -1.5;
    const camRightX = Math.cos(angle);
    const camRightZ = -Math.sin(angle);
    _targetLook.set(
      car.x + camRightX * lookOffsetRight,
      car.y + 0.54,
      car.z + camRightZ * lookOffsetRight
    );

    if (!this.initialized) {
      this.currentPos.copy(_targetPos);
      this.currentLook.copy(_targetLook);
      this.initialized = true;
    } else {
      const alpha = 1 - Math.exp(-5.0 * dt);
      this.currentPos.lerp(_targetPos, alpha);
      this.currentLook.lerp(_targetLook, alpha);
    }

    camera.position.copy(this.currentPos);
    camera.lookAt(this.currentLook);
    if (Math.abs(camera.fov - 45) > 0.2) {
      camera.fov += (45 - camera.fov) * (1 - Math.exp(-6 * dt));
      camera.updateProjectionMatrix();
    }
  }

  public updateGameplay(
    camera: THREE.PerspectiveCamera,
    car: VehiclePhysicsState,
    spline: TrackSpline | null,
    dt: number,
    isReplay: boolean
  ): void {
    const activeMode: CameraMode = isReplay ? 'TV_HELI' : this.mode;
    _fwd.set(Math.sin(car.heading), 0, Math.cos(car.heading));
    _right.set(Math.cos(car.heading), 0, -Math.sin(car.heading));

    // Curb vibration, high-speed aerodynamic buffet, shift kick & impact trauma
    if (car.onCurb && car.speedKmh > 55) {
      this.trauma = Math.min(0.48, this.trauma + dt * 2.5);
    }
    if (car.offTrack && car.speedKmh > 45) {
      this.trauma = Math.min(0.42, this.trauma + dt * 1.9);
    }
    if (car.impactIntensity > 0.2) {
      this.trauma = Math.min(0.95, Math.max(this.trauma, car.impactIntensity * 0.72));
    }
    this.trauma = Math.max(0, this.trauma - dt * 2.8);

    const now = performance.now();
    const speedRatio = Math.min(1, car.speedKmh / 335);
    const aeroBuffet = car.speedKmh > 265 ? ((car.speedKmh - 265) / 80) * 0.011 : 0;
    const shakeMag = this.trauma * this.trauma * 0.145 + aeroBuffet;
    const shakeX = Math.sin(now * 0.088) * 0.72 * shakeMag;
    const shakeY = Math.cos(now * 0.116) * 0.92 * shakeMag + (car.chassisHeaveM * 0.35);

    // Longitudinal G-force seat surge (+forward under 5G carbon braking, -back under hard acceleration / OVERTAKE)
    const gSurge = Math.max(-0.18, Math.min(0.24, -car.longitudinalG * 0.042));
    const shiftKick = car.shiftCutTimer > 0 ? -0.028 : 0;

    let desiredFov = 62;
    let posDamp = 16;
    let lookDamp = 20;

    const boostKick = (car.drsActive ? 5.8 : 0) + (car.ersMode === 'OVERTAKE' && car.ersEnergy > 2 ? 3.8 : 0);

    if (activeMode === 'T_CAM') {
      // Iconic F1 broadcast T-Cam mounted above the 950mm FIA overhead airbox with subtle G-force surge
      const camZOff = -0.68 + gSurge * 0.25 + shiftKick;
      _targetPos.set(
        car.x + _fwd.x * camZOff,
        car.y + 1.44 + car.chassisHeaveM * 0.65,
        car.z + _fwd.z * camZOff
      );
      _targetLook.set(
        car.x + _fwd.x * 26 - _right.x * car.steerAngle * 2.8,
        car.y + 0.68 - car.chassisPitchRad * 4.5,
        car.z + _fwd.z * 26 - _right.z * car.steerAngle * 2.8
      );
      desiredFov = 64 + speedRatio * 10.5 + boostKick;
      posDamp = 44;
      lookDamp = 34;
    } else if (activeMode === 'COCKPIT') {
      // Authentic driver eye-line inside Halo: surges subtly into seatbelts under 5G braking & leans into apex!
      const eyeForward = 0.06 + gSurge * 0.32 + shiftKick;
      const headLatLean = Math.max(-0.045, Math.min(0.045, -car.chassisRollRad * 1.4));
      _targetPos.set(
        car.x + _fwd.x * eyeForward + _right.x * headLatLean,
        car.y + 0.90 + car.chassisHeaveM * 0.85,
        car.z + _fwd.z * eyeForward + _right.z * headLatLean
      );
      _targetLook.set(
        car.x + _fwd.x * 22 - _right.x * car.steerAngle * 4.2,
        car.y + 0.68 - car.chassisPitchRad * 3.8,
        car.z + _fwd.z * 22 - _right.z * car.steerAngle * 4.2
      );
      desiredFov = 68 + speedRatio * 8.5 + boostKick * 0.8;
      posDamp = 60;
      lookDamp = 42;
    } else if (activeMode === 'CHASE') {
      // Car-frame anchored Chase Cam: ZERO high-speed velocity lag, heroic framing at 330+ km/h!
      const targetDist = 6.15 + speedRatio * 0.72 + Math.max(0, -gSurge) * 1.45 + (car.drsActive ? 0.22 : 0);
      const targetLat = -car.steerAngle * 1.55 - Math.sign(car.yawRate) * Math.min(0.45, car.slipAngleRad) * 2.2;
      const chaseAlpha = this.initialized ? 1 - Math.exp(-9.5 * dt) : 1;
      this.smoothedChaseDist += (targetDist - this.smoothedChaseDist) * chaseAlpha;
      this.smoothedChaseLat += (targetLat - this.smoothedChaseLat) * chaseAlpha;

      _targetPos.set(
        car.x - _fwd.x * this.smoothedChaseDist + _right.x * this.smoothedChaseLat,
        car.y + 1.98 + speedRatio * 0.14,
        car.z - _fwd.z * this.smoothedChaseDist + _right.z * this.smoothedChaseLat
      );
      _targetLook.set(
        car.x + _fwd.x * 14,
        car.y + 0.72,
        car.z + _fwd.z * 14
      );
      desiredFov = 56 + speedRatio * 13.5 + boostKick;
      posDamp = 60;
      lookDamp = 32;
    } else if (activeMode === 'NOSE') {
      // Ultra-low Front Wing camera millimeters above asphalt
      _targetPos.set(
        car.x + _fwd.x * 2.38,
        car.y + 0.36 + car.chassisHeaveM,
        car.z + _fwd.z * 2.38
      );
      _targetLook.set(
        car.x + _fwd.x * 32,
        car.y + 0.34 - car.chassisPitchRad * 4.0,
        car.z + _fwd.z * 32
      );
      desiredFov = 72 + speedRatio * 12 + boostKick;
      posDamp = 60;
      lookDamp = 44;
    } else {
      // TV Broadcast Helicopter / Trackside sweep
      if (spline) {
        const ahead = spline.sampleAtS(car.trackS + 28);
        const sideSign = Math.floor(car.trackS / 180) % 2 === 0 ? 1 : -1;
        _targetPos.set(
          ahead.pos.x + ahead.right.x * (sideSign * 18),
          ahead.pos.y + 11.5,
          ahead.pos.z + ahead.right.z * (sideSign * 18)
        );
      } else {
        _targetPos.set(car.x + 16, car.y + 12, car.z + 16);
      }
      _targetLook.set(car.x, car.y + 0.65, car.z);
      desiredFov = 42;
      posDamp = 5.5;
      lookDamp = 14;
    }

    if (!this.initialized || activeMode === 'COCKPIT' || activeMode === 'NOSE' || activeMode === 'CHASE') {
      this.currentPos.copy(_targetPos);
      this.currentLook.copy(_targetLook);
      this.initialized = true;
    } else {
      this.currentPos.lerp(_targetPos, 1 - Math.exp(-posDamp * dt));
      this.currentLook.lerp(_targetLook, 1 - Math.exp(-lookDamp * dt));
    }

    camera.position.set(
      this.currentPos.x + shakeX,
      this.currentPos.y + shakeY,
      this.currentPos.z
    );
    camera.lookAt(this.currentLook);

    if (Math.abs(camera.fov - desiredFov) > 0.08) {
      camera.fov += (desiredFov - camera.fov) * (1 - Math.exp(-8 * dt));
      camera.updateProjectionMatrix();
    }
  }
}
