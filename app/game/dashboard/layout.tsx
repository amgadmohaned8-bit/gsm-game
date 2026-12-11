import type { ReactNode } from "react";
import "./dashboard-clone.css";
import "./dashboard-clone-mobile.css";

/* Clone pass for the dashboard route. The stylesheets live in their own files
   so the desktop and phone geometry, the cream crest plates and the brass CTA
   can be tuned against the reference without touching the older dashboard
   rules. v2: phone pass added. */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
