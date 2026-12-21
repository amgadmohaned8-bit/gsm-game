/**
 * Asks the server (Supabase Edge Functions) to play a match and returns what it saved.
 *
 * One door for results: the page no longer plays a match itself when the server does not
 * answer. It shows the server's own refusal, or "press play again", and the fixture stays
 * unplayed - so a bad minute at 19:00 costs a retry, never a match.
 *
 * The league matchday is asked of "play-matchday-v2" first, then of the older
 * "play-matchday": the newer function goes out under a new name and the old one stays live,
 * so a broken deploy falls back to the function that has been playing matchdays for weeks.
 * Only a function that is not there at all, or that fails before it can answer, falls
 * through; a refusal it gives on purpose (kickoff not arrived, not your round) is final.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { scoreKey } from "@/lib/football/strength";
import { refreshRoomValues } from "@/lib/football/roomValuesClient";
import type { MatchEvent, SimulationResult } from "@/lib/football/matchSim";
import type { Revised } from "@/lib/football/halftime";

/** What the manager sees when no function could play the match. Nothing was saved. */
export const SERVER_BUSY = "The server could not play this match. Nothing was saved - your match is still open, press play again in a minute.";

export type ServerRound = { scores: Map<string, { home: number; away: number; events?: MatchEvent[] }>; playedAt: string };

type Answer = { error?: string; message?: string; code?: string };

/** The body a function or the platform answered with, when there is one. */
async function answerOf(error: unknown): Promise<Answer | null> {
  const context = (error as { context?: { json?: () => Promise<unknown> } })?.context;
  try {
    const body = await context?.json?.();
    return body && typeof body === "object" ? (body as Answer) : null;
  } catch {
    return null;
  }
}

/**
 * Calls the first of these functions that is there. The next name is tried only when this one is
 * not deployed at all; any other answer - a refusal, a crash, a timeout - is the answer for this
 * match. A failure is never quietly handed to another function: the page says "press play again".
 */
async function invokeAny(client: SupabaseClient, names: string[], body: Record<string, unknown>): Promise<unknown> {
  let lastRefusal: string | null = null;
  for (const name of names) {
    const { data, error } = await client.functions.invoke(name, { body });
    if (!error) return data;
    const answer = await answerOf(error);
    const status = (error as { context?: { status?: number } }).context?.status;
    // 404: this name is not deployed (the platform says so, or the function has no such round)
    if (status === 404) {
      lastRefusal = answer?.error ?? lastRefusal;
      continue;
    }
    // anything else: the function answered, and its answer stands for this match
    throw new Error(answer?.error ?? SERVER_BUSY);
  }
  throw new Error(lastRefusal ?? SERVER_BUSY);
}

export async function playOnServer(client: SupabaseClient, season: string, matchday: number, prefs: Record<string, string>): Promise<ServerRound> {
  const data = (await invokeAny(client, ["play-matchday-v2", "play-matchday"], { season, matchday, prefs })) as {
    scores?: { home: string; away: string; hs: number; as: number; events?: MatchEvent[] | null }[];
    playedAt?: string;
  };
  const rows = data?.scores ?? [];
  // the round is settled on the server: the room's squad values are republished now, not when
  // each manager next opens the table
  void refreshRoomValues(client);
  return { scores: new Map(rows.map((r) => [scoreKey(r.home, r.away), { home: r.hs, away: r.as, ...(Array.isArray(r.events) && r.events.length ? { events: r.events } : {}) }])), playedAt: String(data?.playedAt ?? new Date().toISOString()) };
}

/** A cup, European or CAF round played by the server ("play-round"): the scores it saved, by match id. */
export type CompetitionResult = SimulationResult & { pens_home: number | null; pens_away: number | null; winner: string | null };
export type ServerCompRound = { scores: Map<string, { home: number; away: number }>; results?: Map<string, CompetitionResult>; playedAt: string };

export async function playRoundOnServer(
  client: SupabaseClient,
  kind: "cup" | "euro" | "cont",
  season: string,
  roundNo: number,
  compId: string | null,
  prefs: Record<string, string>
): Promise<ServerCompRound> {
  const data = (await invokeAny(client, ["play-round"], { kind, season, round_no: roundNo, comp_id: compId, prefs })) as {
    scores?: { id: string; hs: number; as: number }[];
    results?: Record<string, CompetitionResult>;
    playedAt?: string;
  };
  const rows = data?.scores ?? [];
  const results = new Map<string, CompetitionResult>(Object.entries(data?.results ?? {}));
  return { scores: new Map(rows.map((r) => [r.id, { home: r.hs, away: r.as }])), results, playedAt: String(data?.playedAt ?? new Date().toISOString()) };
}

/**
 * The lineups and tactics of this manager kept on the device: sent along so the server plays with the
 * latest ones. Each copy carries the time this device saved it, so the match functions can tell a copy
 * that is ahead of the table from one that is behind it: an older browser can no longer take the pitch
 * with an eleven the manager has since changed.
 */
export function ownPrefs(userId: string): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !(k.startsWith(`gsm-lineup:${userId}:`) || k.startsWith(`gsm-tactic:${userId}:`))) continue;
      out[k] = localStorage.getItem(k) ?? "";
      const ts = localStorage.getItem(`gsm-ts:${k}`);
      if (ts) out[`gsm-ts:${k}`] = ts;
    }
  } catch { /* the saved ones are used */ }
  return out;
}

/** A friendly played by the server ("play-friendly"). */
/** The friendly, played on the server. The round comes back with it: the server works out which round
    a friendly counts against (the same one the screens call next), and a page a build behind adopts it
    instead of showing an open slot for a friendly that was played. */
export async function friendlyOnServer(client: SupabaseClient, season: string, slot: number, opponent: string, oppManager: string | null, oppUser: string | null = null, prefs: Record<string, string> = {}): Promise<{ home: string; away: string; result: SimulationResult; slot?: number }> {
  return (await invokeAny(client, ["play-friendly"], { season, slot, opponent, opp_manager: oppManager, opp_user: oppUser, prefs })) as { home: string; away: string; result: SimulationResult; slot?: number };
}

/** The half-time changes decided by the server ("play-halftime"), once per match. */
export async function halftimeOnServer(client: SupabaseClient, matchId: string, style: string, prefs: Record<string, string>): Promise<Revised> {
  return (await invokeAny(client, ["play-halftime"], { match_id: matchId, style, prefs })) as Revised;
}



/**
 * Asks the server to work out the manager's spendable money and store it ("wallet-v2"), just before
 * a signing. The database then checks the fee against that number instead of the one the page holds.
 * A failure is not fatal: the page's own figure is used, exactly as before.
 */
export async function refreshWallet(client: SupabaseClient): Promise<number | null> {
  try {
    const { data, error } = await client.functions.invoke("wallet-v2", { body: {} });
    if (error) return null;
    const balance = Number((data as { balance?: number } | null)?.balance);
    return Number.isFinite(balance) ? balance : null;
  } catch {
    return null;
  }
}


/** A renewal signed by the server ("contract-v2"): the player's own terms, not the page's. Null when it is not deployed. */
export type Signed = { kind: "accept" | "counter" | "reject"; wage: number; line: string; years: number[] | number };
export async function signOnServer(client: SupabaseClient, playerId: string, season: string, years: number, offer: number): Promise<Signed | null> {
  const { data, error } = await client.functions.invoke("contract-v2", { body: { player_id: playerId, season, years, offer } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === undefined || status === 404) return null; // not deployed: the page signs it itself
    let message = "The contract could not be signed.";
    try { message = (await (error as { context: Response }).context.json()).error ?? message; } catch { /* keep the default */ }
    throw new Error(message);
  }
  return data as Signed;
}

/** The season turned over by the server ("season-turn-v2"). Null when it is not deployed. */
export type Turned = { season: string; already: boolean; fixtures: number | null; shared?: boolean; room?: boolean; position?: number };
export async function seasonTurnOnServer(client: SupabaseClient, season: string): Promise<Turned | null> {
  const { data, error } = await client.functions.invoke("season-turn-v2", { body: { season } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === undefined || status === 404) return null; // not deployed: the page builds the season itself
    let message = "Could not start the new season. Try again.";
    try { message = (await (error as { context: Response }).context.json()).error ?? message; } catch { /* keep the default */ }
    throw new Error(message);
  }
  return data as Turned;
}

/** A signing priced by the server ("sign-v2"): the price is the game's, the money is the server's. Null when it is not deployed. */
export type SigningDone = { price: number; asking: number; balance: number; season: string; matchday: number | null };
export async function signPlayerOnServer(client: SupabaseClient, playerId: string, fromClub: string, offer: number | null, season?: string): Promise<SigningDone | null> {
  const { data, error } = await client.functions.invoke("sign-v2", { body: { player_id: playerId, from_club: fromClub, offer, season } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === undefined || status === 404) return null; // not deployed: the page prices it itself
    let message = "The signing could not be made.";
    try { message = (await (error as { context: Response }).context.json()).error ?? message; } catch { /* keep the default */ }
    throw new Error(message);
  }
  return data as SigningDone;
}

/** A training session decided by the server ("train-v2"): the gain is the player's, not the page's. Null when it is not deployed. */
export type Trained = { player_id: string; gain: number };
export async function trainOnServer(client: SupabaseClient, playerId: string, season: string, matchday: number, leagueId: string): Promise<Trained | null> {
  const { data, error } = await client.functions.invoke("train-v2", { body: { player_id: playerId, season, matchday, league_id: leagueId } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === undefined || status === 404) return null; // not deployed: the page starts the session itself
    let message = "The session could not be started.";
    try { message = (await (error as { context: Response }).context.json()).error ?? message; } catch { /* keep the default */ }
    throw new Error(message);
  }
  return data as Trained;
}

/**
 * Asks the server (Edge Function "settle-sales") to complete the sales of listed players that are due.
 * Returns true when the server did it (the page then only reads the result), false when the function is
 * not deployed yet (the page completes the sales itself, as before). Asked at most once every 15 seconds.
 */
let lastSettle = 0;
let lastServed = false;
export async function settleOnServer(client: SupabaseClient): Promise<boolean> {
  if (Date.now() - lastSettle < 15_000) return lastServed;
  lastSettle = Date.now();
  try {
    // only a clean answer counts: a missing, crashing or refusing function means the page settles the sales itself
    const { error } = await client.functions.invoke("settle-sales", { body: {} });
    lastServed = !error;
  } catch {
    lastServed = false;
  }
  return lastServed;
}
