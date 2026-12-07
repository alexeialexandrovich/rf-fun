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
echo; echo "Address to send from (Gmail or Google Workspace):"; $W secret put SMTP_USER
echo; echo "Its App Password (https://myaccount.google.com/apppasswords):"; $W secret put SMTP_PASSWORD
echo; echo "Booth password (what staff type to open the booth):"; $W secret put BOOTH_PASSWORD
echo; echo "Done: https://alexeialexandrovich.github.io/rf-fun/photo-booth/?event=neurips-2026"
