import { Suspense, type ReactNode } from "react";
import SettingsApplier from "@/components/SettingsApplier";
import LoadWatchdog from "@/components/LoadWatchdog";
import StageFrame from "./StageFrame";
import { StadiumEntranceProvider } from "@/components/stadium/StadiumEntrance";
import { SigningPresentationProvider } from "@/components/signing/SigningPresentation";
import KickoffNotifier from "@/components/KickoffNotifier";
import ReplayPrompt from "@/components/ReplayPrompt";
import FriendNotices from "@/components/FriendNotices";
import RegistrationBans from "@/components/RegistrationBans";
import AvailabilityClears from "@/components/AvailabilityClears";
import PresidentGate from "@/components/PresidentGate";
import PresidentNoticeBanner from "@/components/PresidentNoticeBanner";
import PushRegister from "@/components/PushRegister";
import PrefsSync from "@/components/PrefsSync";
import { PRESIDENT_COOKIE } from "@/lib/presidentCookie";
import "./teal.css";
import "./polish.css";
import "./shell.css";
import "./final-pass.css";
import "./fit-screens.css";

/**
 * Runs before the shell below it is parsed, so a browser that signed in as the
 * president never sees the club side at all - not even for a frame.
 *
 * It reads one cookie and makes no request, so an ordinary player pays a string
 * search on a few dozen bytes. The proxy on the server does the same thing
 * earlier where it can, but these pages are prerendered and can arrive from a
 * cache without the proxy running, so the check that always happens is this one.
 */
const TURN_AWAY = `(function(){try{if(document.cookie.indexOf("${PRESIDENT_COOKIE}=1")>-1){location.replace("/president");}}catch(e){}})();`;

// Pages and the notifier read the URL (params, pathname, search). Next needs those under a Suspense boundary.
export default function GameLayout({ children }: { children: ReactNode }) {
  return (
    <>
    <script dangerouslySetInnerHTML={{ __html: TURN_AWAY }} />
    {/* StageFrame reads the URL to keep the stage on the page the player is on, so it
        needs its own Suspense boundary for the prerender pass; the fallback is the
        stage's own background so nothing flashes white before it mounts. */}
    <Suspense fallback={<div className="gsm-teal gsm-boot" aria-hidden="true" />}>
    <StageFrame>
      <StadiumEntranceProvider>
        <SigningPresentationProvider>
          <div className="gsm-teal">
            <Suspense fallback={null}>{children}</Suspense>
          </div>
        </SigningPresentationProvider>
      </StadiumEntranceProvider>
      <Suspense fallback={null}>
        <KickoffNotifier />
        <ReplayPrompt />
      </Suspense>
      <Suspense fallback={null}>
        <FriendNotices />
        <PresidentGate />
        <RegistrationBans />
        <AvailabilityClears />
        <PresidentNoticeBanner />
      </Suspense>
      <PushRegister />
      <PrefsSync />
      <SettingsApplier />
      <LoadWatchdog />
    </StageFrame>
    </Suspense>
    </>
  );
}
