// Deriva nutrientes únicamente cuando el usuario declara gramos de azúcar.
export function attachHydrationNutritionEstimate(data = {}) {
  const next = { ...data };
  delete next.nutritionEstimate;
  const grams = String(next.sweetenerGrams ?? "").trim();
  if (next.sweetening === "Con azúcar" && grams !== "" && Number.isFinite(Number(grams)) && Number(grams) >= 0) {
    const sugarGrams = Number(grams);
    next.nutritionEstimate = {
      status: "calculated",
      calories: Number((sugarGrams * 4).toFixed(2)),
      carbs: sugarGrams,
      protein: 0,
      fat: 0,
      basis: "azúcar declarada por el usuario · 4 kcal/g"
    };
  }
  return next;
}
