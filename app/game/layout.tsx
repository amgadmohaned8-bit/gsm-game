import { Suspense, type ReactNode } from "react";
import SettingsApplier from "@/components/SettingsApplier";
import LoadWatchdog from "@/components/LoadWatchdog";
import StageFrame from "./StageFrame";
import KickoffNotifier from "@/components/KickoffNotifier";
import FriendNotices from "@/components/FriendNotices";
import PresidentBans from "@/components/PresidentBans";
import PresidentGate from "@/components/PresidentGate";
import PresidentNoticeBanner from "@/components/PresidentNoticeBanner";
import PushRegister from "@/components/PushRegister";
import PrefsSync from "@/components/PrefsSync";
import "./teal.css";
import "./polish.css";
import "./shell.css";
import "./final-pass.css";
import "./fit-screens.css";

// Pages and the notifier read the URL (params, pathname, search). Next needs those under a Suspense boundary.
export default function GameLayout({ children }: { children: ReactNode }) {
  return (
    // StageFrame reads the URL to keep the stage on the page the player is on, so it
    // needs its own Suspense boundary for the prerender pass; the fallback is the
    // stage's own background so nothing flashes white before it mounts.
    <Suspense fallback={<div className="gsm-teal gsm-boot" aria-hidden="true" />}>
    <StageFrame>
      <div className="gsm-teal">
        <Suspense fallback={null}>{children}</Suspense>
      </div>
      <Suspense fallback={null}>
        <KickoffNotifier />
      </Suspense>
      <Suspense fallback={null}>
        <FriendNotices />
        <PresidentGate />
        <PresidentBans />
        <PresidentNoticeBanner />
      </Suspense>
      <PushRegister />
      <PrefsSync />
      <SettingsApplier />
      <LoadWatchdog />
    </StageFrame>
    </Suspense>
  );
}
