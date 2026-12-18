// Loads the stadium model once and keeps the decoded scene in memory, so the
// sponsors screen opens with the stadium already there instead of a spinner.
//
// The model is 11.02 MB, most of it 21 textures at 2048x2048. Decoding those
// costs roughly 90-130 MB of GPU memory, so the preload is skipped on phones
// that report little memory and the screen falls back to loading on demand.

import { STADIUM_ASSETS } from "@/lib/stadiumAssets";

export type StadiumHandle = {
  scene: unknown;
  dispose: () => void;
};

/** the phone asset and the desktop one: the desktop build carries larger textures */
export type StadiumVariant = "phone" | "hd";

// content-hashed, so the URL changes with the bytes: a stale copy of the model cannot
// outlive the deploy that replaced it
const SRC: Record<StadiumVariant, string> = STADIUM_ASSETS;

let started: Record<StadiumVariant, Promise<StadiumHandle | null> | null> = { phone: null, hd: null };
let handle: StadiumHandle | null = null;

function lowMemory(): boolean {
  if (typeof navigator === "undefined") return true;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (typeof mem === "number" && mem <= 4) return true;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return conn?.saveData === true;
}

async function load(variant: StadiumVariant): Promise<StadiumHandle | null> {
  if (typeof window === "undefined") return null;
  if (lowMemory()) return null;
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ]);
  const loader = new GLTFLoader();
  // the model's geometry is meshopt-compressed: 844 KB instead of 11.5 MB
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(SRC[variant]);
  const scene = gltf.scene;
  const dispose = () => {
    scene.traverse((o) => {
      const m = o as unknown as {
        geometry?: { dispose(): void };
        material?: unknown;
      };
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats as { dispose(): void; map?: { dispose(): void } }[]) {
        mat.map?.dispose();
        mat.dispose();
      }
    });
  };
  handle = { scene, dispose };
  return handle;
}

// Call as early as the shell mounts. Safe to call repeatedly.
export function preloadStadium(variant: StadiumVariant = "phone"): Promise<StadiumHandle | null> {
  if (!started[variant]) started[variant] = load(variant).catch(() => null);
  return started[variant] as Promise<StadiumHandle | null>;
}

// The sponsors screen awaits this. It resolves to null when the device is too
// small for the preload to be worth it, and the caller then loads on demand.
export function getStadium(variant: StadiumVariant = "phone"): Promise<StadiumHandle | null> {
  return started[variant] ?? preloadStadium(variant);
}

/** a desktop with a real GPU gets the heavier build; a phone keeps the light one */
export function wantedVariant(): StadiumVariant {
  if (typeof window === "undefined") return "phone";
  // the game draws its pages inside a stage frame, so window.innerWidth can be the frame's box
  // and not the screen: read the widest of the frame, the top window and the screen, or a desktop
  // silently gets the phone's asset
  const top = (() => { try { return window.top ? window.top.innerWidth : 0; } catch { return 0; } })();
  const screenW = typeof window.screen?.width === "number" ? window.screen.width : 0;
  const wide = Math.max(window.innerWidth, top, screenW) >= 1024;
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  return wide && !saveData ? "hd" : "phone";
}

// A lost WebGL context frees the GPU copy anyway; drop ours so the next open reloads.
export function releaseStadium() {
  handle?.dispose();
  handle = null;
  started = { phone: null, hd: null };
}
