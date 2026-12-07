# Roboflow Fun (fun.roboflow.com)

A home for Roboflow's interactive experiences: games, demos and experiences
built by Roboflow engineers, grouped by use case.

```
site/                      hand-written, published as-is
  index.html hub.css hub.js  the hub page
  experiences.json           the catalog: every card on the hub
  assets/                    logos, favicon
  media/                     card screenshots (scripts/screenshots.mjs)
  photo-booth/               Safety Photo Booth (browser port of the VIS 2026 booth)
    models/                  RF-DETR nano PPE model, split in 2 chunks + manifest
scripts/build.py           assembles dist/ (site/ + the Games repo under /play/)
scripts/screenshots.mjs    refreshes the card screenshots in site/media/
tests/                     node --test tests/*.test.mjs
.github/workflows/         deploy to GitHub Pages on push to main
```

## Build and preview

```bash
python3 scripts/build.py                # clones github.com/mirrash7/Games
python3 scripts/build.py --games ../Games   # or use a local checkout
python3 -m http.server 8765 --directory dist
```

Then open http://localhost:8765. Camera access needs `localhost` or https.

## URL layout

| Path | What | Source |
| --- | --- | --- |
| `/` | Hub (keypoint hero from `/play/landing/hero.js`) | `site/` |
| `/photo-booth/` | Safety Photo Booth | `site/photo-booth/` |
| `/play/games/<id>/` | Snack Attack, Flappy Raccoon, Raccoon Dance | Games repo `web/`, built by its `tools/build_web.py` |
| `/play/arcade/` | Games arcade | Games repo |
| `/play/` | Redirects to the hub | `scripts/build.py` |

The games stay under `/play/` so their cross-origin-isolation service worker
(`coi-sw.js`, COEP `require-corp`) only controls `/play/`. The hub is never
isolated, so it can link, embed and load images from anywhere.

## Adding an experience

Add an entry to `site/experiences.json`:

| Field | |
| --- | --- |
| `id`, `title`, `summary`, `tags` | card text |
| `category` | one of the `categories` ids: `game`, `experience`, `demo`. Each category is a group on the page and a filter chip; add a new use case by adding a category |
| `href` | relative path for hosted experiences, full URL for external ones |
| `external` | `true` opens in a new tab and shows "External site ↗" |
| `needs` | e.g. `["webcam"]`; empty = "No camera needed" |
| `model`, `by`, `badge` | footer line, byline (the engineer or team), optional highlight flag |
| `art` | `{poster, video?}`: a 16:10 screenshot of what you see on arrival (1280×800), plus an optional hover clip. `{emoji, label, score, tone}` draws placeholder art instead |

Card screenshots for sites we don't host live in `site/media/`. Refresh them
with `node scripts/screenshots.mjs` (all) or `node scripts/screenshots.mjs <id>`;
add new sites to `scripts/screenshots.json`. The photo booth, Split the G and
Segment Siege cards use hand-picked images instead (a photo from the VIS booth
with the PPE model's real detections, a scored pint, and Segment Siege's own
gameplay example), so they're left out of the script. It needs Google Chrome, and the
photo booth shot needs the local server from "Build and preview" running.

Experiences we host go in `site/<id>/` (static) or come in through
`scripts/build.py` like the Games repo.

## Safety Photo Booth

The web edition of the booth used at VIS 2026, with the same look: the live
screen (dark "SITE SAFETY PHOTOBOOTH" bar, gear chips, HOLD HAND HERE box, big
lavender countdown, RESTART button) and the same badge-style strip and photo
cards, ported line for line from the conference code (`photobooth.py`,
`branding.py`). Removed: the badge scan, attendee list and email. Guests
download or email the strip and three photo cards instead. A shoot that has
started always finishes, even if gear comes off. Nothing is uploaded unless a
guest emails their photos from a booth computer (`mailer/`).

| File | |
| --- | --- |
| `themes.js` | event text and colours. **To reuse at a new event, add a theme and open `photo-booth/?event=<id>`** |
| `screen.js` | the live screen (port of the OpenCV drawing) |
| `strip.js` | strip (1200×3600) and photo cards (1200×1500) (port of `branding.py`) |
| `gear.js` | gear check and hand-in-box logic, incl. the 1.5 s look-back vote |
| `mail.js` | the Email photos button |
| `booth.js` | state machine: GEAR → READY → COUNTDOWN → CAPTURE → RESULT |

URL options: `?event=<theme>` (default `roboflow`, the same layout without
event branding; `vis-2026` reproduces the conference strip exactly; `neurips-2026`
is the Roboflow x NeurIPS Sydney strip), `?kiosk` (starts straight away and returns to the gear check 30 s
after each strip). Keys: R restart, F fullscreen, Esc
exit. Fonts: Macs render Avenir Next, Helvetica Neue and Menlo as at the event;
other systems get look-alikes (Nunito Sans, Inter, Geist Mono). OpenCV's
built-in font has no web version, so the live screen uses Helvetica Neue.

Model: `ppe-compliance-m8dqs-z8dcg/2` (RF-DETR nano, 384×384, fp32, 108 MB),
run with onnxruntime-web 1.29 (WebGPU, WASM fallback) in a worker. The gear
and gesture rules in `photo-booth/gear.js` are ported from `photobooth.py` and
covered by `tests/gear.test.mjs`.
