import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseNaturalFoodDescription } from "../natural-food-parser.mjs";
import { calculateNaturalFoodNutrition } from "../natural-food-nutrition.mjs";
import { createMealNutritionCalculation, attachMealNutritionCalculation, isMealNutritionCalculationCurrent } from "../meal-nutrition-integration.mjs";
import { attachHydrationNutritionEstimate } from "../hydration-nutrition-estimate.mjs";
import { summarizeDailyNutrition } from "../food-flow-engine.mjs";

// Recorrido completo #200 + #201: un solo flujo, no funciones sueltas.
// 1) Escribir una comida en lenguaje natural e identificar ingredientes/cantidades.
const description = "Dos huevos cocidos y un vaso de agua de jamaica con 18 g de azúcar";
const parsed = parseNaturalFoodDescription(description);
const egg = parsed.items.find(item => item.id === "egg");
assert.equal(egg.quantity, 2);
assert.equal(egg.unit, "pieza");
const beverage = parsed.items.find(item => item.id === "beverage");
assert.equal(beverage.details.sweetenerAmount, 18);
assert.equal(beverage.details.volumeMl, 250); // Un vaso se estima en 250 ml, editable antes de guardar.
assert.equal(beverage.details.volumeEstimated, true);

assert.equal(beverage.details.nutrition.calories, 72);

// 2) Confirmar la ficha del catálogo y 3) calcular nutrientes.
const catalog = [
  { id: "food-egg", data: { food: "Huevo cocido", portion: "100 g", calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5, source: "Ficha de prueba", sourceType: "verified-reference" } }
];
const nutrition = calculateNaturalFoodNutrition({ catalog, ingredients: [{ foodId: "food-egg", grams: 100 }] });
assert.equal(nutrition.status, "calculated");
assert.equal(nutrition.totals.calories, 143);

// 4) Guardar el registro con su desglose (snapshot atado a perfil y descripción).
const profileId = "perfil-a";
const calculation = createMealNutritionCalculation({ profileId, description, nutrition, calculatedAt: "2026-12-22T19:00:00.000Z" });
assert.ok(calculation);
const mealData = attachMealNutritionCalculation({ food: description, meal: "Desayuno" }, calculation, { profileId, description });
assert.equal(mealData.calories, 143);
assert.equal(mealData.nutritionCalculation.items[0].catalogFoodId, "food-egg");
assert.equal(mealData.nutritionCalculation.items[0].grams, 100);

const now = new Date();
const mealRecord = { id: "meal-1", kind: "nutricion", profileId, createdAt: now.toISOString(), data: mealData };

// La bebida azucarada del #200 se guarda en Hidratación con su estimación.
const hydrationData = attachHydrationNutritionEstimate({ drink: "Agua de sabor", flavor: "Jamaica", sweetening: "Con azúcar", sweetenerGrams: "18", amount: "350" });
assert.equal(hydrationData.nutritionEstimate.calories, 72);
const hydrationRecord = { id: "hydration-1", kind: "hidratacion", profileId, createdAt: now.toISOString(), data: hydrationData };

// 5) El resumen diario suma comida confirmada + estimación de la bebida, sin duplicar.
const summary = summarizeDailyNutrition([mealRecord, hydrationRecord], { profileId, now });
assert.equal(summary.count, 2);
assert.equal(summary.totals.calories.value, 143 + 72);
assert.equal(summary.totals.carbs.value, 0.7 + 18);
assert.equal(summary.totals.calories.includesEstimates, true);

// Aislamiento por perfil: nada de esto aparece en otro perfil.
const otherSummary = summarizeDailyNutrition([mealRecord, hydrationRecord], { profileId: "perfil-b", now });
assert.equal(otherSummary.count, 0);
assert.equal(otherSummary.totals.calories, null);

// 6) Editar la comida: el cálculo viejo no sobrevive ni se re-adjunta.
const editedDescription = "Tres huevos cocidos y un vaso de agua de jamaica con 18 g de azúcar";
assert.equal(isMealNutritionCalculationCurrent(calculation, { profileId, description: editedDescription }), false);
const editedData = attachMealNutritionCalculation({ food: editedDescription, meal: "Desayuno" }, calculation, { profileId, description: editedDescription });
assert.equal(editedData.nutritionCalculation, undefined);
assert.equal(editedData.calories, undefined);
const editedSummary = summarizeDailyNutrition([{ ...mealRecord, data: editedData }, hydrationRecord], { profileId, now });
assert.equal(editedSummary.totals.calories.value, 72); // solo la bebida; sin totales obsoletos de la comida

// La combinación en app.js conserva ambas mejoras: campos de endulzado del
// #200 y adjunto del cálculo confirmado del #201 en el mismo bindPage.
const appSource = readFileSync(new URL("../app.js", import.meta.url), "utf8");
assert.ok(appSource.includes('if(key==="hidratacion")bindHydrationSweeteningFields(form)'));
assert.ok(appSource.includes("attachMealNutritionCalculation(data,pendingMealNutritionCalculation"));
assert.ok(appSource.includes("¿Cómo está endulzada?"));
assert.ok(appSource.includes("sourceMealRecordId:rec.id"));
assert.ok(appSource.includes('source:"nutrition-description"'));
assert.ok(appSource.includes("naturalFoodBeverageVolume"));
assert.ok(appSource.includes("naturalFoodBeverageVolume"));
assert.ok(appSource.includes("amount:String(hydrationVolume)"));
assert.ok(appSource.includes("async function saveMealHydrationRecordsAtomically(records,{deleteIds=[]}={})"));
assert.ok(appSource.includes("storage.adapter.applyAtomic"));
assert.ok(appSource.includes("storage.applyProfileMutation"));
assert.ok(appSource.includes('db.transaction(includeOutbox?[STORE,OUTBOX]:[STORE],"readwrite")'));
assert.ok(appSource.includes("await saveMealHydrationRecordsAtomically(hydrationRecord?[rec,hydrationRecord]:[rec],{deleteIds:deleteHydrationIds})"));
assert.ok(!appSource.includes("await deleteRecordSilently(previousHydrationRecordId)"));


console.log("NIÚMI meal flow integration (#200 + #201): PASS");
