"use client";

import type { ReactNode } from "react";
import Icon from "@/components/Icon";
import PlayerCutout from "@/components/PlayerCutout";
import type { Player, Position } from "@/lib/football/squads";

/** the seven the game plays with */
export const BENCH_TOTAL = 7;

export type BenchFilter = "ALL" | Position;

const FILTERS: BenchFilter[] = ["ALL", "GK", "DF", "MF", "FW"];

/**
 * The substitutes sheet. One place, no modes: the seven he picked across the top, everyone else
 * below, and any player can go on the bench whatever his position. Tapping a reserve puts him on,
 * tapping one of the seven takes him off, and when a starter has been picked on the pitch the
 * seven become the men who can come on for him.
 */
export default function SubsSheet({
  bench,
  pool,
  filter,
  onFilter,
  replacing,
  note,
  onAdd,
  onRemove,
  onBringOn,
  onClose,
  renderCard,
}: {
  /** the seven, in the order he picked them */
  bench: Player[];
  /** everyone at the club who is neither starting nor on the bench */
  pool: Player[];
  filter: BenchFilter;
  onFilter: (f: BenchFilter) => void;
  /** the starter being replaced, when the sheet was opened to make a substitution */
  replacing: Player | null;
  note: string;
  onAdd: (p: Player) => void;
  onRemove: (p: Player) => void;
  onBringOn: (p: Player) => void;
  onClose: () => void;
  renderCard: (p: Player, opts: { onTap: () => void }) => ReactNode;
}) {
  const full = bench.length >= BENCH_TOTAL;
  const say = replacing
    ? `Tap the substitute who comes on for ${replacing.name}.`
    : full
    ? "The bench is full: tap one of the seven to take him off."
    : "Tap a reserve to put him on the bench, whatever his position.";

  return (
    <div className="tsh-veil" onClick={onClose}>
      <section className="tsh-sheet" role="dialog" aria-label="Substitutes" onClick={(e) => e.stopPropagation()}>
        <header>
          <strong>Substitutes</strong>
          <span className={`tsh-count${full ? " is-full" : ""}`} aria-label={`${bench.length} of ${BENCH_TOTAL} on the bench`}>
            <b>{bench.length}</b>/{BENCH_TOTAL}
          </span>
          <span className="tsh-say">{say}</span>
          <button type="button" className="tsh-ico" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </header>

        <div className="tsh-rail" role="group" aria-label="The seven substitutes">
          {Array.from({ length: BENCH_TOTAL }, (_, i) => {
            const p = bench[i];
            if (!p) return <span key={`slot-${i}`} className="tsh-slot is-empty" aria-hidden="true">+</span>;
            return (
              <button
                key={p.id}
                type="button"
                className={`tsh-slot is-on ${replacing ? "is-bringing" : "is-taking"}`}
                onClick={() => (replacing ? onBringOn(p) : onRemove(p))}
                aria-label={replacing ? `Bring ${p.name} on for ${replacing.name}` : `Take ${p.name} off the bench`}
              >
                <span className="tsh-slot-photo" aria-hidden="true"><PlayerCutout player={p} /></span>
                <span className="tsh-slot-name">{p.name}</span>
                <span className="tsh-slot-meta">{p.position} · {p.rating}</span>
              </button>
            );
          })}
        </div>

        {!replacing && (
          <>
            <div className="tsh-bar">
              <h3>Add from the squad <em>{pool.length}</em></h3>
              <div className="tsh-tabs" role="tablist" aria-label="Filter by position">
                {FILTERS.map((f) => (
                  <button key={f} type="button" role="tab" aria-selected={filter === f} className={filter === f ? "is-on" : ""} onClick={() => onFilter(f)}>
                    {f === "ALL" ? "All" : f}
                  </button>
                ))}
              </div>
            </div>
            <div className="tsh-pool">
              {pool.map((p) => renderCard(p, { onTap: () => onAdd(p) }))}
              {pool.length === 0 && <p className="tsh-none">Nobody left in this position.</p>}
            </div>
          </>
        )}

        {note && <p className="tsh-note" role="status">{note}</p>}
      </section>
    </div>
  );
}
