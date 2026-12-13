const f=document.querySelector("iframe");const d=f?f.contentDocument:document;
const s=d.createElement("style"); s.id="inj-sheet2";
s.textContent=`.lu-benchbar{position:fixed !important;left:0;right:0;bottom:0;width:auto !important;height:56% !important;z-index:80 !important;transform:none !important;background:#0b1116;border-top:1px solid rgba(255,255,255,.14);padding:8px 12px 12px !important;display:flex !important;flex-direction:column !important;box-shadow:0 -20px 50px rgba(0,0,0,.6);}
.lu-benchbar .lu-bhead{display:flex;align-items:baseline;gap:8px;padding:2px 2px 8px;}
.lu-benchbar .lu-bscroll{display:grid !important;grid-template-columns:1fr 1fr !important;gap:8px !important;align-content:start !important;overflow-y:auto !important;flex:1 1 auto !important;}
.lu-benchbar .fc-card{--cs:124px !important;width:124px !important;height:auto !important;aspect-ratio:86/100 !important;justify-self:center;}
.lu-benchbar .fc-card .fc-photo{position:absolute !important;inset:0 0 24% 0 !important;overflow:hidden !important;border-radius:0 !important;}
.lu-benchbar .fc-card .fc-photo .pf,.lu-benchbar .fc-card .fc-photo svg{width:100% !important;height:100% !important;border-radius:0 !important;object-fit:cover !important;}
.lu-benchbar .fc-card .fc-rate{position:absolute !important;top:3px !important;right:4px !important;left:auto !important;bottom:auto !important;z-index:4 !important;}
.lu-benchbar .fc-card .fc-top{position:absolute !important;top:3px !important;left:5px !important;z-index:4 !important;}`;
d.head.appendChild(s);
await new Promise(r=>setTimeout(r,500));
const cards=[...d.querySelectorAll(".lu-bscroll .fc-card")];const r0=cards[0].getBoundingClientRect();
const bar=d.querySelector(".lu-benchbar").getBoundingClientRect();
return JSON.stringify({card:[Math.round(r0.width),Math.round(r0.height)],sheet:[Math.round(bar.width),Math.round(bar.height)]});
