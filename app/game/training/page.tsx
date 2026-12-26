"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { coachLevel, loadUnlockedOrNull } from "@/lib/football/badges";
import { finishesAt, TRAIN_MS } from "@/lib/football/development";
import { alertAt } from "@/lib/notify";
import { useTransfers } from "@/lib/football/useTransfers";
import { trainOnServer } from "@/lib/football/serverPlay";
import { withTimeout } from "@/lib/football/strength";
import type { Player } from "@/lib/football/squads";
import { seasonLabel } from "@/lib/football/season";
import { allClubs } from "@/lib/football/leagueClubs";
import GsmMark from "@/components/GsmMark";
import TrainingBoard from "@/components/TrainingBoard";

import { nowMs } from "@/lib/serverTime";
import { failureText } from "@/lib/football/errorText";
import "@/app/game/scale.css";

export default function TrainingPage() {
  const router = useRouter();
  const { ctx, loading, error, refreshError, reload } = useTransfers();
  const [level, setLevel] = useState(1);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [result, setResult] = useState<{ name: string; gain: number } | null>(null);
  const [now, setNow] = useState(0);

  const uid = ctx?.userId;
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    // the coach level only ever goes up: a slow, failed or empty read must not demote him to
    // level 1, which used to cut the value of the session he was about to start
    setLevel((cur) => Math.max(cur, coachLevel(uid, null)));
    void loadUnlockedOrNull(supabase, uid).then((ids) => {
      if (alive) setLevel((cur) => Math.max(cur, coachLevel(uid, ids)));
    });
    return () => {
      alive = false;
    };
  }, [uid]);

  useEffect(() => {
    setNow(nowMs());
    const t = setInterval(() => setNow(nowMs()), 1000);
    return () => clearInterval(t);
  }, []);

  const training = useMemo(() => ctx?.state.training ?? [], [ctx]);
  const running = useMemo(
    () => (now ? training.filter((t) => { if (t.matchday < 0) return false; const end = finishesAt(t); return end !== null && end > now; }) : []),
    [now, training]
  );

  const wasCount = useRef(0);
  useEffect(() => {
    // someone just finished while the page is open: load the new ratings
    if (running.length < wasCount.current) void reload({ quiet: true });
    wasCount.current = running.length;
  }, [running.length, reload]);

  const runKey = running.map((t) => `${t.player_id}:${t.created_at}`).join("|");
  useEffect(() => {
    running.forEach((t, i) => {
      const end = finishesAt(t);
      if (end) void alertAt(40 + i, end, "Training finished", "A player finished training. Start the next one.");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runKey]);

  useEffect(() => {
    if (!result) return;
    const t = setTimeout(() => setResult(null), 5000);
    return () => clearTimeout(t);
  }, [result]);

  if (loading || !ctx) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>{error || "Loading the training ground..."}</p>
      </main>
    );
  }

  /** one tap starts that player's own 8 hour countdown; the board has worked out what it is worth */
  async function train(p: Player, gain: number) {
    if (!ctx || ctx.matchday === null || busy) return;
    setBusy(true);
    setProblem("");
    try {
      // the server works out the gain from the player it has on file; the board's number is only what
      // the screen says. If the function is not there yet, the page starts the session as it always did.
      const served = await withTimeout(trainOnServer(supabase, p.id, ctx.season, ctx.matchday, ctx.leagueId), 15000);
      const gained = served?.gain ?? gain;
      if (!served) {
        const row = { user_id: ctx.userId, league_id: ctx.leagueId, season: ctx.season, matchday: ctx.matchday, player_id: p.id, gain };
        const { error: insertError } = await supabase.from("training_sessions").insert(row);
        if (insertError) throw insertError;
      }
      void alertAt(40 + running.length, nowMs() + TRAIN_MS, "Training finished", `${p.name} finished training.`);
      setResult({ name: p.name, gain: gained });
      await reload({ quiet: true });
    } catch (err) {
      console.error("Training error:", err);
      setProblem(failureText(err, "The session did not save", { missingTable: "supabase/010_training.sql", missingColumn: "supabase/015_training_cooldown.sql" }));
    } finally {
      setBusy(false);
    }
  }

  const club = allClubs.find((c) => c.id === ctx.clubId);

  return (
    <TrainingBoard
      squad={ctx.state.squads[ctx.clubId] ?? []}
      training={training}
      season={ctx.season}
      matchday={ctx.matchday ?? null}
      level={level}
      now={now}
      busy={busy}
      problem={problem || refreshError}
      result={result}
      seasonText={ctx.season ? seasonLabel(ctx.season) : undefined}
      clubName={club?.name}
      crest={club?.logo}
      onBack={() => router.push("/game/dashboard")}
      onTrain={(p, gain) => void train(p, gain)}
      onProblem={(message) => setProblem(message)}
      onClearProblem={() => setProblem("")}
    />
  );
}
