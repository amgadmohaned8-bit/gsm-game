"use client";
// mockups only: three ideas for where the sponsors live on the sponsors screen
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import SponsorStands from "@/components/SponsorStands";
import { SPONSORS, type Slots } from "@/lib/sponsors";

const money = (n: number) => "€" + n.toLocaleString("en-US");
const TOTAL = SPONSORS.reduce((a, s) => a + s.rate, 0);
const CLEAN = { main: null, north: null, south: null, east: null } as unknown as Slots;
const DRESSED = { main: "eand", north: "pepsi", south: "vodafone", east: "oppo" } as unknown as Slots;

function Stadium({ slots, blur }: { slots: Slots; blur?: boolean }) {
  return (
    <div className="mk-bowl" style={blur ? { filter: "blur(10px) saturate(1.15) brightness(1.35)", transform: "scale(1.22)" } : undefined}>
      <SponsorStands slots={slots} anim={null} onReady={() => {}} />
    </div>
  );
}

/* ---------- A: the sponsors are the pitchside LED boards ---------- */
function Boards() {
  return (
    <div className="mk a">
      <div className="a-bowl"><Stadium slots={CLEAN} /></div>
      <div className="a-boards">
        {SPONSORS.map((s, i) => (
          <div key={s.key} className={"a-board" + (i === 0 ? " on" : "")} style={{ background: s.seat }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.logo} alt="" />
            <span className="a-fee">{money(s.rate)}</span>
          </div>
        ))}
      </div>
      <div className="a-strip">
        <span className="a-lead">Main stand</span>
        <div className="a-dots">
          {SPONSORS.map((s, i) => <i key={s.key} className={i === 0 ? "on" : ""} />)}
        </div>
        <span className="a-hint">Tap a board to set it</span>
      </div>
      <footer className="mk-foot"><span className="mk-total">Confirm all six · {money(TOTAL)}</span><span className="mk-go">Confirm</span></footer>
    </div>
  );
}

/* ---------- B: the sponsors are deal sheets pinned on the dressing-room wall ---------- */
function Wall() {
  return (
    <div className="mk b">
      <div className="b-glow"><Stadium slots={DRESSED} blur /></div>
      <div className="b-wall">
        <div className="b-head"><span>Main stand deals</span><span className="b-sub">2026/27</span></div>
        <div className="b-grid">
          {SPONSORS.map((s, i) => (
            <div key={s.key} className={"b-card" + (i === 0 ? " on" : "")}>
              <span className="b-logo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.logo} alt="" />
              </span>
              <span className="b-name">{s.name}</span>
              <span className="b-fee">{money(s.rate)}<em> / season</em></span>
              <span className={"b-switch" + (i === 0 ? " on" : "")}>{i === 0 ? "ON" : "OFF"}</span>
            </div>
          ))}
        </div>
      </div>
      <footer className="mk-foot"><span className="mk-total">Confirm all six · {money(TOTAL)}</span><span className="mk-go">Confirm</span></footer>
    </div>
  );
}

/* ---------- C: one big card that flips through them ---------- */
function Flip() {
  const main = SPONSORS[0];
  return (
    <div className="mk c">
      <div className="c-glow"><Stadium slots={DRESSED} blur /></div>
      <div className="c-stage">
        <div className="c-deck">
          <div className="c-card behind l" />
          <div className="c-card behind r" />
          <div className="c-card front">
            <span className="c-badge">Main stand</span>
            <span className="c-logo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={main.logo} alt="" />
            </span>
            <span className="c-name">{main.name}</span>
            <span className="c-fee">{money(main.rate)}<em> / season</em></span>
            <span className="c-pick">Chosen</span>
          </div>
          <span className="c-arrow l">‹</span>
          <span className="c-arrow r">›</span>
        </div>
        <div className="c-dots">{SPONSORS.map((s, i) => <i key={s.key} className={i === 0 ? "on" : ""} />)}</div>
      </div>
      <footer className="mk-foot"><span className="mk-total">Confirm all six · {money(TOTAL)}</span><span className="mk-go">Confirm</span></footer>
    </div>
  );
}

function Stage() {
  const d = useSearchParams().get("d") || "boards";
  return (
    <>
      <style jsx global>{`
        .mk { position: fixed; inset: 0; background: #060d14; color: #eaf2f7; overflow: hidden;
              font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
        .mk-bowl { position: absolute; inset: 0; }
        .mk-foot { position: absolute; left: 0; right: 0; bottom: 0; height: 68px; display: flex; align-items: center;
                   justify-content: space-between; gap: 12px; padding: 0 16px; background: rgba(6,13,20,.94);
                   border-top: 1px solid rgba(140,175,195,.18); z-index: 6; }
        .mk-total { font-size: 14px; color: #9fb6c4; }
        .mk-go { padding: 10px 22px; border-radius: 10px; background: #2f7a4f; color: #f2fff8; font-weight: 600; font-size: 15px; }

        /* A */
        .a .a-bowl { position: absolute; inset: 0 0 68px 0; }
        .a-boards { position: absolute; left: 0; right: 0; bottom: 132px; display: flex; gap: 6px; padding: 0 12px;
                    transform: perspective(760px) rotateX(16deg); transform-origin: bottom center; z-index: 4; }
        .a-board { flex: 1 1 0; min-width: 0; height: 56px; border-radius: 5px; display: grid; place-items: center; gap: 2px;
                   box-shadow: 0 8px 26px rgba(0,0,0,.55), inset 0 0 22px rgba(255,255,255,.12);
                   border: 1px solid rgba(255,255,255,.18); opacity: .82; }
        .a-board.on { opacity: 1; border-color: #9fe8c2; box-shadow: 0 8px 26px rgba(0,0,0,.55), 0 0 0 2px rgba(159,232,194,.7), inset 0 0 26px rgba(255,255,255,.2); }
        .a-board img { height: 22px; max-width: 82%; object-fit: contain; background: #f6f9fb; border-radius: 3px; padding: 2px 7px; }
        .a-fee { font-size: 9.5px; letter-spacing: .3px; color: rgba(255,255,255,.85); }
        .a-strip { position: absolute; left: 0; right: 0; bottom: 68px; height: 64px; display: flex; align-items: center;
                   gap: 12px; padding: 0 16px; background: linear-gradient(0deg, rgba(6,13,20,.96), rgba(6,13,20,.55)); z-index: 5; }
        .a-lead { font-size: 13px; letter-spacing: .6px; text-transform: uppercase; color: #cfe2ec; }
        .a-dots { display: flex; gap: 7px; }
        .a-dots i { width: 9px; height: 9px; border-radius: 50%; background: rgba(160,190,205,.32); }
        .a-dots i.on { background: #9fe8c2; }
        .a-hint { margin-left: auto; font-size: 12.5px; color: #8ba3b3; }

        /* B */
        .b-glow { position: absolute; inset: -22% -10% -28% -10%; opacity: 1; }
        .b-wall { position: absolute; inset: 0 0 68px 0; display: grid; grid-template-rows: auto 1fr; gap: 14px;
                  padding: 22px 18px 18px; background: radial-gradient(120% 95% at 50% 48%, rgba(6,13,20,.18), rgba(6,13,20,.55) 58%, rgba(6,13,20,.9)); }
        .b-head { display: flex; align-items: baseline; gap: 10px; font-size: 13px; letter-spacing: .8px;
                  text-transform: uppercase; color: #cfe2ec; }
        .b-sub { font-size: 11.5px; letter-spacing: .4px; color: #7d95a5; }
        .b-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: min-content;
                  gap: 12px; align-content: center; }
        .b-card { position: relative; display: grid; grid-template-rows: auto auto auto; align-content: center; gap: 6px;
                  padding: 14px; border-radius: 12px; background: rgba(13,26,36,.9); border: 1px solid rgba(140,175,195,.2);
                  box-shadow: 0 14px 30px rgba(0,0,0,.45); min-width: 0; }
        .b-card.on { border-color: #6fb894; background: rgba(20,44,38,.92); box-shadow: 0 14px 30px rgba(0,0,0,.45), inset 0 0 0 1px rgba(127,214,166,.35); }
        .b-logo { width: 46px; height: 46px; border-radius: 9px; background: #f4f7f9; display: grid; place-items: center; }
        .b-logo img { width: 34px; height: 34px; object-fit: contain; }
        .b-name { font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .b-fee { font-size: 12.5px; color: #9fb6c4; }
        .b-fee em { font-style: normal; color: #7d95a5; }
        .b-switch { position: absolute; top: 12px; right: 12px; font-size: 10px; letter-spacing: .6px; padding: 3px 8px;
                    border-radius: 20px; background: rgba(160,190,205,.14); color: #a9c0cd; }
        .b-switch.on { background: rgba(127,214,166,.2); color: #9fe8c2; }

        /* C */
        .c-glow { position: absolute; inset: -6%; opacity: 1; }
        .c-stage { position: absolute; inset: 0 0 68px 0; display: grid; grid-template-rows: 1fr auto; place-items: center; padding: 24px 0 8px; }
        .c-deck { position: relative; display: grid; place-items: center; width: min(470px, 86vw); height: min(470px, 66vh); }
        .c-card { border-radius: 18px; background: rgba(11,22,31,.94); border: 1px solid rgba(140,175,195,.22);
                  box-shadow: 0 26px 60px rgba(0,0,0,.6); }
        .c-card.behind { position: absolute; width: 78%; height: 82%; opacity: .5; }
        .c-card.behind.l { transform: translateX(-34%) rotate(-4deg) scale(.9); }
        .c-card.behind.r { transform: translateX(34%) rotate(4deg) scale(.9); }
        .c-card.front { position: relative; width: 100%; height: 100%; display: grid; justify-items: center; align-content: center; gap: 10px; padding: 26px; }
        .c-badge { font-size: 11px; letter-spacing: 1px; text-transform: uppercase; color: #8fb0c2; }
        .c-logo { width: 96px; height: 96px; border-radius: 18px; background: #f4f7f9; display: grid; place-items: center; }
        .c-logo img { width: 72px; height: 72px; object-fit: contain; }
        .c-name { font-size: 26px; font-weight: 650; }
        .c-fee { font-size: 15px; color: #a9c0cd; }
        .c-fee em { font-style: normal; color: #7d95a5; }
        .c-pick { margin-top: 6px; padding: 6px 14px; border-radius: 20px; background: rgba(127,214,166,.18); color: #9fe8c2; font-size: 12px; letter-spacing: .5px; }
        .c-arrow { position: absolute; top: 50%; transform: translateY(-50%); font-size: 30px; color: #9fb6c4; }
        .c-arrow.l { left: -18px; } .c-arrow.r { right: -18px; }
        .c-dots { display: flex; gap: 8px; padding: 14px 0 6px; }
        .c-dots i { width: 8px; height: 8px; border-radius: 50%; background: rgba(160,190,205,.3); }
        .c-dots i.on { background: #9fe8c2; }

        /* phones held upright: the six must all fit, nothing clipped by the footer */
        @media (max-width: 560px) {
          .a-boards { flex-wrap: wrap; gap: 5px; bottom: 150px; }
          .a-board { flex: 1 1 30%; height: 44px; }
          .a-board img { height: 15px; }
          .a-strip { height: 76px; flex-wrap: wrap; }
          .a-hint { width: 100%; margin: 0; }
          .b-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: auto; gap: 9px; }
          .b-card { padding: 10px; }
          .b-logo { width: 34px; height: 34px; border-radius: 7px; }
          .b-logo img { width: 24px; height: 24px; }
          .b-name { font-size: 13px; }
          .c-deck { width: 88vw; height: 52vh; }
          .c-name { font-size: 21px; }
          .c-arrow.l { left: -14px; } .c-arrow.r { right: -14px; }
        }
        /* a phone on its side: short, so the wall scrolls inside its own box */
        @media (max-height: 460px) {
          .b-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: auto; overflow: auto; align-content: start; }
          .b-card { padding: 8px 10px; }
          .b-logo { width: 26px; height: 26px; }
          .b-logo img { width: 19px; height: 19px; }
          .c-deck { height: 56vh; }
          .a-boards { bottom: 118px; }
          .a-board { height: 40px; }
        }
      `}</style>
      {d === "wall" ? <Wall /> : d === "flip" ? <Flip /> : <Boards />}
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Stage />
    </Suspense>
  );
}
