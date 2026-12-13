const model = window.monaco.editor.getModels()[0];
model.setValue("select indexname, indexdef from pg_indexes where schemaname='public' and tablename='training_sessions'");
await new Promise(function(r){ setTimeout(r, 400); });
const run = Array.from(document.querySelectorAll("button")).filter(function(b){ return b.innerText.trim().indexOf("Run") === 0; })[0];
run.click();
await new Promise(function(r){ setTimeout(r, 4500); });
const t = document.body.innerText;
const i = t.indexOf("Results");
return JSON.stringify({out: t.slice(i, i + 700)});
