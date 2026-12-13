const id="probe-frame";
document.getElementById("probe-box")?.remove();
const box=document.createElement("div");
box.id="probe-box";
box.style.cssText="position:fixed;inset:0;z-index:99999;background:#000;display:block;margin:0;padding:0;";
const fr=document.createElement("iframe");
fr.id=id; fr.src="/game/finances";
fr.style.cssText="width:1024px;height:576px;border:0;display:block;background:#05070a;";
box.appendChild(fr); document.body.appendChild(box);
await new Promise(function(r){ setTimeout(r, 9000); });
const d=fr.contentDocument, w=fr.contentWindow;
const st=d.createElement("style");
st.textContent=".fn{position:static !important;width:auto !important;translate:none !important;left:auto !important;top:auto !important;display:block !important;pointer-events:auto !important;z-index:auto !important;}";
d.head.appendChild(st);
await new Promise(function(r){ setTimeout(r, 1200); });
const rect=function(s){ const e=d.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]; };
const main=d.querySelector("main.fn");
return JSON.stringify({
  vp:[w.innerWidth,w.innerHeight],
  main:rect("main.fn"), body:rect(".fn-body"), hero:rect(".fn-hero"),
  balance:rect(".fn-balance"), kpis:rect(".fn-kpis"), split:rect(".fn-split"),
  mainScroll:[main.scrollHeight, main.clientHeight],
  text:(d.body.innerText||"").length
});
