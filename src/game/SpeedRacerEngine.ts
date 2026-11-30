import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import {
  createBuildingGroup,
  createPlayerCar,
  createStreetLamp,
  createTrafficCar,
  createTreeGroup,
  PlayerCarRig,
  TrafficCarRig,
  TrafficVariant,
} from './models';
import {
  createBuildingFacadeTexture,
  createContactShadowTexture,
  createCurbTexture,
  createGrassTexture,
  createHighwayTexture,
  createSkyTexture,
} from './textures';

export type GamePhase = 'start' | 'playing' | 'gameover';

export interface ControlInputs {
  left: boolean;
  right: boolean;
  accelerate: boolean;
  brake: boolean;
  nitro: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  speedKmh: number;
  distance: number;
  highScore: number;
  nitro: number; // 0..100
  isNitroActive: boolean;
  topSpeedKmh: number;
  nearMissCount: number;
  isNewRecord: boolean;
  nearMissFlash: number; // incremented on near miss for UI callout
}

interface SceneryProp {
  group: THREE.Group;
  z: number;
  baseX: number;
}

interface DebrisParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

const HIGH_SCORE_KEY = 'speed_racer_high_score_v1';
const ROAD_WIDTH = 14.4;
const ROAD_HALF = ROAD_WIDTH * 0.5;
const LANE_CENTERS = [-5.25, -1.75, 1.75, 5.25];
const PLAYER_X_LIMIT = 5.85;
const CORRIDOR_LENGTH = 260;
const RECYCLE_Z = 28;
const SPAWN_FAR_Z = -232;

// Pre-allocated math helpers (zero GC in loop)
const _v3 = new THREE.Vector3();

export class SpeedRacerEngine {
  private container: HTMLElement;
  private sound: SoundEngine;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onContextLostCb?: () => void;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private isSoftwareGl = false;

  private roadTex!: THREE.CanvasTexture;
  private curbTex!: THREE.CanvasTexture;
  private grassTex!: THREE.CanvasTexture;
  private shadowTex!: THREE.CanvasTexture;

  private playerCar!: PlayerCarRig;
  private trafficCars: TrafficCarRig[] = [];
  private trees: SceneryProp[] = [];
  private buildings: SceneryProp[] = [];
  private lamps: SceneryProp[] = [];
  private guardrailPosts: SceneryProp[] = [];
  private speedStreaks: THREE.Mesh[] = [];
  private debris: DebrisParticle[] = [];

  private inputs: ControlInputs = {
    left: false,
    right: false,
    accelerate: false,
    brake: false,
    nitro: false,
  };

  private phase: GamePhase = 'start';
  private playerX = 1.75;
  private playerVx = 0;
  private forwardSpeed = 24; // m/s (world units/sec)
  private distance = 0;
  private bonusDistance = 0;
  private highScore = 0;
  private topSpeedKmh = 0;
  private nearMissCount = 0;
  private nearMissFlash = 0;
  private isNewRecord = false;
  private nitro = 100;
  private isNitroActive = false;

  private cameraShake = 0;
  private cameraRoll = 0;
  private currentFov = 60;
  private showcaseTime = 0;

  private frameId = 0;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private disposed = false;

  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    container: HTMLElement,
    sound: SoundEngine,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onContextLost?: () => void,
  ) {
    this.container = container;
    this.sound = sound;
    this.onHudUpdate = onHudUpdate;
    this.onContextLostCb = onContextLost;

    try {
      const saved = localStorage.getItem(HIGH_SCORE_KEY);
      if (saved) this.highScore = Math.max(0, parseInt(saved, 10) || 0);
    } catch {
      this.highScore = 0;
    }

    this.initScene();
    this.lastTime = performance.now();
    this.emitHud();
    this.tick();
  }

  private detectSoftwareGl(): boolean {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return false;
    }
  }

  private initScene(): void {
    this.isSoftwareGl = this.detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const fogColor = new THREE.Color(0x2a1f3d);
    this.scene.background = fogColor;
    this.scene.fog = new THREE.FogExp2(0x3a2548, 0.0068);

    // Mandatory RoomEnvironment studio reflections for metallic car paint & glass
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = envTex;
    this.disposables.push(envTex);
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.2, 420);
    this.camera.position.set(0, 3.6, 8.2);
    this.camera.lookAt(0, 1.0, -14);

    // Three-point outdoor golden-hour lighting rig
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x3b2640, 0.85);
    this.scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xffd7a1, 2.1);
    sunLight.position.set(18, 28, -32);
    if (!this.isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 95;
      sunLight.shadow.camera.left = -22;
      sunLight.shadow.camera.right = 22;
      sunLight.shadow.camera.top = 24;
      sunLight.shadow.camera.bottom = -24;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.02;
    }
    this.scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.7);
    rimLight.position.set(-16, 12, 18);
    this.scene.add(rimLight);

    // Procedural Textures
    const maxAniso = this.isSoftwareGl
      ? 1
      : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.roadTex = createHighwayTexture(maxAniso);
    this.curbTex = createCurbTexture(maxAniso);
    this.grassTex = createGrassTexture(maxAniso);
    this.shadowTex = createContactShadowTexture();
    const skyTex = createSkyTexture();
    const facadeGlass = createBuildingFacadeTexture('glass', maxAniso);
    const facadeAmber = createBuildingFacadeTexture('amber', maxAniso);
    const facadeSlate = createBuildingFacadeTexture('slate', maxAniso);

    this.disposables.push(
      this.roadTex,
      this.curbTex,
      this.grassTex,
      this.shadowTex,
      skyTex,
      facadeGlass,
      facadeAmber,
      facadeSlate,
    );

    // Sky Dome
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(320, 24, 16),
      new THREE.MeshBasicMaterial({
        map: skyTex,
        side: THREE.BackSide,
        fog: false,
      }),
    );
    skyDome.rotation.y = Math.PI; // Align sun toward -Z horizon
    this.scene.add(skyDome);

    // Infinite Ground & Highway Corridor
    const grassGeo = new THREE.PlaneGeometry(340, 340);
    const grassMat = new THREE.MeshStandardMaterial({
      map: this.grassTex,
      roughness: 0.95,
      metalness: 0.02,
    });
    const ground = new THREE.Mesh(grassGeo, grassMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -110);
    ground.receiveShadow = true;
    this.scene.add(ground);

    const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, 320);
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.roadTex,
      roughness: 0.65,
      metalness: 0.08,
    });
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.02, -110);
    road.receiveShadow = true;
    this.scene.add(road);

    // Racing Curbs on Left & Right Edges (offset >= 0.02 on Y to prevent Z-fighting)
    const curbGeo = new THREE.PlaneGeometry(0.9, 320);
    const curbMat = new THREE.MeshStandardMaterial({
      map: this.curbTex,
      roughness: 0.72,
    });
    const curbL = new THREE.Mesh(curbGeo, curbMat);
    curbL.rotation.x = -Math.PI / 2;
    curbL.position.set(-ROAD_HALF - 0.45, 0.035, -110);
    const curbR = curbL.clone();
    curbR.position.x = ROAD_HALF + 0.45;
    this.scene.add(curbL, curbR);

    // Continuous Steel Guardrails along shoulders
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.75,
      roughness: 0.3,
    });
    const railGeo = new THREE.BoxGeometry(0.16, 0.28, 320);
    const railL = new THREE.Mesh(railGeo, railMat);
    railL.position.set(-ROAD_HALF - 1.15, 0.62, -110);
    const railR = railL.clone();
    railR.position.x = ROAD_HALF + 1.15;
    this.scene.add(railL, railR);

    // Guardrail Posts
    const postGeo = new THREE.BoxGeometry(0.14, 0.78, 0.14);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.6,
      roughness: 0.45,
    });
    for (let z = 20; z > -240; z -= 8) {
      for (const side of [-1, 1]) {
        const g = new THREE.Group();
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.y = 0.39;
        g.add(post);
        const bx = side * (ROAD_HALF + 1.25);
        g.position.set(bx, 0, z);
        this.scene.add(g);
        this.guardrailPosts.push({ group: g, z, baseX: bx });
      }
    }

    // Highway Streetlamps every 28m
    for (let z = 14; z > -240; z -= 28) {
      for (const side of [-1, 1]) {
        const lamp = createStreetLamp(side < 0);
        const bx = side * (ROAD_HALF + 1.85);
        lamp.position.set(bx, 0, z);
        this.scene.add(lamp);
        this.lamps.push({ group: lamp, z, baseX: bx });
      }
    }

    // Multi-part Trees flanking the highway
    for (let i = 0; i < 36; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 18 - i * 7.2 + (Math.random() - 0.5) * 3;
      const bx = side * (ROAD_HALF + 4.2 + Math.random() * 6.5);
      const tree = createTreeGroup(i % 3 === 0 ? 'broadleaf' : 'pine');
      const s = 0.85 + Math.random() * 0.45;
      tree.scale.setScalar(s);
      tree.rotation.y = Math.random() * Math.PI * 2;
      tree.position.set(bx, 0, z);
      this.scene.add(tree);
      this.trees.push({ group: tree, z, baseX: bx });
    }

    // Skyline City Buildings behind tree line
    const facades = [facadeGlass, facadeAmber, facadeSlate];
    const trimColors = [0x1e293b, 0x27272a, 0x1e1b4b];
    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 10 - i * 10.8;
      const w = 8 + Math.random() * 6;
      const d = 8 + Math.random() * 7;
      const h = 15 + Math.random() * 30;
      const bx = side * (ROAD_HALF + 16 + w * 0.5 + Math.random() * 14);
      const building = createBuildingGroup(
        w,
        h,
        d,
        facades[i % facades.length],
        trimColors[i % trimColors.length],
      );
      building.position.set(bx, 0, z);
      this.scene.add(building);
      this.buildings.push({ group: building, z, baseX: bx });
    }

    // Player Car
    this.playerCar = createPlayerCar(this.shadowTex);
    this.playerCar.group.position.set(this.playerX, 0, 0);
    this.scene.add(this.playerCar.group);

    // Pooled AI Traffic Cars (10 cars)
    const variants: TrafficVariant[] = ['coupe', 'sedan', 'hatch', 'suv'];
    for (let i = 0; i < 10; i++) {
      const car = createTrafficCar(variants[i % variants.length], this.shadowTex, i);
      this.scene.add(car.group);
      this.trafficCars.push(car);
    }
    this.resetTrafficPositions();

    // High-speed / Nitro air streak lines
    const streakGeo = new THREE.BoxGeometry(0.035, 0.035, 3.8);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.55,
    });
    for (let i = 0; i < 24; i++) {
      const streak = new THREE.Mesh(streakGeo, streakMat);
      streak.position.set(
        (Math.random() - 0.5) * 18,
        0.7 + Math.random() * 4.5,
        -10 - Math.random() * 90,
      );
      streak.visible = false;
      this.scene.add(streak);
      this.speedStreaks.push(streak);
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.onContextLostCb?.();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (width <= 0 || height <= 0) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
  };

  public setInputs(next: Partial<ControlInputs>): void {
    Object.assign(this.inputs, next);
  }

  public startGame(): void {
    this.clearDebris();
    this.phase = 'playing';
    this.playerX = LANE_CENTERS[2]; // Start in inner-right lane
    this.playerVx = 0;
    this.forwardSpeed = 24; // ~86 km/h rolling start
    this.distance = 0;
    this.bonusDistance = 0;
    this.topSpeedKmh = 86;
    this.nearMissCount = 0;
    this.isNewRecord = false;
    this.nitro = 100;
    this.isNitroActive = false;
    this.cameraShake = 0;
    this.cameraRoll = 0;

    this.playerCar.group.position.set(this.playerX, 0, 0);
    this.playerCar.group.rotation.set(0, 0, 0);
    this.playerCar.bodyPivot.rotation.set(0, 0, 0);

    this.resetTrafficPositions();
    this.sound.startRaceAudio();
    this.emitHud();
  }

  private resetTrafficPositions(): void {
    // Space traffic cars well ahead of player with guaranteed open lane gaps
    for (let i = 0; i < this.trafficCars.length; i++) {
      const car = this.trafficCars[i];
      const zSlot = -52 - i * 24 - Math.random() * 8;
      const lane = (i * 3 + Math.floor(Math.random() * 2)) % LANE_CENTERS.length;
      car.lane = lane;
      car.speed = 14 + Math.random() * 11;
      car.passed = false;
      car.nearMissAwarded = false;
      car.group.position.set(LANE_CENTERS[lane], 0, zSlot);
    }
  }

  private respawnTrafficCar(car: TrafficCarRig): void {
    // Pick a lane that isn't closely occupied near SPAWN_FAR_Z, and avoid blocking all 4 lanes
    const difficulty = Math.min(1, this.distance / 3500);
    const baseSpawnZ = SPAWN_FAR_Z - Math.random() * 35;

    const laneScores = LANE_CENTERS.map((_, laneIdx) => {
      let minDist = 999;
      for (const other of this.trafficCars) {
        if (other === car) continue;
        if (other.lane === laneIdx) {
          minDist = Math.min(minDist, Math.abs(other.group.position.z - baseSpawnZ));
        }
      }
      return { laneIdx, minDist };
    });

    // Ensure at least one lane stays open around this Z band
    const occupiedNearBand = this.trafficCars.filter(
      (o) => o !== car && Math.abs(o.group.position.z - baseSpawnZ) < 16,
    );
    const blockedLanes = new Set(occupiedNearBand.map((o) => o.lane));

    laneScores.sort((a, b) => b.minDist - a.minDist);
    let chosenLane = laneScores[0].laneIdx;
    for (const candidate of laneScores) {
      if (!blockedLanes.has(candidate.laneIdx) || blockedLanes.size < 3) {
        if (candidate.minDist > 18) {
          chosenLane = candidate.laneIdx;
          break;
        }
      }
    }

    car.lane = chosenLane;
    car.speed = 14 + Math.random() * (11 + difficulty * 9);
    car.passed = false;
    car.nearMissAwarded = false;
    car.group.position.set(LANE_CENTERS[chosenLane], 0, baseSpawnZ);
  }

  private spawnCrashDebris(x: number, z: number): void {
    const colors = [0xff2a3c, 0xfbbf24, 0xf97316, 0xe2e8f0, 0x38bdf8];
    const geo = new THREE.BoxGeometry(0.22, 0.14, 0.28);

    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x + (Math.random() - 0.5) * 1.2, 0.7 + Math.random() * 0.6, z - 1.2);
      this.scene.add(mesh);
      this.debris.push({
        mesh,
        vx: (Math.random() - 0.5) * 14,
        vy: 4 + Math.random() * 9,
        vz: (Math.random() - 0.5) * 14,
        life: 1.4 + Math.random() * 0.6,
      });
    }
  }

  private clearDebris(): void {
    for (const d of this.debris) {
      this.scene.remove(d.mesh);
      (d.mesh.material as THREE.Material).dispose();
    }
    this.debris = [];
  }

  private triggerCrash(): void {
    this.phase = 'gameover';
    this.isNitroActive = false;
    this.cameraShake = 1.0;
    this.sound.playCrash();
    this.sound.stopEngineAndMusic();
    this.spawnCrashDebris(this.playerX, 0);

    for (const flame of this.playerCar.nitroFlames) {
      flame.visible = false;
    }

    const finalScore = Math.floor(this.distance + this.bonusDistance);
    if (finalScore > this.highScore) {
      this.highScore = finalScore;
      this.isNewRecord = true;
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(finalScore));
      } catch {
        // ignore storage restrictions
      }
    }

    this.emitHud();
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    this.update(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private update(dt: number): void {
    if (this.phase === 'start') {
      this.showcaseTime += dt;
      // Living highway preview on Start screen
      const previewSpeed = 20;
      this.scrollWorld(previewSpeed, dt);
      for (const car of this.trafficCars) {
        car.group.position.z += (previewSpeed - car.speed) * dt;
        for (const w of car.wheels) w.rotation.x -= car.speed * dt * 2.2;
        if (car.group.position.z > RECYCLE_Z) {
          this.respawnTrafficCar(car);
        }
      }
      for (const w of this.playerCar.wheels) w.rotation.x -= previewSpeed * dt * 2.2;

      // Gentle cinematic camera orbit behind car on start screen
      const camX = Math.sin(this.showcaseTime * 0.45) * 1.9 + this.playerX * 0.4;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, camX, 4, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, 3.15, 4, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, 7.6, 4, dt);
      _v3.set(this.playerX * 0.4, 1.0, -10);
      this.camera.lookAt(_v3);
      return;
    }

    if (this.phase === 'gameover') {
      // Update crash debris & camera shake settle
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.9);
      this.forwardSpeed = THREE.MathUtils.damp(this.forwardSpeed, 0, 4.5, dt);

      for (const d of this.debris) {
        d.life -= dt;
        d.vy -= 22 * dt;
        d.mesh.position.x += d.vx * dt;
        d.mesh.position.y = Math.max(0.08, d.mesh.position.y + d.vy * dt);
        if (d.mesh.position.y <= 0.09) d.vy *= -0.35;
        d.mesh.position.z += d.vz * dt;
        d.mesh.rotation.x += dt * 7;
        d.mesh.rotation.z += dt * 5;
        d.mesh.visible = d.life > 0;
      }

      const shakeX = (Math.random() - 0.5) * this.cameraShake * 0.55;
      const shakeY = (Math.random() - 0.5) * this.cameraShake * 0.4;
      this.camera.position.x = THREE.MathUtils.damp(
        this.camera.position.x,
        this.playerX * 0.75 + shakeX,
        6,
        dt,
      );
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, 4.2 + shakeY, 6, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, 9.6, 6, dt);
      _v3.set(this.playerX, 0.9, -4);
      this.camera.lookAt(_v3);
      return;
    }

    // === PLAYING STATE ===
    // 1. Nitro Logic
    const wantsNitro = this.inputs.nitro && this.nitro > 1;
    if (wantsNitro) {
      this.isNitroActive = true;
      this.nitro = Math.max(0, this.nitro - 28 * dt);
      if (this.nitro <= 0.5) this.isNitroActive = false;
    } else {
      this.isNitroActive = false;
      this.nitro = Math.min(100, this.nitro + 9.5 * dt);
    }

    // 2. Longitudinal Speed Physics
    const difficultyBoost = Math.min(10, this.distance * 0.0025);
    const maxCruiseSpeed = 62 + difficultyBoost; // ~223 km/h normal max
    const nitroMaxSpeed = 88 + difficultyBoost; // ~317 km/h nitro max
    const minSpeed = 10; // ~36 km/h

    if (this.isNitroActive) {
      this.forwardSpeed = THREE.MathUtils.damp(this.forwardSpeed, nitroMaxSpeed, 4.2, dt);
    } else if (this.inputs.accelerate && !this.inputs.brake) {
      this.forwardSpeed = THREE.MathUtils.damp(this.forwardSpeed, maxCruiseSpeed, 2.1, dt);
    } else if (this.inputs.brake) {
      this.forwardSpeed = THREE.MathUtils.damp(this.forwardSpeed, minSpeed, 5.2, dt);
    } else {
      // Natural coasting speed so highway racing feels responsive on touch & desktop
      const coastTarget = Math.min(this.forwardSpeed, 28);
      this.forwardSpeed = THREE.MathUtils.damp(
        this.forwardSpeed,
        Math.max(18, coastTarget),
        0.85,
        dt,
      );
    }

    const speedKmh = Math.round(this.forwardSpeed * 3.6);
    if (speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

    // 3. Brake lights & Nitro exhaust flames
    this.playerCar.brakeLights.emissiveIntensity = this.inputs.brake ? 3.8 : 1.35;
    for (let i = 0; i < this.playerCar.nitroFlames.length; i++) {
      const flame = this.playerCar.nitroFlames[i];
      flame.visible = this.isNitroActive;
      if (this.isNitroActive) {
        const flicker = 0.85 + Math.random() * 0.55;
        flame.scale.set(1, 1, flicker);
      }
    }

    // 4. Lateral Steering & Body Roll
    const steerInput = (this.inputs.right ? 1 : 0) - (this.inputs.left ? 1 : 0);
    const steerAuthority = 11.5 + Math.min(4.5, this.forwardSpeed * 0.06);
    const targetVx = steerInput * steerAuthority;
    this.playerVx = THREE.MathUtils.damp(this.playerVx, targetVx, 14, dt);
    this.playerX = THREE.MathUtils.clamp(
      this.playerX + this.playerVx * dt,
      -PLAYER_X_LIMIT,
      PLAYER_X_LIMIT,
    );

    this.playerCar.group.position.x = this.playerX;

    // Subtle yaw + suspension roll on turns
    const targetYaw = -this.playerVx * 0.016;
    const targetRoll = -this.playerVx * 0.012;
    const targetPitch = this.isNitroActive
      ? 0.032
      : this.inputs.brake
        ? -0.028
        : this.inputs.accelerate
          ? 0.014
          : 0;

    this.playerCar.group.rotation.y = THREE.MathUtils.damp(
      this.playerCar.group.rotation.y,
      targetYaw,
      12,
      dt,
    );
    this.playerCar.bodyPivot.rotation.z = THREE.MathUtils.damp(
      this.playerCar.bodyPivot.rotation.z,
      targetRoll,
      12,
      dt,
    );
    this.playerCar.bodyPivot.rotation.x = THREE.MathUtils.damp(
      this.playerCar.bodyPivot.rotation.x,
      targetPitch,
      10,
      dt,
    );

    // Front wheel steering angle & all wheel spin
    for (const pivot of this.playerCar.frontWheelPivots) {
      pivot.rotation.y = THREE.MathUtils.damp(pivot.rotation.y, -steerInput * 0.28, 15, dt);
    }
    for (const w of this.playerCar.wheels) {
      w.rotation.x -= this.forwardSpeed * dt * 2.4;
    }

    // 5. Distance Score & Audio Engine Update
    this.distance += this.forwardSpeed * dt;
    this.sound.updateEngine(this.forwardSpeed / 65, this.isNitroActive, true);

    // 6. Scroll Road, Curbs, Trees, Buildings, Streetlamps
    this.scrollWorld(this.forwardSpeed, dt);

    // 7. Speed Streaks Visual Cue
    const showStreaks = this.forwardSpeed > 44 || this.isNitroActive;
    for (const s of this.speedStreaks) {
      s.visible = showStreaks;
      if (showStreaks) {
        s.position.z += (this.forwardSpeed * 1.45) * dt;
        s.scale.z = this.isNitroActive ? 2.1 : 1.0;
        if (s.position.z > 12) {
          s.position.z = -75 - Math.random() * 55;
          s.position.x = (Math.random() - 0.5) * 18;
          s.position.y = 0.6 + Math.random() * 4.5;
        }
      }
    }

    // 8. AI Traffic Movement & Collision / Near-Miss Detection
    const pHalfW = 0.84;
    const pHalfL = 1.98;

    for (const car of this.trafficCars) {
      const relSpeed = this.forwardSpeed - car.speed;
      car.group.position.z += relSpeed * dt;
      for (const w of car.wheels) {
        w.rotation.x -= car.speed * dt * 2.2;
      }

      const dx = Math.abs(this.playerX - car.group.position.x);
      const dz = Math.abs(car.group.position.z);
      const hitW = pHalfW + car.width * 0.44;
      const hitL = pHalfL + car.length * 0.45;

      if (dx < hitW && dz < hitL) {
        this.triggerCrash();
        return;
      }

      // Near-miss bonus when closely overtaking at high speed
      if (!car.nearMissAwarded && car.group.position.z > 1.2 && car.group.position.z < 5.5) {
        if (dx < hitW + 1.05 && this.forwardSpeed > 34) {
          car.nearMissAwarded = true;
          this.nearMissCount += 1;
          this.bonusDistance += 50;
          this.nearMissFlash += 1;
          this.nitro = Math.min(100, this.nitro + 18);
          this.sound.playNearMiss();
        }
      }

      if (car.group.position.z > RECYCLE_Z || car.group.position.z < -300) {
        this.respawnTrafficCar(car);
      }
    }

    // 9. Third-Person Chase Camera Choreography
    const targetFov = this.isNitroActive ? 74 : 58 + (this.forwardSpeed / 70) * 8;
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 6, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    const nitroJitterX = this.isNitroActive ? (Math.random() - 0.5) * 0.08 : 0;
    const nitroJitterY = this.isNitroActive ? (Math.random() - 0.5) * 0.05 : 0;

    const targetCamX = this.playerX * 0.82 + nitroJitterX;
    const targetCamY = 3.45 + (this.isNitroActive ? -0.25 : 0) + nitroJitterY;
    const targetCamZ = this.isNitroActive ? 7.35 : 8.1;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetCamX, 9, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetCamY, 8, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetCamZ, 8, dt);

    _v3.set(this.playerX * 0.92, 1.15, -14);
    this.camera.lookAt(_v3);

    this.cameraRoll = THREE.MathUtils.damp(this.cameraRoll, -steerInput * 0.032, 8, dt);
    this.camera.rotation.z += this.cameraRoll;

    // 10. Throttled HUD state emission (~20fps for crisp speedometer without React churn)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.048) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private scrollWorld(speed: number, dt: number): void {
    // Scroll road, curb, grass UV offsets seamlessly matched to world speed
    this.roadTex.offset.y += (speed * dt) / (320 / 14);
    this.curbTex.offset.y += (speed * dt) / (320 / 24);
    this.grassTex.offset.y += (speed * dt) / (340 / 32);

    const recycleProp = (item: SceneryProp) => {
      item.z += speed * dt;
      if (item.z > RECYCLE_Z) {
        item.z -= CORRIDOR_LENGTH;
      }
      item.group.position.z = item.z;
    };

    for (const p of this.guardrailPosts) recycleProp(p);
    for (const l of this.lamps) recycleProp(l);
    for (const t of this.trees) recycleProp(t);
    for (const b of this.buildings) recycleProp(b);
  }

  private emitHud(): void {
    const totalDist = Math.floor(this.distance + this.bonusDistance);
    const liveBest = Math.max(this.highScore, totalDist);
    this.onHudUpdate({
      phase: this.phase,
      speedKmh: this.phase === 'playing' ? Math.round(this.forwardSpeed * 3.6) : 0,
      distance: totalDist,
      highScore: liveBest,
      nitro: Math.round(this.nitro),
      isNitroActive: this.isNitroActive,
      topSpeedKmh: this.topSpeedKmh,
      nearMissCount: this.nearMissCount,
      isNewRecord: this.isNewRecord,
      nearMissFlash: this.nearMissFlash,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });

    for (const d of this.disposables) {
      d.dispose();
    }

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
