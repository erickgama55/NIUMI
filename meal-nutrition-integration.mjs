// NIÚMI · Integración registro de comidas → cálculo nutricional.
// Convierte un cálculo confirmado (natural-food-nutrition) en datos persistibles
// del registro `nutricion`: totales en los campos que ya suma el resumen diario
// más un snapshot trazable por ingrediente. El snapshot queda atado a la
// descripción y al perfil que lo calculó; si cualquiera cambia, deja de ser
// aplicable y nunca debe reutilizarse en silencio.
const MACROS = ["calories", "protein", "carbs", "fat"];
const number = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
const round = value => Number(value.toFixed(2));

export function createMealNutritionCalculation({ profileId, description, nutrition, calculatedAt = new Date().toISOString() } = {}) {
  if (!profileId || typeof description !== "string" || !description.trim()) return null;
  if (nutrition?.status !== "calculated" || !nutrition.totals || !Array.isArray(nutrition.items) || !nutrition.items.length) return null;
  if (nutrition.items.some(item => item?.status !== "calculated" || !item.foodId || number(item.grams) === null || MACROS.some(key => number(item.nutrients?.[key]) === null))) return null;
  const totals = Object.fromEntries(MACROS.map(key => [key, number(nutrition.totals[key])]));
  if (MACROS.some(key => totals[key] === null || totals[key] < 0)) return null;
  // Los totales deben ser la suma del desglose; si no cuadran, no se persiste
  // un cálculo que el resumen diario no pueda explicar.
  for (const key of MACROS) {
    const sum = round(nutrition.items.reduce((acc, item) => acc + Number(item.nutrients[key]), 0));
    if (Math.abs(sum - totals[key]) > 0.05) return null;
  }
  return {
    status: "calculated",
    profileId: String(profileId),
    description,
    calculatedAt,
    totals,
    items: nutrition.items.map(item => ({
      catalogFoodId: String(item.foodId),
      foodName: String(item.foodName || ""),
      grams: round(Number(item.grams)),
      quantityMethod: item.quantityMethod || null,
      nutrients: Object.fromEntries(MACROS.map(key => [key, round(Number(item.nutrients[key]))])),
      source: item.source || null,
      sourceReference: item.sourceReference || null
    }))
  };
}

export function isMealNutritionCalculationCurrent(calculation, { profileId, description } = {}) {
  return !!calculation
    && calculation.status === "calculated"
    && String(calculation.profileId || "") === String(profileId || "")
    && calculation.description === description
    && MACROS.every(key => number(calculation.totals?.[key]) !== null);
}

// Devuelve una copia de `data` con los totales calculados y el snapshot.
// Si el cálculo no corresponde a este perfil/descripción, devuelve `data`
// intacto: un cálculo viejo o de otro perfil jamás se adjunta.
export function attachMealNutritionCalculation(data = {}, calculation, { profileId, description } = {}) {
  if (!isMealNutritionCalculationCurrent(calculation, { profileId, description })) return { ...data };
  return {
    ...data,
    ...Object.fromEntries(MACROS.map(key => [key, calculation.totals[key]])),
    nutritionCalculation: calculation
  };
}
