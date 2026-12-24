#!/usr/bin/env node
/**
 * Cartoon head test harness for the manager avatar system.
 *
 * Runs on the server only: it reads the Cloudflare credentials from the
 * environment, calls Workers AI over the REST API, and writes the input and the
 * output side by side so the two can be compared. It is never imported by the
 * app, never runs in a browser, and it puts nothing in the bundle.
 *
 *   CLOUDFLARE_ACCOUNT_ID   the Cloudflare account id
 *   CLOUDFLARE_API_TOKEN    a token with the "Workers AI: Run" permission
 *   AVATAR_IMAGE_MODEL      optional, defaults to @cf/black-forest-labs/flux-2-klein-4b
 *   AVATAR_USAGE_FILE       optional, where the running count is kept
 *
 * Usage:
 *   node scripts/avatar/flux-test.mjs --dry-run  a.jpg b.jpg c.jpg
 *   node scripts/avatar/flux-test.mjs            a.jpg b.jpg c.jpg
 *
 * The model is FLUX.2 [klein] 4B on Workers AI. Its contract, from Cloudflare's
 * own changelog for the launch (2026-01-15):
 *   POST https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/ai/run/@cf/black-forest-labs/flux-2-klein-4b
 *   Authorization: Bearer {TOKEN}
 *   Content-Type: multipart/form-data
 *   required:  prompt
 *   optional:  input_image_0 .. input_image_3 (binary, up to 4, each smaller than 512x512)
 *              guidance (float), width (256-1920, default 1024), height (256-1920, default 768), seed
 *   steps is fixed at 4 and cannot be changed
 *   response:  JSON, result.image is the generated image as a base64 string
 *
 * Pricing, from Cloudflare's pricing page (workers-ai/platform/pricing):
 *   104.20 neurons per first output megapixel, 104.20 per further output megapixel
 *   21.48 neurons per input image megapixel
 *   output below 1 MP is billed at the 1 MP minimum
 *   free allocation: 10,000 neurons per day, reset at 00:00 UTC
 *
 * So one call at 1024x1024 with one 512x512 reference costs about 110 neurons and
 * the free plan allows about 91 of those a day. The caps below are set well under
 * that, and the count is written before the request goes out, so a loop or a crash
 * cannot overspend the day.
 *
 * Nothing here can turn on billing: the only request it makes is the model run,
 * and on the Workers Free plan requests past the daily allowance fail instead of
 * being charged.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");

const MODEL = process.env.AVATAR_IMAGE_MODEL || "@cf/black-forest-labs/flux-2-klein-4b";
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID || "";
const TOKEN = process.env.CLOUDFLARE_API_TOKEN || "";

/** Cloudflare's own limits for this model. */
const REFERENCE_MAX = 512; // every input image must be smaller than 512x512
const MAX_REFERENCES = 4;
const OUT_SIZE = 1024;

/** Neuron prices, straight off the pricing page. */
const NEURONS_PER_OUTPUT_MP = 104.2;
const NEURONS_PER_INPUT_MP = 21.48;
const MIN_BILLED_OUTPUT_MP = 1;

/** The free allowance and the caps this harness enforces on top of it. */
const FREE_NEURONS_PER_DAY = 10_000;
const DAILY_CALL_CAP = 40;
const DAILY_NEURON_CAP = 9_000;
const PER_RUN_CAP = 6;

const PROMPT = [
  "Turn this photograph of a person into a professional 2D cartoon portrait for a football management video game.",
  "Keep the face recognisable: same face shape, same eyes, nose, mouth, jaw, hairline and hair colour, same facial hair, same glasses if they wear any.",
  "Clean confident ink outlines, flat cel shading with a little soft gradient, detailed facial features, adult and serious, head and shoulders, looking at the camera, calm neutral expression.",
  "Plain flat mid-grey background, no text, no logos, no props.",
  "Not anime, not 3D, not a caricature, not childish.",
].join(" ");

const estNeurons = (outW, outH, refPixels) => {
  const outputMp = Math.max(MIN_BILLED_OUTPUT_MP, (outW * outH) / 1_048_576);
  const inputMp = refPixels / 1_048_576;
  return outputMp * NEURONS_PER_OUTPUT_MP + inputMp * NEURONS_PER_INPUT_MP;
};

const utcDay = () => new Date().toISOString().slice(0, 10);
const usageFile = () => process.env.AVATAR_USAGE_FILE || path.join(HERE, "usage.json");

async function loadUsage() {
  try {
    const raw = JSON.parse(await readFile(usageFile(), "utf8"));
    if (raw && raw.day === utcDay() && Number.isFinite(raw.calls)) return { day: raw.day, calls: raw.calls, neurons: Number(raw.neurons) || 0 };
  } catch {
    /* first run of the day, or no file yet */
  }
  return { day: utcDay(), calls: 0, neurons: 0 };
}

async function saveUsage(usage) {
  await mkdir(path.dirname(usageFile()), { recursive: true });
  await writeFile(usageFile(), `${JSON.stringify(usage, null, 2)}\n`, "utf8");
}

function parseArgs(argv) {
  const files = [];
  let dryRun = false;
  let outDir = path.join(HERE, "out");
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") dryRun = true;
    else if (arg === "--out") outDir = path.resolve(argv[++i]);
    else if (arg.startsWith("--")) throw new Error(`unknown option ${arg}`);
    else files.push(path.resolve(arg));
  }
  return { files, dryRun, outDir };
}

/** sharp is only imported when a real run needs it, so --dry-run works on a bare checkout. */
async function loadSharp() {
  try {
    return (await import("sharp")).default;
  } catch {
    throw new Error("sharp is not installed here. Run npm ci in the project first.");
  }
}

async function main() {
  const { files, dryRun, outDir } = parseArgs(process.argv.slice(2));
  if (!files.length) throw new Error("give at least one portrait: node scripts/avatar/flux-test.mjs a.jpg b.jpg c.jpg");

  if (!dryRun) {
    if (!ACCOUNT || !TOKEN) {
      throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are not set. This harness never falls back to anything else.");
    }
    if (!/^[a-f\d]{32}$/i.test(ACCOUNT)) throw new Error("CLOUDFLARE_ACCOUNT_ID does not look like an account id.");
  }

  const usage = await loadUsage();
  const budgetLeft = Math.min(DAILY_CALL_CAP - usage.calls, PER_RUN_CAP);
  if (budgetLeft <= 0) {
    throw new Error(
      `cap reached: ${usage.calls}/${DAILY_CALL_CAP} calls and ${Math.round(usage.neurons)}/${DAILY_NEURON_CAP} neurons used today (UTC ${usage.day}). Nothing was sent.`
    );
  }
  if (files.length > budgetLeft) {
    throw new Error(`this run asks for ${files.length} calls but only ${budgetLeft} are left under today's cap. Nothing was sent.`);
  }

  const sharp = dryRun ? null : await loadSharp();
  const estimateEach = estNeurons(OUT_SIZE, OUT_SIZE, REFERENCE_MAX * REFERENCE_MAX);
  if (usage.neurons + estimateEach * files.length > DAILY_NEURON_CAP) {
    throw new Error(
      `neuron cap would be crossed: ${Math.round(usage.neurons)} used, about ${Math.round(estimateEach * files.length)} more would pass ${DAILY_NEURON_CAP}. Nothing was sent.`
    );
  }

  const url = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/${MODEL}`;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const runDir = path.join(outDir, stamp);
  await mkdir(runDir, { recursive: true });

  console.log(`model      ${MODEL}`);
  console.log(`endpoint   ${url.replace(ACCOUNT || "{ACCOUNT}", ACCOUNT || "{ACCOUNT}")}`);
  console.log(`output     ${OUT_SIZE}x${OUT_SIZE}`);
  console.log(`references ${files.length}, each resized to fit inside ${REFERENCE_MAX}x${REFERENCE_MAX}`);
  console.log(`estimate   about ${Math.round(estimateEach)} neurons per call`);
  console.log(`today      ${usage.calls}/${DAILY_CALL_CAP} calls, ${Math.round(usage.neurons)}/${DAILY_NEURON_CAP} neurons before this run`);
  console.log(`run dir    ${runDir}`);
  if (dryRun) console.log("dry run: nothing is sent and no count is written.\n");
  else console.log("");

  const results = [];
  for (const [index, file] of files.entries()) {
    const name = path.basename(file, path.extname(file)).replace(/[^\w-]+/g, "-").slice(0, 40) || `photo-${index + 1}`;
    const folder = path.join(runDir, `${String(index + 1).padStart(2, "0")}-${name}`);
    await mkdir(folder, { recursive: true });

    const source = await readFile(file);
    if (!source.length) {
      // A zero-byte placeholder in the repo would otherwise cost a call that cannot work.
      console.log(`${index + 1}. ${name}: empty file, skipped, nothing counted`);
      results.push({ name, error: "empty file" });
      continue;
    }

    if (dryRun) {
      // Prepare exactly the file that a real run would send, so the resize step is
      // checked too, and count the neurons from its real size.
      const prep = await loadSharp().catch(() => null);
      let reference = source;
      let referenceMeta = {};
      if (prep) {
        reference = await prep(source)
          .rotate()
          .resize({ width: REFERENCE_MAX - 1, height: REFERENCE_MAX - 1, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 92 })
          .toBuffer();
        referenceMeta = await prep(reference).metadata();
      }
      const neurons = estNeurons(OUT_SIZE, OUT_SIZE, (referenceMeta.width || 0) * (referenceMeta.height || 0));
      await writeFile(path.join(folder, "01-input.jpg"), reference);
      await writeFile(path.join(folder, "prompt.txt"), `${PROMPT}\n`, "utf8");
      await writeFile(
        path.join(folder, "meta.json"),
        `${JSON.stringify(
          {
            dryRun: true,
            model: MODEL,
            input: { file, width: referenceMeta.width ?? null, height: referenceMeta.height ?? null, bytes: reference.length },
            output: { width: OUT_SIZE, height: OUT_SIZE },
            estimatedNeurons: Math.round(neurons * 100) / 100,
            request: {
              method: "POST",
              url,
              contentType: "multipart/form-data",
              fields: { prompt: PROMPT, width: String(OUT_SIZE), height: String(OUT_SIZE), input_image_0: `<${name} resized to ${referenceMeta.width}x${referenceMeta.height}, jpeg>` },
            },
          },
          null,
          2
        )}\n`,
        "utf8"
      );
      console.log(`${index + 1}. ${name}: dry run, ${referenceMeta.width}x${referenceMeta.height} reference, about ${Math.round(neurons)} neurons, prepared ${path.relative(process.cwd(), folder)}`);
      results.push({ name, dryRun: true, estimatedNeurons: Math.round(neurons * 100) / 100 });
      continue;
    }

    // The model only takes references smaller than 512x512, so the portrait is
    // shrunk first and the shrunk copy is what gets kept beside the output.
    const reference = await sharp(source)
      .rotate()
      .resize({ width: REFERENCE_MAX - 1, height: REFERENCE_MAX - 1, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 92 })
      .toBuffer();
    const referenceMeta = await sharp(reference).metadata();
    const referencePixels = (referenceMeta.width || 0) * (referenceMeta.height || 0);
    const neurons = estNeurons(OUT_SIZE, OUT_SIZE, referencePixels);
    await writeFile(path.join(folder, "01-input.jpg"), reference);
    await writeFile(path.join(folder, "prompt.txt"), `${PROMPT}\n`, "utf8");

    // The count is written before the request goes out: a crash, a retry or a
    // loop cannot get more calls out of the day than the cap allows.
    usage.calls += 1;
    usage.neurons += neurons;
    await saveUsage(usage);

    const form = new FormData();
    form.append("prompt", PROMPT);
    form.append("width", String(OUT_SIZE));
    form.append("height", String(OUT_SIZE));
    form.append("input_image_0", new Blob([reference], { type: "image/jpeg" }), `${name}.jpg`);

    const started = Date.now();
    let record = { model: MODEL, reference: { width: referenceMeta.width, height: referenceMeta.height }, estimatedNeurons: Math.round(neurons * 100) / 100 };
    try {
      const response = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}` }, body: form });
      const text = await response.text();
      const ms = Date.now() - started;
      record = { ...record, status: response.status, ms, cfRay: response.headers.get("cf-ray") || null };
      let body = null;
      try {
        body = JSON.parse(text);
      } catch {
        record.error = "the response was not JSON";
        record.body = text.slice(0, 2000);
      }
      if (body) {
        record.success = body.success === true;
        record.errors = body.errors ?? null;
        if (response.status === 401 || response.status === 403) {
          // A bad or missing permission never reaches the model, so it spends no
          // neurons: give the call back rather than losing it for the day.
          usage.calls = Math.max(0, usage.calls - 1);
          usage.neurons = Math.max(0, usage.neurons - neurons);
          await saveUsage(usage);
          record.error = "the token was refused: check the Workers AI permission on it";
        }
        const image = body?.result?.image;
        if (typeof image === "string" && image.length > 64) {
          const bytes = Buffer.from(image, "base64");
          // The model answers with an encoded image and does not promise the format,
          // so the file gets the extension its own bytes call for.
          const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
          const png = bytes[0] === 0x89 && bytes[1] === 0x50;
          const file = path.join(folder, jpeg ? "02-head.jpg" : png ? "02-head.png" : "02-head.webp");
          await writeFile(file, bytes);
          const outMeta = await sharp(bytes).metadata();
          record.output = { width: outMeta.width, height: outMeta.height, bytes: bytes.length, format: outMeta.format };
          console.log(`${index + 1}. ${name}: ${response.status} in ${ms} ms, ${outMeta.width}x${outMeta.height} ${outMeta.format}, ${(bytes.length / 1024).toFixed(0)} KB`);
        } else {
          record.error = record.error || "no image in the response";
          record.resultKeys = body?.result ? Object.keys(body.result) : null;
          console.log(`${index + 1}. ${name}: ${response.status} in ${ms} ms, no image: ${JSON.stringify(body.errors ?? body).slice(0, 300)}`);
        }
      } else {
        console.log(`${index + 1}. ${name}: ${response.status} in ${ms} ms, unreadable body`);
      }
    } catch (error) {
      record.error = String(error?.message || error);
      console.log(`${index + 1}. ${name}: request failed: ${record.error}`);
    }
    await writeFile(path.join(folder, "meta.json"), `${JSON.stringify(record, null, 2)}\n`, "utf8");
    results.push({ name, ...record });
  }

  await writeFile(path.join(runDir, "run.json"), `${JSON.stringify({ at: new Date().toISOString(), model: MODEL, dryRun, usage, results }, null, 2)}\n`, "utf8");
  console.log(`\nusage now ${usage.calls}/${DAILY_CALL_CAP} calls, ${Math.round(usage.neurons)}/${DAILY_NEURON_CAP} neurons of the ${FREE_NEURONS_PER_DAY} free per day (UTC ${usage.day}).`);
  console.log(`wrote ${path.relative(process.cwd(), runDir)}`);
}

main().catch((error) => {
  console.error(`flux-test: ${error.message}`);
  process.exit(1);
});
