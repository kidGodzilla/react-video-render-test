# incoming/ — drop zone

Drop a raw design export here as `incoming/<name>/` (the HTML entry + `.jsx`
files + `support.js`). A raw export has **none** of the capture hooks, so it
won't render yet.

Next, **normalize** it — open Claude Code at the repo root and run the normalize
runbook in [`../render/README.md`](../render/README.md#normalize-raw-incomingn--render-ready).
It uses the committed, already-normalized [`../examples/room-display-setup/`](../examples/room-display-setup)
as the worked example to mirror.

Done when the gate is green:

```sh
node render/gate.mjs incoming/<name>/manifest.json
```

Then render (from `render/`, after `npm install`):

```sh
cd render
node render.mjs        ../incoming/<name>/manifest.json   # fast preview
node render-2pass.mjs  ../incoming/<name>/manifest.json   # snap-free master (if scalingText)
```

Projects you drop here are gitignored (only this README is committed). The
committed reference lives in `examples/`.
