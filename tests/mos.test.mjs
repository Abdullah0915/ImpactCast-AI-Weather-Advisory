// The MOS regression must recover a known error structure and beat the raw forecast.
import assert from "node:assert/strict";
import { syntheticTraining, train, fitRidge, predict } from "../src/ml/mos.js";
import { cityById } from "../src/data/cities.js";

// exact recovery on a noiseless linear problem
const X = [], y = [];
for (let i = 0; i < 200; i++) { const a = Math.sin(i), b = Math.cos(i * 0.7); X.push([1, a, b]); y.push(2 + 3 * a - 1.5 * b); }
const w = fitRidge(X, y, 0);
assert.ok(Math.abs(w[0] - 2) < 1e-6 && Math.abs(w[1] - 3) < 1e-6 && Math.abs(w[2] + 1.5) < 1e-6);
assert.ok(Math.abs(predict(w, [1, 0.5, 0.5]) - (2 + 1.5 - 0.75)) < 1e-6);

for (const id of ["lahore", "karachi", "quetta"]) {
  const m = train(syntheticTraining(cityById(id)).rows);
  assert.ok(m.testML.mae < m.testRaw.mae * 0.9, `${id}: correction should cut test MAE by >10%`);
  console.log(`mos: ${id} test MAE ${m.testRaw.mae.toFixed(2)} → ${m.testML.mae.toFixed(2)} °C`);
}
