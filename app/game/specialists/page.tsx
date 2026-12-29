"use client";

/**
 * The specialists screen: the four jobs a manager hands out, each one really read by the match.
 * Captain (half a point of strength), penalties (his finishing decides the spot kick), free kicks
 * and corners (his delivery turns a set piece into a goal). The jobs are saved on the lineup the
 * game already keeps, so a change here and a change on the lineups page are the same save.
 */

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import GameMenu from "@/components/GameMenu";
import Icon from "@/components/Icon";
import PlayerPhoto from "@/components/PlayerPhoto";
import { pushPref } from "@/lib/prefsSync";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { bestEleven, teamRating, type FormationName, type Player } from "@/lib/football/squads";
import { matchEffect, savedEleven, savedExtras } from "@/lib/football/strength";
import { defaultSpecialist } from "@/lib/football/setPieces";
import { resolveNextMatch } from "@/lib/football/nextMatch";
import { useTransfers } from "@/lib/football/useTransfers";
import "./specialists.css";

type Job = "captain" | "penalty" | "freeKick" | "corner";
type Jobs = Record<Job, string | undefined>;

const JOBS: { id: Job; label: string; badge: string; meta: string; effect: string }[] = [
  {
    id: "captain",
    label: "Captain",
    badge: "C",
    meta: "armband",
    effect: "Leads the side: +0.5 effect while he is on the pitch, and hands the armband on if he goes off.",
  },
  {
    id: "penalty",
    label: "Penalties",
    badge: "P",
    meta: "from the spot",
    effect: "Every penalty, and the first man in a shoot-out. His finishing decides whether it beats the keeper.",
  },
  {
    id: "freeKick",
    label: "Free kicks",
    badge: "FK",
    meta: "direct free kicks",
    effect: "Takes the free kicks within range: his delivery decides whether it clears the wall.",
  },
  {
    id: "corner",
    label: "Corners",
    badge: "CO",
    meta: "both sides",
    effect: "Every corner, from either side: his delivery decides how good the chance is.",
  },
];

const EMPTY: Jobs = { captain: undefined, penalty: undefined, freeKick: undefined, corner: undefined };

export default function SpecialistsPage() {
  const router = useRouter();
  const { ctx, loading, error: loadError } = useTransfers();
  const [formation, setFormation] = useState<FormationName>("4-3-3");
  const [starters, setStarters] = useState<string[]>([]);
  const [jobs, setJobs] = useState<Jobs>(EMPTY);
  const [ready, setReady] = useState(false);
  const [picking, setPicking] = useState<Job | null>(null);
  const [note, setNote] = useState("");
  const [nextTie, setNextTie] = useState<{ club: string; comp: string | null } | null>(null);

  const clubId = ctx?.clubId ?? "";
  const userId = ctx?.userId ?? "";
  const club = clubs.find((c) => c.id === clubId);
  const players = useMemo(() => (ctx ? (ctx.state.squads[ctx.clubId] ?? []) : []), [ctx]);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  /** the eleven the jobs are handed to: only a man in the eleven can hold one */
  const eleven = useMemo(() => starters.map((id) => byId.get(id)).filter((p): p is Player => !!p), [starters, byId]);
  const effect = useMemo(
    () => (ctx ? matchEffect(ctx.userId, ctx.clubId, eleven, formation) : { xi: 0, tactics: 0, captain: 0, total: 0 }),
    [ctx, eleven, formation]
  );
  const squadRating = useMemo(() => (eleven.length ? teamRating(eleven) : 0), [eleven]);

  // the lineup and the four jobs this manager already saved
  useEffect(() => {
    if (!ctx || ready) return;
    let name: FormationName = "4-3-3";
    let ids = bestEleven(players, name).map((p) => p.id);
    try {
      const saved = JSON.parse(localStorage.getItem(`gsm-lineup:${ctx.userId}:${ctx.clubId}`) ?? "null");
      const picked = savedEleven(saved, players);
      if (picked) {
        name = picked.formation;
        ids = picked.starters.map((p) => p.id);
      }
    } catch {
      /* a fresh eleven is fine */
    }
    const ex = savedExtras(ctx.userId, ctx.clubId);
    setFormation(name);
    setStarters(ids);
    setJobs({ captain: ex.captain, penalty: ex.penalty, freeKick: ex.freeKick, corner: ex.corner });
    setReady(true);
  }, [ctx, ready, players]);

  // which match these jobs are for
  useEffect(() => {
    if (!ctx?.userId || !ctx.clubId) return;
    let off = false;
    (async () => {
      try {
        const best = await resolveNextMatch(supabase, { userId: ctx.userId, clubId: ctx.clubId, leagueId: ctx.leagueId });
        if (!off && best) setNextTie({ club: best.club, comp: best.comp });
      } catch {
        /* the header keeps just the club name */
      }
    })();
    return () => {
      off = true;
    };
  }, [ctx?.userId, ctx?.clubId, ctx?.leagueId]);

  /** one save for the four jobs: the lineup object is written whole, so the eleven and the bench stay as they are */
  function save(next: Partial<Jobs>) {
    const merged: Jobs = { ...jobs, ...next };
    const key = `gsm-lineup:${userId}:${clubId}`;
    let bench: unknown;
    try {
      bench = JSON.parse(localStorage.getItem(key) ?? "null")?.bench;
    } catch {
      bench = undefined;
    }
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          formation,
          starters,
          slots: true,
          captain: merged.captain,
          penalty: merged.penalty,
          freeKick: merged.freeKick,
          corner: merged.corner,
          bench,
        })
      );
      pushPref(key);
    } catch {
      /* the jobs still work for this visit */
    }
    setJobs(merged);
  }

  function give(job: Job, player: Player) {
    const off = jobs[job] === player.id;
    save({ [job]: off ? undefined : player.id } as Partial<Jobs>);
    setPicking(null);
    const label = JOBS.find((j) => j.id === job)?.label ?? "";
    setNote(off ? `${player.name} no longer takes the ${label.toLowerCase()}.` : `${player.name} takes the ${label.toLowerCase()}.`);
  }

  function reset() {
    save(EMPTY);
    setPicking(null);
    setNote("All four jobs cleared: the best man for each job takes it, the way the match would.");
  }

  const holder = (job: Job) => (jobs[job] ? byId.get(jobs[job] as string) : undefined);
  /** the man who takes the job when the manager named nobody: the best of the eleven at it, the same
      rule the match itself falls back to, so what this screen shows is what the match plays */
  const automatic = (job: Job) => (jobs[job] || job === "captain" ? undefined : defaultSpecialist(eleven, job));

  if (loadError) {
    return (
      <main className="sp">
        <div className="sp-empty">
          <p>{loadError}</p>
          <button type="button" className="sp-primary" onClick={() => router.push("/game/dashboard")}>
            Back to the dashboard
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="sp">
      <div className="sp-bg" aria-hidden="true" />

      <header className="sp-top">
        <button type="button" className="sp-icon" onClick={() => router.push("/game/dashboard")} aria-label="Back to the dashboard">
          <Icon name="arrow-left" size={22} />
        </button>
        <GameMenu />
        <div className="sp-brand">
          {club?.logo && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img className="sp-crest" src={club.logo} alt="" />
          )}
          <div>
            <small>{club?.name ?? "Your club"}</small>
            <strong>Specialists</strong>
            <em>
              {nextTie
                ? `Next: ${clubs.find((c) => c.id === nextTie.club)?.name ?? nextTie.club}${nextTie.comp ? ` · ${nextTie.comp}` : ""} - who takes what in this eleven.`
                : "Who takes what in this eleven."}
            </em>
          </div>
        </div>
        <dl className="sp-kpis">
          <div>
            <dt>Rating</dt>
            <dd>{squadRating || "-"}</dd>
          </div>
          <div>
            <dt>Effect</dt>
            <dd>{effect.total > 0 ? `+${effect.total.toFixed(1)}` : effect.total.toFixed(1)}</dd>
          </div>
        </dl>
      </header>

      <div className="sp-ribbon">
        <h1>Set-piece duty</h1>
        <span className="sp-rule" aria-hidden="true" />
        <span className="sp-hint">{picking ? "Tap the man who takes it" : "Tap a plate, then a man"}</span>
      </div>

      <section className="sp-plates" aria-label="The four jobs">
        {JOBS.map((job) => {
          const named = holder(job.id);
          const auto = automatic(job.id);
          const man = named ?? auto;
          const on = picking === job.id;
          return (
            <button
              key={job.id}
              type="button"
              className={`sp-plate${on ? " is-on" : ""}${man ? "" : " is-empty"}`}
              onClick={() => setPicking(on ? null : job.id)}
              aria-pressed={on}
              aria-label={`${job.label}: ${man ? `${man.name}${auto ? ", picked automatically" : ""}` : "nobody yet"}`}
            >
              <span className="sp-badge">{job.badge}</span>
              {man && <b className="sp-rate">{man.rating}</b>}
              <span className="sp-photo" aria-hidden="true">
                {man ? <PlayerPhoto player={man} /> : <i className="sp-silhouette" />}
              </span>
              <span className="sp-foot">
                <em className="sp-job">{job.label}</em>
                <strong className="sp-name">{man ? man.name : "Nobody yet"}</strong>
                <span className="sp-meta">{man ? `${man.position} · ${job.meta}${auto ? " · automatic" : ""}` : `Tap a plate, then a man`}</span>
                <span className="sp-fx">{job.effect}</span>
              </span>
              {on && <span className="sp-tag">Picking</span>}
              {!on && auto && <span className="sp-tag is-auto">Automatic</span>}
            </button>
          );
        })}
      </section>

      <section className="sp-strip" aria-label="Give the job to">
        <div className="sp-head">
          <h2>Give the job to</h2>
          <span className="sp-note">Only the eleven can take it</span>
          <span className="sp-open">{picking ? `Open: ${JOBS.find((j) => j.id === picking)?.label}` : "Pick a job above"}</span>
        </div>
        <div className="sp-row">
          {eleven.map((p) => {
            const held = JOBS.filter((j) => jobs[j.id] === p.id);
            return (
              <button
                key={p.id}
                type="button"
                className={`sp-mini${picking ? " is-live" : ""}`}
                onClick={() => (picking ? give(picking, p) : setPicking("captain"))}
                aria-label={`${p.name}, rating ${p.rating}${held.length ? `, ${held.map((h) => h.label).join(", ")}` : ""}`}
              >
                <span className="sp-mini-photo" aria-hidden="true">
                  <PlayerPhoto player={p} />
                </span>
                <b className="sp-mini-rate">{p.rating}</b>
                {held.length > 0 && (
                  <span className="sp-mini-badges">
                    {held.map((h) => (
                      <i key={h.id} className={`is-${h.id}`}>
                        {h.badge}
                      </i>
                    ))}
                  </span>
                )}
                <span className="sp-mini-name">{p.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      <footer className="sp-bar">
        <p className="sp-status" role="status">
          {note || "Saved with your eleven - the server plays it from the next match, cups included. A job left empty goes to the best man of the eleven at it."}
        </p>
        <span className="sp-acts">
          <button type="button" className="sp-ghost" onClick={reset}>
            Reset
          </button>
          <button type="button" className="sp-primary" onClick={() => router.push("/game/squad")}>
            Lineup
          </button>
        </span>
      </footer>

      {!ready && loading && <div className="sp-loading" aria-hidden="true" />}
    </main>
  );
}
