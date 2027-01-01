"use client";

import GameHud from "@/components/GameHud";

/**
 * The Match centre before its season has arrived.
 *
 * The screen used to be one centred mark and a line, and then the whole page appeared at once:
 * on a phone that is seconds of nothing, and then a jump to a layout that was there all along.
 * This is the screen's own frame - the same background, the same HUD, the same title in the same
 * place - with the one line the screen already showed, sitting where the kickoff line will sit.
 * Nothing here is new: every element is one the loaded screen draws too.
 */
export default function FixturesLoading({ onBack }: { onBack: () => void }) {
  return (
    <main className="fx gx-grain">
      <div className="gx-curtain" aria-hidden="true" />
      <div className="fx-bg gx-kb" aria-hidden="true" />
      <div className="fx-shade" aria-hidden="true" />

      <GameHud onBack={onBack} />

      <div className="fx-body">
        <section className="fx-hero">
          <div className="fx-title">
            <h1>
              <span className="gx-slant">Match</span>
              <span className="gx-slant">centre</span>
            </h1>
            <p>Setting up the season calendar...</p>
          </div>
        </section>
      </div>
    </main>
  );
}
