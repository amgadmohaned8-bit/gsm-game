"use client";

import Flag from "@/components/Flag";
import { signingBan } from "@/lib/football/bank";
import { clubRegistrationBan } from "@/lib/football/registration";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs, clubsOfLeague, leagueOfClub } from "@/lib/football/leagueClubs";
import { getTier } from "@/lib/football/finance";
import { marketValue, type Player, type Position } from "@/lib/football/squads";
import { playerSeasonStats, seasonStats } from "@/lib/football/playerStats";
import { hiddenOrigin, nextRefresh, originOf, visibleMarket, visibleRegional } from "@/lib/football/market";
import {
  MARKET,
  askingPrice,
  worldPrice,
  canBuy,
  foreignBlock,
  canSell,
  findPlayer,
  recordDeal,
  windowStatus,
  MIN_BY_POSITION,
  worldBuyers,
  dueSale,
} from "@/lib/football/transfers";
import { useTransfers } from "@/lib/football/useTransfers";
import { BidModal, OfferModal, SellModal, money, sellerLabel } from "@/components/TransferModals";
import { myRoom, type RoomMember } from "@/lib/football/rooms";
import { wageOf, wageRoom } from "@/lib/football/contracts";
import { loadOffers, tellAbout, type ManagerOffer } from "@/lib/football/offers";
import {
  acceptOffer as dbAccept, answerOffer, buyNow, dealError, listPlayer, loadListings, loadLog, makeOffer, sellToComputer, signFromClubPriced, withdrawListing,
  type DealCtx, type LogRow, type ManagerListing,
} from "@/lib/football/dealing";
import { preloadSigningPresentation, useSigningPresentation, type SigningSpec } from "@/components/signing/SigningPresentation";
import { queueSigningStill } from "@/components/signing/stillWorkshop";
import { kitOf } from "@/lib/football/kits";
import { loadSlots, sponsorOf } from "@/lib/sponsors";
import { loadSigningStills, stillKey, uploadSigningStill } from "@/lib/football/signingStills";
import PlayerPhoto from "@/components/PlayerPhoto";
import GsmMark from "@/components/GsmMark";
import DxBar from "@/components/DxBar";
import Icon from "@/components/Icon";
import "@/app/game/fixtures/fixtures.css";
import "./transfers.css";
import "./tx-skin.css";
import "./tx-v2.css";

import { nowMs } from "@/lib/serverTime";
import "@/app/game/scale.css";
type Tab = "market" | "talks" | "clubs" | "windows";
type MView = "sale" | "world" | "mine";
type Pos = "ALL" | Position;
type Sort = "rating" | "value" | "age";
// the squads this page lists come from the career state in useTransfers: a player is shown at the
// rating he has today, training included, for his club and for every other club in the league

const PAGE = 40;
/** what the game pays at once for a player: less than the market value, the price of a quick sale */
const QUICK = 0.75;

const POS_ORDER: Record<Position, number> = { GK: 0, DF: 1, MF: 2, FW: 3 };
/** The game keeps no shirt numbers anywhere, so the presentation assigns them: the lowest free
    number in squad order, keeper first then defence, midfield, attack, and the same list every
    time for the same squad. */
function shirtNumbers(squad: Player[]) {
  const order = [...squad].sort((a, b) => (POS_ORDER[a.position] ?? 9) - (POS_ORDER[b.position] ?? 9) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const map = new Map<string, number>();
  let n = 1;
  for (const player of order) { while ([...map.values()].includes(n)) n++; map.set(player.id, n++); }
  return map;
}

function untilRefresh(ms: number) {
  const m = Math.max(0, Math.ceil(ms / 60_000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m % 60}m` : `${m}m`;
}

const clubName = (id: string) => clubs.find((c) => c.id === id)?.name ?? (id === MARKET ? "World market" : "Abroad");
const tierLabel = (id: string) => (getTier(id) === "elite" ? "Big club" : getTier(id) === "mid" ? "Mid-table" : "Smaller club");
const dateOf = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); };

export default function TransfersPage() {
  const router = useRouter();
  const { ctx, loading, error, refreshError, reload } = useTransfers();
  const [tab, setTab] = useState<Tab>("market");
  const [view, setView] = useState<MView>("sale");
  const [pos, setPos] = useState<Pos>("ALL");
  const [sort, setSort] = useState<Sort>("rating");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [bid, setBid] = useState<Player | null>(null);
  const [sell, setSell] = useState<Player | null>(null);
  const [busy, setBusy] = useState("");
  const [mlist, setMlist] = useState<ManagerListing[]>([]);
  const [notice, setNotice] = useState("");
  const [good, setGood] = useState("");

  // good news disappears by itself; a problem stays until you close it
  useEffect(() => {
    if (!good) return;
    const id = setTimeout(() => setGood(""), 5000);
    return () => clearTimeout(id);
  }, [good]);
  const [confirm, setConfirm] = useState("");
  const [logMine, setLogMine] = useState(false);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [offers, setOffers] = useState<ManagerOffer[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
  const [offerFor, setOfferFor] = useState<{ player: Player; asking?: number } | null>(null);
  const [counterId, setCounterId] = useState("");
  const [counterVal, setCounterVal] = useState("");
  const [openClub, setOpenClub] = useState<string | null>(null);
  const [selId, setSelId] = useState("");

  const uid = ctx?.userId;
  const roomId = ctx?.roomId ?? null;

  const refreshShared = useCallback(async (u: string, rid: string | null) => {
    setOffers(await loadOffers(supabase, u));
    if (!rid) { setMlist([]); setLog([]); return; }
    const [l, g] = await Promise.all([loadListings(supabase, rid), loadLog(supabase, rid)]);
    setMlist(l);
    setLog(g);
  }, []);
  useEffect(() => {
    if (!uid) return;
    void refreshShared(uid, roomId);
    const t = setInterval(() => void refreshShared(uid, roomId), 15_000);
    return () => clearInterval(t);
  }, [uid, roomId, refreshShared]);
  useEffect(() => {
    if (!roomId) return setMembers([]);
    myRoom(supabase, roomId).then((r) => setMembers(r?.members ?? [])).catch(() => setMembers([]));
  }, [roomId]);

  // the world market is a different selection every two days
  const [now, setNow] = useState(0); // set after mount: nowMs() during the first render breaks static prerendering
  const present = useSigningPresentation();
  /* The models are warmed while he browses, not when he signs: a signing should not wait on a
     download, and a manager who never signs never pays for it. */
  useEffect(() => {
    const idle = (globalThis as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(() => preloadSigningPresentation(), { timeout: 2500 });
    else globalThis.setTimeout(preloadSigningPresentation, 1800);
  }, []);
  useEffect(() => {
    setNow(nowMs());
    const t = setInterval(() => setNow(nowMs()), 60_000);
    return () => clearInterval(t);
  }, []);

  const squads = ctx?.state.squads;
  const mine = useMemo(() => (ctx && squads ? (squads[ctx.clubId] ?? []) : []), [ctx, squads]);
  /* A signing made where the picture could not be taken - a phone that could not draw the scene,
     a page closed before it finished - leaves a post in the feed without its frame. This fills in
     the ones missing for his own signings of this round and the one before, from the same render
     that makes the new ones: one pass a visit, nothing at all when every picture is there, and a
     signing that failed once is left alone for a day rather than retried on every visit. */
  const filled = useRef(false);
  useEffect(() => {
    if (!ctx || !squads || !log.length || filled.current) return;
    filled.current = true;
    const md = ctx.matchday ?? 0;
    void (async () => {
      const TRIES = "gsm-still-tries";
      let tried: Record<string, number> = {};
      try { tried = JSON.parse(localStorage.getItem(TRIES) || "{}") as Record<string, number>; } catch { tried = {}; }
      try {
        const have = await loadSigningStills(supabase, [{ userId: ctx.userId, season: String(ctx.season) }]);
        const missing = log
          .filter((d) => d.to_club === ctx.clubId && d.season === String(ctx.season) && d.matchday <= md && d.matchday >= md - 1)
          .filter((d) => {
            const key = stillKey(ctx.userId, d.season, d.matchday, d.player_id);
            if (have.has(key)) return false;
            const when = tried[key];
            return !when || Date.now() - when > 86_400_000;
          })
          .slice(0, 6);
        for (const deal of missing) {
          const player = findPlayer(squads, deal.player_id);
          if (!player) continue;
          tried[stillKey(ctx.userId, deal.season, deal.matchday, deal.player_id)] = Date.now();
          const spec = await signingSpecFor(player, deal.matchday);
          if (spec) queueSigningStill(spec);
        }
      } catch { /* the feed keeps the club's colours */ }
      try { localStorage.setItem(TRIES, JSON.stringify(tried)); } catch { /* private mode */ }
    })();
  }, [ctx, squads, log]);

  const window = windowStatus(ctx?.matchday ?? null);
  const leagueId = ctx ? leagueOfClub(ctx.clubId) : "";
  // Egypt: its clubs trade between themselves, and the market is African and Arab players only
  const egyptOnly = leagueId === "egyptian-premier-league";
  useEffect(() => {
    if (!egyptOnly || roomId) return;
    setView((v) => (v === "sale" ? "world" : v));
  }, [egyptOnly, roomId]);
  /** clubs another person manages: they answer offers themselves */
  const humans = useMemo(() => new Map<string, RoomMember>(members.filter((m) => m.user_id !== ctx?.userId).map((m) => [m.club_id, m] as [string, RoomMember])), [members, ctx?.userId]);
  /** How a manager is named on a club card. An account that never set a name has null, and
   *  "Manager: null" reads like a broken page, so the sentence has to hold without one. */
  const managerName = (m: RoomMember) => (m.name && m.name.trim() ? `Manager: ${m.name.trim()}` : "A manager in your league");
  const myName = members.find((m) => m.user_id === ctx?.userId)?.name || "A manager";

  // a shared league: a listed player is also sold to a computer club on the day, like in a solo league
  const settling = useRef(new Set<string>());
  useEffect(() => {
    if (!ctx || !roomId || members.length === 0 || mlist.length === 0) return;
    const humanClubs = new Set(members.map((m) => m.club_id));
    const nowT = nowMs();
    for (const l of mlist) {
      if (l.seller_id !== ctx.userId || settling.current.has(l.id)) continue;
      const player = mine.find((p) => p.id === l.player_id);
      if (!player || canSell(mine, player)) continue;
      const sale = dueSale(ctx.userId, l, player, ctx.clubId, nowT, humanClubs);
      if (!sale) continue;
      settling.current.add(l.id);
      sellToComputer(supabase, l.id, sale.club, sale.fee, ctx.season, ctx.matchday ?? 0)
        .then(async () => {
          await reload({ quiet: true });
          await refreshShared(ctx.userId, roomId);
        })
        .catch((err) => { console.error("Computer sale failed (run 038_sell_listing_to_computer.sql?):", err); }); // not retried until the page is opened again
    }
  }, [ctx, roomId, members, mlist, mine, reload, refreshShared]);
  const toAnswer = offers.filter((o) => ctx && ((o.status === "open" && o.seller_id === ctx.userId) || (o.status === "countered" && o.buyer_id === ctx.userId))).length;
  const listingOf = useMemo(() => new Map(mlist.map((l) => [l.player_id, l])), [mlist]);
  /** what the buying screen shows beside the overall: his goals and appearances, from the record the
      whole game reads (the same one the squad's statistics panel uses), not a figure of its own */
  const statsOf = useCallback(
    (p: Player | null) => (ctx && p ? playerSeasonStats({ id: p.id, position: p.position }, { matches: ctx.matches, clubId: p.club }) : null),
    [ctx],
  );
  const bidStats = useMemo(() => statsOf(bid), [statsOf, bid]);
  const offerStats = useMemo(() => statsOf(offerFor?.player ?? null), [statsOf, offerFor]);
  /** the club on screen: each of his players with what he has done this season, worked out once for the list */
  const clubStats = useMemo(
    () => (ctx && squads && openClub
      ? seasonStats((squads[openClub] ?? []).map((p) => ({ id: p.id, position: p.position })), { matches: ctx.matches, clubId: openClub })
      : new Map()),
    [ctx, squads, openClub],
  );

  const onSale = useMemo(() => {
    if (!ctx || !squads) return { list: [] as Player[], isNew: new Set<string>(), leaving: new Set<string>() };
    const stock = new Map((squads[MARKET] ?? []).map((p) => [p.id, p]));
    const hide = hiddenOrigin(leagueId);
    // the Egyptian league signs African and Arab players only (and trades inside the league)
    const entries = (now ? (leagueId === "egyptian-premier-league" ? visibleRegional(now) : visibleMarket(now)) : []).filter((e) => stock.has(e.player.id) && e.player.origin !== hide);
    return {
      list: entries.map((e) => stock.get(e.player.id)!),
      isNew: new Set(entries.filter((e) => e.isNew).map((e) => e.player.id)),
      leaving: new Set(entries.filter((e) => e.leaving).map((e) => e.player.id)),
    };
  }, [ctx, squads, now, leagueId]);

  const targets = useMemo(() => {
    if (!ctx || !squads) return [];
    let all: Player[];
    if (view === "sale") all = mlist.map((l) => findPlayer(squads, l.player_id)).filter(Boolean) as Player[];
    else all = onSale.list;
    const q = query.trim().toLowerCase();
    return all
      .filter((p) => (pos === "ALL" ? true : p.position === pos))
      .filter((p) => (q ? p.name.toLowerCase().includes(q) || clubName(p.club).toLowerCase().includes(q) : true))
      .sort((a, b) => (sort === "rating" ? b.rating - a.rating : sort === "value" ? marketValue(b) - marketValue(a) : a.age - b.age));
  }, [ctx, squads, pos, view, sort, query, mlist, onSale]);

  /** every transfer of the league, newest first: the managers' shared record, plus the computer clubs' trades */
  const rows = useMemo(() => {
    if (!ctx) return [];
    type Row = { id: string; player_id: string; from: string; to: string; fee: number; season: string; matchday: number; at: string; mine: boolean; ai: boolean };
    const shared: Row[] = log.map((r) => ({ id: r.id, player_id: r.player_id, from: r.from_club, to: r.to_club, fee: r.fee, season: r.season, matchday: r.matchday, at: r.created_at, mine: r.from_club === ctx.clubId || r.to_club === ctx.clubId, ai: false }));
    const seen = new Set(shared.map((r) => `${r.player_id}|${r.at.slice(0, 16)}`));
    const own: Row[] = roomId
      ? []
      : ctx.state.deals.map((d) => ({ id: d.id, player_id: d.player_id, from: d.from_club, to: d.to_club, fee: d.fee, season: d.season, matchday: d.matchday, at: d.created_at, mine: true, ai: false }));
    const ai: Row[] = ctx.state.aiDeals.filter((d) => !seen.has(`${d.player_id}|${String(d.created_at).slice(0, 16)}`)).map((d) => ({ id: d.id, player_id: d.player_id, from: d.from_club, to: d.to_club, fee: d.fee, season: d.season, matchday: d.matchday, at: d.created_at, mine: false, ai: true }));
    const dayOf = (r: Row) => (r.matchday === 0 ? 99 : r.matchday);
    return [...shared, ...own, ...ai]
      .filter((r) => (logMine ? r.mine : true))
      .sort((a, b) => b.season.localeCompare(a.season) || dayOf(b) - dayOf(a) || b.at.localeCompare(a.at));
  }, [ctx, log, logMine, roomId]);

  if (loading) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Opening the transfer market...</p>
      </main>
    );
  }

  if (!ctx || !squads) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p role="alert">{error || "Could not load the market."}</p>
        <button type="button" onClick={() => router.push("/game/dashboard")}>Back to the club</button>
      </main>
    );
  }

  const myClub = clubs.find((c) => c.id === ctx.clubId);
  // a club whose registration the federation has suspended cannot sign anyone
  const regBan = clubRegistrationBan(ctx.clubId, ctx.season, ctx.matchday);
  const noSigning = signingBan(ctx.state.bank) ?? regBan;
  const blocked = canBuy({ ban: noSigning, balance: ctx.spendM, fee: 0, squadSize: mine.length, windowOpen: window.open });
  const otherClubs = clubsOfLeague(leagueId).filter((c) => c.id !== ctx.clubId);
  /* The wage bill against the cap a club of this size carries, and how many other managers there are
     to trade with. The transfer budget is the club balance to the euro, so cash almost never stops a
     deal: the wage bill is what runs out first, and the screen says so before he tries one. */
  const wage = wageRoom(ctx.clubId, mine, ctx.state.deals, ctx.state.renewals);
  const wageTight = wage.room < wage.budget * 0.12;
  const rivals = members.filter((m) => m.user_id !== ctx.userId && m.club_id).length;
  /** a room with nobody else in it: the only state where there is no market to wait for */
  const solo = members.length > 0 && rivals === 0;
  const saleCount = mlist.filter((l) => findPlayer(squads, l.player_id)).length;
  const dctx: DealCtx = { roomId, userId: ctx.userId, clubId: ctx.clubId, leagueId: ctx.leagueId, season: ctx.season, matchday: ctx.matchday, spendM: ctx.spendM, squadSize: mine.length };
  const free = 35 - mine.length;

  /** runs one deal, shows the database's own answer, and refreshes everything from the database */
  async function run(key: string, work: () => Promise<string | void>) {
    setBusy(key);
    setNotice("");
    setGood("");
    try {
      const done = await work();
      await reload({ quiet: true });
      await refreshShared(ctx!.userId, roomId);
      if (done) setGood(done);
    } catch (err) {
      console.error(err);
      setNotice(dealError(err));
      await refreshShared(ctx!.userId, roomId);
    } finally {
      setBusy("");
      setConfirm("");
    }
  }

  /** What one signing's presentation and its picture are made of: his name and number, the
      club's colours and crest, the sponsor marks on the stands. */
  async function signingSpecFor(player: Player, matchday = ctx?.matchday ?? 0): Promise<SigningSpec | null> {
    if (!ctx) return null;
    const club = clubs.find((c) => c.id === ctx.clubId);
    const slots = await loadSlots(supabase, ctx.userId, ctx.clubId, String(ctx.season));
    const marks = Object.values(slots)
      .map((key) => sponsorOf(key))
      .filter((s): s is NonNullable<typeof s> => !!s)
      .slice(0, 2)
      .map((s) => ({ name: s.name, logo: s.logo }));
    /* the squad he is joining, with him in it once - the catch-up below runs after he is already
       in it, and counting him twice would skip a shirt number */
    const number = shirtNumbers([...mine.filter((p) => p.id !== player.id), player]).get(player.id) ?? 10;
    return {
      name: player.name.toUpperCase(),
      number,
      clubId: ctx.clubId,
      clubName: club?.name ?? "",
      colors: kitOf(ctx.clubId) as [string, string],
      crest: club?.logo ?? "",
      sponsors: marks,
      /* the frame of the hold goes into the feed, so the signing is news for the whole room */
      onStill: (blob) => {
        void uploadSigningStill(supabase, {
          userId: ctx.userId,
          season: String(ctx.season),
          matchday,
          playerId: player.id,
          number,
        }, blob);
      },
    };
  }

  /** After the money moves: the new signing walks in holding his own shirt. It never blocks the
      deal - a phone that cannot run the scene still completes the signing. */
  async function presentSigningFor(player: Player) {
    try {
      const spec = await signingSpecFor(player);
      if (spec) present(spec);
    } catch { /* the signing stands even if its presentation cannot play */ }
  }

  async function sign(player: Player, fee: number) {
    const fb = foreignBlock(ctx!.clubId, mine, player);
    if (fb) throw new Error(fb);
    const paid = await signFromClubPriced(supabase, dctx, player, fee);
    await reload({ quiet: true });
    await refreshShared(ctx!.userId, roomId);
    void presentSigningFor(player);
    return paid;
  }

  /** the world market: the player is signed at once for his base price, no offer to make */
  function buyWorld(player: Player) {
    const fee = worldPrice(ctx!.userId, ctx!.season, player);
    const why = canBuy({ ban: noSigning, balance: ctx!.spendM, fee, squadSize: mine.length, windowOpen: window.open });
    if (why) return setNotice(why);
    const fb = foreignBlock(ctx!.clubId, mine, player);
    if (fb) return setNotice(fb);
    void run(player.id, async () => {
      const paid = await sign(player, fee);
      return `${player.name} is yours. ${money(paid)} paid.`;
    });
  }

  function buyListed(l: ManagerListing) {
    const p = findPlayer(squads!, l.player_id);
    const why = canBuy({ ban: noSigning, balance: ctx!.spendM, fee: l.asking, squadSize: mine.length, windowOpen: window.open });
    if (why) return setNotice(why);
    const fb = foreignBlock(ctx!.clubId, mine, p);
    if (fb) return setNotice(fb);
    if (confirm !== l.id) return setConfirm(l.id);
    void run(l.id, async () => {
      await buyNow(supabase, dctx, l);
      const seller = humans.get(l.seller_club);
      if (seller) await tellAbout(supabase, seller.user_id, ctx!.userId, myName, ctx!.season, `${myName} bought ${p?.name ?? "your player"} for ${money(l.asking)}.`);
      return `${p?.name ?? "The player"} is yours. ${money(l.asking)} paid.`;
    });
  }

  async function listForSale(player: Player, asking: number) {
    if (roomId) {
      await listPlayer(supabase, roomId, player.id, asking);
      await refreshShared(ctx!.userId, roomId);
      return;
    }
    const { error: e } = await supabase.from("transfer_listings").insert({ league_id: ctx!.leagueId, user_id: ctx!.userId, season: ctx!.season, player_id: player.id, asking, listed_matchday: ctx!.matchday ?? 0 });
    if (e) throw e;
    await reload({ quiet: true });
  }

  function withdraw(player: Player) {
    const m = listingOf.get(player.id);
    const l = ctx!.state.listings.find((x) => x.player_id === player.id);
    void run(player.id, async () => {
      if (m && m.seller_id === ctx!.userId) await withdrawListing(supabase, m.id);
      else if (l) { const { error: e } = await supabase.from("transfer_listings").update({ status: "withdrawn" }).eq("id", l.id); if (e) throw e; }
    });
  }

  function acceptComputerOffer(playerId: string, club: string, amount: number) {
    const listing = ctx!.state.listings.find((l) => l.player_id === playerId);
    const player = mine.find((p) => p.id === playerId);
    if (!listing || !player || canSell(mine, player)) return;
    void run(playerId, async () => {
      await recordDeal(supabase, { league_id: ctx!.leagueId, user_id: ctx!.userId, season: ctx!.season, player_id: playerId, from_club: ctx!.clubId, to_club: club, fee: amount, kind: "sell", matchday: ctx!.matchday ?? 0 });
      await supabase.from("transfer_listings").update({ status: "sold" }).eq("id", listing.id);
      return `${player.name} sold for ${money(amount)}.`;
    });
  }

  /** sell at once for a lower price: the way to get money before a signing */
  function quickSell(player: Player) {
    const why = canSell(mine, player);
    if (why) return setNotice(why);
    if (!window.open) return setNotice("The transfer window is closed.");
    // any club in the world can be the buyer, not only the clubs of this league
    const buyers = worldBuyers(ctx!.clubId).filter((c) => !humans.has(c.id));
    const buyer = buyers[Math.floor(Math.random() * buyers.length)] ?? buyers[0];
    const fee = Math.round(marketValue(player) * QUICK * 10) / 10;
    void run(player.id, async () => {
      await recordDeal(supabase, { league_id: ctx!.leagueId, user_id: ctx!.userId, season: ctx!.season, player_id: player.id, from_club: ctx!.clubId, to_club: buyer.id, fee, kind: "sell", matchday: ctx!.matchday ?? 0 });
      const own = ctx!.state.listings.find((l) => l.player_id === player.id);
      if (own) await supabase.from("transfer_listings").update({ status: "sold" }).eq("id", own.id);
      const mgr = listingOf.get(player.id);
      if (mgr && mgr.seller_id === ctx!.userId) await withdrawListing(supabase, mgr.id).catch(() => undefined);
      return `${player.name} sold for ${money(fee)}.`;
    });
  }

  async function sendOffer(player: Player, amount: number) {
    const m = humans.get(player.club);
    if (!m) throw new Error("That club is run by the computer: use a normal offer.");
    const fb = foreignBlock(ctx!.clubId, mine, player);
    if (fb) throw new Error(fb);
    try {
      await makeOffer(supabase, dctx, player.id, amount);
    } catch (e) {
      // the id and the room are added so a refusal can be traced
      throw new Error(`${e instanceof Error ? e.message : "The offer failed."} [${player.id} · ${player.club} · ${String(roomId).slice(0, 8)}]`);
    }
    await tellAbout(supabase, m.user_id, ctx!.userId, myName, ctx!.season, `${myName} offers ${money(amount)} for ${player.name}. Answer in Transfers, Negotiations.`);
    await refreshShared(ctx!.userId, roomId);
  }

  function answer(o: ManagerOffer, action: "reject" | "counter" | "withdraw", counter?: number) {
    const p = findPlayer(squads!, o.player_id);
    const other = o.seller_id === ctx!.userId ? o.buyer_id : o.seller_id;
    void run(o.id, async () => {
      await answerOffer(supabase, o.id, action, counter);
      const what = action === "counter" ? `${myName} wants ${money(counter ?? 0)} for ${p?.name ?? "the player"}.` : action === "reject" ? `${myName} refused the offer for ${p?.name ?? "the player"}.` : `${myName} withdrew the offer for ${p?.name ?? "the player"}.`;
      await tellAbout(supabase, other, ctx!.userId, myName, ctx!.season, what);
      setCounterId("");
    });
  }

  function acceptNegotiation(o: ManagerOffer) {
    const selling = o.seller_id === ctx!.userId;
    const price = selling ? o.amount : (o.counter ?? o.amount);
    const p = findPlayer(squads!, o.player_id);
    if (!p) return setNotice("That player is not available any more.");
    const why = selling
      ? (mine.some((x) => x.id === p.id) ? canSell(mine, p) : "He is no longer in your squad.")
      : canBuy({ ban: noSigning, balance: ctx!.spendM, fee: price, squadSize: mine.length, windowOpen: window.open });
    if (why) return setNotice(why);
    const fb = selling ? null : foreignBlock(ctx!.clubId, mine, p);
    if (fb) return setNotice(fb);
    void run(o.id, async () => {
      await dbAccept(supabase, dctx, o.id, o.room_id, o.player_id, o.buyer_club);
      await tellAbout(supabase, selling ? o.buyer_id : o.seller_id, ctx!.userId, myName, ctx!.season, `${myName} accepted ${money(price)} for ${p.name}. The deal is done.`);
      return `Deal done: ${p.name} for ${money(price)}.`;
    });
  }

  const tabs: [Tab, string][] = [
    ["market", `Transfer Market${mlist.filter((l) => l.seller_id !== ctx.userId).length ? ` (${mlist.filter((l) => l.seller_id !== ctx.userId).length})` : ""}`],
    ["talks", `Negotiations${toAnswer ? ` (${toAnswer})` : ""}`],
    ["clubs", "Clubs"],
    ["windows", "Transfer Windows"],
  ];
  const internal = leagueId === "egyptian-premier-league";
  const views: [MView, string][] = [
    ["sale", `For sale (${saleCount})`],
    ["world", internal ? "Africa & Arab market" : "World market"],
    ["mine", "My players"],
  ];
  const posChips = (
    <div className="tx-chips" role="group" aria-label="Position">
      {(["ALL", "GK", "DF", "MF", "FW"] as Pos[]).map((x) => (
        <button key={x} type="button" className={pos === x ? "is-on" : ""} onClick={() => { setPos(x); setLimit(PAGE); }}>{x === "ALL" ? "All" : x}</button>
      ))}
    </div>
  );

  /** one player of the list: rating, name, and what to do with him */
  const rateCls = (p: Player) => `tx-rate ${p.rating >= 85 ? "is-elite" : p.rating >= 78 ? "is-high" : ""}`;

  /** the ring and the number take their colour from the band he sits in */
  const bandOf = (rating: number) =>
    rating >= 90 ? "band-gold" : rating >= 85 ? "band-green" : rating >= 80 ? "band-cyan" : rating >= 75 ? "band-white" : "band-dim";
  /** "2026-2027" -> "26/27" */
  const seasonShort = (ctx.season || "").replace(/^(\d{4})-(\d{4})$/, (_m, a: string, b: string) => `${a.slice(2)}/${b.slice(2)}`);
  /** the league a club plays in, as the three-or-four letter code the board shows */
  const LEAGUE_CODE: Record<string, string> = {
    "egyptian-premier-league": "EGY PL",
    "premier-league": "ENG PL",
    "la-liga": "ESP LL",
    "serie-a": "ITA SA",
    bundesliga: "GER BL",
  };
  /** empty for a club outside the leagues we know: a wrong badge is worse than none */
  const leagueCode = (clubId: string | null | undefined) => {
    const id = leagueOfClub(clubId);
    return LEAGUE_CODE[id] ?? "";
  };

  const clubPlayers = openClub ? (squads[openClub] ?? []).slice().sort((a, b) => b.rating - a.rating) : [];
  const openMeta = openClub ? clubs.find((c) => c.id === openClub) : undefined;
  const openHuman = openClub ? humans.get(openClub) : undefined;

  // the player shown in the side panel (wide screens): the one tapped, or the first of the list
  const selP = tab === "market" && (view === "sale" || view === "world") ? (targets.find((p) => p.id === selId) ?? targets[0] ?? null) : null;
  const selL = selP ? listingOf.get(selP.id) : undefined;

  return (
    <main className="tr tx tx2 dxp">
      <DxBar title="Transfers" onBack={() => router.push("/game/dashboard")} />

      <div className="tr-wrap tx-wrap">
        <header className="tx-top tv-head">
          <div className="tv-kicker">
            <span>Season <b>{seasonShort}</b> · Matchday <b>{ctx.matchday ?? 0}</b></span>
            <span className={`tv-live ${window.open ? "is-open" : "is-shut"}`}><i aria-hidden="true" />{window.open ? "Live market" : "Window closed"}</span>
          </div>
          <div className="tx-title tv-title">
            <h1><span className="tv-trans">Trans</span><span className="tv-fers">fers</span></h1>
            <p className="tv-sub">Squad management</p>
          </div>
        </header>

        <section className="tv-strip" aria-label="Transfer budget" aria-live="polite">
          <div className="tv-cell">
            <small>Transfer budget</small>
            <strong>{money(ctx.spendM)}</strong>
          </div>
          <div className="tv-cell">
            <small>Squad</small>
            <strong>{mine.length}<em>/{mine.length + free}</em></strong>
          </div>
          <div className="tv-cell">
            <small>Free slots</small>
            <strong>{String(free).padStart(2, "0")}</strong>
          </div>
          <div className={`tv-cell${wage.over ? " is-over" : ""}`}>
            <small>Wage bill</small>
            <strong>{money(wage.bill)}<em>/{money(wage.budget)}</em></strong>
          </div>
        </section>
        {wageTight && (
          <p className="tx-wage" dir="rtl" lang="ar">
            <b>سقف الأجور هو اللي بيقفلك، مش الكاش.</b>{" "}
            {wage.over
              ? `فاتورة أجورك ${money(wage.bill)} وسقف ناديك ${money(wage.budget)}: زايد ${money(-wage.room)}.`
              : `فاتورة أجورك ${money(wage.bill)} من ${money(wage.budget)}، فاضل ${money(wage.room)} بس.`}{" "}
            ميزانية الانتقالات هي رصيد النادي بالحرف، فكل صفقة جديدة بتاكل من الأجور الأول. بيع لاعب قبل ما تشتري.
          </p>
        )}
        {ctx.state.bank.noSigning && (
          <Link href="/game/bank" className="tx-frozen">Bank freeze: {money(ctx.spendM)} spendable, signings banned</Link>
        )}

        <nav className="tx-tabs" role="tablist" aria-label="Transfer sections">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "is-on" : ""} onClick={() => { setTab(key); setNotice(""); setGood(""); setConfirm(""); setLimit(PAGE); }}>
              {label}
            </button>
          ))}
        </nav>

        {regBan && (
          <p className="tx-closed tx-ban" role="status">
            <b>Registration ban in force.</b> {regBan}
          </p>
        )}

        {!window.open && tab === "market" && (
          <p className="tx-closed" role="status">
            <b>The transfer window is closed.</b> {window.note} You can still list a player for sale, and every deal you started stays open.
          </p>
        )}

        {(notice || good || refreshError) && (
          <div className={`tx-toast ${notice || refreshError ? "is-warn" : "is-good"}`} role={notice || refreshError ? "alert" : "status"} aria-live={notice || refreshError ? "assertive" : "polite"}>
            <p>{notice || refreshError || good}</p>
            <button type="button" aria-label="Close message" onClick={() => { setNotice(""); setGood(""); }}>Close</button>
          </div>
        )}

        {tab === "market" && (
          <section className={`tx-pane ${selP ? "has-panel" : ""}`} aria-label="Transfer market">
            <div className="tx-bar">
              <div className="tx-chips" role="group" aria-label="Market">
                {views.map(([k, l]) => (
                  (k !== "sale" || roomId) && <button key={k} type="button" className={view === k ? "is-on" : ""} onClick={() => { setView(k); setLimit(PAGE); setConfirm(""); }}>{l}</button>
                ))}
              </div>
              {view !== "mine" && (
                <>
                  <label className="tx-search">
                    <Icon name="search" size={16} />
                    <input value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} placeholder="Search players" aria-label="Search a player" />
                  </label>
                  {posChips}
                  <div className="tx-chips" role="group" aria-label="Sort">
                    {([["rating", "Best"], ["value", "Value"], ["age", "Young"]] as [Sort, string][]).map(([k, l]) => (
                      <button key={k} type="button" className={sort === k ? "is-on" : ""} onClick={() => setSort(k)}>{l}</button>
                    ))}
                  </div>
                  <span className="tv-count">{targets.length} players</span>
                </>
              )}
            </div>

            {view === "sale" && (
              <>
                <p className="tx-hint">
                  {solo ? (
                    <>
                      You are the only manager in this room, so there is nobody to buy from yet. A player you list still draws bids from computer clubs, and one of them buys him by the end of the day: list him in <b>My players</b>. Invite a friend from the Leagues screen and his listings show here.
                    </>
                  ) : (
                    <>
                      Players the managers of your league have put up for sale. <b>Buy now</b> pays the asking price and the player is yours at once. <b>Make offer</b> sends a different price to his manager: you will answer each other in Negotiations.
                    </>
                  )}
                </p>
                <ul className="tx-list">
                  {targets.slice(0, limit).map((p) => {
                    const l = listingOf.get(p.id)!;
                    const own = l.seller_id === ctx.userId;
                    const seller = humans.get(l.seller_club);
                    return (
                      <li key={l.id} className={`tx-row is-market tv-row ${bandOf(p.rating)} ${selP?.id === p.id ? "is-sel" : ""}`} onClick={() => setSelId(p.id)}>
                        <b className={rateCls(p)}><PlayerPhoto player={p} className="tx-face" /><i>{p.rating}</i></b>
                        <span className="tx-name">
                          <strong><Flag code={p.nationality} />{p.name}<em className="tr-tag is-new">For sale</em></strong>
                          <span className="tv-meta">
                            <i>{p.position}</i>
                            <span>{p.age} y</span>
                            <span>{clubName(l.seller_club)}</span>
                            {clubs.some((c) => c.id === l.seller_club) && leagueCode(l.seller_club) ? <span className="tv-lc">{leagueCode(l.seller_club)}</span> : null}
                            {seller ? <span>{seller.name}</span> : own ? <span>you</span> : null}
                          </span>
                        </span>
                        <span className="tx-acts tv-buy">
                          {own ? (
                            <button type="button" className="tx-btn is-ghost" disabled={busy === p.id} onClick={() => withdraw(p)}>Withdraw</button>
                          ) : (
                            <>
                              <button type="button" className={`tx-btn tv-price ${confirm === l.id ? "is-sure" : ""}`} disabled={busy === l.id || !window.open} onClick={() => buyListed(l)}>
                                {busy === l.id ? "Buying..." : confirm === l.id ? `Confirm ${money(l.asking)}` : money(l.asking)}
                              </button>
                              <span className="tv-under">
                                <small>Buy now</small>
                                <button type="button" className="tv-offer" disabled={!window.open || busy === l.id} onClick={() => setOfferFor({ player: p, asking: l.asking })}>Offer</button>
                              </span>
                            </>
                          )}
                        </span>
                      </li>
                    );
                  })}
                  {targets.length === 0 && (
                    <li className="tx-empty">
                      {mlist.length
                        ? "No listed player matches your filters."
                        : solo
                          ? "Nothing here yet: you are the only manager in this room, so there is nobody to buy from. A player you list in My players still draws bids from computer clubs, and one of them buys him by the end of the day. To trade with a friend, invite him from the Leagues screen: his listings will show here, and you can buy now or make an offer."
                          : `No manager has listed a player yet. You can be the first: put one of yours up for sale in My players, and the other ${rivals === 1 ? "manager" : "managers"} in the room can buy him.`}
                    </li>
                  )}
                </ul>
              </>
            )}

            {view === "world" && (
              <>
                <p className="tx-hint">
                  {internal ? "Players of the African clubs and Arab professionals." : "Free agents and players from abroad."} New selection in <b>{untilRefresh(nextRefresh(now) - now)}</b>. Buy a player at his base price: he is yours at once and leaves the market for everyone.
                  {ctx.balanceM < 5 && <> Your balance is low: sell a player first.</>}
                </p>
                <ul className="tx-list">
                  {targets.slice(0, limit).map((p) => {
                    const club = clubs.find((c) => c.id === p.club);
                    // a club outside our leagues comes back as a label with its competition on it
                    const clubBits = (club ? club.name : sellerLabel(p)).split(" · ");
                    return (
                      <li key={p.id} className={`tx-row tv-row ${bandOf(p.rating)} ${selP?.id === p.id ? "is-sel" : ""}`} onClick={() => setSelId(p.id)}>
                        <b className={rateCls(p)}><PlayerPhoto player={p} className="tx-face" /><i>{p.rating}</i></b>
                        <span className="tx-name">
                          <strong><Flag code={p.nationality} />{p.name}{onSale.isNew.has(p.id) && <em className="tr-tag is-new">New</em>}{onSale.leaving.has(p.id) && <em className="tr-tag is-leaving">Leaving soon</em>}</strong>
                          <span className="tv-meta">
                            <i>{p.position}</i>
                            <span>{p.age} y</span>
                            {clubBits.map((bit, i) => <span key={`c${i}`}>{bit}</span>)}
                            {club && leagueCode(p.club) ? <span className="tv-lc">{leagueCode(p.club)}</span> : null}
                          </span>
                        </span>
                        <span className="tx-acts tv-buy">
                          <button type="button" className="tx-btn tv-price" disabled={!window.open || busy === p.id} onClick={() => buyWorld(p)}>{busy === p.id ? "Signing..." : money(worldPrice(ctx.userId, ctx.season, p))}</button>
                          <span className="tv-under">
                            <small>Buy now</small>
                            <span>{originOf(p.id) === "Free" ? "Free agent" : "Base price"}</span>
                          </span>
                        </span>
                      </li>
                    );
                  })}
                  {targets.length === 0 && <li className="tx-empty">No player matches. Try another position or clear the search.</li>}
                </ul>
              </>
            )}

            {view === "mine" && (
              <>
                <p className="tx-hint">
                  <b>List</b> sets your asking price: {roomId ? "every manager of the league sees it, can buy at that price at once, or send you an offer" : "he stays on the market until midnight (Cairo time) and can be sold at any moment of the day; use Sell now for an instant sale"}. <b>Sell now</b> pays {Math.round(QUICK * 100)}% of the value at once. A listed player stays in your squad until a deal is done.
                  {!window.open && <> The window is closed, so players can only be listed.</>}
                </p>
                {ctx.state.offers.length > 0 && (
                  <div className="tx-offers">
                    {ctx.state.offers.map((o) => {
                      const p = mine.find((x) => x.id === o.player_id);
                      if (!p) return null;
                      return (
                        <div key={`${o.player_id}-${o.matchday}`} className="tx-offer">
                          <span><strong>{clubName(o.club)}</strong> offer {money(o.amount)} for <strong><Flag code={p.nationality} />{p.name}</strong></span>
                          <button type="button" className="tx-btn" disabled={busy === p.id || !!canSell(mine, p)} onClick={() => acceptComputerOffer(p.id, o.club, o.amount)}>Accept</button>
                        </div>
                      );
                    })}
                  </div>
                )}
                <ul className="tx-list">
                  {mine.slice().sort((a, b) => b.rating - a.rating).map((p) => {
                    const own = ctx.state.listings.find((l) => l.player_id === p.id);
                    const mgr = listingOf.get(p.id);
                    const asking = mgr && mgr.seller_id === ctx.userId ? mgr.asking : own?.asking;
                    const quick = Math.round(marketValue(p) * QUICK * 10) / 10;
                    return (
                      <li key={p.id} className={`tx-row is-sell tv-row ${bandOf(p.rating)}`}>
                        <b className={rateCls(p)}><PlayerPhoto player={p} className="tx-face" /><i>{p.rating}</i></b>
                        <span className="tx-name">
                          <strong><Flag code={p.nationality} />{p.name}{asking !== undefined && <em className="tr-tag is-leaving">Listed</em>}</strong>
                          <span className="tv-meta">
                            <i>{p.position}</i>
                            <span>{p.age} y</span>
                            <span>{money(marketValue(p))}</span>
                            {asking !== undefined ? <span>asking {money(asking)}</span> : null}
                          </span>
                        </span>
                        <span className="tx-acts tv-buy">
                          {asking !== undefined ? (
                            <button type="button" className="tx-btn is-ghost" disabled={busy === p.id} onClick={() => withdraw(p)}>Withdraw</button>
                          ) : (
                            <button type="button" className="tx-btn is-ghost" onClick={() => setSell(p)}>List</button>
                          )}
                          <button type="button" className="tx-btn" disabled={busy === p.id || !window.open} onClick={() => quickSell(p)}>
                            {busy === p.id ? "Selling..." : `Sell ${money(quick)}`}
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {view !== "mine" && targets.length > limit && (
              <button type="button" className="tx-more" onClick={() => setLimit((l) => l + PAGE)}>Show more ({targets.length - limit})</button>
            )}
            {selP && (
              <aside className="tx-panel" aria-label="Selected player">
                <div className="tx-pp">
                  <PlayerPhoto player={selP} className="tx-pface" />
                  <div>
                    <strong>{selP.name}</strong>
                    <small>{clubName(selP.club)}, age {selP.age}</small>
                    <span><Flag code={selP.nationality} />{selP.nationality || ""}</span>
                  </div>
                </div>
                <dl className="tx-pstats">
                  <div><dd>{selP.rating}</dd><dt>Overall</dt></div>
                  <div><dd>{selP.position}</dd><dt>Position</dt></div>
                  <div><dd>{money(view === "sale" ? (selL?.asking ?? marketValue(selP)) : worldPrice(ctx.userId, ctx.season, selP))}</dd><dt>{view === "sale" ? "Asking price" : "Price"}</dt></div>
                </dl>
                <div className="tx-pact">
                  {view === "sale" && selL ? (
                    selL.seller_id === ctx.userId ? (
                      <button type="button" className="tx-btn is-ghost" disabled={busy === selP.id} onClick={() => withdraw(selP)}>Withdraw</button>
                    ) : (
                      <>
                        <button type="button" className="tx-btn" disabled={busy === selL.id || !window.open} onClick={() => buyListed(selL)}>{busy === selL.id ? "Buying..." : confirm === selL.id ? `Confirm ${money(selL.asking)}` : `Buy now, ${money(selL.asking)}`}</button>
                        <button type="button" className="tx-btn is-ghost" disabled={!window.open} onClick={() => setOfferFor({ player: selP, asking: selL.asking })}>Make offer</button>
                      </>
                    )
                  ) : (
                    <button type="button" className="tx-btn" disabled={!window.open || busy === selP.id} onClick={() => buyWorld(selP)}>{busy === selP.id ? "Signing..." : `Buy now, ${money(worldPrice(ctx.userId, ctx.season, selP))}`}</button>
                  )}
                </div>
                {!window.open && <p className="tx-pnote">The transfer window is closed.</p>}
              </aside>
            )}
          </section>
        )}

        {tab === "talks" && (
          <section className="tx-pane" aria-label="Negotiations">
            {!roomId ? (
              <p className="tx-empty">Negotiations are between the managers of a shared league. Create a league or join one with a code from Rooms, and the offers you send and receive appear here.</p>
            ) : (
              (() => {
                const mineOffers = offers.filter((o) => o.buyer_id === ctx.userId || o.seller_id === ctx.userId);
                const turn = (o: ManagerOffer) => (o.status === "open" && o.seller_id === ctx.userId) || (o.status === "countered" && o.buyer_id === ctx.userId);
                // one line per deal: a deal that ended is shown once, by its outcome (done before withdrawn),
                // so the same negotiation cannot appear twice in the history
                const ended = mineOffers.filter((o) => o.status !== "open" && o.status !== "countered");
                const rank = (o: ManagerOffer) => (o.status === "accepted" ? 0 : o.status === "rejected" ? 1 : 2);
                const oncePerDeal = new Map<string, ManagerOffer>();
                for (const o of [...ended].sort((a, b) => rank(a) - rank(b))) {
                  const key = `${o.player_id}|${o.buyer_club}|${o.seller_club}`;
                  if (!oncePerDeal.has(key)) oncePerDeal.set(key, o);
                }
                const groups: [string, string, ManagerOffer[]][] = [
                  ["Waiting for your answer", "Accept, refuse or send a counter offer.", mineOffers.filter(turn)],
                  ["Waiting for the other manager", "You will be told as soon as he answers.", mineOffers.filter((o) => (o.status === "open" || o.status === "countered") && !turn(o))],
                  ["Finished", "Deals done and offers that ended.", [...oncePerDeal.values()].slice(0, 20)],
                ];
                return (
                  <>
                    <p className="tx-hint">Offers you sent, offers you received, and the talks in progress. The player stays with his club until a deal is done.</p>
                    {groups.map(([title, sub, list]) => (
                      <div key={title} className="tx-group">
                        <h2>{title} <span>{list.length}</span></h2>
                        <small>{sub}</small>
                        <ul className="tx-list">
                          {list.map((o) => {
                            const p = findPlayer(squads, o.player_id);
                            const selling = o.seller_id === ctx.userId;
                            const otherClub = selling ? o.buyer_club : o.seller_club;
                            const who = humans.get(otherClub)?.name || clubName(otherClub);
                            const closed = o.status === "accepted" || o.status === "rejected" || o.status === "withdrawn";
                            const mt = turn(o);
                            return (
                              <li key={o.id} className={`tx-row is-talk ${closed ? "is-closed" : ""}`}>
                                <b className="tx-rate">{p?.rating ?? "-"}</b>
                                <span className="tx-name">
                                  <strong>{p?.name ?? "Player"}<em className={`tr-tag ${selling ? "is-leaving" : "is-new"}`}>{selling ? "Selling" : "Buying"}</em></strong>
                                  <small>
                                    {who} · offer {money(o.amount)}{o.counter ? ` · counter ${money(o.counter)}` : ""} ·{" "}
                                    {o.status === "open" ? (selling ? "he is waiting for you" : "waiting for him")
                                      : o.status === "countered" ? (selling ? "waiting for his answer" : "he wants " + money(o.counter ?? 0))
                                      : o.status === "accepted" ? `deal done at ${money(o.counter ?? o.amount)}` : o.status === "rejected" ? "refused" : "withdrawn"}
                                  </small>
                                </span>
                                <span className="tx-price"><small>{o.status === "countered" ? "Counter" : "Offer"}</small><b>{money(o.status === "countered" ? (o.counter ?? o.amount) : o.amount)}</b></span>
                                <span className="tx-acts">
                                  {mt && counterId !== o.id && (
                                    <>
                                      <button type="button" className="tx-btn" disabled={busy === o.id || !window.open} onClick={() => acceptNegotiation(o)}>Accept</button>
                                      {selling && <button type="button" className="tx-btn is-ghost" onClick={() => { setCounterId(o.id); setCounterVal(String(Math.round(o.amount * 1.2 * 10) / 10)); }}>Counter</button>}
                                      <button type="button" className="tx-btn is-ghost" disabled={busy === o.id} onClick={() => answer(o, "reject")}>Reject</button>
                                    </>
                                  )}
                                  {mt && counterId === o.id && (
                                    <>
                                      <span className="tx-counter">€<input inputMode="decimal" value={counterVal} onChange={(e) => setCounterVal(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Your price in millions" />M</span>
                                      <button type="button" className="tx-btn" disabled={busy === o.id || !(Number(counterVal) > 0)} onClick={() => answer(o, "counter", Math.round(Number(counterVal) * 10) / 10)}>Send</button>
                                      <button type="button" className="tx-btn is-ghost" onClick={() => setCounterId("")}>Cancel</button>
                                    </>
                                  )}
                                  {!mt && !closed && !selling && (
                                    <button type="button" className="tx-btn is-ghost" disabled={busy === o.id} onClick={() => answer(o, "withdraw")}>Withdraw</button>
                                  )}
                                </span>
                              </li>
                            );
                          })}
                          {list.length === 0 && <li className="tx-empty is-small">Nothing here.</li>}
                        </ul>
                      </div>
                    ))}
                  </>
                );
              })()
            )}
          </section>
        )}

        {tab === "clubs" && !openClub && (
          <section className="tx-pane" aria-label="Clubs">
            <p className="tx-hint">Open a club to see its players. To sign one, send an offer to the club that owns him.</p>
            <div className="tx-clubs">
              {otherClubs.map((c) => (
                <button key={c.id} type="button" className="tx-club" onClick={() => { setOpenClub(c.id); setNotice(""); setGood(""); }}>
                  <img src={c.logo} alt="" />
                  <span className="tx-clubid">
                    <strong>{c.name}</strong>
                    <small>{humans.get(c.id) ? managerName(humans.get(c.id)!) : tierLabel(c.id)}</small>
                  </span>
                </button>
              ))}
            </div>
            <p className="tx-clubnote">
              {otherClubs.length} clubs in this league.
            </p>
          </section>
        )}

        {tab === "clubs" && openClub && openMeta && (
          <section className="tx-pane" aria-label={openMeta.name}>
            <div className="tx-clubhead">
              <button type="button" className="tx-btn is-ghost" onClick={() => setOpenClub(null)}><Icon name="arrow-left" size={14} /> Clubs</button>
              <img src={openMeta.logo} alt="" />
              <span>
                <strong>{openMeta.name}</strong>
                <small>{openHuman ? `${managerName(openHuman)}. He answers your offers himself.` : "Run by the computer. The club decides the price."} · {clubPlayers.length} players</small>
              </span>
            </div>
            <ul className="tx-list">
              {clubPlayers.map((p) => {
                const l = listingOf.get(p.id);
                const st = clubStats.get(p.id);
                const last = clubPlayers.filter((x) => x.position === p.position).length - 1 < MIN_BY_POSITION[p.position];
                return (
                  <li key={p.id} className="tx-row is-market">
                    <b className={rateCls(p)}><PlayerPhoto player={p} className="tx-face" /><i>{p.rating}</i></b>
                    <span className="tx-name">
                      <strong><Flag code={p.nationality} />{p.name}{l && <em className="tr-tag is-new">For sale</em>}</strong>
                      <small>
                        {p.position} · {p.age} · {p.nationality || "-"}
                        {st && <> · {st.played} apps · {p.position === "GK" ? `${st.cleanSheets ?? 0} clean sheets` : `${st.goals} goals`}</>}
                      </small>
                    </span>
                    <span className="tx-price"><small>{l ? "Asking" : "Value"}</small><b>{money(l ? l.asking : marketValue(p))}</b></span>
                    <span className="tx-acts">
                      {openHuman ? (
                        <>
                          <button type="button" className="tx-btn is-ghost" disabled={!window.open} onClick={() => setOfferFor({ player: p, asking: l?.asking })}>Make offer</button>
                          {l && <button type="button" className={`tx-btn ${confirm === l.id ? "is-sure" : ""}`} disabled={busy === l.id || !window.open} onClick={() => buyListed(l)}>{confirm === l.id ? `Confirm ${money(l.asking)}` : "Buy now"}</button>}
                        </>
                      ) : (
                        <button type="button" className="tx-btn" disabled={!window.open || last} title={last ? `${openMeta.name} cannot sell their last ${p.position} players.` : undefined} onClick={() => setBid(p)}>Make offer</button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {tab === "windows" && (
          <section className="tx-pane" aria-label="Transfer windows">
            <div className="tx-bar">
              <div className="tx-chips" role="group" aria-label="Show">
                <button type="button" className={!logMine ? "is-on" : ""} onClick={() => { setLogMine(false); setLimit(PAGE); }}>All clubs</button>
                <button type="button" className={logMine ? "is-on" : ""} onClick={() => { setLogMine(true); setLimit(PAGE); }}>My deals</button>
              </div>
            </div>
            <p className="tx-hint">Every transfer in your league: the player, who sold him, who bought him, the fee and the date. All managers of the league see the same record.</p>
            <ul className="tx-list">
              {rows.slice(0, limit).map((d) => {
                const p = findPlayer(squads, d.player_id);
                const from = clubs.find((c) => c.id === d.from);
                const to = clubs.find((c) => c.id === d.to);
                return (
                  <li key={d.id} className={`tx-row is-news ${d.mine ? "is-mine" : ""}`}>
                    <b className="tx-rate">{p?.rating ?? "-"}</b>
                    <span className="tx-name">
                      <strong>{p?.name ?? "Player"}{d.mine && <em className="tr-tag is-new">{d.to === ctx.clubId ? "Signed" : "Sold"}</em>}</strong>
                      <small>{dateOf(d.at)}{dateOf(d.at) ? " · " : ""}{d.matchday === 0 ? "Off-season" : `Matchday ${d.matchday}`} · {d.season.replace("-20", "/")}</small>
                    </span>
                    <span className="tx-move">
                      {from ? <img src={from.logo} alt="" /> : <i aria-hidden="true" />}
                      <small>{clubName(d.from)}</small>
                      <Icon name="arrow-right" size={14} />
                      {to ? <img src={to.logo} alt="" /> : <i aria-hidden="true" />}
                      <small>{clubName(d.to)}</small>
                    </span>
                    <span className="tx-val">{money(d.fee)}</span>
                  </li>
                );
              })}
              {rows.length === 0 && <li className="tx-empty">No transfers yet. They appear here as soon as the first deal is done.</li>}
            </ul>
            {rows.length > limit && (
              <button type="button" className="tx-more" onClick={() => setLimit((l) => l + PAGE)}>Show more ({rows.length - limit})</button>
            )}
          </section>
        )}
      </div>

      {bid && (
        <BidModal
          player={bid}
          ask={askingPrice(ctx.userId, ctx.season, bid, squads[bid.club] ?? [])}
          userId={ctx.userId}
          season={ctx.season}
          matchday={ctx.matchday}
          balanceM={ctx.spendM}
          blocked={blocked}
          wageBill={wage.bill}
          wageBudget={wage.budget}
          absenceKey={roomId ?? ctx.userId}
          stats={bidStats}
          onClose={() => setBid(null)}
          onSign={async (fee) => { await sign(bid, fee); }}
        />
      )}
      {offerFor && (
        <OfferModal
          player={offerFor.player}
          manager={humans.get(offerFor.player.club)?.name || clubName(offerFor.player.club)}
          balanceM={ctx.spendM}
          blocked={blocked}
          asking={offerFor.asking}
          absenceKey={roomId ?? ctx.userId}
          season={ctx.season}
          matchday={ctx.matchday}
          stats={offerStats}
          onClose={() => setOfferFor(null)}
          onSend={(amount) => sendOffer(offerFor.player, amount)}
        />
      )}
      {sell && (
        <SellModal player={sell} warning={canSell(mine, sell)} onClose={() => setSell(null)} onList={(price) => listForSale(sell, price)} />
      )}
    </main>
  );
}
