SolidCraft 3000's site moves to SolidCraft v0.70.0, with everything new in SolidCraft since the last build.

**What you'll notice**

- The loading page has a progress bar with a percentage, and it says "Now 100% in the cloud" from the first moment.
- Installed as an app, it's called SolidCraft 3000.
- A feature made in its dialog shows its SolidCredits price, once.
- The view's shortcuts keep working while the opening paywall is up.
- SolidCraft's license texts and notices are on the site, under `licenses/`.

**For whoever keeps the site**

- `edition.env` names the SolidCraft release, the fork's branch, and its commit. Nothing else does.
- The site stays on that release until the file changes. `FOLLOW_NEWER_RELEASES=yes` brings back the daily try of each new release.
- The build stops with a clear message when the page or a license file isn't what it expects.

**Not tested yet:** none of this has been built or run, and that includes the new browser checks.
