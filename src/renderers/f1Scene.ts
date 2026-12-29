import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CircuitId, WeatherPresetId } from '../core/circuitBlueprints';
import { FiaFlag } from '../core/raceDirector';
import { TrackSpline } from '../core/trackSpline';
import { VehiclePhysicsState } from '../core/vehiclePhysics';
import { WEATHER_ATMOSPHERES } from '../themes/liveryAndWeather';
import { buildFlagshipCircuitVenue } from './circuitEnvironments';
import { CircuitTexturePack, createCircuitTexturePack } from './circuitTextures';
import { CarAppearanceConfig, F1CarRig, buildF1CarRig } from './f1CarBuilder';
import { FxAndWeatherSystem } from './fxAndWeather';
import {
  ProceduralTexturePack,
  createProceduralTexturePack,
  createSkyDomeTexture,
} from './proceduralTextures';

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class F1SceneRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly isSoftwareGl: boolean;
  public readonly textures: ProceduralTexturePack;
  public readonly circuitTextures: CircuitTexturePack;
  public readonly fx: FxAndWeatherSystem;

  private container: HTMLElement;
  private pmremEnvTarget: THREE.WebGLRenderTarget;
  private skyMesh: THREE.Mesh;
  private skyMat: THREE.MeshBasicMaterial;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private trackGroup = new THREE.Group();
  private carsGroup = new THREE.Group();
  private asphaltMat: THREE.MeshStandardMaterial | null = null;
  private racingLineMesh: THREE.Mesh | null = null;
  private startLightBulbs: THREE.MeshStandardMaterial[] = [];
  private marshalBoardMat: THREE.MeshStandardMaterial | null = null;
  private floodlightMats: THREE.MeshStandardMaterial[] = [];
  private pitCrewGroup: THREE.Group | null = null;
  private animatedWheels: THREE.Object3D[] = [];
  private animatedYachts: { mesh: THREE.Object3D; baseY: number; phase: number }[] = [];
  private animatedBeacons: THREE.MeshStandardMaterial[] = [];
  private dynamicTrackDisposables: { dispose: () => void }[] = [];

  public carRigs: Map<string, F1CarRig> = new Map();
  public ghostRig: F1CarRig | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareWebGL();
    if (this.isSoftwareGl && document.documentElement.classList.contains('native')) {
      throw new Error('Cần WebGL2 tăng tốc GPU. Hãy cập nhật Android System WebView.');
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.15,
      1400
    );

    // Mandatory studio environment map on every device so metallic clearcoat & helmets gleam
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.pmremEnvTarget = pmremGenerator.fromScene(room, 0.04);
    room.dispose();
    this.scene.environment = this.pmremEnvTarget.texture;
    pmremGenerator.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTexturePack(maxAniso);
    this.circuitTextures = createCircuitTexturePack(maxAniso);

    // Sky Dome
    const skyGeo = new THREE.SphereGeometry(950, 24, 16);
    this.skyMat = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);

    // Warm/Cool Studio Outdoor Lighting Rig (1 shadow caster max)
    this.hemiLight = new THREE.HemisphereLight('#98caff', '#3a4236', 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff4df', 2.35);
    this.sunLight.position.set(180, 260, 140);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(512, 512);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 260;
    const d = 48;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.scene.add(this.trackGroup);
    this.scene.add(this.carsGroup);

    this.fx = new FxAndWeatherSystem();
    this.scene.add(this.fx.group);
  }

  public restoreEnvironment(): void {
    this.pmremEnvTarget.dispose();
    const room = new RoomEnvironment();
    const gen = new THREE.PMREMGenerator(this.renderer);
    this.pmremEnvTarget = gen.fromScene(room, 0.04);
    this.scene.environment = this.pmremEnvTarget.texture;
    room.dispose();
    gen.dispose();
    this.resize();
  }

  public resize(): void {
    const ratio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    if (ratio !== this.renderer.getPixelRatio()) this.renderer.setPixelRatio(ratio);
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public applyWeather(weatherId: WeatherPresetId, wetnessOverride?: number): void {
    const atmo = WEATHER_ATMOSPHERES[weatherId];
    this.scene.background = new THREE.Color(atmo.fogHex);
    this.scene.fog = new THREE.FogExp2(atmo.fogHex, atmo.fogDensity);

    if (this.skyMat.map) this.skyMat.map.dispose();
    this.skyMat.map = createSkyDomeTexture(atmo);
    this.skyMat.needsUpdate = true;

    this.sunLight.color.set(atmo.sunColor);
    this.sunLight.intensity = atmo.sunIntensity;
    this.sunLight.position.set(...atmo.sunPosition);

    this.hemiLight.color.set(atmo.hemiSkyColor);
    this.hemiLight.groundColor.set(atmo.hemiGroundColor);
    this.hemiLight.intensity = atmo.hemiIntensity;

    this.renderer.toneMappingExposure = atmo.exposure;

    for (const fm of this.floodlightMats) {
      fm.emissiveIntensity = atmo.floodlightsOn ? 4.2 : 0.2;
    }

    this.updateTrackWetness(wetnessOverride ?? atmo.defaultWetness);
    this.fx.setWeatherAtmosphere(weatherId);
  }

  public updateTrackWetness(wetness: number): void {
    if (!this.asphaltMat) return;
    // Rain-soaked tarmac darkens into rich charcoal slate with controlled specular sheen (avoids grazing-angle white blowout)
    this.asphaltMat.roughness = THREE.MathUtils.lerp(0.84, 0.46, wetness);
    this.asphaltMat.metalness = THREE.MathUtils.lerp(0.05, 0.08, wetness);
    this.asphaltMat.envMapIntensity = THREE.MathUtils.lerp(0.5, 0.18, wetness);
    const wetShade = THREE.MathUtils.lerp(1.0, 0.44, wetness);
    this.asphaltMat.color.setRGB(wetShade * 0.94, wetShade * 0.97, wetShade * 1.05);
  }

  public updateStartLights(redLightsCount: number): void {
    for (let i = 0; i < this.startLightBulbs.length; i++) {
      const lit = i < redLightsCount;
      this.startLightBulbs[i].emissiveIntensity = lit ? 4.5 : 0.05;
      this.startLightBulbs[i].color.set(lit ? '#ff1100' : '#260808');
    }
  }

  public updateMarshalFlag(flag: FiaFlag, nowMs: number): void {
    if (!this.marshalBoardMat) return;
    const blink = Math.floor(nowMs / 240) % 2 === 0;
    if (flag === 'YELLOW' || flag === 'VSC') {
      this.marshalBoardMat.emissive.set('#facc15');
      this.marshalBoardMat.emissiveIntensity = blink ? 3.5 : 0.5;
    } else if (flag === 'BLUE') {
      this.marshalBoardMat.emissive.set('#3b82f6');
      this.marshalBoardMat.emissiveIntensity = blink ? 3.5 : 0.5;
    } else if (flag === 'CHEQUERED') {
      this.marshalBoardMat.emissive.set('#f4f4f5');
      this.marshalBoardMat.emissiveIntensity = blink ? 3.0 : 0.8;
    } else {
      this.marshalBoardMat.emissive.set('#22c55e');
      this.marshalBoardMat.emissiveIntensity = 1.6;
    }
  }

  public setRacingLineVisible(visible: boolean): void {
    if (this.racingLineMesh) {
      this.racingLineMesh.visible = visible;
    }
  }

  public setPitCrewVisible(visible: boolean): void {
    if (this.pitCrewGroup) {
      this.pitCrewGroup.visible = visible;
    }
  }

  public buildCircuit(circuitId: CircuitId, spline: TrackSpline, weather: WeatherPresetId): void {
    this.clearCircuit();

    const track = <T extends { dispose: () => void }>(item: T): T => {
      this.dynamicTrackDisposables.push(item);
      return item;
    };

    const built = buildFlagshipCircuitVenue(
      circuitId,
      spline,
      weather,
      this.textures,
      this.circuitTextures,
      this.trackGroup,
      track
    );

    // Only partition opaque static instance buffers. Three can then reject a
    // whole off-camera section without changing meshes, lighting or draw distance.
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    for (const source of [...this.trackGroup.children]) {
      if (!(source instanceof THREE.InstancedMesh)) continue;
      track(source);
      if (source.count < 256 || Array.isArray(source.material) || source.material.transparent ||
          source.material instanceof THREE.ShaderMaterial || source.children.length || !source.frustumCulled) continue;
      const cells = new Map<string, number[]>();
      for (let i=0; i<source.count; i++) {
        source.getMatrixAt(i, matrix);
        const key = Math.floor(matrix.elements[12]/400) + '/' + Math.floor(matrix.elements[14]/400);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key)!.push(i);
      }
      if (cells.size < 2) continue;
      for (const indices of cells.values()) {
        const part = track(new THREE.InstancedMesh(source.geometry,source.material,indices.length));
        part.position.copy(source.position);
        part.quaternion.copy(source.quaternion);
        part.scale.copy(source.scale);
        part.castShadow = source.castShadow;
        part.receiveShadow = source.receiveShadow;
        part.renderOrder = source.renderOrder;
        part.visible = source.visible;
        for (let j=0; j<indices.length; j++) {
          source.getMatrixAt(indices[j],matrix);
          part.setMatrixAt(j,matrix);
          if (source.instanceColor) {
            source.getColorAt(indices[j],color);
            part.setColorAt(j,color);
          }
        }
        part.computeBoundingSphere();
        this.trackGroup.add(part);
      }
      source.removeFromParent();
    }
    this.asphaltMat = built.asphaltMat;
    this.racingLineMesh = built.racingLineMesh;
    this.startLightBulbs = built.startLightBulbs;
    this.marshalBoardMat = built.marshalBoardMat;
    this.floodlightMats = built.floodlightMats;
    this.pitCrewGroup = built.pitCrewGroup;
    this.animatedWheels = built.animatedWheels;
    this.animatedYachts = built.animatedYachts;
    this.animatedBeacons = built.animatedBeacons;

    this.applyWeather(weather);
  }

  public updateEnvironment(dt: number, nowMs: number): void {
    // Rotate Suzuka Ferris Wheel & Singapore Flyer smoothly
    for (let i = 0; i < this.animatedWheels.length; i++) {
      this.animatedWheels[i].rotation.z += dt * 0.085;
    }
    // Gently bob Monaco Port Hercule luxury superyachts on Mediterranean swell
    if (this.animatedYachts.length > 0) {
      const tSec = nowMs * 0.0011;
      for (let i = 0; i < this.animatedYachts.length; i++) {
        const y = this.animatedYachts[i];
        y.mesh.position.y = y.baseY + Math.sin(tSec + y.phase) * 0.16;
        y.mesh.rotation.z = Math.cos(tSec * 0.8 + y.phase) * 0.015;
      }
    }
    // Pulse Singapore skyscraper rooftop aviation warning beacons
    if (this.animatedBeacons.length > 0) {
      const pulse = 1.6 + Math.max(0, Math.sin(nowMs * 0.0045)) * 2.8;
      for (let i = 0; i < this.animatedBeacons.length; i++) {
        this.animatedBeacons[i].emissiveIntensity = pulse;
      }
    }
  }

  public syncCars(
    configs: { id: string; appearance: CarAppearanceConfig }[],
    includeGhost: boolean
  ): void {
    this.clearCars();
    for (const item of configs) {
      const rig = buildF1CarRig(item.appearance, this.textures, !this.isSoftwareGl && Boolean(item.appearance.isPlayer));
      this.carRigs.set(item.id, rig);
      this.carsGroup.add(rig.root);
    }

    if (includeGhost) {
      this.ghostRig = buildF1CarRig(
        {
          primaryColor: '#22d3ee',
          secondaryColor: '#0891b2',
          accentColor: '#67e8f9',
          rimColor: '#38bdf8',
          helmetColor: '#a5f3fc',
          finish: 'METALLIC',
          compound: 'SOFT',
          isGhost: true,
        },
        this.textures,
        false
      );
      this.ghostRig.root.visible = false;
      this.carsGroup.add(this.ghostRig.root);
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  public updateSunShadowAnchor(player: VehiclePhysicsState): void {
    if (this.isSoftwareGl) return;
    this.sunLight.target.position.set(player.x, player.y, player.z);
    this.sunLight.position.set(player.x + 85, player.y + 130, player.z + 65);
  }

  public renderFrame(): void {
    this.skyMesh.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }

  public afterDraw(cb: () => void, assignTimer: (id: number) => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function' && !gl.isContextLost()) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      let polls = 0;
      const poll = () => {
        polls++;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED && polls < 180) {
          assignTimer(window.setTimeout(poll, 16));
        } else {
          if (sync) gl.deleteSync(sync);
          assignTimer(window.setTimeout(cb, 120));
        }
      };
      assignTimer(window.setTimeout(poll, 16));
    } else {
      assignTimer(window.setTimeout(cb, 140));
    }
  }

  private clearCircuit(): void {
    while (this.trackGroup.children.length > 0) {
      this.trackGroup.remove(this.trackGroup.children[0]);
    }
    for (const d of this.dynamicTrackDisposables) {
      d.dispose();
    }
    this.dynamicTrackDisposables = [];
    this.asphaltMat = null;
    this.racingLineMesh = null;
    this.startLightBulbs = [];
    this.marshalBoardMat = null;
    this.floodlightMats = [];
    this.pitCrewGroup = null;
    this.animatedWheels = [];
    this.animatedYachts = [];
    this.animatedBeacons = [];
  }

  private clearCars(): void {
    for (const rig of this.carRigs.values()) {
      this.carsGroup.remove(rig.root);
      rig.dispose();
    }
    this.carRigs.clear();
    if (this.ghostRig) {
      this.carsGroup.remove(this.ghostRig.root);
      this.ghostRig.dispose();
      this.ghostRig = null;
    }
  }

  public dispose(): void {
    this.clearCars();
    this.clearCircuit();
    this.fx.dispose();
    this.textures.dispose();
    this.circuitTextures.dispose();
    this.pmremEnvTarget.dispose();
    this.skyMesh.geometry.dispose();
    if (this.skyMat.map) this.skyMat.map.dispose();
    this.skyMat.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
