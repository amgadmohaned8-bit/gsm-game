"use client";

// The stadium with each sponsor's own artwork painted on the seats.
//
// The mark is not type: the sponsor's logo file is turned into a mask (its ink,
// whether that ink is the drawn pixels or the knockout in a solid field), and
// that mask is drawn into the stand's rake as white, cut into seat-sized cells.
// A pick travels the camera to that stand and sweeps the mark along the rows.

import { useEffect, useRef } from "react";
import { getStadium } from "@/lib/stadium";
import { SPONSORS, sponsorOf, type Slots, type StandKey } from "@/lib/sponsors";

type Stand = {
  key: StandKey;
  w: number;
  h: number;
  pos: [number, number, number];
  nrm: [number, number, number];
  up: [number, number, number];
  /** where the mark sits across the rake, and how much of it it takes */
  at: number;
  size: number;
  /** where the camera settles when this stand is being filled */
  focus: [number, number, number];
  eye: [number, number, number];
};

const ENDP = 68;
const Z_RAKE = 45.6 + (6.0 - 1) / 0.5866;

const BASE_EYE: [number, number, number] = [-34, 40, 8];
const BASE_LOOK: [number, number, number] = [6, 11, 48];

const STANDS: Stand[] = [
  {
    key: "main",
    w: 150,
    h: 17,
    pos: [0, 6.3, Z_RAKE - 2.4],
    nrm: [0, 0.862, -0.506],
    up: [0, 0.506, 0.862],
    at: 0.24,
    size: 0.34,
    focus: [4, 10, 44],
    eye: [-24, 34, 14],
  },
  {
    key: "south",
    w: 150,
    h: 17,
    pos: [0, 6.3, -(Z_RAKE - 2.4)],
    nrm: [0, 0.862, 0.506],
    up: [0, 0.506, -0.862],
    at: 0.5,
    size: 0.34,
    focus: [-4, 10, -44],
    eye: [26, 36, -14],
  },
  {
    key: "north",
    w: 118,
    h: 10,
    pos: [ENDP, 8.0, 0],
    nrm: [-0.506, 0.862, 0],
    up: [0.862, 0.506, 0],
    at: 0.5,
    size: 0.42,
    focus: [62, 9, 2],
    eye: [22, 32, 30],
  },
  {
    key: "east",
    w: 118,
    h: 10,
    pos: [-ENDP, 8.0, 0],
    nrm: [0.506, 0.862, 0],
    up: [-0.862, 0.506, 0],
    at: 0.5,
    size: 0.42,
    focus: [-62, 9, -2],
    eye: [-22, 32, -30],
  },
];

type Props = {
  slots: Slots;
  anim: { stand: StandKey; tick: number; mode?: "pick" | "focus" } | null;
  onReady?: () => void;
  className?: string;
};

const TRAVEL_MS = 850;
const SWEEP_MS = 1100;
const HOLD_MS = 1500;

type Mask = { canvas: HTMLCanvasElement; w: number; h: number };

/**
 * The sponsor's artwork as a white mask.
 *
 * A file can hold its mark two ways: drawn pixels on transparency, or a solid
 * field with the mark knocked out. Which one it is decides what counts as ink,
 * so it is measured rather than assumed: a solid field fills its own bounding
 * box almost completely, a wordmark does not.
 */
function maskFrom(img: HTMLImageElement): Mask {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  const g = c.getContext("2d");
  if (!g) return { canvas: c, w: c.width, h: c.height };
  g.drawImage(img, 0, 0);
  let data: Uint8ClampedArray | null = null;
  try {
    data = g.getImageData(0, 0, c.width, c.height).data;
  } catch {
    return { canvas: c, w: c.width, h: c.height };
  }

  const W = c.width;
  const H = c.height;
  let opaque = 0;
  let minX = W;
  let minY = H;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const a = data[(y * W + x) * 4 + 3];
      if (a > 40) {
        opaque++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  const boxW = Math.max(1, maxX - minX + 1);
  const boxH = Math.max(1, maxY - minY + 1);
  const solidField = opaque / (boxW * boxH) > 0.9;
  const transparentShare = 1 - opaque / (W * H);

  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const og = out.getContext("2d");
  if (!og) return { canvas: out, w: W, h: H };
  const img2 = og.createImageData(W, H);
  const o = img2.data;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const a = data[i + 3];
      const r = data[i];
      const gg = data[i + 1];
      const b = data[i + 2];
      const white = r > 235 && gg > 235 && b > 235;
      let ink: boolean;
      if (solidField && transparentShare > 0.05) {
        // a solid field with the mark knocked out: the holes are the mark,
        // but only the holes inside the field, never the page around it
        const inside = x > minX + boxW * 0.02 && x < maxX - boxW * 0.02 && y > minY + boxH * 0.02 && y < maxY - boxH * 0.02;
        ink = inside && a < 40;
      } else {
        ink = a > 40 && !white;
      }
      o[i] = 255;
      o[i + 1] = 255;
      o[i + 2] = 255;
      o[i + 3] = ink ? 255 : 0;
    }
  }
  og.putImageData(img2, 0, 0);
  return { canvas: out, w: W, h: H };
}

export default function SponsorStands({ slots, anim, onReady, className }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const ready = useRef(false);
  const ctxRef = useRef<{
    paint: (stand: Stand, progress: number, name: string) => void;
    begin: (stand: Stand) => void;
    travel: (stand: Stand, t: number) => void;
    home: () => void;
    render: () => void;
    masks: Map<string, Mask>;
    cleanup: () => void;
  } | null>(null);

  useEffect(() => {
    let dead = false;
    let cleanup = () => {};

    (async () => {
      const [{ GLTFLoader }, { MeshoptDecoder }, THREE] = await Promise.all([
        import("three/examples/jsm/loaders/GLTFLoader.js"),
        import("three/examples/jsm/libs/meshopt_decoder.module.js"),
        import("three"),
      ]);

      const shared = await getStadium().catch(() => null);
      let scene: import("three").Object3D;
      let disposeScene = () => {};
      if (shared) {
        scene = shared.scene as import("three").Object3D;
      } else {
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const gltf = await loader.loadAsync("/stadium.glb");
        scene = gltf.scene;
        disposeScene = () => {
          scene.traverse((o) => {
            const m = o as unknown as { geometry?: { dispose(): void }; material?: unknown };
            m.geometry?.dispose();
            const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
            for (const mat of mats as { dispose(): void; map?: { dispose(): void } }[]) {
              mat.map?.dispose();
              mat.dispose();
            }
          });
        };
      }
      if (dead || !host.current) {
        disposeScene();
        return;
      }

      const el = host.current;
      const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      el.appendChild(renderer.domElement);
      renderer.domElement.style.cssText = "width:100%;height:100%;display:block";

      const camera = new THREE.PerspectiveCamera(58, 1, 0.2, 1200);
      camera.position.set(...BASE_EYE);
      camera.lookAt(...BASE_LOOK);

      const sceneWrap = new THREE.Scene();
      sceneWrap.background = new THREE.Color("#0b1526");
      // a cheap sky instead of a prefiltered room: the lights carry the depth and
      // this keeps the first open fast on a phone
      const envCanvas = document.createElement("canvas");
      envCanvas.width = 32;
      envCanvas.height = 16;
      const eg = envCanvas.getContext("2d");
      if (eg) {
        const grad = eg.createLinearGradient(0, 0, 0, 16);
        grad.addColorStop(0, "#8fb0d8");
        grad.addColorStop(0.55, "#31465c");
        grad.addColorStop(1, "#0a1018");
        eg.fillStyle = grad;
        eg.fillRect(0, 0, 32, 16);
      }
      const envTex = new THREE.CanvasTexture(envCanvas);
      envTex.mapping = THREE.EquirectangularReflectionMapping;
      envTex.colorSpace = THREE.SRGBColorSpace;
      sceneWrap.environment = envTex;

      // key light plus ambient, so the tiers and the roof truss keep their depth
      sceneWrap.add(new THREE.HemisphereLight(0xbcd6ff, 0x0a1018, 0.85));
      const key = new THREE.DirectionalLight(0xfff2dd, 4.6);
      key.position.set(70, 150, -130);
      sceneWrap.add(key);
      const rim = new THREE.DirectionalLight(0x9ec2ff, 1.1);
      rim.position.set(-90, 60, 90);
      sceneWrap.add(rim);
      const bounce = new THREE.DirectionalLight(0x2a4a3a, 0.5);
      bounce.position.set(0, -40, 0);
      sceneWrap.add(bounce);

      // the stadium's own materials: seat rows in the club red, steelwork quiet
      scene.traverse((o) => {
        const m = o as unknown as { isMesh?: boolean; material?: unknown };
        if (!m.isMesh) return;
        const mats = (Array.isArray(m.material) ? m.material : [m.material]) as {
          name?: string;
          color?: unknown;
          roughness?: number;
          metalness?: number;
          emissive?: unknown;
          emissiveIntensity?: number;
        }[];
        for (const mt of mats) {
          if (!mt) continue;
          const n = (mt.name || "").toLowerCase();
          if (n.includes("seat rows")) {
            mt.color = new THREE.Color("#c8102e");
            mt.roughness = 0.55;
            mt.emissive = new THREE.Color("#5c0a17");
            mt.emissiveIntensity = 0.22;
          } else if (n.includes("architectural concrete")) mt.color = new THREE.Color("#8892a0");
          else if (n.includes("dark grey painted steel")) mt.color = new THREE.Color("#232e3a");
          else if (n.includes("profiled steel cladding")) {
            mt.color = new THREE.Color("#323c47");
            mt.roughness = 0.9;
          } else if (n.includes("translucent polycarbonate")) mt.color = new THREE.Color("#3a4b58");
          else if (n.includes("aluminium screen")) mt.color = new THREE.Color("#55606c");
          else if (n.includes("curtain wall vision glass")) {
            mt.color = new THREE.Color("#16202a");
            mt.roughness = 0.25;
            mt.metalness = 0.5;
          } else if (n.includes("light grey painted steel")) mt.color = new THREE.Color("#5a646f");
          else if (n.includes("white painted steel")) mt.color = new THREE.Color("#a3b0bb");
        }
      });
      sceneWrap.add(scene);

      // the sponsor artwork, as white masks
      const masks = new Map<string, Mask>();
      await Promise.all(
        SPONSORS.map(
          (s) =>
            new Promise<void>((res) => {
              const img = new Image();
              img.onload = () => {
                masks.set(s.key, maskFrom(img));
                res();
              };
              img.onerror = () => res();
              img.src = s.logo;
            })
        )
      );
      if (dead || !host.current) {
        disposeScene();
        return;
      }

      const strips = new Map<StandKey, { canvas: HTMLCanvasElement; texture: import("three").CanvasTexture; stand: Stand }>();

      for (const stand of STANDS) {
        const canvas = document.createElement("canvas");
        canvas.width = 1024;
        canvas.height = Math.max(64, Math.round((1024 * stand.h) / stand.w));
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(stand.w, stand.h),
          new THREE.MeshStandardMaterial({
            map: texture,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            roughness: 0.62,
            metalness: 0,
          })
        );
        mesh.position.set(stand.pos[0], stand.pos[1], stand.pos[2]);
        mesh.up.set(stand.up[0], stand.up[1], stand.up[2]);
        mesh.lookAt(new THREE.Vector3(stand.pos[0] + stand.nrm[0], stand.pos[1] + stand.nrm[1], stand.pos[2] + stand.nrm[2]));
        sceneWrap.add(mesh);
        strips.set(stand.key, { canvas, texture, stand });
      }

      function paint(stand: Stand, key: string | null, progress: number) {
        const entry = strips.get(stand.key);
        if (!entry) return;
        const g = entry.canvas.getContext("2d");
        if (!g) return;
        const tw = entry.canvas.width;
        const th = entry.canvas.height;
        g.clearRect(0, 0, tw, th);
        const mask = key ? masks.get(key) : undefined;
        if (mask && progress > 0) {
          const boxW = tw * stand.size;
          const s = Math.min(boxW / mask.w, (th * 0.9) / mask.h);
          const w = mask.w * s;
          const h = mask.h * s;
          const cx = tw * stand.at;
          g.save();
          g.beginPath();
          g.rect(0, 0, tw * Math.min(1, progress), th);
          g.clip();
          g.drawImage(mask.canvas, cx - w / 2, (th - h) / 2, w, h);
          // the seats show through the mark: cells, gaps and a little unevenness
          g.globalCompositeOperation = "source-atop";
          for (let x = 0; x < tw; x += 9) {
            for (let y = 0; y < th; y += 9) {
              g.fillStyle = `rgba(0,0,0,${(Math.random() * 0.2).toFixed(3)})`;
              g.fillRect(x, y, 8, 8);
            }
          }
          g.fillStyle = "rgba(0,0,0,0.26)";
          for (let x = 0; x < tw; x += 9) g.fillRect(x + 8, 0, 1, th);
          for (let y = 0; y < th; y += 9) g.fillRect(0, y + 8, tw, 1);
          g.globalCompositeOperation = "source-over";
          g.restore();
        }
        entry.texture.needsUpdate = true;
      }

      const fit = () => {
        const w = el.clientWidth || 1;
        const h = el.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.render(sceneWrap, camera);
      };

      const look = new THREE.Vector3(...BASE_LOOK);
      const eye = new THREE.Vector3(...BASE_EYE);
      const fromEye = new THREE.Vector3(...BASE_EYE);
      const fromLook = new THREE.Vector3(...BASE_LOOK);
      const toEye = new THREE.Vector3(...BASE_EYE);
      const toLook = new THREE.Vector3(...BASE_LOOK);

      const api = {
        paint: (stand: Stand, progress: number, key: string) => paint(stand, key, progress),
        begin: (stand: Stand) => {
          fromEye.set(camera.position.x, camera.position.y, camera.position.z);
          fromLook.set(look.x, look.y, look.z);
          toEye.set(stand.eye[0], stand.eye[1], stand.eye[2]);
          toLook.set(stand.focus[0], stand.focus[1], stand.focus[2]);
        },
        travel: (_stand: Stand, t: number) => {
          const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          eye.set(fromEye.x + (toEye.x - fromEye.x) * e, fromEye.y + (toEye.y - fromEye.y) * e, fromEye.z + (toEye.z - fromEye.z) * e);
          look.set(fromLook.x + (toLook.x - fromLook.x) * e, fromLook.y + (toLook.y - fromLook.y) * e, fromLook.z + (toLook.z - fromLook.z) * e);
          camera.position.copy(eye);
          camera.lookAt(look);
          renderer.render(sceneWrap, camera);
        },
        home: () => {
          camera.position.set(...BASE_EYE);
          camera.lookAt(...BASE_LOOK);
          renderer.render(sceneWrap, camera);
        },
        render: () => renderer.render(sceneWrap, camera),
        masks,
        cleanup: () => {
          for (const s of strips.values()) {
            (s.texture as import("three").CanvasTexture).dispose();
          }
          sceneWrap.remove(scene);
          disposeScene();
          renderer.dispose();
          if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
        },
      };

      for (const stand of STANDS) paint(stand, slots[stand.key], 1);
      fit();
      const ro = new ResizeObserver(() => fit());
      ro.observe(el);
      ready.current = true;
      onReady?.();
      ctxRef.current = api as never;
      cleanup = () => {
        ro.disconnect();
        api.cleanup();
        ctxRef.current = null;
      };
    })();

    return () => {
      dead = true;
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A pick: travel to that stand, sweep the mark along the rows, then come home.
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx || !anim) return;
    const stand = STANDS.find((s) => s.key === anim.stand);
    if (!stand) return;
    const key = slots[anim.stand];
    const pick = (anim.mode ?? "pick") === "pick";
    ctx.begin(stand);
    const start = performance.now();
    let frame = 0;
    let painted = -1;
    const step = (now: number) => {
      const t = now - start;
      if (t < TRAVEL_MS) {
        ctx.travel(stand, t / TRAVEL_MS);
        if (pick && painted < 0) {
          ctx.paint(stand, 0, key ?? "");
          painted = 0;
        }
      } else if (pick && t < TRAVEL_MS + SWEEP_MS) {
        ctx.travel(stand, 1);
        const p = (t - TRAVEL_MS) / SWEEP_MS;
        // repaint only when the sweep has moved enough: the camera keeps its frame rate
        if (p - painted > 0.04) {
          ctx.paint(stand, 1 - Math.pow(1 - p, 2), key ?? "");
          painted = p;
        }
      } else if (pick && t < TRAVEL_MS + SWEEP_MS + HOLD_MS) {
        ctx.travel(stand, 1);
      } else {
        return;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [anim, slots]);

  // any change that is not a pick (a cleared deal, a slot switch) lands at once
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    for (const stand of STANDS) {
      if (anim && anim.stand === stand.key) continue;
      ctx.paint(stand, 1, slots[stand.key] ?? "");
    }
    ctx.render();
  }, [slots, anim]);

  return <div ref={host} className={className} style={{ position: "absolute", inset: 0 }} />;
}
