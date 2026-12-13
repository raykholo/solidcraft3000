// SolidCraft 3000's Cumulo and insistent updates in the browser (EN and DE): Cumulo's tips and every level of the
// update notice show, Later always closes it, Update now installs nothing, the design is untouched, and nothing
// leaves the page. Advance the fake clock in one-second ticks with short rendering spans after each jump.
// npm run helper -- http://127.0.0.1:8765/ /absolute/path/to/evidence
// Drives the app through its control API. Every network API is blocked and counted, as in account.mjs.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

const [url, directory] = process.argv.slice(2);
assert(url && directory, 'Pass the app URL and an evidence directory');
mkdirSync(directory, { recursive: true });
const results = [];

async function session(locale, install = false) {
  const caseName = `${locale}-${install ? "install" : "later"}`;
  const de = locale.startsWith('de');
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const steps = [];
  try {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1600, height: 900 }, locale });
    await context.addInitScript(() => {
      Math.random = () => 0.5;
      const audit = { network: 0, opened: [] };
      window.__helperAudit = audit;
      const block = (object, key, record) => {
        if (!object || typeof object[key] !== 'function') return;
        object[key] = function (...args) { record(args); throw new Error('Blocked by the Cumulo check'); };
      };
      let armed = false;
      window.__arm = () => { armed = true; };
      const original = window.fetch;
      window.fetch = function (...args) { if (armed) { audit.network++; throw new Error('blocked'); } return original.apply(this, args); };
      block(navigator, 'sendBeacon', () => audit.network++);
      block(window, 'open', args => audit.opened.push(String(args[0])));
      const send = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.send = function (...args) { if (armed) { audit.network++; throw new Error('blocked'); } return send.apply(this, args); };
      for (const key of ['WebSocket', 'EventSource']) {
        const original = window[key];
        if (original) window[key] = new Proxy(original, { construct(target, args) {
          if (armed) { audit.network++; throw new Error('blocked'); }
          return Reflect.construct(target, args);
        } });
      }
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    await page.waitForFunction(() => window.solidcraft, null, { timeout: 120000 });
    await page.waitForTimeout(8000);
    // Our screenshots never show the Donate and Discord pills: off in the app's preferences.
    await page.evaluate(() => window.solidcraft.request('ui.prefs', { show_donate_button: false, show_discord_button: false }));
    await page.waitForTimeout(500);
    await page.evaluate(() => window.__arm());
    let faked = false;
    // runFor executes every animation frame, which is costly with SwiftShader. Jump over most of
    // each tick, then allow three frames: one to observe elapsed time, and subsequent frames to
    // process UI input and publish the resulting control handles. A jump alone can leave them stale.
    const pause = async ms => {
      if (!faked) return page.waitForTimeout(ms);
      const rendering = Math.min(ms, 48);
      if (ms > rendering) await page.clock.fastForward(ms - rendering);
      await page.clock.runFor(rendering);
    };
    const call = async (method, params) => {
      const reply = await page.evaluate(([m, p]) => window.solidcraft.request(m, p).then(r => ({ ok: r }), e => ({ error: String(e) })), [method, params]);
      if (reply.error) throw new Error(`${method}: ${reply.error}`);
      return reply.ok;
    };
    const run = (command, params) => call('engine.execute', { command, params });
    const shown = handle => page.evaluate(h => window.solidcraft.request('ui.at', { handle: h }).then(p => p != null, () => false), handle);
    // One round trip for many handles: an array of booleans, in the same order as the handles.
    const visible = handles => page.evaluate(hs => Promise.all(hs.map(h =>
      window.solidcraft.request('ui.at', { handle: h }).then(p => p != null, () => false))), handles);
    const click = async handle => {
      const point = await call('ui.at', { handle });
      const [x, y] = Array.isArray(point) ? point : JSON.parse(point);
      await call('ui.move', { x, y });
      await pause(300);
      await call('ui.click', { x, y });
      await pause(700);
    };
    const bodies = async () => {
      const design = await call('document.inspect', {});
      return ((typeof design === 'string' ? JSON.parse(design) : design).bodies || []).map(b => b.name);
    };
    // On the fake clock the page draws a frame only as the clock moves, and Cumulo keeps asking for frames
    // while it floats: pump one frame at a time, with a bounded screenshot timeout.
    const shot = async name => timed(name, async () => {
      const path = resolve(directory, `helper-${caseName}-${name}.png`);
      if (!faked) await page.screenshot({ path });
      else {
        // A shot usually takes about 18 s on the runner; a slow runner gets one longer second try.
        for (const timeout of [30000, 90000]) {
          let taken = false;
          // Handle rejection immediately while pumping, and rethrow it after the pump stops.
          let failure;
          const taking = page.screenshot({ path, timeout }).then(
            () => { taken = true; },
            error => { failure = error; taken = true; },
          );
          while (!taken) await page.clock.runFor(16);
          await taking;
          if (!failure) break;
          if (timeout === 90000 || !/Timeout/.test(failure.message)) throw failure;
          console.error(`[helper ${locale}] ${name}: screenshot timed out after 30 s, trying once more`);
        }
      }
      steps.push(name);
    });
    // Diagnostics go to stderr so stdout and the evidence files retain their JSON shape.
    const timed = async (name, f) => {
      const start = performance.now();
      try { return await f(); }
      finally { console.error(`[helper ${locale}] ${name}: ${((performance.now() - start) / 1000).toFixed(2)} s elapsed`); }
    };
    const step = async (name, f) => {
      try { await timed(name, f); }
      catch (error) { steps.push(`${name} FAILED: ${error.message}`); }
    };

    await call('ui.click', { x: 800, y: 720 });
    await pause(1500);
    await run('file.new', { name: de ? 'Halterung' : 'Bracket' });
    await run('solid.sphere', { body_name: 'Ball', radius: 10, center: [0, 0, 10] });
    await call('ui.key', { key: 'Escape' });
    await page.clock.install();
    faked = true;
    // Only one parody holds the screen at a time, and Cumulo and the update wait for the others: the phone
    // joke, the save nag (the design is unsaved, so it returns every 15 s of use), a SolidCredits note, the
    // session-expired page and the recovery report. Dismiss them as a user would while time runs.
    const others = ['sc3000_phone:skip', 'sc3000_account:nag:dismiss', 'sc3000_credits:note:ok',
      'sc3000_account:expired:not_now', 'sc3000_account:recovery:close',
      'sc3000_buy:continue', 'sc3000_helploop:close', 'sc3000_agent:keep', 'sc3000_agent:later'];
    const advance = async (until, seconds) => {
      // Keep the one-second cadence of the passing helper/account tests. egui observes time on
      // frames, so ten-second jumps can skip useful timer ticks even when a notice stays open.
      // Render only the end of each second instead of all sixty frames, then inspect fresh handles:
      // one combined handle check per simulated second.
      for (let s = 0; s < seconds; s++) {
        await pause(1000);
        const seen = await visible([...others, until]);
        let clicked = false;
        for (let i = 0; i < others.length; i++) {
          if (seen[i]) { await click(others[i]); clicked = true; }
        }
        if (seen[others.length] && !clicked) return true;
      }
      return shown(until);
    };
    await step('hello', async () => {
      assert(await advance('sc3000_helper:more', 80), 'Cumulo came within 80 s of use');
      await shot('1-hello');
      // These are the full painted bubble/toast rectangles published by the app, not
      // button bounds: separated buttons alone cannot prove the cards do not overlap.
      // The browser control API must expose those registry entries through ui.rect
      // as [left, top, width, height], in the same coordinates as ui.at.
      const rect = async handle => {
        const reply = await call('ui.rect', { handle });
        const r = typeof reply === 'string' ? JSON.parse(reply) : reply;
        assert(Array.isArray(r) && r.length === 4 && r.every(Number.isFinite)
          && r[2] > 0 && r[3] > 0, `${handle}: expected [left, top, width, height]`);
        return r;
      };
      const bubble = await rect('sc3000_helper');
      const rawConsent = await call('ui.rect', { handle: 'toast:usage_stats' });
      const consent = typeof rawConsent === 'string' ? JSON.parse(rawConsent) : rawConsent;
      // The published site deliberately builds without usage-stats. Keep the stacking
      // checks for builds that include consent, and check absence in the site build.
      const inspectionReply = await call("ui.inspect", {});
      const inspection = typeof inspectionReply === "string" ? JSON.parse(inspectionReply) : inspectionReply;
      assert.equal(typeof inspection.usage_stats_enabled, "boolean", "Inspect reports the consent build feature");
      if (inspection.usage_stats_enabled) {
        await rect('toast:usage_stats');
        const [bx, by, bw, bh] = bubble;
        const [cx, cy, cw, ch] = consent;
        assert(bx + bw <= cx || cx + cw <= bx || by + bh <= cy || cy + ch <= by,
          `Cumulo and consent must not overlap: ${JSON.stringify({ bubble, consent })}`);
        const point = async handle => {
          const reply = await call('ui.at', { handle });
          const p = typeof reply === 'string' ? JSON.parse(reply) : reply;
          assert(Array.isArray(p) && p.length === 2 && p.every(Number.isFinite), `${handle}: expected a point`);
          return p;
        };
        const [, openY] = await point('sc3000_helper:more');
        // Button 0 is Accept; button 1 is Accept All. Use the ordinary user action.
        await click('toast:usage_stats:button:0');
        await shot('1b-consent-closed');
        assert(!(await shown('toast:usage_stats:button:0'))
          && !(await shown('toast:usage_stats:button:1')), 'Accept closed the consent box');
        const [, closedY] = await point('sc3000_helper:more');
        assert(closedY > openY, `Cumulo moved down toward the corner: ${openY} -> ${closedY}`);
      } else {
        assert.equal(consent, null, 'No consent rectangle without usage-stats');
        assert(!(await shown('toast:usage_stats:button:0'))
          && !(await shown('toast:usage_stats:button:1')), 'No consent controls without usage-stats');
      }
      await click('sc3000_helper:more');
      await shot('2-tell-me-more');
      await click('sc3000_helper:not_now');
      assert(!(await shown('sc3000_helper:more')), 'Not now sent Cumulo away');
    });
    await step('a tip about the extrude', async () => {
      await run('sketch.create', { plane: 'XY', name: 'Base' });
      await run('sketch.rectangle.two_point', { p0: [30, 0], p1: [60, 20] });
      await run('sketch.finish', {});
      await run('solid.extrude', { profile: { sketch: 'Base', index: 0 }, distance: 15, body_name: 'Plate' });
      await call('ui.key', { key: 'Escape' });
      if (await shown('sc3000_credits:note:ok')) await click('sc3000_credits:note:ok');
      assert(await advance('sc3000_helper:not_now', 150), 'Cumulo came back after Not now');
      await shot('3-extrude-tip');
      await click('sc3000_helper:break');
    });
    // Commands queued a tip; Take a break expires while checking the update levels.
    // Dismiss returning Cumulo so its exclusive admission does not pause the update clock.
    others.push('sc3000_helper:break');
    await step('every level of the update', async () => {
      for (let level = 1; level <= 5; level++) {
        await timed(`update level ${level}`, async () => {
          assert(await advance('sc3000_updates:later', 320), `update notice ${level} came`);
          await shot(`4-update-level-${level}`);
          if (install && level === 5) return;
          await click('sc3000_updates:later');
          assert(!(await shown('sc3000_updates:later')), `Later closed level ${level}`);
        });
      }
    });
    await step(install ? 'update now' : 'last Later stays closed', async () => {
      if (!install) {
        assert(!(await advance('sc3000_updates:now', 1000)), 'No update after the last Later');
        return;
      }
      assert(await shown('sc3000_updates:now'), 'the last level offers Update now');
      await click('sc3000_updates:now');
      await pause(1500);
      await shot('5-installing');
      assert(await advance('sc3000_updates:close', 10), 'the update installed');
      await shot('6-installed');
      await click('sc3000_updates:close');
      assert(!(await advance('sc3000_updates:now', 1000)), 'No update after installing');
    });
    await step('design intact', async () => {
      const names = await bodies();
      assert(names.includes('Ball') && names.includes('Plate'), `the design still has its bodies: ${JSON.stringify(names)}`);
      steps.push('design intact');
    });
    const audit = await page.evaluate(() => ({ ...window.__helperAudit }));
    const result = { locale, steps, network: audit.network, opened: audit.opened, errors };
    writeFileSync(resolve(directory, `helper-${caseName}.json`), JSON.stringify(result, null, 2));
    assert.equal(audit.network, 0, 'Cumulo or the updates called a network API');
    assert.deepEqual(audit.opened, [], 'Cumulo or the updates opened a page');
    assert.deepEqual(steps.filter(s => s.includes('FAILED')), [], `${locale}: every step works (helper-${caseName}.json)`);
    assert.deepEqual(errors, [], `${locale}: browser errors`);
    return result;
  } finally {
    await browser.close();
  }
}

// HELPER_LOCALE picks one language, so inspect runs can check EN and DE on two runners at once.
const only = process.env.HELPER_LOCALE;
for (const [locale, install] of [['en-US', false], ['de-DE', false], ['en-US', true], ['de-DE', true]]) {
  if (!only || only === locale) results.push(await session(locale, install));
}
console.log(JSON.stringify(results, null, 2));
