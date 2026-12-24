# SolidCraft 3000

**Try it: https://raykholo.github.io/solidcraft3000/**

![SolidCraft 3000: the Start page, an update stuck at 50%, and a maintenance banner that runs until forever](site/og.png)

SolidCraft 3000 is a parody of generic cloud software: a "100% in the cloud" splash, maintenance that never ends, an
update stuck at 99%, sessions that expire, sync conflicts, and the odd outage. None of it is real: there is no cloud and
no account, and the CAD underneath is the real [SolidCraft](https://github.com/tangency-labs/solidcraft), free and open
source, running in your browser.

Phone number verification gag requested by: **oursland** (cadmpeg).

[`edition.env`](edition.env) names the [SolidCraft release](https://github.com/tangency-labs/solidcraft/releases)
the site is built on, and the branch of [raykholo/solidcraft](https://github.com/raykholo/solidcraft) with the
SolidCraft 3000 change, a default-off `sc3000` feature. It's the only file to edit for a newer SolidCraft.
`.github/workflows/pages.yml` builds that release, checks it in a browser, and publishes it. The release the site runs
now is in [sc3000-release.txt](https://raykholo.github.io/solidcraft3000/sc3000-release.txt).

With `FOLLOW_NEWER_RELEASES=yes` in that file, the daily run tries each new public release by itself. When the change
doesn't merge onto one, the site stays on the release named there.

SolidCraft's code is under the MIT License or the Apache License 2.0; its name, logo, and icons are under the
SolidCraft Brand License. The site carries those texts and the notices of everything it's built from:
[NOTICE](https://raykholo.github.io/solidcraft3000/licenses/NOTICE),
[LICENSE-MIT](https://raykholo.github.io/solidcraft3000/licenses/LICENSE-MIT),
[LICENSE-APACHE](https://raykholo.github.io/solidcraft3000/licenses/LICENSE-APACHE),
[LICENSE-BRAND](https://raykholo.github.io/solidcraft3000/licenses/LICENSE-BRAND), and
[THIRD-PARTY-LICENSES.txt](https://raykholo.github.io/solidcraft3000/licenses/THIRD-PARTY-LICENSES.txt).

`site/finish.sh` turns the built app into the site, and `site/test_page.py` tests that with made-up pages:
`python3 -m unittest discover -s site -p 'test_*.py'`. The workflow runs those tests first.

The Pages workflow checks this repository's text before fetching the app. Run
`python3 scripts/oxford-check.py` locally for the same check. It scans tracked UTF-8
files throughout the repository; review heuristic matches before adding an exact
path and match to `scripts/oxford-allow.txt` with a reason (including third-party
quotations). `python3 scripts/oxford-check.py <base-ref>` checks only added lines,
so existing released notes stay untouched. After applying the fork, Pages also
runs the fork's helper when present, using the applied release tag as its base.
