const f=document.querySelector("iframe");const d=f?f.contentDocument:document;
const w=f?f.contentWindow:window;
const raw=w.localStorage.getItem("sb-sjalvvowzcokiyozcwrc-auth-token");
const tok=JSON.parse(raw).access_token;
const key="sb_publishable_ZxIuS-NfMiTyx66QQWbIFA_Fn-xYt6_";
const tries=[];
async function go(label,headers){const r=await fetch("https://sjalvvowzcokiyozcwrc.supabase.co/rest/v1/",{headers});let body=null;try{body=await r.text()}catch(e){}tries.push({label,status:r.status,head:(body||"").slice(0,120)});if(r.ok&&body){try{const j=JSON.parse(body);if(j.definitions){const t=j.definitions.training_sessions;tries.push({columns:t?Object.entries(t.properties||{}).map(([k,v])=>k+":"+(v.format||v.type)):null,required:t?t.required:null});}}catch(e){}}}
await go("apikey+json",{apikey:key,Authorization:"Bearer "+tok,Accept:"application/json"});
await go("apikey only",{apikey:key,Accept:"application/json"});
await go("apikey+openapi",{apikey:key,Accept:"application/openapi+json"});
return JSON.stringify(tries);
