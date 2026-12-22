import type { SupabaseClient } from "@supabase/supabase-js";
import { activeSeason } from "./season";
import { loadTransferState } from "./transfers";
import { clubMoney } from "./fifa";
import { spendable } from "./bank";
import type { FinanceMatch } from "./finance";

/**
 * The wallet row a signing is checked against.
 *
 * `club_wallets` is not the balance. The number a manager sees is worked out from the rows every
 * time the page opens (lib/football/finance.ts); this row only carries the same answer as of a
 * stamp, so the database can add every deal made after that moment and a browser cannot name its
 * own money.
 *
 * It used to be written at one moment only: just before a deal, by the wallet-v2 function the
 * browser calls. Money that moved without a deal - a president's award, fine or payout, written
 * from the president's own browser - stayed outside it until that manager's next signing, so the
 * row and the screen could disagree for days.
 *
 * This is the same arithmetic as supabase/functions/wallet-v2/index.ts, kept here so a route can
 * refresh a club whose manager is not the one asking. The stamp is taken before anything is read:
 * a deal made while this runs is added by the database on top of the stored number, so a slow read
 * cannot lose a signing.
 *
 * Returns the balance written, or null when the manager has no club or the row could not be saved.
 */
export async function writeClubWallet(admin: SupabaseClient, userId: string): Promise<number | null> {
  const startedAt = new Date().toISOString();

  const { data: contract } = await admin
    .from("manager_contracts")
    .select("selected_club, selected_league, room_id")
    .eq("user_id", userId)
    .maybeSingle();
  const club = (contract?.selected_club as string | undefined) ?? null;
  if (!club) return null;
  const leagueId = (contract?.selected_league as string | undefined) || "premier-league";
  const roomId = (contract?.room_id as string | null) ?? null;

  const season = await activeSeason(admin, userId, leagueId);
  const { data: matches } = await admin
    .from("league_matches")
    .select("*")
    .eq("user_id", userId)
    .eq("league_id", leagueId)
    .eq("season", season);
  const rows = (matches ?? []) as { matchday: number; status: string }[];

  // the first matchday not played yet; null once the season is over (same rule as the game)
  const open = rows.filter((m) => m.status === "scheduled").map((m) => m.matchday);
  const matchday = rows.length === 0 ? 1 : open.length ? Math.min(...open) : null;

  // read-only: the sales are settled by "settle-sales", not by a balance check
  const state = await loadTransferState(admin, userId, club, season, matchday, leagueId, true, false);
  const finance = await clubMoney(admin, {
    userId,
    clubId: club,
    roomId,
    season,
    matches: rows as unknown as FinanceMatch[],
    transfersNet: state.net * 1_000_000,
  });
  const balance = Math.round(spendable(finance.balance / 1_000_000, state.bank) * 10) / 10;

  const { error } = await admin
    .from("club_wallets")
    .upsert({ user_id: userId, league_id: leagueId, balance, stamp: startedAt }, { onConflict: "user_id,league_id" });
  if (error) return null;
  return balance;
}
