// Equivalencias por alimento confirmadas por el usuario. No incluye conversiones universales estimadas.
export const normalizeFoodEquivalenceKey = value => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .trim().toLocaleLowerCase("es-MX").replace(/\s+/g, " ");

const number = value => typeof value !== "boolean" && value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
const SUPPORTED_UNITS = new Set(["pieza", "unidad", "taza", "cucharada", "cucharadita", "porcion", "rebanada", "hoja", "diente", "lata", "bolsa"]);
// Units are compared without accents or plural spelling: «porción»/«porciones» === "porcion".
const UNIT_ALIASES = new Map([
  ["piezas", "pieza"], ["unidades", "unidad"], ["tazas", "taza"], ["cucharadas", "cucharada"],
  ["cucharaditas", "cucharadita"], ["porciones", "porcion"], ["rebanadas", "rebanada"],
  ["hojas", "hoja"], ["dientes", "diente"], ["latas", "lata"], ["bolsas", "bolsa"],
  ["gramo", "g"], ["gramos", "g"], ["gr", "g"], ["kilogramo", "kg"], ["kilogramos", "kg"]
]);
const normalizeUnit = unit => {
  const key = normalizeFoodEquivalenceKey(unit);
  return UNIT_ALIASES.get(key) || key;
};

export function validateFoodEquivalence({ foodName, unit, gramsPerUnit, confirmed } = {}) {
  const name = String(foodName || "").trim();
  const normalizedUnit = normalizeUnit(unit);
  const grams = number(gramsPerUnit);
  if (!name) return { ok: false, code: "FOOD_REQUIRED" };
  if (!SUPPORTED_UNITS.has(normalizedUnit)) return { ok: false, code: "UNIT_NOT_SUPPORTED" };
  if (grams === null || grams <= 0 || grams > 100000) return { ok: false, code: "GRAMS_INVALID" };
  if (confirmed !== true) return { ok: false, code: "USER_CONFIRMATION_REQUIRED" };
  return { ok: true, value: { foodName: name, foodKey: normalizeFoodEquivalenceKey(name), unit: normalizedUnit, gramsPerUnit: grams, confirmed: true, method: "user-confirmed" } };
}

export function resolveFoodQuantityToGrams({ foodName, quantity, unit, equivalences = [] } = {}) {
  const amount = number(quantity), normalizedUnit = normalizeUnit(unit);
  if (amount === null || amount <= 0) return { ok: false, code: "QUANTITY_INVALID", grams: null };
  if (normalizedUnit === "g" || normalizedUnit === "kg") {
    const grams = normalizedUnit === "kg" ? amount * 1000 : amount;
    return Number.isFinite(grams) && grams <= 100000
      ? { ok: true, grams, method: "direct-mass" }
      : { ok: false, code: "QUANTITY_INVALID", grams: null };
  }
  if (!SUPPORTED_UNITS.has(normalizedUnit)) return { ok: false, code: "UNIT_NOT_SUPPORTED", grams: null };
  const key = normalizeFoodEquivalenceKey(foodName);
  // Allow only conservative Spanish singular/plural spelling variants.
  // Exact normalized names always take precedence over a variant.
  const foodKeys = [...new Set([
    key,
    ...(key.endsWith("s") ? [key.slice(0, -1)] : []),
    ...(key.endsWith("es") ? [key.slice(0, -2)] : []),
    key ? [key + "s", key + "es"] : []
  ].flat().filter(Boolean))];
  const match = foodKeys.map(candidate => equivalences.find(item =>
    item?.data?.confirmed === true &&
    item.data.foodKey === candidate && normalizeUnit(item.data.unit) === normalizedUnit &&
    number(item.data.gramsPerUnit) > 0
  )).find(Boolean);
  if (!match) return { ok: false, code: "EQUIVALENCE_NOT_FOUND", grams: null, foodName, unit: normalizedUnit };
  const gramsPerUnit = Number(match.data.gramsPerUnit);
  const grams = amount * gramsPerUnit;
  if (!Number.isFinite(grams) || grams > 100000) return { ok: false, code: "QUANTITY_INVALID", grams: null };
  return { ok: true, grams, method: "user-confirmed", equivalenceId: match.id, gramsPerUnit };
}

/** Resolves a saved recipe ingredient for shopping without guessing unknown unit weights. */
export function resolveRecipeIngredientGrams(ingredient, equivalences = []) {
  const savedGrams = number(ingredient?.grams);
  if (savedGrams !== null && savedGrams > 0) return { ok: true, grams: savedGrams, method: "saved-mass" };
  return resolveFoodQuantityToGrams({
    foodName: ingredient?.name,
    quantity: ingredient?.quantityValue,
    unit: ingredient?.quantityUnit,
    equivalences
  });
}
