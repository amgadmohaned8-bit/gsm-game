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
 * THE SQUADS are the game's own estimates: the club is real, the men are placeholders for that
 * club's real list, rated under the weakest Premier League squad (Canal, 58 average) so a
 * promoted side has to fight to stay up. Real squad lists for these clubs are not published in
 * any source this build could verify. Edit any line like any other squad; the header of egypt.ts
 * says how.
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
 * Every one of them is a man his club publishes a picture of AND who is still in that club's
 * squad: the club's own site lists him among its current players (the Egyptian clubs publish
 * their squads at <club site>/player-category/players/, December 2026), and Transfermarkt's
 * 2026/27 squad for the club has him too where the two disagree about the rest. Nobody else in
 * this division gets one: the squads here are the clubs' real men where a source exists and
 * placeholders where none does, and a name match must never hand a stranger's face to either.
 * The drawn portrait is the answer for everyone outside this map.
 */
export const secondTierPhotos: Record<string, string> = {
  "tanta-3": "taher-ramadan-tanta.png",
  "tanta-7": "mido-hossam-tanta.png",
  "tanta-14": "hassoun-mohamed-tanta.png",
  "tanta-10": "mohamed-aboul-ela-tanta.png",
  "tanta-25": "ahmed-fawzi-tanta.png",
  "tanta-16": "ahmed-el-hanafy-tanta.png",
  "tanta-17": "sherif-el-feki-tanta.png",
  "tanta-26": "karim-osama-tanta.png",
  "farco-10": "islam-el-mizzayn-farco.png",
  "farco-13": "mohamed-gaber-farco.png",
  "farco-14": "camacho-farco.png",
  "farco-24": "hassan-yassin-farco.png",
  "farco-26": "mohab-yasser-farco.png",
  "farco-29": "karim-el-tayeb-farco.png",
  "baladeyet-el-mahalla-5": "mohamed-tarek-baladiyat.png",
  "baladeyet-el-mahalla-8": "mohamed-awad-baladiyat.png",
  "baladeyet-el-mahalla-16": "mohamed-el-sabahi-baladiyat.png",
  "el-dakhleya-5": "mekky-dakhleya.png",
  "el-dakhleya-8": "zizo-dakhleya.png",
  "el-dakhleya-10": "shokoko-dakhleya.png",
  "el-entag-el-harby-15": "onyema-henry-entag.png",
  "el-entag-el-harby-20": "mahmoud-ragab-entag.png",
  "el-entag-el-harby-7": "moamen-atef-entag.png",
  "haras-el-hodoud-18": "youssef-marie-haras.png",
  "kahrabaa-ismailia-1": "farag-shawky-kahrabaa.png",
  "kahrabaa-ismailia-13": "mostafa-koshari-kahrabaa.png",
  "kahrabaa-ismailia-0": "mohamed-hagras-kahrabaa.png",
  "kahrabaa-ismailia-4": "ibrahim-awad-kahrabaa.png",
  "kahrabaa-ismailia-5": "mohamed-medhat-kahrabaa.png",
  "kahrabaa-ismailia-9": "essam-el-fayoumi-kahrabaa.png",
  "kahrabaa-ismailia-18": "youssef-galal-kahrabaa.png",
  "kahrabaa-ismailia-21": "islam-abdelnaim-kahrabaa.png",
  "kahrabaa-ismailia-26": "abdallah-maradona-kahrabaa.png",
  "la-viena-3": "karim-alaa-laviena.png",
  "la-viena-6": "hazem-khaled-laviena.png",
  "la-viena-21": "hawal-adedamola-laviena.png",
  "la-viena-18": "abdelrahman-mostafa-laviena.png",
  "maleyat-kafr-el-zayat-0": "mahmoud-hamdi-maleyat.png",
  "maleyat-kafr-el-zayat-9": "ahmed-afifi-maleyat.png",
  "maleyat-kafr-el-zayat-13": "hassan-tarek-maleyat.png",
  "maleyat-kafr-el-zayat-15": "mahmoud-sotohi-maleyat.png",
  "maleyat-kafr-el-zayat-17": "mahmoud-salah-maleyat.png",
  "maleyat-kafr-el-zayat-18": "ahmed-abou-egela-maleyat.png",
  "maleyat-kafr-el-zayat-22": "mannan-mudasiru-maleyat.png",
  "proxy-0": "beltagy-samir-proxy.png",
  "proxy-2": "ahmed-emad-proxy.png",
  "proxy-10": "mohamed-yousri-proxy.png",
  "proxy-14": "hassan-mousa-proxy.png",
  "proxy-12": "allassane-doumbia-proxy.png",
  "proxy-17": "amr-marei-proxy.png",
};

/** The photograph of a player of the division below, or null when he keeps the drawn portrait. */
export function secondTierPhoto(id: string): string | null {
  return secondTierPhotos[id] ?? null;
}

/** The squads of the clubs above, parsed with every other squad (see lib/football/squads). */
export const secondTierRaw: Record<string, string> = {
  "ismaily": `
13 Abdelrahman_Mahrous GK EG 20 56 #ismaily-0
31 Abdallah_Gamal GK EG 23 55 #ismaily-1
41 Abdallah_Aziz GK EG 19 54 #ismaily-2
55 Mostafa_Hosny GK EG 18 53 #ismaily-3
3 Abdallah_Hassan DF EG 21 54 #ismaily-4
4 Ahmed_Ayman DF EG 22 53 #ismaily-5
12 Omar_El_Kot DF EG 21 52 #ismaily-6
25 Hassan_Mansour DF EG 22 51 #ismaily-7
6 Abdelrahman_Katkot MF EG 21 55 #ismaily-8
88 Konta MF EG 19 54 #ismaily-9
19 Abdelrahman_El_Dah MF EG 27 53 #ismaily-10
20 Ibrahim_Abdelaal MF EG 20 52 #ismaily-11
8 Nader_Alaa MF EG 20 55 #ismaily-12
50 Batikha MF EG 19 54 #ismaily-13
7 Nader_Farag FW EG 25 52 #ismaily-14
10 Ali_El_Malawany FW EG 27 51 #ismaily-15
11 Mohamed_Khatary FW EG 22 54 #ismaily-16
9 Hassan_Saber FW EG 21 53 #ismaily-17
17 Anwar_Sakr FW EG 20 52 #ismaily-18
`,
  "farco": `
1 Fares_El_Sayed GK EG 25 56 #farco-0
16 Mohamed_Nadim GK EG 25 55 #farco-1
52 Ahmed_Daador GK EG 31 54 #farco-2
- Mahmoud_El_Almany GK EG 24 53 #farco-3
- Ibrahim_El_Kadi DF EG 36 54 #farco-4
- Taha_Ibrahim DF EG 36 53 #farco-5
- Soliman_Khaled DF EG 26 52 #farco-6
- Mohamed_Osam DF EG 24 51 #farco-7
- Seif_Emam DF EG 22 54 #farco-8
2 Ahmed_Refai DF EG 23 53 #farco-9
28 Islam_El_Mizzayn DF EG 25 52 #farco-10
- Mahmoud_Alaa DF EG 28 51 #farco-11
- Body DF EG 33 54 #farco-12
17 Mohamed_Gaber DF EG 36 53 #farco-13
18 Camacho DF EG 28 52 #farco-14
- Mohamed_Sharkia DF EG 24 51 #farco-15
- Mamadu_Sillah MF SL 23 55 #farco-16
8 Hussein_Hosny MF EG 26 54 #farco-17
39 Youssef_Galal MF EG 21 53 #farco-18
57 Hossam_Reda MF EG 21 52 #farco-19
14 Mazen_Adel MF EG 23 55 #farco-20
23 Mohamed_Sayed MF EG 23 54 #farco-21
24 Ahmed_El_Bahrawi MF EG 37 53 #farco-22
19 Ahmed_Shaaban MF EG 25 52 #farco-23
12 Hassan_Yassin MF EG 30 55 #farco-24
34 Abdallah_Mohamed MF EG 23 54 #farco-25
10 Mohab_Yasser FW EG 29 52 #farco-26
47 Seif_Eldin_Rafik FW EG 21 51 #farco-27
- Mohamed_Grendo FW EG 35 54 #farco-28
7 Karim_El_Tayeb FW EG 27 53 #farco-29
9 Mahmoud_Farhat FW EG 23 52 #farco-30
32 Aliou_Ndiay FW SN 27 51 #farco-31
66 Moamen_Khaled FW EG 18 54 #farco-32
77 Ramez_Medhat FW EG 27 53 #farco-33
- Mohamed_Essam FW EG 32 52 #farco-34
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
  "proxy": `
1 Beltagy_Samir GK EG 29 56 #proxy-0
16 Mahmoud_Maher GK EG 31 55 #proxy-1
4 Ahmed_Emad DF EG 28 52 #proxy-2
6 Karim_Yakan DF EG 34 51 #proxy-3
5 Mahmoud_Ayman DF EG 24 54 #proxy-4
24 Omar_Anwar DF EG 20 53 #proxy-5
12 Salah_Youssef DF EG 23 52 #proxy-6
7 Essam_Sobhy DF EG 38 51 #proxy-7
14 Mohamed_Gamal MF EG 34 55 #proxy-8
11 Karim_Essam MF EG 23 54 #proxy-9
10 Mohamed_Yousri MF EG 33 53 #proxy-10
17 Hassan_Samir MF EG 22 52 #proxy-11
13 Allassane_Doumbia FW CI 24 54 #proxy-12
33 Mahmoud_Felix FW EG 28 53 #proxy-13
- Hassan_Mousa FW EG 26 52 #proxy-14
29 Younes_Rabie FW EG 21 51 #proxy-15
- Joé_Amian FW CI 29 54 #proxy-16
9 Amr_Marei FW EG 34 53 #proxy-17
32 Mohamed_Hamoudi FW EG 25 52 #proxy-18
`,
  "telecom-egypt": `
1 Reda_Halim GK EG 26 56 #telecom-egypt-0
16 Ali_Halim GK EG 28 55 #telecom-egypt-1
2 Rami_Abdelrahman DF EG 27 56 #telecom-egypt-2
3 Gamal_Ezzat DF EG 26 55 #telecom-egypt-3
4 Fady_Labib DF EG 22 54 #telecom-egypt-4
5 Reda_Aziz DF EG 26 53 #telecom-egypt-5
13 Ali_Sabry DF EG 30 55 #telecom-egypt-6
15 Nader_Soliman DF EG 20 54 #telecom-egypt-7
22 Tarek_Mansour DF EG 20 55 #telecom-egypt-8
6 Ashraf_Gaber MF EG 24 56 #telecom-egypt-9
8 Reda_Osman MF EG 26 55 #telecom-egypt-10
10 Sayed_Fawzi MF EG 26 52 #telecom-egypt-11
12 Islam_Salah MF EG 24 52 #telecom-egypt-12
14 Ashraf_Rizk MF EG 23 52 #telecom-egypt-13
18 Mahmoud_Aziz MF EG 27 52 #telecom-egypt-14
20 Reda_Fawzi MF EG 21 51 #telecom-egypt-15
7 Sherif_Soliman FW EG 22 56 #telecom-egypt-16
9 Mina_Soliman FW EG 24 55 #telecom-egypt-17
11 Sayed_Shokry FW EG 20 54 #telecom-egypt-18
17 Nader_Fathy FW EG 21 54 #telecom-egypt-19
`,
  "la-viena": `
- Mostafa_Abdelsatar GK EG 34 56 #la-viena-0
- Mohamed_Gamal GK EG 25 55 #la-viena-1
16 Kameni GK EG 35 54 #la-viena-2
2 Karim_Alaa DF EG 27 51 #la-viena-3
- Hamada_Farouk DF EG 25 54 #la-viena-4
- Abdallah_Gomaa DF EG 30 53 #la-viena-5
- Hazem_Khaled DF EG 26 52 #la-viena-6
- Karim_Yamal DF EG 23 51 #la-viena-7
- Awad_Fathi DF EG 21 54 #la-viena-8
- Fares_Tarek DF EG 26 53 #la-viena-9
- Shady_Mohamed DF EG 25 52 #la-viena-10
- Youssef_Salah MF EG 21 52 #la-viena-11
- Hossam_El_Sanea MF EG 32 55 #la-viena-12
- Abdallah_El_Said MF EG 25 54 #la-viena-13
- Mohamed_Mamdouh MF EG 22 53 #la-viena-14
- Amar_Shehata FW EG 29 51 #la-viena-15
- Mohamed_Wagdi FW EG 24 54 #la-viena-16
- Bashar_Ashraf FW EG 20 53 #la-viena-17
- Abdelrahman_Mostafa FW EG 28 52 #la-viena-18
- Mohamed_Shiba FW EG 21 51 #la-viena-19
- Semo FW EG 28 54 #la-viena-20
41 Hawal_Adedamola FW NG 23 53 #la-viena-21
`,
  "el-sekka-el-hadid": `
16 Mohamed_Fawzi GK EG 33 56 #el-sekka-el-hadid-0
1 Hossam_Hasabo GK EG 33 55 #el-sekka-el-hadid-1
23 Ahmed_Omar GK EG 29 54 #el-sekka-el-hadid-2
6 Fahd_Aboul-Fetouh DF EG 30 51 #el-sekka-el-hadid-3
4 Mohamed_Gebs DF EG 27 54 #el-sekka-el-hadid-4
29 Gamal_Magdy DF EG 22 53 #el-sekka-el-hadid-5
- Ahmed_Fawzy DF EG 29 52 #el-sekka-el-hadid-6
2 Ziad_Ashraf DF EG 21 51 #el-sekka-el-hadid-7
17 Islam_Adel DF EG 28 54 #el-sekka-el-hadid-8
33 Mohamed_Negm DF EG 20 53 #el-sekka-el-hadid-9
5 Abdallah_Hosny DF EG 23 52 #el-sekka-el-hadid-10
15 Samy_Abdelsattar DF EG 32 51 #el-sekka-el-hadid-11
24 Karim_Ibrahim DF EG 24 54 #el-sekka-el-hadid-12
3 Abdelrahman_Ashri MF EG 25 54 #el-sekka-el-hadid-13
25 Ahmed_Adel MF EG 31 53 #el-sekka-el-hadid-14
27 Naser_Naser MF EG 30 52 #el-sekka-el-hadid-15
- Youssef_Magdy MF EG 32 55 #el-sekka-el-hadid-16
8 Mohamed_Osama MF EG 27 54 #el-sekka-el-hadid-17
18 Ahmed_Said MF EG 29 53 #el-sekka-el-hadid-18
14 Omar_Barakat MF EG 26 52 #el-sekka-el-hadid-19
22 Mohamed_Khalifa MF EG 27 55 #el-sekka-el-hadid-20
20 Walid_Adel MF EG 34 54 #el-sekka-el-hadid-21
19 Ahmed_Fathi MF EG 23 53 #el-sekka-el-hadid-22
21 Mahmoud_Morsi FW EG 23 51 #el-sekka-el-hadid-23
7 Ahmed_Essam FW EG 22 54 #el-sekka-el-hadid-24
77 Zein_Ahmed FW EG 19 53 #el-sekka-el-hadid-25
26 João_Echel FW BR 24 52 #el-sekka-el-hadid-26
12 Islam_Salah FW EG 30 51 #el-sekka-el-hadid-27
9 Mido_El_Attar FW EG 29 54 #el-sekka-el-hadid-28
11 Diyaa_El_Sayed FW EG 25 53 #el-sekka-el-hadid-29
28 Erick_Silva FW BR 26 52 #el-sekka-el-hadid-30
30 Vitão FW BR 26 51 #el-sekka-el-hadid-31
`,
  "tersana": `
1 Mahmoud_Sabry GK EG 24 55 #tersana-0
16 Sayed_Gaber GK EG 24 54 #tersana-1
2 Mohamed_Tawfik DF EG 28 55 #tersana-2
3 Emad_Fathy DF EG 29 54 #tersana-3
4 Reda_Fathy DF EG 26 53 #tersana-4
5 Omar_Fawzi DF EG 20 53 #tersana-5
13 Khaled_Shokry DF EG 29 52 #tersana-6
15 Hassan_Nabil DF EG 26 50 #tersana-7
22 Ibrahim_Shokry DF EG 23 51 #tersana-8
6 Nader_Badr MF EG 22 55 #tersana-9
8 Tarek_Ezzat MF EG 20 54 #tersana-10
10 Sameh_Fawzi MF EG 30 54 #tersana-11
12 Rami_Fawzi MF EG 22 52 #tersana-12
14 Mohamed_Fawzi MF EG 27 53 #tersana-13
18 Emad_Fawzi MF EG 23 52 #tersana-14
20 Fady_Said MF EG 26 54 #tersana-15
7 Mina_Shokry FW EG 25 55 #tersana-16
9 Ayman_Sabry FW EG 23 54 #tersana-17
11 Rami_Sabry FW EG 29 54 #tersana-18
17 Islam_Badr FW EG 24 54 #tersana-19
`,
  "el-entag-el-harby": `
1 Ahmed_Abdelfattah GK EG 30 56 #el-entag-el-harby-0
- Adel_Yehia GK EG 39 55 #el-entag-el-harby-1
12 Abdallah_Mahmoud DF EG 29 52 #el-entag-el-harby-2
20 Mohamed_Hossam DF EG 28 51 #el-entag-el-harby-3
- Hesham_Rafaat DF EG 31 54 #el-entag-el-harby-4
- Mahmoud_El_Badry DF EG 27 53 #el-entag-el-harby-5
3 Abdallah_Adel DF EG 27 52 #el-entag-el-harby-6
21 Moamen_Atef DF EG 28 51 #el-entag-el-harby-7
- Ali_Ezzat DF EG 31 54 #el-entag-el-harby-8
- Shaker_Ashraf DF EG 27 53 #el-entag-el-harby-9
2 Ahmed_Saad DF EG 23 52 #el-entag-el-harby-10
- Mahmoud_Abdelnabi MF EG 31 52 #el-entag-el-harby-11
6 Mostafa_Abdelrasoul MF EG 28 55 #el-entag-el-harby-12
- Mohamed_Hegazi MF EG 26 54 #el-entag-el-harby-13
- El_Sabahy_Emad MF EG 25 53 #el-entag-el-harby-14
17 Onyema_Henry MF NG 22 52 #el-entag-el-harby-15
- Ahmed_El_Gohary MF EG 27 55 #el-entag-el-harby-16
- Anas_Shendy FW EG 29 53 #el-entag-el-harby-17
- Tawfik_Moukaïla FW TG 28 52 #el-entag-el-harby-18
- Said_Hany FW EG 24 51 #el-entag-el-harby-19
7 Mahmoud_Ragab FW EG 26 54 #el-entag-el-harby-20
- Ahmed_Rashed FW EG 32 53 #el-entag-el-harby-21
- Fadel_Sherif FW EG 24 52 #el-entag-el-harby-22
`,
  "el-dakhleya": `
- Essam_Mosleh GK EG 23 56 #el-dakhleya-0
- Hossam_Hassan GK EG 22 55 #el-dakhleya-1
- Mohamed_Genesh GK EG 22 54 #el-dakhleya-2
26 Omar_Wael GK EG 23 53 #el-dakhleya-3
- Mohamed_Mazzika DF EG 30 54 #el-dakhleya-4
- Mekky DF EG 26 53 #el-dakhleya-5
- Metwaly_Hafez DF EG 31 52 #el-dakhleya-6
- Youssef_Mahmoud DF EG 26 51 #el-dakhleya-7
- Zizo DF EG 32 54 #el-dakhleya-8
- Mohamed_Amine_Ben_Zaghada DF TN 25 53 #el-dakhleya-9
- Shokoko DF EG 25 52 #el-dakhleya-10
- Nader_Ramadan DF EG 36 51 #el-dakhleya-11
- Hossam_Hassan DF EG 34 54 #el-dakhleya-12
- Mohamed_Rizk MF EG 33 54 #el-dakhleya-13
15 Amédée_Bangelier_Mouanda MF GA 34 53 #el-dakhleya-14
- Mostafa_Hesham MF EG 30 52 #el-dakhleya-15
- Yassin_Hesham MF EG 20 55 #el-dakhleya-16
- Rezk_Basha MF EG 22 54 #el-dakhleya-17
- Mohamed_Samir MF EG 24 53 #el-dakhleya-18
23 Ali_Wafik MF EG 22 52 #el-dakhleya-19
- Allan_Kyambadde MF UG 30 55 #el-dakhleya-20
- Sheko_Mohareb MF EG 26 54 #el-dakhleya-21
- Bouda MF EG 21 53 #el-dakhleya-22
- Hossam_Hassan FW EG 25 51 #el-dakhleya-23
- Zika FW EG 27 54 #el-dakhleya-24
- Mahmoud_Kashlat FW EG 32 53 #el-dakhleya-25
- Moataz_Ibrahim FW EG 29 52 #el-dakhleya-26
- Abdelnaser_Mohamed FW EG 30 51 #el-dakhleya-27
- El_Oksh FW EG 27 54 #el-dakhleya-28
- Mahmoud_El_Alamy FW EG 25 53 #el-dakhleya-29
- Taha_Nadi FW EG 30 52 #el-dakhleya-30
- Mohamed_El_Araby FW EG 29 51 #el-dakhleya-31
- Mohab_El_Saaiy FW EG 21 54 #el-dakhleya-32
`,
  "haras-el-hodoud": `
- Ayman_Ragab GK EG 29 56 #haras-el-hodoud-0
13 Amr_Shaaban GK EG 33 55 #haras-el-hodoud-1
23 Amr_Khalil GK EG 33 54 #haras-el-hodoud-2
16 Adham_Seha GK EG 23 53 #haras-el-hodoud-3
- Kouassi_Kouadja DF CI 31 54 #haras-el-hodoud-4
- Youssef_Sabra DF EG 23 53 #haras-el-hodoud-5
2 Saidou DF EG 27 52 #haras-el-hodoud-6
5 Ibrahim_Abdelhakim DF EG 23 51 #haras-el-hodoud-7
- Ahmed_Said DF EG 21 54 #haras-el-hodoud-8
4 Kalosha DF EG 28 53 #haras-el-hodoud-9
24 Fouad_Taha DF EG 29 52 #haras-el-hodoud-10
32 Seif_Emad DF EG 22 51 #haras-el-hodoud-11
3 Mohamed_Ehab DF EG 23 54 #haras-el-hodoud-12
8 Fathi_El_Sayed DF EG 24 53 #haras-el-hodoud-13
- Mohamed_Hassan DF EG 21 52 #haras-el-hodoud-14
20 Abdelrahim_Amoory DF EG 28 51 #haras-el-hodoud-15
27 Mahmoud_Sakr DF EG 32 54 #haras-el-hodoud-16
- Ikenna_Cooper MF NG 24 54 #haras-el-hodoud-17
- Youssef_Marie MF EG 27 53 #haras-el-hodoud-18
33 Mohamed_Raafat MF EG 21 52 #haras-el-hodoud-19
- Omar_Saviola MF EG 32 55 #haras-el-hodoud-20
- Mohamed_Magli MF EG 30 54 #haras-el-hodoud-21
- Mohamed_Bayoumi MF EG 26 53 #haras-el-hodoud-22
21 Amr_Saleh MF EG 31 52 #haras-el-hodoud-23
- Fares_Khaled MF EG 21 55 #haras-el-hodoud-24
11 Mohamed_Mostafa MF EG 24 54 #haras-el-hodoud-25
7 Aziz_Abid FW TN 23 52 #haras-el-hodoud-26
- Youssef_Wagih FW EG 18 51 #haras-el-hodoud-27
- Ahmed_Refaat FW EG 32 54 #haras-el-hodoud-28
- Emmanuel_Damilola FW NG 21 53 #haras-el-hodoud-29
10 Ahmed_Nayel FW EG 21 52 #haras-el-hodoud-30
- Omar_El_Said FW EG 36 51 #haras-el-hodoud-31
- Mohamed_El_Negely FW EG 26 54 #haras-el-hodoud-32
- Moses_Gyabaah_Twum FW GH 24 53 #haras-el-hodoud-33
- Ahmed_Kamel FW EG 21 52 #haras-el-hodoud-34
`,
  "masar": `
1 Walid_Saad GK EG 27 54 #masar-0
16 Emad_Shaban GK EG 21 53 #masar-1
2 Ali_Osman DF EG 22 54 #masar-2
3 Youssef_Soliman DF EG 23 53 #masar-3
4 Ali_Sabry DF EG 26 52 #masar-4
5 Walid_Mokhtar DF EG 25 49 #masar-5
13 Tarek_Labib DF EG 27 51 #masar-6
15 Ali_Ezzat DF EG 29 51 #masar-7
22 Khaled_Rizk DF EG 20 50 #masar-8
6 Rami_Abdelrahman MF EG 21 54 #masar-9
8 Amr_Saad MF EG 20 53 #masar-10
10 Nader_Hegazy MF EG 21 51 #masar-11
12 Bassem_Fawzi MF EG 24 51 #masar-12
14 Mina_Saad MF EG 30 52 #masar-13
18 Hassan_Abdelaziz MF EG 27 51 #masar-14
20 Sayed_Fathy MF EG 28 53 #masar-15
7 Sherif_Hegazy FW EG 28 54 #masar-16
9 Ziad_Zaki FW EG 22 53 #masar-17
11 Hossam_Halim FW EG 30 50 #masar-18
17 Sayed_Gaber FW EG 25 51 #masar-19
`,
  "baladeyet-el-mahalla": `
1 Maher_Ibrahim GK EG 26 56 #baladeyet-el-mahalla-0
23 Amr_Shaaban GK EG 36 55 #baladeyet-el-mahalla-1
29 Ahmed_Abbas GK EG 23 54 #baladeyet-el-mahalla-2
5 Mido DF EG 32 51 #baladeyet-el-mahalla-3
13 Mostafa_El_Safty DF EG 34 54 #baladeyet-el-mahalla-4
15 Mohamed_Tarek DF EG 24 53 #baladeyet-el-mahalla-5
28 Belal_Gamal DF EG 36 52 #baladeyet-el-mahalla-6
33 Mohamed_Nabih DF EG 20 51 #baladeyet-el-mahalla-7
4 Mohamed_Awad DF EG 28 54 #baladeyet-el-mahalla-8
3 Mostafa_Kajo DF EG 29 53 #baladeyet-el-mahalla-9
20 Alaa_Yehia DF EG 26 52 #baladeyet-el-mahalla-10
2 Youssef_Baarour DF EG 22 51 #baladeyet-el-mahalla-11
8 Ibrahim_Sheta MF EG 24 55 #baladeyet-el-mahalla-12
14 Ahmed_El_Tayeb MF EG 22 54 #baladeyet-el-mahalla-13
26 Mahmoud_Afroto MF EG 27 53 #baladeyet-el-mahalla-14
34 Karim_Ragab MF EG 21 52 #baladeyet-el-mahalla-15
10 Mohamed_El_Sabahi MF EG 32 55 #baladeyet-el-mahalla-16
25 Mohamed_Khaled FW EG 29 53 #baladeyet-el-mahalla-17
19 Ahmed_Samir FW EG 32 52 #baladeyet-el-mahalla-18
7 Ali_Yasser FW EG 23 51 #baladeyet-el-mahalla-19
9 Mohamed_Homos FW EG 26 54 #baladeyet-el-mahalla-20
11 Abdelrahman_Aboelnour FW EG 24 53 #baladeyet-el-mahalla-21
31 Obakimi_Joshua FW NG 20 52 #baladeyet-el-mahalla-22
35 Amoory FW EG 21 51 #baladeyet-el-mahalla-23
`,
  "al-nasr": `
1 Sherif_Osman GK EG 21 53 #al-nasr-0
16 Emad_Shaban GK EG 23 52 #al-nasr-1
2 Amr_Mansour DF EG 29 53 #al-nasr-2
3 Mina_Gaber DF EG 21 52 #al-nasr-3
4 Mohamed_Darwish DF EG 22 48 #al-nasr-4
5 Sayed_Badr DF EG 20 49 #al-nasr-5
13 Ibrahim_Kamal DF EG 26 51 #al-nasr-6
15 Ibrahim_Saad DF EG 26 51 #al-nasr-7
22 Islam_Gaber DF EG 22 52 #al-nasr-8
6 Ashraf_Said MF EG 24 53 #al-nasr-9
8 Islam_Tawfik MF EG 25 52 #al-nasr-10
10 Islam_Abdelaziz MF EG 25 50 #al-nasr-11
12 Islam_Anwar MF EG 22 50 #al-nasr-12
14 Hany_Mansour MF EG 23 49 #al-nasr-13
18 Mostafa_Abdelrahman MF EG 27 48 #al-nasr-14
20 Sherif_Kamal MF EG 25 49 #al-nasr-15
7 Gamal_Said FW EG 28 53 #al-nasr-16
9 Sayed_Osman FW EG 26 52 #al-nasr-17
11 Omar_Salah FW EG 22 49 #al-nasr-18
17 Mohamed_Badr FW EG 30 48 #al-nasr-19
`,
  "kahrabaa-ismailia": `
16 Mohamed_Hagras GK EG 29 56 #kahrabaa-ismailia-0
23 Farag_Shawky GK EG 29 55 #kahrabaa-ismailia-1
36 Ahmed_Abdallah GK EG 21 54 #kahrabaa-ismailia-2
- Islam_Gaber DF EG 31 51 #kahrabaa-ismailia-3
4 Ibrahim_Awad DF EG 30 54 #kahrabaa-ismailia-4
66 Mohamed_Medhat DF EG 20 53 #kahrabaa-ismailia-5
88 Léance_Roméo_Namgbema DF CF 20 52 #kahrabaa-ismailia-6
24 Moamen_El_Gohr DF EG 27 51 #kahrabaa-ismailia-7
- Ahmed_Adel DF EG 29 54 #kahrabaa-ismailia-8
3 Essam_El_Fayoumi DF EG 33 53 #kahrabaa-ismailia-9
12 Joseph_Ngwem DF CM 35 52 #kahrabaa-ismailia-10
- Mahmoud_Shaaban DF EG 31 51 #kahrabaa-ismailia-11
- Mohamed_El_Deghemy DF EG 33 54 #kahrabaa-ismailia-12
7 Mostafa_Koshari DF EG 31 53 #kahrabaa-ismailia-13
- Mohamed_Abdelmonem DF EG 21 52 #kahrabaa-ismailia-14
- Adham_Hamada MF EG 29 52 #kahrabaa-ismailia-15
28 Serge_Arnaud_Aka MF CI 32 55 #kahrabaa-ismailia-16
- Gerges_Magdy MF EG 30 54 #kahrabaa-ismailia-17
19 Youssef_Galal MF EG 24 53 #kahrabaa-ismailia-18
- Abdelrahaman_Body MF EG 32 52 #kahrabaa-ismailia-19
12 Mahmoud_Shehta MF EG 20 55 #kahrabaa-ismailia-20
18 Islam_Abdelnaim MF EG 34 54 #kahrabaa-ismailia-21
21 Mohamed_Hamdi MF EG 23 53 #kahrabaa-ismailia-22
44 Abdelrahman_Boda MF EG 20 52 #kahrabaa-ismailia-23
- Mahmoud_Daabasa FW EG 29 54 #kahrabaa-ismailia-24
- Abdo_Semana FW EG 28 53 #kahrabaa-ismailia-25
10 Abdallah_Maradona FW EG 24 52 #kahrabaa-ismailia-26
27 Omar_Fishawy FW EG 21 51 #kahrabaa-ismailia-27
- Mahmoud_Abdallah FW EG 26 54 #kahrabaa-ismailia-28
- Akram_Abd_Rabo FW EG 31 53 #kahrabaa-ismailia-29
- Karim_Ashraf FW EG 32 52 #kahrabaa-ismailia-30
- Amr_Mostafa FW EG 28 51 #kahrabaa-ismailia-31
- Freddy_Ng'amba FW TZ 20 54 #kahrabaa-ismailia-32
`,
  "tanta": `
- Ahmed_El_Saadani GK EG 34 56 #tanta-0
- Mostafa_El_Koumy GK EG 25 55 #tanta-1
- Omar_Saged GK EG 29 54 #tanta-2
- Taher_Ramadan GK EG 25 53 #tanta-3
- Omar_Fathi GK EG 17 56 #tanta-4
- Mahmoud_Masoud DF EG 39 53 #tanta-5
- Haka DF EG 34 52 #tanta-6
- Mido_Hossam DF EG 26 51 #tanta-7
- Ahmed_El_Kohy DF EG 27 54 #tanta-8
- Ehab_Samir DF EG 33 53 #tanta-9
- Mohamed_Aboul-Ela DF EG 23 52 #tanta-10
- Farid_Shawky MF EG 37 52 #tanta-11
- Mano MF EG 27 55 #tanta-12
- Shehab_Fathi MF EG 25 54 #tanta-13
- Hassoun_Mohamed MF EG 26 53 #tanta-14
- Mostafa_Osama MF EG 24 52 #tanta-15
- Ahmed_El_Hanafy MF EG 20 55 #tanta-16
- Sherif_El_Feki MF EG 20 54 #tanta-17
- Mazen_Ashraf MF EG 23 53 #tanta-18
- Mostafa_Tarek MF EG 25 52 #tanta-19
- Mohamed_Nabil MF EG 22 55 #tanta-20
- Mahmoud_Shabrawy FW EG 32 53 #tanta-21
- Tolba_Mohamed FW EG 29 52 #tanta-22
- Mostafa_Dahy FW EG 28 51 #tanta-23
- Mohamed_Shahin FW EG 34 54 #tanta-24
- Ahmed_Fawzi FW EG 27 53 #tanta-25
- Karim_Osama FW EG 30 52 #tanta-26
- Mohamed_Bogy FW EG 23 51 #tanta-27
`,
  "dayrout": `
- Dada GK EG 24 56 #dayrout-0
- Ahmed_Gouda DF EG 36 53 #dayrout-1
- Mohamed_Hossam DF EG 27 52 #dayrout-2
- Ahmed_El_Sharkawi DF EG 21 51 #dayrout-3
- Seif_Wafaey DF EG 20 54 #dayrout-4
- Abdallah_Adel DF EG 25 53 #dayrout-5
- Youssef_Wael DF EG 23 52 #dayrout-6
- Mahmoud_El_Ziny DF EG 25 51 #dayrout-7
- Alaa_El_Badry MF EG 33 55 #dayrout-8
- Mohamed_Fayez MF EG 23 54 #dayrout-9
27 Adeoye_Ifeoluwa MF NG 22 53 #dayrout-10
- Samy_Sherif MF EG 27 52 #dayrout-11
- Mostafa_Okasha MF EG 20 55 #dayrout-12
- Mohamed_Ashraf_Marazik MF EG 20 54 #dayrout-13
- Mohamed_Hendy MF EG 26 53 #dayrout-14
7 Ahmed_Said FW EG 30 51 #dayrout-15
- Ahmed_Abdelrazak FW EG 32 54 #dayrout-16
- Mahmoud_Gamal FW EG 29 53 #dayrout-17
- Islam_Tamer FW EG 27 52 #dayrout-18
66 Abasi_Kyeyune FW UG 21 51 #dayrout-19
- Mohamed_Ibrahim FW EG 23 54 #dayrout-20
- Bogi FW EG 27 53 #dayrout-21
77 Abdulkareem_Mumuni FW NG 23 52 #dayrout-22
- John_Mbachu FW NG 30 51 #dayrout-23
- Basel_El_Khenini FW EG 25 54 #dayrout-24
`,
  "maleyat-kafr-el-zayat": `
- Mahmoud_Hamdi GK EG 31 56 #maleyat-kafr-el-zayat-0
- Youssef_Rahoma GK EG 30 55 #maleyat-kafr-el-zayat-1
- Mahmoud_Mangawy DF EG 28 52 #maleyat-kafr-el-zayat-2
- Mohamed_Abdelkader DF EG 27 51 #maleyat-kafr-el-zayat-3
- Basem_Adel DF EG 33 54 #maleyat-kafr-el-zayat-4
- Hesham_Yehia DF EG 28 53 #maleyat-kafr-el-zayat-5
- Ahmed_Riyad DF EG 37 52 #maleyat-kafr-el-zayat-6
- Ahmed_Zaki DF EG 27 51 #maleyat-kafr-el-zayat-7
- Mahmoud_Bassiouny DF EG 23 54 #maleyat-kafr-el-zayat-8
- Ahmed_Afifi MF EG 33 54 #maleyat-kafr-el-zayat-9
- Mohamed_Fares MF EG 23 53 #maleyat-kafr-el-zayat-10
- Mohamed_Ashraf MF EG 32 52 #maleyat-kafr-el-zayat-11
- Hussein_El_Badry MF EG 30 55 #maleyat-kafr-el-zayat-12
- Hassan_Tarek MF EG 31 54 #maleyat-kafr-el-zayat-13
- Amar_Sharaf_Eldin FW EG 31 52 #maleyat-kafr-el-zayat-14
- Mahmoud_Sotohi FW EG 23 51 #maleyat-kafr-el-zayat-15
- Mahmoud_Kamal FW EG 29 54 #maleyat-kafr-el-zayat-16
- Mahmoud_Salah FW EG 32 53 #maleyat-kafr-el-zayat-17
- Ahmed_Abou-Egela FW EG 26 52 #maleyat-kafr-el-zayat-18
- Youssef_Fawzi FW EG 24 51 #maleyat-kafr-el-zayat-19
- Mohamed_Osama FW EG 31 54 #maleyat-kafr-el-zayat-20
- Samuel_Amoto FW GH 30 53 #maleyat-kafr-el-zayat-21
- Mannan_Mudasiru FW GH 31 52 #maleyat-kafr-el-zayat-22
- Omar_Saoudi FW EG 23 51 #maleyat-kafr-el-zayat-23
- Shawky_El_Danin FW EG 20 54 #maleyat-kafr-el-zayat-24
`,
  "team-fc": `
1 Gamal_Salah GK EG 21 51 #team-fc-0
16 Ashraf_Kamal GK EG 26 50 #team-fc-1
2 Omar_Fathy DF EG 21 51 #team-fc-2
3 Fady_Abdelrahman DF EG 25 50 #team-fc-3
4 Nader_Ramadan DF EG 20 48 #team-fc-4
5 Mohamed_Tawfik DF EG 26 50 #team-fc-5
13 Nader_Darwish DF EG 27 49 #team-fc-6
15 Ayman_Talaat DF EG 27 48 #team-fc-7
22 Hassan_Rizk DF EG 23 50 #team-fc-8
6 Youssef_Nabil MF EG 21 51 #team-fc-9
8 Ziad_Mokhtar MF EG 22 50 #team-fc-10
10 Hossam_Halim MF EG 29 49 #team-fc-11
12 Mohamed_Mansour MF EG 27 48 #team-fc-12
14 Walid_Darwish MF EG 21 49 #team-fc-13
18 Sherif_Darwish MF EG 22 48 #team-fc-14
20 Mohamed_Soliman MF EG 25 50 #team-fc-15
7 Walid_Salah FW EG 20 51 #team-fc-16
9 Walid_Ezzat FW EG 28 50 #team-fc-17
11 Ehab_Badr FW EG 28 46 #team-fc-18
17 Mohamed_Abdelrahman FW EG 21 50 #team-fc-19
`,
  "mega-sport": `
1 Mostafa_Abdelaziz GK EG 25 51 #mega-sport-0
16 Ziad_Salah GK EG 28 50 #mega-sport-1
2 Hossam_Saad DF EG 22 51 #mega-sport-2
3 Reda_Mokhtar DF EG 24 50 #mega-sport-3
4 Nader_Anwar DF EG 20 48 #mega-sport-4
5 Fady_Talaat DF EG 26 50 #mega-sport-5
13 Hany_Osman DF EG 22 47 #mega-sport-6
15 Sameh_Said DF EG 23 48 #mega-sport-7
22 Ayman_Fawzi DF EG 24 49 #mega-sport-8
6 Mina_Labib MF EG 28 51 #mega-sport-9
8 Ibrahim_Fawzi MF EG 25 50 #mega-sport-10
10 Khaled_Abdelaziz MF EG 22 50 #mega-sport-11
12 Ziad_Fathy MF EG 26 48 #mega-sport-12
14 Sayed_Ragab MF EG 28 50 #mega-sport-13
18 Hassan_Shokry MF EG 23 46 #mega-sport-14
20 Bassem_Halim MF EG 25 47 #mega-sport-15
7 Ehab_Abdelrahman FW EG 28 51 #mega-sport-16
9 Hossam_Kamal FW EG 29 50 #mega-sport-17
11 Reda_Badr FW EG 22 47 #mega-sport-18
17 Mina_Fawzi FW EG 25 47 #mega-sport-19
`,
}
