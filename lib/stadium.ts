// Loads the stadium model once and keeps the decoded scene in memory, so the
// sponsors screen opens with the stadium already there instead of a spinner.
//
// The model is 11.02 MB, most of it 21 textures at 2048x2048. Decoding those
// costs roughly 90-130 MB of GPU memory, so the preload is skipped on phones
// that report little memory and the screen falls back to loading on demand.

export type StadiumHandle = {
  scene: unknown;
  dispose: () => void;
};

let started: Promise<StadiumHandle | null> | null = null;
let handle: StadiumHandle | null = null;

function lowMemory(): boolean {
  if (typeof navigator === "undefined") return true;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (typeof mem === "number" && mem <= 4) return true;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return conn?.saveData === true;
}

async function load(): Promise<StadiumHandle | null> {
  if (typeof window === "undefined") return null;
  if (lowMemory()) return null;
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ]);
  const loader = new GLTFLoader();
  // the model's geometry is meshopt-compressed: 844 KB instead of 11.5 MB
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync("/stadium.glb");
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
export function preloadStadium(): Promise<StadiumHandle | null> {
  if (!started) started = load().catch(() => null);
  return started;
}

// The sponsors screen awaits this. It resolves to null when the device is too
// small for the preload to be worth it, and the caller then loads on demand.
export function getStadium(): Promise<StadiumHandle | null> {
  return started ?? preloadStadium();
}

// A lost WebGL context frees the GPU copy anyway; drop ours so the next open reloads.
export function releaseStadium() {
  handle?.dispose();
  handle = null;
  started = null;
}
