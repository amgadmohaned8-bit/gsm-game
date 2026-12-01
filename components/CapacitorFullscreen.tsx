"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { StatusBar } from "@capacitor/status-bar";
import { App } from "@capacitor/app";

export default function CapacitorFullscreen() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const hideStatusBar = () => {
      StatusBar.hide().catch(console.error);
    };

    hideStatusBar();

    const listener = App.addListener("appStateChange", ({ isActive }) => {
      if (isActive) hideStatusBar();
    });

    return () => {
      listener.then((handle) => handle.remove());
    };
  }, []);

  return null;
}