// Grows the trees with ez-tree and saves them as compact meshes plus eight-sided pictures for distant ones.
// Needs Chrome. Usage: node tools/bake_flora.mjs [path to chrome]
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';

const KINDS = {
  broadleaf: ['Oak Large', 10, { 'leaves.count': 18, 'leaves.size': 3.3 }],
  aspen: ['Aspen Medium', 9, { 'branch.children.0': 16, 'branch.start.1': 0.34, 'branch.length.1': 9 }],
  conifer: ['Pine Medium', 13, { 'branch.children.0': 96, 'leaves.count': 24, 'leaves.size': 1.7 }],
  shrub: ['Bush 1', 1.7, {}],
};
const server = await serve(0), browser = await chromium.launch({ executablePath: process.argv[2] || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('pageerror', e => console.error(e)); page.on('console', m => m.type() === 'error' && console.error(m.text()));
await page.goto(`http://localhost:${server.address().port}/tools/bake_flora.html`);
await page.waitForFunction('window.ready');
await mkdir('assets/flora', { recursive: true });
const index = {};
for (const [name, args] of Object.entries(KINDS)) {
  const r = await page.evaluate(a => window.bake(...a), args), chunks = [], info = { size: r.size, height: r.height, reach: r.reach };
  let at = 0;
  for (const part of ['bark', 'leaf']) {
    const g = r.geo[part], e = info[part] = { count: g.count, indices: g.indices };
    for (const k of ['pos', 'nor', 'uv', 'index']) { const b = Buffer.from(g[k], 'base64'), pad = Buffer.alloc((4 - b.length % 4) % 4); e[k] = at; chunks.push(b, pad); at += b.length + pad.length; }
  }
  await writeFile(`assets/flora/${name}.mesh.json`, JSON.stringify([Buffer.concat(chunks).toString('base64')]));     // JSON, because some hosts will not serve binary files to everyone
  await writeFile(`/tmp/${name}_far.png`, Buffer.from(r.atlas, 'base64'));
  index[name] = info; console.log(name, at, info.bark.indices / 3, info.leaf.indices / 3, r.reach.toFixed(1));
}
await writeFile('assets/flora/index.json', JSON.stringify(index));
await browser.close(); server.close();
