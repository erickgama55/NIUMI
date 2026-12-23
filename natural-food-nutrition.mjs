// NIÚMI · Cálculo nutricional conservador para ingredientes confirmados.
// Solo calcula cuando cada ingrediente tiene gramos resolubles y una ficha nutricional
// completa, trazable y con porción de referencia en masa. No completa datos faltantes.
import { parseFoodReferencePortion } from "./food-catalog-quality.mjs";
import { resolveFoodQuantityToGrams } from "./food-equivalences.mjs";

const MACROS = ["calories", "protein", "carbs", "fat"];
const number = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX").trim().replace(/\s+/g, " ");

function foodData(entry) {
  const data = entry?.data && typeof entry.data === "object" ? entry.data : entry;
  if (!data || typeof data !== "object") return null;
  const name = String(data.food || data.name || "").trim();
  const portion = parseFoodReferencePortion(data.portion);
  const values = Object.fromEntries(MACROS.map(key => [key, number(data[key])]));
  const source = String(data.source || data.nutritionSource || "").trim();
  const sourceType = String(data.sourceType || "").trim();
  const sourceReference = String(data.sourceReference || data.sourceReferenceUrl || "").trim();
  const traceable = !!source && (!!sourceType || !!data.verificationStatus || !!data.verificationMethod);
  const complete = MACROS.every(key => values[key] !== null && values[key] >= 0);
  if (!name || !portion.measurable || portion.massGrams === null || !complete || !traceable) return null;
  return {
    id: String(entry.id || data.id || ""),
    name,
    gramsPerReference: portion.massGrams,
    values,
    source,
    sourceType: sourceType || null,
    sourceReference: sourceReference || null,
    basis: data.nutritionBasis || "per-reference-mass"
  };
}

function round(value) {
  return Number(value.toFixed(2));
}

/**
 * ingredients: [{ foodId, grams }] or [{ foodId, quantity, unit, foodName }]
 * catalog: exact-id entries from the local index or saved personal food records.
 * Equivalences must be user-confirmed records accepted by food-equivalences.mjs.
 */
export function calculateNaturalFoodNutrition({ ingredients = [], catalog = [], equivalences = [] } = {}) {
  if (!Array.isArray(ingredients) || !Array.isArray(catalog)) {
    return { status: "invalid_input", totals: null, items: [], pending: [{ reason: "invalid_collections" }] };
  }

  const indexed = new Map(catalog.map(entry => [String(entry?.id || entry?.data?.id || ""), foodData(entry)]).filter(([id, food]) => id && food));
  const items = [];
  const pending = [];

  for (const [index, ingredient] of ingredients.entries()) {
    const foodId = String(ingredient?.foodId || "");
    const food = indexed.get(foodId);
    if (!food) {
      const item = { index, foodId: foodId || null, status: "nutrition_unavailable", reason: "No existe una ficha nutricional completa y trazable para el alimento seleccionado." };
      items.push(item); pending.push(item); continue;
    }

    let grams = number(ingredient?.grams);
    let quantityMethod = "explicit-grams";
    if (grams === null && ingredient?.quantity !== undefined && ingredient?.unit) {
      const resolved = resolveFoodQuantityToGrams({
        foodName: ingredient.foodName || food.name,
        quantity: ingredient.quantity,
        unit: ingredient.unit,
        equivalences
      });
      if (resolved.ok) { grams = resolved.grams; quantityMethod = resolved.method; }
    }
    if (grams === null || grams <= 0 || grams > 100000) {
      const item = { index, foodId, foodName: food.name, status: "quantity_pending", reason: "Faltan gramos o una equivalencia confirmada para convertir la cantidad." };
      items.push(item); pending.push(item); continue;
    }

    const factor = grams / food.gramsPerReference;
    const nutrients = Object.fromEntries(MACROS.map(key => [key, round(food.values[key] * factor)]));
    items.push({
      index, foodId, foodName: food.name, status: "calculated",
      grams: round(grams), quantityMethod, nutrients,
      source: food.source, sourceReference: food.sourceReference
    });
  }

  const allCalculated = ingredients.length > 0 && items.length === ingredients.length && items.every(item => item.status === "calculated");
  const totals = allCalculated
    ? Object.fromEntries(MACROS.map(key => [key, round(items.reduce((sum, item) => sum + item.nutrients[key], 0))]))
    : null;

  return {
    status: allCalculated ? "calculated" : "needs_confirmation",
    totals,
    items,
    pending,
    safeguards: { noDefaultPortions: true, noMissingNutrientsAsZero: true, allIngredientsRequiredForTotals: true }
  };
}
