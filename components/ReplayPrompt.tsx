"use client";

/**
 * The round he missed, offered once - and then never again.
 *
 * A room plays a round on one client, so a manager who was not that client can have a result and
 * never have seen the match. When the game opens and the newest played round has not been watched
 * on this device, this banner says so and plays his own match right there, from the events already
 * saved: the same score, the same commentary, nothing simulated and nothing written.
 *
 * One offer, for one round. It speaks about the newest played round only, it goes for good when he
 * watches it or puts it away, and a round he played himself is already "watched" - the fixtures
 * screen says so when he starts his match - so it never asks about a round he was there for, nor
 * about a round played before he took the club.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getContractRow } from "@/lib/football/contractCache";
import { activeSeason } from "@/lib/football/season";
import { seasonMatchRows, type MatchRow } from "@/lib/football/matchCache";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { isRoundSeen, markRoundSeen } from "@/lib/football/replaySeen";
import MatchOverlay from "./MatchOverlay";
import Icon from "./Icon";
import "./replayPrompt.css";

const clubOf = (id: string) => clubs.find((c) => c.id === id);

/** the events a saved fixture carries, when it carries them */
const eventsOf = (row: MatchRow): unknown[] => (Array.isArray(row?.events) ? row.events : []);

type Offer = {
  matchday: number;
  row: MatchRow;
  others: { id: string; home_club: string; away_club: string; home_score: number | null; away_score: number | null }[];
};

export default function ReplayPrompt() {
  const pathname = usePathname();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [clubId, setClubId] = useState("");
  const [account, setAccount] = useState<{ userId: string; season: string } | null>(null);
  const [watching, setWatching] = useState(false);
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
      const club = contract.selected_club as string;
      const joined = contract.club_appointed_at ? Date.parse(contract.club_appointed_at as string) : 0;

      const played = rows.filter(
        (row) =>
          row.status === "completed" &&
          row.home_score !== null &&
          row.away_score !== null &&
          eventsOf(row).length > 0 &&
          // a round played before he took the club is not his to be offered
          (!joined || !row.played_at || Date.parse(String(row.played_at)) >= joined),
      );
      if (!played.length) return;
      const newest = Math.max(...played.map((row) => Number(row.matchday)));
      if (isRoundSeen(user.id, season, newest)) return;
      const ofRound = played.filter((row) => Number(row.matchday) === newest);
      const mine = ofRound.find((row) => row.home_club === club || row.away_club === club);
      if (!mine) return; // he had no fixture in it, so there is nothing of his to watch
      setAccount({ userId: user.id, season });
      setClubId(club);
      setOffer({
        matchday: newest,
        row: mine,
        others: ofRound
          .filter((row) => row.id !== mine.id)
          .map((row) => ({ id: String(row.id), home_club: row.home_club, away_club: row.away_club, home_score: row.home_score, away_score: row.away_score })),
      });
    } catch {
      /* an offer that cannot be worked out simply does not appear */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, pathname]);

  // watching it anywhere makes the banner go at once
  useEffect(() => {
    const gone = (e: Event) => {
      const day = Number((e as CustomEvent<{ matchday?: number }>).detail?.matchday);
      if (Number.isInteger(day)) hidden.current = day;
      setOffer(null);
    };
    window.addEventListener("gsm:replay-seen", gone);
    return () => window.removeEventListener("gsm:replay-seen", gone);
  }, []);

  const seen = useCallback(
    (matchday: number) => {
      if (account) markRoundSeen(account.userId, account.season, matchday);
    },
    [account],
  );

  if (offer && watching) {
    return (
      <MatchOverlay
        homeClub={offer.row.home_club}
        awayClub={offer.row.away_club}
        homeScore={Number(offer.row.home_score ?? 0)}
        awayScore={Number(offer.row.away_score ?? 0)}
        events={eventsOf(offer.row) as never}
        myClub={clubId}
        label={`Matchday ${offer.matchday}`}
        othersTitle={`Other results, الجولة ${offer.matchday}`}
        others={offer.others}
        closeLabel="Close"
        onClose={() => {
          seen(offer.matchday);
          setWatching(false);
          setOffer(null);
        }}
      />
    );
  }

  if (!offer || hidden.current === offer.matchday) return null;

  const home = clubOf(offer.row.home_club);
  const away = clubOf(offer.row.away_club);

  return (
    <div className="rp-banner gx-cut" role="status" aria-live="polite">
      <div className="rp-crests" aria-hidden="true">
        {home && <img src={home.logo} alt="" />}
        <span>
          {Number(offer.row.home_score ?? 0)} - {Number(offer.row.away_score ?? 0)}
        </span>
        {away && <img src={away.logo} alt="" />}
      </div>

      <div className="rp-text">
        <strong>Matchday {offer.matchday} is played</strong>
        <span>
          {home?.name ?? offer.row.home_club} v {away?.name ?? offer.row.away_club} — you have not watched it yet.
        </span>
      </div>

      <button
        type="button"
        className="gx-btn rp-go"
        onClick={() => {
          // one offer: opening it is the last time it asks
          seen(offer.matchday);
          setWatching(true);
        }}
      >
        Watch the match
      </button>

      <button
        type="button"
        className="rp-close"
        onClick={() => {
          seen(offer.matchday);
          setOffer(null);
        }}
        aria-label="Dismiss"
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
