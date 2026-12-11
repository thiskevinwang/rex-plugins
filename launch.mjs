import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { json as readJson } from 'node:stream/consumers';
import { promisify } from 'node:util';
import { isPreviewSnapshot, readPreviousPreview, savePreviousPreview } from './preview-history.mjs';

const run = promisify(execFile);
const limits = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; " +
  "connect-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

async function readSource(format, input, path) {
  if (input === 'previous') {
    const snapshot = await readPreviousPreview(format);
    return { format, previous: true, ...snapshot };
  }
  if (input === 'clipboard') {
    const { stdout } = await run('/usr/bin/pbpaste', ['-Prefer', 'txt']);
    return { format, name: 'Clipboard', text: stdout };
  }
  if (!path) throw new Error('Enter a file path.');

  const file = path.startsWith('~/') ? join(homedir(), path.slice(2)) : path;
  return { format, name: basename(file), text: await readFile(file, 'utf8') };
}

async function rememberPreview(request, response, format) {
  let snapshot;
  try {
    snapshot = await readJson(request);
  } catch {
    response.writeHead(400).end();
    return;
  }
  if (!isPreviewSnapshot(snapshot)) {
    response.writeHead(400).end();
    return;
  }

  try {
    await savePreviousPreview(format, snapshot);
    response.writeHead(204, { 'Cache-Control': 'no-store' }).end();
  } catch {
    response.writeHead(500).end();
  }
}

async function main() {
  const [leaf, format, input, path] = process.argv.slice(2);
  if (!leaf || !['markdown', 'mermaid'].includes(format) || !['file', 'clipboard', 'previous'].includes(input)) {
    throw new Error('Choose a Markdown or Mermaid preview from the Rex command palette.');
  }

  const source = await readSource(format, input, path);
  const [template, renderer, css] = await Promise.all([
    readFile(new URL('./preview.html', import.meta.url), 'utf8'),
    readFile(new URL('./dist/preview.js', import.meta.url)),
    readFile(new URL('./preview.css', import.meta.url)),
  ]);
  // Escape the HTML script closing delimiter without changing the JSON value.
  const json = JSON.stringify(source).replaceAll('<', '\\u003c');
  const page = template.replace('%%SOURCE%%', () => json);
  const root = `/${randomBytes(24).toString('hex')}/`;
  const assets = new Map([
    [root, ['text/html; charset=utf-8', page]],
    [`${root}preview.js`, ['text/javascript; charset=utf-8', renderer]],
    [`${root}preview.css`, ['text/css; charset=utf-8', css]],
  ]);

  const server = createServer((request, response) => {
    const host = `127.0.0.1:${server.address().port}`;
    if (request.headers.host !== host) {
      response.writeHead(404).end();
      return;
    }

    if (request.method === 'POST' && request.headers.origin === `http://${host}`) {
      if (request.url === `${root}close`) {
        response.writeHead(204, { 'Cache-Control': 'no-store' }).end(stop);
        return;
      }
      if (request.url === `${root}previous`) {
        void rememberPreview(request, response, format);
        return;
      }
    }

    const asset = assets.get(request.url);
    if (request.method !== 'GET' || !asset) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': asset[0],
      'Content-Security-Policy': limits,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    }).end(asset[1]);
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const url = `http://127.0.0.1:${server.address().port}${root}`;
  const browser = spawn(leaf, ['browser', url], { stdio: 'inherit' });
  const stop = () => browser.kill();
  for (const signal of ['SIGHUP', 'SIGINT', 'SIGTERM']) process.once(signal, stop);
  try {
    const [exitCode] = await once(browser, 'exit');
    process.exitCode = exitCode ?? 0;
  } finally {
    for (const signal of ['SIGHUP', 'SIGINT', 'SIGTERM']) process.removeListener(signal, stop);
    server.close();
    server.closeAllConnections();
  }
}

main().catch((error) => {
  console.error(`Preview could not open. ${error.message}`);
  process.exitCode = 1;
});
