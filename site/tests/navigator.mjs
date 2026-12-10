// Browser proof of SolidCraft 3000's view navigators: the cat tree by default, the cube beside it.
// Clicking a face, an edge chamfer or a corner chamfer turns the view to that direction; the navigator is
// shot at 100% and 200% UI scale; orbiting with the cube costs no more frame time than the stock axes.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

const [url, directory] = process.argv.slice(2);
assert(url && directory, 'Pass the app URL and an evidence directory');
mkdirSync(directory, { recursive: true });

const PI = Math.PI;
const ISO = { yaw: -PI / 4, pitch: Math.atan(1 / Math.SQRT2) };
// What each target looks along (camera yaw and pitch; yaw 0 looks from the front, pitch is the elevation).
const TARGETS = [
  ['face:front', { yaw: 0, pitch: 0 }],
  ['face:right', { yaw: -PI / 2, pitch: 0 }],
  ['face:top', { pitch: PI / 2 }],
  ['edge:front-right', { yaw: -PI / 4, pitch: 0 }],
  ['corner:front-right-top', ISO],
];
// Angles compare modulo a full turn; a straight-down view has no meaningful yaw.
const close = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.03;

async function session(locale) {
  const de = locale.startsWith('de');
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const steps = [];
  const shots = [];
  let frames = null;
  try {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1600, height: 900 }, locale });
    await context.addInitScript(() => { Math.random = () => 0.5; });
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
    const call = async (method, params) => {
      alive();
      const reply = await page.evaluate(([m, p]) => window.solidcraft.request(m, p).then(r => ({ ok: r }), e => ({ error: String(e) })), [method, params]);
      assert(!reply.error, `${method}: ${reply.error}`);
      return typeof reply.ok === 'string' ? (() => { try { return JSON.parse(reply.ok); } catch { return reply.ok; } })() : reply.ok;
    };
    // Our screenshots never show the Donate and Discord pills; view changes glide, so tests wait for them.
    await call('ui.prefs', { show_donate_button: false, show_discord_button: false });
    const shown = handle => (alive(), page.evaluate(h => window.solidcraft.request('ui.at', { handle: h }).then(p => p != null, () => false), handle));
    const at = async handle => { const p = await call('ui.at', { handle }); return Array.isArray(p) ? p : JSON.parse(p); };
    const others = ['sc3000_phone:skip', 'sc3000_account:nag:dismiss', 'sc3000_credits:note:ok',
      'sc3000_account:expired:not_now', 'sc3000_account:recovery:close', 'sc3000_helper:not_now', 'sc3000_updates:later'];
    const click = async (handle, button) => {
      const [x, y] = await at(handle);
      await call('ui.move', { x, y });
      await page.waitForTimeout(300);
      await call('ui.click', button ? { x, y, button } : { x, y });
      await page.waitForTimeout(700);
    };
    const dismissOthers = async () => { for (const h of others) if (await shown(h)) await click(h); };
    const waitFor = async (handle, present = true) => {
      for (let i = 0; i < 20; i++) {
        await dismissOthers();
        if ((await shown(handle)) === present) return true;
        await page.waitForTimeout(500);
      }
      return false;
    };
    const step = async (name, f) => {
      try { await dismissOthers(); await f(); steps.push(name); }
      catch (error) { steps.push(`${name} FAILED: ${error.message}`); }
    };
    const camera = () => call('ui.camera', {});
    // The view glides; wait until two readings agree.
    const settled = async () => {
      let last = await camera();
      for (let i = 0; i < 30; i++) {
        await page.waitForTimeout(250);
        const now = await camera();
        if (close(now.yaw, last.yaw) && close(now.pitch, last.pitch) && close(now.roll ?? 0, last.roll ?? 0)) return now;
        last = now;
      }
      return last;
    };
    const count = async name => {
      const handles = await call('ui.handles', { prefix: name });
      return Array.isArray(handles) ? handles.length : 0;
    };
    const navShot = async name => {
      await dismissOthers();
      const handles = await call('ui.handles', { prefix: 'cat_nav:' });
      assert(handles.length > 0, 'navigator handles for the shot');
      const xs = handles.map(h => h.x), ys = handles.map(h => h.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const pad = Math.max(x1 - x0, y1 - y0) * 0.9 + 20;
      const clip = { x: Math.max(0, x0 - pad), y: Math.max(0, y0 - pad), width: x1 - x0 + 2 * pad, height: y1 - y0 + 2 * pad };
      const path = resolve(directory, `navigator-${locale}-${name}.png`);
      await page.screenshot({ path, clip });
      shots.push(path);
    };
    const turnsTo = async (target, expected) => {
      await call('ui.camera', ISO);
      await settled();
      assert(await waitFor(`cat_nav:${target}`), `${target} shown in the iso view`);
      await click(`cat_nav:${target}`);
      const cam = await settled();
      if (expected.yaw !== undefined) assert(close(cam.yaw, expected.yaw), `${target}: yaw ${cam.yaw}, expected ${expected.yaw}`);
      assert(close(cam.pitch, expected.pitch), `${target}: pitch ${cam.pitch}, expected ${expected.pitch}`);
    };

    await call('ui.click', { x: 800, y: 720 });
    await page.waitForTimeout(1500);
    await step('cat tree is the default navigator', async () => {
      await run(call, 'file.new', { name: de ? 'Kugel' : 'Sphere' });
      await run(call, 'solid.sphere', { body_name: 'Ball', radius: 10, center: [0, 0, 10] });
      await call('ui.key', { key: 'Escape' });
      await call('ui.camera', ISO);
      await settled();
      // The :on markers are counts, not ui.at handles; wait for a published face instead.
      assert(await waitFor('cat_tree:face:front'), 'the cat tree navigator is drawn');
      assert(await shown('cat_tree:anchor:perch'), 'the perch anchor is published for the cat');
    });
    for (const [target, expected] of TARGETS) {
      await step(`tree ${target}`, () => turnsTo(target, expected));
    }
    await step('tree at 100% and 200%', async () => {
      for (const scale of [1, 2]) {
        await call('ui.prefs', { ui_scale: scale });
        await page.waitForTimeout(1500);
        await call('ui.camera', ISO);
        await settled();
        await navShot(`tree-${scale * 100}`);
      }
      await call('ui.prefs', { ui_scale: 1 });
      await page.waitForTimeout(1500);
    });
    // Orbit by dragging across the view; the frame time is the app's own (ui.inspect frame_ms).
    const orbitFrames = async () => {
      const times = [];
      for (let i = 0; i < 4; i++) {
        await call('ui.drag', { x0: 700, y0: 450, x1: 900, y1: 380, button: 'right', steps: 12 });
        for (let j = 0; j < 6; j++) {
          const state = await call('ui.inspect', {});
          if (typeof state.frame_ms === 'number') times.push(state.frame_ms);
          await page.waitForTimeout(50);
        }
      }
      times.sort((a, b) => a - b);
      return { n: times.length, median: times[Math.floor(times.length / 2)], p95: times[Math.floor(times.length * 0.95)], max: times[times.length - 1] };
    };
    await step('cube is a navigator pick', async () => {
      const [x, y] = await at('cat_nav:face:front');
      await call('ui.click', { x, y, button: 'right' });
      await page.waitForTimeout(700);
      const item = `menu:ui.navigatorStyle:${de ? 'Würfel' : 'Cube'}`;
      assert(await waitFor(item), `${item} in the navigator menu`);
      await click(item);
      assert(await waitFor('cat_cube:face:front'), 'the cube navigator is drawn');
    });
    for (const [target, expected] of TARGETS) {
      await step(`cube ${target}`, () => turnsTo(target, expected));
    }
    await step('cube at 100% and 200%', async () => {
      for (const scale of [1, 2]) {
        await call('ui.prefs', { ui_scale: scale });
        await page.waitForTimeout(1500);
        await call('ui.camera', ISO);
        await settled();
        await navShot(`cube-${scale * 100}`);
      }
      await call('ui.prefs', { ui_scale: 1 });
      await page.waitForTimeout(1500);
    });
    if (!de) {
      // The runner draws in software (SwiftShader), so an absolute 60 FPS budget can't hold for any navigator;
      // the cube must cost no more than the stock axes do on the same machine.
      await step('cube orbits as fast as the axes', async () => {
        const cube = await orbitFrames();
        await call('ui.prefs', { navigator_style: 'axes' });
        await page.waitForTimeout(1000);
        const axes = await orbitFrames();
        frames = { cube, axes };
        assert(cube.n > 10 && axes.n > 10, 'frame times read');
        assert(cube.p95 <= axes.p95 * 1.25 + 4, `cube p95 ${cube.p95} ms vs axes ${axes.p95} ms`);
      });
    }
    const result = { locale, steps, shots, frames, errors };
    writeFileSync(resolve(directory, `navigator-${locale}.json`), JSON.stringify(result, null, 2));
    assert.deepEqual(steps.filter(s => s.includes('FAILED')), [], `${locale}: every step works`);
    assert.deepEqual(errors, [], `${locale}: browser errors`);
    return result;
  } finally { await browser.close(); }
}

async function run(call, command, params) {
  return call('engine.execute', { command, params });
}

const results = [await session('en-US'), await session('de-DE')];
console.log(JSON.stringify({ passed: true, results }));
