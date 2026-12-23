// NIÚMI · Integración registro de comidas → cálculo nutricional.
// Convierte un cálculo confirmado (natural-food-nutrition) en datos persistibles
// del registro `nutricion`: totales en los campos que ya suma el resumen diario
// más un snapshot trazable por ingrediente. El snapshot queda atado a la
// descripción y al perfil que lo calculó; si cualquiera cambia, deja de ser
// aplicable y nunca debe reutilizarse en silencio.
const MACROS = ["calories", "protein", "carbs", "fat"];
const number = value => typeof value !== "boolean" && value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
// Un desglose válido: gramos positivos y nutrientes no negativos y
// razonables. Un snapshot con -50 g o -100 kcal que «suma» por cancelación
// es corrupción (importación/sincronización), no un cálculo explicable.
const validItem = item => !!item?.foodId || !!item?.catalogFoodId
  ? number(item.grams) !== null && number(item.grams) > 0 && number(item.grams) <= 100000
    && MACROS.every(key => number(item.nutrients?.[key]) !== null
      && number(item.nutrients[key]) >= 0 && number(item.nutrients[key]) <= 1000000)
  : false;
const round = value => Number(value.toFixed(2));

export function createMealNutritionCalculation({ profileId, description, nutrition, calculatedAt = new Date().toISOString() } = {}) {
  if (!profileId || typeof description !== "string" || !description.trim()) return null;
  if (nutrition?.status !== "calculated" || !nutrition.totals || !Array.isArray(nutrition.items) || !nutrition.items.length) return null;
  if (nutrition.items.some(item => item?.status !== "calculated" || !validItem(item))) return null;
  const totals = Object.fromEntries(MACROS.map(key => [key, number(nutrition.totals[key])]));
  if (MACROS.some(key => totals[key] === null || totals[key] < 0 || totals[key] > 1000000)) return null;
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
    // Aproximado si algún ingrediente entró por medida casera estándar;
    // el snapshot lo conserva para que el historial no lo presente exacto.
    approximate: nutrition.approximate === true || nutrition.items.some(item => item.approximate === true),
    items: nutrition.items.map(item => ({
      catalogFoodId: String(item.foodId),
      foodName: String(item.foodName || ""),
      grams: round(Number(item.grams)),
      quantityMethod: item.quantityMethod || null,
      quantity: number(item.quantity),
      unit: item.unit || null,
      gramsPerUnit: number(item.gramsPerUnit),
      gramsRange: Array.isArray(item.gramsRange) ? item.gramsRange.map(value => round(Number(value))) : null,
      approximate: item.approximate === true,
      quantityLabel: item.quantityLabel || null,
      quantitySource: item.quantitySource || null,
      nutrients: Object.fromEntries(MACROS.map(key => [key, round(Number(item.nutrients[key]))])),
      source: item.source || null,
      sourceReference: item.sourceReference || null
    }))
  };
}

export function isMealNutritionCalculationCurrent(calculation, { profileId, description } = {}) {
  if (!calculation
    || calculation.status !== "calculated"
    || String(calculation.profileId || "") !== String(profileId || "")
    || calculation.description !== description
    || !Array.isArray(calculation.items) || !calculation.items.length
    || calculation.items.some(item => !item?.catalogFoodId || !validItem(item))
    || MACROS.some(key => number(calculation.totals?.[key]) === null || number(calculation.totals[key]) < 0 || number(calculation.totals[key]) > 1000000)) return false;
  // El desglose persistido debe seguir sumando los totales del snapshot; un
  // snapshot alterado o corrupto (importación, sincronización) no se re-adjunta.
  return MACROS.every(key => {
    const sum = round(calculation.items.reduce((acc, item) => acc + Number(item.nutrients[key]), 0));
    return Math.abs(sum - Number(calculation.totals[key])) <= 0.05;
  });
}

// Devuelve una copia de `data` lista para persistir, con coherencia
// totales↔desglose garantizada:
// - Cálculo vigente y totales del formulario ausentes o iguales a los
//   calculados: se adjuntan totales y snapshot.
// - Totales editados a mano (cualquier campo presente que difiera del
//   cálculo, incluido vaciarlo): mandan los valores manuales y el snapshot
//   se descarta, para no guardar un desglose que ya no explica los totales
//   ni sobrescribir en silencio la edición de la persona.
// - Cálculo viejo, de otro perfil o inconsistente: nunca se adjunta, y un
//   snapshot que viniera dentro de `data` tampoco sobrevive.
export function attachMealNutritionCalculation(data = {}, calculation, { profileId, description } = {}) {
  const { nutritionCalculation: _discarded, ...rest } = data;
  if (!isMealNutritionCalculationCurrent(calculation, { profileId, description })) return rest;
  const manuallyEdited = MACROS.some(key => key in rest
    && (number(rest[key]) === null || Math.abs(number(rest[key]) - Number(calculation.totals[key])) > 0.01));
  if (manuallyEdited) return rest;
  return {
    ...rest,
    ...Object.fromEntries(MACROS.map(key => [key, calculation.totals[key]])),
    nutritionCalculation: calculation
  };
}

// Al invalidar un cálculo (descripción, ficha o gramos cambiaron), los totales
// del formulario que provienen de ese cálculo dejan de ser válidos: se vacían
// para que un recálculo fallido al guardar no los persista como si fueran
// manuales. Un total editado a mano (distinto del calculado) se conserva,
// igual que en attachMealNutritionCalculation los valores manuales mandan.
export function clearStaleCalculatedTotals(values = {}, calculation) {
  const next = { ...values };
  if (!calculation?.totals) return next;
  for (const key of MACROS) {
    const current = number(next[key]);
    const calculated = number(calculation.totals[key]);
    if (key in next && current !== null && calculated !== null && Math.abs(current - calculated) <= 0.01) next[key] = "";
  }
  return next;
}

// Al abrir un registro para editarlo, el único cálculo pendiente válido es el
// snapshot propio del registro, y solo si sigue vigente para su descripción y
// perfil. El cálculo de otra comida que estuviera en el formulario/panel se
// descarta: nunca debe aplicarse ni tener precedencia sobre este registro.
export function pendingCalculationForEditedMeal(data = {}, { profileId } = {}) {
  const calculation = data?.nutritionCalculation;
  return isMealNutritionCalculationCurrent(calculation, { profileId, description: data?.food }) ? calculation : null;
}
