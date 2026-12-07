# Booth mailer

Emails photo booth guests their photos: a Cloudflare Worker that sends through a
Gmail / Google Workspace account. It keeps nothing: no photos, no addresses.

Run `./deploy.sh` once. It prints a private `#mail=<code>` link; open it on each
booth computer and that browser can send. Other visitors get their device's share
sheet instead, so the public site can't be used to send mail from our account.
Re-running makes a new code and turns the old one off. `#mail=off` forgets the
code on a computer. Gmail allows about 500 emails a day (Workspace 2,000).
