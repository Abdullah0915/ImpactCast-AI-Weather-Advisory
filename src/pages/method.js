/**
 * Method page — how the engine works, with the live threshold tables.
 */
import { SEGMENTS, HAZARDS, LEVELS } from "../engine/profiles.js";
import { MATRIX } from "../engine/engine.js";

const L = ["G", "Y", "O", "R"];

export function renderMethod(app) {
  const steps = [
    ["Forecast", "Open-Meteo: ECMWF IFS hourly weather + CAMS PM2.5, 72 h"],
    ["ML correction", "Ridge-regression MOS removes systematic temperature bias"],
    ["Hazards", "Rain, thunder, gusts, heat, cold, fog, smog — per hour"],
    ["Exposure", "Only the hours of your plan (commute, trip, spray window…)"],
    ["Vulnerability", "Your profile: motorbike, underpass, asthma, crop stage…"],
    ["Risk matrix", "Impact severity × likelihood → Green / Yellow / Orange / Red"],
    ["Decision", "Cost–loss model ranks alternative plans by expected cost"],
    ["AI writer", "LLM (or built-in NLG) writes English + Urdu; guardrails check it"],
  ];
  const W = 1080, bw = 122, gap = (W - steps.length * bw) / (steps.length - 1);
  const diagram = `<svg viewBox="0 0 ${W} 150" style="width:100%">${steps.map(([t, d], i) => {
    const x = i * (bw + gap);
    return `<g><rect x="${x}" y="10" width="${bw}" height="118" rx="14" fill="var(--panel)" stroke="${i === 7 ? "var(--O)" : i === 1 ? "var(--brand2)" : "var(--brand)"}" stroke-width="2"/>
      <text x="${x + 12}" y="34" font-size="11" fill="var(--muted)" font-family="var(--mono)">${String(i + 1).padStart(2, "0")}</text>
      <text x="${x + 12}" y="54" font-size="14" font-weight="700" fill="var(--ink)">${t}</text>
      <foreignObject x="${x + 8}" y="60" width="${bw - 16}" height="66"><div xmlns="http://www.w3.org/1999/xhtml" style="font-size:11px;line-height:1.35;color:var(--ink2)">${d}</div></foreignObject>
      ${i < steps.length - 1 ? `<path d="M${x + bw + 4},69 L${x + bw + gap - 6},69" stroke="var(--muted)" stroke-width="2" marker-end="url(#ar)"/>` : ""}</g>`;
  }).join("")}<defs><marker id="ar" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0L10,5L0,10z" fill="var(--muted)"/></marker></defs></svg>`;

  const fmt = (t, dec) => (!t ? "—" : typeof t === "number" ? `severe (${t})` : `${dec ? "≤" : "≥"} ${t.join(" / ")}`);
  app.innerHTML = `<div class="doc">
    <div><span class="note">Method</span><h1>From forecast to action</h1>
      <p>A forecast says <i>what the weather will be</i>. ImpactCast says <i>what it will do to you</i> and what to do about it, following WMO impact-based forecasting guidelines: <b>risk = hazard × exposure × vulnerability</b>. The rules engine makes every decision; AI only writes the message, and guardrails make sure it cannot change the verdict.</p></div>
    <div class="card pad">${diagram}</div>
    <div class="card pad" style="display:grid;grid-template-columns:auto 1fr;gap:28px;align-items:center">
      <table class="mtx"><tr><th></th><th>Very low</th><th>Low</th><th>Medium</th><th>High</th></tr>
        ${["Severe", "Significant", "Minor", "Minimal"].map((r, k) => { const sev = 3 - k; return `<tr><th style="text-align:right">${r}</th>${MATRIX[sev].map((lv) => `<td style="background:var(--${L[lv]});color:${lv === 1 ? "#3b2f05" : "#fff"};font-weight:700">${LEVELS[lv].id}</td>`).join("")}</tr>`; }).join("")}
        <tr><th></th><th colspan="4">likelihood →</th></tr></table>
      <div><h2>Risk matrix</h2><p>Each hour, each hazard gets an <b>impact severity</b> (from the segment's thresholds, raised one step by personal vulnerabilities) and a <b>likelihood</b> (forecast probability for rain and thunder, forecast lead time for the rest). The matrix turns the pair into a colour. Your overall level is the worst colour inside your plan's hours.</p>
      <div class="formula">EC(option) = loss × [1 − Π<sub>hazards</sub>(1 − max<sub>hours</sub> p · damage(severity))] + cost of changing plan</div>
      <p style="margin-top:8px">damage = 0, 8 %, 35 %, 100 % of your stated loss for none / minor / significant / severe. The option with the lowest expected cost wins, but the plan is kept unless switching saves a meaningful amount, so people aren't disrupted for nothing.</p></div>
    </div>
    <div class="card pad"><h2>Impact thresholds by segment</h2><p>Minor / significant / severe. Rain mm/h, gusts km/h, heat = feels-like °C, cold °C, fog = visibility m, smog = PM2.5 µg/m³.</p>
      <table class="tbl"><tr><th>Segment (default profile)</th>${Object.values(HAZARDS).map((h) => `<th>${h.icon} ${h.name}</th>`).join("")}</tr>
      ${Object.values(SEGMENTS).map((s) => { const t = s.thresholds(s.defaults); return `<tr><td><b>${s.icon} ${s.name}</b><br><span class="note">${s.blurb}</span></td>${["rain", "storm", "wind", "heat", "cold", "fog", "smog"].map((h) => `<td class="mono" style="font-size:11.5px">${fmt(t[h], h === "fog" || h === "cold")}</td>`).join("")}</tr>`; }).join("")}</table></div>
    <div class="card pad" style="display:grid;grid-template-columns:1fr 1fr;gap:24px">
      <div><h2>Data</h2><p><b>Live:</b> Open-Meteo forecast API (ECMWF IFS 0.25°, pinned rather than "best match", which falls back to coarse global models over Pakistan) and the CAMS air-quality API. <b>Model Lab:</b> Open-Meteo historical-forecast API vs ERA5 reanalysis. <b>Scenarios:</b> a seeded synthetic generator for what-if testing, always labelled as synthetic.</p></div>
      <div><h2>Limits</h2><p>Thresholds are expert starting points, not calibrated on Pakistani impact data yet. Global models at ~9–25 km miss local cloudbursts, and ERA5 is a reanalysis, not station data. Official PMD / NDMA warnings must always take precedence.</p></div>
    </div>
  </div>`;
  return null;
}
