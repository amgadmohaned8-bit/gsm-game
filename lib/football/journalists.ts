/**
 * The five voices of the Incagram feed.
 *
 *  - إبراهيم فايق (Ibrahim Fayek): the analyst. Phases of the match, numbers, a calm read.
 *  - شوبير (Shobeir): the blunt one. Says the thing the club does not want to hear.
 *  - سيف زاهر (Seif Zaher): the fan's voice. Warm, generous, talks to the terraces.
 *  - عمرو أديب (Amr Adib): the big picture. Money, the board, what a result means in a season.
 *  - سهام صالح (Siham Saleh): the anchor. Reads the result on air, brings the guests in, keeps
 *    the show moving. She is a presenter, not a newspaper beat writer: her lines open a studio
 *    segment, they do not file a match report.
 *
 * A journalist post is a real studio photograph of the person on air, and under it a caption
 * written from the real result of a real match: the score, the opponent, the prize money the
 * club banked. Nothing is invented: the numbers come from the same rows the rest of the game
 * reads, and the words are picked from that journalist's own register by a seed, so the same
 * matchday always reads the same way. A matchday with nothing to talk about gets fewer posts,
 * not a made-up one: see `beatsFor` in lib/football/social.ts.
 */

import { money } from "@/lib/football/presidentLines";
import type { Comment } from "@/lib/football/social";

export type JournalistId = "fayek" | "zaher" | "adib" | "shobeir" | "siham";

export type Journalist = {
  id: JournalistId;
  name: string;
  english: string;
  handle: string;
  /** the studio still: the photograph of him on air, published by the outlet named in the README of /public/journalists */
  photo: string;
  /** head-and-shoulders crop for the small avatar */
  face: string;
  /** where the studio still is cropped in the post, so his face is not cut */
  focus: string;
  /** what the feed calls them under the name: a desk, a beat. "صحفي" when it is not set */
  title?: string;
};

export const JOURNALISTS: Record<JournalistId, Journalist> = {
  fayek: {
    id: "fayek",
    name: "إبراهيم فايق",
    english: "Ibrahim Fayek",
    handle: "ibrahim.fayek",
    photo: "/journalists/fayek.webp",
    face: "/journalists/fayek-face.webp",
    focus: "50% 18%",
  },
  zaher: {
    id: "zaher",
    name: "سيف زاهر",
    english: "Seif Zaher",
    handle: "seif.zaher",
    photo: "/journalists/zaher.webp",
    face: "/journalists/zaher-face.webp",
    focus: "50% 14%",
  },
  adib: {
    id: "adib",
    name: "عمرو أديب",
    english: "Amr Adib",
    handle: "amr.adib",
    photo: "/journalists/adib.webp",
    face: "/journalists/adib-face.webp",
    focus: "50% 28%",
  },
  shobeir: {
    id: "shobeir",
    name: "شوبير",
    english: "Shobeir",
    handle: "shobeir",
    photo: "/journalists/shobeir.webp",
    face: "/journalists/shobeir-face.webp",
    focus: "51% 18%",
  },
  siham: {
    id: "siham",
    name: "سهام صالح",
    english: "Siham Saleh",
    handle: "siham.saleh",
    photo: "/journalists/siham.webp",
    face: "/journalists/siham-face.webp",
    focus: "50% 50%",
    title: "إعلامية",
  },
};

export const JOURNALIST_LIST = [JOURNALISTS.fayek, JOURNALISTS.zaher, JOURNALISTS.adib, JOURNALISTS.shobeir, JOURNALISTS.siham];

/** the outcome a post is about, in the word he saw on the mockup */
export type JBeat = "win" | "loss" | "draw" | "gain";

export const BEAT_WORD: Record<JBeat, string> = { win: "فوز", loss: "خسارة", draw: "تعادل", gain: "مكسب" };

/** who covers which beat: the analyst the result, the critic the defeat, the fan the draw, the money man the prize */
export const BEAT_OWNER: Record<JBeat, JournalistId> = { win: "fayek", loss: "shobeir", draw: "zaher", gain: "adib" };

export type JFacts = {
  /** Arabic name of the club the post is about */
  club: string;
  /** Arabic name of the opponent */
  opp: string;
  /** "2-0" as the score is written in the feed */
  score: string;
  matchday: number;
  /** "3.5 مليون يورو", only on a gain post */
  prize?: string;
};

type Copy = { open: string[]; body: string[]; close: string[] };

const COPY: Record<JournalistId, Record<JBeat, Copy>> = {
  /* ---------- إبراهيم فايق: التحليل ---------- */
  fayek: {
    win: {
      open: [
        "{club} كسب {opp} {score}، والنتيجة مش بتقول كل حاجة عن الماتش.",
        "{score} — {club} على {opp}، ومباراة زي دي بتتفك لمراحل مش لهدف واحد.",
        "ثلاث نقط في جيب {club} على حساب {opp}، {score}، والمهم إن الفريق عرف يستحمل.",
      ],
      body: [
        "أول ربع ساعة كان فيه ارتباك في الخروج بالكرة، وبعد كده المسافات ظبطت والكرة وصلت أسرع.",
        "الوسط هو اللي كسب الماتش. لما اتقفل في النص، {opp} ملاقاش حل.",
        "الفريق دافع بمجموعة مش بأفراد، وده اللي فرق معاه في آخر عشر دقايق.",
      ],
      close: [
        "الماتش الجاي هو الاختبار، مش ده.",
        "لو الشكل ده اتكرر بره الأرض، ساعتها نتكلم في مستوى تاني.",
        "الحاجة اللي محتاجة مراجعة: إهدار الفرص في الشوط الأول.",
      ],
    },
    loss: {
      open: [
        "{club} خسر {score} من {opp}، والمشكلة مش في النتيجة لوحدها.",
        "خسارة {score} قدام {opp}، ودي مباراة محتاجة قراية هادية.",
        "{opp} كسب {score}، و{club} ساب الماتش في وقت كان فيه لسه كلام.",
      ],
      body: [
        "الخطوط كانت بعيدة عن بعضها، والمسافة دي هي اللي صنعت الفرق.",
        "التبديلات جت متأخرة، ولما جت الفريق كان خسر شكل الملعب.",
        "الهدف الأول غيّر خطة الماتش، ومحدش عرف يرجع تاني.",
      ],
      close: [
        "المراجعة بتبدأ من الفيديو، مش من المؤتمر.",
        "الدوري طويل، بس الأخطاء اللي بتتكرر هي اللي بتوجع.",
        "قدامه فرصة يصلح، بس لازم يبدأ من غير كلام.",
      ],
    },
    draw: {
      open: [
        "{club} تعادل {score} مع {opp}، والنتيجة دي محتاجة تفصيل.",
        "نقطة واحدة من {score} قدام {opp}، مش أكتر.",
        "التعادل {score} مع {opp} ساب إحساس إن فيه حاجة ناقصة.",
      ],
      body: [
        "الفريق وصل للمرمى كذا مرة، بس القرار الأخير كان متأخر خطوة.",
        "الاستحواذ كان موجود، والخطورة لأ.",
        "الشوطين مختلفين تمامًا، والفريق ما بينهمش نفس الشخصية.",
      ],
      close: [
        "نقطة ماشية، بس مش هي اللي هتفرق في آخر الموسم.",
        "المشكلة مش في التعادل، المشكلة إن الفريق مش عارف يقتل الماتش.",
        "لازم حد في الملعب ياخد القرار.",
      ],
    },
    gain: {
      open: [
        "{club} دخل له {prize} من الجولة دي، والرقم ده بيتبني عليه قرارات.",
        "{prize} دخلت خزنة {club} بعد نتيجة الجولة، والسؤال هيتروح فين.",
      ],
      body: [
        "الفلوس بتفرق لما تتحول لصفقات، مش لما تتقري في تقرير.",
        "الميزانية مش بتبني فريق لوحدها، بس بتخليك تقدر تختار.",
      ],
      close: ["أنا مش متأكد إنها هتتصرف صح، بس لازم تتحاسب عليها.", "نشوف آخر الموسم، مش آخر الجولة."],
    },
  },

  /* ---------- شوبير: الكلام الصريح ---------- */
  shobeir: {
    win: {
      open: [
        "{club} كسب {opp} {score}، وأنا مش هزعل من نتيجة زي دي.",
        "{score} — {club}. النتيجة حلوة، والأداء فيه كلام.",
      ],
      body: [
        "الفرق إن الفريق لعب رجولة في آخر ربع ساعة، وده اللي الجمهور عايزه.",
        "مش عايز أطير بيهم، بس ده الشكل اللي يخلي الناس تيجي الملعب.",
      ],
      close: ["كمّل كده، ومترجعش للماتش اللي بعده تلعب على التعادل.", "اللي عاجبني إنهم ما استسلموش، واللي مش عاجبني إنهم بدأوا متأخرين."],
    },
    loss: {
      open: ["{club} خد {score} من {opp}، ودي مش نتيجة بتعدي عادي.", "{club} خد {score} من {opp}. والكلام بعد كده مفيش منه فايدة."],
      body: [
        "المشكلة مش في الأهداف، المشكلة إن الفريق ساب الماتش بعد الهدف التاني.",
        "اللاعب اللي بيلبس القميص ده لازم يعرف إن الجمهور بيدفع فلوس عشان يشوف رجولة.",
        "الدفاع بيتفرج، والوسط ماشي في مكانه، والحارس لوحده.",
      ],
      close: ["اللي يحصل كده لازم حد يتحاسب عليه، وبلاش كلام في المؤتمر.", "الجمهور مش عايز وعود، عايز يشوف فريق."],
    },
    draw: {
      open: ["{club} تعادل {score}، وده ماتش كان لازم يخلص لصالحه.", "{club} تعادل {score} مع {opp}. نقطة، وخلاص."],
      body: ["الفريق لعب خايف، والخوف ده بيوصلك لنتيجة زي دي.", "قدامك فرصة تاخد الماتش، ومش بتاخدها. ده اللي بيتكرر."],
      close: ["لو مش عارف تكسب في البيت، يبقى متحلمش بحاجة.", "الجمهور زهق من نقطة ماشية."],
    },
    gain: {
      open: ["{club} دخل له {prize} من الماتش، والفلوس دي أمانة.", "{prize} دخلت. والسؤال: هيتروح فين؟"],
      body: ["الفلوس اللي بتتصرف على صفقات مش بتاعت المدرب لوحده، بتاعت الفريق.", "عندنا أندية بتاخد فلوس وبتصرفها على حاجات مش بتلعب."],
      close: ["لو مش هنشوف أثرها على الملعب، يبقى مفيش فايدة.", "عايز أعرف مين اللي بياخد القرار."],
    },
  },

  /* ---------- سيف زاهر: صوت الجمهور ---------- */
  zaher: {
    win: {
      open: ["مبروك يا جماهير {club}! {score} على {opp}، ودي ليلة تستاهل.", "{club} كسب {opp} {score}. النتيجة اللي كنا مستنيينها."],
      body: ["الجمهور كان ورا الفريق من أول دقيقة، واللاعبين حسّوا بده.", "شكل الفريق النهاردة مختلف، وفيه روح."],
      close: ["كمّلوا كده، إحنا معاكم.", "دي البداية اللي عايزينها."],
    },
    loss: {
      open: ["خسارة {club} {score} من {opp}، ومعلش يا جماهير.", "{score}. يوم مش يومنا، وخلاص."],
      body: ["الفريق حاول، والحظ مكانش معاه في أكتر من كورة.", "في لاعيبة تعبت، ودي حاجة لازم تتشاف."],
      close: ["الجاي أحسن، والكرة فيها فرص كتير.", "بلاش زعل، الفريق محتاجكم في الماتش الجاي."],
    },
    draw: {
      open: ["تعادل {club} {score} مع {opp}. نقطة مش وحشة.", "{score}. كنا قريبين ناخد الماتش، بس ماشي."],
      body: ["فيه حاجات حلوة في الأداء، وفيه حاجات محتاجة شغل.", "اللاعبين ما قصّروش، بس النتيجة مش دايما بتجيب حق اللي بيلعب."],
      close: ["نقطة ونكمل، الدوري طويل.", "المهم إن الفريق ما خسرش."],
    },
    gain: {
      open: ["{club} دخل له {prize}، وده مكسب كبير للنادي.", "{prize} دخلت خزنة {club}. مبروك للنادي."],
      body: ["الفلوس دي لو راحت لصفقات، الفريق هيكبر.", "الجمهور بيحب يسمع أخبار زي دي."],
      close: ["يا رب تتشغل صح.", "المهم الفريق يستفيد."],
    },
  },

  /* ---------- عمرو أديب: الصورة الكبيرة ---------- */
  adib: {
    win: {
      open: ["{club} كسب {opp} {score}، والكلام الحقيقي مش في النتيجة.", "{score} — {club}. مبروك، بس خليني أقولك حاجة."],
      body: ["الفريق اللي بيكسب مرة، بيكسب لما يبقى عنده نظام مش مزاج.", "أنا شفت أندية بتكسب ماتشات وبتضيع سنين. الفرق في الإدارة."],
      close: ["الفرح مشروع، بس اللي بعد الفرح هو اللي بيفرق.", "الماتش ده مش نهاية حاجة، هو بداية سؤال."],
    },
    loss: {
      open: ["{club} خسر {score}. ودي مش أول مرة، ولا آخر مرة.", "خسارة {score} من {opp}. النتيجة مش المفاجأة، المفاجأة إن محدش اتفاجئ."],
      body: ["فيه أندية بتخسر وبتتعلم، وأندية بتخسر وبتكمل زي ما هي.", "الفلوس بتتصرف، والنتيجة مش بتتحسن. يبقى فيه حاجة غلط في المكان التاني."],
      close: ["لازم حد يقول الحقيقة، حتى لو مش عاجبة حد.", "الجمهور مش عبيط، هو شايف."],
    },
    draw: {
      open: ["{club} تعادل {score}. التعادل ده مش بريء.", "{score}. النتيجة دي بتقولك إن الفريق واقف في نص الطريق."],
      body: ["الفريق اللي بيقبل النص، بيفضل في النص.", "مش كل تعادل نقطة، فيه تعادلات بتكلفك أكتر من خسارة."],
      close: ["السؤال مش النتيجة، السؤال المشروع.", "نشوف بنهاية الموسم الفريق ده كان فين."],
    },
    gain: {
      open: ["{club} دخل له {prize} من الجولة. مكسب زي ده بيتكلم لوحده.", "{prize} دخلت خزنة {club}، والرقم ده مش صغير."],
      body: ["الفلوس في الكورة مش هدف، هي وسيلة. اللي بيفهم كده بيكسب.", "أندية كتير خدت فلوس ورجعت صفر، لأن اللي بيدير مش عارف يدير."],
      close: ["المكسب الحقيقي إنك تعرف تصرف، مش إنك تستلم.", "أنا متابع اللي جاي، والأرقام هتقول الحقيقة."],
    },
  },

  /* ---------- سهام صالح: الكرسي في الاستوديو ---------- */
  siham: {
    win: {
      open: [
        "{club} كسب {opp} {score}، والنتيجة دي وصلتنا من الملعب قبل ما نطلع على الهوا.",
        "{score} لصالح {club} على {opp}. نتيجة تستاهل نفتح بيها الحلقة النهاردة.",
        "{club} خد الثلاث نقط من {opp}، {score}. رقم بيقولك إن الفريق بدأ يظبط.",
      ],
      body: [
        "اللي فرق في الماتش إن الفريق لعب بخطة واضحة، واللاعيبة نفذوها من غير كتر كلام.",
        "قعدنا مع ضيوف الحلقة، وكلهم أجمعوا إن الشوط التاني كان أحسن حاجة في الماتش.",
        "أول ربع ساعة كان فيه قلق، وبعد كده الفريق مسك الماتش ومش سابه.",
      ],
      close: [
        "الماتش الجاي هو اللي هيقول إذا كان ده مستوى ولا لحظة.",
        "لو الشكل ده كمل، الجمهور هيرجع يملأ المدرج.",
        "عندي سؤال للمدرب في الحلقة: إيه اللي اتغير بعد الهدف الأول؟",      ],
    },
    loss: {
      open: [
        "{club} خسر {score} من {opp}، والنتيجة دي محتاجة وقفة مننا كلنا.",
        "النتيجة اللي وصلتنا: {club} {score} {opp}. مش اللي كنا مستنيينه.",
        "{score} مش في صالح {club}، والماتش ده هيفضل محل كلام الفترة الجاية.",
      ],
      body: [
        "اللاعيبة حاولوا، بس الفريق ما لقاش الحل في النص، وده باين في الأرقام.",
        "اللي شفناه إن الفريق استقبل أهداف في أوقات حرجة، وده اللي بيقلب الماتش.",
        "المدرب قال في المؤتمر إن الفريق محتاج وقت، والوقت في الكورة حاجة غالية.",
      ],
      close: [
        "المراجعة هتكون في الحلقة الجاية، وهنجيب اللي عنده إجابة.",
        "الجمهور زعلان وحقه، بس الفريق محتاج وقفة مش شتيمة.",
        "نتمنى نشوف رد فعل في الملعب، مش في التصريحات.",
      ],
    },
    draw: {
      open: [
        "{club} تعادل {score} مع {opp}، ونقطة واحدة في مباراة كان فيها أكتر من كده.",
        "{score} بين {club} و{opp}. تعادل بيسيب أسئلة أكتر من إجابات.",
        "انتهت {score} بين {club} و{opp}، والحلقة النهاردة كلها عن النقطة دي.",
      ],
      body: [
        "الفريق وصل للمرمى أكتر من مرة، واللمسة الأخيرة هي اللي غابت.",
        "سألنا في الاستوديو مين قرأ الماتش صح، والإجابات اختلفت، والاتفاق كان على إن النتيجة مش كفاية.",
        "الشوط الأول كان أحسن، والتاني الفريق دخل يحافظ بدل ما يكمل.",
      ],
      close: [
        "نقطة ولا صفر؟ السؤال ده هيفضل معانا لحد الماتش الجاي.",
        "الفريق محتاج حد ياخد القرار في اللحظات الصعبة.",
        "الدوري طويل، بس النقط اللي بتضيع كده هي اللي بتفرق في الآخر.",
      ],
    },
    gain: {
      open: [
        "{club} دخل له {prize} من الجولة، والرقم ده هنتكلم عنه بالتفصيل.",
        "{prize} دخلت خزنة {club} بعد نتيجة الجولة. مكسب محترم.",
        "{club} حصّل {prize} من الماتش، والسؤال اللي بيسأله كل حد: الفلوس دي هتروح فين؟",
      ],
      body: [
        "الفلوس في الكورة بتتحول لصفقات أو بتضيع، ومفيش طريق تالت.",
        "خبير الأرقام اللي معانا قال إن المكسب ده لو اتصرف صح الفريق هيكبر، ومش كل مكسب بيتصرف صح.",
      ],
      close: [
        "هنتابع الملف ده، لأن الرقم ده مش صغير.",
        "المهم إن الجمهور يشوف أثرها على الملعب.",
        "وتفضلوا معانا بعد الفاصل.",
      ],
    },
  },
};

/* ---------- the comments under a journalist post ---------- */

const TALK: Record<JBeat, { who: string; text: string }[]> = {
  win: [
    { who: "oraultras", text: "المدرج معاك 🟡" },
    { who: "shobeir", text: "النتيجة حلوة، والأداء فيه كلام" },
    { who: "seif.zaher", text: "مبروك يا جماهير 🎉" },
    { who: "amr.adib", text: "ثلاث نقط ومكسب كمان، مش وحش" },
    { who: "ibrahim.fayek", text: "أول ربع ساعة كانت المشكلة" },
    { who: "siham.saleh", text: "مبروك، وهنفتح بيه الحلقة" },
  ],
  loss: [
    { who: "oraultras", text: "الخسارة بتوجع" },
    { who: "ibrahim.fayek", text: "الكلام ده بيتقال بعد الماتش، مش قبله" },
    { who: "amr.adib", text: "الفلوس بتتصرف والنتيجة مش بتيجي" },
    { who: "seif.zaher", text: "معلش، الجاي أحسن" },
    { who: "siham.saleh", text: "النتيجة دي محتاجة وقفة" },
  ],
  draw: [
    { who: "oraultras", text: "نقطة مش وحشة" },
    { who: "shobeir", text: "كان لازم تكسب" },
    { who: "ibrahim.fayek", text: "الشوط التاني كان أحسن" },
    { who: "seif.zaher", text: "نكمل، الدوري طويل" },
    { who: "siham.saleh", text: "التعادل ده بيسيب أسئلة" },
  ],
  gain: [
    { who: "oraultras", text: "الفلوس بتيجي بالصبر" },
    { who: "shobeir", text: "المهم تصرف فين" },
    { who: "ibrahim.fayek", text: "الرقم ده لازم يبان في الملعب" },
    { who: "seif.zaher", text: "مبروك للنادي، ومكسب يستاهل" },
    { who: "siham.saleh", text: "الرقم ده هنتكلم عنه بالتفصيل" },
  ],
};

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h ^ (h >>> 15)) >>> 0;
}

const pick = <T,>(list: T[], seed: string, n = 0) => list[hash(seed + n) % list.length];

function fill(line: string, f: JFacts) {
  return line
    .replace(/\{club\}/g, f.club)
    .replace(/\{opp\}/g, f.opp)
    .replace(/\{score\}/g, f.score)
    .replace(/\{prize\}/g, f.prize ?? "")
    .replace(/\{md\}/g, String(f.matchday));
}

/** The caption: what this journalist says about this result, from the real facts of it. */
export function captionFor(id: JournalistId, beat: JBeat, f: JFacts, seed: string): string {
  const c = COPY[id][beat];
  return [fill(pick(c.open, seed, 1), f), fill(pick(c.body, seed, 2), f), fill(pick(c.close, seed, 3), f)].join(" ").trim();
}

/** Two people under the post, never the author himself. */
export function talkUnder(id: JournalistId, beat: JBeat, seed: string): Comment[] {
  const mine = JOURNALISTS[id].handle;
  const pool = TALK[beat].filter((t) => t.who !== mine);
  const a = hash(seed) % pool.length;
  const b = (a + 1 + (hash(seed + "b") % (pool.length - 1))) % pool.length;
  return [pool[a], pool[b]].map((t) => ({ who: t.who, text: t.text }));
}

/** "3.5 مليون يورو" from the prize the club actually banked for the match. */
export const prizeWords = (v: number) => `${money(v)} يورو`;
