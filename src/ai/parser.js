/**
 * "Describe yourself" → structured profile.
 * A deterministic NLU parser (keyword + pattern extraction) that works
 * offline; when an LLM is connected the same text can be parsed by the model
 * with this parser's output as the validation baseline.
 */
import { CITIES } from "../data/cities.js";
import { SEGMENTS } from "../engine/profiles.js";

const SEG_WORDS = [
  ["logistics", /\b(truck|lorry|fleet|delivery|deliveries|cargo|van|haul|logistic|motorway|m-?\d)\b/i],
  ["farmer", /\b(farm|farmer|crop|wheat|rice|cotton|vegetable|spray|pesticide|irrigat|harvest|sow|field|kisan)\w*/i],
  ["construction", /\b(construction|site|concrete|crane|scaffold|labour|labor|crew|pour)\w*/i],
  ["event", /\b(wedding|mehndi|walima|event|concert|match|party|function|guests)\b/i],
  ["commuter", /\b(bike|motorbike|motorcycle|commute|office|work|ride|car|bus|walk)\b/i],
];

/** Pull times like "8:30", "8 am", "6pm", "18:00" (in order of appearance). */
export function times(text) {
  const out = [];
  const re = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\b/gi;
  let m;
  while ((m = re.exec(text))) {
    let h = +m[1]; const min = +(m[2] || 0), ap = (m[3] || "").toLowerCase();
    if (!m[2] && !ap) continue;                       // bare numbers are not times
    if (h > 23 || min > 59) continue;
    if (ap.startsWith("p") && h < 12) h += 12;
    if (ap.startsWith("a") && h === 12) h = 0;
    out.push(`${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`);
  }
  return out;
}

export function parseProfile(text) {
  const t = String(text || "");
  const found = [];
  const seg = (SEG_WORDS.find(([, re]) => re.test(t)) || ["commuter"])[0];
  const p = { ...SEGMENTS[seg].defaults };
  const city = CITIES.find((c) => new RegExp(`\\b${c.name}\\b`, "i").test(t));
  const ts = times(t);
  const num = (re) => { const m = t.match(re); return m ? +m[1].replace(/,/g, "") : null; };
  found.push(["segment", SEGMENTS[seg].name]);
  if (city) found.push(["city", city.name]);

  if (seg === "commuter") {
    if (/\b(car|drive)\b/i.test(t)) p.mode = "Car"; else if (/\b(bus|walk|metro|train)\b/i.test(t)) p.mode = "Walk + bus"; else p.mode = "Motorbike";
    found.push(["mode", p.mode]);
    if (ts[0]) { p.depart = ts[0]; found.push(["leave home", ts[0]]); }
    if (ts[1]) { p.ret = ts[1]; found.push(["leave work", ts[1]]); }
    const trip = num(/(\d+)\s*(?:min|minutes)/i); if (trip) { p.trip = trip; found.push(["trip", trip + " min"]); }
    p.hotspot = /underpass|flood|canal road|nala|nullah|low[- ]lying/i.test(t); if (p.hotspot) found.push(["route", "flood-prone underpass"]);
    p.sensitive = /asthma|breath|elderly|child|kids|lungs|allerg/i.test(t); if (p.sensitive) found.push(["health", "smog-sensitive"]);
  } else if (seg === "logistics") {
    p.vehicle = /\bvan\b/i.test(t) ? "Light van" : "Truck (high-sided)"; found.push(["vehicle", p.vehicle]);
    if (/m-?9|hyderabad/i.test(t)) p.route = "M-9 Karachi → Hyderabad"; else if (/m-?3|m-?4|multan/i.test(t)) p.route = "M-3/M-4 Lahore → Multan"; else if (/gt road|n-?5/i.test(t)) p.route = "N-5 GT Road"; else p.route = "M-2 Lahore → Islamabad";
    found.push(["corridor", p.route]);
    if (ts[0]) { p.depart = ts[0]; found.push(["depart", ts[0]]); }
    const hrs = num(/(\d+(?:\.\d)?)\s*(?:h|hr|hrs|hours)\b/i); if (hrs) { p.hours = hrs; found.push(["trip", hrs + " h"]); }
  } else if (seg === "farmer") {
    p.crop = (t.match(/\b(wheat|rice|cotton|vegetables?)\b/i) || [, "Wheat"])[1].replace(/^\w/, (c) => c.toUpperCase()).replace(/^Vegetable$/, "Vegetables");
    p.activity = /spray|pesticide|fungicide/i.test(t) ? "Pesticide spraying" : /irrigat|water/i.test(t) ? "Irrigation" : /harvest|cut/i.test(t) ? "Harvesting" : /sow|plant/i.test(t) ? "Sowing" : p.activity;
    found.push(["crop", p.crop], ["work", p.activity]);
    if (ts[0]) { p.start = ts[0]; found.push(["start", ts[0]]); }
    const dur = num(/(\d+)\s*(?:h|hr|hrs|hours)\b/i); if (dur) { p.dur = dur; found.push(["duration", dur + " h"]); }
  } else if (seg === "construction") {
    p.task = /crane|lift/i.test(t) ? "Crane lifting" : /concrete|pour|slab/i.test(t) ? "Concrete pour" : "General labour"; found.push(["task", p.task]);
    if (ts[0]) { p.start = ts[0]; found.push(["start", ts[0]]); }
    if (ts[1]) { p.end = ts[1]; found.push(["end", ts[1]]); }
    const crew = num(/(\d+)\s*(?:workers|labou?rers|crew|people)/i); if (crew) { p.crew = crew; found.push(["crew", crew]); }
  } else if (seg === "event") {
    p.type = /match|cricket/i.test(t) ? "Cricket match" : /concert/i.test(t) ? "Concert" : /school/i.test(t) ? "School event" : "Wedding / mehndi"; found.push(["event", p.type]);
    if (ts[0]) { p.start = ts[0]; found.push(["starts", ts[0]]); }
    const g = num(/(\d[\d,]*)\s*guests/i); if (g) { p.guests = g; found.push(["guests", g]); }
  }
  const day = /\btomorrow\b|\bkal\b/i.test(t) ? 1 : /day after|parson/i.test(t) ? 2 : 0;
  if (day) found.push(["day", ["today", "tomorrow", "day after"][day]]);
  return { segment: seg, city: city?.id, day, profile: p, found };
}
