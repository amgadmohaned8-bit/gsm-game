// @ts-nocheck
/**
 * La Liga, 2026/27: the 20 clubs of the league and their first teams.
 *
 * Where the data comes from (read 8 December 2026)
 *   clubs    id, name, city and stadium: the 2026/27 La Liga season page. The crests
 *            are the ones the game already had for its European cups
 *            (public/club-logos/europe), looked up through euroLogo(); the ten clubs
 *            without a real crest show the placeholder shield the game already uses.
 *   squads   The 20 first-team squad tables, one per club, as of December 2026:
 *            names, shirt numbers, positions and nationalities.
 *   ages     From each player's birth date: the age he has on 1 December 2026, the same
 *            rule the other leagues follow. Four squad members have no article and no
 *            confirmed birth date, so they are not in this file.
 *   ratings  Estimates on the game's own scale (Premier League median 74, best eleven
 *            around 86; Egyptian League median 62). The seven clubs that already had a
 *            European squad keep the ratings the game gave them; the rest are worked out
 *            from the club's standing (its 2025/26 finish, cross-checked with the clubs
 *            that were already rated) and the player's role in the squad. They are not
 *            official figures.
 *
 * Line format: number name position nationality age rating
 * "_" inside a name is a space. ids are `<club>-<line number>`, so a new player goes at
 * the END of his club's block: inserting one in the middle renames everyone under him.
 * After any change here run `npx tsx scripts/gen-base-club.ts` so the server knows who
 * starts where.
 */

import { euroLogo } from "./europeClubs.ts";

export type LaligaClub = {
  id: string;
  name: string;
  city: string;
  stadium: string;
  logo: string;
  /** shirt colours, home then change: used by the club picker and by kits.ts */
  colors: [string, string];
};

const club = (id: string, name: string, city: string, stadium: string, a: string, b: string): LaligaClub =>
  ({ id, name, city, stadium, logo: euroLogo(id), colors: [a, b] });

/** The 20 clubs of La Liga 2026/27. */
export const laligaClubs: LaligaClub[] = [
  club("alaves", "Deportivo Alavés", "Vitoria-Gasteiz", "Campo de Fútbol de Mendizorrotza", "#0761af", "#ffffff"),
  club("athletic-club", "Athletic Club", "Bilbao", "Estadio San Mamés", "#ee2523", "#ffffff"),
  club("atletico-madrid", "Atlético Madrid", "Madrid", "Estadio Riyadh Air Metropolitano", "#cb3524", "#272e61"),
  club("barcelona", "Barcelona", "Barcelona", "Spotify Camp Nou", "#a50044", "#004d98"),
  club("celta-vigo", "Celta Vigo", "Vigo", "Estadio ABANCA Balaídos", "#8ac3ee", "#ffffff"),
  club("deportivo-la-coruna", "Deportivo de La Coruña", "A Coruña", "Estadio ABANCA-Riazor", "#0b4ea2", "#ffffff"),
  club("elche", "Elche CF", "Elche", "Estadio Martínez Valero", "#007a33", "#ffffff"),
  club("espanyol", "Espanyol", "Cornellà de Llobregat", "Estadi Cornellà-El Prat", "#0072bc", "#ffffff"),
  club("getafe", "Getafe CF", "Getafe", "Estadio Coliseum", "#005999", "#ffffff"),
  club("levante", "Levante UD", "Valencia", "Estadi Ciutat de València", "#0b3d91", "#b71234"),
  club("malaga", "Málaga CF", "Málaga", "Estadio La Rosaleda", "#0b4ea2", "#ffffff"),
  club("osasuna", "Osasuna", "Pamplona", "Estadio El Sadar", "#d91a21", "#0a1f44"),
  club("racing-santander", "Racing Santander", "Santander", "Campos de Sport de El Sardinero", "#007a3d", "#ffffff"),
  club("rayo-vallecano", "Rayo Vallecano", "Madrid", "Campo de Fútbol de Vallecas", "#ffffff", "#e53027"),
  club("real-betis", "Real Betis", "Seville", "Estadio La Cartuja de Sevilla", "#0bb363", "#ffffff"),
  club("real-madrid", "Real Madrid", "Madrid", "Santiago Bernabéu", "#ffffff", "#febe10"),
  club("real-sociedad", "Real Sociedad", "San Sebastián", "Reale Arena", "#0067b1", "#ffffff"),
  club("sevilla", "Sevilla FC", "Seville", "Estadio Ramón Sánchez-Pizjuán", "#d81920", "#ffffff"),
  club("valencia", "Valencia CF", "Valencia", "Camp de Mestalla", "#ffffff", "#f5a300"),
  club("villarreal", "Villarreal CF", "Villarreal", "Estadio de la Cerámica", "#f7e700", "#005c9e"),
];

/** The colour of each club on the club picker: white clubs show their second colour. */
/** Home and change shirt for each club, for the match pitch. */
export const laligaKits: Record<string, [string, string]> = Object.fromEntries(laligaClubs.map((c) => [c.id, c.colors]));

export const laligaColors: Record<string, string> = Object.fromEntries(laligaClubs.map((c) => [c.id, c.colors[0] === "#ffffff" ? c.colors[1] : c.colors[0]]));

/**
 * Starting strength for the match simulation, on the same scale as the other leagues:
 * the clubs that already play in Europe keep the rating they had there.
 */
export const laligaRatings: Record<string, number> = {
  "alaves": 71,
  "athletic-club": 74,
  "atletico-madrid": 84,
  "barcelona": 88,
  "celta-vigo": 73,
  "deportivo-la-coruna": 69,
  "elche": 71,
  "espanyol": 72,
  "getafe": 74,
  "levante": 70,
  "malaga": 68,
  "osasuna": 71,
  "racing-santander": 69,
  "rayo-vallecano": 73,
  "real-betis": 75,
  "real-madrid": 89,
  "real-sociedad": 76,
  "sevilla": 73,
  "valencia": 73,
  "villarreal": 77,
};

/** The first team of each club: the players, their shirt numbers, ages and ratings. */
export const laligaRaw: Record<string, string> = {
  "alaves": `
1 Antonio_Sivera GK ES 30 72
13 Adrián_Rodríguez GK AR 25 74
31 Grégoire_Świderski GK CA 21 71
2 Nicolás_Valentini DF AR 25 74
3 Youssef_Enríquez DF MA 21 65
5 Facundo_Garcés DF AR 27 72
12 Hugo_Novoa DF ES 23 66
14 Nahuel_Tenaglia DF AR 30 69
16 Ville_Koski DF FI 24 71
17 Jonny_Otto DF ES 32 68
4 Denis_Suárez MF ES 32 62
6 Ander_Guevara MF ES 29 74
7 Ángel_Pérez MF ES 24 72
8 Antonio_Blanco MF ES 26 71
10 Carles_Aleñá MF ES 28 69
18 Mikel_Rodríguez MF ES 24 68
19 Pablo_Ibáñez MF ES 28 66
21 Abde_Rebbach MF DZ 28 65
22 Miguel_Rodríguez MF ES 23 60
23 Carlos_Protesoni MF UY 28 63
24 Selu_Diallo MF GN 23 59
9 Mariano_Díaz FW DO 33 71
11 Toni_Martínez FW ES 29 74
15 Lucas_Boyé FW AR 30 72
20 Aitor_Mañas FW ES 23 69
`,
  "athletic-club": `
1 Unai_Simón GK ES 29 77
13 Álex_Padilla GK MX 23 75
3 Dani_Vivian DF ES 27 77
4 Aitor_Paredes DF ES 26 75
5 Yeray_Álvarez DF ES 31 71
12 Jesús_Areso DF ES 27 74
14 Aymeric_Laporte DF ES 32 69
15 Hugo_Rincón DF ES 23 68
17 Yuri_Berchiche DF ES 36 66
31 Johaneko_Louis-Jean DF FR 22 65
- Unai_Egiluz DF ES 24 72
6 Beñat_Prados MF ES 25 77
8 Oihan_Sancet MF ES 26 75
16 Iñigo_Ruiz_de_Galarreta MF ES 33 74
18 Mikel_Jauregizar MF ES 23 72
20 Alejandro_Rego MF ES 23 71
24 Beñat_Gerenabarrena MF ES 23 69
28 Peio_Canales MF ES 21 68
44 Selton_Sánchez MF ES 19 66
7 Álex_Berenguer FW ES 31 71
9 Iñaki_Williams FW GH 32 69
10 Nico_Williams FW ES 24 77
11 Gorka_Guruzeta FW ES 30 68
21 Maroan_Sannadi FW MA 25 75
22 Nico_Serrano FW ES 23 66
23 Robert_Navarro FW ES 24 74
25 Álvaro_Djaló FW GW 27 72
33 Christian_Imga FW ES 17 65
34 Txus_Vizcay FW ES 21 63
`,
  "atletico-madrid": `
1 Juan_Musso GK AR 32 78
13 Jan_Oblak GK SI 33 86
25 Salvi_Esquivel GK ES 21 66
14 Marcos_Llorente DF ES 31 83
17 Dávid_Hancko DF SK 28 80
18 Marc_Pubill DF ES 23 76
21 Cristian_Romero DF AR 28 85
22 Alejandro_Grimaldo DF ES 31 81
24 Robin_Le_Normand DF ES 30 82
30 Dani_Martínez DF ES 22 78
3 Obed_Vargas MF MX 21 75
4 Rodrigo_Mendoza MF ES 21 73
5 Johnny_Cardoso MF US 25 78
6 Koke MF ES 34 80
7 Lee_Kang-in MF KR 25 85
8 Pablo_Barrios MF ES 23 80
10 Álex_Baena MF ES 25 84
16 Arnau_Ortiz MF ES 25 82
20 Giuliano_Simeone MF AR 23 78
23 Morten_Hjulmand MF DK 27 81
9 Alexander_Sørloth FW NO 30 80
11 Ademola_Lookman FW NG 29 87
15 Jonathan_David FW CA 26 85
19 Julián_Alvarez FW AR 26 90
`,
  "barcelona": `
1 Joan_Garcia GK ES 25 84
13 Wojciech_Szczęsny GK PL 36 78
25 Dominik_Livaković GK HR 31 89
2 João_Cancelo DF PT 32 86
3 Alejandro_Balde DF ES 23 84
5 Pau_Cubarsí DF ES 19 86
12 Xavi_Espart DF ES 19 80
15 Andreas_Christensen DF DK 30 78
18 Gerard_Martín DF ES 24 76
23 Jules_Koundé DF FR 28 87
24 Eric_Garcia DF ES 25 77
4 Brian_Fariñas MF ES 20 82
6 Gavi MF ES 22 82
7 Fermín_López MF ES 23 83
8 Pedri MF ES 24 90
16 Rodri MF ES 30 86
20 Dani_Olmo MF ES 28 83
21 Frenkie_de_Jong MF NL 29 87
22 Marc_Bernal MF ES 19 73
9 Gabriel_Jesus FW BR 29 91
10 Lamine_Yamal FW ES 19 93
11 Raphinha FW BR 29 89
14 Karim_Adeyemi FW DE 24 88
17 Anthony_Gordon FW EN 25 86
19 Roony_Bardghji FW SE 21 83
27 Jesse_Bisiwu FW BE 18 82
29 Hamza_Abdelkarim FW EG 18 80
`,
  "celta-vigo": `
1 Altay_Bayındır GK TR 28 76
13 Ionuț_Radu GK RO 29 74
25 Iván_Villar GK ES 29 71
2 Carl_Starfelt DF SE 31 72
3 Marcos_Alonso DF ES 35 68
4 Abdoulaye_Faye DF SN 22 65
5 Sergio_Carreira DF ES 26 65
15 Álvaro_Núñez DF ES 26 74
17 Javi_Rueda DF ES 24 73
18 Yoel_Lago DF ES 22 63
20 Javi_Rodríguez DF ES 23 66
21 Sebastián_Cáceres DF UY 27 71
22 Javi_Galán DF ES 32 68
6 Ilaix_Moriba MF GN 23 72
8 Miguel_Román MF ES 23 73
14 Aleix_Febas MF ES 30 76
7 Borja_Iglesias FW ES 33 72
9 Ferran_Jutglà FW ES 27 68
10 Iago_Aspas FW ES 39 75
11 Pablo_Durán FW ES 25 70
16 Hugo_González FW ES 23 68
19 Williot_Swedberg FW SE 22 70
23 Hugo_Álvarez FW ES 23 65
24 Couhaib_Driouech FW MA 24 73
39 Jones_El-Abdellaoui FW MA 20 66
`,
  "deportivo-la-coruna": `
1 Germán_Parreño GK ES 33 69
13 Leo_Román GK ES 26 72
25 Álvaro_Fernández GK ES 28 70
2 Adrià_Altimira DF ES 25 72
3 Arnau_Comas DF ES 26 70
4 Lucas_Noubi DF BE 21 60
5 Dani_Barcia DF ES 23 63
12 Giacomo_Quagliata DF IT 26 69
15 Miguel_Loureiro DF ES 30 66
17 Angeliño DF ES 29 67
20 José_María_Giménez DF UY 31 64
22 Bright_Ede DF PL 19 58
23 Ximo_Navarro DF ES 36 61
6 Marc_Casadó MF ES 23 67
8 Diego_Villares MF ES 30 69
14 Riki_Rodríguez MF ES 29 72
16 Lorenzo_Amatucci MF IT 22 66
18 Jonathan_Asp_Jensen MF DK 20 64
21 Mario_Soriano MF ES 24 70
7 Pierre-Emerick_Aubameyang FW GA 37 67
9 Zakaria_Eddahchouri FW NL 26 72
10 Yeremay_Hernández FW ES 23 66
11 David_Mella FW ES 21 63
19 Luismi_Cruz FW ES 25 70
24 Adama_Traoré FW ES 30 69
32 Bil_Nsongo FW CM 22 64
`,
  "elche": `
1 Matías_Dituro GK AR 39 74
13 Alejandro_Iturbe GK ES 23 72
2 Buba_Sangaré DF ES 19 63
3 Roy_Revivo DF IL 23 68
4 Bambo_Diaby DF ES 28 74
6 Pedro_Bigas DF ES 36 66
15 Kevin_Lomónaco DF AR 24 72
22 Rubén_Sánchez DF ES 25 71
23 Víctor_Chust DF ES 26 69
26 Matía_Barzić DF HR 22 65
5 Federico_Redondo MF AR 23 66
7 Yago_Santiago MF ES 23 65
8 Marc_Aguado MF ES 26 74
10 Facundo_Buonanotte MF AR 21 60
11 Germán_Valera MF ES 24 72
12 Gonzalo_Villar MF ES 28 71
16 Martim_Neto MF PT 23 63
17 Josan MF ES 36 62
18 Thomas_Lemar MF FR 31 68
19 Grady_Diangana MF CD 28 69
29 Ali_Houary MF MA 21 59
32 Adam_Boayar MF MA 21 58
47 Javi_Morcillo MF ES 20 57
9 Ezequiel_Ponce FW AR 29 74
14 Fer_Niño FW ES 26 72
20 Tete_Morente FW ES 29 71
21 Lucas_Cepeda FW CL 24 69
24 Abiel_Osorio FW AR 24 68
`,
  "espanyol": `
1 Ángel_Fortuño GK ES 25 75
13 Marko_Dmitrović GK RS 34 73
2 Andoni_Gorosabel DF ES 30 70
3 Quilindschy_Hartman DF NL 25 75
5 Clemens_Riedel DF DE 23 69
6 Leandro_Cabrera DF UY 35 67
14 Unai_Nuñez DF ES 29 73
16 Vanja_Drkušić DF SI 27 72
21 Roger_Hinojo DF ES 21 64
23 Omar_El_Hilali DF MA 23 66
4 Urko_González_de_Zárate MF ES 25 75
8 Edu_Expósito MF ES 30 70
10 Pol_Lozano MF ES 27 73
20 Gabriel_Moscardo MF BR 21 69
22 Álex_Calatrava MF ES 26 72
26 Rafel_Bauzà MF ES 21 67
7 Javi_Puado FW ES 28 75
9 Roberto_Fernández FW ES 24 73
11 Pere_Milla FW ES 34 67
15 Bryan_Zaragoza FW ES 25 72
17 Jofre_Carreras FW ES 25 70
18 Marcos_Fernández FW ES 23 66
19 Kike_García FW ES 37 64
24 Tyrhys_Dolan FW EN 24 69
28 Javi_Hernández FW ES 22 63
`,
  "getafe": `
1 Jiří_Letáček GK CZ 27 77
13 David_Soria GK ES 33 75
2 Dakonam_Djené DF TG 34 65
3 Davinchi DF ES 19 63
4 Saba_Sazonov DF GE 24 77
5 Abdel_Abqar DF MA 27 75
14 Dani_Carvajal DF ES 34 72
15 Sebastián_Boselli DF UY 22 71
17 Kiko_Femenía DF ES 35 69
21 Andrés_García DF ES 23 68
22 Johan_Mojica DF CO 34 66
24 Zaid_Romero DF AR 26 74
26 Jean_Ives_Valou DF CI 20 62
6 Mario_Martín MF ES 22 72
8 Nemanja_Gudelj MF RS 35 71
11 Ramon_Terrats MF ES 26 77
16 Francho_Serrano MF ES 25 75
18 Christantus_Uche MF NG 23 69
23 Orel_Mangala MF BE 28 74
7 Juanmi FW ES 33 72
9 Borja_Mayoral FW ES 29 77
10 Martín_Satriano FW UY 25 75
19 Enes_Ünal FW TR 29 74
20 Iván_Azón FW ES 23 71
`,
  "levante": `
1 Pablo_Campos GK ES 24 73
13 Mathew_Ryan GK AU 34 71
32 Álex_Primo GK ES 22 70
2 Aïssa_Mandi DF DZ 35 67
3 Ifeanyi_Ndukwe DF AT 18 64
4 Adrián_Dela DF ES 27 73
14 Jorge_Cabello DF ES 22 65
17 Víctor_García DF ES 29 71
22 Jeremy_Toljan DF DE 32 68
23 Manu_Sánchez DF ES 26 70
29 Nacho_Pérez DF ES 18 62
33 Marc_Santos DF ES 16 61
5 Hugo_Sotelo MF ES 22 68
6 Dani_Requena MF ES 22 67
8 Jon_Ander_Olasagasti MF ES 26 73
16 Axel_Tape MF FR 19 64
18 Enzo_Bardeli MF FR 25 71
20 Oriol_Rey MF ES 28 70
24 Thiago_Fernández MF AR 22 65
27 Paco_Cortés MF ES 19 62
7 Roger_Brugué FW ES 30 71
9 Iván_Romero FW ES 25 73
10 Petar_Ratkov FW RS 23 70
11 Yanis_Musuayi FW BE 19 67
21 Karl_Etta_Eyong FW CM 23 68
`,
  "malaga": `
1 Alfonso_Herrero GK ES 32 71
13 Carlos_López GK ES 22 69
3 Carlos_Puga DF ES 26 71
4 Einar_Galilea DF ES 32 63
5 Álex_Pastor DF ES 27 69
12 José_Salinas DF ES 26 68
15 Ángel_Recio DF ES 23 60
16 Diego_Murillo DF ES 25 66
20 Fernando_Calero DF ES 31 62
25 Juan_Berrocal DF ES 27 65
31 Rafita DF ES 22 59
39 Adam_Aznou DF MA 20 57
2 Jens_Cajuste MF SE 27 71
6 Ramón_Enríquez MF ES 25 69
7 Haitam_Abaida MF MA 24 68
8 Carlos_Dotor MF ES 25 66
10 David_Larrubia MF ES 24 65
11 Joaquín_Muñoz MF ES 27 63
14 Rafa MF ES 23 57
18 Pablo_Martínez MF ES 28 62
19 Juan_Cruz MF ES 26 60
22 Dani_Lorenzo MF ES 23 56
23 Izan_Merino MF ES 20 55
24 Julen_Lobete MF ES 26 59
35 Aarón_Ochoa MF IE 19 54
9 Chupete FW ES 22 69
17 Eneko_Jauregi FW ES 30 71
21 Adrián_Niño FW ES 22 68
`,
  "osasuna": `
1 Sergio_Herrera GK ES 33 74
13 Aitor_Fernández GK ES 35 72
5 Jorge_Herrando DF ES 25 74
15 Diego_Rico DF ES 33 66
19 Valentin_Rosier DF FR 30 69
22 Enzo_Boyomo DF CM 25 72
23 Abel_Bretones DF ES 26 71
24 Alejandro_Catena DF ES 32 68
27 Iñigo_Arguibide DF ES 21 63
48 Rockson_Yeboah DF GH 22 65
6 Lucas_Torró MF ES 32 68
7 Jon_Moncayola MF ES 28 74
8 Iker_Muñoz MF ES 24 72
10 Aimar_Oroz MF ES 25 71
14 Rubén_García MF ES 33 65
16 Moi_Gómez MF ES 32 66
21 Jonathan_Dubasin MF BE 26 69
26 Mauro_Echegoyen MF ES 21 62
29 Asier_Osambela MF ES 22 63
9 Raúl_García FW ES 26 74
11 Kike_Barja FW ES 29 72
17 Ante_Budimir FW HR 35 69
18 Raúl_Moro FW ES 23 68
20 Romain_Del_Castillo FW FR 30 71
`,
  "racing-santander": `
1 Simon_Eriksson GK SE 20 70
13 Julen_Agirrezabala GK ES 25 72
2 Álvaro_Mantilla DF ES 26 72
3 Aarón_Martín DF ES 29 70
4 Manu_Hernando DF ES 28 69
5 Pablo_Ramón DF ES 25 67
16 Facundo_González DF UY 23 66
17 Jorge_Salinas DF ES 19 63
22 Pedro_Felipe DF BR 22 64
24 Jeanuël_Belocian DF FR 21 61
6 Íñigo_Sainz-Maza MF ES 28 72
8 André_Almeida MF PT 26 70
10 Iñigo_Vicente MF ES 28 69
14 Maguette_Gueye MF SN 23 66
18 Matteo_Prati MF IT 22 64
20 Sergio_Canales MF ES 35 63
23 Iván_Martín MF ES 27 67
7 Giorgi_Guliashvili FW GE 25 72
9 Juan_Carlos_Arana FW ES 26 70
11 Andrés_Martín FW ES 27 69
12 Asier_Villalibre FW ES 29 67
15 Pablo_García FW ES 20 66
19 Iker_Luque FW ES 21 64
21 Yassir_Zabiri FW MA 21 63
`,
  "rayo-vallecano": `
1 Dani_Cárdenas GK ES 29 76
13 Augusto_Batalla GK AR 30 73
25 Emil_Audero GK ID 29 74
2 Andrei_Rațiu DF RO 28 76
3 Marash_Kumbulla DF AL 26 74
5 Luiz_Felipe DF IT 29 73
15 Mujaid_Sadick DF ES 26 71
17 Adrià_Pedrosa DF ES 28 70
20 Iván_Balliu DF AL 34 68
22 Pelayo_Fernández DF ES 23 67
24 Florian_Lejeune DF FR 35 65
33 Jozhua_Vertrouwd DF NL 22 64
4 Pedro_Díaz MF ES 28 76
6 Pathé_Ciss MF SN 32 73
8 Unai_López MF ES 31 71
14 Giorgi_Tsitaishvili MF GE 26 74
18 Álvaro_García MF ES 34 68
23 Óscar_Valentín MF ES 32 70
36 Gnangoro_Bouare MF ES 22 67
37 Rayane_Belaid MF ES 21 65
7 Isi_Palazón FW ES 31 68
9 Alemão FW BR 28 76
10 Sergio_Camello FW ES 25 74
11 Randy_Nteka FW AO 29 73
19 Jorge_de_Frutos FW ES 29 71
21 Fran_Pérez FW ES 24 70
`,
  "real-betis": `
1 Álvaro_Valles GK ES 29 75
13 Diego_Conde GK ES 28 76
2 Héctor_Bellerín DF ES 31 74
3 Diego_Llorente DF ES 33 74
4 Natan DF BR 25 76
5 Marc_Bartra DF ES 35 74
11 Fran_García DF ES 27 76
12 Ángel_Ortiz DF ES 22 69
16 Valentín_Gómez DF AR 23 72
23 Junior_Firpo DF DO 30 73
6 Facundo_Bernal MF UY 23 67
8 Pablo_Fornals MF ES 30 77
15 Álvaro_Fidalgo MF MX 29 78
17 Rodrigo_Riquelme MF ES 26 75
18 Nelson_Deossa MF CO 26 75
20 Giovanni_Lo_Celso MF AR 30 77
21 Marc_Roca MF ES 30 75
22 Isco MF ES 34 78
25 Dani_Ceballos MF ES 30 70
7 Antony FW BR 26 79
9 Cucho_Hernández FW CO 27 77
10 Abde_Ezzalzouli FW MA 24 79
14 Iker_Losada FW ES 25 73
19 Troy_Parrott FW IE 24 72
24 Aitor_Ruibal FW ES 30 75
`,
  "real-madrid": `
1 Thibaut_Courtois GK BE 34 89
13 Andriy_Lunin GK UA 27 79
2 Raúl_Asencio DF ES 23 76
3 Éder_Militão DF BR 28 86
4 Dean_Huijsen DF ES 21 84
12 Trent_Alexander-Arnold DF EN 28 86
16 Ibrahima_Konaté DF FR 27 84
17 Marc_Cucurella DF ES 28 83
18 Álvaro_Carreras DF ES 23 83
22 Antonio_Rüdiger DF DE 33 86
23 Ferland_Mendy DF FR 31 82
24 Denzel_Dumfries DF NL 30 82
5 Jude_Bellingham MF EN 23 92
6 Eduardo_Camavinga MF FR 24 85
8 Federico_Valverde MF UY 28 89
14 Aurélien_Tchouaméni MF FR 26 86
15 Arda_Güler MF TR 21 84
20 Bernardo_Silva MF PT 32 84
27 Thiago_Pitarch MF ES 19 70
7 Vinícius_Júnior FW BR 26 91
9 Endrick FW BR 20 78
10 Kylian_Mbappé FW FR 27 93
11 Rodrygo FW BR 25 85
19 Carlos_Espí FW ES 21 74
21 Brahim_Díaz FW MA 27 80
25 Yan_Diomande FW CI 20 76
`,
  "real-sociedad": `
1 Álex_Remiro GK ES 31 77
13 Unai_Marrero GK ES 25 65
2 Jon_Aramburu DF VE 24 71
3 Aihen_Muñoz DF ES 29 71
5 Igor_Zubeldia DF ES 29 76
6 Jon_Martín DF ES 20 72
16 Jon_Pacheco DF ES 25 74
19 Mamadou_Sarr DF SN 21 70
20 Álvaro_Odriozola DF ES 30 68
22 Héctor_Fort DF ES 20 68
4 Jon_Gorrotxategi MF ES 24 79
8 Beñat_Turrientes MF ES 24 72
14 Takefusa_Kubo MF JP 25 82
15 Pablo_Marín MF ES 23 68
17 Sergio_Gómez MF ES 26 76
18 Carlos_Soler MF ES 29 73
21 Yangel_Herrera MF VE 28 71
23 Arsen_Zakharyan MF RU 23 72
24 Luka_Sučić MF HR 24 74
7 Ander_Barrenetxea FW ES 24 74
9 Orri_Óskarsson FW IS 22 73
10 Mikel_Oyarzabal FW ES 29 83
11 Gonçalo_Guedes FW PT 30 74
12 Job_Ochieng FW KE 23 73
`,
  "sevilla": `
1 Odysseas_Vlachodimos GK GR 32 76
13 Fran_González GK ES 21 74
2 Juan_Iglesias DF ES 28 76
3 Julio_Díaz DF ES 21 64
4 Kike_Salas DF ES 24 74
5 Andrés_Castrín DF ES 23 65
12 Arouna_Sangante DF SN 24 73
15 Fábio_Cardoso DF PT 32 68
17 Gabriel_Suazo DF CL 29 71
22 José_Ángel_Carmona DF ES 24 70
23 Marcão DF BR 30 67
6 Lucien_Agoumé MF FR 24 76
8 Giorgi_Kochorashvili MF GE 27 74
14 Manu_Bueno MF ES 22 70
18 Jon_Guridi MF ES 31 71
24 Youssouf_Fofana MF FR 27 73
7 Alfon_González FW ES 27 70
9 Robbie_Ure FW SC 22 68
11 Rubén_Vargas FW CH 28 76
16 Isaac_Romero FW ES 26 74
19 Lucas_Stassin FW BE 22 67
20 Félix_Correia FW PT 25 73
21 Chidera_Ejuke FW NG 28 71
30 Miguel_Sierra FW ES 22 65
`,
  "valencia": `
1 Stole_Dimitrievski GK MK 32 74
13 Cristian_Rivero GK ES 28 76
25 Kayne_van_Oevelen GK NL 23 73
3 José_Copete DF ES 27 76
4 Mouctar_Diakhaby DF GN 29 74
5 César_Tárrega DF ES 24 73
12 Justin_de_Haas DF NL 26 71
14 José_Gayà DF ES 31 68
20 Dimitri_Foulquier DF GP 33 67
21 Jesús_Vázquez DF ES 23 65
22 Arnau_Martínez DF ES 23 64
24 Pablo_Maffeo DF AR 29 70
2 Guido_Rodríguez MF AR 32 71
8 Javi_Guerra MF ES 23 70
15 Aliou_Dieng MF ML 29 76
18 Pepelu MF ES 28 74
23 Filip_Ugrinić MF CH 27 73
39 Ryūnosuke_Satō MF JP 20 68
6 Umar_Sadiq FW NG 29 76
7 Arnaut_Danjuma FW NL 29 74
9 Hugo_Duro FW ES 27 73
10 Harvey_Elliott FW EN 23 67
11 Luis_Rioja FW ES 33 65
16 Diego_López FW ES 24 71
19 Dani_Raba FW ES 31 68
- Sergi_Canós FW ES 29 70
`,
  "villarreal": `
1 Luiz_Júnior GK BR 25 78
13 Rubén_Gómez GK ES 24 78
25 Péter_Gulácsi GK HU 36 77
2 Logan_Costa DF CV 25 75
3 Alex_Freeman DF US 22 72
6 Pau_Navarro DF ES 21 70
8 Juan_Foyth DF AR 28 77
12 Renato_Veiga DF PT 23 77
15 Santiago_Mouriño DF UY 24 77
20 Carlos_Romero DF ES 25 75
23 Sergi_Cardona DF ES 27 74
5 Alassane_Diatta MF SN 21 72
10 Alberto_Moleiro MF ES 23 80
14 Santi_Comesaña MF ES 30 77
16 Carlos_Maciá MF ES 18 71
17 Tajon_Buchanan MF CA 27 75
18 Pape_Gueye MF SN 27 78
24 Nathan_Saliba MF CA 22 74
7 Gerard_Moreno FW ES 34 80
9 Georges_Mikautadze FW GE 26 77
11 Ilias_Akhomach FW MA 22 74
19 Nicolas_Pépé FW CI 31 75
21 Tani_Oluwaseyi FW CA 26 78
22 Ayoze_Pérez FW ES 33 77
`,
};
