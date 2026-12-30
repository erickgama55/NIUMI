// NIÚMI · Integración registro de comidas → cálculo nutricional.
const MACROS = ["calories", "protein", "carbs", "fat"];
const OPTIONAL_NUTRIENTS = ["fiber", "sodium"];
const ALL_NUTRIENTS = [...MACROS, ...OPTIONAL_NUTRIENTS];
const number = value => typeof value !== "boolean" && value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
const validItem = item => (!!item?.foodId || !!item?.catalogFoodId)
  && number(item.grams) !== null && number(item.grams) > 0 && number(item.grams) <= 100000
  && MACROS.every(key => number(item.nutrients?.[key]) !== null && number(item.nutrients[key]) >= 0 && number(item.nutrients[key]) <= 1000000)
  && OPTIONAL_NUTRIENTS.every(key => item.nutrients?.[key] === null || item.nutrients?.[key] === undefined || (number(item.nutrients[key]) !== null && number(item.nutrients[key]) >= 0 && number(item.nutrients[key]) <= 1000000));
const round = value => Number(value.toFixed(2));
const totalsValid = totals => MACROS.every(key => number(totals?.[key]) !== null && number(totals[key]) >= 0 && number(totals[key]) <= 1000000)
  && OPTIONAL_NUTRIENTS.every(key => totals?.[key] === null || totals?.[key] === undefined || (number(totals[key]) !== null && number(totals[key]) >= 0 && number(totals[key]) <= 1000000));

export function createMealNutritionCalculation({ profileId, description, nutrition, calculatedAt = new Date().toISOString() } = {}) {
  if (!profileId || typeof description !== "string" || !description.trim()) return null;
  if (nutrition?.status !== "calculated" || !nutrition.totals || !Array.isArray(nutrition.items) || !nutrition.items.length) return null;
  if (nutrition.items.some(item => item?.status !== "calculated" || !validItem(item)) || !totalsValid(nutrition.totals)) return null;
  for (const key of ALL_NUTRIENTS) {
    const total = nutrition.totals[key] ?? null;
    const values = nutrition.items.map(item => item.nutrients[key] ?? null);
    if (total === null) { if (values.some(value => value !== null)) return null; continue; }
    if (values.some(value => value === null)) return null;
    const sum = round(values.reduce((acc, value) => acc + Number(value), 0));
    if (Math.abs(sum - total) > 0.05) return null;
  }
  const totals = Object.fromEntries(ALL_NUTRIENTS.map(key => [key, nutrition.totals[key] ?? null]));
  return {
    status: "calculated", profileId: String(profileId), description, calculatedAt, totals,
    approximate: nutrition.approximate === true || nutrition.items.some(item => item.approximate === true),
    items: nutrition.items.map(item => ({
      catalogFoodId: String(item.foodId), foodName: String(item.foodName || ""), grams: round(Number(item.grams)),
      quantityMethod: item.quantityMethod || null, quantity: number(item.quantity), unit: item.unit || null,
      gramsPerUnit: number(item.gramsPerUnit), gramsRange: Array.isArray(item.gramsRange) ? item.gramsRange.map(value => round(Number(value))) : null,
      approximate: item.approximate === true, quantityLabel: item.quantityLabel || null, quantitySource: item.quantitySource || null,
      nutrients: Object.fromEntries(ALL_NUTRIENTS.map(key => [key, item.nutrients[key] ?? null])),
      source: item.source || null, sourceReference: item.sourceReference || null
    }))
  };
}

export function isMealNutritionCalculationCurrent(calculation, { profileId, description } = {}) {
  if (!calculation || calculation.status !== "calculated" || String(calculation.profileId || "") !== String(profileId || "")
    || calculation.description !== description || !Array.isArray(calculation.items) || !calculation.items.length
    || calculation.items.some(item => !item?.catalogFoodId || !validItem(item)) || !totalsValid(calculation.totals)) return false;
  return ALL_NUTRIENTS.every(key => {
    const total = calculation.totals[key] ?? null;
    const values = calculation.items.map(item => item.nutrients?.[key] ?? null);
    if (total === null) return values.every(value => value === null);
    if (values.some(value => value === null)) return false;
    const sum = round(values.reduce((acc, value) => acc + Number(value), 0));
    return Math.abs(sum - Number(total)) <= 0.05;
  });
}

export function attachMealNutritionCalculation(data = {}, calculation, { profileId, description } = {}) {
  const { nutritionCalculation: _discarded, ...rest } = data;
  if (!isMealNutritionCalculationCurrent(calculation, { profileId, description })) return rest;
  const manuallyEdited = ALL_NUTRIENTS.some(key => key in rest
    && (calculation.totals[key] === null || number(rest[key]) === null || Math.abs(number(rest[key]) - Number(calculation.totals[key])) > 0.01));
  if (manuallyEdited) return rest;
  return { ...rest, ...Object.fromEntries(ALL_NUTRIENTS.map(key => [key, calculation.totals[key]])), nutritionCalculation: calculation };
}

export function clearStaleCalculatedTotals(values = {}, calculation) {
  const next = { ...values };
  if (!calculation?.totals) return next;
  for (const key of ALL_NUTRIENTS) {
    const current = number(next[key]), calculated = number(calculation.totals[key]);
    if (key in next && current !== null && calculated !== null && Math.abs(current - calculated) <= 0.01) next[key] = "";
  }
  return next;
}

export function pendingCalculationForEditedMeal(data = {}, { profileId } = {}) {
  const calculation = data?.nutritionCalculation;
  return isMealNutritionCalculationCurrent(calculation, { profileId, description: data?.food }) ? calculation : null;
}
