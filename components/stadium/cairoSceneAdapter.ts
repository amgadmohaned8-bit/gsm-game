// Lets the game's own entrance and round capture mount the Cairo scene.
//
// `StadiumEntrance.tsx` and `lib/stadiumCapture.ts` both import `mountStadiumDisplay` and use
// `update`, `grab`, `destroy` and `cinematicFrame`. This adapter gives the Cairo mount that same
// surface, and drives the entrance through the game's own director (`stadiumShot`), so the
// camera beats are the live ones rather than a second animation invented here.

import { mountCairoDisplay } from "./cairoDisplayScene";
import type { StadiumSection, StadiumTifos } from "@/lib/stadiumTifo";

type View = {
  colors: [string, string];
  tifos: StadiumTifos;
  focus: StadiumSection | null;
  awayColors?: [string, string];
  awayTifos?: StadiumTifos;
  sheets?: boolean;
  view?: "pitch" | "air" | "stand";
};

export function mountStadiumDisplay(
  host: HTMLDivElement,
  callbacks: { ready: () => void; unavailable: () => void; artError?: () => void },
  cinematic = false
) {
  void cinematic;

  const view = mountCairoDisplay(host, { ready: callbacks.ready, unavailable: callbacks.unavailable });
  if (!view) return null as never;
  return {
    update(next: View) {
      view.update({ colors: next.colors, tifos: next.tifos, focus: next.focus, sheets: next.sheets, view: next.view });
    },
    grab: (section?: StadiumSection) => view.grab(section),
    cinematicFrame: (ms: number) => view.cinematicFrame(ms),
    destroy: () => view.destroy(),
  };
}
