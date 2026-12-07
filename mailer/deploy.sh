#!/bin/sh
# Set up (or update) the photo booth's mail server. One person runs this once; the
# team then needs only the booth link and its password. Everything typed here goes
# straight to Cloudflare, not into a file. Change one thing later with e.g.
#   npx wrangler secret put BOOTH_PASSWORD
set -e
cd "$(dirname "$0")"
W="npx --yes wrangler@4.138.0"
$W whoami 2>&1 | grep -q "logged in" || $W login
$W deploy
echo; echo "FULL email address to send from, like you@roboflow.com (Gmail or Google Workspace):"; $W secret put SMTP_USER
echo; echo "Its App Password (https://myaccount.google.com/apppasswords):"; $W secret put SMTP_PASSWORD
echo; echo "Booth password (what staff type to open the booth):"; $W secret put BOOTH_PASSWORD
echo; echo "Checking the sign-in. Type the booth password once more:"; stty -echo; read -r PW; stty echo; sleep 5
printf %s "$PW" | curl -s -H "Origin: https://alexeialexandrovich.github.io" -F "password=<-" https://booth-mailer.alexei-alexandrovich.workers.dev/test
echo; echo "ok:true means email works. Booth: https://alexeialexandrovich.github.io/rf-fun/photo-booth/?event=neurips-2026"
