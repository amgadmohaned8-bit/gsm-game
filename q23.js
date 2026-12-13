const m = window.monaco;
const model = m.editor.getModels()[0];
const run = [...document.querySelectorAll("button")].find(b=>/^Run/.test(b.innerText.trim()));
async function q(sql, marker){
  model.setValue(sql);
  await new Promise(r=>setTimeout(r,400));
  run.click();
  await new Promise(r=>setTimeout(r,4000));
  const t = document.body.innerText;
  const i = t.indexOf("Results");
  const seg = t.slice(i, i+1400);
  const j = seg.indexOf("Chart");
  return {sql:marker, out: seg.slice(0, j>0?j:1200)};
}
const out = [];
out.push(await q("select conname, contype, pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'public.training_sessions'::regclass;", "constraints"));
out.push(await q("select tgname, pg_get_triggerdef(oid) as def from pg_trigger where tgrelid = 'public.training_sessions'::regclass and not tgisinternal;", "triggers"));
out.push(await q("select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='training_sessions' order by ordinal_position;", "columns"));
return JSON.stringify(out);
