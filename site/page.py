#!/usr/bin/env python3
"""Make a built SolidCraft 3000 page ready for this site. A page that is not as expected stops the build.

page.py before <site>    everything packaging/sc3000-note.sh changes is in the page exactly once
page.py preview <site>   that script did its work; then this site's own link preview goes in
page.py offline <site>   build.json lists the files as they are now, so the loading bar has a percentage

site/finish.sh runs the three in order. The page's title, its site name, its splash line, and the manifest's
name belong to packaging/sc3000-note.sh in the fork; nothing here sets them.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

URL = "https://raykholo.github.io/solidcraft3000/"
TITLE = "SolidCraft 3000: now 100% in the cloud"
DESC = "A parody of cloud CAD: endless maintenance, an update stuck at 99%, and surprise sync conflicts. The real SolidCraft runs underneath, in your browser."
IMG = URL + "og.png"
ALT = "SolidCraft 3000, now 100% in the cloud: a parody running the real SolidCraft"
TAGS = [
    ("name", "description", DESC),
    ("property", "og:title", TITLE),
    ("property", "og:description", DESC),
    ("property", "og:url", URL),
    ("property", "og:image", IMG),
    ("property", "og:image:alt", ALT),
    ("name", "twitter:title", TITLE),
    ("name", "twitter:description", DESC),
    ("name", "twitter:image", IMG),
    ("name", "twitter:image:alt", ALT),
]
# What packaging/sc3000-note.sh looks for. It passes over a missing one without a word, so it is checked here.
BEFORE = [
    "<title>SolidCraft</title>",
    'property="og:site_name" content="SolidCraft"',
    'property="og:title" content="SolidCraft:',
    'src="solidcraft-mark.svg"',
    'alt="SolidCraft"',
    'id="solidcraft_loading"',
    'id="solidcraft_progress"',
    'aria-label="Loading SolidCraft"',
    '<p id="solidcraft_progress_text"',
    "</body>",
]
# What the page holds once that script has run.
AFTER = [
    "<title>SolidCraft 3000</title>",
    'property="og:site_name" content="SolidCraft 3000"',
    'alt="SolidCraft 3000"',
    'aria-label="Loading SolidCraft 3000"',
    '<p id="solidcraft_progress_text"',
    '<p id="sc3000-splash">',
    '<div id="sc3000-note"',
]


def stop(message):
    sys.exit(f"::error title=The SolidCraft 3000 page::{message}")


def once(page, texts, when):
    wrong = [f"{text} ({page.count(text)} times)" for text in texts if page.count(text) != 1]
    if wrong:
        stop(f"index.html must have each of these exactly once {when}: " + "; ".join(wrong))


def names(site):
    manifest = json.loads((site / "manifest.webmanifest").read_text(encoding="utf-8"))
    return manifest.get("name"), manifest.get("short_name")


def replace_once(page, pattern, new, what):
    page, count = re.subn(pattern, lambda _: new, page)
    if count != 1:
        stop(f"index.html must have {what} exactly once to replace it; it is there {count} times")
    return page


def before(site):
    once((site / "index.html").read_text(encoding="utf-8"), BEFORE, "before packaging/sc3000-note.sh runs")
    if names(site) != ("SolidCraft", "SolidCraft"):
        stop(f"manifest.webmanifest must be named SolidCraft before packaging/sc3000-note.sh runs; it has {names(site)}")


def preview(site):
    path = site / "index.html"
    page = path.read_text(encoding="utf-8")
    once(page, AFTER, "after packaging/sc3000-note.sh ran")
    if names(site) != ("SolidCraft 3000", "SolidCraft 3000"):
        stop(f"packaging/sc3000-note.sh must name the manifest SolidCraft 3000; it has {names(site)}")
    for attr, key, value in TAGS:
        page = replace_once(page, rf'<meta\s+{attr}="{re.escape(key)}"\s+content="[^"]*"\s*/?>',
                            f'<meta {attr}="{key}" content="{value}">', f"the {key} tag")
    page = replace_once(page, r'<link\s+rel="canonical"\s+href="[^"]*"\s*/?>',
                        f'<link rel="canonical" href="{URL}">', "the canonical link")
    path.write_text(page, encoding="utf-8")


def offline(site):
    build = json.loads((site / "build.json").read_text(encoding="utf-8"))
    listed = {f["file"]: f for f in build["files"]}
    for name in ("index.html", "manifest.webmanifest"):
        if name not in listed:
            stop(f"build.json does not list {name}")
    if not any(name.endswith("_bg.wasm") and f.get("size", 0) > 0 for name, f in listed.items()):
        stop("build.json gives no size for the app's _bg.wasm, so the loading bar would show no percentage")
    for name, entry in listed.items():
        path = site / name
        if not path.is_file():
            stop(f"build.json lists {name}, which is not in the site")
        if hashlib.sha256(path.read_bytes()).hexdigest() != entry["sha256"]:
            stop(f"{name} changed after `cargo xtask web-offline` listed it; run that last")
    if build["version"] not in (site / "sw.js").read_text(encoding="utf-8"):
        stop("sw.js and build.json are not from the same `cargo xtask web-offline` run")


if __name__ == "__main__":
    steps = {"before": before, "preview": preview, "offline": offline}
    if len(sys.argv) != 3 or sys.argv[1] not in steps:
        sys.exit(__doc__)
    steps[sys.argv[1]](Path(sys.argv[2]))
