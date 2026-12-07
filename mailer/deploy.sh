#!/bin/sh
# Set up (or update) the photo booth's mail server. Asks for the sending Gmail
# address and its App Password; they go straight to Cloudflare, not into a file.
set -e
cd "$(dirname "$0")"
W="npx --yes wrangler@4.138.0"
$W whoami >/dev/null 2>&1 && $W whoami | grep -q "logged in" || $W login
$W deploy
echo; echo "Address to send from (Gmail or Google Workspace):"; $W secret put SMTP_USER
echo; echo "Its App Password (Google Account > Security > 2-Step Verification > App passwords):"; $W secret put SMTP_PASSWORD
CODE=$(openssl rand -hex 12)
printf %s "$CODE" | $W secret put BOOTH_CODE
echo; echo "Done. Open this once on each booth computer (keep it private):"
echo "https://alexeialexandrovich.github.io/rf-fun/photo-booth/?event=neurips-2026#mail=$CODE"
