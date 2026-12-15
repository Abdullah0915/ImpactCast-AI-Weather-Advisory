/**
 * Optional LLM advisory writer (any OpenAI-compatible chat-completions API:
 * Ollama local/cloud, OpenAI, Gemini's OpenAI endpoint, Groq, …).
 *
 * Design rule: the rules engine decides, the LLM only writes. The prompt
 * hands the model the engine's verdict and the guardrails reject any answer
 * that changes the risk level, invents a different option, or breaks format —
 * in which case the built-in writer's text is used instead.
 * The API key stays in this browser's localStorage and is sent only to the
 * endpoint the user configured.
 */
import { HAZARDS, LEVELS, SEGMENTS, fmtTime } from "../engine/profiles.js";
import { detail } from "./nlg.js";

const KEY = "impactcast.llm";
export const PRESETS = {
  "Ollama (local)": { base: "http://localhost:11434/v1", model: "gemma3:4b" },
  "Ollama Cloud": { base: "https://ollama.com/v1", model: "gpt-oss:20b" },
  "OpenAI": { base: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  "Google Gemini": { base: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.0-flash" },
  "Groq": { base: "https://api.groq.com/openai/v1", model: "llama-3.1-8b-instant" },
};
export function getConfig() { try { return JSON.parse(localStorage.getItem(KEY)) || { enabled: false, preset: "Ollama (local)", ...PRESETS["Ollama (local)"], key: "" }; } catch { return { enabled: false }; } }
export function setConfig(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* private mode */ } }

export const SYSTEM_PROMPT = `You are the advisory writer for an impact-based weather service in Pakistan.
A rules engine has ALREADY decided the risk level and the best plan. Your only job is to write the alert.

Rules:
- Use only the data provided. Do not invent rainfall, places, roads, times or numbers.
- Keep overall_risk and recommended_option EXACTLY as given by the engine.
- message_en: under 60 words, plain English, start with the action.
- message_ur: the same advice in Urdu script (not Roman Urdu), under 60 words.
- State uncertainty honestly ("likely", "possible") from the probabilities.
- If overall_risk is GREEN set send_alert to false.
- Return valid JSON only, matching the output schema.`;

export const OUTPUT_SCHEMA = { send_alert: "boolean", overall_risk: "GREEN|YELLOW|ORANGE|RED", recommended_option: "string (copy from engine)", message_en: "string", message_ur: "string", reasoning_summary: "string" };

/** Structured, compact prompt input built from the engine result. */
export function buildInput(result, segId, profile, cityName) {
  const seg = SEGMENTS[segId];
  return {
    location: cityName, segment: seg.name, day: ["today", "tomorrow", "day after"][result.day], profile,
    exposure_windows: result.plan.windows.map(([s, e, n]) => ({ name: n, from: fmtTime(s), to: fmtTime(e) })),
    hazards: result.top.map((x) => ({ hazard: HAZARDS[x.id].name, detail: detail(x.id, x), window: x.from == null ? null : `${fmtTime(x.from)}-${fmtTime(x.to + 1)}`, probability_pct: Math.round(x.p * 100), risk: LEVELS[x.level].id, impact: seg.impacts[x.id] })),
    engine_decision: {
      overall_risk: LEVELS[result.plan.level].id,
      recommended_option: result.recommended.label,
      options_ranked: result.options.slice(0, 4).map((o) => ({ option: o.label, risk: LEVELS[o.level].id, expected_cost_rs: o.ec })),
    },
  };
}

export function buildMessages(input) {
  return [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: `INPUT:\n${JSON.stringify(input, null, 1)}\n\nOUTPUT SCHEMA:\n${JSON.stringify(OUTPUT_SCHEMA)}` },
  ];
}

/** Guardrails: returns a list of problems (empty = accepted). */
export function check(out, input) {
  const issues = [];
  if (!out || typeof out !== "object") return ["Response was not JSON"];
  if (out.overall_risk !== input.engine_decision.overall_risk) issues.push(`Risk changed to ${out.overall_risk} (engine: ${input.engine_decision.overall_risk})`);
  if (out.recommended_option !== input.engine_decision.recommended_option) issues.push("Recommended option differs from the engine's choice");
  const words = String(out.message_en || "").split(/\s+/).filter(Boolean).length;
  if (!words) issues.push("Empty English message"); else if (words > 70) issues.push(`English message too long (${words} words)`);
  if (!/[؀-ۿ]/.test(out.message_ur || "")) issues.push("Urdu message missing or not in Urdu script");
  if (input.engine_decision.overall_risk === "GREEN" && out.send_alert) issues.push("send_alert must be false for GREEN");
  return issues;
}

export async function callLLM(cfg, messages) {
  const r = await fetch(cfg.base.replace(/\/$/, "") + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cfg.key ? { Authorization: `Bearer ${cfg.key}` } : {}) },
    body: JSON.stringify({ model: cfg.model, messages, temperature: 0.2, response_format: { type: "json_object" } }),
  });
  if (!r.ok) throw new Error(`LLM HTTP ${r.status}`);
  const j = await r.json();
  const text = j.choices?.[0]?.message?.content || "";
  const m = text.match(/\{[\s\S]*\}/);
  return { raw: text, json: m ? JSON.parse(m[0]) : null };
}
