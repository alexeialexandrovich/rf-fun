# Booth mailer

Emails photo booth guests their photos, always from the same address: a Cloudflare
Worker that sends through one Gmail / Google Workspace account. It keeps nothing: no
photos, no addresses.

**At an event**, staff open the booth link on any device and type the booth password.
It lasts until that tab closes. Nothing to install or run.

**New event:** add a theme with `locked: true` in `site/photo-booth/themes.js`. The
password and sending address carry over.

**Setup, once:** `./deploy.sh`. It ends by checking the sign-in. To change just the password:
`npx wrangler secret put BOOTH_PASSWORD` in this folder. Anyone with the password can
send mail from the account, so change it after each event. Gmail allows about 500
emails a day (Workspace 2,000); the server allows 10 a minute per network.
