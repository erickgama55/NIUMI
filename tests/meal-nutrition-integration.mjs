import assert from "node:assert/strict";
import { calculateNaturalFoodNutrition } from "../natural-food-nutrition.mjs";
import { createMealNutritionCalculation, attachMealNutritionCalculation, isMealNutritionCalculationCurrent } from "../meal-nutrition-integration.mjs";
import { summarizeDailyNutrition } from "../food-flow-engine.mjs";

const catalog = [
  { id: "food-egg", data: { food: "Huevo cocido", portion: "100 g", calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5, source: "Ficha de prueba", sourceType: "verified-reference" } },
  { id: "food-oats", data: { food: "Avena seca", portion: "100 g", calories: 389, protein: 16.9, carbs: 66.3, fat: 6.9, source: "Etiqueta de prueba", sourceType: "label" } }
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
assert.equal(data.protein, nutrition.totals.protein);
assert.equal(data.nutritionCalculation.items[1].grams, 40);

const now = new Date();
const recordA = { id: "meal-a", kind: "nutricion", profileId: "perfil-a", createdAt: now.toISOString(), data };
const summaryA = summarizeDailyNutrition([recordA], { profileId: "perfil-a", now });
assert.equal(summaryA.totals.calories.value, nutrition.totals.calories);
assert.equal(summaryA.totals.calories.complete, true);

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

console.log("NIÚMI meal nutrition integration: PASS");
