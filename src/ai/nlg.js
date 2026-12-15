/**
 * Built-in advisory writer (template NLG) — English + Urdu.
 * Used when no LLM is connected, and as the fallback whenever an LLM answer
 * fails the guardrail checks. It only verbalises what the engine decided.
 */
import { HAZARDS, LEVELS, SEGMENTS, fmtTime } from "../engine/profiles.js";

const DAY_EN = ["today", "tomorrow", "the day after"], DAY_UR = ["آج", "کل", "پرسوں"];
const ACT_UR = { "Pesticide spraying": "اسپرے", Irrigation: "آبپاشی", Harvesting: "کٹائی", Sowing: "بوائی" };
const urDigits = (s) => String(s).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);

const SEG_TIP = {
  farmer: { rain: ["don't spray within 6 hours of rain", "بارش سے ۶ گھنٹے پہلے تک اسپرے نہ کریں"], wind: ["don't spray in gusty wind — drift wastes chemical", "تیز ہوا میں اسپرے نہ کریں"], heat: ["work early morning and keep workers hydrated", "صبح سویرے کام کریں اور پانی کا انتظام رکھیں"] },
  logistics: { rain: ["slow down and keep extra braking distance", "رفتار کم رکھیں اور بریک کے لیے زیادہ فاصلہ رکھیں"], fog: ["check motorway closures before leaving and use fog lights", "روانگی سے پہلے موٹروے کی بندش چیک کریں اور فوگ لائٹس جلائیں"] },
  construction: { rain: ["cover fresh concrete and secure scaffolding", "تازہ کنکریٹ ڈھانپیں اور سہاروں کو محفوظ کریں"], heat: ["give the crew water and shade breaks every hour", "مزدوروں کو ہر گھنٹے پانی اور سائے میں وقفہ دیں"] },
  event: { rain: ["keep a covered area ready", "ڈھکی ہوئی جگہ تیار رکھیں"], heat: ["arrange water and shaded seating", "پانی اور سایہ دار نشستوں کا انتظام رکھیں"] },
};
const tip = (seg, h, k) => (SEG_TIP[seg]?.[h] || TIP[h])[k];
const TIP = {
  rain: ["carry rain gear and avoid underpasses", "رین کوٹ ساتھ رکھیں اور انڈرپاس سے بچیں"],
  storm: ["stay away from open ground, trees and poles during lightning", "آسمانی بجلی کے دوران کھلی جگہ، درختوں اور کھمبوں سے دور رہیں"],
  wind: ["take care on flyovers and secure loose items", "فلائی اوور پر احتیاط کریں اور ڈھیلی چیزیں باندھ لیں"],
  heat: ["carry water and avoid the sun from 12 to 4 pm", "پانی ساتھ رکھیں اور دوپہر ۱۲ سے ۴ بجے تک دھوپ سے بچیں"],
  cold: ["wear warm layers and gloves", "گرم کپڑے اور دستانے پہنیں"],
  fog: ["use fog lights and keep a long gap", "فوگ لائٹس جلائیں اور گاڑیوں میں فاصلہ رکھیں"],
  smog: ["wear an N95 mask and keep windows closed", "این ۹۵ ماسک پہنیں اور کھڑکیاں بند رکھیں"],
};

export function detail(h, x) {
  const v = x.v;
  switch (h) {
    case "rain": return `up to ${v} mm/h`;
    case "storm": return "thunderstorm";
    case "wind": return `gusts to ${Math.round(v)} km/h`;
    case "heat": return `feels like ${Math.round(v)} °C`;
    case "cold": return `down to ${Math.round(v)} °C`;
    case "fog": return `visibility down to ${v >= 1000 ? (v / 1000).toFixed(1) + " km" : Math.round(v) + " m"}`;
    case "smog": return `PM2.5 ≈ ${Math.round(v)} µg/m³`;
  }
}
const win = (x) => (x.from == null ? "" : `${fmtTime(x.from)}–${fmtTime(x.to + 1)}`);

function actionEn(seg, rec, profile, day) {
  if (rec.kind === "keep" && rec.level >= 2) return "Postpone if you can — no low-risk window in the next 3 days";
  if (rec.kind === "keep") return "Go ahead as planned";
  if (rec.kind === "route") return "Take the longer route and avoid the underpass";
  if (rec.kind === "mode") return seg === "event" ? "Book the marquee / indoor backup now" : "Use a car or ride-hail instead of your motorbike";
  if (seg === "farmer") return `Move ${profile.activity.toLowerCase()} to ${rec.label.replace("Today", "today").replace("Tomorrow", "tomorrow").replace("Day after", "the day after")}`;
  if (seg === "construction") return rec.id === "tomorrow" ? "Move the critical work to tomorrow" : rec.id === "early" ? "Start the shift early at 06:00" : "Split the shift and rest at midday";
  return rec.label.replace(/ \(.*\)$/, "");
}
function actionUr(seg, rec, profile, day) {
  const t = rec.windows?.[rec.trip ?? 0]?.[0];
  if (rec.kind === "keep" && rec.level >= 2) return "اگر ممکن ہو تو کام مؤخر کریں — اگلے تین دن میں کوئی محفوظ وقت نہیں";
  if (rec.kind === "keep") return "منصوبے کے مطابق جائیں";
  if (rec.kind === "route") return "انڈرپاس والا راستہ چھوڑ کر متبادل راستہ اختیار کریں";
  if (rec.kind === "mode") return seg === "event" ? "ابھی شامیانہ یا اِن ڈور متبادل بک کر لیں" : "آج موٹر سائیکل کے بجائے گاڑی یا رائیڈ ہیلنگ استعمال کریں";
  const hh = urDigits(fmtTime(t));
  if (seg === "commuter") return `${rec.trip ? "دفتر" : "گھر"} سے ${hh} بجے نکلیں`;
  if (seg === "logistics") return `روانگی ${hh} بجے کریں`;
  if (seg === "farmer") return `${ACT_UR[profile.activity] || "کام"} ${DAY_UR[Math.floor(t / 24)]} ${urDigits(fmtTime(t % 24))} بجے کریں`;
  if (seg === "construction") return rec.id === "tomorrow" ? "اہم کام کل پر منتقل کریں" : rec.id === "early" ? "کام صبح ۶ بجے شروع کریں" : "دوپہر میں کام روک کر وقفہ رکھیں";
  return `تقریب ${hh} بجے شروع کریں`;
}

/**
 * @returns {{send_alert:boolean, overall_risk:string, recommended_option:string, message_en:string, message_ur:string, reasons:string[], reasoning_summary:string, writer:string}}
 */
export function writeAdvisory(result, segId, profile) {
  const { plan, recommended: rec, keep, top, day } = result;
  const lvl = LEVELS[plan.level];
  if (!top.length || plan.level === 0) {
    return { send_alert: false, overall_risk: lvl.id, recommended_option: "Keep plan", writer: "built-in",
      message_en: `No action needed: weather looks fine for your plans ${DAY_EN[day]}.`,
      message_ur: `${DAY_UR[day]} موسم سے کوئی خاص خطرہ نہیں — منصوبے کے مطابق جائیں۔`, reasons: [], reasoning_summary: "No hazard reaches an impact threshold inside your exposure window." };
  }
  const main = top[0], h = HAZARDS[main.id];
  const pct = Math.round(main.p * 100);
  const second = top[1] && top[1].level > 0 ? top[1] : null;
  let en = `${actionEn(segId, rec, profile, day)}. ${h.name} ${win(main) ? "from " + win(main) + " " : ""}(${detail(main.id, main)}${main.id === "rain" || main.id === "storm" ? `, ${pct}% likely` : ""}) means ${SEGMENTS[segId].impacts[main.id] || "disruption"}.`;
  if (rec.kind === "keep" || rec.kind === "shift") en += ` ${rec.kind === "keep" ? "Also" : "And"} ${tip(segId, main.id, 0)}.`;
  if (second) en += ` Watch for ${HAZARDS[second.id].name.toLowerCase()} too.`;
  let ur = `${actionUr(segId, rec, profile, day)}۔ ${main.from == null ? "" : urDigits(fmtTime(main.from)) + " سے " + urDigits(fmtTime(main.to + 1)) + " بجے تک"} ${h.ur} کا خطرہ ہے${main.id === "rain" || main.id === "storm" ? ` (${urDigits(pct)}٪ امکان)` : ""}۔ ${tip(segId, main.id, 1)}۔`;
  if (second) ur += ` ${HAZARDS[second.id].ur} سے بھی محتاط رہیں۔`;
  const save = keep.ec - rec.ec;
  const reasons = top.slice(0, 4).map((x) => `${HAZARDS[x.id].name}: ${detail(x.id, x)}${win(x) ? " at " + win(x) : ""} → ${LEVELS[x.level].id.toLowerCase()} (${SEGMENTS[segId].impacts[x.id]})`);
  return {
    send_alert: plan.level >= 1, overall_risk: lvl.id, recommended_option: rec.label, writer: "built-in",
    message_en: en, message_ur: ur, reasons,
    reasoning_summary: rec === keep ? "Keeping the plan has the lowest expected cost; precautions reduce the remaining risk." :
      `"${rec.label}" cuts expected losses from Rs ${keep.ec.toLocaleString()} to Rs ${rec.ec.toLocaleString()} (saves ≈ Rs ${save.toLocaleString()}).`,
  };
}
