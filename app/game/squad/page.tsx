"use client";

import Flag from "@/components/Flag";
import { pushPref } from "@/lib/prefsSync";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import {
  bestEleven,
  formations,
  teamRating,
  type FormationName,
  type Player,
  type Position,
} from "@/lib/football/squads";
import { matchEffect, savedEleven, savedExtras, slotPositions } from "@/lib/football/strength";
import { kitOf } from "@/lib/football/kits";
import { absenceOn, yellowsOf, YELLOWS_FOR_BAN } from "@/lib/football/availability";
import { useTransfers } from "@/lib/football/useTransfers";
import { resolveNextMatch } from "@/lib/football/nextMatch";
import PlayerPhoto from "@/components/PlayerPhoto";
import PlayerStatsPanel from "@/components/PlayerStatsPanel";
import GsmMark from "@/components/GsmMark";
import GameMenu from "@/components/GameMenu";
import Icon from "@/components/Icon";
import "./squad.css";
import "./lineup.css";
import "./lineup-skin.css";
import "./lineup-cards.css";
import "./lineup-premium.css";
import "./lineup-broadcast.css";
import "./lineup-field.css";
import "@/app/game/scale.css";

type Filter = "ALL" | Position;

/** run something the screen only decorates with, and keep the screen if it fails */
function guarded<T>(run: () => T, fallback: T): T {
  try {
    return run();
  } catch {
    return fallback;
  }
}

const ORDER: Position[] = ["GK", "DF", "MF", "FW"];
const formationNames = Object.keys(formations) as FormationName[];

/** black or white text, whichever reads on the club's colour */
function inkOn(colour: string) {
  if (!colour.startsWith("#")) return "#ffffff";
  const hex = colour.length === 4 ? colour.slice(1).split("").map((c) => c + c).join("") : colour.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150 ? "#101018" : "#ffffff";
}

/** +7.0, -1.5, 0.0 */
function signed(n: number) {
  return `${n > 0 ? "+" : ""}${n.toFixed(1)}`;
}

function tone(rating: number) {
  return rating >= 85 ? "elite" : rating >= 78 ? "high" : rating >= 70 ? "mid" : "low";
}

/** the game's own bench shape: one goalkeeper and two of every other line, seven in all */
const BENCH_SIZE: Record<Position, number> = { GK: 1, DF: 2, MF: 2, FW: 2 };

/**
 * The saved seven, kept only where it still makes sense: the player is still at the club, is not in the
 * eleven, and the shape holds. Anything that fails is dropped, so a sale or a formation change can never
 * leave the bench short of a keeper or with a man who is already starting.
 */
function cleanBench(raw: unknown, players: Player[], starters: string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map(players.map((p) => [p.id, p]));
  const count: Record<Position, number> = { GK: 0, DF: 0, MF: 0, FW: 0 };
  const out: string[] = [];
  for (const id of raw) {
    const p = typeof id === "string" ? byId.get(id) : undefined;
    if (!p || starters.includes(p.id) || out.includes(p.id)) continue;
    if (count[p.position] >= BENCH_SIZE[p.position]) continue;
    count[p.position] += 1;
    out.push(p.id);
  }
  return out;
}

export default function SquadPage() {
  const router = useRouter();
  const { ctx, loading, error: loadError, reload: reloadClub } = useTransfers();
  const [formation, setFormation] = useState<FormationName>("4-3-3");
  /** the eleven in slot order: goalkeeper, then the defenders, midfielders and forwards of the formation */
  const [starters, setStarters] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [showAll, setShowAll] = useState(false);
  const [formsOpen, setFormsOpen] = useState(false);
  const [subsOpen, setSubsOpen] = useState(false);
  /** which list the sheet shows: the bench, or the eleven when a substitute needs a starter to replace */
  const [sheetStep, setSheetStep] = useState<"bench" | "eleven" | "edit">("bench");
  /** the seven on the bench, his choice; empty means the game works them out for him */
  const [benchPick, setBenchPick] = useState<string[] | null>(null);
  /** true once the bench is edited on this device: until then a save must not rewrite it */
  const [benchEdited, setBenchEdited] = useState(false);
  const [note, setNote] = useState("");
  const [nextTie, setNextTie] = useState<{ club: string; comp: string | null; matchday: number } | null>(null);
  const [captain, setCaptain] = useState<string | undefined>();
  const [penalty, setPenalty] = useState<string | undefined>();
  /** the player whose statistics are open */
  const [look, setLook] = useState<Player | null>(null);

  const clubId = ctx?.clubId ?? "";
  const userId = ctx?.userId ?? "";
  // the club's kit colours: the cards and the pitch trim wear them
  const [kit, kitAlt] = kitOf(clubId);
  const club = clubs.find((c) => c.id === clubId);
  const players = useMemo(() => (ctx ? (ctx.state.squads[ctx.clubId] ?? []) : []), [ctx]);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  /** who cannot play the next match (injury or ban), and the yellow cards of the season */
  // worked out once per squad (reading the card log is slow when repeated for every card)
  const status = useMemo(() => {
    const m = new Map<string, { out: ReturnType<typeof absenceOn>; yc: number }>();
    if (!ctx) return m;
    // who is out is asked of the match this screen names: the cup counts absences at its own
    // day in the season, so asking at the league matchday would ban a man the tie can field
    const absenceAt = nextTie?.matchday ?? ctx.matchday;
    for (const p of players) {
      let out: ReturnType<typeof absenceOn> = null;
      let yc = 0;
      try {
        out = absenceAt ? absenceOn(ctx.roomId ?? ctx.userId, ctx.season, p.id, absenceAt) : null;
        yc = yellowsOf(p.id, ctx.season);
      } catch { /* no status */ }
      m.set(p.id, { out, yc });
    }
    return m;
  }, [ctx, players, nextTie?.matchday]);
  const outOf = (p: Player) => status.get(p.id)?.out ?? null;
  const yellows = (p: Player) => status.get(p.id)?.yc ?? 0;

  // which match this eleven is being set up for: the cup tie, the league game, or a continental night
  useEffect(() => {
    if (!ctx?.userId || !ctx.clubId) return;
    let off = false;
    (async () => {
      try {
        const best = await resolveNextMatch(supabase, { userId: ctx.userId, clubId: ctx.clubId, leagueId: ctx.leagueId });
        if (!off && best) setNextTie({ club: best.club, comp: best.comp, matchday: best.matchday });
      } catch {
        /* the header keeps just the club name */
      }
    })();
    return () => { off = true; };
  }, [ctx?.userId, ctx?.clubId, ctx?.leagueId]);

  // the lineup this manager saved before (kept on this device)
  useEffect(() => {
    if (!ctx || ready) return;
    let name: FormationName = "4-3-3";
    let ids = bestEleven(players, name).map((p) => p.id);
    try {
      const saved = JSON.parse(localStorage.getItem(`gsm-lineup:${ctx.userId}:${ctx.clubId}`) ?? "null");
      // his own eleven, with only the slots whose player has left the club filled from the squad
      const picked = savedEleven(saved, players);
      if (picked) {
        name = picked.formation;
        ids = picked.starters.map((p) => p.id);
      } else if (saved && formationNames.includes(saved.formation)) {
        name = saved.formation;
        ids = bestEleven(players, name).map((p) => p.id);
      }
    } catch {
      /* a fresh lineup is fine */
    }
    try {
      const savedRow = JSON.parse(localStorage.getItem(`gsm-lineup:${ctx.userId}:${ctx.clubId}`) ?? "null");
      const seven = cleanBench(savedRow?.bench, players, ids);
      if (Array.isArray(savedRow?.bench)) setBenchPick(seven);
    } catch {
      /* the game's own seven is fine */
    }
    const ex = savedExtras(ctx.userId, ctx.clubId);
    setCaptain(ex.captain);
    setPenalty(ex.penalty);
    setFormation(name);
    setStarters(ids);
    setReady(true);
  }, [ctx, ready, players, byId]);


  /** the lineup this device holds: the preferences sync keeps it equal to the account's copy */
  function storedLineup(): { bench?: unknown } | null {
    try {
      return JSON.parse(localStorage.getItem(`gsm-lineup:${userId}:${clubId}`) ?? "null");
    } catch {
      return null;
    }
  }

  /** the bench already saved on the account, as this device last synced it */
  function storedBench(): string[] | null {
    const stored = storedLineup();
    return Array.isArray(stored?.bench) ? (stored!.bench as string[]) : null;
  }

  function save(name: FormationName, ids: string[], extra?: { captain?: string; penalty?: string }, seven?: string[]) {
    const cap = extra ? extra.captain : captain;
    const pen = extra ? extra.penalty : penalty;
    setFormation(name);
    setStarters(ids);
    // The bench is written only from what the account already holds, or from an edit made here in this
    // session. A browser's own memory of the bench must never overwrite, shrink or drop the saved one:
    // that is how a tap on the pitch once cost a manager his reserve keeper.
    const saved = storedBench();
    const source = seven ?? (benchEdited ? benchPick : saved ?? benchPick);
    const bench = source ? cleanBench(source, players, ids) : saved ? cleanBench(saved, players, ids) : undefined;
    setBenchPick(bench ?? null);
    try {
      localStorage.setItem(`gsm-lineup:${userId}:${clubId}`, JSON.stringify({ formation: name, starters: ids, slots: true, captain: cap, penalty: pen, bench }));
      pushPref(`gsm-lineup:${userId}:${clubId}`);
    } catch {
      /* the lineup still works for this visit */
    }
  }

  /** the seven he picked, kept in the same object as the eleven and pushed the same way */
  function saveBench(next: string[]) {
    const seven = cleanBench(next, players, starters);
    setBenchEdited(true);
    setBenchPick(seven);
    try {
      localStorage.setItem(`gsm-lineup:${userId}:${clubId}`, JSON.stringify({ formation, starters, slots: true, captain, penalty, bench: seven }));
      pushPref(`gsm-lineup:${userId}:${clubId}`);
    } catch {
      /* the bench still works for this visit */
    }
  }

  function changeFormation(name: FormationName) {
    setPicked(null);
    setNote("");
    save(name, bestEleven(players, name).map((p) => p.id));
  }

  /** Tap a player to pick him up, tap another: they change places. Starters swap slots, a substitute
   *  takes a starter's slot. A second tap on the same player opens his card instead, and lets him go. */
  function tapPlayer(p: Player) {
    setNote("");
    // One tap picks a player up for a swap. The card is the second tap, on the same player, so a
    // manager reading two players' cards one after another never changes his eleven by accident:
    // opening the card lets go of the selection before it opens.
    if (!picked) { setPicked(p.id); return; }
    if (picked === p.id) { setPicked(null); setLook(p); return; }

    const a = starters.includes(picked);
    const b = starters.includes(p.id);
    if (!a && !b) return setPicked(p.id); // two substitutes: nothing to swap

    const incoming = a && b ? null : byId.get(a ? p.id : picked);
    const gone = incoming ? outOf(incoming) : null;
    if (incoming && gone) { setPicked(null); return setNote(`${incoming.name} cannot play the next match: ${gone.label}.`); }
    const next = starters.map((id) => (id === picked ? p.id : id === p.id ? picked : id));
    const cameOn = next.find((id) => !starters.includes(id));
    const wentOff = starters.find((id) => !next.includes(id));
    const base = benchPick ?? storedBench();
    const seven = cleanBench(
      [...(base ?? []).filter((id) => id !== cameOn), ...(wentOff ? [wentOff] : [])],
      players,
      next
    );
    save(formation, next, undefined, benchPick !== null || storedBench() ? seven : undefined);
    setPicked(null);
    const slots = slotPositions(formation);
    const msgs = next
      .map((id, i) => ({ pl: byId.get(id), slot: slots[i] }))
      .filter((x) => x.pl && (x.pl.id === p.id || x.pl.id === picked) && x.pl.position !== x.slot)
      .map((x) => `${x.pl!.name} is a ${x.pl!.position} playing as ${x.slot}: his rating counts for less there.`);
    if (msgs.length) setNote(msgs.join(" "));
  }

  const eleven = starters.map((id) => byId.get(id)!).filter(Boolean);
  const outStarters = eleven.filter((p) => outOf(p));
  const bench = players.filter((p) => !starters.includes(p.id)).sort((a, b) => b.rating - a.rating);
  // the two numbers beside the eleven are decoration: a surprise in the strength or the
  // availability path loses the numbers, never the screen
  const rating = guarded(() => teamRating(eleven.length ? eleven : players, formation), 0);
  // the same number the tactics board and the match itself use: this eleven plus this tactic
  const effect = guarded(() => matchEffect(userId, clubId, eleven, formation), { xi: 0, tactics: 0, total: 0 });
  // the bench: one goalkeeper and two of every other line, his choice when he has made one
  const derived = ORDER.map((g) => ({ g, list: bench.filter((p) => p.position === g && !outOf(p)).slice(0, BENCH_SIZE[g]) }));
  const chosen = benchPick !== null
    ? ORDER.map((g) => ({ g, list: benchPick.map((id) => byId.get(id)).filter((p): p is Player => !!p && p.position === g) }))
    : derived;
  const onBench = new Set(chosen.flatMap(({ list }) => list).map((p) => p.id));
  const offBench = players.filter((p) => !starters.includes(p.id) && !onBench.has(p.id));
  const everyone = filter === "ALL" ? bench : bench.filter((p) => p.position === filter);

  if (loading || !ctx || !ready) {
    // a load that failed says so and offers the retry, instead of spinning forever
    if (!loading && loadError) {
      return (
        <main className="fx-loading">
          <GsmMark size={60} />
          <p>{loadError}</p>
          <button type="button" className="gx-btn" onClick={() => void reloadClub()}>Try again</button>
        </main>
      );
    }
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Loading your squad...</p>
      </main>
    );
  }

  // the pitch from the forwards down to the goalkeeper; each line is a run of slots
  const shape = { GK: 1, ...formations[formation] };
  let at = 0;
  const lines = ORDER.map((g) => {
    const list = Array.from({ length: shape[g] }, (_, k) => ({ slot: g, idx: at + k, p: byId.get(starters[at + k]) }));
    at += shape[g];
    return { key: g, list };
  }).reverse();
  const pickedPlayer = picked ? byId.get(picked) ?? null : null;
  /** what the statistics panel reads: this season's matches, with this career's deals and training */
  const statsSource = { matches: ctx.matches, leagueKey: ctx.leagueKey };

  const roleName: Record<Position, string> = { GK: "Goalkeeper", DF: "Defender", MF: "Midfielder", FW: "Forward" };
  const groupName: Record<Position, string> = { GK: "Goalkeepers", DF: "Defenders", MF: "Midfielders", FW: "Forwards" };

  /** a card tapped inside the sheet. A tap that pairs a starter with a substitute finishes the swap and the
   *  sheet closes; picking a substitute on his own keeps the sheet open and turns it to the eleven, so the
   *  second tap of the pair happens in the same place instead of behind the sheet. */
  function tapSubSheet(p: Player) {
    const beforeIsStarter = !!picked && starters.includes(picked);
    const isStarter = starters.includes(p.id);
    tapPlayer(p);
    if (isStarter || beforeIsStarter) {
      setSubsOpen(false);
      setSheetStep("bench");
      return;
    }
    setSheetStep("eleven");
  }

  function closeSheet() {
    setSubsOpen(false);
    setSheetStep("bench");
    setShowAll(false);
  }

  const badges = (p: Player, cls = "lu") => {
    const a = outOf(p);
    const y = yellows(p);
    if (!a && !y) return null;
    return (
      <span className={`${cls}-flags`}>
        {a && <i className={`${cls}-out is-${a.kind}`} title={a.label}>{a.kind === "ban" ? "BAN" : "INJ"}</i>}
        {y > 0 && <i className={`${cls}-yc ${y >= YELLOWS_FOR_BAN - 1 ? "is-warn" : ""}`} title={`${y} yellow card${y === 1 ? "" : "s"} this season. ${YELLOWS_FOR_BAN} means a ban.`}>{y}</i>}
      </span>
    );
  };

  /** a square card: the photo (or the player's initials when there is none), the overall, his position and name */
  const card = (p: Player, opts: { slot?: Position; small?: boolean; onTap: () => void }) => {
    const off = !!opts.slot && p.position !== opts.slot;
    const gone = outOf(p);
    return (
      <button key={p.id} type="button" data-pos={p.position}
        className={`fc-card t-${tone(p.rating)} ${opts.small ? "is-small" : ""} ${picked === p.id ? "is-picked" : ""} ${off ? "is-off" : ""} ${gone ? "is-out" : ""}`}
        onClick={opts.onTap}
        aria-pressed={picked === p.id}
        aria-label={`${p.name}, ${p.position}${off ? ` playing as ${opts.slot}` : ""}, rating ${p.rating}${captain === p.id ? ", captain" : ""}${penalty === p.id ? ", penalty taker" : ""}${gone ? `, out: ${gone.label}` : ""}`}>
        <span className="fc-photo" aria-hidden="true">
          <PlayerPhoto player={p} />
        </span>
        {badges(p, "fc")}
        <span className="fc-top"><em className="fc-pos">{off ? `${p.position}>${opts.slot}` : p.position}</em></span>
        {(captain === p.id || penalty === p.id) && (
          <span className="fc-roles">
            {captain === p.id && <i className="fc-cap" title="Captain">C</i>}
            {penalty === p.id && <i className="fc-pk" title="Penalty taker">P</i>}
          </span>
        )}
        <b className="fc-rate">{p.rating}</b>
        <span className="fc-name"><Flag code={p.nationality} />{p.name}</span>
      </button>
    );
  };

  return (
    <main className="lu" style={{ "--kit": kit, "--kit-2": kitAlt, "--kit-ink": inkOn(kit) } as CSSProperties}>
      <div className="lu-bg" aria-hidden="true" />

      <header className="lu-top">
        <button type="button" className="lu-icon" onClick={() => router.push("/game/dashboard")} aria-label="Back to the dashboard">
          <Icon name="arrow-left" size={22} />
        </button>
        <GameMenu />
        <div className="lu-title">
          {club?.logo && (
            <span className="lu-crest">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={club.logo} alt="" />
            </span>
          )}
          <div>
            <small>{club?.name}</small>
            <strong>Lineups</strong>
            {nextTie && (
              <em className="lu-next">
                Next: {clubs.find((c) => c.id === nextTie.club)?.name ?? nextTie.club}
                {nextTie.comp ? ` · ${nextTie.comp}` : " · League"}
                {" - this eleven is what plays it."}
              </em>
            )}
          </div>
        </div>
        <dl className="lu-kpis">
          <div><dt>Rating</dt><dd>{rating}</dd></div>
          <div title={`Rating points this side adds in a match: your eleven ${signed(effect.xi)}, your tactics ${signed(effect.tactics)}`}><dt>Effect</dt><dd className={effect.total >= 0 ? "is-up" : "is-down"}>{signed(effect.total)}</dd></div>
        </dl>
        <div className="lu-actions">
          <div className="lu-formwrap">
            <button type="button" className="lu-btn" aria-haspopup="listbox" aria-expanded={formsOpen} onClick={() => setFormsOpen((v) => !v)}>
              <Icon name="table" size={18} /><span>{formation}</span>
            </button>
            {formsOpen && (
              <div className="lu-forms" role="listbox" aria-label="Formation">
                {formationNames.map((f) => (
                  <button key={f} type="button" role="option" aria-selected={f === formation} className={f === formation ? "is-on" : ""}
                    onClick={() => { changeFormation(f); setFormsOpen(false); }}>
                    {f}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button type="button" className="lu-btn" onClick={() => router.push("/game/tactics")}>
            <Icon name="tactics" size={18} /><span>Tactics</span>
          </button>
          <button type="button" className="lu-btn lu-subs" onClick={() => { setShowAll(false); setSheetStep(picked && starters.includes(picked) ? "bench" : "edit"); setSubsOpen(true); }} aria-haspopup="dialog" aria-expanded={subsOpen}>
            <span>Subs</span><b>{onBench.size}</b>
          </button>
        </div>
      </header>

      <section className="lu-pitch" aria-label="Starting eleven">
        <div className="lu-marks" aria-hidden="true">
          <i className="lu-box lu-box-t" /><i className="lu-six lu-six-t" /><i className="lu-spot lu-spot-t" />
          <i className="lu-circle" />
          <i className="lu-spot lu-spot-b" /><i className="lu-six lu-six-b" /><i className="lu-box lu-box-b" />
          <i className="lu-corner lu-corner-tl" /><i className="lu-corner lu-corner-tr" />
          <i className="lu-corner lu-corner-bl" /><i className="lu-corner lu-corner-br" />
        </div>
        {lines.map((line) => (
          <div key={line.key} className="lu-line">
            {line.list.map(({ slot, p }) => p && card(p, { slot, onTap: () => tapPlayer(p) }))}
          </div>
        ))}
      </section>

      {pickedPlayer && (
        <div className="lu-picks" role="group" aria-label="Roles">
          <button type="button" className="lu-stats-btn" onClick={() => setLook(pickedPlayer)}>
            Statistics
          </button>
          {starters.includes(pickedPlayer.id) && (
            <>
              <button type="button" className={captain === pickedPlayer.id ? "is-on" : ""} onClick={() => { const v = captain === pickedPlayer.id ? undefined : pickedPlayer.id; setCaptain(v); save(formation, starters, { captain: v, penalty }); }}>
                {captain === pickedPlayer.id ? "Captain ✓" : "Make captain"}
              </button>
              <button type="button" className={penalty === pickedPlayer.id ? "is-on" : ""} onClick={() => { const v = penalty === pickedPlayer.id ? undefined : pickedPlayer.id; setPenalty(v); save(formation, starters, { captain, penalty: v }); }}>
                {penalty === pickedPlayer.id ? "Penalty taker ✓" : "Penalty taker"}
              </button>
            </>
          )}
        </div>
      )}

      {look && <PlayerStatsPanel player={look} source={statsSource} onClose={() => setLook(null)} subtitle={club?.name} />}

      <p className="lu-hint" role="status">
        {note || (!pickedPlayer && outStarters.length
          ? `${outStarters.map((p) => p.name).join(", ")} cannot play the next match. Tap him, then a substitute, to replace him.`
          : pickedPlayer
          ? `${pickedPlayer.name} picked. Tap a ${starters.includes(pickedPlayer.id) ? "starter to swap places, or open Subs to bring a substitute on" : "starter to bring him on"}.`
          : "Tap a player, then another, to change their places. Tap him twice to see his card.")}
      </p>

      {subsOpen && (
        <div className="lu-veil" onClick={closeSheet}>
          <section className="lu-sheet" role="dialog" aria-label="Substitutes" onClick={(e) => e.stopPropagation()}>
            <header>
              <strong>Substitutes</strong>
              <span>{sheetStep === "edit"
                ? "Tap a player to put him on the bench, or one of the seven to take him off"
                : pickedPlayer && starters.includes(pickedPlayer.id)
                ? `Pick who replaces ${pickedPlayer.name}`
                : sheetStep === "eleven" && pickedPlayer
                ? `Pick the starter ${pickedPlayer.name} replaces`
                : "Pick a substitute, then the starter he replaces"}</span>
              <button type="button" className="lu-toggle" aria-pressed={showAll} onClick={() => { setShowAll((v) => !v); setSheetStep("bench"); }}>{showAll ? "Chosen bench" : "All players"}</button>
              <button type="button" className="lu-toggle" aria-pressed={sheetStep === "edit"} onClick={() => setSheetStep(sheetStep === "edit" ? "bench" : "edit")}>{sheetStep === "edit" ? "Done" : "Edit the seven"}</button>
              <button type="button" className="lu-icon" onClick={closeSheet} aria-label="Close"><Icon name="close" size={20} /></button>
            </header>

            {sheetStep === "edit" ? (
              <div className="lu-bench-editor">
                <p className="lu-none">On the bench: {chosen.flatMap(({ list }) => list).length} of 7</p>
                <div className="lu-bench lu-selected-seven" aria-label="Chosen substitutes">
                  {chosen.flatMap(({ list }) => list).map((p) => card(p, { small: true, onTap: () => saveBench([...onBench].filter((id) => id !== p.id)) }))}
                </div>
                <p className="lu-none">Everyone else{note && <span role="status"> · {note}</span>}</p>
                <div className="lu-bench lu-other-reserves" aria-label="Other reserves">
                  {offBench.map((p) => card(p, { small: true, onTap: () => {
                    if (outOf(p)) return setNote(`${p.name} cannot play the next match.`);
                    const same = chosen.find(({ g }) => g === p.position)?.list ?? [];
                    if (same.length >= BENCH_SIZE[p.position]) return setNote(`Take a ${roleName[p.position].toLowerCase()} off the bench first.`);
                    saveBench([...onBench, p.id]);
                    setNote("");
                  } }))}
                </div>
              </div>
            ) : sheetStep === "eleven" ? (
              <div className="lu-bench lu-eleven">
                {eleven.map((p) => card(p, { small: true, onTap: () => tapSubSheet(p) }))}
              </div>
            ) : !showAll ? (
              <div className="lu-bench">
                {chosen.flatMap(({ list }) => list).map((p) => card(p, { small: true, onTap: () => tapSubSheet(p) }))}
              </div>
            ) : (
              <>
                <div className="lu-tabs" role="tablist" aria-label="Filter by position">
                  {(["ALL", "GK", "DF", "MF", "FW"] as Filter[]).map((f) => (
                    <button key={f} type="button" role="tab" aria-selected={filter === f} className={filter === f ? "is-on" : ""} onClick={() => setFilter(f)}>{f === "ALL" ? "All" : f}</button>
                  ))}
                </div>
                <div className="lu-all">
                  {everyone.map((p) => card(p, { small: true, onTap: () => tapSubSheet(p) }))}
                  {everyone.length === 0 && <p className="lu-none">No substitutes in this position.</p>}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
