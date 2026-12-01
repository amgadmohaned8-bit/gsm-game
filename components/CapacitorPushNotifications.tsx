
"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import {
  PushNotifications,
  Token,
} from "@capacitor/push-notifications";
import { supabase } from "@/lib/supabase";

export default function CapacitorPushNotifications() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let active = true;
    let userId: string | null = null;
    let pushToken: string | null = null;

    const saveToken = async () => {
      if (!active || !userId || !pushToken) return;

      const { error } = await supabase
        .from("device_push_tokens")
        .upsert(
          {
            user_id: userId,
            token: pushToken,
            platform: Capacitor.getPlatform(),
            updated_at: new Date().toISOString(),
          },
          {
            onConflict: "user_id,token",
          }
        );

      if (error) {
        console.error("GSM Push Token Save Error:", error);
      } else {
        console.log("GSM Push Token Saved Successfully");
      }
    };

    const setup = async () => {
      const registrationListener =
        await PushNotifications.addListener(
          "registration",
          (token: Token) => {
            pushToken = token.value;
            void saveToken();
          }
        );

      const errorListener =
        await PushNotifications.addListener(
          "registrationError",
          (error) => {
            console.error("GSM Push Registration Error:", error);
          }
        );

      const authListener = supabase.auth.onAuthStateChange(
        (_event, session) => {
          userId = session?.user?.id ?? null;
          void saveToken();
        }
      );

      const { data } = await supabase.auth.getSession();
      userId = data.session?.user?.id ?? null;
      await saveToken();

      const permission =
        await PushNotifications.requestPermissions();

      if (permission.receive === "granted") {
        await PushNotifications.register();
      } else {
        console.warn("GSM Push Notifications permission not granted");
      }

      return () => {
        registrationListener.remove();
        errorListener.remove();
        authListener.data.subscription.unsubscribe();
      };
    };

    let cleanup: (() => void) | undefined;

    setup()
      .then((fn) => {
        cleanup = fn;
      })
      .catch((error) => {
        console.error("GSM Push Setup Error:", error);
      });

    return () => {
      active = false;
      cleanup?.();
    };
  }, []);

  return null;
}
