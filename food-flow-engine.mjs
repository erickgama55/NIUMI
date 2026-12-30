// NIÚMI · conciliación del flujo de comidas: planificar no equivale a consumir.
const numberOrNull = value => typeof value !== "boolean" && value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
// Nutriente válido para sumar: no negativo y razonable. Un -500 kcal no
// resta del día ni cuenta como dato conocido completo.
const nutrientOrNull = value => {
  const parsed = numberOrNull(value);
  return parsed !== null && parsed >= 0 && parsed <= 1000000 ? parsed : null;
};
// La estimación de bebida solo es usable si es coherente con su origen:
// «Con azúcar», proteína/grasa cero y kcal ≈ 4 × gramos de azúcar. Una
// estimación pegada a un «Sin endulzar» o con 9999 g de proteína es un
// registro corrupto, no azúcar que sumar (ni duplicar).
export function hasCoherentSugarEstimate(record) {
  const estimate = record?.data?.nutritionEstimate;
  // Sin campo sweetening (registro legado) la estimación coherente manda;
  // con endulzado explícito distinto de «Con azúcar» es incoherente.
  const sweetening = record?.data?.sweetening;
  if ((sweetening && sweetening !== "Con azúcar") || estimate?.status !== "calculated") return false;
  const calories = nutrientOrNull(estimate.calories);
  const carbs = nutrientOrNull(estimate.carbs);
  const protein = nutrientOrNull(estimate.protein);
  const fat = nutrientOrNull(estimate.fat);
  return calories !== null && carbs !== null && protein !== null && fat !== null
    && carbs <= 1000 && calories <= 4000 && protein <= 0.01 && fat <= 0.01
    && Math.abs(calories - carbs * 4) <= 0.05;
}
const dedupeById = records => {
  const seen = new Set();
  return records.filter(record => {
    if (!record?.id) return true;
    const key = `${record.profileId || "owner"}:${record.kind}:${record.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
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
  const scoped = dedupeById(records).filter(record => {
    if (record?.kind !== "nutricion" || (profileId !== null && String(record.profileId || "owner") !== String(profileId || "owner"))) return false;
    return isTodayRecord(record, current, day);
  });
  // Bebidas de hidratación: con estimación explícita y razonable se integran;
  // endulzadas sin gramos, con miel/edulcorante o sin confirmar se proyectan
  // como pendientes (nutrientes faltantes), nunca como cero ni día completo.
  // Se proyectan como registros de solo lectura; nunca se guardan duplicados.
  const hydrationToday = dedupeById(records).filter(record =>
    record?.kind === "hidratacion"
    && (profileId === null || String(record.profileId || "owner") === String(profileId || "owner"))
    && isTodayRecord(record, current, day));
  const hasUsableEstimate = hasCoherentSugarEstimate;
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
  return record.source === "smart-meals" || record.source === "hydration-sugar-estimate"
    || record.data?.nutritionCalculation?.approximate === true
    || /estimaci[oó]n|estimad[oa]|aproximad[oa]/i.test(String(record.data?.notes || ""));
}
export function summarizeDailyNutrition(records = [], options = {}) {
  const meals = selectDailyNutritionRecords(records, options);
  const totals = {};
  for (const key of ["calories", "protein", "carbs", "fat", "fiber", "sodium"]) {
    const values = meals.map(record => nutrientOrNull(record.data?.[key]));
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
