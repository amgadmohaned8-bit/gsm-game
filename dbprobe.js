const f=document.querySelector("iframe");const d=f?f.contentDocument:document;
const w=f?f.contentWindow:window;
const raw=w.localStorage.getItem("sb-sjalvvowzcokiyozcwrc-auth-token");
const tok=JSON.parse(raw).access_token;
const base="https://sjalvvowzcokiyozcwrc.supabase.co/rest/v1/";
const key="sb_publishable_ZxIuS-NfMiTyx66QQWbIFA_Fn-xYt6_";
const h={apikey:key,Authorization:"Bearer "+tok,"Content-Type":"application/json"};
// a payload that cannot insert: player_id is NOT NULL, so this only tells us how far the request gets
const bad={user_id:"00000000-0000-0000-0000-000000000000",season:"probe",matchday:-999,player_id:null,gain:0,league_id:"probe"};
const r=await fetch(base+"training_sessions",{method:"POST",headers:{...h,Prefer:"return=minimal"},body:JSON.stringify(bad)});
const text=await r.text();
// and the same shape with a real player id but a user_id that is not the signed-in user: RLS must refuse it
const me=(await (await fetch(base+"training_sessions?select=user_id&limit=1",{headers:h})).json())[0].user_id;
const bad2={user_id:me,season:"probe",matchday:-998,player_id:null,gain:0,league_id:"probe"};
const r2=await fetch(base+"training_sessions",{method:"POST",headers:{...h,Prefer:"return=minimal"},body:JSON.stringify(bad2)});
const text2=await r2.text();
return JSON.stringify({probe1:{status:r.status,body:text.slice(0,300)},probe2:{status:r2.status,body:text2.slice(0,300)}});
