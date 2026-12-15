/**
 * Pakistan locator map: pre-projected outline + city markers coloured by the
 * risk level the current profile would face there.
 */
import { VIEW, PATH, project } from "./pakistan.js";
import { CITIES } from "../data/cities.js";

const LV = ["var(--G)", "var(--Y)", "var(--O)", "var(--R)"];
const SIDE = { lahore: "r", faisalabad: "l", islamabad: "r", peshawar: "l", multan: "l", quetta: "r", karachi: "r" };

export function mapSVG(selected, levels = {}) {
  let s = `<svg viewBox="30 10 ${VIEW.w - 40} ${VIEW.h - 20}" role="img" aria-label="Map of Pakistan with city risk levels">`;
  s += `<path d="${PATH}" fill="var(--panel2)" stroke="var(--line2)" stroke-width="1.6" stroke-linejoin="round"/>`;
  for (const c of CITIES) {
    const [x, y] = project(c.lon, c.lat), lv = levels[c.id];
    const on = c.id === selected;
    s += `<g class="mcity" data-city="${c.id}" style="cursor:pointer">`;
    if (on) s += `<circle cx="${x}" cy="${y}" r="16" fill="none" stroke="var(--ink)" stroke-width="2"><animate attributeName="r" values="12;18;12" dur="2.4s" repeatCount="indefinite"/></circle>`;
    s += `<circle cx="${x}" cy="${y}" r="${on ? 9 : 7}" fill="${lv == null ? "var(--muted)" : LV[lv]}" stroke="var(--panel)" stroke-width="2.5"/>`;
    const right = SIDE[c.id] !== "l";
    s += `<text x="${x + (right ? 13 : -13)}" y="${y + 4}" font-size="${on ? 14 : 12.5}" font-weight="${on ? 700 : 500}" text-anchor="${right ? "start" : "end"}" fill="var(--ink)" paint-order="stroke" stroke="var(--panel)" stroke-width="4">${c.name}</text></g>`;
  }
  return s + `</svg>`;
}
