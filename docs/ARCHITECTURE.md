# ImpactCast architecture

## Design rules
1. **Rules decide, AI writes.** Every risk level, window and recommendation comes from deterministic, testable code (`src/engine`). Language models only phrase the result. Guardrails (`src/ai/llm.js → check`) reject any LLM answer that changes the verdict, and the built-in writer is used instead.
2. **Impact, not weather.** The same 5 mm/h of rain is Yellow for a car driver and Red for a motorbike commuter whose route crosses a flood-prone underpass.
3. **Always say where data comes from.** Live Open-Meteo data and synthetic scenario data share one schema, and the header pill shows which one is on screen.

## Data schema (`series`)
Every data source returns the same shape: 72 hourly values from local midnight.

| key | meaning | unit |
|---|---|---|
| `time` | local ISO hour (`Asia/Karachi`) | – |
| `t`, `at` | 2 m temperature, apparent ("feels-like") temperature | °C |
| `rh` | relative humidity | % |
| `p`, `pp` | precipitation, precipitation probability | mm/h, % |
| `g` | 10 m wind gusts | km/h |
| `vis` | visibility | m |
| `wc` | WMO weather code (≥ 95 = thunderstorm) | – |
| `pm`, `aqi` | PM2.5, US AQI | µg/m³, – |
| `cc` | cloud cover | % |

Sources: `data/openmeteo.js → fetchLive()` and `data/scenarios.js → generate(city, scenario, intensity)`.

## Engine (`src/engine`)
- `profiles.js` defines each **segment**:
  - `fields`: the profile form
  - `thresholds(profile)`: `[minor, significant, severe]` per hazard (`fog` and `cold` are decreasing)
  - `vuln(profile)`: +1 severity bumps
  - `windows(profile, day)`: exposure hours
  - `options(profile, day)`: alternative plans, each `{label, kind, windows, sevDelta?, vulnOff?, change}`
  - `impacts`: plain-language consequences used by the writer
- `engine.js`:
  - `hourly()`: per hour and per hazard, gives `{value, severity, probability, likelihood, level}`
  - `scorePlan()`: the worst level inside a plan's hours; the peak window and value per hazard; the expected cost `EC = loss·[1 − Π(1 − max p·damage)] + change`
  - `evaluate()`: scores every option, then recommends the cheapest unless the saving is trivial

### Adding a segment
Add an entry to `SEGMENTS` in `profiles.js` with the six members above. The form, timeline, options table, map, method page and tests pick it up automatically. Add Urdu action wording to `actionUr()` in `ai/nlg.js`.

### Adding a hazard
Add it to `HAZARDS` (name, Urdu name, unit, icon), compute its value and severity in `engine.hourly()`, add thresholds to each segment, and add a tip to `TIP` in `nlg.js`.

## AI layer (`src/ai`)
- `nlg.js` turns the engine result into an action-first message in English and Urdu (Urdu digits, Nastaliq font), plus "why" bullets and the expected saving.
- `llm.js` holds the provider presets, the prompt (system prompt + compact JSON input with the engine decision), the OpenAI-compatible `chat/completions` call with JSON mode, and the guardrails.
- `parser.js` converts free text into a profile using keyword lexicons and time/number patterns. It works offline and doubles as the validation baseline if an LLM parser is added.

## Machine learning (`src/ml/mos.js`)
- 13 features: the raw forecast, hour harmonics (1st and 2nd), season harmonics, humidity, wind, cloud, and forecast × hour interactions.
- Ridge regression solved with normal equations and Gauss–Jordan elimination (the intercept is not penalised).
- Chronological split. Metrics: MAE, RMSE, bias, and bias by hour of day.
- `corrector(model)` returns a hook the engine uses to replace `t` / `at` with corrected values.

## UI (`src/ui`, `src/pages`)
Charts are hand-written SVG drawn at the container's width: the impact timeline heat grid, stacked forecast panels, a scatter plot, hour-bias lines and coefficient bars. The Pakistan outline is pre-projected (Mercator) into `ui/pakistan.js`. State is persisted in `localStorage` (`impactcast.state`), and access to it is wrapped so private browsing still works.
