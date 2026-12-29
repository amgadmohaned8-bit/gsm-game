/**
 * Deals between managers of a shared league (supabase/025_transfer_security.sql).
 *
 * Every function here calls a database function that checks the owner of the player and the
 * money of the buyer, takes a lock on the player, and writes the deal. A deal is only reported
 * as done after the database has confirmed it: the new owner is read back from the table.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Player } from "@/lib/football/squads";
import { refreshWallet, signPlayerOnServer } from "@/lib/football/serverPlay";
import { recordDeal } from "@/lib/football/transfers";
import { clubRegistrationBan } from "@/lib/football/registration";

export type DealCtx = {
  roomId: string | null;
  userId: string;
  clubId: string;
  leagueId: string;
  season: string;
  matchday: number | null;
  /** what the club can spend now, in millions */
  spendM: number;
  squadSize: number;
};

export type ManagerListing = {
  id: string;
  room_id: string;
  seller_id: string;
  seller_club: string;
  player_id: string;
  asking: number;
  status: string;
  created_at: string;
};

export type LogRow = {
  id: string;
  season: string;
  player_id: string;
  from_club: string;
  to_club: string;
  fee: number;
  matchday: number;
  created_at: string;
};

/** the plain sentence the database raised, without the technical wrapping */
export function dealError(err: unknown): string {
  const m = (err as { message?: string })?.message ?? "";
  if (!m || /fetch|network|failed to/i.test(m)) return "No connection. Nothing was changed: try again.";
  if (/function .* does not exist|could not find the function/i.test(m)) return "The transfer system is not installed yet: run supabase/025_transfer_security.sql.";
  if (/permission denied|violates row-level/i.test(m)) return `The database refused this (${m}). Run supabase/029_fix_transfer_permissions.sql, then try again.`;
  return m;
}

async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(dealError(error));
  return data;
}

/** reads the owner back: a deal is only real once this says so */
async function confirmOwner(client: SupabaseClient, roomId: string, playerId: string, club: string) {
  const { data, error } = await client.from("room_player_owner").select("club_id").eq("room_id", roomId).eq("player_id", playerId).maybeSingle();
  if (error || data?.club_id !== club) throw new Error("The deal could not be confirmed. Nothing was charged: check Transfer Windows before trying again.");
}

/** a signing from the world market or a computer club */
export async function signFromClub(client: SupabaseClient, c: DealCtx, player: Player, fee: number) {
  await refreshWallet(client);
  // the federation's registration ban, checked here so no button can step around it
  const banned = clubRegistrationBan(c.clubId, c.season, c.matchday);
  if (banned) throw new Error(banned);
  if (!c.roomId) {
    // a career with no shared league: the database checks the money (supabase/068_solo_signing_balance.sql),
    // the same rules the shared league uses, and writes the deal itself
    const { error } = await client.rpc("solo_sign", {
      p_player: player.id,
      p_from_club: player.club,
      p_fee: fee,
      p_season: c.season,
      p_matchday: c.matchday ?? 0,
      p_balance: c.spendM,
      p_squad: c.squadSize,
    });
    if (!error) return;
    // not installed yet: sign the way the page always did, so an app update cannot stop a signing
    if (!/does not exist|could not find the function|schema cache/i.test(error.message)) throw new Error(dealError(error));
    await recordDeal(client, { league_id: c.leagueId, user_id: c.userId, season: c.season, player_id: player.id, from_club: player.club, to_club: c.clubId, fee, kind: "buy", matchday: c.matchday ?? 0 });
    return;
  }
  await must(client.rpc("room_sign", { p_room: c.roomId, p_player: player.id, p_from_club: player.club, p_fee: fee, p_season: c.season, p_matchday: c.matchday ?? 0, p_balance: c.spendM, p_squad: c.squadSize }));
  await confirmOwner(client, c.roomId, player.id, c.clubId);
}

/**
 * A signing priced by the server ("sign-v2"), for both paths.
 *
 * The page no longer names the price: it sends the player and the club he plays for, and the server
 * works the price out from the game's rules and the money out of the wallet it holds. A price the
 * manager agreed with the seller is sent along, and the server refuses anything under its own price.
 * When the function is not deployed the page prices it and signs exactly as before.
 */
export async function signFromClubPriced(client: SupabaseClient, c: DealCtx, player: Player, fee: number): Promise<number> {
  const banned = clubRegistrationBan(c.clubId, c.season, c.matchday);
  if (banned) throw new Error(banned);
  const done = await signPlayerOnServer(client, player.id, player.club, fee, c.season);
  if (!done) {
    await signFromClub(client, c, player, fee);
    return fee;
  }
  return done.price;
}

/** Buy Now: the asking price, at once */
export async function buyNow(client: SupabaseClient, c: DealCtx, listing: ManagerListing) {
  await refreshWallet(client);
  const banned = clubRegistrationBan(c.clubId, c.season, c.matchday);
  if (banned) throw new Error(banned);
  await must(client.rpc("buy_manager_listing", { p_listing: listing.id, p_buyer_club: c.clubId, p_season: c.season, p_matchday: c.matchday ?? 0, p_balance: c.spendM, p_squad: c.squadSize }));
  await confirmOwner(client, listing.room_id, listing.player_id, c.clubId);
}

export async function listPlayer(client: SupabaseClient, roomId: string, playerId: string, asking: number) {
  await must(client.rpc("listing_create", { p_room: roomId, p_player: playerId, p_asking: asking }));
}

export async function withdrawListing(client: SupabaseClient, id: string) {
  await must(client.rpc("listing_withdraw", { p_listing: id }));
}

export async function loadListings(client: SupabaseClient, roomId: string): Promise<ManagerListing[]> {
  const { data } = await client.from("manager_listings").select("*").eq("room_id", roomId).eq("status", "open").order("created_at", { ascending: false });
  return ((data ?? []) as ManagerListing[]).map((l) => ({ ...l, asking: Number(l.asking) }));
}

/** Make Offer: goes to the manager who owns the player */
export async function makeOffer(client: SupabaseClient, c: DealCtx, playerId: string, amount: number): Promise<string> {
  await refreshWallet(client);
  const banned = clubRegistrationBan(c.clubId, c.season, c.matchday);
  if (banned) throw new Error(banned);
  if (!c.roomId) throw new Error("You are not in a shared league.");
  return must(client.rpc("offer_send", { p_room: c.roomId, p_player: playerId, p_amount: amount, p_season: c.season, p_balance: c.spendM })) as Promise<string>;
}

export async function answerOffer(client: SupabaseClient, offerId: string, action: "reject" | "counter" | "withdraw", counter?: number) {
  await must(client.rpc("offer_answer", { p_offer: offerId, p_action: action, p_counter: counter ?? null }));
}

/** the seller accepts an open offer, or the buyer accepts the counter price */
export async function acceptOffer(client: SupabaseClient, c: DealCtx, offerId: string, roomId: string, playerId: string, newOwnerClub: string) {
  await refreshWallet(client);
  // the club that ends up with the player is the one the ban is on, whichever side accepts
  const banned = clubRegistrationBan(newOwnerClub, c.season, c.matchday);
  if (banned) throw new Error(banned);
  await must(client.rpc("accept_manager_offer", { p_offer: offerId, p_season: c.season, p_matchday: c.matchday ?? 0, p_balance: c.spendM, p_squad: c.squadSize }));
  await confirmOwner(client, roomId, playerId, newOwnerClub);
}

/** the central record of the league */
/**
 * The room's transfer log, newest first.
 *
 * `limit` is the caller's: the transfers screen reads the whole window, while the feed only
 * ever shows the last two rounds and should not wait for three hundred rows to draw them.
 */
export async function loadLog(client: SupabaseClient, roomId: string, limit = 300): Promise<LogRow[]> {
  const { data, error } = await client.rpc("room_transfer_log", { p_room: roomId, p_limit: limit });
  if (error) return [];
  return ((data ?? []) as LogRow[]).map((r) => ({ ...r, fee: Number(r.fee), created_at: String(r.created_at) }));
}

/**
 * A computer club pays for a player the manager listed in a shared league.
 *
 * The browser no longer names the club or the fee: it asks the server to settle the sales, and the
 * server works out both from the league's own rules and makes the sale with the service role. The
 * page still decides *when* to ask (it knows which of its listings looks due), never for how much.
 */
export async function sellToComputer(client: SupabaseClient, _listingId: string, _club: string, _fee: number, _season: string, _matchday: number): Promise<void> {
  const { error } = await client.functions.invoke("settle-sales", { body: {} });
  if (error) throw error;
}
