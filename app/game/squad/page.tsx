"use client";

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
import { absenceOn, yellowsOf } from "@/lib/football/availability";
import { useTransfers } from "@/lib/football/useTransfers";
import { resolveNextMatch } from "@/lib/football/nextMatch";
import SquadCard, { sheetMetal } from "@/components/SquadCard";
import SubsSheet, { BENCH_TOTAL, type BenchFilter } from "@/components/SubsSheet";
import PlayerStatsPanel from "@/components/PlayerStatsPanel";
import GsmMark from "@/components/GsmMark";
import GameMenu from "@/components/GameMenu";
import Icon from "@/components/Icon";
import PitchLines from "./PitchLines";
import "./team-sheet.css";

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

/** where a line of n players stands across the pitch: the fraction of its width at each end */
const EDGE = [0.5, 0.5, 0.32, 0.2, 0.13, 0.09];
/** where card k of n stands, as a fraction across the pitch */
const across = (k: number, n: number) => (n === 1 ? 0.5 : EDGE[n] + (k * (1 - 2 * EDGE[n])) / (n - 1));
/** the average overall of the men in these places */
const mean = (list: Player[]) => (list.length ? Math.round(list.reduce((t, p) => t + p.rating, 0) / list.length) : 0);

/** +7.0, -1.5, 0.0 */
function signed(n: number) {
  return `${n > 0 ? "+" : ""}${n.toFixed(1)}`;
}

/**
 * The saved seven, kept only where it still makes sense: the player is still at the club and is not in
 * the eleven. Any player can be on the bench, whatever his position: the only limit is the seven places.
 * Anything that fails is dropped, so a sale or a formation change can never leave a man on the bench who
 * is already starting.
 */
function cleanBench(raw: unknown, players: Player[], starters: string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map(players.map((p) => [p.id, p]));
  const out: string[] = [];
  for (const id of raw) {
    const p = typeof id === "string" ? byId.get(id) : undefined;
    if (!p || starters.includes(p.id) || out.includes(p.id)) continue;
    if (out.length >= BENCH_TOTAL) break;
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
  const [filter, setFilter] = useState<BenchFilter>("ALL");
  const [formsOpen, setFormsOpen] = useState(false);
  const [subsOpen, setSubsOpen] = useState(false);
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
        yc = yellowsOf(p.id, ctx.season, ctx.matchday ?? 1);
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
  const effect = guarded(() => matchEffect(userId, clubId, eleven, formation), { xi: 0, tactics: 0, captain: 0, total: 0 });
  // the seven: his own pick, or the best seven who can play. Any player goes on the bench, whatever his
  // position: the only limit is the seven places.
  const benchIds = benchPick ?? bench.filter((p) => !outOf(p)).slice(0, BENCH_TOTAL).map((p) => p.id);
  const benchList = benchIds.map((id) => byId.get(id)).filter((p): p is Player => !!p);
  const onBench = new Set(benchList.map((p) => p.id));
  const offBench = bench.filter((p) => !onBench.has(p.id));
  const everyone = filter === "ALL" ? offBench : offBench.filter((p) => p.position === filter);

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
  const statsSource = { matches: ctx.matches };

  /** a card tapped inside the sheet: it either finishes a substitution or picks a man up, and the sheet
   *  closes so the next tap lands on the pitch, where the eleven are. */
  function tapSubSheet(p: Player) {
    tapPlayer(p);
    closeSheet();
  }

  function closeSheet() {
    setSubsOpen(false);
  }

  /** a player's card, with the state this screen holds: picked, captain, penalty taker, out, carded */
  const card = (p: Player, opts: { slot?: Position; swap?: boolean; delay?: number; label?: string; onTap: () => void }) => (
    <SquadCard
      key={p.id}
      player={p}
      slot={opts.slot}
      picked={picked === p.id}
      swap={opts.swap}
      delay={opts.delay}
      label={opts.label}
      captain={captain === p.id}
      penalty={penalty === p.id}
      out={outOf(p)}
      yellows={yellows(p)}
      onTap={opts.onTap}
    />
  );

  /** who lights up on the bench: the men in the picked starter's position who can play */
  const pickedStarts = !!pickedPlayer && starters.includes(pickedPlayer.id);
  const pickedSlot = pickedStarts ? slotPositions(formation)[starters.indexOf(pickedPlayer!.id)] : null;
  const canSwap = (p: Player) => !!pickedSlot && p.position === pickedSlot && !outOf(p);

  const opponent = nextTie ? clubs.find((c) => c.id === nextTie.club) : null;
  const units = (["FW", "MF", "DF"] as const).map((key) => ({
    key,
    name: key === "FW" ? "Attack" : key === "MF" ? "Midfield" : "Defence",
    // the keeper is counted with the defence
    value: mean(lines.filter((l) => l.key === key || (key === "DF" && l.key === "GK")).flatMap((l) => l.list.flatMap((x) => (x.p ? [x.p] : [])))),
  }));

  return (
    <main className="tsh">
      <header className="tsh-top">
        <button type="button" className="tsh-ico" onClick={() => router.push("/game/dashboard")} aria-label="Back to the dashboard">
          <Icon name="arrow-left" size={22} />
        </button>
        <div className="tsh-title">
          <h1>Team sheet</h1>
          <span>{nextTie ? `${nextTie.comp ?? "League"} · next match` : club?.name}</span>
        </div>
        <div className={`tsh-mid${note || pickedPlayer || outStarters.length ? " is-live" : ""}`}>
        <div className="tsh-tie" aria-label={opponent ? `Next match: ${club?.name} against ${opponent.name}. This eleven is what plays it.` : club?.name}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {club?.logo && <img src={club.logo} alt="" />}
          <strong>{club?.name}</strong>
          {nextTie && (
            <>
              <em>vs</em>
              <strong>{opponent?.name ?? nextTie.club}</strong>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {opponent?.logo && <img src={opponent.logo} alt="" />}
            </>
          )}
        </div>
      <div className="tsh-hint">
        <p role="status">
          {note || (!pickedPlayer && outStarters.length
            ? `${outStarters.map((p) => p.name).join(", ")} cannot play the next match. Tap him, then a substitute, to replace him.`
            : pickedPlayer
            ? `${pickedPlayer.name} picked. Tap a ${pickedStarts ? "starter to swap places, or a substitute to bring him on" : "starter to bring him on"}.`
            : "Tap a player, then another, to change their places. Tap him twice to see his card.")}
        </p>
        {pickedPlayer && (
          <button type="button" onClick={() => setLook(pickedPlayer)}>Statistics</button>
        )}
      </div>
        </div>
        <dl className="tsh-kpis">
          <div><dt>OVR</dt><dd>{rating}</dd></div>
          <div title={`Strength: your eleven averages ${effect.xi.toFixed(1)}. On top of that your tactics add ${signed(effect.tactics)}`}><dt>Effect</dt><dd className={effect.total >= 0 ? "is-up" : "is-down"}>{signed(effect.total)}</dd></div>
        </dl>
        <div className="tsh-actions">
          <div className="tsh-formwrap">
            <button type="button" className="tsh-btn is-main" aria-haspopup="listbox" aria-expanded={formsOpen} onClick={() => setFormsOpen((v) => !v)}>
              <Icon name="table" size={18} /><span>{formation}</span>
            </button>
            {formsOpen && (
              <div className="tsh-forms" role="listbox" aria-label="Formation">
                {formationNames.map((f) => (
                  <button key={f} type="button" role="option" aria-selected={f === formation} className={f === formation ? "is-on" : ""}
                    onClick={() => { changeFormation(f); setFormsOpen(false); }}>
                    {f}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button type="button" className="tsh-btn" onClick={() => router.push("/game/tactics")}>
            <Icon name="tactics" size={18} /><span>Tactics</span>
          </button>
        </div>
        <GameMenu />
      </header>

      <div className="tsh-field">
        <dl className="tsh-units" aria-label="Average rating by line">
          {units.map((u) => (
            <div key={u.key} className={`is-${sheetMetal(u.value)}`}>
              <dt>{u.name}</dt>
              <dd>{u.value}</dd>
              <span aria-hidden="true">
                {Array.from({ length: 10 }, (_, k) => <i key={k} className={k < Math.round((u.value - 50) / 4) ? "is-lit" : ""} />)}
              </span>
            </div>
          ))}
        </dl>

        <section className="tsh-pitch" aria-label="Starting eleven">
          <PitchLines />
          {lines.map((line, row) => line.list.map(({ slot, p }, k) => p && (
            <div
              key={p.id}
              className={`tsh-spot${picked === p.id ? " is-front" : ""}`}
              style={{ "--x": across(k, line.list.length), "--y": 0.125 + row * 0.25, zIndex: picked === p.id ? 9 : row + 1 } as CSSProperties}
            >
              {card(p, { slot, delay: (lines.length - 1 - row) * 0.14 + k * 0.04, onTap: () => tapPlayer(p) })}
            </div>
          )))}
        </section>
      </div>

      <section className="tsh-bench" aria-label="Bench">
        <h2>Bench <b>{benchList.length}/{BENCH_TOTAL}</b></h2>
        {Array.from({ length: BENCH_TOTAL }, (_, i) => {
          const p = benchList[i];
          return p ? (
            <div key={p.id} className="tsh-seat">{card(p, { swap: canSwap(p), delay: 0.4 + i * 0.06, onTap: () => tapPlayer(p) })}</div>
          ) : (
            <button key={`seat-${i}`} type="button" className="tsh-seat tsh-free" onClick={() => setSubsOpen(true)} aria-label="Add a substitute">+</button>
          );
        })}
        <button type="button" className="tsh-seat tsh-more" onClick={() => setSubsOpen(true)} aria-haspopup="dialog" aria-expanded={subsOpen}>
          <span>Reserves</span>
          <b>+{offBench.length}</b>
        </button>
      </section>

      {look && (
        <PlayerStatsPanel
          player={look}
          source={statsSource}
          onClose={() => setLook(null)}
          actions={[
            starters.includes(look.id)
              ? { label: "In lineup", onClick: () => {}, disabled: true }
              : { label: "Add to lineup", disabled: !!outOf(look), title: outOf(look)?.label, onClick: () => { setNote(""); setPicked(look.id); setSubsOpen(false); setLook(null); } },
            { label: "Train", onClick: () => router.push("/game/training") },
            { label: "Sell", onClick: () => router.push(`/game/club/${clubId}?sell=${encodeURIComponent(look.id)}`) },
          ]}
        />
      )}

      {subsOpen && (
        <SubsSheet
          bench={benchList}
          pool={everyone}
          filter={filter}
          onFilter={setFilter}
          replacing={pickedStarts ? pickedPlayer : null}
          note={note}
          onAdd={(p) => {
            if (outOf(p)) return setNote(`${p.name} cannot play the next match.`);
            if (benchList.length >= BENCH_TOTAL) return setNote("The bench is full: tap one of the seven to take him off first.");
            saveBench([...benchList.map((x) => x.id), p.id]);
            setNote("");
          }}
          onRemove={(p) => {
            saveBench(benchList.filter((x) => x.id !== p.id).map((x) => x.id));
            setNote("");
          }}
          onBringOn={(p) => tapSubSheet(p)}
          onClose={closeSheet}
          renderCard={(p, opts) => card(p, opts)}
        />
      )}
    </main>
  );
}
