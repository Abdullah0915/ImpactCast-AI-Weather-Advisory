/**
 * ImpactCast — boot: theme, hash router (#advisor, #lab, #method, #settings).
 */
import { renderAdvisor } from "./pages/advisor.js";
import { renderLab } from "./pages/lab.js";
import { renderMethod } from "./pages/method.js";
import { renderSettings } from "./pages/settings.js";
import { updateSourcePill } from "./ui/dom.js";

const app = document.getElementById("app");
const PAGES = { advisor: renderAdvisor, lab: renderLab, method: renderMethod, settings: renderSettings };
let cleanup = null;

function theme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("impactcast.theme", t); } catch { /* ignore */ }
}
let saved = null;
try { saved = localStorage.getItem("impactcast.theme"); } catch { /* ignore */ }
theme(saved || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
document.getElementById("themeBtn").onclick = () => { theme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"); route(); };

function route() {
  const page = (location.hash.slice(1) || "advisor").split(/[/?]/)[0];
  const fn = PAGES[page] || renderAdvisor;
  if (cleanup) cleanup();
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.page === (PAGES[page] ? page : "advisor")));
  window.scrollTo(0, 0);
  cleanup = fn(app) || null;
  updateSourcePill();
}
addEventListener("hashchange", route);
route();
