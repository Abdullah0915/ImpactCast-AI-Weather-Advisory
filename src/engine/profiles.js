/**
 * Segment templates — the "impact tables".
 *
 * Each segment says:
 *   fields      → what the user tells us (rendered as the profile form)
 *   thresholds  → hazard value at which impacts become minor / significant / severe
 *   vuln        → profile-specific vulnerability bumps (+1 severity)
 *   windows     → the hours the user is exposed (their plan)
 *   options     → alternative plans the optimiser compares (time shifts, routes, modes)
 * Thresholds follow WMO impact-based-forecasting practice: impacts depend on
 * who is exposed, not just on the weather value.
 */

export const HAZARDS = {
  rain:  { name: "Heavy rain",  ur: "تیز بارش",    unit: "mm/h", icon: "☔", color: "#2f80c6" },
  storm: { name: "Thunderstorm", ur: "آندھی اور طوفان", unit: "",   icon: "ϟ", color: "#6b4fc4" },
  wind:  { name: "Strong gusts", ur: "تیز ہوا",     unit: "km/h", icon: "≋", color: "#2a9d8f" },
  heat:  { name: "Extreme heat", ur: "شدید گرمی",   unit: "°C feels-like", icon: "☀", color: "#e4572e" },
  cold:  { name: "Cold / frost", ur: "شدید سردی",   unit: "°C", icon: "❄", color: "#4ea8de" },
  fog:   { name: "Dense fog",    ur: "گہری دھند",   unit: "m visibility", icon: "◌", color: "#8d99ae" },
  smog:  { name: "Smog (PM2.5)", ur: "اسموگ",       unit: "µg/m³", icon: "▒", color: "#9c6644" },
};
export const LEVELS = [
  { id: "GREEN", name: "Green", ur: "سبز", say: "No significant impact", color: "#3aa76d" },
  { id: "YELLOW", name: "Yellow", ur: "پیلا", say: "Be aware", color: "#f2c84b" },
  { id: "ORANGE", name: "Orange", ur: "نارنجی", say: "Be prepared — act", color: "#f08a3c" },
  { id: "RED", name: "Red", ur: "سرخ", say: "Take action now", color: "#d9443a" },
];

const hm = (s) => { const [h, m] = String(s || "0:0").split(":").map(Number); return h + (m || 0) / 60; };
const shiftLabel = (min) => (min === 0 ? "as planned" : `${Math.abs(min) >= 60 ? (Math.abs(min) / 60).toFixed(Math.abs(min) % 60 ? 1 : 0) + " h" : Math.abs(min) + " min"} ${min < 0 ? "earlier" : "later"}`);
export const fmtTime = (h) => { const hh = Math.floor(((h % 24) + 24) % 24), mm = Math.round((h - Math.floor(h)) * 60); return `${String(hh).padStart(2, "0")}:${String(mm % 60).padStart(2, "0")}`; };

export const SEGMENTS = {
  commuter: {
    name: "Urban commuter", ur: "شہری مسافر", icon: "🛵",
    blurb: "Motorbike, car or public-transport commute between home and work.",
    fields: [
      { key: "mode", label: "Travel mode", type: "select", options: ["Motorbike", "Car", "Walk + bus"] },
      { key: "depart", label: "Leave home", type: "time" },
      { key: "ret", label: "Leave work", type: "time" },
      { key: "trip", label: "Trip length (min)", type: "number", min: 10, max: 120 },
      { key: "flex", label: "Can shift by (min)", type: "number", min: 0, max: 120 },
      { key: "hotspot", label: "Route passes a flood-prone underpass", type: "checkbox" },
      { key: "sensitive", label: "Sensitive to smog (asthma, elderly, child)", type: "checkbox" },
      { key: "loss", label: "Cost if caught out (Rs)", type: "number", min: 0 },
      { key: "altCost", label: "Ride-hail instead (Rs)", type: "number", min: 0 },
    ],
    defaults: { mode: "Motorbike", depart: "08:30", ret: "18:00", trip: 40, flex: 60, hotspot: true, sensitive: false, loss: 4000, altCost: 900 },
    thresholds(p) {
      if (p.mode === "Car") return { rain: [4, 10, 20], storm: 2, wind: [55, 70, 85], heat: [44, 48, 52], cold: null, fog: [500, 200, 80], smog: [150, 250, 400] };
      if (p.mode === "Walk + bus") return { rain: [1, 4, 10], storm: 3, wind: [45, 60, 75], heat: [36, 40, 44], cold: [6, 3, 0], fog: [800, 300, 100], smog: [55, 150, 250] };
      return { rain: [0.5, 3, 8], storm: 3, wind: [35, 50, 65], heat: [38, 42, 46], cold: [7, 4, 1], fog: [1000, 400, 150], smog: [55, 150, 250] };
    },
    vuln(p) { return { rain: p.hotspot ? 1 : 0, smog: p.sensitive ? 1 : 0 }; },
    windows(p, day) {
      const d = day * 24, trip = p.trip / 60;
      return [[d + hm(p.depart), d + hm(p.depart) + trip, "Morning trip"], [d + hm(p.ret), d + hm(p.ret) + trip, "Evening trip"]];
    },
    options(p, day) {
      const base = this.windows(p, day), out = [];
      const shifts = [-90, -60, -30, 0, 30, 60, 90].filter((s) => Math.abs(s) <= p.flex);
      for (const which of [0, 1]) for (const s of shifts) {
        if (s === 0 && which === 1) continue;
        const w = base.map((x) => x.slice());
        if (s) { w[which][0] += s / 60; w[which][1] += s / 60; }
        out.push({ id: `shift${which}${s}`, kind: s ? "shift" : "keep", trip: which, shiftMin: s, windows: w,
          label: s ? `Leave ${which ? "work" : "home"} at ${fmtTime(w[which][0])} (${shiftLabel(s)})` : "Keep plan", change: Math.abs(s) / 60 * 250 });
      }
      if (p.hotspot) out.push({ id: "route", kind: "route", windows: base.map((x) => [x[0], x[1] + 0.2, x[2]]), vulnOff: ["rain"], label: "Take the longer route, avoid the underpass", change: 150 });
      if (p.mode === "Motorbike") out.push({ id: "mode", kind: "mode", windows: base, sevDelta: { rain: -2, wind: -2, heat: -2, cold: -2, smog: -1, storm: -1 }, label: "Ride-hail / car instead of motorbike", change: p.altCost });
      return out;
    },
    impacts: { rain: "slippery roads and flooded underpasses", storm: "lightning, falling trees and signboards", wind: "crosswinds on flyovers and bridges", heat: "heat exhaustion on an exposed ride", cold: "numb hands and wind chill", fog: "very low visibility and collisions", smog: "eye and lung irritation" },
  },

  logistics: {
    name: "Logistics fleet", ur: "لاجسٹکس", icon: "🚚",
    blurb: "Trucks and vans on intercity motorways — fog closures, gusts, heat.",
    fields: [
      { key: "vehicle", label: "Vehicle", type: "select", options: ["Truck (high-sided)", "Light van"] },
      { key: "route", label: "Corridor", type: "select", options: ["M-2 Lahore → Islamabad", "M-3/M-4 Lahore → Multan", "M-9 Karachi → Hyderabad", "N-5 GT Road"] },
      { key: "depart", label: "Depart", type: "time" },
      { key: "hours", label: "Trip length (h)", type: "number", min: 1, max: 16 },
      { key: "flex", label: "Can shift by (h)", type: "number", min: 0, max: 12 },
      { key: "loss", label: "Cost of incident / closure (Rs)", type: "number", min: 0 },
      { key: "hourCost", label: "Cost per hour of delay (Rs)", type: "number", min: 0 },
    ],
    defaults: { vehicle: "Truck (high-sided)", route: "M-2 Lahore → Islamabad", depart: "05:00", hours: 5, flex: 8, loss: 80000, hourCost: 2500 },
    thresholds(p) {
      const truck = p.vehicle.startsWith("Truck");
      return { rain: [2, 8, 15], storm: 2, wind: truck ? [45, 60, 75] : [55, 70, 85], heat: [42, 46, 50], cold: null, fog: [1000, 500, 200], smog: [250, 400, 600] };
    },
    vuln(p) { return { fog: /M-2|M-3|GT/.test(p.route) ? 1 : 0 }; },
    windows(p, day) { const s = day * 24 + hm(p.depart); return [[s, s + Number(p.hours), "Trip"]]; },
    options(p, day) {
      const out = [];
      for (let s = -4; s <= Math.min(10, p.flex); s += 2) {
        if (s < -Math.min(4, p.flex)) continue;
        const w = this.windows(p, day).map((x) => [x[0] + s, x[1] + s, x[2]]);
        out.push({ id: "dep" + s, kind: s ? "shift" : "keep", shiftMin: s * 60, windows: w, label: s ? `Depart ${fmtTime(w[0][0])} (${shiftLabel(s * 60)})` : "Keep plan", change: Math.abs(s) * p.hourCost });
      }
      return out;
    },
    impacts: { rain: "standing water and longer braking distances", storm: "lightning and sudden squalls", wind: "rollover risk for high-sided vehicles", heat: "tyre blow-outs and driver fatigue", fog: "motorway closures and pile-ups", smog: "reduced visibility on the motorway", cold: "" },
  },

  farmer: {
    name: "Farmer", ur: "کسان", icon: "🌾",
    blurb: "Field operations: spraying, irrigation, harvesting and sowing.",
    fields: [
      { key: "crop", label: "Crop", type: "select", options: ["Wheat", "Rice", "Cotton", "Vegetables"] },
      { key: "activity", label: "Planned work", type: "select", options: ["Pesticide spraying", "Irrigation", "Harvesting", "Sowing"] },
      { key: "start", label: "Start", type: "time" },
      { key: "dur", label: "Duration (h)", type: "number", min: 1, max: 10 },
      { key: "loss", label: "Loss if it goes wrong (Rs)", type: "number", min: 0 },
      { key: "dayCost", label: "Cost of waiting a day (Rs)", type: "number", min: 0 },
    ],
    defaults: { crop: "Wheat", activity: "Pesticide spraying", start: "08:00", dur: 3, loss: 30000, dayCost: 2000 },
    thresholds(p) {
      switch (p.activity) {
        case "Pesticide spraying": return { rain: [0.2, 1, 4], storm: 3, wind: [15, 22, 30], heat: [30, 34, 38], cold: null, fog: null, smog: null };
        case "Irrigation": return { rain: [1, 5, 15], storm: 3, wind: [40, 55, 70], heat: null, cold: [3, 1, -1], fog: null, smog: null };
        case "Harvesting": return { rain: [0.2, 2, 8], storm: 3, wind: [30, 45, 60], heat: [38, 42, 46], cold: null, fog: null, smog: null };
        default: return { rain: [5, 12, 25], storm: 3, wind: [40, 55, 70], heat: [38, 42, 46], cold: [5, 3, 1], fog: null, smog: null };
      }
    },
    vuln() { return {}; },
    /** Spraying needs ~6 dry hours after application, so extend the window. */
    windows(p, day) { const s = day * 24 + hm(p.start), tail = p.activity === "Pesticide spraying" ? 6 : 0; return [[s, s + Number(p.dur) + tail, p.activity]]; },
    options(p, day) {
      const out = [], tail = p.activity === "Pesticide spraying" ? 6 : 0;
      for (let d = day; d <= 2; d++) for (const st of [6, 8, 10, 14, 16]) {
        const s = d * 24 + st;
        if (s + Number(p.dur) + tail > 72) continue;
        const keep = d === day && Math.abs(st - hm(p.start)) < 0.5;
        out.push({ id: `d${d}h${st}`, kind: keep ? "keep" : "shift", windows: [[s, s + Number(p.dur) + tail, p.activity]],
          label: keep ? "Keep plan" : `${["Today", "Tomorrow", "Day after"][d]} at ${fmtTime(st)}`, change: (d - day) * p.dayCost + (keep ? 0 : 200) });
      }
      if (!out.some((o) => o.kind === "keep")) out.unshift({ id: "keep", kind: "keep", windows: this.windows(p, day), label: "Keep plan", change: 0 });
      return out;
    },
    impacts: { rain: "chemicals washed off before they act", storm: "lodging and hail damage", wind: "spray drift onto neighbours and water", heat: "spray evaporates; heat stress for workers", cold: "frost damage to young plants", fog: "", smog: "" },
  },

  construction: {
    name: "Construction site", ur: "تعمیراتی سائٹ", icon: "🏗",
    blurb: "Outdoor crews, cranes and concrete pours.",
    fields: [
      { key: "task", label: "Critical task", type: "select", options: ["Concrete pour", "Crane lifting", "General labour"] },
      { key: "start", label: "Shift start", type: "time" },
      { key: "end", label: "Shift end", type: "time" },
      { key: "crew", label: "Crew size", type: "number", min: 1, max: 500 },
      { key: "loss", label: "Cost of an incident (Rs)", type: "number", min: 0 },
      { key: "hourCost", label: "Cost per hour of downtime (Rs)", type: "number", min: 0 },
    ],
    defaults: { task: "Concrete pour", start: "08:00", end: "17:00", crew: 25, loss: 250000, hourCost: 6000 },
    thresholds(p) {
      const t = { rain: [1, 4, 10], storm: 3, wind: [40, 55, 70], heat: [35, 40, 44], cold: null, fog: null, smog: [150, 250, 400] };
      if (p.task === "Crane lifting") t.wind = [30, 40, 50];
      if (p.task === "Concrete pour") { t.rain = [0.3, 2, 6]; t.cold = [8, 5, 2]; }
      return t;
    },
    vuln() { return {}; },
    windows(p, day) { const d = day * 24; return [[d + hm(p.start), d + hm(p.end), "Shift"]]; },
    options(p, day) {
      const d = day * 24, len = hm(p.end) - hm(p.start);
      const list = [
        { id: "keep", kind: "keep", windows: this.windows(p, day), label: "Keep plan", change: 0 },
        { id: "early", kind: "shift", windows: [[d + 6, d + 6 + len, "Shift"]], label: `Start early 06:00–${fmtTime(6 + len)}`, change: 1500 },
        { id: "split", kind: "shift", windows: [[d + 6, d + 11, "Shift"], [d + 16, d + 16 + Math.max(0, len - 5), "Shift"]], label: "Split shift, rest at midday", change: 3000 },
      ];
      if (day < 2) list.push({ id: "tomorrow", kind: "shift", windows: this.windows(p, day + 1), label: "Move critical work to tomorrow", change: len * p.hourCost * 0.5 });
      return list;
    },
    impacts: { rain: "weak concrete and slippery scaffolding", storm: "lightning on tall structures", wind: "crane lifts unsafe", heat: "heat stroke risk for the crew", cold: "concrete fails to cure", fog: "", smog: "crew health on long shifts" },
  },

  event: {
    name: "Outdoor event", ur: "بیرونی تقریب", icon: "🎪",
    blurb: "Weddings, matches, concerts and school events in the open.",
    fields: [
      { key: "type", label: "Event", type: "select", options: ["Wedding / mehndi", "Cricket match", "Concert", "School event"] },
      { key: "start", label: "Starts", type: "time" },
      { key: "dur", label: "Duration (h)", type: "number", min: 1, max: 12 },
      { key: "guests", label: "Guests", type: "number", min: 10, max: 50000 },
      { key: "loss", label: "Cost if disrupted (Rs)", type: "number", min: 0 },
      { key: "backup", label: "Marquee / indoor backup (Rs)", type: "number", min: 0 },
    ],
    defaults: { type: "Wedding / mehndi", start: "19:00", dur: 4, guests: 300, loss: 600000, backup: 120000 },
    thresholds() { return { rain: [0.5, 3, 8], storm: 3, wind: [35, 50, 65], heat: [36, 40, 44], cold: [8, 5, 2], fog: [1000, 300, 100], smog: [100, 200, 300] }; },
    vuln() { return {}; },
    windows(p, day) { const s = day * 24 + hm(p.start); return [[s, s + Number(p.dur), "Event"]]; },
    options(p, day) {
      const out = [];
      for (const s of [-4, -2, 0, 2]) {
        const w = this.windows(p, day).map((x) => [x[0] + s, x[1] + s, x[2]]);
        out.push({ id: "t" + s, kind: s ? "shift" : "keep", windows: w, label: s ? `Start at ${fmtTime(w[0][0])} (${shiftLabel(s * 60)})` : "Keep plan", change: Math.abs(s) * 15000 });
      }
      out.push({ id: "indoor", kind: "mode", windows: this.windows(p, day), sevDelta: { rain: -3, storm: -2, wind: -2, heat: -1, cold: -2, smog: -1, fog: -1 }, label: "Book the marquee / indoor backup", change: p.backup });
      return out;
    },
    impacts: { rain: "guests and stage soaked, power hazards", storm: "lightning and collapsing tents", wind: "tents and stage rigging at risk", heat: "heat illness among guests", cold: "guests leave early", fog: "guests delayed on the roads", smog: "breathing problems for vulnerable guests" },
  },
};
