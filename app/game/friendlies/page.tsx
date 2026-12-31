"use client";

import { readFriendlyEleven } from "@/lib/stadiumSavedLineup";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs, clubsOfLeague } from "@/lib/football/leagueClubs";
import { getTier } from "@/lib/football/finance";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import { readResults } from "@/lib/football/results";
import { type SimulationResult } from "@/lib/football/matchSim";
import { FRIENDLIES_PER_ROUND, FRIENDLY_SLOT_BASE, friendlyRound, loadFriendlies, openLeagueSlot, pendingCupTie, sendFriendNotice, type Friendly, type PendingTie } from "@/lib/football/friendlies";
import { myRoom } from "@/lib/football/rooms";
import { friendlyOnServer, ownPrefs } from "@/lib/football/serverPlay";
import { currentLineup, withTimeout } from "@/lib/football/strength";
import { useTransfers } from "@/lib/football/useTransfers";
import { failureText } from "@/lib/football/errorText";
import { pushPrefNow } from "@/lib/prefsSync";
import { clubStrength, squadOf, teamRating } from "@/lib/football/squads";
import GsmMark from "@/components/GsmMark";
import MatchOverlay from "@/components/MatchOverlay";
import MatchStats from "@/components/MatchStats";
import FriendliesBoard from "@/components/FriendliesBoard";
import type { Opponent, Slot } from "@/components/FriendliesBoard";
import "@/app/game/scale.css";

type Played = { home: string; away: string; result: SimulationResult; income: number };

const tierLabel = (id: string) => (getTier(id) === "elite" ? "Big club" : getTier(id) === "mid" ? "Mid-table" : "Smaller club");

/** the club's squad rating from the squad list the game ships with: only a fallback, because a
    club's squad today is not the squad it started with */
function baseRatingOf(clubId: string): number {
  try {
    return teamRating(squadOf(clubId));
  } catch {
    return 0;
  }
}

export default function FriendliesPage() {
  const router = useRouter();
  /* The same career state the squad page, the dashboard and the tactics board read: every club's
     squad as it is today, with his transfers and the training already applied. The page used to
     read the club's shipped squad list for both sides, which is the rating the club had on day one. */
  const { ctx, loading: ctxLoading } = useTransfers();
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState("");
  const [myClub, setMyClub] = useState("");
  const [season, setSeason] = useState("");
  /** the next league matchday: the slot of a friendly played when no cup tie comes first */
  const [leagueSlot, setLeagueSlot] = useState<number | null>(null);
  /** the cup tie that is the next match: the five friendlies are played before it, in its own slot */
  const [cupNext, setCupNext] = useState<PendingTie | null>(null);
  /** when the next league match kicks off: the tie only takes the round if it comes before it */
  const [nextLeagueWhen, setNextLeagueWhen] = useState<number | null>(null);
  const [opponents, setOpponents] = useState<string[]>([]);
  const [history, setHistory] = useState<Friendly[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** true when the error is "there is no eleven to field": the board then offers the Lineups screen */
  const [needLineups, setNeedLineups] = useState(false);
  const [played, setPlayed] = useState<Played | null>(null);
  const [statsOf, setStatsOf] = useState<Friendly | null>(null);
  const roomRef = useRef<string | null>(null);
  const [leagueId, setLeagueId] = useState("");
  const [myName, setMyName] = useState("");
  /** the rating and the shape he fields, from his live squad and his eleven (0 until it is read) */
  const [myStrength, setMyStrength] = useState(0);
  const [myXi, setMyXi] = useState("");
  /** the round the server played the last friendly in, when it differs from the one this page worked out */
  const [playedRound, setPlayedRound] = useState<number | null>(null);
  /** clubs run by a friend in the same shared league: club id -> the friend */
  const [friends, setFriends] = useState<Record<string, { user_id: string; name: string }>>({});

  async function refresh(uid: string, s: string, league = leagueId, club = myClub) {
    setHistory(await loadFriendlies(supabase, uid, s, { leagueId: league, club }));
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return router.replace("/");
      const { data: contract } = await supabase
        .from("manager_contracts")
        .select("selected_club, selected_league, room_id, manager_name")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!contract?.selected_club) return router.replace("/game/leagues");

      const leagueId = contract.selected_league || "premier-league";
      const s = await activeSeason(supabase, user.id, leagueId);
      // the league's own read, so the round this screen calls "next" is the round every other screen calls next
      const { data: rows } = await readResults(supabase, { userId: user.id, leagueId, season: s });
      const list = (rows ?? []) as { home_club: string; away_club: string; matchday: number; status: string; kickoff_at?: string | null }[];
      // the club of the next league match is not a friendly opponent
      // his own club's matches only: another club's unplayed fixture must not hold his round
      const nextDay = openLeagueSlot(list.filter((m) => m.home_club === contract.selected_club || m.away_club === contract.selected_club), Date.now());
      const nextMatch = nextDay === null ? undefined : list.find((m) => m.matchday === nextDay && m.status === "scheduled" && (m.home_club === contract.selected_club || m.away_club === contract.selected_club));
      const nextOpp = nextMatch ? (nextMatch.home_club === contract.selected_club ? nextMatch.away_club : nextMatch.home_club) : "";
      const ids = [...new Set(list.flatMap((m) => [m.home_club, m.away_club]))].filter((id) => id !== contract.selected_club && id !== nextOpp);
      const fallback = clubsOfLeague(leagueId).filter((c) => c.id !== contract.selected_club && c.id !== nextOpp).map((c) => c.id);
      if (cancelled) return;
      roomRef.current = contract.room_id ?? null;
      const pals: Record<string, { user_id: string; name: string }> = {};
      if (contract.room_id) {
        try {
          const room = await myRoom(supabase, contract.room_id);
          for (const m of room?.members ?? []) if (m.user_id !== user.id) pals[m.club_id] = { user_id: m.user_id, name: m.name || "Friend" };
        } catch { /* no friends to show */ }
      }
      if (cancelled) return;
      setFriends(pals);
      setLeagueId(leagueId);
      setMyName(contract.manager_name || "A friend");
      setUserId(user.id);
      setMyClub(contract.selected_club);
      setSeason(s);
      setLeagueSlot(nextDay);
      // a cup tie that comes before that league match is the next match he plays: the five
      // friendlies belong to it, counted in its own band, not to the league round behind it
      const leagueWhen = nextMatch?.kickoff_at ? Date.parse(nextMatch.kickoff_at) || null : null;
      setNextLeagueWhen(leagueWhen);
      setCupNext(
        await pendingCupTie(supabase, {
          userId: user.id,
          clubId: contract.selected_club,
          // the cup row has to be this season's, in this league: a tie left scheduled in an
          // earlier season used to claim the round for ever
          season: s,
          leagueId,
          nextLeagueWhen: leagueWhen,
        })
      );
      setOpponents(ids.length ? ids : fallback);
      await refresh(user.id, s, leagueId, contract.selected_club);
    })()
      // a load that throws must still leave the loading screen: a page that stays on
      // "Loading friendlies..." looks exactly like an empty page
      .catch((err) => {
        console.error("Friendlies load error:", err);
        if (!cancelled) setError("The friendlies could not load. Reload the page and try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  /* The match the five belong to: a cup tie counts as 100 + its round (the band the analyst's
     report uses), so the five played before the cup and the five played before the league round
     that follows it are two different sets. The server works the round out too and sends back the one
     it played, which wins: a page a build behind then still shows the slot it filled. */
  /* One rule, shared with the server (lib/football/friendlyRound.ts): the league round, unless a
     cup tie is known to come before it. The server sends back the round it played, which wins. */
  const slot = playedRound ?? friendlyRound({ now: Date.now(), leagueSlot, nextLeagueKickoff: nextLeagueWhen, cup: cupNext ? { roundNo: cupNext.roundNo, kickoff: cupNext.when || null } : null });
  const inRound = slot === null ? [] : history.filter((f) => f.after_matchday === slot);
  const count = inRound.length;
  const used = slot !== null && count >= FRIENDLIES_PER_ROUND;
  /** a club already played in this round is not offered again */
  const metClubs = new Set(inRound.flatMap((f) => [f.home_club, f.away_club]));
  const list = useMemo(
    () => (opponents.filter((id) => !metClubs.has(id)).map((id) => clubs.find((c) => c.id === id)).filter(Boolean) as NonNullable<ReturnType<typeof clubs.find>>[])
      .sort((a, b) => Number(!!friends[b.id]) - Number(!!friends[a.id])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [opponents, friends, history, slot]
  );

  /* A friendly has no entrance, no tifo and no stadium display: he plays it and it is done. Those
     belong to official matches only, so the tap goes straight to the match. */
  const requestFriendly=(target:string)=>{
    if(slot===null||!target||used||busy)return;
    if(!ctx)return;
    /* A friendly needs an eleven, not a saved file. A brand-new career has never opened Lineups, so
       it holds no saved row - and it still has the best eleven that screen shows and every other
       match plays. Only a club that cannot put eleven players on the pitch has nothing to play
       with, and it is told so here instead of being bounced to a screen that cannot help it. */
    const eleven=readFriendlyEleven(userId,myClub,ctx.state.squads[myClub]??[]);
    if(!eleven.ok){
      setNeedLineups(true);
      setError("Your club cannot field eleven players yet, so there is no eleven to play with. Open Lineups to see who is missing, or sign a player in the market.");
      return;
    }
    setNeedLineups(false);
    setError("");
    void play(target);
  };

  async function play(target: string) {
    if (slot === null || !target || used || busy) return;
    setBusy(true);
    setError("");
    try {
      // the eleven he has on this device goes up first, so the server cannot play an older one
      await Promise.all([pushPrefNow(`gsm-lineup:${userId}:${myClub}`), pushPrefNow(`gsm-tactic:${userId}:${myClub}`)]);
      // the server plays it (venue, shine and score). The page does not play a friendly itself:
      // if the server cannot, he is told why and the friendly is not used up.
      const served = await withTimeout(friendlyOnServer(supabase, season, slot, target, friends[target]?.name ?? null, friends[target]?.user_id ?? null, ownPrefs(userId)), 25000);
      const homeClub = served.home;
      const awayClub = served.away;
      const result = served.result;
      const income = 0; // friendlies pay nothing
      const pal = friends[target];
      if (pal) {
        // the friend is told he was played
        void sendFriendNotice(supabase, { to: pal.user_id, from: userId, fromName: myName, season, home: homeClub, away: awayClub, hs: result.home_score, as: result.away_score });
      }
      // the server names the round it played: the page counts its five in that round, not in its own guess
      if (typeof served.slot === "number" && served.slot !== slot) setPlayedRound(served.slot);
      /* The match screen opens first. The board behind used to be refreshed before it, and the
         refresh is a round trip to the server: the slot he had just played filled with its final
         score, and only then did the match screen come up - the result arrived before the match.
         The board fills in behind the match now, and again when he closes it. */
      setPlayed({ home: homeClub, away: awayClub, result, income });
      // the five he has used in this round show as used behind the match, not after a reload
      void refresh(userId, season);
    } catch (err) {
      console.error("Friendly error:", err);
      setError(failureText(err, "Could not play the friendly", { missingTable: "supabase/009_scorers_friendlies_managers.sql", missingColumn: "supabase/042_friendly_events.sql" }));
    } finally {
      setBusy(false);
    }
  }

  /* his own number, read the way the squad page reads it: his saved eleven and formation on the
     squad he has today, not the club's day-one squad */
  useEffect(() => {
    if (!ctx) return;
    const squad = ctx.state.squads[ctx.clubId] ?? [];
    if (!squad.length) return;
    const lu = currentLineup(ctx.userId, ctx.clubId, squad, { key: ctx.roomId ?? ctx.userId, season: ctx.season, matchday: ctx.matchday ?? 1, noAbsence: true });
    setMyStrength(teamRating(lu.starters.length ? lu.starters : squad, lu.formation));
    setMyXi(lu.formation);
  }, [ctx]);

  if (loading || ctxLoading || !ctx) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Loading friendlies...</p>
      </main>
    );
  }

  const liveSquads = ctx?.state.squads;
  const ratingOf = (clubId: string) => {
    const squad = liveSquads?.[clubId];
    return squad && squad.length ? teamRating(squad) : clubStrength(clubId);
  };

  const name = (id: string) => clubs.find((c) => c.id === id)?.name ?? id;
  const logo = (id: string) => clubs.find((c) => c.id === id)?.logo;
  const outcome = (f: Friendly) => {
    const mine = f.home_club === myClub ? f.home_score : f.away_score;
    const theirs = f.home_club === myClub ? f.away_score : f.home_score;
    return mine > theirs ? "win" : mine < theirs ? "loss" : "draw";
  };

  const myRating = ratingOf(myClub);

  /** the sheet: friends first, then the clubs nearest to your squad */
  const sheet: Opponent[] = list
    .map((c) => {
      const rating = ratingOf(c.id);
      return {
        id: c.id,
        name: c.name,
        logo: c.logo,
        tier: tierLabel(c.id),
        rating,
        diff: rating - myRating,
        friend: friends[c.id]?.name,
      };
    })
    .sort((a, b) => Number(!!b.friend) - Number(!!a.friend) || Math.abs(a.diff) - Math.abs(b.diff));

  /** the round's five scoreboards, filled in the order they were played */
  const slots: Slot[] = Array.from({ length: FRIENDLIES_PER_ROUND }, (_, i) => {
    const f = inRound[i];
    if (!f) return { n: i + 1 };
    return {
      n: i + 1,
      played: {
        home: name(f.home_club),
        away: name(f.away_club),
        homeLogo: logo(f.home_club),
        awayLogo: logo(f.away_club),
        hs: f.home_score,
        as: f.away_score,
        outcome: outcome(f),
        oppManager: f.opp_manager ?? null,
        hasEvents: !!f.events?.length,
      },
    };
  });

  const closed = slot === null
    ? "The season is over. Friendlies come back with the new one."
    : used
      ? cupNext
        ? `All ${FRIENDLIES_PER_ROUND} played before the ${cupNext.label}. More open before your next match.`
        : `All ${FRIENDLIES_PER_ROUND} played this round. More open after matchday ${slot + 1}.`
      : null;

  return (
    <>
      <FriendliesBoard
        clubName={name(myClub)}
        crest={logo(myClub)}
        squadRating={myStrength || myRating}
        xi={myXi}
        seasonText={season ? seasonLabel(season) : undefined}
        /* the round is keyed by the matchday that has not been played yet: the friendlies are
           played before that one, not before the one after it */
        beforeMatchday={cupNext || slot === null || slot >= FRIENDLY_SLOT_BASE.cup ? null : slot}
        beforeLabel={cupNext?.label ?? null}
        slots={slots}
        played={count}
        total={FRIENDLIES_PER_ROUND}
        opponents={sheet}
        busy={busy}
        error={error}
        onLineups={needLineups?()=>router.push("/game/squad"):undefined}
        closed={closed}
        onBack={() => router.push("/game/dashboard")}
        onPlay={requestFriendly}
        onStats={(p) => {
          const found = inRound.find((f) => name(f.home_club) === p.home && name(f.away_club) === p.away && f.home_score === p.hs && f.away_score === p.as);
          if (found) setStatsOf(found);
        }}
      />

      {statsOf?.events && (
        <MatchStats homeClub={statsOf.home_club} awayClub={statsOf.away_club} homeScore={statsOf.home_score} awayScore={statsOf.away_score} events={statsOf.events} label="Friendly" onClose={() => setStatsOf(null)} />
      )}

      {played && (
        <MatchOverlay
          homeClub={played.home}
          awayClub={played.away}
          homeXi={played.result.homeXi}
          awayXi={played.result.awayXi}
          homeScore={played.result.home_score}
          awayScore={played.result.away_score}
          events={played.result.events}
          myClub={myClub}
          label="Friendly"
          teamRatings={{
            home: played.home === myClub ? myStrength : ratingOf(played.home),
            away: played.away === myClub ? myStrength : ratingOf(played.away),
          }}
          othersTitle=""
          others={[]}
          closeLabel="Back to friendlies"
          onClose={() => {
            setPlayed(null);
            refresh(userId, season);
          }}
        />
      )}
    </>
  );
}
