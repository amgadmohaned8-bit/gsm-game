// Loads the real catalog builders (squads.ts and market.ts) so a script can see the
// exact id -> player mapping the app produces, either from the working tree or from a
// git ref. Compiles the two module graphs with the repo's own tsc, then requires them.
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, rmSync, cpSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = join(here, "..", "..");
const tsc = join(repoRoot, "node_modules", ".bin", "tsc");

const SKIP = new Set(["node_modules", ".git", ".next", "out", "android", "public", "assets", "capacitor-web", "docs"]);

/**
 * @param {string|null} ref  a git ref to load, or null for the working tree
 * @returns {{ squads: Record<string, any[]>, market: any[] }}
 */
export function loadCatalog(ref, extraEntries = []) {
  const work = mkdtempSync(join(tmpdir(), "gsm-catalog-"));
  let src = repoRoot;
  if (ref) {
    src = join(work, "src");
    mkdirSync(src, { recursive: true });
    execFileSync("bash", ["-c", `git archive ${ref} | tar -x -C '${src}'`], { cwd: repoRoot });
  }
  const out = join(work, "out");
  const cfg = join(work, "tsconfig.freeze.json");
  writeFileSync(
    cfg,
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "commonjs",
        moduleResolution: "node",
        esModuleInterop: true,
        skipLibCheck: true,
        noEmitOnError: false,
        noCheck: true,
        rootDir: src,
        outDir: out,
        baseUrl: src,
        paths: { "@/*": ["./*"] },
        types: [],
      },
      include: [join(src, "lib/football/squads.ts"), join(src, "lib/football/market.ts"), ...extraEntries.map((e) => join(src, e))],
    })
  );
  try {
    execFileSync(tsc, ["-p", cfg], { cwd: src, stdio: "pipe" });
  } catch (e) {
    if (!existsSync(join(out, "lib", "football", "squads.js"))) {
      throw new Error("tsc failed: " + String(e.stdout || "") + String(e.stderr || ""));
    }
  }
  mkdirSync(join(out, "node_modules"), { recursive: true });
  symlinkSync(out, join(out, "node_modules", "@"));
  const req = createRequire(join(out, "index.js"));
  const squads = req("./lib/football/squads.js").squads;
  const market = req("./lib/football/market.js").marketPlayers;
  return { squads, market, require: req, cleanup: () => rmSync(work, { recursive: true, force: true }) };
}

/** Every id the app can resolve, in a stable order, with the fields the freeze records. */
export function catalogRows({ squads, market }) {
  const rows = [];
  for (const clubId of Object.keys(squads).sort()) {
    squads[clubId].forEach((p, index) => {
      rows.push({
        id: p.id,
        index,
        name: p.name,
        club: clubId,
        position: p.position,
        nationality: p.nationality,
        age: p.age,
        rating: p.rating,
        origin: "",
      });
    });
  }
  market.forEach((p, index) => {
    rows.push({
      id: p.id,
      index,
      name: p.name,
      club: "market",
      position: p.position,
      nationality: p.nationality,
      age: p.age,
      rating: p.rating,
      origin: p.origin,
    });
  });
  return rows;
}
