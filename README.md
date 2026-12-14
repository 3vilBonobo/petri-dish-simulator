# Petri Dish Simulator

Grow an artificial amoeba culture in an interactive WebGPU Petri dish. Cells move toward nearby nutrients, consume them, grow, and divide when they have enough energy. Unfed cells eventually fade.

## Grow a culture

- Select **Add cells** and click or tap inside the dish to place a starter.
- Select **Feed** and place a patch of nutrients near a cell. Try feeding one area of the dish and watching how it develops.
- Use **Pause** or choose **1×**, **4×**, or **16×** simulation speed.
- Scroll or pinch to zoom, drag to pan, and choose **Fit dish** to return to the overview.
- Choose **Clean view** to hide the toolbar. **Show controls** or **Esc** restores it.

With the dish focused, use the arrow keys to pan, **+** and **−** to zoom, **0** to fit the dish, and **Enter** to apply the selected tool at the center.

## Run locally

Use Node.js and a browser with WebGPU enabled. The project needs no package install or build step.

```sh
node serve.mjs
```

Open [the local simulator](http://localhost:4173/). Add `?seed=27` to choose a reproducible starting seed or `?profile` to collect a 30-second frame-timing sample in `window.studyProfile`.

## How it works

The JavaScript simulation updates on a fixed timestep. Each cell senses nearby food, spends energy over time, and grows or divides according to its energy and size. WebGPU renders the glass dish, suspended debris, membranes, and internal structures using procedural WGSL shaders.

## GitHub Pages

The publishing source is the root of `master`. GitHub Pages serves the static HTML and JavaScript files directly. The local Node.js server is only for development.
