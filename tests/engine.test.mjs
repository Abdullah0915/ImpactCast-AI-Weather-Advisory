// Headless tests for the impact engine, scenarios, NLG, guardrails and parser.
// Run: node tests/engine.test.mjs
import assert from "node:assert/strict";
import { generate, aqiFromPm25, SCENARIOS } from "../src/data/scenarios.js";
import { CITIES } from "../src/data/cities.js";
import { SEGMENTS } from "../src/engine/profiles.js";
import { evaluate, sevUp, sevDown, MATRIX } from "../src/engine/engine.js";
import { writeAdvisory } from "../src/ai/nlg.js";
import { buildInput, check } from "../src/ai/llm.js";
import { parseProfile, times } from "../src/ai/parser.js";

// thresholds and matrix
assert.equal(sevUp(9, [0.5, 3, 8]), 3); assert.equal(sevUp(2, [0.5, 3, 8]), 1); assert.equal(sevUp(0.1, [0.5, 3, 8]), 0);
assert.equal(sevDown(150, [1000, 400, 150]), 3); assert.equal(sevDown(5000, [1000, 400, 150]), 0);
assert.equal(MATRIX[3][3], 3); assert.equal(MATRIX[0][3], 0);
assert.equal(aqiFromPm25(9), 50); assert.equal(aqiFromPm25(35.4), 100);

// every city × scenario × segment produces a consistent result and a valid advisory
let n = 0;
const start = new Date("2026-12-15T00:00");
for (const c of CITIES) for (const sc of SCENARIOS) {
  const s = generate(c.id, sc.id, 1, start);
  assert.equal(s.time.length, 72);
  for (const k of ["t", "at", "p", "pp", "g", "vis", "wc", "pm", "aqi"]) assert.ok(s[k].every(Number.isFinite), `${c.id}/${sc.id}: bad ${k}`);
  for (const seg of Object.keys(SEGMENTS)) for (const day of [0, 1]) {
    const p = { ...SEGMENTS[seg].defaults };
    const r = evaluate(s, seg, p, day);
    assert.ok(r.options.length > 0);
    assert.ok(r.options.includes(r.recommended) || r.recommended === r.keep);
    assert.ok(r.recommended.ec <= r.keep.ec, "recommendation never costs more than keeping the plan");
    const a = writeAdvisory(r, seg, p);
    assert.deepEqual(check(a, buildInput(r, seg, p, c.name)), [], `${c.id}/${sc.id}/${seg}: built-in advisory fails guardrails`);
    n++;
  }
}
// determinism
assert.deepEqual(generate("lahore", "monsoon", 1, start), generate("lahore", "monsoon", 1, start));
// monsoon must produce real rain impacts for a motorbike commuter
const mon = evaluate(generate("lahore", "monsoon", 1, start), "commuter", SEGMENTS.commuter.defaults, 0);
assert.ok(mon.plan.level >= 2 && mon.top[0].id === "rain");
// guardrails catch an LLM that downgrades the risk
const inp = buildInput(mon, "commuter", SEGMENTS.commuter.defaults, "Lahore");
assert.ok(check({ ...writeAdvisory(mon, "commuter", SEGMENTS.commuter.defaults), overall_risk: "GREEN" }, inp).length > 0);
// parser
assert.deepEqual(times("leave at 8:30 am and back at 6 pm, 18:15"), ["08:30", "18:00", "18:15"]);
const pp = parseProfile("Spraying cotton tomorrow at 9 am for 4 hours near Multan");
assert.equal(pp.segment, "farmer"); assert.equal(pp.city, "multan"); assert.equal(pp.day, 1); assert.equal(pp.profile.start, "09:00"); assert.equal(pp.profile.crop, "Cotton");
assert.equal(parseProfile("Our trucks leave Karachi for Hyderabad at 5:00 on the M-9").profile.route, "M-9 Karachi → Hyderabad");
console.log(`engine: ${n} city × scenario × segment × day evaluations passed guardrails`);
