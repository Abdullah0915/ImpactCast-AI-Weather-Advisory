/**
 * Settings — connect an optional LLM (OpenAI-compatible) as the advisory writer.
 */
import { getConfig, setConfig, PRESETS, callLLM } from "../ai/llm.js";
import { toast, esc } from "../ui/dom.js";

export function renderSettings(app) {
  const c = getConfig();
  app.innerHTML = `<div class="doc" style="max-width:820px">
    <div><span class="note">Settings</span><h1>AI writer</h1>
      <p>ImpactCast works fully without an LLM: a built-in writer produces English and Urdu alerts. Connect any OpenAI-compatible model (Ollama with Gemma, OpenAI, Gemini, Groq…) to have it phrase the alerts instead. The engine's decision is passed in and every answer is checked by guardrails.</p></div>
    <div class="card pad" style="display:grid;gap:12px">
      <label class="check" style="font-size:14px"><input type="checkbox" id="en" ${c.enabled ? "checked" : ""}> Use an LLM to write advisories</label>
      <div class="field"><label class="lbl">Provider preset</label><select id="preset">${Object.keys(PRESETS).map((p) => `<option ${p === c.preset ? "selected" : ""}>${p}</option>`).join("")}</select></div>
      <div class="grid2">
        <div class="field"><label class="lbl">Base URL</label><input type="text" id="base" value="${esc(c.base || "")}"></div>
        <div class="field"><label class="lbl">Model</label><input type="text" id="model" value="${esc(c.model || "")}"></div>
      </div>
      <div class="field"><label class="lbl">API key (stored only in this browser)</label><input type="password" id="key" value="${esc(c.key || "")}" autocomplete="off" style="width:100%;border:1px solid var(--line2);border-radius:9px;padding:7px 9px;background:var(--panel)"></div>
      <div class="row"><button class="btn pri" id="save">Save</button><button class="btn" id="test">Test connection</button><span class="note" id="msg"></span></div>
    </div>
    <div class="card pad note">Privacy: profiles and keys never leave your browser except to the LLM endpoint you configure. Local Ollama (<span class="mono">ollama serve</span>, then <span class="mono">OLLAMA_ORIGINS=*</span>) keeps everything on your machine.</div>
  </div>`;
  const $ = (s) => app.querySelector(s);
  const read = () => ({ enabled: $("#en").checked, preset: $("#preset").value, base: $("#base").value.trim(), model: $("#model").value.trim(), key: $("#key").value.trim() });
  $("#preset").onchange = () => { const p = PRESETS[$("#preset").value]; $("#base").value = p.base; $("#model").value = p.model; };
  $("#save").onclick = () => { setConfig(read()); toast("Saved"); };
  $("#test").onclick = async () => {
    $("#msg").textContent = "Testing…";
    try {
      const r = await callLLM(read(), [{ role: "user", content: 'Reply with JSON {"ok":true}' }]);
      $("#msg").textContent = r.json?.ok ? "✓ Connected" : "Connected, but the reply was not JSON";
    } catch (e) { $("#msg").textContent = "✕ " + e.message; }
  };
  return null;
}
