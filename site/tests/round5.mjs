// Browser proof of the round-five parodies, using real time in English and German.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

const [url, directory] = process.argv.slice(2);
assert(url && directory, 'Pass the app URL and an evidence directory');
mkdirSync(directory, { recursive: true });
const results = [];

async function session(locale) {
  const de = locale.startsWith('de');
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const steps = [];
  try {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1600, height: 900 }, locale });
    await context.addInitScript(() => {
      Math.random = () => 0.5;
      const audit = { network: 0, opened: [] };
      window.__round5Audit = audit;
      const block = (object, key, record) => {
        if (!object || typeof object[key] !== 'function') return;
        object[key] = function (...args) { record(args); throw new Error('Blocked by the round-five check'); };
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
    let armed = false;
    const requests = [];
    await context.route('**/*', route => {
      if (!armed) return route.continue();
      requests.push(route.request().url());
      return route.abort('blockedbyclient');
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // A Rust panic is logged before the wasm trap that ends the app: kept to name the cause.
    const panics = [];
    page.on('console', message => { if (message.text().includes('panicked at')) panics.push(message.text().split('\n\nStack')[0]); });
    // Once the app has trapped no request is answered: fail the step now instead of retrying.
    const alive = () => assert(errors.length === 0, `the app stopped: ${panics[0] ?? errors[0]}`);
    await page.goto(url);
    await page.waitForFunction(() => window.solidcraft, null, { timeout: 120000 });
    await page.waitForTimeout(8000);
    // Our screenshots never show the Donate and Discord pills: off in the app's preferences.
    console.error(`${locale}: app loaded`);
    await page.evaluate(() => window.solidcraft.request('ui.prefs', { show_donate_button: false, show_discord_button: false }));
    await page.waitForTimeout(500);
    await page.evaluate(() => window.__arm());
    armed = true;
    // A request the app never answers fails its step, naming the method, instead of hanging the run.
    const call = async (method, params) => {
      alive();
      const reply = await page.evaluate(([m, p, ms]) => Promise.race([
        window.solidcraft.request(m, p).then(r => ({ ok: r }), e => ({ error: String(e) })),
        new Promise(done => setTimeout(() => done({ error: `no answer in ${ms / 1000} s` }), ms)),
      ]), [method, params, 45000]);
      assert(!reply.error, `${method}: ${reply.error}`);
      return reply.ok;
    };
    const run = (command, params) => call('engine.execute', { command, params });
    const shown = handle => (alive(), page.evaluate(h => Promise.race([
      window.solidcraft.request('ui.at', { handle: h }).then(p => p != null, () => false),
      new Promise(done => setTimeout(() => done(false), 45000)),
    ]), handle));
    const click = async handle => {
      const point = await call('ui.at', { handle });
      const [x, y] = Array.isArray(point) ? point : JSON.parse(point);
      await call('ui.move', { x, y });
      await page.waitForTimeout(300);
      await call('ui.click', { x, y });
      await page.waitForTimeout(700);
    };
    const others = ['sc3000_phone:skip', 'sc3000_account:nag:dismiss', 'sc3000_credits:note:ok',
      'sc3000_account:expired:not_now', 'sc3000_account:recovery:close',
      'sc3000_helper:not_now', 'sc3000_updates:later'];
    const dismissOthers = async () => {
      for (const handle of others) if (await shown(handle)) {
        console.error(`${locale}: sending away ${handle}`);
        await click(handle);
      }
    };
    const waitFor = async (handle, present = true) => {
      for (let i = 0; i < 20; i++) {
        await dismissOthers();
        if ((await shown(handle)) === present) return true;
        await page.waitForTimeout(500);
      }
      return false;
    };
    // Retry a click if a notice or a slow frame took it, as in account.mjs.
    const opens = async (handle, expected) => {
      for (let i = 0; i < 3; i++) {
        await dismissOthers();
        if (await shown(handle)) await click(handle);
        if (await waitFor(expected)) return true;
      }
      return false;
    };
    const close = async (handle, gone = handle) => {
      for (let i = 0; i < 3; i++) {
        await dismissOthers();
        if (await shown(handle)) await click(handle);
        if (await waitFor(gone, false)) return;
      }
      assert.fail(`${gone} stayed open`);
    };
    const shot = async name => {
      await dismissOthers();
      await page.screenshot({ path: resolve(directory, `round5-${locale}-${name}.png`) });
    };
    const step = async (name, f) => {
      console.error(`${locale}: ${name} ...`);
      try { await dismissOthers(); await f(); steps.push(name); }
      catch (error) { steps.push(`${name} FAILED: ${error.message}`); }
      console.error(`${locale}: ${steps.at(-1)}`);
    };
    const bodies = async () => {
      const design = await call('document.inspect', {});
      return (typeof design === 'string' ? JSON.parse(design) : design).bodies || [];
    };
    // Any click outside the ? menu closes it, a notice's dismiss click included. So notices are sent away
    // before ? is clicked, never while waiting for the menu; a closed menu is reopened, not waited on.
    const menuEntry = async (handle, expected) => {
      let listed = false;
      for (let attempt = 0; attempt < 8; attempt++) {
        await dismissOthers();
        // ? toggles: click it only while the menu is closed.
        if (!(await shown(handle)) && await shown('appbar:help')) await click('appbar:help');
        let open = await shown(handle);
        for (let i = 0; !open && i < 4; i++) {
          await page.waitForTimeout(500);
          open = await shown(handle);
        }
        if (!open) continue;
        listed = true;
        await click(handle);
        if (await waitFor(expected)) return;
      }
      // For the evidence: what was on screen, before anything else is sent away.
      const missed = resolve(directory, `round5-${locale}-missed-${handle.replace(/[^a-z0-9_]/gi, '-')}`);
      const handles = await call('ui.handles', { prefix: '' }).catch(error => String(error));
      writeFileSync(`${missed}.json`, JSON.stringify({ handle, expected, listed, handles }, null, 2));
      await page.screenshot({ path: `${missed}.png` }).catch(() => {});
      assert.fail(listed ? `${handle} opened` : 'the ? menu opened');
    };
    // Start-page cards publish home:sample:<index>; home.rs opens a saved copy and queues Buy.
    const openSample = async () => {
      assert(await opens('titlebar:home', 'home:start'), 'File / Start opened');
      assert(await opens('home:start', 'home:sample:0'), 'Start sample card shown');
      assert(await opens('home:sample:0', 'sc3000_buy:buy'), 'Professional notice opened');
      assert((await bodies()).length > 0, 'the sample opened with bodies');
    };
    await call('ui.click', { x: 800, y: 720 });
    await page.waitForTimeout(1500);
    await step('watermark', async () => {
      await run('file.new', { name: de ? 'Kugel' : 'Sphere' });
      await run('solid.sphere', { body_name: 'Ball', radius: 10, center: [0, 0, 10] });
      await call('ui.key', { key: 'Escape' });
      assert(await waitFor('sc3000_watermark'), 'Free Edition watermark shown');
      await shot('1-watermark');
    });
    await step('opening', async () => {
      await openSample();
      await shot('2-opening');
      assert(await opens('sc3000_buy:buy', 'sc3000_buy:close'), 'order confirmation shown');
      await shot('3-ordered');
      await close('sc3000_buy:close');
      await openSample();
      await close('sc3000_buy:continue', 'sc3000_buy:buy');
    });
    // The paywall opens by itself, so it leaves the keyboard to the view.
    await step('view shortcuts behind the paywall', async () => {
      await openSample();
      const view = async () => {
        const camera = await call('ui.camera', {});
        const { yaw, pitch } = typeof camera === 'string' ? JSON.parse(camera) : camera;
        return [yaw, pitch];
      };
      const same = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 1e-3);
      // Ctrl and a number turn the view, with a short animation: wait until it stands still.
      const press = async key => {
        await call('ui.key', { key, ctrl: true });
        await page.waitForTimeout(1000);
        let last = await view();
        for (let i = 0; i < 20; i++) {
          await page.waitForTimeout(250);
          const now = await view();
          if (same(now, last)) return now;
          last = now;
        }
        return last;
      };
      const isometric = await press('7');
      const front = await press('1');
      assert(await shown('sc3000_buy:buy'), 'the paywall is still open');
      assert(!same(front, isometric), `Ctrl+7 and Ctrl+1 turned the view behind the paywall: ${JSON.stringify({ isometric, front })}`);
      assert(same(await press('7'), isometric), 'Ctrl+7 turned it back');
      assert(await shown('sc3000_buy:buy'), 'the shortcuts did not close the paywall');
      await close('sc3000_buy:continue', 'sc3000_buy:buy');
    });
    await step('help loop', async () => {
      await menuEntry('sc3000_helploop:open', 'sc3000_helploop:forum');
      await shot('4-help-center');
      assert(await opens('sc3000_helploop:forum', 'sc3000_helploop:help'), 'forum shown');
      await shot('5-forum');
      for (let visited = 2; visited < 10; visited++) {
        const from = visited % 2 === 0 ? 'help' : 'forum';
        const to = visited % 2 === 0 ? 'forum' : 'help';
        assert(await opens(`sc3000_helploop:${from}`, `sc3000_helploop:${to}`), `page ${visited + 1} shown`);
      }
      await shot('6-help-journey');
      await close('sc3000_helploop:close');
    });
    await step('agent', async () => {
      await menuEntry('sc3000_agent:open', 'sc3000_agent:tokens');
      await shot('7-agent');
      assert(await opens('sc3000_agent:own', 'sc3000_agent:subscribe'), 'own agent notice shown');
      await shot('8-own-agent');
      assert(await opens('sc3000_agent:subscribe', 'sc3000_agent:close'), 'subscription confirmation shown');
      await shot('9-subscribed');
      await close('sc3000_agent:close');
      // A Send click a slow frame lost leaves the text in the box: click again until `landed` shows.
      // An empty send does nothing, so a second click never sends twice.
      const say = async (n, landed) => {
        await dismissOthers();
        await click('sc3000_agent:input');
        await call('ui.text', { text: de ? `Hilf mir mit Kugel ${n}` : `Help with sphere ${n}` });
        for (let i = 0; i < 3; i++) {
          if (await shown('sc3000_agent:send')) await click('sc3000_agent:send');
          if (await waitFor(landed)) return true;
        }
        return false;
      };
      for (let n = 1; n <= 4; n++) assert(await say(n, `sc3000_agent:sent:${n}`), `message ${n} sent`);
      await shot('10-replies');
      assert(await say(5, 'sc3000_agent:later'), 'out-of-tokens notice shown');
      await shot('11-out-of-tokens');
      await close('sc3000_agent:later');
      assert(await say(6, 'sc3000_agent:sent:5'), 'message 6 sent');
      assert(!(await shown('sc3000_agent:later')), 'meter refilled');
    });
    await step('design intact', async () => {
      assert((await bodies()).length > 0, 'the design still has bodies');
    });
    const audit = await page.evaluate(() => ({ ...window.__round5Audit }));
    const result = { locale, openingRoute: 'Start-page card home:sample:0', steps, network: audit.network, opened: audit.opened, requests, errors };
    writeFileSync(resolve(directory, `round5-${locale}.json`), JSON.stringify(result, null, 2));
    assert.equal(audit.network, 0, 'round-five parodies called a network API');
    assert.deepEqual(audit.opened, [], 'round-five parodies opened a page');
    assert.deepEqual(requests, [], 'round-five parodies made a browser request');
    assert.deepEqual(steps.filter(s => s.includes('FAILED')), [], `${locale}: every step works`);
    assert.deepEqual(errors, [], `${locale}: browser errors`);
    return result;
  } finally { await browser.close(); }
}
results.push(await session('en-US'));
results.push(await session('de-DE'));
console.log(JSON.stringify({ passed: true, results }));
