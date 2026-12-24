"use client";

/**
 * The round he missed, offered once.
 *
 * A room plays a round on one client - the first to reach kickoff - and the shared result reaches
 * everyone. A manager who was not that client has a result and never saw the match, which is
 * exactly what happened to him on round 26. So when the game opens and the newest played round has
 * not been watched on this device, this banner says so and takes him straight to the replay.
 *
 * It is quiet by design: it speaks about one round only (the newest), it goes away for good once
 * he watches it or dismisses it, and it never mentions a round that was played before he took the
 * club. It reads the same saved results every screen reads and writes nothing to the database.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getContractRow } from "@/lib/football/contractCache";
import { activeSeason } from "@/lib/football/season";
import { seasonMatchRows, type MatchRow } from "@/lib/football/matchCache";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { isRoundSeen, markRoundSeen } from "@/lib/football/replaySeen";
import Icon from "./Icon";
import "./replayPrompt.css";

type Missed = { matchday: number; home: string; away: string; homeScore: number; awayScore: number; mine: boolean };

const clubOf = (id: string) => clubs.find((c) => c.id === id);

export default function ReplayPrompt() {
  const router = useRouter();
  const pathname = usePathname();
  const [missed, setMissed] = useState<Missed | null>(null);
  const [account, setAccount] = useState<{ userId: string; season: string } | null>(null);
  const hidden = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data: contract } = await getContractRow(supabase, user.id);
      if (!contract?.selected_club) return;
      const leagueId = (contract.selected_league as string) || "premier-league";
      const season = await activeSeason(supabase, user.id, leagueId);
      const { data } = await seasonMatchRows(supabase, user.id, leagueId, season);
      const rows = (data ?? []) as MatchRow[];
      const clubId = contract.selected_club as string;
      const joined = contract.club_appointed_at ? Date.parse(contract.club_appointed_at as string) : 0;

      const played = rows.filter(
        (row) =>
          row.status === "completed" &&
          row.home_score !== null &&
          row.away_score !== null &&
          Array.isArray(row.events) &&
          (row.events as unknown[]).length > 0 &&
          // a round played before he took the club is not his to be nagged about
          (!joined || !row.played_at || Date.parse(String(row.played_at)) >= joined),
      );
      if (!played.length) return;
      const newest = Math.max(...played.map((row) => Number(row.matchday)));
      if (isRoundSeen(user.id, season, newest)) return;
      // the match he would open: his club's, or the first of the round
      const ofRound = played.filter((row) => Number(row.matchday) === newest);
      const mine = ofRound.find((row) => row.home_club === clubId || row.away_club === clubId) ?? ofRound[0];
      setAccount({ userId: user.id, season });
      setMissed({
        matchday: newest,
        home: mine.home_club,
        away: mine.away_club,
        homeScore: Number(mine.home_score),
        awayScore: Number(mine.away_score),
        mine: mine.home_club === clubId || mine.away_club === clubId,
      });
    } catch {
      /* a prompt that cannot be worked out simply does not appear */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, pathname]);

  // watching it on the replay screen makes the banner go at once
  useEffect(() => {
    const gone = (e: Event) => {
      const day = Number((e as CustomEvent<{ matchday?: number }>).detail?.matchday);
      if (Number.isInteger(day)) hidden.current = day;
      setMissed(null);
    };
    window.addEventListener("gsm:replay-seen", gone);
    return () => window.removeEventListener("gsm:replay-seen", gone);
  }, []);

  if (!missed || hidden.current === missed.matchday) return null;
  // the replay screen already shows the round: no banner on top of it
  if (pathname?.startsWith("/game/replay")) return null;

  const home = clubOf(missed.home);
  const away = clubOf(missed.away);
  const open = () => {
    if (account) markRoundSeen(account.userId, account.season, missed.matchday);
    router.push(`/game/replay?matchday=${missed.matchday}`);
  };
  const dismiss = () => {
    if (account) markRoundSeen(account.userId, account.season, missed.matchday);
    setMissed(null);
  };

  return (
    <div className="rp-banner gx-cut" role="status" aria-live="polite">
      <div className="rp-crests" aria-hidden="true">
        {home && <img src={home.logo} alt="" />}
        <span>{missed.homeScore} - {missed.awayScore}</span>
        {away && <img src={away.logo} alt="" />}
      </div>

      <div className="rp-text">
        <strong>Matchday {missed.matchday} is played</strong>
        <span>
          {home?.name ?? missed.home} v {away?.name ?? missed.away} — you have not watched it yet.
        </span>
      </div>

      <button type="button" className="gx-btn rp-go" onClick={open}>
        Watch the match
      </button>

      <button type="button" className="rp-close" onClick={dismiss} aria-label="Dismiss">
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
