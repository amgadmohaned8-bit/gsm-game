#!/bin/sh
cd /tmp || exit 1
curl -s https://gsm-game.vercel.app/game/fixtures -o fx5.html
for c in $(grep -o '/_next/static/[^"]*\.css' fx5.html | sort -u); do
  n=$(curl -s "https://gsm-game.vercel.app$c" | grep -c 'is(html')
  echo "$c is_html_rules=$n"
done
