/**
 * Pilot cities. `climate` drives the synthetic scenario generator (December
 * baseline); `hotspots` are known flood-prone / fog-prone points used as route
 * vulnerabilities in the commuter and logistics templates.
 */
export const CITIES = [
  { id: "lahore", name: "Lahore", ur: "لاہور", lat: 31.5204, lon: 74.3587,
    climate: { tmean: 13.5, tamp: 6.5, rh: 70, pm: 190, fog: 0.75, wind: 8 },
    hotspots: ["Canal Road underpass", "Lakshmi Chowk", "Shimla Pahari"] },
  { id: "karachi", name: "Karachi", ur: "کراچی", lat: 24.8607, lon: 67.0011,
    climate: { tmean: 21.5, tamp: 5.5, rh: 55, pm: 85, fog: 0.05, wind: 16 },
    hotspots: ["Nagan Chowrangi", "Shahrah-e-Faisal (Drigh Road)", "II Chundrigar Road"] },
  { id: "islamabad", name: "Islamabad", ur: "اسلام آباد", lat: 33.6844, lon: 73.0479,
    climate: { tmean: 11, tamp: 7.5, rh: 62, pm: 70, fog: 0.25, wind: 9 },
    hotspots: ["Nullah Leh crossing", "Zero Point interchange", "Faizabad"] },
  { id: "faisalabad", name: "Faisalabad", ur: "فیصل آباد", lat: 31.4504, lon: 73.135,
    climate: { tmean: 13, tamp: 7, rh: 72, pm: 170, fog: 0.7, wind: 7 },
    hotspots: ["Jhang Road", "Clock Tower bazaars"] },
  { id: "multan", name: "Multan", ur: "ملتان", lat: 30.1575, lon: 71.5249,
    climate: { tmean: 14, tamp: 7, rh: 70, pm: 210, fog: 0.8, wind: 6 },
    hotspots: ["Chowk Kumharanwala", "Bosan Road"] },
  { id: "peshawar", name: "Peshawar", ur: "پشاور", lat: 34.0151, lon: 71.5249,
    climate: { tmean: 12, tamp: 7.5, rh: 65, pm: 120, fog: 0.35, wind: 7 },
    hotspots: ["Ring Road", "Hayatabad toll plaza"] },
  { id: "quetta", name: "Quetta", ur: "کوئٹہ", lat: 30.1798, lon: 66.975,
    climate: { tmean: 5, tamp: 8, rh: 45, pm: 60, fog: 0.05, wind: 12 },
    hotspots: ["Sariab Road", "Airport Road"] },
];
export const cityById = (id) => CITIES.find((c) => c.id === id) || CITIES[0];
