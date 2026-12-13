const f=document.querySelector("iframe");const d=f?f.contentDocument:document;
const css=`/* ---- the subs sheet (2026-12-12) ----------------------------------------
   His design: no strip under the pitch, so the pitch takes the whole stage;
   a SUBS button in the header raises the bench from the bottom over a blurred
   pitch, and the bench cards are the eleven's own cards, two across. */
.lu {
  display: flex !important;
  flex-direction: column !important;
  grid-template-columns: none !important;
}
.lu .lu-pitch { order: 1; flex: 1 1 auto; min-height: 0; }
.lu .lu-benchbar { display: none !important; }

/* the header button that raises the sheet */
.lu .lu-subs {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: #f2ede4;
  font-weight: 700;
}
.lu .lu-subs b {
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  background: rgba(255, 255, 255, .14);
  font: 800 10.5px/1 "Manrope", sans-serif;
  color: #f7db96;
}

/* the sheet: as tall as its cards need, the pitch blurred behind it */
.lu-veil {
  background: rgba(4, 8, 11, .34);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}
.lu-sheet {
  width: 100%;
  height: auto;
  max-height: 56svh;
  border: 1px solid rgba(255, 255, 255, .12);
  border-bottom: 0;
  border-radius: 16px 16px 0 0;
  background: #0b1116;
  box-shadow: 0 -20px 50px rgba(0, 0, 0, .65);
  padding: 10px clamp(10px, 2vw, 20px) 14px;
}
.lu-sheet > header { gap: 10px; }
.lu-sheet > header strong {
  font: 800 13px/1 "Manrope", sans-serif;
  letter-spacing: .14em;
  color: #cfe3da;
}
.lu-sheet > header span { color: #8aa3b0; font: 500 12px/1.3 "Manrope", sans-serif; }

/* the bench cards: wide, six across when they fit, otherwise as many rows as they need */
.lu-sheet .lu-bench,
.lu-sheet .lu-eleven {
  display: grid;
  grid-template-columns: repeat(auto-fit, 150px);
  justify-content: center;
  align-content: start;
  gap: 10px;
  overflow-y: auto;
  padding: 2px 2px 6px;
}
.lu-sheet .lu-all {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
  overflow-y: auto;
  align-content: start;
  padding: 2px 2px 6px;
}
.lu-sheet .lu-col { display: contents; }
.lu-sheet .lu-col h3, .lu-sheet .lu-empty { display: none; }

/* the card, wide: the photo on the left, the position, name and rating on the right */
.lu-sheet .fc-card {
  --cs: 90px;
  width: 150px;
  height: 90px;
  justify-self: center;
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid rgba(201, 161, 92, .30);
  background: linear-gradient(180deg, #171b21, #0b0e12);
  box-shadow: 0 10px 20px -13px rgba(0, 0, 0, .95), inset 0 1px 0 rgba(255, 255, 255, .05);
}
/* the club colour down the left edge, the only colour the card carries */
.lu-sheet .fc-card::before {
  content: "";
  position: absolute;
  left: 0; top: 0; bottom: 0; right: auto;
  width: 3px;
  height: auto;
  border-radius: 0;
  background: linear-gradient(180deg, var(--kit), var(--kit-2));
  z-index: 6;
  pointer-events: none;
}
.lu-sheet .fc-card .fc-photo {
  left: 10px; top: 23px; right: auto; bottom: auto;
  width: 44px;
  height: 44px;
  border-radius: 10px;
  overflow: hidden;
  background: radial-gradient(72% 84% at 50% 24%, #222a35, #0b0f14 80%);
  box-shadow: inset 0 0 0 1px rgba(201, 161, 92, .16);
  z-index: 1;
}
.lu-sheet .fc-card .fc-photo .pf,
.lu-sheet .fc-card .fc-photo .pp {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: 10px;
  object-fit: cover;
}
.lu-sheet .fc-card .fc-top {
  left: 64px; right: 40px; top: 13px; bottom: auto;
  z-index: 3;
}
.lu-sheet .fc-card .fc-pos { font-size: 7px; letter-spacing: .18em; }
.lu-sheet .fc-card .fc-name {
  left: 64px; right: 8px; top: 32px; bottom: auto;
  max-height: 40px;
  padding: 0;
  font: 700 11px/1.15 "Manrope", sans-serif;
  -webkit-line-clamp: 3;
  z-index: 3;
}
.lu-sheet .fc-card .fc-name > :first-child { display: none; }
.lu-sheet .fc-card .fc-rate {
  left: auto; right: 8px; top: 10px; bottom: auto;
  transform: none;
  min-width: 26px;
  height: 20px;
  padding: 0 5px;
  border-radius: 6px;
  font: 800 13px/1 "Big Shoulders Display", sans-serif;
}
.lu-sheet .fc-card .fc-flags { left: 6px; top: 6px; z-index: 7; }

/* the phone in portrait: two across, the card a little smaller, everything still inside */
@media (max-width: 520px) {
  .lu-sheet .lu-bench, .lu-sheet .lu-eleven { grid-template-columns: repeat(2, 150px); }
  .lu-sheet .fc-card { width: 140px; height: 86px; }
  .lu-sheet .fc-card .fc-photo { left: 9px; top: 22px; width: 42px; height: 42px; }
  .lu-sheet .fc-card .fc-top { left: 60px; right: 38px; top: 12px; }
  .lu-sheet .fc-card .fc-name { left: 60px; right: 7px; top: 30px; font-size: 10.5px; max-height: 40px; }
  .lu-sheet .fc-card .fc-rate { height: 19px; font-size: 12.5px; right: 7px; top: 9px; min-width: 24px; }
}

/* ---- the header: silver glass, ordered by size (2026-12-12) --------------
   His taste, chosen on the dashboard for PLAY MATCH: a cool metallic surface,
   a soft inner highlight, a fine silver hairline, real depth over the dark bar.
   Colour is now uniform, so the order comes from size and position only: the
   readouts are the smallest, the formation next, tactics between, and SUBS is
   the largest thing on the row and holds the far right. */
.lu .lu-top { gap: 10px; }
.lu .lu-top > *:nth-child(3) { margin-left: 0; }
.lu .lu-title small { color: #9aa6ae; }
/* the crest keeps a neutral ring in a silver row; the gold stays on the pitch */
.lu .lu-crest { box-shadow: 0 0 0 1px rgba(220, 230, 238, .38), 0 6px 14px rgba(0, 0, 0, .5); }

/* the material: the dashboard's silver glass, sized for a header control */
.lu .lu-icon,
.lu .gm-burger,
.lu .lu-btn,
.lu .lu-kpis {
  border: 1px solid rgba(232, 242, 250, .38);
  border-top-color: rgba(255, 255, 255, .80);
  border-bottom-color: rgba(190, 204, 216, .30);
  background: linear-gradient(180deg, rgba(242, 248, 253, .24) 0%, rgba(208, 220, 230, .15) 46%, rgba(174, 188, 200, .11) 100%);
  -webkit-backdrop-filter: blur(14px) saturate(1.15);
  backdrop-filter: blur(14px) saturate(1.15);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, .48),
    inset 0 -1px 0 rgba(255, 255, 255, .08),
    0 12px 24px -16px rgba(222, 238, 250, .55),
    0 8px 18px -12px rgba(0, 0, 0, .75);
  color: #eef4f9;
  text-shadow: 0 1px 3px rgba(0, 0, 0, .40);
}
.lu .lu-icon:hover,
.lu .gm-burger:hover,
.lu .lu-btn:hover,
.lu .lu-kpis:hover {
  background: linear-gradient(180deg, rgba(248, 252, 255, .32) 0%, rgba(220, 232, 242, .21) 46%, rgba(188, 202, 214, .16) 100%);
  border-color: rgba(240, 248, 255, .50);
  border-top-color: #fff;
}

/* the two icon buttons: square, the smallest of the solid controls */
.lu .lu-icon,
.lu .gm-burger {
  width: 34px;
  height: 34px;
  border-radius: 11px;
}

/* the readouts: one capsule, the smallest type on the row */
.lu .lu-kpis {
  margin-left: auto;
  height: 32px;
  padding: 0 2px;
  border-radius: 11px;
}
.lu .lu-kpis > div,
.gsm-teal .lu .lu-kpis > div {
  padding: 0 11px;
  align-items: baseline;
  gap: 5px;
  border: 0;
  border-radius: 0;
  background: none;
  text-align: left;
}
.lu .lu-kpis div + div,
.gsm-teal .lu .lu-kpis div + div { margin-left: 0; padding-left: 11px; border-left: 1px solid rgba(255, 255, 255, .16); }
.lu .lu-kpis dt { font: 700 6px/1 "Manrope", sans-serif; letter-spacing: .18em; color: #b6c2cc; text-shadow: none; }
.lu .lu-kpis dd { margin: 0; font: 800 13px/1 "Big Shoulders Display", sans-serif; color: #fff; }
.lu .lu-kpis div + div dd { font-weight: 500; color: #d3dde5; }
.lu .lu-kpis .is-up, .lu .lu-kpis .is-down { font-weight: 500; color: #d3dde5; }

.lu .lu-actions { gap: 8px; align-items: center; }
/* tactics and the subs button are one matched pair: same height, padding, radius
   and label size. What tells SUBS apart is position, last on the right, and its
   count chip, not a different surface. */
.lu .lu-actions .lu-btn,
.lu .lu-actions .lu-subs {
  min-height: 0;
  height: 40px;
  padding: 0 14px;
  border-radius: 12px;
  font: 800 9px/1 "Manrope", sans-serif;
  letter-spacing: .17em;
  gap: 8px;
  color: #eef4f9;
  background: linear-gradient(180deg, rgba(242, 248, 253, .24) 0%, rgba(208, 220, 230, .15) 46%, rgba(174, 188, 200, .11) 100%);
  border: 1px solid rgba(232, 242, 250, .38);
  border-top-color: rgba(255, 255, 255, .80);
  border-bottom-color: rgba(190, 204, 216, .30);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, .48),
    inset 0 -1px 0 rgba(255, 255, 255, .08),
    0 12px 24px -16px rgba(222, 238, 250, .55),
    0 8px 18px -12px rgba(0, 0, 0, .75);
}
.lu .lu-actions .lu-btn svg { width: 14px; height: 14px; opacity: .92; color: #e6eef5; }
.lu .lu-actions .lu-subs b {
  min-width: 19px;
  height: 19px;
  border-radius: 6px;
  background: rgba(255, 255, 255, .22);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .35);
  font: 800 9px/1 "Manrope", sans-serif;
  color: #fff;
}
/* the formation: a setting, so the smallest of the pills */
.lu .lu-formwrap .lu-btn {
  min-height: 0;
  height: 34px;
  padding: 0 10px;
  border-radius: 10px;
  font: 800 7.5px/1 "Manrope", sans-serif;
  letter-spacing: .16em;
  color: #dbe5ec;
}
.lu .lu-formwrap .lu-btn svg { width: 13px; height: 13px; opacity: .8; }
.lu .lu-formwrap .lu-btn span { font: 700 12px/1 "Big Shoulders Display", sans-serif; letter-spacing: .04em; }
`;
let st=d.getElementById("inj-sheet-css");if(!st){st=d.createElement("style");st.id="inj-sheet-css";d.head.appendChild(st);}st.textContent=css;
const burger=d.querySelector(".lu-top .gm-burger");
const back=d.querySelector(".lu-top .lu-icon");
if(burger && back) back.after(burger);
const acts=d.querySelector(".lu-actions");
if(acts && !acts.querySelector(".lu-subs")){
  const b=d.createElement("button");b.type="button";b.className="lu-btn lu-subs";
  b.innerHTML='<span>Subs</span><b>6</b>';
  acts.appendChild(b);
}
await new Promise(r=>setTimeout(r,400));
const p=d.querySelector(".lu-pitch").getBoundingClientRect();
const h=d.querySelector(".lu-top").getBoundingClientRect();
const boxes=[...d.querySelectorAll(".lu-top .lu-icon,.lu-top .gm-burger,.lu-kpis,.lu-formwrap .lu-btn,.lu-actions .lu-btn")].map(e=>{const r=e.getBoundingClientRect();return (e.className.split(" ").pop()||e.tagName)+":"+Math.round(r.width)+"x"+Math.round(r.height);});
return JSON.stringify({pitch:[Math.round(p.width),Math.round(p.height)],header:Math.round(h.height),boxes});
