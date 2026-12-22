import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./dist/', import.meta.url));
const contentTypes = {
  html: 'text/html; charset=utf-8',
  jpg: 'image/jpeg',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  png: 'image/png',
  xml: 'application/xml; charset=utf-8',
};
const port = Number(process.env.PORT || 4321);

async function resolveFile(url) {
  const pathname = decodeURIComponent(new URL(url, 'http://localhost').pathname);
  const path = resolve(root, '.' + pathname);
  const directory = resolve(root);

  if (path !== directory && !path.startsWith(directory + sep)) {
    throw new Error('Invalid path');
  }

  return (await stat(path)).isDirectory() ? resolve(path, 'index.html') : path;
}

async function serve(req, res) {
  try {
    const path = await resolveFile(req.url);
    const body = await readFile(path);
    res.writeHead(200, {
      'Content-Type': contentTypes[extname(path).slice(1)] || 'application/octet-stream',
    });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}

createServer(serve).listen(port, '127.0.0.1', () => {
  console.log('Spot Tab website: http://127.0.0.1:' + port);
});
