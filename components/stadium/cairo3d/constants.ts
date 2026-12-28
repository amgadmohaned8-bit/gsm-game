import * as THREE from "three";

/* ------------------------------------------------------------------ */
/*  Stadium dimensions (metres) — modelled on Cairo International      */
/*  Stadium: 105 x 68 m pitch, 8-lane track, two seating tiers,        */
/*  75,000 seats, partial roof over the main (west) stand.             */
/* ------------------------------------------------------------------ */

export const PITCH = { halfX: 34, halfZ: 52.5 };

/** Every ring of the bowl is a parallel offset of this base capsule. */
export const BASE = { W: 55.86, L: 91.86 };

/** Radial offsets (d) from BASE and key heights. */
export const DIM = {
  trackInner: -19.36, // 36.5 m half width
  trackOuter: -9.6, // 46.26 m
  barrier: -0.42,
  apronY: 0.045,
  trackY: 0.06,
  pitchY: 0.1,
  grassY: 0.05,

  /* lower tier: 28 rows + two cross walkways */
  lowerY: 2.1,
  lowerRows: 28,
  lowerTread: 0.82,
  lowerRiser: 0.45,
  lowerCrossRows: [9, 18],
  crossAisle: 1.5,
  bandD: 25.96, // front wall offset; lower tier back
  bandY0: 14.7, // top of lower tier

  /* middle concourse */
  bandTop: 18.0,
  bandWalk: 1.8,

  /* upper tier: 26 rows + one cross walkway */
  upperFrontD: 27.76,
  upperY: 18.3,
  upperRows: 26,
  upperTread: 0.86,
  upperRiser: 0.48,
  upperCrossRow: 13,
  upperBackD: 51.62,
  upperTopY: 30.78,

  /* top concourse + tall inner parapet that closes the bowl */
  topWalk: 1.78,
  parapetD: 53.4,
  parapetTop: 36.2,

  /* outer fluted facade */
  facadeD: 54.0,
  facadeTop: 36.2,
  facadeBaseY: 9.6,

  /* cantilevered roof over the main (west) stand */
  roofInnerD: 29.8,
  roofOuterD: 57.0,
  roofTauStart: 0.43,
  roofTauEnd: 0.82,

  /* plaza + ring road */
  plazaOuterD: 76.0,
  roadWidth: 18,
};

export const RING_ROAD = {
  innerD: DIM.plazaOuterD,
  outerD: DIM.plazaOuterD + DIM.roadWidth,
  midD: DIM.plazaOuterD + DIM.roadWidth / 2,
};

/** World half extents of the outer facade ring. */
export const OUTER = { W: BASE.W + DIM.facadeD, L: BASE.L + DIM.facadeD };

/** Floodlight tower base positions (diagonals outside the bowl). */
export const TOWER_POSITIONS: [number, number][] = [
  [-94.65, -130.65],
  [94.65, -130.65],
  [-94.65, 130.65],
  [94.65, 130.65],
];

/** Gate building (north main entrance) centre. */
export const GATE = { x: 0, z: -(OUTER.L + 13), width: 98, depth: 9, height: 18 };

/* ------------------------------------------------------------------ */
/*  Seat colours                                                       */
/* ------------------------------------------------------------------ */

export const SEAT_COLORS = {
  blue: "#2f5cb4",
  orange: "#dc7a2c",
  steel: "#93a4c0",
  navy: "#243b6e",
} as const;

export type SeatKey = keyof typeof SEAT_COLORS;

/* ------------------------------------------------------------------ */
/*  Camera presets                                                     */
/* ------------------------------------------------------------------ */

export interface CameraPreset {
  id: string;
  label: string;
  hint: string;
  position: [number, number, number];
  target: [number, number, number];
  fov?: number;
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: "aerial",
    label: "جولة جوية",
    hint: "منظر بانورامي للستاد ومحيطه",
    position: [196, 176, 300],
    target: [0, 12, 0],
  },
  {
    id: "facade",
    label: "الواجهة الرئيسية",
    hint: "البوابة الشمالية واللوحة الجدارية",
    position: [-34, 24, -268],
    target: [8, 20, -142],
  },
  {
    id: "mainStand",
    label: "المنصة الرئيسية",
    hint: "من تحت سقف المنصة الغربية",
    position: [-74, 33.2, 72],
    target: [24, 0.5, -14],
  },
  {
    id: "pitch",
    label: "أرضية الملعب",
    hint: "من مستوى المضمار داخل الستاد",
    position: [26, 4.2, 68],
    target: [-6, 3.4, -10],
  },
  {
    id: "bowl",
    label: "داخل المدرجات",
    hint: "زاوية واسعة من المدرج الشرقي",
    position: [74, 31, -62],
    target: [-16, 8, 14],
  },
  {
    id: "tower",
    label: "الأبراج الضوئية",
    hint: "برج الإضاءة الجنوبي الشرقي",
    position: [30, 27, 26],
    target: [94.65, 47.0, 130.65],
  },
];

/* ------------------------------------------------------------------ */
/*  Time of day                                                        */
/* ------------------------------------------------------------------ */

export interface TimeMood {
  id: string;
  label: string;
  icon: string;
  /** sun/moon azimuth in degrees, 0 = south, positive toward west. */
  sunAzimuth: number;
  sunElevation: number;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  fogColor: string;
  fogDensity: number;
  exposure: number;
  flood: number;
  night: number;
  windowGlow: number;
  cloudColor: string;
  cloudOpacity: number;
  sunDiscColor: string;
}

export const MOODS: TimeMood[] = [
  {
    id: "dawn",
    label: "الفجر",
    icon: "🌅",
    sunAzimuth: 68,
    sunElevation: 7,
    sunColor: "#ffb27a",
    sunIntensity: 1.7,
    hemiSky: "#9db2d6",
    hemiGround: "#8d7a66",
    hemiIntensity: 0.7,
    skyTop: "#33538f",
    skyHorizon: "#f0a878",
    skyBottom: "#6a5a58",
    fogColor: "#d9a98d",
    fogDensity: 0.00062,
    exposure: 1.0,
    flood: 0.1,
    night: 0.42,
    windowGlow: 0.35,
    cloudColor: "#ffc7a1",
    cloudOpacity: 0.55,
    sunDiscColor: "#ffd0a0",
  },
  {
    id: "day",
    label: "النهار",
    icon: "☀️",
    sunAzimuth: 34,
    sunElevation: 54,
    sunColor: "#fff4e2",
    sunIntensity: 3.2,
    hemiSky: "#c2dcff",
    hemiGround: "#b6a184",
    hemiIntensity: 0.86,
    skyTop: "#2f6fc4",
    skyHorizon: "#cfe3f5",
    skyBottom: "#b9ae9c",
    fogColor: "#d2ddE8",
    fogDensity: 0.00042,
    exposure: 1.0,
    flood: 0,
    night: 0,
    windowGlow: 0,
    cloudColor: "#ffffff",
    cloudOpacity: 0.65,
    sunDiscColor: "#fff8e6",
  },
  {
    id: "golden",
    label: "العصر",
    icon: "🌇",
    sunAzimuth: -44,
    sunElevation: 13,
    sunColor: "#ffc27a",
    sunIntensity: 2.5,
    hemiSky: "#a9bcdd",
    hemiGround: "#9b8163",
    hemiIntensity: 0.66,
    skyTop: "#3a5c9c",
    skyHorizon: "#f7b46e",
    skyBottom: "#8d7358",
    fogColor: "#e6b98f",
    fogDensity: 0.00058,
    exposure: 1.0,
    flood: 0.05,
    night: 0.28,
    windowGlow: 0.45,
    cloudColor: "#ffd0a2",
    cloudOpacity: 0.6,
    sunDiscColor: "#ffd9a8",
  },
  {
    id: "night",
    label: "الليل",
    icon: "🌙",
    sunAzimuth: -152,
    sunElevation: 38,
    sunColor: "#8fa8d8",
    sunIntensity: 0.42,
    hemiSky: "#243a63",
    hemiGround: "#191b22",
    hemiIntensity: 0.3,
    skyTop: "#03060f",
    skyHorizon: "#152449",
    skyBottom: "#0a0c11",
    fogColor: "#0c1526",
    fogDensity: 0.0005,
    exposure: 1.08,
    flood: 1,
    night: 1,
    windowGlow: 1,
    cloudColor: "#2b3a58",
    cloudOpacity: 0.32,
    sunDiscColor: "#dfe9ff",
  },
];

/* ------------------------------------------------------------------ */
/*  Small utilities                                                    */
/* ------------------------------------------------------------------ */

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** The vertical fov that keeps a pose's framing on a narrower screen. Poses are composed at a
    1.42 aspect; a tall screen opens the lens (never past ~2.1x) instead of moving the camera. */
export function fitFov(baseFov: number, aspect: number): number {
  const fit = clamp(1.42 / (aspect || 1), 1, 2.1);
  return (2 * Math.atan(Math.tan((baseFov * Math.PI) / 360) * fit) * 180) / Math.PI;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function colorLerp(a: THREE.Color, b: THREE.Color, t: number, out: THREE.Color): THREE.Color {
  return out.copy(a).lerp(b, clamp(t, 0, 1));
}
