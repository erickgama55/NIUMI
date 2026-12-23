// Deriva nutrientes únicamente cuando el usuario declara gramos de azúcar
// razonables (0–1000 g). Normaliza la coma decimal («1,5» → 1.5) y limpia los
// gramos fantasma cuando el endulzado no los usa («Sin endulzar», «No aplica»…).
export const MAX_SWEETENER_GRAMS = 1000;
const USES_SWEETENER = new Set(["Con azúcar", "Con miel", "Con edulcorante"]);

export function parseSweetenerGrams(value) {
  const text = String(value ?? "").trim().replace(",", ".");
  if (text === "") return null;
  const grams = Number(text);
  return Number.isFinite(grams) && grams >= 0 && grams <= MAX_SWEETENER_GRAMS ? grams : null;
}

export function attachHydrationNutritionEstimate(data = {}) {
  const next = { ...data };
  delete next.nutritionEstimate;
  if (!USES_SWEETENER.has(next.sweetening)) {
    if ("sweetenerGrams" in next) next.sweetenerGrams = "";
    return next;
  }
  const grams = parseSweetenerGrams(next.sweetenerGrams);
  if (grams !== null) next.sweetenerGrams = String(grams);
  if (next.sweetening === "Con azúcar" && grams !== null) {
    next.nutritionEstimate = {
      status: "calculated",
      calories: Number((grams * 4).toFixed(2)),
      carbs: grams,
      protein: 0,
      fat: 0,
      basis: "azúcar declarada por el usuario · 4 kcal/g"
    };
  }
  return next;
}
