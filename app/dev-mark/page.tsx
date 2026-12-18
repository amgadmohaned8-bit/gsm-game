"use client";
// mockups only: the sponsors screen in three different structures of where the sponsors live
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import SponsorStands from "@/components/SponsorStands";
import { SPONSORS, type Slots } from "@/lib/sponsors";

const money = (n: number) => "€" + n.toLocaleString("en-US");
const SLOTS = { main: "eand", north: "pepsi", south: "vodafone", east: "oppo" } as unknown as Slots;

function Card({ i, wide }: { i: number; wide?: boolean }) {
  const s = SPONSORS[i];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: wide ? "10px 14px" : "8px 10px", borderRadius: 12, background: i === 0 ? "rgba(30,58,74,0.95)" : "rgba(14,26,36,0.92)", border: i === 0 ? "1px solid #3d7f96" : "1px solid rgba(120,160,180,0.18)" }}>
      <span style={{ width: 40, height: 40, borderRadius: 8, background: "#f4f7f9", display: "grid", placeItems: "center", flex: "0 0 auto" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={s.logo} alt="" style={{ width: 30, height: 30, objectFit: "contain" }} />
      </span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", color: "#eef4f8", fontSize: 15, fontWeight: 600, whiteSpace: "nowrap" }}>{s.name}</span>
        <span style={{ display: "block", color: "#8fa8b8", fontSize: 12.5 }}>{money(s.rate)} / season</span>
      </span>
      {i === 0 ? <span style={{ marginLeft: "auto", color: "#7fd6a6", fontSize: 16 }}>✓</span> : null}
    </div>
  );
}

const Confirm = ({ big }: { big?: boolean }) => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, height: big ? 52 : 44, borderRadius: 12, background: "#2f7a4f", color: "#f2fff8", fontSize: 15, fontWeight: 600 }}>
    ✓ Confirm · €3,750,000
  </div>
);

const Stadium = ({ h }: { h: number | string }) => (
  <div style={{ position: "relative", height: h, minHeight: 0, overflow: "hidden", borderRadius: 14, background: "#0b1526" }}>
    <SponsorStands slots={SLOTS} anim={null} onReady={() => {}} />
  </div>
);

function Stack() {
  return (
    <div style={{ position: "absolute", inset: 0, display: "grid", gridTemplateRows: "minmax(120px, 46%) auto 1fr auto", gap: 10, padding: 12 }}>
      <Stadium h="100%" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
        {SPONSORS.map((_, i) => <Card key={i} i={i} />)}
      </div>
      <div />
      <Confirm />
    </div>
  );
}

function Split() {
  return (
    <div style={{ position: "absolute", inset: 0, display: "grid", gridTemplateColumns: "minmax(0, 1.6fr) minmax(260px, 0.9fr)", gap: 12, padding: 12 }}>
      <Stadium h="100%" />
      <div style={{ display: "grid", gridTemplateRows: "auto 1fr auto", gap: 8, minWidth: 0 }}>
        <div style={{ color: "#dceaf2", fontSize: 13, letterSpacing: 0.4, textTransform: "uppercase" }}>Main stand</div>
        <div style={{ display: "grid", gap: 7, alignContent: "start", overflow: "hidden" }}>
          {SPONSORS.map((_, i) => <Card key={i} i={i} wide />)}
        </div>
        <Confirm />
      </div>
    </div>
  );
}

function Dock() {
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <Stadium h="100%" />
      <div style={{ position: "absolute", left: 12, right: 12, bottom: 12, display: "grid", gap: 8 }}>
        <div style={{ display: "flex", gap: 8, overflow: "hidden" }}>
          {SPONSORS.map((s, i) => (
            <div key={i} style={{ flex: "1 1 0", minWidth: 0, padding: "7px 8px", borderRadius: 10, background: i === 0 ? "rgba(24,60,42,0.94)" : "rgba(8,16,24,0.86)", border: i === 0 ? "1px solid #7fd6a6" : "1px solid rgba(120,160,180,0.25)", display: "grid", placeItems: "center", gap: 3 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.logo} alt="" style={{ width: 34, height: 18, objectFit: "contain", filter: "brightness(0) invert(1)", opacity: 0.95 }} />
              <span style={{ color: "#cfe2ec", fontSize: 10.5, whiteSpace: "nowrap" }}>{money(s.rate)}</span>
            </div>
          ))}
        </div>
        <Confirm />
      </div>
    </div>
  );
}

function Stage() {
  const d = useSearchParams().get("d") || "stack";
  return (
    <div style={{ position: "fixed", inset: 0, background: "#08121c", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ position: "absolute", top: 10, left: 12, right: 12, display: "flex", justifyContent: "space-between", color: "#9fb6c4", fontSize: 12, zIndex: 5 }}>
        <span>‹ Back</span><span>ZED FC · 2026/27</span>
      </div>
      <div style={{ position: "absolute", inset: 0, paddingTop: 34 }}>
        {d === "split" ? <Split /> : d === "dock" ? <Dock /> : <Stack />}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Stage />
    </Suspense>
  );
}
