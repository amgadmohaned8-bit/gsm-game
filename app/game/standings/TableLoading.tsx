"use client";

import GameHud from "@/components/GameHud";

/**
 * The league table before the rows arrive: the screen's own frame and its own title, with the
 * line the screen already showed where the "matches played" line will sit. Nothing new.
 */
export default function TableLoading({ onBack }: { onBack: () => void }) {
  return (
    <main className="st gx-grain">
      <div className="gx-curtain" aria-hidden="true" />
      <div className="st-bg gx-kb" aria-hidden="true" />
      <div className="st-shade" aria-hidden="true" />

      <GameHud onBack={onBack} />

      <div className="st-body">
        <section className="st-head">
          <div>
            <h1>
              <span className="gx-slant">League table</span>
            </h1>
            <p>LOADING LEAGUE TABLE...</p>
          </div>
        </section>
      </div>
    </main>
  );
}
