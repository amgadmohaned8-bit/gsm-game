"use client";

/**
 * Half-time. The manager picks how the second half is played and nothing else:
 * he does not make substitutions. The engine brings players on when it has a
 * reason to (an injury, a red card), out of the seven he picked before kickoff.
 */

import { useState } from "react";
import type { Style } from "@/lib/football/halftime";
import type { Player } from "@/lib/football/squads";
import "./teamsheet.css";

export type HalftimeChange = { starters: Player[]; style: Style; subs: number };

const STYLES: { id: Style; label: string; note: string }[] = [
  { id: "attack", label: "All out attack", note: "More goals at both ends" },
  { id: "balanced", label: "Keep shape", note: "No big risks" },
  { id: "defend", label: "Shut up shop", note: "Fewer goals at both ends" },
];

export default function HalftimePanel({
  starters,
  score,
  onApply,
  onSkip,
}: {
  starters: Player[];
  score: string;
  onApply: (c: HalftimeChange) => void;
  onSkip: () => void;
}) {
  const [style, setStyle] = useState<Style>("balanced");

  return (
    <div className="ts ts-half" role="dialog" aria-modal="true" aria-label="Half-time">
      <div className="ts-card gx-cut">
        <header>
          <div>
            <span>Half-time · {score}</span>
            <h2>Second half</h2>
          </div>
        </header>

        <div className="ts-formations" role="group" aria-label="Style">
          {STYLES.map((s) => (
            <button key={s.id} type="button" aria-pressed={style === s.id} onClick={() => setStyle(s.id)} title={s.note}>{s.label}</button>
          ))}
        </div>
        <p className="ts-note">
          {STYLES.find((s) => s.id === style)?.note}. Your eleven stays as it is. If someone gets hurt or is sent off, a
          substitute comes on for him from the seven you picked.
        </p>

        <footer>
          <button type="button" className="ts-ghost" onClick={onSkip}>No changes</button>
          <button type="button" className="gx-btn" onClick={() => onApply({ starters, style, subs: 0 })}>Start second half</button>
        </footer>
      </div>
    </div>
  );
}
