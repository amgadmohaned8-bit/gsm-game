/**
 * A stand-in career for looking at the Incagram feed without a database.
 *
 * Nothing here is a real save: it is the fixture the feed generator is drawn
 * with when NEXT_PUBLIC_SOCIAL_DEMO=1 and the page is opened as
 * /game/social?demo=1. It exists so the screen can be checked at both widths
 * before anything ships, the same way the super-cup screen has its own demo
 * ties. With the flag unset the page never reads this file.
 */

import { buildFeed, type Feed } from "./social";
import type { Social } from "./socialPosts";

const SEASON = "2026/27";
const LEAGUE = "egyptian-premier-league";
const CLUB = "al-masry";

type Row = { home_club: string; away_club: string; home_score: number | null; away_score: number | null; status: string; matchday: number };

const row = (md: number, home: string, hs: number, as: number, away: string): Row => ({
  matchday: md,
  home_club: home,
  away_club: away,
  home_score: hs,
  away_score: as,
  status: "completed",
});

const MATCHES: Row[] = [
  row(1, "al-masry", 1, 1, "zamalek"),
  row(1, "al-ahly", 2, 0, "smouha"),
  row(1, "zed", 0, 2, "pyramids"),
  row(1, "el-gouna", 1, 1, "national-bank"),
  row(2, "smouha", 0, 1, "al-masry"),
  row(2, "zamalek", 3, 1, "zed"),
  row(2, "pyramids", 1, 2, "al-ahly"),
  row(2, "national-bank", 0, 0, "el-gouna"),
  row(3, "al-masry", 2, 0, "smouha"),
  row(3, "al-ittihad", 5, 1, "zed"),
  row(3, "al-ahly", 3, 0, "el-gouna"),
  row(3, "zamalek", 1, 0, "ceramica-cleopatra"),
  row(3, "pyramids", 2, 1, "national-bank"),
  { matchday: 4, home_club: "al-masry", away_club: "al-ahly", home_score: null, away_score: null, status: "scheduled" },
];

export function demoFeed(): Feed {
  return buildFeed({
    userId: "demo",
    club: CLUB,
    league: LEAGUE,
    season: SEASON,
    name: "المدرب",
    matches: MATCHES,
    members: [],
    pressRows: [
      {
        user_id: "demo",
        manager_name: "المدرب",
        club_id: CLUB,
        opponent_id: "smouha",
        kind: "league",
        matchday: 3,
        quotes: [
          { q: "إيه رسالتك للاعيبة قبل ماتش سموحة؟", a: "التركيز. الماتش ده مش سهل زي ما الناس فاكرة.", by: "المدرب", outlet: "GSM", tone: "calm" },
          { q: "جماهير المصري مستنية الفوز؟", a: "وأنا كمان مستني. بس الفوز بييجي من الشغل مش من الكلام.", by: "المدرب", outlet: "GSM", tone: "confident" },
        ],
      },
    ],
  });
}

export const demoSocial: Social = { posts: [], stories: [], ready: true };
