const TYPE_MAP = {
  HKQuantityTypeIdentifierStepCount: { kind: "ejercicio", metric: "steps", unit: "count" },
  HKQuantityTypeIdentifierDistanceWalkingRunning: { kind: "ejercicio", metric: "distanceKm", unit: "km" },
  HKQuantityTypeIdentifierActiveEnergyBurned: { kind: "ejercicio", metric: "activeKcal", unit: "kcal" },
  HKQuantityTypeIdentifierHeartRate: { kind: "cardiovascular", metric: "heartRate", unit: "count/min" },
  HKQuantityTypeIdentifierRestingHeartRate: { kind: "cardiovascular", metric: "restingHeartRate", unit: "count/min" },
  HKQuantityTypeIdentifierBodyMass: { kind: "progreso", metric: "weightKg", unit: "kg" },
  HKQuantityTypeIdentifierBodyFatPercentage: { kind: "progreso", metric: "bodyFatPercent", unit: "%" },
  HKQuantityTypeIdentifierHeight: { kind: "progreso", metric: "heightCm", unit: "cm" }
};
const dateValue = value => {
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
};
export function parseAppleHealthExport(xmlText) {
  if (typeof DOMParser === "undefined") throw new Error("Este navegador no puede leer el archivo XML de Apple Health.");
  if (typeof xmlText !== "string" || xmlText.length < 20 || xmlText.length > 150 * 1024 * 1024)
    throw new Error("El XML está vacío o supera el límite de 150 MB.");
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  if (doc.querySelector("parsererror") || doc.documentElement?.tagName !== "HealthData")
    throw new Error("El archivo no parece ser un export.xml válido de Apple Salud.");
  const records = [];
  const seen = new Set();
  for (const node of doc.querySelectorAll("Record")) {
    const type = node.getAttribute("type");
    const spec = TYPE_MAP[type];
    if (!spec) continue;
    const start = dateValue(node.getAttribute("startDate"));
    const end = dateValue(node.getAttribute("endDate")) || start;
    const raw = Number(node.getAttribute("value"));
    if (!start || !Number.isFinite(raw)) continue;
    let value = raw;
    if (type === "HKQuantityTypeIdentifierDistanceWalkingRunning") {
      const unit = node.getAttribute("unit") || "";
      value = unit === "m" ? raw / 1000 : unit === "mi" ? raw * 1.609344 : raw;
    } else if (type === "HKQuantityTypeIdentifierHeight") {
      const unit = node.getAttribute("unit") || "";
      value = unit === "m" ? raw * 100 : unit === "in" ? raw * 2.54 : raw;
    } else if (type === "HKQuantityTypeIdentifierBodyMass") {
      const unit = node.getAttribute("unit") || "";
      value = unit === "lb" ? raw * 0.45359237 : raw;
    } else if (type === "HKQuantityTypeIdentifierBodyFatPercentage") {
      value = raw * 100;
    }
    const day = start.slice(0, 10);
    const key = `${type}|${start}|${end}|${value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    records.push({
      id: `apple-health:${btoa(unescape(encodeURIComponent(key))).replace(/[^a-zA-Z0-9]/g,"").slice(0,90)}`,
      kind: spec.kind, createdAt: start, updatedAt: end,
      source: "apple-health-import",
      data: { date: day, metric: spec.metric, value: Number(value.toFixed(3)), unit: spec.unit,
        sourceName: node.getAttribute("sourceName") || "Apple Health",
        sourceBundleId: node.getAttribute("sourceBundleId") || "" }
    });
  }
  for (const node of doc.querySelectorAll('Record[type="HKCategoryTypeIdentifierSleepAnalysis"]')) {
    const start = dateValue(node.getAttribute("startDate"));
    const end = dateValue(node.getAttribute("endDate")) || start;
    if (!start || !end) continue;
    const minutes = Math.max(0, (Date.parse(end)-Date.parse(start))/60000);
    if (!minutes) continue;
    records.push({id:`apple-health:sleep:${start}:${end}`,kind:"sueno",createdAt:start,updatedAt:end,
      source:"apple-health-import",data:{date:start.slice(0,10),start,end,durationMinutes:Number(minutes.toFixed(1)),
      sleepStage:node.getAttribute("value")||"unknown",sourceName:node.getAttribute("sourceName")||"Apple Health"}});
  }
  for (const node of doc.querySelectorAll("Workout")) {
    const start = dateValue(node.getAttribute("startDate"));
    const end = dateValue(node.getAttribute("endDate")) || start;
    if (!start) continue;
    const duration = Number(node.getAttribute("duration"));
    const kcal = Number(node.getAttribute("totalEnergyBurned"));
    const distance = Number(node.getAttribute("totalDistance"));
    records.push({
      id: `apple-health:workout:${start}:${node.getAttribute("workoutActivityType")}`.replace(/[^a-zA-Z0-9:_-]/g,""),
      kind: "ejercicio", createdAt: start, updatedAt: end, source: "apple-health-import",
      data: { date: start.slice(0,10), activity: node.getAttribute("workoutActivityType") || "Entrenamiento",
        durationMinutes: Number.isFinite(duration) ? Number(duration.toFixed(1)) : null,
        activeKcal: Number.isFinite(kcal) ? kcal : null,
        distanceKm: Number.isFinite(distance) ? Number((distance/1000).toFixed(3)) : null,
        sourceName: node.getAttribute("sourceName") || "Apple Health" }
    });
  }
  return records;
}
