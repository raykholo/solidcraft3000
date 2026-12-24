"""Tests for page.py and finish.sh, on a small made-up page: python3 -m unittest discover -s site -p 'test_*.py'"""
import hashlib
import json
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

import page

HERE = Path(__file__).resolve().parent
PAGE = """<!DOCTYPE html>
<html><head>
<title>SolidCraft</title>
<meta name="description" content="Made-up text.">
<link rel="canonical" href="https://example.com/">
<meta property="og:site_name" content="SolidCraft">
<meta property="og:title" content="SolidCraft: made up">
<meta property="og:description" content="Made-up text.">
<meta property="og:url" content="https://example.com/app/">
<meta property="og:image" content="https://example.com/a.png">
<meta property="og:image:alt" content="A made-up picture">
<meta name="twitter:title" content="SolidCraft: made up">
<meta name="twitter:description" content="Made-up text.">
<meta name="twitter:image" content="https://example.com/a.png">
<meta name="twitter:image:alt" content="A made-up picture">
</head><body>
<div id="solidcraft_loading">
<img src="solidcraft-mark.svg" alt="SolidCraft">
<div id="solidcraft_progress" aria-label="Loading SolidCraft"></div>
<p id="solidcraft_progress_text">Loading</p>
</div>
</body></html>
"""
# What packaging/sc3000-note.sh in the fork does to the page and the manifest, cut down to what page.py looks at.
NOTE = [
    ("<title>SolidCraft</title>", "<title>SolidCraft 3000</title>"),
    ('property="og:site_name" content="SolidCraft"', 'property="og:site_name" content="SolidCraft 3000"'),
    ('alt="SolidCraft"', 'alt="SolidCraft 3000"'),
    ('aria-label="Loading SolidCraft"', 'aria-label="Loading SolidCraft 3000"'),
    ("Loading</p>", 'Loading</p><p id="sc3000-splash">Made up</p>'),
    ("</body>", '<div id="sc3000-note">Made up</div></body>'),
]
LICENSES = ["LICENSE-MIT", "LICENSE-APACHE", "LICENSE-BRAND", "NOTICE", "ATTRIBUTION.md", "THIRD-PARTY-LICENSES.txt"]


def manifest(name):
    return json.dumps({"name": name, "short_name": name})


def noted(text):
    for old, new in NOTE:
        text = text.replace(old, new)
    return text


class Site(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.site = self.root / "web"
        self.site.mkdir()
        self.write(PAGE, "SolidCraft")

    def write(self, text, name):
        (self.site / "index.html").write_text(text, encoding="utf-8")
        (self.site / "manifest.webmanifest").write_text(manifest(name), encoding="utf-8")

    def stops(self, step, *words):
        with self.assertRaises(SystemExit) as stopped:
            step(self.site)
        message = str(stopped.exception.code)
        self.assertTrue(message.startswith("::error"), message)
        for word in words:
            self.assertIn(word, message)


class Before(Site):
    def test_the_expected_page_passes(self):
        page.before(self.site)

    def test_each_text_must_be_there_exactly_once(self):
        for text in page.BEFORE:
            with self.subTest(text=text, times=0):
                self.write(PAGE.replace(text, ""), "SolidCraft")
                self.stops(page.before, text, "0 times")
            with self.subTest(text=text, times=2):
                self.write(PAGE + text, "SolidCraft")
                self.stops(page.before, text, "2 times")

    def test_another_manifest_name_stops(self):
        self.write(PAGE, "Something else")
        self.stops(page.before, "Something else")


class Preview(Site):
    def test_every_tag_is_replaced_once_and_the_name_stays(self):
        self.write(noted(PAGE), "SolidCraft 3000")
        page.preview(self.site)
        text = (self.site / "index.html").read_text(encoding="utf-8")
        for attr, key, value in page.TAGS:
            self.assertEqual(text.count(f'<meta {attr}="{key}" content="{value}">'), 1, key)
        self.assertEqual(text.count(f'<link rel="canonical" href="{page.URL}">'), 1)
        self.assertIn("<title>SolidCraft 3000</title>", text)
        self.assertNotIn("example.com", text)

    def test_a_page_the_note_script_did_not_change_stops(self):
        self.stops(page.preview, "sc3000-splash")

    def test_a_manifest_the_note_script_did_not_name_stops(self):
        self.write(noted(PAGE), "SolidCraft")
        self.stops(page.preview, "manifest")

    def test_a_missing_or_double_tag_stops(self):
        for _, key, _ in page.TAGS:
            line = next(line for line in PAGE.splitlines() if f'="{key}"' in line)
            for text, times in [(PAGE.replace(line, ""), "0 times"), (PAGE.replace(line, line * 2), "2 times")]:
                with self.subTest(key=key, times=times):
                    self.write(noted(text), "SolidCraft 3000")
                    self.stops(page.preview, f"the {key} tag", times)


class Offline(Site):
    def listed(self, **changes):
        (self.site / "app_bg.wasm").write_bytes(b"made up")
        files = []
        for name in ["app_bg.wasm", "index.html", "manifest.webmanifest"]:
            data = (self.site / name).read_bytes()
            files.append({"file": name, "sha256": hashlib.sha256(data).hexdigest(), "size": len(data)})
        build = {"version": "0.0.0-made-up", "files": files} | changes
        (self.site / "build.json").write_text(json.dumps(build), encoding="utf-8")
        (self.site / "sw.js").write_text('const VERSION = "0.0.0-made-up";', encoding="utf-8")
        return files

    def test_a_fresh_list_passes(self):
        self.listed()
        page.offline(self.site)

    def test_a_page_changed_after_the_list_stops(self):
        self.listed()
        with (self.site / "index.html").open("a", encoding="utf-8") as f:
            f.write("later")
        self.stops(page.offline, "index.html changed")

    def test_a_file_that_is_gone_stops(self):
        self.listed()
        (self.site / "app_bg.wasm").unlink()
        self.stops(page.offline, "app_bg.wasm")

    def test_a_list_without_the_page_or_the_app_size_stops(self):
        files = self.listed()
        self.listed(files=[f for f in files if f["file"] != "index.html"])
        self.stops(page.offline, "does not list index.html")
        self.listed(files=[{k: v for k, v in f.items() if k != "size"} for f in files])
        self.stops(page.offline, "percentage")

    def test_a_worker_from_another_run_stops(self):
        self.listed(version="0.0.0-another")
        self.stops(page.offline, "sw.js")


class Finish(Site):
    """finish.sh in a made-up checkout: its own note script, and a `cargo` that lists the files."""

    def setUp(self):
        super().setUp()
        (self.root / "packaging").mkdir()
        (self.root / "packaging/sc3000-note.sh").write_text('python3 "$FAKES/note.py" "$1"\n', encoding="utf-8")
        for name in LICENSES:
            (self.root / name).write_text("made up\n", encoding="utf-8")
        (self.site / "app_bg.wasm").write_bytes(b"made up")
        self.fakes = self.root / "fakes"
        self.fakes.mkdir()
        (self.fakes / "note.py").write_text(
            "import json, pathlib, sys\n"
            "p = pathlib.Path(sys.argv[1])\n"
            "text = p.read_text(encoding='utf-8')\n"
            f"for old, new in {NOTE!r}:\n"
            "    text = text.replace(old, new)\n"
            "p.write_text(text, encoding='utf-8')\n"
            f"(p.parent / 'manifest.webmanifest').write_text({manifest('SolidCraft 3000')!r}, encoding='utf-8')\n",
            encoding="utf-8")
        (self.fakes / "list.py").write_text(
            "import hashlib, json, pathlib, sys\n"
            "assert sys.argv[1:3] == ['xtask', 'web-offline'], sys.argv\n"
            "site = pathlib.Path(sys.argv[3])\n"
            "files = [{'file': p.name, 'sha256': hashlib.sha256(p.read_bytes()).hexdigest(), 'size': p.stat().st_size}\n"
            "         for p in sorted(site.iterdir()) if p.is_file() and p.name not in ('sw.js', 'build.json')]\n"
            "(site / 'build.json').write_text(json.dumps({'version': 'made-up', 'files': files}), encoding='utf-8')\n"
            "(site / 'sw.js').write_text('made-up', encoding='utf-8')\n",
            encoding="utf-8")
        cargo = self.fakes / "cargo"
        cargo.write_text('#!/bin/sh\nexec python3 "$FAKES/list.py" "$@"\n', encoding="utf-8")
        cargo.chmod(0o755)

    def finish(self):
        env = os.environ | {"FAKES": str(self.fakes), "PATH": f"{self.fakes}{os.pathsep}{os.environ['PATH']}"}
        return subprocess.run(["bash", str(HERE / "finish.sh"), "web", "v0.0.0"], cwd=self.root, env=env,
                              capture_output=True, text=True, check=False)

    def test_the_finished_site_is_listed_and_carries_the_licenses(self):
        done = self.finish()
        self.assertEqual(done.returncode, 0, done.stderr)
        listed = {f["file"]: f["sha256"] for f in json.loads((self.site / "build.json").read_text(encoding="utf-8"))["files"]}
        self.assertEqual(listed["index.html"], hashlib.sha256((self.site / "index.html").read_bytes()).hexdigest())
        self.assertEqual((self.site / "sc3000-release.txt").read_text(encoding="utf-8"), "v0.0.0")
        self.assertTrue((self.site / "og.png").is_file())
        self.assertEqual(sorted(p.name for p in (self.site / "licenses").iterdir()), sorted(LICENSES))

    def test_a_missing_license_stops(self):
        for name in LICENSES:
            with self.subTest(name=name):
                self.write(PAGE, "SolidCraft")
                (self.root / name).rename(self.root / "aside")
                done = self.finish()
                (self.root / "aside").rename(self.root / name)
                self.assertNotEqual(done.returncode, 0)
                self.assertIn(name, done.stdout + done.stderr)


class Edition(unittest.TestCase):
    """The values in edition.env have the right shape. No other file names them."""

    def setUp(self):
        text = (HERE.parent / "edition.env").read_text(encoding="utf-8")
        self.values = dict(line.split("=", 1) for line in text.splitlines() if line and not line.startswith("#"))

    def test_the_values_have_their_shape(self):
        self.assertRegex(self.values["SOLIDCRAFT_RELEASE"], r"^v\d+\.\d+\.\d+$")
        self.assertRegex(self.values["FORK_COMMIT"], r"^[0-9a-f]{40}$")
        self.assertIn(self.values["FOLLOW_NEWER_RELEASES"], ("yes", "no"))
        for name, value in self.values.items():
            # The workflow reads the file with grep and with the shell.
            self.assertRegex(name, r"^[A-Z_]+$")
            self.assertNotRegex(value, r"[\s\"'$`]")

    def test_nothing_else_names_them(self):
        root = HERE.parent
        names = [self.values["SOLIDCRAFT_RELEASE"], self.values["FORK_BRANCH"], self.values["FORK_COMMIT"][:7]]
        tracked = subprocess.run(["git", "ls-files", "-z"], cwd=root, capture_output=True, text=True, check=True).stdout
        for path in filter(None, tracked.split("\0")):
            if path == "edition.env" or path.endswith((".png", "package-lock.json")):
                continue
            text = (root / path).read_text(encoding="utf-8")
            for name in names:
                self.assertNotRegex(text, rf"(?<![\w.]){re.escape(name)}(?![\w.]*\d)", path)


class Usage(unittest.TestCase):
    def test_an_unknown_step_prints_the_help(self):
        done = subprocess.run(["python3", str(HERE / "page.py"), "sideways", "web"], capture_output=True, text=True, check=False)
        self.assertNotEqual(done.returncode, 0)
        self.assertIn("page.py before", done.stderr)


if __name__ == "__main__":
    unittest.main()
