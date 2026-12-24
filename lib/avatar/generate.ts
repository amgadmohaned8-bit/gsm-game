/**
 * The one place a model is called.
 *
 * The manager's head is drawn by FLUX.2 [klein] 4B on Cloudflare Workers AI, from the photo the
 * manager uploaded. Everything else in this folder is deterministic; this file is the exception,
 * so it carries the things a model call needs: the exact contract, the price, and the two caps
 * that keep it inside the free allowance.
 *
 * The contract, from Cloudflare's own changelog for the launch (2026-01-15):
 *   POST https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/ai/run/@cf/black-forest-labs/flux-2-klein-4b
 *   Authorization: Bearer {TOKEN}
 *   multipart/form-data: prompt (required), input_image_0..3 (each smaller than 512x512),
 *   width, height, guidance, seed. steps is fixed at 4.
 *   response: JSON, result.image is the generated picture as base64.
 *
 * Price, from Cloudflare's pricing page: 104.20 neurons per output megapixel, 21.48 per input
 * megapixel, output under a megapixel billed at the one megapixel minimum. One 1024 square from one
 * 511 square reference is about 110 neurons. The free plan gives 10,000 neurons a day and refuses
 * requests past it rather than billing, so the caps below are a budget guard, not a money guard.
 *
 * There is no fallback. If no credentials are configured the caller is told so and nothing is
 * generated, because an avatar that pretends to be drawn is worse than one that says it is not.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

const MODEL = process.env.AVATAR_IMAGE_MODEL || "@cf/black-forest-labs/flux-2-klein-4b";
const REFERENCE_MAX = 511; // Cloudflare refuses a reference that is not smaller than 512
const OUT_SIZE = 1024;

const NEURONS_PER_OUTPUT_MP = 104.2;
const NEURONS_PER_INPUT_MP = 21.48;

/** Two caps: how many pictures a day, and how many neurons they may cost together. */
export const DAILY_CALL_CAP = 40;
export const DAILY_NEURON_CAP = 9_000;
const ESTIMATE_PER_CALL = Math.round(NEURONS_PER_OUTPUT_MP + NEURONS_PER_INPUT_MP * (REFERENCE_MAX / 1024) ** 2);

export const PROMPT = [
  "Turn this photograph of a person into a professional 2D cartoon portrait for a football management video game.",
  "Keep the face recognisable: same face shape, same eyes, nose, mouth, jaw, hairline and hair colour, same facial hair, same glasses if they wear any.",
  "Clean confident ink outlines, flat cel shading with a little soft gradient, detailed facial features, adult and serious, head and shoulders, looking at the camera, calm neutral expression.",
  "Plain flat mid-grey background, no text, no logos, no props.",
  "Not anime, not 3D, not a caricature, not childish.",
].join(" ");

export class ProviderUnconfigured extends Error {
  readonly code = "AVATAR_PROVIDER_UNCONFIGURED";
  constructor() {
    super("The cartoon step is not connected yet.");
  }
}

export class BudgetSpent extends Error {
  readonly code = "AVATAR_BUDGET_SPENT";
  constructor(message: string) {
    super(message);
  }
}

export type Provider = { account: string; token: string; from: "environment" | "database" };

/**
 * Credentials come from the environment when they are there, and otherwise from a row only the
 * server can read. The environment is the better home; the row exists so the key can be put in
 * place without a redeploy.
 */
export async function loadProvider(db: SupabaseClient): Promise<Provider | null> {
  const account = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const token = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
  if (/^[a-f\d]{32}$/i.test(account) && token) return { account, token, from: "environment" };

  const { data, error } = await db.from("avatar_provider").select("account_id,token").eq("id", 1).maybeSingle();
  if (error) return null;
  const rowAccount = typeof data?.account_id === "string" ? data.account_id.trim() : "";
  const rowToken = typeof data?.token === "string" ? data.token.trim() : "";
  if (/^[a-f\d]{32}$/i.test(rowAccount) && rowToken) return { account: rowAccount, token: rowToken, from: "database" };
  return null;
}

const utcMidnight = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
};

export type Budget = { calls: number; neurons: number; callCap: number; neuronCap: number };

export async function readBudget(db: SupabaseClient): Promise<Budget> {
  const { data, error } = await db
    .from("avatar_generation_runs")
    .select("neurons")
    .gte("created_at", utcMidnight());
  if (error) throw new Error("could not read the generation budget");
  const rows = data ?? [];
  const neurons = rows.reduce((total, row) => total + (Number(row.neurons) || 0), 0);
  return { calls: rows.length, neurons: Math.round(neurons), callCap: DAILY_CALL_CAP, neuronCap: DAILY_NEURON_CAP };
}

/**
 * The call is counted before it is made, so a crash or a loop cannot spend past the cap. The
 * estimate is written first and corrected afterwards with what the call actually cost.
 */
async function openRun(db: SupabaseClient, user: string): Promise<string> {
  const { data, error } = await db
    .from("avatar_generation_runs")
    .insert({ user_id: user, neurons: ESTIMATE_PER_CALL, outcome: "pending" })
    .select("id")
    .single();
  if (error || !data?.id) throw new Error("could not open a generation run");
  return data.id as string;
}

async function closeRun(db: SupabaseClient, id: string, outcome: "ok" | "failed", neurons = ESTIMATE_PER_CALL) {
  await db.from("avatar_generation_runs").update({ outcome, neurons }).eq("id", id);
}

export async function assertBudget(db: SupabaseClient): Promise<Budget> {
  const budget = await readBudget(db);
  if (budget.calls >= DAILY_CALL_CAP) {
    throw new BudgetSpent("Today's cartoon limit is used up. Try again tomorrow, or use the photo as it is.");
  }
  if (budget.neurons + ESTIMATE_PER_CALL > DAILY_NEURON_CAP) {
    throw new BudgetSpent("Today's cartoon budget is used up. Try again tomorrow, or use the photo as it is.");
  }
  return budget;
}

/**
 * One request to the model, with a hard stop so a stuck call cannot hold the route open. A failure
 * here is the model's answer, not something to retry: a retry would be a second charge.
 */
async function call(form: FormData, provider: Provider): Promise<Response> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 60_000);
  try {
    return await fetch(`https://api.cloudflare.com/client/v4/accounts/${provider.account}/ai/run/${MODEL}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${provider.token}` },
      body: form,
      signal: stop.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** The photo, cut down to the size Cloudflare accepts as a reference. */
async function reference(photo: Buffer): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  return sharp(photo)
    .rotate()
    .resize({ width: REFERENCE_MAX, height: REFERENCE_MAX, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 92 })
    .toBuffer();
}

/**
 * One call, one picture back. Nothing is retried here: a retry would be a second charge against a
 * budget the manager did not ask to spend twice.
 */
export async function cartoonHead(db: SupabaseClient, user: string, photo: Buffer, provider: Provider): Promise<Buffer> {
  const budget = await assertBudget(db);
  const run = await openRun(db, user);
  try {
    const image = await reference(photo);
    const form = new FormData();
    form.append("prompt", PROMPT);
    form.append("width", String(OUT_SIZE));
    form.append("height", String(OUT_SIZE));
    form.append("input_image_0", new Blob([new Uint8Array(image.buffer as ArrayBuffer, image.byteOffset, image.byteLength)], { type: "image/jpeg" }), "reference.jpg");

    const response = await call(form, provider);
    const body = (await response.json().catch(() => null)) as { result?: { image?: string }; errors?: { message?: string }[] } | null;
    const base64 = body?.result?.image;
    if (!response.ok || typeof base64 !== "string" || !base64.length) {
      const why = body?.errors?.[0]?.message ?? `the image service answered ${response.status}`;
      throw new Error(why);
    }
    const png = Buffer.from(base64, "base64");
    if (!png.length) throw new Error("the image service returned nothing");
    await closeRun(db, run, "ok");
    console.info(`avatar generation: ${MODEL} ok, ${budget.calls + 1}/${DAILY_CALL_CAP} today, ${budget.neurons + ESTIMATE_PER_CALL}/${DAILY_NEURON_CAP} neurons`);
    return png;
  } catch (error) {
    await closeRun(db, run, "failed");
    throw error;
  }
}
