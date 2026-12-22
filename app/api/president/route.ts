/**
 * The president's free-form voice, when the project has a model key.
 *
 * This route is the only place a model key is ever read: it lives in the
 * server environment, never in the bundle, and the browser only ever sees the
 * answer. With no key the route says so at once ("local") and the panel keeps
 * answering from presidentLines.ts, so the chat works the same on a project
 * that has never had a key.
 *
 * Which key it uses is decided by which variable is set:
 *   GEMINI_API_KEY / GOOGLE_API_KEY   (Google Gemini)
 *   OPENAI_API_KEY                    (OpenAI)
 *   ANTHROPIC_API_KEY                 (Anthropic)
 * A model can be pinned with GEMINI_MODEL, OPENAI_MODEL or ANTHROPIC_MODEL.
 */

import { createClient } from "@supabase/supabase-js";

type Turn = { from: "pres" | "me"; text: string };

type Body = {
  message?: unknown;
  facts?: unknown;
  history?: unknown;
};

type Provider = { name: "gemini" | "openai" | "anthropic"; key: string; model: string };

const DEFAULT_MODEL = {
  // Flash-Lite answers in about a second; the bigger Flash models spend tens of seconds thinking
  gemini: "gemini-3.5-flash-lite",
  openai: "gpt-6.1-terra",
  anthropic: "claude-haiku-4-5",
};

/** The biggest body this route will read: a message, some facts and ten turns of history. */
const MAX_BODY_BYTES = 64_000;

/**
 * Who is asking. The route spends a model key, so it answers a signed-in manager only: the
 * bearer token is checked against Supabase here, the same way the stadium routes do it.
 */
async function caller(request: Request): Promise<string | null> {
  const token = /^Bearer ([\w.\-]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)?.trim();
  if (!url || !key) return null;
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const auth = await db.auth.getUser(token);
  if (auth.error) return null;
  return auth.data.user?.id ?? null;
}

/**
 * A burst guard per manager, in this process. A serverless instance does not see the whole
 * fleet, so this is a speed bump rather than a quota - it stops one client spending the key
 * in a loop, which is what an unauthenticated route allowed.
 */
const WINDOW_MS = 10 * 60 * 1000;
const PER_WINDOW = 30;
const hits = new Map<string, number[]>();
function tooMany(user: string): boolean {
  const now = Date.now();
  const recent = (hits.get(user) ?? []).filter((at) => now - at < WINDOW_MS);
  recent.push(now);
  hits.set(user, recent);
  if (hits.size > 2000) {
    for (const [id, list] of hits) if (!list.some((at) => now - at < WINDOW_MS)) hits.delete(id);
  }
  return recent.length > PER_WINDOW;
}

function provider(): Provider | null {
  const gemini = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (gemini) return { name: "gemini", key: gemini, model: process.env.GEMINI_MODEL || DEFAULT_MODEL.gemini };
  const openai = process.env.OPENAI_API_KEY;
  if (openai) return { name: "openai", key: openai, model: process.env.OPENAI_MODEL || DEFAULT_MODEL.openai };
  const anthropic = process.env.ANTHROPIC_API_KEY;
  if (anthropic) return { name: "anthropic", key: anthropic, model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL.anthropic };
  return null;
}

const SYSTEM = [
  "أنت رئيس نادي كرة قدم مصري في لعبة إدارة أندية. بتكلم مدربك اللي انت جبته.",
  "اتكلم بالمصري العامي، مباشر وشوية متطلب، حنين لما النتايج حلوة وقاسي بصراحة لما مش حلوة.",
  "كل رقم تقوله لازم يكون من بيانات اللعبة المرفقة (الترتيب، النقط، آخر نتيجة، الماتش الجاي وموعده، قوة الفريق، الرصيد، الأجور، مطالب المجلس). متخترعش أرقام ولا نتايج ولا مواعيد.",
  "لو البيانات ناقصة، قول إنك مش عارف بدل ما تخترع.",
  "ردك من جملتين لتلاتة، كل جملة قصيرة، من غير إيموجي ومن غير عناوين.",
  "لو المدرب سأل عن لاعب، استخدم أسماء وأرقام من القائمة. لو سأل عن فلوس، استخدم الرصيد والأجور.",
  "ممنوع تكتب أي حاجة عن إنك نموذج أو ذكاء اصطناعي؛ أنت رئيس النادي بس.",
  'ردّك لازم يكون JSON بالشكل ده بالظبط: {"lines": ["جملة", "جملة"], "mood": "warm|calm|serious|angry"}',
].join("\n");

function clampText(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

/** the state of his save, flattened to the numbers he can talk about */
function factsBlock(facts: unknown): string {
  try {
    const f = facts as Record<string, unknown> | null;
    if (!f || typeof f !== "object") return "{}";
    const squad = f.squad as { size?: number; rating?: number; best?: unknown[] } | undefined;
    const slim = {
      ...f,
      squad: squad ? { size: squad.size, rating: squad.rating, best: Array.isArray(squad.best) ? squad.best.slice(0, 12) : [] } : squad,
    };
    return JSON.stringify(slim).slice(0, 6000);
  } catch {
    return "{}";
  }
}

function historyBlock(history: unknown): string {
  if (!Array.isArray(history)) return "";
  const rows = history
    .filter((m): m is Turn => !!m && typeof m === "object" && typeof (m as Turn).text === "string")
    .slice(-10)
    .map((m) => `${m.from === "me" ? "المدرب" : "الرئيس"}: ${m.text.slice(0, 300)}`);
  return rows.join("\n");
}

function userPrompt(message: string, facts: unknown, history: unknown): string {
  const said = historyBlock(history);
  return [
    said ? `آخر الكلام في المحادثة:\n${said}\n` : "",
    `بيانات اللعبة:\n${factsBlock(facts)}\n`,
    `رسالة المدرب دلوقتي: ${message}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** the model is asked for JSON; a stray fence or a sentence around it must not break the reply */
function readLines(raw: string): { lines: string[]; mood?: string } | null {
  const text = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const data = JSON.parse(text.slice(start, end + 1)) as { lines?: unknown; mood?: unknown };
    const lines = Array.isArray(data.lines)
      ? data.lines.filter((l): l is string => typeof l === "string" && l.trim().length > 0).slice(0, 3)
      : [];
    if (!lines.length) return null;
    const mood = typeof data.mood === "string" && ["warm", "calm", "serious", "angry"].includes(data.mood) ? data.mood : undefined;
    return { lines, mood };
  } catch {
    return null;
  }
}

async function askGemini(p: Provider, prompt: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:generateContent`,
    {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", "x-goog-api-key": p.key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        // Gemini 3.x spends part of the output budget on thinking tokens: a small budget
        // truncates the answer mid-sentence and the reply comes back unreadable
        generationConfig: { temperature: 0.85, maxOutputTokens: 2048, responseMimeType: "application/json" },
      }),
    }
  );
  if (!res.ok) throw new Error(`gemini ${res.status}`);
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  return (data.candidates?.[0]?.content?.parts ?? []).map((x) => x.text ?? "").join("");
}

async function askOpenai(p: Provider, prompt: string, signal: AbortSignal): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    signal,
    headers: { "content-type": "application/json", authorization: `Bearer ${p.key}` },
    body: JSON.stringify({
      model: p.model,
      temperature: 0.85,
      max_tokens: 400,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!res.ok) throw new Error(`openai ${res.status}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return data.choices?.[0]?.message?.content ?? "";
}

async function askAnthropic(p: Provider, prompt: string, signal: AbortSignal): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal,
    headers: {
      "content-type": "application/json",
      "x-api-key": p.key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: p.model,
      max_tokens: 400,
      temperature: 0.85,
      system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`anthropic ${res.status}`);
  const data = (await res.json()) as { content?: { type?: string; text?: string }[] };
  return (data.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
}

export async function POST(req: Request) {
  const user = await caller(req);
  // the panel answers from the save without a word from the model when it is not signed in
  if (!user) return Response.json({ source: "local", reason: "not-signed-in" }, { status: 401 });
  if (tooMany(user)) return Response.json({ source: "local", reason: "too-many" }, { status: 429 });

  const p = provider();
  // no key in this project: the panel answers from the save, exactly as it did before
  if (!p) return Response.json({ source: "local", reason: "no-key" });

  if (Number(req.headers.get("content-length")) > MAX_BODY_BYTES) {
    return Response.json({ source: "local", reason: "too-large" }, { status: 413 });
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return Response.json({ source: "local", reason: "bad-body" });
  }

  const message = clampText(body.message, 600).trim();
  if (!message) return Response.json({ source: "local", reason: "empty" });

  const prompt = userPrompt(message, body.facts, body.history);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);

  try {
    const raw =
      p.name === "gemini"
        ? await askGemini(p, prompt, controller.signal)
        : p.name === "openai"
          ? await askOpenai(p, prompt, controller.signal)
          : await askAnthropic(p, prompt, controller.signal);
    const parsed = readLines(raw);
    if (!parsed) return Response.json({ source: "local", reason: "unreadable" });
    return Response.json({ source: "model", provider: p.name, lines: parsed.lines, mood: parsed.mood });
  } catch (error) {
    // a dead key, a quota, a network blip: the chat keeps working from the save
    console.error("president route:", error instanceof Error ? error.message : "failed");
    return Response.json({ source: "local", reason: "model-failed" });
  } finally {
    clearTimeout(timer);
  }
}
