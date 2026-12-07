"""Assemble fun.roboflow.com into dist/.

    python3 scripts/build.py                          # clones mirrash7/Games (main)
    python3 scripts/build.py --games ../path/to/Games # use a local checkout
    python3 scripts/build.py --games-ref <sha|tag>    # pin a Games commit
    python3 scripts/build.py --motion ../path/to/3D-Instant-HMR   # optional: + BREAKLIGHT suite

Layout of dist/:
    /               the hub (site/index.html, experiences.json)
    /photo-booth/   the Safety Photo Booth (site/photo-booth/)
    /play/          the RF-DETR games, built by the Games repo's own
                    tools/build_web.py. Its landing page is replaced by a
                    redirect to the hub; everything else stays as built,
                    including landing/hero.js, which the hub uses for its
                    keypoint dancer.
    /motion/        optional (--motion): BREAKLIGHT + BREAKLIGHT ARCADE, built
                    by that repo's tools/build_web.mjs (Node 20+, npm) with
                    base /motion/. Plain static files: no service worker, not
                    cross-origin isolated (single-threaded WASM / WebGPU).

The games live under /play/ so their service worker (coi-sw.js, which adds
COEP/COOP headers) is scoped to /play/ and never touches the hub.
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
GAMES_REPO = "https://github.com/mirrash7/Games.git"

PLAY_REDIRECT = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Roboflow Fun</title>
<meta http-equiv="refresh" content="0; url=../#experiences">
<link rel="canonical" href="../">
</head><body><p><a href="../#experiences">Roboflow Fun</a></p></body></html>
"""


def games_checkout(local: Path | None, ref: str | None, tmp: Path) -> Path:
    if local:
        return local.resolve()
    dest = tmp / "Games"
    subprocess.run(["git", "clone", "--quiet", "--filter=blob:none", GAMES_REPO, str(dest)], check=True)
    if ref:
        subprocess.run(["git", "-C", str(dest), "checkout", "--quiet", ref], check=True)
    sha = subprocess.run(["git", "-C", str(dest), "rev-parse", "--short", "HEAD"], check=True,
                         capture_output=True, text=True).stdout.strip()
    print(f"games: {GAMES_REPO} @ {sha}")
    return dest


def build_motion(out: Path, motion: Path) -> None:
    """BREAKLIGHT suite (webcam games, in-browser MediaPipe) into out/motion/."""
    script = motion.resolve() / "tools" / "build_web.mjs"
    if not script.is_file():
        raise SystemExit(f"--motion: {script} not found")
    subprocess.run(["node", str(script), "--out", str(out / "motion"), "--base", "/motion/"], check=True)


def build(out: Path, games: Path, motion: Path | None = None) -> None:
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(SITE, out, ignore=shutil.ignore_patterns(".DS_Store", "tests", "*.bak-motion"))

    play = out / "play"
    subprocess.run([sys.executable, str(games / "tools" / "build_web.py"), "--out", str(play)], check=True)
    (play / "index.html").write_text(PLAY_REDIRECT)
    (play / "CNAME").unlink(missing_ok=True)

    if motion:
        build_motion(out, motion)

    (out / ".nojekyll").write_text("")
    size = sum(f.stat().st_size for f in out.rglob("*") if f.is_file())
    print(f"built {out} ({size / 1e6:.0f} MB)")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=ROOT / "dist")
    ap.add_argument("--games", type=Path, help="local checkout of the Games repo")
    ap.add_argument("--games-ref", help="commit or tag of the Games repo to build")
    ap.add_argument("--motion", type=Path, help="local checkout of the BREAKLIGHT repo (adds /motion/)")
    args = ap.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        build(args.out, games_checkout(args.games, args.games_ref, Path(tmp)), args.motion)


if __name__ == "__main__":
    main()
