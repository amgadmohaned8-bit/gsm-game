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

/* ---- the header: one row, one accent (2026-12-12) ------------------------
   His words: the bar reads heavy, six pills of three different weights. So the
   rating and the effect become one unit, the formation is a quiet setting, the
   tactics control keeps the weight of every other control, and the only gold
   thing on the row is the button that does something on this screen. */
.lu .lu-top { gap: 10px; }
.lu .lu-title small { color: #98a4ad; }
.lu .lu-kpis {
  height: 32px;
  padding: 0 2px;
  border-radius: 10px;
  background: rgba(255, 255, 255, .045);
  border: 1px solid rgba(255, 255, 255, .07);
  box-shadow: none;
}
.lu .lu-kpis > div,
.gsm-teal .lu .lu-kpis > div {
  padding: 0 11px;
  align-items: baseline;
  gap: 6px;
  border: 0;
  border-radius: 0;
  background: none;
  text-align: left;
}
.lu .lu-kpis div + div,
.gsm-teal .lu .lu-kpis div + div { margin-left: 0; padding-left: 11px; border-left: 1px solid rgba(255, 255, 255, .09); }
.lu .lu-kpis dt { font-size: 6.5px; color: #77838c; }
.lu .lu-kpis dd { font-size: 18px; color: #eef2f4; }
.lu .lu-kpis div + div dd { font-size: 13px; font-weight: 700; }
.lu .lu-kpis .is-up, .lu .lu-kpis .is-down { color: #cfd8dd; }
/* the formation is a setting, not a headline: no pill, no border */
.lu .lu-formwrap .lu-btn {
  background: none;
  border-color: transparent;
  padding: 0 6px;
  color: #aab4bb;
  box-shadow: none;
}
.lu .lu-formwrap .lu-btn svg { opacity: .65; }
.lu .lu-formwrap .lu-btn span { font-size: 15px; }
/* tactics keeps the weight of an ordinary control */
.lu .lu-formwrap + .lu-btn {
  background: rgba(255, 255, 255, .05);
  border-color: rgba(255, 255, 255, .10);
  box-shadow: none;
  color: #dfe5e8;
}
.lu .lu-formwrap + .lu-btn svg { color: #aab4bb; }
/* the one accent: the action on this screen */
.lu .lu-subs {
  background: linear-gradient(180deg, #f7db96, #dcab4d);
  border: 1px solid #f7db96;
  color: #1b1408;
  box-shadow: 0 6px 16px -8px rgba(247, 219, 150, .5);
}
.lu .lu-subs b { background: rgba(0, 0, 0, .16); color: #2a1f06; }
`;
let st=d.getElementById("inj-sheet-css");if(!st){st=d.createElement("style");st.id="inj-sheet-css";d.head.appendChild(st);}st.textContent=css;
const acts=d.querySelector(".lu-actions");
if(acts && !acts.querySelector(".lu-subs")){
  const b=d.createElement("button");b.type="button";b.className="lu-btn lu-subs";
  b.innerHTML='<span>Subs</span><b>6</b>';
  acts.insertBefore(b,acts.lastElementChild);
}
const bsty=d.createElement("style");bsty.id="inj-optB";
bsty.textContent=`.lu .lu-subs{background:rgba(247,219,150,.14);border:1px solid rgba(247,219,150,.55);color:#f7db96;box-shadow:none;}
.lu .lu-subs b{background:rgba(247,219,150,.16);color:#f7db96;}`;
d.head.appendChild(bsty);
await new Promise(r=>setTimeout(r,350));
const p=d.querySelector(".lu-pitch").getBoundingClientRect();
return JSON.stringify({pitch:[Math.round(p.width),Math.round(p.height)]});
