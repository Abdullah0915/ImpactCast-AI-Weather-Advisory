/**
 * Impact engine: hazard × exposure × vulnerability → risk → best action.
 *
 * 1. Severity: each hourly value is compared with the segment's thresholds
 *    (0 none, 1 minor, 2 significant, 3 severe), then bumped by profile
 *    vulnerabilities (flood-prone route, asthma, fog-prone motorway…).
 * 2. Likelihood: rain/storm use the forecast probability; other hazards use
 *    forecast lead time (skill drops with lead).
 * 3. Risk level: WMO-style impact × likelihood matrix → GREEN … RED.
 * 4. Exposure: only hours inside the user's plan count.
 * 5. Decision: every alternative plan gets an expected cost
 *      EC = loss × [1 − Π_hazards (1 − max_hours p·damage(severity))] + cost of changing plan
 *    (a cost–loss model), and the cheapest plan is recommended.
 * The LLM never decides any of this — it only phrases the result.
 */
import { SEGMENTS, HAZARDS, LEVELS } from "./profiles.js";

export const HAZARD_IDS = Object.keys(HAZARDS);
export const MATRIX = [
  [0, 0, 0, 0],
  [0, 1, 1, 1],
  [1, 1, 2, 2],
  [1, 2, 3, 3],
];
const DAMAGE = [0, 0.08, 0.35, 1];

/** Severity 0–3 for an increasing threshold triple. */
export function sevUp(v, th) { if (!th || v == null) return 0; return v >= th[2] ? 3 : v >= th[1] ? 2 : v >= th[0] ? 1 : 0; }
/** Severity 0–3 for a decreasing triple (visibility, cold). */
export function sevDown(v, th) { if (!th || v == null) return 0; return v <= th[2] ? 3 : v <= th[1] ? 2 : v <= th[0] ? 1 : 0; }
export const likelihoodOf = (p) => (p < 0.2 ? 0 : p < 0.4 ? 1 : p < 0.7 ? 2 : 3);

/** Index of the current hour in a series that starts at local midnight. */
export function nowIndex(series, now = new Date()) {
  const t0 = new Date(series.time[0]);
  return Math.max(0, Math.min(series.time.length - 1, Math.floor((now - t0) / 3600e3)));
}

/**
 * Per-hour hazard table.
 * @returns {Array<Record<string,{v:number,sev:number,p:number,lik:number,level:number}>>}
 */
export function hourly(series, segId, profile, opts = {}) {
  const seg = SEGMENTS[segId], th = seg.thresholds(profile), vuln = seg.vuln(profile);
  const now = opts.now ?? 0;
  const rows = [];
  for (let i = 0; i < series.time.length; i++) {
    const lead = Math.max(0, i - now);
    const pLead = lead < 24 ? 0.9 : lead < 48 ? 0.65 : 0.5;
    const pRain = Math.max((series.pp[i] ?? 0) / 100, series.p[i] > 0.2 ? 0.5 : 0);
    const t = opts.correct ? opts.correct(series, i) : null;
    const vals = {
      rain: [series.p[i], sevUp(series.p[i], th.rain), pRain],
      storm: [series.wc[i], th.storm && series.wc[i] >= 95 ? th.storm : 0, Math.max(pRain, 0.5)],
      wind: [series.g[i], sevUp(series.g[i], th.wind), pLead],
      heat: [t?.at ?? series.at[i], sevUp(t?.at ?? series.at[i], th.heat), pLead],
      cold: [t?.t ?? series.t[i], sevDown(t?.t ?? series.t[i], th.cold), pLead],
      fog: [series.vis[i], sevDown(series.vis[i], th.fog), pLead * 0.85],
      smog: [series.pm[i], sevUp(series.pm[i], th.smog), pLead],
    };
    const row = {};
    for (const h of HAZARD_IDS) {
      let [v, sev, p] = vals[h];
      if (sev > 0 && vuln[h]) sev = Math.min(3, sev + vuln[h]);
      const lik = likelihoodOf(p);
      row[h] = { v, sev, p, lik, level: MATRIX[sev][lik] };
    }
    rows.push(row);
  }
  return rows;
}

/** Hours (integer indices) covered by a set of [start, end) windows. */
export function hoursIn(windows, n) {
  const set = new Set();
  for (const [s, e] of windows) for (let h = Math.floor(s); h < Math.ceil(e) && h < n; h++) if (h >= 0) set.add(h);
  return [...set].sort((a, b) => a - b);
}

/** Score one plan (windows + optional severity deltas / vulnerabilities removed). */
export function scorePlan(rows, plan, loss, seg, profile) {
  const n = rows.length, hrs = hoursIn(plan.windows, n);
  const vuln = seg.vuln(profile);
  const hz = {};
  let level = 0, noHarm = 1;
  for (const h of HAZARD_IDS) {
    let best = { level: 0, sev: 0, p: 0, v: null, hour: null, exp: 0, from: null, to: null }, lvMax = 0, sevMax = 0;
    const sevAt = {};
    for (const i of hrs) {
      const c = rows[i][h];
      let sev = c.sev;
      if (plan.vulnOff?.includes(h) && sev > 0 && vuln[h]) sev = Math.max(0, sev - vuln[h]);
      if (plan.sevDelta?.[h]) sev = Math.max(0, sev + plan.sevDelta[h]);
      const lv = MATRIX[sev][c.lik], exp = c.p * DAMAGE[sev];
      sevAt[i] = sev;
      lvMax = Math.max(lvMax, lv); sevMax = Math.max(sevMax, sev);
      if (exp > best.exp || (exp === best.exp && lv > best.level)) best = { ...best, level: lv, sev, p: c.p, v: c.v, hour: i, exp };
    }
    best.level = lvMax; best.sev = Math.max(best.sev, sevMax);
    if (best.hour != null && sevAt[best.hour] > 0) {
      // contiguous run of impactful hours around the worst hour, and its peak value
      let a = best.hour, b = best.hour;
      while (sevAt[a - 1] > 0) a--;
      while (sevAt[b + 1] > 0) b++;
      best.from = a; best.to = b;
      const down = h === "fog" || h === "cold";
      for (let i = a; i <= b; i++) { const v = rows[i][h].v; if (best.peak == null || (down ? v < best.peak : v > best.peak)) best.peak = v; }
      best.v = best.peak;
    }
    hz[h] = best;
    level = Math.max(level, best.level);
    noHarm *= 1 - best.exp;
  }
  const risk = 1 - noHarm;                   // P(at least one damaging impact)
  const ec = risk * loss + (plan.change || 0);
  return { ...plan, hours: hrs, hazards: hz, level, ec: Math.round(ec), risk };
}

/**
 * Full evaluation for one user.
 * @param series normalised forecast
 * @param segId  segment id
 * @param profile user profile
 * @param day    0 today, 1 tomorrow, 2 day after
 */
export function evaluate(series, segId, profile, day = 0, opts = {}) {
  const seg = SEGMENTS[segId];
  const rows = hourly(series, segId, profile, opts);
  const loss = Number(profile.loss) || 0;
  const planWindows = seg.windows(profile, day);
  const plan = scorePlan(rows, { id: "plan", kind: "keep", label: "Keep plan", windows: planWindows, change: 0 }, loss, seg, profile);
  const options = seg.options(profile, day).map((o) => scorePlan(rows, o, loss, seg, profile))
    .filter((o) => o.hours.length)
    .sort((a, b) => a.ec - b.ec || a.level - b.level);
  const keep = options.find((o) => o.kind === "keep") || plan;
  let rec = options[0] || plan;
  // Don't disrupt people for trivial gains: keep the plan unless the saving is real.
  if (rec !== keep && keep.ec - rec.ec < Math.max(150, 0.08 * keep.ec)) rec = keep;
  const top = HAZARD_IDS.map((h) => ({ id: h, ...plan.hazards[h] })).filter((x) => x.sev > 0).sort((a, b) => b.level - a.level || b.exp - a.exp);
  return { rows, plan, options, recommended: rec, keep, top, level: LEVELS[plan.level], loss, day };
}

/** Highest level across all exposure-independent hours (for the map). */
export function cityLevel(series, segId, profile, day = 0) {
  return evaluate(series, segId, profile, day).plan.level;
}
