/**
 * Taking a head out of a picture, on the server.
 *
 * The cartoon model returns a flat, even background and no transparency, so the cut-out is ours
 * to make: flood-fill the background from the border inwards (a colour distance, so a grey studio
 * sweep and a white one both go), then keep only the figure that is connected to the middle of
 * the picture, so a light shirt or a pale wall behind a shoulder cannot punch a hole in the face.
 *
 * The head then has to stop at the neck, because the model brings the shirt through with it and a
 * second shirt would be composited onto the body. The neck is found as the narrowest row of the
 * silhouette below the widest row of the head: a neck is always narrower than both the skull above
 * it and the shoulders below it, which makes it the one landmark that survives every face shape.
 */

export type Cutout = {
  /** the head, cut from the neck up, transparent everywhere else */
  png: Buffer;
  width: number;
  height: number;
  /** the row the head was cut at, in the resized picture */
  neckRow: number;
  /** average colour of the last rows of the neck, used to paint the neck on the body */
  neckColor: string;
};

const MAX_SIDE = 1024;
/** how far from the background colour a pixel may be and still count as background */
const BG_TOLERANCE = 46;
/** a pixel this transparent is background no matter what colour it is */
const CLEAR_ALPHA = 10;

const rgb = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;

/** the colour the border of the picture mostly is */
function borderColor(data: Buffer, width: number, height: number): [number, number, number] {
  const samples: [number, number, number][] = [];
  const step = Math.max(1, Math.floor(Math.min(width, height) / 48));
  const take = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    if (data[i + 3] < CLEAR_ALPHA) return;
    samples.push([data[i], data[i + 1], data[i + 2]]);
  };
  for (let x = 0; x < width; x += step) {
    take(x, 0);
    take(x, height - 1);
  }
  for (let y = 0; y < height; y += step) {
    take(0, y);
    take(width - 1, y);
  }
  if (!samples.length) return [255, 255, 255];
  samples.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  return samples[Math.floor(samples.length / 2)];
}

export async function cutHead(input: Buffer): Promise<Cutout> {
  const sharp = (await import("sharp")).default;
  const { data, info } = await sharp(input)
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: false })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const width = info.width;
  const height = info.height;
  const px = Buffer.from(data);
  const [br, bg, bb] = borderColor(px, width, height);

  // Flood fill from every border pixel: only background that is actually connected to the edge is
  // removed, so a pale wall seen through a gap and a pale shirt inside the figure are told apart.
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  const push = (index: number) => {
    if (seen[index]) return;
    const i = index * 4;
    const near = px[i + 3] < CLEAR_ALPHA || Math.abs(px[i] - br) + Math.abs(px[i + 1] - bg) + Math.abs(px[i + 2] - bb) <= BG_TOLERANCE;
    if (!near) return;
    seen[index] = 1;
    stack.push(index);
  };
  for (let x = 0; x < width; x += 1) {
    push(x);
    push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    push(y * width);
    push(y * width + width - 1);
  }
  while (stack.length) {
    const index = stack.pop()!;
    const x = index % width;
    const y = (index - x) / width;
    px[index * 4 + 3] = 0;
    if (x > 0) push(index - 1);
    if (x < width - 1) push(index + 1);
    if (y > 0) push(index - width);
    if (y < height - 1) push(index + width);
  }

  // Soften the outline: one step of partial alpha on both sides of the edge, so a cartoon line
  // does not come out jagged once it is scaled down onto the body.
  const alpha = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i += 1) alpha[i] = px[i * 4 + 3];
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      if (alpha[i]) continue;
      const n = alpha[i - 1] || alpha[i + 1] || alpha[i - width] || alpha[i + width];
      if (n > 200) px[i * 4 + 3] = 110;
    }
  }

  // The figure: rows and columns that still hold something.
  let top = height;
  let bottom = -1;
  let left = width;
  let right = -1;
  const rowWidth = new Int32Array(height);
  for (let y = 0; y < height; y += 1) {
    let count = 0;
    for (let x = 0; x < width; x += 1) {
      if (px[(y * width + x) * 4 + 3] < 24) continue;
      count += 1;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
    rowWidth[y] = count;
  }
  if (bottom - top < 40 || right - left < 40) throw new Error("no head found in that picture");

  /* Widest row of the head, then the narrowest row below it: the neck.
     The head band stops at 42% of the figure so a photo that already shows the shoulders cannot
     make a shoulder row the widest row of the head, which is what cut the head off at the chin
     and left the shoulders in the crop. The neck has to be clearly narrower than the head, and
     it has to be found above 78% of the figure, or the picture has no neck to find and the crop
     falls back to a fixed line. */
  const figureHeight = bottom - top + 1;
  let widest = top;
  for (let y = top; y < top + Math.round(figureHeight * 0.42); y += 1) if (rowWidth[y] > rowWidth[widest]) widest = y;
  const headWidth = rowWidth[widest];
  let neckRow = -1;
  let narrowest = Number.MAX_SAFE_INTEGER;
  for (let y = widest + Math.round(figureHeight * 0.04); y <= top + Math.round(figureHeight * 0.78); y += 1) {
    if (rowWidth[y] > 0 && rowWidth[y] < narrowest && rowWidth[y] < headWidth * 0.62) {
      narrowest = rowWidth[y];
      neckRow = y;
    }
  }
  if (neckRow < 0) neckRow = top + Math.round(figureHeight * 0.6);

  const cropTop = Math.max(0, top - 2);
  const cropBottom = Math.min(height - 1, neckRow + Math.round(figureHeight * 0.03));
  /* The crop is the width of the head, not of the whole figure: measuring left and right over
     every row took the shoulders' width into the crop, which shrank the head on the body. */
  let headLeft = width;
  let headRight = -1;
  for (let y = cropTop; y <= cropBottom; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (px[(y * width + x) * 4 + 3] < 24) continue;
      if (x < headLeft) headLeft = x;
      if (x > headRight) headRight = x;
    }
  }
  if (headRight < 0) {
    headLeft = left;
    headRight = right;
  }
  const cropLeft = Math.max(0, headLeft - 2);
  const cropRight = Math.min(width - 1, headRight + 2);

  // The neck colour: the average of the last rows of the crop, where the neck is.
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let n = 0;
  for (let y = Math.max(cropTop, cropBottom - Math.round((cropBottom - cropTop) * 0.05)); y <= cropBottom; y += 1) {
    for (let x = cropLeft; x <= cropRight; x += 1) {
      const i = (y * width + x) * 4;
      if (px[i + 3] < 200) continue;
      sr += px[i];
      sg += px[i + 1];
      sb += px[i + 2];
      n += 1;
    }
  }
  const neckColor = n ? rgb(sr / n, sg / n, sb / n) : "#d8a684";

  const png = await sharp(px, { raw: { width, height, channels: 4 } })
    .extract({ left: cropLeft, top: cropTop, width: cropRight - cropLeft + 1, height: cropBottom - cropTop + 1 })
    .png()
    .toBuffer();

  return { png, width: cropRight - cropLeft + 1, height: cropBottom - cropTop + 1, neckRow, neckColor };
}
