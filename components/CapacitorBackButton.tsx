
"use client";

import { useEffect } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useRouter } from "next/navigation";
import { GAME_BACK, gameBackFallback, hasGameBack } from "@/lib/gameBack";

export default function CapacitorBackButton() {
  const router = useRouter();
  useEffect(() => {
    if (window.self !== window.top || !Capacitor.isNativePlatform()) return;

    let active = true;
    let listener: { remove: () => Promise<void> } | undefined;

    const setup = async () => {
      const handle = await App.addListener("backButton", ({ canGoBack }) => {
        // A landscape page can have its own history even when the outer WebView says no.
        const back = new Event(GAME_BACK, { cancelable: true });
        if (!window.dispatchEvent(back)) return;
        const fallback = gameBackFallback(window.location.pathname);
        if (fallback) {
          if (hasGameBack(window) || (canGoBack && !("navigation" in window) && window.history.length > 1)) window.history.back();
          else router.replace(fallback, { scroll: false });
        } else {
          void App.minimizeApp();
        }
      });

      if (active) {
        listener = handle;
      } else {
        await handle.remove();
      }
    };

    setup();

    return () => {
      active = false;
      listener?.remove();
    };
  }, [router]);

  return null;
}
