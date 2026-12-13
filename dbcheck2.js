const f=document.querySelector("iframe");const d=f?f.contentDocument:document;
const w=f?f.contentWindow:window;
const raw=w.localStorage.getItem("sb-sjalvvowzcokiyozcwrc-auth-token");
const tok=JSON.parse(raw).access_token;
const base="https://sjalvvowzcokiyozcwrc.supabase.co/rest/v1/";
const key="sb_publishable_ZxIuS-NfMiTyx66QQWbIFA_Fn-xYt6_";
const h={apikey:key,Authorization:"Bearer "+tok};
async function q(path){const r=await fetch(base+path,{headers:h});let b;try{b=await r.json()}catch(e){b=String(e)}return {path,status:r.status,body:b};}
const out={};
out.recent=await q("training_sessions?select=season,matchday,player_id,gain,created_at,league_id&order=created_at.desc&limit=8");
out.contract=await q("manager_contracts?select=selected_league,selected_club,room_id");
out.careers=await q("manager_careers?select=league_id,club_id,room_id,appointed_at&order=appointed_at.asc");
return JSON.stringify(out);
