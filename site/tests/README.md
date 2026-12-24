These checks drive the real canvas UI in a downloaded CI-built web app. They do not compile SolidCraft. OCR locates controls because eframe's web backend does not expose its AccessKit tree as DOM elements.

1. Download the `github-pages` artifact from the Pages workflow and extract `artifact.tar` into a temporary directory.
2. Serve that directory: `python3 -m http.server 8765 --directory /path/to/extracted/web`.
3. In this directory, run `npm ci` and `npx playwright install chromium`.
4. Run `npm run phone -- http://127.0.0.1:8765/ /path/to/evidence`.

The script captures full-window dark and light number/code screens and a 480×640 small-window check. It verifies an arbitrary six-digit code, verifies the form stays dismissed afterward, and skips then advances browser time to check the three-minute return. During typing, sending, verification, and skipping it asserts zero network requests, network API calls, and console output. A dedicated run uses the existing `?embed=editor` nonpersistent launch and asserts zero storage writes. Normal launches may save existing `egui_memory_ron` and `solidcraft.prefs` settings; those are the only allowed write paths, and every write is inspected for input without retaining or printing its contents. While guarded, all network API calls throw before delegation and a browser route aborts any other request, so a regression cannot transmit even the synthetic inputs. Service workers are blocked so they cannot bypass routing. Storage probes cover Web Storage, IndexedDB, Cache, and filesystem writes. Inputs use a fictional reserved phone number and are never printed in the report. Initial app loading and theme setup happen before the privacy guard is armed.

`tesseract.js` downloads its English OCR model to the system temporary directory on first use. That test-runner download is independent of the browser under test. Output screenshots and `audit.json` belong in a separate evidence location, outside the source diff.

## Community Support (`support.mjs`, runs in the Pages workflow)

`npm run support -- http://127.0.0.1:8765/ /path/to/evidence` opens the app in English and in German, fails if the
app never starts or the page is blank (one flat color, as when a release panics at start), clicks the title
bar's Discord pill, checks that the in-page Community Support chat opened (its input and the real-Discord link are on
screen), types two messages and waits for the bots, then clicks the maintenance banner's Dismiss with the chat still
open (the chat sits below the banner, so the click reaches it). From the click on, every network API (fetch, XHR, sendBeacon,
WebSocket, and EventSource) and `window.open` throws and is counted, and a browser route aborts and counts any request. It
fails unless all of them are zero and the page loaded nothing from outside its own site. Last, it clicks the parody line's link and checks that it asked to open SolidCraft's own Discord
(https://discord.gg/FtU4NQNVDH) and nothing else. It drives the app through
its control API, so it needs no OCR. Screenshots and `support-audit.json` go to the evidence directory; the workflow
uploads them as the `support-evidence` artifact.

`round5.mjs` (`npm run round5 -- URL EVIDENCE_DIR`) checks the Free Edition watermark, opening paywall, help loop, and local agent in English and German, with screenshots and a network audit.

`page.mjs` (`npm run page -- URL EVIDENCE_DIR`) checks the page around the app in English and German. The splash line
and the progress bar with its percentage are there during the download and gone after the start. At 700 px and 420 px
width, the watermark, the bottom strip, and the parody note stay clear of each other and of the buttons. Give it
`--usage-notice` for a build with SolidCraft's `usage-stats` feature: Accept All and the x then each have to close the
usage notice. The app names only the x, so the check finds Accept All by clicking down the notice's right side. The published site is built without that feature, and without the flag the notice must not show.

`credits.mjs` (`npm run credits -- URL EVIDENCE_DIR`) also makes an extrude in its dialog: one price note after OK.
`round5.mjs` also turns the view with Ctrl+7 and Ctrl+1 while the opening paywall is up.
