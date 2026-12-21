// Deploys one Edge Function through the Supabase Management API, the way docs/edge-deploy.md describes.
//   SUPABASE_ACCESS_TOKEN=sbp_xxx node scripts/deploy-edge.mjs play-matchday
// Run `node scripts/build-edge.mjs` first: this uploads supabase/functions/_shared as it stands.
//
// The API unpacks the parts into a folder and looks for index.ts at its root, so the function's own
// files go in at the root and its "../_shared/..." imports are rewritten to "./_shared/...".
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const ref = process.env.SUPABASE_PROJECT_REF ?? "sjalvvowzcokiyozcwrc";
const token = process.env.SUPABASE_ACCESS_TOKEN;
const slugs = process.argv.slice(2);
if (!token) throw new Error("SUPABASE_ACCESS_TOKEN is not set");
if (!slugs.length) throw new Error("usage: node scripts/deploy-edge.mjs <slug> [slug...]");

const root = process.cwd();
const api = `https://api.supabase.com/v1/projects/${ref}`;

async function call(url, init = {}) {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${url} -> ${res.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
}

function walk(dir, base = dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, base, out);
    else out.push(path.relative(base, full).replace(/\\/g, "/"));
  }
  return out;
}

for (const slug of slugs) {
  const src = path.join(root, "supabase/functions", slug);
  const shared = path.join(root, "supabase/functions/_shared");
  if (!fs.existsSync(path.join(src, "index.ts"))) throw new Error(`${slug}: no index.ts`);
  if (!fs.existsSync(shared)) throw new Error("supabase/functions/_shared is missing: run node scripts/build-edge.mjs");

  const work = fs.mkdtempSync(path.join(os.tmpdir(), `edge-${slug}-`));
  for (const rel of walk(src)) {
    const to = path.join(work, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    // the real file keeps "../_shared": the upload gets "./_shared" so the entrypoint is at the root
    const text = fs.readFileSync(path.join(src, rel), "utf8").replaceAll('"../_shared/', '"./_shared/');
    fs.writeFileSync(to, text);
  }
  fs.cpSync(shared, path.join(work, "_shared"), { recursive: true });

  // a function that does not exist yet has no current version: the deploy below creates it
  const current = await call(`${api}/functions/${slug}`).catch(() => ({ verify_jwt: true }));
  const form = new FormData();
  form.append(
    "metadata",
    new Blob([JSON.stringify({ entrypoint_path: "index.ts", name: slug, verify_jwt: current.verify_jwt !== false })], {
      type: "application/json",
    }),
  );
  for (const rel of walk(work)) {
    form.append("file", new Blob([fs.readFileSync(path.join(work, rel))]), rel);
  }

  const res = await fetch(`${api}/functions/deploy?slug=${slug}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`${slug}: deploy failed ${res.status}: ${body.slice(0, 400)}`);
  const now = await call(`${api}/functions/${slug}`);
  console.log(`${slug}: version ${now.version} ${now.status}`);
  fs.rmSync(work, { recursive: true, force: true });
}
