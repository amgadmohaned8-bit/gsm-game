const id = "probe-frame";
document.getElementById(id)?.remove();
const box = document.createElement("div");
box.id = "probe-box";
box.style.cssText = "position:fixed;inset:0;z-index:99999;background:#000;display:grid;place-items:start center;padding:0;margin:0;";
const fr = document.createElement("iframe");
fr.id = id;
fr.src = "/game/finances";
fr.style.cssText = "width:866px;height:400px;border:0;display:block;background:#05070a;";
box.appendChild(fr);
document.body.appendChild(box);
await new Promise(function(r){ setTimeout(r, 9000); });
const d = fr.contentDocument;
const w = fr.contentWindow;
const body = d.body;
const hero = d.querySelector(".fn-hero");
const balance = d.querySelector(".fn-balance");
const kpis = d.querySelector(".fn-kpis");
const split = d.querySelector(".fn-split");
const rect = function(e){ if(!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
return JSON.stringify({
  viewport: [w.innerWidth, w.innerHeight],
  docH: d.documentElement.scrollHeight,
  text: (body.innerText||"").length,
  head: (body.innerText||"").slice(0,70).replace(/\n/g," / "),
  hero: rect(hero), balance: rect(balance), kpis: rect(kpis), split: rect(split),
  scrollY: w.scrollY
});
