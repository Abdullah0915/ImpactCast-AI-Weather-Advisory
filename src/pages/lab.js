/**
 * Model Lab — train the MOS bias-correction model in the browser and see how
 * much it improves the raw forecast on held-out data.
 */
import { state } from "../state.js";
import { CITIES, cityById } from "../data/cities.js";
import { fetchTraining } from "../data/openmeteo.js";
import { train, syntheticTraining, FEATURE_NAMES } from "../ml/mos.js";
import { scatter, hourBias, weekSeries, coefBars } from "../ui/charts.js";
import { toast, esc } from "../ui/dom.js";

let model = null;

export function renderLab(app) {
  app.innerHTML = `<div class="lab">
    <div class="col">
      <div class="card pad">
        <h3>Train a bias-correction model</h3>
        <p class="note" style="margin-top:0">Numerical weather models have systematic errors: often too warm at night, too cool in the afternoon. A <b>MOS</b> (model output statistics) regression learns them from past forecasts vs. observations, then corrects new forecasts.</p>
        <label class="lbl">City</label><select class="sel" id="lcity">${CITIES.map((c) => `<option value="${c.id}">${c.name}</option>`).join("")}</select>
        <label class="lbl" style="margin-top:10px">Training data</label>
        <div class="seg" id="lsrc"><button data-v="live">Open-Meteo archive</button><button data-v="synthetic" class="on">Synthetic demo</button></div>
        <p class="note" id="lsrcNote" style="margin:6px 0 0"></p>
        <div class="grid2" style="margin-top:10px">
          <div class="field"><label class="lbl">From</label><input type="text" id="from" value="2025-01-01"></div>
          <div class="field"><label class="lbl">To</label><input type="text" id="to" value="2025-11-30"></div>
        </div>
        <label class="lbl" style="margin-top:10px">Ridge penalty λ <b id="lamOut" class="mono">1</b></label><input type="range" id="lam" min="-2" max="3" step="1" value="0">
        <label class="lbl" style="margin-top:6px">Held-out test share <b id="tfOut" class="mono">27%</b></label><input type="range" id="tf" min="0.1" max="0.5" step="0.01" value="0.27">
        <button class="btn pri" id="trainBtn" style="width:100%;margin-top:12px">▶ Train model</button>
        <div class="prog" style="margin-top:10px"><i id="prog"></i></div>
        <label class="check" style="margin-top:12px"><input type="checkbox" id="useMos"> Apply this correction to temperatures in the Advisor</label>
      </div>
      <div class="card pad note">
        <b>Features (13):</b> raw forecast, hour-of-day and season harmonics, humidity, wind, cloud cover and forecast × hour interactions.<br><br>
        <b>Validation:</b> chronological split — the model never sees the test months.<br><br>
        <b>Real-data result</b> (Lahore, ECMWF IFS 0.25° vs ERA5, Jan–Nov 2025, tested on Sep–Nov): MAE <b>1.10 → 0.92 °C</b> (−17 %).
      </div>
    </div>
    <div class="col" id="res"><div class="card pad note">Press <b>Train model</b> to fit the regression.</div></div>
  </div>`;
  const $ = (s) => app.querySelector(s);
  let src = "synthetic";
  $("#lcity").value = state.city;
  const note = () => ($("#lsrcNote").innerHTML = src === "live" ? "Past ECMWF forecasts (historical-forecast API) vs <b>ERA5 reanalysis</b>, hourly. Needs internet." : "Synthetic year with a known, learnable forecast error — works offline. Not real data.");
  note();
  $("#lsrc").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; src = b.dataset.v; [...$("#lsrc").children].forEach((x) => x.classList.toggle("on", x === b)); note(); };
  $("#lam").oninput = (e) => ($("#lamOut").textContent = 10 ** +e.target.value);
  $("#tf").oninput = (e) => ($("#tfOut").textContent = Math.round(e.target.value * 100) + "%");
  $("#useMos").checked = state.mosOn;
  $("#useMos").onchange = (e) => { if (!model) { e.target.checked = false; toast("Train a model first"); return; } state.mos = model; state.mosOn = e.target.checked; toast(state.mosOn ? "Advisor now uses ML-corrected temperatures" : "Advisor uses raw model temperatures"); };
  $("#trainBtn").onclick = async () => {
    const city = cityById($("#lcity").value), bar = $("#prog");
    bar.style.width = "15%";
    $("#trainBtn").disabled = true; $("#trainBtn").textContent = "Training…";
    try {
      let data;
      if (src === "live") {
        try { data = await fetchTraining(city.id, $("#from").value, $("#to").value); }
        catch (e) { toast("Archive unreachable — using synthetic data"); data = syntheticTraining(city); src = "synthetic"; note(); [...$("#lsrc").children].forEach((x) => x.classList.toggle("on", x.dataset.v === "synthetic")); }
      } else data = syntheticTraining(city);
      bar.style.width = "55%";
      await new Promise((r) => setTimeout(r, 60));
      model = train(data.rows, { lambda: 10 ** +$("#lam").value, testFrac: +$("#tf").value });
      model.city = city; model.source = data.source;
      state.mos = model;
      bar.style.width = "100%";
      paint(app);
    } finally { $("#trainBtn").disabled = false; $("#trainBtn").textContent = "▶ Retrain model"; setTimeout(() => (bar.style.width = "0"), 900); }
  };
  if (state.mos) { model = state.mos; paint(app); }
  const onResize = () => model && paint(app);
  addEventListener("resize", onResize);
  return () => removeEventListener("resize", onResize);
}

function paint(app) {
  const m = model, res = app.querySelector("#res");
  const imp = (1 - m.testML.mae / m.testRaw.mae) * 100;
  res.innerHTML = `
    <div class="kpis">
      <div class="card kpi"><small>Test MAE · raw model</small><b>${m.testRaw.mae.toFixed(2)}°</b><span class="note">${m.testRaw.n.toLocaleString()} hours held out</span></div>
      <div class="card kpi"><small>Test MAE · ML-corrected</small><b style="color:var(--brand)">${m.testML.mae.toFixed(2)}°</b><em>▼ ${imp.toFixed(0)}% error</em></div>
      <div class="card kpi"><small>RMSE raw → ML</small><b>${m.testRaw.rmse.toFixed(2)} → ${m.testML.rmse.toFixed(2)}</b><span class="note">°C</span></div>
      <div class="card kpi"><small>Mean bias raw → ML</small><b>${fmtB(m.testRaw.bias)} → ${fmtB(m.testML.bias)}</b><span class="note">°C</span></div>
    </div>
    <div class="lab2">
      <div class="card pad"><h3>Forecast vs observed <small>test period</small></h3><div id="sc"></div></div>
      <div class="card pad"><h3>Bias by hour of day <small>forecast − observed</small></h3><div id="hb"></div>
        <p class="note">The raw model's error follows the daily cycle; the corrected line stays near zero.</p></div>
    </div>
    <div class="lab2">
      <div class="card pad"><h3>Five test days <small>black observed · orange raw · teal corrected</small></h3><div id="wk"></div></div>
      <div class="card pad"><h3>Learned coefficients <small>ridge weights per feature</small></h3><div id="cf"></div></div>
    </div>
    <p class="note">${esc(m.city.name)} · ${m.source === "live" ? "Open-Meteo historical forecasts vs ERA5" : "synthetic demo data"} · ${m.period[0]} → ${m.period[1]} · tested from ${m.testFrom}</p>`;
  const W = (id) => res.querySelector(id).clientWidth || 500;
  res.querySelector("#sc").innerHTML = scatter(m, W("#sc"), 300);
  res.querySelector("#hb").innerHTML = hourBias(m, W("#hb"), 250);
  res.querySelector("#wk").innerHTML = weekSeries(m, W("#wk"), 220);
  res.querySelector("#cf").innerHTML = coefBars(m.w, FEATURE_NAMES, W("#cf"));
}
const fmtB = (v) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(2);
