const f = document.querySelector("iframe");
const d = f ? f.contentDocument : document;
const body = d.body;
const text = (body.innerText || "").trim();
const main = d.querySelector("main") || body;
const bad = /Something went wrong|Application error|Cannot read|is not a function|Loading|Opening the|Please wait/i.test(text.slice(0, 200));
const rect = main.getBoundingClientRect();
return JSON.stringify({
  url: (f ? f.contentWindow.location.pathname : location.pathname),
  chars: text.length,
  head: text.slice(0, 48).replace(/\n/g, " / "),
  mainH: Math.round(rect.height),
  scroll: main.scrollHeight,
  flag: bad ? "CHECK" : "ok"
});
