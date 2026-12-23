// NIÚMI · conciliación del flujo de comidas: planificar no equivale a consumir.
const numberOrNull = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
function isTodayRecord(record, current, day) {
  const timestamp = Date.parse(record.createdAt || "");
  if (!Number.isFinite(timestamp) || timestamp > current.getTime()) return false;
  const date = new Date(timestamp);
  const key = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  return key === day;
}
export function selectDailyNutritionRecords(records = [], { profileId = null, now = new Date() } = {}) {
  const current = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(current.getTime())) return [];
  const day = [current.getFullYear(), String(current.getMonth() + 1).padStart(2, "0"), String(current.getDate()).padStart(2, "0")].join("-");
  const scoped = records.filter(record => {
    if (record?.kind !== "nutricion" || (profileId !== null && String(record.profileId || "owner") !== String(profileId || "owner"))) return false;
    return isTodayRecord(record, current, day);
  });
  // Bebidas de hidratación: con estimación explícita y razonable se integran;
  // endulzadas sin gramos, con miel/edulcorante o sin confirmar se proyectan
  // como pendientes (nutrientes faltantes), nunca como cero ni día completo.
  // Se proyectan como registros de solo lectura; nunca se guardan duplicados.
  const hydrationToday = records.filter(record =>
    record?.kind === "hidratacion"
    && (profileId === null || String(record.profileId || "owner") === String(profileId || "owner"))
    && isTodayRecord(record, current, day));
  const hasUsableEstimate = record => {
    const estimate = record.data?.nutritionEstimate;
    return estimate?.status === "calculated"
      && ["calories", "protein", "carbs", "fat"].every(key => numberOrNull(estimate[key]) !== null && numberOrNull(estimate[key]) >= 0)
      && numberOrNull(estimate.carbs) <= 1000
      && numberOrNull(estimate.calories) <= 4000;
  };
  const needsNutritionConfirmation = record =>
    ["Con azúcar", "Con miel", "Con edulcorante", "No sé / no recuerdo"].includes(record.data?.sweetening);
  const beverages = hydrationToday.filter(hasUsableEstimate).map(record => ({
    ...record,
    kind: "nutricion",
    source: "hydration-sugar-estimate",
    originalKind: "hidratacion",
    data: {
      calories: record.data.nutritionEstimate.calories,
      protein: record.data.nutritionEstimate.protein,
      carbs: record.data.nutritionEstimate.carbs,
      fat: record.data.nutritionEstimate.fat,
      notes: "Estimación de bebida basada en gramos de azúcar declarados por el usuario.",
      hydrationRecordId: record.id
    }
  }));
  const pendingBeverages = hydrationToday
    .filter(record => !hasUsableEstimate(record) && needsNutritionConfirmation(record))
    .map(record => ({
      ...record,
      kind: "nutricion",
      source: "hydration-pending-estimate",
      originalKind: "hidratacion",
      data: {
        notes: "Bebida endulzada sin estimación nutricional confirmada; sus nutrientes quedan pendientes, no en cero.",
        hydrationRecordId: record.id,
        drink: record.data?.drink || null,
        sweetening: record.data?.sweetening || null
      }
    }));
  const seenPlans = new Set();
  const uniqueMeals = scoped.filter(record => {
    const planId = String(record.data?.plannedMealId || record.data?.sourcePlanId || "").trim();
    if (!planId) return true;
    if (seenPlans.has(planId)) return false;
    seenPlans.add(planId);
    return true;
  });
  return [...uniqueMeals, ...beverages, ...pendingBeverages];
}
export function isEstimatedNutritionRecord(record) {
  if (record?.kind !== "nutricion") return false;
  return record.source === "smart-meals" || record.source === "hydration-sugar-estimate" || /estimaci[oó]n|estimad[oa]|aproximad[oa]/i.test(String(record.data?.notes || ""));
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
  const pendingBeverageCount = meals.filter(record => record.source === "hydration-pending-estimate").length;
  return {
    meals,
    count: meals.length,
    totals,
    pendingBeverageCount,
    unestimatedCount: pendingBeverageCount,
    complete: meals.length > 0 && pendingBeverageCount === 0
      && Object.values(totals).every(total => total?.complete === true)
  };
}
export function findPlannedMealConsumption(records = [], planId) {
  const id = String(planId || "").trim();
  if (!id) return null;
  return records.find(record => record?.kind === "nutricion" && String(record.data?.plannedMealId || record.data?.sourcePlanId || "") === id) || null;
}
