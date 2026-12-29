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

/** The squads of the clubs above, parsed with every other squad (see lib/football/squads). */
export const secondTierRaw: Record<string, string> = {
  "ismaily": `
1 Islam_Rizk GK EG 21 58 #ismaily-0
16 Emad_Hegazy GK EG 21 57 #ismaily-1
2 Sayed_Anwar DF EG 27 58 #ismaily-2
3 Nader_Gaber DF EG 26 57 #ismaily-3
4 Khaled_Darwish DF EG 30 55 #ismaily-4
5 Hassan_Fathy DF EG 20 55 #ismaily-5
13 Mahmoud_Halim DF EG 24 53 #ismaily-6
15 Youssef_Darwish DF EG 29 54 #ismaily-7
22 Mahmoud_Kamal DF EG 22 55 #ismaily-8
6 Emad_Badr MF EG 22 58 #ismaily-9
8 Youssef_Halim MF EG 29 57 #ismaily-10
10 Mohamed_Fathy MF EG 27 56 #ismaily-11
12 Mohamed_Ramadan MF EG 30 56 #ismaily-12
14 Bassem_Mokhtar MF EG 21 53 #ismaily-13
18 Mina_Abdelaziz MF EG 29 56 #ismaily-14
20 Rami_Kamal MF EG 21 57 #ismaily-15
7 Ali_Talaat FW EG 20 58 #ismaily-16
9 Islam_Halim FW EG 27 57 #ismaily-17
11 Tarek_Shokry FW EG 30 56 #ismaily-18
17 Ali_Shokry FW EG 30 55 #ismaily-19
`,
  "farco": `
1 Tarek_Ezzat GK EG 24 57 #farco-0
16 Ziad_Rizk GK EG 24 56 #farco-1
2 Islam_Halim DF EG 21 57 #farco-2
3 Nader_Badr DF EG 21 56 #farco-3
4 Sameh_Ragab DF EG 30 55 #farco-4
5 Reda_Sabry DF EG 28 52 #farco-5
13 Ibrahim_Rizk DF EG 22 55 #farco-6
15 Mahmoud_Shaban DF EG 26 54 #farco-7
22 Tarek_Tawfik DF EG 27 55 #farco-8
6 Walid_Mokhtar MF EG 20 57 #farco-9
8 Sayed_Aziz MF EG 29 56 #farco-10
10 Reda_Saad MF EG 24 54 #farco-11
12 Fady_Osman MF EG 24 54 #farco-12
14 Rami_Darwish MF EG 22 54 #farco-13
18 Mostafa_Labib MF EG 30 52 #farco-14
20 Khaled_Said MF EG 28 54 #farco-15
7 Gamal_Sabry FW EG 21 57 #farco-16
9 Reda_Badr FW EG 25 56 #farco-17
11 Nader_Sabry FW EG 28 54 #farco-18
17 Ayman_Salah FW EG 23 52 #farco-19
`,
  "el-mansoura": `
1 Hossam_Osman GK EG 22 56 #el-mansoura-0
16 Reda_Salah GK EG 25 55 #el-mansoura-1
2 Ahmed_Badr DF EG 30 56 #el-mansoura-2
3 Ali_Tawfik DF EG 21 55 #el-mansoura-3
4 Reda_Aziz DF EG 26 51 #el-mansoura-4
5 Ziad_Kamal DF EG 26 54 #el-mansoura-5
13 Mahmoud_Sabry DF EG 30 53 #el-mansoura-6
15 Bassem_Abdelaziz DF EG 20 55 #el-mansoura-7
22 Rami_Osman DF EG 20 53 #el-mansoura-8
6 Mahmoud_Anwar MF EG 22 56 #el-mansoura-9
8 Islam_Fawzi MF EG 28 55 #el-mansoura-10
10 Ziad_Darwish MF EG 30 53 #el-mansoura-11
12 Sherif_Aziz MF EG 27 53 #el-mansoura-12
14 Mohamed_Saad MF EG 24 51 #el-mansoura-13
18 Ziad_Nabil MF EG 24 52 #el-mansoura-14
20 Ahmed_Tawfik MF EG 24 54 #el-mansoura-15
7 Rami_Fawzi FW EG 29 56 #el-mansoura-16
9 Karim_Salah FW EG 27 55 #el-mansoura-17
11 Reda_Gaber FW EG 28 55 #el-mansoura-18
17 Ali_Nabil FW EG 21 54 #el-mansoura-19
`,
  "proxy": `
1 Omar_Fathy GK EG 26 56 #proxy-0
16 Fady_Osman GK EG 25 55 #proxy-1
2 Nader_Talaat DF EG 28 56 #proxy-2
3 Gamal_Halim DF EG 24 55 #proxy-3
4 Youssef_Rizk DF EG 20 53 #proxy-4
5 Ali_Aziz DF EG 27 52 #proxy-5
13 Sameh_Kamal DF EG 22 51 #proxy-6
15 Hossam_Ramadan DF EG 23 54 #proxy-7
22 Karim_Salah DF EG 22 54 #proxy-8
6 Hany_Fathy MF EG 25 56 #proxy-9
8 Omar_Tawfik MF EG 28 55 #proxy-10
10 Ashraf_Halim MF EG 20 54 #proxy-11
12 Omar_Shaban MF EG 25 55 #proxy-12
14 Rami_Anwar MF EG 30 51 #proxy-13
18 Bassem_Anwar MF EG 23 55 #proxy-14
20 Ziad_Abdelaziz MF EG 24 54 #proxy-15
7 Ehab_Aziz FW EG 20 56 #proxy-16
9 Rami_Talaat FW EG 27 55 #proxy-17
11 Ali_Halim FW EG 29 53 #proxy-18
17 Hossam_Sabry FW EG 24 53 #proxy-19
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
1 Omar_Tawfik GK EG 28 55 #la-viena-0
16 Sherif_Sabry GK EG 28 54 #la-viena-1
2 Gamal_Labib DF EG 21 55 #la-viena-2
3 Sherif_Mokhtar DF EG 24 54 #la-viena-3
4 Mostafa_Gaber DF EG 22 50 #la-viena-4
5 Sameh_Salah DF EG 22 53 #la-viena-5
13 Tarek_Osman DF EG 23 53 #la-viena-6
15 Ali_Fathy DF EG 25 54 #la-viena-7
22 Ziad_Fahmy DF EG 28 52 #la-viena-8
6 Emad_Mansour MF EG 22 55 #la-viena-9
8 Mostafa_Zaki MF EG 22 54 #la-viena-10
10 Sayed_Hegazy MF EG 26 52 #la-viena-11
12 Islam_Shaban MF EG 27 53 #la-viena-12
14 Hassan_Labib MF EG 29 53 #la-viena-13
18 Youssef_Halim MF EG 22 53 #la-viena-14
20 Sayed_Nabil MF EG 27 51 #la-viena-15
7 Islam_Abdelaziz FW EG 20 55 #la-viena-16
9 Sayed_Abdelaziz FW EG 21 54 #la-viena-17
11 Walid_Soliman FW EG 22 54 #la-viena-18
17 Mahmoud_Nabil FW EG 29 52 #la-viena-19
`,
  "el-sekka-el-hadid": `
1 Omar_Osman GK EG 22 55 #el-sekka-el-hadid-0
16 Bassem_Talaat GK EG 26 54 #el-sekka-el-hadid-1
2 Ehab_Mansour DF EG 22 55 #el-sekka-el-hadid-2
3 Tarek_Shaban DF EG 28 54 #el-sekka-el-hadid-3
4 Mahmoud_Soliman DF EG 26 53 #el-sekka-el-hadid-4
5 Reda_Ragab DF EG 26 54 #el-sekka-el-hadid-5
13 Hany_Gaber DF EG 23 50 #el-sekka-el-hadid-6
15 Mostafa_Said DF EG 24 50 #el-sekka-el-hadid-7
22 Gamal_Said DF EG 25 52 #el-sekka-el-hadid-8
6 Mina_Ragab MF EG 23 55 #el-sekka-el-hadid-9
8 Hassan_Ragab MF EG 22 54 #el-sekka-el-hadid-10
10 Walid_Nabil MF EG 27 51 #el-sekka-el-hadid-11
12 Mahmoud_Ramadan MF EG 20 53 #el-sekka-el-hadid-12
14 Amr_Ezzat MF EG 25 50 #el-sekka-el-hadid-13
18 Reda_Darwish MF EG 23 50 #el-sekka-el-hadid-14
20 Sayed_Mokhtar MF EG 22 54 #el-sekka-el-hadid-15
7 Youssef_Ramadan FW EG 22 55 #el-sekka-el-hadid-16
9 Khaled_Halim FW EG 30 54 #el-sekka-el-hadid-17
11 Tarek_Labib FW EG 30 54 #el-sekka-el-hadid-18
17 Reda_Zaki FW EG 25 51 #el-sekka-el-hadid-19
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
1 Sayed_Abdelaziz GK EG 21 55 #el-entag-el-harby-0
16 Ashraf_Talaat GK EG 24 54 #el-entag-el-harby-1
2 Sameh_Anwar DF EG 22 55 #el-entag-el-harby-2
3 Youssef_Darwish DF EG 29 54 #el-entag-el-harby-3
4 Gamal_Mokhtar DF EG 21 53 #el-entag-el-harby-4
5 Bassem_Aziz DF EG 21 53 #el-entag-el-harby-5
13 Tarek_Hegazy DF EG 27 53 #el-entag-el-harby-6
15 Sameh_Soliman DF EG 27 50 #el-entag-el-harby-7
22 Tarek_Ezzat DF EG 21 52 #el-entag-el-harby-8
6 Hany_Abdelaziz MF EG 26 55 #el-entag-el-harby-9
8 Sayed_Zaki MF EG 23 54 #el-entag-el-harby-10
10 Hossam_Sabry MF EG 22 53 #el-entag-el-harby-11
12 Hany_Fawzi MF EG 21 53 #el-entag-el-harby-12
14 Fady_Saad MF EG 22 51 #el-entag-el-harby-13
18 Youssef_Talaat MF EG 27 54 #el-entag-el-harby-14
20 Ashraf_Zaki MF EG 30 51 #el-entag-el-harby-15
7 Hassan_Ragab FW EG 25 55 #el-entag-el-harby-16
9 Hany_Saad FW EG 29 54 #el-entag-el-harby-17
11 Sameh_Sabry FW EG 26 53 #el-entag-el-harby-18
17 Ali_Darwish FW EG 28 53 #el-entag-el-harby-19
`,
  "el-dakhleya": `
1 Ashraf_Nabil GK EG 20 54 #el-dakhleya-0
16 Sayed_Ramadan GK EG 26 53 #el-dakhleya-1
2 Nader_Mokhtar DF EG 29 54 #el-dakhleya-2
3 Ali_Rizk DF EG 23 53 #el-dakhleya-3
4 Hassan_Gaber DF EG 28 52 #el-dakhleya-4
5 Ashraf_Mansour DF EG 27 51 #el-dakhleya-5
13 Islam_Shokry DF EG 29 49 #el-dakhleya-6
15 Emad_Tawfik DF EG 27 49 #el-dakhleya-7
22 Sameh_Shaban DF EG 30 53 #el-dakhleya-8
6 Gamal_Fawzi MF EG 29 54 #el-dakhleya-9
8 Mohamed_Saad MF EG 27 53 #el-dakhleya-10
10 Mahmoud_Rizk MF EG 30 52 #el-dakhleya-11
12 Ahmed_Fahmy MF EG 21 51 #el-dakhleya-12
14 Mohamed_Zaki MF EG 28 53 #el-dakhleya-13
18 Mostafa_Shaban MF EG 26 50 #el-dakhleya-14
20 Mostafa_Zaki MF EG 30 49 #el-dakhleya-15
7 Mostafa_Sabry FW EG 28 54 #el-dakhleya-16
9 Mina_Ezzat FW EG 21 53 #el-dakhleya-17
11 Hossam_Mansour FW EG 24 51 #el-dakhleya-18
17 Bassem_Shokry FW EG 25 50 #el-dakhleya-19
`,
  "haras-el-hodoud": `
1 Emad_Soliman GK EG 23 54 #haras-el-hodoud-0
16 Ayman_Soliman GK EG 25 53 #haras-el-hodoud-1
2 Sherif_Salah DF EG 24 54 #haras-el-hodoud-2
3 Ziad_Shokry DF EG 26 53 #haras-el-hodoud-3
4 Youssef_Hegazy DF EG 27 51 #haras-el-hodoud-4
5 Emad_Anwar DF EG 29 52 #haras-el-hodoud-5
13 Bassem_Shokry DF EG 25 51 #haras-el-hodoud-6
15 Mina_Soliman DF EG 22 53 #haras-el-hodoud-7
22 Ashraf_Anwar DF EG 24 49 #haras-el-hodoud-8
6 Ayman_Ezzat MF EG 25 54 #haras-el-hodoud-9
8 Ehab_Ezzat MF EG 20 53 #haras-el-hodoud-10
10 Nader_Darwish MF EG 23 52 #haras-el-hodoud-11
12 Omar_Fathy MF EG 22 51 #haras-el-hodoud-12
14 Ibrahim_Kamal MF EG 25 50 #haras-el-hodoud-13
18 Hassan_Ramadan MF EG 27 53 #haras-el-hodoud-14
20 Walid_Fathy MF EG 27 50 #haras-el-hodoud-15
7 Ayman_Nabil FW EG 22 54 #haras-el-hodoud-16
9 Karim_Osman FW EG 28 53 #haras-el-hodoud-17
11 Mostafa_Darwish FW EG 29 52 #haras-el-hodoud-18
17 Tarek_Mansour FW EG 27 49 #haras-el-hodoud-19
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
1 Walid_Saad GK EG 29 53 #baladeyet-el-mahalla-0
16 Ahmed_Abdelrahman GK EG 27 52 #baladeyet-el-mahalla-1
2 Mina_Zaki DF EG 30 53 #baladeyet-el-mahalla-2
3 Sayed_Fathy DF EG 21 52 #baladeyet-el-mahalla-3
4 Hossam_Aziz DF EG 22 51 #baladeyet-el-mahalla-4
5 Bassem_Fawzi DF EG 28 50 #baladeyet-el-mahalla-5
13 Ibrahim_Aziz DF EG 27 48 #baladeyet-el-mahalla-6
15 Nader_Aziz DF EG 25 48 #baladeyet-el-mahalla-7
22 Bassem_Labib DF EG 28 51 #baladeyet-el-mahalla-8
6 Emad_Said MF EG 22 53 #baladeyet-el-mahalla-9
8 Nader_Zaki MF EG 21 52 #baladeyet-el-mahalla-10
10 Hossam_Sabry MF EG 27 48 #baladeyet-el-mahalla-11
12 Amr_Fahmy MF EG 30 49 #baladeyet-el-mahalla-12
14 Amr_Darwish MF EG 22 48 #baladeyet-el-mahalla-13
18 Ehab_Ragab MF EG 23 51 #baladeyet-el-mahalla-14
20 Hossam_Abdelrahman MF EG 25 50 #baladeyet-el-mahalla-15
7 Amr_Halim FW EG 26 53 #baladeyet-el-mahalla-16
9 Ibrahim_Shaban FW EG 23 52 #baladeyet-el-mahalla-17
11 Ali_Halim FW EG 29 49 #baladeyet-el-mahalla-18
17 Sayed_Mansour FW EG 28 52 #baladeyet-el-mahalla-19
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
1 Ibrahim_Mokhtar GK EG 28 53 #kahrabaa-ismailia-0
16 Karim_Abdelaziz GK EG 28 52 #kahrabaa-ismailia-1
2 Emad_Saad DF EG 27 53 #kahrabaa-ismailia-2
3 Mina_Zaki DF EG 25 52 #kahrabaa-ismailia-3
4 Mahmoud_Ramadan DF EG 22 51 #kahrabaa-ismailia-4
5 Emad_Fathy DF EG 26 49 #kahrabaa-ismailia-5
13 Mostafa_Osman DF EG 21 48 #kahrabaa-ismailia-6
15 Omar_Shaban DF EG 22 49 #kahrabaa-ismailia-7
22 Ibrahim_Tawfik DF EG 21 51 #kahrabaa-ismailia-8
6 Fady_Said MF EG 23 53 #kahrabaa-ismailia-9
8 Karim_Abdelrahman MF EG 30 52 #kahrabaa-ismailia-10
10 Karim_Mokhtar MF EG 30 48 #kahrabaa-ismailia-11
12 Mostafa_Said MF EG 27 52 #kahrabaa-ismailia-12
14 Ali_Labib MF EG 24 52 #kahrabaa-ismailia-13
18 Sameh_Abdelaziz MF EG 21 48 #kahrabaa-ismailia-14
20 Hany_Salah MF EG 28 48 #kahrabaa-ismailia-15
7 Sherif_Halim FW EG 27 53 #kahrabaa-ismailia-16
9 Tarek_Sabry FW EG 22 52 #kahrabaa-ismailia-17
11 Ziad_Abdelrahman FW EG 24 50 #kahrabaa-ismailia-18
17 Gamal_Rizk FW EG 28 48 #kahrabaa-ismailia-19
`,
  "tanta": `
1 Ehab_Mokhtar GK EG 21 52 #tanta-0
16 Mohamed_Zaki GK EG 30 51 #tanta-1
2 Mostafa_Abdelaziz DF EG 27 52 #tanta-2
3 Nader_Osman DF EG 23 51 #tanta-3
4 Islam_Abdelrahman DF EG 30 48 #tanta-4
5 Omar_Abdelaziz DF EG 24 48 #tanta-5
13 Reda_Shokry DF EG 28 51 #tanta-6
15 Rami_Abdelaziz DF EG 23 50 #tanta-7
22 Islam_Mokhtar DF EG 20 49 #tanta-8
6 Ahmed_Saad MF EG 27 52 #tanta-9
8 Reda_Osman MF EG 30 51 #tanta-10
10 Mina_Halim MF EG 26 49 #tanta-11
12 Hany_Anwar MF EG 23 50 #tanta-12
14 Karim_Said MF EG 27 51 #tanta-13
18 Tarek_Said MF EG 27 47 #tanta-14
20 Sameh_Tawfik MF EG 26 50 #tanta-15
7 Tarek_Halim FW EG 26 52 #tanta-16
9 Hassan_Darwish FW EG 26 51 #tanta-17
11 Ibrahim_Sabry FW EG 22 50 #tanta-18
17 Mahmoud_Shaban FW EG 26 49 #tanta-19
`,
  "dayrout": `
1 Omar_Nabil GK EG 22 52 #dayrout-0
16 Fady_Soliman GK EG 27 51 #dayrout-1
2 Gamal_Aziz DF EG 23 52 #dayrout-2
3 Tarek_Aziz DF EG 28 51 #dayrout-3
4 Mahmoud_Rizk DF EG 27 51 #dayrout-4
5 Hassan_Labib DF EG 26 49 #dayrout-5
13 Ehab_Fawzi DF EG 24 47 #dayrout-6
15 Ibrahim_Tawfik DF EG 26 50 #dayrout-7
22 Ashraf_Gaber DF EG 30 49 #dayrout-8
6 Tarek_Sabry MF EG 26 52 #dayrout-9
8 Ehab_Halim MF EG 26 51 #dayrout-10
10 Hossam_Fawzi MF EG 21 48 #dayrout-11
12 Islam_Gaber MF EG 29 50 #dayrout-12
14 Ali_Gaber MF EG 30 50 #dayrout-13
18 Islam_Hegazy MF EG 20 49 #dayrout-14
20 Khaled_Salah MF EG 30 50 #dayrout-15
7 Ayman_Zaki FW EG 30 52 #dayrout-16
9 Ali_Aziz FW EG 22 51 #dayrout-17
11 Khaled_Zaki FW EG 25 48 #dayrout-18
17 Sherif_Abdelaziz FW EG 28 50 #dayrout-19
`,
  "maleyat-kafr-el-zayat": `
1 Karim_Ezzat GK EG 29 52 #maleyat-kafr-el-zayat-0
16 Hany_Said GK EG 29 51 #maleyat-kafr-el-zayat-1
2 Ali_Talaat DF EG 29 52 #maleyat-kafr-el-zayat-2
3 Mahmoud_Shaban DF EG 30 51 #maleyat-kafr-el-zayat-3
4 Fady_Sabry DF EG 22 49 #maleyat-kafr-el-zayat-4
5 Ashraf_Ramadan DF EG 28 50 #maleyat-kafr-el-zayat-5
13 Sherif_Shaban DF EG 27 50 #maleyat-kafr-el-zayat-6
15 Ashraf_Soliman DF EG 22 50 #maleyat-kafr-el-zayat-7
22 Mohamed_Hegazy DF EG 30 50 #maleyat-kafr-el-zayat-8
6 Ali_Abdelrahman MF EG 26 52 #maleyat-kafr-el-zayat-9
8 Hossam_Labib MF EG 23 51 #maleyat-kafr-el-zayat-10
10 Sameh_Gaber MF EG 27 50 #maleyat-kafr-el-zayat-11
12 Hassan_Zaki MF EG 25 51 #maleyat-kafr-el-zayat-12
14 Rami_Abdelaziz MF EG 28 47 #maleyat-kafr-el-zayat-13
18 Khaled_Said MF EG 25 49 #maleyat-kafr-el-zayat-14
20 Mohamed_Mansour MF EG 26 51 #maleyat-kafr-el-zayat-15
7 Khaled_Badr FW EG 21 52 #maleyat-kafr-el-zayat-16
9 Ziad_Labib FW EG 28 51 #maleyat-kafr-el-zayat-17
11 Hassan_Talaat FW EG 21 50 #maleyat-kafr-el-zayat-18
17 Hany_Kamal FW EG 22 49 #maleyat-kafr-el-zayat-19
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
};
