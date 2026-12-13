const model = window.monaco.editor.getModels()[0];
model.setValue("select indexname from pg_indexes where schemaname='public' and tablename='training_sessions' order by indexname");
await new Promise(function(r){ setTimeout(r, 500); });
const run = Array.from(document.querySelectorAll("button")).filter(function(b){ return b.innerText.trim().indexOf("Run") === 0; })[0];
run.click();
await new Promise(function(r){ setTimeout(r, 5000); });
const t = document.body.innerText;
const i = t.indexOf("Results");
return JSON.stringify({out: t.slice(Math.max(0,i-120), i + 320)});
