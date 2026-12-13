const f=document.querySelector("iframe");const d=f?f.contentDocument:document;
const w=f?f.contentWindow:window;
const raw=w.localStorage.getItem("sb-sjalvvowzcokiyozcwrc-auth-token");
if(!raw) return JSON.stringify({err:"no session"});
const tok=JSON.parse(raw).access_token;
const base="https://sjalvvowzcokiyozcwrc.supabase.co/rest/v1/";
const key="sb_publishable_ZxIuS-NfMiTyx66QQWbIFA_Fn-xYt6_";
const h={apikey:key,Authorization:"Bearer "+tok};
async function q(path){const r=await fetch(base+path,{headers:h});let body;try{body=await r.json()}catch(e){body=String(e)}return {path,status:r.status,body:typeof body==="string"?body.slice(0,240):body};}
const out=[];
out.push(await q("training_sessions?select=*&limit=3"));
out.push(await q("training_sessions?select=league_id&limit=1"));
return JSON.stringify(out);
