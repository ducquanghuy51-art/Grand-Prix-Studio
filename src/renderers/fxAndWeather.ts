import * as THREE from 'three';
import { WeatherPresetId } from '../core/circuitBlueprints';
import {
  createTarmacBounceGlowMaterial,
  createTitaniumSparkShaderMaterial,
  createVolumetricCloudShaderMaterial,
  createWingtipVortexRibbonMaterial,
} from './vfxShaders';

/**
 * APEX GRAND PRIX 3D — AAA Shader-Driven Vehicle VFX & Weather System
 *
 * Zero per-frame heap allocations, minimal GPU draw calls:
 *  - 600 Instanced Crossed-Ribbon Incandescent Titanium Sparks (custom blackbody GLSL)
 *  - 420 Instanced Volumetric FBM Wet Rooster-Tail Spray Plumes (twin tire + central diffuser curtains)
 *  - 240 Instanced Volumetric FBM Tire Lockup & Wheelspin Smoke Clouds
 *  - 120 Instanced Volumetric FBM Off-Track Gravel / Grass Dust Plumes
 *  - Continuous World-Space Camera-Billboarded Curved 3D Wingtip Condensation Vortex Ribbons
 *  - 520 Persistent Rubber Skidmarks on Track Surface
 *  - 950 Velocity-Slanted Rain Streaks around Active Camera
 *  - 1 Dynamic Unshadowed Under-Car / Rear-Diffuser Bounce PointLight (sparks + exhaust + FIA rain light)
 */

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  length: number;
  width: number;
  heat: number;
  bounces: number;
  floorY: number;
}

interface CloudParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  seed: number;
  opacity: number;
  drag: number;
  buoyancy: number;
}

interface RainDrop {
  rx: number;
  ry: number;
  rz: number;
  speed: number;
}

interface VortexRibbonNode {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  strength: number;
}

interface VortexRibbonTrack {
  ownerId: string;
  lastUpdateTime: number;
  leftNodes: VortexRibbonNode[];
  rightNodes: VortexRibbonNode[];
  leftCount: number;
  rightCount: number;
  emitAccum: number;
}

const SPARK_COUNT = 600;
const SMOKE_COUNT = 240;
const SPRAY_COUNT = 420;
const DUST_COUNT = 120;
const SKID_COUNT = 520;
const RAIN_COUNT = 950;

const VORTEX_TRACKED_CARS = 4; // Player (slot 0) + up to 3 closest rivals
const VORTEX_NODES = 26;
const VORTEX_RIBBONS_TOTAL = VORTEX_TRACKED_CARS * 2;
const VORTEX_MAX_AGE = 0.34;

/**
 * Builds two perpendicular crossed quads aligned along local +Z (-0.5 tail -> +0.5 leading head)
 * so velocity-stretched titanium sparks remain vivid from ANY 3D camera angle.
 */
function buildCrossedSparkGeometry(): THREE.BufferGeometry {
  const halfW = 0.036;
  const positions = new Float32Array([
    // Horizontal quad (XZ plane)
    -halfW, 0, -0.5,
     halfW, 0, -0.5,
     halfW, 0,  0.5,
    -halfW, 0, -0.5,
     halfW, 0,  0.5,
    -halfW, 0,  0.5,
    // Vertical quad (YZ plane)
    0, -halfW, -0.5,
    0,  halfW, -0.5,
    0,  halfW,  0.5,
    0, -halfW, -0.5,
    0,  halfW,  0.5,
    0, -halfW,  0.5,
  ]);
  // uv.y = 0 at tail (z = -0.5) -> 1 at blazing head (z = +0.5)
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

function createSoftSkidTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 64, 0);
  grad.addColorStop(0.0, 'rgba(10,12,16,0.0)');
  grad.addColorStop(0.16, 'rgba(12,14,18,0.74)');
  grad.addColorStop(0.5, 'rgba(8,10,14,0.88)');
  grad.addColorStop(0.84, 'rgba(12,14,18,0.74)');
  grad.addColorStop(1.0, 'rgba(10,12,16,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  // Subtle Pirelli tire rubber grain streaks
  ctx.fillStyle = 'rgba(28,32,38,0.22)';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(10 + i * 8, 0, 2, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class FxAndWeatherSystem {
  public readonly group = new THREE.Group();

  // 1. Titanium Sparks
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparkMat: THREE.ShaderMaterial;
  private readonly sparkLifeAttr: THREE.InstancedBufferAttribute;
  private readonly sparkHeatAttr: THREE.InstancedBufferAttribute;
  private readonly sparks: SparkParticle[] = [];
  private sparkCursor = 0;

  // 2. Volumetric Tire Lockup / Wheelspin Smoke
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly smokeMat: THREE.ShaderMaterial;
  private readonly smokeLifeAttr: THREE.InstancedBufferAttribute;
  private readonly smokeSeedAttr: THREE.InstancedBufferAttribute;
  private readonly smokeOpacityAttr: THREE.InstancedBufferAttribute;
  private readonly smokes: CloudParticle[] = [];
  private smokeCursor = 0;

  // 3. Volumetric Wet Rooster-Tail Spray
  private readonly sprayMesh: THREE.InstancedMesh;
  private readonly sprayMat: THREE.ShaderMaterial;
  private readonly sprayLifeAttr: THREE.InstancedBufferAttribute;
  private readonly spraySeedAttr: THREE.InstancedBufferAttribute;
  private readonly sprayOpacityAttr: THREE.InstancedBufferAttribute;
  private readonly sprays: CloudParticle[] = [];
  private sprayCursor = 0;

  // 4. Volumetric Off-Track Gravel / Grass Dust
  private readonly dustMesh: THREE.InstancedMesh;
  private readonly dustMat: THREE.ShaderMaterial;
  private readonly dustLifeAttr: THREE.InstancedBufferAttribute;
  private readonly dustSeedAttr: THREE.InstancedBufferAttribute;
  private readonly dustOpacityAttr: THREE.InstancedBufferAttribute;
  private readonly dusts: CloudParticle[] = [];
  private dustCursor = 0;

  // 5. Continuous Curved 3D Wingtip Condensation Vortex Ribbons
  private readonly vortexMesh: THREE.Mesh;
  private readonly vortexGeo: THREE.BufferGeometry;
  private readonly vortexMat: THREE.ShaderMaterial;
  private readonly vortexPosArray: Float32Array;
  private readonly vortexStrengthArray: Float32Array;
  private readonly vortexTracks: VortexRibbonTrack[] = [];

  // 6. Persistent Tire Skidmarks
  private readonly skidMesh: THREE.InstancedMesh;
  private readonly skidTex: THREE.CanvasTexture;
  private skidCursor = 0;

  // 7. Dynamic Slanted Rain Streaks
  private readonly rainMesh: THREE.InstancedMesh;
  private readonly rainDrops: RainDrop[] = [];

  // 8. Dynamic Player Under-Car / Rear Diffuser Bounce PointLight + Wet Tarmac Reflection Pool
  private readonly rearBounceLight: THREE.PointLight;
  private readonly tarmacGlowMesh: THREE.Mesh;
  private readonly tarmacGlowMat: THREE.ShaderMaterial;
  private lightGlowSpark = 0;
  private lightGlowFlame = 0;
  private lightGlowRain = 0;

  // Reusable zero-allocation scratch objects
  private readonly dummy = new THREE.Object3D();
  private readonly hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly tmpColor = new THREE.Color();
  private elapsedSec = 0;

  constructor() {
    // ---------------------------------------------------------------------
    // 1. INCANDESCENT TITANIUM SPARKS (Crossed Ribbon InstancedMesh + GLSL)
    // ---------------------------------------------------------------------
    const sparkGeo = buildCrossedSparkGeometry();
    const sparkLives = new Float32Array(SPARK_COUNT);
    const sparkHeats = new Float32Array(SPARK_COUNT);
    this.sparkLifeAttr = new THREE.InstancedBufferAttribute(sparkLives, 1);
    this.sparkHeatAttr = new THREE.InstancedBufferAttribute(sparkHeats, 1);
    this.sparkLifeAttr.setUsage(THREE.DynamicDrawUsage);
    this.sparkHeatAttr.setUsage(THREE.DynamicDrawUsage);
    sparkGeo.setAttribute('aLife', this.sparkLifeAttr);
    sparkGeo.setAttribute('aHeat', this.sparkHeatAttr);

    this.sparkMat = createTitaniumSparkShaderMaterial();
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, this.sparkMat, SPARK_COUNT);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.renderOrder = 6;
    for (let i = 0; i < SPARK_COUNT; i++) {
      this.sparks.push({
        active: false,
        x: 0, y: -100, z: 0,
        vx: 0, vy: 0, vz: 0,
        age: 0, maxAge: 0.35,
        length: 0.6, width: 1,
        heat: 1.0, bounces: 0, floorY: 0.04,
      });
      this.sparkMesh.setMatrixAt(i, this.hiddenMatrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.sparkMesh);

    // ---------------------------------------------------------------------
    // 2. VOLUMETRIC FBM TIRE LOCKUP & WHEELSPIN SMOKE
    // ---------------------------------------------------------------------
    const smokeGeo = new THREE.PlaneGeometry(1.0, 1.0);
    this.smokeLifeAttr = new THREE.InstancedBufferAttribute(new Float32Array(SMOKE_COUNT), 1);
    this.smokeSeedAttr = new THREE.InstancedBufferAttribute(new Float32Array(SMOKE_COUNT), 1);
    this.smokeOpacityAttr = new THREE.InstancedBufferAttribute(new Float32Array(SMOKE_COUNT), 1);
    this.smokeLifeAttr.setUsage(THREE.DynamicDrawUsage);
    this.smokeSeedAttr.setUsage(THREE.DynamicDrawUsage);
    this.smokeOpacityAttr.setUsage(THREE.DynamicDrawUsage);
    smokeGeo.setAttribute('aLife', this.smokeLifeAttr);
    smokeGeo.setAttribute('aSeed', this.smokeSeedAttr);
    smokeGeo.setAttribute('aOpacity', this.smokeOpacityAttr);

    this.smokeMat = createVolumetricCloudShaderMaterial({
      baseColor: '#dce4ef',
      highlightColor: '#f8fbff',
      shadowColor: '#8d99ae',
      isWetSpray: false,
      maxOpacity: 0.62,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, this.smokeMat, SMOKE_COUNT);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.renderOrder = 4;
    for (let i = 0; i < SMOKE_COUNT; i++) {
      this.smokes.push(this.createEmptyCloud());
      this.smokeMesh.setMatrixAt(i, this.hiddenMatrix);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.smokeMesh);

    // ---------------------------------------------------------------------
    // 3. VOLUMETRIC FBM WET ROOSTER-TAIL SPRAY CURTAINS
    // ---------------------------------------------------------------------
    const sprayGeo = new THREE.PlaneGeometry(1.0, 1.0);
    this.sprayLifeAttr = new THREE.InstancedBufferAttribute(new Float32Array(SPRAY_COUNT), 1);
    this.spraySeedAttr = new THREE.InstancedBufferAttribute(new Float32Array(SPRAY_COUNT), 1);
    this.sprayOpacityAttr = new THREE.InstancedBufferAttribute(new Float32Array(SPRAY_COUNT), 1);
    this.sprayLifeAttr.setUsage(THREE.DynamicDrawUsage);
    this.spraySeedAttr.setUsage(THREE.DynamicDrawUsage);
    this.sprayOpacityAttr.setUsage(THREE.DynamicDrawUsage);
    sprayGeo.setAttribute('aLife', this.sprayLifeAttr);
    sprayGeo.setAttribute('aSeed', this.spraySeedAttr);
    sprayGeo.setAttribute('aOpacity', this.sprayOpacityAttr);

    this.sprayMat = createVolumetricCloudShaderMaterial({
      baseColor: '#d2e2f2',
      highlightColor: '#f8fbff',
      shadowColor: '#7890a8',
      isWetSpray: true,
      maxOpacity: 0.46,
    });
    this.sprayMesh = new THREE.InstancedMesh(sprayGeo, this.sprayMat, SPRAY_COUNT);
    this.sprayMesh.frustumCulled = false;
    this.sprayMesh.renderOrder = 5;
    for (let i = 0; i < SPRAY_COUNT; i++) {
      this.sprays.push(this.createEmptyCloud());
      this.sprayMesh.setMatrixAt(i, this.hiddenMatrix);
    }
    this.sprayMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.sprayMesh);

    // ---------------------------------------------------------------------
    // 4. VOLUMETRIC FBM OFF-TRACK GRAVEL / GRASS DUST
    // ---------------------------------------------------------------------
    const dustGeo = new THREE.PlaneGeometry(1.0, 1.0);
    this.dustLifeAttr = new THREE.InstancedBufferAttribute(new Float32Array(DUST_COUNT), 1);
    this.dustSeedAttr = new THREE.InstancedBufferAttribute(new Float32Array(DUST_COUNT), 1);
    this.dustOpacityAttr = new THREE.InstancedBufferAttribute(new Float32Array(DUST_COUNT), 1);
    this.dustLifeAttr.setUsage(THREE.DynamicDrawUsage);
    this.dustSeedAttr.setUsage(THREE.DynamicDrawUsage);
    this.dustOpacityAttr.setUsage(THREE.DynamicDrawUsage);
    dustGeo.setAttribute('aLife', this.dustLifeAttr);
    dustGeo.setAttribute('aSeed', this.dustSeedAttr);
    dustGeo.setAttribute('aOpacity', this.dustOpacityAttr);

    this.dustMat = createVolumetricCloudShaderMaterial({
      baseColor: '#c2a684',
      highlightColor: '#e2ccb0',
      shadowColor: '#7a6348',
      isWetSpray: false,
      maxOpacity: 0.56,
    });
    this.dustMesh = new THREE.InstancedMesh(dustGeo, this.dustMat, DUST_COUNT);
    this.dustMesh.frustumCulled = false;
    this.dustMesh.renderOrder = 3;
    for (let i = 0; i < DUST_COUNT; i++) {
      this.dusts.push(this.createEmptyCloud());
      this.dustMesh.setMatrixAt(i, this.hiddenMatrix);
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.dustMesh);

    // ---------------------------------------------------------------------
    // 5. CONTINUOUS WORLD-SPACE CURVED 3D WINGTIP VORTEX RIBBONS
    // ---------------------------------------------------------------------
    const vertsPerRibbon = VORTEX_NODES * 2;
    const totalVerts = VORTEX_RIBBONS_TOTAL * vertsPerRibbon;
    const quadsPerRibbon = VORTEX_NODES - 1;
    const totalIndices = VORTEX_RIBBONS_TOTAL * quadsPerRibbon * 6;

    this.vortexPosArray = new Float32Array(totalVerts * 3);
    const vortexUvArray = new Float32Array(totalVerts * 2);
    this.vortexStrengthArray = new Float32Array(totalVerts);
    const vortexIndices = new Uint16Array(totalIndices);

    let idxCursor = 0;
    for (let r = 0; r < VORTEX_RIBBONS_TOTAL; r++) {
      const baseV = r * vertsPerRibbon;
      for (let n = 0; n < VORTEX_NODES; n++) {
        const u = n / (VORTEX_NODES - 1);
        const v0 = baseV + n * 2;
        const v1 = v0 + 1;
        vortexUvArray[v0 * 2] = u;
        vortexUvArray[v0 * 2 + 1] = 0;
        vortexUvArray[v1 * 2] = u;
        vortexUvArray[v1 * 2 + 1] = 1;
        // Initialize off-screen
        this.vortexPosArray[v0 * 3 + 1] = -200;
        this.vortexPosArray[v1 * 3 + 1] = -200;
      }
      for (let n = 0; n < quadsPerRibbon; n++) {
        const a = baseV + n * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        vortexIndices[idxCursor++] = a;
        vortexIndices[idxCursor++] = b;
        vortexIndices[idxCursor++] = c;
        vortexIndices[idxCursor++] = b;
        vortexIndices[idxCursor++] = d;
        vortexIndices[idxCursor++] = c;
      }
    }

    this.vortexGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.vortexPosArray, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const strAttr = new THREE.BufferAttribute(this.vortexStrengthArray, 1);
    strAttr.setUsage(THREE.DynamicDrawUsage);
    this.vortexGeo.setAttribute('position', posAttr);
    this.vortexGeo.setAttribute('uv', new THREE.BufferAttribute(vortexUvArray, 2));
    this.vortexGeo.setAttribute('aStrength', strAttr);
    this.vortexGeo.setIndex(new THREE.BufferAttribute(vortexIndices, 1));

    this.vortexMat = createWingtipVortexRibbonMaterial();
    this.vortexMesh = new THREE.Mesh(this.vortexGeo, this.vortexMat);
    this.vortexMesh.frustumCulled = false;
    this.vortexMesh.renderOrder = 5;
    this.group.add(this.vortexMesh);

    for (let c = 0; c < VORTEX_TRACKED_CARS; c++) {
      this.vortexTracks.push({
        ownerId: c === 0 ? 'player' : '',
        lastUpdateTime: -10,
        leftNodes: Array.from({ length: VORTEX_NODES }, () => ({
          x: 0, y: -200, z: 0, vx: 0, vy: 0, vz: 0, age: VORTEX_MAX_AGE, strength: 0,
        })),
        rightNodes: Array.from({ length: VORTEX_NODES }, () => ({
          x: 0, y: -200, z: 0, vx: 0, vy: 0, vz: 0, age: VORTEX_MAX_AGE, strength: 0,
        })),
        leftCount: 0,
        rightCount: 0,
        emitAccum: 0,
      });
    }

    // ---------------------------------------------------------------------
    // 6. PERSISTENT TIRE SKIDMARKS
    // ---------------------------------------------------------------------
    this.skidTex = createSoftSkidTexture();
    const skidGeo = new THREE.PlaneGeometry(0.42, 1.38);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      map: this.skidTex,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, SKID_COUNT);
    this.skidMesh.frustumCulled = false;
    for (let i = 0; i < SKID_COUNT; i++) {
      this.skidMesh.setMatrixAt(i, this.hiddenMatrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.skidMesh);

    // ---------------------------------------------------------------------
    // 7. VELOCITY-SLANTED RAIN STREAKS
    // ---------------------------------------------------------------------
    const rainGeo = new THREE.PlaneGeometry(0.015, 1.45);
    const rainMat = new THREE.MeshBasicMaterial({
      color: '#d9ecff',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    for (let i = 0; i < RAIN_COUNT; i++) {
      this.rainDrops.push({
        rx: (Math.random() - 0.5) * 48,
        ry: Math.random() * 24,
        rz: (Math.random() - 0.5) * 48,
        speed: 30 + Math.random() * 16,
      });
    }
    this.group.add(this.rainMesh);

    // ---------------------------------------------------------------------
    // 8. DYNAMIC UNDER-CAR / REAR DIFFUSER BOUNCE LIGHT + WET TARMAC GLOW POOL
    // ---------------------------------------------------------------------
    this.rearBounceLight = new THREE.PointLight('#ff7722', 0, 10.5, 1.65);
    this.rearBounceLight.position.set(0, -100, 0);
    this.group.add(this.rearBounceLight);

    const tarmacGlowGeo = new THREE.PlaneGeometry(4.8, 10.8);
    tarmacGlowGeo.rotateX(-Math.PI / 2);
    this.tarmacGlowMat = createTarmacBounceGlowMaterial();
    this.tarmacGlowMesh = new THREE.Mesh(tarmacGlowGeo, this.tarmacGlowMat);
    this.tarmacGlowMesh.visible = false;
    this.tarmacGlowMesh.renderOrder = 2;
    this.group.add(this.tarmacGlowMesh);
  }

  private createEmptyCloud(): CloudParticle {
    return {
      active: false,
      x: 0, y: -100, z: 0,
      vx: 0, vy: 0, vz: 0,
      age: 0, maxAge: 0.6,
      startScale: 0.3, endScale: 1.5,
      seed: 0, opacity: 0,
      drag: 2.2, buoyancy: 0.8,
    };
  }

  /**
   * Adapts volumetric spray, smoke, and condensation tinting to circuit lighting preset.
   */
  public setWeatherAtmosphere(weather: WeatherPresetId): void {
    if (weather === 'NIGHT') {
      this.sprayMat.uniforms.uAmbientTint.value.set('#b8cbe0');
      this.smokeMat.uniforms.uAmbientTint.value.set('#b5c4d8');
      this.dustMat.uniforms.uAmbientTint.value.set('#8f8478');
      this.vortexMat.uniforms.uTint.value.set('#dbeafe');
      this.vortexMat.uniforms.uHumidityBoost.value = 1.25;
    } else if (weather === 'SUNSET') {
      this.sprayMat.uniforms.uAmbientTint.value.set('#f6d7bf');
      this.smokeMat.uniforms.uAmbientTint.value.set('#f5dec9');
      this.dustMat.uniforms.uAmbientTint.value.set('#e8c39b');
      this.vortexMat.uniforms.uTint.value.set('#fff1e6');
      this.vortexMat.uniforms.uHumidityBoost.value = 1.05;
    } else if (weather === 'STORM') {
      this.sprayMat.uniforms.uAmbientTint.value.set('#c6d6e6');
      this.smokeMat.uniforms.uAmbientTint.value.set('#b8c7d8');
      this.dustMat.uniforms.uAmbientTint.value.set('#8a7d6f');
      this.vortexMat.uniforms.uTint.value.set('#e2eefc');
      this.vortexMat.uniforms.uHumidityBoost.value = 1.42;
    } else {
      this.sprayMat.uniforms.uAmbientTint.value.set('#f4f8ff');
      this.smokeMat.uniforms.uAmbientTint.value.set('#ffffff');
      this.dustMat.uniforms.uAmbientTint.value.set('#f5ead8');
      this.vortexMat.uniforms.uTint.value.set('#f0f7ff');
      this.vortexMat.uniforms.uHumidityBoost.value = 0.92;
    }
  }

  /**
   * Resets persistent trails and particles cleanly on session start / reset / flashback.
   */
  public clearPersistentMarks(): void {
    this.resetAll();
  }

  public resetAll(): void {
    for (let i = 0; i < SPARK_COUNT; i++) {
      this.sparks[i].active = false;
      this.sparkLifeAttr.setX(i, 0);
      this.sparkMesh.setMatrixAt(i, this.hiddenMatrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.sparkLifeAttr.needsUpdate = true;

    this.resetCloudPool(this.smokes, this.smokeMesh, this.smokeOpacityAttr);
    this.resetCloudPool(this.sprays, this.sprayMesh, this.sprayOpacityAttr);
    this.resetCloudPool(this.dusts, this.dustMesh, this.dustOpacityAttr);

    for (const track of this.vortexTracks) {
      track.leftCount = 0;
      track.rightCount = 0;
      for (let i = 0; i < VORTEX_NODES; i++) {
        track.leftNodes[i].strength = 0;
        track.rightNodes[i].strength = 0;
      }
    }
    this.vortexStrengthArray.fill(0);
    (this.vortexGeo.getAttribute('aStrength') as THREE.BufferAttribute).needsUpdate = true;

    for (let i = 0; i < SKID_COUNT; i++) {
      this.skidMesh.setMatrixAt(i, this.hiddenMatrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.rearBounceLight.intensity = 0;
    this.tarmacGlowMesh.visible = false;
    this.tarmacGlowMat.uniforms.uIntensity.value = 0;
  }

  private resetCloudPool(
    pool: CloudParticle[],
    mesh: THREE.InstancedMesh,
    opAttr: THREE.InstancedBufferAttribute
  ): void {
    for (let i = 0; i < pool.length; i++) {
      pool[i].active = false;
      opAttr.setX(i, 0);
      mesh.setMatrixAt(i, this.hiddenMatrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    opAttr.needsUpdate = true;
  }

  /**
   * High-speed titanium skid-block spark shower erupting from the front T-tray & rear plank diffuser,
   * fanning into the turbulent diffuser wake and bouncing organically off the asphalt.
   */
  public emitSparks(
    x: number,
    y: number,
    z: number,
    fwdX: number,
    fwdZ: number,
    speedMs: number,
    count = 6,
    intensity = 1.0
  ): void {
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const wakeSpeed = Math.max(18, speedMs);

    for (let i = 0; i < count; i++) {
      const p = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_COUNT;

      // Alternate between front T-tray plank (z ~ +0.4) and rear diffuser skid block (z ~ -1.55)
      const isRearBlock = Math.random() < 0.78;
      const zOff = isRearBlock ? -1.45 - Math.random() * 0.75 : 0.15 + Math.random() * 0.45;
      const latOff = (Math.random() - 0.5) * (isRearBlock ? 0.54 : 0.36);

      // Aerodynamic diffuser wake entrainment: sparks retain +32..56% forward slipstream speed
      // so they cascade dramatically across the full 0.5-10m wake in front of Chase Cam!
      const isHeroStreak = Math.random() < 0.54;
      const forwardEntrain = isHeroStreak ? 0.36 + Math.random() * 0.24 : 0.22 + Math.random() * 0.30;
      const spreadLat = (Math.random() - 0.5) * (isHeroStreak ? 6.4 : 11.2);
      const upKick = isHeroStreak
        ? 0.9 + Math.random() * 3.0
        : 1.8 + Math.random() * 4.6;

      p.active = true;
      p.x = x + fwdX * zOff + rightX * latOff;
      p.y = y + 0.045 + Math.random() * 0.04;
      p.z = z + fwdZ * zOff + rightZ * latOff;
      p.vx = fwdX * wakeSpeed * forwardEntrain + rightX * spreadLat;
      p.vy = upKick;
      p.vz = fwdZ * wakeSpeed * forwardEntrain + rightZ * spreadLat;
      p.age = 0;
      p.maxAge = (isHeroStreak ? 0.28 : 0.19) + Math.random() * 0.26;
      p.length = (isHeroStreak ? 1.05 : 0.45) + Math.random() * 0.95 + Math.min(0.65, speedMs * 0.009);
      p.width = isHeroStreak ? 0.96 + Math.random() * 0.48 : 0.58 + Math.random() * 0.38;
      p.heat = (isHeroStreak ? 1.0 : 0.78) + Math.random() * 0.42 * intensity;
      p.bounces = 0;
      p.floorY = y + 0.025;
    }
  }

  /**
   * High-energy radial spark burst on wheel-to-wheel contact, barrier scrape, or extreme 5G carbon brake dust.
   */
  public emitImpactSparks(x: number, y: number, z: number, count = 10): void {
    for (let i = 0; i < count; i++) {
      const p = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_COUNT;
      const angle = Math.random() * Math.PI * 2;
      const spd = 7 + Math.random() * 19;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.45;
      p.y = y + 0.22 + Math.random() * 0.35;
      p.z = z + (Math.random() - 0.5) * 0.45;
      p.vx = Math.cos(angle) * spd;
      p.vy = 2.4 + Math.random() * 6.8;
      p.vz = Math.sin(angle) * spd;
      p.age = 0;
      p.maxAge = 0.24 + Math.random() * 0.34;
      p.length = 0.45 + Math.random() * 0.65;
      p.width = 0.72 + Math.random() * 0.45;
      p.heat = 0.95 + Math.random() * 0.45;
      p.bounces = 0;
      p.floorY = y + 0.03;
    }
  }

  /**
   * Fine glowing carbon-brake micro-sparks ejected from the glowing brake ducts under >800°C threshold braking.
   */
  public emitBrakeDustSparks(
    x: number,
    y: number,
    z: number,
    fwdX: number,
    fwdZ: number,
    speedMs: number
  ): void {
    const rightX = -fwdZ;
    const rightZ = fwdX;
    for (const side of [-1, 1]) {
      const p = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_COUNT;
      p.active = true;
      p.x = x + fwdX * 1.72 + rightX * side * 0.72;
      p.y = y + 0.30 + (Math.random() - 0.5) * 0.14;
      p.z = z + fwdZ * 1.72 + rightZ * side * 0.72;
      p.vx = -fwdX * (speedMs * 0.28 + 4) + rightX * (side * (1.2 + Math.random() * 2.2));
      p.vy = 0.4 + Math.random() * 1.8;
      p.vz = -fwdZ * (speedMs * 0.28 + 4) + rightZ * (side * (1.2 + Math.random() * 2.2));
      p.age = 0;
      p.maxAge = 0.14 + Math.random() * 0.16;
      p.length = 0.28 + Math.random() * 0.32;
      p.width = 0.48;
      p.heat = 0.72 + Math.random() * 0.30; // Deep orange-red carbon glow
      p.bounces = 1;
      p.floorY = y + 0.03;
    }
  }

  /**
   * Dense volumetric Pirelli tire rubber smoke from locked front wheels or spinning rear tires.
   */
  public emitWheelSmoke(
    x: number,
    y: number,
    z: number,
    fwdX: number,
    fwdZ: number,
    isFront: boolean,
    intensity: number,
    speedMs = 25
  ): void {
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const zOffset = isFront ? 1.84 : -1.76;
    const latOffset = isFront ? 0.84 : 0.80;
    const puffsPerSide = intensity > 0.65 ? 2 : 1;

    for (const side of [-1, 1]) {
      for (let k = 0; k < puffsPerSide; k++) {
        const p = this.smokes[this.smokeCursor];
        this.smokeCursor = (this.smokeCursor + 1) % SMOKE_COUNT;
        p.active = true;
        p.x = x + fwdX * (zOffset - 0.22 - k * 0.28) + rightX * (side * latOffset + (Math.random() - 0.5) * 0.18);
        p.y = y + 0.18 + Math.random() * 0.14;
        p.z = z + fwdZ * (zOffset - 0.22 - k * 0.28) + rightZ * (side * latOffset + (Math.random() - 0.5) * 0.18);

        // Slipstream-entrained tire smoke curls past the sidepods & rear wing during 5G lockup!
        const entrainFwd = speedMs * (isFront ? 0.44 : 0.32);
        p.vx = fwdX * entrainFwd + rightX * (side * (0.85 + Math.random() * 1.65));
        p.vy = 1.25 + Math.random() * 1.65 * intensity;
        p.vz = fwdZ * entrainFwd + rightZ * (side * (0.85 + Math.random() * 1.65));
        p.age = 0;
        p.maxAge = 0.58 + Math.random() * 0.48;
        p.startScale = 0.42 + intensity * 0.22;
        p.endScale = 2.05 + intensity * 1.35;
        p.seed = Math.random();
        p.opacity = Math.min(1.0, 0.65 + intensity * 0.48);
        p.drag = 2.8;
        p.buoyancy = 0.85;
      }
    }
  }

  /**
   * Dramatic multi-layered F1 Wet Rooster-Tail Spray:
   *  - Twin rear 405mm wet tire water arches (entrained in slipstream wake!)
   *  - Towering central Venturi diffuser mist curtain (3.5-4.5m tall roaring wake!)
   *  - Lower front tire spray hugging the sidepods
   */
  public emitWetSpray(
    x: number,
    y: number,
    z: number,
    fwdX: number,
    fwdZ: number,
    speedMs: number,
    wetness = 0.9,
    isPlayer = false
  ): void {
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const speedFactor = Math.max(0.32, Math.min(1.20, (speedMs - 10) / 55));
    // Calibrated wake entrainment keeps crisp twin tire rooster-tails + sculpted diffuser mist
    // visibly churning behind the tires without obstructing the player's forward sightline!
    const entrainRear = speedMs * 0.50;
    const entrainDiffuser = speedMs * 0.46;

    // 1. Twin Rear Tire Rooster-Tail Arches (flanking left & right of rear wing!)
    for (const side of [-1, 1]) {
      const p = this.sprays[this.sprayCursor];
      this.sprayCursor = (this.sprayCursor + 1) % SPRAY_COUNT;
      p.active = true;
      p.x = x - fwdX * (1.85 + Math.random() * 0.45) + rightX * (side * 0.96 + (Math.random() - 0.5) * 0.22);
      p.y = y + 0.34 + Math.random() * 0.34;
      p.z = z - fwdZ * (1.85 + Math.random() * 0.45) + rightZ * (side * 0.96 + (Math.random() - 0.5) * 0.22);
      const e = entrainRear * (0.86 + Math.random() * 0.22);
      p.vx = fwdX * e + rightX * (side * (1.6 + Math.random() * 2.2));
      p.vy = (1.5 + Math.random() * 1.7) * speedFactor;
      p.vz = fwdZ * e + rightZ * (side * (1.6 + Math.random() * 2.2));
      p.age = 0;
      p.maxAge = 0.38 + Math.random() * 0.28;
      p.startScale = 0.54 + speedFactor * 0.28;
      p.endScale = 2.05 + speedFactor * 1.15;
      p.seed = Math.random();
      p.opacity = Math.min(0.95, (0.62 + wetness * 0.30) * speedFactor);
      p.drag = 3.1;
      p.buoyancy = 0.65;
    }

    // 2. Sculpted Central Venturi Diffuser Mist Plume (stays low/translucent behind beam wing!)
    const diffuserPuffs = isPlayer ? 1 : 1;
    for (let k = 0; k < diffuserPuffs; k++) {
      const p = this.sprays[this.sprayCursor];
      this.sprayCursor = (this.sprayCursor + 1) % SPRAY_COUNT;
      p.active = true;
      const latJitter = (Math.random() - 0.5) * 0.65;
      p.x = x - fwdX * (2.55 + Math.random() * 0.45) + rightX * latJitter;
      p.y = y + 0.38 + Math.random() * 0.36;
      p.z = z - fwdZ * (2.55 + Math.random() * 0.45) + rightZ * latJitter;
      const e = entrainDiffuser * (0.85 + Math.random() * 0.22);
      p.vx = fwdX * e + rightX * (latJitter * 2.1);
      p.vy = (1.8 + Math.random() * 1.8) * speedFactor;
      p.vz = fwdZ * e + rightZ * (latJitter * 2.1);
      p.age = 0;
      p.maxAge = 0.40 + Math.random() * 0.30;
      p.startScale = 0.62 + speedFactor * 0.30;
      p.endScale = 2.25 + speedFactor * 1.25;
      p.seed = Math.random();
      p.opacity = Math.min(0.85, (0.52 + wetness * 0.26) * speedFactor);
      p.drag = 3.0;
      p.buoyancy = 0.72;
    }

    // 3. Front Tire Sidepod Mist (player car for extra close-up fidelity)
    if (isPlayer && Math.random() < 0.75) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const p = this.sprays[this.sprayCursor];
      this.sprayCursor = (this.sprayCursor + 1) % SPRAY_COUNT;
      p.active = true;
      p.x = x + fwdX * 1.42 + rightX * (side * 0.96);
      p.y = y + 0.28 + Math.random() * 0.20;
      p.z = z + fwdZ * 1.42 + rightZ * (side * 0.96);
      const e = speedMs * 0.52;
      p.vx = fwdX * e + rightX * (side * 2.4);
      p.vy = (1.0 + Math.random() * 1.2) * speedFactor;
      p.vz = fwdZ * e + rightZ * (side * 2.4);
      p.age = 0;
      p.maxAge = 0.28 + Math.random() * 0.20;
      p.startScale = 0.38;
      p.endScale = 1.45;
      p.seed = Math.random();
      p.opacity = 0.54 * speedFactor;
      p.drag = 3.2;
      p.buoyancy = 0.45;
    }
  }

  /**
   * Volumetric earthy gravel/grass dust billowing behind rear wheels when cutting off-track.
   */
  public emitOffTrackDust(
    x: number,
    y: number,
    z: number,
    fwdX: number,
    fwdZ: number,
    speedMs: number
  ): void {
    const rightX = -fwdZ;
    const rightZ = fwdX;
    for (const side of [-1, 1]) {
      const p = this.dusts[this.dustCursor];
      this.dustCursor = (this.dustCursor + 1) % DUST_COUNT;
      p.active = true;
      p.x = x - fwdX * 1.85 + rightX * (side * 0.85 + (Math.random() - 0.5) * 0.25);
      p.y = y + 0.18 + Math.random() * 0.16;
      p.z = z - fwdZ * 1.85 + rightZ * (side * 0.85 + (Math.random() - 0.5) * 0.25);
      p.vx = -fwdX * Math.min(11, speedMs * 0.22) + rightX * (side * (1.2 + Math.random() * 1.8));
      p.vy = 1.2 + Math.random() * 2.1;
      p.vz = -fwdZ * Math.min(11, speedMs * 0.22) + rightZ * (side * (1.2 + Math.random() * 1.8));
      p.age = 0;
      p.maxAge = 0.72 + Math.random() * 0.58;
      p.startScale = 0.42;
      p.endScale = 2.35 + Math.random() * 1.1;
      p.seed = Math.random();
      p.opacity = 0.72;
      p.drag = 2.4;
      p.buoyancy = 0.65;
    }
  }

  /**
   * Updates continuous world-space 3D curved rear wingtip condensation vortex ribbons
   * for player (slot 0) and up to 3 nearby high-speed AI cars.
   */
  public updateWingtipVortexRibbon(
    carId: string,
    isPlayer: boolean,
    x: number,
    y: number,
    z: number,
    fwdX: number,
    fwdZ: number,
    strength: number, // 0..1 (0 when DRS open or slow -> ribbon smoothly fades & detaches!)
    dt: number
  ): void {
    let track: VortexRibbonTrack | null = null;
    if (isPlayer) {
      track = this.vortexTracks[0];
    } else {
      for (let i = 1; i < VORTEX_TRACKED_CARS; i++) {
        if (this.vortexTracks[i].ownerId === carId) {
          track = this.vortexTracks[i];
          break;
        }
      }
      if (!track && strength > 0.15) {
        // Assign to an idle or oldest non-player slot
        let oldestIdx = 1;
        let oldestTime = Infinity;
        for (let i = 1; i < VORTEX_TRACKED_CARS; i++) {
          if (this.vortexTracks[i].lastUpdateTime < oldestTime) {
            oldestTime = this.vortexTracks[i].lastUpdateTime;
            oldestIdx = i;
          }
        }
        track = this.vortexTracks[oldestIdx];
        track.ownerId = carId;
        track.leftCount = 0;
        track.rightCount = 0;
      }
    }
    if (!track) return;

    track.lastUpdateTime = this.elapsedSec;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    // Exact FIA 2025 rear wing endplate upper-outer tip coordinates (width 0.95m -> ±0.48m, height 0.955m, z = -2.68m)
    const lx = x - fwdX * 2.68 - rightX * 0.485;
    const ly = y + 0.955;
    const lz = z - fwdZ * 2.68 - rightZ * 0.485;

    const rx = x - fwdX * 2.68 + rightX * 0.485;
    const ry = y + 0.955;
    const rz = z - fwdZ * 2.68 + rightZ * 0.485;

    // Detect teleport / flashback / lap jump (> 14m jump) -> reset ribbon cleanly so no giant stretch line appears!
    if (track.leftCount > 0) {
      const head = track.leftNodes[0];
      const jumpSq = (lx - head.x) ** 2 + (ly - head.y) ** 2 + (lz - head.z) ** 2;
      if (jumpSq > 196) {
        track.leftCount = 0;
        track.rightCount = 0;
      }
    }

    track.emitAccum += dt;
    const sampleInterval = 0.013; // ~75Hz ribbon sampling -> silky curved trails through fast chicanes!
    if (track.emitAccum >= sampleInterval || track.leftCount === 0) {
      track.emitAccum = 0;
      // Shift historical nodes rearward
      const pushNode = (
        nodes: VortexRibbonNode[],
        count: number,
        nx: number,
        ny: number,
        nz: number,
        sideSign: number
      ): number => {
        const nextCount = Math.min(VORTEX_NODES, count + 1);
        for (let i = nextCount - 1; i >= 1; i--) {
          const dst = nodes[i];
          const src = nodes[i - 1];
          dst.x = src.x;
          dst.y = src.y;
          dst.z = src.z;
          dst.vx = src.vx;
          dst.vy = src.vy;
          dst.vz = src.vz;
          dst.age = src.age;
          dst.strength = src.strength;
        }
        const h = nodes[0];
        h.x = nx;
        h.y = ny;
        h.z = nz;
        // Subtle aerodynamic upwash & outward vortex curl in the wake
        h.vx = rightX * sideSign * 0.42;
        h.vy = 0.36;
        h.vz = rightZ * sideSign * 0.42;
        h.age = 0;
        h.strength = strength;
        return nextCount;
      };

      track.leftCount = pushNode(track.leftNodes, track.leftCount, lx, ly, lz, -1);
      track.rightCount = pushNode(track.rightNodes, track.rightCount, rx, ry, rz, 1);
    } else if (track.leftCount > 0) {
      // Pin node 0 seamlessly to live wingtip every render frame so there is zero gap behind the wing!
      track.leftNodes[0].x = lx;
      track.leftNodes[0].y = ly;
      track.leftNodes[0].z = lz;
      track.leftNodes[0].strength = strength;

      track.rightNodes[0].x = rx;
      track.rightNodes[0].y = ry;
      track.rightNodes[0].z = rz;
      track.rightNodes[0].strength = strength;
    }
  }

  /**
   * Updates the single dynamic unshadowed PointLight under/behind the player's rear diffuser
   * to cast real-time orange spark/exhaust flashes and pulsing FIA crimson rain-light tarmac reflections!
   */
  public updateDynamicUnderCarLight(
    x: number,
    y: number,
    z: number,
    fwdX: number,
    fwdZ: number,
    sparksIntensity: number,
    exhaustFlame: number,
    rainLightBlink: boolean,
    wetness: number,
    isDarkOrStorm: boolean,
    dt: number
  ): void {
    const smooth = Math.min(1, dt * 22);
    const sparkTarget = sparksIntensity > 0.15 ? sparksIntensity * (0.72 + Math.random() * 0.56) : 0;
    const flameTarget = exhaustFlame > 0.08 ? exhaustFlame * (0.85 + Math.random() * 0.35) : 0;
    const rainTarget = rainLightBlink ? (isDarkOrStorm || wetness > 0.25 ? 1.0 : 0.35) : 0;

    this.lightGlowSpark += (sparkTarget - this.lightGlowSpark) * smooth;
    this.lightGlowFlame += (flameTarget - this.lightGlowFlame) * Math.min(1, dt * 32);
    this.lightGlowRain += (rainTarget - this.lightGlowRain) * Math.min(1, dt * 28);

    const nightBoost = isDarkOrStorm ? 1.55 : 0.95;
    const totalEnergy =
      this.lightGlowFlame * 5.8 * nightBoost +
      this.lightGlowSpark * 3.4 * nightBoost +
      this.lightGlowRain * 2.2 * nightBoost;

    if (totalEnergy < 0.04) {
      this.rearBounceLight.intensity = 0;
      this.tarmacGlowMesh.visible = false;
      this.tarmacGlowMat.uniforms.uIntensity.value = 0;
      return;
    }

    // Blend physically accurate bounce color: fiery orange-gold (sparks/exhaust) + crimson (FIA rain LED)
    const wFlame = this.lightGlowFlame * 1.45;
    const wSpark = this.lightGlowSpark * 1.0;
    const wRain = this.lightGlowRain * 0.85;
    const wSum = Math.max(0.001, wFlame + wSpark + wRain);

    const r = (wFlame * 1.0 + wSpark * 1.0 + wRain * 1.0) / wSum;
    const g = (wFlame * 0.44 + wSpark * 0.56 + wRain * 0.05) / wSum;
    const b = (wFlame * 0.14 + wSpark * 0.08 + wRain * 0.03) / wSum;

    this.tmpColor.setRGB(r, g, b);
    this.rearBounceLight.color.copy(this.tmpColor);
    this.rearBounceLight.intensity = Math.min(11.0, totalEnergy);
    this.rearBounceLight.position.set(
      x - fwdX * 2.35,
      y + 0.48,
      z - fwdZ * 2.35
    );

    // Anisotropic wet/night tarmac reflection pool directly behind rear diffuser
    const heading = Math.atan2(fwdX, fwdZ);
    this.tarmacGlowMesh.visible = true;
    this.tarmacGlowMesh.position.set(
      x - fwdX * 5.2,
      y + 0.034,
      z - fwdZ * 5.2
    );
    this.tarmacGlowMesh.rotation.set(0, heading, 0);
    this.tarmacGlowMat.uniforms.uColor.value.copy(this.tmpColor);
    this.tarmacGlowMat.uniforms.uIntensity.value = Math.min(0.82, totalEnergy * (isDarkOrStorm ? 0.14 : 0.075));
    this.tarmacGlowMat.uniforms.uWetStretch.value = Math.min(1, wetness * 1.15);
    this.tarmacGlowMat.uniforms.uTime.value = this.elapsedSec;
  }

  /**
   * Persistent rubber tire skidmarks left on asphalt during front lockups or rear wheelspin.
   */
  public emitSkidMarks(
    x: number,
    y: number,
    z: number,
    heading: number,
    fwdX: number,
    fwdZ: number,
    isFront: boolean,
    speedMs: number
  ): void {
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const zOffset = isFront ? 1.84 : -1.76;
    const latOffset = isFront ? 0.84 : 0.80;
    const segLen = Math.max(0.85, Math.min(2.6, speedMs * 0.046));

    for (const side of [-1, 1]) {
      this.dummy.position.set(
        x + fwdX * zOffset + rightX * side * latOffset,
        y + 0.024,
        z + fwdZ * zOffset + rightZ * side * latOffset
      );
      this.dummy.rotation.set(0, heading, 0);
      this.dummy.scale.set(isFront ? 0.86 : 1.08, 1, segLen);
      this.dummy.updateMatrix();
      this.skidMesh.setMatrixAt(this.skidCursor, this.dummy.matrix);
      this.skidCursor = (this.skidCursor + 1) % SKID_COUNT;
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  public update(
    dt: number,
    cameraPos: THREE.Vector3,
    rainIntensity: number,
    playerSpeedMs: number
  ): void {
    this.elapsedSec += dt;
    this.sparkMat.uniforms.uTime.value = this.elapsedSec;
    this.smokeMat.uniforms.uTime.value = this.elapsedSec;
    this.sprayMat.uniforms.uTime.value = this.elapsedSec;
    this.dustMat.uniforms.uTime.value = this.elapsedSec;
    this.vortexMat.uniforms.uTime.value = this.elapsedSec;

    // ---------------------------------------------------------------------
    // 1. Update Incandescent Titanium Sparks (Gravity + Tarmac Multi-Bounce + Aero Swirl)
    // ---------------------------------------------------------------------
    let sparkDirty = false;
    for (let i = 0; i < SPARK_COUNT; i++) {
      const p = this.sparks[i];
      if (!p.active) continue;
      sparkDirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.sparkLifeAttr.setX(i, 0);
        this.sparkMesh.setMatrixAt(i, this.hiddenMatrix);
        continue;
      }

      // Gravity + subtle aerodynamic wake drag & diffuser upward swirl
      p.vy -= 14.5 * dt;
      const aeroDrag = Math.max(0.75, 1 - 1.35 * dt);
      p.vx *= aeroDrag;
      p.vz *= aeroDrag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      // Realistic asphalt deflection bounce with slight random scatter!
      if (p.y < p.floorY && p.vy < 0) {
        p.y = p.floorY;
        if (p.bounces < 2) {
          p.vy = -p.vy * (0.38 + Math.random() * 0.24) + 0.65;
          p.vx += (Math.random() - 0.5) * 3.8;
          p.vz += (Math.random() - 0.5) * 3.8;
          p.bounces++;
        } else {
          p.vy = 0.25;
        }
      }

      const life = Math.max(0, 1 - p.age / p.maxAge);
      const speedMag = Math.hypot(p.vx, p.vy, p.vz);
      const stretchLen = Math.max(0.18, p.length * (0.45 + Math.min(1.4, speedMag * 0.032)) * (0.4 + 0.6 * life));

      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
      this.dummy.scale.set(p.width * (0.55 + 0.45 * life), p.width * (0.55 + 0.45 * life), stretchLen);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      this.sparkLifeAttr.setX(i, life);
      this.sparkHeatAttr.setX(i, p.heat);
    }
    if (sparkDirty) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      this.sparkLifeAttr.needsUpdate = true;
      this.sparkHeatAttr.needsUpdate = true;
    }

    // ---------------------------------------------------------------------
    // 2-4. Update Volumetric FBM Cloud Pools (Smoke, Wet Spray, Gravel Dust)
    // ---------------------------------------------------------------------
    this.updateCloudPool(
      this.smokes, this.smokeMesh, this.smokeLifeAttr, this.smokeSeedAttr, this.smokeOpacityAttr, dt
    );
    this.updateCloudPool(
      this.sprays, this.sprayMesh, this.sprayLifeAttr, this.spraySeedAttr, this.sprayOpacityAttr, dt
    );
    this.updateCloudPool(
      this.dusts, this.dustMesh, this.dustLifeAttr, this.dustSeedAttr, this.dustOpacityAttr, dt
    );

    // ---------------------------------------------------------------------
    // 5. Update World-Space Camera-Billboarded Curved Wingtip Vortex Ribbons
    // ---------------------------------------------------------------------
    this.rebuildVortexRibbons(cameraPos, dt);

    // ---------------------------------------------------------------------
    // 7. Update Velocity-Slanted Rain Streaks around Camera
    // ---------------------------------------------------------------------
    this.rainMesh.visible = rainIntensity > 0.05;
    if (this.rainMesh.visible) {
      const slant = Math.min(0.68, playerSpeedMs * 0.0085);
      for (let i = 0; i < RAIN_COUNT; i++) {
        const d = this.rainDrops[i];
        d.ry -= d.speed * dt;
        d.rz -= playerSpeedMs * 0.28 * dt;
        if (d.ry < -2) {
          d.ry = 22 + Math.random() * 6;
          d.rx = (Math.random() - 0.5) * 48;
          d.rz = (Math.random() - 0.5) * 48;
        }
        if (d.rz < -24) d.rz += 48;
        if (d.rz > 24) d.rz -= 48;

        this.dummy.position.set(cameraPos.x + d.rx, cameraPos.y + d.ry - 5, cameraPos.z + d.rz);
        this.dummy.rotation.set(slant, 0, 0.14);
        this.dummy.scale.set(1, 0.8 + rainIntensity * 0.75, 1);
        this.dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateCloudPool(
    pool: CloudParticle[],
    mesh: THREE.InstancedMesh,
    lifeAttr: THREE.InstancedBufferAttribute,
    seedAttr: THREE.InstancedBufferAttribute,
    opacityAttr: THREE.InstancedBufferAttribute,
    dt: number
  ): void {
    let dirty = false;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      dirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        opacityAttr.setX(i, 0);
        mesh.setMatrixAt(i, this.hiddenMatrix);
        continue;
      }

      const dragFactor = Math.max(0.5, 1 - p.drag * dt);
      p.vx *= dragFactor;
      p.vz *= dragFactor;
      p.vy = p.vy * Math.max(0.6, 1 - 1.6 * dt) + p.buoyancy * dt;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const t = p.age / p.maxAge;
      const scale = p.startScale + (p.endScale - p.startScale) * Math.pow(t, 0.68);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(scale, scale, 1);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);

      lifeAttr.setX(i, t);
      seedAttr.setX(i, p.seed);
      opacityAttr.setX(i, p.opacity);
    }

    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true;
      lifeAttr.needsUpdate = true;
      seedAttr.needsUpdate = true;
      opacityAttr.needsUpdate = true;
    }
  }

  private rebuildVortexRibbons(cameraPos: THREE.Vector3, dt: number): void {
    const vertsPerRibbon = VORTEX_NODES * 2;
    let ribbonIndex = 0;

    for (let c = 0; c < VORTEX_TRACKED_CARS; c++) {
      const track = this.vortexTracks[c];
      const stale = this.elapsedSec - track.lastUpdateTime > 0.4;

      const processSide = (nodes: VortexRibbonNode[], count: number) => {
        const baseV = ribbonIndex * vertsPerRibbon;
        ribbonIndex++;

        if (stale || count < 2) {
          for (let n = 0; n < VORTEX_NODES; n++) {
            const v0 = baseV + n * 2;
            const v1 = v0 + 1;
            this.vortexStrengthArray[v0] = 0;
            this.vortexStrengthArray[v1] = 0;
          }
          return;
        }

        // Age & gently drift trailing wake nodes upward/outward
        for (let n = 0; n < count; n++) {
          const nd = nodes[n];
          if (n > 0) {
            nd.age += dt;
            nd.x += nd.vx * dt;
            nd.y += nd.vy * dt;
            nd.z += nd.vz * dt;
          }
        }

        for (let n = 0; n < VORTEX_NODES; n++) {
          const clampIdx = Math.min(n, count - 1);
          const cur = nodes[clampIdx];
          const prev = nodes[Math.max(0, clampIdx - 1)];
          const next = nodes[Math.min(count - 1, clampIdx + 1)];

          // Tangent along ribbon path
          let tx = next.x - prev.x;
          let ty = next.y - prev.y;
          let tz = next.z - prev.z;
          const tLen = Math.hypot(tx, ty, tz);
          if (tLen > 0.0001) {
            tx /= tLen;
            ty /= tLen;
            tz /= tLen;
          } else {
            tx = 0; ty = 0; tz = 1;
          }

          // Camera-facing perpendicular ribbon normal (cross(tangent, toCam))
          const cx = cameraPos.x - cur.x;
          const cy = cameraPos.y - cur.y;
          const cz = cameraPos.z - cur.z;
          let sx = ty * cz - tz * cy;
          let sy = tz * cx - tx * cz;
          let sz = tx * cy - ty * cx;
          const sLen = Math.hypot(sx, sy, sz);
          if (sLen > 0.0001) {
            sx /= sLen;
            sy /= sLen;
            sz /= sLen;
          } else {
            sx = 1; sy = 0; sz = 0;
          }

          // Smooth wake expansion: tight ~9cm diameter at wingtip -> soft ~54cm dissipating curl downstream
          const u = n / (VORTEX_NODES - 1);
          const halfW = 0.052 + Math.pow(u, 0.85) * 0.24;

          const ageFade = Math.max(0, 1 - cur.age / VORTEX_MAX_AGE);
          const nodeStrength = n < count ? cur.strength * ageFade : 0;

          const v0 = baseV + n * 2;
          const v1 = v0 + 1;

          this.vortexPosArray[v0 * 3] = cur.x - sx * halfW;
          this.vortexPosArray[v0 * 3 + 1] = cur.y - sy * halfW;
          this.vortexPosArray[v0 * 3 + 2] = cur.z - sz * halfW;

          this.vortexPosArray[v1 * 3] = cur.x + sx * halfW;
          this.vortexPosArray[v1 * 3 + 1] = cur.y + sy * halfW;
          this.vortexPosArray[v1 * 3 + 2] = cur.z + sz * halfW;

          this.vortexStrengthArray[v0] = nodeStrength;
          this.vortexStrengthArray[v1] = nodeStrength;
        }
      };

      processSide(track.leftNodes, track.leftCount);
      processSide(track.rightNodes, track.rightCount);
    }

    (this.vortexGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.vortexGeo.getAttribute('aStrength') as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.group.remove(
      this.sparkMesh,
      this.smokeMesh,
      this.sprayMesh,
      this.dustMesh,
      this.vortexMesh,
      this.skidMesh,
      this.rainMesh,
      this.rearBounceLight,
      this.tarmacGlowMesh
    );
    this.sparkMesh.geometry.dispose();
    this.sparkMat.dispose();
    this.smokeMesh.geometry.dispose();
    this.smokeMat.dispose();
    this.sprayMesh.geometry.dispose();
    this.sprayMat.dispose();
    this.dustMesh.geometry.dispose();
    this.dustMat.dispose();
    this.vortexGeo.dispose();
    this.vortexMat.dispose();
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
    this.skidTex.dispose();
    this.rainMesh.geometry.dispose();
    (this.rainMesh.material as THREE.Material).dispose();
    this.tarmacGlowMesh.geometry.dispose();
    this.tarmacGlowMat.dispose();
  }
}
