/**
 * Talking with the club president, in Egyptian Arabic.
 * Everything he says comes from the real state of the season (table, last match, form, goals), nothing is random.
 * What you answer only changes the conversation: it does not change money, players or the board's confidence.
 */
export type ChatMood = "normal" | "happy" | "angry" | "serious" | "sad";
export type Form = "win" | "draw" | "loss";

export type ChatCtx = {
  president: string;
  club: string;
  manager: string;
  position: number | null;
  teams: number;
  played: number;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  gf: number;
  ga: number;
  last: { my: number; opp: number; result: Form; matchday: number; opponent: string } | null;
  /** newest first */
  form: Form[];
  stage: "start" | "middle" | "end";
};

export type Choice = { id: string; label: string };
export type Turn = { id: string; lines: string[]; mood: ChatMood; replies: Choice[] };

export const CHAT_MOOD_LABEL: Record<ChatMood, string> = {
  normal: "هادي",
  happy: "مبسوط",
  angry: "غضبان",
  serious: "جدّي",
  sad: "زعلان",
};

const BYE: Choice = { id: "bye", label: "شكراً يا ريس، هرجع لشغلي" };

function tier(c: ChatCtx): "top" | "upper" | "lower" | "bottom" | "none" {
  if (!c.position || !c.played) return "none";
  const t = c.teams || 18;
  if (c.position <= Math.max(1, Math.round(t * 0.17))) return "top";
  if (c.position <= Math.round(t * 0.5)) return "upper";
  if (c.position <= Math.round(t * 0.8)) return "lower";
  return "bottom";
}

function formWord(c: ChatCtx): "great" | "good" | "bad" | "awful" | "mixed" | "none" {
  const f = c.form.slice(0, 5);
  if (!f.length) return "none";
  const w = f.filter((x) => x === "win").length;
  const l = f.filter((x) => x === "loss").length;
  if (w >= 4) return "great";
  if (l >= 4) return "awful";
  if (l >= 3) return "bad";
  if (w >= 3) return "good";
  return "mixed";
}

/** the questions he offers after each answer, depending on what is going on */
function suggestions(c: ChatCtx, skip: string): Choice[] {
  const all: Choice[] = [];
  if (c.last) all.push({ id: "last", label: "إيه رأيك في آخر مباراة؟" });
  all.push({ id: "table", label: "إيه رأيك في ترتيبنا؟" });
  if (c.form.length >= 2) all.push({ id: "form", label: "مستوى الفريق إيه؟" });
  all.push({ id: "season", label: "إيه المطلوب مني الموسم ده؟" });
  all.push({ id: "money", label: "عايز صفقات وفلوس" });
  all.push({ id: "squad", label: "كلمني عن التشكيلة" });
  all.push({ id: "support", label: "محتاج دعمك يا ريس" });
  const bad = tier(c) === "bottom" || formWord(c) === "awful" || formWord(c) === "bad";
  if (bad) all.push({ id: "promise", label: "أوعدك هتتحسن" });
  const out = all.filter((x) => x.id !== skip).slice(0, 3);
  out.push(BYE);
  return out;
}

export function opening(c: ChatCtx): Turn {
  const name = c.manager || "يا كابتن";
  if (!c.last) {
    return {
      id: "hello", mood: "serious",
      lines: [`أهلاً يا ${name}. أنا ${c.president}، رئيس ${c.club}.`, "لسه ملعبناش أول مباراة. عايز بداية قوية من أول جولة. اسألني في أي حاجة."],
      replies: suggestions(c, "hello"),
    };
  }
  const t = tier(c);
  const mood: ChatMood = c.last.result === "win" ? "happy" : c.last.result === "loss" ? "angry" : "serious";
  const first =
    c.last.result === "win"
      ? `أهلاً يا ${name}. كسبنا ${c.last.my}-${c.last.opp} على ${c.last.opponent}، شغل حلو.`
      : c.last.result === "loss"
        ? `أهلاً يا ${name}. خسرنا ${c.last.my}-${c.last.opp} من ${c.last.opponent}. كنت مستنيك.`
        : `أهلاً يا ${name}. تعادلنا ${c.last.my}-${c.last.opp} مع ${c.last.opponent}.`;
  const second =
    t === "top" ? "وإحنا في المقدمة، وعايزك تفضل كده." :
    t === "upper" ? `وإحنا في المركز ${c.position}، لسه فيه مجال نطلع.` :
    t === "lower" ? `وإحنا في المركز ${c.position}، ده مش مستوى ${c.club}.` :
    t === "bottom" ? `وإحنا في المركز ${c.position}، وده وضع خطر.` : "قولّي، عايز إيه؟";
  return { id: "hello", mood, lines: [first, second], replies: suggestions(c, "hello") };
}

export function reply(id: string, c: ChatCtx): Turn {
  const name = c.manager || "يا كابتن";
  const t = tier(c);
  const f = formWord(c);
  const mk = (mood: ChatMood, lines: string[]): Turn => ({ id, mood, lines, replies: suggestions(c, id) });

  switch (id) {
    case "hello":
      return opening(c);

    case "last": {
      if (!c.last) return mk("serious", ["لسه ملعبناش ولا مباراة. استعد كويس للجولة الأولى."]);
      const l = c.last;
      if (l.result === "win") {
        const big = l.my - l.opp >= 3;
        return mk("happy", [
          big ? `${l.my}-${l.opp} على ${l.opponent}! نتيجة كبيرة، الجمهور مبسوط.` : `كسبنا ${l.my}-${l.opp} على ${l.opponent}. التلات نقط مهمة.`,
          "بس متتساهلش، المباراة الجاية بتبدأ من الصفر.",
        ]);
      }
      if (l.result === "loss") {
        return mk("angry", [
          `خسارة ${l.my}-${l.opp} قدام ${l.opponent}؟ مش مقبولة في ناد زي ${c.club}.`,
          c.losses >= 3 ? `وده مش أول مرة، خسرنا ${c.losses} مباريات. لازم تصلّح ده بسرعة.` : "عايز أشوف رد فعل في الجولة الجاية.",
        ]);
      }
      return mk("serious", [`تعادل ${l.my}-${l.opp} مع ${l.opponent}. نقطة بس، كنا نقدر ناخد أكتر.`, "الفرق اللي بتنافس على اللقب مبتضيّعش نقط كده."]);
    }

    case "table": {
      if (!c.position || !c.played) return mk("normal", ["الجدول لسه بيتشكّل. بعد كام جولة هنعرف مكاننا الحقيقي."]);
      const base = `إحنا في المركز ${c.position} من ${c.teams}، بـ${c.points} نقطة بعد ${c.played} مباراة.`;
      if (t === "top") return mk("happy", [base, "ده مكان يشرّف النادي. حافظ عليه ولا تتراخى."]);
      if (t === "upper") return mk("normal", [base, "وضع كويس، بس مش كفاية. عايزين نقرّب من القمة."]);
      if (t === "lower") return mk("serious", [base, "ده تحت توقعاتي. محتاجين نكسب أكتر."]);
      return mk("angry", [base, "ده وضع مقلق جداً. المجلس بيسأل عن الأسباب، ولازم يبقى عندك حل."]);
    }

    case "form": {
      const row = c.form.slice(0, 5).map((x) => (x === "win" ? "فوز" : x === "loss" ? "خسارة" : "تعادل")).join("، ");
      if (f === "none") return mk("normal", ["لسه مفيش نتايج نحكم بيها."]);
      if (f === "great") return mk("happy", [`آخر نتايجنا: ${row}. الفريق في أحسن حالاته.`, "كمّل على نفس الطريقة."]);
      if (f === "good") return mk("happy", [`آخر نتايجنا: ${row}. مستوى كويس.`, "بس عايز ثبات أكتر."]);
      if (f === "mixed") return mk("serious", [`آخر نتايجنا: ${row}. نتايج مش مستقرة.`, "الفريق محتاج هوية واضحة."]);
      return mk("angry", [`آخر نتايجنا: ${row}. دي مش نتايج فريق محترم.`, "لازم تغيّر حاجة، تشكيلة أو خطة أو لاعبين."]);
    }

    case "season": {
      const gd = c.gf - c.ga;
      const stageLine =
        c.stage === "start" ? "إحنا لسه في بداية الموسم، فالمطلوب بداية قوية." :
        c.stage === "middle" ? "الموسم في منتصفه، وده وقت الحسم." : "إحنا في المرحلة الأخيرة، كل نقطة فرق.";
      const goal =
        t === "top" || t === "none" ? `هدفنا المنافسة على اللقب مع ${c.club}.` :
        t === "upper" ? "هدفنا الأقل: نخلّص في النص الأعلى، والأحسن نقرّب من القمة." :
        "هدفنا الأساسي دلوقتي ننقذ الموسم ونبعد عن المراكز الأخيرة.";
      const gdLine = c.played ? `فارق أهدافنا ${gd > 0 ? "+" : ""}${gd} (سجلنا ${c.gf} واستقبلنا ${c.ga}).` : "";
      return mk(t === "bottom" ? "serious" : "normal", [stageLine, goal, gdLine].filter(Boolean));
    }

    case "money":
      return mk("serious", [
        "الصفقات مسؤوليتك، بس فلوس النادي مش مفتوحة.",
        t === "top" || t === "upper" ? "لو لقيت لاعب يضيف فرق، ادخل السوق. بس اختار صح." : "مش هوافق على صرف عشوائي. كل صفقة لازم تكون فيها فايدة واضحة.",
        "تقدر تشوف السوق وتتفاوض من صفحة الانتقالات.",
      ]);

    case "squad":
      return mk("normal", [
        f === "bad" || f === "awful" ? "التشكيلة الحالية مش مقنعة. جرّب تغيّر الخطة أو الأساسيين." : "التشكيلة كويسة بس لسه فيها مراكز تحتاج دعم.",
        "اللي بيلعب لازم يستاهل. وفي الودية جرّب اللاعبين الجداد قبل ما تحسم.",
      ]);

    case "support":
      if (t === "bottom" || f === "awful") {
        return mk("serious", ["أنا واقف جنبك، بس صبر المجلس مش طويل.", "محتاج أشوف تحسّن واضح خلال الجولات الجاية."]);
      }
      return mk("normal", [`طبعاً يا ${name}، أنا معاك. قولّي محتاج إيه وأشوف اللي أقدر عليه.`, "المهم الفريق يفضل شغّال."]);

    case "promise":
      return mk(t === "bottom" ? "serious" : "normal", ["بحب الكلام ده.", "بس أنا بصدّق النتايج مش الوعود. هستنى الجولة الجاية."]);

    case "apology":
      return mk("serious", ["الاعتذار مقبول.", "المهم متتكررش، وتعوّض الجماهير."]);

    case "thanks":
      return mk("normal", ["العفو. الشغل هو اللي يتكلم."]);

    case "cup":
      return mk("serious", ["الكاس بطولة مختلفة، دور واحد وبتخرج. ماتستهونش بأي فريق.", "بس الدوري يفضل الأولوية."]);

    case "bye":
      return {
        id: "bye", mood: c.last?.result === "loss" ? "serious" : "normal",
        lines: [c.last?.result === "loss" ? "ماشي. عايز نتيجة تفرّحني المرة الجاية." : "بالتوفيق يا كابتن. استنى منك أخبار حلوة."],
        replies: [{ id: "hello", label: "عايز أكلمك تاني" }],
      };

    default:
      return {
        id: "unknown", mood: "normal",
        lines: ["مش فاهم قصدك. اسألني عن المباراة، الترتيب، الفلوس، أو التشكيلة."],
        replies: suggestions(c, ""),
      };
  }
}

function norm(s: string) {
  return s
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim();
}

const RULES: [RegExp, string][] = [
  [/(سلام|مع السلامه|باي|bye)/, "bye"],
  [/(شكرا|thanks|thank)/, "thanks"],
  [/(اسف|عذرا|سامحني|sorry)/, "apology"],
  [/(اوعدك|وعد|هتتحسن|هكسب|promise)/, "promise"],
  [/(دعم|مساعده|محتاج|help|support)/, "support"],
  [/(كاس|كاس|بطوله|بطولات|cup)/, "cup"],
  [/(فلوس|ميزانيه|صفقه|صفقات|شراء|اشتر|بيع|سوق|انتقال|money|budget|transfer)/, "money"],
  [/(تشكيل|لاعب|لاعبين|خطه|مدرب|squad|lineup|player)/, "squad"],
  [/(ماتش|مباراه|نتيجه|خسر|كسب|فوز|تعادل|match|result)/, "last"],
  [/(ترتيب|جدول|مركز|صداره|table|position)/, "table"],
  [/(مستوي|فوره|نتايج|سلسله|form)/, "form"],
  [/(موسم|هدف|اهداف|لقب|المطلوب|season|goal|target)/, "season"],
  [/(اهلا|مرحبا|ازيك|ازاي|hello|hi|hey)/, "hello"],
];

/** Turns what the player typed into one of the topics above. */
export function understand(text: string): string {
  const t = norm(text);
  if (!t) return "unknown";
  for (const [re, id] of RULES) if (re.test(t)) return id;
  return "unknown";
}
