
"use client";

import { useEffect } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

export default function CapacitorBackButton() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let active = true;
    let listener: { remove: () => Promise<void> } | undefined;

    const setup = async () => {
      const handle = await App.addListener("backButton", ({ canGoBack }) => {
        if (canGoBack && window.history.length > 1) {
          window.history.back();
        } else {
          App.minimizeApp();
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
  }, []);

  return null;
}
