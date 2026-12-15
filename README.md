# SolidCraft 3000

**Try it: https://raykholo.github.io/solidcraft3000/**

![SolidCraft 3000: the Start page, an update stuck at 50%, and a maintenance banner that runs until forever](site/og.png)

SolidCraft 3000 is a parody of generic cloud software: a "100% in the cloud" splash, maintenance that never ends, an
update stuck at 99%, sessions that expire, sync conflicts, and the odd outage. None of it is real: there is no cloud and
no account, and the CAD underneath is the real [SolidCraft](https://github.com/tangency-labs/solidcraft), free and open
source, running in your browser.

Phone number verification gag requested by: **oursland** (cadmpeg).

It follows SolidCraft's public releases: every day `.github/workflows/pages.yml` checks for a new
[SolidCraft release](https://github.com/tangency-labs/solidcraft/releases), applies the SolidCraft 3000 change (the
`sc3000` branch of [raykholo/solidcraft](https://github.com/raykholo/solidcraft/tree/sc3000), a default-off `sc3000`
feature) on top of it, and rebuilds the site. The release it runs is in
[sc3000-release.txt](https://raykholo.github.io/solidcraft3000/sc3000-release.txt).

The Pages workflow checks this repository's text before fetching the app. Run
`python3 scripts/oxford-check.py` locally for the same check. It scans tracked UTF-8
files throughout the repository; review heuristic matches before adding an exact
path and match to `scripts/oxford-allow.txt` with a reason (including third-party
quotations). `python3 scripts/oxford-check.py <base-ref>` checks only added lines,
so existing released notes stay untouched. After applying the fork, Pages also
runs the fork's helper when present, using the applied release tag as its base.
