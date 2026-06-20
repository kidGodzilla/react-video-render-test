// gate.mjs — stage 3. Prove a project is renderable BEFORE spending minutes on it.
// Runs in ~10s and answers the questions that cost us two hours to learn by hand:
//   1. contract   — can we load it, wait for fonts/ready, and seek+grab frames?
//   2. determinism— is every frame a pure function of t? (render one frame twice)
//   3. manifest   — are comp dims + duration sane?
//   4. hostility  — does the source do things frame-stepping punishes? (warn only)
//
//   node gate.mjs [path/to/manifest.json]

import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadManifest, manifestArg, startServer, launch, openPage, seek, duration, HERE } from './lib.mjs';

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs');

// Compare two screenshot buffers with tolerance: returns the worst per-channel
// delta and the fraction of pixels that differ MATERIALLY (> THRESH). This
// separates real nondeterminism (RNG/clock → big structural diffs over many
// pixels) from harmless GPU jitter (gradients/blur → ±1-2 over many pixels).
function imgDiff(bufA, bufB) {
  const a = PNG.sync.read(bufA), b = PNG.sync.read(bufB);
  const THRESH = 6;
  let maxDelta = 0, bad = 0;
  const n = Math.min(a.data.length, b.data.length);
  for (let i = 0; i < n; i += 4) {
    let d = 0;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(a.data[i + c] - b.data[i + c]));
    if (d > maxDelta) maxDelta = d;
    if (d > THRESH) bad++;
  }
  return { maxDelta, pctBad: bad / (n / 4) };
}
const ok = (b) => (b ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m');
const warn = (s) => `\x1b[33m${s}\x1b[0m`;

// recursively read source text under root (jsx/js/html), skipping vendored files
function sources(root) {
  const out = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      if (f === 'node_modules' || f.startsWith('.')) continue;
      const p = path.join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(jsx?|html)$/.test(f) && !/support\.js$/.test(f)) out.push(p);
    }
  };
  walk(root);
  return out;
}

// static rendering-hostility lint (heuristics, non-fatal)
function hostility(root) {
  const flags = [];
  for (const file of sources(root)) {
    const txt = readFileSync(file, 'utf8');
    const rel = path.relative(root, file);
    if (/transform:\s*[`'"]?\s*scale\(\$\{|scale\(\$\{/.test(txt))
      flags.push(`${rel}: animated scale() — if it wraps text, single-pass will snap; use two-pass`);
    if (/\b(Date\.now|Math\.random|performance\.now)\b/.test(txt))
      flags.push(`${rel}: wall-clock/RNG call — breaks determinism unless gated out of capture`);
    if (/new Date\((?!\s*['"\d])/.test(txt))
      flags.push(`${rel}: new Date() — non-deterministic`);
  }
  return flags;
}

async function main() {
  const M = loadManifest(manifestArg('render/gate.mjs'));
  const { seekGlobal, readyFlag } = M.capture;
  const W = M.comp.width, H = M.comp.height;
  console.log(`\ngate · ${M.name}  (${M.__entry})\n`);

  const results = [];
  const server = await startServer({ projectRoot: M.__root, extraRoot: HERE });
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/${encodeURIComponent(M.__entry)}?capture=1`;
  const browser = await launch({ width: W, height: H, deviceScaleFactor: 1 });

  try {
    let page;
    // 1 · contract
    try {
      page = await openPage(browser, url, { readyFlag });
      const dur = await duration(page, seekGlobal);
      const clip = { x: 0, y: 0, width: W, height: H };
      const sizes = [];
      for (const f of [0, 0.5, 1]) {
        await seek(page, f * dur, { seekGlobal });
        sizes.push((await page.screenshot({ clip, encoding: 'binary' })).length);
      }
      const pass = Number.isFinite(dur) && dur > 0 && sizes.every((s) => s > 2000);
      results.push(['contract', pass, `duration=${dur}s, seek+grab at 0/50/100% ok`]);
    } catch (e) {
      results.push(['contract', false, e.message]);
    }

    // 2 · determinism — same t twice (seek away in between) must match within
    // tolerance: a few pixels of GPU gradient/blur jitter are fine; RNG/clock
    // nondeterminism moves real content and blows past the threshold.
    try {
      const dur = await duration(page, seekGlobal);
      const t = +(dur * 0.4).toFixed(3);
      const clip = { x: 0, y: 0, width: W, height: H };
      await seek(page, t, { seekGlobal });
      const a = Buffer.from(await page.screenshot({ clip, encoding: 'binary' }));
      await seek(page, t * 0.25 + 0.7, { seekGlobal }); // force a recompute elsewhere
      await seek(page, t, { seekGlobal });
      const b = Buffer.from(await page.screenshot({ clip, encoding: 'binary' }));
      const { maxDelta, pctBad } = imgDiff(a, b);
      const pass = pctBad < 0.0005; // < 0.05% of pixels materially different
      results.push(['determinism', pass, `frame @${t}s on re-seek: ${(pctBad * 100).toFixed(4)}% pixels differ >6/255, maxΔ=${maxDelta}`]);
    } catch (e) {
      results.push(['determinism', false, e.message]);
    }

    // 3 · manifest sanity
    {
      const dur = await duration(page, seekGlobal).catch(() => null);
      const pass = W > 0 && H > 0 && M.output.width > 0 && M.output.height > 0 && (M.twoPass?.enabled ? !!M.twoPass.origin : true);
      results.push(['manifest', pass, `comp ${W}x${H} → out ${M.output.width}x${M.output.height}, dur=${dur}`]);
    }

    await page.close();
  } finally {
    await browser.close();
    server.close();
  }

  // report
  console.log('checks');
  for (const [name, pass, detail] of results) console.log(`  ${ok(pass)}  ${name.padEnd(12)} ${detail}`);

  const flags = hostility(M.__root);
  console.log('\nhostility lint' + (flags.length ? '' : `  ${warn('none')}`));
  for (const f of flags) console.log(`  ${warn('⚠')}  ${f}`);
  if (M.scalingText) console.log(`  ${warn('note')} manifest declares scalingText:true → render the master with render-2pass.mjs`);

  const failed = results.filter(([, p]) => !p);
  console.log(`\n${failed.length ? '\x1b[31mGATE FAILED' : '\x1b[32mGATE PASSED'}\x1b[0m — ${results.length - failed.length}/${results.length} checks\n`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
