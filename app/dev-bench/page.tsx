"use client";

import { useMemo, useState, type CSSProperties } from "react";
import SubsSheet, { BENCH_TOTAL, type BenchFilter } from "@/components/SubsSheet";
import SquadCard from "@/components/SquadCard";
import { bestEleven, squadOf, type Player } from "@/lib/football/squads";
import { kitOf } from "@/lib/football/kits";
import "../game/squad/squad.css";
import "../game/squad/lineup.css";
import "../game/squad/lineup-skin.css";
import "../game/squad/lineup-cards.css";
import "../game/squad/lineup-premium.css";
import "../game/squad/lineup-broadcast.css";
import "../game/squad/lineup-field.css";
import "@/app/game/scale.css";

/** Test build: the substitutes sheet on its own, with a real squad and no account. Not linked from the
 *  game. The sheet is the shipped component; only the eleven, the seven and the taps are local here. */
/* the Next dev badge sits over the sheet in captures; hidden here only, on this route */
const HIDE_DEV = "nextjs-portal{display:none !important}";

export default function DevBenchPage() {
  const players = useMemo(() => squadOf("zed"), []);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const starters = useMemo(() => bestEleven(players, "4-3-3").map((p) => p.id), [players]);
  const rest = useMemo(
    () => players.filter((p) => !starters.includes(p.id)).sort((a, b) => b.rating - a.rating),
    [players, starters]
  );
  const [ids, setIds] = useState<string[]>(() => rest.slice(0, BENCH_TOTAL).map((p) => p.id));
  const [filter, setFilter] = useState<BenchFilter>("ALL");
  const [note, setNote] = useState("");

  const bench = ids.map((id) => byId.get(id)).filter((p): p is Player => !!p);
  const pool = rest.filter((p) => !ids.includes(p.id));
  const shown = filter === "ALL" ? pool : pool.filter((p) => p.position === filter);
  const [kit, kitAlt] = kitOf("zed");

  return (
    <main className="lu" style={{ "--kit": kit, "--kit-2": kitAlt, "--kit-ink": "#ffffff" } as CSSProperties}>
      <style>{HIDE_DEV}</style>
      <div className="lu-bg" aria-hidden="true" />
      <SubsSheet
        bench={bench}
        pool={shown}
        filter={filter}
        onFilter={setFilter}
        replacing={null}
        note={note}
        onAdd={(p) => {
          if (ids.length >= BENCH_TOTAL) return setNote("The bench is full: tap one of the seven to take him off first.");
          setIds([...ids, p.id]);
          setNote("");
        }}
        onRemove={(p) => { setIds(ids.filter((id) => id !== p.id)); setNote(""); }}
        onBringOn={() => setNote("")}
        onClose={() => setNote("")}
        renderCard={(p, opts) => <SquadCard player={p} small={opts.small} onTap={opts.onTap} />}
      />
    </main>
  );
}
