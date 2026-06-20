// render.mjs — fast single-pass preview (manifest-driven).
//
// Rasterizes the live scene each frame and downsamples. Quick, good for review.
// If the manifest declares scalingText:true, expect sub-pixel text snap under the
// zoom — use render-2pass.mjs for a clean master.
//
//   node render.mjs                         # manifest defaults (fast tier)
//   FPS=60 SCALE=3 OUT=preview.mp4 node render.mjs
//   node render.mjs ./manifest.json

import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { loadManifest, manifestArg, startServer, launch, openPage, seek, duration, run, pad, HERE } from './lib.mjs';

const M = loadManifest(manifestArg('render/render.mjs'));
const W = M.comp.width, H = M.comp.height;
const { seekGlobal, readyFlag } = M.capture;
const FPS = Number(process.env.FPS || M.fps.fast);
const SCALE = Number(process.env.SCALE || 2);
const OUT_W = Number(process.env.OUT_W || M.output.width);
const OUT_H = Number(process.env.OUT_H || M.output.height);
const OUT = path.resolve(HERE, process.env.OUT || `out_${M.name}.mp4`);
const DIR = path.join(HERE, 'frames');

async function main() {
  await rm(DIR, { recursive: true, force: true });
  await mkdir(DIR, { recursive: true });
  const server = await startServer({ projectRoot: M.__root, extraRoot: HERE });
  const url = `http://127.0.0.1:${server.address().port}/${encodeURIComponent(M.__entry)}?capture=1`;
  const browser = await launch({ width: W, height: H, deviceScaleFactor: SCALE });

  try {
    const page = await openPage(browser, url, { readyFlag });
    const total = Math.round((await duration(page, seekGlobal)) * FPS);
    if (M.scalingText) console.log('note: scalingText:true — preview will show sub-pixel snap; use render-2pass.mjs for the master');
    console.log(`${M.name} · ${total} frames · ${FPS}fps · capture ${W * SCALE}x${H * SCALE} → output ${OUT_W}x${OUT_H}`);

    for (let i = 0; i < total; i++) {
      await seek(page, i / FPS, { seekGlobal });
      await page.screenshot({ path: path.join(DIR, `f_${pad(i)}.png`), clip: { x: 0, y: 0, width: W, height: H }, optimizeForSpeed: true });
      if (i % 30 === 0 || i === total - 1) process.stdout.write(`\r  frame ${i + 1}/${total}   `);
    }
    process.stdout.write('\n');

    console.log('muxing → ' + OUT);
    await run('ffmpeg', [
      '-y', '-loglevel', 'error', '-framerate', String(FPS),
      '-i', path.join(DIR, 'f_%05d.png'),
      '-vf', `scale=${OUT_W}:${OUT_H}:flags=lanczos`,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', OUT,
    ]);
    console.log('done →', OUT);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
