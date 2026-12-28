import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CAMERA_PRESETS, MOODS, clamp, fitFov, type CameraPreset } from "./constants";
import {
  createEnvironment,
  lerpEnvState,
  makeEnvState,
  writeMood,
  type EnvState,
  type EnvironmentRig,
} from "./environment";
import { buildStadium, type StadiumHandles } from "./stadium";
import { buildCity, type CityHandles } from "./city";
import { TifoLayer, type TifoSection, type TifoStyle } from "./tifo";

export interface StadiumSceneOptions {
  container: HTMLElement;
  presetId?: string;
  moodIndex?: number;
  cameraOverride?: { cam: [number, number, number]; look: [number, number, number] };
  /** the club's two colours, for the seats and the crowd */
  colors?: [string, string];
  autoRotate?: boolean;
  onCamera?: (bearingDeg: number) => void;
  onError?: (message: string) => void;
}

interface Flight {
  fromPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toPos: THREE.Vector3;
  toTarget: THREE.Vector3;
  t: number;
  duration: number;
  fovFrom: number;
  fovTo: number;
}

const MIN_DISTANCE = 3.5;
const MAX_DISTANCE = 1050;

export class StadiumScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly tifos = new TifoLayer();

  private container: HTMLElement;
  private env: EnvironmentRig;
  private stadium: StadiumHandles;
  private city: CityHandles;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private paused = false;

  private fromState: EnvState = makeEnvState();
  private toState: EnvState = makeEnvState();
  private curState: EnvState = makeEnvState();
  private blend = 1;
  private blendDuration = 1.6;

  private flight: Flight | null = null;
  private lastPreset: CameraPreset | null = null;
  private onCamera?: (bearingDeg: number) => void;
  private lastBearing = -999;
  private resizeObserver: ResizeObserver;
  private disposed = false;
  private moodIndex = 1;
  private presetId = "aerial";
  private width = 1;
  private height = 1;

  constructor(options: StadiumSceneOptions) {
    this.container = options.container;
    this.onCamera = options.onCamera;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
        alpha: false,
      });
    } catch (err) {
      options.onError?.("تعذّر تشغيل WebGL في هذا المتصفح");
      throw err;
    }
    this.renderer = renderer;
    const canvas = renderer.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.touchAction = "none";
    canvas.setAttribute("aria-label", "مجسم تفاعلي ثلاثي الأبعاد لستاد القاهرة الدولي");
    this.container.appendChild(canvas);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(46, 1, 0.5, 7000);

    this.width = Math.max(1, this.container.clientWidth);
    this.height = Math.max(1, this.container.clientHeight);
    renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    /* ---------- content ---------- */
    this.env = createEnvironment(this.scene);
    this.stadium = buildStadium(options.colors);
    this.scene.add(this.stadium.group);
    this.city = buildCity();
    this.scene.add(this.city.group);
    this.scene.add(this.tifos.group);

    /* ---------- controls ---------- */
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.rotateSpeed = 0.62;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.85;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = MIN_DISTANCE;
    this.controls.maxDistance = MAX_DISTANCE;
    this.controls.maxPolarAngle = Math.PI * 0.4995;
    this.controls.minPolarAngle = 0.06;
    this.controls.autoRotateSpeed = 0.42;
    this.controls.autoRotate = options.autoRotate ?? false;
    this.controls.addEventListener("start", () => {
      this.flight = null;
    });

    /* ---------- initial camera / mood ---------- */
    const startPreset =
      CAMERA_PRESETS.find((p) => p.id === options.presetId) ?? CAMERA_PRESETS[0];
    this.presetId = startPreset.id;
    this.setPreset(startPreset, true);

    if (options.cameraOverride) {
      const { cam, look } = options.cameraOverride;
      this.camera.position.set(cam[0], cam[1], cam[2]);
      this.controls.target.set(look[0], look[1], look[2]);
      this.controls.update();
    }

    const moodIndex =
      typeof options.moodIndex === "number"
        ? clamp(Math.round(options.moodIndex), 0, MOODS.length - 1)
        : 1;
    this.moodIndex = moodIndex;
    writeMood(MOODS[moodIndex], this.fromState);
    writeMood(MOODS[moodIndex], this.toState);
    this.curState = makeEnvState();
    lerpEnvState(this.fromState, this.toState, 1, this.curState);
    this.blend = 1;
    this.applyState();

    /* ---------- resize ---------- */
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    /* ---------- run ---------- */
    this.renderer.render(this.scene, this.camera);
    this.renderer.setAnimationLoop(() => this.tick());
  }

  /* ---------------------------------------------------------------- */
  /*  Public API                                                      */
  /* ---------------------------------------------------------------- */

  getMoodIndex(): number {
    return this.moodIndex;
  }

  getPresetId(): string {
    return this.presetId;
  }

  setMood(index: number, immediate = false): void {
    const i = clamp(index, 0, MOODS.length - 1);
    if (i === this.moodIndex && !immediate) return;
    this.moodIndex = i;
    lerpEnvState(this.fromState, this.toState, 1, this.fromState);
    writeMood(MOODS[i], this.toState);
    if (immediate) {
      lerpEnvState(this.fromState, this.toState, 1, this.curState);
      this.blend = 1;
      this.applyState();
    } else {
      this.blend = 0;
      this.blendDuration = 1.7;
    }
  }

  setPreset(idOrPreset: string | CameraPreset, immediate = false): void {
    const preset =
      typeof idOrPreset === "string"
        ? CAMERA_PRESETS.find((p) => p.id === idOrPreset) ?? CAMERA_PRESETS[0]
        : idOrPreset;
    this.presetId = preset.id;
    this.lastPreset = preset;
    /* The poses are composed for a wide screen. A tall one keeps the same eye and opens the
       lens instead of backing away - backing away would put the camera inside the stand behind
       it on the pitch shot, and outside the bowl on the stand shot. */
    const aspect = this.camera.aspect || 1;
    const target = new THREE.Vector3(...preset.target);
    const destPos = new THREE.Vector3(...preset.position);
    const destFov = fitFov(preset.fov ?? 46, aspect);

    if (immediate) {
      this.camera.position.copy(destPos);
      this.controls.target.copy(target);
      this.camera.fov = destFov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.flight = null;
      return;
    }
    this.flight = {
      fromPos: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      toPos: destPos,
      toTarget: target,
      t: 0,
      duration: 1.9,
      fovFrom: this.camera.fov,
      fovTo: destFov,
    };
  }

  /** Jumps straight to the pose the camera is travelling to, without the move. */
  snap(): void {
    if (this.lastPreset) this.setPreset(this.lastPreset, true);
  }

  setAutoRotate(on: boolean): void {
    this.controls.autoRotate = on;
  }

  setCrowd(on: boolean): void {
    this.stadium.setCrowd(on);
  }

  /** Draws a stand's tifo, or clears it when the spec is null. */
  setTifo(section: TifoSection, spec: { style: TifoStyle; size: number; image: HTMLImageElement | null } | null): void {
    this.tifos.set(section, spec);
  }

  /** Puts the camera exactly where the entrance's director asks, for one frame. */
  shoot(eye: [number, number, number], look: [number, number, number], fov: number): void {
    this.flight = null;
    this.camera.position.set(eye[0], eye[1], eye[2]);
    this.controls.target.set(look[0], look[1], look[2]);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  /** One still at a fixed size, for the round's recap picture. */
  async grab(pose: CameraPreset, width: number, height: number): Promise<Blob | null> {
    const prev = { w: this.width, h: this.height, pos: this.camera.position.clone(), target: this.controls.target.clone(), fov: this.camera.fov };
    /* the server takes exactly width x height, so the screen's density is left out of it */
    const ratio = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = fitFov(pose.fov ?? 46, width / height);
    this.camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    this.controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
    this.camera.lookAt(this.controls.target);
    this.camera.updateProjectionMatrix();
    const shot = (type: string, quality: number) =>
      new Promise<Blob | null>((resolve) => {
        const canvas = this.renderer.domElement;
        if (typeof canvas.toBlob !== "function") return resolve(null);
        this.renderer.render(this.scene, this.camera);
        canvas.toBlob((b) => resolve(b), type, quality);
      });
    let blob = await shot("image/webp", 0.82);
    /* Safari cannot write WebP and hands back a PNG several times over the upload limit */
    const type = blob?.type === "image/webp" ? "image/webp" : "image/jpeg";
    for (const quality of [0.82, 0.65, 0.5]) {
      if (blob && blob.type === type && blob.size <= 400_000) break;
      blob = await shot(type, quality);
    }
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(prev.w || 640, prev.h || 360, false);
    this.camera.aspect = (prev.w || 640) / (prev.h || 360);
    this.camera.fov = prev.fov;
    this.camera.position.copy(prev.pos);
    this.controls.target.copy(prev.target);
    this.camera.updateProjectionMatrix();
    this.controls.update();
    return blob;
  }

  /** Repaints the seats and the crowd in the club's colours. */
  setClubColors(colors: [string, string]): void {
    this.stadium.setColors(colors);
  }

  /** Nudge the camera around the current pivot (degrees / zoom factor). */
  orbit(deltaAzDeg: number, deltaElDeg: number, deltaZoom: number): void {
    this.flight = null;
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta += THREE.MathUtils.degToRad(deltaAzDeg);
    sph.phi = clamp(sph.phi - THREE.MathUtils.degToRad(deltaElDeg), 0.07, Math.PI * 0.4995);
    sph.radius = clamp(sph.radius * (1 + deltaZoom), MIN_DISTANCE, MAX_DISTANCE);
    sph.makeSafe();
    offset.setFromSpherical(sph);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  resetView(): void {
    this.setPreset(CAMERA_PRESETS[0], false);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
      if (Array.isArray(mat)) mat.forEach((m) => disposeMaterial(m));
      else if (mat) disposeMaterial(mat);
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  /* ---------------------------------------------------------------- */
  /*  Internals                                                        */
  /* ---------------------------------------------------------------- */

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private applyState(): void {
    this.env.setState(this.curState);
    this.renderer.toneMappingExposure = this.curState.exposure;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private tick(): void {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.06);
    if (!this.paused) this.elapsed += dt;
    const time = this.elapsed;

    /* ---- mood transition ---- */
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendDuration);
      const t = this.blend;
      // smooth ease
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      lerpEnvState(this.fromState, this.toState, e, this.curState);
      this.applyState();
    }

    /* ---- camera flight ---- */
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / f.duration);
      const e = f.t < 0.5 ? 4 * f.t * f.t * f.t : 1 - Math.pow(-2 * f.t + 2, 3) / 2;
      this.camera.position.lerpVectors(f.fromPos, f.toPos, e);
      this.controls.target.lerpVectors(f.fromTarget, f.toTarget, e);
      this.camera.fov = f.fovFrom + (f.fovTo - f.fovFrom) * e;
      this.camera.updateProjectionMatrix();
      if (f.t >= 1) this.flight = null;
    }

    /* ---- orbit controls ---- */
    this.controls.update();
    // keep the pivot near the ground and around the stadium grounds
    const tg = this.controls.target;
    const cx = clamp(tg.x, -520, 520);
    const cz = clamp(tg.z, -620, 620);
    const cy = clamp(tg.y, 0.4, 95);
    if (cx !== tg.x || cy !== tg.y || cz !== tg.z) {
      const dx = cx - tg.x;
      const dy = cy - tg.y;
      const dz = cz - tg.z;
      tg.set(cx, cy, cz);
      this.camera.position.x += dx;
      this.camera.position.y += dy;
      this.camera.position.z += dz;
    }

    /* ---- animations ---- */
    const s = this.curState;
    this.env.update(time, s.night, this.camera.position);
    this.stadium.update(time, s.flood);
    this.city.update(time, Math.max(s.night * 0.92, s.windowGlow * 0.45));

    /* ---- gentle camera drift while idle on auto-rotate ---- */
    if (this.controls.autoRotate) {
      this.camera.position.y += Math.sin(time * 0.22) * 0.012 * (this.paused ? 0 : 1);
    }

    /* ---- compass callback ---- */
    if (this.onCamera) {
      const v = new THREE.Vector3().subVectors(this.controls.target, this.camera.position);
      const bearing = (Math.atan2(v.x, -v.z) * 180) / Math.PI;
      if (Math.abs(bearing - this.lastBearing) > 0.35) {
        this.lastBearing = bearing;
        this.onCamera(bearing);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}

function disposeMaterial(mat: THREE.Material): void {
  const m = mat as THREE.Material & { [key: string]: unknown };
  for (const key of Object.keys(m)) {
    const val = m[key];
    if (val instanceof THREE.Texture) val.dispose();
  }
  const uniforms = (m as unknown as { uniforms?: Record<string, { value: unknown }> }).uniforms;
  if (uniforms) {
    for (const key of Object.keys(uniforms)) {
      const val = uniforms[key]?.value;
      if (val instanceof THREE.Texture) val.dispose();
    }
  }
  mat.dispose();
}

export function moodCount(): number {
  return MOODS.length;
}
