// @ts-nocheck
/**
 * Serie A, 2026/27: the 20 clubs of the league and their first teams.
 *
 * Where the data comes from (read 9 December 2026)
 *   clubs    id, name, city and stadium: the 2026/27 Serie A season page. The crests
 *            are the ones the game already had for its European cups
 *            (public/club-logos/europe), looked up through euroLogo(); the nine clubs
 *            that had none (Cagliari, Frosinone, Genoa, Lecce, Monza, Parma, Sassuolo,
 *            Udinese, Venezia) now have their real crest as <id>.png.
 *   squads   The first-team squad list on each club's article, as of the end of 2026:
 *            names, shirt numbers, positions and nationalities.
 *   ages     From each player's birth date: the age he has on 1 December 2026, the same
 *            rule the other leagues follow. Twenty squad members have no article and no
 *            confirmed birth date, so they are not in this file.
 *   ratings  Estimates on the game's own scale (Premier League median 74, best eleven
 *            around 86; Egyptian League median 62). They are not official figures.
 *
 * Line format: number name position nationality age rating
 * "_" inside a name is a space. ids are `<club>-<line number>`, so a new player goes at
 * the END of his club's block: inserting one in the middle renames everyone under him.
 * After any change here run `npx tsx scripts/gen-base-club.ts` so the server knows who
 * starts where.
 */

import { euroLogo } from "./europeClubs.ts";

export type SerieaClub = {
  id: string;
  name: string;
  city: string;
  stadium: string;
  logo: string;
  /** shirt colours, home then change: used by the club picker and by kits.ts */
  colors: [string, string];
};

const club = (id: string, name: string, city: string, stadium: string, a: string, b: string): SerieaClub =>
  ({ id, name, city, stadium, logo: euroLogo(id), colors: [a, b] });

/** The 20 clubs of Serie A 2026/27. */
export const serieaClubs: SerieaClub[] = [
  club("atalanta", "Atalanta BC", "Bergamo", "New Balance Arena", "#1e71b8", "#000000"),
  club("bologna", "Bologna FC 1909", "Bologna", "Stadio Renato Dall'Ara", "#a21c26", "#1a2a5b"),
  club("cagliari", "Cagliari Calcio", "Cagliari", "Unipol Domus", "#b31942", "#1b3a6b"),
  club("como", "Como 1907", "Como", "Stadio Giuseppe Sinigaglia", "#1c4fa3", "#ffffff"),
  club("fiorentina", "ACF Fiorentina", "Florence", "Stadio Artemio Franchi", "#592c82", "#ffffff"),
  club("frosinone", "Frosinone Calcio", "Frosinone", "Stadio Benito Stirpe", "#f9dd16", "#0b3a8c"),
  club("genoa", "Genoa CFC", "Genoa", "Stadio Luigi Ferraris", "#c8102e", "#0b3a6b"),
  club("inter", "Inter", "Milan", "Stadio Giuseppe Meazza", "#0068a8", "#000000"),
  club("juventus", "Juventus", "Turin", "Allianz Stadium", "#ffffff", "#000000"),
  club("lazio", "SS Lazio", "Rome", "Stadio Olimpico", "#87d3f8", "#ffffff"),
  club("lecce", "US Lecce", "Lecce", "Stadio Via del Mare", "#f9e300", "#d3122a"),
  club("ac-milan", "AC Milan", "Milan", "San Siro", "#fb090b", "#000000"),
  club("monza", "AC Monza", "Monza", "Stadio Brianteo", "#e2001a", "#ffffff"),
  club("napoli", "SSC Napoli", "Naples", "Stadio Diego Armando Maradona", "#12a0d7", "#ffffff"),
  club("parma", "Parma Calcio 1913", "Parma", "Stadio Ennio Tardini", "#ffd200", "#0b3a8c"),
  club("as-roma", "AS Roma", "Rome", "Stadio Olimpico", "#8e1f2f", "#f0bc42"),
  club("sassuolo", "US Sassuolo", "Reggio Emilia", "Mapei Stadium", "#00a752", "#000000"),
  club("torino", "Torino FC", "Turin", "Stadio Olimpico Grande Torino", "#8b1a1a", "#ffffff"),
  club("udinese", "Udinese Calcio", "Udine", "Bluenergy Stadium", "#111111", "#ffffff"),
  club("venezia", "Venezia FC", "Venice", "Stadio Pier Luigi Penzo", "#000000", "#f5821f"),

];

/** Home and change shirt for each club, for the match pitch. */
export const serieaKits: Record<string, [string, string]> = Object.fromEntries(serieaClubs.map((c) => [c.id, c.colors]));

export const serieaColors: Record<string, string> = Object.fromEntries(serieaClubs.map((c) => [c.id, c.colors[0] === "#ffffff" ? c.colors[1] : c.colors[0]]));

/**
 * Starting strength for the match simulation, on the same scale as the other leagues:
 * the clubs that already play in Europe keep the rating they had there.
 */
export const serieaRatings: Record<string, number> = {
  "atalanta": 79,
  "bologna": 78,
  "cagliari": 71,
  "como": 79,
  "fiorentina": 75,
  "frosinone": 71,
  "genoa": 73,
  "inter": 86,
  "juventus": 83,
  "lazio": 80,
  "lecce": 70,
  "ac-milan": 84,
  "monza": 70,
  "napoli": 84,
  "parma": 71,
  "as-roma": 81,
  "sassuolo": 69,
  "torino": 74,
  "udinese": 72,
  "venezia": 68,
};

/** The first team of each club: the players, their shirt numbers, ages and ratings. */
export const serieaRaw: Record<string, string> = {
  "atalanta": `
29 Marco_Carnesecchi GK IT 26 81
57 Marco_Sportiello GK IT 34 66
3 Odilon_Kossounou DF CI 25 78
4 Isak_Hien DF SE 27 79
16 Raoul_Bellanova DF IT 26 78
23 Sead_Kolašinac DF BA 33 73
31 Thomas_Kristensen DF DK 24 73
40 Relja_Obrić DF SI 20 58
42 Giorgio_Scalvini DF IT 22 77
47 Lorenzo_Bernasconi DF IT 23 62
77 Davide_Zappacosta DF IT 34 74
8 Mario_Pašalić MF HR 31 78
10 Lazar_Samardžić MF RS 24 77
13 Éderson MF BR 27 79
17 Charles_De_Ketelaere MF BE 25 80
19 Franck_Kessié MF CI 29 77
59 Nicola_Zalewski MF PL 24 75
70 Gianluca_Gaetano MF IT 26 72
99 Eljif_Elmas MF MK 27 74
7 Kamaldeen_Sulemana FW GH 24 75
9 Gianluca_Scamacca FW IT 27 78
11 Jonathan_Rowe FW ENG 23 74
18 Giacomo_Raspadori FW IT 26 77
90 Nikola_Krstović FW ME 26 76
`,
  "bologna": `
1 Łukasz_Skorupski GK PL 35 77
25 Massimo_Pessina GK IT 18 55
77 Ukko_Happonen GK FI 19 52
2 Emil_Holm DF SE 26 74
3 Arthur_Theate DF BE 26 77
5 Eivind_Helland DF NO 21 73
14 Torbjørn_Heggem DF NO 27 75
16 Nicolò_Casale DF IT 28 74
20 Nadir_Zortea DF IT 27 72
23 Rahim_Alhassane DF NE 24 68
29 Lorenzo_De_Silvestri DF IT 38 62
33 Juan_Miranda DF ES 26 73
36 Matteo_Darmian DF IT 36 68
41 Martin_Vitík DF CZ 23 72
4 Tommaso_Pobega MF IT 27 73
6 Nikola_Moro MF HR 28 73
8 Mikel_Amondarain MF AR 21 60
10 Federico_Bernardeschi MF IT 32 74
17 Oussama_El_Azzouzi MF MA 25 70
18 Marco_Libra MF VE 18 55
19 Lewis_Ferguson MF SCO 27 78
21 Jens_Odgaard MF DK 27 75
7 Riccardo_Orsolini FW IT 29 79
9 Artem_Dovbyk FW UA 29 79
11 Samuel_Mbangula FW BE 22 74
22 Jay_Enem FW NL 23 66
28 Nicolò_Cambiaghi FW IT 25 73
91 Roberto_Piccoli FW IT 25 75
`,
  "cagliari": `
1 Elia_Caprile GK IT 25 73
12 Alen_Sherri GK AL 28 68
23 Boris_Radunović GK RS 30 70
2 Zé_Pedro DF PT 29 70
3 Riyad_Idrissi DF IT 21 64
15 Juan_Rodríguez DF UY 21 64
24 Giuseppe_Aurelio DF IT 26 67
26 Yerry_Mina DF CO 32 71
28 Yukinari_Sugawara DF JP 26 72
33 Adam_Obert DF SK 24 69
4 Alessandro_Romano MF IT 20 58
6 Harry_Winks MF ENG 30 71
8 Michel_Adopo MF FR 26 70
10 Jacopo_Fazzini MF IT 23 71
14 Alessandro_Deiola MF IT 31 69
17 Mattia_Felici MF IT 25 68
21 Roberto_Gagliardini MF IT 32 68
27 Joseph_Liteta MF ZM 20 60
32 Ivan_Sulev MF BG 20 58
39 Alieu_Fadera MF GM 25 68
79 Yanis_Massolin MF FR 24 64
9 Kevin_Carlos FW ES 25 69
18 M'Bala_Nzola FW AO 30 69
19 Yael_Trepy FW FR 20 58
20 Riccardo_Ciervo FW IT 24 66
31 Paul_Mendy FW SN 19 56
35 Alessandro_Sugamele FW IT 19 56
70 Daniel_Maldini FW IT 25 71
`,
  "como": `
1 Jean_Butez GK FR 31 73
22 Mauro_Vigorito GK IT 36 62
97 Robert_Sánchez GK ES 29 76
2 Marc-Oliver_Kempf DF DE 31 75
3 Álex_Valle DF ES 22 75
4 Jacobo_Ramón DF ES 21 72
13 Alberto_Dossena DF IT 28 72
16 Kaiki_Bruno DF BR 23 70
18 Edoardo_Goldaniga DF IT 33 70
27 Yan_Couto DF BR 24 76
28 Ivan_Smolčić DF HR 26 72
53 Willy_Kambwala DF CD 22 71
99 Trevoh_Chalobah DF ENG 27 77
5 Máximo_Perrone MF AR 23 77
6 Luis_Milla MF ES 32 74
7 Lucas_Da_Cunha MF FR 25 75
8 Maxence_Caqueret MF FR 26 76
10 Nico_Paz MF AR 22 82
15 Adrian_Lahdo MF SE 18 60
20 Martin_Baturina MF HR 23 78
21 Samuele_Ricci MF IT 25 77
30 Mattia_Liberali MF IT 19 62
9 Anastasios_Douvikas FW GR 27 75
11 Assane_Diao FW SN 21 76
17 Jesús_Rodríguez FW ES 21 74
42 Jayden_Addai FW NL 21 66
90 Moise_Kean FW IT 26 80
`,
  "fiorentina": `
19 Luca_Lezzerini GK IT 31 66
43 David_de_Gea GK ES 36 79
53 Oliver_Christensen GK DK 27 70
2 Dodô DF BR 28 76
3 Radu_Drăgușin DF RO 24 76
5 Marin_Pongračić DF HR 29 75
6 Luca_Ranieri DF IT 27 74
17 João_Mário DF PT 26 73
20 Álex_Jiménez DF ES 21 71
21 Víctor_Valdepeñas DF ES 20 66
33 Viery DF BR 21 66
65 Fabiano_Parisi DF IT 26 72
4 Marco_Brescianini MF IT 26 75
14 Arthur_Atta MF FR 23 73
27 Cher_Ndour MF IT 22 71
42 Christ_Inao_Oulaï MF CI 20 68
44 Nicolò_Fagioli MF IT 25 75
23 Beto FW GW 28 74
25 Alieu_Njie FW SE 21 68
28 Pedro_Gonçalves FW PT 28 75
29 Wilfried_Gnonto FW IT 23 76
30 Franco_Mastantuono FW AR 19 78
32 Mateo_Pellegrino FW AR 25 70
`,
  "frosinone": `
12 Matteo_Pisseri GK IT 35 64
91 Sebastiano_Desplanches GK IT 23 66
- Eldin_Lolić GK BA 22 56
2 Giorgio_Cittadini DF IT 24 62
3 Gabriele_Calvani DF IT 22 60
5 Wisdom_Amey DF IT 21 60
20 Anthony_Oyono DF GA 25 62
25 Kevin_Akpoguma DF NG 31 68
30 Ilario_Monterisi DF IT 24 66
71 Aleksa_Terzić DF RS 27 67
74 Omar_Fayed DF EG 23 62
79 Gabriele_Bracaglia DF IT 23 58
90 Enzo_Tchato DF CM 24 63
4 Ben_Lhassine_Kone MF CI 26 66
10 Romano_Schmid MF AT 26 70
14 Giacomo_Calò MF IT 29 64
16 Matteo_Cichella MF IT 21 56
27 Florian_Grillitsch MF AT 31 68
34 Anouar_El_Azzouzi MF MA 25 63
73 Patrizio_Masini MF IT 25 62
96 Francesco_Gelli MF IT 30 62
7 Farès_Ghedjemis FW DZ 24 62
9 Antonio_Raimondo FW IT 22 65
11 Daniel_Bîrligea FW RO 26 68
17 Giorgi_Kvernadze FW GE 23 62
24 Alessio_Zerbin FW IT 27 65
40 Seydou_Fini FW IT 20 54
70 Luis_Hasa FW AL 22 60
89 Tomáš_Bobček FW SK 25 62
`,
  "genoa": `
1 Justin_Bijlow GK NL 28 74
39 Daniele_Sommariva GK IT 29 60
99 Franz_Stolz GK AT 25 62
2 Mario_Mitaj DF AL 23 72
3 Kingsley_Ehizibue DF NL 31 71
5 Leo_Østigård DF NO 27 74
16 Cody_Drameh DF ENG 24 68
20 Stefano_Sabelli DF IT 33 69
22 Johan_Vásquez DF MX 28 75
27 Alessandro_Marcandalli DF IT 24 69
31 David_Puczka DF AT 21 62
34 Sebastian_Otoa DF DK 22 68
4 Alex_Amorim MF BR 21 66
8 Tommaso_Baldanzi MF IT 23 74
11 Ethan_Meichtry MF CH 21 62
25 Hamed_Traorè MF CI 26 72
32 Morten_Frendrup MF DK 25 75
71 Samuel_Wiafe MF IT 18 56
77 Mikael_Egill_Ellertsson MF IS 24 70
97 Djibril_Sow MF CH 29 73
9 Vitinha FW PT 26 73
10 Júnior_Messias FW BR 35 72
17 Elias_Havel FW AT 23 66
18 Milutin_Osmajić FW ME 27 70
19 Joi_Nuredini FW AL 19 56
29 Lorenzo_Colombo FW IT 24 70
76 Lorenzo_Venturino FW IT 20 60
92 Stephan_El_Shaarawy FW IT 34 70
`,
  "inter": `
1 Josep_Martínez GK ES 28 78
12 Raffaele_Di_Gennaro GK IT 33 64
49 Ivan_Provedel GK IT 32 79
6 John_Stones DF ENG 32 82
25 Manuel_Akanji DF CH 31 84
28 Benjamin_Pavard DF FR 30 82
30 Carlos_Augusto DF BR 27 79
31 Yann_Bisseck DF DE 26 80
32 Federico_Dimarco DF IT 29 86
95 Alessandro_Bastoni DF IT 27 88
99 Djed_Spence DF ENG 26 80
5 Aleksandar_Stanković MF RS 21 70
7 Piotr_Zieliński MF PL 32 82
8 Petar_Sučić MF HR 23 79
11 Luis_Henrique MF BR 24 78
17 Andy_Diouf MF FR 23 77
20 Hakan_Çalhanoğlu MF TR 32 86
21 Curtis_Jones MF ENG 25 80
22 Henrikh_Mkhitaryan MF AM 37 78
23 Nicolò_Barella MF IT 29 88
9 Marcus_Thuram FW FR 29 87
10 Lautaro_Martínez FW AR 29 90
14 Ange-Yoan_Bonny FW CI 23 77
94 Pio_Esposito FW IT 21 77
`,
  "juventus": `
1 Kamil_Grabara GK PL 27 77
23 Carlo_Pinsoglio GK IT 36 62
25 Guglielmo_Vicario GK IT 30 78
33 Neto GK BR 37 65
2 Zeki_Çelik DF TR 29 72
3 Bremer DF BR 29 84
4 Federico_Gatti DF IT 28 79
6 Lloyd_Kelly DF ENG 28 77
15 Pierre_Kalulu DF FR 26 77
20 Andrea_Cambiaso DF IT 26 80
24 Daniele_Rugani DF IT 32 71
26 Jhon_Lucumí DF CO 28 77
32 Juan_Cabal DF CO 25 72
5 Manuel_Locatelli MF IT 28 82
8 Teun_Koopmeiners MF NL 28 80
12 Douglas_Luiz MF BR 28 78
17 Kerim_Alajbegović MF BA 19 66
19 Khéphren_Thuram MF FR 25 81
22 Weston_McKennie MF US 28 79
29 Pape_Matar_Sarr MF SN 24 78
7 Francisco_Conceição FW PT 23 79
9 Randal_Kolo_Muani FW FR 27 81
10 Kenan_Yıldız FW TR 21 83
11 Edon_Zhegrova FW XK 27 76
13 Jérémie_Boga FW CI 29 75
14 Arkadiusz_Milik FW PL 32 75
18 Jeff_Ekhator FW IT 20 62
27 Nick_Woltemade FW DE 24 80
31 Nico_González FW AR 28 79
`,
  "lazio": `
35 Christos_Mandas GK GR 25 76
40 Edoardo_Motta GK IT 21 60
55 Alessio_Furlanetto GK IT 24 62
2 Diogo_Leite DF PT 27 77
3 Luca_Pellegrini DF IT 27 75
5 Danilho_Doekhi DF NL 28 74
15 Romano_Floriani_Mussolini DF IT 23 65
17 Nuno_Tavares DF PT 26 76
23 Alfonso_Pedraza DF ES 30 72
25 Oliver_Provstgaard DF DK 23 70
37 Josip_Šutalo DF HR 26 76
76 Filipe_Bordon DF BR 21 60
77 Adam_Marušić DF ME 34 74
6 Nicolò_Rovella MF IT 24 78
7 Fisayo_Dele-Bashiru MF NG 25 74
8 Bruno_Galassi MF ES 19 58
10 Mattia_Zaccagni MF IT 31 80
16 Davide_Frattesi MF IT 27 79
21 Reda_Belahyane MF MA 22 71
24 Kenneth_Taylor MF NL 24 76
28 Adrian_Przyborek MF PL 19 58
29 Manuel_Lazzari MF IT 33 71
32 Danilo_Cataldi MF IT 32 75
9 Andrea_Pinamonti FW IT 27 74
11 Gustav_Isaksen FW DK 25 77
14 Tijjani_Noslin FW NL 27 73
22 Matteo_Cancellieri FW IT 24 71
80 Albert_Guðmundsson FW IS 29 77
`,
  "lecce": `
1 Marco_Bleve GK IT 31 66
30 Wladimiro_Falcone GK IT 31 70
32 Alexandru_Borbei GK RO 23 60
2 Ali_Dembélé DF FR 22 62
3 Corrie_Ndaba DF IE 26 64
4 Kialonda_Gaspar DF AO 29 69
5 Jamil_Siebert DF DE 24 68
17 Danilo_Veiga DF PT 24 63
18 Gaby_Jean DF FR 26 66
25 Antonino_Gallo DF IT 26 69
31 Elijah_Scott DF DE 20 58
44 Tiago_Gabriel DF PT 21 58
8 Sadik_Fofana MF TG 23 62
10 Medon_Berisha MF AL 23 65
14 Youssef_Maleh MF MA 28 67
16 Omri_Gandelman MF IL 26 67
20 Ivan_Ilić MF RS 25 68
28 Olaf_Gorter MF NL 21 60
29 Lassana_Coulibaly MF ML 30 68
77 Mohamed_Kaba MF GN 25 64
79 Oumar_Ngom MF MR 22 60
7 Amar_Fatah FW SE 22 62
9 Nikola_Štulić FW RS 25 64
11 Konan_N'Dri FW NE 26 62
22 Paco_Esteban FW ES 20 56
50 Santiago_Pierotti FW AR 25 65
69 Willem_Geubbels FW FR 25 65
99 Joël_Monteiro FW CH 27 63
`,
  "ac-milan": `
1 Pietro_Terracciano GK IT 36 72
16 Mike_Maignan GK FR 31 85
96 Lorenzo_Torriani GK IT 21 65
2 Pervis_Estupiñán DF EC 28 79
5 Koni_De_Winter DF BE 24 77
13 Sankhoun_Diawara DF FR 20 66
23 Fikayo_Tomori DF ENG 28 81
31 Strahinja_Pavlović DF RS 25 80
33 Davide_Bartesaghi DF IT 20 70
34 Mario_Gila DF ES 26 78
35 Valeri_Vladimirov DF BG 18 60
42 Filippo_Terracciano DF IT 23 72
46 Matteo_Gabbia DF IT 27 74
8 Ruben_Loftus-Cheek MF ENG 30 79
11 Christian_Pulisic MF US 28 84
12 Adrien_Rabiot MF FR 31 83
14 Luka_Modrić MF HR 41 84
20 Omari_Hutchinson MF ENG 23 74
21 Samuel_Chukwueze MF NG 27 76
28 Christian_Comotto MF IT 18 62
30 Ardon_Jashari MF CH 24 77
56 Alexis_Saelemaekers MF BE 27 77
70 Alphadjo_Cisse MF IT 20 62
80 Yunus_Musah MF US 24 75
9 Gonçalo_Ramos FW PT 25 80
22 Diego_Moreira FW BE 22 72
73 Francesco_Camarda FW IT 18 70
`,
  "monza": `
1 Noel_Törnqvist GK SE 24 68
20 Demba_Thiam GK SN 28 66
43 Aljaž_Strajnar GK SI 19 56
2 Saba_Goglichidze DF GE 22 64
3 Lorenzo_Lucchesi DF IT 23 64
4 Jan_Ziółkowski DF PL 21 60
5 Yvan_Maye DF FR 20 58
6 Valentin_Antov DF BG 26 66
7 Ricardo_Mangas DF PT 28 63
19 Samuele_Birindelli DF IT 27 66
24 Adam_Bakoune DF MA 20 56
44 Andrea_Carboni DF IT 25 67
60 Eddy_Kouadio DF IT 20 56
8 Manga_Foe_Ondoa MF FR 20 56
11 Omari_Forson MF ENG 22 63
14 Ebenezer_Akinsanmiro MF NG 22 64
21 Leonardo_Colombo MF IT 21 60
27 Idrissa_Touré MF DE 28 66
32 Matteo_Pessina MF IT 29 69
46 Jay_Robinson MF ENG 19 54
80 Mathis_Mout MF IT 19 54
90 Michael_Folorunsho MF IT 28 67
9 Gustavo_Varela FW PT 21 60
10 Patrick_Cutrone FW IT 28 67
16 Cyril_Ngonge FW BE 26 67
17 Keita_Baldé FW SN 31 65
22 Exequiel_Zeballos FW AR 24 62
26 Patrick_Ciurria FW IT 31 63
28 Andrea_Colpani FW IT 27 69
47 Dany_Mota FW PT 28 66
70 Kevin_Martins FW IT 21 56
`,
  "napoli": `
1 Alex_Meret GK IT 29 80
14 Nikita_Contini GK UA 30 65
32 Vanja_Milinković-Savić GK RS 29 79
2 Costantino_Favasuli DF IT 22 68
4 Alessandro_Buongiorno DF IT 27 82
5 Benoît_Badiashile DF FR 25 77
13 Amir_Rrahmani DF XK 32 78
16 Rafa_Marín DF ES 24 74
17 Mathías_Olivera DF UY 29 78
22 Giovanni_Di_Lorenzo DF IT 33 82
31 Sam_Beukema DF NL 28 78
35 Luca_Marianucci DF IT 22 70
37 Leonardo_Spinazzola DF IT 33 75
6 Billy_Gilmour MF SCO 25 77
8 Scott_McTominay MF SCO 29 86
11 Kevin_De_Bruyne MF BE 35 87
26 Antonio_Vergara MF IT 23 68
68 Stanislav_Lobotka MF SK 32 82
99 Frank_Anguissa MF CM 31 82
7 David_Neres FW BR 29 80
19 Rasmus_Højlund FW DK 23 82
20 Lorenzo_Lucca FW IT 26 76
21 Matteo_Politano FW IT 33 78
23 Giovane FW BR 23 75
27 Alisson_Santos FW BR 24 70
70 Noa_Lang FW NL 27 77
`,
  "parma": `
22 Simone_Ghidotti GK IT 26 68
30 Giovanni_Daffara GK IT 21 60
40 Edoardo_Corvi GK IT 25 64
3 Abdoulaye_Ndiaye DF SN 24 69
5 Lautaro_Valenti DF AR 27 69
14 Emanuele_Valeri DF IT 27 68
15 Enrico_Delprato DF IT 27 70
27 Sascha_Britschgi DF CH 20 58
29 Franco_Carboni DF AR 23 66
34 Diego_Carlos DF BR 33 68
37 Mariano_Troilo DF AR 23 62
72 Dominik_Drobnič DF SI 19 54
4 Vincent_Sierro MF CH 31 69
8 Benjamin_Cremaschi MF US 21 66
10 Adrián_Bernabé MF ES 25 71
16 Mandela_Keita MF BE 24 69
32 Christian_Ordóñez MF AR 22 65
41 Hans_Nicolussi_Caviglia MF IT 26 68
47 Abdou-Salam_Konate MF SN 20 58
76 Simone_Lontani MF IT 18 52
80 Giovanni_Fabbian MF IT 23 70
7 Ousmane_Diallo FW ES 19 58
9 David_Romero FW AR 23 65
11 Pontus_Almqvist FW SE 27 68
19 El_Bilal_Touré FW ML 25 69
20 Matija_Frigan FW HR 23 66
23 Nesta_Elphege FW FR 25 63
25 Thomás_de_Martis FW AR 18 52
`,
  "as-roma": `
32 Devis_Vásquez GK CO 28 70
70 Giorgio_De_Marzi GK US 19 58
95 Pierluigi_Gollini GK IT 31 71
99 Mile_Svilar GK RS 27 82
2 Devyne_Rensch DF NL 23 74
3 Konstantinos_Koulierakis DF GR 23 77
5 Evan_Ndicka DF CI 27 80
20 Nahuel_Molina DF AR 28 78
22 Mario_Hermoso DF ES 31 77
23 Gianluca_Mancini DF IT 30 79
26 Leonardo_Balerdi DF AR 27 78
43 Wesley DF BR 23 77
77 Emanuele_Lulli DF IT 19 58
87 Daniele_Ghilardi DF IT 23 72
4 Bryan_Cristante MF IT 31 77
7 Lorenzo_Pellegrini MF IT 30 77
15 Marten_de_Roon MF NL 35 75
17 Manu_Koné MF FR 25 79
61 Niccolò_Pisilli MF IT 22 71
86 Rodrigo_Mora MF PT 19 74
9 Santiago_Castro FW AR 22 76
14 Donyell_Malen FW NL 27 79
18 Matías_Soulé FW AR 23 80
21 Paulo_Dybala FW AR 33 84
68 Antonio_Arena FW IT 17 58
`,
  "sassuolo": `
12 Giacomo_Satalino GK IT 27 62
49 Arijanet_Muric GK XK 28 70
80 Stefano_Turati GK IT 25 68
3 Josh_Doig DF SCO 24 66
5 Fali_Candé DF GW 28 63
6 Sebastian_Walukiewicz DF PL 26 68
15 Duje_Ćaleta-Car DF HR 30 69
16 Fedde_Leysen DF BE 23 63
20 Ignace_Van_Der_Brempt DF BE 24 66
21 Jay_Idzes DF ID 26 68
26 Cas_Odenthal DF NL 26 64
27 Yeferson_Paz DF CO 24 62
33 Rafa_Obrador DF ES 22 60
46 Simone_Cinquegrano DF IT 22 56
8 Andrea_Ghion MF IT 26 63
11 Daniel_Boloca MF RO 27 67
17 Vasilije_Adžić MF ME 20 60
18 Nemanja_Matić MF RS 38 70
35 Luca_Lipani MF IT 21 60
42 Kristian_Thorstvedt MF NO 27 68
50 Darryl_Bakola MF FR 19 54
55 Ibrahim_Sulemana MF GH 23 66
90 Ismaël_Koné MF CA 24 67
7 Cristian_Volpato FW AU 23 65
9 Kieron_Bowie FW SCO 24 60
10 Domenico_Berardi FW IT 32 71
19 Laurs_Skjellerup FW DK 24 62
25 Benja_Domínguez FW AR 23 64
45 Armand_Laurienté FW FR 27 70
77 Nicholas_Pierini FW IT 28 62
94 Sebastiano_Esposito FW IT 24 68
`,
  "torino": `
20 Lucas_Perri GK BR 28 76
26 Diego_Mascardi GK IT 20 60
81 Franco_Israel GK UY 26 72
2 Nathan_Patterson DF SCO 25 72
3 Cristiano_Biraghi DF IT 34 69
5 Eray_Cömert DF CH 28 74
13 Ricardo_Rodriguez DF CH 34 70
15 Pietro_Comuzzo DF IT 21 74
23 Saúl_Coco DF GQ 27 73
29 Niccolò_Fortini DF IT 20 64
44 Ardian_Ismajli DF AL 30 71
45 Rafik_Belghali DF DZ 24 70
6 Emirhan_İlkhan MF TR 22 71
8 Rolando_Mandragora MF IT 29 75
10 Nikola_Vlašić MF HR 29 76
21 Daniel_Bragança MF PT 27 71
22 Cesare_Casadei MF IT 23 74
28 Kian_Fitz-Jim MF NL 23 70
66 Gvidas_Gineitis MF LT 22 70
77 Alessio_Cacciamani MF IT 19 58
7 Zakaria_Aboukhlal FW MA 26 73
9 Pietro_Pellegri FW IT 25 71
11 Gaetano_Oristanio FW IT 24 72
17 Sandro_Kulenović FW HR 26 71
18 Giovanni_Simeone FW AR 31 74
19 Ché_Adams FW SCO 30 75
91 Duván_Zapata FW CO 35 72
`,
  "udinese": `
40 Maduka_Okoye GK NG 27 73
41 Bartosz_Mrozek GK PL 26 68
93 Daniele_Padelli GK IT 41 56
5 David_Alaba DF AT 34 73
11 Hassane_Kamara DF CI 32 70
13 Nicolò_Bertola DF IT 23 71
14 James_Abankwah DF IE 22 66
16 Matteo_Palma DF IT 18 56
20 Juan_David_Arizala DF CO 21 62
23 Mërgim_Vojvoda DF XK 31 69
27 Christian_Kabasele DF BE 35 70
28 Oumar_Solet DF CI 26 74
59 Alessandro_Zanoli DF IT 26 69
77 Enzo_Ebosse DF CM 27 66
4 Sandi_Lovrić MF SI 28 71
6 Oier_Zarraga MF ES 27 69
8 Jesper_Karlström MF SE 31 70
24 Jakub_Piotrowski MF PL 29 71
30 Giorgi_Chakvetadze MF GE 27 70
32 Jurgen_Ekkelenkamp MF NL 26 68
38 Lennon_Miller MF SCO 20 65
46 Unai_Gómez MF ES 23 68
7 Idrissa_Gueye FW SN 20 60
9 Keinan_Davis FW ENG 28 70
10 Nicolò_Zaniolo FW IT 27 72
15 Vakoun_Bayo FW CI 29 67
91 Lazar_Jovanović FW RS 20 58
`,
  "venezia": `
1 Filip_Stanković GK RS 24 68
23 Matteo_Grandi GK IT 34 58
96 Lorenzo_Montipò GK IT 30 64
2 Matías_Moreno DF AR 23 60
3 Joël_Schingtienne DF BE 24 62
4 Bartol_Franjić DF HR 26 64
5 Ridgeciano_Haps DF SR 33 58
14 Thierry_Correia DF PT 27 66
15 Juan_Jesus DF BR 35 66
16 Rufai_Mohammed DF GH 20 54
17 Armel_Bella-Kotchap DF DE 24 69
18 Antoine_Hainaut DF FR 24 62
20 Richie_Sagrado DF BE 22 60
25 Redouane_Halhal DF MA 23 60
33 Marin_Šverko DF HR 28 65
70 Pasquale_Mazzocchi DF IT 31 64
95 Ale_Gomes DF ES 18 50
6 Gianluca_Busio MF US 24 66
8 Lamine_Fanne MF ES 22 58
19 Simon_Sohm MF CH 25 67
21 Þórir_Jóhann_Helgason MF IS 26 62
26 Toma_Bašić MF HR 30 65
30 Matteo_Dagasso MF IT 22 58
32 Alfred_Duncan MF GH 33 64
55 Simone_Panada MF IT 24 60
56 Kornel_Lisman MF PL 20 54
71 Kike_Pérez MF ES 29 64
77 Toni_Fernández MF ES 18 54
7 Albion_Rrahmani FW XK 26 65
9 Andrea_Adorante FW IT 26 64
10 John_Yeboah FW EC 26 66
29 Lion_Lauberbach FW DE 28 62
45 Akor_Adams FW NG 26 64
`,
};
