import assert from "node:assert/strict";
import { calculateNaturalFoodNutrition } from "../natural-food-nutrition.mjs";
import { createMealNutritionCalculation, attachMealNutritionCalculation, isMealNutritionCalculationCurrent } from "../meal-nutrition-integration.mjs";
import { summarizeDailyNutrition } from "../food-flow-engine.mjs";

const catalog = [
  { id: "food-egg", data: { food: "Huevo cocido", portion: "100 g", calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5, fiber: 0, sodium: 142, source: "Ficha de prueba", sourceType: "verified-reference" } },
  { id: "food-oats", data: { food: "Avena seca", portion: "100 g", calories: 389, protein: 16.9, carbs: 66.3, fat: 6.9, fiber: 10.6, sodium: 2, source: "Etiqueta de prueba", sourceType: "label" } }
];
const description = "Dos huevos cocidos y 40 g de avena";
const nutrition = calculateNaturalFoodNutrition({ catalog, ingredients: [{ foodId: "food-egg", grams: 100 }, { foodId: "food-oats", grams: 40 }] });
assert.equal(nutrition.status, "calculated");

const calculation = createMealNutritionCalculation({ profileId: "perfil-a", description, nutrition, calculatedAt: "2026-12-22T19:00:00.000Z" });
assert.ok(calculation);
assert.equal(calculation.items.length, 2);
assert.equal(calculation.items[0].catalogFoodId, "food-egg");
assert.deepEqual(calculation.totals, nutrition.totals);

// Registro → cálculo: los totales quedan en los campos que suma el resumen
// diario y el desglose trazable viaja en el mismo registro.
const data = attachMealNutritionCalculation({ food: description, meal: "Desayuno" }, calculation, { profileId: "perfil-a", description });
assert.equal(data.calories, nutrition.totals.calories);
assert.equal(data.protein, nutrition.totals.protein);\nassert.equal(data.fiber, nutrition.totals.fiber);\nassert.equal(data.sodium, nutrition.totals.sodium);\nassert.equal(data.nutritionCalculation.totals.fiber, nutrition.totals.fiber);
assert.equal(data.nutritionCalculation.items[1].grams, 40);

const now = new Date();
const recordA = { id: "meal-a", kind: "nutricion", profileId: "perfil-a", createdAt: now.toISOString(), data };
const summaryA = summarizeDailyNutrition([recordA], { profileId: "perfil-a", now });
assert.equal(summaryA.totals.calories.value, nutrition.totals.calories);
assert.equal(summaryA.totals.calories.complete, true);\nassert.equal(summaryA.totals.fiber.value, nutrition.totals.fiber);\nassert.equal(summaryA.totals.sodium.value, nutrition.totals.sodium);

// Aislamiento: el cálculo del perfil A no se adjunta ni se suma en el B.
const leaked = attachMealNutritionCalculation({ food: description }, calculation, { profileId: "perfil-b", description });
assert.equal(leaked.calories, undefined);
assert.equal(leaked.nutritionCalculation, undefined);
const summaryB = summarizeDailyNutrition([recordA], { profileId: "perfil-b", now });
assert.equal(summaryB.count, 0);
assert.equal(summaryB.totals.calories, null);

// Descripción editada tras calcular: el cálculo viejo ya no es aplicable.
assert.equal(isMealNutritionCalculationCurrent(calculation, { profileId: "perfil-a", description: "Tres huevos cocidos y 40 g de avena" }), false);
const stale = attachMealNutritionCalculation({ food: "Tres huevos" }, calculation, { profileId: "perfil-a", description: "Tres huevos" });
assert.equal(stale.nutritionCalculation, undefined);

// Cálculos incompletos o inconsistentes nunca se persisten.
assert.equal(createMealNutritionCalculation({ profileId: "perfil-a", description, nutrition: { status: "needs_confirmation", totals: null, items: [] } }), null);
const inconsistent = structuredClone(nutrition);
inconsistent.totals = { ...inconsistent.totals, calories: inconsistent.totals.calories + 50 };
assert.equal(createMealNutritionCalculation({ profileId: "perfil-a", description, nutrition: inconsistent }), null);

// Edición manual de totales tras calcular: mandan los valores de la persona
// y el desglose se descarta; jamás queda un snapshot que contradiga los
// totales guardados ni se sobrescribe la edición en silencio.
const manualForm = { food: description, meal: "Desayuno", calories: "500", protein: "30", carbs: "5", fat: "20" };
const manual = attachMealNutritionCalculation(manualForm, calculation, { profileId: "perfil-a", description });
assert.equal(manual.calories, "500");
assert.equal(manual.protein, "30");
assert.equal(manual.nutritionCalculation, undefined);
// Persistencia: tras guardar y recargar (JSON), sigue sin desglose y el
// resumen diario suma los totales manuales, no los calculados.
const manualRecord = { id: "meal-manual", kind: "nutricion", profileId: "perfil-a", createdAt: now.toISOString(), data: JSON.parse(JSON.stringify(manual)) };
assert.equal(manualRecord.data.nutritionCalculation, undefined);
assert.equal(summarizeDailyNutrition([manualRecord], { profileId: "perfil-a", now }).totals.calories.value, 500);

// Editar un registro existente cambiando solo un total: mismo resultado,
// aunque el snapshot guardado siga atado a la misma descripción.
const editedTotals = attachMealNutritionCalculation(
  { food: description, calories: String(nutrition.totals.calories), protein: "99", carbs: String(nutrition.totals.carbs), fat: String(nutrition.totals.fat) },
  data.nutritionCalculation, { profileId: "perfil-a", description });
assert.equal(editedTotals.protein, "99");
assert.equal(editedTotals.nutritionCalculation, undefined);

// Vaciar los campos también es edición manual: no resucitan los calculados.
const cleared = attachMealNutritionCalculation({ food: description, calories: "", protein: "", carbs: "", fat: "" }, calculation, { profileId: "perfil-a", description });
assert.equal(cleared.calories, "");
assert.equal(cleared.nutritionCalculation, undefined);

// Totales del formulario iguales a los calculados (como quedan al calcular o
// al abrir un registro para editar sin tocar macros): el snapshot se conserva.
const untouched = attachMealNutritionCalculation(
  { food: description, calories: String(nutrition.totals.calories), protein: String(nutrition.totals.protein), carbs: String(nutrition.totals.carbs), fat: String(nutrition.totals.fat) },
  data.nutritionCalculation, { profileId: "perfil-a", description });
assert.deepEqual(untouched.nutritionCalculation, calculation);
assert.equal(untouched.calories, nutrition.totals.calories);

// Un snapshot obsoleto que viniera dentro de `data` no sobrevive al guardar,
// aunque no haya cálculo vigente que adjuntar.
const smuggled = attachMealNutritionCalculation({ food: "Otra comida", calories: "999", nutritionCalculation: calculation }, null, { profileId: "perfil-a", description: "Otra comida" });
assert.equal(smuggled.calories, "999");
assert.equal(smuggled.nutritionCalculation, undefined);

// Snapshot alterado: si el desglose ya no suma los totales del snapshot, no
// se re-adjunta ni impone sus totales al registro.
const tampered = structuredClone(calculation);
tampered.totals = { ...tampered.totals, calories: 9999 };
assert.equal(isMealNutritionCalculationCurrent(tampered, { profileId: "perfil-a", description }), false);
const tamperedAttach = attachMealNutritionCalculation({ food: description, calories: "300" }, tampered, { profileId: "perfil-a", description });
assert.equal(tamperedAttach.calories, "300");
assert.equal(tamperedAttach.nutritionCalculation, undefined);

console.log("NIÚMI meal nutrition integration: PASS");
