# ImpactCast: AI impact-based weather advisories for Pakistan

[![Live demo](https://img.shields.io/badge/Live%20demo-GitHub%20Pages-0b6e6e?style=for-the-badge)](https://abdullah0915.github.io/ImpactCast-AI-Weather-Advisory/) ![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge) ![Vanilla JS](https://img.shields.io/badge/Vanilla%20JS-no%20build%20step-f7df1e?style=for-the-badge&logo=javascript&logoColor=black) ![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen?style=for-the-badge)

**ImpactCast** is an AI-based data science tool that turns weather forecasts into **personalised, actionable advice**. A normal forecast tells you *"9 mm of rain at 8 am"*. ImpactCast instead tells a motorbike commuter in Lahore *"Leave at 07:30 and avoid the Canal Road underpass"*, tells a farmer in Multan to *"Move spraying to tomorrow at 06:00"*, and writes that advice in **English and Urdu**.

It follows the WMO approach to impact-based forecasting: **risk = hazard × exposure × vulnerability → action**.

![ImpactCast advisor](docs/screenshots/advisor.jpg)

> Pure HTML, CSS and JavaScript (ES modules). There are **no frameworks, no build step and no runtime dependencies**. Live data comes from the free Open-Meteo APIs, so no API key is needed.

---

## What it does

| | |
|---|---|
| **5 user segments** | Urban commuter (motorbike / car / bus), logistics fleet, farmer, construction site, outdoor event. Each has its own impact thresholds |
| **7 hazards, hourly, 72 h** | Heavy rain, thunderstorm, strong gusts, extreme heat (feels-like), cold/frost, dense fog, smog (PM2.5) |
| **Impact engine** | Thresholds give a severity, vulnerability adjustments apply (flood-prone underpass, asthma, fog-prone motorway…), then a WMO-style risk matrix and exposure windows. The result is Green / Yellow / Orange / Red |
| **Decision optimiser** | A cost–loss model ranks alternative plans (leave earlier or later, another route, ride-hail, spray tomorrow, start the shift early, book a marquee) by **expected cost in Rs** |
| **AI advisory writer** | A built-in NLG writes English + Urdu (Nastaliq) alerts. An optional LLM (Ollama/Gemma, OpenAI, Gemini, Groq — any OpenAI-compatible API) can rewrite them, but **guardrails** reject any answer that changes the engine's verdict |
| **AI profile parser** | Type *"I ride my motorbike in Lahore at 8:30 through the Canal Road underpass, I have asthma"* and the form fills itself |
| **ML Model Lab** | Trains a ridge-regression **MOS bias correction** for the temperature forecast in the browser, with a chronological train/test split. The corrected forecast can feed the advisor |
| **Live + scenario data** | Live Open-Meteo forecasts (ECMWF IFS 0.25° + CAMS air quality), or a seeded **synthetic scenario generator** (smog, monsoon, heatwave, dust storm) for what-if testing. The header always says which one you are looking at |
| **Explainability** | Hover the impact timeline for per-hour details. *Inspect AI* shows the engine decision, the exact prompt, the guardrail checks and the output |

### Real-data benchmark (Model Lab)
Lahore, ECMWF IFS 0.25° past forecasts vs ERA5 reanalysis, hourly 2 m temperature, Jan–Nov 2025, trained on Jan–Aug and tested on Sep–Nov:
**MAE 1.10 °C → 0.92 °C (−17 %)** with the 13-feature ridge MOS in `src/ml/mos.js`.
Run it yourself in the Model Lab with *Training data → Open-Meteo archive*.

## Screenshots

| | |
|---|---|
| ![Farmer, monsoon scenario](docs/screenshots/farmer-monsoon.jpg) | ![Model Lab](docs/screenshots/model-lab.jpg) |
| ![AI inspector](docs/screenshots/ai-inspector.jpg) | ![Method](docs/screenshots/method.jpg) |

---

## Getting started

### Requirements
- A modern browser (Chrome, Edge, Firefox, Safari)
- **Node.js 18+** (only for the bundled dev server and tests), *or* Python 3

### Run locally

```bash
git clone https://github.com/Abdullah0915/ImpactCast-AI-Weather-Advisory.git
cd ImpactCast-AI-Weather-Advisory
npm start            # → http://localhost:5174
```

There is nothing to install: `npm start` runs a zero-dependency static server (`scripts/serve.mjs`). Alternatives: `python -m http.server 5174` or `npx serve .`.

> Open it through a local server rather than by double-clicking `index.html`: browsers block ES-module imports from `file://`.

### Run the tests

```bash
npm test
```

- `tests/engine.test.mjs`: runs 350 city × scenario × segment × day evaluations. It checks that the series are finite and deterministic, that the recommendation never costs more than keeping the plan, that every built-in advisory passes the LLM guardrails, that guardrails catch a downgraded risk, and that the natural-language parser works
- `tests/mos.test.mjs`: checks that ridge regression recovers known coefficients exactly, and that the MOS cuts test-set error by more than 10 %

### Connect an LLM (optional)
Open **Settings**, tick *Use an LLM*, pick a preset (e.g. **Ollama (local)** with `gemma3:4b`) and press *Test connection*. For local Ollama, start it with `OLLAMA_ORIGINS=* ollama serve` so the browser may call it. Keys are kept only in your browser's `localStorage`.

### Quick start on Windows
Download or clone the repo and double-click **`START.bat`**. It serves the app with Node.js (or Python if Node is not installed) and opens **http://localhost:5174** in your browser.

### Deploy (GitHub Pages)
**Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`**. The site is fully static and is served at `https://abdullah0915.github.io/ImpactCast-AI-Weather-Advisory/`.

---

## How it works

```
Open-Meteo forecast ─┐                                         ┌─ built-in NLG (EN + اردو)
(or scenario data)   ├─► ML bias correction ─► hazards per hour ┤
CAMS PM2.5 ──────────┘        (MOS, ridge)          │           └─ optional LLM ─► guardrails
                                                    ▼
          profile ─► exposure windows + vulnerability ─► risk matrix ─► cost–loss ranking of options
```

1. **Hazards**: every hourly value is compared with the segment's minor / significant / severe thresholds. For example, rain on a motorbike is 0.5 / 3 / 8 mm/h, while gusts for pesticide spraying are 15 / 22 / 30 km/h.
2. **Vulnerability**: profile facts raise severity one step (flood-prone underpass → rain, asthma → smog, M-2/M-3 corridor → fog).
3. **Likelihood**: rain and thunder use the forecast probability; other hazards use lead time.
4. **Risk**: an impact × likelihood matrix → Green / Yellow / Orange / Red, counted only inside the user's exposure windows.
5. **Decision**: `EC = loss × [1 − Π(1 − p·damage(severity))] + cost of changing plan`. The cheapest option wins, but the plan is kept unless switching saves a meaningful amount.
6. **Writing**: the NLG or the LLM phrases the decision. Guardrails check that the risk level and recommendation are unchanged, the length is under 70 words and the Urdu is in Urdu script.

See **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for module-by-module details and how to add a segment or hazard.

## Project structure

```
impactcast/
├── index.html                # App shell
├── styles/main.css           # Design tokens (light/dark), layout, components
├── assets/fonts/             # Inter, JetBrains Mono, Noto Nastaliq Urdu (OFL)
├── src/
│   ├── main.js               # Router (#advisor, #lab, #method, #settings), theme
│   ├── state.js              # App state, live-or-scenario data loading
│   ├── data/
│   │   ├── cities.js         # 7 pilot cities, climate + hotspots
│   │   ├── openmeteo.js      # Live forecast, air quality, historical forecast + ERA5
│   │   └── scenarios.js      # Seeded synthetic scenario generator
│   ├── engine/
│   │   ├── profiles.js       # Segments: fields, thresholds, vulnerability, options
│   │   └── engine.js         # Hazards → risk matrix → cost–loss decision
│   ├── ai/
│   │   ├── nlg.js            # Built-in English + Urdu advisory writer
│   │   ├── llm.js            # OpenAI-compatible LLM client, prompt, guardrails
│   │   └── parser.js         # Natural-language profile parser
│   ├── ml/mos.js             # Ridge-regression MOS bias correction
│   ├── ui/                   # SVG charts, Pakistan map, DOM helpers
│   └── pages/                # Advisor, Model Lab, Method, Settings
├── tests/                    # Node tests (no browser needed)
├── scripts/serve.mjs         # Zero-dependency dev server
└── docs/                     # ARCHITECTURE.md, screenshots
```

## Data sources & limits
- **Forecasts**: [Open-Meteo](https://open-meteo.com/) Forecast API (ECMWF IFS 0.25°, pinned rather than "best match", which falls back to coarse global models over Pakistan) and Air-Quality API (CAMS).
- **Training**: Open-Meteo Historical Forecast API vs ERA5 reanalysis (Archive API).
- **Map**: Natural Earth 1:50m via `world-atlas` (public domain), pre-projected.
- Scenario data is **synthetic** and always labelled as such. Thresholds are expert starting points, not yet calibrated against Pakistani impact records. Official **PMD / NDMA** warnings always take precedence.

## Tech stack
Vanilla JavaScript (ES2022 modules) · SVG (hand-rolled charts) · CSS custom properties · Web Fetch API · no frameworks, no bundler.

## License
[MIT](LICENSE)
