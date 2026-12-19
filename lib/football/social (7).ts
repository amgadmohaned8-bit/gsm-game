/**
 * The social feed: press-conference posts from managers (you and your shared
 * league), generated quotes from rival coaches, and match results. Everything
 * generated is seeded, so the feed looks the same every time you open it.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { teamRating, squadOf } from "@/lib/football/squads";
import { myRoom } from "@/lib/football/rooms";
import { cupTitle } from "./competitionNames";
import type { Quote, Tone } from "@/lib/football/press";
import { clubNameAr } from "./egyptAr";
import { matchPrize } from "./finance";
import {
  BEAT_WORD, JOURNALISTS, JOURNALIST_LIST, captionFor, prizeWords, talkUnder,
  type JBeat, type JFacts, type JournalistId,
} from "./journalists";

export type Slide =
  | { kind: "quote"; q: string; a: string; tone: Tone }
  | { kind: "score"; home: string; away: string; hs: number; as: number; label: string }
  /** a real photograph: a journalist on air */
  | { kind: "still"; image: string; focus: string }
  /** a capture of a club's stand, taken inside the stadium after the round */
  | { kind: "tifo"; image: string; label: string; club?: { id: string; name: string; logo: string }; stand?: string; hasTifo?: boolean };

export type Comment = { who: string; text: string; me?: boolean };

export type Post = {
  id: string;
  /** account the post belongs to; stories filter by this */
  account: string;
  name: string;
  handle: string;
  logo: string;
  role: "you" | "manager" | "coach" | "club" | "journalist" | "ultras";
  tag?: string;
  /** the line under the name on a generated post: "صحفي · Matchday 3 · سموحة" */
  kicker?: string;
  /** a generated post carries no engagement numbers */
  hideLikes?: boolean;
  /** the English half of a bilingual caption */
  captionEn?: string;
  /** how the avatar image sits in its ring: a crest or a mark is contained, a face is covered */
  avatarFit?: "cover" | "contain";
  /** where the post sits among the others on the same matchday: journalists first, then the stands */
  order?: number;
  matchday: number;
  caption: string;
  slides: Slide[];
  likes: number;
  comments: Comment[];
};

export type Story = { account: string; name: string; logo: string; role: Post["role"]; fresh: boolean; label?: string; fit?: "cover" | "contain" };

export type Feed = { posts: Post[]; stories: Story[]; me: { name: string; club: string } };

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h ^ (h >>> 15)) >>> 0;
}
const pick = <T,>(list: T[], seed: string, n = 0) => list[hash(seed + n) % list.length];
const nameOf = (id: string) => clubs.find((c) => c.id === id)?.name ?? id;
const logoOf = (id: string) => clubs.find((c) => c.id === id)?.logo ?? "";
const rating = (id: string) => teamRating(squadOf(id));

/* ---------- rival coaches ---------- */

type CoachLine = { q: string; a: (c: { club: string; opp: string }) => string; tone: Tone };

const asked = ["الماتش الجاي قدام {opp}؟", "إيه رسالتك لجماهير {club}؟", "عن مواجهة {opp}.. رأيك؟", "جاهزين للماتش؟"];

const coachBank: Record<"strong" | "even" | "weak", ((c: { club: string; opp: string }) => string)[]> = {
  strong: [
    (c) => `${c.opp}؟ فريق محترم، بس إحنا بنلعب عشان نكسب مش عشان نشارك.`,
    (c) => `عندنا الأفضلية وهنثبتها في الماتش. ${c.club} جاهز.`,
    (c) => `لاعبيني في أحسن حال، ومش هنسيب لـ ${c.opp} أي فرصة.`,
    (c) => `الثلاث نقط مش للنقاش. هنهاجم من أول دقيقة.`,
  ],
  even: [
    (c) => `الماتش قدام ${c.opp} هيتحسم بالتفاصيل، ولازم نكون أذكى.`,
    (c) => `فريقين متقاربين.. اللي هيستغل فرصه هيكسب.`,
    (c) => `بنحترم ${c.opp} بس واثقين في اللي عندنا.`,
    (c) => `هنلعبها خطوة خطوة، ومفيش حاجة اسمها ماتش سهل.`,
  ],
  weak: [
    (c) => `${c.opp} فريق كبير والمهمة صعبة، بس هنقاتل لآخر ثانية.`,
    (c) => `مفيش ضغط علينا، الضغط كله على ${c.opp}.`,
    (c) => `هنقفل المساحات ونستنى فرصتنا.. الكورة مبتحسبش بالورق.`,
    (c) => `ممكن نعمل مفاجأة، وده بالظبط اللي بنحلم بيه.`,
  ],
};

const toneFor = (kind: "strong" | "even" | "weak", seed: string): Tone =>
  kind === "strong" ? pick<Tone>(["confident", "fiery"], seed) : kind === "weak" ? pick<Tone>(["humble", "calm"], seed) : pick<Tone>(["calm", "confident"], seed);

export function coachSlides(seed: string, club: string, opp: string): Slide[] {
  const diff = rating(club) - rating(opp);
  const kind = diff > 2 ? "strong" : diff < -2 ? "weak" : "even";
  const ctx = { club: nameOf(club), opp: nameOf(opp) };
  const bank = coachBank[kind];
  const a = hash(seed) % bank.length;
  const b = (a + 1 + (hash(seed + "b") % (bank.length - 1))) % bank.length;
  return [a, b].map((i, n) => ({
    kind: "quote" as const,
    q: asked[(hash(seed) + n * 2) % asked.length].replace("{opp}", ctx.opp).replace("{club}", ctx.club),
    a: bank[i](ctx),
    tone: toneFor(kind, seed + n),
  }));
}

/* ---------- fans ---------- */

const fans = ["omar_kora", "mido.10", "ahly_forever", "zizo_goal", "nour.fc", "kareem_9", "sara.matches", "hossam_tactics", "dodo_ultras", "yara.football"];

const fanLines: Record<Tone | "win" | "loss" | "draw", string[]> = {
  confident: ["كلام كبير يا كوتش 🔥", "ثقة الأبطال!", "إحنا وراك للآخر 💪", "ده المدرب اللي عايزينه"],
  humble: ["احترام للكل.. برافو يا كوتش", "كلام عاقل جداً 👏", "التواضع ده اللي بيكسّب", "ربنا يوفقك"],
  fiery: ["نار يا كوتش 🔥🔥", "هو ده الكلام!", "الصحافة اتصدمت 😂", "عايزين الحماس ده في الماتش"],
  calm: ["هادي وذكي.. ده الأسلوب", "كلام متزن 👌", "استنى النتيجة بس", "تحليل ممتاز"],
  silent: ["بدون تعليق؟ 😂", "الصمت أحياناً أبلغ", "غامض يا كوتش 👀", "استنينا أكتر من كده!"],
  win: ["مبروك الفوز! 🏆", "أداء جامد النهاردة 🔥", "كمّل كده يا كوتش", "ثلاث نقط تحفة"],
  loss: ["معلش، الجاية أحسن", "لازم نراجع الدفاع..", "خسارة موجعة 💔", "هنعوضها إن شاء الله"],
  draw: ["نقطة مش وحشة", "كنا نقدر ناخد أكتر", "تعادل بطعم الخسارة 😅", "عدّت على خير"],
};

function makeComments(seed: string, key: Tone | "win" | "loss" | "draw"): Comment[] {
  const n = 2 + (hash(seed) % 3);
  const out: Comment[] = [];
  for (let i = 0; i < n; i++) out.push({ who: pick(fans, seed, i), text: pick(fanLines[key], seed, i + 7) });
  return out;
}

const likesFor = (seed: string, club: string, base = 900) => base + Math.round(rating(club) * 24) + (hash(seed) % 4200);

/* ---------- the feed ---------- */

type MatchRow = { home_club: string; away_club: string; home_score: number | null; away_score: number | null; status: string; matchday: number };

const dominant = (quotes: Quote[]): Tone => {
  const count: Record<string, number> = {};
  quotes.forEach((q) => (count[q.tone] = (count[q.tone] ?? 0) + 1));
  return (Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "calm") as Tone;
};

export type FeedInput = {
  userId: string;
  /** the round's stand captures, one per club in the room, as the stadium serves them */
  roundTifos?: RoundTifos;
  club: string;
  league: string;
  season: string;
  name: string;
  matches: MatchRow[];
  members: { user_id: string; club_id: string; name: string | null }[];
  pressRows: {
    user_id: string; manager_name: string | null; club_id: string; opponent_id: string; kind: string; matchday: number; quotes: Quote[];
  }[];
};

/** One club's stand in the round: the picture taken inside the stadium, and whether the
    club actually had a tifo up. A club with no tifo still gets its terrace in the post. */
export type RoundTifos = {
  matchday: number;
  clubs: { id: string; name: string; logo: string; section: string; url: string; hasTifo: boolean }[];
};

export async function loadFeed(
  client: SupabaseClient,
  userId: string,
  opts: { club: string; league: string; season: string; name: string; roomId: string | null; roundTifos?: RoundTifos }
): Promise<Feed> {
  const { club, league, season, name, roomId, roundTifos } = opts;

  const { data: mrows } = await client
    .from("league_matches")
    .select("home_club, away_club, home_score, away_score, status, matchday")
    .eq("user_id", userId)
    .eq("league_id", league)
    .eq("season", season);
  const matches = (mrows ?? []) as MatchRow[];

  const room = await myRoom(client, roomId).catch(() => null);
  const members = (room?.members ?? []) as { user_id: string; club_id: string; name: string | null }[];

  const { data: prows } = await client.from("press_quotes").select("*").eq("season", season);
  const pressRows = (prows ?? []) as {
    user_id: string; manager_name: string | null; club_id: string; opponent_id: string; kind: string; matchday: number; quotes: Quote[];
  }[];

  return buildFeed({ userId, club, league, season, name, matches, members, pressRows, roundTifos });
}

/** Everything the feed says, from rows already read: no queries in here, so the same generator
    draws a real career and a fixture alike. */
export function buildFeed(input: FeedInput): Feed {
  const { userId, club, league, season, name, matches, members, pressRows, roundTifos } = input;
  const posts: Post[] = [];
  const stories: Story[] = [];
  const done = matches.filter((m) => m.status === "completed" && m.home_score != null);
  const mine = (m: MatchRow) => m.home_club === club || m.away_club === club;
  const myDone = done.filter(mine).sort((a, b) => b.matchday - a.matchday);
  const myNext = matches.filter((m) => !(m.status === "completed") && mine(m)).sort((a, b) => a.matchday - b.matchday)[0];

  /* managers' press conferences */
  pressRows.forEach((r) => {
    const isMe = r.user_id === userId;
    const who = isMe ? name : r.manager_name ?? members.find((m) => m.user_id === r.user_id)?.name ?? "Manager";
    const id = `p-${r.user_id}-${r.kind}-${r.matchday}`;
    const tone = dominant(r.quotes);
    posts.push({
      id,
      account: `m:${r.user_id}`,
      name: who,
      handle: who.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "") || "manager",
      logo: logoOf(r.club_id),
      role: isMe ? "you" : "manager",
      tag: r.kind === "cup" ? cupTitle(league) : undefined,
      matchday: r.matchday,
      caption: `المؤتمر الصحفي قبل مواجهة ${nameOf(r.opponent_id)} 🎙️`,
      slides: r.quotes.map((q) => ({ kind: "quote" as const, q: q.q, a: q.a, tone: q.tone })),
      likes: likesFor(id, r.club_id, 1200),
      comments: makeComments(id, tone),
    });
  });

  /* rival coaches: your next opponent and the last three you faced */
  const faced = [...(myNext ? [myNext] : []), ...myDone.slice(0, 3)];
  faced.forEach((m, i) => {
    const opp = m.home_club === club ? m.away_club : m.home_club;
    const id = `c-${opp}-${m.matchday}`;
    const slides = coachSlides(`${season}|${opp}|${club}|${m.matchday}`, opp, club);
    posts.push({
      id,
      account: `c:${opp}`,
      name: `مدرب ${nameOf(opp)}`,
      handle: `${opp.replace(/-/g, "_")}_coach`,
      logo: logoOf(opp),
      role: "coach",
      tag: i === 0 && myNext ? "Next opponent" : undefined,
      matchday: m.matchday,
      caption: `قبل مواجهة ${nameOf(club)} 🎙️`,
      slides,
      likes: likesFor(id, opp),
      comments: makeComments(id, slides[0].kind === "quote" ? slides[0].tone : "calm"),
    });
  });

  /* results */
  const resultOf = (m: MatchRow): "win" | "loss" | "draw" => {
    const mineHome = m.home_club === club;
    const f = mineHome ? m.home_score! : m.away_score!;
    const a = mineHome ? m.away_score! : m.home_score!;
    return f > a ? "win" : f < a ? "loss" : "draw";
  };
  myDone.slice(0, 4).forEach((m) => {
    const id = `r-${m.matchday}`;
    posts.push({
      id,
      account: `k:${club}`,
      name: nameOf(club),
      handle: club.replace(/-/g, "_") + "_fc",
      logo: logoOf(club),
      role: "club",
      tag: "Full time",
      matchday: m.matchday,
      caption: `${nameOf(m.home_club)} ${m.home_score} - ${m.away_score} ${nameOf(m.away_club)} ⚽`,
      slides: [{ kind: "score", home: m.home_club, away: m.away_club, hs: m.home_score!, as: m.away_score!, label: `Matchday ${m.matchday}` }],
      likes: likesFor(id, club, 2000),
      comments: makeComments(id, resultOf(m)),
    });
  });
  const latest = done.reduce((n, m) => Math.max(n, m.matchday), 0);
  const big = done
    .filter((m) => m.matchday === latest && !mine(m))
    .sort((a, b) => Math.abs(b.home_score! - b.away_score!) - Math.abs(a.home_score! - a.away_score!))[0];
  if (big) {
    const id = `r-${big.home_club}-${big.matchday}`;
    const winner = big.home_score! >= big.away_score! ? big.home_club : big.away_club;
    posts.push({
      id,
      account: `k:${winner}`,
      name: nameOf(winner),
      handle: winner.replace(/-/g, "_") + "_fc",
      logo: logoOf(winner),
      role: "club",
      tag: "Full time",
      matchday: big.matchday,
      caption: `${nameOf(big.home_club)} ${big.home_score} - ${big.away_score} ${nameOf(big.away_club)}`,
      slides: [{ kind: "score", home: big.home_club, away: big.away_club, hs: big.home_score!, as: big.away_score!, label: `Matchday ${big.matchday}` }],
      likes: likesFor(id, winner, 1500),
      comments: makeComments(id, "win"),
    });
  }

  /* ---------- the journalists, on the matchday just played ----------
     One post per journalist at most. The result of your own match always has a
     voice; the round's heaviest defeat and its biggest win only become a story
     when somebody lost or won by three goals or more, and the prize money only
     when the club actually banked a win's prize. A quiet round simply has fewer
     posts: nothing is invented to fill the feed. */
  const latestMine = myDone[0];
  if (latestMine) {
    const md = latestMine.matchday;
    const round = done.filter((m) => m.matchday === md);
    const ar = (id: string) => clubNameAr(id, nameOf(id));

    type StoryWant = { beat: JBeat; clubId: string; oppId: string; gf: number; ga: number; prize?: number };
    const wanted: StoryWant[] = [];

    const atHome = latestMine.home_club === club;
    const myGf = atHome ? latestMine.home_score! : latestMine.away_score!;
    const myGa = atHome ? latestMine.away_score! : latestMine.home_score!;
    const myBeat: JBeat = myGf > myGa ? "win" : myGf < myGa ? "loss" : "draw";
    const myOpp = atHome ? latestMine.away_club : latestMine.home_club;
    wanted.push({ beat: myBeat, clubId: club, oppId: myOpp, gf: myGf, ga: myGa });

    const elsewhere = round
      .filter((m) => !mine(m))
      .map((m) => {
        const homeWon = m.home_score! > m.away_score!;
        return {
          margin: Math.abs(m.home_score! - m.away_score!),
          winner: homeWon ? m.home_club : m.away_club,
          loser: homeWon ? m.away_club : m.home_club,
          wg: homeWon ? m.home_score! : m.away_score!,
          lg: homeWon ? m.away_score! : m.home_score!,
        };
      });
    const heavy = elsewhere.filter((o) => o.margin >= 3).sort((a, b) => b.margin - a.margin)[0];
    if (heavy) wanted.push({ beat: "loss", clubId: heavy.loser, oppId: heavy.winner, gf: heavy.lg, ga: heavy.wg });
    const thrashing = elsewhere
      .filter((o) => o.margin >= 3 && (!heavy || o.loser !== heavy.loser))
      .sort((a, b) => b.margin - a.margin)[0];
    if (thrashing) wanted.push({ beat: "win", clubId: thrashing.winner, oppId: thrashing.loser, gf: thrashing.wg, ga: thrashing.lg });

    const prize = matchPrize(myBeat, myGf, myGa);
    if (prize >= 3_000_000) wanted.push({ beat: "gain", clubId: club, oppId: myOpp, gf: myGf, ga: myGa, prize });

    /* who says what is drawn, not fixed: a seeded shuffle of the four, so a journalist is
       not permanently the one who only talks about defeats. Same matchday, same names. */
    const used = new Set<JournalistId>();
    wanted.forEach((w) => {
      const free = JOURNALIST_LIST.map((j) => j.id).filter((id) => !used.has(id));
      if (!free.length) return;
      const owner = free[hash(`${season}|${md}|${w.beat}|${w.clubId}|who`) % free.length];
      used.add(owner);
      const j = JOURNALISTS[owner];
      const facts: JFacts = {
        club: ar(w.clubId),
        opp: ar(w.oppId),
        score: `${w.gf}-${w.ga}`,
        matchday: md,
        prize: w.prize ? prizeWords(w.prize) : undefined,
      };
      const seed = `${season}|${md}|${owner}|${w.clubId}`;
      posts.push({
        id: `j-${owner}-${md}`,
        account: `j:${owner}`,
        name: j.name,
        handle: j.handle,
        logo: j.face,
        role: "journalist",
        tag: BEAT_WORD[w.beat],
        kicker: `صحفي · Matchday ${md} · ${w.beat === "gain" ? "جوائز الجولة" : facts.opp}`,
        hideLikes: true,
        matchday: md,
        caption: captionFor(owner, w.beat, facts, seed),
        slides: [{ kind: "still", image: j.photo, focus: j.focus }],
        likes: 0,
        comments: talkUnder(owner, w.beat, seed),
        order: 0,
      });
    });

    /* ---------- OraUltras: the round, one stand at a time ---------- */
    /* Every club in the room gets its own stand in the post, from the picture taken inside
       the stadium after the round - not the uploaded artwork pasted into a card, and not a
       stock photo. A club with no tifo still appears: its terrace is a real capture too.
       The round only becomes a round once every match of it has been played, so the post
       never shows a partial set. If no club in the room put a tifo up, there is no post. */
    const roundAll = matches.filter((m) => m.matchday === md);
    const roundComplete =
      roundAll.length > 0 && roundAll.every((m) => m.status === "completed" && m.home_score != null);
    const captured = (roundTifos && roundTifos.matchday === md ? roundTifos.clubs : []).filter((c) => c.url);
    const withTifo = captured.filter((c) => c.hasTifo);

    if (roundComplete && withTifo.length) {
      const count = withTifo.length;
      const stands = captured.length;
      const tifoWord = count === 1 ? "تيفو واحد" : count === 2 ? "تيفوهين" : count <= 10 ? `${count} تيفوهات` : `${count} تيفو`;
      const standWord = stands === 1 ? "مدرج واحد" : stands === 2 ? "مدرجين" : stands <= 10 ? `${stands} مدرجات` : `${stands} مدرج`;
      posts.push({
        id: `u-${md}`,
        account: "u:oraultras",
        name: "OraUltras",
        handle: "oraultras",
        logo: "/ultras/ora.webp",
        avatarFit: "contain",
        role: "ultras",
        tag: `${count} TIFOS`,
        kicker: `الجولة ${md} · ${members.length ? "تيفوهات الروم" : "تيفو النادي"}`,
        hideLikes: true,
        matchday: md,
        caption: `الجولة ${md} خلصت: ${tifoWord} على ${standWord}. مدرج ورا مدرج، والكاميرا جوّه الملعب.`,
        slides: captured.map((c) => ({
          kind: "tifo" as const,
          image: c.url,
          label: c.name,
          club: { id: c.id, name: c.name, logo: c.logo },
          stand: c.section,
          hasTifo: c.hasTifo,
        })),
        likes: 0,
        comments: [
          { who: `${club.replace(/-/g, "_")}_fc`, text: "المدرج النهاردة كان حاجة تانية" },
          { who: "ibrahim.fayek", text: "الصورة دي من المدرج نفسه، مش تصميم" },
        ],
        order: 1,
      });
    }
  }

  posts.sort((a, b) => b.matchday - a.matchday || (a.order ?? 5) - (b.order ?? 5) || hash(a.id) - hash(b.id));

  /* stories */
  const has = (acc: string) => posts.some((p) => p.account === acc);
  stories.push({ account: `m:${userId}`, name: "Your story", logo: logoOf(club), role: "you", fresh: has(`m:${userId}`) });
  /* the terraces and the four journalists sit in the rail on every screen */
  stories.push({ account: "u:oraultras", name: "OraUltras", logo: "/ultras/ora.webp", role: "ultras", fresh: true, fit: "contain" });
  JOURNALIST_LIST.forEach((j) => {
    stories.push({ account: `j:${j.id}`, name: j.name, logo: j.face, role: "journalist", fresh: posts.some((p) => p.account === `j:${j.id}`) });
  });
  if (myNext) {
    const opp = myNext.home_club === club ? myNext.away_club : myNext.home_club;
    stories.push({ account: `c:${opp}`, name: nameOf(opp), logo: logoOf(opp), role: "coach", fresh: true, label: "Next" });
  }
  members
    .filter((m) => m.user_id !== userId)
    .forEach((m) => stories.push({ account: `m:${m.user_id}`, name: m.name ?? "Manager", logo: logoOf(m.club_id), role: "manager", fresh: has(`m:${m.user_id}`) }));
  const seen = new Set(stories.map((s) => s.account));
  faced.slice(1).forEach((m) => {
    const opp = m.home_club === club ? m.away_club : m.home_club;
    if (!seen.has(`c:${opp}`)) { seen.add(`c:${opp}`); stories.push({ account: `c:${opp}`, name: nameOf(opp), logo: logoOf(opp), role: "coach", fresh: false }); }
  });
  if (has(`k:${club}`)) stories.push({ account: `k:${club}`, name: nameOf(club), logo: logoOf(club), role: "club", fresh: false });

  return { posts, stories, me: { name, club } };
}
