// render-2pass.mjs — snap-free master render (manifest-driven).
//
// Text never scales in the browser, so it can't grid-fit/snap:
//   pass 1 (inner): zoom frozen → wall + tablet rasterized once, text pinned;
//                   the real per-frame zoom is exposed for the compositor.
//   pass 2 (rail):  the static overlay layer on a transparent backdrop.
//   compose:        re-apply the real zoom as a CSS transform on the inner
//                   bitmap (sub-pixel smooth, no glyphs to re-fit), overlay the
//                   rail, downsample to output.
//
//   node render-2pass.mjs                         # uses manifest defaults (slow tier)
//   FPS=60 SCALE=3 OUT=master.mp4 node render-2pass.mjs
//   node render-2pass.mjs ./manifest.json

import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { loadManifest, manifestArg, startServer, launch, openPage, seek, duration, run, pad, HERE } from './lib.mjs';

const M = loadManifest(manifestArg('render/render-2pass.mjs'));
if (!M.twoPass?.enabled) throw new Error(`${M.name}: manifest.twoPass.enabled is not set`);

const W = M.comp.width, H = M.comp.height;
const { x: OX, y: OY } = M.twoPass.origin;
const { inner: L_IN, rail: L_RAIL } = M.twoPass.layers;
const ZOOM = M.twoPass.zoomGlobal;
const { seekGlobal, readyFlag } = M.capture;
const FPS = Number(process.env.FPS || M.fps.slow);
const SCALE = Number(process.env.SCALE || 3);
const OUT_W = Number(process.env.OUT_W || M.output.width);
const OUT_H = Number(process.env.OUT_H || M.output.height);
const OUT = path.resolve(HERE, process.env.OUT || `out_${M.name}_2pass.mp4`);

const DIR_IN = path.join(HERE, 'frames_inner');
const DIR_RAIL = path.join(HERE, 'frames_rail');
const DIR_COMP = path.join(HERE, 'frames_comp');

let serverRef, TOTAL;

async function capture(browser, layer, dir, { omitBackground, readZoom, extraCss, label }) {
  const url = `http://127.0.0.1:${serverRef.address().port}/${encodeURIComponent(M.__entry)}?capture=1&layer=${layer}`;
  const page = await openPage(browser, url, { readyFlag, extraCss });
  const zooms = [];
  for (let i = 0; i < TOTAL; i++) {
    const z = await seek(page, i / FPS, { seekGlobal, read: readZoom ? ZOOM : null });
    zooms.push(z);
    await page.screenshot({ path: path.join(dir, `f_${pad(i)}.png`), clip: { x: 0, y: 0, width: W, height: H }, omitBackground, optimizeForSpeed: true });
    if (i % 30 === 0 || i === TOTAL - 1) process.stdout.write(`\r  ${label} ${i + 1}/${TOTAL}   `);
  }
  await page.close();
  process.stdout.write('\n');
  return zooms;
}

async function main() {
  for (const d of [DIR_IN, DIR_RAIL, DIR_COMP]) { await rm(d, { recursive: true, force: true }); await mkdir(d, { recursive: true }); }
  serverRef = await startServer({ projectRoot: M.__root, extraRoot: HERE });
  const browser = await launch({ width: W, height: H, deviceScaleFactor: SCALE });

  try {
    // frame count from the live duration (source of truth), not the manifest hint
    {
      const p = await openPage(browser, `http://127.0.0.1:${serverRef.address().port}/${encodeURIComponent(M.__entry)}?capture=1&layer=${L_IN}`, { readyFlag });
      TOTAL = Math.round((await duration(p, seekGlobal)) * FPS);
      await p.close();
    }
    console.log(`${M.name} · ${TOTAL} frames · ${FPS}fps · capture ${W * SCALE}x${H * SCALE} → output ${OUT_W}x${OUT_H}`);

    const zooms = await capture(browser, L_IN, DIR_IN, { readZoom: true, label: `pass1 ${L_IN}` });
    await capture(browser, L_RAIL, DIR_RAIL, { omitBackground: true, extraCss: 'html,body{background:transparent!important;}', label: `pass2 ${L_RAIL}` });

    // ── Compose: CSS transform on the bitmap (sub-pixel smooth, no glyph re-fit)
    const cw = W * SCALE, ch = H * SCALE;
    {
      const page = await browser.newPage();
      await page.setViewport({ width: cw, height: ch, deviceScaleFactor: 1 });
      await page.setContent(`<!doctype html><html><head><style>
        html,body{margin:0;background:#000}
        #stage{position:relative;width:${cw}px;height:${ch}px;overflow:hidden}
        #stage img{position:absolute;top:0;left:0;width:${cw}px;height:${ch}px;display:block}
        #inner{transform-origin:${OX * 100}% ${OY * 100}%}
      </style></head><body><div id="stage"><img id="inner"><img id="rail"></div></body></html>`, { waitUntil: 'load' });

      const port = serverRef.address().port;
      for (let i = 0; i < TOTAL; i++) {
        await page.evaluate(async (innerSrc, railSrc, z) => {
          const ie = document.getElementById('inner'), re = document.getElementById('rail');
          ie.style.transform = `scale(${z})`;
          ie.src = innerSrc; re.src = railSrc;
          await Promise.all([ie.decode(), re.decode()]);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        }, `http://127.0.0.1:${port}/r/frames_inner/f_${pad(i)}.png`, `http://127.0.0.1:${port}/r/frames_rail/f_${pad(i)}.png`, zooms[i] || 1);
        await page.screenshot({ path: path.join(DIR_COMP, `f_${pad(i)}.png`), clip: { x: 0, y: 0, width: cw, height: ch }, optimizeForSpeed: true });
        if (i % 30 === 0 || i === TOTAL - 1) process.stdout.write(`\r  compose ${i + 1}/${TOTAL}   `);
      }
      await page.close();
      process.stdout.write('\n');
    }

    console.log('muxing → ' + OUT);
    await run('ffmpeg', [
      '-y', '-loglevel', 'error', '-framerate', String(FPS),
      '-i', path.join(DIR_COMP, 'f_%05d.png'),
      '-vf', `scale=${OUT_W}:${OUT_H}:flags=lanczos`,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', OUT,
    ]);
    console.log('done →', OUT);
  } finally {
    await browser.close();
    serverRef.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
