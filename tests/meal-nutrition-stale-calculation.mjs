import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculateNaturalFoodNutrition } from "../natural-food-nutrition.mjs";
import {
  createMealNutritionCalculation,
  attachMealNutritionCalculation,
  clearStaleCalculatedTotals,
  pendingCalculationForEditedMeal
} from "../meal-nutrition-integration.mjs";
import { summarizeDailyNutrition } from "../food-flow-engine.mjs";

// Regresiones de persistencia nutricional (auditoría de main 2d34a80):
// 1) Editar un registro no debe heredar el cálculo/panel pendiente de otra
//    comida. 2) Cambiar ficha/gramos tras calcular no debe dejar los totales
//    viejos en el formulario si el recálculo al guardar falla.

const profileId = "perfil-a";
const catalog = [
  { id: "food-egg", data: { food: "Huevo cocido", portion: "100 g", calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5, source: "Ficha de prueba", sourceType: "verified-reference" } },
  { id: "food-oats", data: { food: "Avena seca", portion: "100 g", calories: 389, protein: 16.9, carbs: 66.3, fat: 6.9, source: "Etiqueta de prueba", sourceType: "label" } }
];
const calculate = (description, ingredients) => {
  const nutrition = calculateNaturalFoodNutrition({ catalog, ingredients });
  assert.equal(nutrition.status, "calculated");
  const calculation = createMealNutritionCalculation({ profileId, description, nutrition, calculatedAt: "2026-12-22T20:00:00.000Z" });
  assert.ok(calculation);
  return calculation;
};
const formTotals = calculation => Object.fromEntries(
  ["calories", "protein", "carbs", "fat"].map(key => [key, String(calculation.totals[key])]));

// --- Falla 1: comida A calculada en el panel, luego Editar en el registro B.
const descriptionA = "Dos huevos cocidos";
const pendingFromA = calculate(descriptionA, [{ foodId: "food-egg", grams: 100 }]);

const descriptionB = "40 g de avena";
const calculationB = calculate(descriptionB, [{ foodId: "food-oats", grams: 40 }]);
const recordBData = attachMealNutritionCalculation(
  { food: descriptionB, meal: "Desayuno" }, calculationB, { profileId, description: descriptionB });

// Al abrir B para editar, el pendiente pasa a ser el snapshot propio de B,
// nunca el cálculo de A (que antes tenía precedencia y B perdía el suyo).
const pendingForEdit = pendingCalculationForEditedMeal(recordBData, { profileId });
assert.deepEqual(pendingForEdit, calculationB);
assert.notDeepEqual(pendingForEdit, pendingFromA);

// Guardar B sin tocar descripción ni macros conserva totales y snapshot de B.
const savedB = attachMealNutritionCalculation(
  { food: descriptionB, meal: "Desayuno", ...formTotals(calculationB) },
  pendingForEdit, { profileId, description: descriptionB });
assert.equal(savedB.calories, calculationB.totals.calories);
assert.deepEqual(savedB.nutritionCalculation, calculationB);

// B con totales manuales (sin snapshot): no se adopta cálculo alguno y los
// totales manuales se guardan como manuales, sin el snapshot de A.
const manualBData = { food: descriptionB, meal: "Desayuno", calories: "200", protein: "10", carbs: "30", fat: "5" };
assert.equal(pendingCalculationForEditedMeal(manualBData, { profileId }), null);
const savedManualB = attachMealNutritionCalculation({ ...manualBData }, null, { profileId, description: descriptionB });
assert.equal(savedManualB.calories, "200");
assert.equal(savedManualB.nutritionCalculation, undefined);

// Snapshot de B que ya no corresponde a su descripción o a otro perfil: no
// se adopta como pendiente al editar.
assert.equal(pendingCalculationForEditedMeal({ ...recordBData, food: "Otra comida" }, { profileId }), null);
assert.equal(pendingCalculationForEditedMeal(recordBData, { profileId: "perfil-b" }), null);

// --- Falla 2: calcular, cambiar ficha/gramos y guardar con recálculo fallido.
const description = "Dos huevos cocidos y 40 g de avena";
const calculation = calculate(description, [
  { foodId: "food-egg", grams: 100 },
  { foodId: "food-oats", grams: 40 }
]);
const calculatedForm = { food: description, meal: "Desayuno", ...formTotals(calculation) };

// Invalidar por ficha/gramos vacía los totales que venían del cálculo, igual
// que ya hacía el cambio de descripción.
const invalidatedForm = { ...calculatedForm, ...clearStaleCalculatedTotals(calculatedForm, calculation) };
assert.deepEqual(
  ["calories", "protein", "carbs", "fat"].map(key => invalidatedForm[key]),
  ["", "", "", ""]);

// Un total editado a mano tras calcular se conserva al invalidar: los valores
// manuales mandan y no se borran en silencio.
const manualAfterCalc = { ...calculatedForm, calories: "500" };
const invalidatedManual = clearStaleCalculatedTotals(manualAfterCalc, calculation);
assert.equal(invalidatedManual.calories, "500");
assert.equal(invalidatedManual.protein, "");

// Recálculo al guardar que falla (gramos borrados / segunda ficha sin
// seleccionar): no se conservan los totales viejos ni se suman al resumen.
for (const failedIngredients of [
  [{ foodId: "food-egg", grams: "" }, { foodId: "food-oats", grams: 40 }],
  [{ foodId: "food-egg", grams: 100 }, { foodId: "", grams: 40 }]
]) {
  const failed = calculateNaturalFoodNutrition({ catalog, ingredients: failedIngredients });
  assert.notEqual(failed.status, "calculated");
  const saved = attachMealNutritionCalculation(invalidatedForm, null, { profileId, description });
  assert.equal(saved.calories, "");
  assert.equal(saved.nutritionCalculation, undefined);
  const now = new Date();
  const summary = summarizeDailyNutrition(
    [{ id: "meal-x", kind: "nutricion", profileId, createdAt: now.toISOString(), data: saved }],
    { profileId, now });
  assert.equal(summary.totals.calories, null); // sin totales viejos que sumar
}

// Sin cálculo que invalidar, los totales del formulario no se tocan.
assert.deepEqual(clearStaleCalculatedTotals(calculatedForm, null), calculatedForm);

// --- Cableado en app.js: la regresión vive en la UI, no solo en el helper.
const appSource = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const editRecordSource = appSource.slice(appSource.indexOf("async function editRecord"));
assert.ok(editRecordSource.includes(
  'pendingMealNutritionCalculation=key==="nutricion"?pendingCalculationForEditedMeal(r.data,{profileId:activeProfileId}):null;'),
  "editRecord must discard another meal's pending calculation");
assert.ok(editRecordSource.includes('renderNaturalFoodReview(form.elements.namedItem("food")?.value||"",{autoCalculate:false})'),
  "editRecord must re-render the natural review with the edited record's description");
assert.ok(editRecordSource.includes('if(key==="hidratacion")bindHydrationSweeteningFields(form);'),
  "editRecord must re-sync hydration sweetening fields");
assert.ok(appSource.includes("pendingNaturalMealCalculator&&pendingNaturalMealAutoCalculate"),
  "saving an untouched edit must not auto-calculate from the review panel");
assert.ok(!appSource.includes("pendingMealNutritionCalculation||existing?.data?.nutritionCalculation"),
  "an invalidated calculation must not be resurrected from the existing snapshot on save");
assert.ok(appSource.includes('select?.addEventListener("change",()=>{remember.checked=false;pendingNaturalMealAutoCalculate=true;invalidatePendingMealNutritionCalculation();});'),
  "changing the catalog entry must invalidate the calculation and its totals");
assert.ok(appSource.includes('row.querySelector(".natural-food-grams")?.addEventListener("input",()=>{pendingNaturalMealAutoCalculate=true;invalidatePendingMealNutritionCalculation();});'),
  "changing grams must invalidate the calculation and its totals");
assert.ok(appSource.includes("const cleared=clearStaleCalculatedTotals(current,stale);"),
  "invalidation must clear the stale calculated totals from the form");

// --- Precache: los módulos de hidratación importados por app.js van en sw.js.
const swSource = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
assert.ok(swSource.includes('"/hydration-nutrition-estimate.mjs"'), "sw.js must precache hydration-nutrition-estimate.mjs");
assert.ok(swSource.includes('"/hydration-summary.mjs"'), "sw.js must precache hydration-summary.mjs");
assert.match(swSource, /niumi-shell-v3\.3\.(2[5-9]|[3-9]\d)-/, "sw.js cache version must be bumped for the new precache");

console.log("NIÚMI meal nutrition stale calculation regressions: PASS");
