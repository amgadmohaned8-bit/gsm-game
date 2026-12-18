"use client";

// The stadium with the sponsor marks painted on the seats.
//
// The letters are not an overlay: each stand carries a plane laid on its rake,
// and the sponsor's name is drawn into that plane's texture in white, cut into
// seat-sized cells so it reads as seats painted white rather than a sticker on
// the picture. A pick wipes the name across the rake from the far end.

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
  /** where the name sits across the rake, and how much of it it takes */
  at: number;
  size: number;
};

const ENDP = 68;
const Z_RAKE = 45.6 + (6.0 - 1) / 0.5866;

const STANDS: Stand[] = [
  { key: "main", w: 150, h: 17, pos: [0, 6.3, Z_RAKE - 2.4], nrm: [0, 0.862, -0.506], up: [0, 0.506, 0.862], at: 0.19, size: 0.30 },
  { key: "south", w: 150, h: 17, pos: [0, 6.3, -(Z_RAKE - 2.4)], nrm: [0, 0.862, 0.506], up: [0, 0.506, -0.862], at: 0.5, size: 0.36 },
  { key: "north", w: 118, h: 10, pos: [ENDP, 8.0, 0], nrm: [-0.506, 0.862, 0], up: [0.862, 0.506, 0], at: 0.5, size: 0.42 },
  { key: "east", w: 118, h: 10, pos: [-ENDP, 8.0, 0], nrm: [0.506, 0.862, 0], up: [-0.862, 0.506, 0], at: 0.5, size: 0.42 },
];

type Props = {
  slots: Slots;
  /** the stand whose mark just changed, and a counter so a repeat pick replays */
  anim: { stand: StandKey; tick: number } | null;
  className?: string;
};

const WIPE_MS = 900;

export default function SponsorStands({ slots, anim, className }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{
    strips: Map<StandKey, { canvas: HTMLCanvasElement; texture: unknown; mesh: unknown; stand: Stand }>;
    draw: (stand: Stand, canvas: HTMLCanvasElement, texture: { needsUpdate: boolean }, progress: number, name: string) => void;
    renderer: { setSize: (w: number, h: number, updateStyle?: boolean) => void; render: (s: unknown, c: unknown) => void; dispose: () => void };
    camera: { aspect: number; updateProjectionMatrix: () => void };
    scene: unknown;
    resize: () => void;
    cleanup: () => void;
  } | null>(null);

  // Build the renderer and the stand planes once.
  useEffect(() => {
    let dead = false;
    let raf = 0;
    let cleanup = () => {};

    (async () => {
      const [{ GLTFLoader }, { RoomEnvironment }] = await Promise.all([
        import("three/examples/jsm/loaders/GLTFLoader.js"),
        import("three/examples/jsm/environments/RoomEnvironment.js"),
      ]);
      const shared = await getStadium().catch(() => null);
      let scene: import("three").Object3D;
      let disposeScene = () => {};
      if (shared) {
        scene = shared.scene as import("three").Object3D;
      } else {
        const gltf = await new GLTFLoader().loadAsync("/stadium.glb");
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

      const THREE = await import("three");
      const el = host.current;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.25;
      el.appendChild(renderer.domElement);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.style.display = "block";

      // the approved framing: the bowl from the corner, the main stand filling the frame
      const camera = new THREE.PerspectiveCamera(58, 1, 0.2, 1200);
      camera.position.set(-34, 40, 8);
      camera.lookAt(6, 11, 48);

      // the stadium's own materials: seats in the club's colour, the steelwork quiet
      const CLUB = "#08866a";
      scene.traverse((o) => {
        const m = o as unknown as { isMesh?: boolean; name?: string; material?: unknown };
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
            mt.roughness = 0.62;
            mt.emissive = new THREE.Color("#6d0a19");
            mt.emissiveIntensity = 0.3;
          } else if (n.includes("architectural concrete")) mt.color = new THREE.Color("#7d8890");
          else if (n.includes("dark grey painted steel")) mt.color = new THREE.Color("#1c2733");
          else if (n.includes("profiled steel cladding")) {
            mt.color = new THREE.Color("#2b343d");
            mt.roughness = 0.9;
          } else if (n.includes("translucent polycarbonate")) mt.color = new THREE.Color("#31404b");
          else if (n.includes("aluminium screen")) mt.color = new THREE.Color("#4a5560");
          else if (n.includes("curtain wall vision glass")) {
            mt.color = new THREE.Color("#16202a");
            mt.roughness = 0.25;
            mt.metalness = 0.5;
          } else if (n.includes("light grey painted steel")) mt.color = new THREE.Color("#4d5761");
          else if (n.includes("white painted steel")) mt.color = new THREE.Color("#93a0ab");
        }
      });

      const sceneWrap = new THREE.Scene();
      sceneWrap.background = new THREE.Color("#0b1526");
      const pmrem = new THREE.PMREMGenerator(renderer);
      sceneWrap.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      sceneWrap.add(new THREE.HemisphereLight(0xa9c9ff, 0x060b12, 0.45));
      const sun = new THREE.DirectionalLight(0xfff4e2, 4.2);
      sun.position.set(70, 150, -130);
      sceneWrap.add(sun);
      const fill = new THREE.DirectionalLight(0x8fb4e8, 0.22);
      fill.position.set(-60, 40, 80);
      sceneWrap.add(fill);
      sceneWrap.add(scene);

      const strips = new Map<StandKey, { canvas: HTMLCanvasElement; texture: import("three").CanvasTexture; mesh: import("three").Mesh; stand: Stand }>();

      function paint(canvas: HTMLCanvasElement, stand: Stand, name: string, progress: number) {
        const g = canvas.getContext("2d");
        if (!g) return;
        const tw = canvas.width;
        const th = canvas.height;
        g.clearRect(0, 0, tw, th);
        if (!name || progress <= 0) return;
        g.save();
        g.beginPath();
        g.rect(0, 0, tw * Math.min(1, progress), th);
        g.clip();
        g.font = "700 100px Arial, Helvetica, sans-serif";
        const mw = g.measureText(name).width || 1;
        const fs = Math.max(16, Math.min(th * 0.88, 100 * ((tw * stand.size) / mw)));
        g.font = `700 ${fs.toFixed(1)}px Arial, Helvetica, sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillStyle = "#ffffff";
        g.fillText(name, tw * stand.at, th * 0.5);
        // per-seat cells and row gaps, so the letters sit in the seats
        g.globalCompositeOperation = "source-atop";
        for (let x = 0; x < tw; x += 9) {
          for (let y = 0; y < th; y += 9) {
            g.fillStyle = `rgba(0,0,0,${(Math.random() * 0.22).toFixed(3)})`;
            g.fillRect(x, y, 8, 8);
          }
        }
        g.fillStyle = "rgba(0,0,0,0.30)";
        for (let x = 0; x < tw; x += 9) g.fillRect(x + 8, 0, 1, th);
        for (let y = 0; y < th; y += 9) g.fillRect(0, y + 8, tw, 1);
        g.globalCompositeOperation = "source-over";
        g.restore();
      }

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
        mesh.lookAt(
          new THREE.Vector3(stand.pos[0] + stand.nrm[0], stand.pos[1] + stand.nrm[1], stand.pos[2] + stand.nrm[2])
        );
        sceneWrap.add(mesh);
        strips.set(stand.key, { canvas, texture, mesh, stand });
      }

      const fit = () => {
        const w = el.clientWidth || 1;
        const h = el.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.render(sceneWrap, camera);
      };
      fit();
      const ro = new ResizeObserver(fit);
      ro.observe(el);

      sceneRef.current = {
        strips: strips as never,
        draw: (stand, canvas, texture, progress, name) => {
          paint(canvas, stand, name, progress);
          texture.needsUpdate = true;
          renderer.render(sceneWrap, camera);
        },
        renderer: renderer as never,
        camera: camera as never,
        scene: sceneWrap,
        resize: fit,
        cleanup: () => {
          ro.disconnect();
          for (const s of strips.values()) {
            (s.mesh.material as import("three").Material).dispose();
            s.mesh.geometry.dispose();
            s.texture.dispose();
            sceneWrap.remove(s.mesh);
          }
          sceneWrap.remove(scene);
          disposeScene();
          renderer.dispose();
          if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
        },
      };

      // paint whatever is already dealt, with no animation
      for (const stand of STANDS) {
        const s = strips.get(stand.key);
        const sp = sponsorOf(slots[stand.key]);
        if (s && sp) {
          paint(s.canvas, stand, sp.name, 1);
          s.texture.needsUpdate = true;
        }
      }
      renderer.render(sceneWrap, camera);

      cleanup = () => {
        cancelAnimationFrame(raf);
        sceneRef.current?.cleanup();
        sceneRef.current = null;
      };
    })();

    return () => {
      dead = true;
      cleanup();
    };
    // built once; later changes are drawn onto the same planes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A pick wipes the name into that stand.
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx || !anim) return;
    const entry = ctx.strips.get(anim.stand);
    if (!entry) return;
    const name = sponsorOf(slots[anim.stand])?.name ?? "";
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / WIPE_MS);
      const eased = 1 - Math.pow(1 - p, 3);
      ctx.draw(entry.stand, entry.canvas, entry.texture as { needsUpdate: boolean }, eased, name);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [anim, slots]);

  // Any other change (a different slot, a cleared deal) lands without the wipe.
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;
    for (const stand of STANDS) {
      const entry = ctx.strips.get(stand.key);
      if (!entry) continue;
      if (anim && anim.stand === stand.key) continue;
      ctx.draw(entry.stand, entry.canvas, entry.texture as { needsUpdate: boolean }, 1, sponsorOf(slots[stand.key])?.name ?? "");
    }
  }, [slots, anim]);

  return <div ref={host} className={className} style={{ position: "absolute", inset: 0 }} />;
}

export const SPONSOR_KEYS = SPONSORS.map((s) => s.key);
