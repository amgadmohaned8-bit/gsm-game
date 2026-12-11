"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

/**
 * The landing page for the password reset email. The Supabase client reads the
 * recovery link out of the url on load; once the session is there this sends the
 * manager to the sign-in screen in reset mode, where the new password is set.
 */
export default function ResetLanding() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let off = false;
    (async () => {
      for (let attempt = 0; attempt < 12; attempt++) {
        const { data } = await supabase.auth.getSession();
        if (data.session) {
          if (!off) router.replace("/?mode=reset");
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      if (!off) setFailed(true);
    })();
    return () => {
      off = true;
    };
  }, [router]);

  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: "24px",
        textAlign: "center",
        background: "radial-gradient(ellipse 60% 40% at 50% 0%, #101a2b, #06080c 70%)",
        color: "#f2ede0",
        fontFamily: "Cairo, system-ui, sans-serif",
      }}
    >
      <div style={{ display: "grid", gap: "14px", maxWidth: "420px" }}>
        <h1 style={{ margin: 0, fontSize: "22px", lineHeight: 1.3 }}>
          {failed ? "This reset link is not valid" : "Opening your reset link..."}
        </h1>
        <p style={{ margin: 0, color: "#b4b9c4", fontSize: "14px", lineHeight: 1.6 }}>
          {failed
            ? "The link may have expired, or it has already been used. Ask for a new one from the sign-in screen."
            : "One moment."}
        </p>
        {failed && (
          <a href="/" style={{ color: "#f7db96", fontWeight: 700, textDecoration: "none" }}>
            Back to sign in
          </a>
        )}
      </div>
    </main>
  );
}
