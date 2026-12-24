// The page around the app (EN and DE). The splash line and the progress bar are there while the app downloads;
// once it has started, they are gone. In a narrow window (700 and 420 px), the watermark, the bottom strip, and
// the parody note stay clear of each other and of the buttons.
// npm run page -- http://127.0.0.1:8765/ /absolute/path/to/evidence [--usage-notice]
// --usage-notice: for a build that keeps SolidCraft's usage-stats feature. Accept All and the x each close the
// notice. Without the flag, the build must not show that notice at all.
import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

const [url, directory, ...flags] = process.argv.slice(2);
assert(url && directory, 'Pass the app URL, then a directory for evidence');
const usageNotice = flags.includes('--usage-notice');
mkdirSync(directory, { recursive: true });
const SPLASH = 'SolidCraft 3000 — Now 100% in the cloud';
const WIDTHS = [700, 420];
const results = [];

const parsed = reply => (typeof reply === 'string' ? JSON.parse(reply) : reply);
// Rectangles are { left, top, right, bottom } in CSS pixels, which are the app's points at its normal zoom.
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
// The app gives each button's center only. The smallest are 20 px across, so a center up to 8 px outside a
// rectangle still belongs to a button that reaches into it.
const REACH = 8;
const reaches = (r, p, by) => p.x > r.left - by && p.x < r.right + by && p.y > r.top - by && p.y < r.bottom + by;
// The names the app gives what can be clicked in the view and along its edges: the History bar's controls (history:)
// and steps (timeline:, timeline-folder:, ...), the view's own buttons, the panels a small window folds away, the
// notices, the open dialog, and the parody's own.
const BUTTONS = /^(history:|timeline|nav:|view:|view_angles:|small_window:|browser:|toast:|dialog:|sc3000)/;

async function session(locale) {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const steps = [];
  try {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1600, height: 900 }, locale });
    await context.addInitScript(() => {
      // No random outage, and no salmon on the splash.
      Math.random = () => 0.5;
      // Every text the loading bar shows, in order.
      const texts = [];
      window.__loadingTexts = texts;
      new MutationObserver(() => {
        const text = document.getElementById('solidcraft_progress_text')?.textContent;
        if (text && text !== texts.at(-1)) texts.push(text);
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const pause = ms => page.waitForTimeout(ms);
    const shot = name => page.screenshot({ path: resolve(directory, `page-${locale}-${name}.png`) });
    const step = async (name, f) => {
      console.error(`${locale}: ${name} ...`);
      try { await f(); steps.push(name); } catch (error) { steps.push(`${name} FAILED: ${error.message}`); }
      console.error(`${locale}: ${steps.at(-1)}`);
    };
    const call = async (method, params) => {
      const reply = await page.evaluate(([m, p]) => window.solidcraft.request(m, p).then(r => ({ ok: r }), e => ({ error: String(e) })), [method, params]);
      if (reply.error) throw new Error(`${method}: ${reply.error}`);
      return parsed(reply.ok);
    };
    const shown = handle => page.evaluate(h => window.solidcraft.request('ui.at', { handle: h }).then(p => p != null, () => false), handle);
    const click = async handle => {
      const [x, y] = await call('ui.at', { handle });
      // Hover first, as the app's own tests do: a button takes a click only once it saw the pointer.
      await call('ui.move', { x, y });
      await pause(300);
      await call('ui.click', { x, y });
      await pause(700);
    };
    // Only one parody holds the screen at a time: send the others away as a user would.
    const others = ['sc3000_phone:skip', 'sc3000_account:nag:dismiss', 'sc3000_account:expired:not_now',
      'sc3000_account:recovery:close', 'sc3000_credits:note:ok', 'sc3000_helper:not_now', 'sc3000_updates:later', 'sc3000_buy:continue'];
    const dismissOthers = async () => {
      for (const other of others) if (await shown(other)) await click(other).catch(() => {});
    };
    const until = async (what, f, tries = 20) => {
      for (let i = 0; i < tries; i++) { if (await f()) return; await pause(500); }
      assert.fail(what);
    };
    // The strip's height, as the app tells the page. The app sets it as it draws, and a request makes it draw.
    const strip = async () => {
      await shown('sc3000_watermark');
      return page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sc3000-strip')) || 0);
    };
    const started = async () => {
      await page.waitForFunction(() => window.solidcraft && !document.getElementById('solidcraft_loading'), null, { timeout: 180000 })
        .catch(async () => {
          const text = await page.evaluate(() => document.getElementById('solidcraft_loading')?.textContent?.trim()).catch(() => null);
          throw new Error(`the loading screen did not go away: ${text ?? 'no text on it'}; ${errors.join(' | ') || 'no page error'}`);
        });
      await pause(8000);
    };

    await step('build.json lists this page', async () => {
      const get = async name => {
        const response = await page.request.get(new URL(name, url).href);
        assert(response.ok(), `${name}: ${response.status()}`);
        return response.body();
      };
      const build = JSON.parse((await get('build.json')).toString('utf8'));
      const listed = build.files.find(f => f.file === 'index.html');
      const sha256 = createHash('sha256').update(await get('index.html')).digest('hex');
      assert.equal(listed?.sha256, sha256, 'build.json was written before the page got its last change');
      assert(build.files.some(f => f.file.endsWith('_bg.wasm') && f.size > 0), 'build.json has the size of the app');
    });

    // The app's own download waits until the splash was looked at, then comes slowly enough to show numbers.
    let release;
    const released = new Promise(done => { release = done; });
    await page.route('**/*_bg.wasm', async route => { await released; await route.continue(); });
    const network = await context.newCDPSession(page);
    await network.send('Network.enable');
    await page.goto(url, { waitUntil: 'commit' });
    await step('the splash line and the progress bar are there', async () => {
      try {
        const splash = page.locator('#sc3000-splash'), bar = page.locator('#solidcraft_progress'), text = page.locator('#solidcraft_progress_text');
        for (const part of [splash, bar, text]) await part.waitFor({ state: 'visible', timeout: 15000 });
        assert.equal((await splash.textContent()).trim(), SPLASH);
        assert.equal(await bar.getAttribute('aria-label'), 'Loading SolidCraft 3000');
        assert.equal(await page.title(), 'SolidCraft 3000');
        assert((await splash.boundingBox()).y > (await text.boundingBox()).y, 'the splash line is under the numbers');
        await shot('1-splash');
      } finally {
        // Held back any longer, the app would never start.
        await network.send('Network.emulateNetworkConditions',
          { offline: false, latency: 0, downloadThroughput: 12_000_000, uploadThroughput: -1 });
        release();
      }
    });
    await step('the bar shows a percentage, then all of it goes away', async () => {
      await started();
      const texts = await page.evaluate(() => window.__loadingTexts);
      assert(texts.some(text => /\(\d+%\)/.test(text)), `the bar never showed a percentage: ${JSON.stringify(texts.slice(0, 5))}`);
      for (const id of ['sc3000-splash', 'solidcraft_progress', 'solidcraft_progress_text', 'solidcraft_loading']) {
        assert.equal(await page.locator(`#${id}`).count(), 0, `#${id} is gone`);
      }
      assert.equal(await page.title(), 'SolidCraft 3000');
      await shot('2-started');
    });
    // Without this session, the download limit is gone too.
    await network.detach();

    const settle = async () => {
      // Our screenshots never show the Discord pill, and the daily update takes the first click: spend it on empty space.
      await call('ui.prefs', { show_donate_button: false, show_discord_button: false });
      await call('ui.click', { x: 800, y: 720 });
      await pause(1500);
    };
    await step(usageNotice ? 'Accept All and the x close the usage notice' : 'no usage notice in this build', async () => {
      await settle();
      // The x is the only part of this notice whose place the app gives (crates/ui-egui/src/notice_host.rs), so it
      // also says whether the notice shows.
      const close = 'toast:usage_stats:close';
      const showing = () => shown(close);
      if (!usageNotice) {
        assert(!(await showing()), 'the usage notice shows; run this check with --usage-notice');
        return;
      }
      await until('the usage notice shows', showing);
      await shot('3-usage-notice');
      // Accept All is the notice's last button, in its bottom right corner under the x. Go down from the x in steps
      // shorter than a button is high. Only a button closes the notice: its text takes no clicks.
      const [x, y] = await call('ui.at', { handle: close });
      let clicks = 0;
      for (let down = 24; down <= 240 && await showing(); down += 12, clicks++) {
        await call('ui.move', { x: x - 14, y: y + down });
        await pause(300);
        await call('ui.click', { x: x - 14, y: y + down });
        await pause(700);
      }
      assert(!(await showing()), `Accept All closed the usage notice (${clicks} clicks below its x)`);
      await shot('3b-accepted');
      // It comes back every run.
      await page.reload();
      await started();
      await settle();
      await until('the usage notice is back after a reload', showing);
      await shot('4-usage-notice-again');
      await click(close);
      await until('the x closed the usage notice', async () => !(await showing()));
    });

    await step('a design with the watermark and the strip', async () => {
      await call('engine.execute', { command: 'file.new', params: { name: locale.startsWith('de') ? 'Halterung' : 'Bracket' } });
      await call('engine.execute', { command: 'solid.sphere', params: { body_name: 'Ball', radius: 10, center: [0, 0, 10] } });
      await call('ui.key', { key: 'Escape' });
      // The phone joke comes about 3 s after the first design; Skip keeps it away for longer than this check runs.
      for (let i = 0; i < 20 && !(await shown('sc3000_phone:skip')); i++) await pause(500);
      await dismissOthers();
      // "Offline mode detected" is the strip that stays until it is dismissed.
      await context.setOffline(true);
      await until('the watermark shows', () => shown('sc3000_watermark'));
      await until('the offline strip shows', async () => (await strip()) > 0);
    });
    for (const width of WIDTHS) {
      await step(`clear of each other at ${width} px`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await pause(2000);
        await dismissOthers();
        await until('the watermark shows', () => shown('sc3000_watermark'));
        await until('the strip shows', async () => (await strip()) > 0);
        await shot(`5-width-${width}`);
        const height = await strip();
        const bottom = { left: 0, top: 900 - height, right: width, bottom: 900 };
        const note = await page.evaluate(() => {
          const { left, top, right, bottom } = document.getElementById('sc3000-note').getBoundingClientRect();
          return { left, top, right, bottom };
        });
        // The app gives the watermark's center only. It ends 16 px from the view's right edge and 80 px above its
        // bottom edge (crates/ui-egui/src/sc3000_round5.rs), so those two edges give the rest.
        const [x, y] = await call('ui.at', { handle: 'sc3000_watermark' });
        const [left, top, viewWidth, viewHeight] = (await call('ui.inspect', {})).viewport;
        const right = left + viewWidth - 16, base = top + viewHeight - 80;
        const watermark = { left: 2 * x - right, top: 2 * y - base, right, bottom: base };
        const buttons = (await call('ui.handles', { prefix: '' }))
          .filter(({ name }) => BUTTONS.test(name) && name !== 'sc3000_watermark');
        writeFileSync(resolve(directory, `page-${locale}-width-${width}.json`),
          JSON.stringify({ strip: bottom, note, watermark, buttons }, null, 2));
        assert(watermark.left < x && watermark.top < y && watermark.bottom - watermark.top < 60,
          `the watermark's place no longer follows from its center: ${JSON.stringify(watermark)}`);
        // Without them the comparison below would pass and prove nothing.
        assert(buttons.some(({ name }) => /^(history:|timeline)/.test(name)), 'the History bar has its buttons');
        assert(buttons.some(({ name }) => name.startsWith('nav:')), 'the view has its buttons');
        assert(note.left >= 0 && note.right <= width, `the note fits the window: ${JSON.stringify(note)}`);
        assert(!overlap(note, bottom), 'the note and the strip overlap');
        assert(!overlap(watermark, bottom), 'the watermark and the strip overlap');
        assert(!overlap(note, watermark), 'the note and the watermark overlap');
        // The app docks the strip right below the last bar, so there only a center inside it counts. The strip's own
        // Dismiss has no name, so it isn't in the list. All three are looked at before the step fails.
        const under = {};
        for (const [what, rect, by] of [['note', note, REACH], ['watermark', watermark, REACH], ['strip', bottom, 0]]) {
          const names = buttons.filter(button => reaches(rect, button, by)).map(button => button.name);
          if (names.length) under[what] = names;
        }
        assert.deepEqual(under, {}, `buttons are covered: ${JSON.stringify(under)}`);
      });
    }
    const result = { locale, steps, errors };
    writeFileSync(resolve(directory, `page-${locale}.json`), JSON.stringify(result, null, 2));
    assert.deepEqual(steps.filter(s => s.includes('FAILED')), [], `${locale}: every step works (page-${locale}.json)`);
    assert.deepEqual(errors, [], `${locale}: browser errors`);
    return result;
  } finally {
    await browser.close();
  }
}

results.push(await session('en-US'));
results.push(await session('de-DE'));
console.log(JSON.stringify({ passed: true, results }));
