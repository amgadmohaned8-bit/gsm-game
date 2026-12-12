#!/bin/sh
cd /tmp || exit 1
for c in $(grep -o '/_next/static/[^"]*\.css' fx5.html | sort -u); do
  curl -s "https://gsm-game.vercel.app$c" -o "c_$(basename $c)"
done
python3 - <<'PY'
import glob,re
for f in sorted(glob.glob('/tmp/c_*.css')):
    s=open(f).read()
    for m in re.finditer(r'@media[^{]*430px[^{]*\{', s):
        i=m.end()
        print("==", f.split('/')[-1], m.group(0)[:70])
        print("   ", s[i:i+240].replace('\n',' '))
PY
