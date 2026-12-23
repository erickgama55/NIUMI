import { hasCoherentSugarEstimate } from "./food-flow-engine.mjs";
const numeric = value => typeof value !== "boolean" && value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;

export function summarizeHydrationRecords(records = [], { profileId = null, now = new Date() } = {}) {
  const current = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(current.getTime())) return { totalMl: 0, count: 0, byDrink: [], estimatedSugarGrams: 0, estimatedCalories: 0, estimatedCount: 0, unestimatedCount: 0, invalidAmountCount: 0 };
  const day = [current.getFullYear(), String(current.getMonth() + 1).padStart(2, "0"), String(current.getDate()).padStart(2, "0")].join("-");
  const seenIds = new Set();
  const entries = records.filter(record => {
    if (record?.kind !== "hidratacion") return false;
    if (profileId !== null && String(record.profileId || "owner") !== String(profileId || "owner")) return false;
    // Dedupe dentro del perfil: el mismo id en otro perfil no borra esta agua.
    if (record?.id) {
      const key = `${record.profileId || "owner"}:${record.kind}:${record.id}`;
      if (seenIds.has(key)) return false;
      seenIds.add(key);
    }
    const timestamp = Date.parse(record.createdAt || "");
    if (!Number.isFinite(timestamp) || timestamp > current.getTime()) return false;
    const date = new Date(timestamp);
    const key = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
    return key === day;
  });
  const groups = new Map();
  let totalMl = 0, estimatedSugarGrams = 0, estimatedCalories = 0, estimatedCount = 0, unestimatedCount = 0, invalidAmountCount = 0;
  for (const record of entries) {
    const amount = numeric(record.data?.amount);
    const validAmount = amount !== null && amount > 0 && amount <= 20000;
    if (validAmount) totalMl += amount;
    else invalidAmountCount++;
    const drink = String(record.data?.drink || "Otra bebida");
    groups.set(drink, (groups.get(drink) || 0) + (validAmount ? amount : 0));
    const estimate = record.data?.nutritionEstimate;
    const grams = numeric(estimate?.carbs);
    const calories = numeric(estimate?.calories);
    if (hasCoherentSugarEstimate(record) && grams !== null && calories !== null) {
      estimatedSugarGrams += grams;
      estimatedCalories += calories;
      estimatedCount++;
    } else if (["Con azúcar", "Con miel", "Con edulcorante", "No sé / no recuerdo"].includes(record.data?.sweetening)) {
      unestimatedCount++;
    }
  }
  return {
    totalMl,
    count: entries.length,
    byDrink: [...groups.entries()].map(([drink, amountMl]) => ({ drink, amountMl })).sort((a,b) => b.amountMl-a.amountMl || a.drink.localeCompare(b.drink,"es")),
    estimatedSugarGrams: Number(estimatedSugarGrams.toFixed(2)),
    estimatedCalories: Number(estimatedCalories.toFixed(2)),
    estimatedCount,
    unestimatedCount,
    invalidAmountCount
  };
}
