/**
 * App state + data loading. Live Open-Meteo data is used when reachable;
 * otherwise (or on request) the synthetic scenario generator takes over, and
 * the source pill in the header always says which one you are looking at.
 */
import { generate } from "./data/scenarios.js";
import { fetchLive } from "./data/openmeteo.js";
import { SEGMENTS } from "./engine/profiles.js";

const KEY = "impactcast.state";
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();

export const state = {
  city: saved.city || "lahore",
  source: saved.source || "live",           // "live" | "scenario"
  scenario: saved.scenario || "typical",
  intensity: saved.intensity ?? 1,
  day: 0,
  seg: saved.seg || "commuter",
  profiles: Object.fromEntries(Object.entries(SEGMENTS).map(([k, s]) => [k, { ...s.defaults, ...(saved.profiles?.[k] || {}) }])),
  lang: saved.lang || "both",
  mos: null, mosOn: false,
  liveError: null,
  liveCache: {},
};

export function persist() {
  const { city, source, scenario, intensity, seg, profiles, lang } = state;
  try { localStorage.setItem(KEY, JSON.stringify({ city, source, scenario, intensity, seg, profiles, lang })); } catch { /* private mode */ }
}

/** Series for one city in the current mode. Falls back to scenario data if live fails. */
export async function getSeries(cityId = state.city) {
  if (state.source === "live") {
    const hit = state.liveCache[cityId];
    if (hit && Date.now() - hit.at < 15 * 60e3) return hit.data;
    try {
      const data = await fetchLive(cityId);
      state.liveCache[cityId] = { at: Date.now(), data };
      state.liveError = null;
      return data;
    } catch (e) {
      state.liveError = e.message || "offline";
      state.source = "scenario";
    }
  }
  return generate(cityId, state.scenario, state.intensity);
}
