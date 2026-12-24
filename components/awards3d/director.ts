/**
 * The running order of the ceremony.
 *
 * The sequence is the same for every league and every season: a logo in the dark, a move
 * into the auditorium, the stage, the screen, the nominees, the trophy, the winner, and a
 * last slow drift while the confetti comes down. Each award after the intro replays the
 * four middle beats, so a nine-award ceremony is one intro and nine short runs.
 */

export type Phase = "idle" | "logo" | "enter" | "stage" | "screen" | "nominees" | "trophy" | "winner" | "celebrate";

export type Pose = { px: number; py: number; pz: number; tx: number; ty: number; tz: number };

export const POSES: Record<Phase, Pose> = {
  idle: { px: 0, py: 8.4, pz: 46, tx: 0, ty: 5.4, tz: -6 },
  logo: { px: 0, py: 6.6, pz: 1.4, tx: 0, ty: 6.6, tz: -8.2 },
  enter: { px: 0, py: 11, pz: 40, tx: 0, ty: 5.6, tz: -8 },
  stage: { px: 0, py: 7.6, pz: 26, tx: 0, ty: 4.2, tz: -4 },
  screen: { px: 0, py: 7, pz: 8.5, tx: 0, ty: 6.4, tz: -8.2 },
  nominees: { px: -5.6, py: 6.4, pz: 12.5, tx: 0, ty: 6.2, tz: -8.2 },
  trophy: { px: 3.7, py: 4.5, pz: 4.6, tx: 0, ty: 3.6, tz: -1.4 },
  winner: { px: 0, py: 6.3, pz: 17, tx: 0, ty: 5.8, tz: -8 },
  celebrate: { px: -9.5, py: 8.8, pz: 21, tx: 0, ty: 4, tz: -4 },
};

/** how long each beat holds, in milliseconds */
export const DURATION: Record<Phase, number> = {
  idle: 0,
  logo: 3600,
  enter: 3800,
  stage: 3200,
  screen: 2800,
  nominees: 5400,
  trophy: 3600,
  winner: 5000,
  celebrate: 0,
};

/** the intro, played once */
export const INTRO: Phase[] = ["logo", "enter", "stage"];

/** one award, from its title card to its winner */
export const BEATS: Phase[] = ["screen", "nominees", "trophy", "winner", "celebrate"];

export const nextPhase = (phase: Phase): Phase | null => {
  const i = INTRO.indexOf(phase);
  if (i >= 0) return i === INTRO.length - 1 ? BEATS[0] : INTRO[i + 1];
  const j = BEATS.indexOf(phase);
  if (j < 0) return null;
  return j === BEATS.length - 1 ? null : BEATS[j + 1];
};
