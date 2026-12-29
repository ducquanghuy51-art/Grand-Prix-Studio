import * as THREE from 'three';

/**
 * APEX GRAND PRIX 3D — AAA Custom GLSL Vehicle VFX Shader Library
 *
 * Hand-crafted procedural WebGL2 / Three.js ShaderMaterials inspired by
 * F1 24, Gran Turismo 7, and Assetto Corsa Competizione:
 *   1. Incandescent Titanium Skid-Block & Impact Sparks (HDR blackbody tapered hairlines)
 *   2. Volumetric FBM Billowing Clouds (wet rooster-tail curtains, tire lockup smoke, gravel dust)
 *   3. Helical Swirling Rear Wingtip Condensation Vortex Ribbons
 *   4. Fresnel-Softened Supersonic Mach-Diamond Exhaust Plasma Plume
 *   5. Physically Calibrated Blackbody Carbon-Carbon Brake Rotor Shader
 */

// ---------------------------------------------------------------------------
// 1. INCANDESCENT TITANIUM SPARKS (InstancedMesh crossed-ribbon tapered quads)
// ---------------------------------------------------------------------------
export function createTitaniumSparkShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aLife;
      attribute float aHeat;

      varying vec2 vUv;
      varying float vLife;
      varying float vHeat;

      void main() {
        vUv = uv;
        vLife = aLife;
        vHeat = aHeat;

        vec4 worldPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          worldPos = instanceMatrix * worldPos;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;

      varying vec2 vUv;
      varying float vLife;
      varying float vHeat;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        if (vLife <= 0.005) discard;

        // vUv.y = 0.0 (trailing ember tail) -> 1.0 (white-hot leading spark head)
        // vUv.x = 0.0..1.0 across quad width
        float along = vUv.y;
        float across = abs(vUv.x - 0.5) * 2.0;

        // Sharp needle taper at both head and tail (zero boxy corners!)
        float headTaper = smoothstep(1.0, 0.84, along);
        float tailTaper = pow(smoothstep(0.0, 0.72, along), 1.35);
        float envelope = headTaper * tailTaper;

        // Razor-thin incandescent filament core + rich HDR atmospheric bloom halo
        float coreRadius = mix(0.10, 0.38, pow(along, 0.72)) * clamp(vHeat, 0.68, 1.30);
        float core = exp(-pow(across / max(0.045, coreRadius), 2.0) * 3.4);
        float halo = exp(-pow(across, 2.0) * 5.2) * 0.56 * smoothstep(0.06, 0.94, along);

        // Subtle burning titanium shaving micro-flicker along the tail
        float flicker = 0.84 + 0.16 * sin(along * 26.0 - uTime * 58.0 + vHeat * 17.0);
        float intensity = (core * 1.65 + halo) * envelope * flicker;

        // Fade cleanly as spark cools & dies
        float lifeFade = smoothstep(0.0, 0.18, vLife) * (0.48 + 0.52 * vLife);
        float energy = intensity * lifeFade;
        if (energy < 0.015) discard;

        // Physically calibrated Titanium Blackbody color ramp:
        // Deep burnt crimson-orange -> Molten amber-gold -> Blinding incandescent white-yellow
        float temp = clamp(along * 0.92 * vHeat * (0.58 + 0.42 * vLife) + core * 0.36, 0.0, 1.40);
        vec3 deepEmber = vec3(0.96, 0.14, 0.01);
        vec3 moltenGold = vec3(1.00, 0.54, 0.06);
        vec3 whiteHot = vec3(1.00, 0.97, 0.84);

        vec3 col = mix(deepEmber, moltenGold, smoothstep(0.10, 0.58, temp));
        col = mix(col, whiteHot, smoothstep(0.56, 1.02, temp));

        // Strong HDR boost so sparks pop photographically even in midday Monza sun
        float hdrGain = mix(1.45, 3.35, smoothstep(0.42, 1.05, temp));
        gl_FragColor = vec4(col * hdrGain * energy, clamp(energy, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------------------
// 2. VOLUMETRIC FBM CLOUD BILLOWS (Wet Rooster-Tail Spray, Tire Smoke, Dust)
// ---------------------------------------------------------------------------
export interface VolumetricCloudOptions {
  baseColor: string;
  highlightColor: string;
  shadowColor: string;
  isWetSpray?: boolean;
  maxOpacity?: number;
}

export function createVolumetricCloudShaderMaterial(
  options: VolumetricCloudOptions
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBaseColor: { value: new THREE.Color(options.baseColor) },
      uHighlightColor: { value: new THREE.Color(options.highlightColor) },
      uShadowColor: { value: new THREE.Color(options.shadowColor) },
      uIsWetSpray: { value: options.isWetSpray ? 1.0 : 0.0 },
      uMaxOpacity: { value: options.maxOpacity ?? 0.55 },
      uAmbientTint: { value: new THREE.Color('#ffffff') },
    },
    vertexShader: /* glsl */ `
      attribute float aLife;     // 0.0 (spawn) -> 1.0 (dissipated)
      attribute float aSeed;     // 0.0..1.0 random phase & spin
      attribute float aOpacity;  // per-particle density scale

      varying vec2 vUv;
      varying float vLife;
      varying float vSeed;
      varying float vOpacity;
      varying float vCamDist;

      void main() {
        vUv = uv;
        vLife = aLife;
        vSeed = aSeed;
        vOpacity = aOpacity;

        if (aOpacity <= 0.002) {
          vCamDist = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        // Extract world-space center & scale from instanceMatrix, then billboard cleanly to camera!
        vec4 worldCenter = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float scaleX = length(instanceMatrix[0].xyz);
        float scaleY = length(instanceMatrix[1].xyz);

        // Rotate billboard UV smoothly over lifetime for organic curling motion
        float angle = aSeed * 6.283185 + aLife * (aSeed > 0.5 ? 1.35 : -1.35);
        float c = cos(angle);
        float s = sin(angle);
        vec2 localOffset = vec2(
          position.x * c - position.y * s,
          position.x * s + position.y * c
        );
        localOffset.x *= scaleX;
        localOffset.y *= scaleY;

        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 worldPos = worldCenter.xyz + camRight * localOffset.x + camUp * localOffset.y;

        vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
        vCamDist = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uBaseColor;
      uniform vec3 uHighlightColor;
      uniform vec3 uShadowColor;
      uniform float uIsWetSpray;
      uniform float uMaxOpacity;
      uniform vec3 uAmbientTint;

      varying vec2 vUv;
      varying float vLife;
      varying float vSeed;
      varying float vOpacity;
      varying float vCamDist;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.54;
        for (int i = 0; i < 3; i++) {
          v += amp * noise2D(p);
          p = p * 2.08 + vec2(17.1, 31.7);
          amp *= 0.48;
        }
        return v;
      }

      void main() {
        if (vOpacity <= 0.002) discard;

        // AAA Chase-Cam proximity dissolve: never blinds the camera lens right behind the rear wing!
        float camFade = uIsWetSpray > 0.5
          ? smoothstep(2.2, 5.4, vCamDist)
          : smoothstep(1.2, 3.2, vCamDist);
        if (camFade <= 0.01) discard;

        vec2 p = (vUv - 0.5) * 2.0;
        float r2 = dot(p, p);
        if (r2 >= 1.0) discard;

        // Animated curling FBM cloud structure
        float drift = uTime * (uIsWetSpray > 0.5 ? 2.4 : 1.1) + vSeed * 19.3;
        vec2 nUv = vUv * (uIsWetSpray > 0.5 ? 3.8 : 3.2) + vec2(vSeed * 11.7, -drift * 0.35);
        float n1 = fbm(nUv);
        float n2 = fbm(nUv * 1.9 + vec2(n1 * 1.3, drift * 0.25));
        float cloud = mix(n1, n2, 0.52);

        // Soft organic radial feathering — zero flat circle outlines!
        float radial = pow(1.0 - r2, uIsWetSpray > 0.5 ? 1.55 : 1.75);
        float erode = smoothstep(0.18 + vLife * 0.30, 0.85, cloud * 0.86 + radial * 0.58);
        float density = radial * erode;

        // Fast emergence right off tire/diffuser + smooth organic wake dissipation
        float lifeEnv = smoothstep(0.0, 0.06, vLife) * pow(max(0.0, 1.0 - vLife), 1.32);
        float alpha = density * lifeEnv * vOpacity * uMaxOpacity * camFade;
        if (alpha < 0.006) discard;

        // Pseudo-volumetric top-down & backlit rim shading (makes spray & smoke look 3D!)
        float topLight = clamp(vUv.y * 0.65 + cloud * 0.55, 0.0, 1.0);
        float rimScatter = pow(1.0 - radial, 1.6) * cloud * (uIsWetSpray > 0.5 ? 0.85 : 0.42);
        vec3 col = mix(uShadowColor, uBaseColor, smoothstep(0.15, 0.68, topLight));
        col = mix(col, uHighlightColor, clamp(smoothstep(0.55, 0.96, topLight) + rimScatter * 0.55, 0.0, 1.0));
        col *= uAmbientTint;

        // Fine water droplet mist sheen in rain spray
        if (uIsWetSpray > 0.5) {
          float mistGlint = smoothstep(0.68, 0.94, n2) * 0.18;
          col += vec3(0.82, 0.90, 1.0) * mistGlint;
        }

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------------------
// 3. HELICAL SWIRLING WINGTIP CONDENSATION VORTEX RIBBON SHADER
// ---------------------------------------------------------------------------
export function createWingtipVortexRibbonMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTint: { value: new THREE.Color('#eef6ff') },
      uHumidityBoost: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aStrength;

      varying vec2 vUv;
      varying float vStrength;

      void main() {
        vUv = uv;
        vStrength = aStrength;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTint;
      uniform float uHumidityBoost;

      varying vec2 vUv;
      varying float vStrength;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        if (vStrength <= 0.01) discard;

        // vUv.x: 0.0 at rear wingtip -> 1.0 trailing wake dissipation
        // vUv.y: 0.0..1.0 across ribbon width
        float x = vUv.x;
        float yCentered = (vUv.y - 0.5) * 2.0;

        // Helical corkscrew condensation core + secondary wispy spiral
        float helixPhase = x * 24.0 - uTime * 28.0;
        float spiralOffset = sin(helixPhase) * 0.24 * smoothstep(0.04, 0.65, x);
        float dCore = abs(yCentered - spiralOffset);

        // Tight dense core near wingtip expanding into soft misty curls downstream
        float sigma = mix(0.24, 0.62, pow(x, 0.72));
        float gaussian = exp(-pow(dCore / sigma, 2.0) * 3.6);

        // Flowing turbulent mist breakup
        float wisp1 = noise2D(vec2(x * 11.0 - uTime * 9.5, vUv.y * 4.2 + sin(helixPhase) * 0.4));
        float wisp2 = noise2D(vec2(x * 23.0 - uTime * 16.0, vUv.y * 7.5));
        float wisp = mix(0.68, 1.18, wisp1 * 0.65 + wisp2 * 0.35);

        // Smooth tip emergence & natural trailing fade
        float longEnv = smoothstep(0.0, 0.055, x) * pow(max(0.0, 1.0 - x), 1.55);
        float edgeKill = smoothstep(1.0, 0.72, abs(yCentered));

        float alpha = gaussian * wisp * longEnv * edgeKill * vStrength * 0.44 * uHumidityBoost;
        if (alpha < 0.005) discard;

        // Bright denser inner condensation filament + soft silver-white outer mist
        vec3 col = mix(uTint * 0.86, vec3(1.0, 1.0, 1.0), clamp(gaussian * 0.72, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.68));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------------------
// 4. VOLUMETRIC SUPERSONIC MACH-DIAMOND EXHAUST BACKFIRE PLASMA SHADER
// ---------------------------------------------------------------------------
export function createExhaustPlasmaShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;

      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        // Subtle supersonic radial pulsing along the flame plume
        float along = 1.0 - uv.y; // 0 at exhaust nozzle -> 1 at flame tip
        float pulse = sin(along * 22.0 - uTime * 68.0) * 0.06 * along * uIntensity;
        vec3 displaced = position + normal * pulse;

        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);

        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;

      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        if (uIntensity <= 0.02) discard;

        // along: 0.0 at titanium tailpipe bore -> 1.0 at flame tip
        float along = 1.0 - vUv.y;

        // Fresnel edge dissolve eliminates ANY geometric cone silhouette!
        float ndotv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
        float fresnelSoft = pow(clamp(ndotv, 0.0, 1.0), 1.55);

        // High-speed turbulent plasma flow
        float flowT = uTime * 32.0;
        float n1 = noise2D(vec2(vUv.x * 6.0, along * 5.5 - flowT));
        float n2 = noise2D(vec2(vUv.x * 13.0 + 3.1, along * 11.0 - flowT * 1.65));
        float turb = n1 * 0.62 + n2 * 0.38;

        // Supersonic Mach shock-diamond pressure rings near tailpipe
        float machWave = pow(max(0.0, sin(along * 26.0 - uTime * 48.0) * 0.5 + 0.5), 3.2);
        float machDiamonds = machWave * exp(-along * 2.8) * 1.15;

        // Flame length modulated by intensity + ragged turbulent tip
        float flameReach = clamp(0.42 + uIntensity * 0.62, 0.0, 1.05);
        float tipMask = smoothstep(flameReach, flameReach * 0.16, along + (turb - 0.5) * 0.34);
        float nozzleMask = smoothstep(0.0, 0.09, along);

        float energy = (fresnelSoft * (0.68 + turb * 0.65) + machDiamonds * fresnelSoft) * tipMask * nozzleMask * uIntensity;
        if (energy < 0.015) discard;

        // True F1 V6 hydrocarbon combustion palette:
        // Ionized cyan-violet plasma near bore -> white-hot shock diamonds -> fierce orange-amber tongues
        vec3 blueCore = vec3(0.28, 0.58, 1.00);
        vec3 whiteDiamond = vec3(0.96, 0.98, 1.00);
        vec3 amberFlame = vec3(1.00, 0.44, 0.06);
        vec3 crimsonTip = vec3(0.92, 0.14, 0.02);

        vec3 col = mix(blueCore, amberFlame, smoothstep(0.14, 0.52, along));
        col = mix(col, crimsonTip, smoothstep(0.55, 0.92, along));
        col = mix(col, whiteDiamond, clamp(machDiamonds * 0.72 + (1.0 - along) * 0.35 * fresnelSoft, 0.0, 1.0));

        gl_FragColor = vec4(col * 2.15 * energy, clamp(energy * 0.92, 0.0, 0.96));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------------------
// 5. PHYSICALLY CALIBRATED BLACKBODY CARBON-CARBON BRAKE DISC SHADER
// ---------------------------------------------------------------------------
export function createCarbonBrakeDiscShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTempNorm: { value: 0.0 },   // 0.0 (<=380°C cold) -> 1.0 (>=1020°C blinding 5G braking)
      uSpinAngle: { value: 0.0 },  // live wheel spin angle for cooling vanes / drillings
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vNormal;

      void main() {
        vLocalPos = position;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTempNorm;
      uniform float uSpinAngle;

      varying vec3 vLocalPos;
      varying vec3 vNormal;

      void main() {
        // brakeDiscGeo is rotated Z by PI/2, so disc face lives in (y, z) plane, radius ~0.175m
        float r = length(vLocalPos.yz) / 0.175;
        float theta = atan(vLocalPos.z, vLocalPos.y) + uSpinAngle;

        // Inner titanium mounting bell vs outer carbon-carbon swept friction track
        float isTrack = smoothstep(0.44, 0.50, r);
        float outerEdge = smoothstep(1.02, 0.94, r);

        // Ventilated F1 carbon rotor slots & cross-drilled cooling hole pattern
        float vaneFreq = sin(theta * 28.0 + r * 8.0);
        float slotDark = smoothstep(0.74, 0.95, vaneFreq);
        float concentricGrooves = 0.92 + 0.08 * sin(r * 75.0);

        // Cold carbon-carbon & titanium bell base shading
        float lightDiff = 0.45 + 0.55 * abs(vNormal.z * 0.6 + vNormal.y * 0.8);
        vec3 bellCol = vec3(0.24, 0.25, 0.28) * lightDiff;
        vec3 carbonCol = vec3(0.11, 0.12, 0.14) * lightDiff * concentricGrooves * (1.0 - slotDark * 0.28);
        vec3 baseCol = mix(bellCol, carbonCol, isTrack);

        // Swept brake pad thermal profile: hottest right in the center of the swept pad band (r = 0.62..0.90)
        float padBand = smoothstep(0.46, 0.64, r) * smoothstep(1.01, 0.86, r);
        // Cooling ventilation slots stay slightly cooler -> glowing rotor visibly spins!
        float localHeat = uTempNorm * padBand * (1.0 - slotDark * 0.18) * (0.92 + 0.08 * sin(r * 52.0));

        // Physically calibrated Blackbody Radiation ramp:
        // 450°C dark cherry -> 680°C vivid crimson -> 850°C blazing F1 orange -> 1020°C white-hot yellow
        vec3 cherry = vec3(0.68, 0.03, 0.00);
        vec3 scarlet = vec3(1.00, 0.16, 0.01);
        vec3 moltenOrange = vec3(1.00, 0.52, 0.04);
        vec3 whiteHot = vec3(1.00, 0.93, 0.62);

        vec3 thermal = mix(cherry, scarlet, smoothstep(0.08, 0.40, localHeat));
        thermal = mix(thermal, moltenOrange, smoothstep(0.38, 0.74, localHeat));
        thermal = mix(thermal, whiteHot, smoothstep(0.72, 1.00, localHeat));

        float emitStrength = pow(clamp(localHeat, 0.0, 1.0), 1.35) * 3.8 * outerEdge;
        vec3 finalCol = baseCol + thermal * emitStrength;

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------------------
// 6. ANISOTROPIC WET/NIGHT TARMAC BOUNCE REFLECTION POOL SHADER
// ---------------------------------------------------------------------------
export function createTarmacBounceGlowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#ff6611') },
      uIntensity: { value: 0.0 },
      uWetStretch: { value: 0.0 }, // 0 = compact dry bounce, 1 = long wet mirror reflection streak!
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uWetStretch;
      uniform float uTime;

      varying vec2 vUv;

      void main() {
        if (uIntensity <= 0.01) discard;

        // With PlaneGeometry.rotateX(-PI/2): uv.y = 0.0 is forward (+Z, under diffuser) -> 1.0 trailing rearward (-Z)
        float dx = (vUv.x - 0.5) * 2.0;
        float dy = (vUv.y - 0.18);

        // Tighter lateral width & longer longitudinal mirror streak when tarmac is wet!
        float latSpread = mix(0.62, 0.34, uWetStretch);
        float longSpread = mix(0.24, 0.54, uWetStretch);
        float d2 = (dx * dx) / (latSpread * latSpread) + (dy * dy) / (longSpread * longSpread);
        float pool = exp(-d2 * 2.5);

        // Subtle longitudinal asphalt wet-grain shimmer
        float grain = 0.84 + 0.16 * sin(vUv.x * 65.0 + sin(vUv.y * 28.0 - uTime * 24.0) * 1.4);
        float fade = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float alpha = pool * grain * fade * uIntensity;
        if (alpha < 0.008) discard;

        gl_FragColor = vec4(uColor * alpha * 1.55, clamp(alpha, 0.0, 0.85));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
