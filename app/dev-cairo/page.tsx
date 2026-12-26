import CairoDisplay from "@/components/stadium/CairoDisplay";
import "../game/stadium/stadium.css";

/** Test build: the Cairo stadium on the Stadium Display screen. Not linked from the game. */
/* the Next dev badge sits over the bottom bar in captures; hidden here only, on this route */
const HIDE_DEV = [
  "nextjs-portal{display:none !important}",
  /* test-route only: the live header wraps its title over the club chip on a narrow screen */
  "@media (max-width:560px){.stadium-display-club{display:none !important}",
  ".stadium-display-heading h1{font-size:19px !important;line-height:1.1}",
  ".stadium-display-heading span{font-size:9px}.stadium-display-club strong{font-size:12px}",
  ".stadium-display-club span{font-size:10px}.stadium-display-header{gap:8px;align-items:flex-start}}",
].join("");

export default function DevCairoPage() {
  return (
    <>
      <style>{HIDE_DEV}</style>
      <CairoDisplay />
    </>
  );
}
