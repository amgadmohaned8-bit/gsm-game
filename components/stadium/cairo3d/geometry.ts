import * as THREE from "three";

/** A "capsule" ring: half-width W along X, half-length L along Z (L > W). */
export interface RingPoint {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

/**
 * Point on a stadium-shaped (capsule) ring. tau runs 0..1:
 * [0,.25) east straight, [.25,.5) south arc, [.5,.75) west straight, [.75,1) north arc.
 */
export function capsulePoint(W: number, L: number, tau: number): RingPoint {
  const t = ((tau % 1) + 1) % 1;
  const s = t * 4;
  const half = L - W;
  if (s < 1) {
    return { x: W, z: -half + 2 * half * s, nx: 1, nz: 0 };
  }
  if (s < 2) {
    const phi = (s - 1) * Math.PI;
    return { x: W * Math.cos(phi), z: half + W * Math.sin(phi), nx: Math.cos(phi), nz: Math.sin(phi) };
  }
  if (s < 3) {
    const k = s - 2;
    return { x: -W, z: half - 2 * half * k, nx: -1, nz: 0 };
  }
  const phi = (s - 3) * Math.PI;
  return { x: -W * Math.cos(phi), z: -half - W * Math.sin(phi), nx: -Math.cos(phi), nz: -Math.sin(phi) };
}

/** Arc length (metres) at parameter tau for the given ring. */
export function capsuleArc(W: number, L: number, tau: number): number {
  const t = ((tau % 1) + 1) % 1;
  const s = t * 4;
  const side = 2 * (L - W);
  const arc = Math.PI * W;
  if (s < 1) return s * side;
  if (s < 2) return side + (s - 1) * arc;
  if (s < 3) return side + arc + (s - 2) * side;
  return 2 * side + arc + (s - 3) * arc;
}

export function capsulePerimeter(W: number, L: number): number {
  return 4 * (L - W) + 2 * Math.PI * W;
}

export interface SweepNode {
  /** radial offset from the base capsule (metres, outward positive). */
  d: number;
  y: number;
}

export interface SegUV {
  /** texture repeat in the along-perimeter direction (metres per tile). */
  uScale: number;
  /** 'tile' → v = cumulative profile length / vScale; 'unit' → v spans v0..v1 on this segment. */
  vMode: "tile" | "unit";
  vScale?: number;
  /** optional sub-range of v used in 'unit' mode (defaults 0..1). */
  v0?: number;
  v1?: number;
}

export interface SweepOptions {
  baseW: number;
  baseL: number;
  nodes: SweepNode[];
  tauStart?: number;
  tauEnd?: number;
  segLen?: number;
  maxSegs?: number;
  materialCount: number;
  uv: (segIndex: number, tauMid: number) => SegUV;
  mat: (segIndex: number, tauMid: number) => number;
  /** extra radial offset per (tau column, node index) — used for vertical fluting. */
  mod?: (tauCol: number, nodeIndex: number) => number;
  /** optional per-vertex colour callback (linear rgb). */
  color?: (segIndex: number, tauMid: number) => [number, number, number];
}

/**
 * Sweeps a radial profile around a capsule ring. Segments are duplicated so creases
 * (steps, rims) stay crisp while the surface remains smooth along the perimeter.
 * Winding chosen so that, for increasing tau, normals follow (-dy, dd) in (radial, up) space.
 */
export function sweepProfile(o: SweepOptions): THREE.BufferGeometry {
  const tauStart = o.tauStart ?? 0;
  const tauEnd = o.tauEnd ?? 1;
  const span = tauEnd - tauStart;
  const nodes = o.nodes;
  const nSeg = nodes.length - 1;
  const midD = (nodes[0].d + nodes[nSeg].d) * 0.5;
  const perim = capsulePerimeter(o.baseW + midD, o.baseL + midD);
  const segLen = o.segLen ?? 0.8;
  const nTau = Math.max(6, Math.min(o.maxSegs ?? 2200, Math.round((perim * span) / segLen)));

  // cumulative profile length for 'tile' UVs
  const cum: number[] = [0];
  for (let i = 0; i < nSeg; i++) {
    const dd = nodes[i + 1].d - nodes[i].d;
    const dy = nodes[i + 1].y - nodes[i].y;
    cum.push(cum[i] + Math.hypot(dd, dy));
  }

  const vertsPerSeg = 2 * (nTau + 1);
  const positions = new Float32Array(nSeg * vertsPerSeg * 3);
  const uvs = new Float32Array(nSeg * vertsPerSeg * 2);
  const colors = o.color ? new Float32Array(nSeg * vertsPerSeg * 3) : null;

  const indexByMat: number[][] = Array.from({ length: o.materialCount }, () => []);
  const mod = o.mod;

  let p = 0;
  let u = 0;
  let c = 0;

  for (let i = 0; i < nSeg; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const baseVertex = i * vertsPerSeg;
    for (let j = 0; j <= nTau; j++) {
      // (per-column material is assigned in the quad loop below)
      const tau = tauStart + (span * j) / nTau;
      const tauMid = tauStart + (span * (j + 0.5)) / nTau;
      const tauClamped = tauMid > 1 ? tauMid - 1 : tauMid;
      for (let k = 0; k < 2; k++) {
        const node = k === 0 ? a : b;
        const nodeIndex = k === 0 ? i : i + 1;
        const extra = mod ? mod(j === nTau ? nTau - 1 : j, nodeIndex) : 0;
        const d = node.d + extra;
        const pt = capsulePoint(o.baseW + d, o.baseL + d, tau);
        positions[p++] = pt.x;
        positions[p++] = node.y;
        positions[p++] = pt.z;
      }
      // UVs are evaluated for the two node vertices
      const uvSpec = o.uv(i, tauClamped);
      const arc0 = capsuleArc(o.baseW + a.d, o.baseL + a.d, tau);
      const arc1 = capsuleArc(o.baseW + b.d, o.baseL + b.d, tau);
      uvs[u++] = arc0 / uvSpec.uScale;
      uvs[u++] = uvSpec.vMode === "unit" ? uvSpec.v0 ?? 0 : cum[i] / (uvSpec.vScale ?? uvSpec.uScale);
      uvs[u++] = arc1 / uvSpec.uScale;
      uvs[u++] = uvSpec.vMode === "unit" ? uvSpec.v1 ?? 1 : cum[i + 1] / (uvSpec.vScale ?? uvSpec.uScale);
      if (colors && o.color) {
        const col = o.color(i, tauClamped);
        colors[c++] = col[0];
        colors[c++] = col[1];
        colors[c++] = col[2];
        colors[c++] = col[0];
        colors[c++] = col[1];
        colors[c++] = col[2];
      }
    }
    for (let j = 0; j < nTau; j++) {
      const p00 = baseVertex + 2 * j; // node i, tau j
      const p01 = baseVertex + 2 * (j + 1); // node i, tau j+1
      const p10 = baseVertex + 2 * j + 1; // node i+1, tau j
      const p11 = baseVertex + 2 * (j + 1) + 1;
      const tauQuad = tauStart + (span * (j + 0.5)) / nTau;
      const matIndex = o.mat(i, tauQuad > 1 ? tauQuad - 1 : tauQuad);
      // winding: (p00, p01, p10) & (p10, p01, p11)
      indexByMat[matIndex].push(p00, p01, p10, p10, p01, p11);
    }
  }

  const total = indexByMat.reduce((s, arr) => s + arr.length, 0);
  const index = new Uint32Array(total);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  if (colors) geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  let offset = 0;
  indexByMat.forEach((arr, m) => {
    if (!arr.length) return;
    index.set(arr, offset);
    geometry.addGroup(offset, arr.length, m);
    offset += arr.length;
  });
  geometry.setIndex(new THREE.BufferAttribute(index, 1, false));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

/** Convenience: a flat ring (annulus) between two radial offsets. */
export function flatRingGeometry(
  baseW: number,
  baseL: number,
  dInner: number,
  dOuter: number,
  y: number,
  materialCount: number,
  uvScale: number,
  mat: (seg: number, tauMid: number) => number = () => 0,
  segLen = 1.2
): THREE.BufferGeometry {
  return sweepProfile({
    baseW,
    baseL,
    nodes: [
      { d: dInner, y },
      { d: dOuter, y },
    ],
    materialCount,
    segLen,
    uv: () => ({ uScale: uvScale, vMode: "tile", vScale: uvScale }),
    mat,
    maxSegs: 1600,
  });
}

/** Deterministic pseudo random generator. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Swap RGB → BGR helper for canvas shading, returns [r,g,b] 0..255. */
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const v = parseInt(h.length === 3 ? h.split("").map((ch) => ch + ch).join("") : h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function shadeColor(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (x: number) => Math.max(0, Math.min(255, Math.round(x + 255 * amount)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}
