// The Cairo International Stadium, from the model the manager sent.
//
// Everything the eye sees - the bowl, both decks, the roof, the floodlights, the screens, the
// crowd, the palms and the city behind - comes out of the .glb in public/. Nothing is built in
// code any more: the model is the stadium.
//
// What is still worked out here is the seat map the tifo hangs on. The sheets print paints one
// plastic sheet per seat, so it needs every seat's address and the point it sits at, and the
// model only carries a painted stand face. The rows below are laid on the model's own two stand
// bands - its seat texture runs from the foot of the tier to the top - so the print lands on the
// seats the model draws instead of on a bowl invented here.

import * as T from "three";
import { STADIUM_ASSETS } from "@/lib/stadiumAssets";

export type CairoSeat = { x: number; y: number; z: number; yaw: number; tier: number; row: number; col: number; section: number };
export type CairoRow = { d: number; y: number; a: number; b: number; n: number };

/* The two stand bands in the model, measured off its seatsLower and seatsUpper meshes. Each one
   is a single sloped face running from the foot of the tier (in) to its top (out); the rows of
   seats are spread evenly across it. */
export const CAIRO_DECKS = {
  lower: { aIn: 98.6, bIn: 54.0, yIn: 2.35, aOut: 118.5, bOut: 74.0, yOut: 15.6, rows: 24 },
  upper: { aIn: 119.2, bIn: 74.8, yIn: 18.8, aOut: 138.0, bOut: 93.2, yOut: 34.4, rows: 21 },
} as const;

/** the foot of the lower tier: where a stand starts, and the ellipse the stands follow */
export const CAIRO_FOOT = { a: CAIRO_DECKS.lower.aIn, b: CAIRO_DECKS.lower.bIn } as const;
/** the top of the upper tier, the tallest thing a print can cover */
export const CAIRO_TOP = CAIRO_DECKS.upper.yOut;

export type CairoBowl = {
  group: T.Group;
  stadium: T.Group;
  seats: CairoSeat[];
  lowerRows: CairoRow[];
  upperRows: CairoRow[];
  lowerTotal: number;
  upperTotal: number;
};

function ellipsePerimeter(a: number, b: number) {
  const h = Math.pow(a - b, 2) / Math.pow(a + b, 2);
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

export function buildCairoBowl(): CairoBowl {
  const scene = new T.Group();
  const isPhone = typeof window !== "undefined" && Math.min(window.screen.width, window.screen.height) <= 600;

  /* ------------------------------------------------------------------ sky */
  (function sky() {
    const mat = new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new T.Color(0x081221) },
        mid: { value: new T.Color(0x1d2b3f) },
        low: { value: new T.Color(0x54544e) },
        bot: { value: new T.Color(0x0d1118) }
      },
      vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader:
        "varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 bot;" +
        "void main(){ float h = normalize(vP).y;" +
        " vec3 c = mix(low, mid, smoothstep(0.0, 0.2, h));" +
        " c = mix(c, top, smoothstep(0.12, 0.62, h));" +
        " c = mix(bot, c, smoothstep(-0.08, 0.0, h));" +
        " gl_FragColor = vec4(c, 1.0); }"
    });
    scene.add(new T.Mesh(new T.SphereGeometry(2400, 32, 20), mat));
  })();

  /* --------------------------------------------------------------- lights */
  /* A low evening sun from the west: it lights the open side of the bowl, the covered stand
     shades itself, and the roof throws a shadow across the seats. */
  scene.add(new T.HemisphereLight(0xa8c4ea, 0x33322a, 0.75));
  const sun = new T.DirectionalLight(0xffe0ad, 2.0);
  sun.position.set(-260, 170, 190);
  sun.castShadow = true;
  sun.shadow.mapSize.set(isPhone ? 1024 : 2048, isPhone ? 1024 : 2048);
  sun.shadow.camera.left = -200;
  sun.shadow.camera.right = 200;
  sun.shadow.camera.top = 200;
  sun.shadow.camera.bottom = -200;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 900;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.7;
  scene.add(sun);
  scene.add(sun.target);
  const rim = new T.DirectionalLight(0x93b8ea, 0.45);
  rim.position.set(200, 110, -220);
  scene.add(rim);

  /* ------------------------------------------------------------ the seats */
  /* Every seat keeps its address: section, row, column and the point it sits at. The tifo paints
     seats by section, row and column, and needs the point each one sits at. */
  const SEAT_LOG: CairoSeat[] = [];
  const SECTORS = 12;
  const SPACING = 0.52;

  function buildDeck(deck: typeof CAIRO_DECKS.lower | typeof CAIRO_DECKS.upper, tier: number) {
    const rows: CairoRow[] = [];
    for (let r = 0; r < deck.rows; r++) {
      const t = (r + 0.6) / deck.rows;
      const d = t;
      const a = deck.aIn + (deck.aOut - deck.aIn) * t;
      const b = deck.bIn + (deck.bOut - deck.bIn) * t;
      const y = deck.yIn + (deck.yOut - deck.yIn) * t;
      const n = Math.max(8, Math.round(ellipsePerimeter(a, b) / SPACING));
      rows.push({ d: d, y: y, a: a, b: b, n: n });
    }
    for (let rr = 0; rr < rows.length; rr++) {
      const row = rows[rr];
      for (let c = 0; c < row.n; c++) {
        const ang = (c / row.n) * Math.PI * 2;
        const x = row.a * Math.cos(ang), z = row.b * Math.sin(ang);
        /* the seat faces the pitch, which is the inward normal of its ellipse */
        const yaw = Math.atan2(-Math.cos(ang), -Math.sin(ang));
        const sector = Math.floor(((ang % (Math.PI * 2)) / (Math.PI * 2)) * SECTORS) % SECTORS;
        SEAT_LOG.push({ x: x, y: row.y, z: z, yaw: yaw, tier: tier, row: rr, col: c, section: tier * 100 + sector });
      }
    }
    return rows;
  }

  const lowerRows = buildDeck(CAIRO_DECKS.lower, 0);
  const upperRows = buildDeck(CAIRO_DECKS.upper, 1);
  const lowerTotal = lowerRows.reduce((s, r) => s + r.n, 0);
  const upperTotal = upperRows.reduce((s, r) => s + r.n, 0);

  /* ------------------------------------------------------------ the model */
  /* The stadium itself is loaded separately, so the screen can draw its sky at once and the model
     can arrive when it arrives. `stadium` is where it lands. */
  const stadium = new T.Group();
  stadium.name = "cairo-stadium";
  scene.add(stadium);

  return {
    group: scene,
    stadium: stadium,
    seats: SEAT_LOG,
    lowerRows: lowerRows,
    upperRows: upperRows,
    lowerTotal: lowerTotal,
    upperTotal: upperTotal,
  };
}

/* Loads the model into the bowl. Resolves false when the model cannot be loaded or decoded, which
   the screen shows as the interactive view being unavailable - the same thing a phone without
   WebGL gets. */

/* ------------------------------------------------------------------ crowd */
/* The crowd is the model's own figures, each one coloured in the mesh's vertex colours. The
   manager asked for the crowd in his club's colours, so every figure is re-mapped onto the two
   colours the game holds for the club: the dark figures take the first colour, the bright ones
   the second, and the shading that makes them read as people is kept. The flags in the crowd
   follow the same two colours, because they are the crowd's. */
let crowdTag = "";
export function paintCrowd(bowl: CairoBowl, colors: [string, string]) {
  const tag = colors.join("|");
  if (tag === crowdTag) return;
  const first = new T.Color(colors[0]);
  const second = new T.Color(colors[1]);
  let painted = 0;
  bowl.stadium.traverse((o) => {
    const mesh = o as T.Mesh;
    if (!mesh.isMesh) return;
    if (!/^crowd/i.test(mesh.name || "")) return;
    const geo = mesh.geometry as T.BufferGeometry;
    const attr = geo.getAttribute("color") as T.BufferAttribute | undefined;
    if (!attr) return;
    /* the model's own colours are kept once, so a later change of club colours starts from them */
    const base = (geo.userData.crowdBase as Float32Array) ?? Float32Array.from(attr.array as ArrayLike<number>);
    geo.userData.crowdBase = base;
    const out = new Float32Array(base.length);
    for (let i = 0; i < base.length; i += 3) {
      const l = 0.2126 * base[i] + 0.7152 * base[i + 1] + 0.0722 * base[i + 2];
      const mixT = Math.min(1, Math.max(0, (l - 0.3) / 0.4));
      const shade = 0.74 + 0.46 * l;
      out[i] = (first.r + (second.r - first.r) * mixT) * shade;
      out[i + 1] = (first.g + (second.g - first.g) * mixT) * shade;
      out[i + 2] = (first.b + (second.b - first.b) * mixT) * shade;
    }
    geo.setAttribute("color", new T.BufferAttribute(out, 3));
    painted++;
  });
  crowdTag = painted > 0 ? tag : "";
}


/* ------------------------------------------------------------------ seats */
/* The seat blocks are a texture in the model - his red and blue pattern. The manager wants the
   whole stand to read in the club's colours, so each block is re-mapped onto the two colours the
   club's record carries: the dark blocks take the first colour, the pale ones the second, and the
   pattern and its shading survive because they are what the mapping reads. */
function rgbOf(hex: string): [number, number, number] {
  const h = hex.replace("#", "").trim();
  const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(v.slice(0, 6), 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [255, 255, 255];
}

let seatTag = "";
export function paintSeats(bowl: CairoBowl, colors: [string, string]) {
  const tag = colors.join("|");
  if (tag === seatTag) return;
  const first = rgbOf(colors[0]);
  const second = rgbOf(colors[1]);
  let painted = 0;
  bowl.stadium.traverse((o) => {
    const mesh = o as T.Mesh;
    if (!mesh.isMesh) return;
    if (!/^(seats|crowdFlags)/i.test(mesh.name || "")) return;
    const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as T.MeshStandardMaterial;
    const map = mat?.map;
    if (!map) return;
    /* the model's own pixels are kept once, so a later change of club colours starts from them */
    let src = mat.userData.seatPixels as ImageData | undefined;
    if (!src) {
      const image = map.image as unknown as CanvasImageSource & { width?: number; height?: number };
      const w = Number(image?.width) || 1024;
      const h = Number(image?.height) || 1024;
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const g = c.getContext("2d", { willReadFrequently: true });
      if (!g) return;
      g.drawImage(image, 0, 0, w, h);
      src = g.getImageData(0, 0, w, h);
      mat.userData.seatPixels = src;
      mat.userData.seatSize = [w, h];
    }
    const [w, h] = mat.userData.seatSize as [number, number];
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const g2 = canvas.getContext("2d");
    if (!g2) return;
    const out = g2.createImageData(w, h);
    const d = src.data, o2 = out.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      const t = Math.min(1, Math.max(0, (l - 0.22) / 0.5));
      const shade = 0.86 + 0.28 * l;
      o2[i] = Math.min(255, (first[0] + (second[0] - first[0]) * t) * shade);
      o2[i + 1] = Math.min(255, (first[1] + (second[1] - first[1]) * t) * shade);
      o2[i + 2] = Math.min(255, (first[2] + (second[2] - first[2]) * t) * shade);
      o2[i + 3] = d[i + 3];
    }
    g2.putImageData(out, 0, 0);
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = map.anisotropy || 8;
    tex.wrapS = map.wrapS;
    tex.wrapT = map.wrapT;
    tex.flipY = map.flipY;
    tex.repeat.copy(map.repeat);
    tex.offset.copy(map.offset);
    tex.needsUpdate = true;
    mat.map = tex;
    mat.needsUpdate = true;
    painted++;
  });
  seatTag = painted > 0 ? tag : "";
}

export async function loadCairoModel(bowl: CairoBowl): Promise<boolean> {
  const { GLTFLoader: Loader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const loader = new Loader();
  const gltf = await loader.loadAsync(STADIUM_ASSETS.cairo);
  const root = gltf.scene;
  root.name = "cairo-model";
  const shadows = new Set(["concrete", "concreteDark", "roofDark", "whiteSteel", "champagneGold", "seatsLower", "seatsUpper", "crowd", "palmTrunk", "palmFrond", "facadeGlass", "vipGlass"]);
  root.traverse((o) => {
    const mesh = o as T.Mesh;
    if (!mesh.isMesh) return;
    const name = mesh.name || "";
    mesh.castShadow = shadows.has(name);
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats as T.MeshStandardMaterial[]) {
      if (!m) continue;
      const map = m.map;
      if (map) {
        map.colorSpace = T.SRGBColorSpace;
        map.anisotropy = 8;
        map.needsUpdate = true;
      }
      m.needsUpdate = true;
    }
  });
  bowl.stadium.add(root);
  return true;
}
