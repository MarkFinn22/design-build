// Drives the real game in Chrome at phone, Duo, iPad and desktop sizes, using touch or mouse as a player would.
// Usage: node tools/check.mjs [sizes, comma separated] [folder for pictures]
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';

const SIZES = { phone: [390, 844, true], duo: [626, 890, true], folded: [466, 678, true], sideways: [844, 390, true], ipad: [1024, 1366, true], desktop: [1366, 820, false] };
const names = (process.argv[2] || Object.keys(SIZES).join()).split(','), out = process.argv[3] || '/tmp/check'; mkdirSync(out, { recursive: true });
const server = await serve(0), url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0;
await Promise.all(names.map(async name => {
  const [width, height, hasTouch] = SIZES[name], errors = [];
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch, isMobile: hasTouch, deviceScaleFactor: 1 }), page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && !/404|fonts/.test(m.text() + m.location().url) && errors.push(m.text()));
  await page.route('https://cdn.jsdelivr.net/npm/three@0.180.0/**', r => r.fulfill({ path: 'node_modules/three/' + new URL(r.request().url()).pathname.split('three@0.180.0/')[1], contentType: 'text/javascript' }));
  await page.route(/fonts\.g/, r => r.abort());
  // Software rendering is slow, so frames are drawn only when asked for.
  await page.addInitScript(() => { localStorage.setItem('design-build:quality', 'light'); window.__still = true; });
  const shot = async n => { await page.evaluate(async () => { const g = window.game; while (g.engine.done < g.engine.jobs) await new Promise(r => setTimeout(r, 40)); for (const k in g.orbit.goal) g.orbit.now[k] = g.orbit.goal[k]; for (let i = 0; i < 9 && !document.body.classList.contains('walking'); i++) g.orbit.update(1, g.b.plot); window.__still = false; g.engine.exposure = g.engine.dayExposure; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); window.__still = true; }); await page.screenshot({ path: `${out}/${name}-${n}.png` }); };
  const drag = async (a, b) => { if (!hasTouch) { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await page.mouse.move(...b); await page.mouse.up(); return; } const c = await ctx.newCDPSession(page), p = q => [{ x: q[0], y: q[1] }]; await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p(a) }); for (const t of [.3, .7, 1]) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: p([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) }); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const press = async t => { const l = page.locator(`button:text-is("${t}"):visible`).first(); await l.scrollIntoViewIfNeeded(); await (hasTouch ? l.tap() : l.click()); };
  const at = (x, z) => page.evaluate(([x, z]) => { const g = window.game, k = g.orbit; for (const i in k.goal) k.now[i] = k.goal[i]; for (let i = 0; i < 9; i++) k.update(1, g.b.plot); g.engine.camera.updateMatrixWorld(); const v = g.engine.camera.position.clone().set(x, .15, z).project(g.engine.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, [x, z]);
  const count = k => page.evaluate(k => window.game.b[k].length, k);
  try {
    await page.goto(url); await page.waitForFunction('window.game', null, { timeout: 90000 }); await shot('start');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(wide <= 0, 'no sideways scrolling');
    for (const b of await page.locator('header button:visible, #tabs button:visible').all()) { const r = await b.boundingBox(); assert.ok(r.x >= 0 && r.x + r.width <= width + .5 && r.y >= 0 && r.y + r.height <= height + .5, 'every button is on screen'); }
    await page.locator('#menu').click(); await press('Start with an empty plot'); assert.equal(await count('walls'), 0);
    await page.locator('#plan').click(); await page.evaluate(() => { const o = window.game.orbit; Object.assign(o.goal, { x: 0, z: 0, dist: 34 }); });
    await press('Room'); if (await page.evaluate(() => !document.querySelector('#tray button[aria-pressed=true]'))) await press('Room');
    await drag(await at(-4, -3), await at(4, 3)); assert.equal(await count('walls'), 4, 'dragging builds a room'); await shot('room');
    await press('Done'); await press('Doors and windows'); await press('Door'); const w = await at(0, 3); await (hasTouch ? page.touchscreen.tap(...w) : page.mouse.click(...w)); assert.equal(await count('openings'), 1, 'tapping a wall adds a door');
    await press('Done'); await press('Roof'); await press('Roof the whole building'); assert.equal(await count('roofs'), 1);
    await press('Footings'); await press('Put them under every wall'); assert.equal(await count('footings'), 4);
    await press('Fit out'); await press('Living'); await press('Sofa'); const s = await at(0, 0); await (hasTouch ? page.touchscreen.tap(...s) : page.mouse.click(...s)); assert.equal(await count('items'), 1, 'tapping places furniture');
    await page.locator('#undo').click(); assert.equal(await count('items'), 0); await page.locator('#redo').click(); assert.equal(await count('items'), 1);
    await page.locator('#cost').click(); await page.screenshot({ path: `${out}/${name}-cost.png` }); await press('Close');
    await press('Replay'); await page.evaluate(() => window.game.setProgress(4.7)); await page.locator('#plan').click(); await shot('replay');
    await press('Walk'); const z0 = await page.evaluate(() => { const w = window.game.walker; w.keys.add('KeyW'); for (let i = 0; i < 30; i++) w.update(1 / 30); w.keys.clear(); w.place(window.game.engine.camera); return w.pos[2]; }); assert.ok(z0 < 12); await shot('walk'); await press('Stop walking');
    await press('Plot'); await page.locator('#describe').fill('Clearing in a pine forest beside a lake'); await press('Lay out this plot'); await page.waitForFunction(() => window.game.b.plot.lake, null, { timeout: 30000 }); await shot('plot');
    await page.evaluate(() => { window.claude = { use: async n => n === 'sample' ? { json: async () => ({ biome: 'snow', river: true, hour: 9, forest: 'lots' }) } : null }; });
    await page.locator('#describe').fill('Somewhere like Narnia'); await press('Lay out this plot'); await page.waitForFunction(() => window.game.b.plot.biome === 'snow' && window.game.b.plot.river, null, { timeout: 30000 });
    await page.waitForTimeout(500); await page.reload(); await page.waitForFunction('window.game', null, { timeout: 90000 }); assert.equal(await count('walls'), 4, 'the design is still there after a reload');
    assert.deepEqual(errors, []); console.log('ok', name);
  } catch (e) { bad++; console.log('FAILED', name, e.message.slice(0, 900), errors.slice(0, 3)); await page.screenshot({ path: `${out}/${name}-failed.png` }).catch(() => { }); }
  await ctx.close();
}));
await browser.close(); server.close(); process.exitCode = bad ? 1 : 0;
