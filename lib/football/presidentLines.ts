/**
 * What the president says back.
 *
 * Every line here is built from the real state of the save: the table, the last
 * result, the next kick-off, the squad, the balance and the wage bill, and what
 * the board is asking for. Nothing is invented and nothing is random beyond
 * choosing between ways of saying the same true thing.
 *
 * This file holds the words; presidentTalk.ts holds the reading of the message
 * and the memory of the conversation.
 */

export type PresMood = "warm" | "calm" | "serious" | "angry";
export type Form = "W" | "D" | "L";

export type PresLast = {
  opponent: string;
  my: number;
  opp: number;
  result: Form;
  home: boolean;
  matchday: number;
};

export type PresNext = {
  opponent: string;
  home: boolean;
  kickoff: string | null;
  cup: boolean;
  round: number;
  matchday: number;
};

export type PresObjective = { kind: "position" | "streak"; target: number; floor?: number; status: string };

export type PresFacts = {
  president: string;
  club: string;
  manager: string;
  league: string;
  season: string;
  position: number | null;
  teams: number;
  played: number;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  gf: number;
  ga: number;
  /** newest first */
  form: Form[];
  last: PresLast | null;
  next: PresNext | null;
  squad: {
    size: number;
    rating: number;
    age: number;
    best: { name: string; rating: number; position: string; age: number }[];
  };
  money: { balance: number | null; wage: number | null; tier: string; transferNet: number };
  board: { confidence: number; mood: string; warning: string; objectives: PresObjective[]; runIn?: boolean };
};

export type PresReply = { lines: string[]; mood: PresMood; intent: string };

/* ---------- numbers and dates in his mouth ---------- */

/** "12.4 مليون" — millions with one decimal, the way the club talks money */
export function money(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "مش معروف";
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}${m >= 10 ? Math.round(m) : m.toFixed(1).replace(/\.0$/, "")} مليون`;
  }
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)} ألف`;
  return `${sign}${Math.round(abs)}`;
}

/** how a number is said with a noun: "4 لاعبين", "18 ماتش", "3 نقط" */
function count(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

export const playersWord = (n: number) => count(n, "لاعب واحد", "لاعبين", "لاعبين", "لاعب");
export const matchesWord = (n: number) => count(n, "ماتش واحد", "ماتشين", "ماتشات", "ماتش");
export const pointsWord = (n: number) => count(n, "نقطة واحدة", "نقطتين", "نقط", "نقطة");

const CAIRO = "Africa/Cairo";

function cairo(iso: string, opts: Intl.DateTimeFormatOptions): string | null {
  try {
    return new Intl.DateTimeFormat("ar-EG-u-nu-latn", { ...opts, timeZone: CAIRO }).format(new Date(iso));
  } catch {
    return null;
  }
}

/** "السبت 12 ديسمبر الساعة 8:00 مساءً" */
export function whenWords(iso: string | null): string {
  if (!iso) return "الميعاد لسه متحددش";
  const day = cairo(iso, { weekday: "long", day: "numeric", month: "long" });
  const clock = cairo(iso, { hour: "2-digit", minute: "2-digit", hour12: true });
  if (!day || !clock) return "الميعاد لسه متحددش";
  return `${day} الساعة ${clock}`;
}

/** how long is left, "بعد يومين" / "بعد 3 ساعات" */
export function leftWords(iso: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso) - Date.now();
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "الماتش دخل في وقته";
  const h = Math.round(ms / 3_600_000);
  if (h < 1) return "بعد أقل من ساعة";
  if (h < 24) return `بعد ${h} ساعة`;
  const d = Math.round(h / 24);
  if (d === 1) return "بكرة";
  if (d === 2) return "بعد يومين";
  if (d <= 10) return `بعد ${d} أيام`;
  return `بعد ${d} يوم`;
}

/* ---------- reading the state ---------- */

export function tierOf(f: PresFacts): "top" | "upper" | "lower" | "bottom" | "none" {
  if (!f.position || !f.played) return "none";
  const t = f.teams || 18;
  if (f.position <= Math.max(1, Math.round(t * 0.17))) return "top";
  if (f.position <= Math.round(t * 0.5)) return "upper";
  if (f.position <= Math.round(t * 0.8)) return "lower";
  return "bottom";
}

export function runOf(f: PresFacts): "great" | "good" | "mixed" | "bad" | "awful" | "none" {
  const last5 = f.form.slice(0, 5);
  if (!last5.length) return "none";
  const w = last5.filter((x) => x === "W").length;
  const l = last5.filter((x) => x === "L").length;
  if (w >= 4) return "great";
  if (l >= 4) return "awful";
  if (l >= 3) return "bad";
  if (w >= 3) return "good";
  return "mixed";
}

/** his face right now: the board's confidence first, the last result second */
export function moodOf(f: PresFacts): PresMood {
  const c = f.board.confidence;
  const won = f.last?.result === "W";
  const lost = f.last?.result === "L";
  if (c >= 70 && !lost) return "warm";
  if (c >= 45) return won ? "warm" : lost ? "serious" : "calm";
  if (c >= 25) return "serious";
  return "angry";
}

export const MOOD_AR: Record<PresMood, string> = {
  warm: "مبسوط",
  calm: "هادي",
  serious: "جدّي",
  angry: "متنرفز",
};

/** "خسرنا 1-2 من الزمالك" */
export function lastWords(f: PresFacts): string {
  const l = f.last;
  if (!l) return "لسه ملعبناش ولا ماتش";
  const verb = l.result === "W" ? "كسبنا" : l.result === "L" ? "خسرنا" : "تعادلنا";
  return `${verb} ${l.my}-${l.opp} ${l.result === "W" ? "على" : l.result === "L" ? "من" : "مع"} ${l.opponent}`;
}

/** the table in one breath */
export function tableWords(f: PresFacts): string {
  if (!f.position || !f.played) return "الجدول لسه بيتشكّل";
  return `إحنا في المركز ${f.position} من ${f.teams}، و${pointsWord(f.points)} من ${matchesWord(f.played)}`;
}

/** "الجاي الزمالك يوم السبت 12 ديسمبر الساعة 8:00 مساءً على أرضنا" */
export function nextWords(f: PresFacts): string {
  const n = f.next;
  if (!n) return "مفيش ماتش جاي على الجدول";
  const where = n.home ? "على أرضنا" : "برّه";
  const what = n.cup ? `في الكأس (دور ${n.round})` : `في الجولة ${n.matchday}`;
  return `الجاي ${n.opponent} ${whenWords(n.kickoff)} ${where} ${what}`;
}

export function squadWords(f: PresFacts): string {
  const s = f.squad;
  if (!s.size) return "الموسم لسه بيبدأ، والتشكيلة مش واضحة";
  const names = s.best.slice(0, 2).map((p) => `${p.name} (${p.rating})`).join(" و");
  return `عندك ${playersWord(s.size)}، قوة التشكيلة ${s.rating}، وأقوى اللي عندك ${names}`;
}

export function moneyWords(f: PresFacts): string {
  const m = f.money;
  const bal = `الرصيد ${money(m.balance)}`;
  const wage = m.wage ? `، والأجور لوحدها ${money(m.wage)} كل جولة` : "";
  return bal + wage;
}

/** what the board is asking for, in his words */
export function boardWords(f: PresFacts): string {
  const o = f.board.objectives;
  if (!o.length) return "مفيش أهداف محددة على الورق";
  const band = o.find((x) => x.kind === "position");
  const parts: string[] = [];
  if (band) {
    parts.push(band.target === 1 ? "اللقب" : `المركز ${band.target} أو أحسن`);
    if (band.floor) parts.push(`متقلش عن المركز ${band.floor}`);
  }
  const streak = o.find((x) => x.kind === "streak");
  if (streak) parts.push(`متخسرش ${matchesWord(streak.target)} ورا بعض`);
  const runIn = f.board.runIn && band ? ` والدور الأخير بدأ، فالنطاق ضاق: ${band.floor ? `متقلش عن المركز ${band.floor}` : `المركز ${band.target} أو أحسن`}.` : "";
  return `المطلوب منك: ${parts.join("، ")}.${runIn}`;
}

/** the single thing that is wrong, or the single thing that is right */
export function soreSpot(f: PresFacts): string {
  const t = tierOf(f);
  if (f.board.warning) return f.board.warning === "Final warning: one more defeat and you are sacked." ? "الإنذار الأخير اتقال، خسارة كمان وأنا مش هقدر أحميك" : "المجلس ابتدى يفقد صبره عليك";
  if (f.board.confidence < 40) return "ثقة المجلس فيك نازلة، وأنا اللي جايبك";
  if (f.last?.result === "L") return `${lastWords(f)}، وده مش اللي اتفقنا عليه`;
  if (t === "bottom") return `المركز ${f.position} مش مقام ${f.club}`;
  if (t === "lower") return `المركز ${f.position} أقل من طموح النادي`;
  if (f.last?.result === "W") return `${lastWords(f)}، وأنا مبسوط بجد`;
  return `${tableWords(f)}، وده وضع مقبول بس مش نهائي`;
}

export function brightSpot(f: PresFacts): string {
  const t = tierOf(f);
  if (t === "top") return `وإحنا في المركز ${f.position}، فخليك فاكر إن الناس بتحاسبنا على مكان زي ده`;
  if (f.last?.result === "W") return lastWords(f);
  if (runOf(f) === "good" || runOf(f) === "great") return "النتايج الأخيرة ماشية في السكة الصح";
  return tableWords(f);
}

/* ---------- the things he opens with ---------- */

export function greeting(f: PresFacts, returning: boolean): string[] {
  const name = f.manager || "يا كابتن";
  const first = returning
    ? `رجعت تاني يا ${name}؟ أنا لسه قاعد في نفس المكتب.`
    : `أهلاً يا ${name}. أنا ${f.president}، رئيس ${f.club}. اقعد، عندنا كلام.`;
  const second = !f.played
    ? `الموسم لسه ما بدأش، وأنا مش بحب أتكلم قبل ما أشوف فريقك بيلعب. ${nextWords(f)}.`
    : moodOf(f) === "angry"
      ? `${soreSpot(f)}. أنا مش عايز أعذار، عايز أشوف فريق على الملعب.`
      : moodOf(f) === "warm"
        ? `${brightSpot(f)}. كمّل كده وأنا مش هقصر معاك.`
        : `${tableWords(f)}. ${boardWords(f)}.`;
  return [first, second];
}

/* ---------- the answers ---------- */

type Ctx = { text: string; turn: number };

/** small variety without randomness: the same question on the same turn reads the same */
function pick<T>(list: T[], turn: number): T {
  return list[Math.abs(turn) % list.length];
}

function playerLine(f: PresFacts, p: { name: string; rating: number; position: string; age: number }): string {
  const best = f.squad.best[0]?.name;
  if (p.rating >= 82) return `${p.name} ده لاعب كبير، ${p.rating} وسنه ${p.age}. لاعب زي ده لازم يبقى في التشكيلة الأساسية كل ماتش.`;
  if (p.rating >= 74) return `${p.name} عنده ${p.rating}، ولاعب محترم في ${f.league}. بس محتاج يثبت في الماتشات الكبيرة.`;
  if (p.rating >= 66) return `${p.name} ${p.rating}، يعني لاعب شغّال بس مش نجم. لو عايز مكان أساسي، لازم يتعب أكتر.`;
  return `${p.name} ${p.rating} بس. بصراحة لو الفريق كله بمستواه، مش هنطلع حاجة. ${best ? `${best} هو اللي شايل الفريق.` : ""}`.trim();
}

export function answer(intent: string, f: PresFacts, ctx: Ctx): PresReply {
  const name = f.manager || "يا كابتن";
  const t = tierOf(f);
  const run = runOf(f);
  const mood = moodOf(f);
  const mk = (m: PresMood, lines: string[]): PresReply => ({ lines: lines.filter(Boolean), mood: m, intent });
  const turn = ctx.turn;

  switch (intent) {
    case "greet":
      return mk(mood, [
        pick([`أهلاً يا ${name}.`, `نعم يا ${name}، قول.`, `اتفضل يا ${name}، أنا سامعك.`], turn),
        f.played ? `${soreSpot(f)}.` : `لسه ملعبناش. ${nextWords(f)}.`,
      ]);

    case "table":
      if (!f.position || !f.played) return mk("calm", ["الجدول لسه بيتشكّل. بعد كام جولة أقدر أقولك إحنا فين بالظبط.", nextWords(f)]);
      return mk(
        t === "top" ? "warm" : t === "upper" ? "calm" : t === "lower" ? "serious" : "angry",
        [
          `${tableWords(f)}.`,
          t === "top"
            ? "المركز ده مش بيجي لوحده، وأنا عايزه يفضل كده لآخر جولة."
            : t === "upper"
              ? "وضع كويس، بس النادي ده مش بيتبسط بالنص. عايز أشوفنا نقرب من القمة."
              : t === "lower"
                ? `المركز ${f.position} ده مش مقام ${f.club}. محتاجين نكسب ورا بعض.`
                : `المركز ${f.position} ده خطر على النادي وعلى شغلك. لازم نصلّحه بسرعة.`,
        ]
      );

    case "last":
      if (!f.last) return mk("calm", ["لسه ملعبناش ولا ماتش. أول ماتش هو اللي هيقولنا إحنا مين.", nextWords(f)]);
      return mk(
        f.last.result === "W" ? "warm" : f.last.result === "L" ? "angry" : "serious",
        [
          `${lastWords(f)} في الجولة ${f.last.matchday}.`,
          f.last.result === "W"
            ? f.last.my - f.last.opp >= 3
              ? "نتيجة كبيرة، والجمهور عجبه اللي شافه. بس أنا عايز نفس الروح في كل ماتش."
              : "التلات نقط هي المهمة، بس الأداء كان ممكن يبقى أحسن."
            : f.last.result === "L"
              ? f.losses >= 3
                ? `وده مش أول خسارة، عندك ${f.losses} خسارة. أنا مش هستنى كتير.`
                : "الخسارة بتحصل، بس مش بالطريقة دي. عايز أشوف رد فعل في الماتش الجاي."
              : "نقطة واحدة مش كفاية لنادي زي ده. الفرق اللي بتنافس مش بتضيّع نقط كده.",
        ]
      );

    case "next":
      if (!f.next) return mk("calm", ["مفيش ماتش جاي على الجدول دلوقتي. لو الموسم خلص، يبقى نتقابل على تقرير الموسم."]);
      return mk(mood === "angry" ? "serious" : mood, [
        `${nextWords(f)}، ${leftWords(f.next.kickoff)}.`,
        f.next.cup
          ? "الكأس ماتش واحد، مفيش فرصة تانية. أنا مش هقبل الخروج منه."
          : f.next.home
            ? "وعلى أرضنا، يعنى الجمهور هيبقى موجود. مش عايز أعذار."
            : "وبرّه، وده اختبار حقيقي للفريق.",
      ]);

    case "money":
      return mk("serious", [
        `${moneyWords(f)}.`,
        f.money.balance !== null && f.money.balance < 0
          ? "وإحنا في الأحمر. قبل ما تطلب أي حاجة، لازم تبيع."
          : t === "top" || t === "upper"
            ? "لو فيه لاعب بيفرق فعلاً، تعالى كلمني بأرقام. أنا بسمع، بس مش بفتح الخزنة على الكلام."
            : "مش هوافق على صرف عشوائي. كل جنيه لازم يبان في الملعب.",
        "الصفقات من صفحة الانتقالات، وأنا بتابع اللي بتعمله.",
      ]);

    case "wages":
      return mk("serious", [
        `الأجور لوحدها ${money(f.money.wage)} كل جولة، والرصيد ${money(f.money.balance)}.`,
        "لو الأجور بتاكل كل الدخل، يبقى عندك لاعبين زيادة عن حاجتك. ده شغلك.",
      ]);

    case "transfers":
      return mk("serious", [
        f.money.balance !== null && f.money.balance < 0
          ? "إحنا في الأحمر، فأي كلام عن شراء دلوقتي مش وقته. بيع الأول."
          : `الرصيد ${money(f.money.balance)}، وده اللي في إيدك. مش أكتر.`,
        `عايز صفقة؟ عايز أشوف ${t === "bottom" || t === "lower" ? "دفاع يقفل المرمى" : "لاعب يفرق في النتيجة"}، مش اسم كبير على الورق.`,
        "وافتكر: أنا اللي بوافق على الفلوس، مش السوق.",
      ]);

    case "player": {
      const who = ctx.text;
      const p = f.squad.best.find((x) => x.name === who);
      if (p) return mk(p.rating >= 78 ? "warm" : "calm", [playerLine(f, p), "ولو عندك رأي تاني، قولّي وأنا أسمع."]);
      return mk("calm", [squadWords(f), "قولّي اسم اللاعب بالظبط وأنا أقولك رأيي فيه."]);
    }

    case "playerUnknown":
      return mk("calm", [
        "مفيش لاعب بالاسم ده في قايمتك.",
        "لو هو لاعب برّه، فده شغل سوق الانتقالات. أنا اللي بوافق على الفلوس، وأنت اللي بتختار.",
        f.money.balance !== null ? `والرصيد ${money(f.money.balance)}، فاختار صح.` : "",
      ]);

    case "smalltalk":
      return mk(mood === "angry" ? "serious" : "calm", [
        pick(["أنا مش فاضي للكلام ده دلوقتي يا كابتن.", "خلينا في الشغل أحسن."], turn),
        f.next ? `${nextWords(f)}. أنا كل تفكيري في النتيجة.` : `${boardWords(f)}.`,
      ]);

    case "squad":
      return mk(run === "bad" || run === "awful" ? "serious" : "calm", [
        `${squadWords(f)}.`,
        run === "bad" || run === "awful"
          ? "بالمستوى ده مش هنعمل حاجة. غيّر الخطة أو غيّر الأساسيين، بس اعمل حاجة."
          : "الفريق فيه خامة، بس محتاج مدرب يعرف يطلّعها. أنا جايبك عشان كده.",
        t === "bottom" ? "والدفاع لازم يتظبط، إحنا بنستقبل أكتر من اللي بنسجل." : "",
      ]);

    case "board":
      return mk("calm", [
        `${boardWords(f)}.`,
        `وثقة المجلس فيك ${f.board.confidence} من 100.`,
        f.board.warning ? `${f.board.warning === "Final warning: one more defeat and you are sacked." ? "وده إنذار أخير" : "المجلس قلق"}: ${soreSpot(f)}.` : "",
      ]);

    case "job":
      return mk(
        f.board.confidence >= 60 ? "warm" : f.board.confidence >= 35 ? "serious" : "angry",
        f.board.confidence >= 60
          ? [`مفيش حد بيفكر يشيلك يا ${name}. ${brightSpot(f)}.`, "بس الشغل مش خلص، عايز نفس التركيز."]
          : f.board.confidence >= 35
            ? ["أنا مش بحب الكلام ده، بس المجلس بيسأل.", `${soreSpot(f)}. محتاج نتايج في الماتشات الجاية.`]
            : ["خليني أكون صريح معاك: الكرسي بيتحرك.", `${soreSpot(f)}. الخسارة الجاية ممكن تبقى آخر حاجة ليك هنا.`]
      );

    case "cup":
      return mk("serious", [
        f.next?.cup ? `الجاي في الكأس: ${nextWords(f)}.` : "الكأس بطولة لوحدها، ماتش واحد وبتخرج.",
        "الدوري أولوية، بس الكأس هو اللي بيفضل في خزنة النادي.",
      ]);

    case "fans":
      return mk(mood === "angry" ? "serious" : "calm", [
        "الجمهور ده هو اللي بيدفع مرتباتنا، ومش سهل يرضى.",
        f.played ? `${brightSpot(f)}، بس الجمهور عايز أكتر من كده، وأنا معاهم.` : "أول ماتش هيبقى هو الحكم.",
      ]);

    case "support":
      return mk(f.board.confidence >= 45 ? "warm" : "serious", [
        f.board.confidence >= 45
          ? `أنا جايبك وأنا واقف معاك يا ${name}. قولّي محتاج إيه.`
          : "أنا معاك، بس أنا كمان محاسب قدام المجلس.",
        `${soreSpot(f)}. ساعدني أساعدك: عايز نتيجة.`,
      ]);

    case "complaint":
      return mk("serious", [
        "أنا سامعك، ومش هقولك إن كل حاجة تمام.",
        `${soreSpot(f)}.`,
        "بس أنا مش بحب الشكوى من غير حل. قولّي إيه اللي عايز تغيّره بالظبط.",
      ]);

    case "praise":
      return mk("warm", [
        "أنا مش بتاع مجاملات، بس كلامك في محله.",
        `${brightSpot(f)}. خلينا محافظين على ده.`,
      ]);

    case "promise":
      return mk("serious", [
        "الوعود ببلاش يا كابتن. أنا بحاسب على النتايج.",
        f.next ? `${nextWords(f)}. ورّيني هناك.` : `${boardWords(f)}.`,
      ]);

    case "sorry":
      return mk("serious", [
        "الاعتذار مقبول، بس متتكررش.",
        f.next ? `${nextWords(f)}، وده وقت التعويض.` : `${soreSpot(f)}.`,
      ]);

    case "tactics":
      return mk("calm", [
        "الخطة شغلك مش شغلي، أنا مش هدخل الملعب.",
        `${squadWords(f)}. رتّبهم زي ما تشوف، بس أنا بحاسبك على النتيجة.`,
      ]);

    case "training":
      return mk("calm", [
        "الإصابات واللياقة مسؤوليتك، أنا مش هدخل غرفة العلاج.",
        `اللي عندك ${playersWord(f.squad.size)}، لازم يكفوا. ${f.next ? nextWords(f) : ""}`.trim(),
      ]);

    case "ambition":
      return mk("warm", [
        `${boardWords(f)}، وده مش طموح كلام، ده مكتوب في تعاقدك.`,
        f.position ? `وإحنا دلوقتي في المركز ${f.position}. الطريق لسه طويل.` : "وأول خطوة هي الماتش الجاي.",
      ]);

    case "ok":
      return mk(mood === "angry" ? "serious" : "calm", [
        "ماشي.",
        f.next ? `${nextWords(f)}. أنا مش عايز كلام، عايز نتيجة.` : `${boardWords(f)}.`,
      ]);

    case "rude":
      return mk("angry", [
        "لحظة. أنا رئيس النادي، ومش هتكلم معايا بالطريقة دي.",
        `${soreSpot(f)}. بس الأدب مش بيغيّر النتيجة، الشغل هو اللي بيغيّرها.`,
      ]);

    case "bye":
      return mk(mood === "angry" ? "serious" : "calm", [
        pick(["ماشي يا كابتن.", "روح شوف شغلك.", "تمام، أنا هنا لو احتجتني."], turn),
        f.next ? `${nextWords(f)}. هستنى أشوف نتيجة.` : `${boardWords(f)}.`,
      ]);

    case "thanks":
      return mk("calm", ["العفو.", "الشغل هو اللي بيتكلم، مش الكلام."]);

    case "question":
      return mk("calm", [
        "سؤالك محتاج تفصيل يا كابتن، أنا راجل بسمع أرقام.",
        `${tableWords(f)}. ${moneyWords(f)}.`,
        "اسألني عن الترتيب، الفلوس، الفريق، أو الماتش الجاي وأنا أجاوبك بالظبط.",
      ]);

    default:
      return mk(mood, [
        pick([`طيب يا ${name}.`, "أنا سامعك.", "كمّل، أنا معاك."], turn),
        `${soreSpot(f)}.`,
        f.next
          ? `${nextWords(f)}، وأنا مش عايز أي كلام غير النتيجة.`
          : `${boardWords(f)}، وده اللي أنا مقيّمك بيه.`,
      ]);
  }
}

/* ---------- what he offers to talk about next ---------- */

export function chipsFor(f: PresFacts, intent: string): string[] {
  const all: { id: string; label: string }[] = [];
  all.push({ id: "table", label: "إحنا فين في الجدول؟" });
  if (f.next) all.push({ id: "next", label: "الماتش الجاي امتى؟" });
  if (f.last) all.push({ id: "last", label: "رأيك في آخر ماتش؟" });
  all.push({ id: "money", label: "الفلوس إيه نظامها؟" });
  all.push({ id: "squad", label: "كلمني عن الفريق" });
  all.push({ id: "board", label: "إيه المطلوب مني؟" });
  if (f.board.confidence < 55) all.push({ id: "job", label: "أنا في خطر؟" });
  if (f.board.confidence >= 55) all.push({ id: "support", label: "محتاج دعمك يا ريس" });
  all.push({ id: "bye", label: "ماشي يا ريس، هروح لشغلي" });

  const out = all.filter((x) => x.id !== intent).slice(0, 3);
  return out.map((x) => x.label);
}
