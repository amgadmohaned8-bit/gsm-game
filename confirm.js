const btns = Array.from(document.querySelectorAll("button"));
const target = btns.find(function(b){ return /^Run query$/.test(b.innerText.trim()); });
if(!target) return JSON.stringify({err:"no confirm button", texts: btns.map(function(b){return b.innerText.trim()}).filter(Boolean).slice(0,20)});
target.click();
await new Promise(function(r){ setTimeout(r, 6000); });
const t = document.body.innerText;
const i = t.indexOf("Results");
return JSON.stringify({out: t.slice(Math.max(0,i-400), i + 500)});
