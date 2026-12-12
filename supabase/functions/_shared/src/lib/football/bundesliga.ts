// @ts-nocheck
/**
 * Bundesliga, 2026/27: the 18 clubs of the league and their first teams.
 *
 * Where the data comes from (read 12 December 2026)
 *   clubs    id, name, city and stadium: the 2026/27 Bundesliga season page
 *            (en.wikipedia.org/wiki/2026–27_Bundesliga), from its "Stadiums and
 *            locations" table. Promoted for this season: Schalke 04, SV Elversberg
 *            and SC Paderborn (through the play-off); relegated: Wolfsburg,
 *            Heidenheim, St. Pauli.
 *   squads   The "Current squad" section of each club's article, read through the
 *            Wikipedia API on 12 December 2026. The squad template carries the shirt
 *            number, position, nationality and name, in no fixed parameter order.
 *   ages     From each player's birth date, as the age he has on 1 December 2026,
 *            the same rule the other leagues follow. Squad members whose article
 *            gives no birth date are NOT in this file; they are listed at the end
 *            of this header so the gap is visible instead of hidden.
 *   ratings  Estimates on the game's own scale (Premier League median 74, best eleven
 *            around 86; Egyptian League median 62). They are NOT official figures and
 *            are not read from any source: the club's current league position sets a
 *            base, and a player's place in his club's queue at his position moves him
 *            up or down from it. Treat them as a starting point to be tuned.
 *   colours  Approximate club colours for the picker and the kits, not official
 *            specifications.
 *
 * Line format: number name position nationality age rating
 * "_" inside a name is a space. ids are `<club>-<line number>`, so a new player goes at
 * the END of his club's block: inserting one in the middle renames everyone under him.
 * After any change here run `npx tsx scripts/gen-base-club.ts` so the server knows who
 * starts where.
 */

import { euroLogo } from "./europeClubs.ts";

export type BundesligaClub = {
  id: string;
  name: string;
  city: string;
  stadium: string;
  logo: string;
  /** shirt colours, home then change: used by the club picker and by kits.ts */
  colors: [string, string];
};

const club = (id: string, name: string, city: string, stadium: string, a: string, b: string): BundesligaClub =>
  ({ id, name, city, stadium, logo: euroLogo(id === "hoffenheim" ? "tsg-hoffenheim" : id), colors: [a, b] });

/** The 18 clubs of the Bundesliga 2026/27. */
export const bundesligaClubs: BundesligaClub[] = [
  club("bayern-munich", "Bayern Munich", "Munich", "Allianz Arena", "#dc052d", "#0066b2"),
  club("borussia-dortmund", "Borussia Dortmund", "Dortmund", "Signal Iduna Park", "#fde100", "#000000"),
  club("bayer-leverkusen", "Bayer Leverkusen", "Leverkusen", "BayArena", "#e32221", "#000000"),
  club("freiburg", "SC Freiburg", "Freiburg im Breisgau", "Europa-Park Stadion", "#e2001a", "#ffffff"),
  club("rb-leipzig", "RB Leipzig", "Leipzig", "Red Bull Arena", "#dd0741", "#ffffff"),
  club("werder-bremen", "SV Werder Bremen", "Bremen", "Weserstadion", "#1d9053", "#ffffff"),
  club("eintracht-frankfurt", "Eintracht Frankfurt", "Frankfurt", "Deutsche Bank Park", "#e1000f", "#000000"),
  club("augsburg", "FC Augsburg", "Augsburg", "WWK Arena", "#ba3733", "#46714d"),
  club("mainz-05", "Mainz 05", "Mainz", "MEWA Arena", "#c3141e", "#ffffff"),
  club("elversberg", "SV Elversberg", "Spiesen-Elversberg", "Waldstadion an der Kaiserlinde", "#000000", "#e30613"),
  club("hamburger-sv", "Hamburger SV", "Hamburg", "Volksparkstadion", "#0f4c96", "#000000"),
  club("vfb-stuttgart", "VfB Stuttgart", "Stuttgart", "MHPArena", "#e32219", "#ffffff"),
  club("koln", "1. FC Köln", "Cologne", "RheinEnergieStadion", "#ed1c24", "#ffffff"),
  club("paderborn", "SC Paderborn", "Paderborn", "Home Deluxe Arena", "#0a2f6b", "#ffffff"),
  club("hoffenheim", "TSG Hoffenheim", "Sinsheim", "PreZero Arena", "#1961b5", "#ffffff"),
  club("schalke-04", "Schalke 04", "Gelsenkirchen", "Veltins-Arena", "#004d9d", "#ffffff"),
  club("union-berlin", "Union Berlin", "Berlin", "Stadion An der Alten Försterei", "#eb1923", "#ffe500"),
  club("monchengladbach", "Borussia Mönchengladbach", "Mönchengladbach", "Borussia-Park", "#000000", "#00a650"),
];

/** Starting strength of each club, used by the match simulation (same scale as the Premier League table). */
export const bundesligaRatings: Record<string, number> = {
  "bayern-munich": 79,
  "borussia-dortmund": 78,
  "bayer-leverkusen": 77,
  "freiburg": 76,
  "rb-leipzig": 74,
  "werder-bremen": 73,
  "eintracht-frankfurt": 72,
  "augsburg": 71,
  "mainz-05": 70,
  "elversberg": 69,
  "hamburger-sv": 68,
  "vfb-stuttgart": 66,
  "koln": 65,
  "paderborn": 64,
  "hoffenheim": 63,
  "schalke-04": 62,
  "union-berlin": 61,
  "monchengladbach": 59,
};

export const bundesligaTiers: Record<string, "elite" | "mid" | "small"> = {
  "bayern-munich": "elite",
  "borussia-dortmund": "elite",
  "bayer-leverkusen": "elite",
  "freiburg": "elite",
  "rb-leipzig": "elite",
  "werder-bremen": "mid",
  "eintracht-frankfurt": "mid",
  "augsburg": "mid",
  "mainz-05": "mid",
  "elversberg": "mid",
  "hamburger-sv": "mid",
  "vfb-stuttgart": "mid",
  "koln": "mid",
  "paderborn": "small",
  "hoffenheim": "small",
  "schalke-04": "small",
  "union-berlin": "small",
  "monchengladbach": "small",
};

export const bundesligaColors: Record<string, string> = Object.fromEntries(bundesligaClubs.map((c) => [c.id, c.colors[0] === "#ffffff" ? c.colors[1] : c.colors[0]]));

/** The squads, in the shared line format. */
export const bundesligaRaw: Record<string, string> = {
  "bayern-munich": `
1 Manuel_Neuer GK DE 40 84
26 Sven_Ulreich GK DE 38 82
40 Jonas_Urbig GK DE 23 79
2 Dayot_Upamecano DF FR 28 85
4 Jonathan_Tah DF DE 30 80
19 Alphonso_Davies DF CA 26 77
23 Sacha_Boey DF FR 26 74
44 Josip_Stanišić DF HR 26 74
6 Joshua_Kimmich MF DE 31 85
8 Tom_Bischof MF DE 21 83
10 Jamal_Musiala MF DE 23 80
27 Konrad_Laimer MF AT 29 80
34 Ismael_Saibari MF MA 25 77
39 Bara_Sapoko_Ndiaye MF SN 18 77
42 Lennart_Karl MF DE 18 74
47 David_Santos_Daiber MF PT 19 74
7 Serge_Gnabry FW DE 31 85
9 Harry_Kane FW EN 33 83
17 Michael_Olise FW FR 24 80
`,
  "borussia-dortmund": `
1 Gregor_Kobel GK CH 28 83
30 Patrick_Drewes GK DE 33 81
4 Nico_Schlotterbeck DF DE 27 82
22 Joane_Gadou DF FR 19 79
26 Julian_Ryerson DF NO 29 76
36 Kauã_Prates DF BR 18 76
39 Filippo_Mane DF IT 21 73
42 Jan-Luca_Riedl DF DE 17 73
49 Luca_Reggiani DF IT 18 73
7 Jobe_Bellingham MF EN 21 84
8 Felix_Nmecha MF DE 26 82
14 Maximilian_Beier MF DE 24 79
17 Carney_Chukwuemeka MF AT 23 79
18 Ethan_Nwaneri MF EN 19 76
19 Konstantinos_Karetsas MF GR 19 76
20 Marcel_Sabitzer MF AT 32 73
23 Emre_Can MF DE 32 73
25 Joey_Veerman MF NL 28 73
28 Justin_Lerma MF EC 18 73
44 Enzo_dos_Santos MF LU 17 73
45 Giannis_Konstantelias MF GR 23 73
48 Mussa_Kaba MF DE 18 73
9 Serhou_Guirassy FW GN 30 84
40 Samuele_Inácio FW IT 18 79
41 Mathis_Albert FW US 17 79
`,
  "bayer-leverkusen": `
1 Mark_Flekken GK NL 33 82
28 Janis_Blaswich GK DE 35 80
36 Niklas_Lomb GK DE 33 77
2 Facundo_Medina DF AR 27 83
4 Jarell_Quansah DF EN 23 78
5 Loïc_Badé DF FR 26 78
12 Edmond_Tapsoba DF BF 27 75
15 Tim_Oermann DF DE 23 75
20 Guéla_Doué DF CI 24 72
6 Equi_Fernández MF AR 24 83
7 Jonas_Hofmann MF DE 34 81
8 Robert_Andrich MF DE 32 78
18 Kennet_Eichhorn MF DE 17 78
24 Aleix_García MF ES 29 75
30 Ibrahim_Maza MF DZ 21 75
42 Montrell_Culbreath MF DE 19 72
9 Afonso_Moreira FW PT 21 83
10 Malik_Tillman FW US 24 81
11 Martin_Terrier FW FR 29 78
14 Patrik_Schick FW CZ 30 78
17 Lucas_Vázquez FW ES 35 75
19 Moussa_Diaby FW FR 27 75
22 Victor_Boniface FW NG 25 72
23 Nathan_Tella FW NG 27 72
29 Eliesse_Ben_Seghir FW MA 21 72
35 Christian_Kofane FW CM 20 72
`,
  "freiburg": `
1 Mio_Backhaus GK DE 22 81
24 Jannik_Huth GK DE 32 76
3 Philipp_Lienhart DF AT 30 82
5 Anthony_Jung DF DE 35 80
17 Lukas_Kübler DF DE 34 77
28 Matthias_Ginter DF DE 32 74
29 Philipp_Treu DF DE 25 74
33 Jordy_Makengo DF CD 25 71
37 Max_Rosenfelder DF DE 23 71
43 Bruno_Ogbus DF CH 20 71
6 Patrick_Osterhage MF DE 26 82
8 Maximilian_Eggestein MF DE 29 80
14 Yuito_Suzuki MF JP 25 77
16 Yannik_Engelhardt MF DE 25 77
20 Rihito_Yamamoto MF JP 24 74
23 Florent_Muslija MF XK 28 71
32 Vincenzo_Grifo MF IT 33 71
7 Derry_Scherhant FW DE 24 82
9 Lucas_Höler FW DE 32 80
22 Cyriaque_Irié FW BF 21 77
31 Igor_Matanović FW HR 23 77
42 Keisuke_Gotō FW JP 21 74
`,
  "rb-leipzig": `
1 Ørjan_Nyland GK NO 36 79
25 Leopold_Zingerle GK DE 32 77
26 Maarten_Vandevoordt GK BE 24 74
2 Abdoul_Koné DF FR 21 80
3 Maxime_Estève DF FR 24 78
4 Willi_Orbán DF HU 34 75
16 Lukas_Klostermann DF DE 30 75
22 David_Raum DF DE 28 72
23 Castello_Lukeba DF FR 23 69
35 Max_Finkgräfe DF DE 22 69
39 Benjamin_Henrichs DF DE 29 69
6 Ezechiel_Banzuzi MF CD 21 80
8 Assan_Ouédraogo MF DE 20 78
10 Brajan_Gruda MF DE 22 75
13 Nicolas_Seiwald MF AT 25 75
14 Christoph_Baumgartner MF AT 27 72
20 Rocco_Reitz MF DE 24 72
21 Neil_El_Aynaoui MF MA 25 69
30 Andrija_Maksimović MF RS 19 69
47 Viggo_Gebel MF DE 19 69
7 Antonio_Nusa FW NO 21 80
9 Marc_Guiu FW ES 20 78
11 Johan_Bakayoko FW BE 23 75
27 Tidiam_Gomis FW FR 20 75
28 Christopher_Nkunku FW FR 29 72
45 Samba_Konaté FW FR 17 69
`,
  "werder-bremen": `
25 Markus_Kolke GK DE 36 78
2 Olivier_Deman DF BE 26 79
3 Oskar_Wójcik DF PL 23 77
4 Niklas_Stark DF DE 31 74
5 Amos_Pieper DF DE 28 74
8 Mitchell_Weiser DF DE 32 71
27 Felix_Agu DF NG 27 68
6 Jens_Stage MF DK 30 79
14 Senne_Lynen MF BE 27 77
15 Ludovit_Reis MF SK 26 74
18 Eren_Dinkçi MF TR 24 74
23 Dariusz_Stalmach MF PL 20 71
9 Keke_Topp FW DE 22 79
10 Niclas_Füllkrug FW DE 33 77
11 Justin_Njinmah FW DE 26 74
17 Marco_Grüll FW AT 28 74
19 Kenny_Quetant FW HT 20 71
26 Cedric_Itten FW CH 29 71
`,
  "eintracht-frankfurt": `
1 Noah_Atubolu GK DE 24 77
33 Jens_Grahl GK DE 38 75
40 Kauã_Santos GK BR 23 72
2 Elias_Baum DF DE 21 78
3 Lilian_Brassier DF TG 27 76
4 Robin_Koch DF DE 30 73
22 Timothy_Chandler DF US 36 70
26 Keita_Kosugi DF JP 20 70
34 Nnamdi_Collins DF DE 22 67
6 Oscar_Højlund MF DK 21 78
8 Farès_Chaïbi MF DZ 24 76
23 Niko_Iličević MF DE 16 73
25 Raphael_Onyedika MF NG 25 70
27 Mario_Götze MF DE 34 70
31 Love_Arrhov MF SE 18 67
7 Ansgar_Knauff FW DE 24 78
9 Jonathan_Burkardt FW DE 26 76
11 Younes_Ebnoutalib FW DE 23 73
20 Ritsu_Dōan FW JP 28 73
29 Ayoube_Amaimouni FW MA 22 70
42 Can_Uzun FW TR 21 70
44 Jessic_Ngankam FW DE 26 67
`,
  "augsburg": `
1 Finn_Dahmen GK DE 28 76
22 Nediljko_Labrović GK HR 27 74
2 Calvin_Brackelmann DF DE 27 77
5 Chrislain_Matsima DF FR 24 75
6 Jeffrey_Gouweleeuw DF NL 35 72
7 Seol_Young-woo DF KR 27 72
16 Hennes_Behrens DF DE 21 69
27 Marius_Wolf DF DE 31 69
35 Juma_Bah DF SL 20 66
40 Noahkai_Banks DF DE 20 66
4 Han-Noah_Massengo MF FR 25 77
8 Sima_Suso MF DE 21 75
10 Mert_Kömür MF DE 21 72
14 Yannik_Keitel MF DE 26 72
18 Tim_Breithaupt MF DE 24 69
19 Robin_Fellhauer MF DE 28 69
20 Alexis_Claude-Maurice MF FR 28 66
21 Arijon_Ibrahimović MF DE 20 66
30 Anton_Kade MF DE 22 66
32 Fabian_Rieder MF CH 24 66
37 Tim_Schnitzer MF DE 18 66
42 Mahmut_Küçükşahin MF TR 22 66
11 Michael_Gregoritsch FW AT 32 75
15 Steve_Mounié FW BJ 32 72
23 Faik_Sakar FW DE 18 72
39 Uchenna_Ogundu FW NG 20 69
`,
  "mainz-05": `
1 Alexander_Schwolow GK DE 34 75
27 Robin_Zentner GK DE 32 73
2 Phillipp_Mwene DF AT 32 76
3 Fabio_Gruber DF PE 24 74
4 Stefan_Posch DF AT 29 71
16 Stefan_Bell DF DE 35 71
19 Anthony_Caci DF FR 29 68
21 Danny_da_Costa DF DE 33 68
30 Silvan_Widmer DF CH 33 65
31 Dominik_Kohr DF DE 32 65
48 Kacper_Potulski DF PL 19 65
5 Eric_Martel MF DE 24 76
6 Kaishū_Sano MF JP 25 74
7 Lee_Jae-sung MF KR 34 71
8 Paul_Nebel MF DE 24 71
10 Nadiem_Amiri MF DE 30 68
20 Otto_Ruoppi MF FI 20 68
24 Sōta_Kawasaki MF JP 25 65
9 Phillip_Tietz FW DE 29 76
11 Ransford-Yeboah_Königsdörffer FW GH 25 74
17 Benedict_Hollerbach FW DE 25 71
23 Sheraldo_Becker FW SR 31 71
39 Alynho_Haïdara FW CI 18 68
`,
  "elversberg": `
1 Frank_Lehmann GK DE 37 74
20 Nicolas_Kristof GK AT 26 69
28 Tim_Boss GK DE 33 69
2 Nicholas_Mickelson DF TH 27 75
19 Lukas_Pinckert DF DE 26 73
21 Lasse_Günther DF DE 23 70
26 Luca_Sirch DF DE 27 70
30 Jan_Gyamerah DF GH 31 67
31 Maximilian_Rohr DF DE 31 67
43 Felix_Keidel DF DE 23 64
7 Maurice_Krattenmacher MF DE 21 75
8 Łukasz_Poręba MF PL 26 73
10 Noah_Darvich MF DE 20 70
15 Raif_Adam MF DE 21 70
17 Frederik_Schmahl MF DE 23 67
29 Tom_Zimmerschied MF DE 28 67
39 Cole_Campbell MF US 20 64
40 Francis_Onyeka MF DE 19 64
9 Noel_Futkeu FW DE 23 75
16 Luca_Pfeiffer FW DE 30 73
24 Luca_Schnellbacher FW DE 32 70
25 Lukas_Petkov FW BG 26 70
42 David_Mokwa FW FR 22 67
`,
  "hamburger-sv": `
1 Daniel_Heuer_Fernandes GK PT 34 72
12 Sander_Tangvik GK NO 24 70
3 David_Møller_Wolfe DF NO 24 74
7 Zakaria_El_Ouahdi DF MA 24 72
17 Warmed_Omari DF KM 26 68
23 Jordan_Torunarigha DF NG 29 68
28 Miro_Muheim DF CH 28 66
33 Sebastiaan_Bornauw DF BE 27 66
37 Louis_Lemke DF DE 17 62
4 Bilal_Nadir MF MA 23 74
5 Martin_Adeline MF FR 22 72
6 Albert_Sambi_Lokonga MF BE 27 68
10 Immanuel_Pherai MF SR 25 68
11 Albert_Grønbæk MF DK 25 66
21 Nicolai_Remberg MF DE 26 62
24 Nicolás_Capaldo MF AR 28 62
9 Terem_Moffi FW NG 27 74
15 Yussuf_Poulsen FW DK 32 72
18 Bakery_Jatta FW GM 28 68
19 Otto_Stange FW DE 19 68
27 Patson_Daka FW ZM 28 66
38 Alexander_Røssing-Lelesiit FW NO 19 66
`,
  "vfb-stuttgart": `
1 Fabian_Bredlow GK DE 31 71
33 Marius_Funk GK DE 30 69
41 Dennis_Seimen GK DE 21 66
46 Stefan_Drljača GK DE 27 66
2 Ameen_Al-Dakhil DF BE 24 72
3 Ramon_Hendriks DF NL 25 70
4 Josha_Vagnoman DF DE 25 67
7 Maximilian_Mittelstädt DF DE 29 67
14 Luca_Jaquez DF CH 23 64
20 Leonidas_Stergiou DF CH 24 64
22 Lorenz_Assignon DF FR 26 61
23 Dan-Axel_Zagadou DF FR 27 61
24 Jeff_Chabot DF DE 28 61
29 Finn_Jeltsch DF DE 20 61
6 Angelo_Stiller MF DE 25 72
10 Chris_Führich MF DE 28 70
11 Bilal_El_Khannouss MF MA 22 67
16 Atakan_Karazor MF TR 30 67
21 Grischa_Prömel MF DE 31 64
28 Nikolas_Nartey MF DK 26 64
47 Yanik_Spalt MF AT 19 61
8 Tiago_Tomás FW PT 24 72
9 Ermedin_Demirović FW BA 28 70
17 Dženan_Pejčinović FW DE 21 67
18 Jamie_Leweling FW DE 25 67
26 Deniz_Undav FW DE 30 64
31 Justin_Diehl FW DE 22 64
43 Jarzinho_Malanga FW DE 20 61
44 Leo_Sauer FW SK 20 61
`,
  "koln": `
1 Marvin_Schwäbe GK DE 31 70
20 Ron-Robert_Zieler GK DE 37 68
2 Joël_Schmied DF CH 28 71
3 Borna_Sosa DF HR 28 69
4 Timo_Hübers DF DE 30 66
22 Jahmai_Simpson-Pusey DF EN 21 63
24 Luka_Lochoshvili DF GE 28 63
28 Sebastian_Sebulonsen DF NO 26 60
33 Rav_van_den_Berg DF NL 22 60
5 Tom_Krauß MF DE 25 71
6 Ellyes_Skhiri MF TN 31 69
8 Ísak_Jóhannesson MF IS 23 66
10 Said_El_Mala MF DE 20 66
17 Alessio_Castro-Montes MF BE 29 63
23 Paul_Okon-Engstler MF AU 21 63
29 Jan_Thielmann MF DE 24 60
31 Gil_Neves MF PT 18 60
37 Linton_Maina MF DE 27 60
7 Luca_Waldschmidt FW DE 30 71
9 Ragnar_Ache FW DE 28 69
11 Reigan_Heskey FW EN 18 66
15 Imad_Rondić FW BA 27 66
19 Malek_El_Mala FW DE 21 63
27 Thijs_Dallinga FW NL 26 63
30 Marius_Bülter FW DE 33 60
47 Mikey_Moore FW EN 19 60
`,
  "paderborn": `
1 Markus_Schubert GK DE 28 69
15 Nahuel_Noll GK DE 23 67
2 Ruben_Müller DF DE 21 70
3 Jonah_Sticker DF DE 22 68
4 Nyamekye_Awortwie-Grant DF DE 26 65
17 Laurin_Curda DF DE 25 65
20 Felix_Götze DF DE 28 62
21 Jano_ter_Horst DF DE 24 62
24 Niklas_Mohr DF DE 22 59
25 Tjark_Scheller DF DE 24 59
33 Marcel_Hoffmeier DF DE 27 59
5 Santiago_Castañeda MF US 22 70
6 Tom_Baack MF DE 27 68
7 Oliver_Batista_Meier MF DE 25 65
8 Luka_Đurić MF BA 23 65
22 Mattes_Hansen MF DE 22 62
23 Raphael_Obermair MF PH 30 62
26 Sebastian_Klaas MF DE 28 59
28 Laurin_Ulrich MF DE 21 59
9 Rayan_Philippe FW FR 26 70
18 Marvin_Pieringer FW DE 27 65
19 Albert_Millgramm FW DE 22 65
27 Steffen_Tigges FW DE 28 62
30 Stefano_Marino FW DE 22 62
38 Deniz_Zeitler FW DE 19 59
40 Gabriel_Vidović FW HR 23 59
`,
  "hoffenheim": `
1 Oliver_Baumann GK DE 36 68
36 Lúkas_Petersson GK IS 22 66
2 Robin_Hranáč DF CZ 26 69
4 Sean_Dulic DF DE 21 67
5 Ozan_Kabak DF TR 26 64
15 Valentin_Gendrey DF FR 26 61
21 Albian_Hajdari DF XK 23 61
28 Kōki_Machida DF JP 29 58
34 Vladimír_Coufal DF CZ 34 58
39 Mats_Rots DF NL 20 58
7 Leon_Avdullahu MF XK 22 69
8 Patrick_Wimmer MF AT 25 67
16 Luis_Engelns MF DE 19 64
17 Nathan_De_Cat MF BE 18 64
18 Wouter_Burger MF NL 25 61
20 Bambasé_Conté MF DE 23 61
32 Cajetan_Lenz MF DE 20 58
9 Max_Moerstedt FW DE 20 69
10 Adam_Hložek FW CZ 24 67
11 Fisnik_Asllani FW XK 24 64
14 Adam_Daghim FW DK 21 64
19 Tim_Lemperle FW DE 24 61
27 Andrej_Kramarić FW HR 35 61
`,
  "schalke-04": `
1 Loris_Karius GK DE 33 67
4 Hasan_Kuruçay DF TR 29 68
5 Timo_Becker DF DE 29 66
17 Adrian_Gantenbein DF CH 25 63
25 Nikola_Katić DF BA 30 63
33 Vitalie_Becker DF DE 21 60
39 Maximilian_Wöber DF AT 28 60
43 Mertcan_Ayhan DF TR 20 57
6 Ron_Schallenberg MF DE 28 68
8 Robin_Gosens MF DE 32 66
13 Satoshi_Tanaka MF JP 24 63
14 Janik_Bachmann MF DE 30 63
21 Dejan_Ljubičić MF AT 29 60
23 Soufiane_El-Faouzi MF MA 24 60
24 Adil_Aouchiche MF DZ 24 57
27 Finn_Porath MF DE 29 57
29 Junior_Dina_Ebimbe MF CM 26 57
7 Hwang_Hee-chan FW KR 30 68
10 Edin_Džeko FW BA 40 63
11 Bryan_Lasme FW FR 28 63
15 Emil_Højlund FW DK 21 60
19 Kenan_Karaman FW TR 32 60
20 Junior_Adamu FW AT 25 57
`,
  "union-berlin": `
1 Frederik_Rønnow GK DK 34 66
25 Carl_Klaus GK DE 32 64
2 Felix_Uduokhai DF DE 29 67
4 Zeno_Van_Den_Bosch DF BE 23 62
5 Marvin_Friedrich DF DE 30 62
14 Leopold_Querfeld DF AT 22 59
15 Tom_Rothe DF DE 22 59
17 Derrick_Köhn DF GH 27 56
18 Josip_Juranović DF HR 31 56
28 Christopher_Trimmel DF AT 39 56
34 Stanley_Nsoki DF FR 27 56
6 Aljoscha_Kemlein MF DE 22 67
8 Rani_Khedira MF TN 32 65
11 Jeong_Woo-yeong MF KR 27 62
13 András_Schäfer MF HU 27 62
19 Janik_Haberer MF DE 32 59
20 Michel_Aebischer MF CH 29 59
21 Tim_Skarke MF DE 30 56
24 Robert_Skov MF DK 30 56
30 Kastriot_Imeri MF CH 26 56
49 Linus_Güther MF DE 16 56
7 Oliver_Burke FW SC 29 67
23 Andrej_Ilić FW RS 26 65
29 Emmanuel_Latte_Lath FW CI 27 62
32 Mekhi_Gray FW JM 19 59
`,
  "monchengladbach": `
1 Moritz_Nicolas GK DE 29 64
21 Tobias_Sippel GK DE 38 62
23 Jan_Olschowsky GK DE 25 59
33 Daniel_Batz GK DE 35 59
2 Fabio_Chiarodia DF IT 21 65
4 Kevin_Diks DF ID 30 63
6 Kō_Itakura DF JP 29 60
14 Daiki_Hashioka DF JP 27 57
22 Yukhym_Konoplya DF UA 27 54
26 Lukas_Ullrich DF DE 22 54
29 Joe_Scally DF US 23 54
48 Lion_Schweers DF DE 30 54
7 Kevin_Stöger MF AT 33 65
8 Enzo_Leopold MF DE 26 63
10 Florian_Neuhaus MF DE 29 60
16 Philipp_Sander MF DE 28 60
17 Jens_Castrop MF KR 23 57
34 Mathieu_Nguefack MF DE 18 54
36 Wael_Mohya MF DE 17 54
47 Zento_Uno MF JP 23 54
3 Isac_Lidberg FW SE 28 65
9 Franck_Honorat FW FR 30 63
11 Tim_Kleindienst FW DE 31 60
18 Shūto_Machino FW JP 27 60
19 Nicolas_Kühn FW DE 26 57
25 Robin_Hack FW DE 28 57
38 Hugo_Bolin FW SE 23 54
39 Iaia_Manco_Danfa FW GW 19 54
`,
};

/** Squad members whose article gives no birth date, so they are not in this file yet:
 *   Bayern Munich: [[Kim Min-jae (footballer)
 *   Bayern Munich: [[Nathaniel Brown (footballer)
 *   Bayern Munich: [[Hiroki Itō (footballer, born 1999)
 *   Bayern Munich: [[Aleksandar Pavlović (footballer)
 *   Bayern Munich: [[Luis Díaz (footballer, born 1997)
 *   Borussia Dortmund: [[Alexander Meyer (footballer, born 1991)
 *   Borussia Dortmund: Waldemar Anton
 *   Borussia Dortmund: [[Daniel Svensson (footballer, born 2002)
 *   Borussia Dortmund: [[Fábio Silva (footballer, born 2002)
 *   Bayer Leverkusen: [[Miguel Gutiérrez (footballer, born 2001)
 *   SC Freiburg: [[Florian Müller (footballer, born 1997)
 *   SC Freiburg: [[Berkay Yılmaz (footballer, born 2005)
 *   SC Freiburg: [[Jan-Niklas Beste
 *   SC Freiburg: Rouven Tarnutzer
 *   RB Leipzig: Ridle Baku
 *   RB Leipzig: Benno Kaltefleiter
 *   RB Leipzig: [[Rômulo Cardoso
 *   SV Werder Bremen: Alexander Schlager
 *   SV Werder Bremen: Stefan Smarkalev
 *   SV Werder Bremen: [[Arthur (footballer, born 2003)
 *   SV Werder Bremen: [[Moussa N'Diaye (footballer, born 2002)
 *   SV Werder Bremen: Marco Friedl
 *   SV Werder Bremen: Mick Schmetgens
 *   SV Werder Bremen: Luca Höcker
 *   SV Werder Bremen: Mats Heitmann
 *   SV Werder Bremen: [[Chuki (footballer)
 *   SV Werder Bremen: Darwin Soylu
 *   SV Werder Bremen: Youri Regeer
 *   SV Werder Bremen: Salim Musah
 *   SV Werder Bremen: Paul Erevbenagie
 *   Eintracht Frankfurt: Amil Šiljević
 *   Eintracht Frankfurt: [[Otávio (footballer, born November 2005)
 *   Eintracht Frankfurt: Noël Aséko
 *   FC Augsburg: Tom Wisbereit
 *   FC Augsburg: [[Rodrigo Ribeiro (footballer, born 2005)
 *   Mainz 05: Maximilian Kinzig
 *   Mainz 05: [[Silas Katompa Mvumpa
 *   SV Elversberg: Elias Etringer
 *   Hamburger SV: Elias Lahti
 *   Hamburger SV: Fernando Dickes
 *   Hamburger SV: Joel Agyekum
 *   Hamburger SV: Shafiq Nandja
 *   Hamburger SV: [[Fábio Vieira (footballer, born 2000)
 *   Hamburger SV: [[Kofi Amoako (footballer)
 *   VfB Stuttgart: Ertuğrul Yiğit
 *   1. FC Köln: [[Martin James (French footballer)
 *   1. FC Köln: Matthias Köbbing
 *   1. FC Köln: [[Gideon Mensah (footballer, born 1998)
 *   1. FC Köln: Fayssal Harchaoui
 *   1. FC Köln: David Fürst
 *   SC Paderborn: Florian Pruhs
 *   SC Paderborn: Clemens Lippmann
 *   SC Paderborn: Tristan Zobel
 *   SC Paderborn: Timur Gayret
 *   SC Paderborn: [[Sven Michel (footballer)
 *   SC Paderborn: Lasse Eickel
 *   TSG Hoffenheim: Luca Philipp
 *   TSG Hoffenheim: [[Bernardo (footballer, born 1995)
 *   TSG Hoffenheim: Natnael Abraha
 *   Schalke 04: [[Kevin Müller (footballer)
 *   Schalke 04: Johannes Siebeking
 *   Schalke 04: Luca Vozar
 *   Schalke 04: [[Moussa Sylla (footballer, born 1999)
 *   Union Berlin: Andrik Markgraf
 *   Union Berlin: [[Marin Ljubičić (footballer, born 2002)
 *   Union Berlin: Julien Friedrich
 *   Borussia Mönchengladbach: [[Jan Leszczyński (footballer, born 2007)
 *   Borussia Mönchengladbach: [[David Herold (footballer)
 *   Borussia Mönchengladbach: [[Fritz Henri Fleck
 *   Borussia Mönchengladbach: [[Josiah Kaled Uwakhonye
 */
