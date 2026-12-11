import type { ReactNode } from "react";
import "./dashboard-clone.css";

/* Clone pass for the dashboard route. The stylesheet lives in its own file so
   the desktop geometry, the cream crest plates and the brass CTA can be tuned
   against the reference without touching the older dashboard rules. */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
