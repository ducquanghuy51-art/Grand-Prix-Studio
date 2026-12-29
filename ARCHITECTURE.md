# APEX GRAND PRIX 3D — Formula 1 Championship Studio Architecture

## 1. Architectural Philosophy & Strict Decoupling

APEX GRAND PRIX 3D enforces a strict three-tier unidirectional separation so that real-time 120Hz physics and 60–120fps WebGL2 rendering never contend with React reconciliation:

```
┌──────────────────────────────────────────────────────────────────────┐
│  src/core/  (Pure TypeScript, Zero DOM / Three.js / React imports)   │
│  120Hz Physics · Tire/Thermal · 3D Track Splines · FIA Race Director │
│  19 AI Drivers · Telemetry & 10s Flashback Ring Buffer               │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ Mutable Simulation Snapshot (pull)
        ┌───────────────────────┴───────────────────────┐
        ▼                                               ▼
┌───────────────────────────┐           ┌──────────────────────────────┐
│  src/renderers/ + audio/  │           │  src/ui/ (React + Tailwind)  │
│  Three.js WebGL2 PBR      │           │  Throttled 15-20Hz HUD sub   │
│  F1 Car Builder & DRS     │           │  Broadcast Timing Tower      │
│  Procedural 2K Textures   │           │  Carbon Halo / Telemetry Lab │
│  Instanced FX & Weather   │           │  Livery Studio & Pit Wall    │
│  5 Cameras & TV Replay    │           │  Mobile Touch & PWA Controls │
│  Web Audio V6 Hybrid      │           │                              │
└───────────────────────────┘           └──────────────────────────────┘
```

### Hard Invariants
1. **Zero `React.useState` inside `requestAnimationFrame`**: The WebGL renderer and 120Hz fixed-timestep accumulator live inside an isolated engine controller mounted once via `useEffect(..., [])`. High-frequency HUD gauges (RPM LEDs, speed, gear, ERS bar, steering wheel) update via a throttled 15–20Hz subscription snapshot or direct DOM ref mutations.
2. **Pure Core Determinism (`src/core/`)**: Every file under `src/core/` is pure TypeScript with zero browser or Three.js dependencies, allowing deterministic `node:test` verification of aerodynamics, tire thermals, track splines, FIA race rules, and telemetry deltas.
3. **Zero External Assets**: All textures (2K procedural asphalt with rubbered racing line, 3D curbs, carbon fiber weave, Pirelli sidewall rings), sky/lighting (`PMREMGenerator` + `RoomEnvironment`), and audio (V6 1.6L Turbo Hybrid + MGU-K + pneumatic pit guns + radio beeps) are synthesized procedurally at runtime.
4. **Software WebGL Resilience**: Automatically detects software WebGL renderers (`SwiftShader`, `llvmpipe`, `softpipe`, `WARP`) via `WEBGL_debug_renderer_info` to disable shadow maps/antialiasing, cap pixel ratio to `1.0`, and pace frames using a WebGL2 fence sync `afterDraw()` loop without altering scene geometry, content, or physics.
5. **Memory Hygiene**: Every Three.js `BufferGeometry`, `Material`, `Texture`, `RenderTarget`, and `WebGLRenderer`, plus `AudioContext` nodes and `window` listeners, are explicitly disposed on circuit change and unmount.

---

## 2. Directory & Module Blueprint

```
src/
├── core/
│   ├── vehiclePhysics.ts     # 120Hz sub-stepped F1 physics: v² aero downforce/drag, Pacejka-style tire grip, DRS, ERS, slipstream, fuel mass, assists
│   ├── tireAndThermal.ts     # 5 Pirelli compounds (Soft/Med/Hard/Inter/Wet), surface/core temp curves, degradation, aquaplaning
│   ├── trackSpline.ts        # Closed 3D Catmull-Rom circuit spline: elevation, banking, width, curbs, pit lane, DRS zones, sector projection
│   ├── circuitBlueprints.ts  # 5 iconic circuits: Monte Carlo Street, Monza Speed Temple, Ardennes Elevation, Suzuka Technical S, Marina Night
│   ├── raceDirector.ts       # FIA Steward & Session Manager: 5 Red Lights, FP/Q1-Q2-Q3/Sprint/Feature/Championship/TimeTrial/Scenarios, flags, pit stop, penalties
│   ├── aiDrivers.ts          # 19 F1 AI drivers with racing-line spline tracking, slipstream overtaking, DRS deployment, pit strategy & dynamic weather reactions
│   └── telemetryRecorder.ts  # Distance-indexed lap telemetry (speed/throttle/brake/gear/DRS/ERS), Ghost Car interpolation, live delta & 10s Flashback buffer
├── renderers/
│   ├── f1Scene.ts            # Three.js WebGL2 engine: ACESFilmicToneMapping, PMREMGenerator, PCFSoftShadowMap, circuit mesh, floodlights, LED marshal panels
│   ├── f1CarBuilder.ts       # Multi-part procedural F1 car: clearcoat bodywork, multi-element wings, carbon Halo, animated DRS flap, glowing brake discs, rain light, OLED cockpit wheel
│   ├── proceduralTextures.ts # 2K CanvasTexture generator: micro-grain asphalt + rubbered line, red/white curbs, carbon weave, Pirelli sidewall rings, OLED steering canvas
│   ├── fxAndWeather.ts       # Pooled InstancedMesh particle systems: titanium skid-block sparks, lockup tire smoke, slanted rain drops & wet rooster-tail spray
│   └── cameraDirector.ts     # 5 broadcast cameras (T-Cam, Cockpit Halo, Dynamic Chase, Nose Cam, TV Trackside/Helicopter) with speed FOV, curb rumble & TV replay
├── audio/
│   └── v6HybridAudio.ts      # 100% Web Audio API synth: V6 formant engine (4k–15k RPM), turbo whine, MGU-K electric whine, shift cut/blip, tire screech, curb rumble, pit gun & radio beep
├── themes/
│   └── liveryAndWeather.ts   # Full HSL Livery Studio (Metallic/Matte/Carbon + driver #1–99) + 4 atmospheric presets (Sunny, Sunset, Night Floodlights, Storm)
├── ui/
│   ├── PaddockMenu.tsx       # Live 3D showcase Title Screen & Mode/Circuit/Scenario/Championship hub
│   ├── BroadcastHud.tsx      # Authentic F1 TV Timing Tower, Halo RPM/Gear/Speed/ERS/DRS cluster, 2D Minimap, Pit Radio & 5-Red-Lights gantry
│   ├── LiveryAndSetupModal.tsx # Full HSL Livery Studio + Car Setup (Aero/Brake Bias/Suspension) & Driving Assists
│   ├── TelemetryLabModal.tsx # Post-session Results, Qualifying progression, Championship Standings & Speed/Throttle/Brake Telemetry SVG charts
│   ├── MobileControls.tsx    # Touch steering (Buttons / Smooth Wheel Slider / Gyroscope), Auto-Accel & Manual Pedals, DRS/ERS/Box thumb cluster
│   └── PWAInstallButton.tsx  # Native beforeinstallprompt + iOS Safari install modal
└── engine/
    └── raceEngine.ts         # Orchestrates Core 120Hz loop, Three.js Scene, CameraDirector, Web Audio, Keyboard/Gamepad/Touch input & localStorage persistence
```

---

## 3. Simulation & Data Flow

1. **Input Aggregation (`raceEngine.ts`)**: Collects Keyboard (`WASD`/Arrows, `Space` DRS, `Shift` ERS, `Q/E` Gears, `B` Pit, `C` Camera, `R` Flashback, `P`/`Esc` Pause), Gamepad API (analog axes/triggers), and Mobile Touch/Gyro into a normalized `ControlInput` struct.
2. **Fixed-Timestep Physics (120Hz)**: Clamps frame `dt <= 0.05s`, runs `STEP = 1/120` sub-steps through `vehiclePhysics.ts`, `tireAndThermal.ts`, `aiDrivers.ts`, `raceDirector.ts`, and `telemetryRecorder.ts`.
3. **Render & Audio Update**: Syncs 20 car transforms, wheel spin/steering, DRS flap angle, brake disc emissive glow, rain light strobe, OLED cockpit wheel, instanced sparks/smoke/rain/spray, marshal LED boards, and Web Audio V6 parameters with zero per-frame heap allocations.
4. **Throttled HUD Bridge (18Hz)**: Emits a compact `HudSnapshot` to React overlays (`BroadcastHud`) so UI stays sharp and responsive without causing GC or layout thrashing.
