# react-video-render-test

Render a Claude-designed, time-driven React animation to an mp4 — headless and
deterministic (every frame is a pure function of time, so it's frame-stepping,
not screen recording).

Layout: render tooling in `render/`, a committed reference project in
`examples/room-display-setup/`, and `incoming/` where you drop new exports. Every
project carries its own `manifest.json` — you pass that path to the tools.
**You run everything from `render/`.**

## Quick start — render the example

```sh
cd render
npm install                 # once — pulls puppeteer-core (uses your system Chrome)
M=../examples/room-display-setup/manifest.json

node gate.mjs   $M          # 1. verify it's renderable (~10s)
node render.mjs $M          # 2a. fast preview  → out_room-display-setup.mp4
FPS=60 SCALE=3 OUT=master.mp4 node render-2pass.mjs $M   # 2b. clean master → master.mp4
```

That's the whole loop: **gate → render**. Watch the mp4 in any player. To render
your own animation instead, see *Adding a new project* below.

Needs: Node, ffmpeg, Google Chrome, and network at render time (React/Babel come
from unpkg, fonts from Google).

## Which renderer?

- **`render.mjs`** — fast single-pass preview. Use while iterating.
- **`render-2pass.mjs`** — the master. Use this for anything you'll actually ship,
  because this comp continuously scales text (the gate warns about it), and only
  the two-pass path renders that without sub-pixel text snapping.

If `gate.mjs` prints `scalingText:true`, reach for `render-2pass.mjs`.

## Knobs (env vars)

| var | meaning | default |
|---|---|---|
| `FPS` | frame rate | manifest fast/slow preset |
| `SCALE` | capture density (rasterize at comp × SCALE, then downsample — higher = crisper) | 2 (fast) / 3 (master) |
| `OUT` | output filename | `out_<name>.mp4` |
| `OUT_W`,`OUT_H` | output resolution | 1920×1080 |

## How it works (the 30-second mental model)

The scene holds `time` in state and exposes a seek hook under `?capture`. The
renderer freezes playback, sets `time = i/fps`, waits for a paint, screenshots,
repeats — then ffmpeg muxes the PNGs. Because we own the clock, render speed
never affects fidelity. Each project's `manifest.json` configures the rest.

## Hard-won gotchas (so future-you doesn't re-learn them)

- **The "1px text jitter" was in the *source*, not the renderer.** Continuously
  scaling live text makes the browser re-fit glyph baselines every frame. It's in
  the live web player too — frame-stepping just makes it visible. Don't go hunting
  the export pipeline for it.
- **You can't fix that snap by rendering bigger.** Supersampling shrinks it but
  never zeroes it. `render-2pass.mjs` fixes it structurally (scales a *bitmap* of
  frozen text, not live text).
- **Headless screenshots ignore GPU compositing.** `will-change`/`transform:
  translateZ(0)` do nothing for the export. Don't bother.
- **Gate first.** It catches nondeterminism (`Date.now`/`Math.random`), missing
  fonts, and scaling-text in 10s — far cheaper than discovering them in a
  10-minute master render.
- **720p looked "blurry" only because an early version downscaled back to 720p.**
  The comp is vector; render at `SCALE≥2` and keep the output at 1080p.

## Adding a new project

Drop the raw export in `incoming/<name>/` (see [`incoming/README.md`](incoming/README.md)).
It won't render yet — a raw export has none of the capture hooks. **Normalize it
first:** open Claude Code in the repo root and run the normalize runbook in
[`render/README.md`](render/README.md#normalize-raw-incomingn--render-ready). It
mirrors the committed, already-normalized `examples/room-display-setup/` onto the
new export and writes its `manifest.json`. Done when
`node render/gate.mjs incoming/<name>/manifest.json` is green — then render it the
same way as the example above.

## Deeper docs

`render/README.md` — the full pipeline (normalize runbook, manifest contract, gate
internals, two-pass compositing). Forensic tools from the snap investigation live
in `render/diagnostics/` (local-only, gitignored).
