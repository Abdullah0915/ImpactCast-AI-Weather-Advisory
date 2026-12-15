/**
 * Hand-rolled SVG charts (no chart library): impact timeline heat-grid,
 * stacked forecast panels, scatter and line charts for the Model Lab.
 * Every chart is drawn at its container's real width.
 */
import { HAZARDS, LEVELS, fmtTime } from "../engine/profiles.js";
import { HAZARD_IDS } from "../engine/engine.js";

const LV = ["var(--G)", "var(--Y)", "var(--O)", "var(--R)"];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const DAYS = (series) => [0, 1, 2].map((d) => new Date(series.time[d * 24] || series.time[0]).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }));

/** Impact timeline: one row per hazard, one column per hour, coloured by risk. */
export function timeline(series, res, W, opts = {}) {
  const n = series.time.length, left = 118, right = 10, top = 34, rowH = 22, H = top + HAZARD_IDS.length * rowH + 26;
  const cw = (W - left - right) / n;
  const exp = new Set(res.plan.hours);
  const recHours = new Set(res.recommended.hours);
  let s = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Impact timeline">`;
  // day bands + labels
  DAYS(series).forEach((d, i) => {
    const x = left + i * 24 * cw;
    s += `<rect x="${x}" y="${top - 4}" width="${24 * cw}" height="${HAZARD_IDS.length * rowH + 8}" fill="${i % 2 ? "var(--panel2)" : "transparent"}"/>`;
    s += `<text x="${x + 4}" y="12" font-size="11" font-weight="600" fill="var(--ink2)">${d}</text>`;
    for (const hh of [6, 12, 18]) s += `<text x="${x + hh * cw}" y="${top + HAZARD_IDS.length * rowH + 18}" font-size="10" fill="var(--muted)" text-anchor="middle" font-family="var(--mono)">${String(hh).padStart(2, "0")}</text>`;
  });
  // exposure windows (user's plan) and recommended plan
  const gridH = HAZARD_IDS.length * rowH + 2;
  const box = (a, b, stroke, dash, title) => { const x0 = left + Math.floor(a) * cw, x1 = left + Math.ceil(b) * cw; return `<rect x="${x0 - 1}" y="${top - 1}" width="${Math.max(4, x1 - x0) + 2}" height="${gridH}" rx="4" fill="none" stroke="${stroke}" stroke-width="2.2" ${dash ? 'stroke-dasharray="4 3"' : ""}><title>${title}</title></rect><rect x="${x0}" y="19" width="${Math.max(4, x1 - x0)}" height="7" rx="3" fill="${stroke}"/>`; };
  let overlay = "";
  for (const [a, b] of res.plan.windows) overlay += box(a, b, "var(--ink)", false, `Your plan ${fmtTime(a)}–${fmtTime(b)}`);
  if (res.recommended !== res.keep && res.recommended.windows !== res.plan.windows) for (const [a, b] of res.recommended.windows) overlay += box(a, b, "var(--brand)", true, `Recommended ${fmtTime(a)}–${fmtTime(b)}`);
  HAZARD_IDS.forEach((h, r) => {
    const y = top + r * rowH;
    s += `<text x="0" y="${y + 15}" font-size="12" fill="var(--ink2)">${HAZARDS[h].icon}  ${HAZARDS[h].name}</text>`;
    for (let i = 0; i < n; i++) {
      const c = res.rows[i][h];
      const inExp = exp.has(i);
      const fill = c.sev ? LV[c.level] : "var(--line)";
      const op = c.sev ? (inExp ? 1 : 0.38) : inExp ? 0.9 : 0.35;
      s += `<rect class="cell" data-i="${i}" data-h="${h}" x="${(left + i * cw + 0.6).toFixed(1)}" y="${y + 2}" width="${Math.max(1, cw - 1.2).toFixed(1)}" height="${rowH - 5}" rx="2" fill="${fill}" opacity="${op}"/>`;
    }
  });
  s += overlay;
  if (opts.now != null) { const x = left + (opts.now + 0.5) * cw; s += `<line x1="${x}" x2="${x}" y1="${top - 8}" y2="${top + HAZARD_IDS.length * rowH}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="3 3"/><text x="${x + 3}" y="${top - 10}" font-size="10" fill="var(--ink)" font-weight="600">now</text>`; }
  return s + `</svg>`;
}

/** Three stacked panels: temperature, rain, air quality / visibility. */
export function forecast(series, res, W, corr) {
  const n = series.time.length, left = 44, right = 44, ph = 64, gap = 16, H = 3 * ph + 2 * gap + 24;
  const cw = (W - left - right) / n, X = (i) => left + (i + 0.5) * cw;
  let s = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Forecast charts">`;
  const exp = res.plan.hours;
  const band = (y0) => exp.map((i) => `<rect x="${left + i * cw}" y="${y0}" width="${cw}" height="${ph}" fill="var(--brand)" opacity=".07"/>`).join("");
  const axis = (y0, lo, hi, unit, side = "l") => {
    let a = `<rect x="${left}" y="${y0}" width="${W - left - right}" height="${ph}" fill="none" stroke="var(--line)"/>`;
    const xx = side === "l" ? left - 6 : W - right + 6, anc = side === "l" ? "end" : "start";
    a += `<text x="${xx}" y="${y0 + 10}" font-size="10" fill="var(--muted)" text-anchor="${anc}" font-family="var(--mono)">${Math.round(hi)}${unit}</text><text x="${xx}" y="${y0 + ph}" font-size="10" fill="var(--muted)" text-anchor="${anc}" font-family="var(--mono)">${Math.round(lo)}</text>`;
    return a;
  };
  const line = (vals, y0, lo, hi, color, w = 2, dash = "") => {
    const Y = (v) => y0 + ph - ((v - lo) / (hi - lo || 1)) * ph;
    return `<path d="${vals.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join("")}" fill="none" stroke="${color}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ""} stroke-linejoin="round"/>`;
  };
  // 1) temperature
  let y0 = 0;
  const tv = series.t, av = series.at;
  const ct = corr ? tv.map((_, i) => corr(series, i).t) : null;
  const all = tv.concat(av, ct || []), lo = Math.floor(Math.min(...all) - 1), hi = Math.ceil(Math.max(...all) + 1);
  s += band(y0) + axis(y0, lo, hi, "°") + line(av, y0, lo, hi, "#e4572e", 2, "4 3") + line(tv, y0, lo, hi, "#e4572e", 2.2);
  if (ct) s += line(ct, y0, lo, hi, "var(--brand)", 2.2);
  s += `<text x="${left + 6}" y="${y0 + 13}" font-size="11" font-weight="600" fill="var(--ink2)">Temperature <tspan fill="var(--muted)" font-weight="400">— solid · feels-like dashed${ct ? " · ML-corrected teal" : ""}</tspan></text>`;
  // 2) rain + probability
  y0 = ph + gap;
  const pmax = Math.max(5, ...series.p);
  s += band(y0) + axis(y0, 0, pmax, "mm");
  series.p.forEach((v, i) => { if (v > 0.05) { const h = (v / pmax) * ph; s += `<rect x="${X(i) - cw * 0.4}" y="${y0 + ph - h}" width="${cw * 0.8}" height="${h}" fill="#2f80c6" rx="1"/>`; } });
  s += line(series.pp, y0, 0, 100, "#6b4fc4", 1.4, "2 3");
  s += `<text x="${W - right + 6}" y="${y0 + 10}" font-size="10" fill="#6b4fc4" font-family="var(--mono)">100%</text>`;
  s += `<text x="${left + 6}" y="${y0 + 13}" font-size="11" font-weight="600" fill="var(--ink2)">Rain mm/h <tspan fill="var(--muted)" font-weight="400">· probability dotted</tspan></text>`;
  // 3) PM2.5 + visibility
  y0 = 2 * (ph + gap);
  const pm = series.pm, pmHi = Math.max(100, ...pm) * 1.05;
  s += band(y0) + axis(y0, 0, pmHi, "");
  const Y = (v) => y0 + ph - (v / pmHi) * ph;
  s += `<path d="M${X(0)},${y0 + ph} ${pm.map((v, i) => `L${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")} L${X(n - 1)},${y0 + ph}Z" fill="#9c6644" opacity=".25"/>` + line(pm, y0, 0, pmHi, "#9c6644", 1.8);
  const vis = series.vis.map((v) => Math.min(10000, v));
  s += line(vis, y0, 0, 10000, "#8d99ae", 1.6, "5 3");
  s += `<text x="${W - right + 6}" y="${y0 + 10}" font-size="10" fill="#8d99ae" font-family="var(--mono)">10km</text>`;
  s += `<text x="${left + 6}" y="${y0 + 13}" font-size="11" font-weight="600" fill="var(--ink2)">PM2.5 µg/m³ <tspan fill="var(--muted)" font-weight="400">· visibility dashed</tspan></text>`;
  for (let d = 1; d < 3; d++) s += `<line x1="${left + d * 24 * cw}" x2="${left + d * 24 * cw}" y1="0" y2="${H - 22}" stroke="var(--line2)" stroke-dasharray="2 3"/>`;
  DAYS(series).forEach((d, i) => (s += `<text x="${left + (i * 24 + 12) * cw}" y="${H - 6}" font-size="10.5" fill="var(--muted)" text-anchor="middle">${d}</text>`));
  return s + `</svg>`;
}

export function cellTip(series, res, i, h) {
  const c = res.rows[i][h], hz = HAZARDS[h];
  const time = new Date(series.time[i]).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" });
  const val = h === "storm" ? (c.v >= 95 ? "thunderstorm code " + c.v : "no thunder") : `${c.v} ${hz.unit}`;
  return `<b>${esc(time)} · ${hz.name}</b><br>${esc(val)} · likelihood ${Math.round(c.p * 100)}%<br>severity ${["none", "minor", "significant", "severe"][c.sev]} → <b>${LEVELS[c.level].id}</b>${res.plan.hours.includes(i) ? "<br>⦿ inside your plan" : ""}`;
}

/* ---------------- Model Lab charts ---------------- */
export function scatter(m, W, H = 300) {
  const pad = 40, idx = [];
  for (let i = m.split; i < m.rows.length; i += Math.max(1, Math.floor((m.rows.length - m.split) / 700))) idx.push(i);
  const vals = idx.flatMap((i) => [m.rows[i].o, m.rows[i].f]);
  const lo = Math.floor(Math.min(...vals)), hi = Math.ceil(Math.max(...vals));
  const S = (v) => pad + ((v - lo) / (hi - lo)) * (Math.min(W, H) - pad * 1.5);
  const side = Math.min(W, H);
  let s = `<svg viewBox="0 0 ${side} ${side}" height="${H}" style="max-width:${H}px;margin:0 auto">`;
  s += `<rect x="${pad}" y="${pad / 2}" width="${side - pad * 1.5}" height="${side - pad * 1.5}" fill="var(--panel2)" stroke="var(--line)"/>`;
  s += `<line x1="${S(lo)}" y1="${side - S(lo) + pad / 2}" x2="${S(hi)}" y2="${side - S(hi) + pad / 2}" stroke="var(--ink2)" stroke-dasharray="4 4"/>`;
  for (const i of idx) s += `<circle cx="${S(m.rows[i].o).toFixed(1)}" cy="${(side - S(m.rows[i].f) + pad / 2).toFixed(1)}" r="2.2" fill="#e4572e" opacity=".45"/>`;
  for (const i of idx) s += `<circle cx="${S(m.rows[i].o).toFixed(1)}" cy="${(side - S(m.pred[i]) + pad / 2).toFixed(1)}" r="2.2" fill="var(--brand)" opacity=".5"/>`;
  s += `<text x="${side / 2}" y="${side - 4}" font-size="11" text-anchor="middle" fill="var(--muted)">observed °C (test period)</text>`;
  s += `<text x="12" y="${side / 2}" font-size="11" text-anchor="middle" fill="var(--muted)" transform="rotate(-90 12 ${side / 2})">forecast °C</text>`;
  s += `<text x="${pad + 8}" y="${pad / 2 + 16}" font-size="11" fill="#e4572e">● raw model</text><text x="${pad + 8}" y="${pad / 2 + 32}" font-size="11" fill="var(--brand)">● ML-corrected</text>`;
  return s + `</svg>`;
}

export function hourBias(m, W, H = 220) {
  const left = 40, right = 12, top = 14, bot = 28, cw = (W - left - right) / 23;
  const vals = m.byHour.flatMap((b) => [b.raw, b.ml]);
  const lim = Math.max(1, ...vals.map(Math.abs)) * 1.15;
  const Y = (v) => top + ((lim - v) / (2 * lim)) * (H - top - bot);
  const X = (h) => left + h * cw;
  let s = `<svg viewBox="0 0 ${W} ${H}" height="${H}">`;
  s += `<line x1="${left}" x2="${W - right}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--ink2)" stroke-dasharray="3 3"/>`;
  s += `<text x="${left - 6}" y="${Y(lim * 0.8)}" font-size="10" text-anchor="end" fill="var(--muted)" font-family="var(--mono)">+${(lim * 0.8).toFixed(1)}</text><text x="${left - 6}" y="${Y(-lim * 0.8)}" font-size="10" text-anchor="end" fill="var(--muted)" font-family="var(--mono)">−${(lim * 0.8).toFixed(1)}</text>`;
  const path = (k, c) => `<path d="${m.byHour.map((b, i) => `${i ? "L" : "M"}${X(b.h)},${Y(b[k]).toFixed(1)}`).join("")}" fill="none" stroke="${c}" stroke-width="2.4"/>` + m.byHour.map((b) => `<circle cx="${X(b.h)}" cy="${Y(b[k]).toFixed(1)}" r="2.6" fill="${c}"/>`).join("");
  s += path("raw", "#e4572e") + path("ml", "var(--brand)");
  for (const h of [0, 6, 12, 18, 23]) s += `<text x="${X(h)}" y="${H - 8}" font-size="10" text-anchor="middle" fill="var(--muted)" font-family="var(--mono)">${String(h).padStart(2, "0")}h</text>`;
  return s + `</svg>`;
}

export function weekSeries(m, W, H = 200) {
  const start = m.split + 24 * 7, n = Math.min(24 * 5, m.rows.length - start);
  const sl = (a) => a.slice(start, start + n);
  const obs = sl(m.rows.map((r) => r.o)), raw = sl(m.rows.map((r) => r.f)), ml = sl(m.pred);
  const all = obs.concat(raw, ml), lo = Math.floor(Math.min(...all)) - 1, hi = Math.ceil(Math.max(...all)) + 1;
  const left = 36, right = 10, top = 10, bot = 24;
  const X = (i) => left + (i / (n - 1)) * (W - left - right), Y = (v) => top + ((hi - v) / (hi - lo)) * (H - top - bot);
  const p = (a, c, w, d = "") => `<path d="${a.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join("")}" fill="none" stroke="${c}" stroke-width="${w}" ${d ? `stroke-dasharray="${d}"` : ""}/>`;
  let s = `<svg viewBox="0 0 ${W} ${H}" height="${H}">` + p(obs, "var(--ink)", 2.4) + p(raw, "#e4572e", 1.8, "4 3") + p(ml, "var(--brand)", 2);
  s += `<text x="${left - 6}" y="${top + 8}" font-size="10" text-anchor="end" fill="var(--muted)" font-family="var(--mono)">${hi}°</text><text x="${left - 6}" y="${H - bot}" font-size="10" text-anchor="end" fill="var(--muted)" font-family="var(--mono)">${lo}°</text>`;
  for (let d = 0; d < 5; d++) s += `<text x="${X(d * 24 + 12)}" y="${H - 6}" font-size="10" text-anchor="middle" fill="var(--muted)">${m.rows[start + d * 24]?.t.slice(5, 10) || ""}</text>`;
  return s + `</svg>`;
}

export function coefBars(w, names, W) {
  const rows = w.slice(1).map((v, i) => [names[i + 1], v]);
  const max = Math.max(...rows.map(([, v]) => Math.abs(v))) || 1;
  const H = rows.length * 20 + 6, mid = 150 + (W - 160) / 2;
  let s = `<svg viewBox="0 0 ${W} ${H}" height="${H}"><line x1="${mid}" x2="${mid}" y1="0" y2="${H}" stroke="var(--line2)"/>`;
  rows.forEach(([n, v], i) => {
    const len = (Math.abs(v) / max) * ((W - 170) / 2), y = i * 20 + 4;
    s += `<text x="0" y="${y + 12}" font-size="11" fill="var(--ink2)">${n}</text><rect x="${v < 0 ? mid - len : mid}" y="${y + 2}" width="${len}" height="12" rx="3" fill="${v < 0 ? "#e4572e" : "var(--brand)"}" opacity=".85"/>`;
    s += `<text x="${W}" y="${y + 12}" font-size="10" text-anchor="end" fill="var(--muted)" font-family="var(--mono)">${v.toFixed(3)}</text>`;
  });
  return s + `</svg>`;
}
