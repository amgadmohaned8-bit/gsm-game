// Turns the player pictures in public/players from PNG into WebP.
//
// A photograph saved as PNG costs about 200 KB; the same photograph as WebP costs
// about 15 KB. The pictures are drawn at 448 px square on every screen, so the file
// keeps that size and only the format changes: the face looks the same, and a club
// screen that used to pull half a megabyte of photographs pulls about forty kilobytes.
//
// Run it once in the repository:
//   node scripts/players-to-webp.mjs
//
// It also renames the converted files in the three places that name a picture by hand
// (playerPhotos.generated.ts, the PINNED map in playerPhotos.ts, and secondTierPhotos in
// secondTier.ts), so every player keeps exactly the face he had before. Do not run
// scripts/photos.mjs on the result: the name matcher would run again over the whole
// directory and could hand a few players a new face.
//
// An empty file in public/players is only a name waiting for its picture (photos.mjs
// skips it), so those are left alone.
import sharp from "sharp";
import { readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";

const dir = "public/players";
const SIZE = 448;
const QUALITY = 80;

const pngs = readdirSync(dir)
  .filter((f) => /\.png$/i.test(f) && statSync(`${dir}/${f}`).size > 0)
  .sort();

let bytesIn = 0;
let bytesOut = 0;
const renamed = [];
for (const f of pngs) {
  const src = `${dir}/${f}`;
  const base = f.replace(/\.png$/i, "");
  const out = `${dir}/${base}.webp`;
  const before = statSync(src).size;
  const buf = await sharp(src)
    .resize(SIZE, SIZE, { fit: "cover" })
    .webp({ quality: QUALITY })
    .toBuffer();
  writeFileSync(out, buf);
  unlinkSync(src);
  renamed.push(base);
  bytesIn += before;
  bytesOut += buf.length;
}

// the files that name a picture by hand: same face, new extension
for (const file of ["lib/football/playerPhotos.generated.ts", "lib/football/playerPhotos.ts", "lib/football/secondTier.ts", "supabase/functions/_shared/src/lib/football/secondTier.ts"]) {
  const text = readFileSync(file, "utf8");
  let next = text;
  for (const base of renamed) next = next.split(`${base}.png"`).join(`${base}.webp"`);
  if (next !== text) writeFileSync(file, next);
}

const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
console.log(`${renamed.length} pictures converted: ${mb(bytesIn)} of PNG became ${mb(bytesOut)} of WebP`);
