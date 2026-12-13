const model = window.monaco.editor.getModels()[0];
model.setValue("begin;\ninsert into public.training_sessions (user_id, season, matchday, player_id, gain, league_id)\nvalues (auth.uid(), 'trigger-probe', 9999, 'probe-player', 1.5, 'trigger-probe');\nselect player_id, gain from public.training_sessions where season = 'trigger-probe';\nrollback;");
await new Promise(function(r){ setTimeout(r, 500); });
const run = Array.from(document.querySelectorAll("button")).filter(function(b){ return b.innerText.trim().indexOf("Run") === 0; })[0];
run.click();
await new Promise(function(r){ setTimeout(r, 6000); });
const t = document.body.innerText;
const i = t.indexOf("Results");
return JSON.stringify({out: t.slice(Math.max(0,i-260), i + 500)});
