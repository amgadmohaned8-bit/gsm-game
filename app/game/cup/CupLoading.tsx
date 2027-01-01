"use client";

import GameHud from "@/components/GameHud";

/**
 * The cup before the ties arrive: the screen's own frame and its own eyebrow, with the line the
 * screen already showed underneath. The trophy is left to the loaded screen: drawn here at the
 * size it takes before its box has anything else in it, it would only jump when the ties land.
 */
export default function CupLoading({ onBack }: { onBack: () => void }) {
  return (
    <main className="fx cp gx-grain">
      <div className="gx-curtain" aria-hidden="true" />
      <div className="fx-bg gx-kb" aria-hidden="true" />
      <div className="fx-shade" aria-hidden="true" />

      <GameHud onBack={onBack} />

      <div className="fx-body">
        <div className="sc-wrap sc-embed">
          <section className="sc-hero">
            <span className="sc-eyebrow">Egypt Cup</span>
            <p>Drawing the cup...</p>
          </section>
        </div>
      </div>
    </main>
  );
}
