"use client";

import { useCallback, useEffect, useState } from "react";
import { loadEffects, QUIET_REFRESH_FAILED } from "@/lib/football/refreshOutcome";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { activeSeason } from "@/lib/football/season";
import { clubMoney, loadFederationMoney } from "@/lib/football/fifa";
import { spendable } from "@/lib/football/bank";
import { loadTransferState, type TransferState } from "@/lib/football/transfers";
import type { StatMatch } from "@/lib/football/stats";
import { settleOnServer } from "@/lib/football/serverPlay";
import { withTimeout } from "@/lib/football/strength";
import { loadPlayerClears, setPlayerClears } from "@/lib/football/availabilityClears";
import { seasonMatchRows } from "@/lib/football/matchCache";
import { getContractRow } from "@/lib/football/contractCache";

export type TransferContext = {
  userId: string;
  /** the shared league this team plays in, null when playing alone */
  roomId: string | null;
  clubId: string;
  leagueId: string;
  season: string;
  matchday: number | null;
  state: TransferState;
  /** the season's league matches, with the events of the ones already played */
  matches: StatMatch[];
  /** the key the simulation is seeded with: the shared league when there is one, else the manager */
  leagueKey: string;
  /** club balance in millions, transfers included */
  balanceM: number;
  /** what can go on transfers: the balance minus any part the bank froze */
  spendM: number;
  /** federation fines taken from the club this season, in millions */
  federationFinesM: number;
  /** the part of a fine the club could not pay, owed to the federation, in millions */
  federationDebtM: number;
};

/** The current matchday: the first one not played yet. Null once the season is over. */
export function currentMatchday(matches: { matchday: number; status: string }[]): number | null {
  if (matches.length === 0) return 1;
  const open = matches.filter((m) => m.status === "scheduled").map((m) => m.matchday);
  return open.length ? Math.min(...open) : null;
}

/** nothing on this hook may hang: a stalled request would leave every page on a spinner */
const LOAD_TIMEOUT_MS = 20000;

/**
 * The club's context, kept for a moment after it is built.
 *
 * Squad, tactics, the club pages and the transfer market all open on the same context, and each
 * of them used to ask the database for all of it again: tapping from one to the next paid the
 * whole chain a second time. It is the same club, the same season and the same matchday for as
 * long as a matchday is not played, so the answer is kept briefly. Every screen that changes
 * something calls reload(), which reads it again, and a played matchday reloads the page.
 */
/* Three minutes, not one: he taps squad, tactics and the market in a row and then sits on one of
   them, and a minute ran out while he was still reading. Every screen that changes something calls
   reload(), which forgets it, and a played matchday reloads the page, so nothing he can act on is
   ever read from here stale. */
const CONTEXT_TTL = 180_000;
let keptCtx: { key: string; at: number; value: TransferContext } | null = null;

/** forget the kept context, so the next screen reads it fresh */
export function forgetTransferContext() {
  keptCtx = null;
}


export function useTransfers() {
  const router = useRouter();
  const [ctx, setCtx] = useState<TransferContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  /* a refresh that failed after a successful save: the screen stays, with a line that says so */
  const [refreshError, setRefreshError] = useState("");

  const load = useCallback(async (options?: { fresh?: boolean; quiet?: boolean }) => {
    /* a quiet load is the refresh a screen asks for after it saved something: the screen stays
       where it is and the numbers change under it, instead of being unmounted and rebuilt */
    const quiet = !!options?.quiet;
    let failed = false;
    if (quiet) setRefreshError("");
    else { setLoading(true); setError(""); }
    try {
      // the server settling due sales needs nothing from the contract or the season, so it starts
      // here and runs under everything else: it used to be one more wait in the middle of the chain
      const settle = withTimeout(settleOnServer(supabase).catch(() => false), 900).catch(() => false);
      const {
        data: { user },
      } = await withTimeout(Promise.resolve(supabase.auth.getUser()), LOAD_TIMEOUT_MS);
      if (!user) return router.replace("/");

      const { data: contract } = await withTimeout(getContractRow(supabase, user.id), LOAD_TIMEOUT_MS);
      if (!contract?.selected_club) return router.replace("/game/leagues");

      // a screen that changes nothing reuses the context it already has: tapping squad, tactics and
      // the market one after the other is the same club, and the whole chain was paid three times
      if (!options?.fresh && keptCtx && keptCtx.key.startsWith(`${user.id}|${contract.selected_club}|`) && Date.now() - keptCtx.at < CONTEXT_TTL) {
        setCtx(keptCtx.value);
        setError("");
        return;
      }

      const leagueId = contract.selected_league || "premier-league";
      const roomId = (contract.room_id as string | null) ?? null;

      // The season and the injuries lifted by hand (supabase/064_availability_clears.sql, read
      // before the first screen asks who can play) ask different questions and neither needs the
      // other's answer, so they go together. One after another, on a phone, that was two waits
      // before anything could draw.
      const clears = withTimeout(loadPlayerClears(supabase, roomId ?? user.id), LOAD_TIMEOUT_MS)
        .then((lifted) => { if (lifted) setPlayerClears(lifted); })
        .catch(() => { /* a league with nothing lifted plays exactly as it always did */ });
      const [season] = await Promise.all([
        withTimeout(activeSeason(supabase, user.id, leagueId), LOAD_TIMEOUT_MS),
        clears,
      ]);

      // the season's rows and the settled sales both answer here, before the squad is worked out
      const [{ data: matches }, served] = await Promise.all([
        withTimeout(seasonMatchRows(supabase, user.id, leagueId, season), LOAD_TIMEOUT_MS),
        settle,
      ]);

      const rows = matches ?? [];
      const matchday = currentMatchday(rows);
      // a fine the president issued (what it took from the balance and what is still owed) needs
      // only the season, so it is asked while the squad is being worked out, not after it
      const fedP = withTimeout(
        loadFederationMoney(supabase, roomId, season, contract.selected_club),
        LOAD_TIMEOUT_MS,
      ).catch(() => ({ net: 0, fines: 0, debt: 0 }));
      const state = await withTimeout(
        loadTransferState(supabase, user.id, contract.selected_club, season, matchday, leagueId, true, !served),
        LOAD_TIMEOUT_MS,
      );
      const fed = await fedP;
      // the same balance every other screen shows: transfers, the president's acts and the prizes
      const finance = await clubMoney(supabase, {
        userId: user.id,
        clubId: contract.selected_club,
        roomId,
        season,
        matches: rows as never,
        transfersNet: state.net * 1_000_000,
      });

      const built: TransferContext = {
        userId: user.id,
        roomId: (contract.room_id as string | null) ?? null,
        clubId: contract.selected_club,
        leagueId,
        season,
        matchday,
        state,
        matches: rows as unknown as StatMatch[],
        leagueKey: (contract.room_id as string | null) ?? user.id,
        balanceM: finance.balance / 1_000_000,
        spendM: spendable(finance.balance / 1_000_000, state.bank),
        federationFinesM: fed.fines / 1_000_000,
        federationDebtM: fed.debt / 1_000_000,
      };
      keptCtx = { key: `${user.id}|${contract.selected_club}|${season}|${matchday}`, at: Date.now(), value: built };
      setCtx(built);
      setError("");
    } catch (err) {
      failed = true;
      console.error("Transfer load error:", err);
      /* a quiet refresh follows a save that already worked: it says the screen is behind, it never
         says the change failed and never offers to try the change again */
      if (quiet) setRefreshError(QUIET_REFRESH_FAILED);
      else setError(
        err instanceof Error && /timeout/i.test(err.message)
          ? "The club took too long to load. Check your connection and try again."
          : "Could not load the transfer market. Run supabase/004_transfers.sql first, then try again.",
      );
    } finally {
      const effects = loadEffects({ quiet, ok: !failed });
      if (effects.showLoading) setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  // the loading bar's Try again runs this load again instead of reloading the page
  useEffect(() => {
    const retry = () => { forgetTransferContext(); void load({ fresh: true }); };
    window.addEventListener("gsm:retry", retry);
    return () => window.removeEventListener("gsm:retry", retry);
  }, [load]);

  // a screen that changed something (a transfer, a lineup, a loan) must see the change: reload
  // drops the kept context and reads the whole chain again
  const reload = useCallback(async (options?: { quiet?: boolean }) => {
    forgetTransferContext();
    await load({ fresh: true, quiet: options?.quiet });
  }, [load]);

  return { ctx, loading, error, refreshError, reload };
}
