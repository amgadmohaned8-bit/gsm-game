import * as THREE from "three";
import { Director } from "@/lib/football/presidentAnim";
import type { Mood, VisemeKey } from "@/lib/football/president";
import { GlbActor, ProceduralActor, type Actor } from "./actors";

export type Quality = "low" | "medium" | "high";

export type SceneOptions = {
  quality: Quality;
  clubName: string;
  clubColor: string;
  trophies: number;
  mood: Mood;
  /** a rigged avatar. When it is missing or fails to load, the built-in president sits there instead. */
  glbUrl?: string;
  onModel?: (kind: "glb" | "builtin", info?: string) => void;
};

export type OfficeScene = {
  setMood(m: Mood): void;
  speak(track: VisemeKey[]): void;
  stop(): void;
  resize(): void;
  setPaused(p: boolean): void;
  dispose(): void;
};

const TIER = {
  low: { dpr: 1, shadows: false, aa: false, map: 0, fps: 30 },
  medium: { dpr: 1.5, shadows: true, aa: true, map: 1024, fps: 60 },
  high: { dpr: 2, shadows: true, aa: true, map: 2048, fps: 60 },
} as const;

function emblemTexture(name: string, color: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.translate(256, 256);
  g.fillStyle = "#c9a24a";
  g.beginPath();
  g.moveTo(0, -220); g.lineTo(180, -170); g.lineTo(180, 40); g.quadraticCurveTo(170, 170, 0, 230);
  g.quadraticCurveTo(-170, 170, -180, 40); g.lineTo(-180, -170); g.closePath(); g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, -196); g.lineTo(158, -153); g.lineTo(158, 38); g.quadraticCurveTo(150, 152, 0, 205);
  g.quadraticCurveTo(-150, 152, -158, 38); g.lineTo(-158, -153); g.closePath(); g.fill();
  g.fillStyle = "rgba(255,255,255,.12)";
  g.fillRect(-158, -153, 158, 360);
  g.fillStyle = "#fff";
  g.textAlign = "center"; g.textBaseline = "middle";
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 3).map((w) => w[0]).join("").toUpperCase() || "FC";
  g.font = `900 ${initials.length > 2 ? 110 : 140}px sans-serif`;
  g.fillText(initials, 0, -10);
  g.font = "700 30px sans-serif";
  g.fillStyle = "#c9a24a";
  g.fillText("★ ★ ★", 0, 100);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function photoTexture(seed: number, tint: string) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 176;
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, 176);
  sky.addColorStop(0, "#1b1f3a"); sky.addColorStop(1, tint);
  g.fillStyle = sky; g.fillRect(0, 0, 256, 176);
  g.fillStyle = "#1c6b3a"; g.fillRect(0, 118, 256, 58);
  g.fillStyle = "rgba(255,255,255,.7)"; g.fillRect(0, 130, 256, 2);
  let s = seed * 9301 + 49297;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${200 + r() * 55 | 0},${150 + r() * 80 | 0},${120 + r() * 80 | 0},.8)`; g.fillRect(r() * 256, 60 + r() * 50, 3, 4); }
  for (let i = 0; i < 11; i++) {
    const x = 28 + i * 20;
    g.fillStyle = i % 2 ? "#ffffff" : tint; g.fillRect(x, 92, 11, 34);
    g.fillStyle = "#c78e66"; g.beginPath(); g.arc(x + 5.5, 86, 6, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function woodTexture() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#3a2316"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 140; i++) {
    g.strokeStyle = `rgba(${20 + (i * 7) % 40},${8 + (i * 3) % 20},4,${0.15 + (i % 5) * 0.04})`;
    g.lineWidth = 1 + (i % 3);
    g.beginPath(); const y = (i * 37) % 256; g.moveTo(0, y); g.bezierCurveTo(80, y + (i % 7) - 3, 170, y - (i % 5), 256, y + (i % 9) - 4); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  return t;
}

export async function createOfficeScene(canvas: HTMLCanvasElement, opt: SceneOptions): Promise<OfficeScene> {
  const T = TIER[opt.quality];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: T.aa, alpha: false, powerPreference: opt.quality === "low" ? "low-power" : "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, T.dpr));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = T.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0810);
  scene.fog = new THREE.Fog(0x0b0810, 5, 11);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 30);
  const camBase = new THREE.Vector3(0, 1.38, 3.1);
  const camLook = new THREE.Vector3(0, 1.22, 0.2);
  camera.position.copy(camBase);
  camera.lookAt(camLook);

  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T) => (disposables.push(o), o);
  const std = (color: number | string, rough = 0.6, metal = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
    track(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }));
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = scene) => {
    track(g);
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = T.shadows;
    o.receiveShadow = T.shadows;
    parent.add(o);
    return o;
  };

  // ---- room
  const floorMat = std(0x16111d, 0.35, 0.2);
  add(new THREE.PlaneGeometry(14, 14), floorMat, 0, 0, 0).rotation.x = -Math.PI / 2;
  const wallMat = std(0x241a33, 0.85);
  add(new THREE.PlaneGeometry(14, 5), wallMat, 0, 2.5, -2.2);
  const wood = track(woodTexture());
  const panelMat = std(0x4a3022, 0.55, 0, { map: wood });
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(2.1, 3.2, 0.12), panelMat, s * 2.7, 1.6, -2.14);
  add(new THREE.BoxGeometry(14, 0.18, 0.2), std(0xc9a24a, 0.3, 1), 0, 3.25, -2.12);
  add(new THREE.BoxGeometry(14, 0.12, 0.14), std(0xc9a24a, 0.3, 1), 0, 0.08, -2.12);
  const rug = add(new THREE.CircleGeometry(1.9, 48), std(opt.clubColor, 0.95), 0, 0.005, 0.5);
  rug.rotation.x = -Math.PI / 2;
  rug.castShadow = false;

  // emblem behind him
  const emb = track(emblemTexture(opt.clubName, opt.clubColor));
  const emblem = add(new THREE.PlaneGeometry(1.3, 1.3), track(new THREE.MeshStandardMaterial({ map: emb, transparent: true, roughness: 0.4, metalness: 0.3, emissive: 0xffffff, emissiveMap: emb, emissiveIntensity: 0.18 })), 0, 2.15, -2.05);
  emblem.castShadow = false;

  // trophy shelf with real cups, as many as the club has won (up to 7)
  const gold = std(0xd9b44a, 0.22, 1);
  const shelfY = 1.15;
  add(new THREE.BoxGeometry(2.0, 0.05, 0.3), panelMat, -2.7, shelfY, -1.95);
  add(new THREE.BoxGeometry(2.0, 0.05, 0.3), panelMat, 2.7, shelfY, -1.95);
  add(new THREE.BoxGeometry(2.0, 0.05, 0.3), panelMat, -2.7, shelfY + 1.0, -1.95);
  const cups = Math.min(7, Math.max(0, opt.trophies));
  const spots = [[-3.2, shelfY], [-2.7, shelfY], [-2.2, shelfY], [2.2, shelfY], [2.7, shelfY], [3.2, shelfY], [-2.7, shelfY + 1.0]];
  for (let i = 0; i < cups; i++) {
    const [x, y] = spots[i];
    const cup = new THREE.Group();
    cup.position.set(x, y + 0.025, -1.95);
    add(new THREE.CylinderGeometry(0.09, 0.11, 0.05, 20), std(0x20160f, 0.4), 0, 0.025, 0, cup);
    add(new THREE.CylinderGeometry(0.03, 0.045, 0.2, 14), gold, 0, 0.15, 0, cup);
    add(new THREE.LatheGeometry([new THREE.Vector2(0.02, 0), new THREE.Vector2(0.09, 0.06), new THREE.Vector2(0.115, 0.15), new THREE.Vector2(0.1, 0.2), new THREE.Vector2(0.09, 0.19), new THREE.Vector2(0.09, 0.1), new THREE.Vector2(0.01, 0.03)], 24), gold, 0, 0.25, 0, cup);
    for (const s of [-1, 1]) { const h = add(new THREE.TorusGeometry(0.05, 0.008, 8, 16, Math.PI), gold, s * 0.11, 0.38, 0, cup); h.rotation.z = s * -Math.PI / 2; }
    scene.add(cup);
  }
  // club photos
  const frames: [number, number, number, string][] = [[-3.2, 2.15, 1, "#2a4d9b"], [-2.2, 2.0, 2, opt.clubColor], [2.2, 2.0, 3, opt.clubColor], [3.2, 2.2, 4, "#8a2a3a"], [2.7, 1.62, 5, "#2a7a5b"]];
  for (const [x, y, seed, tint] of frames) {
    const tx = track(photoTexture(seed, tint));
    const w = seed % 2 ? 0.62 : 0.5;
    add(new THREE.BoxGeometry(w + 0.07, w * 0.69 + 0.07, 0.04), std(0xc9a24a, 0.35, 0.9), x, y, -2.07);
    add(new THREE.PlaneGeometry(w, w * 0.69), track(new THREE.MeshBasicMaterial({ map: tx })), x, y, -2.045).castShadow = false;
  }

  // ---- desk
  const deskMat = std(0x3b2418, 0.32, 0.05, { map: wood });
  const desk = new THREE.Group();
  desk.position.set(0, 0, 0.78);
  scene.add(desk);
  add(new THREE.BoxGeometry(2.1, 0.07, 0.95), deskMat, 0, 0.76, 0, desk);
  add(new THREE.BoxGeometry(2.14, 0.012, 0.99), std(0xc9a24a, 0.3, 1), 0, 0.725, 0, desk);
  add(new THREE.BoxGeometry(2.0, 0.7, 0.06), deskMat, 0, 0.37, 0.4, desk);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.5, 0.7, 0.85), deskMat, s * 0.82, 0.37, 0, desk);
  add(new THREE.BoxGeometry(0.9, 0.012, 0.4), std(0x0f2a1c, 0.8), 0, 0.802, 0.12, desk); // leather pad
  // desk items: nameplate, lamp, pen stand, laptop
  const plate = add(new THREE.BoxGeometry(0.34, 0.07, 0.04), std(0xc9a24a, 0.25, 1), 0, 0.83, 0.3, desk);
  plate.rotation.x = -0.2;
  const lampBase = add(new THREE.CylinderGeometry(0.07, 0.08, 0.025, 20), gold, 0.78, 0.8, -0.1, desk);
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 8), gold, 0, 0.17, 0, lampBase);
  const shade = add(new THREE.CylinderGeometry(0.06, 0.14, 0.12, 24, 1, true), std(0x0e5b3c, 0.5, 0.1, { side: THREE.DoubleSide }), 0, 0.36, 0.02, lampBase);
  shade.rotation.x = 0.2;
  add(new THREE.CylinderGeometry(0.04, 0.04, 0.1, 14), std(0x20160f, 0.4), -0.78, 0.84, -0.12, desk);
  add(new THREE.BoxGeometry(0.34, 0.012, 0.24), std(0x222228, 0.3, 0.8), -0.5, 0.8, -0.05, desk);
  const lid = add(new THREE.BoxGeometry(0.34, 0.22, 0.01), std(0x222228, 0.3, 0.8), -0.5, 0.9, -0.17, desk);
  lid.rotation.x = -0.25;

  // ---- chair
  const leather = std(0x1a0f0a, 0.45, 0.1);
  const chair = new THREE.Group();
  chair.position.set(0, 0, 0);
  scene.add(chair);
  add(new THREE.BoxGeometry(0.58, 0.12, 0.54), leather, 0, 0.46, 0.02, chair);
  add(new THREE.BoxGeometry(0.62, 1.0, 0.12), leather, 0, 1.02, -0.3, chair).rotation.x = -0.08;
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.06, 0.05, 0.4), leather, s * 0.34, 0.68, 0.0, chair);
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 10), std(0x333338, 0.3, 0.9), 0, 0.28, 0, chair);

  // ---- lights: a warm key from the front-left, a cool rim from behind, soft fill, and the lamp
  scene.add(track(new THREE.HemisphereLight(0xb8a6ff, 0x2a1810, 0.55)));
  const key = new THREE.SpotLight(0xffe2bf, 90, 12, 0.5, 0.7, 1.6);
  key.position.set(-2.2, 3.4, 3.0);
  key.target.position.set(0, 1.2, 0.3);
  key.castShadow = T.shadows;
  if (T.shadows) { key.shadow.mapSize.set(T.map, T.map); key.shadow.bias = -0.0004; key.shadow.radius = 5; }
  scene.add(key, key.target);
  const rim = new THREE.SpotLight(0x9f7bff, 40, 10, 0.6, 0.8, 1.5);
  rim.position.set(2.5, 3, -1.5);
  rim.target.position.set(0, 1.3, 0.2);
  scene.add(rim, rim.target);
  const fill = new THREE.DirectionalLight(0x7da2ff, 0.35);
  fill.position.set(3, 1.8, 3);
  scene.add(fill);
  const lamp = new THREE.PointLight(0xffc880, 4, 2.6, 2);
  lamp.position.set(0.78, 1.25, 0.7);
  scene.add(lamp);
  const wash = new THREE.SpotLight(0xffd9a0, 30, 6, 0.5, 0.9, 1.5);
  wash.position.set(0, 3.2, -0.6);
  wash.target.position.set(0, 2.1, -2.05);
  scene.add(wash, wash.target);

  // ---- the president
  const tie = opt.clubColor;
  let actor: Actor = new ProceduralActor(tie);
  const place = (a: Actor) => { a.root.position.set(0, 0, 0.05); scene.add(a.root); };
  place(actor);
  opt.onModel?.("builtin");

  let disposed = false;
  if (opt.glbUrl) {
    void (async () => {
      try {
        const head = await fetch(opt.glbUrl!, { method: "HEAD" });
        if (!head.ok) return;
        const [{ GLTFLoader }, meshopt] = await Promise.all([
          import("three/examples/jsm/loaders/GLTFLoader.js"),
          import("three/examples/jsm/libs/meshopt_decoder.module.js").catch(() => null),
        ]);
        const loader = new GLTFLoader();
        if (meshopt?.MeshoptDecoder) loader.setMeshoptDecoder(meshopt.MeshoptDecoder);
        const gltf = await loader.loadAsync(opt.glbUrl!);
        if (disposed) return;
        const g = new GlbActor(gltf);
        scene.remove(actor.root);
        actor.dispose();
        actor = g;
        place(actor);
        opt.onModel?.("glb", `${g.found.bones} bones, ${g.found.morphs} face shapes`);
      } catch {
        /* keep the built-in president */
      }
    })();
  }

  // ---- loop
  const dir = new Director();
  dir.setMood(opt.mood, true);
  let paused = false;
  let raf = 0;
  let last = performance.now();
  let acc = 0;
  const step = 1000 / T.fps;
  const slow = { n: 0, t: 0 };

  const resize = () => {
    const w = canvas.clientWidth || 640;
    const h = canvas.clientHeight || 400;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // on a narrow phone screen, step the camera back so the desk and the face both fit
    const portrait = camera.aspect < 1;
    camera.fov = portrait ? 40 : 32;
    camBase.set(0, portrait ? 1.34 : 1.38, portrait ? 3.5 : 3.1);
    camera.updateProjectionMatrix();
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (paused || disposed) { last = now; return; }
    acc += now - last;
    const dtMs = now - last;
    last = now;
    if (acc < step * 0.9) return;
    const dt = Math.min(0.1, acc / 1000);
    acc = 0;

    // if a weak device keeps missing frames, drop the heavy parts once
    slow.t += dt; slow.n += dtMs > 40 ? 1 : 0;
    if (slow.t > 4) {
      if (slow.n > 40 && renderer.shadowMap.enabled) { renderer.shadowMap.enabled = false; key.castShadow = false; scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; }); renderer.setPixelRatio(1); resize(); }
      slow.t = 0; slow.n = 0;
    }

    const f = dir.update(dt);
    actor.apply(f, dt);
    const t = now / 1000;
    camera.position.set(
      camBase.x + Math.sin(t * 0.21) * 0.035 + f.shake * (Math.sin(t * 61) * 0.012),
      camBase.y + Math.sin(t * 0.17) * 0.012 + f.shake * (Math.cos(t * 73) * 0.012),
      camBase.z,
    );
    camera.lookAt(camLook);
    renderer.render(scene, camera);
  };

  const onLost = (e: Event) => { e.preventDefault(); paused = true; };
  const onRestored = () => { paused = false; };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  resize();
  raf = requestAnimationFrame(frame);

  return {
    setMood: (m) => dir.setMood(m),
    speak: (tr) => dir.speak(tr),
    stop: () => dir.stop(),
    resize,
    setPaused: (p) => { paused = p; },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      actor.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    },
  };
}
