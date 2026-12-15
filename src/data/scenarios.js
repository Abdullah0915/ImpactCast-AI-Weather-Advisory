/**
 * Synthetic scenario generator — produces 72 hours of hourly weather + air
 * quality in exactly the shape the live Open-Meteo adapter returns, so the
 * whole engine can be exercised offline and on demand ("what if a monsoon
 * burst hits Lahore during my commute?").
 *
 * The numbers are INVENTED but physically shaped: diurnal cycles, humidity
 * anti-correlated with temperature, night-time fog and pollution build-up,
 * rain bursts with matching probability, cloud and thunder codes.
 * Everything is seeded, so the same city + scenario + intensity always gives
 * the same series.
 */
import { cityById } from "./cities.js";

export const SCENARIOS = [
  { id: "typical", name: "Typical December day", icon: "☁", blurb: "Seasonal baseline: cool nights, morning fog in Punjab, winter smog." },
  { id: "smog", name: "Smog & fog episode", icon: "≋", blurb: "Stagnant air: PM2.5 far above safe levels and dense night-time fog." },
  { id: "monsoon", name: "Monsoon downpour", icon: "☔", blurb: "Two heavy rain bursts and an afternoon thunderstorm." },
  { id: "heatwave", name: "Heatwave", icon: "☀", blurb: "Pre-monsoon heat: afternoon 'feels-like' temperatures near 50 °C." },
  { id: "dust", name: "Dust storm", icon: "≈", blurb: "Evening gust front with blowing dust and low visibility." },
];

function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hashStr = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = (v) => Math.round(v * 10) / 10;
const bump = (h, centre, width) => Math.exp(-0.5 * ((h - centre) / width) ** 2);

/** Apparent temperature (Steadman, simplified) from °C, %RH, wind km/h. */
export function apparent(t, rh, windKmh) {
  const e = (rh / 100) * 6.105 * Math.exp((17.27 * t) / (237.7 + t));
  return t + 0.33 * e - 0.7 * (windKmh / 3.6) - 4;
}
/** US EPA AQI from PM2.5 (µg/m³, 2024 breakpoints). */
export function aqiFromPm25(c) {
  const bp = [[0, 9, 0, 50], [9.1, 35.4, 51, 100], [35.5, 55.4, 101, 150], [55.5, 125.4, 151, 200], [125.5, 225.4, 201, 300], [225.5, 325.4, 301, 500]];
  for (const [cl, ch, il, ih] of bp) if (c <= ch) return Math.round(((ih - il) / (ch - cl)) * (Math.max(c, cl) - cl) + il);
  return 500;
}

/**
 * @param {string} cityId
 * @param {string} scenarioId
 * @param {number} intensity 0.5 … 1.5
 * @param {Date} [start] local midnight to start from (defaults to today)
 */
export function generate(cityId, scenarioId = "typical", intensity = 1, start = todayMidnight()) {
  const city = cityById(cityId);
  const c = city.climate;
  const rnd = rng(hashStr(cityId + scenarioId) + Math.round(intensity * 100));
  const N = 72;
  const out = { source: "scenario", scenario: scenarioId, intensity, city: city.id, time: [], t: [], at: [], rh: [], p: [], pp: [], g: [], vis: [], wc: [], pm: [], aqi: [], cc: [] };
  const I = intensity;
  // smooth day-to-day anomalies
  const dayAnom = [0, 1, 2].map(() => (rnd() - 0.5) * 2.4);
  let ar = 0;
  for (let h = 0; h < N; h++) {
    const hd = h % 24, day = Math.floor(h / 24);
    ar = 0.85 * ar + (rnd() - 0.5) * 0.6;
    let tmean = c.tmean, tamp = c.tamp, rh0 = c.rh, pm0 = c.pm, wind0 = c.wind;
    if (scenarioId === "monsoon") { tmean = 31; tamp = 3.5; rh0 = 82; pm0 = 28; wind0 = 12; }
    if (scenarioId === "heatwave") { const coast = city.id === "karachi"; tmean = (coast ? 32 : 36) + 2.5 * I; tamp = (coast ? 3.5 : 5.5) + 1.2 * I; rh0 = coast ? 60 : 30; pm0 = 70; wind0 = coast ? 14 : 9; }
    if (scenarioId === "dust") { tmean = 30; tamp = 6; rh0 = 30; pm0 = 90; wind0 = 14; }
    if (scenarioId === "smog") { pm0 = Math.max(c.pm, 140) * (1.25 + 0.6 * (I - 1)) + 80; wind0 = Math.min(wind0, 5); rh0 += 10; }

    let t = tmean + dayAnom[day] + tamp * Math.cos((2 * Math.PI * (hd - 15)) / 24) + ar;
    let rh = clamp(rh0 - 2.2 * (t - tmean) + (rnd() - 0.5) * 6, 12, 100);
    let wind = wind0 * (0.7 + 0.6 * bump(hd, 15, 4)) + rnd() * 4;
    let g = wind * 1.6 + rnd() * 6;
    let p = 0, pp = Math.round(rnd() * 8), cc = Math.round(clamp(20 + rnd() * 40, 0, 100));
    let vis = 14000 + rnd() * 8000;
    let pm = pm0 * (0.75 + 0.55 * (bump(hd, 22, 3.5) + bump(hd + 24, 22, 3.5) + bump(hd, 8, 2.5))) * (0.9 + rnd() * 0.2);

    // night/morning fog in Punjab
    const fogChance = scenarioId === "smog" ? 0.95 : scenarioId === "typical" ? c.fog : 0;
    if (fogChance && (hd <= 10 || hd >= 22)) {
      const depth = bump(hd < 12 ? hd : hd - 24, 6, 3.2) * fogChance * (scenarioId === "smog" ? 1.25 * I : 1) * (0.85 + dayAnom[day] * 0.05);
      vis = Math.min(vis, clamp(12000 * Math.exp(-4.2 * depth), 40, 20000));
      if (vis < 2000) rh = Math.max(rh, 93);
    }
    if (scenarioId === "monsoon") {
      const burst = (ctr, w, peak) => bump(h, ctr, w) * peak * I;
      p = burst(8.5, 1.1, 11) + burst(18, 0.8, 5) + burst(24 + 15.5, 1.0, 24) + burst(48 + 9, 1.4, 3);
      pp = Math.round(clamp(10 + 85 * Math.max(bump(h, 8.5, 2.2), bump(h, 18, 1.8), bump(h, 39.5, 2.2), 0.6 * bump(h, 57, 2.5)) * Math.min(1, I), 0, 98));
      cc = Math.round(clamp(55 + 45 * (p > 0.3 ? 1 : 0.4) + rnd() * 10, 0, 100));
      if (p > 0.5) { t -= Math.min(5, p * 0.4); rh = Math.min(98, rh + 15); vis = Math.min(vis, 9000 / (1 + p / 3)); }
      g += 45 * I * bump(h, 39.5, 1.2) + 18 * bump(h, 8.5, 1.5);
    }
    if (scenarioId === "dust") {
      const front = bump(h, 18, 1.4) * I + 0.6 * bump(h, 24 + 19, 1.6) * I;
      g += 70 * front; wind += 35 * front;
      vis = Math.min(vis, clamp(15000 * Math.exp(-3.2 * front), 300, 20000));
      pm += 320 * front;
      cc = Math.round(clamp(cc + 50 * front, 0, 100));
      if (front > 0.6) { p = 0.6 * front; pp = 35; }
    }
    if (scenarioId === "heatwave") cc = Math.round(cc * 0.4);

    let wc = cc > 80 ? 3 : cc > 50 ? 2 : cc > 20 ? 1 : 0;
    if (vis < 1000 && p < 0.2) wc = 45;
    if (p >= 0.2) wc = p > 7.6 ? 65 : p > 2.5 ? 63 : 61;
    if (scenarioId === "monsoon" && bump(h, 39.5, 1.0) > 0.45) wc = 95;
    if (scenarioId === "dust" && bump(h, 18, 1.4) * I > 0.5) wc = 95;

    const time = new Date(start.getTime() + h * 3600e3);
    out.time.push(localIso(time));
    out.t.push(r1(t)); out.rh.push(Math.round(rh)); out.at.push(r1(apparent(t, rh, wind)));
    out.p.push(r1(p)); out.pp.push(pp); out.g.push(Math.round(g)); out.vis.push(Math.round(vis));
    out.wc.push(wc); out.pm.push(Math.round(pm)); out.aqi.push(aqiFromPm25(pm)); out.cc.push(cc);
  }
  return out;
}

export function todayMidnight() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
export function localIso(d) {
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:00`;
}
