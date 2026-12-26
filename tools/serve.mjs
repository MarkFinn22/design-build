// A small static server for working on the game: npm start, then open http://localhost:8080
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.bin': 'application/octet-stream' };

export function serve(port = 8080, roots = {}) {
  const server = http.createServer(async (req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname), mount = Object.keys(roots).find(m => url.startsWith(m));
    const base = mount ? roots[mount] : ROOT, file = path.join(base, mount ? url.slice(mount.length) : url.endsWith('/') ? url + 'index.html' : url);
    if (!file.startsWith(base)) { res.writeHead(403).end(); return; }
    try { const body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body); } catch { res.writeHead(404).end(); }
  });
  return new Promise(ok => server.listen(port, () => ok(server)));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const s = await serve(+process.env.PORT || 8080); console.log(`http://localhost:${s.address().port}`); }
