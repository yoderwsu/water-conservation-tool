# Conserved Water Ledger

An interactive what-if tool for *The Fate of Conserved Water* (Jonathan Yoder, Washington State University; manuscript in draft). Pick a conservation practice, its hydrologic setting, and where the freed water goes. The tool reports the withdrawal decrease the way a program would, then shows what the basin receives and when.

All numbers in the examples are illustrative, not estimates.

**Live tool:** https://yoderwsu.github.io/water-conservation-tool/ (GitHub Pages, served from `main`).

## What it shows

- **Summary:** the withdrawal decrease $F$, the change in basin depletion $\Delta D$, the efficacy ratio $\varphi = -\Delta D / F$, the change in observed withdrawal, the practice code (for example `C·local reuse`), its split into depletion and return-flow decreases, and the sign condition for local reuse.
- **Before-and-after Sankey:** where each unit of the diversion goes before and after the practice, with totals for water left in the river, return flow, and water consumed or lost. It matches Figure 2 of the manuscript.
- **Monthly flow change** at two nodes: below the diversion and above the returns, and below all returns.
- **Three states of the use:** state 0 (before), state τ (practice in place, freed water unused), state 1 (after disposition).

## Run it

No build step and no dependencies. Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

## Publish it

GitHub Pages serves the repository root of `main` as a static site, so every push to `main` updates the live tool within a minute or two. To set it up once: on GitHub, open **Settings → Pages**, set **Source** to **Deploy from a branch**, choose **main** and **/ (root)**, and save. The empty `.nojekyll` file tells Pages to serve the files as they are.

## Test it

Node 18 or later:

```bash
npm test
```

The tests pin the paper's scenario table (`tab:scenarios`) and check the identities of Equations (5)–(7) for every example. If a test fails after a model change, the manuscript may need the same change.

## Layout

| Path | Role |
| --- | --- |
| `src/model.js` | Model core: pure functions for Equations (1)–(7). Runs in the browser (`WaterModel`) and in Node. |
| `src/presets.js` | Sectors (irrigation, municipal) and example scenarios. |
| `src/app.js` | User interface: controls and drawing. |
| `index.html` | Page markup and styles. |
| `types.html` | Plain-language definitions of the ledger's terms, practice types (A to D), and dispositions. Terms in the ledger link to their entries. |
| `test/model.test.js` | Tests (`node --test`). |
| `scripts/render-math.js` | Typesets the equations in `index.html` as MathML (`npm run render:math`, after `npm install`). The output is committed, so the page loads no math library. |
| `scripts/build-artifact.js` | Builds `dist/artifact.html` for publishing as a claude.ai Artifact. |
| `docs/ROADMAP.md` | Architecture and next steps. |

## Model assumptions (v0.1)

One use and one diversion; locally reused, transferred, and banked water pass through the same diversion. Locally reused water uses the post-practice technology. The transferee depletes $d_t$ and returns the rest on the quick path. Banked water loses $d_b$ and returns the rest through the aquifer. Timing is a steady annual cycle with an exponential lag for slow returns. See `docs/ROADMAP.md` for what comes next.
