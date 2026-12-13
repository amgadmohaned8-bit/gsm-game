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
const rect=function(s){ const e=d.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]; };
const main=d.querySelector("main.fn");
const cs=main?getComputedStyle(main):null;
return JSON.stringify({
  vp:[w.innerWidth,w.innerHeight],
  main:rect("main.fn"), mainPos:cs?cs.position:null,
  body:rect(".fn-body"), hero:rect(".fn-hero"), balance:rect(".fn-balance"), kpis:rect(".fn-kpis"),
  mainScroll:main?[main.scrollHeight, main.clientHeight]:null,
  text:(d.body.innerText||"").length
});
