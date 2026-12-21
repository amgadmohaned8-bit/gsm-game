"use client";

// The stadium with each sponsor's own artwork painted on the seats.
//
// The mark is not type: the sponsor's logo file is turned into a mask (its ink,
// whether that ink is the drawn pixels or the knockout in a solid field), and
// that mask is drawn into the stand's rake as white, cut into seat-sized cells.
// A pick travels the camera to that stand and sweeps the mark along the rows.

import { useEffect, useRef } from "react";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { getStadium, wantedVariant } from "@/lib/stadium";
import { STADIUM_ASSETS } from "@/lib/stadiumAssets";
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
    seats: (dealt: Slots) => void;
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

      const variant = wantedVariant();
      const shared = await getStadium(variant).catch(() => null);
      let scene: import("three").Object3D;
      let disposeScene = () => {};
      if (shared) {
        scene = shared.scene as import("three").Object3D;
      } else {
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const gltf = await loader.loadAsync(STADIUM_ASSETS[variant]);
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
      // The game draws this page inside a stage that is laid out small and scaled up to fill the
      // window (922x576 scaled 1.5625x on a 1440x900 desktop). A canvas at one pixel per layout
      // pixel is then stretched over more than twice that many device pixels, which is the
      // softness the stadium has always had. So the backing store is sized for the screen, not
      // for the layout box: dpr x the stage's own scale, with the device ratio held at 2 and a
      // hard ceiling on the buffer so a weak GPU is not handed a 4K surface.
      const info = (() => {
        const gl = renderer.getContext();
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        const name = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
        const anisoExt = gl.getExtension("EXT_texture_filter_anisotropic");
        const aniso = anisoExt ? Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 0;
        const maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE));
        const software = /swiftshader|software|basic render|llvmpipe|offscreen/i.test(name) || aniso <= 1 || maxTex < 4096;
        let stage = 1;
        try {
          const fe = window.frameElement as HTMLElement | null;
          if (fe) {
            const r = fe.getBoundingClientRect();
            const lw = fe.clientWidth || 1;
            const lh = fe.clientHeight || 1;
            // the stage may be turned as well as scaled, so compare areas: that is the one
            // ratio a 90 degree rotation leaves alone
            const area = Math.sqrt((r.width * r.height) / (lw * lh));
            if (Number.isFinite(area) && area > 0.2) stage = Math.min(4, Math.max(0.5, area));
          }
        } catch {
          /* a parent we cannot measure: the window's own ratio is the best we have */
        }
        const dpr = window.devicePixelRatio || 1;
        const device = Math.min(dpr, software ? 1 : 2);
        let ratio = device * stage;
        // ~5.6M pixels is a 1440x900 desktop at 2x; past that the fill cost stops buying anything
        const maxPixels = 5.6e6;
        const w = Math.max(1, el.clientWidth || 1);
        const h = Math.max(1, el.clientHeight || 1);
        const ceiling = Math.sqrt(maxPixels / (w * h));
        ratio = Math.max(1, Math.min(ratio, ceiling));
        return { name, aniso, maxTex, software, dpr, stage, ratio };
      })();
      // the first frame is drawn cheap, at one pixel per layout pixel, and the screen is sharpened
      // to the real ratio a frame later (see upgrade below)
      renderer.setPixelRatio(1);
      // Say what this browser is actually drawing with: a software rasteriser or a card with no
      // anisotropic filtering is the difference between a stadium and mush, and guessing at it
      // from a screenshot has cost us more than once.
      console.info(
        "[stadium] " + info.name + " | dpr " + info.dpr + " stage " + info.stage.toFixed(2) +
          " pixelRatio " + info.ratio.toFixed(2) + " | aniso " + info.aniso + " maxTex " + info.maxTex +
          (info.software ? " | SOFTWARE WEBGL" : "")
      );
      (window as unknown as { __gsmStadium?: unknown }).__gsmStadium = info;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.95;
      renderer.shadowMap.enabled = false;
      renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoftShadowMap was removed in three r187
      el.appendChild(renderer.domElement);
      renderer.domElement.style.cssText = "width:100%;height:100%;display:block";

      const camera = new THREE.PerspectiveCamera(58, 1, 0.2, 1200);
      camera.position.set(...BASE_EYE);
      camera.lookAt(...BASE_LOOK);

      const sceneWrap = new THREE.Scene();
      sceneWrap.background = new THREE.Color("#0b1526");
      // a small prefiltered environment, built in the browser: enough for the steel and the
      // concrete to read as materials, nowhere near enough to lift the pitch. The exposure is
      // clamped at 0.95 above and every material is held to a low share of it.
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      sceneWrap.environment = roomEnv;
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
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      key.shadow.camera.left = -130;
      key.shadow.camera.right = 130;
      key.shadow.camera.top = 130;
      key.shadow.camera.bottom = -130;
      key.shadow.camera.near = 20;
      key.shadow.camera.far = 420;
      key.shadow.bias = -0.0006;
      key.shadow.normalBias = 0.6;
      sceneWrap.add(key);
      const rim = new THREE.DirectionalLight(0x9ec2ff, 1.1);
      rim.position.set(-90, 60, 90);
      sceneWrap.add(rim);
      const bounce = new THREE.DirectionalLight(0x2a4a3a, 0.5);
      bounce.position.set(0, -40, 0);
      sceneWrap.add(bounce);

      // the pitch: mowing stripes and the markings, drawn once
      const pitchCanvas = document.createElement("canvas");
      pitchCanvas.width = 1024;
      pitchCanvas.height = 680;
      const pg = pitchCanvas.getContext("2d");
      if (pg) {
        pg.fillStyle = "#2f7d3a";
        pg.fillRect(0, 0, 1024, 680);
        for (let i = 0; i < 16; i++) {
          pg.fillStyle = i % 2 ? "#2a7234" : "#34863f";
          pg.fillRect((i * 1024) / 16, 0, 1024 / 16 + 1, 680);
        }
        for (let i = 0; i < 9000; i++) {
          const x = Math.random() * 1024;
          const y = Math.random() * 680;
          pg.fillStyle = Math.random() > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.05)";
          pg.fillRect(x, y, 2, 1);
        }
        pg.strokeStyle = "rgba(255,255,255,0.92)";
        pg.lineWidth = 4;
        const inset = 26;
        pg.strokeRect(inset, inset, 1024 - inset * 2, 680 - inset * 2);
        pg.beginPath();
        pg.moveTo(512, inset);
        pg.lineTo(512, 680 - inset);
        pg.stroke();
        pg.beginPath();
        pg.arc(512, 340, 62, 0, Math.PI * 2);
        pg.stroke();
        for (const side of [0, 1]) {
          const x0 = side ? 1024 - inset : inset;
          const dir = side ? -1 : 1;
          pg.strokeRect(Math.min(x0, x0 + dir * 118), 340 - 132, 118, 264);
          pg.strokeRect(Math.min(x0, x0 + dir * 46), 340 - 60, 46, 120);
        }
      }
      // the concrete apron: dark slabs with joints and grain, drawn once and tiled
      const apronCanvas = document.createElement("canvas");
      apronCanvas.width = 512;
      apronCanvas.height = 512;
      const ag = apronCanvas.getContext("2d")!;
      ag.fillStyle = "#3c454f";
      ag.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 5200; i++) {
        const v = 40 + Math.floor(Math.random() * 40);
        ag.fillStyle = "rgba(" + v + "," + (v + 6) + "," + (v + 12) + ",0.5)";
        ag.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
      }
      ag.strokeStyle = "rgba(20,25,31,0.85)";
      ag.lineWidth = 3;
      for (let i = 0; i <= 512; i += 128) {
        ag.beginPath();
        ag.moveTo(i, 0);
        ag.lineTo(i, 512);
        ag.stroke();
        ag.beginPath();
        ag.moveTo(0, i);
        ag.lineTo(512, i);
        ag.stroke();
      }
      const apronTex = new THREE.CanvasTexture(apronCanvas);
      apronTex.colorSpace = THREE.SRGBColorSpace;
      apronTex.wrapS = THREE.RepeatWrapping;
      apronTex.wrapT = THREE.RepeatWrapping;
      apronTex.repeat.set(9, 9);
      apronTex.anisotropy = 8;

      const pitchTex = new THREE.CanvasTexture(pitchCanvas);
      pitchTex.colorSpace = THREE.SRGBColorSpace;
      pitchTex.anisotropy = 8;

      // the stadium's own materials: seat rows in the club red, steelwork quiet
      scene.traverse((o) => {
        const m = o as unknown as { isMesh?: boolean; material?: unknown };
        if (!m.isMesh) return;
        (m as unknown as { castShadow: boolean }).castShadow = true;
        (m as unknown as { receiveShadow: boolean }).receiveShadow = true;
        const mats = (Array.isArray(m.material) ? m.material : [m.material]) as {
          name?: string;
          color?: unknown;
          roughness?: number;
          metalness?: number;
          emissive?: unknown;
          emissiveIntensity?: number;
          envMapIntensity?: number;
          normalMap?: unknown;
          map?: { generateMipmaps?: boolean; minFilter?: number; magFilter?: number; needsUpdate?: boolean; anisotropy?: number } | unknown;
        }[];
        for (const mt of mats) {
          if (!mt) continue;
          const n = (mt.name || "").toLowerCase();
          // grazing angles: mipmaps on, and the sharpest anisotropic filtering the GPU will take,
          // or the seat rows turn into noise a few metres away
          const maps = [mt.map, (mt as { normalMap?: unknown }).normalMap] as { generateMipmaps?: boolean; minFilter?: number; magFilter?: number; needsUpdate?: boolean; anisotropy?: number }[];
          for (const m of maps) {
            if (!m) continue;
            m.generateMipmaps = true;
            m.minFilter = THREE.LinearMipmapLinearFilter;
            m.magFilter = THREE.LinearFilter;
            m.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
            m.needsUpdate = true;
          }
          if (n.includes("pitch")) {
            mt.map = pitchTex;
            mt.color = new THREE.Color("#ffffff");
            mt.roughness = 0.95;
            mt.metalness = 0;
          } else if (n.includes("seat rows")) {
            mt.color = new THREE.Color("#c8102e");
            mt.roughness = 0.55;
            mt.emissive = new THREE.Color("#5c0a17");
            mt.emissiveIntensity = 0.22;
          }
          if (mt.envMapIntensity !== undefined) {
            if (n.includes("pitch") || n.includes("seat rows") || n.includes("grass")) mt.envMapIntensity = 0.05;
            else if (n.includes("glass")) mt.envMapIntensity = 0.25;
            else mt.envMapIntensity = 0.1;
          }
          if (n.includes("architectural concrete")) {
            // the apron around the bowl: dark concrete with its panel joints, so the frame is not
            // one flat grey mass next to the pitch
            mt.map = apronTex;
            mt.color = new THREE.Color("#5d6874");
            mt.roughness = 0.94;
            mt.metalness = 0;
          }
          else if (n.includes("dark grey painted steel")) mt.color = new THREE.Color("#232e3a");
          else if (n.includes("profiled steel cladding")) {
            mt.color = new THREE.Color("#2b3540");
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
      // the lower tier is one mesh for the whole bowl. Split its triangles into the
      // four stands so each stand's seats can take a colour of their own.
      const seatMats = new Map<StandKey, import("three").MeshStandardMaterial>();
      const DEFAULT_SEAT = "#8c1424";
      const tierSources: import("three").Mesh[] = [];
      scene.traverse((o) => {
        const m = o as unknown as { isMesh?: boolean; name?: string; geometry?: import("three").BufferGeometry; material?: unknown };
        if (!m.isMesh || !m.geometry) return;
        const nm = (m.name || "").toLowerCase();
        if (nm.includes("lower tier")) tierSources.push(m as unknown as import("three").Mesh);
      });
      for (const src of tierSources) {
        const geo = src.geometry as import("three").BufferGeometry;
        const pos = geo.getAttribute("position");
        const idx = geo.getIndex();
        if (!pos || !idx) continue;
        const buckets: Record<StandKey, number[]> = { main: [], south: [], north: [], east: [] };
        const arr = idx.array as ArrayLike<number>;
        for (let i = 0; i < arr.length; i += 3) {
          const a = arr[i];
          const b = arr[i + 1];
          const c = arr[i + 2];
          const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
          const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
          const key: StandKey = Math.abs(cx) > Math.abs(cz) ? (cx > 0 ? "north" : "east") : cz > 0 ? "main" : "south";
          buckets[key].push(a, b, c);
        }
        const parent = src.parent ?? sceneWrap;
        for (const key of Object.keys(buckets) as StandKey[]) {
          const list = buckets[key];
          if (!list.length) continue;
          const part = new THREE.BufferGeometry();
          part.setAttribute("position", pos);
          const nrm = geo.getAttribute("normal");
          if (nrm) part.setAttribute("normal", nrm);
          const uv = geo.getAttribute("uv");
          if (uv) part.setAttribute("uv", uv);
          part.setIndex(list);
          const baseMat = (Array.isArray(src.material) ? src.material[0] : src.material) as import("three").MeshStandardMaterial;
          const mat = baseMat.clone();
          mat.color = new THREE.Color(DEFAULT_SEAT);
          mat.roughness = 0.62;
          mat.metalness = 0.02;
          seatMats.set(key, mat);
          const partMesh = new THREE.Mesh(part, mat);
          partMesh.position.copy(src.position);
          partMesh.rotation.copy(src.rotation);
          partMesh.scale.copy(src.scale);
          partMesh.castShadow = true;
          partMesh.receiveShadow = true;
          parent.add(partMesh);
        }
        src.visible = false;
      }

      sceneWrap.add(scene);

      // the sponsor artwork, as white masks
      const masks = new Map<string, Mask>();
      const arts = new Map<string, HTMLImageElement>();
      await Promise.all(
        SPONSORS.map(
          (s) =>
            new Promise<void>((res) => {
              const img = new Image();
              img.onload = () => {
                masks.set(s.key, maskFrom(img));
                arts.set(s.key, img);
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
            roughness: 0.74,
            metalness: 0.02,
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
        const sp = key ? SPONSORS.find((x) => x.key === key) : null;
        const mask = key ? masks.get(key) : undefined;
        if (!sp || !mask || progress <= 0) {
          entry.texture.needsUpdate = true;
          return;
        }
        // the seats themselves are the colour; this plane carries only the mark,
        // cut into seat-sized cells so it reads as seats painted, not a sticker
        g.save();
        g.beginPath();
        g.rect(0, 0, tw * Math.min(1, progress), th);
        g.clip();
        if (!sp.invert) {
          const art = arts.get(key as string);
          if (art) {
            const box = tw * stand.size * 0.55;
            const sc0 = Math.min(box / art.width, (th * 0.66) / art.height);
            const aw = art.width * sc0;
            const ah = art.height * sc0;
            const ax = tw * stand.at - aw / 2;
            const ay = (th - ah) / 2;
            g.fillStyle = "#ffffff";
            g.fillRect(ax - 4, ay - 4, aw + 8, ah + 8);
            g.drawImage(art, ax, ay, aw, ah);
          }
        } else {
          const boxW = tw * stand.size;
          const sc = Math.min(boxW / mask.w, (th * 0.78) / mask.h);
          const w = mask.w * sc;
          const h = mask.h * sc;
          const cx = tw * stand.at;
          const tinted = document.createElement("canvas");
          tinted.width = mask.w;
          tinted.height = mask.h;
          const tg = tinted.getContext("2d");
          if (tg) {
            tg.drawImage(mask.canvas, 0, 0);
            tg.globalCompositeOperation = "source-in";
            tg.fillStyle = sp.ink;
            tg.fillRect(0, 0, mask.w, mask.h);
            g.drawImage(tinted, cx - w / 2, (th - h) / 2, w, h);
          }
        }
        // per-seat cells and row gaps inside the mark
        g.globalCompositeOperation = "source-atop";
        for (let x = 0; x < tw; x += 9) {
          for (let y = 0; y < th; y += 9) {
            g.fillStyle = `rgba(0,0,0,${(Math.random() * 0.18).toFixed(3)})`;
            g.fillRect(x, y, 8, 8);
          }
        }
        g.fillStyle = "rgba(0,0,0,0.22)";
        for (let x = 0; x < tw; x += 9) g.fillRect(x + 8, 0, 1, th);
        for (let y = 0; y < th; y += 9) g.fillRect(0, y + 8, tw, 1);
        g.globalCompositeOperation = "source-over";
        g.restore();
        entry.texture.needsUpdate = true;
      }

      // a stand wears its sponsor's colour; an empty stand keeps the plain seat colour
      function colourSeats(dealt: Slots) {
        for (const [key, mat] of seatMats) {
          const sp = dealt[key] ? SPONSORS.find((x) => x.key === dealt[key]) : null;
          mat.color = new THREE.Color(sp ? sp.seat : DEFAULT_SEAT);
          mat.emissive = new THREE.Color(sp ? sp.seat : "#2a0409");
          mat.emissiveIntensity = sp ? 0.12 : 0.05;
        }
      }

      const look = new THREE.Vector3(...BASE_LOOK);

      // The stand the camera has been sent to, and whether a travel is still on its way.
      // A resize (the stage settling, a scrollbar coming or going) used to drop the camera
      // back to the wide shot a moment after a chip sent it to a stand, so the chips looked
      // like they only changed the card. These are plain locals on purpose: React state here
      // re-ran this whole scene and took the travel animation down with it.
      let held: { eye: import("three").Vector3; look: import("three").Vector3 } | null = null;
      let travelling = false;

      // a wide band looks at the whole bowl from a corner, high enough that the
      // far side and the rake both read; a phone keeps the closer approved view
      let wide = 0;
      const CORNER = new THREE.Vector3(-0.62, 0.58, -0.53).normalize();
      const CENTRE = new THREE.Vector3(0, 14, 0);
      const applyWide = () => {
        if (wide <= 0.001) {
          camera.position.set(...BASE_EYE);
          camera.lookAt(look);
          return;
        }
        // fit the bowl: 230 m across, and about 120 m of bowl height
        const vFov = (camera.fov * Math.PI) / 180;
        const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
        const dWide = Math.max(96 / Math.tan(hFov / 2), 62 / Math.tan(vFov / 2));
        const dNear = BASE_EYE[0] * BASE_EYE[0] + BASE_EYE[1] * BASE_EYE[1] + BASE_EYE[2] * BASE_EYE[2];
        const d = Math.sqrt(dNear) + (dWide - Math.sqrt(dNear)) * wide;
        camera.position.copy(CENTRE).addScaledVector(CORNER, d);
        camera.lookAt(CENTRE);
      };
      const fit = () => {
        const w = el.clientWidth || 1;
        const h = el.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        wide = Math.max(0, Math.min(1, (camera.aspect - 1.0) / 0.9));
        // a stand the camera was sent to keeps its view across a resize; a travel in
        // flight keeps the frame it has just drawn instead of snapping home mid-move
        if (held) {
          camera.position.copy(held.eye);
          camera.lookAt(held.look);
        } else if (!travelling) {
          applyWide();
        }
        camera.updateProjectionMatrix();
        renderer.render(sceneWrap, camera);
      };
      const eye = new THREE.Vector3(...BASE_EYE);
      const fromEye = new THREE.Vector3(...BASE_EYE);
      const fromLook = new THREE.Vector3(...BASE_LOOK);
      const toEye = new THREE.Vector3(...BASE_EYE);
      const toLook = new THREE.Vector3(...BASE_LOOK);

      const api = {
        paint: (stand: Stand, progress: number, key: string) => paint(stand, key, progress),
        seats: (dealt: Slots) => colourSeats(dealt),
        begin: (stand: Stand) => {
          travelling = true;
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
          if (t >= 1) {
            travelling = false;
            held = { eye: eye.clone(), look: look.clone() };
          }
          renderer.render(sceneWrap, camera);
        },
        home: () => {
          held = null;
          travelling = false;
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

      colourSeats(slots);
      for (const stand of STANDS) paint(stand, slots[stand.key], 1);
      fit();
      // the screen is usable from the first frame; the full quality follows right after
      const upgrade = () => {
        renderer.setPixelRatio(info.ratio);
        renderer.shadowMap.enabled = true;
        fit();
      };
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => setTimeout(upgrade, 60));
      else upgrade();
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

  // A chip or a pick: travel the camera to that stand, sweep the mark along the rows on a
  // pick, and settle on the stand.
  useEffect(() => {
    if (!anim) return;
    const stand = STANDS.find((s) => s.key === anim.stand);
    if (!stand) return;
    const key = slots[anim.stand];
    const pick = (anim.mode ?? "pick") === "pick";
    let dead = false;
    let frame = 0;
    let wait = 0;

    const play = (ctx: NonNullable<typeof ctxRef.current>) => {
      ctx.seats(slots);
      ctx.begin(stand);
      // the travel is measured from the first frame it actually draws, not from the press:
      // a press that landed while the page was busy used to spend its whole budget before
      // it drew a single frame, and the camera never left the wide shot
      let start = -1;
      let painted = -1;
      const step = () => {
        if (dead) return;
        const now = performance.now();
        if (start < 0) start = now;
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
          // a late frame (a phone catching up, a tab waking) still lands the camera on the
          // stand instead of leaving it somewhere between the wide shot and the stand. The
          // mark goes down before the last render: a texture painted after it waits for a
          // frame that never comes, which left the stand blank.
          if (pick && painted < 1) ctx.paint(stand, 1, key ?? "");
          ctx.travel(stand, 1);
          return;
        }
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };

    // a chip pressed before the model had arrived used to be swallowed: the effect ran once,
    // found no scene, and never came back. This waits for the scene instead.
    const ready = () => {
      if (dead) return;
      const ctx = ctxRef.current;
      if (ctx) play(ctx);
      else wait = window.setTimeout(ready, 120);
    };
    ready();

    return () => {
      dead = true;
      cancelAnimationFrame(frame);
      clearTimeout(wait);
    };
  }, [anim, slots]);

  // any change that is not a pick (a cleared deal, a slot switch) lands at once
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    ctx.seats(slots);
    for (const stand of STANDS) {
      if (anim && anim.stand === stand.key) continue;
      ctx.paint(stand, 1, slots[stand.key] ?? "");
    }
    ctx.render();
  }, [slots, anim]);

  return <div ref={host} className={className} style={{ position: "absolute", inset: 0 }} />;
}
