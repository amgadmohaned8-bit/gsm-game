import * as THREE from "three";
import { BASE, DIM } from "./constants";
import { capsulePoint } from "./geometry";

/* The tifo on the new bowl.
   The screen lets the manager put a print on a stand - a cloth over the seats, a cut-out board
   standing on the terrace, or sheets held up seat by seat - and this draws all three on the
   procedural bowl, on the same rows the crowd sits in. The print is the club's own picture; the
   stand it lands on is the one he picked. */

export type TifoSection = "goal_end" | "left_sideline" | "right_sideline";
export type TifoStyle = "cloth" | "cutout" | "sheets";

/* Where each stand sits on the capsule ring: tau runs 0..1 east straight, south arc, west
   straight, north arc (see geometry.ts). The goal end is the south arc behind a goal, the two
   long stands are the straights. */
const STANDS: Record<TifoSection, { mid: number; half: number }> = {
  goal_end: { mid: 0.375, half: 0.078 },
  left_sideline: { mid: 0.125, half: 0.082 },
  right_sideline: { mid: 0.625, half: 0.082 },
};

/* A sheet is what a supporter holds up: A4-ish, and never stretched. The picture keeps its own
   proportions because the grid of sheets is built to the picture's shape, one sheet per seat. */
const SHEET_W = 0.52;
const SHEET_H = 0.7;

type Row = { d: number; y: number };

/* The lower tier's rows, from the same numbers the bowl and the crowd are built from. */
function lowerRows(): Row[] {
  const rows: Row[] = [];
  let d = 0;
  for (let r = 0; r < DIM.lowerRows; r++) {
    d += DIM.lowerTread;
    rows.push({ d, y: DIM.lowerY + r * DIM.lowerRiser });
    if (DIM.lowerCrossRows.includes(r)) d += DIM.crossAisle;
  }
  return rows;
}

const ROWS = lowerRows();

/** Point on the stand at radial offset d and ring parameter tau. */
function onRing(d: number, tau: number): { x: number; z: number; nx: number; nz: number } {
  const p = capsulePoint(BASE.W + d, BASE.L + d, tau);
  return { x: p.x, z: p.z, nx: p.nx, nz: p.nz };
}

/** How wide the print is in metres, and how many rows it climbs, for the size he chose. */
function extent(section: TifoSection, size: number) {
  const stand = STANDS[section];
  const clamp = Math.max(0.5, Math.min(1, size));
  const widthFrac = 0.8 + 0.2 * clamp;
  const rows = Math.round(9 + 9 * clamp);
  const mid = ROWS.length >> 1;
  const r0 = Math.max(2, mid - (rows >> 1));
  return { half: stand.half * widthFrac, mid: stand.mid, r0, rows };
}

/** A quad between four corners, with its own uvs. */
function quad(
  pos: number[], uv: number[], idx: number[],
  a: [number, number, number], b: [number, number, number],
  c: [number, number, number], d: [number, number, number],
  u0: number, v0: number, u1: number, v1: number
) {
  const n = pos.length / 3;
  pos.push(...a, ...b, ...c, ...d);
  uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
}

/* The print is fitted into the panel without stretching it: the panel keeps the picture's own
   proportions, cropping the sides when the stand is wider than the art. */
function fitUV(panelW: number, panelH: number, imgW: number, imgH: number) {
  const panelAspect = panelW / Math.max(0.001, panelH);
  const imgAspect = imgW / Math.max(1, imgH);
  if (imgAspect > panelAspect) {
    const k = panelAspect / imgAspect;
    return { u0: (1 - k) / 2, u1: 1 - (1 - k) / 2, v0: 0, v1: 1 };
  }
  const k = imgAspect / panelAspect;
  return { u0: 0, u1: 1, v0: (1 - k) / 2, v1: 1 - (1 - k) / 2 };
}

export class TifoLayer {
  readonly group = new THREE.Group();
  private materials = new Map<string, THREE.MeshBasicMaterial>();

  constructor() {
    this.group.name = "tifos";
  }

  /** Draws one stand's print, or clears it when there is none. */
  set(section: TifoSection, spec: { style: TifoStyle; size: number; image: HTMLImageElement | null } | null) {
    const old = this.group.getObjectByName(section);
    if (old) {
      this.group.remove(old);
      old.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
      });
    }
    if (!spec?.image) return;
    const built = this.build(section, spec.style, spec.size, spec.image);
    if (built) this.group.add(built);
  }

  clear() {
    for (const child of [...this.group.children]) this.group.remove(child);
  }

  private build(section: TifoSection, style: TifoStyle, size: number, image: HTMLImageElement): THREE.Mesh | null {
    const { mid, half } = extent(section, size);
    const tex = new THREE.Texture(image);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;

    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];

    const imgAspect = image.naturalWidth / Math.max(1, image.naturalHeight);
    const firstRow = 1;
    const usedRows = ROWS.length - 1 - firstRow;
    const yb0 = ROWS[firstRow].y + 0.42;
    const yTop = ROWS[firstRow + usedRows - 1].y + 0.42 + SHEET_H;
    const blockH = Math.max(1.4, yTop - yb0);
    const tauSpan = 2 * half;
    const blockW = tauSpan * Math.PI * BASE.W;
    /* One repeat of the print keeps its own shape, so nothing in it is ever stretched. It
       repeats across the stand the way a printed sheet repeats from hand to hand, and the whole
       stand - every row and the full width of it - is covered. */
    const tileW = Math.max(6, blockH * imgAspect);
    const perMetre = Math.PI * BASE.W;
    const left = mid - half;
    tex.wrapS = THREE.RepeatWrapping;

    if (style === "sheets") {
      const cols = Math.max(8, Math.round(blockW / SHEET_W));
      for (let ri = 0; ri < usedRows; ri++) {
        const row = ROWS[firstRow + ri];
        const yb = row.y + 0.42;
        const yt = yb + SHEET_H;
        const v0 = (yb - yb0) / blockH;
        const v1 = (yt - yb0) / blockH;
        for (let c = 0; c < cols; c++) {
          const t0 = left + (tauSpan * c) / cols;
          const t1 = left + (tauSpan * (c + 1)) / cols;
          const gap = (t1 - t0) * 0.14;
          const x0 = (t0 + gap * 0.5 - mid) * perMetre;
          const x1 = (t1 - gap * 0.5 - mid) * perMetre;
          const p0 = onRing(row.d - 0.55, t0 + gap * 0.5);
          const p1 = onRing(row.d - 0.55, t1 - gap * 0.5);
          quad(pos, uv, idx, [p0.x, yb, p0.z], [p1.x, yb, p1.z], [p1.x, yt, p1.z], [p0.x, yt, p0.z], x0 / tileW, v0, x1 / tileW, v1);
        }
      }
    } else if (style === "cloth") {
      /* one cloth over the whole stand, following its curve */
      const steps = 96;
      const d = ROWS[firstRow].d - 0.45;
      for (let i = 0; i < steps; i++) {
        const t0 = left + (tauSpan * i) / steps;
        const t1 = left + (tauSpan * (i + 1)) / steps;
        const b0 = onRing(d, t0);
        const b1 = onRing(d, t1);
        quad(pos, uv, idx, [b0.x, yb0, b0.z], [b1.x, yb0, b1.z], [b1.x, yTop, b1.z], [b0.x, yTop, b0.z],
          ((t0 - mid) * perMetre) / tileW, 0, ((t1 - mid) * perMetre) / tileW, 1);
      }
    } else {
      /* a cut-out board standing on the terrace, across the whole stand */
      const steps = 64;
      const d = ROWS[firstRow].d - 1.6;
      const y0 = yb0 - 0.3;
      for (let i = 0; i < steps; i++) {
        const t0 = left + (tauSpan * i) / steps;
        const t1 = left + (tauSpan * (i + 1)) / steps;
        const b0 = onRing(d, t0);
        const b1 = onRing(d, t1);
        quad(pos, uv, idx, [b0.x, y0, b0.z], [b1.x, y0, b1.z], [b1.x, yTop, b1.z], [b0.x, yTop, b0.z],
          ((t0 - mid) * perMetre) / tileW, 0, ((t1 - mid) * perMetre) / tileW, 1);
      }
    }

    if (!idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const key = `${section}:${style}`;
    let mat = this.materials.get(key);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        map: tex,
        side: THREE.DoubleSide,
        transparent: style === "cutout",
        alphaTest: style === "cutout" ? 0.35 : 0,
        toneMapped: false,
      });
      this.materials.set(key, mat);
    } else {
      mat.map = tex;
      mat.needsUpdate = true;
    }
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = section;
    mesh.frustumCulled = false;
    return mesh;
  }
}
