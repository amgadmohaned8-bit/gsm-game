// Renames the stadium models to carry a short content hash and rewrites lib/stadiumAssets.ts.
// Run it after replacing either .glb: node scripts/hash-stadium.mjs
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const pub = join(process.cwd(), "public");
const OUT = join(process.cwd(), "lib", "stadiumAssets.ts");

const bases = { phone: "stadium", hd: "stadium-hd", cairo: "stadium-cairo" };
const found = {};
for (const [variant, base] of Object.entries(bases)) {
  const file = readdirSync(pub).find((f) => f === base + ".glb" || new RegExp("^" + base + "\\.[0-9a-f]{8}\\.glb$").test(f));
  if (!file) throw new Error("no " + base + ".glb in public/");
  const hash = createHash("sha256").update(readFileSync(join(pub, file))).digest("hex").slice(0, 8);
  const next = base + "." + hash + ".glb";
  if (file !== next) renameSync(join(pub, file), join(pub, next));
  for (const stale of readdirSync(pub)) {
    if (stale !== next && new RegExp("^" + base + "\\.[0-9a-f]{8}\\.glb$").test(stale)) throw new Error("stale copy " + stale);
  }
  found[variant] = "/" + next;
}
writeFileSync(
  OUT,
  "// The stadium models, with their content hash in the filename.\n" +
    "//\n" +
    "// A stable path like /stadium-hd.glb is served with must-revalidate, so a browser has to\n" +
    "// ask on every visit, and any copy of it that got held anywhere - a proxy, a phone's\n" +
    "// offliner, an installed app's shell - can keep handing back the old bytes long after a\n" +
    "// new model shipped. With the hash in the name the URL changes whenever the bytes change,\n" +
    "// so the file can be cached as immutable and a new model can never be served under an old\n" +
    "// name. scripts/hash-stadium.mjs rewrites this file; do not hand-edit the strings.\n\n" +
    "export const STADIUM_ASSETS = {\n" +
    '  phone: "' + found.phone + '",\n' +
    '  hd: "' + found.hd + '",\n' +
    '  /* the Cairo stadium the manager sent: the one the Stadium Display, the match entrance and the\n' +
    '     round capture draw. */\n' +
    '  cairo: "' + found.cairo + '",\n' +
    "} as const;\n"
);
console.log(JSON.stringify(found));
