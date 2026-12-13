const f = document.querySelector("iframe");
if (!f) return JSON.stringify({err:"no frame"});
f.style.width = "844px";
f.style.height = "390px";
f.style.flex = "none";
await new Promise(function(r){ setTimeout(r, 1800); });
const d = f.contentDocument;
const doc = d.documentElement;
const body = d.body;
const main = d.querySelector("main") || body;
const cs = getComputedStyle(main);
const visible = Array.from(d.querySelectorAll("main *")).filter(function(e){
  const r = e.getBoundingClientRect();
  const s = getComputedStyle(e);
  return r.width > 4 && r.height > 4 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
}).length;
return JSON.stringify({
  frame: [Math.round(f.getBoundingClientRect().width), Math.round(f.getBoundingClientRect().height)],
  text: (body.innerText || "").length,
  head: (body.innerText || "").slice(0, 90).replace(/\n/g, " / "),
  docH: doc.scrollHeight, docW: doc.scrollWidth,
  mainH: Math.round(main.getBoundingClientRect().height),
  mainOverflow: cs.overflowY,
  bodyBg: getComputedStyle(body).backgroundColor,
  visibleNodes: visible
});
