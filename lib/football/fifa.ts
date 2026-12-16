/**
 * The FIFA president.
 *
 * A separate account that governs the clubs of one shared league (a room): he is
 * not a manager, he has no club, and nothing he does changes his own record.
 * The database side lives in supabase/053_president.sql; this file is the only
 * place the app talks to it.
 *
 * Every act is one row in president_actions, and nothing is ever edited: the
 * register the managers read is the same rows the president wrote.
 *
 * Units: the president's money is euros, the unit buildFinance() works in, so a
 * fine lands in the club's ledger at the same scale as its income and costs. The
 * deals, friendlies, awards and renewal fees the database holds are millions,
 * exactly as admin_money_all() returns them, and are scaled here once.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { buildFinance, type FinanceMatch, type FinanceSummary } from "@/lib/football/finance";
import { loadCarriedPrizeMoney } from "@/lib/football/prizes";

export type PresidentActKind =
  | "fine"
  | "award"
  | "raise"
  | "lower"
  | "payout"
  | "points"
  | "suspend"
  | "lift"
  | "ruling"
  | "register"
  | "interest";

/** The Arabic name of every act. One list, so the register, the notices and the
 *  buttons can never call the same act two different things. */
export const ACT_LABEL: Record<PresidentActKind, string> = {
  fine: "غرامة",
  award: "مكافأة",
  raise: "رفع ميزانية",
  lower: "خفض ميزانية",
  payout: "صرف من خزينة الاتحاد",
  points: "خصم نقاط",
  suspend: "إيقاف قيد",
  lift: "رفع إيقاف القيد",
  ruling: "قرار",
  register: "تسجيل",
  interest: "فائدة على الدين",
};

/** Which acts take money out of a club and which put money in. */
export const MONEY_OUT: PresidentActKind[] = ["fine", "lower"];
export const MONEY_IN: PresidentActKind[] = ["award", "raise", "payout"];

export type PresidentClub = {
  club_id: string;
  user_id: string;
  manager_name: string | null;
  avatar: string | null;
};

export type PresidentFixture = {
  matchday: number;
  home_club: string;
  away_club: string;
  kickoff_at: string;
};

export type PresidentMatch = {
  matchday: number;
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  status: string;
};

export type PresidentAction = {
  id: string;
  act: PresidentActKind;
  club_id: string | null;
  amount: number;
  debt: number;
  points: number;
  /** the percentage of a club's debt, for an interest act */
  rate: number;
  matches: number | null;
  player_id: string | null;
  reason: string;
  matchday: number | null;
  season: string;
  created_at: string;
};

export type PresidentState = {
  ok: boolean;
  room_id: string;
  league_id: string;
  season: string;
  clubs: PresidentClub[];
  fixtures: PresidentFixture[];
  matches: PresidentMatch[];
  actions: PresidentAction[];
};

/** The raw money pieces of one club, the shape president_money() returns. */
export type PresidentMoneyClub = {
  club_id: string;
  user_id: string;
  manager_name: string | null;
  score: number;
  matches: FinanceMatch[];
  deals: { from_club: string; to_club: string; fee: number }[];
  friendlies: number;
  awards: number;
  renewals: number;
  loans: unknown[];
};

export type PresidentRoom = { room_id: string; code: string; league_id: string; season: string };

/** What the president has done to a club's money, in euros, signed. */
export function federationNet(actions: PresidentAction[], clubId: string): number {
  let net = 0;
  for (const a of actions) {
    if (a.club_id !== clubId) continue;
    if (MONEY_IN.includes(a.act)) net += Number(a.amount) || 0;
    else if (MONEY_OUT.includes(a.act)) net -= Number(a.amount) || 0;
  }
  return net;
}

/** What a fine can actually take. A balance never goes below zero: the club pays
 *  what it holds and the rest is recorded as debt on its books. */
export function capFine(balance: number, asked: number): { taken: number; debt: number } {
  const safe = Math.max(0, Math.round(balance));
  const want = Math.max(0, Math.round(asked));
  const taken = Math.min(safe, want);
  return { taken, debt: want - taken };
}

/** One club's money, worked out with the same function the game uses, plus the
 *  president's own acts as one more line of the ledger. */
export function clubFinance(row: PresidentMoneyClub, actions: PresidentAction[]) {
  const deals = row.deals.reduce(
    (sum, d) => sum + (d.to_club === row.club_id ? -Number(d.fee || 0) : d.from_club === row.club_id ? Number(d.fee || 0) : 0),
    0
  );
  // the same four pieces the game's own balance adds up (lib/football/transfers.ts, loadTransferState):
  // what the deals left, the friendly and award money in, the renewal fees out, and the cash a loan put
  // in the club. A renewal was being ADDED here and the loan cash was missing, so the office showed a
  // different balance from the one the manager sees in his own game.
  const loanCash = (row.loans ?? []).reduce<number>((sum, l) => {
    const loan = l as { principal?: number | string; paid?: number | string };
    return sum + Number(loan.principal || 0) - Number(loan.paid || 0);
  }, 0);
  const transfersNet = Math.round(
    (deals + Number(row.friendlies || 0) + Number(row.awards || 0) - Number(row.renewals || 0) + loanCash) * 1_000_000
  );
  return buildFinance(row.club_id, row.matches ?? [], transfersNet, federationNet(actions, row.club_id));
}

/* ---------- talking to the database ---------- */

export async function isPresident(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.rpc("is_president");
  if (error) return false;
  return data === true;
}

/** The leagues this president has already opened, newest first.
 *
 *  Read through president_rooms() (supabase/054_president_rooms.sql) rather than a
 *  joined select: the rooms table is only readable by its own members, so a
 *  president joining it directly gets a null row and a blank line on the page. */
export async function loadPresidentRooms(client: SupabaseClient): Promise<PresidentRoom[]> {
  const { data, error } = await client.rpc("president_rooms");
  if (error) throw error;
  const rows = (data ?? []) as { room_id: string; code: string; league_id: string; season: string }[];
  return rows.map((r) => ({
    room_id: r.room_id,
    code: r.code ?? "",
    league_id: r.league_id ?? "",
    season: r.season ?? "",
  }));
}

/** Enter a league code. A wrong code comes back as ok:false, not as an error. */
export async function presidentJoin(client: SupabaseClient, code: string) {
  const { data, error } = await client.rpc("president_join", { the_code: code.trim() });
  if (error) throw error;
  return data as { ok: boolean; room_id?: string; league_id?: string; season?: string; reason?: string };
}

export async function loadPresidentState(client: SupabaseClient, roomId: string): Promise<PresidentState> {
  const { data, error } = await client.rpc("president_state", { p_room: roomId });
  if (error) throw error;
  return data as PresidentState;
}

export async function loadPresidentMoney(
  client: SupabaseClient,
  roomId: string
): Promise<{ season: string; league_id: string; clubs: PresidentMoneyClub[] }> {
  const { data, error } = await client.rpc("president_money", { p_room: roomId });
  if (error) throw error;
  return data as { season: string; league_id: string; clubs: PresidentMoneyClub[] };
}

export type ActInput = {
  roomId: string;
  act: PresidentActKind;
  clubId?: string | null;
  /** euros, the money actually taken or given */
  amount?: number;
  /** euros a fine could not take */
  debt?: number;
  points?: number;
  matches?: number | null;
  playerId?: string | null;
  reason?: string;
  matchday?: number | null;
};

/** Write one act. The database decides who may act and on which club; this only
 *  carries the numbers the page worked out. */
export async function presidentAct(client: SupabaseClient, input: ActInput) {
  const { data, error } = await client.rpc("president_act", {
    p_room: input.roomId,
    p_act: input.act,
    p_club: input.clubId ?? null,
    p_amount: input.amount ?? 0,
    p_debt: input.debt ?? 0,
    p_points: input.points ?? 0,
    p_matches: input.matches ?? null,
    p_player: input.playerId ?? null,
    p_reason: input.reason ?? "",
    p_matchday: input.matchday ?? null,
  });
  if (error) throw error;
  return data as { ok: boolean; id: string };
}

/* ---------- what a manager's own pages read ---------- */

/** The points the president took off each club of the room, by club id. */
export async function loadRoomPoints(
  client: SupabaseClient,
  roomId: string,
  season: string
): Promise<Record<string, number>> {
  try {
    const { data, error } = await client.rpc("room_points", { rid: roomId, the_season: season });
    if (error) throw error;
    const raw = (data ?? {}) as Record<string, number>;
    const out: Record<string, number> = {};
    for (const [club, pts] of Object.entries(raw)) out[club] = Number(pts) || 0;
    return out;
  } catch {
    return {};
  }
}

/** The registration bans the president has issued in this room, as matchdays a
 *  player cannot be named. An open-ended ban (no length) runs to the last matchday. */
export async function loadPresidentBans(
  client: SupabaseClient,
  roomId: string,
  season: string,
  lastMatchday = 38
): Promise<{ playerId: string; from: number; to: number; label: string }[]> {
  const { data, error } = await client
    .from("president_actions")
    .select("act, player_id, matches, matchday, reason, created_at")
    .eq("room_id", roomId)
    .eq("season", season)
    .in("act", ["suspend", "lift"])
    .order("created_at", { ascending: true });
  if (error) return [];

  const bans: { playerId: string; from: number; to: number; label: string }[] = [];
  const lifted = new Set<string>();
  for (const row of (data ?? []) as { act: string; player_id: string | null; matches: number | null; matchday: number | null; reason: string | null }[]) {
    if (!row.player_id) continue;
    if (row.act === "lift") {
      lifted.add(row.player_id);
      continue;
    }
    const from = (row.matchday ?? 1) + 1;
    const len = row.matches && row.matches > 0 ? row.matches : lastMatchday - from + 1;
    bans.push({
      playerId: row.player_id,
      from,
      to: Math.min(from + len - 1, lastMatchday),
      label: row.reason?.trim() ? `إيقاف قيد · ${row.reason.trim()}` : "إيقاف قيد من الاتحاد",
    });
  }
  return bans.filter((b) => !lifted.has(b.playerId));
}

/**
 * The club's money, read the same way on every screen.
 *
 * A balance is not stored anywhere: it is the opening money plus what the transfers left, plus
 * what the FIFA president put in or took out, plus the prize money banked at the end of earlier
 * seasons. The finances page added the last two and the dashboard and the transfer screens did
 * not, so a مكافأة the president sent showed up on one screen and on no other. One function, used
 * by all of them, so the numbers cannot disagree again.
 */
export async function clubMoney(
  client: SupabaseClient,
  opts: {
    userId: string;
    clubId: string;
    roomId?: string | null;
    season: string;
    matches: FinanceMatch[];
    /** money in or out through transfers, in euros */
    transfersNet: number;
  }
): Promise<FinanceSummary> {
  const [federationNet, prizesCarried] = await Promise.all([
    loadFederationNet(client, opts.roomId, opts.season, opts.clubId),
    loadCarriedPrizeMoney(client, opts.userId, opts.clubId, opts.season),
  ]);
  return buildFinance(opts.clubId, opts.matches, opts.transfersNet, federationNet, prizesCarried);
}

/** The president's money acts on one club, in euros, signed: what he took away is
 *  negative, what he put in is positive. The finance page adds this as one line. */
export async function loadFederationNet(
  client: SupabaseClient,
  roomId: string | null | undefined,
  season: string,
  clubId: string | null | undefined
): Promise<number> {
  if (!roomId || !clubId) return 0;
  try {
    const { data, error } = await client
      .from("president_actions")
      .select("act, amount, club_id")
      .eq("room_id", roomId)
      .eq("season", season)
      .eq("club_id", clubId)
      .in("act", ["fine", "lower", "award", "raise", "payout"]);
    if (error) throw error;
    let net = 0;
    for (const a of (data ?? []) as { act: PresidentActKind; amount: number }[]) {
      const amount = Number(a.amount) || 0;
      if (MONEY_IN.includes(a.act)) net += amount;
      else net -= amount;
    }
    return net;
  } catch {
    return 0;
  }
}

/* ---------- interest on debt ----------
   The game stores no debt column on a club: what it owes is the sum, over its
   active bank loans, of principal + interest + fees + penalties - paid, in
   millions. These two calls read that figure and charge a percentage of it. */

export type PresidentDebtClub = {
  club_id: string;
  user_id: string;
  manager_name: string | null;
  /** millions, the same unit the bank page prints */
  debt: number;
  loans: number;
};

export async function loadPresidentDebt(client: SupabaseClient, roomId: string): Promise<PresidentDebtClub[]> {
  const { data, error } = await client.rpc("president_debt", { p_room: roomId });
  if (error) throw error;
  return (data ?? []) as PresidentDebtClub[];
}

/** What a rate would add to a debt, in millions, to the cent. */
export function interestCharge(debt: number, rate: number): number {
  if (!(debt > 0) || !(rate >= 1) || !(rate <= 50)) return 0;
  return Math.round(debt * rate) / 100;
}

export type InterestResult = {
  ok: boolean;
  reason?: string;
  id?: string;
  debt_before?: number;
  charge?: number;
  debt_after?: number;
};

/** Add a percentage of the club's debt to its debt, once. The database recomputes
 *  the debt itself, so the figures the page showed are only a preview. */
export async function presidentInterest(
  client: SupabaseClient,
  input: { roomId: string; clubId: string; rate: number; reason?: string; matchday?: number | null }
): Promise<InterestResult> {
  const { data, error } = await client.rpc("president_interest", {
    p_room: input.roomId,
    p_club: input.clubId,
    p_rate: input.rate,
    p_reason: input.reason ?? "",
    p_matchday: input.matchday ?? null,
  });
  if (error) throw error;
  return data as InterestResult;
}
