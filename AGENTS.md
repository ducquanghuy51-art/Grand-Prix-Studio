# AGENTS.md — Engineering Discipline & Maintenance Rules

## Mandatory Rules for All Contributors & Agents

1. **Strict Layer Isolation**
   - `src/core/*` MUST remain 100% pure TypeScript. Never import `three`, `react`, or `window`/`document` inside `src/core/`.
   - `src/renderers/*` and `src/audio/*` own Three.js and Web Audio resources. Never import React components into renderers.
   - `src/ui/*` handles presentation and user interaction only. All simulation state mutations go through `RaceEngine` commands.

2. **60–120fps Render Loop Hygiene**
   - **NEVER** call `React.useState` or trigger React re-renders on every `requestAnimationFrame` tick.
   - Throttle HUD snapshot emission to `15–20Hz` (every ~55ms) or update discrete phase transitions immediately.
   - Pre-allocate scratch `THREE.Vector3`, `THREE.Matrix4`, `THREE.Quaternion`, and `THREE.Color` instances outside the render loop (zero per-frame GC allocations).
   - **NEVER** apply CSS `backdrop-filter` / `backdrop-blur` on HUD elements floating over the WebGL canvas.

3. **WebGL Lifecycle & Disposal**
   - Mount `WebGLRenderer` once inside a dedicated empty `<div ref={canvasMountRef} />` sibling to React HUD overlays.
   - Always detect software WebGL (`SwiftShader|llvmpipe|softpipe|Software|Basic Render`) and pace software rendering using WebGL2 `fenceSync` (`afterDraw`) so headless browsers and CPU-only devices stay interactive.
   - Dispose all geometries, materials, textures, render targets, and `renderer.dispose()` on teardown or circuit rebuild.

4. **Procedural Zero-404 Asset Standard**
   - Never link external `.png`, `.jpg`, `.hdr`, `.glb`, `.mp3`, or `.wav` URLs.
   - Generate all track/car textures via `src/renderers/proceduralTextures.ts` (`CanvasTexture` with `SRGBColorSpace` on albedo maps and max anisotropy).
   - Synthesize all engine, turbo, MGU-K, tire, curb, pit gun, and radio audio via `src/audio/v6HybridAudio.ts`.

5. **Verification & Testing Discipline**
   - Every core simulation rule (physics, tire thermals, splines, FIA race director, telemetry/flashback) must be covered by deterministic unit tests under `src/core/core.test.ts` executed via `npx --yes tsx --test src/core/core.test.ts`.
   - Before completing any change, verify TypeScript cleanly with `npm run lint` (`tsc --noEmit`) and production build via `npm run build`.
   - Keep `document.body.dataset.state` synchronized with `'title' | 'playing' | 'paused' | 'gameover'`, support `?autostart=1`, and keep `data-start="true"` on the primary start action.
