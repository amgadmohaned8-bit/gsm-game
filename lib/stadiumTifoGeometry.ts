import { BufferGeometry, Float32BufferAttribute } from "three";
import type { StadiumSection } from "@/lib/stadiumTifo";

// These bounds match the rake on the existing phone GLB. Distinct sideline halves are
// relative to the club looking from its goal towards the centre circle.
export function tifoClothGeometry(section: StadiumSection, away = false) {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const columns = 24, rows = 20, side = away ? -1 : 1;
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
    const u = col / columns, v = row / rows;
    // The intermediate rows bridge the actual concourse/riser of the phone GLB.
    // There is no cut or seam; the UV runs continuously over both tiers.
    /* The print stops short of the top of the tier: the last rows stay as crowd, which is
       where the flags read against the stand, the way the reference photo has it. */
    const profile = [[0,44.7,2.17],[.42,62.1,11.25],[.48,62.55,13.4],[.57,63.25,17.45],[.65,66.2,18.25],[1,71.6,25.9]];
    const a = profile.findIndex(([at]) => at >= v && at > 0);
    const [t0,r0,y0] = profile[a-1], [t1,r1,y1] = profile[a];
    const f = (v-t0)/(t1-t0);
    const envelope = .34 + .66 * Math.sin(Math.PI*v);
    const ripple = Math.sin(u*Math.PI*12 + v*6.6);
    const wrinkle = (.39*ripple + .105*Math.sin(u*Math.PI*29 - v*9.5))*envelope;
    const sag = -.34 * Math.sin(u*Math.PI)**2 * Math.sin(Math.PI*v)**2;
    const s = r0+(r1-r0)*f + .28*ripple*envelope;
    /* The cloth is held up over the heads in the stand, so its height follows the same rake
       the seats climb on, with clearance, instead of a flat profile that the crowd pokes
       through. That is what makes the print cover the whole tier. */
    const rake = (rr: number) => rr <= 63.4 ? 1.6 + (rr - 44.8) * .80 : 16.6 + (rr - 64.2) * 1.26;
    const y = rake(s) + 1.35 + wrinkle + sag + (y0 + (y1 - y0) * f) * 0;
    const [x,z] = section === "goal_end" ? [-(s+20) + .27*(2*u-1)**6, 38-76*u]
      : section === "left_sideline" ? [-63+61*u, -s+.24*(1-u)**7] : [-2-61*u, s-.24*u**7];
    positions.push(x * side, y, z * side);
    uvs.push(u, v);
    if (col !== columns && row !== rows) {
      const i = row*(columns+1)+col;
      indices.push(i,i+1,i+columns+1,i+1,i+columns+2,i+columns+1);
    }
  }
  const mesh = new BufferGeometry();
  mesh.setAttribute("position", new Float32BufferAttribute(positions, 3));
  mesh.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

// A cut-out tifo is a flat board standing in the stand, the way a club prints one on
// foam board: no background, just the artwork. The unit board is built here and the
// scene scales it to the artwork's own aspect and stands it on the stand.
export function tifoCutoutGeometry(section: StadiumSection) {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [], normals: number[] = [];
  const columns = 16;
  for (let col = 0; col <= columns; col++) {
    const u = col / columns, x = u - .5;
    // A gentle bow across the board so it does not read as a flat billboard.
    const bow = .06 * (2 * u - 1) ** 2;
    /* Seen from the pitch, screen-right at the goal end is -z, so u has to run from +z to -z
       or the print comes out mirrored. The side stands already run the right way. */
    const [px, pz] = section === "goal_end" ? [-bow, -x] : [x, bow];
    const [nx, nz] = section === "goal_end" ? [1, 0] : section === "left_sideline" ? [0, 1] : [0, -1];
    positions.push(px, 0, pz, px, 1, pz);
    normals.push(nx, 0, nz, nx, 0, nz);
    uvs.push(u, 0, u, 1);
  }
  for (let col = 0; col < columns; col++) {
    const a = col * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const mesh = new BufferGeometry();
  mesh.setAttribute("position", new Float32BufferAttribute(positions, 3));
  mesh.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  mesh.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  mesh.setIndex(indices);
  return mesh;
}
