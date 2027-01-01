// @ts-nocheck
/**
 * The division below the Egyptian Premier League: دوري المحترفين (القسم الثاني أ), 2026-2027.
 *
 * Every league in the game is a fixed list of clubs (lib/football/leagueClubs). With nothing
 * underneath it that list never changed, so the same twenty clubs played every season and the
 * board's "stay up" could never mean anything. This is the division underneath: the clubs that
 * take the places of the ones that go down (the rules are in lib/football/divisions.ts).
 *
 * Only the Egyptian Premier League has a second division so far, because that is the league he
 * plays in. A league with no list here is unchanged by promotion: nobody goes down and nobody
 * comes up, and nothing about its seasons moves.
 *
 * THE CLUBS are the real twenty of the 2026-27 Egyptian Second Division A, with their real names,
 * cities and stadiums. The crests are the real club crests (public/club-logos/<id>.webp): eleven
 * of the twenty were fetched from the clubs' own public pages, and the nine that had no usable
 * crest (no file, a photograph, or a mark too small to read) are drawn as placeholders (public/club-logos/<id>.svg) until a real one is added -
 * replace the file and nothing else has to change.
 *
 * THE SQUADS of eleven of the twenty are the clubs' own current lists: every man, his shirt
 * number and his position come from the players page his club publishes (the Egyptian clubs
 * post them at <club site>/player-category/players/, read on 31 December 2026), and the ages
 * from the birth dates the same pages carry. docs/second-tier-squads.csv is that reading row by
 * row, with the club page each line came from, and tests/second-tier-squads.test.mjs fails if
 * this block and that file ever drift apart. The other nine are as they were: Ismaily's own site
 * lists a squad it still marks preliminary and gives no birth dates, El Mansoura publishes no
 * players page yet, El Sekka El Hadid's site answers 401, and the six clubs with no site at all
 * (Telecom Egypt, Tersana, Masar, Al Nasr, Team FC, Delta United) keep the game's estimates,
 * rated under the weakest Premier League squad (Canal, 58 average) so a promoted side has to
 * fight to stay up.
 *
 * A man the club's page does not list leaves the squad, and a man it lists arrives: the ids of
 * the men who stayed are the ids they already had, so a career holding one of them keeps him.
 * The men who arrived take the next free id of their club.
 *
 * Edit any line like any other squad; the header of egypt.ts says how.
 *
 * Line format: number name position nationality age rating #id
 * The #id token is required on every line: a catalog line that is not in the frozen ledger yet
 * must carry its own id (see lib/football/playerIds.ts), and these ids are in the ledger.
 */

export type SecondTierClub = {
  id: string;
  name: string;
  city: string;
  stadium: string;
  logo: string;
  colors: [string, string];
  /** the club's level, on the same scale as the league above it (see egyptRatings) */
  rating: number;
};

export const secondTier: Record<string, SecondTierClub[]> = {
  "egyptian-premier-league": [
    { id: "ismaily", name: "Ismaily", city: "Ismailia", stadium: "Ismailia Stadium", logo: "/club-logos/ismaily.webp", colors: ["#f2c200", "#0a7d3f"], rating: 58 },
    { id: "farco", name: "Farco", city: "Cairo", stadium: "Farco Stadium", logo: "/club-logos/farco.webp", colors: ["#0b5fa5", "#f5d400"], rating: 57 },
    { id: "el-mansoura", name: "El Mansoura", city: "Mansoura", stadium: "El Mansoura Stadium", logo: "/club-logos/el-mansoura.webp", colors: ["#1d4ea8", "#ffffff"], rating: 56 },
    { id: "proxy", name: "Proxy", city: "Cairo", stadium: "Proxy Stadium", logo: "/club-logos/proxy.svg", colors: ["#0f7a4a", "#ffffff"], rating: 56 },
    { id: "telecom-egypt", name: "Telecom Egypt", city: "Cairo", stadium: "Telecom Egypt Stadium", logo: "/club-logos/telecom-egypt.webp", colors: ["#7b1e3b", "#f2c14e"], rating: 56 },
    { id: "la-viena", name: "La Viena", city: "Cairo", stadium: "La Viena Stadium", logo: "/club-logos/la-viena.svg", colors: ["#3b2f6b", "#e0b64a"], rating: 55 },
    { id: "el-sekka-el-hadid", name: "El Sekka El Hadid", city: "Cairo", stadium: "El Sekka El Hadid Stadium", logo: "/club-logos/el-sekka-el-hadid.svg", colors: ["#2f6b2f", "#111111"], rating: 55 },
    { id: "tersana", name: "Tersana", city: "Giza", stadium: "Tersana Stadium", logo: "/club-logos/tersana.svg", colors: ["#c8102e", "#ffffff"], rating: 55 },
    { id: "el-entag-el-harby", name: "El Entag El Harby", city: "Cairo", stadium: "El Entag El Harby Stadium", logo: "/club-logos/el-entag-el-harby.webp", colors: ["#1d3f6e", "#c8a24a"], rating: 55 },
    { id: "el-dakhleya", name: "El Dakhleya", city: "Cairo", stadium: "El Dakhleya Stadium", logo: "/club-logos/el-dakhleya.webp", colors: ["#8a1c1c", "#f5f5f5"], rating: 54 },
    { id: "haras-el-hodoud", name: "Haras El Hodoud", city: "Alexandria", stadium: "Haras El Hodoud Stadium", logo: "/club-logos/haras-el-hodoud.webp", colors: ["#1b5e20", "#ffffff"], rating: 54 },
    { id: "masar", name: "Masar", city: "Cairo", stadium: "Masar Stadium", logo: "/club-logos/masar.svg", colors: ["#0f4c81", "#ffffff"], rating: 54 },
    { id: "baladeyet-el-mahalla", name: "Baladeyet El Mahalla", city: "El Mahalla El Kubra", stadium: "El Mahalla Stadium", logo: "/club-logos/baladeyet-el-mahalla.svg", colors: ["#0a5aa8", "#f5d400"], rating: 53 },
    { id: "al-nasr", name: "Al Nasr", city: "Cairo", stadium: "Al Nasr Stadium", logo: "/club-logos/al-nasr.webp", colors: ["#1f6f3f", "#ffffff"], rating: 53 },
    { id: "kahrabaa-ismailia", name: "Kahrabaa Ismailia", city: "Ismailia", stadium: "Kahrabaa Ismailia Stadium", logo: "/club-logos/kahrabaa-ismailia.webp", colors: ["#f2a900", "#111111"], rating: 53 },
    { id: "tanta", name: "Tanta", city: "Tanta", stadium: "Tanta Stadium", logo: "/club-logos/tanta.webp", colors: ["#0d6b4f", "#ffffff"], rating: 52 },
    { id: "dayrout", name: "Dayrout", city: "Asyut", stadium: "Dayrout Stadium", logo: "/club-logos/dayrout.webp", colors: ["#5b2c6f", "#f5f5f5"], rating: 52 },
    { id: "maleyat-kafr-el-zayat", name: "Maleyat Kafr El Zayat", city: "Kafr El Zayat", stadium: "Kafr El Zayat Stadium", logo: "/club-logos/maleyat-kafr-el-zayat.svg", colors: ["#1a7f7f", "#f5d400"], rating: 52 },
    { id: "team-fc", name: "Team FC", city: "Cairo", stadium: "Team FC Stadium", logo: "/club-logos/team-fc.svg", colors: ["#b3261e", "#ffffff"], rating: 51 },
    /* بلقاس سيتي, which the league lists under its new name Delta United (and which the press
       still calls Mega Sport); the id stays mega-sport so the twenty frozen player ids do not move */
    { id: "mega-sport", name: "Delta United", city: "Balqas", stadium: "Delta United Stadium", logo: "/club-logos/delta-united.svg", colors: ["#2b2b2b", "#f2c200"], rating: 51 },

  ],
};

/** The second division of a league, by its base id (a room id or a career slot included). */
export function secondTierOf(leagueId: string | null | undefined): SecondTierClub[] {
  const base = String(leagueId ?? "").split("~")[0];
  return secondTier[base] ?? [];
}

export const secondTierClub = (clubId: string | null | undefined): SecondTierClub | null =>
  Object.values(secondTier).flat().find((c) => c.id === clubId) ?? null;

/**
 * Is this a player of the division below? His club is the id prefix.
 *
 * Used by lib/football/playerPhotos: these squads are placeholders, so no photograph may be
 * handed to one of them by the name match - a made-up Ahmed Hassan must not wear a real man's
 * face. It lives here, next to the data, so the test can ask the same question the screen asks.
 */
export function isSecondTierPlayer(playerId: string): boolean {
  const cut = playerId.lastIndexOf("-");
  return cut > 0 && secondTierClub(playerId.slice(0, cut)) !== null;
}

/**
 * The players of the division below who have a real photograph: id -> file in public/players.
 *
 * Every one of them is a man his club lists among its current players and shows a picture of,
 * on the same players page the squad comes from (31 December 2026). A club that illustrates a
 * man with its own crest instead publishes no photograph of him, and he keeps the drawn
 * portrait; so does everyone in the nine clubs that publish no players page. Nobody else in this
 * division gets one: the squads here are the clubs' real men where a source exists and
 * placeholders where none does, and a name match must never hand a stranger's face to either.
 * The drawn portrait is the answer for everyone outside this map.
 */
export const secondTierPhotos: Record<string, string> = {
  "tanta-28": "mohamed-el-wakil-weka-tanta.webp",
  "tanta-26": "karim-osama-tanta.webp",
  "tanta-25": "ahmed-fawzi-tanta.webp",
  "tanta-29": "mohamed-mohsen-shika-tanta.webp",
  "tanta-30": "galal-el-sharkawy-tanta.webp",
  "tanta-32": "walid-ateya-tanta.webp",
  "tanta-33": "mohamed-el-attar-tanta.webp",
  "tanta-34": "said-hany-tanta.webp",
  "tanta-35": "islam-gamal-tanta.webp",
  "tanta-37": "kouria-alain-serge-tanta.webp",
  "tanta-38": "ahmed-el-sayed-tanta.webp",
  "tanta-17": "sherif-el-feki-tanta.webp",
  "tanta-16": "ahmed-el-hanafy-tanta.webp",
  "tanta-39": "hossam-ghali-tanta.webp",
  "tanta-10": "mohamed-aboul-ela-tanta.webp",
  "tanta-14": "hassoun-mohamed-tanta.webp",
  "tanta-42": "zaghloul-mohamed-tanta.webp",
  "tanta-43": "fares-tarek-tanta.webp",
  "tanta-44": "hesham-raafat-tanta.webp",
  "tanta-45": "abdelrahman-abdel-nabi-tanta.webp",
  "tanta-7": "mido-hossam-tanta.webp",
  "tanta-46": "taha-ibrahim-tanta.webp",
  "tanta-3": "taher-ramadan-tanta.webp",
  "tanta-47": "mahmoud-abdelmonsef-tanta.webp",
  "farco-30": "mahmoud-farhat-farco.webp",
  "farco-36": "ali-yasser-farco.webp",
  "farco-31": "aliou-ndiay-farco.webp",
  "farco-29": "karim-el-tayeb-farco.webp",
  "farco-26": "mohab-yasser-farco.webp",
  "farco-24": "hassan-yassin-farco.webp",
  "farco-38": "walid-mostafa-farco.webp",
  "farco-20": "mazen-adel-farco.webp",
  "farco-39": "mohamed-ezz-farco.webp",
  "farco-22": "ahmed-el-bahrawi-farco.webp",
  "farco-40": "mohamed-fakhry-farco.webp",
  "farco-41": "halimo-farco.webp",
  "farco-43": "yassin-el-mallah-farco.webp",
  "farco-14": "camacho-farco.webp",
  "farco-13": "mohamed-gaber-farco.webp",
  "farco-49": "moaz-ahmed-farco.webp",
  "farco-10": "islam-el-mizzayn-farco.webp",
  "farco-51": "mohamed-shika-farco.webp",
  "baladeyet-el-mahalla-24": "ahmed-el-shami-baladiyat.webp",
  "baladeyet-el-mahalla-25": "adnan-othman-baladiyat.webp",
  "baladeyet-el-mahalla-31": "mohamed-felix-baladiyat.webp",
  "baladeyet-el-mahalla-16": "mohamed-el-sabahi-baladiyat.webp",
  "baladeyet-el-mahalla-12": "ibrahim-sheta-baladiyat.webp",
  "baladeyet-el-mahalla-34": "islam-marzouk-baladiyat.webp",
  "baladeyet-el-mahalla-35": "ziad-tarek-baladiyat.webp",
  "baladeyet-el-mahalla-39": "hossam-hassan-baladiyat.webp",
  "baladeyet-el-mahalla-8": "mohamed-awad-baladiyat.webp",
  "baladeyet-el-mahalla-5": "mohamed-tarek-baladiyat.webp",
  "baladeyet-el-mahalla-44": "ahmed-fawzy-baladiyat.webp",
  "baladeyet-el-mahalla-45": "ahmed-shawky-baladiyat.webp",
  "baladeyet-el-mahalla-46": "mahmoud-yasser-el-almany-baladiyat.webp",
  "el-dakhleya-33": "ahmed-wael-dakhleya.webp",
  "el-dakhleya-10": "shokoko-dakhleya.webp",
  "el-dakhleya-8": "zizo-dakhleya.webp",
  "el-dakhleya-5": "mekky-dakhleya.webp",
  "el-entag-el-harby-25": "mostafa-dahy-entag.webp",
  "el-entag-el-harby-20": "mahmoud-ragab-entag.webp",
  "el-entag-el-harby-28": "alaa-shaaban-entag.webp",
  "el-entag-el-harby-29": "medhat-faosaa-entag.webp",
  "el-entag-el-harby-15": "onyema-henry-entag.webp",
  "el-entag-el-harby-34": "osama-el-liby-entag.webp",
  "el-entag-el-harby-35": "mohamed-ayman-entag.webp",
  "el-entag-el-harby-7": "moamen-atef-entag.webp",
  "el-entag-el-harby-37": "fahd-aboul-fetouh-entag.webp",
  "haras-el-hodoud-35": "amr-gamal-haras.webp",
  "haras-el-hodoud-36": "mohamed-hamdy-zaki-haras.webp",
  "haras-el-hodoud-18": "youssef-marie-haras.webp",
  "haras-el-hodoud-44": "mohamed-ashraf-rouqa-haras.webp",
  "haras-el-hodoud-49": "moataz-mohamed-haras.webp",
  "haras-el-hodoud-51": "mahmoud-el-zanfaly-haras.webp",
  "kahrabaa-ismailia-33": "omar-el-said-kahrabaa.webp",
  "kahrabaa-ismailia-34": "ali-soliman-kahrabaa.webp",
  "kahrabaa-ismailia-35": "mohamed-shika-kahrabaa.webp",
  "kahrabaa-ismailia-37": "mohamed-farouk-kahrabaa.webp",
  "kahrabaa-ismailia-26": "abdallah-maradona-kahrabaa.webp",
  "kahrabaa-ismailia-38": "mohamed-said-zika-kahrabaa.webp",
  "kahrabaa-ismailia-23": "abdelrahman-boda-kahrabaa.webp",
  "kahrabaa-ismailia-21": "islam-abdelnaim-kahrabaa.webp",
  "kahrabaa-ismailia-18": "youssef-galal-kahrabaa.webp",
  "kahrabaa-ismailia-40": "maged-hany-kahrabaa.webp",
  "kahrabaa-ismailia-41": "mohamed-el-darf-kahrabaa.webp",
  "kahrabaa-ismailia-42": "seif-el-agouz-kahrabaa.webp",
  "kahrabaa-ismailia-44": "ahmed-hamzawy-kahrabaa.webp",
  "kahrabaa-ismailia-45": "abdel-fattah-sheta-kahrabaa.webp",
  "kahrabaa-ismailia-46": "hassan-el-shazly-kahrabaa.webp",
  "kahrabaa-ismailia-13": "mostafa-koshari-kahrabaa.webp",
  "kahrabaa-ismailia-47": "karim-yehia-kahrabaa.webp",
  "kahrabaa-ismailia-9": "essam-el-fayoumi-kahrabaa.webp",
  "kahrabaa-ismailia-49": "mohamed-osama-kahrabaa.webp",
  "kahrabaa-ismailia-4": "ibrahim-awad-kahrabaa.webp",
  "kahrabaa-ismailia-5": "mohamed-medhat-kahrabaa.webp",
  "kahrabaa-ismailia-50": "seif-el-khashab-kahrabaa.webp",
  "kahrabaa-ismailia-1": "farag-shawky-kahrabaa.webp",
  "kahrabaa-ismailia-52": "ali-el-gabry-kahrabaa.webp",
  "kahrabaa-ismailia-0": "mohamed-hagras-kahrabaa.webp",
  "la-viena-22": "adel-nour-laviena.webp",
  "la-viena-24": "shi-corrence-bodny-laviena.webp",
  "la-viena-25": "asem-mohamed-laviena.webp",
  "la-viena-21": "hawal-adedamola-laviena.webp",
  "la-viena-28": "yehia-yasser-laviena.webp",
  "la-viena-18": "abdelrahman-mostafa-laviena.webp",
  "la-viena-33": "michael-ejemba-laviena.webp",
  "la-viena-36": "said-el-wansh-laviena.webp",
  "la-viena-37": "karim-omar-maradona-laviena.webp",
  "la-viena-6": "hazem-khaled-laviena.webp",
  "la-viena-38": "islam-salama-laviena.webp",
  "la-viena-3": "karim-alaa-laviena.webp",
  "la-viena-40": "moussa-mohamed-abdel-sadek-laviena.webp",
  "la-viena-42": "youssef-ahmed-sefina-laviena.webp",
  "la-viena-43": "mahmoud-el-sayed-laviena.webp",
  "maleyat-kafr-el-zayat-18": "ahmed-abou-egela-maleyat.webp",
  "maleyat-kafr-el-zayat-22": "mannan-mudasiru-maleyat.webp",
  "maleyat-kafr-el-zayat-25": "mohamed-samara-maleyat.webp",
  "maleyat-kafr-el-zayat-17": "mahmoud-salah-maleyat.webp",
  "maleyat-kafr-el-zayat-26": "mohamed-abdallah-maleyat.webp",
  "maleyat-kafr-el-zayat-15": "mahmoud-sotohi-maleyat.webp",
  "maleyat-kafr-el-zayat-13": "hassan-tarek-maleyat.webp",
  "maleyat-kafr-el-zayat-9": "ahmed-afifi-maleyat.webp",
  "maleyat-kafr-el-zayat-29": "alaa-el-badry-maleyat.webp",
  "maleyat-kafr-el-zayat-31": "nasser-el-bohy-maleyat.webp",
  "maleyat-kafr-el-zayat-32": "soliman-khaled-maleyat.webp",
  "maleyat-kafr-el-zayat-0": "mahmoud-hamdi-maleyat.webp",
  "proxy-17": "amr-marei-proxy.webp",
  "proxy-21": "kamel-kaporia-proxy.webp",
  "proxy-12": "allassane-doumbia-proxy.webp",
  "proxy-23": "abdelrahman-shehata-proxy.webp",
  "proxy-10": "mohamed-yousri-proxy.webp",
  "proxy-9": "karim-essam-proxy.webp",
  "proxy-14": "hassan-mousa-proxy.webp",
  "proxy-26": "amr-barakat-proxy.webp",
  "proxy-29": "mostafa-kajo-proxy.webp",
  "proxy-2": "ahmed-emad-proxy.webp",
  "proxy-34": "mostafa-el-safty-proxy.webp",
  "proxy-35": "ahmed-hussein-proxy.webp",
  "proxy-36": "mohamed-haidar-proxy.webp",
  "proxy-0": "beltagy-samir-proxy.webp",
  "dayrout-28": "mohamed-essam-dayrout.webp",
  "dayrout-32": "ali-mahran-dayrout.webp",
  "dayrout-39": "ahmed-omar-dayrout.webp",
};

/** The photograph of a player of the division below, or null when he keeps the drawn portrait. */
export function secondTierPhoto(id: string): string | null {
  return secondTierPhotos[id] ?? null;
}

/** The squads of the clubs above, parsed with every other squad (see lib/football/squads). */
export const secondTierRaw: Record<string, string> = {
  "tanta": `
10 Mohamed_El_Wakil_Weka MF EG 24 54 #tanta-28
7 Karim_Osama FW EG 30 52 #tanta-26
18 Ahmed_Fawzi FW EG 27 53 #tanta-25
11 Mohamed_Mohsen_Shika FW EG 24 52 #tanta-29
9 Galal_El_Sharkawy FW EG 30 52 #tanta-30
- Ahmed_Rashed FW EG 32 52 #tanta-31
- Walid_Ateya FW EG 28 52 #tanta-32
27 Mohamed_El_Attar FW EG 28 52 #tanta-33
25 Said_Hany FW EG 24 52 #tanta-34
10 Islam_Gamal FW EG 32 52 #tanta-35
99 Abdallah_El_Dah FW EG 24 52 #tanta-36
- Kouria_Alain_Serge FW CI 24 52 #tanta-37
19 Ahmed_El_Sayed MF EG 27 54 #tanta-38
66 Sherif_El_Feki MF EG 20 54 #tanta-17
77 Ahmed_El_Hanafy MF EG 20 55 #tanta-16
33 Shehab_Fathi MF EG 25 54 #tanta-13
14 Hossam_Ghali MF EG 33 54 #tanta-39
34 Abdelrahman_Mano MF EG 27 54 #tanta-40
- Hagag_Oweis MF EG 30 54 #tanta-41
32 Mohamed_Aboul-Ela MF EG 23 52 #tanta-10
3 Hassoun_Mohamed MF EG 26 53 #tanta-14
20 Zaghloul_Mohamed DF EG 24 52 #tanta-42
30 Fares_Tarek DF EG 26 52 #tanta-43
26 Hesham_Raafat DF EG 31 52 #tanta-44
- Abdelrahman_Abdel_Nabi DF EG 28 52 #tanta-45
6 Ahmed_El_Kohy DF EG 27 54 #tanta-8
5 Mido_Hossam DF EG 26 51 #tanta-7
22 Taha_Ibrahim DF EG 36 52 #tanta-46
1 Taher_Ramadan GK EG 25 53 #tanta-3
16 Mostafa_El_Koumy GK EG 25 55 #tanta-1
13 Mahmoud_Abdelmonsef GK EG 29 55 #tanta-47
`,
  "farco": `
9 Mahmoud_Farhat FW EG 23 52 #farco-30
90 Shawky_El_Danin FW EG 20 52 #farco-35
99 Ali_Yasser FW EG 23 52 #farco-36
32 Aliou_Ndiay FW SN 27 51 #farco-31
66 Moamen_Khaled FW EG 18 54 #farco-32
77 Ramez_Medhat FW EG 27 53 #farco-33
7 Karim_El_Tayeb FW EG 27 53 #farco-29
47 Seif_Eldin_Rafik FW EG 21 51 #farco-27
10 Mohab_Yasser FW EG 29 52 #farco-26
12 Hassan_Yassin MF EG 30 55 #farco-24
15 Mostafa_Tarek MF EG 25 54 #farco-37
34 Abdallah_Mohamed MF EG 23 54 #farco-25
11 Walid_Mostafa MF EG 23 54 #farco-38
19 Ahmed_Shaaban MF EG 27 52 #farco-23
23 Mohamed_Sayed MF EG 23 54 #farco-21
14 Mazen_Adel MF EG 23 55 #farco-20
22 Mohamed_Ezz MF EG 23 54 #farco-39
24 Ahmed_El_Bahrawi MF EG 37 53 #farco-22
4 Mohamed_Fakhry MF EG 27 54 #farco-40
39 Youssef_Galal MF EG 21 53 #farco-18
57 Hossam_Reda MF EG 21 52 #farco-19
20 Halimo MF EG 31 54 #farco-41
5 Abdelrahman_Ashry MF EG 25 54 #farco-42
8 Hussein_Hosny MF EG 26 54 #farco-17
13 Yassin_El_Mallah MF EG 22 54 #farco-43
70 Fathy_Mohamed DF EG 21 52 #farco-44
18 Camacho DF ENG 28 52 #farco-14
17 Mohamed_Gaber DF EG 36 53 #farco-13
21 Azmi_Goma DF TN 28 52 #farco-45
6 Gaber_Kamel DF EG 30 52 #farco-46
2 Ahmed_Refai DF EG 23 53 #farco-9
74 Mohamed_Hussein DF EG 22 52 #farco-47
44 Abdelrahman_Rashdan DF EG 23 52 #farco-48
31 Moaz_Ahmed DF EG 23 52 #farco-49
28 Islam_El_Mizzayn DF EG 25 52 #farco-10
33 Babacar_Ndiay DF SN 22 52 #farco-50
1 Fares_El_Sayed GK EG 25 56 #farco-0
52 Ahmed_Daador GK EG 31 54 #farco-2
16 Mohamed_Nadim GK EG 25 55 #farco-1
25 Mohamed_Shika GK EG 33 54 #farco-51
`,
  "baladeyet-el-mahalla": `
9 Ahmed_El_Shami FW EG 26 52 #baladeyet-el-mahalla-24
66 Obakimi_Joshua FW NG 20 52 #baladeyet-el-mahalla-22
32 Adnan_Othman FW EG 22 52 #baladeyet-el-mahalla-25
20 Mohamed_Ragab_Riaho FW EG 24 52 #baladeyet-el-mahalla-26
40 Sadik_Mohamed FW NG 24 52 #baladeyet-el-mahalla-27
11 Emad_El_Sawaf FW EG 24 52 #baladeyet-el-mahalla-28
35 Emmanuel_Edjil FW NG 24 52 #baladeyet-el-mahalla-29
21 Saad_Saleh FW EG 26 52 #baladeyet-el-mahalla-30
25 Mohamed_Felix FW EG 24 52 #baladeyet-el-mahalla-31
12 Mohamed_Khaled FW EG 29 53 #baladeyet-el-mahalla-17
10 Mohamed_El_Sabahi MF EG 32 55 #baladeyet-el-mahalla-16
22 Ali_Oscar MF EG 24 54 #baladeyet-el-mahalla-32
29 Moses_Candidos MF NG 24 54 #baladeyet-el-mahalla-33
17 Ibrahim_Sheta MF EG 24 55 #baladeyet-el-mahalla-12
14 Islam_Marzouk MF EG 29 54 #baladeyet-el-mahalla-34
18 Ziad_Tarek MF EG 24 54 #baladeyet-el-mahalla-35
6 Moamen_Ibrahim MF EG 35 54 #baladeyet-el-mahalla-36
8 Ahmed_El_Tayeb MF EG 22 54 #baladeyet-el-mahalla-13
28 Belal_Gamal MF EG 36 52 #baladeyet-el-mahalla-6
2 Karim_Raafat DF EG 29 52 #baladeyet-el-mahalla-37
2 Mohamed_Khatar DF EG 25 52 #baladeyet-el-mahalla-38
24 Hossam_Hassan DF EG 34 52 #baladeyet-el-mahalla-39
32 Mohamed_Aboul-Ela DF EG 23 52 #baladeyet-el-mahalla-40
3 Mahmoud_Alaa DF EG 28 52 #baladeyet-el-mahalla-41
26 Ahmed_Salah DF EG 30 52 #baladeyet-el-mahalla-42
4 Mohamed_Awad DF EG 28 54 #baladeyet-el-mahalla-8
33 Moamen_Abdel_Rabbo DF EG 26 52 #baladeyet-el-mahalla-43
15 Mohamed_Tarek DF EG 24 53 #baladeyet-el-mahalla-5
5 Ahmed_Fawzy DF EG 24 52 #baladeyet-el-mahalla-44
77 Mohamed_Nabih DF EG 18 51 #baladeyet-el-mahalla-7
- Ahmed_Abbas DF EG 29 54 #baladeyet-el-mahalla-2
31 Ahmed_Shawky GK EG 31 55 #baladeyet-el-mahalla-45
23 Mahmoud_Yasser_El_Almany GK EG 24 55 #baladeyet-el-mahalla-46
16 Mohamed_Fawzy GK EG 33 55 #baladeyet-el-mahalla-47
`,
  "el-dakhleya": `
25 Ahmed_Wael FW EG 22 52 #el-dakhleya-33
- Mohamed_El_Araby FW EG 29 51 #el-dakhleya-31
9 Ali_Amr FW EG 24 52 #el-dakhleya-34
- Mahmoud_El_Alamy FW EG 25 53 #el-dakhleya-29
- Mohamed_Shahin FW EG 34 52 #el-dakhleya-35
- Mohamed_Shika FW EG 33 52 #el-dakhleya-36
4 Abdelnaser_Mohamed FW EG 30 51 #el-dakhleya-27
- Mahmoud_Kashlat FW EG 32 53 #el-dakhleya-25
20 Hossam_Hassan FW EG 25 51 #el-dakhleya-23
19 Allan_Kyambadde MF UG 30 55 #el-dakhleya-20
29 Ali_Wafik MF EG 22 52 #el-dakhleya-19
23 Mohamed_Samir MF EG 24 53 #el-dakhleya-18
- Yassin_Hesham MF EG 20 55 #el-dakhleya-16
8 Mostafa_Hesham MF EG 30 52 #el-dakhleya-15
27 Abdelrahman_Ramadan MF EG 26 54 #el-dakhleya-37
15 Amédée_Bangelier_Mouanda MF GA 34 53 #el-dakhleya-14
- El_Amir_Hossam MF EG 29 54 #el-dakhleya-38
14 Mohamed_Rizk MF EG 33 54 #el-dakhleya-13
24 Mahmoud_Sakr DF EG 32 53 #el-dakhleya-39
- Nader_Ramadan DF EG 36 51 #el-dakhleya-11
12 Shokoko DF EG 25 52 #el-dakhleya-10
7 Zizo DF EG 32 54 #el-dakhleya-8
5 Mohamed_Samy_Kalosha DF EG 28 53 #el-dakhleya-40
3 Metwaly_Hafez DF EG 31 52 #el-dakhleya-6
26 Mekky DF EG 26 53 #el-dakhleya-5
- Abdo_Smeida DF EG 23 53 #el-dakhleya-41
28 Omar_Wael GK EG 23 53 #el-dakhleya-3
13 Ahmed_El_Saadani GK EG 34 54 #el-dakhleya-42
1 Masaad_Awad GK EG 33 54 #el-dakhleya-43
`,
  "el-entag-el-harby": `
66 Khaled_Rabia FW EG 21 52 #el-entag-el-harby-23
9 Akram_Abdel_Rabbo FW EG 31 52 #el-entag-el-harby-24
- Fadel_Sherif FW EG 24 52 #el-entag-el-harby-22
18 Mostafa_Dahy FW EG 28 52 #el-entag-el-harby-25
7 Mahmoud_Ragab FW EG 26 54 #el-entag-el-harby-20
- Karim_Mamdouh FW EG 33 52 #el-entag-el-harby-26
10 Youssef_Ali FW EG 27 52 #el-entag-el-harby-27
30 Alaa_Shaaban FW EG 26 52 #el-entag-el-harby-28
22 Medhat_Faosaa MF EG 29 54 #el-entag-el-harby-29
8 Walid_Adel MF EG 34 54 #el-entag-el-harby-30
27 Mohamed_El_Fayoumi MF EG 28 54 #el-entag-el-harby-31
17 Onyema_Henry MF NG 22 52 #el-entag-el-harby-15
- Khaled_El_Akhmimy MF EG 30 54 #el-entag-el-harby-32
- Mohamed_Hegazi MF EG 26 54 #el-entag-el-harby-13
14 Abdelrahman_Rezk_El_Lembi MF EG 27 54 #el-entag-el-harby-33
6 Mostafa_Abdelrasoul MF EG 28 55 #el-entag-el-harby-12
- Mahmoud_Abdelnabi MF EG 31 52 #el-entag-el-harby-11
2 Ahmed_Saad DF EG 23 52 #el-entag-el-harby-10
- Shaker_Ashraf DF EG 27 53 #el-entag-el-harby-9
24 Osama_El_Liby DF EG 30 52 #el-entag-el-harby-34
19 Mohamed_Ayman DF EG 23 52 #el-entag-el-harby-35
21 Moamen_Atef DF EG 28 51 #el-entag-el-harby-7
3 Abdallah_Adel DF EG 27 52 #el-entag-el-harby-6
20 Mohamed_Hossam DF EG 28 51 #el-entag-el-harby-3
12 Abdallah_Mahmoud DF EG 29 52 #el-entag-el-harby-2
5 Mostafa_Abdelwahab DF EG 31 52 #el-entag-el-harby-36
4 Fahd_Aboul-Fetouh DF EG 30 52 #el-entag-el-harby-37
- Karim_Yakan DF EG 34 52 #el-entag-el-harby-38
16 Maher_Ibrahim GK EG 26 56 #el-entag-el-harby-39
1 Ahmed_Abdelfattah GK EG 30 56 #el-entag-el-harby-0
`,
  "haras-el-hodoud": `
9 Amr_Gamal FW EG 35 52 #haras-el-hodoud-35
- Moses_Gyabaah_Twum FW GH 24 53 #haras-el-hodoud-33
99 Mohamed_Hamdy_Zaki FW EG 35 52 #haras-el-hodoud-36
29 Mohamed_El_Negely FW EG 26 54 #haras-el-hodoud-32
90 Ahmed_Nayel FW EG 21 52 #haras-el-hodoud-30
72 Ziad_Tarek FW EG 26 52 #haras-el-hodoud-37
40 Emmanuel_Damilola FW NG 21 53 #haras-el-hodoud-29
21 Mohab_Yasser FW EG 29 52 #haras-el-hodoud-38
19 Ahmed_El_Sheikh FW EG 36 52 #haras-el-hodoud-39
25 Ismail_Ashraf FW EG 27 52 #haras-el-hodoud-40
- Aziz_Abid FW TN 23 52 #haras-el-hodoud-26
11 Mohamed_Mostafa MF EG 24 54 #haras-el-hodoud-25
- Mohamed_Ashraf_Marazik MF EG 20 54 #haras-el-hodoud-41
12 Mohamed_Bayoumi MF EG 26 53 #haras-el-hodoud-22
74 Mahmoud_Oka MF EG 23 54 #haras-el-hodoud-42
22 Omar_Saviola MF EG 32 55 #haras-el-hodoud-20
6 Mohamed_Magli MF EG 30 54 #haras-el-hodoud-21
- Ikenna_Cooper MF NG 24 54 #haras-el-hodoud-17
8 Youssef_Marie MF EG 27 53 #haras-el-hodoud-18
20 Emeka_Christian_Eze MF NG 34 54 #haras-el-hodoud-43
14 Mohamed_Ashraf_Rouqa MF EG 33 54 #haras-el-hodoud-44
55 Mohamed_Hassan DF EG 21 52 #haras-el-hodoud-14
17 Mohamed_El_Deghemy DF EG 33 53 #haras-el-hodoud-45
3 Mahmoud_El_Badry DF EG 27 53 #haras-el-hodoud-46
10 Fawzy_El_Hanawy DF EG 28 53 #haras-el-hodoud-47
44 Youssef_Sabra DF EG 23 53 #haras-el-hodoud-5
45 Kouassi_Kouadja DF CI 31 54 #haras-el-hodoud-4
24 Moamen_Awad DF EG 25 53 #haras-el-hodoud-48
33 Moataz_Mohamed DF EG 21 53 #haras-el-hodoud-49
4 Islam_Abou_Salima DF EG 33 53 #haras-el-hodoud-50
5 Ibrahim_Abdelhakim DF EG 23 51 #haras-el-hodoud-7
16 Adham_Seha GK EG 23 53 #haras-el-hodoud-3
1 Ayman_Ragab GK EG 29 56 #haras-el-hodoud-0
13 Amr_Shaaban GK EG 33 55 #haras-el-hodoud-1
18 Mahmoud_El_Zanfaly GK EG 34 54 #haras-el-hodoud-51
`,
  "kahrabaa-ismailia": `
11 Omar_El_Said FW EG 36 53 #kahrabaa-ismailia-33
13 Ali_Soliman FW ER 26 53 #kahrabaa-ismailia-34
29 Mohamed_Shika FW EG 29 53 #kahrabaa-ismailia-35
24 Karim_Mamdouh FW EG 33 53 #kahrabaa-ismailia-36
14 Mohamed_Farouk FW EG 28 53 #kahrabaa-ismailia-37
10 Abdallah_Maradona FW EG 24 52 #kahrabaa-ismailia-26
25 Mohamed_Said_Zika FW EG 26 53 #kahrabaa-ismailia-38
44 Abdelrahman_Boda MF EG 20 52 #kahrabaa-ismailia-23
21 Mohamed_Hamdi MF EG 23 53 #kahrabaa-ismailia-22
18 Islam_Abdelnaim MF EG 34 54 #kahrabaa-ismailia-21
45 Jordan_Agwa_Nkengafac MF CM 21 53 #kahrabaa-ismailia-39
19 Youssef_Galal MF EG 24 53 #kahrabaa-ismailia-18
15 Maged_Hany MF EG 23 53 #kahrabaa-ismailia-40
26 Mohamed_El_Darf MF EG 27 53 #kahrabaa-ismailia-41
20 Seif_El_Agouz MF EG 25 53 #kahrabaa-ismailia-42
6 Mamadou_Sila MF GN 23 53 #kahrabaa-ismailia-43
8 Ahmed_Hamzawy MF EG 30 53 #kahrabaa-ismailia-44
22 Abdel_Fattah_Sheta MF EG 24 53 #kahrabaa-ismailia-45
30 Hassan_El_Shazly DF EG 31 52 #kahrabaa-ismailia-46
7 Mostafa_Koshari DF EG 32 53 #kahrabaa-ismailia-13
2 Karim_Yehia DF EG 28 52 #kahrabaa-ismailia-47
12 Mohamed_Said DF EG 33 52 #kahrabaa-ismailia-48
3 Essam_El_Fayoumi DF EG 33 53 #kahrabaa-ismailia-9
33 Mohamed_Abdelmonem DF EG 22 52 #kahrabaa-ismailia-14
35 Mohamed_Osama DF EG 24 52 #kahrabaa-ismailia-49
4 Ibrahim_Awad DF EG 30 54 #kahrabaa-ismailia-4
66 Mohamed_Medhat DF EG 20 53 #kahrabaa-ismailia-5
5 Seif_El_Khashab DF EG 28 52 #kahrabaa-ismailia-50
28 Mohamed_Yassin_Abou_Zaraa DF MA 30 52 #kahrabaa-ismailia-51
23 Farag_Shawky GK EG 29 55 #kahrabaa-ismailia-1
31 Ali_El_Gabry GK EG 25 55 #kahrabaa-ismailia-52
16 Mohamed_Hagras GK EG 29 56 #kahrabaa-ismailia-0
`,
  "la-viena": `
9 Adel_Nour FW EG 24 53 #la-viena-22
15 Mohamed_Sameh FW EG 23 53 #la-viena-23
20 Shi_Corrence_Bodny FW CM 24 53 #la-viena-24
17 Asem_Mohamed FW EG 24 53 #la-viena-25
27 Mohamed_Gebril_Afrato FW EG 24 53 #la-viena-26
21 Abdelrahman_Bogy FW EG 27 53 #la-viena-27
41 Hawal_Adedamola FW NG 23 53 #la-viena-21
22 Yehia_Yasser FW EG 24 53 #la-viena-28
7 Youssef_Fouad FW EG 27 53 #la-viena-29
25 Abdelrahman_Mostafa FW EG 28 52 #la-viena-18
- Amar_Shehata FW EG 29 51 #la-viena-15
19 Shiko_Moareb MF EG 26 54 #la-viena-30
10 Hussein_Wafik MF EG 24 54 #la-viena-31
8 Omar_Barakat MF EG 26 54 #la-viena-32
42 Michael_Ejemba MF CM 21 54 #la-viena-33
40 Mohamed_Oweis MF EG 22 54 #la-viena-34
- Wilfred_Tyokio MF CM 21 54 #la-viena-35
14 Said_El_Wansh MF EG 25 54 #la-viena-36
- Awad_Fathi DF EG 21 54 #la-viena-8
11 Karim_Omar_Maradona DF EG 23 52 #la-viena-37
13 Hazem_Khaled DF EG 26 52 #la-viena-6
24 Islam_Salama DF EG 24 52 #la-viena-38
2 Karim_Alaa DF EG 27 51 #la-viena-3
12 Marwan_El_Nagar DF EG 29 52 #la-viena-39
33 Moussa_Mohamed_Abdel_Sadek DF EG 24 52 #la-viena-40
26 Abdallah_Ebady DF EG 24 52 #la-viena-41
4 Youssef_Ahmed_Sefina DF EG 24 52 #la-viena-42
29 Mahmoud_El_Sayed GK EG 24 55 #la-viena-43
31 Mohamed_Ayman GK EG 24 55 #la-viena-44
16 Kameni GK EG 35 54 #la-viena-2
- Mostafa_Abdelsatar GK EG 34 56 #la-viena-0
`,
  "maleyat-kafr-el-zayat": `
9 Ahmed_Abou-Egela FW EG 26 52 #maleyat-kafr-el-zayat-18
27 Mannan_Mudasiru FW GH 31 52 #maleyat-kafr-el-zayat-22
- Samuel_Amoto FW GH 30 53 #maleyat-kafr-el-zayat-21
- Mohamed_Samara FW EG 31 52 #maleyat-kafr-el-zayat-25
- Mahmoud_Salah FW EG 32 53 #maleyat-kafr-el-zayat-17
- Mohamed_Abdallah FW EG 24 52 #maleyat-kafr-el-zayat-26
27 Mahmoud_Sotohi FW EG 23 51 #maleyat-kafr-el-zayat-15
5 Hassan_Tarek MF EG 31 54 #maleyat-kafr-el-zayat-13
- Mohamed_Fawzy MF EG 33 54 #maleyat-kafr-el-zayat-27
- Ahmed_Afifi MF EG 33 54 #maleyat-kafr-el-zayat-9
- Abdallah_El_Rwainy MF EG 31 54 #maleyat-kafr-el-zayat-28
- Alaa_El_Badry MF EG 33 54 #maleyat-kafr-el-zayat-29
12 Mohamed_El_Shazly DF EG 37 52 #maleyat-kafr-el-zayat-30
22 Nasser_El_Bohy DF EG 31 52 #maleyat-kafr-el-zayat-31
- Ahmed_Riyad DF EG 37 52 #maleyat-kafr-el-zayat-6
- Hesham_Yehia DF EG 28 53 #maleyat-kafr-el-zayat-5
17 Basem_Adel DF EG 33 54 #maleyat-kafr-el-zayat-4
- Soliman_Khaled DF EG 26 52 #maleyat-kafr-el-zayat-32
- Sadek_Ahmed_Sadek DF EG 43 52 #maleyat-kafr-el-zayat-33
1 Mahmoud_Hamdi GK EG 31 56 #maleyat-kafr-el-zayat-0
13 Mohamed_El_Bashbishy GK EG 33 56 #maleyat-kafr-el-zayat-34
`,
  "proxy": `
32 Mohamed_Hamoudi FW EG 25 52 #proxy-18
9 Hossam_Barakat FW EG 24 53 #proxy-19
- Mohamed_Bahnasy FW EG 20 53 #proxy-20
18 Amr_Marei FW EG 34 53 #proxy-17
10 Kamel_Kaporia FW EG 29 53 #proxy-21
15 Ahmed_Abdel_Razek FW EG 32 53 #proxy-22
23 Allassane_Doumbia FW CI 24 54 #proxy-12
11 Abdelrahman_Shehata FW EG 24 53 #proxy-23
7 Ammar_Sharaf_Eldin FW EG 31 53 #proxy-24
14 Mohamed_Yousri MF EG 33 53 #proxy-10
25 Karim_Essam MF EG 23 54 #proxy-9
22 Mostafa_Osama MF EG 24 54 #proxy-25
8 Hassan_Mousa FW EG 26 52 #proxy-14
17 Amr_Barakat MF EG 35 54 #proxy-26
20 Essam_Sobhy MF EG 38 51 #proxy-7
30 Mohamed_El_Karta MF EG 24 54 #proxy-27
24 Mohamed_Kamal MF EG 25 54 #proxy-28
3 Mostafa_Kajo DF EG 29 52 #proxy-29
21 Mahmoud_Hamouda DF EG 24 52 #proxy-30
88 Omar_Kamal DF EG 24 52 #proxy-31
44 Omar_Adel DF EG 20 52 #proxy-32
23 Mahmoud_Ayman DF EG 24 54 #proxy-4
26 Ahmed_El_Amour DF EG 31 52 #proxy-33
4 Ahmed_Emad DF EG 28 52 #proxy-2
5 Mostafa_El_Safty DF EG 34 52 #proxy-34
27 Ahmed_Hussein DF EG 24 52 #proxy-35
- Mohamed_Gamal DF EG 34 55 #proxy-8
31 Mohamed_Haidar GK EG 24 56 #proxy-36
16 Mahmoud_Maher GK EG 31 55 #proxy-1
1 Beltagy_Samir GK EG 29 56 #proxy-0
`,
  "dayrout": `
- Basel_El_Khenini FW EG 25 54 #dayrout-24
77 Abdulkareem_Mumuni FW NG 23 52 #dayrout-22
11 Mahmoud_Agib FW EG 25 52 #dayrout-25
33 Mohamed_Ibrahim FW EG 23 54 #dayrout-20
- Amr_El_Morsi FW EG 25 52 #dayrout-26
66 Abasi_Kyeyune FW UG 21 51 #dayrout-19
10 Mahmoud_Gamal FW EG 29 53 #dayrout-17
7 Ahmed_Said FW EG 30 51 #dayrout-15
- Youssef_Alaa MF EG 29 54 #dayrout-27
20 Mohamed_Essam MF EG 21 54 #dayrout-28
6 Mohamed_Hendy MF EG 26 53 #dayrout-14
8 Ahmed_Selim MF EG 25 54 #dayrout-29
14 Samy_Sherif MF EG 27 52 #dayrout-11
27 Adeoye_Ifeoluwa MF NG 22 53 #dayrout-10
- Abdallah_Ebady MF EG 25 54 #dayrout-30
- Mohamed_Fayez MF EG 23 54 #dayrout-9
- Adel_Fadaly DF EG 22 52 #dayrout-31
30 Mahmoud_El_Ziny DF EG 25 51 #dayrout-7
5 Ali_Mahran DF EG 31 52 #dayrout-32
32 Mazen_Osama DF EG 23 52 #dayrout-33
- Abdallah_Adel DF EG 25 53 #dayrout-5
- Ibrahim_Fadel DF EG 31 52 #dayrout-34
26 Mohamed_Hossam DF EG 27 52 #dayrout-2
24 Ahmed_Abdelrahman DF EG 28 52 #dayrout-35
4 Mahmoud_Mangawy DF EG 28 52 #dayrout-36
- Islam_Salah DF EG 35 52 #dayrout-37
16 Shady_Sherif_Abdel_Moneim GK EG 25 56 #dayrout-38
1 Ahmed_Omar GK EG 29 56 #dayrout-39
`,
  "ismaily": `
- Abdelrahman_Mahrous GK EG 20 56 #ismaily-0
- Abdallah_Gamal GK EG 23 55 #ismaily-1
- Ahmed_Ayman DF EG 22 53 #ismaily-5
- Hassan_Mansour DF EG 22 51 #ismaily-7
- Abdallah_Hassan DF EG 21 54 #ismaily-4
- Mohamed_Konta DF EG 19 54 #ismaily-9
5 Abdallah_Mohamed DF EG 24 52 #ismaily-19
- Abdelrahman_El_Dah MF EG 27 53 #ismaily-10
- Abdelrahman_Katkot MF EG 21 55 #ismaily-8
- Ibrahim_Abdelaal MF EG 20 52 #ismaily-11
- Nader_Alaa MF EG 20 55 #ismaily-12
- Ali_El_Malawany MF EG 22 54 #ismaily-16
- Batikha MF EG 19 54 #ismaily-13
- Anwar_Sakr MF EG 20 52 #ismaily-18
- Nader_Farag FW EG 25 52 #ismaily-14
- Mohamed_Khatary FW EG 27 51 #ismaily-15
- Omar_El_Kot FW EG 21 52 #ismaily-6
- Islam_El_Nagawy FW EG 18 52 #ismaily-20
- Hassan_Saber FW EG 21 53 #ismaily-17
`,
  "tersana": `
- Islam_Soliman GK EG 29 54 #tersana-20
1 Mohamed_Tolba GK EG 34 54 #tersana-21
16 Mohamed_Mordy GK EG 32 54 #tersana-22
- Khaled_Mostafa DF EG 27 53 #tersana-23
- Abdo_Semida DF EG 23 53 #tersana-24
- Ahmed_Khaled DF EG 27 53 #tersana-25
- Omar_Shehta DF EG 21 53 #tersana-26
- Karim_Hany DF EG 20 53 #tersana-30
- Mohamed_Khattar DF EG 25 53 #tersana-32
- Alaa_Mosbah DF EG 21 53 #tersana-33
4 Hesham_Roshdy DF EG 23 53 #tersana-27
5 Mesho_Emara DF EG 28 53 #tersana-28
12 Mohamed_Kamal DF EG 25 53 #tersana-31
24 Hossam_Ashraf DF EG 28 53 #tersana-29
- Momen_Atef MF EG 31 54 #tersana-34
- Said_El_Wensh MF EG 25 54 #tersana-35
- Abdelrahman_Saad MF EG 26 54 #tersana-37
- Mohamed_Orabi MF EG 29 54 #tersana-43
- Asalia MF EG 29 54 #tersana-44
6 Ibrahima_Kalil_Camara MF EG 28 54 #tersana-38
6 Mohamed_Homos MF EG 23 54 #tersana-42
8 Islam_Magdy MF EG 29 54 #tersana-39
18 Seif_Ezzat MF EG 25 54 #tersana-45
22 Marwan_Abbas MF EG 23 54 #tersana-40
32 Mohamed_Essam MF EG 30 54 #tersana-41
90 Balde_Bah MF EG 20 54 #tersana-36
- Gedo FW EG 23 54 #tersana-46
- Mazen_Khaled FW EG 21 54 #tersana-48
- Mostafa_Gamil FW EG 31 54 #tersana-49
- Mohamed_Fouad FW EG 21 54 #tersana-52
- Mahmoud_Abdelaati FW EG 31 54 #tersana-54
7 Omar_Tarek FW EG 31 54 #tersana-47
9 Awad_El_Tohamy FW EG 29 54 #tersana-56
19 Mohamed_El-Attar FW EG 28 54 #tersana-50
25 Tohamy_Said FW EG 22 54 #tersana-53
27 Ramez_Zidan FW EG 30 54 #tersana-51
29 Augustine_Otu FW EG 28 54 #tersana-55
30 Mohammed_Shiraz FW EG 26 54 #tersana-57
`,
  "el-sekka-el-hadid": `
1 Hossam_Hasabo GK EG 33 55 #el-sekka-el-hadid-1
16 Mohamed_Fawzi GK EG 33 56 #el-sekka-el-hadid-0
23 Ahmed_Omar GK EG 29 54 #el-sekka-el-hadid-2
- Ahmed_Fawzy DF EG 29 52 #el-sekka-el-hadid-6
2 Ziad_Ashraf DF EG 21 51 #el-sekka-el-hadid-7
4 Mohamed_Gebs DF EG 27 54 #el-sekka-el-hadid-4
5 Abdallah_Hosny DF EG 23 52 #el-sekka-el-hadid-10
6 Fahd_Aboul-Fetouh DF EG 30 51 #el-sekka-el-hadid-3
15 Samy_Abdelsattar DF EG 32 51 #el-sekka-el-hadid-11
17 Islam_Adel DF EG 28 54 #el-sekka-el-hadid-8
24 Karim_Ibrahim DF EG 24 54 #el-sekka-el-hadid-12
29 Gamal_Magdy DF EG 22 53 #el-sekka-el-hadid-5
33 Mohamed_Negm DF EG 20 53 #el-sekka-el-hadid-9
- Youssef_Magdy MF EG 32 55 #el-sekka-el-hadid-16
3 Abdelrahman_Ashri MF EG 25 54 #el-sekka-el-hadid-13
8 Mohamed_Osama MF EG 27 54 #el-sekka-el-hadid-17
14 Omar_Barakat MF EG 26 52 #el-sekka-el-hadid-19
18 Ahmed_Said MF EG 29 53 #el-sekka-el-hadid-18
19 Ahmed_Fathi MF EG 23 53 #el-sekka-el-hadid-22
20 Walid_Adel MF EG 34 54 #el-sekka-el-hadid-21
22 Mohamed_Khalifa MF EG 27 55 #el-sekka-el-hadid-20
25 Ahmed_Adel MF EG 31 53 #el-sekka-el-hadid-14
27 Naser_Naser MF EG 30 52 #el-sekka-el-hadid-15
7 Ahmed_Essam FW EG 22 54 #el-sekka-el-hadid-24
9 Mido_El_Attar FW EG 29 54 #el-sekka-el-hadid-28
11 Diyaa_El_Sayed FW EG 25 53 #el-sekka-el-hadid-29
12 Islam_Salah FW EG 30 51 #el-sekka-el-hadid-27
21 Mahmoud_Morsi FW EG 23 51 #el-sekka-el-hadid-23
26 João_Echel FW EG 24 52 #el-sekka-el-hadid-26
28 Erick_Silva FW EG 26 52 #el-sekka-el-hadid-30
30 Vitão FW EG 26 51 #el-sekka-el-hadid-31
77 Zein_Ahmed FW EG 19 53 #el-sekka-el-hadid-25
`,
  "telecom-egypt": `
1 Hussein_Zikry GK EG 27 56 #telecom-egypt-20
16 Hamza_Moawad GK EG 26 56 #telecom-egypt-21
26 Mohamed_Ashraf GK EG 29 56 #telecom-egypt-22
- Ahmed_Hakam DF EG 28 55 #telecom-egypt-23
- Mahmoud_Labib DF EG 21 55 #telecom-egypt-24
- Ali_Abdelmaguid DF EG 20 55 #telecom-egypt-25
- Hazem_Said DF EG 21 55 #telecom-egypt-26
2 Youssef_Hany DF EG 23 55 #telecom-egypt-27
6 Moaz_Ateya DF EG 21 55 #telecom-egypt-28
10 Hossam_Ahmed DF EG 30 55 #telecom-egypt-30
12 Ahmed_Abdelsayed DF EG 23 55 #telecom-egypt-31
17 Mohamed_Ezzat DF EG 31 55 #telecom-egypt-33
23 Afroto DF EG 29 55 #telecom-egypt-32
29 Mahmoud_Samaka DF EG 28 55 #telecom-egypt-29
- Mohamed_Nosseir MF EG 27 52 #telecom-egypt-34
- Mahmoud_Manga MF EG 22 52 #telecom-egypt-35
- Amo MF EG 27 52 #telecom-egypt-39
11 Zohlek MF EG 31 52 #telecom-egypt-36
14 Faisal_Gharib MF EG 31 52 #telecom-egypt-37
18 Ahmed_Selim MF EG 25 52 #telecom-egypt-38
- Fernando_Wisdom_Bassey FW EG 24 54 #telecom-egypt-40
- Karim_Halawa FW EG 30 54 #telecom-egypt-41
- Ziad_Tarek FW EG 26 54 #telecom-egypt-43
- Ekaa FW EG 19 54 #telecom-egypt-45
- Ismaila_Bamba FW EG 34 54 #telecom-egypt-47
7 Mohamed_Bahaa FW EG 32 54 #telecom-egypt-46
9 Ahmed_Eid FW EG 27 54 #telecom-egypt-42
15 Adham_Alaa FW EG 20 54 #telecom-egypt-48
19 Nwanna_Okechukwu FW EG 23 54 #telecom-egypt-49
20 Ahmed_Ashraf FW EG 22 54 #telecom-egypt-44
`,
  "el-mansoura": `
- Mahmoud_Abdelmonsef GK EG 29 56 #el-mansoura-0
- Marwan_El_Nagar DF EG 29 53 #el-mansoura-1
- Hazem_Hany DF EG 25 52 #el-mansoura-2
- Mohamed_Amin DF EG 29 51 #el-mansoura-3
- Bebo DF EG 31 54 #el-mansoura-4
- Ahmed_Ayman DF EG 29 53 #el-mansoura-5
- Mahmoud_Refaat DF EG 29 52 #el-mansoura-6
- Mohanad_Rashad DF EG 24 51 #el-mansoura-7
- Mohamed_Gabal MF EG 34 55 #el-mansoura-8
- Hany_El_Tamy MF EG 27 54 #el-mansoura-9
- Kasem_Rabia MF EG 31 53 #el-mansoura-10
- Ahmed_Shahin MF EG 24 52 #el-mansoura-11
- Fekri_Abed MF EG 25 55 #el-mansoura-12
- Medhat_Faosaa MF EG 29 54 #el-mansoura-13
- Khaled_Raslan FW EG 30 52 #el-mansoura-14
- Ahmed_Azazy FW EG 24 51 #el-mansoura-15
- Islam_Gamal FW EG 32 54 #el-mansoura-16
- Mohamed_Emara FW EG 31 53 #el-mansoura-17
- Walid_Ateya FW EG 28 52 #el-mansoura-18
- Mohamed_Eid FW EG 27 51 #el-mansoura-19
- Karim_Barakat FW EG 24 54 #el-mansoura-20
- Ahmed_Abdelsattar FW EG 37 53 #el-mansoura-21
`,
  "masar": `
1 Ibrahim_Zayed GK EG 24 54 #masar-20
16 Ahmed_Mostafa GK EG 24 54 #masar-21
26 Ahmed_Haggag GK EG 31 54 #masar-22
2 Abdelrahman_Body DF EG 29 51 #masar-23
3 Ahmed_Abdelrahman DF EG 28 51 #masar-24
5 Mohamed_Atta DF EG 30 51 #masar-25
6 Abdelrahman_Fathallah DF EG 29 51 #masar-30
15 Adam_Babajide DF EG 20 51 #masar-26
20 Abdoul_Aziz_Coulibaly DF EG 20 51 #masar-29
24 Hamdy_Mousa DF EG 24 51 #masar-27
28 Ahmed_Talha DF EG 26 51 #masar-28
12 Mostafa_Anani MF EG 25 52 #masar-32
14 Ahmed_Chico MF EG 29 52 #masar-34
17 Mohamed_Farhan MF EG 25 52 #masar-35
18 Islam_Marzouk MF EG 29 52 #masar-33
19 Mostafa_Soltan MF EG 34 52 #masar-38
22 Samir_Bilya MF EG 30 52 #masar-36
33 Kalosha MF EG 23 52 #masar-31
41 Zeyad_Yasser MF EG 18 52 #masar-37
7 Abdelrahman_Abouda FW EG 26 52 #masar-42
9 Ahmed_Rafat FW EG 25 52 #masar-46
10 Mohamed_Hambozo FW EG 29 52 #masar-39
11 Ayman_Nada FW EG 29 52 #masar-43
21 Marwan_Magdy FW EG 23 52 #masar-40
23 Mazen_Yasser FW EG 23 52 #masar-44
25 Mahmoud_Agib FW EG 25 52 #masar-47
29 Ahmed_El_Shamy FW EG 26 52 #masar-48
30 Godwin_Friday FW EG 24 52 #masar-41
74 Zizo FW EG 20 52 #masar-45
`,
  "al-nasr": `
- Ahmed_Naamien GK EG 25 52 #al-nasr-20
- Hussein_El_Husseiny DF EG 35 51 #al-nasr-21
- Mahmoud_Tete DF EG 22 51 #al-nasr-22
- Mahmoud_Gomaa DF EG 35 51 #al-nasr-24
- Youssef_Gamal DF EG 21 51 #al-nasr-25
70 Dukher_Mohamed DF EG 40 51 #al-nasr-23
- Ahmed_Kasem MF EG 26 50 #al-nasr-26
- Hossam_Hassouna MF EG 25 50 #al-nasr-27
- Youssef_Afifi MF EG 21 50 #al-nasr-28
- Islam_Masoud MF EG 31 50 #al-nasr-29
- Mohab_Ashraf MF EG 26 50 #al-nasr-30
- Walid_Fawzi MF EG 29 50 #al-nasr-31
- Amir_Hussein MF EG 21 50 #al-nasr-32
- Mostafa_Bahaa FW EG 31 50 #al-nasr-33
- Mohamed_Kota FW EG 31 50 #al-nasr-34
- Ahmed_Hussein FW EG 30 50 #al-nasr-35
- Abdelrahman_Naser FW EG 23 50 #al-nasr-36
- Mostafa_Abdelkader FW EG 24 50 #al-nasr-37
- Islam_Adel_Bassiouni FW EG 22 50 #al-nasr-38
- Ahmed_Nadi FW EG 23 50 #al-nasr-39
`,
  "team-fc": `
- Hassan_El_Hattab GK EG 31 50 #team-fc-20
- Koto GK EG 25 50 #team-fc-21
- Hesham_Nouh DF EG 29 50 #team-fc-23
- Mohamed_Morsy DF EG 31 50 #team-fc-24
- Naser_El_Bouhy DF EG 31 50 #team-fc-25
- Youssef_Mabrouk DF EG 26 50 #team-fc-26
- Mohamed_Adel DF EG 28 50 #team-fc-27
- Galal_Fares DF EG 24 50 #team-fc-28
- Islam_El_Sayed DF EG 26 50 #team-fc-29
3 Ibrahim_Abuimeir DF EG 24 50 #team-fc-22
- Abdallah_El_Roueini MF EG 31 49 #team-fc-30
- Shehta_El_Afriki MF EG 26 49 #team-fc-31
- Ali_Sobhy MF EG 30 49 #team-fc-32
- Youssef_Faheed FW EG 27 50 #team-fc-33
- Khairy_Abdellatif FW EG 25 50 #team-fc-34
- Raafat_El_Malky FW EG 21 50 #team-fc-35
- Mohamed_Hamdi FW EG 28 50 #team-fc-36
- Karim_Abdoun FW EG 23 50 #team-fc-37
- Weeka FW EG 27 50 #team-fc-38
- Mahmoud_Fahmi FW EG 27 50 #team-fc-39
- Ali_Khalil FW EG 29 50 #team-fc-40
- Olaniyi_Ijaola FW EG 25 50 #team-fc-41
- Omar_Abdelhamid FW EG 22 50 #team-fc-42
`,
  "mega-sport": `
- Ahmed_Shawky GK EG 31 50 #mega-sport-20
- Soliman_Abd_Rabo DF EG 36 49 #mega-sport-21
- Ibrahim_Nagy DF EG 23 49 #mega-sport-22
- Ahmed_Fawzi DF EG 36 49 #mega-sport-23
- Ahmed_Refo DF EG 27 49 #mega-sport-24
- Mohamed_Nagaty DF EG 35 49 #mega-sport-25
- Amir_Alaa DF EG 20 49 #mega-sport-26
- Mohamed_El_Shazly DF EG 37 49 #mega-sport-27
- Osama_El_Liby DF EG 30 49 #mega-sport-28
- Mohamed_Ayman DF EG 23 49 #mega-sport-29
- Hossam_Ghaly MF EG 33 50 #mega-sport-30
- Marwan_Shahin MF EG 32 50 #mega-sport-31
- Yosri_Mohamed MF EG 33 50 #mega-sport-32
- Hany_Roshdi FW EG 27 48 #mega-sport-33
- Hatem_Awad FW EG 25 48 #mega-sport-34
- Ibrahim_Said FW EG 21 48 #mega-sport-35
- Ibrahim_Hassan FW EG 35 48 #mega-sport-36
- Mido_Gamal FW EG 30 48 #mega-sport-37
- Ibrahim_Galal FW EG 34 48 #mega-sport-38
- Hossam_Barakat FW EG 27 48 #mega-sport-39
`,
}
