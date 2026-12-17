// Equivalencias por alimento confirmadas por el usuario. No incluye conversiones universales estimadas.
export const normalizeFoodEquivalenceKey = value => String(value || "")
  .normalize("NFD").replace(/[\\u0300-\\u036f]/g, "")
  .trim().toLocaleLowerCase("es-MX").replace(/\\s+/g, " ");

const number = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
const SUPPORTED_UNITS = new Set(["pieza", "unidad", "taza", "cucharada", "cucharadita", "porcion", "rebanada", "hoja", "diente", "lata", "bolsa"]);

export function validateFoodEquivalence({ foodName, unit, gramsPerUnit, confirmed } = {}) {
  const name = String(foodName || "").trim();
  const normalizedUnit = String(unit || "").trim().toLocaleLowerCase("es-MX");
  const grams = number(gramsPerUnit);
  if (!name) return { ok: false, code: "FOOD_REQUIRED" };
  if (!SUPPORTED_UNITS.has(normalizedUnit)) return { ok: false, code: "UNIT_NOT_SUPPORTED" };
  if (grams === null || grams <= 0 || grams > 100000) return { ok: false, code: "GRAMS_INVALID" };
  if (confirmed !== true) return { ok: false, code: "USER_CONFIRMATION_REQUIRED" };
  return { ok: true, value: { foodName: name, foodKey: normalizeFoodEquivalenceKey(name), unit: normalizedUnit, gramsPerUnit: grams, confirmed: true, method: "user-confirmed" } };
}

export function resolveFoodQuantityToGrams({ foodName, quantity, unit, equivalences = [] } = {}) {
  const amount = number(quantity), normalizedUnit = String(unit || "").trim().toLocaleLowerCase("es-MX");
  if (amount === null || amount <= 0) return { ok: false, code: "QUANTITY_INVALID", grams: null };
  if (normalizedUnit === "g" || normalizedUnit === "gramos") return { ok: true, grams: amount, method: "direct-mass" };
  if (normalizedUnit === "kg" || normalizedUnit === "kilogramos") return { ok: true, grams: amount * 1000, method: "direct-mass" };
  if (!SUPPORTED_UNITS.has(normalizedUnit)) return { ok: false, code: "UNIT_NOT_SUPPORTED", grams: null };
  const key = normalizeFoodEquivalenceKey(foodName);
  const match = equivalences.find(item => item?.data?.confirmed === true &&
    item.data.foodKey === key && item.data.unit === normalizedUnit &&
    number(item.data.gramsPerUnit) > 0);
  if (!match) return { ok: false, code: "EQUIVALENCE_NOT_FOUND", grams: null, foodName, unit: normalizedUnit };
  const gramsPerUnit = Number(match.data.gramsPerUnit);
  return { ok: true, grams: amount * gramsPerUnit, method: "user-confirmed", equivalenceId: match.id, gramsPerUnit };
}
