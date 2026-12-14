# Petri Dish Simulator

Grow fourteen specimen types across Protists, Algae, Fungi, and Microfauna in interactive WebGPU Petri dishes. Each specimen has a separate dish that keeps its state while you switch. Each organism moves, gains energy, and divides in its own way.

## Grow a culture

- Choose a specimen to switch dishes, then use **Add cells** to place more starters of that species.
- Select **Feed** and place nutrients near amoebas, Paramecium, Stentor, or Vorticella. Use **Disturb** near an anchored ciliate to see it contract. Toggle **Lamp** to control light for Euglena, Navicula, and Chlamydomonas.
- Use **Pause** or choose **1×**, **4×**, or **16×** simulation speed.
- Scroll or pinch to zoom, drag to pan, and choose **Fit dish** to return to the overview.
- Choose **Clean view** to hide the toolbar. **Show controls** or **Esc** restores it.

With the dish focused, use the arrow keys to pan, **+** and **−** to zoom, **0** to fit the dish, and **Enter** to apply the selected tool at the center.

## What to watch

- **Navicula** glides and reverses along the substrate. Under magnification, look for the ribs and central slit in the silica shell.
- **Chlamydomonas** swims with two flagella. Under the lamp, a mature cell releases four daughters in this simulation.
- **Dictyostelium** crawls and feeds before gathering as food runs low. The dish models the aggregation stage.
- **Budding yeast** grows a small daughter on the side of a stationary parent.
- **Neurospora** extends and branches at the tips. Place nutrients near the colony edge to see it spread.


- **Water bear** walks over moss with four pairs of legs. Use **Feed** to place algae near it and watch for a clutch left in its shed cuticle. The eggs hatch into smaller animals on compressed simulation time.


- **Bdelloid rotifer** opens its paired ciliated crown near food. **Volvox** rolls through the water and releases daughter colonies under the lamp. The **foraminifer** draws particles inward along its threads and adds chambers as it grows.

## Run locally

Use Node.js and a browser with WebGPU enabled. The project needs no package install or build step.

```sh
node serve.mjs
```

Open [the local simulator](http://localhost:4173/). Add `?seed=27` to choose a reproducible starting seed or `?profile` to collect a 30-second frame-timing sample in `window.studyProfile`.

## How it works

The JavaScript simulation updates on a fixed timestep. Amoebas crawl and engulf prey, Paramecium swims and sweeps food into an oral groove, and Euglena swims with an anterior flagellum and gains energy under the lamp. The simulator compresses growth and division into observable time spans. WebGPU renders the glass dish, suspended debris, membranes, and internal structures using procedural WGSL shaders.

## GitHub Pages

The publishing source is the root of `master`. GitHub Pages serves the static HTML and JavaScript files directly. The local Node.js server is only for development.
