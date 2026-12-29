"use client";

import Flag from "@/components/Flag";
import { useEffect, useRef, useState } from "react";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { marketValue, type Player } from "@/lib/football/squads";
import type { PlayerSeasonStats } from "@/lib/football/playerStats";
import { originLabel, originOf, realClubOf } from "@/lib/football/market";
import { respondToBid, fairPrice, type BidResult } from "@/lib/football/transfers";
import { absenceOn } from "@/lib/football/availability";
import { wageOf } from "@/lib/football/contracts";
import Icon from "@/components/Icon";
import { dealError } from "@/lib/football/dealing";
import "./transfers.css";

/* The sign goes before the symbol, the way every other negative on the site reads (-€1.2M).
   Without this a negative balance difference printed as "€-409.2M". */
const money = (m: number) => {
  const sign = m < 0 ? "-" : "";
  const abs = Math.abs(m);
  return abs >= 1000 ? `${sign}€${(abs / 1000).toFixed(2)}B` : `${sign}€${abs.toFixed(1)}M`;
};
export { money };

/**
 * Why an amount is refused: the amount and the money the club has, both named.
 *
 * This used to say "Your club cannot afford that offer.", which a manager reads as "you have no
 * money" even when he has plenty and the only thing wrong is the number he typed. The refusal is
 * about the amount, so it says the amount and the ceiling and leaves the balance out of it.
 */
export function overBalance(amount: number, balanceM: number): string | null {
  if (!(amount > balanceM)) return null;
  return `${money(amount)} is more than the ${money(balanceM)} your club has. The most you can pay is ${money(balanceM)}.`;
}

/** A player who cannot play the next match: an injury or a ban, said out loud in the transfer screens. */
function OutNote({ out }: { out: ReturnType<typeof absenceOn> }) {
  if (!out) return null;
  const when = out.from === out.to ? `matchday ${out.from}` : `matchdays ${out.from}-${out.to}`;
  return (
    <p className="tb-out" role="status">
      <b>Out:</b> {out.label}, {when}. An injured or banned player can still be signed - he only misses matches, so this is not why a deal would be refused.
    </p>
  );
}

export function sellerLabel(p: Player) {
  const origin = originOf(p.id);
  const real = realClubOf(p.id);
  if (origin && real) return `${real} · ${originLabel[origin]}`;
  return origin ? originLabel[origin] : (clubs.find((c) => c.id === p.club)?.name ?? p.club);
}

function Shell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div className="tb" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tb-panel gx-cut" role="dialog" aria-modal="true" aria-label={title}>
        <button ref={ref} type="button" className="tb-close" onClick={onClose} aria-label="Close">
          <Icon name="close" size={20} />
        </button>
        {children}
      </div>
    </div>
  );
}

function PlayerHead({ player, sub, stats }: { player: Player; sub: string; stats?: PlayerSeasonStats | null }) {
  const keeper = player.position === "GK";
  const played = stats?.played ?? 0;
  return (
    <>
      <div className="tb-head">
        <div className="tb-rate">
          <b>{player.rating}</b>
          <small>{player.position}</small>
        </div>
        <div>
          <h2><Flag code={player.nationality} />{player.name}</h2>
          <p>
            {player.age} years{player.nationality ? ` · ${player.nationality}` : ""} · {sub}
          </p>
          <p className="tb-value">Market value {money(marketValue(player))}</p>
          {/* the number in the badge is the player as he stands today: the game's own rating plus every
              training gain he has banked, so a trained player is not judged on his day-one figure */}
          <p className="tb-train">Overall {player.rating} today, training included</p>
        </div>
      </div>

      {/* what he has actually done this season, from the same record the squad's statistics panel reads */}
      {stats && (
        <>
          <ul className="tb-perf" aria-label="This season">
            <li><b>{stats.played}</b><small>Apps</small></li>
            {keeper ? (
              <>
                <li><b>{played ? stats.cleanSheets ?? 0 : "—"}</b><small>Clean sheets</small></li>
                <li><b>{played ? stats.conceded ?? 0 : "—"}</b><small>Conceded</small></li>
              </>
            ) : (
              <>
                <li><b>{stats.goals}</b><small>Goals</small></li>
                <li><b>{stats.assists}</b><small>Assists</small></li>
              </>
            )}
            <li><b>{stats.rating === null ? "—" : stats.rating.toFixed(1)}</b><small>Avg rating</small></li>
          </ul>
          {!played && <p className="tb-note">He has not been on the pitch this season yet, so there is nothing to judge him on.</p>}
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* buying: make an offer, the club answers                             */
/* ------------------------------------------------------------------ */

type Talks = { fails: number; day: number };

export function BidModal({
  player,
  ask,
  userId,
  season,
  matchday,
  balanceM,
  blocked,
  wageBill,
  wageBudget,
  absenceKey,
  stats,
  onClose,
  onSign,
}: {
  player: Player;
  /** the price the club wants (hidden from the manager until it answers) */
  ask: number;
  userId: string;
  season: string;
  matchday: number | null;
  balanceM: number;
  /** why the manager cannot sign anyone right now (window closed, squad full...) */
  blocked: string | null;
  /** his club's wage bill now, and the cap a club of its size carries (millions a year) */
  wageBill?: number;
  wageBudget?: number;
  /** the key the game works injuries out with: the room in a shared league, the manager alone otherwise */
  absenceKey?: string;
  /** what he has done this season, shown next to his overall */
  stats?: PlayerSeasonStats | null;
  onClose: () => void;
  onSign: (fee: number) => Promise<void>;
}) {
  const value = marketValue(player);
  const free = originOf(player.id) === "Free";
  const key = `gsm-talks:${userId}:${season}:${player.id}`;
  const today = matchday ?? 0;

  const [offer, setOffer] = useState(String(free ? Math.max(0.5, Math.round(value * 0.12 * 10) / 10) : value.toFixed(1)));
  const [phase, setPhase] = useState<"offer" | "thinking" | "answer" | "done">("offer");
  const [result, setResult] = useState<BidResult | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [talks, setTalks] = useState<Talks>({ fails: 0, day: today });

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null") as Talks | null;
      if (saved) setTalks(saved);
    } catch {
      /* no history */
    }
  }, [key]);

  /* What the signing does to the wage bill. The transfer budget is the club's balance to the euro, so
     cash almost never refuses a deal; the wage bill is the number that runs out, and it is shown here
     before the offer is sent rather than on the contracts screen afterwards. */
  const wage = wageOf(player);
  const billAfter = typeof wageBill === "number" ? Math.round((wageBill + wage) * 100) / 100 : null;
  const wageOver = billAfter !== null && typeof wageBudget === "number" && billAfter > wageBudget;

  const suspended = talks.fails >= 2 && talks.day === today;
  const amount = Math.max(0, Number(offer) || 0);
  const problem = blocked ?? overBalance(amount, balanceM);
  const out = absenceKey ? absenceOn(absenceKey, season, player.id, matchday ?? 1) : null;

  function send() {
    if (problem || suspended || amount <= 0) return;
    setPhase("thinking");
    setError("");

    window.setTimeout(() => {
      const answer = respondToBid(ask, amount);
      setResult(answer);
      setPhase("answer");

      if (answer.kind === "reject" || answer.kind === "counter") {
        const next: Talks = { fails: (talks.day === today ? talks.fails : 0) + 1, day: today };
        setTalks(next);
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* fine */
        }
      }
    }, 1400);
  }

  async function sign(fee: number) {
    if (fee > balanceM) {
      setError(overBalance(fee, balanceM) ?? "That fee is more than your club has.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSign(fee);
      setPhase("done");
    } catch (err) {
      console.error(err);
      setError(dealError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Shell title={`Offer for ${player.name}`} onClose={onClose}>
      <PlayerHead player={player} sub={sellerLabel(player)} stats={stats} />
      <OutNote out={out} />

      {phase === "done" ? (
        <div className="tb-stage tb-done">
          <div className="tb-stamp is-yes"><Icon name="check" size={34} /></div>
          <h3>Signed</h3>
          <p>{player.name} is now a player of your club.</p>
          <button type="button" className="gx-btn" onClick={onClose}>Back to the market</button>
        </div>
      ) : phase === "thinking" ? (
        <div className="tb-stage" role="status" aria-live="polite">
          <div className="tb-dots" aria-hidden="true"><i /><i /><i /></div>
          <p>{sellerLabel(player)} are considering your offer of {money(amount)}...</p>
        </div>
      ) : phase === "answer" && result ? (
        <div className="tb-stage" role="status" aria-live="polite">
          <div className={`tb-stamp is-${result.kind === "accept" ? "yes" : result.kind === "counter" ? "mid" : "no"}`}>
            <Icon name={result.kind === "accept" ? "check" : result.kind === "counter" ? "transfer" : "close"} size={34} />
          </div>
          <h3>{result.kind === "accept" ? "Offer accepted" : result.kind === "counter" ? "Counter offer" : "Offer rejected"}</h3>
          <p>{result.line}</p>
          {(result.kind === "accept" || result.kind === "counter") && (
            <div className="tb-actions">
              <button type="button" className="gx-btn" disabled={saving} onClick={() => sign(result.price)}>
                {saving ? "Signing..." : `Sign for ${money(result.price)}`}
              </button>
              <button type="button" className="tb-ghost" onClick={() => setPhase("offer")}>Walk away</button>
            </div>
          )}
          {result.kind === "reject" && (
            <div className="tb-actions">
              <button type="button" className="tb-ghost" onClick={() => setPhase("offer")}>
                {talks.fails >= 2 && talks.day === today ? "Talks suspended" : "Try a new offer"}
              </button>
            </div>
          )}
          {error && <p className="tb-error" role="alert">{error}</p>}
        </div>
      ) : (
        <div className="tb-stage">
          <label className="tb-label" htmlFor="tb-offer">Your offer (millions)</label>
          <div className="tb-input">
            <span>€</span>
            <input id="tb-offer" inputMode="decimal" value={offer} onChange={(e) => setOffer(e.target.value.replace(/[^0-9.]/g, ""))} />
            <span>M</span>
          </div>
          <div className="tb-quick" role="group" aria-label="Quick amounts">
            {[0.8, 1, 1.2, 1.5].map((f) => (
              <button key={f} type="button" onClick={() => setOffer((Math.round(value * f * 10) / 10).toString())}>
                {Math.round(f * 100)}%
              </button>
            ))}
          </div>

          <dl className="tb-facts">
            <div><dt>Your balance</dt><dd>{money(balanceM)}</dd></div>
            <div><dt>After the deal</dt><dd className={amount > balanceM ? "is-bad" : ""}>{money(balanceM - amount)}</dd></div>
            {billAfter !== null && typeof wageBudget === "number" && (
              <>
                <div><dt>His wage</dt><dd>{money(wage)}</dd></div>
                <div><dt>Wage bill after</dt><dd className={wageOver ? "is-bad" : ""}>{money(billAfter)}<em className="tb-cap">/{money(wageBudget)}</em></dd></div>
              </>
            )}
          </dl>

          {wageOver && billAfter !== null && typeof wageBudget === "number" && (
            <p className="tb-wage" dir="rtl" lang="ar">
              أجر {player.name} {money(wage)} في السنة هيوصل فاتورة الأجور لـ{money(billAfter)}، وسقف ناديك {money(wageBudget)}.
              الكاش مش هو اللي واقفلك (ميزانية الانتقالات هي رصيد النادي)، الأجور هي اللي معدّية: بيع لاعب أو جدّد بأجر أقل قبل ما تكمّل.
            </p>
          )}

          {suspended ? (
            <p className="tb-error" role="alert">The club has ended talks for today. Try again after the next matchday.</p>
          ) : problem ? (
            <p className="tb-error" role="alert">{problem}</p>
          ) : (
            <p className="tb-note">Clubs rarely sell below their price. Two failed offers end the talks until the next matchday.</p>
          )}

          <button type="button" className="gx-btn" onClick={send} disabled={!!problem || suspended || amount <= 0}>
            Send offer
          </button>
        </div>
      )}
    </Shell>
  );
}

/* ------------------------------------------------------------------ */
/* selling: put a player on the list                                   */
/* ------------------------------------------------------------------ */

export function SellModal({
  player,
  warning,
  onClose,
  onList,
}: {
  player: Player;
  /** why he cannot be sold (not enough players in his position) */
  warning: string | null;
  onClose: () => void;
  onList: (asking: number) => Promise<void>;
}) {
  const value = marketValue(player);
  const [price, setPrice] = useState(value.toFixed(1));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const amount = Math.max(0, Number(price) || 0);

  async function list() {
    if (warning || amount <= 0) return;
    setSaving(true);
    setError("");
    try {
      await onList(Math.round(amount * 10) / 10);
      setDone(true);
    } catch (err) {
      console.error(err);
      setError(dealError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Shell title={`Sell ${player.name}`} onClose={onClose}>
      <PlayerHead player={player} sub="Your player" />

      {done ? (
        <div className="tb-stage tb-done">
          <div className="tb-stamp is-yes"><Icon name="check" size={34} /></div>
          <h3>Sold today</h3>
          <p>A club that matches {money(amount)} takes him at once. If none does, he goes today for about {money(fairPrice(player))}. The money is already in your balance.</p>
          <button type="button" className="gx-btn" onClick={onClose}>Done</button>
        </div>
      ) : (
        <div className="tb-stage">
          <label className="tb-label" htmlFor="tb-price">Your asking price (millions)</label>
          <div className="tb-input">
            <span>€</span>
            <input id="tb-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ""))} />
            <span>M</span>
          </div>
          <div className="tb-quick" role="group" aria-label="Price presets">
            {[
              ["Quick sale", 0.85],
              ["Fair", 1],
              ["Ambitious", 1.3],
            ].map(([label, f]) => (
              <button key={label as string} type="button" onClick={() => setPrice((Math.round(value * (f as number) * 10) / 10).toString())}>
                {label}
              </button>
            ))}
          </div>
          <p className="tb-note">
            He stays on the market from now until midnight (Cairo time), so other managers can see him and buy. A club may pay your price at any moment of the day. If none does by midnight, he goes for a fair price of about {money(fairPrice(player))}.
          </p>
          {warning && <p className="tb-error" role="alert">{warning}</p>}
          {error && <p className="tb-error" role="alert">{error}</p>}
          <button type="button" className="gx-btn" onClick={list} disabled={saving || !!warning || amount <= 0}>
            {saving ? "Listing..." : "Put up for sale"}
          </button>
        </div>
      )}
    </Shell>
  );
}

/* ------------------------------------------------------------------ */
/* an offer to another manager: he decides                             */
/* ------------------------------------------------------------------ */

export function OfferModal({
  player,
  manager,
  balanceM,
  blocked,
  asking,
  absenceKey,
  season,
  matchday,
  stats,
  onClose,
  onSend,
}: {
  player: Player;
  manager: string;
  balanceM: number;
  blocked: string | null;
  /** the asking price when the player is listed for sale */
  asking?: number;
  /** the key the game works injuries out with: the room in a shared league, the manager alone otherwise */
  absenceKey?: string;
  /** the season and matchday the injury is asked about */
  season?: string;
  matchday?: number | null;
  /** what he has done this season, shown next to his overall */
  stats?: PlayerSeasonStats | null;
  onClose: () => void;
  onSend: (amount: number) => Promise<void>;
}) {
  const value = asking ?? marketValue(player);
  const [offer, setOffer] = useState(value.toFixed(1));
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const amount = Math.round(Math.max(0, Number(offer) || 0) * 10) / 10;
  const problem = blocked ?? overBalance(amount, balanceM);
  const out = absenceKey && season ? absenceOn(absenceKey, season, player.id, matchday ?? 1) : null;

  async function send() {
    if (problem || amount <= 0) return;
    setSaving(true);
    setError("");
    try {
      await onSend(amount);
      setDone(true);
    } catch (err) {
      console.error(err);
      setError(dealError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Shell title={`Offer for ${player.name}`} onClose={onClose}>
      <PlayerHead player={player} sub={`${manager}'s player`} stats={stats} />
      <OutNote out={out} />
      {done ? (
        <div className="tb-stage tb-done">
          <div className="tb-stamp is-yes"><Icon name="check" size={34} /></div>
          <h3>Offer sent</h3>
          <p>{manager} can accept, refuse or answer with another price. You will see the answer in Negotiations.</p>
          <button type="button" className="gx-btn" onClick={onClose}>Done</button>
        </div>
      ) : (
        <div className="tb-stage">
          <label className="tb-label" htmlFor="tb-moffer">Your offer (millions)</label>
          <div className="tb-input">
            <span>€</span>
            <input id="tb-moffer" inputMode="decimal" value={offer} onChange={(e) => setOffer(e.target.value.replace(/[^0-9.]/g, ""))} />
            <span>M</span>
          </div>
          <div className="tb-quick" role="group" aria-label="Quick amounts">
            {[0.8, 1, 1.2, 1.5].map((f) => (
              <button key={f} type="button" onClick={() => setOffer((Math.round(value * f * 10) / 10).toString())}>{Math.round(f * 100)}%</button>
            ))}
          </div>
          <dl className="tb-facts">
            {asking !== undefined && <div><dt>Asking price</dt><dd>{money(asking)}</dd></div>}
            <div><dt>Your balance</dt><dd>{money(balanceM)}</dd></div>
            <div><dt>After the deal</dt><dd className={amount > balanceM ? "is-bad" : ""}>{money(balanceM - amount)}</dd></div>
          </dl>
          {problem ? <p className="tb-error" role="alert">{problem}</p> : <p className="tb-note">{manager} decides. Nothing is paid until he accepts.</p>}
          {error && <p className="tb-error" role="alert">{error}</p>}
          <button type="button" className="gx-btn" onClick={send} disabled={saving || !!problem || amount <= 0}>{saving ? "Sending..." : "Send offer"}</button>
        </div>
      )}
    </Shell>
  );
}
