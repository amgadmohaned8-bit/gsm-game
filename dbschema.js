const f=document.querySelector("iframe");const d=f?f.contentDocument:document;
const w=f?f.contentWindow:window;
const raw=w.localStorage.getItem("sb-sjalvvowzcokiyozcwrc-auth-token");
const tok=JSON.parse(raw).access_token;
const key="sb_publishable_ZxIuS-NfMiTyx66QQWbIFA_Fn-xYt6_";
const h={apikey:key,Authorization:"Bearer "+tok,Accept:"application/openapi+json"};
const r=await fetch("https://sjalvvowzcokiyozcwrc.supabase.co/rest/v1/",{headers:h});
let spec=null;
try{spec=await r.json()}catch(e){}
const out={status:r.status};
if(spec && spec.definitions){
  const t=spec.definitions.training_sessions;
  out.training= t ? Object.fromEntries(Object.entries(t.properties||{}).map(([k,v])=>[k,(v.format||v.type||"")+(v.description?" | "+String(v.description).slice(0,40):"")])) : null;
  out.required = t ? t.required : null;
  out.tables = Object.keys(spec.definitions).length;
}
return JSON.stringify(out);
