const f=document.querySelector("iframe");const d=f?f.contentDocument:document;
const w=f?f.contentWindow:window;
const raw=w.localStorage.getItem("sb-sjalvvowzcokiyozcwrc-auth-token");
const tok=JSON.parse(raw).access_token;
const base="https://sjalvvowzcokiyozcwrc.supabase.co/rest/v1/";
const key="sb_publishable_ZxIuS-NfMiTyx66QQWbIFA_Fn-xYt6_";
const h={apikey:key,Authorization:"Bearer "+tok};
async function q(path){const r=await fetch(base+path,{headers:h});let b;try{b=await r.json()}catch(e){b=String(e)}return {status:r.status,body:b};}
const out={};
const tr=await q("training_sessions?select=league_id,season,matchday,player_id,created_at&order=created_at.desc&limit=200");
if(Array.isArray(tr.body)){
  const by={};
  for(const r of tr.body){const k=String(r.league_id);by[k]=(by[k]||0)+1;}
  out.trainingRows=tr.body.length;
  out.byLeague=by;
  out.newest=tr.body.slice(0,5).map(r=>[r.league_id,r.season,r.matchday,r.player_id,r.created_at]);
  out.oldest=tr.body.slice(-3).map(r=>[r.league_id,r.season,r.matchday,r.player_id,r.created_at]);
} else out.trainingRows=tr;
const m=await q("matches?select=league_id&limit=1000");
if(Array.isArray(m.body)){const by={};for(const r of m.body)by[String(r.league_id)]=(by[String(r.league_id)]||0)+1;out.matchLeagues=by;out.matches=m.body.length;} else out.matchLeagues=m;
out.contract=await q("manager_contracts?select=*");
out.careers=await q("manager_careers?select=*");
const mc=await q("matchdays?select=*&limit=1");
out.matchdaysTable=mc.status;
return JSON.stringify(out);
