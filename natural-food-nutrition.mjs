// NIÚMI · Cálculo nutricional para ingredientes confirmados.
// Calcula cuando cada ingrediente tiene gramos resolubles —explícitos,
// equivalencia personal confirmada o medida casera estándar aproximada
// declarada (household-measures)— y una ficha nutricional completa,
// trazable y con porción de referencia en masa. Lo aproximado se marca
// como aproximado en cada ingrediente y en el total; nunca se presenta
// como exacto ni completa nutrientes faltantes.
import { parseFoodReferencePortion } from "./food-catalog-quality.mjs";
import { resolveHouseholdQuantity } from "./household-measures.mjs";

const MACROS = ["calories", "protein", "carbs", "fat"];
const number = value => typeof value !== "boolean" && value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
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
  // Una ficha con 1e308 kcal por porción es un dato corrupto, no un cálculo.
  const complete = MACROS.every(key => values[key] !== null && values[key] >= 0 && values[key] <= 100000)
    && portion.massGrams !== null && portion.massGrams > 0 && portion.massGrams <= 100000;
  if (!name || !portion.measurable || portion.massGrams === null || !complete || !traceable) return null;
  return {
    id: String(entry.id || data.id || ""),
    name,
    gramsPerReference: portion.massGrams,
    values,
    source,
    sourceType: sourceType || null,
    sourceReference: sourceReference || null,
    identityFoodId: data.identityFoodId || null,
    seedFoodId: data.seedFoodId || null,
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

  // Dos fichas con el mismo id y datos distintos: ninguna manda en silencio.
  const indexed = new Map();
  const conflicted = new Set();
  for (const entry of catalog) {
    const id = String(entry?.id || entry?.data?.id || "");
    const food = id ? foodData(entry) : null;
    if (!id || !food) continue;
    const previous = indexed.get(id);
    if (previous && JSON.stringify(previous.values) !== JSON.stringify(food.values)) conflicted.add(id);
    else if (!previous) indexed.set(id, food);
  }
  for (const id of conflicted) indexed.delete(id);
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
    let quantityDetail = null;
    if (grams === null && ingredient?.quantity !== undefined && ingredient?.unit) {
      // Orden: equivalencia personal del perfil → medida casera estándar
      // aproximada. La identidad/semilla de la ficha autoriza el estándar;
      // sin ella no se adivina por nombre suelto.
      const resolved = resolveHouseholdQuantity({
        // La ficha elegida manda: una salchicha semilla no usa la pieza de
        // huevo aunque el ingrediente trajera otra identidad.
        foodId: food.identityFoodId || ingredient.identityFoodId || null,
        seedFoodId: food.seedFoodId || ingredient.seedFoodId || null,
        foodName: ingredient.foodName || food.name,
        quantity: ingredient.quantity,
        unit: ingredient.unit,
        equivalences,
        profileId: ingredient.profileId || null,
        brand: ingredient.brand || ""
      });
      if (resolved.ok) { grams = resolved.grams; quantityMethod = resolved.method; quantityDetail = resolved; }
    }
    if (grams === null || grams <= 0 || grams > 100000) {
      const item = { index, foodId, foodName: food.name, status: "quantity_pending", reason: "Falta la cantidad: indica piezas/rebanadas u otra medida casera, o los gramos." };
      items.push(item); pending.push(item); continue;
    }

    const factor = grams / food.gramsPerReference;
    const nutrients = Object.fromEntries(MACROS.map(key => [key, round(food.values[key] * factor)]));
    items.push({
      index, foodId, foodName: food.name, status: "calculated",
      grams: round(grams), quantityMethod, nutrients,
      quantity: quantityDetail?.quantity ?? (number(ingredient?.quantity) ?? null),
      unit: quantityDetail?.unit ?? ingredient?.unit ?? "g",
      gramsPerUnit: quantityDetail?.gramsPerUnit ?? null,
      gramsRange: quantityDetail?.gramsRange ?? null,
      approximate: quantityDetail?.approximate === true,
      quantityLabel: quantityDetail?.label ?? null,
      quantitySource: quantityDetail?.source ?? null,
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
    // El total es aproximado si algún ingrediente se convirtió con medida
    // casera estándar; se declara, no se esconde.
    approximate: items.some(item => item.approximate === true),
    items,
    pending,
    safeguards: { noDefaultPortions: true, noMissingNutrientsAsZero: true, allIngredientsRequiredForTotals: true, householdMeasuresApproximate: true }
  };
}
