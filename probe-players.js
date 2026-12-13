const id="probe-frame";
document.getElementById("probe-box")?.remove();
const box=document.createElement("div");
box.id="probe-box";
box.style.cssText="position:fixed;inset:0;z-index:99999;background:#000;display:block;margin:0;padding:0;";
const fr=document.createElement("iframe");
fr.id=id; fr.src="/game/players";
fr.style.cssText="width:1024px;height:576px;border:0;display:block;background:#05070a;";
box.appendChild(fr); document.body.appendChild(box);
const t0=performance.now();
let ready=null, samples=[];
for(let i=0;i<40;i++){
  await new Promise(function(r){ setTimeout(r, 400); });
  const d=fr.contentDocument;
  if(!d||!d.body){ samples.push([Math.round(performance.now()-t0),"no-body"]); continue; }
  const txt=(d.body.innerText||"").trim();
  samples.push([Math.round(performance.now()-t0), txt.slice(0,26).replace(/\n/g," / ")]);
  if(txt && txt.indexOf("Opening the club")!==0 && txt.length>200){ ready=Math.round(performance.now()-t0); break; }
}
const d=fr.contentDocument, w=fr.contentWindow;
let res=[];
try{ res = w.performance.getEntriesByType("resource").map(function(e){ return [e.name.replace("https://sjalvvowzcokiyozcwrc.supabase.co","sb"), Math.round(e.duration), Math.round(e.startTime)]; }).sort(function(a,b){ return b[1]-a[1]; }).slice(0,12); }catch(e){ res=[["err",0,0]]; }
let nav=null;
try{ const n=w.performance.getEntriesByType("navigation")[0]; if(n) nav={domContentLoaded:Math.round(n.domContentLoadedEventEnd), load:Math.round(n.loadEventEnd), ttfb:Math.round(n.responseStart)}; }catch(e){}
return JSON.stringify({readyMs:ready, firstSamples:samples.slice(0,8), slowest:res, nav});
