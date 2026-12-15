/** Small DOM helpers shared by the pages. */
import { state } from "../state.js";
import { SCENARIOS } from "../data/scenarios.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let tt;
export function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 3200);
}

export function openModal(html) {
  const m = document.getElementById("modal");
  m.innerHTML = `<div class="mbox">${html}</div>`;
  m.hidden = false;
  const close = () => { m.hidden = true; m.innerHTML = ""; removeEventListener("keydown", onKey); };
  const onKey = (e) => e.key === "Escape" && close();
  addEventListener("keydown", onKey);
  m.onclick = (e) => { if (e.target === m || e.target.closest("[data-close]")) close(); };
}

export function updateSourcePill() {
  const p = document.getElementById("srcPill");
  if (state.source === "live") { p.className = "src-pill live"; p.innerHTML = "<i></i>Live · Open-Meteo"; }
  else { p.className = "src-pill"; p.innerHTML = `<i></i>Scenario data (synthetic) · ${esc(SCENARIOS.find((s) => s.id === state.scenario)?.name)}`; }
}
