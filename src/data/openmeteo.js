/**
 * Live data adapter for Open-Meteo (free, no key, CORS-enabled).
 *  - Forecast API: ECMWF IFS 0.25° by default (best_match falls back to
 *    coarse global models over Pakistan anyway, so we pin a known model).
 *  - Air-quality API: CAMS global PM2.5 and US AQI.
 * Returns the same normalised shape as scenarios.generate().
 */
import { cityById } from "./cities.js";

const FC = "https://api.open-meteo.com/v1/forecast";
const AQ = "https://air-quality-api.open-meteo.com/v1/air-quality";
const VARS = "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,precipitation_probability,wind_gusts_10m,visibility,weather_code,cloud_cover";

export const MODELS = { ecmwf_ifs025: "ECMWF IFS 0.25°", gfs_seamless: "NOAA GFS", icon_seamless: "DWD ICON", best_match: "Open-Meteo best match" };

async function getJson(url, ms = 9000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(timer); }
}

export async function fetchLive(cityId, model = "ecmwf_ifs025") {
  const c = cityById(cityId);
  const q = `latitude=${c.lat}&longitude=${c.lon}&timezone=Asia%2FKarachi&forecast_days=3`;
  const [f, a] = await Promise.all([
    getJson(`${FC}?${q}&hourly=${VARS}&models=${model}`),
    getJson(`${AQ}?${q}&hourly=pm2_5,us_aqi`).catch(() => null),
  ]);
  const H = f.hourly, n = Math.min(72, H.time.length);
  const pick = (arr, i, d = 0) => (arr && arr[i] != null ? arr[i] : d);
  const out = { source: "live", model, city: c.id, fetchedAt: new Date().toISOString(), time: [], t: [], at: [], rh: [], p: [], pp: [], g: [], vis: [], wc: [], pm: [], aqi: [], cc: [] };
  for (let i = 0; i < n; i++) {
    out.time.push(H.time[i]);
    out.t.push(pick(H.temperature_2m, i)); out.at.push(pick(H.apparent_temperature, i)); out.rh.push(pick(H.relative_humidity_2m, i));
    out.p.push(pick(H.precipitation, i)); out.pp.push(pick(H.precipitation_probability, i, 0)); out.g.push(pick(H.wind_gusts_10m, i));
    out.vis.push(pick(H.visibility, i, 20000)); out.wc.push(pick(H.weather_code, i)); out.cc.push(pick(H.cloud_cover, i));
    const j = a ? a.hourly.time.indexOf(H.time[i]) : -1;
    out.pm.push(j >= 0 ? pick(a.hourly.pm2_5, j) : 0); out.aqi.push(j >= 0 ? pick(a.hourly.us_aqi, j) : 0);
  }
  return out;
}

/**
 * Past forecasts vs ERA5 reanalysis for the Model Lab (hourly 2 m temperature).
 * Historical-forecast API = what the model predicted; archive API = ERA5.
 */
export async function fetchTraining(cityId, start, end, model = "ecmwf_ifs025") {
  const c = cityById(cityId);
  const q = `latitude=${c.lat}&longitude=${c.lon}&start_date=${start}&end_date=${end}&timezone=Asia%2FKarachi&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,cloud_cover`;
  const [fc, ob] = await Promise.all([
    getJson(`https://historical-forecast-api.open-meteo.com/v1/forecast?${q}&models=${model}`, 30000),
    getJson(`https://archive-api.open-meteo.com/v1/archive?${q}&models=era5`, 30000),
  ]);
  const rows = [];
  fc.hourly.time.forEach((t, i) => {
    const f = fc.hourly.temperature_2m[i], o = ob.hourly.temperature_2m[i];
    if (f == null || o == null) return;
    rows.push({ t, f, o, rh: fc.hourly.relative_humidity_2m[i] ?? 50, ws: fc.hourly.wind_speed_10m[i] ?? 5, cc: fc.hourly.cloud_cover[i] ?? 30 });
  });
  return { source: "live", city: c.id, model, rows };
}
