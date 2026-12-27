<div align="center">

# Civis

**Small decisions. Better cities.**

A 3D urban planning game set in real, OpenStreetMap-mapped neighbourhoods of Lahore.<br>
Place parks, drains and transit, design your own infrastructure part by part,<br>
and see the simulated effect of every decision.

<br>

![TypeScript](https://img.shields.io/badge/TypeScript-strict-2b3137?style=flat-square)
![React 19](https://img.shields.io/badge/interface-React_19-2b3137?style=flat-square)
![Three.js](https://img.shields.io/badge/3D-Three.js-2b3137?style=flat-square)
![Runs in the browser](https://img.shields.io/badge/runs-entirely_in_the_browser-2b3137?style=flat-square)
[![Map data: OpenStreetMap](https://img.shields.io/badge/map_data-OpenStreetMap_(ODbL)-2b3137?style=flat-square)](docs/data-licenses.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-2b3137?style=flat-square)](LICENSE)

[Overview](#overview) · [Capabilities](#capabilities) · [Interface](#interface) · [Challenges](#the-three-challenges) · [Real and simulated](#what-is-real-and-what-is-simulated) · [Architecture](#architecture) · [Getting started](#getting-started) · [Project status](#project-status) · [Team](#team)

</div>

<br>

<p align="center">
  <img src="docs/screenshots/hero.gif" alt="The camera sweeps around a 3D model of Gulberg, Lahore, late in a Clean Air game: tree-lined main roads, solar roofs and parks, with the six city scores, the turn and the budget along the top" width="100%">
</p>

<p align="center">
  <b>3 real Lahore neighbourhoods</b> · <b>3 challenges</b> at 3 difficulty levels, plus a sandbox ·
  <b>25 types of infrastructure</b> and your own designs · <b>6 explained scores</b>
</p>

> [!NOTE]
> Civis is an educational game, not an official planning tool. The streets and buildings come from OpenStreetMap.
> All environmental, traffic, flood and economic values are simulated assumptions, not measurements of these places.

## Overview

City planning is a series of trade-offs. A wider road moves more cars but attracts more traffic and seals more
ground. A park cools a street but uses up the budget for a drain. These links are hard to see from the pavement, and
harder still to try out.

Civis lets you try them. You take over a real part of Lahore with a limited budget and a limited number of turns. You
choose what to build and where, check the predicted effect before paying, and live with the upkeep, the side effects
and the occasional monsoon downpour. When the game ends, a city report shows what changed and why.

It runs entirely in the browser, on desktop and phones, and needs WebGL. There is no server, account, tracking or paid
API.

## Capabilities

| Capability | Description |
|---|---|
| **Real places in 3D** | Gulberg – Liberty Market, Lakshmi Chowk and Kalma Chowk, built from OpenStreetMap roads, buildings, parks and transit. Orbit from the air or drop to street view. |
| **Challenges and sandbox** | Clean Air, Floodproof and Gridlock, each at Beginner, Standard and Expert. Or build freely in the sandbox. |
| **25 types of infrastructure** | Transport, green space, renewable energy, water management, accessibility and public facilities. Each has a cost, upkeep, benefits and honest trade-offs. |
| **Preview before you pay** | The placement card shows the cost and the predicted change in each score, or explains why a spot does not work. |
| **Infrastructure Workshop** | Design your own bus station, community hub, park pavilion or stormwater station from 26 components, look at it in an exploded view, then build it in the city. |
| **Six explained scores** | Air quality, mobility, sustainability, flood resilience, accessibility and satisfaction, each with a breakdown of what drives it. |
| **Map overlays** | Simulated flood hotspots, the reach of what you built, where you can build, and the mapped transport network. |
| **Impact dashboard and city report** | Turn-by-turn charts, a before-and-after view of your city, achievements and a report card you can download. |
| **Saving** | Every change is saved in your browser. Undo and redo, and export or import a game as a file. |

## Interface

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/landing.png" alt="Landing page: the headline Reimagine Lahore, a Play Civis button and a live 3D model of Gulberg on a dark background" width="100%"></td>
    <td width="50%"><img src="docs/screenshots/scenarios.png" alt="Challenge selection: Clean Air, Floodproof and Gridlock, each over a 3D view of its own neighbourhood, with a difficulty choice and a Start button" width="100%"></td>
  </tr>
  <tr>
    <td><b>Start</b><br><sub>A live 3D model that moves through each neighbourhood as you scroll.</sub></td>
    <td><b>Choose a challenge</b><br><sub>Each one in its own neighbourhood. Goals, budget and assumptions open on request.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/impact.png" alt="Impact dashboard for a completed Clean Air game: air quality 51.6, up 16.9, mobility 74.8, up 12.7, and four more scores, each with its turn-by-turn chart" width="100%"></td>
    <td width="50%"><img src="docs/screenshots/report.png" alt="City report for a completed Clean Air game: one view of the city split into before and after by a slider" width="100%"></td>
  </tr>
  <tr>
    <td><b>Impact dashboard</b><br><sub>Each score, its trend and what drives it.</sub></td>
    <td><b>City report</b><br><sub>Your city before and after, the final score and a card to download.</sub></td>
  </tr>
</table>

### Building the city

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/build.gif" alt="Building an urban park in Gulberg: the Build menu opens, Urban park is chosen, the card predicts the change in each score, the park is built for 1,400 PC, the scores rise and the turn ends with a summary of income and upkeep" width="100%"></td>
    <td width="50%" align="center"><img src="docs/screenshots/overlays.gif" alt="Switching between the four map overlays in Lakshmi Chowk: simulated flood hotspots, intervention coverage, where you can build and the mapped transport network, each with its legend" width="100%"></td>
  </tr>
  <tr>
    <td><b>Place, preview, build</b><br><sub>See the predicted effect first, then pay in planning credits (PC) and end the turn.</sub></td>
    <td><b>Read the map</b><br><sub>Each overlay says whether it shows mapped, simulated or game data.</sub></td>
  </tr>
</table>

### The Infrastructure Workshop

<p align="center">
  <img src="docs/screenshots/workshop.gif" alt="Designing a bus station in the Workshop: brick walls, a cool roof, solar panels, an accessibility ramp and shade trees are added one by one, the cost and ratings update, and the finished station opens into a labelled exploded view" width="88%">
</p>
<p align="center"><sub><b>Design it part by part.</b> Each component changes the cost, capacity and ratings, and some do not go together: solar panels and a green roof compete for the same space.</sub></p>

### On a phone

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/phone-landing.png" alt="The Civis landing page on a phone" width="62%"></td>
    <td width="50%" align="center"><img src="docs/screenshots/phone-city.png" alt="The city on a phone with the flood overlay, and the game controls in a dock at the bottom" width="62%"></td>
  </tr>
</table>

## The three challenges

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/gulberg-clean-air.png" alt="Gulberg near the end of a Clean Air game, with trees along the main roads and solar roofs" width="100%"></td>
    <td width="33%"><img src="docs/screenshots/lakshmi-floodproof.png" alt="Lakshmi Chowk near the end of a Floodproof game, with two retention ponds" width="100%"></td>
    <td width="33%"><img src="docs/screenshots/kalma-gridlock.png" alt="Kalma Chowk near the end of a Gridlock game, seen above the crossing main roads" width="100%"></td>
  </tr>
  <tr>
    <td valign="top"><b>Clean Air</b><br><sub>Gulberg – Liberty Market, 1.2 km square. Cut simulated smog with trees, solar power and cleaner transport, within a spending limit.</sub></td>
    <td valign="top"><b>Floodproof</b><br><sub>Lakshmi Chowk, 1 km square. Get dense older streets through a hypothetical monsoon with drains, ponds and permeable ground.</sub></td>
    <td valign="top"><b>Gridlock</b><br><sub>Kalma Chowk, 1.5 km square. Shift trips to buses, bikes and walking, and design your own transit station.</sub></td>
  </tr>
</table>

Every challenge can be won. An automated player completes each one at every difficulty as part of the tests. Its
results at Standard difficulty:

| Challenge | Won on turn | Spent | Main change |
|---|---|---|---|
| Clean Air | 9 of 12 | 11,022 PC | Air quality 34.7 → 51.6 |
| Floodproof | 5 of 12 | 5,148 PC | Flood resilience 38.4 → 78.7 |
| Gridlock | 5 of 12 | 3,565 PC | Mobility 48.8 → 65.5 |

Targets, budgets and results for all levels are in [docs/scenarios.md](docs/scenarios.md).

## What is real and what is simulated

| | Source |
|---|---|
| Roads, building footprints, parks, railways, stops and transit routes | **Mapped.** OpenStreetMap, extract of 21 December 2026 |
| Building heights | **Mostly mapped in Gulberg** (90%), **mostly estimated** in Lakshmi Chowk and Kalma Chowk. The game draws estimated heights differently |
| Build sites, proposed road links and flood hotspots | **Fictional or simulated.** Created for the game and labelled that way |
| Air, traffic, flood, energy and mood scores, budgets and events | **Simulated.** Simple, documented rules ([docs/simulation-rules.md](docs/simulation-rules.md)) |
| Moving vehicles and weather | **Decorative.** Not live data |

OpenStreetMap does not yet have every building in Lahore. Mapped footprints cover 21% of the ground in the Gulberg
area, 10% in Lakshmi Chowk and 4% in Kalma Chowk. Missing buildings are left out, not invented. An optional layer can
fill the gaps with illustrative blocks; it is off by default and labelled "Illustrative, not mapped".

## Architecture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  Game                 React 19 · Three.js · Vite                 apps/web    │
│  Landing · Challenges · 3D city · Workshop · Impact · Report                 │
└───────────────────────────────────────┬──────────────────────────────────────┘
                                        │  public API (CivisEngine)
┌───────────────────────────────────────▼──────────────────────────────────────┐
│  Simulation engine    strict TypeScript, no UI code       packages/engine    │
│  placement · economy · workshop · six scores · objectives · undo · saves     │
└───────────────────────────────────────┬──────────────────────────────────────┘
                                        │  region files (JSON)
┌───────────────────────────────────────▼──────────────────────────────────────┐
│  Map data             three regions of Lahore, ODbL           data/lahore    │
└───────────────────────────────────────▲──────────────────────────────────────┘
                                        │  npm run data:prepare
┌───────────────────────────────────────┴──────────────────────────────────────┐
│  Data pipeline        Python · TypeScript                         scripts    │
│  OpenStreetMap extract → clip → project → clean → road network → checks      │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Key design decisions**

- **The engine knows nothing about the interface.** It can be tested, scripted and reused without a browser.
- **The same decisions give the same city.** The simulation is deterministic, and random events come from a seed.
- **Every score can be explained.** Each one is broken down into the parts and the items that cause it.
- **Roads connect only where the map says so.** Flyovers and underpasses do not join the streets they cross.
- **Map accuracy is tested.** The projection is checked against PROJ, and landmark positions against Wikidata.

More in [docs/architecture.md](docs/architecture.md).

## Getting started

You need [Node.js](https://nodejs.org/) 20.19 or later.

```sh
git clone https://github.com/Hijab-Qaiser/Civis.git
cd Civis
npm install
npm run dev          # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run build` | Production build in `apps/web/dist` |
| `npm run preview` | Serves that build locally |
| `npm run typecheck` | Checks the types everywhere |
| `npm test` | Engine and interface tests (on Windows, run from PowerShell or cmd) |
| `npm run e2e` | Plays the game in a real browser (first run `npx playwright install chromium`) |
| `npm run e2e:hosting` | Checks the production build on a plain static host (run `npm run build` first) |

The build is a folder of plain files that works on any static host. See [docs/deployment.md](docs/deployment.md).

### Documentation

| Document | Contents |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Structure and design rules |
| [docs/engine-contract.md](docs/engine-contract.md) | The engine's public API, with examples and error codes |
| [docs/frontend-integration.md](docs/frontend-integration.md) | How the interface uses the engine and the map data |
| [docs/simulation-rules.md](docs/simulation-rules.md) | Every formula and constant |
| [docs/scenarios.md](docs/scenarios.md) | Challenge guide and balance evidence |
| [docs/catalog.md](docs/catalog.md) | Infrastructure catalog and Workshop guide |
| [docs/geographic-data.md](docs/geographic-data.md) | Map data pipeline, regions and accuracy checks |
| [docs/data-licenses.md](docs/data-licenses.md) | Licences and attribution duties |
| [docs/testing.md](docs/testing.md) | How to run and extend the tests |
| [docs/deployment.md](docs/deployment.md) | Building and putting the game online |

## Project status

Checked on 27 December 2026, on Windows 11.

| Item | Status |
|---|---|
| Engine and interface tests (`npm test`) | 295 tests pass, including every challenge won at every difficulty |
| Type checking (`npm run typecheck`) | passes |
| Full games in a real browser (`npm run e2e`) | 25 tests pass in Chromium. They build, save, reload and win all three challenges |
| Accessibility | automated axe checks for WCAG 2.2 A and AA pass on every screen, at desktop and phone size |
| Production build on a plain static host (`npm run e2e:hosting`) | passes, in a sub-path and under a strict Content-Security-Policy |

### Known limitations

- The scores come from simplified educational rules. They cannot predict what would happen in the real city.
- OpenStreetMap coverage is uneven, most building heights outside Gulberg are estimates, and the ground is flat.
- Performance on real phones has not been measured yet; phone layouts are tested in an emulated phone browser.
- Automated browser tests use Chromium only. Screen readers have not been tested by hand.
- Saved games stay in one browser. To move a game to another device, export it and import it there.

## Development

### Repository layout

```
Civis/
├── apps/web/          The game: React, Three.js and React Three Fiber
├── packages/engine/   @civis/engine: the simulation, its tests and an example
├── data/lahore/       Map data for the three regions (ODbL)
├── scripts/           Map data pipeline, site generator and sample generator
└── docs/              Guides, and the pictures on this page
```

### README media

The pictures on this page are captured from the running game. The GIFs are recorded through its real controls; the
only thing added is a pointer that follows the mouse. The hero, overlay and dashboard pictures use games played by the
automated player. To record the GIFs again (needs Python, and ffmpeg on `PATH` or `pip install imageio-ffmpeg`):

```sh
cd apps/web
npx playwright test --config playwright.media.config.ts
python tools/encode-media.py
```

## Acknowledgements and license

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), including the maps shown in the
pictures above. The extract was provided by [Geofabrik](https://download.geofabrik.de/).

Built with [React](https://react.dev/), [Three.js](https://threejs.org/),
[React Three Fiber](https://r3f.docs.pmnd.rs/), [Zustand](https://zustand.docs.pmnd.rs/),
[Tailwind CSS](https://tailwindcss.com/), [Vite](https://vite.dev/), [Proj4js](http://proj4js.org/) and
[Lucide](https://lucide.dev/). Typeface: Instrument Sans, served through [Fontsource](https://fontsource.org/).

- **Source code:** [MIT License](LICENSE).
- **Map data** in `data/lahore/` and the site files derived from it in `packages/engine/src/scenarios/sites/`:
  [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). See
  [docs/data-licenses.md](docs/data-licenses.md).

## Team

<div align="center">

**Hijab Qaiser**<br>
<sub>Design and development · simulation engine, map data and 3D game</sub>

<br>

Built for the **Embarko 2026 student challenge**<br>
<sub>for anyone who has looked at a Lahore street and wondered what they would change.</sub>

</div>
