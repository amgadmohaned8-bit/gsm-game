"use client";

import Flag from "@/components/Flag";
import { signingBan } from "@/lib/football/bank";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { marketValue, type Player, type Position } from "@/lib/football/squads";
import { askingPrice, canBuy, canSell, MIN_BY_POSITION, windowStatus } from "@/lib/football/transfers";
import { listPlayer, signFromClub } from "@/lib/football/dealing";
import { seasonStats } from "@/lib/football/playerStats";
import { useTransfers } from "@/lib/football/useTransfers";
import { myRoom } from "@/lib/football/rooms";
import { BidModal, SellModal, money } from "@/components/TransferModals";
import PlayerPhoto from "@/components/PlayerPhoto";
import PlayerStatsPanel from "@/components/PlayerStatsPanel";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import "../../transfers/transfers.css";
import "./club.css";
import "@/app/game/scale.css";

const groups: { key: Position; label: string }[] = [
  { key: "GK", label: "Goalkeepers" },
  { key: "DF", label: "Defenders" },
  { key: "MF", label: "Midfielders" },
  { key: "FW", label: "Forwards" },
];

export default function ClubPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const clubId = String(params?.id ?? "");
  const { ctx, loading, error, reload } = useTransfers();
  const [bid, setBid] = useState<Player | null>(null);
  const [sell, setSell] = useState<Player | null>(null);
  /** the player whose statistics are open */
  const [look, setLook] = useState<Player | null>(null);

  // a club run by a friend answers offers itself: those go through Negotiations
  const [managed, setManaged] = useState<string | null>(null);
  const uid = ctx?.userId;
  useEffect(() => {
    if (!uid) return;
    (async () => {
      try {
        const { data: c } = await supabase.from("manager_contracts").select("room_id").eq("user_id", uid).maybeSingle();
        const room = await myRoom(supabase, (c?.room_id as string | null) ?? null);
        const m = room?.members.find((x) => x.club_id === clubId && x.user_id !== uid);
        setManaged(m ? (m.name || "a friend") : null);
      } catch {
        setManaged(null);
      }
    })();
  }, [uid, clubId]);

  const club = clubs.find((c) => c.id === clubId);
  const squad = useMemo(() => (ctx ? (ctx.state.squads[clubId] ?? []) : []), [ctx, clubId]);
  /** the compact numbers next to each player, worked out once for the whole list */
  const season = useMemo(
    () => (ctx ? seasonStats(squad.map((p) => ({ id: p.id, position: p.position })), { matches: ctx.matches, leagueKey: ctx.leagueKey }) : new Map()),
    [ctx, squad],
  );
  /** one short line of his season, for the squad list */
  const form = (p: Player) => {
    const s = season.get(p.id);
    if (!s) return null;
    if (!s.played) return "No matches yet this season";
    const parts = [`${s.played} apps`];
    if (p.position === "GK") parts.push(`${s.cleanSheets ?? 0} CS`);
    else if (s.goals || s.assists) parts.push(`${s.goals}G ${s.assists}A`);
    if (s.rating !== null) parts.push(s.rating.toFixed(1));
    return parts.join(" · ").replace(/ · /g, "·");
  };

  if (loading) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Opening the club...</p>
      </main>
    );
  }

  if (!ctx || !club) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p role="alert">{error || "This club does not exist."}</p>
        <button type="button" onClick={() => router.push("/game/standings")}>Back to the table</button>
      </main>
    );
  }

  const own = club.id === ctx.clubId;
  const window = windowStatus(ctx.matchday);
  const mine = ctx.state.squads[ctx.clubId] ?? [];
  const blocked = canBuy({ ban: signingBan(ctx.state.bank), balance: ctx.spendM, fee: 0, squadSize: mine.length, windowOpen: window.open });
  const sorted = squad.slice().sort((a, b) => b.rating - a.rating);
  const stars = sorted.slice(0, 3);

  /** put one of my players on the market, as the Transfers page does */
  async function listForSale(player: Player, asking: number) {
    if (ctx!.roomId) {
      await listPlayer(supabase, ctx!.roomId, player.id, asking);
    } else {
      const { error: e } = await supabase.from("transfer_listings").insert({ league_id: ctx!.leagueId, user_id: ctx!.userId, season: ctx!.season, player_id: player.id, asking, listed_matchday: ctx!.matchday ?? 0 });
      if (e) throw e;
    }
    await reload();
  }

  const listedIds = new Set(ctx.state.listings.filter((l) => l.status === "open").map((l) => l.player_id));
  /** what the statistics panel reads: this season's matches, with the deals and training of this career */
  const statsSource = { matches: ctx.matches, leagueKey: ctx.leagueKey };

  async function sign(player: Player, fee: number) {
    await signFromClub(supabase, { roomId: ctx!.roomId, userId: ctx!.userId, clubId: ctx!.clubId, leagueId: ctx!.leagueId, season: ctx!.season, matchday: ctx!.matchday, spendM: ctx!.spendM, squadSize: mine.length }, player, fee);
    await reload();
  }

  return (
    <main className="tr cl">
      <div className="gx-curtain" aria-hidden="true" />
      <div className="tr-bg gx-kb" aria-hidden="true" />
      <div className="tr-shade" aria-hidden="true" />
      <GameHud onBack={() => router.back()} />

      <div className="tr-wrap">
        <header className="cl-hero gx-cut">
          <img src={club.logo} alt="" />
          <div>
            <p>{club.city}</p>
            <h1><span className="gx-slant">{club.name}</span></h1>
            <small>{club.stadium}</small>
          </div>
          <dl>
            <div><dt>Players</dt><dd>{squad.length}</dd></div>
            <div><dt>Transfers</dt><dd className={window.open ? "is-open" : "is-shut"}>{window.open ? "Open" : "Shut"}</dd></div>
          </dl>
        </header>

        {own ? (
          <p className="cl-note">This is your squad. Tap <b>Sell</b> next to a player to put him on the market. Formation and tactics are in <Link href="/game/squad">Lineups</Link>.</p>
        ) : (
          <p className="cl-note">
            {managed
              ? <>{club.name} are managed by <b>{managed}</b>. Send your offer from <Link href="/game/transfers">Transfers</Link>, Clubs: he answers in Negotiations.</>
              : window.open
              ? <>Tap <b>Offer</b> next to any player to bid for him. {club.name} decide the price, so a low bid can be turned down.</>
              : <>The transfer window is closed, so no offers can be made right now.</>}
            {" "}You can also browse the <Link href="/game/transfers">transfer market</Link>.
          </p>
        )}

        {false && (
          <section className="tr-stars" aria-label="Best players">
            {stars.map((p, i) => (
              <button key={p.id} type="button" className="tr-star gx-cut" style={{ animationDelay: `${i * 90}ms` }} onClick={() => setBid(p)}>
                <em className="tr-shine" aria-hidden="true" />
                <b>{p.rating}</b>
                <strong><Flag code={p.nationality} />{p.name}</strong>
                <small>{p.position} · {p.age}</small>
                <span>Value about {money(marketValue(p))}</span>
                <i aria-hidden="true">Make an offer</i>
              </button>
            ))}
          </section>
        )}

        {groups.map((g) => {
          const list = sorted.filter((p) => p.position === g.key);
          if (!list.length) return null;
          return (
            <section key={g.key} className="tr-panel gx-cut" aria-label={g.label}>
              <h2 className="cl-group">{g.label} <span>{list.length}</span></h2>
              <ul className="tr-list">
                {list.map((p) => {
                  const st = season.get(p.id);
                  const keeper = p.position === "GK";
                  const cells: [string, string][] = keeper
                    ? [["Apps", String(st?.played ?? 0)], ["Conceded", String(st?.conceded ?? 0)], ["CS", String(st?.cleanSheets ?? 0)], ["Avg", st?.rating ? st.rating.toFixed(1) : "—"]]
                    : [["Apps", String(st?.played ?? 0)], ["Goals", String(st?.goals ?? 0)], ["Ast", String(st?.assists ?? 0)], ["Avg", st?.rating ? st.rating.toFixed(1) : "—"]];
                  const price = money(marketValue(p));
                  return (
                    <li key={p.id}>
                      <div
                        className="cl-card cl-rowbtn"
                        role="button"
                        tabIndex={0}
                        onClick={() => setLook(p)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setLook(p); } }}
                        aria-label={`${p.name}, open his statistics`}
                      >
                        <span className="cl-face" aria-hidden="true"><PlayerPhoto player={p} /></span>
                        <span className="cl-id">
                          <strong>{p.name}</strong>
                          <small><Flag code={p.nationality} />{keeper ? "GK" : p.position} · {p.age}</small>
                        </span>
                        <span className={`cl-ovr ${p.rating >= 85 ? "is-elite" : p.rating >= 78 ? "is-high" : ""}`}>{p.rating}<small>OVR</small></span>
                        <span className="cl-line">
                          {cells.map(([label, value]) => (
                            <span key={label} className="cl-cell"><small>{label}</small><b>{value}</b></span>
                          ))}
                        </span>
                        <span className="cl-cards" title={`${st?.yellow ?? 0} yellow, ${st?.red ?? 0} red this season`}>
                          <i className="is-y">{st?.yellow ?? 0}</i>
                          <i className="is-r">{st?.red ?? 0}</i>
                        </span>
                        <span className="cl-val">{price}</span>
                        {own ? (
                          listedIds.has(p.id)
                            ? <span className="cl-listed">Listed</span>
                            : <button type="button" className="cl-sell" onClick={(e) => { e.stopPropagation(); setSell(p); }}>Sell<small>{price}</small></button>
                        ) : managed ? <span /> : (
                          <button
                            type="button"
                            className="cl-sell"
                            disabled={!window.open || squad.filter((x) => x.position === p.position).length - 1 < MIN_BY_POSITION[p.position]}
                            title={squad.filter((x) => x.position === p.position).length - 1 < MIN_BY_POSITION[p.position] ? `${club.name} cannot sell their last ${p.position} players.` : undefined}
                            onClick={(e) => { e.stopPropagation(); setBid(p); }}
                          >Offer<small>{price}</small></button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      {look && (
        <PlayerStatsPanel
          player={look}
          source={statsSource}
          onClose={() => setLook(null)}
          subtitle={club.name}
          action={
            own
              ? listedIds.has(look.id)
                ? { label: "On the market", note: "He is listed for sale already", onClick: () => {}, disabled: true }
                : { label: "Sell him", note: `Ask your price for ${look.name}`, onClick: () => { setLook(null); setSell(look); } }
              : managed
                ? undefined
                : {
                    label: "Make an offer",
                    note: `${club.name} decide the price`,
                    onClick: () => { setLook(null); setBid(look); },
                    disabled: !window.open || squad.filter((x) => x.position === look.position).length - 1 < MIN_BY_POSITION[look.position],
                    title: !window.open ? "The transfer window is shut." : undefined,
                  }
          }
        />
      )}

      {sell && (
        <SellModal player={sell} warning={canSell(mine, sell)} onClose={() => setSell(null)} onList={(price) => listForSale(sell, price)} />
      )}

      {bid && (
        <BidModal
          player={bid}
          ask={askingPrice(ctx.userId, ctx.season, bid, squad)}
          userId={ctx.userId}
          season={ctx.season}
          matchday={ctx.matchday}
          balanceM={ctx.spendM}
          blocked={blocked}
          onClose={() => setBid(null)}
          onSign={(fee) => sign(bid, fee)}
        />
      )}
    </main>
  );
}
