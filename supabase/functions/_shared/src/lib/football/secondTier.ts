// @ts-nocheck
/**
 * The division below each league: the clubs that can come up.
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
 * The clubs are the real ones of the Egyptian Second Division A: names, cities and stadiums.
 * The squads are the game's own estimates, in the same style as the small clubs of egypt.ts -
 * the men are placeholders for that club's real list, rated under the weakest Premier League
 * squad (Canal, 58 average) so a promoted side has to fight to stay up. Edit any line like any
 * other squad; the header of egypt.ts says how.
 *
 * Crests are placeholders: replace public/club-logos/<id>.svg with the real one.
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
    { id: "el-qanah", name: "El Qanah", city: "Ismailia", stadium: "El Qanah Stadium", logo: "/club-logos/el-qanah.svg", colors: ["#1f6f3f", "#f5d400"], rating: 64 },
    { id: "fc-masar", name: "FC Masar", city: "Cairo", stadium: "Masar Stadium", logo: "/club-logos/fc-masar.svg", colors: ["#0f4c81", "#ffffff"], rating: 63 },
    { id: "telecom-egypt", name: "Telecom Egypt", city: "Cairo", stadium: "Telecom Egypt Stadium", logo: "/club-logos/telecom-egypt.svg", colors: ["#7b1e3b", "#f2c14e"], rating: 63 },
    { id: "el-entag-el-harby", name: "El Entag El Harby", city: "Cairo", stadium: "El Entag El Harby Stadium", logo: "/club-logos/el-entag-el-harby.svg", colors: ["#1d3f6e", "#c8a24a"], rating: 62 },
    { id: "el-sekka-el-hadid", name: "El Sekka El Hadid", city: "Cairo", stadium: "El Sekka El Hadid Stadium", logo: "/club-logos/el-sekka-el-hadid.svg", colors: ["#2f6b2f", "#111111"], rating: 61 },
    { id: "el-dakhleya", name: "El Dakhleya", city: "Cairo", stadium: "El Dakhleya Stadium", logo: "/club-logos/el-dakhleya.svg", colors: ["#8a1c1c", "#f5f5f5"], rating: 61 },
  ],
};

/** The second division of a league, by its base id (a room id such as "room:..." included). */
export function secondTierOf(leagueId: string | null | undefined): SecondTierClub[] {
  const base = String(leagueId ?? "").split(":")[0].split("|")[0];
  return secondTier[base] ?? [];
}

export const secondTierClub = (clubId: string | null | undefined): SecondTierClub | null =>
  Object.values(secondTier).flat().find((c) => c.id === clubId) ?? null;

/** The squads of the clubs above, parsed with every other squad (see lib/football/squads). */
export const secondTierRaw: Record<string, string> = {
  "el-qanah": `
1 Hossam_Hegazy GK EG 26 58 #el-qanah-0
16 Ehab_Badr GK EG 27 57 #el-qanah-1
2 Bassem_Zaki DF EG 23 58 #el-qanah-2
3 Hassan_Tawfik DF EG 20 57 #el-qanah-3
4 Karim_Sabry DF EG 24 56 #el-qanah-4
5 Hassan_Said DF EG 30 55 #el-qanah-5
13 Omar_Fahmy DF EG 30 55 #el-qanah-6
15 Nader_Mokhtar DF EG 27 55 #el-qanah-7
22 Rami_Shaban DF EG 27 53 #el-qanah-8
6 Ehab_Gaber MF EG 29 58 #el-qanah-9
8 Reda_Ramadan MF EG 26 57 #el-qanah-10
10 Sameh_Salah MF EG 21 57 #el-qanah-11
12 Bassem_Ramadan MF EG 28 56 #el-qanah-12
14 Reda_Anwar MF EG 22 56 #el-qanah-13
18 Islam_Sabry MF EG 30 57 #el-qanah-14
20 Ibrahim_Nabil MF EG 21 54 #el-qanah-15
7 Walid_Hegazy FW EG 30 58 #el-qanah-16
9 Mohamed_Zaki FW EG 27 57 #el-qanah-17
11 Nader_Labib FW EG 21 56 #el-qanah-18
17 Reda_Gaber FW EG 28 57 #el-qanah-19
`,
  "fc-masar": `
1 Amr_Darwish GK EG 21 57 #fc-masar-0
16 Ali_Mokhtar GK EG 26 56 #fc-masar-1
2 Mina_Hegazy DF EG 23 57 #fc-masar-2
3 Omar_Aziz DF EG 29 56 #fc-masar-3
4 Ali_Fahmy DF EG 20 56 #fc-masar-4
5 Rami_Badr DF EG 27 54 #fc-masar-5
13 Mohamed_Nabil DF EG 20 56 #fc-masar-6
15 Gamal_Fawzi DF EG 30 55 #fc-masar-7
22 Mahmoud_Badr DF EG 22 53 #fc-masar-8
6 Mohamed_Ezzat MF EG 26 57 #fc-masar-9
8 Amr_Zaki MF EG 27 56 #fc-masar-10
10 Walid_Darwish MF EG 26 55 #fc-masar-11
12 Sherif_Salah MF EG 27 54 #fc-masar-12
14 Ahmed_Sabry MF EG 20 53 #fc-masar-13
18 Bassem_Aziz MF EG 25 54 #fc-masar-14
20 Hany_Darwish MF EG 27 52 #fc-masar-15
7 Hossam_Zaki FW EG 21 57 #fc-masar-16
9 Ehab_Mansour FW EG 29 56 #fc-masar-17
11 Hossam_Darwish FW EG 30 55 #fc-masar-18
17 Ahmed_Kamal FW EG 25 54 #fc-masar-19
`,
  "telecom-egypt": `
1 Rami_Salah GK EG 26 57 #telecom-egypt-0
16 Rami_Nabil GK EG 30 56 #telecom-egypt-1
2 Walid_Darwish DF EG 28 57 #telecom-egypt-2
3 Emad_Shokry DF EG 23 56 #telecom-egypt-3
4 Emad_Badr DF EG 24 54 #telecom-egypt-4
5 Khaled_Shaban DF EG 29 54 #telecom-egypt-5
13 Islam_Fahmy DF EG 26 54 #telecom-egypt-6
15 Omar_Kamal DF EG 26 52 #telecom-egypt-7
22 Islam_Abdelrahman DF EG 24 53 #telecom-egypt-8
6 Sameh_Ezzat MF EG 21 57 #telecom-egypt-9
8 Ibrahim_Nabil MF EG 30 56 #telecom-egypt-10
10 Hassan_Kamal MF EG 20 55 #telecom-egypt-11
12 Islam_Tawfik MF EG 25 55 #telecom-egypt-12
14 Youssef_Fathy MF EG 23 54 #telecom-egypt-13
18 Amr_Shokry MF EG 24 55 #telecom-egypt-14
20 Sameh_Darwish MF EG 29 54 #telecom-egypt-15
7 Rami_Saad FW EG 28 57 #telecom-egypt-16
9 Hassan_Ezzat FW EG 26 56 #telecom-egypt-17
11 Mahmoud_Ragab FW EG 28 54 #telecom-egypt-18
17 Nader_Mokhtar FW EG 24 55 #telecom-egypt-19
`,
  "el-entag-el-harby": `
1 Reda_Talaat GK EG 27 56 #el-entag-el-harby-0
16 Mahmoud_Mokhtar GK EG 28 55 #el-entag-el-harby-1
2 Hassan_Tawfik DF EG 28 56 #el-entag-el-harby-2
3 Bassem_Shaban DF EG 24 55 #el-entag-el-harby-3
4 Ibrahim_Salah DF EG 22 54 #el-entag-el-harby-4
5 Mohamed_Hegazy DF EG 24 53 #el-entag-el-harby-5
13 Mostafa_Anwar DF EG 25 55 #el-entag-el-harby-6
15 Ibrahim_Anwar DF EG 22 55 #el-entag-el-harby-7
22 Hassan_Anwar DF EG 27 52 #el-entag-el-harby-8
6 Hossam_Gaber MF EG 22 56 #el-entag-el-harby-9
8 Mina_Labib MF EG 27 55 #el-entag-el-harby-10
10 Omar_Shaban MF EG 21 53 #el-entag-el-harby-11
12 Sayed_Saad MF EG 24 51 #el-entag-el-harby-12
14 Sameh_Osman MF EG 26 53 #el-entag-el-harby-13
18 Mohamed_Shaban MF EG 26 52 #el-entag-el-harby-14
20 Ibrahim_Gaber MF EG 24 54 #el-entag-el-harby-15
7 Mahmoud_Saad FW EG 25 56 #el-entag-el-harby-16
9 Bassem_Halim FW EG 21 55 #el-entag-el-harby-17
11 Amr_Osman FW EG 30 53 #el-entag-el-harby-18
17 Omar_Said FW EG 20 54 #el-entag-el-harby-19
`,
  "el-sekka-el-hadid": `
1 Gamal_Zaki GK EG 23 55 #el-sekka-el-hadid-0
16 Omar_Badr GK EG 28 54 #el-sekka-el-hadid-1
2 Bassem_Shaban DF EG 26 55 #el-sekka-el-hadid-2
3 Amr_Ezzat DF EG 25 54 #el-sekka-el-hadid-3
4 Karim_Fawzi DF EG 29 52 #el-sekka-el-hadid-4
5 Hany_Nabil DF EG 29 52 #el-sekka-el-hadid-5
13 Mohamed_Kamal DF EG 26 53 #el-sekka-el-hadid-6
15 Rami_Badr DF EG 26 54 #el-sekka-el-hadid-7
22 Emad_Mokhtar DF EG 24 52 #el-sekka-el-hadid-8
6 Karim_Tawfik MF EG 23 55 #el-sekka-el-hadid-9
8 Gamal_Kamal MF EG 28 54 #el-sekka-el-hadid-10
10 Ahmed_Tawfik MF EG 24 51 #el-sekka-el-hadid-11
12 Khaled_Soliman MF EG 29 54 #el-sekka-el-hadid-12
14 Tarek_Hegazy MF EG 23 53 #el-sekka-el-hadid-13
18 Youssef_Badr MF EG 29 53 #el-sekka-el-hadid-14
20 Sayed_Shaban MF EG 30 54 #el-sekka-el-hadid-15
7 Nader_Halim FW EG 20 55 #el-sekka-el-hadid-16
9 Youssef_Saad FW EG 23 54 #el-sekka-el-hadid-17
11 Mohamed_Anwar FW EG 23 52 #el-sekka-el-hadid-18
17 Reda_Fahmy FW EG 26 53 #el-sekka-el-hadid-19
`,
  "el-dakhleya": `
1 Hossam_Ramadan GK EG 20 55 #el-dakhleya-0
16 Bassem_Said GK EG 26 54 #el-dakhleya-1
2 Youssef_Ezzat DF EG 23 55 #el-dakhleya-2
3 Mostafa_Sabry DF EG 21 54 #el-dakhleya-3
4 Ashraf_Shaban DF EG 30 54 #el-dakhleya-4
5 Karim_Anwar DF EG 23 52 #el-dakhleya-5
13 Gamal_Saad DF EG 25 50 #el-dakhleya-6
15 Gamal_Labib DF EG 27 52 #el-dakhleya-7
22 Amr_Aziz DF EG 25 51 #el-dakhleya-8
6 Hossam_Sabry MF EG 24 55 #el-dakhleya-9
8 Rami_Tawfik MF EG 27 54 #el-dakhleya-10
10 Hossam_Gaber MF EG 21 52 #el-dakhleya-11
12 Ahmed_Shokry MF EG 30 52 #el-dakhleya-12
14 Ayman_Saad MF EG 21 53 #el-dakhleya-13
18 Emad_Fathy MF EG 27 52 #el-dakhleya-14
20 Hossam_Said MF EG 22 52 #el-dakhleya-15
7 Khaled_Fathy FW EG 26 55 #el-dakhleya-16
9 Rami_Nabil FW EG 29 54 #el-dakhleya-17
11 Ahmed_Fahmy FW EG 20 54 #el-dakhleya-18
17 Gamal_Kamal FW EG 26 54 #el-dakhleya-19
`,
};
