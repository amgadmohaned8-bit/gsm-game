/**
 * Player pictures. Put the files in public/players (any name like
 * "dominik-szoboszlai-liverpool-2026-27-portrait-footylogos.webp") and run
 * `node scripts/photos.mjs`. Each picture is matched to a player of the right club by the
 * player's name; a player without a picture keeps the shirt silhouette.
 */

import { allClubs } from "@/lib/football/leagueClubs";
import { isSecondTierPlayer, secondTierPhoto } from "@/lib/football/secondTier";
import { PHOTO_FILES } from "@/lib/football/playerPhotos.generated";
import { squads, type Player } from "@/lib/football/squads";
import { marketPlayers, realClubOf } from "@/lib/football/market";

export const PHOTO_DIR = "/players/";

/** lower case, no accents, words joined by "-" */
export function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ø/gi, "o").replace(/æ/gi, "ae").replace(/œ/gi, "oe").replace(/ł/gi, "l").replace(/[đð]/gi, "d").replace(/ß/g, "ss").replace(/þ/gi, "th")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** do the words of `needle` appear in `hay` next to each other, in order? */
function hasWords(hay: string[], needle: string[]) {
  if (!needle.length) return false;
  for (let i = 0; i + needle.length <= hay.length; i++) if (needle.every((w, k) => hay[i + k] === w)) return true;
  return false;
}

/** slug() is called for every player and every file name: the same name is slugged once */
const slugged = new Map<string, string>();
function slugOf(s: string): string {
  const hit = slugged.get(s);
  if (hit !== undefined) return hit;
  const v = slug(s);
  slugged.set(s, v);
  return v;
}

type Entry = { file: string; words: string[]; at: number };
let index: Map<string, string> | null = null;

function build() {
  const out = new Map<string, string>();
  const entries: Entry[] = PHOTO_FILES.map((file, at) => {
    const text = slug(file.replace(/\.[a-z0-9]+$/i, "")).replace(/(-?20\d\d-\d\d)?(-?(portrait|headshot|face|photo))?(-?footylogos)*$/g, "");
    return { file, words: text.split("-").filter(Boolean), at };
  });
  if (!entries.length) return out;

  /* Every run of words a file name carries, so a player's name is looked up instead of
     every picture being read for every player. The two passes below used to scan the whole
     list once for each of five thousand players: a phone paid seconds for that the first
     time it needed a face, which is the freeze on the first goal of a match. The lookup
     answers the same question - does this run of words appear, in order, in the file's name -
     and hands the files back in the same order, so every face lands where it did before. */
  const runs = new Map<string, Entry[]>();
  for (const e of entries) {
    for (let a = 0; a < e.words.length; a++) {
      let key = e.words[a];
      for (let b = a; b < e.words.length; b++) {
        if (b > a) key += `-${e.words[b]}`;
        const list = runs.get(key);
        if (!list) runs.set(key, [e]);
        else if (list[list.length - 1] !== e) list.push(e);
      }
    }
  }
  /** the files whose name carries these words, in order: the same answer as reading every one */
  const matching = (words: string[]): Entry[] => (words.length ? runs.get(words.join("-")) ?? [] : []);
  /** the files carrying any of the keys, each once, in the order the pictures are listed */
  const matchingAny = (keys: string[][]): Entry[] => {
    const seen = new Set<Entry>();
    const list: Entry[] = [];
    for (const k of keys) for (const e of matching(k)) if (!seen.has(e)) { seen.add(e); list.push(e); }
    return list.sort((x, y) => x.at - y.at);
  };

  const claimed = new Set<string>();
  const clubKeys = new Map(allClubs.map((c) => [c.id, [slugOf(c.name).split("-"), c.id.split("-")]] as [string, string[][]]));
  const all: { p: Player; club: string; words: string[]; keys?: string[][] }[] = [];
  for (const [club, list] of Object.entries(squads)) for (const p of list) all.push({ p, club, words: slugOf(p.name).split("-").filter(Boolean) });
  // the world market too: players of other leagues, matched by the club they really play for
  for (const p of marketPlayers) {
    const real = realClubOf(p.id);
    all.push({ p, club: p.club, words: slugOf(p.name).split("-").filter(Boolean), keys: real ? [slugOf(real).split("-")] : undefined });
  }
  // the names with the most words choose first: "Gabriel Jesus" before "Gabriel"
  all.sort((a, b) => b.words.length - a.words.length || b.p.rating - a.p.rating);

  const take = (id: string, e: Entry) => { claimed.add(e.file); out.set(id, PHOTO_DIR + encodeURIComponent(e.file)); };
  const pick = (list: Entry[], words: string[]) => list.filter((e) => !claimed.has(e.file) && hasWords(e.words, words)).sort((a, b) => a.words.length - b.words.length)[0];

  // 1. the right name at the right club
  for (const { p, club, words, keys: own } of all) {
    const keys = own ?? clubKeys.get(club) ?? [club.split("-")];
    const mine = matchingAny(keys);
    const hit = pick(mine, words);
    if (hit) take(p.id, hit);
  }
  // 2. the club is written another way in the file name: take the name when only one picture fits
  for (const { p, words } of all) {
    if (out.has(p.id) || (words.length < 2 && words.join("").length < 5)) continue;
    const fits = matching(words).filter((e) => !claimed.has(e.file));
    if (fits.length === 1) take(p.id, fits[0]);
  }
  // 3. the same player listed twice (a club squad and the world market): one picture serves both
  const bySlug = new Map<string, string>();
  for (const { p, words } of all) { const f = out.get(p.id); if (f) bySlug.set(words.join("-"), f); }
  for (const { p, words } of all) { const f = bySlug.get(words.join("-")); if (f && !out.has(p.id) && words.length >= 2) out.set(p.id, f); }
  return out;
}

/**
 * Records the name match gets wrong, pinned by player id.
 *
 * Two men can carry the same name, and the Egyptian league alone has three called
 * Hossam Hassan: the legend, the Al Ittihad forward and the Modern Sport forward. A file
 * named for one of them was being handed to the others by name, so those records are
 * pinned here. A null means the card keeps its drawn portrait rather than wearing a
 * stranger's face.
 */
const PINNED: Record<string, string | null> = {
  // the Modern Sport forward: the Al Ittihad forward's photograph was landing on him
  "modern-sport-26": null,

  // the 2026-12 legends pass: these six carry the club they really played for, which is not the
  // record's club (they are market cards), so each is pinned to the file made for him.
  "mk-1341": "ahmed-hassan-al-ahly.webp",
  // the same man twice: one market card and one club squad, so both wear the one picture
  "mk-1173": "mohamed-amoura-wolfsburg.webp",
  "union-saint-gilloise-13": "mohamed-amoura-wolfsburg.webp",
  "mk-1178": "sofyan-amrabat-fenerbahce.webp",
  "fenerbahce-13": "sofyan-amrabat-fenerbahce.webp",
  "mk-1189": "montassar-talbi.webp",

  // the Iraqi keeper who shares the legend's name: without this the legend's picture lands on him
  "mk-1307": null,

  // the ten new pictures perturb the greedy name match for four players who have nothing to do
  // with them; these pins hold those four exactly where they were before the pass
  "bournemouth-3": "aarons-bournemouth.webp",
  "mk-567": "max-aarons-bournemouth-2026-27-portrait-footylogos.webp",
  "cr-belouizdad-10": "abderrahmane-meziane-cr-belouizdad.webp",
  "lyon-7": "abner-lyon.webp",

  // Rifaat El-Fanagily: same reason, the file carries the club and the match misses him
  "mk-1465": "rifaat-el-fanagily-al-ahly.webp",

  // Abdo Noshy: the file writes him as abdou-noshi, which the word match cannot see
  "mk-1466": "abdou-noshi-zamalek.webp",

  // the 2026-12 additions: the file spells the surname in one word, so the word match
  // cannot see it. Pinned to the file made for each man.
  "mk-1462": "emad-elnahhas-al-ahly.webp",
  "mk-1464": "mohamed-abdelwahab-al-ahly.webp",

  // two legends whose name the matcher would hand to a stranger: Zico shares his name with
  // the Dutch Zico Buurmeester, and Mohamed Sabry with the Modern Sport forward of the same
  // name. Neither has a picture yet, and a blank card beats a wrong face.
  "mk-1417": null,
  "mk-1457": null,

  // Raul: the matcher hands him public/players/raul-asencio-real-madrid.webp, which is the
  // current Real Madrid defender Raul Asencio, not the legend. No picture yet, so a blank card.
  "mk-1424": null,

  // Ahmed El-Mohamady: the file is written with the "El-" the market record keeps, so pin it
  // rather than leave him to the word match.
  "mk-1394": "ahmed-el-mohamady-hull-city.webp",

  // Tarek Dhiab, 2026-12-24: cut from the playing-era photograph "Tarak Dhiab 1980.png" (Assabah,
  // 1980) on Wikimedia Commons, which is the lead picture of his Arabic Wikipedia article and is
  // public domain (https://commons.wikimedia.org/wiki/File:Tarak_Dhiab_1980.png). A newspaper
  // halftone, so the face is soft; it is the only free-licensed photograph of him that exists.
  // Pinned to the file so the name match cannot hand him another man's face.
  "mk-1344": "tarek-dhiab-esperance.webp",

  // Mohammed Timoumi, 2026-12-25: the owner sent this photograph himself, in Morocco's shirt, and
  // asked for it on the player. It carries no external licence - it is his own file, not something
  // taken from Commons or an agency - so there is no source URL to record beside it. Pinned to the
  // id so the name match cannot hand him another man's face.
  "mk-1354": "mohammed-timoumi-far-rabat.webp",

  // the legends filled on the night of 2026-12-13: pinned by id so a later file with a similar
  // name cannot move them off the man they were cut for
  "mk-1345": "ahmed-faras-far-rabat.webp",
  "mk-1405": "mbark-boussoufa-anzhi.webp",
  "mk-1352": "mustapha-hadji-deportivo.webp",
  "mk-1403": "rafik-saifi-troyes.webp",
  "mk-1398": "younis-mahmoud-al-gharafa.webp",
  "mk-1425": "steven-gerrard-liverpool.webp",

  // two more legends, same reason: the picture carries the club they really played for
  "mk-1343": "mido-zamalek.webp",
  "mk-1366": "hassan-shehata-zamalek.webp",
  "mk-1349": "hazem-emam-zamalek.webp",

  // the night of 2026-12-14: three legends, each pinned to the file cut for him
  // Khaled El-Ghandour: cut from an elCinema still. The pale mark at his shoulder is a blurred
  // watermark, kept on purpose. The only watermark-free playing-era photo found (Transfermarkt
  // 184087) is a different face, and a current-day photo loses to a playing-era one in kit while
  // that exists. Identity was checked against a clean current photo of him, nose, brows and chin,
  // so this file is the right man. Settled: do not re-open. The mark is a launch-time item.
  // the 2026-12-14 morning pass: the first of the empty legends, each cut from a playing-era
  // photograph on Wikimedia Commons that is used on his own Wikipedia article
  "mk-1336": "rabah-madjer-porto.webp",
  "mk-1339": "lakhdar-belloumi-gcr-mascara.webp",
  "mk-1340": "majid-abdullah-al-nassr.webp",
  // the same morning, two of the European legends: both in kit, from photographs their own
  // Wikipedia articles carry
  "mk-1410": "johan-cruyff-ajax.webp",
  "mk-1414": "eusebio-benfica.webp",
  // the European block: Bergkamp from a 1989 portrait, Toure from a 2013 head-and-shoulders shot
  "mk-1436": "dennis-bergkamp-arsenal.webp",
  "mk-1432": "yaya-toure-manchester-city.webp",
  // Puskas at twenty on Ferencvaros's 1947 Mexico tour (Fortepan 135573), Nesta at Montreal in 2013
  "mk-1415": "puskas-real-madrid.webp",
  "mk-1442": "nesta-ac-milan.webp",
  "mk-1452": "khaled-el-ghandour-zamalek.webp",
  "mk-1338": "essam-el-hadary-al-ahly.webp",
  "mk-1359": "mohamed-nagy-gedo-al-ahly.webp",
  // Ahmed Shobair: his son Mostafa is the current Ahly keeper, so the name match is a trap. Pinned to
  // the playing-era file cut for the father.
  "mk-1463": "ahmed-shobair-al-ahly.webp",
  "mk-1395": "mohamed-elneny-arsenal.webp",

  // 2026-12-20: the world market writes the club as its display name ("Bayern Munich"), and the fallback key
  // in the word match does not slug it, so these cards were blank while their picture sat in public/players.
  // Each one below is the single file whose words carry his name and his club, so the pin is the match.
  // Held back on purpose: mk-1424 Raul (the file is Raul Asencio, the defender), mk-291 Xavi (the file is Xavi
  // Espart, a current youth player, not the 95 Icon card), mk-937 Shobeir (the father/son trap at Al Ahly) and
  // barcelona-15 Rodri (the file is Rodri Hernandez, who does not play for Barcelona).
  "paris-saint-germain-10": "vitinha-paris-saint-germain.webp",
  "sturm-graz-12": "jon-gorenc-stankovic-sturm-graz.webp",
  "mk-5": "jamal-musiala-bayern-munich.webp",
  "mk-6": "michael-olise-bayern-munich.webp",
  "mk-7": "pedri-barcelona.webp",
  "mk-8": "raphinha-barcelona.webp",
  "mk-16": "joshua-kimmich-bayern-munich.webp",
  "mk-18": "victor-osimhen-galatasaray.webp",
  "mk-67": "endrick-real-madrid.webp",
  "mk-74": "gavi-barcelona.webp",
  "mk-78": "koke-atletico-madrid.webp",
  "mk-82": "mikel-oyarzabal-real-sociedad.webp",
  "mk-88": "isco-real-betis.webp",
  "mk-89": "antony-real-betis.webp",
  "mk-91": "dayot-upamecano-bayern-munich.webp",
  "mk-93": "manuel-neuer-bayern-munich.webp",
  "mk-94": "serge-gnabry-bayern-munich.webp",
  "mk-95": "serhou-guirassy-borussia-dortmund.webp",
  "mk-96": "nico-schlotterbeck-borussia-dortmund.webp",
  "mk-97": "gregor-kobel-borussia-dortmund.webp",
  "mk-104": "deniz-undav-vfb-stuttgart.webp",
  "mk-107": "federico-dimarco-inter.webp",
  "mk-109": "mike-maignan-ac-milan.webp",
  "mk-110": "christian-pulisic-ac-milan.webp",
  "mk-113": "bremer-juventus.webp",
  "mk-115": "scott-mctominay-napoli.webp",
  "mk-117": "alessandro-buongiorno-napoli.webp",
  "mk-123": "desire-doue-paris-saint-germain.webp",
  "mk-125": "marquinhos-paris-saint-germain.webp",
  "mk-126": "warren-zaire-emery-paris-saint-germain.webp",
  "mk-149": "ricardo-pepi-psv.webp",
  "mk-151": "leroy-sane-galatasaray.webp",
  "mk-302": "adrien-rabiot-ac-milan.webp",
  "mk-531": "martin-odegaard-arsenal-2026-27-portrait-footylogos.webp",
  "mk-565": "djordje-petrovic-bournemouth-2026-27-portrait-footylogos.webp",
  "mk-575": "scott-bournemouth.webp",
  "mk-594": "yarmolyuk-brentford.webp",
  "mk-610": "costinha-brighton-and-hove-albion-2026-27-portrait-footylogos.webp",
  "mk-668": "loum-tchaouna-coventry-city-2026-27-portrait-footylogos.webp",
  "mk-683": "timber-crystal-palace.webp",
  "mk-717": "affengruber-fulham.webp",
  "mk-725": "iwobi-fulham.webp",
  "mk-727": "rowe-fulham.webp",
  "mk-731": "butland-hull-city.webp",
  "mk-735": "matazo-hull-city.webp",
  "mk-764": "jaka-bijol-leeds-united-2026-27-portrait-footylogos.webp",
  "mk-781": "alisson-becker-liverpool-2026-27-portrait-footylogos.webp",
  "mk-797": "mcconnell-liverpool.webp",
  "mk-820": "bouaddi-manchester-city.webp",
  "mk-908": "wilson-isidor-sunderland-2026-27-portrait-footylogos.webp",
  "mk-936": "shenawy-al-ahly.webp",
  "mk-957": "afsha-al-ahly.webp",
  "mk-958": "zizo-al-ahly.webp",
  "mk-970": "zalaka-pyramids.webp",
  "mk-974": "ewerton-pyramids.webp",

  // the file writes the name in another order, or without a letter the slug drops, so the word match cannot see it
  "mk-307": "alexander-s-rloth-atletico-madrid.webp",
  "mk-322": "min-jae-kim-bayern-munich.webp",
  "mk-355": "dakonam-djene-getafe.webp",
  "mk-417": "mikael-egill-ellertsson-genoa.webp",
  "mk-549": "pau-torres-aston-villa-2026-27-portrait-footylogos.webp",
  "mk-995": "adam-kayed-zamalek.webp",
  "mk-1142": "meschack-tshimanga-tp-mazembe.webp",

  // the six legends released on the night of 2026-12-29, each pinned to the file cut for him.
  // Sources: Mahmoud El-Gohary from Wikimedia Commons, "Mahmoud El Gohary (footballer).jpg", a 1959
  // playing-era portrait, public domain in Egypt and the United States; Nader El-Sayed from Commons,
  // the file named for him in Arabic script (the Commons search for his Latin name finds nothing),
  // CC BY 3.0, credited to FilGoal, a 2020 interview still and the only free-licensed picture of
  // him; Walid Soliman from his
  // Transfermarkt player portrait (id 72223), a press picture with no licence to the game, used on the
  // owner's instruction. The other three already wore the file cut for them: Ayman Younes, Emad
  // El-Nahhas (pinned above) and Ahmed Shobair (pinned above).
  "mk-1522": "mahmoud-el-gohary-al-ahly.webp",
  "mk-1523": "walid-soliman-al-ahly.webp",
  "mk-1524": "nader-el-sayed-al-ahly.webp",
  "mk-1459": "ayman-younes-zamalek.webp",
};

/** the picture of a player, or null when there is none */
/**
 * The clubs of the division below (lib/football/secondTier). Their squads are placeholders: the
 * club is real, the men are not, so no photograph may ever be handed to one of them. The name
 * match below finds a picture by the name in the file, and these names are ordinary Egyptian
 * names - a made-up Ahmed Hassan at Tanta would have worn a real man's face on his card.
 * A drawn portrait (components/PlayerPortrait) is the right answer for a player who is not a
 * person, so every one of them is answered here before the name match runs.
 */
export function photoOf(p: Pick<Player, "id">): string | null {
  /* the division below: only the men in secondTierPhotos wear a photograph; everyone else there
     keeps the drawn portrait, placeholders included */
  const own = secondTierPhoto(p.id);
  if (own) return PHOTO_DIR + own;
  if (isSecondTierPlayer(p.id)) return null;
  if (p.id in PINNED) {
    const file = PINNED[p.id];
    return file ? PHOTO_DIR + file : null;
  }
  if (!PHOTO_FILES.length) return null;
  if (!index) index = build();
  return index.get(p.id) ?? null;
}
