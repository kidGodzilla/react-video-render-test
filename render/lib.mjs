// lib.mjs — shared primitives for the render pipeline.
// One static server, one browser launcher, one capture contract — used by the
// gate and both renderers so the "how do I drive this scene" logic lives once.

import http from 'node:http';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CHROME = process.env.CHROME ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.jsx': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
};
export const NOANIM = '*,*::before,*::after{transition:none!important;animation:none!important;}';

// Read the manifest path from argv, or print a teaching usage message and exit.
export function manifestArg(tool) {
  const p = process.argv[2];
  if (!p) {
    console.error(
      `usage: node ${tool} <path/to/manifest.json>\n` +
      `  e.g. node ${tool} examples/room-display-setup/manifest.json\n` +
      `  each project (examples/* or incoming/*) carries its own manifest.json`);
    process.exit(1);
  }
  return p;
}

// Resolve a manifest file → object with absolute __root / __entry.
export function loadManifest(file) {
  const m = JSON.parse(readFileSync(file, 'utf8'));
  m.__file = path.resolve(file);
  m.__root = path.resolve(path.dirname(m.__file), m.root);
  m.__entry = m.entry;
  if (!existsSync(path.join(m.__root, m.__entry))) {
    throw new Error(`manifest entry not found: ${path.join(m.__root, m.__entry)}`);
  }
  return m;
}

// Serve the project at /, and an optional extra dir (rendered frames) at /r/.
export function startServer({ projectRoot, extraRoot } = {}) {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const onR = rel.startsWith('/r/');
    const root = onR ? extraRoot : projectRoot;
    const sub = onR ? rel.slice(3) : (rel === '/' ? '' : rel);
    const file = path.join(root, sub);
    if (!root || !file.startsWith(root) || !existsSync(file)) { res.statusCode = 404; return res.end('nf'); }
    res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
    createReadStream(file).pipe(res);
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}

export function launch({ width, height, deviceScaleFactor = 1 } = {}) {
  return puppeteer.launch({
    executablePath: CHROME, headless: true,
    args: ['--force-color-profile=srgb', '--hide-scrollbars'],
    defaultViewport: { width, height, deviceScaleFactor },
  });
}

// Open a capture page: load, kill wall-clock CSS, await fonts, await the ready flag.
export async function openPage(browser, url, { readyFlag = '__capReady', noAnim = true, extraCss = null } = {}) {
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
  if (noAnim) await page.addStyleTag({ content: NOANIM });
  if (extraCss) await page.addStyleTag({ content: extraCss });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction((flag) => window[flag] === true, { timeout: 60000 }, readyFlag);
  return page;
}

// Seek to t, settle two paints; optionally read back a window global (e.g. zoom).
export function seek(page, t, { seekGlobal = '__cap', read = null } = {}) {
  return page.evaluate(async (t, sg, read) => {
    window[sg].seek(t);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return read ? window[read] : null;
  }, t, seekGlobal, read);
}

export const duration = (page, seekGlobal = '__cap') =>
  page.evaluate((sg) => window[sg].duration, seekGlobal);

export const pad = (n) => String(n).padStart(5, '0');

export function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject);
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`${cmd} ${c}: ${err.slice(-400)}`))));
  });
}
