export interface AudioTelemetryFrame {
  rpm: number;             // 4200..15000
  throttle: number;        // 0..1
  speedKmh: number;
  ersDeploying: boolean;
  ersHarvesting: boolean;
  slipIntensity: number;   // 0..1
  onCurb: boolean;
  offTrack: boolean;
  sparksIntensity: number; // 0..1
  exhaustFlame: number;    // 0..1
  drsActive: boolean;
  shiftCutActive: boolean;
  downshiftBlipActive: boolean;
  pitCrewActive: boolean;
}

export class V6HybridAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  private mgukOsc: OscillatorNode | null = null;
  private mgukGain: GainNode | null = null;

  private curbOsc: OscillatorNode | null = null;
  private curbGain: GainNode | null = null;

  private tireNoiseGain: GainNode | null = null;
  private windNoiseGain: GainNode | null = null;
  private gravelNoiseGain: GainNode | null = null;
  private sparkNoiseGain: GainNode | null = null;
  private sharedNoiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private started = false;
  private lastPitGunTime = 0;
  private lastExhaustPopTime = 0;
  private lastImpactTime = 0;
  private prevDrsActive = false;

  public unlockAndStart(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.32;
    master.connect(ctx.destination);
    this.masterGain = master;

    // 1. V6 1.6L ICE Core (Dual Sawtooth + Triangle through dynamic Formant Filter)
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'bandpass';
    engineFilter.frequency.value = 650;
    engineFilter.Q.value = 2.4;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
    engineFilter.connect(engineGain);
    engineGain.connect(master);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 180;
    osc1.connect(engineFilter);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 270; // V6 1.5x harmonic fifth
    osc2.connect(engineFilter);

    osc1.start();
    osc2.start();
    this.engineOsc1 = osc1;
    this.engineOsc2 = osc2;
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;

    // 2. High-Frequency Turbocharger Compressor Whine
    const turboOsc = ctx.createOscillator();
    turboOsc.type = 'sine';
    turboOsc.frequency.value = 2600;
    const turboGain = ctx.createGain();
    turboGain.gain.value = 0;
    turboOsc.connect(turboGain);
    turboGain.connect(master);
    turboOsc.start();
    this.turboOsc = turboOsc;
    this.turboGain = turboGain;

    // 3. Electronic MGU-K Hybrid Motor Whine
    const mgukOsc = ctx.createOscillator();
    mgukOsc.type = 'triangle';
    mgukOsc.frequency.value = 900;
    const mgukGain = ctx.createGain();
    mgukGain.gain.value = 0;
    mgukOsc.connect(mgukGain);
    mgukGain.connect(master);
    mgukOsc.start();
    this.mgukOsc = mgukOsc;
    this.mgukGain = mgukGain;

    // 4. Curb Rumble Low-Frequency Pulse
    const curbOsc = ctx.createOscillator();
    curbOsc.type = 'square';
    curbOsc.frequency.value = 54;
    const curbFilter = ctx.createBiquadFilter();
    curbFilter.type = 'lowpass';
    curbFilter.frequency.value = 120;
    const curbGain = ctx.createGain();
    curbGain.gain.value = 0;
    curbOsc.connect(curbFilter);
    curbFilter.connect(curbGain);
    curbGain.connect(master);
    curbOsc.start();
    this.curbOsc = curbOsc;
    this.curbGain = curbGain;

    // 5. Shared Procedural White Noise Buffer for Tire Screech & 300 km/h Wind Rush
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const tireNoise = ctx.createBufferSource();
    tireNoise.buffer = noiseBuffer;
    tireNoise.loop = true;
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 1650;
    tireFilter.Q.value = 5.0;
    const tireGain = ctx.createGain();
    tireGain.gain.value = 0;
    tireNoise.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(master);
    tireNoise.start();
    this.tireNoiseGain = tireGain;

    this.sharedNoiseBuffer = noiseBuffer;

    const windNoise = ctx.createBufferSource();
    windNoise.buffer = noiseBuffer;
    windNoise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'highpass';
    windFilter.frequency.value = 900;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    windNoise.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windNoise.start();
    this.windNoiseGain = windGain;

    // 6. Off-Track Gravel / Turf Rumble
    const gravelNoise = ctx.createBufferSource();
    gravelNoise.buffer = noiseBuffer;
    gravelNoise.loop = true;
    const gravelFilter = ctx.createBiquadFilter();
    gravelFilter.type = 'bandpass';
    gravelFilter.frequency.value = 260;
    gravelFilter.Q.value = 1.4;
    const gravelGain = ctx.createGain();
    gravelGain.gain.value = 0;
    gravelNoise.connect(gravelFilter);
    gravelFilter.connect(gravelGain);
    gravelGain.connect(master);
    gravelNoise.start();
    this.gravelNoiseGain = gravelGain;

    // 7. Titanium Plank Spark Scrape Sizzle
    const sparkNoise = ctx.createBufferSource();
    sparkNoise.buffer = noiseBuffer;
    sparkNoise.loop = true;
    const sparkFilter = ctx.createBiquadFilter();
    sparkFilter.type = 'highpass';
    sparkFilter.frequency.value = 4200;
    const sparkGain = ctx.createGain();
    sparkGain.gain.value = 0;
    sparkNoise.connect(sparkFilter);
    sparkFilter.connect(sparkGain);
    sparkGain.connect(master);
    sparkNoise.start();
    this.sparkNoiseGain = sparkGain;

    this.started = true;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.32, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setPaused(paused: boolean): void {
    if (!this.masterGain || !this.ctx) return;
    this.masterGain.gain.setTargetAtTime(
      paused || this.muted ? 0 : 0.32,
      this.ctx.currentTime,
      0.06
    );
  }

  public update(frame: AudioTelemetryFrame): void {
    if (!this.started || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    // V6 Firing frequency (3 firings per rev -> RPM / 20)
    const baseFreq = Math.max(75, (frame.rpm / 20) * (frame.downshiftBlipActive ? 1.12 : 1.0));
    this.engineOsc1?.frequency.setTargetAtTime(baseFreq, t, 0.025);
    this.engineOsc2?.frequency.setTargetAtTime(baseFreq * 1.5, t, 0.025);

    const formantHz = 380 + (frame.rpm / 15000) * 1950 + frame.throttle * 420;
    this.engineFilter?.frequency.setTargetAtTime(formantHz, t, 0.03);

    const shiftDuck = frame.shiftCutActive ? 0.18 : 1.0;
    const targetEngGain = (0.14 + frame.throttle * 0.22 + (frame.rpm / 15000) * 0.12) * shiftDuck;
    this.engineGain?.gain.setTargetAtTime(targetEngGain, t, 0.02);

    // Turbo whine
    const turboFreq = 2200 + (frame.rpm / 15000) * 3900;
    this.turboOsc?.frequency.setTargetAtTime(turboFreq, t, 0.04);
    this.turboGain?.gain.setTargetAtTime(0.012 + frame.throttle * 0.042, t, 0.04);

    // MGU-K electric whine
    const mgukFreq = 720 + (frame.speedKmh / 340) * 1400;
    this.mgukOsc?.frequency.setTargetAtTime(mgukFreq, t, 0.04);
    const mgukVol = frame.ersDeploying ? 0.065 : frame.ersHarvesting ? 0.045 : 0.008;
    this.mgukGain?.gain.setTargetAtTime(mgukVol, t, 0.05);

    // Curb rumble
    const curbVol = frame.onCurb && frame.speedKmh > 35 ? 0.24 : 0;
    this.curbOsc?.frequency.setTargetAtTime(42 + Math.min(40, frame.speedKmh * 0.16), t, 0.02);
    this.curbGain?.gain.setTargetAtTime(curbVol, t, 0.02);

    // Tire screech
    this.tireNoiseGain?.gain.setTargetAtTime(Math.min(0.22, frame.slipIntensity * 0.24), t, 0.04);

    // High-speed wind rush
    const windVol = Math.max(0, (frame.speedKmh - 140) / 220) * 0.13;
    this.windNoiseGain?.gain.setTargetAtTime(windVol, t, 0.06);

    // Off-track gravel / grass rumble
    const gravelVol = frame.offTrack && frame.speedKmh > 20 ? Math.min(0.28, (frame.speedKmh / 140) * 0.28) : 0;
    this.gravelNoiseGain?.gain.setTargetAtTime(gravelVol, t, 0.04);

    // Titanium underfloor spark sizzle
    const sparkVol = frame.sparksIntensity > 0.15 ? frame.sparksIntensity * 0.095 : 0;
    this.sparkNoiseGain?.gain.setTargetAtTime(sparkVol, t, 0.03);

    // Exhaust backfire pop/crackle on upshift ignition cut, downshift blip & overrun flame
    if (frame.exhaustFlame > 0.65 && t - this.lastExhaustPopTime > 0.12) {
      this.lastExhaustPopTime = t;
      this.playExhaustPop(frame.downshiftBlipActive ? 1.15 : 0.85);
    }

    // DRS Hydraulic Wing Flap Actuation Whoosh
    if (frame.drsActive !== this.prevDrsActive) {
      this.prevDrsActive = frame.drsActive;
      this.playDrsActuation(frame.drsActive);
    }

    // Pneumatic Pit Stop Wheel-Gun Bursts ("zít-zít!")
    if (frame.pitCrewActive && t - this.lastPitGunTime > 0.48) {
      this.lastPitGunTime = t;
      this.playPitWheelGun();
    }
  }

  public playImpactThud(intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    if (t - this.lastImpactTime < 0.16) return;
    this.lastImpactTime = t;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125 + intensity * 45, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.15);
    gain.gain.setValueAtTime(Math.min(0.42, 0.16 + intensity * 0.28), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  private playExhaustPop(strength: number): void {
    if (!this.ctx || !this.masterGain || !this.sharedNoiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.sharedNoiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(420, t);
    filt.frequency.exponentialRampToValueAtTime(140, t + 0.075);
    filt.Q.value = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18 * strength, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    src.connect(filt);
    filt.connect(gain);
    gain.connect(this.masterGain);
    src.start(t, Math.random() * 1.2, 0.09);
  }

  private playDrsActuation(opening: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(opening ? 620 : 1080, t);
    osc.frequency.exponentialRampToValueAtTime(opening ? 1320 : 540, t + 0.09);
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.10);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  public playStartLightTone(isLightsOut: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isLightsOut ? 980 : 440, t);
    gain.gain.setValueAtTime(0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (isLightsOut ? 0.42 : 0.16));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + (isLightsOut ? 0.44 : 0.18));
  }

  public playRadioBeep(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const freqs = [1320, 1760];
    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + idx * 0.075);
      gain.gain.setValueAtTime(0.18, t + idx * 0.075);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.075 + 0.065);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t + idx * 0.075);
      osc.stop(t + idx * 0.075 + 0.07);
    });
  }

  private playPitWheelGun(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1150, t);
    osc.frequency.linearRampToValueAtTime(1920, t + 0.14);
    osc.frequency.linearRampToValueAtTime(840, t + 0.24);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.started = false;
  }
}
