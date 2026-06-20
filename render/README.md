# React-animation → video render pipeline

Deterministic, headless export of a time-driven React animation to mp4. Every
frame is a pure function of one scalar (time), so this is frame-stepping, not
screen recording: we own the clock, seek, paint, screenshot — nothing drops.

## Pipeline

```
design ─▶ incoming/<name>/ ─▶ normalize ─▶ gate ─▶ render (fast | slow)
         (raw export)        (Claude Code) (~10s)   manifest-driven
```

- **incoming/`<name>`/** — where you drop a raw export (gitignored; see `incoming/README.md`).
- **normalize** — make the export satisfy the capture contract (inject the seek
  bridge + capture render branch, strip nondeterminism) and write its `manifest.json`.
- **gate** — `node gate.mjs <manifest>` proves the project is renderable *before* you
  spend minutes on it.
- **render** — `render.mjs` (fast preview) or `render-2pass.mjs` (snap-free master).

Every project — the committed reference in `examples/room-display-setup/` and each
drop in `incoming/` — carries its own `manifest.json`; you pass that path to every
tool. `examples/room-display-setup/` is a fully normalized project: run it cold to
confirm the tooling works, and use it as the worked example when normalizing.

## Normalize (raw `incoming/N` → render-ready)

A raw design export has **none** of the capture contract. Normalizing is mostly
mechanical because `examples/room-display-setup/` is the same kind of project
already normalized — use it as the worked example. Open a Claude Code session in
the repo root and paste this, swapping in the new folder:

> Normalize the raw animation export in `incoming/<name>/` so it passes
> `render/gate.mjs`, without changing how it looks in live playback. It's a
> time-driven React animation: a `Stage` component (in `animations.jsx`) holds
> `time` in state and drives it with requestAnimationFrame. **`examples/room-display-setup/`
> is a project already normalized — use it as the reference for the
> instrumentation pattern, but PORT the hooks onto the new design; do not copy whole
> files.** The new export differs in scene content, and may have added inert GPU
> hints (`translateZ(0)` / `will-change` / `backface-visibility`) — keep those
> untouched (they do nothing for the export but don't hurt) and just thread the
> capture hooks through. Steps:
>
> 1. **Survey.** Read the entry `*.dc.html` (note comp width/height/duration from
>    `renderVals`), find the `Stage` component (the one with `time` state + the rAF
>    loop), and the scene root in `scenes.jsx`.
> 2. **Capture bridge** — in `Stage`, gated behind `?capture` so live playback is
>    untouched: detect `?capture`; start paused and don't run the rAF loop; in an
>    effect expose `window.__cap = { seek(seconds), duration }` and set
>    `window.__capReady = true`; add a render branch that draws the comp at natural
>    width×height at 0,0 with no playback bar and no auto-scaling. Match
>    `examples/room-display-setup/animations.jsx`.
> 3. **Determinism.** Grep the scene for `Date.now`, `Math.random`,
>    `performance.now`, `new Date(`, and interval/timeout-driven visuals. Anything
>    that makes a frame depend on wall-clock instead of `t` must be removed or gated
>    out of capture. (`Math.sin(t*…)` is fine — it's a function of `t`.)
> 4. **Scaling text → two-pass split.** Find *every* `transform: scale(...)` that
>    wraps text. Split only the **persistent** one — the slow push-in that runs most
>    of the timeline (here, the outer tablet zoom). Brief entry/transition scales
>    (e.g. a tablet sliding+scaling in over ~1s) can be left as-is — they're masked
>    by motion; freezing them would change the animation. Note that choice in a
>    comment. For the persistent zoom: read `?layer`; for `inner`, render the zooming
>    subtree with that scale **frozen to 1** (leave any other transforms/GPU hints on
>    the element) and expose the live zoom as `window.__zoomReal`; for `rail`, render
>    only the static overlay and make the Stage background transparent; default (no
>    layer) unchanged. Mirror the pattern in `examples/room-display-setup/scenes.jsx`
>    + the rail-bg handling in its `animations.jsx`. Confirm the overlay is a
>    **sibling** of the zoom wrapper, not nested — the split needs that. Set the
>    manifest `twoPass.origin` to the persistent zoom's `transform-origin`.
> 5. **Manifest.** Copy `examples/room-display-setup/manifest.json` into the project
>    (`incoming/<name>/manifest.json`, `root: "."`), fill `comp`/`duration`/`output`/`fps`,
>    set `scalingText`, and (if step 4 applied) the `twoPass` block — `origin` must
>    equal the source's `transform-origin`.
> 6. **Verify.** Run `node render/gate.mjs <path-to-manifest>` and fix until all
>    checks pass. Report what you changed and the judgment calls (which component was
>    the `Stage`, where the zoom/overlay boundary is).

**Mechanical vs judgment:** steps 2–3 and 5 are mechanical (copy the patterns).
Step 1 (identifying the `Stage`) and step 4 (finding the zoom-wrapper / static-overlay
boundary) are the judgment calls — that's where a human glance is worth it before
trusting the gate. If the gate's hostility lint reports no animated `scale()` over
text, skip step 4 and the `twoPass` block entirely; the fast renderer is clean.

## The manifest (the contract)

`manifest.json` is what makes a project renderable and de-hardcodes the renderer.
Schema in `manifest.schema.json`. Key fields: `comp` size, `output` size, `fps`
presets, the `capture` globals (`seekGlobal`/`readyFlag`), and the optional
`twoPass` block (zoom `origin`, `zoomGlobal`, `layers`) for the snap-free path.
The capture contract a normalized project must meet:

- loads with `?capture` and exposes `window[seekGlobal] = { seek(seconds), duration }`
- sets `window[readyFlag] = true` once mounted and seekable
- in capture mode renders the comp at natural size at 0,0 with no chrome
- is a **pure function of t** — no `Date.now`/`Math.random`/wall-clock, no
  rAF-driven content (rAF only drives live playback)

## Gate

```sh
node gate.mjs <manifest.json>     # e.g. ../examples/room-display-setup/manifest.json
```

Four checks: **contract** (load, fonts, seek+grab), **determinism** (render one
frame twice → identical within GPU tolerance; catches RNG/clock leaks),
**manifest** sanity, and a static **hostility lint** (flags animated `scale()`
over text, `Date.now`, etc.). Exits non-zero on failure — wire it before promote.

## Render

```sh
M=../examples/room-display-setup/manifest.json   # the project to render
node gate.mjs        $M                           # verify first
node render.mjs      $M                           # fast preview (fast-tier fps)
FPS=60 SCALE=3 OUT=master.mp4 node render-2pass.mjs $M   # snap-free master
```

Env overrides: `FPS`, `SCALE` (capture density; capture = comp × SCALE,
downsampled to output), `OUT_W`/`OUT_H`, `OUT`, `CHROME`. The comp is vector DOM,
so we rasterize at `SCALE`× and lanczos-downsample — that oversampling is what
makes text crisp; rendering at output size and upscaling does not.

### Why two passes (snap-free)

Continuously scaling live text makes the browser re-fit glyph baselines every
frame, which reads as a 1px snap (present in live playback too — frame-stepping
just makes it visible). Supersampling shrinks it but never zeroes it. So:

- **pass 1 (`?layer=inner`)** renders the zooming content with the zoom *frozen* —
  text rasterizes once and sits on identical pixels every frame (`check-pinned.mjs`
  verifies byte-identical crops).
- **pass 2 (`?layer=rail`)** renders the static overlay on a transparent backdrop.
- **compose** re-applies the real per-frame zoom (`zoomGlobal`) as a CSS
  `transform: scale()` on the *bitmap* — sub-pixel smooth for the whole element,
  no glyphs to re-fit. ffmpeg's integer `crop` can't do sub-pixel translation,
  which is why compose runs in the browser. (`measure-comp2.mjs` confirms ≤0.03
  output-px/frame motion, no ±1px jumps.)

## Files

- `lib.mjs` — shared: manifest loader/arg, static server, browser launch, capture helpers.
- `gate.mjs` — stage-3 verifier.
- `render.mjs` / `render-2pass.mjs` — fast / master renderers (each takes a manifest path).
- `manifest.schema.json` — the manifest contract (projects carry their own `manifest.json`).
- `diagnostics/` — local-only forensic tools from the snap investigation
  (gitignored; project-specific hardcoded crops/frames). Not committed; delete anytime.

## Requirements

Node, ffmpeg, and Google Chrome. Network at render time (React/Babel from unpkg,
Google Fonts) — vendor them locally for offline. No audio track; video-only.
