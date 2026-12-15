/**
 * Advisor page — profile in, personalised impact-based advice out.
 */
import { state, persist, getSeries } from "../state.js";
import { CITIES, cityById } from "../data/cities.js";
import { SCENARIOS, generate } from "../data/scenarios.js";
import { SEGMENTS, HAZARDS, LEVELS, fmtTime } from "../engine/profiles.js";
import { evaluate, nowIndex } from "../engine/engine.js";
import { writeAdvisory } from "../ai/nlg.js";
import { parseProfile } from "../ai/parser.js";
import { getConfig, buildInput, buildMessages, check, callLLM, SYSTEM_PROMPT } from "../ai/llm.js";
import { timeline, forecast, cellTip } from "../ui/charts.js";
import { mapSVG } from "../ui/map.js";
import { corrector } from "../ml/mos.js";
import { toast, openModal, esc, updateSourcePill } from "../ui/dom.js";

const L = ["G", "Y", "O", "R"];
let cur = null;      // { series, res, adv, input, llm }
let seq = 0;

export function renderAdvisor(app) {
  app.innerHTML = `<div class="adv">
    <div class="col">
      <div class="card pad">
        <h3>Where & when</h3>
        <div class="minimap" id="map"></div>
        <label class="lbl" style="margin-top:6px">City</label>
        <select class="sel" id="city">${CITIES.map((c) => `<option value="${c.id}">${c.name} · ${c.ur}</option>`).join("")}</select>
        <label class="lbl" style="margin-top:10px">Weather data</label>
        <div class="seg" id="src"><button data-v="live">Live forecast</button><button data-v="scenario">Scenario</button></div>
        <div id="scen" style="margin-top:10px"></div>
        <label class="lbl" style="margin-top:10px">Plan for</label>
        <div class="seg" id="day"><button data-v="0">Today</button><button data-v="1">Tomorrow</button><button data-v="2">Day after</button></div>
      </div>
      <div class="card pad">
        <h3>Who is exposed?</h3>
        <div class="segs" id="segs">${Object.entries(SEGMENTS).map(([k, s]) => `<button class="segb" data-seg="${k}"><span>${s.icon}</span>${s.name.split(" ").at(-1)}</button>`).join("")}</div>
        <div class="ask" style="margin-top:12px">
          <label class="lbl" style="margin:0">✦ Describe your day — the AI fills the form</label>
          <textarea id="ask" placeholder="e.g. I ride my motorbike in Lahore at 8:30 am through the Canal Road underpass and leave work at 6 pm. I have asthma."></textarea>
          <div class="row"><button class="btn pri sm" id="askBtn">✦ Understand</button><span class="note" id="askNote"></span></div>
          <div class="found" id="found"></div>
        </div>
        <div class="grid2" id="form" style="margin-top:12px"></div>
      </div>
    </div>

    <div class="col">
      <div class="hero" id="hero"></div>
      <div class="card tl"><h3>Impact timeline <small>next 72 hours · your plan is outlined above the grid</small></h3><div id="tl"></div>
        <div class="legend"><span><i style="background:var(--G)"></i>Green</span><span><i style="background:var(--Y)"></i>Yellow · be aware</span><span><i style="background:var(--O)"></i>Orange · be prepared</span><span><i style="background:var(--R)"></i>Red · act now</span><span><i style="background:var(--ink2)"></i>your plan</span><span><i style="border:2px dashed var(--brand)"></i>recommended</span></div></div>
      <div class="card tl"><h3>Forecast <small id="fcNote"></small></h3><div class="charts" id="fc"></div></div>
      <div class="card"><div class="pad" style="padding-bottom:4px"><h3>Options compared <small>expected cost = chance of harm × your loss + cost of changing plan</small></h3></div><div id="opts"></div></div>
    </div>

    <div class="col">
      <div class="card pad">
        <h3>Alert preview <small><span class="seg" id="lang" style="display:inline-flex;padding:2px"><button data-v="en">EN</button><button data-v="ur">اردو</button><button data-v="both">Both</button></span></small></h3>
        <div class="phone"><div class="screen" id="phone"></div></div>
      </div>
      <div class="card pad">
        <h3>Why this advice</h3>
        <ul class="why" id="why"></ul>
        <p class="note" id="sum" style="margin:10px 0"></p>
        <div class="row" style="justify-content:space-between"><span class="ai-status" id="aiStatus"></span><button class="btn sm" id="inspect" style="white-space:nowrap">⌕ Inspect AI</button></div>
      </div>
    </div>
  </div>`;
  bind(app);
  refresh();
  const onResize = () => cur && drawCharts();
  addEventListener("resize", onResize);
  return () => removeEventListener("resize", onResize);
}

function bind(app) {
  const $ = (s) => app.querySelector(s);
  $("#city").onchange = (e) => setState({ city: e.target.value });
  $("#map").onclick = (e) => { const g = e.target.closest("[data-city]"); if (g) setState({ city: g.dataset.city }); };
  $("#src").onclick = (e) => { const b = e.target.closest("button"); if (b) setState({ source: b.dataset.v }); };
  $("#day").onclick = (e) => { const b = e.target.closest("button"); if (b) setState({ day: +b.dataset.v }); };
  $("#segs").onclick = (e) => { const b = e.target.closest("[data-seg]"); if (b) setState({ seg: b.dataset.seg }); };
  $("#lang").onclick = (e) => { const b = e.target.closest("button"); if (b) { state.lang = b.dataset.v; persist(); paintPhone(); paintLang(); } };
  $("#inspect").onclick = inspect;
  $("#askBtn").onclick = () => {
    const r = parseProfile($("#ask").value);
    state.seg = r.segment;
    state.profiles[r.segment] = { ...state.profiles[r.segment], ...r.profile };
    if (r.city) state.city = r.city;
    state.day = r.day;
    $("#found").innerHTML = r.found.map(([k, v]) => `<span><b>${esc(k)}</b>${esc(v)}</span>`).join("");
    $("#askNote").textContent = getConfig().enabled ? "parsed locally; LLM refines on next run" : `${r.found.length} details understood`;
    persist();
    refresh();
  };
  // tooltip on timeline cells
  const tip = document.createElement("div");
  tip.className = "tip"; tip.hidden = true; document.body.appendChild(tip);
  $("#tl").addEventListener("mousemove", (e) => {
    const c = e.target.closest(".cell");
    if (!c || !cur) { tip.hidden = true; return; }
    tip.innerHTML = cellTip(cur.series, cur.res, +c.dataset.i, c.dataset.h);
    tip.hidden = false;
    tip.style.left = Math.min(innerWidth - 270, e.clientX + 14) + "px"; tip.style.top = e.clientY + 14 + "px";
  });
  $("#tl").addEventListener("mouseleave", () => (tip.hidden = true));
}

function setState(p) { Object.assign(state, p); persist(); refresh(); }

async function refresh() {
  const my = ++seq;
  const app = document.querySelector(".adv");
  if (!app) return;
  const wasLive = state.source === "live";
  paintControls();
  const series = await getSeries();
  if (my !== seq) return;
  if (wasLive && state.source !== "live") toast("Live data unreachable — showing scenario data instead");
  paintControls();
  updateSourcePill();
  const profile = state.profiles[state.seg];
  const corr = state.mosOn && state.mos ? corrector(state.mos) : null;
  const now = series.source === "live" ? nowIndex(series) : nowIndex(series);
  const res = evaluate(series, state.seg, profile, state.day, { now, correct: corr });
  const adv = writeAdvisory(res, state.seg, profile);
  const input = buildInput(res, state.seg, profile, cityById(state.city).name);
  cur = { series, res, adv, input, llm: null, now, corr };
  paintForm(); paintHero(); drawCharts(); paintOptions(); paintPhone(); paintWhy(); paintMap();
  // optional LLM rewrite, guarded
  const cfg = getConfig();
  if (cfg.enabled && cfg.base) {
    setAi("writing with " + cfg.model + "…", "var(--Y)");
    try {
      const out = await callLLM(cfg, buildMessages(input));
      if (my !== seq) return;
      const issues = check(out.json, input);
      cur.llm = { ...out, issues };
      if (!issues.length) { cur.adv = { ...adv, ...out.json, reasons: adv.reasons, writer: cfg.model }; paintPhone(); paintWhy(); }
      else paintWhy();
    } catch (e) { if (my === seq) { cur.llm = { error: e.message, issues: ["LLM call failed: " + e.message] }; paintWhy(); } }
  }
}

function paintControls() {
  const $ = (s) => document.querySelector(s);
  $("#city").value = state.city;
  [...$("#src").children].forEach((b) => b.classList.toggle("on", b.dataset.v === state.source));
  [...$("#day").children].forEach((b) => b.classList.toggle("on", +b.dataset.v === state.day));
  document.querySelectorAll(".segb").forEach((b) => b.classList.toggle("on", b.dataset.seg === state.seg));
  paintLang();
  const sc = $("#scen");
  if (state.source === "scenario") {
    if (!sc.dataset.built) {
      sc.dataset.built = 1;
      sc.innerHTML = `<div class="chips" id="scChips">${SCENARIOS.map((s) => `<button class="chip" data-v="${s.id}" title="${esc(s.blurb)}">${s.icon} ${esc(s.name)}</button>`).join("")}</div>
        <label class="lbl" style="margin-top:10px">Intensity <b id="intOut" class="mono"></b></label><input type="range" id="int" min="0.5" max="1.5" step="0.1">
        <p class="note" style="margin:4px 0 0">Synthetic data for what-if testing — not a real forecast.</p>`;
      sc.querySelector("#scChips").onclick = (e) => { const b = e.target.closest("button"); if (b) setState({ scenario: b.dataset.v }); };
      let t;
      sc.querySelector("#int").oninput = (e) => { sc.querySelector("#intOut").textContent = "×" + (+e.target.value).toFixed(1); clearTimeout(t); t = setTimeout(() => setState({ intensity: +e.target.value }), 120); };
    }
    sc.hidden = false;
    sc.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b.dataset.v === state.scenario));
    sc.querySelector("#int").value = state.intensity;
    sc.querySelector("#intOut").textContent = "×" + (+state.intensity).toFixed(1);
  } else sc.hidden = true;
}
function paintLang() { document.querySelectorAll("#lang button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.lang)); }

function paintForm() {
  const seg = SEGMENTS[state.seg], p = state.profiles[state.seg], form = document.querySelector("#form");
  form.innerHTML = seg.fields.map((f) => {
    if (f.type === "checkbox") return `<label class="check"><input type="checkbox" data-k="${f.key}" ${p[f.key] ? "checked" : ""}> ${esc(f.label)}</label>`;
    const input = f.type === "select" ? `<select data-k="${f.key}">${f.options.map((o) => `<option ${o === p[f.key] ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`
      : `<input type="${f.type}" data-k="${f.key}" value="${esc(p[f.key])}" ${f.min != null ? `min="${f.min}"` : ""} ${f.max != null ? `max="${f.max}"` : ""}>`;
    return `<div class="field" ${f.type === "select" && f.options.some((o) => o.length > 16) ? 'style="grid-column:1/-1"' : ""}><label class="lbl">${esc(f.label)}</label>${input}</div>`;
  }).join("");
  form.querySelectorAll("[data-k]").forEach((el) => el.addEventListener("change", () => {
    const f = seg.fields.find((x) => x.key === el.dataset.k);
    p[f.key] = f.type === "checkbox" ? el.checked : f.type === "number" ? Number(el.value) : el.value;
    persist(); refresh();
  }));
}

function paintHero() {
  const { res, series, adv } = cur, lv = res.plan.level, city = cityById(state.city);
  const main = res.top[0];
  const day = ["Today", "Tomorrow", "Day after"][state.day];
  const head = lv === 0 ? `No significant weather impact for your plan` : `${HAZARDS[main.id].name} ${["", "could affect", "will likely disrupt", "threatens"][lv]} your plan`;
  const hero = document.querySelector("#hero");
  hero.style.setProperty("--lv", `var(--${L[lv]})`);
  const peak = (k, f) => { const hrs = res.plan.hours; return hrs.length ? f(hrs.map((i) => series[k][i])) : "–"; };
  hero.innerHTML = `<div class="lvbadge ${L[lv]}">${LEVELS[lv].id}<small>${LEVELS[lv].say}</small></div>
    <div><div class="note">${day} · ${city.name} · ${SEGMENTS[state.seg].name}</div><h1>${esc(head)}</h1><p><b>Do this:</b> ${esc(adv.message_en.split(". ")[0])}.</p></div>
    <div class="kv"><span>Feels like<b>${peak("at", (a) => Math.round(Math.max(...a)))}°</b></span><span>Rain<b>${peak("p", (a) => Math.max(...a).toFixed(1))}</b></span><span>PM2.5<b>${peak("pm", (a) => Math.round(Math.max(...a)))}</b></span><span>Visibility<b>${peak("vis", (a) => { const v = Math.min(...a); return v >= 1000 ? (v / 1000).toFixed(1) + "km" : Math.round(v) + "m"; })}</b></span></div>`;
}

function drawCharts() {
  const tl = document.querySelector("#tl"), fc = document.querySelector("#fc");
  if (!tl) return;
  tl.innerHTML = timeline(cur.series, cur.res, tl.clientWidth || 800, { now: cur.series.source === "live" ? cur.now : null });
  fc.innerHTML = forecast(cur.series, cur.res, fc.clientWidth || 800, cur.corr);
  const s = cur.series;
  document.querySelector("#fcNote").textContent = s.source === "live" ? `Open-Meteo · ECMWF IFS 0.25° + CAMS air quality · fetched ${new Date(s.fetchedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : `synthetic scenario: ${SCENARIOS.find((x) => x.id === s.scenario).name} ×${s.intensity}`;
}

function paintOptions() {
  const { res } = cur, max = Math.max(...res.options.map((o) => o.ec), 1);
  const rows = res.options.slice(0, 6);
  document.querySelector("#opts").innerHTML = `<table class="opts"><tr><th>Option</th><th>Risk</th><th>Main hazard</th><th style="width:34%">Expected cost</th></tr>${rows.map((o) => {
    const h = Object.entries(o.hazards).filter(([, x]) => x.sev > 0).sort((a, b) => b[1].level - a[1].level || b[1].exp - a[1].exp)[0];
    return `<tr class="${o === res.recommended ? "best" : ""}"><td>${esc(o.label)}${o === res.recommended ? '<span class="rec">RECOMMENDED</span>' : ""}</td><td><span class="lv ${L[o.level]}">${LEVELS[o.level].id}</span></td>
      <td class="note">${h ? HAZARDS[h[0]].icon + " " + HAZARDS[h[0]].name : "—"}</td>
      <td><div class="row"><div class="ecbar" style="flex:1"><i style="width:${(o.ec / max) * 100}%"></i></div><span class="mono" style="min-width:86px;text-align:right">Rs ${o.ec.toLocaleString()}</span></div></td></tr>`;
  }).join("")}</table>`;
}

function paintPhone() {
  if (!cur) return;
  const { adv, res } = cur, lv = res.plan.level, city = cityById(state.city);
  const first = res.plan.windows[0]?.[0] ?? 8, sendAt = fmtTime(Math.max(0, first - 1));
  const head = `<div class="bh ${L[lv]}" style="background:var(--${L[lv]})">${lv ? "⚠" : "✓"} ${LEVELS[lv].id} · ${esc(city.name)}</div>`;
  const en = `<div class="bt">${esc(adv.message_en)}</div>`, ur = `<div class="bt ur">${esc(adv.message_ur)}</div>`;
  document.querySelector("#phone").innerHTML = `<div class="notch"><span>${sendAt}</span><span>●●● ▮</span></div>
    <div class="appbar">◎ ImpactCast <small>${adv.send_alert ? "alert" : "daily check"}</small></div>
    <div class="bubble">${head}${state.lang !== "ur" ? en : ""}${state.lang !== "en" ? ur : ""}<div class="bf"><span>${["Today", "Tomorrow", "Day after"][state.day]} · ${SEGMENTS[state.seg].name}</span><span>${sendAt}</span></div></div>`;
}

function setAi(text, color) { document.querySelector("#aiStatus").innerHTML = `<i class="dot" style="background:${color}"></i><span>${text}</span>`; }

function paintWhy() {
  const { adv, res, llm } = cur;
  document.querySelector("#why").innerHTML = adv.reasons.length
    ? res.top.slice(0, 4).map((x, i) => `<li><i style="background:var(--${L[x.level]})"></i><span>${esc(adv.reasons[i])}</span></li>`).join("")
    : `<li><i style="background:var(--G)"></i><span>No hazard crosses an impact threshold for this profile.</span></li>`;
  document.querySelector("#sum").textContent = adv.reasoning_summary;
  const cfg = getConfig();
  if (!cfg.enabled) setAi(`Writer: <b>built-in NLG</b> (connect an LLM in Settings)`, "var(--brand)");
  else if (llm?.issues?.length) setAi(`<b>${esc(cfg.model)}</b> rejected by guardrails → built-in text`, "var(--R)");
  else if (llm) setAi(`Writer: <b>${esc(cfg.model)}</b> · guardrails passed`, "var(--G)");
}

function paintMap() {
  const levels = {};
  const prof = state.profiles[state.seg];
  for (const c of CITIES) {
    let s = null;
    if (cur.series.source === "scenario") s = c.id === state.city ? cur.series : generate(c.id, state.scenario, state.intensity);
    else if (state.liveCache[c.id]) s = state.liveCache[c.id].data;
    if (s) levels[c.id] = evaluate(s, state.seg, prof, state.day).plan.level;
  }
  document.querySelector("#map").innerHTML = mapSVG(state.city, levels);
}

function inspect() {
  if (!cur) return;
  const { input, adv, llm } = cur;
  const checks = llm ? (llm.issues.length ? llm.issues : ["Risk level matches engine", "Recommended option matches engine", "English under 70 words", "Urdu script present"]) : ["No LLM connected — the built-in writer verbalises the engine result directly, so it cannot contradict it"];
  openModal(`<div class="mhead"><h2>AI inspector</h2><span class="note">rules decide · AI writes · guardrails check</span><button class="btn sm" style="margin-left:auto" data-close>Close</button></div>
    <div class="mbody">
      <div><b>1 · Engine decision</b> (deterministic)<pre class="code">${esc(JSON.stringify(input.engine_decision, null, 2))}</pre></div>
      <div><b>2 · Prompt sent to the LLM</b> (system + structured input)<pre class="code">${esc(SYSTEM_PROMPT)}\n\nINPUT:\n${esc(JSON.stringify({ ...input, engine_decision: "…see above" }, null, 1))}</pre></div>
      <div><b>3 · Guardrails</b><ul class="checks">${checks.map((c) => `<li class="${llm?.issues?.length ? "bad" : ""}">${esc(c)}</li>`).join("")}</ul></div>
      <div><b>4 · Output used</b> (writer: ${esc(adv.writer)})<pre class="code">${esc(JSON.stringify({ send_alert: adv.send_alert, overall_risk: adv.overall_risk, recommended_option: adv.recommended_option, message_en: adv.message_en, message_ur: adv.message_ur }, null, 2))}</pre></div>
      ${llm?.raw ? `<div><b>Raw LLM response</b><pre class="code">${esc(llm.raw)}</pre></div>` : ""}
    </div>`);
}
