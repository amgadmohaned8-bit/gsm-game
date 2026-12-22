"use client";

import Flag from "@/components/Flag";
import { useMemo, useState } from "react";
import { absenceOn } from "@/lib/football/availability";
import { bestEleven, formations, type FormationName, type Player } from "@/lib/football/squads";
import { currentLineup, bonusFor, type DayCtx } from "@/lib/football/strength";
import { pushPref } from "@/lib/prefsSync";
import "./teamsheet.css";

const GROUPS = ["GK", "DF", "MF", "FW"] as const;
const NAMES = { GK: "Goalkeeper", DF: "Defence", MF: "Midfield", FW: "Attack" } as const;

export default function TeamSheet({
  userId,
  clubId,
  squad,
  day,
  opponent,
  onConfirm,
  onCancel,
  scope,
  matchdayLabel,
}: {
  userId: string;
  clubId: string;
  squad: Player[];
  day: DayCtx;
  opponent: string;
  fitness?: Record<string, number>;
  onConfirm: () => void;
  onCancel: () => void;
  /** read and save a second saved eleven (the African competition's own), instead of the league one */
  scope?: string;
  /** what to call this match on the sheet: a cup round is not a matchday */
  matchdayLabel?: string;
}) {
  const initial = useMemo(() => currentLineup(userId, clubId, squad, day, scope ?? ""), [userId, clubId, squad, day, scope]);
  const [formation, setFormation] = useState<FormationName>(initial.formation);
  const [ids, setIds] = useState<string[]>(initial.starters.map((p) => p.id));

  const byId = useMemo(() => new Map(squad.map((p) => [p.id, p])), [squad]);
  const out = useMemo(
    () => squad.map((p) => ({ p, a: absenceOn(day.key, day.season, p.id, day.matchday) })).filter((x) => x.a),
    [squad, day]
  );
  const outIds = new Set(out.map((x) => x.p.id));
  const pool = squad.filter((p) => !outIds.has(p.id));
  const starters = ids.map((id) => byId.get(id)).filter(Boolean) as Player[];
  const shape = { GK: 1, ...formations[formation] };
  const rating = starters.length ? Math.round(starters.reduce((s, p) => s + p.rating, 0) / starters.length) : 0;
  const effect = bonusFor(starters, clubId, undefined, formation);

  function pickFormation(f: FormationName) {
    setFormation(f);
    setIds(bestEleven(pool.length >= 14 ? pool : squad, f).map((p) => p.id));
  }

  function swap(slot: string, next: string) {
    setIds((cur) => cur.map((id) => (id === slot ? next : id)));
  }

  function confirm() {
    const key = `gsm-lineup:${userId}:${clubId}${scope ?? ""}`;
    try {
      // the captain, the penalty taker, the bench and the slot order are his too: a team sheet
      // replaces the eleven, it does not throw away everything else that was saved with it
      let saved: Record<string, unknown> = {};
      try {
        const raw = JSON.parse(localStorage.getItem(key) ?? "null");
        if (raw && typeof raw === "object") saved = raw as Record<string, unknown>;
      } catch {
        /* the sheet is still saved */
      }
      localStorage.setItem(key, JSON.stringify({ ...saved, formation, starters: ids, slots: true }));
    } catch {
      /* the match still starts with the best eleven */
    }
    // the match functions read the table: a sheet confirmed here has to reach it, not only this device
    pushPref(key);
    onConfirm();
  }

  return (
    <div className="ts" role="dialog" aria-modal="true" aria-label="Team sheet">
      <div className="ts-card gx-cut">
        <header>
          <div>
            <span>{matchdayLabel ?? `Matchday ${day.matchday}`}</span>
            <h2>Team sheet vs {opponent}</h2>
          </div>
          <button type="button" className="ts-x" onClick={onCancel} aria-label="Close">×</button>
        </header>

        <div className="ts-formations" role="group" aria-label="Formation">
          {(Object.keys(formations) as FormationName[]).map((f) => (
            <button key={f} type="button" aria-pressed={formation === f} onClick={() => pickFormation(f)}>{f}</button>
          ))}
        </div>

        <div className="ts-body">
          <div className="ts-pitch">
            {GROUPS.slice().reverse().map((g) => {
              const line = starters.filter((p) => p.position === g);
              return (
                <div key={g} className="ts-line" data-count={shape[g]}>
                  {line.map((p) => (
                    <label key={p.id} className="ts-slot">
                      <b>{p.rating}</b>
                      <select value={p.id} onChange={(e) => swap(p.id, e.target.value)} aria-label={`${NAMES[g]} slot`}>
                        {pool
                          .filter((x) => x.position === g && (x.id === p.id || !ids.includes(x.id)))
                          .sort((a, b) => b.rating - a.rating)
                          .map((x) => (
                            <option key={x.id} value={x.id}>{x.name} ({x.rating})</option>
                          ))}
                      </select>
                    </label>
                  ))}
                </div>
              );
            })}
          </div>

          <aside className="ts-side">
            <div className="ts-stat">
              <span>Eleven rating</span>
              <strong>{rating}</strong>
              <em className={effect >= 0 ? "is-up" : "is-down"}>{effect >= 0 ? "+" : ""}{effect} vs your usual side</em>
            </div>
            <h3>Unavailable</h3>
            {out.length === 0 ? (
              <p className="ts-none">No injuries or bans.</p>
            ) : (
              <ul>
                {out.map(({ p, a }) => (
                  <li key={p.id} className={a!.kind}>
                    <strong><Flag code={p.nationality} />{p.name}</strong>
                    <small>{a!.kind === "ban" ? "Suspended" : a!.label} · back matchday {a!.to + 1}</small>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>

        <footer>
          <button type="button" className="ts-ghost" onClick={() => pickFormation(formation)}>Pick best eleven</button>
          <button type="button" className="gx-btn" onClick={confirm}>Confirm and kick off</button>
        </footer>
      </div>
    </div>
  );
}
