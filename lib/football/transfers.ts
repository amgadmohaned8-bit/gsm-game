/**
 * Transfers.
 *
 * Squads in the code are the starting point. Every completed deal is a row in
 * `transfers`, and a manager's current squads are the starting squads with
 * those rows applied in order. Money works the same way: the club balance
 * is its opening balance, plus match income, plus sales, minus signings.
 *
 * All fees and prices in this file are in millions.
 */

import { egyptTiers } from "@/lib/football/egypt";
import type { SupabaseClient } from "@supabase/supabase-js";
import { allClubs, clubsOfLeague, leagueOfClub } from "@/lib/football/leagueClubs";
import { africanClubs } from "@/lib/football/africa";
import { getTier } from "@/lib/football/finance";
import { refreshRoomValues } from "@/lib/football/roomValuesClient";
import { marketValue, squads as baseSquads, type Player, type Position } from "@/lib/football/squads";
import { marketPlayers, originOf } from "@/lib/football/market";
import { contractOf, seasonsLeft, type Renewal } from "@/lib/football/contracts";
import { evolve, gainsAt, type TrainingRow } from "@/lib/football/development";
import { inCareer } from "@/lib/football/leagueIds";
import { loadFriendlies } from "@/lib/football/friendlies";
import { aiDeals, aiDealsAt } from "@/lib/football/aiTransfers";
import { nowMs } from "@/lib/serverTime";
import { clean, gameDay, lateDays, loadBank, needsSync, shape, START_SCORE, syncBank, type Bank, type BankEvent, type Loan } from "@/lib/football/bank";
import { getContractRow } from "@/lib/football/contractCache";

export const MARKET = "market";
export const ABROAD = "abroad";
export const MAX_SQUAD = 35;
export const MIN_BY_POSITION: Record<Position, number> = { GK: 2, DF: 5, MF: 5, FW: 3 };
/** a listed player stays on the market for the rest of the real day (Cairo time): he can sell at any moment between the listing and midnight */
export const LISTING_DAYS = 0;

export type Deal = {
  id: string;
  user_id: string;
  season: string;
  player_id: string;
  from_club: string;
  to_club: string;
  fee: number;
  kind: "buy" | "sell";
  matchday: number;
  created_at: string;
  /** the team (career) this deal belongs to */
  league_id?: string | null;
};

export type Listing = {
  id: string;
  user_id: string;
  season: string;
  player_id: string;
  asking: number;
  listed_matchday: number;
  status: "open" | "sold" | "withdrawn";
  league_id?: string | null;
  created_at?: string;
};

export type Offer = { player_id: string; matchday: number; club: string; amount: number };

/* ---------- seeded numbers ---------- */

function seed(text: string) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}
function unit(text: string) {
  let a = seed(text);
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const round1 = (n: number) => Math.round(n * 10) / 10;

/* ---------- squads after the deals ---------- */

/** rows a single read of the league's training log asks for: the server's own cap on one response */
const LEAGUE_LOG_PAGE = 1000;

/**
 * One copy of a league's training log per league for a short while.
 *
 * The log is read a thousand rows at a time and it grows with every session every manager in the
 * league logs, so every screen that values another club's player was paying for the whole history
 * again: two pages and about 1.1 seconds on the Egyptian league tonight. A copy that lives half a
 * minute means a screen opened after another one is free, and a session logged in the last half
 * minute can only be missing from one price check.
 */
const LEAGUE_LOG_TTL = 30_000;
const leagueLogs = new Map<string, { at: number; value: Promise<TrainingRow[]> }>();

function leagueTrainingLog(client: SupabaseClient, leagueId: string): Promise<TrainingRow[]> {
  const now = Date.now();
  const hit = leagueLogs.get(leagueId);
  if (hit && now - hit.at < LEAGUE_LOG_TTL) return hit.value;
  const value = (async (): Promise<TrainingRow[]> => {
    const rows: TrainingRow[] = [];
    for (let from = 0; ; from += LEAGUE_LOG_PAGE) {
      const { data: leagueGains } = await client
        .rpc("league_training_gains", { p_league: leagueId })
        .order("created_at", { ascending: true })
        .order("player_id", { ascending: true })
        .order("season", { ascending: true })
        .order("matchday", { ascending: true })
        .range(from, from + LEAGUE_LOG_PAGE - 1);
      const page = (leagueGains ?? []) as TrainingRow[];
      rows.push(...page);
      if (page.length < LEAGUE_LOG_PAGE) break;
    }
    return rows;
  })();
  leagueLogs.set(leagueId, { at: now, value });
  value.catch(() => leagueLogs.delete(leagueId));
  return value;
}

export type Squads = Record<string, Player[]>;

export type SquadOpts = {
  season?: string;
  training?: TrainingRow[];
  matchday?: number;
  /** the manager's club and renewals: players whose contract ran out have left it */
  own?: { club: string; renewals: Renewal[] };
  /** deals between the computer clubs, applied in time order with the manager's own */
  ai?: Deal[];
  /** deals of the other managers of a shared league: they only move players that are where they say */
  others?: Deal[];
};

export function applyDeals(deals: Deal[], opts: SquadOpts = {}): Squads {
  const out: Squads = {};
  for (const [club, list] of Object.entries(baseSquads)) out[club] = [...list];
  out[MARKET] = marketPlayers.map((p) => ({ ...p }));

  const mine: { deal: Deal; anywhere: boolean }[] = [
    ...deals.map((deal) => ({ deal, anywhere: true })),
    ...(opts.others ?? []).map((deal) => ({ deal, anywhere: false })),
  ].sort((a, b) => a.deal.created_at.localeCompare(b.deal.created_at));
  const ai = [...(opts.ai ?? [])].sort((a, b) => a.season.localeCompare(b.season) || a.matchday - b.matchday || a.id.localeCompare(b.id));
  // a deal of the manager's in the off-season is recorded as matchday 0: it comes after the whole season
  const keyOf = (d: Deal) => `${d.season}|${String(d.matchday === 0 ? 99 : d.matchday).padStart(3, "0")}`;
  let next = 0;

  const move = (deal: Deal, anywhere: boolean) => {
    let fromClub = deal.from_club;
    let i = out[fromClub]?.findIndex((p) => p.id === deal.player_id) ?? -1;
    if (i < 0 && anywhere) {
      for (const [club, list] of Object.entries(out)) {
        const j = list.findIndex((p) => p.id === deal.player_id);
        if (j >= 0) { fromClub = club; i = j; break; }
      }
    }
    if (i < 0) return; // he is no longer there: nobody can buy him from that club
    const [player] = out[fromClub].splice(i, 1);
    if (deal.to_club === ABROAD) return;
    (out[deal.to_club] ??= []).push({ ...player, club: deal.to_club });
  };

  for (const { deal, anywhere } of mine) {
    const k = keyOf(deal);
    while (next < ai.length && keyOf(ai[next]) <= k) move(ai[next++], false);
    move(deal, anywhere);
  }
  while (next < ai.length) move(ai[next++], false);

  // contracts that ran out: the player leaves the manager's club, unless that would leave a position short
  if (opts.season && opts.own) {
    const club = opts.own.club;
    const mine = out[club];
    if (mine) {
      const gone = (p: Player) => seasonsLeft(contractOf(p, club, deals, opts.own!.renewals), opts.season!) < 1;
      let kept = [...mine];
      for (const p of mine.filter(gone)) {
        const rest = kept.filter((x) => x.id !== p.id);
        const short = Object.entries(MIN_BY_POSITION).some(([pos, n]) => rest.filter((x) => x.position === pos).length < n);
        if (!short && rest.length >= 18) kept = rest;
      }
      out[club] = kept;
    }
  }

  // a year older, and trained: only when the season is known
  if (opts.season) {
    const all = Object.values(out).flat();
    const gains = gainsAt(opts.training ?? [], opts.season, opts.matchday ?? 99, all);
    for (const club of Object.keys(out)) out[club] = out[club].map((p) => evolve(p, opts.season!, gains[p.id] ?? 0));
  }
  return out;
}

export function findPlayer(squads: Squads, playerId: string): Player | null {
  for (const list of Object.values(squads)) {
    const p = list.find((x) => x.id === playerId);
    if (p) return p;
  }
  return null;
}

/** Sales minus signings for one club, in millions. */
export function transfersNet(deals: Deal[], myClub: string) {
  return deals.reduce(
    (sum, d) => sum + (d.to_club === myClub ? -d.fee : d.from_club === myClub ? d.fee : 0),
    0
  );
}

/* ---------- the window ---------- */

export type WindowStatus = { open: boolean; label: string; note: string };

/** Open for matchdays 1-10 and 20-26, and between seasons. */
export function windowStatus(matchday: number | null): WindowStatus {
  return { open: true, label: "Open", note: matchday === null ? "Off-season: the window is open." : "The transfer window is open all season." };
}

/* ---------- asking prices and bids ---------- */

/** How much a club needs the player: 1 = a star of the side, 0 = a squad filler. */
export function importance(squad: Player[], player: Player) {
  const same = [...squad].sort((a, b) => b.rating - a.rating);
  const rank = same.findIndex((p) => p.id === player.id);
  if (rank < 0) return 0.2;
  return rank < 3 ? 1 : rank < 11 ? 0.6 : 0.2;
}

/**
 * What the selling club wants. Fixed for a given manager, player and season,
 * so asking again does not give a different answer.
 */
export function askingPrice(userId: string, season: string, player: Player, sellerSquad: Player[]) {
  const value = marketValue(player);
  const origin = originOf(player.id);

  if (origin === "Free") return round1(Math.max(0.5, value * 0.12));

  const luck = unit(`${userId}|${season}|${player.id}|ask`);

  if (player.club === MARKET) {
    const stars = player.rating >= 84 ? 1.35 : 1.2;
    return round1(value * (stars + 0.25 * luck));
  }

  const tier = getTier(player.club);
  const tierFactor = tier === "elite" ? 1.15 : tier === "mid" ? 1 : 0.92;
  const need = importance(sellerSquad, player);
  return round1(value * tierFactor * (1.15 + 0.25 * luck + 0.4 * need));
}

/** What a world market player costs: his base value, with no haggling (a free agent costs a small signing fee). */
export function worldPrice(userId: string, season: string, player: Player) {
  return originOf(player.id) === "Free" ? askingPrice(userId, season, player, []) : round1(marketValue(player));
}

export type BidResult =
  | { kind: "accept"; price: number; line: string }
  | { kind: "counter"; price: number; line: string }
  | { kind: "reject"; line: string };

export function respondToBid(ask: number, offer: number): BidResult {
  const ratio = offer / ask;
  if (ratio >= 1) return { kind: "accept", price: offer, line: "We have a deal. The player is yours." };
  if (ratio >= 0.85) {
    return { kind: "counter", price: ask, line: `Close, but we need ${ask.toFixed(1)}M. That is our price.` };
  }
  if (ratio >= 0.6) return { kind: "reject", line: "Not enough. We value him much higher." };
  return { kind: "reject", line: "That is an insult. We are not interested." };
}

/* ---------- what a manager may do ---------- */

export function canSell(squad: Player[], player: Player): string | null {
  const left = squad.filter((p) => p.position === player.position && p.id !== player.id).length;
  const need = MIN_BY_POSITION[player.position];
  return left < need ? `You need at least ${need} ${player.position} players.` : null;
}

/** Egyptian league: at most 7 foreign (non-Egyptian) players per club. */
export const MAX_FOREIGN = 7;
export function foreignBlock(clubId: string, squad: { id: string; nationality: string }[], player: { nationality: string } | undefined | null): string | null {
  if (!player || player.nationality === "EG" || !(clubId in egyptTiers)) return null;
  const n = squad.filter((p) => p.nationality !== "EG").length;
  return n >= MAX_FOREIGN ? `Foreign players limit: a club can have only ${MAX_FOREIGN} non-Egyptian players.` : null;
}

/** millions, the way every transfer screen writes money; a minus goes before the symbol, as -€1.2M */
const eurM = (m: number) => {
  const sign = m < 0 ? "-" : "";
  const abs = Math.abs(m);
  return abs >= 1000 ? `${sign}€${(abs / 1000).toFixed(2)}B` : `${sign}€${abs.toFixed(1)}M`;
};

export function canBuy(args: {
  balance: number;
  fee: number;
  squadSize: number;
  windowOpen: boolean;
  /** why the bank forbids signings, if it does */
  ban?: string | null;
}): string | null {
  if (args.ban) return args.ban;
  if (!args.windowOpen) return "The transfer window is closed.";
  if (args.squadSize >= MAX_SQUAD) return `Your squad is full (${MAX_SQUAD} players). Sell someone first.`;
  // the fee is named with the money on hand: "cannot afford" alone reads as "you have no money",
  // which is the wrong sentence when the club is rich and only this price is out of reach
  if (args.fee > args.balance) return `${eurM(args.fee)} is more than the ${eurM(args.balance)} your club has.`;
  return null;
}

/* ---------- listings: bids from AI clubs ---------- */

/** Seconds are counted in Cairo time, so "today" ends at the Cairo midnight. */
export function endOfCairoDay(ms: number): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms));
  const n = (t: string) => Number(parts.find((x) => x.type === t)?.value ?? 0);
  const into = n("hour") * 3600 + n("minute") * 60 + n("second");
  return ms + (86400 - into) * 1000;
}

/** Every club of the world that can buy a player of the manager: his own league and all the others. */
export function worldBuyers(myClub: string) {
  // the Egyptian league sells inside the league and to the African clubs
  if (leagueOfClub(myClub) === "egyptian-premier-league") return [...clubsOfLeague("egyptian-premier-league").filter((c) => c.id !== myClub), ...africanClubs];
  return allClubs.filter((c) => c.id !== myClub);
}

/** The window of a listing in real time, and the one bid that comes inside it (a club, a price, a moment). */
export function listingBid(userId: string, listing: { id: string; player_id: string; created_at?: string }, player: Player, myClub: string, exclude?: Set<string>) {
  const start = listing.created_at ? Date.parse(listing.created_at) : NaN;
  const legacy = !Number.isFinite(start); // old rows without a time: settled at once
  const from = legacy ? 0 : start;
  const end = legacy ? 0 : endOfCairoDay(start);
  const allBuyers = worldBuyers(myClub);
  // clubs run by other managers never buy from the computer
  const buyers = exclude?.size ? allBuyers.filter((c) => !exclude.has(c.id)) : allBuyers;
  const key = `${userId}|${listing.player_id}|${listing.id}`;
  const club = buyers[Math.floor(unit(`${key}|who`) * buyers.length)]?.id ?? buyers[0].id;
  const factor = 0.95 + 0.75 * unit(`${key}|bid`);
  const at = from + (end - from) * unit(`${key}|when`);
  return { club, amount: round1(marketValue(player) * factor), at, end };
}

/** What the game pays when nobody met the price in time. */
export function fairPrice(player: Player) {
  return round1(marketValue(player) * 0.95);
}

export type Sale = { listing: Listing; player: Player; club: string; fee: number; matchday: number };

/** A listing in a shared league: has a computer club paid his price (or the fair price at midnight) by now? */
export function dueSale(
  userId: string,
  listing: { id: string; player_id: string; asking: number; created_at?: string },
  player: Player,
  myClub: string,
  now: number,
  exclude?: Set<string>
): { club: string; fee: number } | null {
  const bid = listingBid(userId, listing, player, myClub, exclude);
  if (now >= bid.at && bid.amount >= listing.asking) return { club: bid.club, fee: listing.asking };
  if (now >= bid.end) return { club: bid.club, fee: Math.min(fairPrice(player), listing.asking) };
  return null;
}

/** Which open listings are sold by now, and which bids are still waiting. */
export function resolveListings(
  userId: string,
  listings: Listing[],
  squads: Squads,
  myClub: string,
  matchday: number
) {
  const sales: Sale[] = [];
  const offers: Offer[] = [];
  const my = squads[myClub] ?? [];
  const now = nowMs();

  for (const listing of listings.filter((l) => l.status === "open")) {
    const player = my.find((p) => p.id === listing.player_id);
    if (!player) continue;

    const bid = listingBid(userId, listing, player, myClub);
    if (now >= bid.at && bid.amount >= listing.asking) {
      // somebody pays the price at some moment of the day
      sales.push({ listing, player, club: bid.club, fee: listing.asking, matchday });
    } else if (now >= bid.end) {
      // the day is over and nobody met the price
      sales.push({ listing, player, club: bid.club, fee: fairPrice(player), matchday });
    } else if (now >= bid.at && bid.amount >= listing.asking * 0.8) {
      offers.push({ player_id: listing.player_id, matchday, club: bid.club, amount: bid.amount });
    }
  }

  return { sales, offers };
}

/* ---------- database ---------- */

export async function recordDeal(
  client: SupabaseClient,
  deal: Omit<Deal, "id" | "created_at">
) {
  const { error } = await client.from("transfers").insert(deal);
  if (error) throw error;
}

export type TransferState = {
  deals: Deal[];
  listings: Listing[];
  squads: Squads;
  training: TrainingRow[];
  /** his own rows merged with the league's log: for valuing players, never for his board */
  leagueTraining: TrainingRow[];
  renewals: Renewal[];
  offers: Offer[];
  /** deals between the other clubs of the league up to now */
  aiDeals: Deal[];
  net: number;
  matchday: number | null;
  /** loans, fines and the credit score of this team */
  bank: Bank;
};

/**
 * Loads the manager's deals and listings, completes any sale that is due,
 * and returns the squads and money as they are now.
 */
export async function loadTransferState(
  client: SupabaseClient,
  userId: string,
  myClub: string,
  season: string,
  matchday: number | null,
  leagueId?: string,
  /** only a page that knows the real current matchday may let the bank apply late fines or undo wrong ones */
  syncTheBank = false,
  /** false when the server ("settle-sales") completes the sales: the page then only reads the result */
  settleSales = true,
  /** the room the manager is in, when the caller already knows it: saves a round trip */
  knownRoomId?: string | null,
  /** everything the reads below return, when the caller already holds it (see match_context) */
  context?: import("@/lib/football/matchContext").MatchContext | null
): Promise<TransferState> {
  // each team a manager runs is its own save: only this team's deals, listings and training count
  const mineOnly = <T extends { league_id?: string | null }>(rows: T[] | null | undefined): T[] =>
    (rows ?? []).filter((r) => !leagueId || inCareer(r.league_id, leagueId));
  /* The room and the bank need nothing the other reads return either, so they go out in the same
     wave: the state is one round of requests now instead of four in a row, which was most of the
     wait on a cold open of any screen that values a squad. */
  const roomIdReady = context ? Promise.resolve(null) : knownRoomId !== undefined
    ? Promise.resolve(knownRoomId)
    : getContractRow(client, userId)
        .then((r) => ((r.data?.room_id as string | null) ?? null))
        .catch(() => null);
  const roomBatch = context ? Promise.resolve(null) : roomIdReady
    .then((rid) => {
      if (!rid) return null;
      // the three room reads are independent of each other
      return Promise.all([
        client.from("room_members").select("club_id, user_id").eq("room_id", rid),
        client.from("room_player_owner").select("player_id, club_id").eq("room_id", rid),
        client.rpc("room_member_deals"),
      ]).then(([mem, ro, fd]) => ({ mem: mem.data, ro: ro.data, fd: fd.data }));
    })
    .catch(() => null);
  const bankBatch = context
    ? Promise.resolve(
        context.bank
          ? shape(
              ((context.bank.loans ?? []) as Loan[]).map(clean),
              ((context.bank.events ?? []) as BankEvent[]).map((e) => ({ ...e, amount: Number(e.amount), debt: Number(e.debt) })),
              context.bank.score ?? START_SCORE,
              season
            )
          : null
      )
    : (async () => {
        try { return await loadBank(client, userId, leagueId || leagueOfClub(myClub), season); } catch { return null; }
      })();

  /* One shape for both paths: the first entry of each pair is a PostgREST answer ({ data }), the
     rest are the values themselves, so the destructuring below reads the same whichever path filled
     it. Without the annotation TypeScript infers a union of two different tuples and every use
     below it fails to typecheck. */
  type Wave = [
    { data: Deal[] | null },
    { data: Listing[] | null },
    { mem: { user_id: string; club_id: string }[]; ro: { player_id: string; club_id: string }[]; fd: Deal[] } | null,
    Bank | null,
    { after_matchday: number | null; home_club: string; away_club: string; home_score: number | null; away_score: number | null; income: number | null; league_id: string | null; opp_manager: string | null }[] | null,
    (TrainingRow & { league_id?: string | null })[] | null,
    Renewal[] | null,
    { fee: number | string }[] | null,
    { prize: number | string; league_id: string | null }[] | null,
  ];
  const wave: Wave = context
    ? [
        { data: (context.deals ?? []) as Deal[] },
        { data: (context.listings ?? []) as Listing[] },
        { mem: context.room?.members ?? [], ro: context.room?.owners ?? [], fd: (context.room?.deals ?? []) as Deal[] },
        await bankBatch,
        context.friendlies ?? [],
        context.training ?? [],
        context.renewals ?? [],
        context.analyst ?? [],
        context.awards ?? [],
      ]
    : ((await Promise.all([
    client.from("transfers").select("id, user_id, season, player_id, from_club, to_club, fee, kind, matchday, created_at, league_id").eq("user_id", userId),
    client.from("transfer_listings").select("id, user_id, season, player_id, asking, listed_matchday, status, league_id, created_at").eq("user_id", userId).eq("status", "open"),
    roomBatch,
    bankBatch,
    (async () => { try { return await loadFriendlies(client, userId, undefined, { leagueId }, { events: false }); } catch { return []; } })(),
    // his own log is read the same way: one response carries at most a thousand rows, and a
    // manager who has trained for long enough passes that, which would quietly drop the oldest
    // sessions and take the rating back down for the players they belong to
    (async () => {
      try {
        const rows: (TrainingRow & { league_id?: string | null })[] = [];
        for (let from = 0; ; from += LEAGUE_LOG_PAGE) {
          const { data } = await client
            .from("training_sessions")
            .select("season, matchday, player_id, gain, created_at, league_id")
            .eq("user_id", userId)
            .order("created_at", { ascending: true })
            .order("player_id", { ascending: true })
            .range(from, from + LEAGUE_LOG_PAGE - 1);
          const page = (data ?? []) as (TrainingRow & { league_id?: string | null })[];
          rows.push(...page);
          if (page.length < LEAGUE_LOG_PAGE) break;
        }
        return rows;
      } catch { return null; }
    })(),
    (async () => { try { return (await client.from("contract_renewals").select("club_id, player_id, season, end_year, wage, fee").eq("user_id", userId).order("created_at", { ascending: true })).data; } catch { return null; } })(),
    (async () => { try { return (await client.from("analyst_reports").select("fee").eq("user_id", userId).eq("club_id", myClub)).data; } catch { return null; } })(),
    (async () => { try { return (await client.from("season_awards").select("prize, league_id").eq("user_id", userId).eq("club_id", myClub)).data; } catch { return null; } })(),
    ])) as unknown as Wave);
  const [{ data: dealRows0 }, { data: listingRows0 }, room, bankRead, friendlyRows, trainingRows, renewalRows, analystRows, awardRows] = wave;
  const dealRows = mineOnly(dealRows0 as Deal[] | null);
  const listingRows = mineOnly(listingRows0 as Listing[] | null);
  const friendlyMoney = (friendlyRows ?? [])
    .filter((f) => f.home_club === myClub || f.away_club === myClub)
    .reduce((sum, f) => sum + Number(f.income), 0);
  // every manager in the league trains his own players, and the row that records a gain belongs to
  // him: read the whole league's training log so a player is valued at the rating he has today, not
  // the one he had on day one. Only a manager's own rows are readable directly, hence the function.
  const training: TrainingRow[] = mineOnly((trainingRows ?? []) as (TrainingRow & { league_id?: string | null })[]);
  // his own rows stay his own: the training board, its four stations and its session count read
  // this list, and another manager's session must never occupy one of his stations. The league's
  // log is kept apart, for valuing players only.
  let leagueTraining: TrainingRow[] = training.slice();
  if (leagueId) {
    try {
      // one response carries at most a thousand rows, and a league's log is longer than that: read
      // it page by page, in a fixed order so the pages do not overlap. Read in one go, everything
      // past the first thousand rows never arrives, and those players are shown - and priced - at
      // their day-one rating in every list that values another club's squad.
      const rows: TrainingRow[] = context
        ? ((context.league_training ?? []) as TrainingRow[])
        : await leagueTrainingLog(client, leagueId);
      if (rows.length) {
        // added to his own log, never in place of it: the function only returns rows that carry
        // this league's id, so an older row without one would otherwise drop out and a player he
        // trained would fall back to his day-one rating
        const keyOf = (r: TrainingRow) => r.player_id + "|" + r.season + "|" + r.matchday + "|" + r.created_at;
        const seen = new Set(leagueTraining.map(keyOf));
        for (const r of rows) {
          const k = keyOf(r);
          if (!seen.has(k)) {
            seen.add(k);
            leagueTraining.push(r);
          }
        }
      }
    } catch {
      /* his own rows still apply */
    }
  }
  const renewals: Renewal[] = (renewalRows ?? []) as Renewal[];
  // the performance analyst is paid for every match report this club ordered
  const analystFees = (analystRows ?? []).reduce((sum: number, r: { fee: number | string }) => sum + Number(r.fee), 0);
  // the prize money of each finished season is counted once, from "season_prizes" (the table the
  // season turn writes). The same money also sits on the awards row, in millions, and adding both
  // paid every finish twice.
  const awardMoney = 0;
  void awardRows;
  const renewalFees = renewals.filter((r) => r.club_id === myClub).reduce((sum, r) => sum + Number(r.fee), 0) + analystFees;
  const league = leagueId || leagueOfClub(myClub);
  // the other managers of a shared league: their clubs do not trade by themselves, and their deals count
  let human: string[] = [];
  let friendDeals: Deal[] = [];
  /** who owns a player in a shared league, as the server records it (it decides every sale) */
  let owners: { player_id: string; club_id: string }[] = [];
  if (room) {
    human = (room.mem ?? []).filter((m: { user_id: string }) => m.user_id !== userId).map((m: { club_id: string }) => m.club_id);
    owners = (room.ro ?? []) as { player_id: string; club_id: string }[];
    friendDeals = ((room.fd ?? []) as Deal[]).filter((d) => !leagueId || inCareer(d.league_id, leagueId)).map((d) => ({ ...d, fee: Number(d.fee), created_at: String(d.created_at) }));
  }
  /* playing alone, or supabase/020 has not been run: the room read came back empty above */
  const others = aiDealsAt(aiDeals(userId, league, myClub, season, human), season, matchday);
  const view = (list: Deal[]) => {
    const out = applyDeals(list, { season, training: leagueTraining, matchday: matchday ?? 99, own: { club: myClub, renewals }, ai: others, others: friendDeals });
    // the server's record wins: a player it says belongs to another club is shown there
    for (const o of owners) {
      if (o.club_id === "market" || !out[o.club_id]) continue;
      for (const [club, squad] of Object.entries(out)) {
        if (club === o.club_id) continue;
        const i = squad.findIndex((p) => p.id === o.player_id);
        if (i >= 0) {
          const [p] = squad.splice(i, 1);
          out[o.club_id].push({ ...p, club: o.club_id });
          break;
        }
      }
    }
    return out;
  };
  let deals = (dealRows ?? []) as Deal[];
  let listings = (listingRows ?? []) as Listing[];
  let squads = view(deals);

  // the bank: late stages come due with the game calendar, and a club in crisis has to sell
  const day = gameDay(season, matchday);
  let bank = bankRead ?? (await loadBank(client, userId, league, season));
  if (bank.ready && syncTheBank && matchday !== null) {
    try {
      // fines stamped with a day that has not come yet were a mistake: take them back
      if (bank.events.some((e) => e.game_day !== null && e.game_day > day && /^stage[1-5]$/.test(e.key ?? ""))) {
        await client.rpc("bank_rewind", { p_league: league, p_day: day, p_season: season, p_matchday: matchday });
        bank = await loadBank(client, userId, league, season);
      }
      if (needsSync(bank, day)) {
        await syncBank(client, league, day, season, matchday);
        bank = await loadBank(client, userId, league, season);
      }
    } catch {
      /* it will be tried again on the next visit */
    }
  }
  const crisisLoan = bank.ready ? bank.loans.find((l) => l.status === "active" && l.stage >= 4) : undefined;
  if (crisisLoan) {
    const round = Math.floor((lateDays(crisisLoan, day) - 31) / 8);
    const sellable = [...(squads[myClub] ?? [])].sort((a, b) => marketValue(b) - marketValue(a)).slice(3).find((p) => !canSell(squads[myClub] ?? [], p));
    if (round >= 0 && sellable && !bank.events.some((e) => e.key === `forced:${round}`)) {
      try {
        const fee = round1(Math.max(0.5, marketValue(sellable) * 0.8));
        const { data: paid } = await client.rpc("bank_forced_sale", {
          p_loan: crisisLoan.id, p_round: round, p_amount: fee, p_player: sellable.name, p_day: day, p_season: season, p_matchday: matchday,
        });
        if (Number(paid ?? 0) > 0) {
          await recordDeal(client, { user_id: userId, season, player_id: sellable.id, from_club: myClub, to_club: ABROAD, fee, kind: "sell", matchday: matchday ?? 0, league_id: leagueId });
          const { data: d3 } = await client.from("transfers").select("*").eq("user_id", userId);
          deals = mineOnly(d3 as Deal[] | null);
          squads = view(deals);
          bank = await loadBank(client, userId, league, season);
        }
      } catch {
        /* the sale is claimed once; if the deal failed it is not retried */
      }
    }
  }

  // between seasons there is no matchday: the sale is then written as an off-season deal (matchday 0)
  if (listings.length) {
    const { sales, offers } = resolveListings(userId, listings, squads, myClub, matchday ?? 0);

    for (const sale of settleSales ? sales : []) {
      if (canSell(squads[myClub] ?? [], sale.player)) continue; // would leave a position short: keep him
      // claim the listing first: two visits (or the server and a page) can never sell the same player twice
      const claim = await client.from("transfer_listings").update({ status: "sold" }).eq("id", sale.listing.id).eq("status", "open").select("id");
      if (claim.error) console.error("Could not close the listing:", claim.error.message);
      if (claim.error || !(claim.data ?? []).length) continue;
      try {
        await recordDeal(client, {
          user_id: userId,
          season,
          player_id: sale.player.id,
          from_club: myClub,
          to_club: sale.club,
          fee: sale.fee,
          kind: "sell",
          matchday: sale.matchday,
        });
      } catch {
        // the deal failed: put him back on the market, it will be tried again on the next visit
        await client.from("transfer_listings").update({ status: "open" }).eq("id", sale.listing.id);
      }
    }

    if (sales.length) {
      const [{ data: d2 }, { data: l2 }] = await Promise.all([
        client.from("transfers").select("*").eq("user_id", userId),
        client.from("transfer_listings").select("*").eq("user_id", userId).eq("status", "open"),
      ]);
      deals = mineOnly(d2 as Deal[] | null);
      listings = mineOnly(l2 as Listing[] | null);
      squads = view(deals);
    }
    // the whole room is republished from the server's own rows, not from this page's copy of the
    // squad: the page holds every club's deals and the league's training log, and a number taken
    // from that copy was the manager's squad on one screen and something else in the table
    void refreshRoomValues(client);
    return { deals, listings, squads, training, leagueTraining, renewals, offers: resolveListings(userId, listings, squads, myClub, matchday ?? 99).offers, aiDeals: others, net: transfersNet(deals, myClub) + friendlyMoney + awardMoney - renewalFees + bank.cash, matchday, bank };
  }

  void refreshRoomValues(client);
  return { deals, listings, squads, training, leagueTraining, renewals, offers: [], aiDeals: others, net: transfersNet(deals, myClub) + friendlyMoney + awardMoney - renewalFees + bank.cash, matchday, bank };
}
