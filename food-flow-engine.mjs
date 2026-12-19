// NIÚMI · conciliación del flujo de comidas: planificar no equivale a consumir.
const numberOrNull = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
export function selectDailyNutritionRecords(records = [], { profileId = null, now = new Date() } = {}) {
  const current = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(current.getTime())) return [];
  const day = [current.getFullYear(), String(current.getMonth() + 1).padStart(2, "0"), String(current.getDate()).padStart(2, "0")].join("-");
  const scoped = records.filter(record => {
    if (record?.kind !== "nutricion" || (profileId !== null && String(record.profileId || "owner") !== String(profileId || "owner"))) return false;
    const timestamp = Date.parse(record.createdAt || "");
    if (!Number.isFinite(timestamp) || timestamp > current.getTime()) return false;
    const date = new Date(timestamp);
    const key = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
    return key === day;
  });
  const seenPlans = new Set();
  return scoped.filter(record => {
    const planId = String(record.data?.plannedMealId || record.data?.sourcePlanId || "").trim();
    if (!planId) return true;
    if (seenPlans.has(planId)) return false;
    seenPlans.add(planId);
    return true;
  });
}
export function isEstimatedNutritionRecord(record) {
  if (record?.kind !== "nutricion") return false;
  return record.source === "smart-meals" || /estimaci[oó]n|estimad[oa]|aproximad[oa]/i.test(String(record.data?.notes || ""));
}
export function summarizeDailyNutrition(records = [], options = {}) {
  const meals = selectDailyNutritionRecords(records, options);
  const totals = {};
  for (const key of ["calories", "protein", "carbs", "fat"]) {
    const values = meals.map(record => numberOrNull(record.data?.[key]));
    const known = values.filter(value => value !== null);
    const estimated = meals.filter((record, index) => values[index] !== null && isEstimatedNutritionRecord(record)).length;
    totals[key] = known.length ? { value: known.reduce((sum, value) => sum + value, 0), known: known.length, confirmed: known.length - estimated, estimated, missing: values.length - known.length, complete: known.length === values.length && estimated === 0, includesEstimates: estimated > 0 } : null;
  }
  return { meals, count: meals.length, totals };
}
export function findPlannedMealConsumption(records = [], planId) {
  const id = String(planId || "").trim();
  if (!id) return null;
  return records.find(record => record?.kind === "nutricion" && String(record.data?.plannedMealId || record.data?.sourcePlanId || "") === id) || null;
}
