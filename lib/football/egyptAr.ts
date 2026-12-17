/**
 * Arabic names for the Egyptian Premier League clubs.
 *
 * The club records in egypt.ts keep the English name the rest of the game uses;
 * the president's office is written in Arabic and reads the club by this name.
 * One list, so a club is never called two things on two screens.
 */

export const egyptNamesAr: Record<string, string> = {
  "al-ahly": "الأهلي",
  pyramids: "بيراميدز",
  zamalek: "الزمالك",
  "ceramica-cleopatra": "سيراميكا كليوباترا",
  "modern-sport": "مودرن سبورت",
  "al-ittihad": "الاتحاد",
  "arab-contractors": "المقاولون العرب",
  petrojet: "السويس بتروجت",
  canal: "القناة",
  "tala3-el-gaish": "طلائع الجيش",
  zed: "زد",
  "al-masry": "المصري",
  "national-bank": "البنك الأهلي",
  "wadi-degla": "وادي دجلة",
  "sharqia-enppi": "الشرقية إنبي",
  smouha: "سموحة",
  "abu-qir-fertilizers": "أبو قير للأسمدة",
  "el-gouna": "الجونة",
  "petrol-asyut": "بترول أسيوط",
  "ghazl-el-mahalla": "غزل المحلة",
};

/** The Arabic name of a club, falling back to whatever the caller holds. */
export function clubNameAr(id: string | null | undefined, fallback = ""): string {
  if (!id) return fallback;
  return egyptNamesAr[id] ?? fallback;
}
