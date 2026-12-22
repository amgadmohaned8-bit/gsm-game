/**
 * The conversation with the club president on the hub.
 *
 * He answers from the save he can see: the table, the last result, the next
 * kick-off, the squad, the balance and the wage bill, and the board's file on
 * the manager. What the manager types is read into a topic (or into the player
 * or club he named), and the answer is written in presidentLines.ts.
 *
 * There is no language model behind this: the game has no key or endpoint for
 * one, so every answer is built from the state. Nothing here changes money,
 * players or the board's confidence.
 */

import { allClubs } from "@/lib/football/leagueClubs";
import { supabase } from "@/lib/supabase";
import { evaluateBoard } from "@/lib/football/board";
import { presidentName } from "@/lib/football/president";
import { getTier, tierProfiles } from "@/lib/football/finance";
import { teamRating, type Player } from "@/lib/football/squads";
import { pushPref } from "@/lib/prefsSync";
import { answer, greeting, chipsFor, moodOf, whenWords, type Form, type PresFacts, type PresReply } from "@/lib/football/presidentLines";

export type PresMsg = { id: number; from: "pres" | "me"; text: string; at: number };

export type PresMatch = {
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  status: string;
  matchday: number;
  kickoff_at?: string | null;
};

export type PresNextInput = {
  opponent: string;
  home: boolean;
  kickoff: string | null;
  cup?: { round: number };
  matchday: number;
};

const clubName = (id: string) => allClubs.find((c) => c.id === id)?.name ?? id;

/* ---------- the state he is looking at ---------- */

export function presidentFacts(input: {
  clubId: string;
  clubName: string;
  league: string;
  season: string;
  manager: string;
  position: number | null;
  teams: number;
  matches: PresMatch[];
  squad: Player[];
  balance: number | null;
  next: PresNextInput | null;
}): PresFacts {
  const { clubId } = input;
  const mine = input.matches
    .filter(
      (m) =>
        m.status === "completed" &&
        m.home_score !== null &&
        m.away_score !== null &&
        (m.home_club === clubId || m.away_club === clubId)
    )
    .sort((a, b) => a.matchday - b.matchday);

  let wins = 0, draws = 0, losses = 0, gf = 0, ga = 0;
  const form: Form[] = [];
  for (const m of mine) {
    const home = m.home_club === clubId;
    const f = (home ? m.home_score : m.away_score) as number;
    const a = (home ? m.away_score : m.home_score) as number;
    gf += f;
    ga += a;
    if (f > a) { wins++; form.push("W"); }
    else if (f < a) { losses++; form.push("L"); }
    else { draws++; form.push("D"); }
  }

  const lastMatch = mine.length ? mine[mine.length - 1] : null;
  const last = lastMatch
    ? {
        opponent: clubName(lastMatch.home_club === clubId ? lastMatch.away_club : lastMatch.home_club),
        my: (lastMatch.home_club === clubId ? lastMatch.home_score : lastMatch.away_score) as number,
        opp: (lastMatch.home_club === clubId ? lastMatch.away_score : lastMatch.home_score) as number,
        result: (lastMatch.home_club === clubId
          ? (lastMatch.home_score as number) > (lastMatch.away_score as number)
          : (lastMatch.away_score as number) > (lastMatch.home_score as number)
        )
          ? ("W" as const)
          : (lastMatch.home_club === clubId ? lastMatch.home_score : lastMatch.away_score) ===
              (lastMatch.home_club === clubId ? lastMatch.away_score : lastMatch.home_score)
            ? ("D" as const)
            : ("L" as const),
        home: lastMatch.home_club === clubId,
        matchday: lastMatch.matchday,
      }
    : null;

  const report = evaluateBoard(input.matches as never[], clubId);

  const players = [...input.squad].sort((a, b) => b.rating - a.rating);
  const age = players.length ? Math.round(players.reduce((s, p) => s + p.age, 0) / players.length) : 0;

  return {
    president: presidentName(clubId),
    club: input.clubName,
    manager: input.manager,
    league: input.league,
    season: input.season,
    position: input.position,
    teams: input.teams || 0,
    played: mine.length,
    points: wins * 3 + draws,
    wins,
    draws,
    losses,
    gf,
    ga,
    form: form.slice().reverse(),
    last,
    next: input.next
      ? {
          opponent: clubName(input.next.opponent),
          home: input.next.home,
          kickoff: input.next.kickoff,
          cup: Boolean(input.next.cup),
          round: input.next.cup?.round ?? 0,
          matchday: input.next.matchday,
        }
      : null,
    squad: {
      size: players.length,
      rating: players.length ? teamRating(players) : 0,
      age,
      // strongest first: the whole squad, so any name he types can be found
      best: players.map((p) => ({ name: p.name, rating: p.rating, position: p.position, age: p.age })),
    },
    money: {
      balance: input.balance,
      wage: tierProfiles[getTier(clubId)].wages,
      tier: tierProfiles[getTier(clubId)].label,
      transferNet: 0,
    },
    board: {
      confidence: report.confidence,
      mood: report.mood,
      warning: report.warning,
      objectives: report.objectives.map((o) => ({ kind: o.kind, target: o.target, floor: o.floor, status: o.status })),
      runIn: report.runIn,
    },
  };
}

/* ---------- reading what the manager wrote ---------- */

/** Arabic and Latin flattened to one shape, so "إزيك" and "ازيك" are the same word */
export function flatten(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[ىئ]/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Rule = { id: string; keys: string[]; weight: number };

/** most specific first: on a tie the earlier rule wins */
const RULES: Rule[] = [
  { id: "rude", weight: 6, keys: ["اسكت", "مش شغلك", "كلام فاضي", "انت غبي", "انت مش فاهم", "بلا", "هبله", "متكلمنيش"] },
  { id: "complaint", weight: 5, keys: ["مش عاجبني", "زعلان", "مش راضي", "فاشل", "زفت", "سيء", "وحش", "مش كفايه", "غاضب", "مش تمام", "مش مبسوط", "تعبان", "مضايق", "خايب", "مش حلو", "مش عاجب"] },
  { id: "praise", weight: 5, keys: ["عظيم", "برافو", "احسنت", "ممتاز", "حلو", "جامد", "مبسوط", "شكرا", "تسلم", "الله ينور"] },
  { id: "job", weight: 5, keys: ["هتشيلني", "تشيلني", "استقيل", "استقاله", "وظيفتي", "هتقيلني", "اقيل", "فصلني", "الكرسي", "مستقبلي", "خطر"] },
  { id: "wages", weight: 5, keys: ["رواتب", "اجور", "مرتب", "مرتبات", "راتب", "wage"] },
  { id: "money", weight: 4, keys: ["فلوس", "ميزانيه", "رصيد", "كاش", "مليون", "الف جنيه", "budget", "money", "صرف", "خزنه", "تمويل", "قروض"] },
  { id: "transfers", weight: 4, keys: ["صفقه", "صفقات", "انتقالات", "اشتري", "اشتريلي", "بيع", "ابيع", "سوق", "تعاقد", "انتقال", "transfer", "لاعب جديد", "ضم"] },
  { id: "table", weight: 4, keys: ["ترتيب", "الجدول", "جدول", "مركز", "المركز", "صداره", "نقط", "نقاط", "الدوري", "table", "position"] },
  { id: "last", weight: 4, keys: ["اخر ماتش", "اخر مباراه", "امبارح", "خسرنا", "كسبنا", "هزيمه", "نتيجه", "النتايج", "تعادلنا", "اخر لقاء"] },
  { id: "next", weight: 4, keys: ["الماتش الجاي", "الجاي", "امتي", "امتى", "ميعاد", "الخصم", "القادم", "next", "الماتش اللي جاي", "بكره", "بكرة", "الاسبوع الجاي"] },
  { id: "squad", weight: 3, keys: ["تشكيله", "الفريق", "لاعبين", "قوه", "مستوي الفريق", "squad", "التشكيله", "اللاعبين", "هداف", "هدافين"] },
  { id: "board", weight: 4, keys: ["المطلوب", "مطلوب مني", "توقعات", "هدف", "اهداف", "المجلس", "board", "تقييم", "الاداره"] },
  { id: "cup", weight: 4, keys: ["كاس", "الكاس", "بطوله", "كاب", "cup"] },
  { id: "fans", weight: 3, keys: ["جمهور", "الجماهير", "مدرجات", "fans"] },
  { id: "support", weight: 3, keys: ["دعم", "ساعدني", "محتاجك", "مساعده", "ادعمني", "help", "support"] },
  { id: "tactics", weight: 3, keys: ["خطه", "تكتيك", "الخطه", "formation", "طريقه اللعب", "اساسيين"] },
  { id: "training", weight: 3, keys: ["تمرين", "تدريب", "لياقه", "اصابه", "اصابات", "مصاب", "مصابين", "injur", "علاج", "بدني"] },
  { id: "ambition", weight: 3, keys: ["افريقيا", "ابطال", "اوروبا", "طموح", "طموحك", "حلم", "كونتيننتال"] },
  { id: "promise", weight: 4, keys: ["اوعدك", "هوعدك", "هتتحسن", "هكسب", "وعد", "هجيب"] },
  { id: "sorry", weight: 4, keys: ["اسف", "اعذرني", "معلش", "sorry", "غلطت"] },
  { id: "thanks", weight: 4, keys: ["شكرا", "thanks", "thank", "تسلم"] },
  { id: "bye", weight: 4, keys: ["مع السلامه", "باي", "هروح", "ماشي انا", "bye", "هستاذن", "سلام"] },
  { id: "ok", weight: 2, keys: ["حاضر", "اوك", "ok", "تمام", "ماشي", "يعني ايه", "طيب"] },
  { id: "greet", weight: 3, keys: ["ازيك", "ازاي حالك", "عامل ايه", "اخبارك", "صباح", "مساء", "السلام عليكم", "اهلا", "hello", "hi", "هاي", "ازيك يا ريس"] },
  { id: "player", weight: 3, keys: ["كلمني عن", "رأيك في", "راي في", "لاعب"] },
  { id: "smalltalk", weight: 2, keys: ["الجو", "البرد", "الحر", "الاكل", "المزاج", "صحته", "عيلتك", "الدنيا", "السياسه", "الفيلم"] },
];

const QUESTION_WORDS = ["ايه", "إيه", "ازاي", "ليه", "امتى", "امتي", "مين", "كام", "هل", "؟", "?"];

/** the last real word of "كلمني عن فلان", so a name nobody in the squad carries is not mistaken for a topic */
const STOP_WORDS = new Set([
  "فريق", "الفريق", "اللاعبين", "لاعبين", "لاعب", "اللاعب", "التشكيله", "تشكيله", "الماتش", "ماتش",
  "رايك", "راي", "كلمني", "عن", "في", "ايه", "الفلوس", "فلوس", "الخطه", "خطه", "المستوي", "مستوي",
  "النتايج", "نتايج", "الاداء", "اداء", "الينا", "علي", "بكره", "بكرة", "النهارده", "حاجه",
]);

function lastMeaningfulWord(text: string): string {
  const words = flatten(text).split(" ").filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return words.length ? words[words.length - 1] : "";
}

export type Reading = { intent: string; named: string };

/** what he is talking about: the topic, and the player or club he named */
export function readMessage(text: string, f: PresFacts): Reading {
  const t = ` ${flatten(text)} `;

  // a player by name beats a general topic
  for (const p of f.squad.best) {
    const full = flatten(p.name);
    const family = full.split(" ").slice(-1)[0] ?? "";
    if (full && t.includes(` ${full} `)) return { intent: "player", named: p.name };
    if (family.length >= 4 && t.includes(` ${family} `)) return { intent: "player", named: p.name };
  }

  let best = { id: "", score: 0 };
  for (const rule of RULES) {
    let score = 0;
    for (const k of rule.keys) if (t.includes(` ${flatten(k)} `) || t.includes(flatten(k))) score += rule.weight;
    if (score > best.score) best = { id: rule.id, score };
  }

  if (best.score > 0) {
    // "كلمني عن فلان": a name that is not in the squad is a market question, not a squad one
    if (best.id === "player") {
      return lastMeaningfulWord(text) ? { intent: "playerUnknown", named: "" } : { intent: "squad", named: "" };
    }
    return { intent: best.id, named: "" };
  }

  // no topic, but he named a club we played or will play
  const namedNext = f.next ? flatten(f.next.opponent) : "";
  const namedLast = f.last ? flatten(f.last.opponent) : "";
  if (namedNext && t.includes(namedNext)) return { intent: "next", named: "" };
  if (namedLast && t.includes(namedLast)) return { intent: "last", named: "" };

  // a question that matched nothing: answer it with the numbers he can see
  if (QUESTION_WORDS.some((w) => t.includes(flatten(w)))) return { intent: "question", named: "" };

  return { intent: "unknown", named: "" };
}

/** one turn of the conversation: what he says back to this message */
export function presidentReply(text: string, f: PresFacts, turn: number): PresReply {
  const reading = readMessage(text, f);
  return answer(reading.intent, f, { text: reading.named, turn });
}

/**
 * One turn, with the model when the project has a key and from the save when it does not.
 * The route answers "local" the moment there is no key, so this costs one quick round trip.
 */
export async function presidentReplyAsync(
  text: string,
  f: PresFacts,
  turn: number,
  history: PresMsg[]
): Promise<PresReply> {
  const local = presidentReply(text, f, turn);
  const controller = new AbortController();
  // the route gives up at 25s; the panel waits a little longer so a slow model still lands
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    // the route answers only a signed-in manager: the model key is not a public endpoint
    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token;
    const res = await fetch("/api/president", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      signal: controller.signal,
      body: JSON.stringify({
        message: text,
        facts: {
          ...f,
          // the kick-off goes over as words the model can say, not as a raw ISO stamp
          next: f.next ? { ...f.next, when: whenWords(f.next.kickoff) } : null,
          squad: { ...f.squad, best: f.squad.best.slice(0, 12) },
        },
        history: history.slice(-10).map((m) => ({ from: m.from, text: m.text })),
      }),
    });
    if (!res.ok) return local;
    const data = (await res.json()) as { source?: string; lines?: unknown; mood?: unknown };
    if (data?.source === "model" && Array.isArray(data.lines)) {
      const lines = data.lines.filter((l): l is string => typeof l === "string" && l.trim().length > 0).slice(0, 3);
      if (lines.length) {
        const moods: PresReply["mood"][] = ["warm", "calm", "serious", "angry"];
        const mood = moods.includes(data.mood as PresReply["mood"]) ? (data.mood as PresReply["mood"]) : local.mood;
        return { lines, mood, intent: local.intent };
      }
    }
  } catch {
    /* no route, no network, or too slow: he answers from the save */
  } finally {
    clearTimeout(timer);
  }
  return local;
}

export function openingLines(f: PresFacts, returning: boolean): string[] {
  return greeting(f, returning);
}

export function presidentChips(f: PresFacts, intent: string): string[] {
  return chipsFor(f, intent);
}

export function presidentMood(f: PresFacts) {
  return moodOf(f);
}

/* ---------- keeping the conversation with the save ---------- */

const VERSION = 1;

export function chatKey(userId: string, clubId: string) {
  return `gsm-president-chat:${userId}:${clubId}`;
}

type Stored = { v: number; msgs: PresMsg[] };

function parse(raw: string | null): PresMsg[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as Stored | PresMsg[];
    const msgs = Array.isArray(data) ? data : data?.msgs;
    if (!Array.isArray(msgs)) return [];
    return msgs
      .filter((m) => m && (m.from === "pres" || m.from === "me") && typeof m.text === "string")
      .slice(-60)
      .map((m, i) => ({ id: typeof m.id === "number" ? m.id : i + 1, from: m.from, text: m.text, at: m.at ?? 0 }));
  } catch {
    return [];
  }
}

export function loadChat(key: string): PresMsg[] {
  try {
    return parse(localStorage.getItem(key));
  } catch {
    return [];
  }
}

/** writes it on this device, and copies it up so the same save shows it on another phone */
export function saveChat(key: string, msgs: PresMsg[]) {
  try {
    localStorage.setItem(key, JSON.stringify({ v: VERSION, msgs: msgs.slice(-60) } satisfies Stored));
  } catch {
    return;
  }
  try {
    pushPref(key);
  } catch {
    /* the game still remembers it on this device */
  }
}

/** the copy the database holds, for a phone that has never opened this conversation */
export async function loadChatRemote(key: string): Promise<PresMsg[] | null> {
  try {
    const { supabase } = await import("@/lib/supabase");
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;
    const { data, error } = await supabase
      .from("manager_prefs")
      .select("v")
      .eq("user_id", auth.user.id)
      .eq("k", key)
      .maybeSingle();
    if (error || !data) return null;
    const msgs = parse((data as { v?: string }).v ?? null);
    return msgs.length ? msgs : null;
  } catch {
    return null;
  }
}
