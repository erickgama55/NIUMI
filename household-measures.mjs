// NIÚMI · Medidas caseras para registrar comida sin báscula.
//
// Erick lo pidió así: si ya dijo «dos huevos», no tiene sentido pedirle
// gramos; la salchicha se cuenta por pieza y el jitomate por rebanadas.
// Estas equivalencias son ESTÁNDAR GENÉRICAS Y APROXIMADAS: sirven para
// estimar kcal/proteína/carbohidratos/grasa sin pesar, nunca se presentan
// como exactas ni como identidad de marca confirmada. Si la persona pesa
// su pieza y confirma otra equivalencia, la suya (por perfil) gana.
//
// Valores: gramos comestibles típicos por medida casera, redondeados a
// partir de referencias genéricas tipo USDA (household measures / porciones
// comunes), sin cotejo contra un registro concreto, igual que la semilla.
import { normalizeFoodEquivalenceKey, resolveFoodQuantityToGrams } from "./food-equivalences.mjs";

export const HOUSEHOLD_MEASURE_SOURCE = "Medida casera estándar NIÚMI · equivalencia genérica aproximada (referencia tipo USDA, sin cotejo de registro) · editable con tu equivalencia";
export const HOUSEHOLD_MEASURE_METHOD = "household-standard-approx";

// [foodId identidad | seedFoodId | nombres, unidad, g por unidad, rango g]
const ROWS = [
  // Ingredientes del registro natural.
  [{ foodId: "egg", names: ["huevo", "huevos"] }, "pieza", 50, [45, 55]],
  [{ foodId: "sausage", names: ["salchicha", "salchichas"] }, "pieza", 45, [40, 50]],
  [{ foodId: "tomato", names: ["jitomate", "jitomates", "tomate rojo"] }, "rebanada", 27, [24, 30]],
  [{ foodId: "tomato", names: ["jitomate", "jitomates", "tomate rojo"] }, "pieza", 120, [100, 140]],
  [{ foodId: "quesillo", names: ["quesillo", "queso oaxaca"] }, "rebanada", 30, [25, 35]],
  [{ foodId: "oil", names: ["aceite", "aceite vegetal"] }, "cucharada", 14, [13, 15]],
  [{ foodId: "oil", names: ["aceite", "aceite vegetal"] }, "cucharadita", 5, [4, 5]],
  [{ foodId: "butter", names: ["mantequilla"] }, "cucharada", 14, [13, 15]],
  [{ foodId: "butter", names: ["mantequilla"] }, "cucharadita", 5, [4, 5]],
  // Resto del catálogo semilla donde la medida casera es natural.
  [{ seedFoodId: "seed-tortilla-maiz", names: ["tortilla de maíz", "tortilla"] }, "pieza", 30, [25, 35]],
  [{ seedFoodId: "seed-arroz-blanco-cocido", names: ["arroz blanco cocido", "arroz"] }, "taza", 186, [175, 195]],
  [{ seedFoodId: "seed-frijol-negro-cocido", names: ["frijol negro cocido", "frijoles negros"] }, "taza", 172, [165, 180]],
  [{ seedFoodId: "seed-lenteja-cocida", names: ["lenteja cocida", "lentejas"] }, "taza", 198, [190, 205]],
  [{ seedFoodId: "seed-avena-cruda", names: ["avena cruda", "avena"] }, "taza", 81, [75, 85]],
  [{ seedFoodId: "seed-avena-cruda", names: ["avena cruda", "avena"] }, "cucharada", 6, [5, 7]],
  [{ seedFoodId: "seed-leche-entera", names: ["leche entera", "leche"] }, "taza", 244, [240, 250]],
  [{ seedFoodId: "seed-leche-entera", names: ["leche entera", "leche"] }, "vaso", 240, [235, 250]],
  [{ seedFoodId: "seed-yogur-natural", names: ["yogur natural sin azúcar", "yogur natural"] }, "taza", 245, [240, 250]],
  [{ seedFoodId: "seed-queso-fresco", names: ["queso fresco"] }, "rebanada", 30, [25, 35]],
  [{ seedFoodId: "seed-aguacate", names: ["aguacate"] }, "pieza", 140, [120, 160]],
  [{ seedFoodId: "seed-platano", names: ["plátano", "banana"] }, "pieza", 118, [100, 130]],
  [{ seedFoodId: "seed-manzana", names: ["manzana", "manzanas"] }, "pieza", 182, [160, 200]],
  [{ seedFoodId: "seed-papaya", names: ["papaya"] }, "taza", 140, [130, 150]],
  [{ seedFoodId: "seed-nopal-cocido", names: ["nopal cocido", "nopales"] }, "pieza", 60, [50, 70]],
  [{ seedFoodId: "seed-cebolla-cruda", names: ["cebolla cruda", "cebolla"] }, "pieza", 110, [90, 130]],
  [{ seedFoodId: "seed-papa-cocida", names: ["papa cocida", "papa"] }, "pieza", 150, [130, 170]],
  [{ seedFoodId: "seed-pan-blanco", names: ["pan blanco", "pan de caja"] }, "rebanada", 28, [25, 32]]
];

export const STANDARD_HOUSEHOLD_MEASURES = Object.freeze(ROWS.map(([key, unit, gramsPerUnit, range]) => Object.freeze({
  foodId: key.foodId || null,
  seedFoodId: key.seedFoodId || null,
  names: Object.freeze([...key.names]),
  unit,
  gramsPerUnit,
  gramsRangePerUnit: Object.freeze([...range]),
  approximate: true,
  source: HOUSEHOLD_MEASURE_SOURCE
})));

const UNIT_ALIASES = new Map([
  ["piezas", "pieza"], ["rebanadas", "rebanada"], ["cucharadas", "cucharada"],
  ["cucharaditas", "cucharadita"], ["tazas", "taza"], ["vasos", "vaso"],
  ["unidades", "pieza"], ["unidad", "pieza"]
]);
export const normalizeHouseholdUnit = unit => {
  const key = normalizeFoodEquivalenceKey(unit);
  return UNIT_ALIASES.get(key) || key;
};

const number = value => typeof value !== "boolean" && value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
const round = value => Number(value.toFixed(2));
// Techo de masa por registro, alineado con natural-food-nutrition: una
// cantidad casera que lo supera es un dato imposible, no un cálculo.
export const MAX_HOUSEHOLD_GRAMS = 100000;

function matchesMeasure(measure, { foodId, seedFoodId }) {
  // La identidad manda y el nombre nunca la contradice: salchicha con
  // foodName «Huevo» no recibe la pieza de huevo (50 g), ni una semilla de
  // tortilla la rebanada de pan por llamarse «pan blanco». Sin identidad ni
  // semilla no se adivina por nombre suelto.
  if (foodId && measure.foodId && measure.foodId === foodId) return true;
  if (seedFoodId && measure.seedFoodId && measure.seedFoodId === seedFoodId) return true;
  return false;
}

export function householdMeasuresFor({ foodId = null, seedFoodId = null, foodName = "" } = {}) {
  return STANDARD_HOUSEHOLD_MEASURES.filter(measure => matchesMeasure(measure, { foodId, seedFoodId, foodName }));
}

export function standardHouseholdMeasure({ foodId = null, seedFoodId = null, foodName = "", unit } = {}) {
  const normalizedUnit = normalizeHouseholdUnit(unit);
  return householdMeasuresFor({ foodId, seedFoodId, foodName }).find(measure => measure.unit === normalizedUnit) || null;
}

const plural = (unit, quantity) => Number(quantity) === 1 ? unit
  : unit === "pieza" ? "piezas" : unit === "rebanada" ? "rebanadas"
  : unit === "cucharada" ? "cucharadas" : unit === "cucharadita" ? "cucharaditas"
  : unit === "taza" ? "tazas" : unit === "vaso" ? "vasos" : unit;

export function householdQuantityLabel({ quantity, unit, grams, approximate = true } = {}) {
  const amount = number(quantity), total = number(grams);
  if (amount === null || !unit || total === null) return null;
  return `${amount} ${plural(unit, amount)} ≈ ${round(total)} g${approximate ? " aprox." : ""}`;
}

// Resuelve cantidad casera → gramos. Orden: equivalencia personal
// confirmada del perfil (gana siempre) → estándar genérica aproximada.
// Nunca inventa: sin identidad/semilla conocida o unidad sin equivalencia
// devuelve ok:false para que la UI pida gramos o la medida correcta.
export function resolveHouseholdQuantity({ foodId = null, seedFoodId = null, foodName = "", quantity, unit, equivalences = [], profileId = null, brand = "" } = {}) {
  const amount = number(quantity);
  const normalizedUnit = normalizeHouseholdUnit(unit);
  if (amount === null || amount <= 0) return { ok: false, code: "QUANTITY_INVALID", grams: null };
  const directGrams = normalizedUnit === "g" ? amount
    : normalizedUnit === "kg" ? amount * 1000 : null;
  if (directGrams !== null) {
    if (!Number.isFinite(directGrams) || directGrams > MAX_HOUSEHOLD_GRAMS) {
      return { ok: false, code: "QUANTITY_INVALID", grams: null, quantity: amount, unit: normalizedUnit };
    }
    return { ok: true, grams: round(directGrams), method: "direct-mass", approximate: false, quantity: amount, unit: normalizedUnit };
  }

  // Aislamiento: una equivalencia de otro perfil nunca se aplica aquí,
  // aunque venga mezclada en la lista. Sin profileId en el registro se
  // asume el perfil principal («owner», convención del resto de la app),
  // nunca «de cualquiera». Una equivalencia con marca solo aplica a esa
  // marca: la pieza de 80 g de la Marca X no es la de otra salchicha.
  const wantedBrand = normalizeFoodEquivalenceKey(brand);
  const own = (Array.isArray(equivalences) ? equivalences : []).filter(record => {
    if (profileId) {
      const owner = record?.profileId ?? record?.data?.profileId ?? "owner";
      if (String(owner) !== String(profileId)) return false;
    }
    const recordBrand = normalizeFoodEquivalenceKey(record?.data?.brand || "");
    if (recordBrand && recordBrand !== wantedBrand) return false;
    // Una equivalencia atada a otra identidad no se cuela por el nombre.
    if (foodId && record?.data?.foodId && record.data.foodId !== foodId) return false;
    return true;
  });
  const personalById = foodId ? own.find(record =>
    record?.data?.confirmed === true && record.data?.foodId === foodId
    && normalizeHouseholdUnit(record.data?.unit) === normalizedUnit
    && number(record.data?.gramsPerUnit) > 0) : null;
  if (personalById) {
    const gramsPerUnit = Number(personalById.data.gramsPerUnit);
    const grams = round(amount * gramsPerUnit);
    if (!Number.isFinite(grams) || grams > MAX_HOUSEHOLD_GRAMS) return { ok: false, code: "QUANTITY_INVALID", grams: null, quantity: amount, unit: normalizedUnit };
    return { ok: true, grams, gramsPerUnit, method: "user-confirmed", approximate: false, equivalenceId: personalById.id || null, quantity: amount, unit: normalizedUnit, label: householdQuantityLabel({ quantity: amount, unit: normalizedUnit, grams, approximate: false }), source: "Tu equivalencia confirmada para este perfil" };
  }
  const personal = resolveFoodQuantityToGrams({ foodName, quantity: amount, unit: normalizedUnit, equivalences: own });
  if (personal.ok) {
    const grams = round(personal.grams);
    if (!Number.isFinite(grams) || grams > MAX_HOUSEHOLD_GRAMS) return { ok: false, code: "QUANTITY_INVALID", grams: null, quantity: amount, unit: normalizedUnit };
    return { ok: true, grams, gramsPerUnit: personal.gramsPerUnit ?? null, method: "user-confirmed", approximate: false, equivalenceId: personal.equivalenceId || null, quantity: amount, unit: normalizedUnit, label: householdQuantityLabel({ quantity: amount, unit: normalizedUnit, grams, approximate: false }), source: "Tu equivalencia confirmada para este perfil" };
  }

  const standard = standardHouseholdMeasure({ foodId, seedFoodId, foodName, unit: normalizedUnit });
  if (!standard) return { ok: false, code: "HOUSEHOLD_MEASURE_NOT_FOUND", grams: null, quantity: amount, unit: normalizedUnit };
  const grams = round(amount * standard.gramsPerUnit);
  if (!Number.isFinite(grams) || grams > MAX_HOUSEHOLD_GRAMS) return { ok: false, code: "QUANTITY_INVALID", grams: null, quantity: amount, unit: normalizedUnit };
  return {
    ok: true,
    grams,
    gramsPerUnit: standard.gramsPerUnit,
    gramsRange: [round(amount * standard.gramsRangePerUnit[0]), round(amount * standard.gramsRangePerUnit[1])],
    method: HOUSEHOLD_MEASURE_METHOD,
    approximate: true,
    quantity: amount,
    unit: normalizedUnit,
    label: householdQuantityLabel({ quantity: amount, unit: normalizedUnit, grams, approximate: true }),
    source: HOUSEHOLD_MEASURE_SOURCE
  };
}

// Dato persistible de la equivalencia personal (kind equivalenciasAlimentos,
// vía saveRecord). La marca se conserva como referencia; la identidad de
// salchicha sigue requiriendo marca para recordarse como ficha confirmada.
export function createPersonalHouseholdEquivalence({ profileId, foodId = null, foodName, unit, gramsPerUnit, brand = "" } = {}) {
  const grams = number(gramsPerUnit);
  const name = String(foodName || "").trim();
  const normalizedUnit = normalizeHouseholdUnit(unit);
  // Solo medidas caseras reales: «g» ya es masa directa y una unidad
  // inventada («foobar») nunca debe persistirse como equivalencia.
  if (!profileId || !name || !["pieza", "rebanada", "cucharada", "cucharadita", "taza", "vaso"].includes(normalizedUnit)
    || grams === null || grams <= 0 || grams > MAX_HOUSEHOLD_GRAMS) return { ok: false, code: "HOUSEHOLD_EQUIVALENCE_INVALID" };
  return {
    ok: true,
    value: {
      memoryType: "householdMeasure",
      foodName: name,
      foodKey: normalizeFoodEquivalenceKey(name),
      foodId: foodId || null,
      unit: normalizedUnit,
      gramsPerUnit: round(grams),
      confirmed: true,
      method: "user-confirmed",
      profileId: String(profileId),
      brand: String(brand || "").trim()
    }
  };
}
